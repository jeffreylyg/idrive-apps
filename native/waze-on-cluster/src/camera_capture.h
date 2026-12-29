// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Jeffrey Lee
/* (this fork) CameraCapture: a few seconds of a camera's picture stream on
 * BMW's media bus, for the diagnostics, asked for by the Cockpit widgets
 * app's camera test (apps/jeffreylyg_cockpit camera_test.js). That app asks
 * the camera unit (ICAM2Proxy) for a view of its drive-recorder stream, then
 * writes a request file (camera_capture_request in waze-on-cluster.conf):
 *
 *   {"seq":"<n>","stream":"media_transport.avb_streaming.1","label":"left-3","seconds":"8","at":"<unix ms>"}
 *
 * poll() reads it at most once every kReadEveryMs. A request with a new seq,
 * written within kFreshMs of now (by "at"), starts a capture: the stream is
 * joined as one more receiver (PacketSource: the AVB bridge on the car) and
 * each bus packet goes to <dir>/camera-<seq>-<label>.pkts as a 4-byte
 * big-endian length and its bytes, until the request's seconds (at most
 * kMaxSeconds), kAfterIdrBytes once an IDR was seen, or kMaxBytes. The
 * request there when the render starts counts as seen. A capture's summary
 * (PacketStats) goes to the log and to <dir>/camera-<seq>-<label>.txt; the
 * folder keeps the kKeep newest captures. Save logs (collect-logs.sh) adds
 * them to its archive as they are, not scrubbed: they hold no text, only a
 * few seconds of the camera's picture.
 *
 * The stream name must be a media-bus stream (media_transport.avb_streaming.
 * and a number); the label keeps letters, digits and '-'. Not thread-safe
 * but for the source's packets, which come on its own thread. */
#ifndef WOC_CAMERA_CAPTURE_H
#define WOC_CAMERA_CAPTURE_H

#include <stddef.h>
#include <stdint.h>
#include <stdio.h>

#include <atomic>
#include <functional>
#include <map>
#include <mutex>
#include <string>
#include <vector>

namespace woc {

/* What a capture's packets are: their sizes, whether they are RTP (RFC 3550)
 * and which H.264 NAL units they carry (single NAL units, each of a STAP-A's
 * and an FU-A's start; or after each start code of a packet that is an
 * Annex-B byte stream), the first SPS and SEI. */
struct PacketStats {
    uint64_t packets = 0, bytes = 0;
    uint32_t min_size = 0, max_size = 0;
    uint64_t rtp = 0, annexb = 0;    /* packets that look like RTP; like an Annex-B stream */
    int first_pt = -1;               /* the first RTP packet's payload type and SSRC */
    uint32_t first_ssrc = 0;
    uint64_t seq_gaps = 0;           /* RTP sequence numbers missing */
    uint64_t pictures = 0;           /* RTP timestamp changes, plus one */
    uint64_t nal[32] = {0};          /* NAL units by type */
    bool idr = false;
    std::vector<uint8_t> sps;        /* the first SPS NAL unit, from its header byte */
    std::string first_hex;           /* the first packet's first 32 bytes */
    std::string sei_hex;             /* the first SEI NAL unit's first 48 bytes */

    void feed(const uint8_t *d, size_t n);
    /* "N packets, B bytes in S s (...)" over seconds */
    std::string describe(double seconds) const;

private:
    void nal_unit(const uint8_t *nal, size_t n);
    bool have_seq_ = false, have_ts_ = false;
    uint16_t last_seq_ = 0;
    uint32_t last_ts_ = 0;
};

/* Where the packets come from: the AVB bridge on the car (main.cpp), a fake
 * in the tests. sink is called on the source's thread; stop() returns once
 * no call is under way. */
class PacketSource {
public:
    using Sink = std::function<void(const uint8_t *, size_t)>;
    virtual ~PacketSource() {}
    virtual bool start(const std::string &stream, const Sink &sink, std::string *err) = 0;
    virtual void stop() = 0;
};

struct CameraCaptureConfig {
    std::string request_path;   /* "": no capture */
    std::string dir;
};

class CameraCapture {
public:
    static const int kMaxSeconds = 15;
    static const int kDefaultSeconds = 8;
    static const uint64_t kAfterIdrBytes = 6u << 20;
    static const uint64_t kMaxBytes = 8u << 20;
    static const int kKeep = 2;
    static const int64_t kFreshMs = 60000;
    static const int64_t kReadEveryMs = 1000;

    CameraCapture(const CameraCaptureConfig &cfg, PacketSource *src) : cfg_(cfg), src_(src) {}
    ~CameraCapture();

    /* From the main loop: takes a new request, ends a capture whose time or
     * bytes are up. mono_ms: the monotonic clock; wall_ms: the real time (the
     * request's "at" is the app's). */
    void poll(int64_t mono_ms, int64_t wall_ms);

    bool active() const { return active_; }
    const std::string &last_summary() const { return last_summary_; }

    /* The request file's fields ("" for one it lacks or that is not a string
     * or number); false when it is not a flat JSON object. */
    static bool parse_request(const std::string &text, std::map<std::string, std::string> *out);

private:
    void start(const std::string &seq, const std::string &stream, const std::string &label, int seconds, int64_t mono_ms);
    void finish(const char *why, int64_t mono_ms);
    void on_packet(const uint8_t *d, size_t n);
    void prune();

    CameraCaptureConfig cfg_;
    PacketSource *src_;
    bool primed_ = false;            /* the request there at the start read */
    std::string seen_seq_;
    int64_t read_at_ = -1;
    bool active_ = false;
    int64_t started_ = 0, until_ = 0;
    std::string label_, stream_, base_;
    std::string last_summary_;

    std::mutex mu_;                  /* file_, stats_ and full_, with the source's thread */
    FILE *file_ = nullptr;
    PacketStats stats_;
    bool full_ = false;
    std::atomic<bool> done_{false};
};

}  // namespace woc

#endif
