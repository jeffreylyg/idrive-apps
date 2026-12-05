// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Jeffrey Lee
#include "map_holes.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <sstream>

namespace woc {

namespace {

const float kPi = 3.14159265358979f;

/* Signed distance from the edge of an ellipse of radii rx, ry centred on
 * the origin (negative inside), near the edge: the radial overshoot scaled
 * by the smaller radius, enough for a fade of a few pixels. */
float ellipse_dist(float px, float py, float rx, float ry)
{
    if (rx <= 0 || ry <= 0)
        return 1e9f;
    const float k = std::sqrt((px * px) / (rx * rx) + (py * py) / (ry * ry));
    return (k - 1) * std::min(rx, ry);
}

float hole_dist(const Hole &h, float x, float y)
{
    const float cx = h.x + h.w / 2, cy = h.y + h.h / 2, px = x - cx, py = y - cy;
    switch (h.kind) {
    case Hole::Rect: {
        const float r = std::min(h.r, std::min(h.w, h.h) / 2);
        const float qx = std::fabs(px) - (h.w / 2 - r), qy = std::fabs(py) - (h.h / 2 - r);
        const float ox = std::max(qx, 0.0f), oy = std::max(qy, 0.0f);
        return std::sqrt(ox * ox + oy * oy) + std::min(std::max(qx, qy), 0.0f) - r;
    }
    case Hole::Ellipse:
        return ellipse_dist(px, py, h.w / 2, h.h / 2);
    case Hole::Kombi4:   /* their own covers (kombi4_cover, center_cover) */
    case Hole::Center:
        return 1e9f;
    case Hole::Ring: {
        const float rx = h.w / 2, ry = h.h / 2;
        float d = std::max(ellipse_dist(px, py, rx, ry), -ellipse_dist(px, py, rx - h.r, ry - h.r));
        const float span = h.a1 - h.a0;
        if (span < 360) {
            /* degrees clockwise from the top, the panel's y down; the
             * distance along the band to the arc's nearer end, negative
             * within the arc, so its ends fade as its edges do */
            const float a = std::atan2(px, -py) * 180 / kPi;
            const float from = std::fmod(std::fmod(a - h.a0, 360.0f) + 360.0f, 360.0f);
            const float deg = from <= span ? -std::min(from, span - from) : std::min(from - span, 360 - from);
            d = std::max(d, deg * kPi / 180 * std::sqrt(px * px + py * py));
        }
        return d;
    }
    }
    return 1e9f;
}

float smoothstep(float e0, float e1, float x)
{
    const float t = std::min(1.0f, std::max(0.0f, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
}

/* A smooth minimum of a and b over k. */
float smin(float a, float b, float k)
{
    const float h = std::min(1.0f, std::max(0.0f, 0.5f + 0.5f * (b - a) / k));
    return b + (a - b) * h - k * h * (1 - h);
}

float clampf(float v, float lo, float hi)
{
    return std::min(hi, std::max(lo, v));
}

/* How much of the panel pixel at x, y is outside the KOMBI4 bezel's
 * outline (map_holes.h kombi4): Cockpit+ 0.9.22's fullscreen mask (the
 * mask_mode 1 its native/fullview-patch.js puts into cluster-render's video
 * shaders), sum for sum, as it is over a dark map. 0 well inside, rising to
 * 1 at the outline over the fade f at the sides and 0.85 f above and below
 * (24-92 and 28-64 pixels). The outline: its half width about the panel's
 * centre line (960) as a curve of the height above and below the middle
 * (360), 808 there; the top at 86 over the centre, falling to 112 at 560
 * either side; the bottom at 606 over the centre, 598 from 560 either side;
 * the three joined smoothly, each measured in its own fade.
 *
 * Cockpit+'s shader also widens the fade over a bright (day) map, by the
 * brightness of each pixel of the picture (its dayBoost, 0 to 1): the
 * sides' to (1 + 0.35 dayBoost) f, the top's to (0.85 + 0.25 dayBoost) f;
 * and its last sum takes up to 35 % more off a bright pixel's alpha inside
 * the fade. bright: the cover with the boost whole, before that last sum:
 * the mask a renderer mixes with the dark pixels' by each pixel's
 * brightness, doing the last sum itself (cluster-render's u_mask_day). */
float kombi4_cover(float f, float x, float y, bool bright)
{
    const float ax = std::fabs(x - 960), day = bright ? 1.0f : 0.0f;
    /* The shader skips its sums well inside (ax < 620 - 1.4 f, y from 112 +
     * 1.2 f to 598 - f) and draws the map whole there. That box is sized
     * for a dark pixel at its default fade, where the sums give the same.
     * For a bright pixel, and at a fade under about 40, they do not at the
     * box's upper corners, and the shader's map has a step there (up to 11
     * % of a bright pixel's opacity at fade 52). A mask made once has no
     * use for the short cut: the sums everywhere, no step. */
    float half, inv_sec;
    if (y <= 360) {
        const float u = clampf((360 - y) / 237, 0, 1.4f);
        half = 808 + u * (-42.11f + u * (-230.84f + u * (172.68f - 157.64f * u)));
        inv_sec = clampf(0.9935f + u * (-0.4654f - 0.1617f * u), 0.25f, 1);
    } else {
        const float v = clampf((y - 360) / 239, 0, 1.4f);
        half = 808 + v * (-30.44f + v * (-144.06f + 18.44f * v));
        inv_sec = clampf(1.0045f + v * (-0.3488f + 0.0061f * v), 0.60f, 1);
    }
    const float side = (ax - half) * inv_sec;
    const float tt = clampf(ax / 560, 0, 1.4f), top = (86 + 26 * tt * tt) - y;
    const float tb = clampf(ax / 560, 0, 1), bot = y - (606 - 8 * tb * tb);
    const float f_side = f * (1 + 0.35f * day);
    const float f_top = clampf(f * (0.85f + 0.25f * day), 24, 92), f_bot = clampf(f * 0.85f, 28, 64);
    /* each distance in its own fade, the largest of the three, smoothly */
    float nd = -smin(-(side / f_side), -(top / f_top), 0.45f);
    nd = -smin(-nd, -(bot / f_bot), 0.45f);
    return smoothstep(-1, 0, nd);
}

/* How much of the panel pixel at x, y is outside the centred map's outline
 * (map_holes.h center, after Cockpit+'s center_panel mode while driving): 0
 * well inside, rising to 1 at the outline over 0.65 f (22-110 pixels). The
 * outline: its half width about the centre line 468 at mid-height (360),
 * 132 less at 240 above and below, cut at y 120 and 600, corners joined
 * smoothly; and a rounded box about the cluster's speed readout left of the
 * map (102x34 either side of 538,378, rounded by 20), clear, its edge fading
 * outwards. */
float center_cover(float f, float x, float y)
{
    const float ax = std::fabs(x - 960), dy = (y - 360) / 240;
    const float half = 468 - 132 * dy * dy, dhalf = -264 * dy / 240;
    const float side = (ax - half) / std::sqrt(1 + dhalf * dhalf);
    float sd = -smin(-side, -(120 - y), 30);
    sd = -smin(-sd, -(y - 600), 30);
    const float fc = std::min(110.0f, std::max(22.0f, f * 0.65f));
    const float cover = smoothstep(-fc, 0, sd);
    const float qx = std::fabs(x - 538) - 102, qy = std::fabs(y - 378) - 34;
    const float ox = std::max(qx, 0.0f), oy = std::max(qy, 0.0f);
    const float speed = std::sqrt(ox * ox + oy * oy) + std::min(std::max(qx, qy), 0.0f) - 20;
    const float clear = 1 - smoothstep(0, std::min(56.0f, std::max(22.0f, fc * 0.65f)), speed);
    return std::max(cover, clear);
}

bool numbers(const std::string &s, std::vector<float> *out)
{
    out->clear();
    std::stringstream ss(s);
    std::string n;
    while (std::getline(ss, n, ',')) {
        char *end = nullptr;
        const float v = std::strtof(n.c_str(), &end);
        if (n.empty() || *end || !std::isfinite(v))
            return false;
        out->push_back(v);
    }
    return true;
}

}  // namespace

const char *parse_holes(const std::string &text, std::vector<Hole> *out, std::string *why)
{
    out->clear();
    std::stringstream ss(text);
    std::string item;
    std::vector<float> v;
    while (std::getline(ss, item, ';')) {
        item.erase(std::remove_if(item.begin(), item.end(), [](char c) { return c == ' ' || c == '\t'; }),
                   item.end());
        if (item.empty())
            continue;
        const size_t colon = item.find(':');
        const std::string kind = item.substr(0, colon);
        Hole h;
        const char *err = nullptr;
        if (kind == "kombi4" || kind == "center") {
            h.kind = kind == "kombi4" ? Hole::Kombi4 : Hole::Center;
            h.r = kind == "kombi4" ? (float)kFadeDefault : 96;
            /* kombi4:F keeps F whatever fullscreen_fade says (holes_set_fade) */
            h.fixed = kind == "kombi4" && colon != std::string::npos;
            if (colon != std::string::npos && (!numbers(item.substr(colon + 1), &v) || v.size() != 1))
                err = kind == "kombi4" ? "must be kombi4 or kombi4:F" : "must be center or center:F";
            else if (colon != std::string::npos && (v[0] < 28 || v[0] > 160))
                err = kind == "kombi4" ? "kombi4's fade must be 28 to 160 pixels" : "center's fade must be 28 to 160 pixels";
            else if (colon != std::string::npos)
                h.r = v[0];
            if (!err && out->size() == kMaxHoles)
                err = "too many holes (at most 32)";
            if (err) {
                *why = item + ": " + err;
                out->clear();
                return why->c_str();
            }
            out->push_back(h);
            continue;
        }
        if (colon == std::string::npos || !numbers(item.substr(colon + 1), &v)) {
            err = "must be rect:X,Y,W,H[,R], ellipse:X,Y,W,H, ring:X,Y,W,H,T[,A0,A1], kombi4[:F] or center[:F]";
        } else if (kind == "rect" && (v.size() == 4 || v.size() == 5)) {
            h.kind = Hole::Rect;
            h.r = v.size() == 5 ? v[4] : 0;
        } else if (kind == "ellipse" && v.size() == 4) {
            h.kind = Hole::Ellipse;
        } else if (kind == "ring" && (v.size() == 5 || v.size() == 7)) {
            h.kind = Hole::Ring;
            h.r = v[4];
            if (v.size() == 7) {
                h.a0 = v[5];
                h.a1 = v[6];
            }
            if (h.r <= 0 || h.r * 2 >= std::min(v[2], v[3]))
                err = "a ring's width must be more than 0 and less than half its box";
            else if (h.a1 <= h.a0 || h.a1 - h.a0 > 360)
                err = "a ring's angles must go up, by at most 360";
        } else {
            err = "must be rect:X,Y,W,H[,R], ellipse:X,Y,W,H, ring:X,Y,W,H,T[,A0,A1], kombi4[:F] or center[:F]";
        }
        if (!err) {
            h.x = v[0];
            h.y = v[1];
            h.w = v[2];
            h.h = v[3];
            if (h.w <= 0 || h.h <= 0 || h.w > 4096 || h.h > 4096 || std::fabs(h.x) > 4096 || std::fabs(h.y) > 4096)
                err = "its box must be 1 to 4096 wide and high, within 4096 of the panel";
            else if (h.kind == Hole::Rect && h.r < 0)
                err = "a rect's corner radius cannot be negative";
            else if (out->size() == kMaxHoles)
                err = "too many holes (at most 32)";
        }
        if (err) {
            *why = item + ": " + err;
            out->clear();
            return why->c_str();
        }
        out->push_back(h);
    }
    return nullptr;
}

bool holes_bright(const std::vector<Hole> &holes)
{
    for (const Hole &h : holes)
        if (h.kind == Hole::Kombi4)
            return true;
    return false;
}

bool holes_take_fade(const std::vector<Hole> &holes)
{
    for (const Hole &h : holes)
        if (h.kind == Hole::Kombi4 && !h.fixed)
            return true;
    return false;
}

bool holes_set_fade(std::vector<Hole> *holes, unsigned fade)
{
    const float f = (float)std::min(kFadeMax, std::max(kFadeMin, fade));
    bool any = false;
    for (Hole &h : *holes)
        if (h.kind == Hole::Kombi4 && !h.fixed) {
            h.r = f;
            any = true;
        }
    return any;
}

float hole_cover(const std::vector<Hole> &holes, float feather, float x, float y, bool bright)
{
    float cover = 0;
    for (const Hole &h : holes) {
        if (h.kind == Hole::Kombi4 || h.kind == Hole::Center) {
            cover = std::max(cover, h.kind == Hole::Kombi4 ? kombi4_cover(h.r, x, y, bright) : center_cover(h.r, x, y));
            if (cover >= 1)
                break;
            continue;
        }
        const float d = hole_dist(h, x, y);
        const float c = feather > 0 ? std::min(1.0f, std::max(0.0f, 0.5f - d / feather)) : (d <= 0 ? 1.0f : 0.0f);
        cover = std::max(cover, c);
        if (cover >= 1)
            break;
    }
    return cover;
}

std::vector<uint8_t> hole_mask(const std::vector<Hole> &holes, float feather, uint32_t tw, uint32_t th)
{
    return hole_mask_in(holes, feather, 0, 0, (float)(tw / 2 * 2), (float)(th / 2 * 2), tw / 2, th / 2);
}

std::vector<uint8_t> hole_mask_in(const std::vector<Hole> &holes, float feather, float x, float y, float w,
                                  float h, uint32_t mw, uint32_t mh, bool bright)
{
    std::vector<uint8_t> m((size_t)mw * mh, 0);
    if (holes.empty() || !mw || !mh)
        return m;
    const float sx = w / mw, sy = h / mh;
    for (uint32_t j = 0; j < mh; j++)
        for (uint32_t i = 0; i < mw; i++)
            m[(size_t)j * mw + i] =
                (uint8_t)std::lround(255 * hole_cover(holes, feather, x + (i + 0.5f) * sx, y + (j + 0.5f) * sy, bright));
    return m;
}

}  // namespace woc
