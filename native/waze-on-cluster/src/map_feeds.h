// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Robert Nisipeanu
/* MapFeeds: the decoded map on the cluster, on the HUD, on both or on
 * neither, as the two settings say.
 *
 * The cluster's feed (map_feed.h), on `map`, is there while the cluster is
 * on; off, nothing of it exists, so the KOMBI shows its own content and no
 * guide hold is asked for. The HUD's is made while the HUD is on, beside
 * the cluster's. Off, nothing
 * of it exists: no connection, no layer, no thread, no copy. With neither,
 * wants_frames() is false: the capture decodes without pictures. With
 * feeds none of which is seen (MapFeed "Unseen"), unseen() is true: the
 * capture makes kUnseenFps pictures a second (picture_pace.h).
 *
 * Each feed is its own connection to the cluster renderer and its own
 * layer, so each slot is asked for, held and released on its own. A new
 * picture goes to the cluster's feed without a copy; the HUD's feed gets a
 * copy of the newest (MapFeed::latest) when its next frame is due, at most
 * hud_fps a second, and scales it on a worker thread to the size it is
 * shown at. A picture the same as the last goes to each feed as a repeat:
 * the cluster's last frame and the HUD's last scaled one again, with no
 * copy and no scaling, so both layers stay fed. cluster-render writes the
 * HUD's frames from the HUD's share of the upload budget (its README.md
 * "Upload budget"): a frame goes while the share has any allowance left,
 * exact, into debt, or as packed 4x4 blocks while it moves and the
 * cluster's writes wait (pan_blocks, as the cluster's), and waits while the
 * share is in debt.
 *
 * The HUD alone takes each frame itself, without a copy, with the whole
 * upload budget, at most hud_fps a second, and repeats as with the cluster.
 * A feed made while the other is there starts from its newest picture.
 *
 * The app's status is the cluster's (state off while it is off), with the
 * HUD's own state beside it (FeedStatus::hud_state): off, disabled as
 * cluster-render reports it, or its feed's state; and bmw_route while BMW's
 * own route keeps both away (set_bmw_route): the fullscreen map too, so the
 * whole cluster is BMW's then, and the panel is left as it is left for 0.
 *
 * Fullscreen (the setting `fullscreen`, the cluster map's layout): 0 the
 * map in its slot; 1 the cluster's feed on the renderer's whole-cluster
 * `panel` target (1920x720, over the gauges) instead of `map`, the map
 * under the dial faces and the KOMBI's own gauges seen through the holes
 * of fullscreen_holes. While `panel` shows, the KOMBI takes its own
 * right-side widget (slot 0x200, the one the BC button pages) off the
 * screen. With 1 the phone is asked for the whole cluster's map layout
 * (wants_fullscreen_layout, kFullscreenLayout: 1632x720, its safe area
 * Cockpit+'s, in the tool's cluster-map-layouts.json), whose pictures the
 * decoder marks as wide ones (MapFeed "Wide pictures"), so a switch
 * restarts nothing; where CarPlay's plan cannot have layouts, patchd plans
 * the phone's geometry for the whole cluster instead (patchd.js
 * wantedGeometry), whose pictures are wide by their size. Releases up to
 * 0.19.1.1 also had 2, the windowed map, read as 0 now. A switch between
 * the slot and the panel makes the new
 * feed first, started from the newest picture, then drops the old one, so
 * the map never goes blank beyond the panel scene's one-time load. The
 * status's fullscreen is achieved: 1 only while the cluster's feed is on
 * the panel, else 0: a renderer whose hello has no panel keeps the map in
 * its slot (one warning, the saved setting untouched).
 * While on the panel, a theme hosting the `map` target is ignored (host
 * events name the target), and BMW's turn box does not follow the panel
 * (cluster-render holds the map slot only).
 * The fade of the fullscreen map's kombi4 outline is the setting
 * fullscreen_fade (map_holes.h; set_fullscreen_fade): changed while the
 * map is on the panel, its mask is written again and nothing else moves.
 * The status's fullscreen_fade is that setting while a shape of
 * fullscreen_holes takes it, 0 otherwise (none, or each kombi4:F).
 *
 * Giving way: while the renderer says `panel` gives way (cluster-render
 * PROTOCOL.md "Giving way on request": a client asks it to, as the Cockpit
 * widgets app does during a phone call, whose card the KOMBI shows in its
 * right-side widget, off the screen while the panel shows; or the panel
 * gives way to a stock pop-up by itself, the list the steering wheel's
 * thumbwheel brings up, panel_yield_slots), a fullscreen 1 map leaves
 * the panel for its map slot, as with 0: a wide picture's wide_crop, by
 * default the part of it that was in the slot's place on the panel, at its
 * own size, so the map there keeps its size and place (Cockpit+ shows the
 * picture's middle, a twentieth smaller). It goes back when no client asks
 * any more, each way as a switch of the setting does it. The setting is
 * untouched: the status keeps fullscreen
 * 1, its target `map` and gave_way 1 saying where the map is and why.
 * With 0 the map is in its slot anyway. What the renderer says
 * counts from its hello to the cluster's feed, so a feed just made for
 * the other target keeps the answer of the one before until its own.
 *
 * Wide pictures (MapFeed "Wide pictures"): the pictures' size goes to every
 * feed (set_source), and to each made later, before any picture. */
#ifndef WOC_MAP_FEEDS_H
#define WOC_MAP_FEEDS_H

#include <poll.h>
#include <stdint.h>

#include <memory>
#include <string>
#include <vector>

#include "map_feed.h"
#include "turn_card.h"

namespace woc {

/* The whole cluster's map layout, the fullscreen map's: 1632x720, its safe
 * area 560x500 at 536,110 (the tool's cluster-map-layouts.json, which
 * patchd's catalogue takes as the installed tool's). */
extern const char *const kFullscreenLayout;

class MapFeeds {
public:
    /* base: the cluster's feed; cluster, hud: each on from the start, the
     * HUD at hud_fps frames a second at most; fullscreen: the cluster
     * map's layout from the start, 0 or 1 (the header's "Fullscreen"; 2,
     * an earlier release's windowed map, is 0). */
    MapFeeds(const FeedConfig &base, bool cluster, bool hud, unsigned hud_fps, unsigned fullscreen = 0);

    /* The cluster and the HUD on or off, each at once. */
    void set_cluster(bool on);
    void set_hud(bool on);
    /* The cluster map in its map slot (0) or over the whole cluster (1), at
     * once (the header's "Fullscreen"); kept for a cluster feed made later.
     * Another value is ignored. */
    void set_fullscreen(unsigned mode);
    /* The phone is to draw the cluster map in kFullscreenLayout: fullscreen 1
     * with a cluster feed, on the panel or giving way (its slot shows the
     * pictures' wide_crop then, which a switch of layout for a phone call
     * would only delay). */
    bool wants_fullscreen_layout() const { return cluster_ && fullscreen_ == 1; }
    /* The fade of the fullscreen map's kombi4 outline (the setting
     * fullscreen_fade, kFadeMin-kFadeMax pixels), at once: a map on the
     * panel has its mask written again, its layer untouched; kept for a
     * cluster feed made later. Another value is ignored. A kombi4:F shape
     * keeps its F. */
    void set_fullscreen_fade(unsigned px);
    /* While BMW's own route guides (GuidanceLink::bmw_route) neither feed
     * exists, whatever the settings, so the cluster and the HUD show BMW's
     * map and route; after, each is back as its setting says. */
    void set_bmw_route(bool on);
    /* A feed takes frames: the cluster's, or the HUD's with its layer made
     * and not disabled. */
    bool wants_frames() const;
    /* Of those, none is seen (MapFeed::unseen): the pictures go down to
     * kUnseenFps a second (picture_pace.h) until one is. */
    bool unseen() const;
    void set_picture_coming(bool coming);
    /* The HUD map's size and place as asked, kept for a HUD feed made
     * later; the status has the place as far as the HUD's feed puts it. */
    void set_hud_width(unsigned pct);
    void set_hud_offset(int dx, int dy);
    /* The HUD map kept shown over the stock HMI's pop-ups or not, kept for a
     * HUD feed made later. */
    void set_hud_keep_shown(bool keep);
    int hud_offset_x() const { return base_.hud_offset_x; }
    int hud_offset_y() const { return base_.hud_offset_y; }
    /* The cluster map layer's guide_hold. */
    void set_guide_hold(bool hold);
    /* The turn card over the cluster's map (turn_card.h): the manoeuvre it
     * shows (kind None: none) and where (top: at the top of the map; else
     * below the phone's position arrow), or no card at all while !on. A
     * host with a place for it at the top only gets the top one. Kept for a
     * cluster feed made later. */
    void set_turn_card(bool on, bool top);
    /* The card's size, 75-150 (%), around its top or bottom edge. */
    void set_turn_card_size(unsigned pct);
    void set_maneuver(const Maneuver &m);
    const Maneuver &maneuver() const { return maneuver_; }

    /* For poll(): each feed's renderer socket and scale-worker wakeup fd, appended. */
    size_t poll_fds(std::vector<pollfd> *fds) const;
    void poll(int64_t now_ms);
    /* Polls each feed using revents from fds[first..]; returns true when any
     * renderer socket reported input/hangup/error or its connection changed. */
    bool poll(int64_t now_ms, const std::vector<pollfd> &fds, size_t first);
    bool connected() const;
    bool scaling_busy() const;
    /* Until poll() has work for a feed that scales (the HUD's, or the
     * cluster's while hosted): a scaled frame to take, or the next one due
     * (-1: none). */
    int64_t wake_in_ms(int64_t now_ms) const;

    /* A wide picture's size for the pictures offered from now on
     * (MapFeed::set_source), the frames the texture's meanwhile; a picture
     * of the old size on its way between feeds is dropped. */
    void set_source(uint32_t w, uint32_t h);
    /* The size of the frames from now on, and the part of them the HUD
     * shows, to each feed (MapFeed::set_frame_size: a layout's, or the
     * texture's; the pictures are the frames), and to a feed made later. */
    void set_frame_size(uint32_t w, uint32_t h, const HudPart &hud = HudPart());
    void offer(std::vector<uint8_t> *atlas, uint64_t id, int64_t now_ms);
    void repeat(uint64_t id, int64_t now_ms);
    /* hosted_vpp_scale: the part the cluster's feed asks the decoder for
     * (MapFeed::part), while the HUD is off (its feed scales the whole
     * frame); and a frame that is a part, to the cluster's feed only. */
    OutputPart part() const { return cluster_ && !hud_ ? cluster_->part() : OutputPart(); }
    void offer_part(std::vector<uint8_t> *atlas, uint64_t id, const OutputPart &part, int64_t now_ms);
    void set_stream(bool live, bool frozen, Picture picture);

    FeedStatus status(const std::string &decode, const std::string &stream = std::string()) const;
    void request_report();
    std::string report() const;

    /* The cluster's renderer holds its map layer to this many updates a
     * second for another app (MapFeed::fps_cap); 0: not held, or no
     * cluster feed. The HUD's pictures come from the same decode at
     * hud_fps, which picture_rate keeps as a floor. */
    unsigned fps_cap() const { return cluster_ ? cluster_->fps_cap() : 0; }
    std::string fps_cap_app() const { return cluster_ ? cluster_->fps_cap_app() : std::string(); }

    /* The layout the cluster map's host wants (MapFeed::host_layout); empty
     * with none, the map not hosted or hidden there, or no cluster feed (the
     * HUD alone). */
    std::string host_layout() const { return cluster_ ? cluster_->host_layout() : std::string(); }
    /* The cluster's feed while there is one, else null. */
    MapFeed *cluster() { return cluster_.get(); }
    /* A map on the cluster for the turn card to go over: the cluster's feed,
     * the phone's stream live and its picture shown, in the small map's
     * layout (fullscreen 0): over a whole-cluster layout the Cockpit widgets
     * app draws the turn card (send_card), so the status names no setting
     * that keeps the card empty there either. */
    bool card_has_map() const { return cluster_ && !fullscreen_ && live_ && !frozen_ && picture_ == Picture::Shown; }
    /* The HUD's feed while there is one, else null. */
    MapFeed *hud_feed() { return hud_.get(); }

private:
    /* Each feed made or dropped to match its setting. */
    void follow();
    /* After the feeds' polls: a renderer without a panel, and the panel
     * asked to give way or no longer (the header's "Giving way"); true when
     * the cluster's feed was made again for it. */
    bool settle();
    /* The cluster's feed is the panel's: fullscreen 1 and not giving way. */
    bool on_panel() const { return fullscreen_ == 1 && !give_way_; }
    /* The HUD's copy of the newest picture, when it is due. */
    void feed_hud(int64_t now_ms);
    /* The cluster feed's config: base_, on `panel` with fullscreen 1
     * unless the panel gives way (map_rect is the map slot's). */
    FeedConfig cluster_config() const;
    /* Where the cluster map is, for the log. */
    const char *look() const;
    /* The card the settings and the manoeuvre make, to the cluster's feed. */
    void send_card();
    /* The card is the one for the bottom, and made again as a host coming or
     * going changes that. */
    bool compact_card() const;
    void follow_card();

    FeedConfig base_;
    unsigned hud_fps_;
    bool cluster_on_, hud_on_;
    unsigned fullscreen_;
    bool give_way_ = false;   /* the renderer says the panel is asked to give way */
    bool bmw_route_ = false;
    std::unique_ptr<MapFeed> cluster_, hud_;
    uint32_t src_w_, src_h_;   /* the pictures' size (set_source) */
    /* A feed of fc, told the pictures' size and the stream's state. */
    std::unique_ptr<MapFeed> make_feed(const FeedConfig &fc) const;
    std::vector<uint8_t> copy_;   /* a picture on its way from one feed to the other */
    uint64_t id_ = 0;   /* the newest frame's */
    uint32_t frame_w_, frame_h_;   /* the frames' size (set_frame_size) */
    HudPart hud_part_;             /* and the HUD's part of them */
    bool live_ = false, frozen_ = false;
    Picture picture_ = Picture::None;
    bool card_on_ = false, card_top_ = false;
    bool card_compact_ = false;   /* compact_card() at the last send_card() */
    unsigned card_size_pct_ = 100;
    Maneuver maneuver_;
    std::vector<uint8_t> card_;
};

}  // namespace woc

#endif
