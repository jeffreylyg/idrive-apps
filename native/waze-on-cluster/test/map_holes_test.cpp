// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Jeffrey Lee
/* Host test of the fullscreen map's see-through holes (map_holes.h): each
 * shape read with its defaults, and a shape that cannot be used refused with
 * the shape named, leaving none; inside a shape covered, outside not, a
 * rect's rounded corner not; a ring's band only, and only within its angles,
 * which go clockwise from the top and may pass it; an edge half covered with
 * a fade and the fade's width linear across it, sharp without; overlapping
 * shapes the larger cover; the mask half the panel's size, sampled at each
 * 2x2's centre; the setting fullscreen_fade taken by a kombi4 without a
 * fade of its own (holes_set_fade); kombi4, the KOMBI4 bezel outline: the map under the middle
 * and the dial faces in a band, the corners, outer scale, the cluster's top,
 * its bottom bar and gear window clear, each pixel what Cockpit+ 0.9.22's
 * shader makes it, for a dark pixel of the map and, in the bright pixels'
 * mask, for one as bright as a day map's, its outline fading inwards over
 * its fade, symmetric;
 * center, the
 * map centred between the dials: the middle covered by the map, the dials,
 * top, bottom, gear window and the speed readout's pocket left of it clear,
 * its outline fading inwards, the pocket on the left only. */
#include <cmath>
#include <cstdio>
#include <string>
#include <vector>

#include "map_holes.h"

using namespace woc;

static int failures;

static void ok(const char *name, bool cond)
{
    std::printf("%-4s %s\n", cond ? "ok" : "FAIL", name);
    if (!cond)
        failures++;
}

static bool near(float a, float b, float eps = 0.02f)
{
    return std::fabs(a - b) <= eps;
}

static std::vector<Hole> parsed(const std::string &text)
{
    std::vector<Hole> h;
    std::string why;
    if (const char *e = parse_holes(text, &h, &why))
        std::printf("     (%s)\n", e);
    return h;
}

static const char *refused(const std::string &text)
{
    static std::string why;
    std::vector<Hole> h{Hole()};
    const char *e = parse_holes(text, &h, &why);
    return e && h.empty() ? e : nullptr;
}

int main()
{
    std::vector<Hole> h = parsed(" rect:10,20,300,100 ; ellipse:0,0,50,40;ring:100,100,400,300,30;"
                                 "ring:0,0,200,200,20,300,420;rect:0,0,100,100,25;");
    ok("five shapes read, spaces and an empty item ignored", h.size() == 5);
    ok("rect: its box, no corner radius",
       h.size() == 5 && h[0].kind == Hole::Rect && h[0].x == 10 && h[0].y == 20 && h[0].w == 300 && h[0].h == 100 &&
           h[0].r == 0);
    ok("ellipse", h.size() == 5 && h[1].kind == Hole::Ellipse && h[1].w == 50 && h[1].h == 40);
    ok("ring: its band, all of it by default",
       h.size() == 5 && h[2].kind == Hole::Ring && h[2].r == 30 && h[2].a0 == 0 && h[2].a1 == 360);
    ok("ring: its angles, past the top", h.size() == 5 && h[3].a0 == 300 && h[3].a1 == 420);
    ok("rect: a corner radius", h.size() == 5 && h[4].r == 25);
    ok("empty: no holes, not refused", parsed("").empty() && !refused(""));

    ok("a shape without its kind refused, the shape named",
       refused("10,20,30,40") && std::string(refused("10,20,30,40")).find("10,20,30,40: ") == 0);
    ok("an unknown kind refused", refused("square:0,0,10,10"));
    ok("too few or too many numbers refused", refused("rect:0,0,10") && refused("ellipse:0,0,10,10,5") &&
                                                  refused("ring:0,0,100,100") && refused("ring:0,0,100,100,10,20"));
    ok("a number that does not read refused", refused("rect:0,0,10,1x") && refused("rect:0,,10,10"));
    ok("an empty box refused", refused("rect:0,0,0,10") && refused("ellipse:0,0,10,-5"));
    ok("a ring as wide as half its box refused", refused("ring:0,0,100,100,50") && refused("ring:0,0,100,100,0"));
    ok("a ring's angles going down, or past a turn, refused",
       refused("ring:0,0,100,100,10,90,45") && refused("ring:0,0,100,100,10,0,400"));
    ok("a negative corner radius refused", refused("rect:0,0,10,10,-1"));
    std::string many;
    for (int i = 0; i < 33; i++)
        many += "rect:0,0,10,10;";
    ok("33 shapes refused, 32 taken", refused(many) && parsed(many.substr(15)).size() == 32);
    ok("one bad shape refuses all", refused("rect:0,0,10,10;rect:0,0"));

    const std::vector<Hole> r = parsed("rect:100,100,200,100");
    ok("rect sharp: inside covered, outside not", hole_cover(r, 0, 200, 150) == 1 && hole_cover(r, 0, 99, 150) == 0 &&
                                                      hole_cover(r, 0, 301, 150) == 0 && hole_cover(r, 0, 200, 99) == 0);
    ok("rect faded over 20 px: half on the edge, linear across, whole past it",
       near(hole_cover(r, 20, 100, 150), 0.5f) && near(hole_cover(r, 20, 105, 150), 0.75f) &&
           near(hole_cover(r, 20, 95, 150), 0.25f) && hole_cover(r, 20, 110, 150) == 1 &&
           hole_cover(r, 20, 90, 150) == 0);
    const std::vector<Hole> rr = parsed("rect:0,0,100,100,30");
    ok("a rounded rect: its corner not covered, its edge's middle covered",
       hole_cover(rr, 0, 3, 3) == 0 && hole_cover(rr, 0, 50, 1) == 1 && hole_cover(rr, 0, 12, 12) == 1);

    const std::vector<Hole> e = parsed("ellipse:0,0,200,100");
    ok("ellipse: its centre and inside its edge covered, its box's corner not",
       hole_cover(e, 0, 100, 50) == 1 && hole_cover(e, 0, 195, 50) == 1 && hole_cover(e, 0, 100, 2) == 1 &&
           hole_cover(e, 0, 10, 10) == 0 && hole_cover(e, 0, 201, 50) == 0);
    ok("ellipse faded: half on its edge", near(hole_cover(e, 10, 200, 50), 0.5f) && near(hole_cover(e, 10, 100, 0), 0.5f));

    /* a 400x400 ring 40 wide, centre 200,200 */
    const std::vector<Hole> g = parsed("ring:0,0,400,400,40");
    ok("ring: its band covered, inside it and outside not",
       hole_cover(g, 0, 200, 20) == 1 && hole_cover(g, 0, 380, 200) == 1 && hole_cover(g, 0, 200, 200) == 0 &&
           hole_cover(g, 0, 200, 50) == 0 && hole_cover(g, 0, 2, 2) == 0);
    /* from 9 o'clock (270) over the top to 3 o'clock (450 = 90) */
    const std::vector<Hole> arc = parsed("ring:0,0,400,400,40,270,450");
    ok("ring 270-450: the top, left and right of its band covered, the bottom not",
       hole_cover(arc, 0, 200, 20) == 1 && hole_cover(arc, 0, 20, 199) == 1 && hole_cover(arc, 0, 380, 199) == 1 &&
           hole_cover(arc, 0, 200, 380) == 0 && hole_cover(arc, 0, 60, 330) == 0);
    const std::vector<Hole> low = parsed("ring:0,0,400,400,40,90,270");
    ok("ring 90-270: the bottom covered, the top not",
       hole_cover(low, 0, 200, 380) == 1 && hole_cover(low, 0, 200, 20) == 0);
    ok("ring faded: its arc's end half covered, fading along the band either side of it",
       near(hole_cover(arc, 20, 20, 200), 0.5f, 0.05f) && hole_cover(arc, 20, 20, 205) > 0.1f &&
           hole_cover(arc, 20, 20, 205) < 0.4f && hole_cover(arc, 20, 20, 195) > 0.6f && hole_cover(arc, 20, 20, 195) < 0.9f);

    const std::vector<Hole> both = parsed("rect:0,0,100,100;rect:90,0,100,100");
    ok("overlapping shapes: the larger cover", hole_cover(both, 20, 100, 50) == 1 && near(hole_cover(both, 20, 190, 50), 0.5f));

    const std::vector<uint8_t> m = hole_mask(parsed("rect:0,0,960,720"), 0, 1920, 720);
    ok("mask: half the panel's size", m.size() == (size_t)960 * 360);
    ok("mask: the left half see-through, the right half not, the edge between two texels",
       m.size() == (size_t)960 * 360 && m[0] == 255 && m[479] == 255 && m[480] == 0 && m[959] == 0 &&
           m[(size_t)359 * 960 + 479] == 255);
    const std::vector<uint8_t> quad = hole_mask_in(parsed("rect:0,0,960,720"), 0, 144, 0, 1632, 720, 816, 360);
    ok("mask over a quad: its size, each byte the cover where it is on the panel",
       quad.size() == (size_t)816 * 360 && quad[0] == 255 && quad[407] == 255 && quad[408] == 0 && quad[815] == 0);
    ok("mask over the whole panel: hole_mask's",
       hole_mask_in(parsed("ring:40,40,640,640,90"), 8, 0, 0, 1920, 720, 960, 360) ==
           hole_mask(parsed("ring:40,40,640,640,90"), 8, 1920, 720));
    const std::vector<uint8_t> none = hole_mask({}, 12, 1920, 720);
    bool zero = none.size() == (size_t)960 * 360;
    for (uint8_t b : none)
        zero = zero && b == 0;
    ok("mask without holes: all map", zero);

    /* kombi4: the KOMBI4 bezel outline, Cockpit+ 0.9.22's fullscreen mask. */
    std::vector<Hole> k = parsed("kombi4");
    ok("kombi4: read, its fade 52 by default", k.size() == 1 && k[0].kind == Hole::Kombi4 && k[0].r == 52);
    ok("kombi4:68: its fade", parsed("kombi4:68").size() == 1 && parsed("kombi4:68")[0].r == 68);
    ok("kombi4 with a fade out of 28-160, or more numbers, refused",
       refused("kombi4:20") && refused("kombi4:200") && refused("kombi4:96,1") && refused("kombi4:x"));
    ok("kombi4 beside other shapes", parsed("kombi4;rect:0,0,10,10").size() == 2);
    ok("kombi4: the map under the middle and the dial faces",
       hole_cover(k, 0, 960, 360) == 0 && hole_cover(k, 0, 400, 360) == 0 && hole_cover(k, 0, 1520, 360) == 0 &&
           hole_cover(k, 0, 960, 250) == 0 && hole_cover(k, 0, 960, 540) == 0);
    ok("kombi4: the corners, the outer scale and the far sides clear",
       hole_cover(k, 0, 10, 10) == 1 && hole_cover(k, 0, 1910, 710) == 1 && hole_cover(k, 0, 40, 360) == 1 &&
           hole_cover(k, 0, 1880, 360) == 1 && hole_cover(k, 0, 500, 40) == 1);
    bool gear = true;
    for (float gx = 1380; gx <= 1460; gx += 10)
        for (float gy = 656; gy < 720; gy += 8)
            gear = gear && hole_cover(k, 0, gx, gy) == 1;
    ok("kombi4: the gear window (x 1380-1460 from y 656) wholly clear", gear);
    ok("kombi4: a band: clear down to 86 and from 606 in the middle, the map half there at about 108 and 584",
       hole_cover(k, 0, 960, 40) == 1 && near(hole_cover(k, 0, 960, 86), 1, 0.001f) &&
           near(hole_cover(k, 0, 960, 606), 1, 0.001f) && hole_cover(k, 0, 960, 700) == 1 &&
           hole_cover(k, 0, 300, 700) == 1 && near(hole_cover(k, 0, 960, 108), 0.5f, 0.03f) &&
           near(hole_cover(k, 0, 960, 584), 0.5f, 0.03f));
    /* Cockpit+ 0.9.22's shader (native/fullview-patch.js, mask_mode 1, over a
     * dark map), its sums worked in a script at these pixels: fade, x, y, how
     * much of the pixel is not the map's (1 less its alpha). None of them is
     * where its short-cut box and its sums differ (below). */
    static const struct {
        int f;
        float x, y, cover;
    } kShader[] = {
        {52, 960, 360, 0.0000f},  {52, 400, 360, 0.0000f},   {52, 1520, 360, 0.0000f},  {52, 960, 250, 0.0000f},
        {52, 960, 120, 0.1352f},  {52, 960, 100, 0.7626f},   {52, 960, 86, 1.0000f},    {52, 960, 590, 0.7018f},
        {52, 960, 606, 1.0000f},  {52, 960, 620, 1.0000f},   {52, 300, 200, 0.6412f},   {52, 1620, 200, 0.6412f},
        {52, 200, 360, 0.0195f},  {52, 170, 360, 0.7265f},   {52, 152, 360, 1.0000f},   {52, 1720, 360, 0.0195f},
        {52, 760, 150, 0.0000f},  {52, 1300, 560, 0.0020f},  {52, 500, 580, 0.5508f},   {52, 960, 540, 0.0000f},
        {52, 700, 100, 0.9055f},  {52, 1420, 630, 1.0000f},  {52, 330, 130, 1.0000f},   {52, 1590, 590, 0.9360f},
        {52, 240, 250, 0.6342f},  {52, 1680, 470, 0.1724f},  {28, 960, 120, 0.0000f},   {28, 960, 100, 0.3762f},
        {28, 960, 590, 0.3936f},  {28, 300, 200, 0.1545f},   {28, 170, 360, 0.2973f},   {28, 500, 580, 0.1725f},
        {28, 700, 100, 0.7185f},  {28, 1590, 590, 0.8017f},  {28, 240, 250, 0.1445f},   {96, 960, 120, 0.6238f},
        {96, 960, 100, 0.9218f},  {96, 960, 590, 0.8438f},   {96, 300, 200, 0.8769f},   {96, 200, 360, 0.5049f},
        {96, 760, 150, 0.1634f},  {96, 1300, 560, 0.2513f},  {96, 1680, 470, 0.6500f},  {160, 960, 120, 0.6912f},
        {160, 960, 100, 0.9376f}, {160, 960, 590, 0.8438f},  {160, 300, 200, 0.9527f},  {160, 200, 360, 0.7865f},
        {160, 760, 150, 0.2687f}, {160, 1300, 560, 0.2513f}, {160, 1680, 470, 0.8558f},
    };
    bool shader_same = true;
    for (const auto &p : kShader) {
        const float got = hole_cover(parsed("kombi4:" + std::to_string(p.f)), 0, p.x, p.y);
        if (!near(got, p.cover, 0.002f)) {
            std::printf("     (kombi4:%d at %g,%g: %.4f, the shader's %.4f)\n", p.f, p.x, p.y, got, p.cover);
            shader_same = false;
        }
    }
    ok("kombi4: Cockpit+ 0.9.22's shader at 51 pixels, with its fades 28, 52, 96 and 160", shader_same);
    /* The same shader for a pixel as bright as a day map's (its day boost
     * whole), before its last sum, which the renderer's shader does: the
     * mask the picture's bright pixels take. */
    static const struct {
        int f;
        float x, y, cover;
    } kBright[] = {
        {52, 960, 360, 0.0000f},  {52, 400, 360, 0.0000f},  {52, 960, 120, 0.3601f},   {52, 960, 100, 0.8496f},
        {52, 960, 86, 1.0000f},   {52, 960, 590, 0.7018f},  {52, 960, 606, 1.0000f},   {52, 300, 200, 0.7843f},
        {52, 1620, 200, 0.7843f}, {52, 200, 360, 0.2426f},  {52, 170, 360, 0.8384f},   {52, 152, 360, 1.0000f},
        {52, 760, 150, 0.0000f},  {52, 1300, 560, 0.0020f}, {52, 500, 580, 0.5508f},   {52, 700, 100, 0.9417f},
        {52, 1590, 590, 0.9590f}, {52, 240, 250, 0.7797f},  {52, 1680, 470, 0.4325f},  {52, 440, 164, 0.1163f},
        {52, 547, 175, 0.0000f},  {28, 960, 100, 0.5680f},  {28, 300, 200, 0.4153f},   {28, 170, 360, 0.5403f},
        {28, 700, 100, 0.8176f},  {28, 240, 250, 0.4054f},  {96, 960, 120, 0.6912f},   {96, 200, 360, 0.6935f},
        {96, 760, 150, 0.2687f},  {96, 1680, 470, 0.7899f}, {96, 547, 175, 0.1274f},   {160, 300, 200, 0.9734f},
        {160, 200, 360, 0.8753f}, {160, 760, 150, 0.3137f}, {160, 1680, 470, 0.9170f}, {160, 547, 175, 0.3937f},
    };
    bool bright_same = true;
    for (const auto &p : kBright) {
        const float got = hole_cover(parsed("kombi4:" + std::to_string(p.f)), 0, p.x, p.y, true);
        if (!near(got, p.cover, 0.002f)) {
            std::printf("     (kombi4:%d, bright, at %g,%g: %.4f, the shader's %.4f)\n", p.f, p.x, p.y, got, p.cover);
            bright_same = false;
        }
    }
    ok("kombi4, a bright pixel's: Cockpit+ 0.9.22's shader with its day boost whole at 36 pixels", bright_same);
    bool wider = true, some = false;
    for (float gy = 4; gy < 720; gy += 8)
        for (float gx = 148; gx < 1776; gx += 8) {
            const float dk = hole_cover(k, 0, gx, gy), br = hole_cover(k, 0, gx, gy, true);
            wider = wider && br >= dk - 1e-5f;
            some = some || br > dk + 0.1f;
        }
    ok("kombi4: a bright pixel's fade is wider: never more map than a dark pixel's, less at the sides and the top", wider && some &&
       hole_cover(k, 0, 200, 360, true) > hole_cover(k, 0, 200, 360) + 0.2f &&
       hole_cover(k, 0, 960, 120, true) > hole_cover(k, 0, 960, 120) + 0.2f &&
       near(hole_cover(k, 0, 960, 590, true), hole_cover(k, 0, 960, 590), 1e-4f));
    /* The shader draws the map whole inside a box (ax < 620 - 1.4 F, y from
     * 112 + 1.2 F to 598 - F) without its sums: at the box's upper corners
     * that is a step for a bright pixel, and at a small fade for a dark one
     * too. The masks hold the sums there. */
    const std::vector<Hole> k36 = parsed("kombi4:36");
    ok("kombi4: the sums inside the shader's short-cut box too: no step at its corners",
       near(hole_cover(k, 0, 413.5f, 174.5f, true), 0.0855f, 0.002f) && near(hole_cover(k36, 0, 390.5f, 155.5f), 0.2094f, 0.002f) &&
           hole_cover(k, 0, 413.5f, 174.5f) == 0 &&
           /* a pixel either side of the box's edges (y 174.4, x 412.8): the fade's own slope, not the 0.08 the box would drop */
           std::fabs(hole_cover(k, 0, 413.5f, 175, true) - hole_cover(k, 0, 413.5f, 174, true)) < 0.03f &&
           std::fabs(hole_cover(k, 0, 412.3f, 174, true) - hole_cover(k, 0, 413.3f, 174, true)) < 0.03f &&
           hole_cover(k, 0, 413.5f, 175, true) > 0.05f && hole_cover(k, 0, 413.3f, 174, true) > 0.05f);
    ok("holes_bright: kombi4 has a bright pixels' mask of its own, the other shapes do not",
       holes_bright(k) && holes_bright(parsed("rect:0,0,10,10;kombi4:40")) && !holes_bright(parsed("rect:0,0,10,10;ellipse:0,0,50,40")) &&
           !holes_bright(parsed("center")) && !holes_bright({}));
    const std::vector<Hole> shapes = parsed("rect:100,100,200,100,20;ring:0,0,400,400,40;center");
    ok("the other shapes: the same mask for bright pixels",
       hole_mask_in(shapes, 12, 144, 0, 1632, 720, 816, 360, true) == hole_mask_in(shapes, 12, 144, 0, 1632, 720, 816, 360) &&
           hole_mask_in(k, 12, 144, 0, 1632, 720, 816, 360, true) != hole_mask_in(k, 12, 144, 0, 1632, 720, 816, 360) &&
           hole_mask_in(k, 12, 144, 0, 1632, 720, 816, 360, false) == hole_mask_in(k, 12, 144, 0, 1632, 720, 816, 360));
    const float soft = hole_cover(k, 0, 960, 590), tight = hole_cover(parsed("kombi4:28"), 0, 960, 590);
    ok("kombi4: the outline fades inwards, a narrower fade keeping more map near it", soft > 0 && soft < 1 && tight < soft);
    ok("kombi4: symmetric about the centre line",
       std::fabs(hole_cover(k, 0, 300, 200) - hole_cover(k, 0, 1620, 200)) < 1e-4f);

    /* The setting fullscreen_fade: a kombi4 without its own fade takes it. */
    std::vector<Hole> set = parsed("kombi4;rect:0,0,10,10,4;center");
    ok("fade: kombi4 takes the setting, kombi4:F keeps its own",
       holes_take_fade(set) && !holes_take_fade(parsed("kombi4:52")) && !holes_take_fade(parsed("rect:0,0,10,10;center")) &&
           !holes_take_fade({}) && !k[0].fixed && parsed("kombi4:52")[0].fixed && !(k[0] == parsed("kombi4:52")[0]));
    ok("fade: set: kombi4's alone, the other shapes untouched",
       holes_set_fade(&set, 84) && set[0].r == 84 && set[1].r == 4 && set[2].r == 96);
    {
        std::vector<Hole> as_given = parsed("kombi4:84");
        as_given[0].fixed = false;
        ok("fade: the same mask as kombi4:F of that fade", hole_mask(set, 12, 1920, 720) ==
                                                            hole_mask({as_given[0], set[1], set[2]}, 12, 1920, 720));
    }
    std::vector<Hole> own = parsed("kombi4:40;kombi4");
    ok("fade: a kombi4:F beside one without: only the latter follows",
       holes_set_fade(&own, 120) && own[0].r == 40 && own[1].r == 120);
    std::vector<Hole> fixed_only = parsed("kombi4:40;rect:0,0,10,10");
    ok("fade: no shape takes it: nothing changes",
       !holes_set_fade(&fixed_only, 120) && fixed_only == parsed("kombi4:40;rect:0,0,10,10"));
    ok("fade: held to 28-160", holes_set_fade(&set, 10) && set[0].r == 28 && holes_set_fade(&set, 999) && set[0].r == 160);
    {
        /* a narrower fade shows more map near the outline, a wider one less, at the sides and above */
        std::vector<Hole> narrow = parsed("kombi4"), wide = parsed("kombi4");
        holes_set_fade(&narrow, 36);
        holes_set_fade(&wide, 84);
        ok("fade: 36 keeps more map near the outline than 52, 84 less",
           hole_cover(narrow, 0, 960, 590) < hole_cover(k, 0, 960, 590) && hole_cover(k, 0, 960, 590) < hole_cover(wide, 0, 960, 590) &&
               hole_cover(narrow, 0, 190, 360) < hole_cover(k, 0, 190, 360) && hole_cover(k, 0, 190, 360) < hole_cover(wide, 0, 190, 360));
    }

    /* center: the map centred between the dials (Cockpit+'s center_panel). */
    std::vector<Hole> c = parsed("center");
    ok("center: read, its fade 96 by default", c.size() == 1 && c[0].kind == Hole::Center && c[0].r == 96);
    ok("center:60: its fade", parsed("center:60").size() == 1 && parsed("center:60")[0].r == 60);
    ok("center with a fade out of 28-160, or more numbers, refused",
       refused("center:20") && refused("center:161") && refused("center:96,1") && refused("center:x") &&
           std::string(refused("center:20")).find("center:20: ") == 0);
    ok("center: the map in the middle, above and below it and towards its right edge",
       hole_cover(c, 0, 960, 360) == 0 && hole_cover(c, 0, 960, 200) == 0 && hole_cover(c, 0, 960, 520) == 0 &&
           hole_cover(c, 0, 1300, 360) == 0);
    ok("center: the dials, the top and the bottom clear",
       hole_cover(c, 0, 300, 360) == 1 && hole_cover(c, 0, 1620, 360) == 1 && hole_cover(c, 0, 960, 100) == 1 &&
           hole_cover(c, 0, 960, 620) == 1 && hole_cover(c, 0, 10, 10) == 1);
    bool cgear = true;
    for (float gx = 1380; gx <= 1460; gx += 10)
        for (float gy = 656; gy < 720; gy += 8)
            cgear = cgear && hole_cover(c, 0, gx, gy) == 1;
    ok("center: the gear window wholly clear", cgear);
    ok("center: narrower above and below than at mid-height",
       hole_cover(c, 0, 1400, 360) < 1 && hole_cover(c, 0, 1400, 140) == 1 && hole_cover(c, 0, 1400, 590) == 1);
    ok("center: the speed readout's pocket left of the map clear, the same place on the right the map's",
       hole_cover(c, 0, 538, 378) == 1 && hole_cover(c, 0, 620, 400) == 1 && hole_cover(c, 0, 1382, 378) < 0.5f);
    const float csoft = hole_cover(c, 0, 960, 590), ctight = hole_cover(parsed("center:28"), 0, 960, 590);
    ok("center: the outline fades inwards, a narrower fade keeping more map near it",
       csoft > 0 && csoft < 1 && ctight < csoft);
    ok("center beside other shapes", parsed("center;kombi4;rect:0,0,10,10").size() == 3);

    std::printf(failures ? "%d FAILED\n" : "all ok\n", failures);
    return failures ? 1 : 0;
}
