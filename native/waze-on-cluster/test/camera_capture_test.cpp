// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Jeffrey Lee
/* Host tests of the camera capture (camera_capture.h): what PacketStats reads
 * of RTP (single NAL units, STAP-A, FU-A, gaps, padding, an extension) and of
 * Annex-B packets, the request file, and a capture through a fake source:
 * the request there at the start not taken, a new one taken once, the
 * packets' file and the summary, the byte and time limits, a request too old,
 * a stream that is not a media-bus one, a join that fails, and the folder
 * keeping the two newest captures. */
#include "../src/camera_capture.h"

#include <dirent.h>
#include <stdlib.h>
#include <sys/stat.h>
#include <unistd.h>

#include <cstdio>
#include <cstring>
#include <fstream>
#include <set>
#include <sstream>
#include <string>
#include <vector>

using namespace woc;

static int failures;

#define CHECK(cond) do { if (!(cond)) { std::printf("FAIL %s:%d: %s\n", __FILE__, __LINE__, #cond); failures++; } } while (0)

typedef std::vector<uint8_t> Bytes;

/* The phone's 1920x900 High@4.2 SPS (sps_info_test.cpp's golden one). */
static const Bytes kSps = {0x27, 0x64, 0x00, 0x2a, 0xac, 0x13, 0x14, 0x50, 0x1e, 0x01, 0xcf, 0xe7, 0x9b,
                           0x80, 0x86, 0x83, 0x03, 0x68, 0x22, 0x11, 0x96};

static Bytes rtp(uint16_t seq, uint32_t ts, const Bytes &payload, uint8_t first = 0x80)
{
    Bytes p = {first, 96, (uint8_t)(seq >> 8), (uint8_t)seq, (uint8_t)(ts >> 24), (uint8_t)(ts >> 16), (uint8_t)(ts >> 8),
               (uint8_t)ts, 0x12, 0x34, 0x56, 0x78};
    p.insert(p.end(), payload.begin(), payload.end());
    return p;
}

static bool contains(const std::string &s, const std::string &part) { return s.find(part) != std::string::npos; }

static std::string read_file(const std::string &path)
{
    std::ifstream f(path, std::ios::binary);
    std::stringstream ss;
    ss << f.rdbuf();
    return ss.str();
}

static std::set<std::string> names(const std::string &dir)
{
    std::set<std::string> out;
    if (DIR *d = opendir(dir.c_str())) {
        while (dirent *e = readdir(d))
            if (e->d_name[0] != '.') out.insert(e->d_name);
        closedir(d);
    }
    return out;
}

static void test_stats()
{
    PacketStats s;
    s.feed(rtp(10, 1000, kSps).data(), rtp(10, 1000, kSps).size());                         /* SPS */
    const Bytes stap = {24, 0, 2, 0x28, 0xee, 0, 3, 0x06, 0x05, 0x01};                         /* STAP-A: PPS, SEI */
    s.feed(rtp(11, 1000, stap).data(), rtp(11, 1000, stap).size());
    const Bytes fu_start = {0x7c, 0x85, 0xaa, 0xbb};                                           /* FU-A start of an IDR */
    s.feed(rtp(12, 1000, fu_start).data(), rtp(12, 1000, fu_start).size());
    const Bytes fu_mid = {0x7c, 0x05, 0xcc};                                                   /* its middle: not counted */
    s.feed(rtp(13, 1000, fu_mid).data(), rtp(13, 1000, fu_mid).size());
    const Bytes slice = {0x41, 0x9a, 0x00};
    s.feed(rtp(16, 4000, slice).data(), rtp(16, 4000, slice).size());                         /* 2 lost, a new picture */
    Bytes padded = rtp(17, 4000, {0x41, 0x9b, 0x00, 0x00, 0x02}, 0xa0);                        /* padding: 2 bytes */
    s.feed(padded.data(), padded.size());
    Bytes ext = {0x90, 96, 0, 18, 0, 0, 0x0f, 0xa0, 1, 2, 3, 4, 0xbe, 0xde, 0, 1, 9, 9, 9, 9, 0x41, 0x9c};
    s.feed(ext.data(), ext.size());                                                            /* an extension */
    const Bytes junk = {0x47, 0x40, 0x11, 0x10, 0x00};                                         /* neither */
    s.feed(junk.data(), junk.size());
    const Bytes annexb = {0, 0, 0, 1, 0x67, 0x42, 0, 0, 1, 0x68, 0xce, 0, 0, 1, 0x65, 0x88};
    s.feed(annexb.data(), annexb.size());
    CHECK(s.packets == 9);
    CHECK(s.rtp == 7 && s.annexb == 1);
    CHECK(s.first_pt == 96 && s.first_ssrc == 0x12345678);
    CHECK(s.seq_gaps == 2);
    CHECK(s.pictures == 2);
    CHECK(s.nal[7] == 2 && s.nal[8] == 2 && s.nal[6] == 1 && s.nal[5] == 2 && s.nal[1] == 3);
    CHECK(s.idr);
    CHECK(s.sps == kSps);
    CHECK(s.sei_hex == "060501");
    CHECK(s.min_size == 5 && s.max_size == 33);
    const std::string d = s.describe(2.0);
    CHECK(contains(d, "9 packets, "));
    CHECK(contains(d, "; RTP: 7 of them, payload type 96, SSRC 0x12345678, 2 sequence numbers missing, 2 pictures"));
    CHECK(contains(d, "; Annex-B: 1 of them"));
    CHECK(contains(d, "; NAL units: slice 3, IDR 2, SEI 1, SPS 2, PPS 2"));
    CHECK(contains(d, "; SPS: High (profile_idc 100) level 4.2, 1920x900,"));
    CHECK(contains(d, "; first packet: 8060000a000003e812345678" ));
    CHECK(contains(d, "; first SEI: 060501"));

    PacketStats none;
    CHECK(none.describe(1.0) == "0 packets, 0 bytes in 1.0 s (0 KB/s), sizes 0..0 (avg 0)");
    PacketStats other;
    other.feed(junk.data(), junk.size());
    CHECK(contains(other.describe(1.0), "; neither RTP nor Annex-B; NAL units: none; first packet: 4740111000"));
}

static void test_request()
{
    std::map<std::string, std::string> m;
    CHECK(CameraCapture::parse_request("{\"seq\":\"12\",\"stream\":\"media_transport.avb_streaming.1\",\"seconds\":8,\"label\":\"a\\\"b\"}\n", &m));
    CHECK(m["seq"] == "12" && m["stream"] == "media_transport.avb_streaming.1" && m["seconds"] == "8" && m["label"] == "a\"b");
    std::map<std::string, std::string> e;
    CHECK(CameraCapture::parse_request(" {} ", &e) && e.empty());
    std::map<std::string, std::string> bad;
    CHECK(!CameraCapture::parse_request("", &bad));
    CHECK(!CameraCapture::parse_request("{\"seq\":}", &bad));
    CHECK(!CameraCapture::parse_request("{\"seq\":\"1\"} x", &bad));
    CHECK(!CameraCapture::parse_request("{\"seq\":\"1\"", &bad));
    CHECK(!CameraCapture::parse_request("[1]", &bad));
}

struct FakeSource : PacketSource {
    Sink sink;
    std::string stream;
    bool fail = false;
    int starts = 0, stops = 0;
    bool start(const std::string &s, const Sink &k, std::string *err) override
    {
        starts++;
        stream = s;
        if (fail) {
            *err = "no such stream";
            return false;
        }
        sink = k;
        return true;
    }
    void stop() override
    {
        stops++;
        sink = nullptr;
    }
    void send(const Bytes &p) { if (sink) sink(p.data(), p.size()); }
};

static void write_request(const std::string &path, const std::string &seq, int64_t at, const std::string &stream = "media_transport.avb_streaming.1",
                          const std::string &label = "left-3", const std::string &seconds = "8")
{
    std::ofstream f(path, std::ios::trunc);
    f << "{\"seq\":\"" << seq << "\",\"stream\":\"" << stream << "\",\"label\":\"" << label << "\",\"seconds\":\"" << seconds
      << "\",\"at\":\"" << at << "\"}";
}

static void test_capture()
{
    char tmpl[] = "/tmp/woc-camera-XXXXXX";
    const char *root = mkdtemp(tmpl);
    CHECK(root != nullptr);
    if (!root) return;
    const std::string req = std::string(root) + "/camera-capture.req";
    const std::string dir = std::string(root) + "/camera";
    const int64_t wall = 1767000000000LL;
    FakeSource src;
    CameraCapture cap({req, dir}, &src);

    // the request there when the render starts: seen, not taken
    write_request(req, "100", wall);
    cap.poll(0, wall);
    CHECK(!cap.active() && src.starts == 0);
    // a new one: not read again within a second, then taken once
    write_request(req, "101", wall + 500, "media_transport.avb_streaming.1", "left/3 ü", "4");
    cap.poll(500, wall + 500);
    CHECK(!cap.active());
    cap.poll(1000, wall + 1000);
    CHECK(cap.active() && src.starts == 1 && src.stream == "media_transport.avb_streaming.1");
    src.send(rtp(1, 90000, kSps));
    src.send(rtp(2, 90000, {0x65, 0x88, 0x84}));
    cap.poll(2000, wall + 2000);
    CHECK(cap.active());
    cap.poll(5000, wall + 5000);   // its 4 s are up
    CHECK(!cap.active() && src.stops == 1);
    CHECK(names(dir) == std::set<std::string>({"camera-101-left3.pkts", "camera-101-left3.txt"}));
    const std::string pk = read_file(dir + "/camera-101-left3.pkts");
    const Bytes p1 = rtp(1, 90000, kSps), p2 = rtp(2, 90000, {0x65, 0x88, 0x84});
    std::string want;
    want += std::string("\0\0\0", 3) + (char)p1.size() + std::string(p1.begin(), p1.end());
    want += std::string("\0\0\0", 3) + (char)p2.size() + std::string(p2.begin(), p2.end());
    CHECK(pk == want);
    const std::string txt = read_file(dir + "/camera-101-left3.txt");
    CHECK(contains(txt, "camera capture left3 (media_transport.avb_streaming.1): 2 packets, "));
    CHECK(contains(txt, "NAL units: IDR 1, SPS 1"));
    CHECK(contains(txt, "; ended: its time is up\n"));
    CHECK(cap.last_summary() + "\n" == txt);
    // the same request again: not taken; one too old, one not of the bus: not taken
    cap.poll(7000, wall + 7000);
    CHECK(src.starts == 1);
    write_request(req, "102", wall - 120000);
    cap.poll(8000, wall + 8000);
    write_request(req, "103", wall + 9000, "/etc/passwd");
    cap.poll(9000, wall + 9000);
    write_request(req, "x1", wall + 10000);
    cap.poll(10000, wall + 10000);
    CHECK(src.starts == 1 && !cap.active());
    // enough bytes: ended at the next poll, before its time
    write_request(req, "104", wall + 11000, "media_transport.avb_streaming.1", "right-4", "15");
    cap.poll(11000, wall + 11000);
    CHECK(cap.active() && src.starts == 2);
    Bytes big = rtp(5, 1, Bytes(60000, 0x41));
    big[12] = 0x65;   // an IDR
    for (int i = 0; i < 110 && src.sink; i++) src.send(big);
    cap.poll(11100, wall + 11100);
    CHECK(!cap.active());
    CHECK(contains(cap.last_summary(), "; ended: enough bytes"));
    struct stat st;
    CHECK(stat((dir + "/camera-104-right-4.pkts").c_str(), &st) == 0 && (uint64_t)st.st_size >= CameraCapture::kAfterIdrBytes &&
          (uint64_t)st.st_size < CameraCapture::kAfterIdrBytes + 70000);
    // a join that fails: said, and the folder keeps the two newest captures
    src.fail = true;
    write_request(req, "105", wall + 12000, "media_transport.avb_streaming.1", "", "5");
    cap.poll(12000, wall + 12000);
    CHECK(!cap.active());
    CHECK(contains(cap.last_summary(), "camera capture camera (media_transport.avb_streaming.1): 0 packets") &&
          contains(cap.last_summary(), "; ended: joining it failed: no such stream"));
    CHECK(names(dir) == std::set<std::string>({"camera-104-right-4.pkts", "camera-104-right-4.txt", "camera-105-camera.pkts",
                                               "camera-105-camera.txt"}));
    // no request file, no folder name: nothing
    unlink(req.c_str());
    write_request(req + ".x", "106", wall + 13000);
    CameraCapture off({"", dir}, &src);
    off.poll(20000, wall + 20000);
    CHECK(!off.active());

    for (const auto &n : names(dir)) unlink((dir + "/" + n).c_str());
    rmdir(dir.c_str());
    unlink((req + ".x").c_str());
    rmdir(root);
}

int main()
{
    test_stats();
    test_request();
    test_capture();
    if (failures) {
        std::printf("%d failed\n", failures);
        return 1;
    }
    std::printf("ok   camera capture: packets, request, capture\n");
    return 0;
}
