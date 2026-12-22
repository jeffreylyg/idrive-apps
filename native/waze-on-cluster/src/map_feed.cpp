// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Robert Nisipeanu
#include "map_feed.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <sstream>

#include "log.h"
#include "map_geometry.h"

namespace woc {

const char *const MapFeed::kWaiting = "Waiting for the phone's map";
const char *const MapFeed::kHostHidden = "hidden by the app it is shown in";

namespace {

/* The size of a target in the renderer's hello ("map:1088x480,panel:..."). */
bool target_size(const std::string &targets, const std::string &name, uint32_t *w, uint32_t *h)
{
    std::stringstream ss(targets);
    std::string t;
    while (std::getline(ss, t, ',')) {
        const size_t colon = t.find(':');
        if (colon == std::string::npos || t.compare(0, colon, name) != 0 || colon != name.size())
            continue;
        return std::sscanf(t.c_str() + colon + 1, "%ux%u", w, h) == 2;
    }
    return false;
}

/* Why always_packed does not apply to a layer (MapFeed::unpacked_why_). */
const char *const kOddSize = "its size is not a multiple of 4";
const char *const kNotTaken = "the cluster renderer does not take it";

}  // namespace

MapFeed::MapFeed(const FeedConfig &cfg)
    : cfg_(cfg), src_w_(cfg.video.w), src_h_(cfg.video.h), tex_w_(cfg.video.w), tex_h_(cfg.video.h),
      client_("waze-on-cluster", cfg.socket), placed_x_(cfg.hud_offset_x), placed_y_(cfg.hud_offset_y)
{
    held_at_once_ = cfg.show_held_at_once;
    client_.on_ready = [this] {
        connected_ = true;
        /* The layer is made again on this connection, so only a refusal on it
         * counts, and no status request is outstanding on it. */
        refused_.clear();
        status_asked_ = false;
        target_states_.clear();   /* each target's comes again on this connection */
        log_info("render: connected to the cluster renderer (%s; %s)", client_.backend.c_str(), client_.targets.c_str());
        /* the target's size in this hello other than the one the layer was
         * made for (cluster-render's HUD found to be the F Series one) */
        uint32_t tw = 0, th = 0;
        const bool resized = layer_ && target_size(client_.targets, cfg_.target, &tw, &th) &&
                             (tw != made_w_ || th != made_h_);
        if (resized)
            log_info("render: %s is %ux%u now (was %ux%u): the map's layer made again for it", cfg_.target.c_str(),
                     tw, th, made_w_, made_h_);
        if (!layer_) {
            make_layer();
        } else if (resized ||
                   (cfg_.always_packed && unpacked_why_ != kOddSize &&
                    (unpacked_why_ == nullptr) != client_.takes_always_packed()) ||
                   layer_fresh_ != client_.takes_fresh_ms() || (masked_ && day_bound_ != wants_day_mask())) {
            /* a cluster-render that takes always_packed, fresh_ms or a
             * second mask now, or no longer: the layer made again for it,
             * its next write whole */
            remake_layer();
        }
    };
    client_.on_layer = [this](uint32_t ref, const std::string &state, const std::string &reason) {
        if (ref != layer_)
            return;
        if (state != layer_state_ || reason != layer_reason_)
            log_info("render: map %s%s%s", state.c_str(), reason.empty() ? "" : " - ", reason.c_str());
        const bool changed = state != layer_state_;
        layer_state_ = state;
        layer_reason_ = reason;
        if (changed)
            sync_card();   /* the card follows the video's state */
    };
    client_.on_target = [this](const std::string &t, const std::string &state, const std::string &holder,
                               const std::string &) {
        target_states_[t] = state;
        if (t != drawn_target())
            return;
        target_state_ = state;
        holder_ = holder;
    };
    client_.on_host = [this](const cr::Host &h) {
        if (h.target == cfg_.target)
            set_host(h);
    };
    client_.on_budget = [this](unsigned cap, unsigned max, const std::string &reason) {
        cap_kb_ = cap;
        max_kb_ = max;
        budget_reason_ = reason;
    };
    client_.on_error = [this](const std::string &op, uint32_t ref, const std::string &reason) {
        if (card_layer_ && ref == card_layer_) {
            /* the map stays as it is without its card */
            log_warn("render: turn card: %s refused: %s", op.c_str(), reason.c_str());
            client_.drop(card_layer_);
            card_layer_ = 0;
            card_refused_ = true;
            return;
        }
        log_error("render: %s refused: %s", op.c_str(), reason.c_str());
        /* the bright pixels' mask refused (a renderer that does not take
         * its shaders): the map stays drawn by its first mask, and the
         * asset no layer samples goes */
        if (op == "bind" && ref == layer_ && day_bound_ && reason.find("day") != std::string::npos) {
            log_warn("render: fullscreen_holes: the map's edge fades as a dark map's at any brightness");
            day_bound_ = false;
            if (mask_day_asset_)
                client_.drop(mask_day_asset_);
            mask_day_asset_ = 0;
        }
        if (op == "layer") {
            refused_ = reason;
            /* the hosted layer refused: on the feed's own target (poll) */
            if (hosted() && ref == layer_) {
                host_unusable_ = true;
                remake_ = true;
            }
        }
    };
    client_.on_status = [this](const std::string &text) {
        report_ = text;
        status_asked_ = false;
    };
}

void MapFeed::make_layer()
{
    part_ = OutputPart();
    uint32_t tw = 0, th = 0;
    if (!target_size(client_.targets, cfg_.target, &tw, &th)) {
        target_absent_ = true;
        refused_ = "the cluster renderer has no target " + cfg_.target;
        log_error("render: %s", refused_.c_str());
        return;
    }
    target_absent_ = false;
    made_w_ = tw;
    made_h_ = th;
    show_due_ = false;
    refused_.clear();
    layer_state_ = "stalled";
    layer_reason_.clear();
    target_state_.clear();
    holder_.clear();
    /* Hidden by its host: no layer anywhere, nothing sent. */
    if (hosted() && !host_.shown)
        return;
    /* The map area: all of the map slot's scene, the centred 1088x480 of a
     * whole-panel one, a fitted centre on the HUD. */
    crk::QuadRect q = quad(tw, th);
    if (cfg_.rect.set() && cfg_.rect.fits(tw, th))
        q = crk::QuadRect{cfg_.rect.x, cfg_.rect.y, cfg_.rect.w, cfg_.rect.h};
    else if (cfg_.rect.set())
        log_warn("render: map_rect %u,%u,%u,%u is outside %s (%ux%u); the map area instead", cfg_.rect.x,
                 cfg_.rect.y, cfg_.rect.w, cfg_.rect.h, cfg_.target.c_str(), tw, th);
    /* The HUD, shown smaller than the decoded frame: the frame is scaled to
     * the size it is shown at (a multiple of 4 wide and high, as the
     * renderer and packed motion need), drawn 1:1 centred where the quad
     * was. On the cluster the KOMBI scales a map_rect itself. */
    cr::VideoOptions vo = cfg_.video;
    scaling_ = false;
    const uint32_t sw = q.w & ~3u, sh = q.h & ~3u;
    const bool wide = wide_source();
    const MapRect mp = map_part();
    const bool hosted_layout = hosted() && layout();
    if (hosted_layout) {
        /* A layout's picture, hosted: all of it in the host's rect */
        q = crk::QuadRect{0, 0, host_.w, host_.h};
    } else if (hosted()) {
        /* Hosted: the part of the picture the host's src covers where the
         * map would be (q), where that part lands in the host's rect,
         * scaled on the head unit to at most that size. */
        MapRect crop, place;
        if (!host_crop(MapRect{q.x, q.y, q.w, q.h}, cfg_.video.w, cfg_.video.h,
                       MapRect{(uint32_t)host_.src_x, (uint32_t)host_.src_y, host_.src_w, host_.src_h},
                       MapRect{(uint32_t)host_.x, (uint32_t)host_.y, host_.w, host_.h}, &crop, &place)) {
            fall_back("the host's part of " + cfg_.target + " misses the map");
            return;
        }
        const uint32_t dw = (crop.w < place.w ? crop.w : place.w) & ~3u, dh = (crop.h < place.h ? crop.h : place.h) & ~1u;
        if (dw < 64 || dh < 32) {
            fall_back("the map's part in the host's rect is smaller than 64x32");
            return;
        }
        q = crk::QuadRect{place.x, place.y, place.w, place.h};
        vo.w = dw;
        vo.h = dh;
        scaling_ = true;
        shape_ = ScaleShape();
        shape_.w = src_w_;
        shape_.h = src_h_;
        shape_.dw = dw;
        shape_.dh = dh;
        if (mp.w == cfg_.video.w && mp.h == cfg_.video.h) {
            shape_.crop_x = mp.x + crop.x;   /* the host's part of the map, in the picture */
            shape_.crop_y = mp.y + crop.y;
            shape_.crop_w = crop.w;
            shape_.crop_h = crop.h;
        } else {
            /* the map is a larger part of the picture, scaled to the map's
             * frame (wide_whole): the host's part of that, at even places */
            const auto in_pic = [](uint32_t v, uint32_t part, uint32_t frame) {
                return (uint32_t)((uint64_t)v * part / frame) & ~1u;
            };
            shape_.crop_x = mp.x + in_pic(crop.x, mp.w, cfg_.video.w);
            shape_.crop_y = mp.y + in_pic(crop.y, mp.h, cfg_.video.h);
            shape_.crop_w = in_pic(crop.w, mp.w, cfg_.video.w);
            shape_.crop_h = in_pic(crop.h, mp.h, cfg_.video.h);
        }
        shape_.level_bits = cfg_.video.level_bits;
        if (cfg_.vpp_scale && !wide)
            part_ = OutputPart{crop.x, crop.y, crop.w, crop.h, dw, dh};
        log_info("render: hosted on %s: the map's %ux%u at %u,%u, as %ux%u%s", host_.into.c_str(), crop.w,
                 crop.h, crop.x, crop.y, dw, dh, part_.set() ? ", made by VPP (hosted_vpp_scale)" : "");
    } else if (wide && cfg_.target == "panel") {
        /* fullscreen: the whole wide picture, at its own size, or scaled to
         * the map's frame (the KOMBI's GPU scales it back up) */
        if (cfg_.fullscreen_full_res) {
            vo.w = src_w_;
            vo.h = src_h_;
        } else {
            scaling_ = true;
            shape_ = ScaleShape();
            shape_.w = src_w_;
            shape_.h = src_h_;
            shape_.dw = cfg_.video.w;
            shape_.dh = cfg_.video.h;
            shape_.level_bits = cfg_.video.level_bits;
        }
    } else if (cfg_.target == "hud" && cfg_.scale_down && hud_scales(sw, sh)) {
        /* a layout's part for the HUD: at most its size */
        const MapRect src = shown_part();
        uint32_t dw = sw, dh = sh;
        if (dw > src.w || dh > src.h) {
            dw = src.w & ~3u;
            dh = (uint32_t)((uint64_t)dw * sh / sw) & ~3u;
        }
        q.x += (q.w - dw) / 2;
        q.y += (q.h - dh) / 2;
        q.w = dw;
        q.h = dh;
        vo.w = dw;
        vo.h = dh;
        scaling_ = true;
        shape_ = ScaleShape();
        shape_.w = src_w_;
        shape_.h = src_h_;
        shape_.dw = dw;
        shape_.dh = dh;
        if (wide) {
            /* a wide picture: the map's part of it */
            shape_.crop_x = mp.x;
            shape_.crop_y = mp.y;
            shape_.crop_w = mp.w;
            shape_.crop_h = mp.h;
        } else if (src.w != cfg_.video.w || src.h != cfg_.video.h) {
            shape_.crop_x = src.x;
            shape_.crop_y = src.y;
            shape_.crop_w = src.w;
            shape_.crop_h = src.h;
        }
        shape_.level_bits = cfg_.scaled_level_bits;
        shape_.radius = cfg_.hud_round_corners ? (dh / 12 > 6 ? dh / 12 : 6) : 0;
        shape_.black = cfg_.hud_black_background;
    } else if (wide) {
        /* the map slot (or the HUD unscaled): the map's part of the wide
         * picture, cut out 1:1, or the whole of it scaled to the map's
         * frame (wide_whole) */
        scaling_ = true;
        shape_ = ScaleShape();
        shape_.w = src_w_;
        shape_.h = src_h_;
        shape_.crop_x = mp.x;
        shape_.crop_y = mp.y;
        shape_.crop_w = mp.w;
        shape_.crop_h = mp.h;
        shape_.dw = cfg_.video.w;
        shape_.dh = cfg_.video.h;
        shape_.level_bits = cfg_.video.level_bits;
    }
    /* a VPP-made picture is of no use to a layer of another part, or none */
    if (held_part_.set() && held_part_ != part_) {
        held_part_ = OutputPart();
        held_.clear();
        held_new_ = false;
    }
    if (cfg_.always_packed) {
        /* the size first: only the renderer's answer changes on a reconnect */
        const char *why = vo.w % 4 || vo.h % 4 ? kOddSize : !client_.takes_always_packed() ? kNotTaken : nullptr;
        if (why && why != unpacked_why_)
            log_warn("render: always_packed: the map's %ux%u not packed, %s: its updates as pan_blocks decides", vo.w,
                     vo.h, why);
        unpacked_why_ = why;
        vo.always_packed = !why;
        vo.pan_blocks = vo.pan_blocks || vo.always_packed;
    }
    vo.fresh_ms = client_.takes_fresh_ms() ? kFreshMs : 0;
    layer_fresh_ = vo.fresh_ms != 0;
    lo_ = cr::LayerOptions();
    lo_.target = drawn_target();
    lo_.klass = "content";
    /* the map takes the slot back from the stock map; in a host's scene
     * the scene's owner decides that */
    lo_.contend = !hosted();
    lo_.guide_hold = cfg_.guide_hold;
    lo_.yield = hosted() || cfg_.target != "hud" || !cfg_.hud_keep_shown;
    /* marked as the hosted map, so a theme hosting it from its layers draws
     * it under them (an older renderer ignores the field) */
    lo_.hosted = hosted() ? cfg_.target : std::string();
    lo_.x = hosted_layout ? host_.x : (int)q.x;
    lo_.y = hosted_layout ? host_.y : (int)q.y;
    lo_.w = q.w;
    lo_.h = q.h;
    lo_.visible = live_ && !frozen_ && picture_ == Picture::Shown;
    const uint32_t mask = make_mask(q);   /* the asset before the layer that samples it */
    layer_ = client_.video(lo_, vo);
    masked_ = mask && layer_;
    day_bound_ = masked_ && mask_day_asset_;
    if (masked_)
        client_.bind(layer_, "u_mask", mask);
    if (day_bound_)
        client_.bind(layer_, "u_mask_day", mask_day_asset_);   /* after its u_mask */
    if (hosted())
        target_size(client_.targets, host_.into, &tw, &th);
    char from[64] = "";
    if (wide)
        std::snprintf(from, sizeof from, ", from %ux%u pictures%s", src_w_, src_h_,
                      cfg_.target == "panel" && !hosted() ? " (the whole cluster's layout)" : "");
    log_info("render: map layer on %s (%ux%u), quad %ux%u at %d,%d, %ux%u frames%s%s%s", lo_.target.c_str(), tw, th,
             q.w, q.h, lo_.x, lo_.y, vo.w, vo.h, from,
             part_.set() ? ", the part made to it by VPP on the GPU"
             : scaling_  ? ", the frame scaled to it on the head unit"
                         : "",
             vo.always_packed ? ", every update packed (always_packed)" : "");
    /* A fullscreen switch's first layer: the picture it was handed goes now
     * (FeedConfig::show_held_at_once); a layer that scales sends it from
     * poll. */
    if (held_at_once_) {
        held_at_once_ = false;
        if (lo_.visible && held_new_ && !scaling_ && !unseen())
            send_newest();
    }
    sync_card();
}

MapRect MapFeed::map_part() const
{
    const uint32_t w = cfg_.video.w, h = cfg_.video.h;
    if (!wide_source() || src_w_ < w || src_h_ < h)
        return MapRect{0, 0, src_w_, src_h_};
    /* the whole picture, where it has the frame's shape */
    if (cfg_.wide_whole && (uint64_t)src_w_ * h == (uint64_t)src_h_ * w)
        return MapRect{0, 0, src_w_, src_h_};
    const MapRect &c = cfg_.wide_crop;
    if (c.set() && c.w == w && c.h == h && c.fits(src_w_, src_h_) && !(c.x % 2) && !(c.y % 2))
        return c;
    return MapRect{((src_w_ - w) / 2) & ~1u, ((src_h_ - h) / 2) & ~1u, w, h};
}

void MapFeed::set_source(uint32_t w, uint32_t h)
{
    if (!w || !h || (w == src_w_ && h == src_h_ && !layout()))
        return;
    src_w_ = w;
    src_h_ = h;
    /* the map's frame is the texture's: a layout's ends */
    cfg_.video.w = tex_w_;
    cfg_.video.h = tex_h_;
    hud_part_ = HudPart();
    log_info("render: the phone's pictures are %ux%u%s", w, h,
             wide_source() ? ", the whole cluster's layout" : ", the map's frame");
    /* nothing of the old size goes to the new layer: its first frame is the
     * next picture */
    held_.clear();
    held_new_ = elsewhere_ = in_worker_ = false;
    held_part_ = OutputPart();
    part_ = OutputPart();
    if (layer_) {
        drop_layer();
        if (client_.connected())
            make_layer();
    }
}

void MapFeed::set_card(const std::vector<uint8_t> *rgba, unsigned w, unsigned h, int x, int y,
                       unsigned size_pct, bool bottom_anchor)
{
    card_refused_ = false;
    if (!rgba || !w || !h || rgba->size() != (size_t)w * h * 4) {
        card_px_.clear();
        card_w_ = card_h_ = 0;
        sync_card();
        return;
    }
    const bool same_shape = w == card_w_ && h == card_h_ && card_px_.size() == rgba->size();
    if (card_layer_ && same_shape) {
        /* the rows and columns that differ, as one rectangle */
        unsigned x0 = w, y0 = h, x1 = 0, y1 = 0;
        for (unsigned yy = 0; yy < h; yy++) {
            const uint8_t *a = &card_px_[(size_t)yy * w * 4], *b = &(*rgba)[(size_t)yy * w * 4];
            if (!std::memcmp(a, b, (size_t)w * 4))
                continue;
            unsigned l = 0, r = w - 1;
            while (!std::memcmp(a + l * 4, b + l * 4, 4))
                l++;
            while (std::memcmp(a + r * 4, b + r * 4, 4) == 0)
                r--;
            x0 = l < x0 ? l : x0;
            x1 = r > x1 ? r : x1;
            y0 = yy < y0 ? yy : y0;
            y1 = yy;
        }
        if (x0 <= x1) {
            const cr::FrameRect fr = {(uint16_t)x0, (uint16_t)y0, (uint16_t)(x1 - x0 + 1), (uint16_t)(y1 - y0 + 1)};
            std::vector<uint8_t> part((size_t)fr.w * fr.h * 4);
            for (unsigned yy = 0; yy < fr.h; yy++)
                std::memcpy(&part[(size_t)yy * fr.w * 4], &(*rgba)[((size_t)(y0 + yy) * w + x0) * 4], (size_t)fr.w * 4);
            client_.pixels(card_layer_, {fr}, part.data(), part.size());
        }
    } else if (card_layer_) {
        client_.drop(card_layer_);
        card_layer_ = 0;
    }
    card_px_ = *rgba;
    card_w_ = w;
    card_h_ = h;
    card_x_ = x;
    card_y_ = y;
    card_size_pct_ = size_pct;
    card_bottom_anchor_ = bottom_anchor;
    sync_card();
}

void MapFeed::sync_card()
{
    /* only over a map shown at its picture's size on a cluster target of
     * the feed's own (the card's place is in the picture's pixels), or at
     * the place its host gives the card, and only while that map is shown
     * and its video live: not before its first frame, stalled or refused.
     * Otherwise no layer at all. */
    const bool live = lo_.visible && layer_state_ != "stalled" && layer_state_ != "error" && layer_state_ != "hidden";
    const bool placed = hosted() ? host_.card_w && (host_.card_bottom || !card_bottom_anchor_) &&
                                       layer_state_ != "waiting"
                                 : !scaling_ && !layout() && lo_.w == cfg_.video.w && lo_.h == cfg_.video.h;
    const bool want = !card_px_.empty() && !card_refused_ && layer_ && live && placed && cfg_.target != "hud";
    if (!want || (card_layer_ && card_lo_.target != lo_.target)) {
        if (card_layer_)
            client_.drop(card_layer_);
        card_layer_ = 0;
        if (!want)
            return;
    }
    /* The card never asks for the slot, holds it, holds BMW's turn box
     * hidden or keeps the target over the HMI's pop-ups: the video alone
     * decides (the renderer ORs contend and ANDs guide_hold and yield over
     * a target's layers). */
    cr::LayerOptions lo;
    lo.target = lo_.target;
    lo.klass = lo_.klass;
    lo.z = lo_.z + 1;
    lo.contend = false;
    lo.guide_hold = true;
    lo.yield = true;
    lo.x = lo_.x + card_x_;
    lo.y = lo_.y + card_y_;
    lo.w = card_w_;
    lo.h = card_h_;
    // Keep the horizontal centre and the edge nearest the cluster frame fixed.
    lo.sx = lo.sy = card_size_pct_ / 100.0f;
    lo.pivot = true;
    lo.px = card_w_ / 2.0f;
    lo.py = card_bottom_anchor_ ? card_h_ : 0;
    lo.hosted = lo_.hosted;
    if (hosted()) {
        /* at most as wide as the host's place, and inside its rect */
        const int half = (card_w_ + 1) / 2;
        lo.sx = lo.sy = std::min({lo.sx, host_.card_w / (2.0f * half), host_.h / (float)card_h_});
        const int tall = std::min((int)std::ceil(card_h_ * lo.sy), (int)host_.h);
        lo.x = host_.card_x - half;
        lo.px = half;
        lo.y = card_bottom_anchor_ ? std::max(host_.card_bottom, host_.y + tall) - (int)card_h_
                                   : std::min(host_.card_top, host_.y + (int)host_.h - tall);
    }
    if (!card_layer_) {
        cr::ImageOptions io;
        io.w = card_w_;
        io.h = card_h_;
        io.fps = 5;
        io.bilinear = true;   /* scaled by the owner's size */
        card_layer_ = client_.image(lo, io);
        if (!card_layer_) {
            card_refused_ = true;
            return;
        }
        client_.pixels(card_layer_, {}, card_px_.data(), card_px_.size());
        card_lo_ = lo;
        log_info("render: turn card on %s, %ux%u at %d,%d", lo.target.c_str(), lo.w, lo.h, lo.x, lo.y);
        return;
    }
    if (lo.x != card_lo_.x || lo.y != card_lo_.y || lo.sx != card_lo_.sx || lo.py != card_lo_.py) {
        card_lo_ = lo;
        client_.set(card_layer_, lo);
    }
}

void MapFeed::fall_back(const std::string &why)
{
    log_warn("render: %s: the map on %s instead, until the host changes", why.c_str(), cfg_.target.c_str());
    host_unusable_ = true;
    make_layer();
}

void MapFeed::set_host(const cr::Host &h)
{
    if (h == host_)
        return;
    cr::Host map = h;   /* the host's, but for the card's place */
    map.card_x = host_.card_x;
    map.card_top = host_.card_top;
    map.card_bottom = host_.card_bottom;
    map.card_w = host_.card_w;
    const bool card_only = map == host_;
    host_ = h;
    if (card_only) {
        sync_card();   /* the map stays as it is */
        return;
    }
    host_unusable_ = remake_ = card_refused_ = false;
    part_ = OutputPart();   /* the next layer's, if any */
    if (!hosted())
        log_info("render: %s is not hosted any more: the map on its own target", cfg_.target.c_str());
    else
        log_info("render: %s hosted on %s at %ux%u+%d+%d%s", cfg_.target.c_str(), h.into.c_str(), h.w, h.h,
                 h.x, h.y, h.shown ? "" : ", hidden there: nothing sent");
    remake_layer();
}

MapRect MapFeed::shown_part() const
{
    if (cfg_.target == "hud" && hud_part_.set() && hud_part_.x + hud_part_.w <= cfg_.video.w &&
        hud_part_.y + hud_part_.h <= cfg_.video.h)
        return MapRect{hud_part_.x, hud_part_.y, hud_part_.w, hud_part_.h};
    return MapRect{0, 0, cfg_.video.w, cfg_.video.h};
}

void MapFeed::set_frame_size(uint32_t w, uint32_t h, const HudPart &hud)
{
    const HudPart part = cfg_.target == "hud" ? hud : HudPart();
    /* the pictures are the frames: wide ones end (set_source) */
    const bool was_wide = wide_source();
    src_w_ = w;
    src_h_ = h;
    if (w == cfg_.video.w && h == cfg_.video.h && !was_wide) {
        if (part != hud_part_) {
            hud_part_ = part;
            log_info("render: the HUD shows the layout's %ux%u at %u,%u", part.w, part.h, part.x, part.y);
            remake_layer();
        }
        return;
    }
    hud_part_ = part;
    log_info("render: the map's frames %ux%u (%s): its layer made again for them", w, h,
             w == tex_w_ && h == tex_h_ ? "the map's own" : "a layout's");
    cfg_.video.w = w;
    cfg_.video.h = h;
    /* nothing of the size before goes to the new layer */
    held_.clear();
    held_new_ = elsewhere_ = in_worker_ = false;
    held_part_ = OutputPart();
    if (layer_)
        drop_layer();
    if (client_.connected())
        make_layer();
}

void MapFeed::remake_layer()
{
    if (layer_) {
        keep_newest();
        drop_layer();
    }
    if (client_.connected())
        make_layer();
}

void MapFeed::drop_layer()
{
    client_.drop(layer_);
    layer_ = 0;
    masked_ = day_bound_ = false;
}

uint32_t MapFeed::make_mask(const crk::QuadRect &q)
{
    if (!wants_mask())
        return 0;
    const char *why = !client_.takes_video_mask() ? "the cluster renderer does not take a video's mask" : nullptr;
    if (why != holes_why_ && why)
        log_warn("render: fullscreen_holes: %s: the map covers the gauges whole", why);
    holes_why_ = why;
    if (why)
        return 0;
    /* half the quad's size, stretched over it */
    const uint32_t mw = q.w / 2 ? q.w / 2 : 1, mh = q.h / 2 ? q.h / 2 : 1;
    const bool day = wants_day_mask();
    if (mask_day_asset_ && (!day || mask_w_ != mw || mask_h_ != mh)) {
        client_.drop(mask_day_asset_);   /* no layer samples it now */
        mask_day_asset_ = 0;
    }
    if (mask_asset_ && (mask_w_ != mw || mask_h_ != mh)) {
        client_.drop(mask_asset_);   /* no layer samples it now */
        mask_asset_ = 0;
    }
    cr::AssetOptions ao;
    ao.target = cfg_.target;
    ao.r8 = true;
    ao.w = mw;
    ao.h = mh;
    ao.bilinear = true;
    if (!mask_asset_) {
        if (!(mask_asset_ = client_.asset(ao))) {
            log_error("render: fullscreen_holes: a %ux%u mask was refused: the map covers the gauges whole", mw, mh);
            return 0;
        }
        mask_w_ = mw;
        mask_h_ = mh;
        mask_holes_.clear();   /* written below */
    }
    /* the bright pixels' mask, the size of the first: without it the map
     * fades at any brightness as a dark one does */
    if (day && !mask_day_asset_) {
        if ((mask_day_asset_ = client_.asset(ao)))
            mask_holes_.clear();   /* both written below */
        else
            log_warn("render: fullscreen_holes: the map's bright pixels' %ux%u mask was refused: its edge fades as a dark map's", mw, mh);
    }
    const MapRect at{q.x, q.y, q.w, q.h};
    if ((at.x != mask_at_.x || at.y != mask_at_.y || at.w != mask_at_.w || at.h != mask_at_.h ||
         mask_holes_ != cfg_.holes) &&
        !write_mask(at))
        return 0;
    return mask_asset_;
}

bool MapFeed::write_mask(const MapRect &at)
{
    const std::vector<uint8_t> mask =
        hole_mask_in(cfg_.holes, (float)cfg_.hole_feather, (float)at.x, (float)at.y, (float)at.w, (float)at.h,
                     mask_w_, mask_h_);
    if (!client_.pixels(mask_asset_, {}, mask.data(), mask.size())) {
        log_error("render: fullscreen_holes: the %ux%u mask was not taken", mask_w_, mask_h_);
        return false;
    }
    mask_at_ = at;
    mask_holes_ = cfg_.holes;
    size_t n = 0;
    for (uint8_t b : mask)
        n += b >= 128;
    /* the bright pixels' mask: not taken, the first alone draws the map */
    if (mask_day_asset_) {
        const std::vector<uint8_t> bright = hole_mask_in(cfg_.holes, (float)cfg_.hole_feather, (float)at.x, (float)at.y,
                                                         (float)at.w, (float)at.h, mask_w_, mask_h_, true);
        if (!client_.pixels(mask_day_asset_, {}, bright.data(), bright.size())) {
            log_warn("render: fullscreen_holes: the map's bright pixels' mask was not taken: its edge fades as a dark map's");
            client_.drop(mask_day_asset_);
            mask_day_asset_ = 0;
        }
    }
    log_info("render: fullscreen_holes: %zu shapes, %u%% of the map see-through, edges faded over %u px%s",
             cfg_.holes.size(), (unsigned)(n * 100 / (mask.empty() ? 1 : mask.size())), cfg_.hole_feather,
             mask_day_asset_ ? ", wider where the map is bright" : "");
    return true;
}

void MapFeed::set_holes(const std::vector<Hole> &holes)
{
    if (holes == cfg_.holes)
        return;
    const bool wanted = wants_mask(), day = wants_day_mask();
    cfg_.holes = holes;
    if (!layer_ || !client_.connected())
        return;   /* the next layer's mask is made of them */
    if (masked_ && wants_mask() && day == wants_day_mask()) {
        /* the same assets, other pixels: the layer keeps sampling them. Not
         * taken: the old mask stays, and the next layer writes it again. */
        write_mask(mask_at_);
        return;
    }
    if (wanted || wants_mask())
        remake_layer();
}

void MapFeed::set_wide_whole(bool whole)
{
    if (whole == cfg_.wide_whole)
        return;
    cfg_.wide_whole = whole;
    /* off the panel a wide picture's layer shows another part of it now */
    if (layer_ && wide_source() && cfg_.target != "panel")
        remake_layer();
}

/* The HUD's quad of sw x sh (multiples of 4) takes the frame scaled: the
 * whole frame when it is smaller than it, or always a layout's part. */
bool MapFeed::hud_scales(uint32_t sw, uint32_t sh) const
{
    if (sw < 64 || sh < 32)
        return false;
    if (shown_part().w != cfg_.video.w || shown_part().h != cfg_.video.h)
        return true;
    return (sw < cfg_.video.w || sh < cfg_.video.h) && sw <= cfg_.video.w && sh <= cfg_.video.h;
}

/* Where the map goes on a target of tw x th: the kit's fitted rect, or on
 * the HUD with a size set (or the F Series HUD's 480x240), that width (the
 * picture's shape kept, at most the HUD's height), centred; on the HUD then
 * moved by the offset, held inside the scene. On `panel` (fullscreen) the
 * whole scene, or the picture's shape fitted to its height, centred; the
 * KOMBI's GPU scales it either way. */
crk::QuadRect MapFeed::quad(uint32_t tw, uint32_t th) const
{
    if (cfg_.target == "panel" && src_w_ && src_h_) {
        if (cfg_.fullscreen_stretch)
            return crk::QuadRect{0, 0, tw, th};
        /* the picture's shape: the map's frame, or a wide picture's whole */
        uint64_t w = ((uint64_t)th * src_w_ + src_h_ / 2) / src_h_;
        uint64_t h = th;
        if (w > tw) {   /* a picture wider than the scene: fitted to its width */
            w = tw;
            h = ((uint64_t)tw * src_h_ + src_w_ / 2) / src_w_;
        }
        return crk::QuadRect{(uint32_t)((tw - w) / 2), (uint32_t)((th - h) / 2), (uint32_t)w, (uint32_t)h};
    }
    if (cfg_.target != "hud" || !cfg_.video.w || !cfg_.video.h)
        return crk::map_quad(tw, th, cfg_.video.w, cfg_.video.h);
    /* the shape of what the HUD shows: the frame, or a layout's part of it */
    const MapRect src = shown_part();
    crk::QuadRect q;
    /* iDrive 8's HUD scene is the HUD's map box itself: the default is the
     * widest size, not the kit's fitted box */
    const bool f_series = tw == kFSeriesHudWidth && th == kFSeriesHudHeight;
    const unsigned pct = cfg_.hud_width_pct ? cfg_.hud_width_pct
                         : client_.backend == "id8" ? kHudMaxPct
                         : f_series ? kHudStandardPct : 0;
    if (!pct) {
        q = crk::map_quad(tw, th, src.w, src.h);
    } else {
        uint64_t w = (uint64_t)tw * (pct > kHudMaxPct ? kHudMaxPct : pct) / 100;
        uint64_t h = (w * src.h + src.w / 2) / src.w;
        if (h > th) {
            h = th;
            w = (h * src.w + src.h / 2) / src.h;
        }
        q = crk::QuadRect{(uint32_t)((tw - w) / 2), (uint32_t)((th - h) / 2), (uint32_t)w, (uint32_t)h};
    }
    const long x = (long)q.x + cfg_.hud_offset_x, y = (long)q.y + cfg_.hud_offset_y;
    const long xmax = (long)tw - (long)q.w, ymax = (long)th - (long)q.h;
    const uint32_t cx = q.x, cy = q.y;
    q.x = (uint32_t)(x < 0 ? 0 : x > xmax ? xmax : x);
    q.y = (uint32_t)(y < 0 ? 0 : y > ymax ? ymax : y);
    placed_x_ = (int)q.x - (int)cx;
    placed_y_ = (int)q.y - (int)cy;
    return q;
}

void MapFeed::set_hud_offset(int dx, int dy)
{
    if (dx == cfg_.hud_offset_x && dy == cfg_.hud_offset_y)
        return;
    cfg_.hud_offset_x = placed_x_ = dx;
    cfg_.hud_offset_y = placed_y_ = dy;
    uint32_t tw, th;
    /* hosted, the host places it: the offset waits for the HUD's own */
    if (cfg_.target != "hud" || !layer_ || hosted() || !target_size(client_.targets, "hud", &tw, &th))
        return;
    const crk::QuadRect q = quad(tw, th);
    lo_.x = (int)q.x;
    lo_.y = (int)q.y;
    client_.set(layer_, lo_);
    log_info("render: HUD map moved to %u,%u (offset %+d,%+d)", q.x, q.y, placed_x_, placed_y_);
}

void MapFeed::set_hud_keep_shown(bool keep)
{
    cfg_.hud_keep_shown = keep;
    const bool yield = hosted() || cfg_.target != "hud" || !keep;
    if (layer_ && lo_.yield != yield) {
        lo_.yield = yield;
        client_.set(layer_, lo_);
        log_info("render: HUD map %s", keep ? "kept shown over BMW's pop-ups" : "gives way to BMW's pop-ups");
    }
}

void MapFeed::set_hud_width(unsigned pct)
{
    if (pct == cfg_.hud_width_pct)
        return;
    cfg_.hud_width_pct = pct;
    uint32_t tw, th;
    /* hosted, the host sizes it: the width waits for the HUD's own */
    if (cfg_.target != "hud" || !layer_ || hosted() || !target_size(client_.targets, "hud", &tw, &th))
        return;
    /* the texture's size changes with it: a new layer at the new size */
    log_info("render: HUD map %u%% wide", pct);
    remake_layer();
}

void MapFeed::set_guide_hold(bool hold)
{
    cfg_.guide_hold = hold;
    if (layer_ && lo_.guide_hold != hold) {
        lo_.guide_hold = hold;
        client_.set(layer_, lo_);
    }
}

void MapFeed::poll(int64_t now_ms, short revents)
{
    if (client_.fd() < 0 || (revents & (POLLIN | POLLOUT | POLLHUP | POLLERR)))
        client_.poll(now_ms);
    if (remake_) {
        remake_ = false;
        log_warn("render: the hosted layer refused: the map on %s instead, until the host changes", cfg_.target.c_str());
        remake_layer();
    }
    follow_seen(now_ms);
    follow_await(now_ms);
    keep_layer(now_ms);
    send_pending(now_ms);
    if (connected_ && !client_.connected()) {
        connected_ = false;
        log_warn("render: the cluster renderer went away; reconnecting");
        /* Its hosts went with it: the layer comes back on the feed's own
         * target, and in the host's scene again once it says so. */
        set_host(cr::Host());
    }
    if (client_.connected()) {
        down_since_ms_ = -1;
    } else if (down_since_ms_ < 0) {
        down_since_ms_ = now_ms;
    } else if (!down_long_ && now_ms - down_since_ms_ >= kUnreachableMs) {
        down_long_ = true;
    }
    if (client_.connected() && down_long_) {
        down_long_ = false;
    }
    show_when_sent();
    sync_card();
    count_second(now_ms);
}

void MapFeed::count_second(int64_t now_ms)
{
    if (now_ms - second_ms_ < 1000)
        return;
    const int rate = second_ms_ ? (int)((int64_t)frames_ * 1000 / (now_ms - second_ms_)) : 0;
    rate_ = rate;
    frames_ = 0;
    second_ms_ = now_ms;
}

bool MapFeed::sending() const
{
    return layer_ && client_.connected() && (lo_.visible || show_due_);
}

/* Counted as the frames the client would send, whether or not they go. */
void MapFeed::offer(std::vector<uint8_t> *atlas, uint64_t id, int64_t now_ms)
{
    if (layer_ && client_.connected()) {
        frames_++;
        offered_++;
    }
    if (scaling_ || !sending() || unseen() || !client_.frame(layer_, atlas, id)) {
        hold(atlas, id);
    } else {
        id_ = id;
        held_new_ = elsewhere_ = in_worker_ = false;
    }
    send_pending(now_ms);
    count_second(now_ms);
}

void MapFeed::offer_part(std::vector<uint8_t> *atlas, uint64_t id, const OutputPart &part, int64_t now_ms)
{
    if (!part_.set() || part != part_)
        return;   /* made for a part the layer no longer shows */
    if (layer_ && client_.connected()) {
        frames_++;
        offered_++;
    }
    hold(atlas, id);
    held_part_ = part;
    send_pending(now_ms);
    count_second(now_ms);
}

void MapFeed::repeat(uint64_t id, int64_t now_ms)
{
    id_ = id;
    if (layer_ && client_.connected()) {
        frames_++;
        offered_++;
    }
    if (sending() && !unseen())
        send_newest();
    count_second(now_ms);
}

void MapFeed::send_newest()
{
    if (!held_new_)
        client_.repeat(layer_, id_);
    else if (!elsewhere_ && (!scaling_ || (held_part_.set() && worker_.idle())))
        held_new_ = !client_.frame(layer_, &held_, id_);
}

void MapFeed::send_pending(int64_t now_ms)
{
    uint64_t sid = 0;
    if (worker_.take(&scaled_, &sid, shape_, in_worker_ ? &held_ : nullptr)) {
        in_worker_ = false;
        if (unseen())
            held_new_ = !held_.empty();   /* scaled again when seen */
        else if (!scaled_.empty() && layer_)
            client_.frame(layer_, &scaled_, sid);
    }
    /* a VPP-made picture goes as it is, after the worker's */
    if (held_part_.set()) {
        if (held_new_ && sending() && worker_.idle() && !unseen() && !awaiting(now_ms))
            held_new_ = !client_.frame(layer_, &held_, id_);
        return;
    }
    if (!scaling_ || !held_new_ || elsewhere_ || in_worker_ || !sending() || now_ms < next_send_ms_ ||
        !worker_.idle() || unseen() || awaiting(now_ms))
        return;
    if (worker_.submit(&held_, id_, shape_)) {
        held_new_ = false;
        in_worker_ = true;
        unsigned fps = cfg_.video.fps;
        if (fps_cap() && (!fps || fps_cap() < fps))
            fps = fps_cap();
        if (!fps) {
            next_send_ms_ = 0;
        } else {
            const int64_t step = 1000 / (int64_t)fps;
            if (next_send_ms_ <= 0 || now_ms - next_send_ms_ >= step)
                next_send_ms_ = now_ms + step;
            else
                next_send_ms_ += step;
        }
    }
}

void MapFeed::hold(std::vector<uint8_t> *atlas, uint64_t id)
{
    id_ = id;
    held_.swap(*atlas);
    held_new_ = true;
    elsewhere_ = in_worker_ = false;
    held_part_ = OutputPart();
}

void MapFeed::changed(uint64_t id)
{
    id_ = id;
    held_new_ = elsewhere_ = true;
    in_worker_ = false;
}

bool MapFeed::wants_picture(int64_t now_ms) const
{
    return elsewhere_ && held_new_ && sending() && now_ms >= next_send_ms_ && worker_.idle() && !unseen() &&
           !awaiting(now_ms);
}

bool MapFeed::latest(std::vector<uint8_t> *out) const
{
    if (elsewhere_ || in_worker_ || held_part_.set())
        return false;
    if (scaling_ ? held_.empty() : !held_new_)
        return layer_ && !scaling_ && client_.latest(layer_, out);
    *out = held_;
    return true;
}

bool MapFeed::disabled() const
{
    auto d = client_.disabled.find(cfg_.target);
    return client_.connected() && d != client_.disabled.end() && d->second;
}

bool MapFeed::unseen() const
{
    if (hosted() && !host_.shown)
        return true;
    /* The target in a state in which the renderer writes nothing of it; and
     * only for a layer made with fresh_ms, without which the renderer would
     * write a frame from before first when the map is seen again. */
    if (!layer_ || !client_.connected() || !lo_.visible || layer_state_ != "waiting" || !layer_fresh_)
        return false;
    const auto t = target_states_.find(drawn_target());
    return t != target_states_.end() && (t->second == "parked" || t->second == "waiting" || t->second == "unavailable");
}

void MapFeed::follow_seen(int64_t now_ms)
{
    const bool unseen = this->unseen();
    if (unseen == unseen_)
        return;
    unseen_ = unseen;
    log_info("render: the map on %s %s", drawn_target().c_str(),
             unseen ? "is not seen: no frames, the layer kept with repeats" : "is seen: its frames at their rate");
    if (unseen) {
        kept_ms_ = now_ms;
        await_until_ms_ = -1;
        return;
    }
    next_send_ms_ = 0;   /* a layer that scales: the newest picture to the worker now */
    /* The producer's newest picture on its way goes first: the one at hand
     * waits for it, kAwaitMs at most (fresh_ms holds the renderer's older
     * frame meanwhile). */
    if (picture_coming_) {
        await_id_ = id_;
        await_until_ms_ = now_ms + kAwaitMs;
        return;
    }
    send_at_hand();
}

void MapFeed::send_at_hand()
{
    if (!sending())
        return;
    std::vector<uint8_t> copy;
    if (held_new_)
        send_newest();
    else if (client_.latest(layer_, &copy))
        client_.frame(layer_, &copy, id_);
}

bool MapFeed::awaiting(int64_t now_ms) const
{
    return await_until_ms_ >= 0 && id_ == await_id_ && now_ms < await_until_ms_;
}

void MapFeed::follow_await(int64_t now_ms)
{
    if (await_until_ms_ < 0)
        return;
    if (id_ != await_id_) {
        await_until_ms_ = -1;
    } else if (now_ms >= await_until_ms_) {
        await_until_ms_ = -1;
        send_at_hand();
    }
}

int64_t MapFeed::keep_every_ms() const
{
    const int64_t quarter = (int64_t)cfg_.video.stall_ms / 4;
    return quarter > 0 && quarter < kUnseenMs ? quarter : kUnseenMs;
}

void MapFeed::keep_layer(int64_t now_ms)
{
    if (!unseen_ || !layer_ || !client_.connected() || !lo_.visible || now_ms - kept_ms_ < keep_every_ms())
        return;
    client_.repeat(layer_, id_);
    kept_ms_ = now_ms;
}

int64_t MapFeed::wake_in_ms(int64_t now_ms) const
{
    if (scaling_ && layer_ && !worker_.idle())
        return worker_.done_fd() >= 0 ? -1 : kScaleWaitMs;
    if (unseen_ && layer_)
        return std::max<int64_t>(1, kept_ms_ + keep_every_ms() - now_ms);
    if (await_until_ms_ >= 0)
        return std::max<int64_t>(1, await_until_ms_ - now_ms);
    if (!scaling_ || !layer_)
        return -1;
    return held_new_ && sending() && !disabled() ? std::max<int64_t>(1, next_send_ms_ - now_ms) : -1;
}

void MapFeed::keep_newest()
{
    if (held_part_.set()) {   /* the layer's last VPP-made picture, for a layer of its part */
        if (!held_new_)
            held_new_ = client_.latest(layer_, &held_);
    } else if (scaling_)
        held_new_ = true;
    else if (!held_new_)
        held_new_ = client_.latest(layer_, &held_);
}

void MapFeed::show_when_sent()
{
    if (!show_due_ || !layer_ || client_.frame_waiting(layer_) || (held_new_ && (scaling_ || elsewhere_)) ||
        in_worker_)
        return;
    show_due_ = false;
    lo_.visible = true;
    client_.set(layer_, lo_);
    sync_card();
}

void MapFeed::set_stream(bool live, bool frozen, Picture picture)
{
    if (live == live_ && frozen == frozen_ && picture == picture_)
        return;
    const char *line = !live                       ? "is not live"
                       : frozen                    ? "froze"
                       : picture == Picture::None  ? "is live, no frame yet"
                       : picture == Picture::Blank ? "is live, its picture blank"
                                                   : "is live, with a picture";
    if (line != stream_line_)   /* frames after the stream ends change only the verdicts */
        log_info("render: CarPlay's cluster stream %s", line);
    stream_line_ = line;
    live_ = live;
    frozen_ = frozen;
    picture_ = picture;
    const bool visible = live && !frozen && picture == Picture::Shown;
    if (!layer_ || (lo_.visible || show_due_) == visible)
        return;
    show_due_ = visible;
    if (visible) {
        if (client_.connected())
            send_newest();
        show_when_sent();
    } else if (lo_.visible) {
        lo_.visible = false;
        client_.set(layer_, lo_);
        sync_card();
    }
}

void MapFeed::request_report()
{
    if (client_.connected() && !status_asked_) {
        client_.request_status();
        status_asked_ = true;
    }
}

bool StatusLog::due(const FeedStatus &s, int64_t now_ms)
{
    const std::string state = s.state + '\n' + s.target;
    if (logged_ && state == state_) {
        if (s.reason == reason_)
            return false;
        if (s.stream_reason || stream_) {
            if (now_ms - stream_ms_ < kStreamMs)
                return false;
            stream_ms_ = now_ms;
        }
    }
    state_ = state;
    reason_ = s.reason;
    stream_ = s.stream_reason;
    logged_ = true;
    return true;
}

FeedStatus MapFeed::status(const std::string &decode, const std::string &stream) const
{
    FeedStatus s;
    s.target = drawn_target();
    s.hosted = hosted();
    s.hud_width_pct = cfg_.hud_width_pct;
    s.hud_offset_x = placed_x_;
    s.hud_keep_shown = cfg_.hud_keep_shown;
    s.hud_offset_y = placed_y_;
    s.upload_cap_kb = cap_kb_;
    s.upload_reason = budget_reason_;
    s.guide_hold = cfg_.guide_hold;
    auto g = client_.guide_disabled.find(cfg_.target);
    s.guide_disabled = client_.connected() && g != client_.guide_disabled.end() && g->second;
    s.hud_standard_pct = client_.connected() && client_.backend == "id8" ? kHudMaxPct : 0;
    s.disabled = disabled();
    char cap[96] = "";
    if (cap_kb_ && cap_kb_ < max_kb_)
        std::snprintf(cap, sizeof cap, ", upload cap %u KB/s", cap_kb_);
    if (!refused_.empty()) {
        s.state = "error";
        s.reason = refused_;
        s.page = decode;
    } else if (!client_.connected()) {
        s.state = down_long_ ? "error" : "starting";
        s.reason = down_long_ ? "cluster renderer not reachable" : "waiting for the cluster renderer";
        s.page = decode;
    } else if (frozen_ && live_) {
        s.state = "frozen";
        s.reason = "the phone's cluster stream froze";
        s.page = decode;
    } else if (!live_) {
        s.state = "idle";
        s.page = decode;
    } else if (picture_ != Picture::Shown) {
        s.state = "idle";   /* the layer hidden: the stock map shows */
        s.page = decode;
        s.reason = stream;
        s.stream_reason = !stream.empty();
        if (stream.empty() && picture_ == Picture::Blank)
            s.reason = kWaiting;
    } else if (hosted() && !host_.shown) {
        s.state = "idle";   /* no layer: nothing sent */
        s.page = decode;
        s.reason = kHostHidden;
    } else if (layer_state_ == "shown") {
        s.state = "showing";
        char p[400];
        std::snprintf(p, sizeof p, "map — %d frames/s (%s%s)", rate_, decode.c_str(), cap);
        s.page = p;
        s.reason = stream;
        s.stream_reason = !stream.empty();
    } else if (layer_state_ == "waiting" || layer_state_ == "suspended") {
        s.state = "starting";
        s.page = decode;
        if (layer_state_ == "suspended")
            s.reason = "under an alert on the cluster";
        else if (holder_ == "stock")
            s.reason = "the stock map holds the slot";
        else if (holder_ == "foreign")
            s.reason = "another app holds the slot";
        else
            s.reason = layer_reason_;
    } else if (layer_state_ == "error") {
        s.state = "error";
        s.reason = layer_reason_;
        s.page = decode;
    } else {
        s.state = "idle";   /* stalled: no frames yet, or none for idle_ms */
        s.page = decode;
        s.reason = stream;
        s.stream_reason = !stream.empty();
    }
    return s;
}

}  // namespace woc
