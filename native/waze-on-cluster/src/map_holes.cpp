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

/* How much of the panel pixel at x, y is outside the KOMBI4 bezel's
 * outline (map_holes.h kombi4, after Cockpit+'s calibration): 0 well inside,
 * rising to 1 at the outline over the fade f (wider towards the sides). The
 * outline: its half width about the panel's centre line (960) as a curve of
 * the height above and below the middle (360), the top at 20 over the
 * centre rising to a brow from 104 at the sides, the bottom at 664 over the
 * centre and 599 at the sides; corners joined smoothly. */
float kombi4_cover(float f, float x, float y)
{
    const float ax = std::fabs(x - 960);
    float half, dhalf;
    if (y <= 360) {
        const float u = std::min(1.4f, std::max(0.0f, (360 - y) / 237)), su = std::sqrt(std::max(u, 0.0001f)), u2 = u * u;
        half = 808 - 191.2f * u * su + 41.3f * u2 * su - 108.2f * u2 * u2;
        dhalf = (191.2f * 1.5f * su - 41.3f * 2.5f * u * su + 108.2f * 4 * u2 * u) / 237;
    } else {
        const float v = std::min(1.4f, std::max(0.0f, (y - 360) / 239)), sv = std::sqrt(std::max(v, 0.0001f));
        half = 808 - 121.7f * v * sv - 34.6f * v * v * sv;
        dhalf = (-121.7f * 1.5f * sv - 34.6f * 2.5f * v * sv) / 239;
    }
    const float side = (ax - half) / std::sqrt(1 + dhalf * dhalf);
    const float tb = std::min(1.4f, std::max(0.0f, (ax - 265) / 283));
    const float brow = 104 + 19 * tb * tb, dbrow = 38 * tb / 283;
    const float kc = smoothstep(155, 265, ax), tc = std::min(1.0f, std::max(0.0f, (ax - 155) / 110));
    const float dkc = 6 * tc * (1 - tc) / 110;
    const float top_y = 20 + (brow - 20) * kc, dtop = (brow - 20) * dkc + dbrow * kc;
    const float top = (top_y - y) / std::sqrt(1 + dtop * dtop);
    const float kb = smoothstep(320, 490, ax), tbt = std::min(1.0f, std::max(0.0f, (ax - 320) / 170));
    const float dkb = 6 * tbt * (1 - tbt) / 170;
    const float bot_y = 664 - 65 * kb, dbot = -65 * dkb;
    const float bot = (y - bot_y) / std::sqrt(1 + dbot * dbot);
    float sd = -smin(-side, -top, 28);
    sd = -smin(-sd, -bot, 32);
    const float fe = f * (0.50f + 0.42f * smoothstep(160, 290, ax) + 0.28f * smoothstep(290, 560, ax));
    return smoothstep(-fe, 0, sd);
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
            h.r = 96;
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

float hole_cover(const std::vector<Hole> &holes, float feather, float x, float y)
{
    float cover = 0;
    for (const Hole &h : holes) {
        if (h.kind == Hole::Kombi4 || h.kind == Hole::Center) {
            cover = std::max(cover, h.kind == Hole::Kombi4 ? kombi4_cover(h.r, x, y) : center_cover(h.r, x, y));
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
                                  float h, uint32_t mw, uint32_t mh)
{
    std::vector<uint8_t> m((size_t)mw * mh, 0);
    if (holes.empty() || !mw || !mh)
        return m;
    const float sx = w / mw, sy = h / mh;
    for (uint32_t j = 0; j < mh; j++)
        for (uint32_t i = 0; i < mw; i++)
            m[(size_t)j * mw + i] =
                (uint8_t)std::lround(255 * hole_cover(holes, feather, x + (i + 0.5f) * sx, y + (j + 0.5f) * sy));
    return m;
}

}  // namespace woc
