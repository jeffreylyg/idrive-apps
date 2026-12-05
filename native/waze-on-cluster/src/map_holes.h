// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Jeffrey Lee
/* See-through holes in the fullscreen map (waze-on-cluster.conf
 * `fullscreen_holes`): the parts of the whole-cluster panel where the map is
 * not drawn, so the cluster's own gauges under the panel show there (its
 * scale rings, numbers, speed and rev readouts, the bottom bar), as on a
 * cluster whose map is drawn under its gauges.
 *
 * A hole is a shape in the panel's pixels (from its top-left):
 *   rect:X,Y,W,H[,R]          a rectangle, its corners rounded by R
 *   ellipse:X,Y,W,H           the ellipse in that box
 *   ring:X,Y,W,H,T[,A0,A1]    the band T wide inside that ellipse's edge,
 *                             from A0 to A1 degrees clockwise from the top
 *                             (0,360 by default: all of it)
 *   kombi4[:F]                everything outside the KOMBI4 cluster's bezel,
 *                             above the dials' tops and below the bottom
 *                             bar's top (the map shown inside that outline
 *                             only: a band, y 86-606 in the middle), the
 *                             outline fading inwards over F pixels at the
 *                             sides and 0.85 F above and below (F 28-160).
 *                             Without F the fade is the setting
 *                             fullscreen_fade (52 by default), which Maps
 *                             on cluster's Fullscreen fade width
 *                             changes while the map shows (holes_set_fade);
 *                             with F it stays F
 *   center[:F]                everything outside a map centred between the
 *                             dials (x about 492-1428 at mid-height,
 *                             narrower above and below, y 120-600) and the
 *                             cluster's own speed readout left of it (a
 *                             pocket about 244x108 round 538,378), the
 *                             outline fading inwards over 0.65 F (22-110
 *                             pixels; F 28-160, 96 by default)
 * separated by ";". The others' edges fade over `feather` pixels, centred on
 * the shape's edge.
 *
 * kombi4 is the outline of Cockpit+'s fullview_dials mode as its 0.9.22 has
 * it (github.com/Hyperionism/idrive7-cockpit-plus, GPL-3.0; calibrated on a
 * G20's KOMBI4), with that version's default fade: the map runs under the
 * dial faces in a band, while the scale numbers, the outer readouts, the
 * cluster's top and bottom bar and the gear window (x 1380-1460 from y 656,
 * which the cluster blacks out when a scene covers it) stay clear. Its
 * shader also widens the fade where the map's picture is bright (a day
 * map), pixel by pixel: the sides' by up to 35 %, the top's to 1.1 F. So
 * kombi4 has two masks: the one a dark pixel takes and the one a bright
 * pixel takes (hole_mask_in's bright), which a renderer that takes a
 * video's second mask mixes by each pixel's brightness as that shader does
 * (cluster-render PROTOCOL.md "Masked videos", u_mask_day); one that does
 * not draws the dark pixels' at any brightness. center is
 * its center_panel mode's outline, as it is while driving: the dials, the
 * outer readouts and the speed readout clear.
 *
 * The mask is made on the head unit (hole_mask_in), over the map's quad at
 * half its size, one byte a pixel: 255 where the map is not drawn, 0 where
 * it is. The map's own video layer samples it (cluster-render's masked
 * videos, MapFeed): its picture is see-through there, drawing nothing, so
 * the gauges the cluster drew first stay as they are. */
#ifndef WOC_MAP_HOLES_H
#define WOC_MAP_HOLES_H

#include <stdint.h>

#include <string>
#include <vector>

namespace woc {

struct Hole {
    enum Kind { Rect, Ellipse, Ring, Kombi4, Center } kind = Rect;
    float x = 0, y = 0, w = 0, h = 0;
    float r = 0;               /* rect: corner radius; ring: the band's width; kombi4, center: its fade */
    float a0 = 0, a1 = 360;    /* ring: from, to, degrees clockwise from the top */
    bool fixed = false;        /* kombi4: its fade was given (kombi4:F), so the setting leaves it */
    bool operator==(const Hole &o) const
    {
        return kind == o.kind && x == o.x && y == o.y && w == o.w && h == o.h && r == o.r && a0 == o.a0 &&
               a1 == o.a1 && fixed == o.fixed;
    }
};

/* kombi4's fade (and center's F): from, to, and kombi4's without one. */
const unsigned kFadeMin = 28, kFadeMax = 160, kFadeDefault = 52;

/* At most this many holes. */
const size_t kMaxHoles = 32;

/* Parses text (the shapes above) into *out. Returns null, or why it cannot be
 * used (the shape it is about named); *out is then empty. Empty text: no
 * holes. */
const char *parse_holes(const std::string &text, std::vector<Hole> *out, std::string *why);

/* How much of the pixel at x, y (panel pixels, its centre) is a hole: 0-1.
 * bright: for a pixel of the picture as bright as a day map's (kombi4's
 * wider fade; every other shape's is the same). */
float hole_cover(const std::vector<Hole> &holes, float feather, float x, float y, bool bright = false);

/* Whether the holes are others for a bright pixel of the picture than for a
 * dark one (kombi4 among them): a second mask is worth making then. */
bool holes_bright(const std::vector<Hole> &holes);

/* The setting fullscreen_fade: every kombi4 hole without a fade of its own
 * (kombi4, not kombi4:F) fades over fade pixels from now on (held to
 * kFadeMin-kFadeMax). Returns whether any hole took it. */
bool holes_set_fade(std::vector<Hole> *holes, unsigned fade);
/* Whether a hole takes that setting. */
bool holes_take_fade(const std::vector<Hole> &holes);

/* The mask of holes on a tw x th panel, at half its size (tw/2 x th/2, one
 * byte a pixel, 255 a hole), each byte the cover at its 2x2 pixels' centre. */
std::vector<uint8_t> hole_mask(const std::vector<Hole> &holes, float feather, uint32_t tw, uint32_t th);

/* The mask of holes over the panel's rect at x, y, w x h, mw x mh bytes:
 * each the cover at the centre of the part of the rect it stands for (a
 * picture's mask, stretched over it). hole_mask is the whole panel's.
 * bright: the mask the picture's bright pixels take (hole_cover's). */
std::vector<uint8_t> hole_mask_in(const std::vector<Hole> &holes, float feather, float x, float y, float w,
                                  float h, uint32_t mw, uint32_t mh, bool bright = false);

}  // namespace woc

#endif
