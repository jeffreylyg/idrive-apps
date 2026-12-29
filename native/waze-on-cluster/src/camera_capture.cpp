// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Jeffrey Lee
#include "camera_capture.h"

#include <ctype.h>
#include <dirent.h>
#include <errno.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

#include <set>

#include "log.h"
#include "sps_info.h"

namespace woc {

namespace {

std::string hex(const uint8_t *d, size_t n, size_t max)
{
    static const char k[] = "0123456789abcdef";
    std::string s;
    const size_t m = n < max ? n : max;
    for (size_t i = 0; i < m; i++) {
        s += k[d[i] >> 4];
        s += k[d[i] & 15];
    }
    if (n > max) s += "...";
    return s;
}

const char *nal_name(int t)
{
    switch (t) {
    case 1: return "slice";
    case 5: return "IDR";
    case 6: return "SEI";
    case 7: return "SPS";
    case 8: return "PPS";
    case 9: return "AUD";
    default: return nullptr;
    }
}

bool all_digits(const std::string &s, size_t max)
{
    if (s.empty() || s.size() > max) return false;
    for (char c : s)
        if (c < '0' || c > '9') return false;
    return true;
}

bool ends_with(const std::string &s, const char *tail)
{
    const size_t n = strlen(tail);
    return s.size() >= n && s.compare(s.size() - n, n, tail) == 0;
}

/* A media-bus stream: media_transport.avb_streaming. and 1 to 3 digits. */
bool bus_stream(const std::string &s)
{
    static const char kPrefix[] = "media_transport.avb_streaming.";
    const size_t n = sizeof kPrefix - 1;
    return s.compare(0, n, kPrefix) == 0 && all_digits(s.substr(n), 3);
}

/* Letters, digits and '-', at most 24; "camera" when nothing is left. */
std::string clean_label(const std::string &s)
{
    std::string out;
    for (char c : s)
        if (out.size() < 24 && (isalnum((unsigned char)c) || c == '-')) out += c;
    return out.empty() ? "camera" : out;
}

}  // namespace

void PacketStats::nal_unit(const uint8_t *p, size_t n)
{
    if (!n) return;
    const int t = p[0] & 0x1f;
    nal[t]++;
    if (t == 5) idr = true;
    if (t == 7 && sps.empty()) sps.assign(p, p + n);
    if (t == 6 && sei_hex.empty()) sei_hex = hex(p, n, 48);
}

void PacketStats::feed(const uint8_t *d, size_t n)
{
    if (!d || !n) return;
    if (!packets) {
        first_hex = hex(d, n, 32);
        min_size = max_size = (uint32_t)n;
    }
    packets++;
    bytes += n;
    if (n < min_size) min_size = (uint32_t)n;
    if (n > max_size) max_size = (uint32_t)n;

    /* An Annex-B byte stream: a start code first, a NAL unit after each. */
    if (n >= 4 && d[0] == 0 && d[1] == 0 && (d[2] == 1 || (d[2] == 0 && d[3] == 1))) {
        annexb++;
        size_t i = 0;
        while (i + 3 <= n) {
            if (d[i] == 0 && d[i + 1] == 0 && d[i + 2] == 1) {
                const size_t s = i + 3;
                size_t e = s;
                while (e + 3 <= n && !(d[e] == 0 && d[e + 1] == 0 && d[e + 2] == 1)) e++;
                if (e + 3 > n) e = n;
                if (e > s) nal_unit(d + s, e - s);
                i = e;
            } else {
                i++;
            }
        }
        return;
    }

    /* RTP: version 2, a fixed header, CSRCs, an extension, padding. */
    if (n < 12 || (d[0] >> 6) != 2) return;
    size_t h = 12 + 4u * (d[0] & 0x0f);
    if (d[0] & 0x10) {
        if (h + 4 > n) return;
        h += 4 + 4u * ((size_t)d[h + 2] << 8 | d[h + 3]);
    }
    size_t end = n;
    if (d[0] & 0x20) {
        const size_t pad = d[n - 1];
        if (pad > end) return;
        end -= pad;
    }
    if (h >= end) return;
    rtp++;
    const uint16_t seq = (uint16_t)(d[2] << 8 | d[3]);
    const uint32_t ts = (uint32_t)d[4] << 24 | (uint32_t)d[5] << 16 | (uint32_t)d[6] << 8 | d[7];
    if (first_pt < 0) {
        first_pt = d[1] & 0x7f;
        first_ssrc = (uint32_t)d[8] << 24 | (uint32_t)d[9] << 16 | (uint32_t)d[10] << 8 | d[11];
    }
    if (have_seq_) {
        const uint16_t skipped = (uint16_t)(seq - last_seq_ - 1);
        if (skipped && skipped < 1000) seq_gaps += skipped;   /* not a packet late or repeated */
    }
    have_seq_ = true;
    last_seq_ = seq;
    if (!have_ts_ || ts != last_ts_) pictures++;
    have_ts_ = true;
    last_ts_ = ts;

    const uint8_t *p = d + h;
    const size_t len = end - h;
    const int t = p[0] & 0x1f;
    if (t >= 1 && t <= 23) {
        nal_unit(p, len);
    } else if (t == 24) {   /* STAP-A: 16-bit sizes, a NAL unit after each */
        size_t i = 1;
        while (i + 2 <= len) {
            const size_t sz = (size_t)p[i] << 8 | p[i + 1];
            i += 2;
            if (!sz || i + sz > len) break;
            nal_unit(p + i, sz);
            i += sz;
        }
    } else if (t == 28) {   /* FU-A: its NAL unit's type, counted at its start */
        if (len >= 2 && (p[1] & 0x80)) {
            const int ft = p[1] & 0x1f;
            nal[ft]++;
            if (ft == 5) idr = true;
        }
    } else {
        nal[t]++;
    }
}

std::string PacketStats::describe(double seconds) const
{
    char b[512];
    snprintf(b, sizeof b, "%llu packets, %llu bytes in %.1f s (%.0f KB/s), sizes %u..%u (avg %llu)",
             (unsigned long long)packets, (unsigned long long)bytes, seconds,
             seconds > 0 ? (double)bytes / 1024.0 / seconds : 0.0, min_size, max_size,
             (unsigned long long)(packets ? bytes / packets : 0));
    std::string s = b;
    if (!packets) return s;
    if (rtp) {
        snprintf(b, sizeof b, "; RTP: %llu of them, payload type %d, SSRC 0x%08x, %llu sequence numbers missing, %llu pictures",
                 (unsigned long long)rtp, first_pt, first_ssrc, (unsigned long long)seq_gaps, (unsigned long long)pictures);
        s += b;
    }
    if (annexb) {
        snprintf(b, sizeof b, "; Annex-B: %llu of them", (unsigned long long)annexb);
        s += b;
    }
    if (!rtp && !annexb) s += "; neither RTP nor Annex-B";
    std::string nals;
    for (int t = 0; t < 32; t++) {
        if (!nal[t]) continue;
        const char *name = nal_name(t);
        if (name) snprintf(b, sizeof b, "%s%s %llu", nals.empty() ? "" : ", ", name, (unsigned long long)nal[t]);
        else snprintf(b, sizeof b, "%stype %d: %llu", nals.empty() ? "" : ", ", t, (unsigned long long)nal[t]);
        nals += b;
    }
    s += "; NAL units: " + (nals.empty() ? std::string("none") : nals);
    if (!sps.empty()) {
        SpsInfo info;
        s += parse_sps(sps.data(), sps.size(), &info) ? "; SPS: " + describe_sps(info) : "; SPS unreadable: " + hex(sps.data(), sps.size(), 32);
    }
    s += "; first packet: " + first_hex;
    if (!sei_hex.empty()) s += "; first SEI: " + sei_hex;
    return s;
}

bool CameraCapture::parse_request(const std::string &text, std::map<std::string, std::string> *out)
{
    size_t i = 0;
    const size_t n = text.size();
    auto ws = [&] {
        while (i < n && isspace((unsigned char)text[i])) i++;
    };
    auto str = [&](std::string *v) {
        if (i >= n || text[i] != '"') return false;
        i++;
        std::string r;
        while (i < n && text[i] != '"') {
            if (text[i] == '\\') {
                if (i + 1 >= n) return false;
                r += text[i + 1];
                i += 2;
                continue;
            }
            r += text[i++];
        }
        if (i >= n) return false;
        i++;
        *v = r;
        return true;
    };
    ws();
    if (i >= n || text[i] != '{') return false;
    i++;
    ws();
    if (i < n && text[i] == '}') {
        i++;
        ws();
        return i == n;
    }
    for (;;) {
        std::string k, v;
        ws();
        if (!str(&k)) return false;
        ws();
        if (i >= n || text[i] != ':') return false;
        i++;
        ws();
        if (i < n && text[i] == '"') {
            if (!str(&v)) return false;
        } else {
            const size_t s = i;
            while (i < n && (isdigit((unsigned char)text[i]) || text[i] == '-' || text[i] == '.')) i++;
            if (s == i) return false;
            v = text.substr(s, i - s);
        }
        (*out)[k] = v;
        ws();
        if (i < n && text[i] == ',') {
            i++;
            continue;
        }
        if (i < n && text[i] == '}') {
            i++;
            break;
        }
        return false;
    }
    ws();
    return i == n;
}

CameraCapture::~CameraCapture()
{
    if (active_) finish("the render stopped", until_);
}

void CameraCapture::poll(int64_t mono_ms, int64_t wall_ms)
{
    if (active_) {
        if (done_.load() || mono_ms >= until_) finish(done_.load() ? "enough bytes" : "its time is up", mono_ms);
        return;
    }
    if (cfg_.request_path.empty() || cfg_.dir.empty() || !src_) return;
    if (read_at_ >= 0 && mono_ms - read_at_ < kReadEveryMs) return;
    read_at_ = mono_ms;

    std::string text;
    FILE *f = fopen(cfg_.request_path.c_str(), "rb");
    if (!f) {
        primed_ = true;
        return;
    }
    char buf[4096];
    const size_t got = fread(buf, 1, sizeof buf, f);
    fclose(f);
    text.assign(buf, got);
    std::map<std::string, std::string> req;
    if (!parse_request(text, &req)) {
        primed_ = true;
        return;
    }
    const std::string seq = req["seq"];
    if (!primed_) {   /* the request there when the render started: seen */
        primed_ = true;
        seen_seq_ = seq;
        return;
    }
    if (seq.empty() || seq == seen_seq_) return;
    seen_seq_ = seq;
    if (!all_digits(seq, 20)) {
        log_warn("camera capture: a request with seq \"%.40s\" not taken: not a number", seq.c_str());
        return;
    }
    const int64_t at = all_digits(req["at"], 20) ? strtoll(req["at"].c_str(), nullptr, 10) : 0;
    if (!at || at > wall_ms + kFreshMs || at < wall_ms - kFreshMs) {
        log_warn("camera capture: request %s not taken: its time is not within %lld s of now", seq.c_str(),
                 (long long)(kFreshMs / 1000));
        return;
    }
    const std::string stream = req["stream"];
    if (!bus_stream(stream)) {
        log_warn("camera capture: request %s not taken: \"%.80s\" is not a media-bus stream", seq.c_str(), stream.c_str());
        return;
    }
    int seconds = all_digits(req["seconds"], 3) ? atoi(req["seconds"].c_str()) : kDefaultSeconds;
    if (seconds < 1) seconds = 1;
    if (seconds > kMaxSeconds) seconds = kMaxSeconds;
    start(seq, stream, clean_label(req["label"]), seconds, mono_ms);
}

void CameraCapture::start(const std::string &seq, const std::string &stream, const std::string &label, int seconds, int64_t mono_ms)
{
    if (mkdir(cfg_.dir.c_str(), 0755) != 0 && errno != EEXIST) {
        log_warn("camera capture: %s: %s", cfg_.dir.c_str(), strerror(errno));
        return;
    }
    base_ = cfg_.dir + "/camera-" + seq + "-" + label;
    FILE *f = fopen((base_ + ".pkts").c_str(), "wb");
    if (!f) {
        log_warn("camera capture: %s.pkts: %s", base_.c_str(), strerror(errno));
        return;
    }
    fchmod(fileno(f), 0644);
    {
        std::lock_guard<std::mutex> lock(mu_);
        file_ = f;
        stats_ = PacketStats();
        full_ = false;
    }
    done_ = false;
    label_ = label;
    stream_ = stream;
    started_ = mono_ms;
    until_ = mono_ms + (int64_t)seconds * 1000;
    active_ = true;
    std::string err;
    if (!src_->start(stream, [this](const uint8_t *d, size_t n) { on_packet(d, n); }, &err)) {
        finish(("joining it failed: " + err).c_str(), mono_ms);
        return;
    }
    log_info("camera capture %s: joined %s for %d s, into %s.pkts", label.c_str(), stream.c_str(), seconds, base_.c_str());
}

void CameraCapture::on_packet(const uint8_t *d, size_t n)
{
    std::lock_guard<std::mutex> lock(mu_);
    if (!file_ || full_ || !d || !n) return;
    const uint8_t len[4] = {(uint8_t)(n >> 24), (uint8_t)(n >> 16), (uint8_t)(n >> 8), (uint8_t)n};
    if (fwrite(len, 1, 4, file_) != 4 || fwrite(d, 1, n, file_) != n) {
        full_ = true;
        done_ = true;
        return;
    }
    stats_.feed(d, n);
    if (stats_.bytes >= kMaxBytes || (stats_.idr && stats_.bytes >= kAfterIdrBytes)) {
        full_ = true;
        done_ = true;
    }
}

void CameraCapture::finish(const char *why, int64_t mono_ms)
{
    if (!active_) return;
    active_ = false;
    src_->stop();   /* no packet after this */
    PacketStats st;
    {
        std::lock_guard<std::mutex> lock(mu_);
        if (file_) {
            fclose(file_);
            file_ = nullptr;
        }
        st = stats_;
    }
    const double seconds = (double)(mono_ms > started_ ? mono_ms - started_ : 0) / 1000.0;
    last_summary_ = "camera capture " + label_ + " (" + stream_ + "): " + st.describe(seconds) + "; ended: " + why;
    log_info("%s", last_summary_.c_str());
    FILE *t = fopen((base_ + ".txt").c_str(), "w");
    if (t) {
        fchmod(fileno(t), 0644);
        fprintf(t, "%s\n", last_summary_.c_str());
        fclose(t);
    }
    prune();
}

void CameraCapture::prune()
{
    DIR *dir = opendir(cfg_.dir.c_str());
    if (!dir) return;
    std::vector<std::pair<std::string, std::string>> files;   /* (seq padded to 20 digits, name) */
    std::set<std::string> seqs;
    while (dirent *e = readdir(dir)) {
        const std::string name = e->d_name;
        if (name.compare(0, 7, "camera-") != 0 || !(ends_with(name, ".pkts") || ends_with(name, ".txt"))) continue;
        const size_t dash = name.find('-', 7);
        if (dash == std::string::npos) continue;
        const std::string seq = name.substr(7, dash - 7);
        if (!all_digits(seq, 20)) continue;
        const std::string key = std::string(20 - seq.size(), '0') + seq;
        files.push_back({key, name});
        seqs.insert(key);
    }
    closedir(dir);
    if (seqs.size() <= (size_t)kKeep) return;
    std::set<std::string> keep;
    auto it = seqs.end();
    for (int i = 0; i < kKeep; i++) keep.insert(*--it);
    for (const auto &f : files)
        if (!keep.count(f.first)) unlink((cfg_.dir + "/" + f.second).c_str());
}

}  // namespace woc
