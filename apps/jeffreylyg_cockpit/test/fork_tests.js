// SPDX-License-Identifier: GPL-3.0-only
'use strict';
/**
 * test/fork_tests.js - what this fork changed in Cockpit+'s app (cockpit_plus_tests.js keeps
 * Cockpit+'s own tests of what it did not):
 *
 *   node test/fork_tests.js
 *
 *  1. The widgets follow the cluster map's layout, read from waze-on-cluster's status: every
 *     widget on the panel with Fullscreen with dials (Cockpit+ 0.9.22's fullscreen), nothing
 *     otherwise (Windowed map, the map in its slot under the KOMBI's own gauges, or no map);
 *     never a host, never a layer that asks for a slot, never the HUD. The speed readout is
 *     cluster-render's text where it has text layers, a picture where it has not.
 *     During a phone call the panel is asked to give way (cluster-render's give_way) and the
 *     fullscreen layout's widgets go, as Cockpit+ gives its panel back; they return with the map.
 *     The lanes of the turn ahead are drawn under the turn card: this fork's own (Cockpit+
 *     0.9.22 draws lanes on its HUD only).
 *  2. Its diagnostics are Cockpit+'s, read-only, and no value is made up by default. Live data records for five
 *     minutes what the car tells the app and the cluster's slot table, with the list of the head unit's SOME/IP
 *     services, where Save logs of Maps on cluster takes them (vehicle_recorder.js).
 *  3. The staged tree (package/) is what the Store installs and what tools/gen.js makes; the
 *     package is that tree and a text file for each display language (tools/build.js). Its
 *     wording is Simplified Chinese and English alone: no Traditional Chinese is shipped.
 *  4. The menus work against the kit's head-unit stub, every row and button of them.
 */
const assert = require('assert');
const EventEmitter = require('events');
const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const PKG = path.join(ROOT, 'package');
const APP_DIR = path.join(PKG, 'javascript');
const {
    OverlayRenderer, PANEL_ALL_LAYERS, APP_NAME,
    SPEED_BASE, TURN_CARD_BASE, ETA_PILL_BASE, RIGHT_WIDGET_BASE,
    LANE_BAR_BASE, LANE_BAR_CELL, LANE_BAR_GAP, LANE_BAR_NUDGE, laneBarRect, laneBarKey,
} = require(path.join(APP_DIR, 'overlay_renderer'));
const { ClusterRender } = require(path.join(APP_DIR, 'cluster_render_client'));
const unitsMod = require(path.join(APP_DIR, 'units'));

let passed = 0;
const failed = [];
async function test(name, fn) {
    try {
        await fn();
    } catch (e) {
        failed.push(name);
        console.log('FAIL ' + name + '\n     ' + String(e && e.stack || e).split('\n').slice(0, 5).join('\n     '));
        return;
    }
    passed++;
    console.log('PASS ' + name);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const json = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

/* The members of a tgz tools/oap_pack.js wrote (ustar), by path: their bytes. */
function untar(file) {
    const tar = zlib.gunzipSync(fs.readFileSync(file));
    const out = {};
    let at = 0;
    while (at + 512 <= tar.length && tar[at] !== 0) {
        const field = (from, len) => {
            const b = tar.slice(at + from, at + from + len);
            const end = b.indexOf(0);
            return b.slice(0, end < 0 ? len : end).toString('utf8');
        };
        const prefix = field(345, 155);
        const size = parseInt(field(124, 12), 8);
        out[(prefix ? prefix + '/' : '') + field(0, 100)] = tar.slice(at + 512, at + 512 + size);
        at += 512 + Math.ceil(size / 512) * 512;
    }
    return out;
}

/* Every file under dir with its sha256, one a line. */
function snapshot(dir) {
    const out = [];
    (function walk(rel) {
        fs.readdirSync(path.join(dir, rel)).sort().forEach((n) => {
            const r = rel ? rel + '/' + n : n;
            if (fs.statSync(path.join(dir, r)).isDirectory()) walk(r);
            else out.push(r + ' ' + crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, r))).digest('hex'));
        });
    }(''));
    return out.join('\n');
}

/* A cluster-render that records what a client sends it, over a pair of in-memory streams. */
function fakeClusterRender(hello) {
    const env = { ops: [], layers: [], frames: [] };
    function wire(sock) {
        let buf = Buffer.alloc(0);
        sock.on('data', (chunk) => {
            buf = Buffer.concat([buf, chunk]);
            while (buf.length >= 5) {
                const len = buf.readUInt32LE(0);
                if (buf.length < 4 + len) break;
                const type = buf[4];
                const body = buf.slice(5, 4 + len);
                buf = buf.slice(4 + len);
                if (type === 0x4a) {
                    const m = JSON.parse(body.toString('utf8'));
                    env.ops.push(m);
                    if (m.op === 'hello') {
                        env.app = m.app;
                        const ev = Buffer.from(JSON.stringify(Object.assign({
                            ev: 'hello', backend: 'test', targets: 'map:1088x480,panel:1920x720,hud:800x480', proto: 1,
                        }, hello)), 'utf8');
                        const msg = Buffer.alloc(5 + ev.length);
                        msg.writeUInt32LE(ev.length + 1, 0);
                        msg[4] = 0x4a;
                        ev.copy(msg, 5);
                        sock.write(msg);
                    } else if (m.op === 'layer') {
                        env.layers.push(m);
                    }
                } else if (type === 0x46) {
                    env.frames.push({ ref: body.readUInt32LE(0), bytes: body.length });
                }
            }
        });
    }
    env.Client = class InMemoryClusterRender extends ClusterRender {
        _open() {
            if (this.closed || this.sock) return;
            const clientEnd = new EventEmitter();
            const serverEnd = new EventEmitter();
            clientEnd.write = (buf) => { setImmediate(() => serverEnd.emit('data', Buffer.from(buf))); return true; };
            serverEnd.write = (buf) => { setImmediate(() => clientEnd.emit('data', Buffer.from(buf))); return true; };
            clientEnd.destroy = () => { setImmediate(() => { clientEnd.emit('close'); serverEnd.emit('close'); }); };
            serverEnd.destroy = clientEnd.destroy;
            wire(serverEnd);
            this.sock = clientEnd;
            this.blocked = false;
            this.connected = false;
            this.inbuf = Buffer.alloc(0);
            clientEnd.on('connect', () => {
                this.connected = true;
                this._send({ op: 'hello', app: this.app, proto: 1 });
            });
            clientEnd.on('data', (d) => { if (this.sock === clientEnd) this._data(d); });
            clientEnd.on('close', () => { if (this.sock === clientEnd) { this.sock = null; this.ready = false; this.connected = false; } });
            setImmediate(() => clientEnd.emit('connect'));
        }
    };
    /* What each layer the client has looks like now: its `layer` message with every later `set`; a dropped one is gone. */
    env.state = () => {
        const byRef = {};
        env.ops.forEach((m) => {
            if (m.op === 'layer') byRef[m.ref] = Object.assign({}, m);
            else if (m.op === 'set' && byRef[m.ref]) Object.assign(byRef[m.ref], m);
            else if (m.op === 'drop') delete byRef[m.ref];
        });
        return Object.keys(byRef).map((k) => byRef[k]);
    };
    env.shown = (target) => env.state().filter((l) => l.visible && (!target || l.target === target));
    return env;
}

/* A drive with a route: a turn 200 m ahead, an arrival time, a song playing, a warm engine. */
function drivingModel() {
    return {
        units: unitsMod.METRIC_PRESET,
        profile: { vehicleType: 'ice', engineOn: true, mode: 'ice', isEv: false, isCold: false, coldCeilingRpm: null, alert: null },
        efficiency: { evKmPerKwh: null, fuelLPer100km: 7.1, isDfco: false },
        telemetry: {
            speedKmh: 72, rpm: 1800, stage: 'D', program: 'D', gear: 5, navRouteActive: true, navHasLanes: false,
            oilTempC: 92, coolantTempC: 90, gearboxOilC: 78, v12: 14.1, soc12: 88, cabinTempC: 22,
            hudNav: {
                routeActive: true,
                show: { kind: 'turn', dir: 'RIGHT', dist: '200', unit: 'm', road: 'Main Street' },
                turnDistMeters: 200,
                eta: { hour: 20, min: 45, text: '20:45', remainSec: 1320, remainMeters: 12400 },
            },
            media: { active: true, title: 'Midnight City', artist: 'M83', cover: null, playing: true, page: 'media', bcStep: 0 },
        },
    };
}

/* The app's settings as its menus leave them by default, with what app.js fixes. */
function defaultSettings(over) {
    const spec = json(path.join(ROOT, 'app.json'));
    const s = {};
    spec.settings.forEach((x) => { s[x.key] = x.default; });
    return Object.assign(s, appFixed(), over);
}
/* What Cockpit+ 0.9.22 draws fullscreen by default on a petrol car in D: its four widgets, the gear
 * under the speed and the outer readouts (brake bar, cabin temperature, the two corners). */
const FULLSCREEN = ['brake_rail', 'cabin_temp', 'corner_left', 'corner_right', 'eta_pill', 'gear_badge', 'guidance_turn_card', 'right_widget', 'speed'];
const WIDGETS = ['eta_pill', 'guidance_turn_card', 'right_widget', 'speed'];
/* The lanes before a right turn: four, the two on the right to take (the third goes straight on too). */
function rightTurnLanes() {
    return {
        lanes: [
            { follow: 'NONE', follows: [], others: ['LEFT'], hi: false, info: 'NONE' },
            { follow: 'NONE', follows: [], others: ['STRAIGHT_ON'], hi: false, info: 'NONE' },
            { follow: 'RIGHT', follows: ['RIGHT'], others: ['STRAIGHT_ON'], hi: true, info: 'NONE' },
            { follow: 'RIGHT', follows: ['RIGHT'], others: [], hi: true, info: 'NONE' },
        ],
        rec: 3,
        markers: ['SOLID', 'DASHED', 'DASHED', 'DASHED', 'SOLID'],
    };
}
/* The route's lanes as NavTracker.snapshot gives them: on the route, and on the manoeuvre shown. */
function giveLanes(model, row) {
    const hn = model.telemetry.hudNav;
    hn.lanes = row;
    hn.hasLanes = Boolean(row);
    if (hn.show) hn.show = Object.assign({}, hn.show, { lanes: row });
    model.telemetry.navHasLanes = Boolean(row);
}
function appFixed() {
    const src = fs.readFileSync(path.join(APP_DIR, 'app.js'), 'utf8');
    const m = /const FIXED_SETTINGS = (\{[\s\S]*?\n\});/.exec(src);
    assert(m, 'app.js names its FIXED_SETTINGS');
    return new Function('return ' + m[1])();
}

(async () => {
    await test('Layout: the widgets follow waze-on-cluster\'s status (panel, map slot, nothing), never host and never ask for a slot', async () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-layout-'));
        const confDir = path.join(tmp, 'conf');
        fs.mkdirSync(confDir);
        const waze = path.join(tmp, 'status.json');
        const say = (st) => fs.writeFileSync(waze, JSON.stringify(Object.assign({ ev: 'status', page: '', reason: '', cluster: 1, hud: 0 }, st)));
        const env = fakeClusterRender();
        const r = new OverlayRenderer({ ClusterRender: env.Client, confDir, wazeStatusPath: waze });
        const model = drivingModel();
        const settings = defaultSettings();
        let now = 10000;
        const frame = async (st) => {
            if (st) say(st);
            now += 600;   // past the 500 ms the status is kept for
            r.render(model, settings, now);
            await wait(30);
        };
        const visibleNames = () => Object.keys(r.layers).filter((n) => r.layers[n].visible).sort();

        // Windowed map (the map in its slot, as upstream): nothing at all, before and after the renderer is there
        say({ state: 'showing', target: 'map', fullscreen: 0 });
        r.render(model, settings, now);
        assert.strictEqual(r.lastSummary.mapLayout, 'none');
        r.connect();
        await wait(40);
        assert.strictEqual(env.app, APP_NAME);
        assert.strictEqual(APP_NAME, 'jeffreylyg_cockpit');
        await frame();
        assert.strictEqual(r.lastSummary.mapLayout, 'none');
        assert.strictEqual(r.lastSummary.panelAllowed, false);
        assert.strictEqual(env.layers.length, 0, 'Windowed map: no layer is made');
        assert.strictEqual(env.frames.length, 0, 'Windowed map: nothing is drawn');

        // no map at all, a stream that froze, a status file that is gone: nothing either
        await frame({ state: 'idle', target: 'map', fullscreen: 0 });
        await frame({ state: 'frozen', target: 'panel', fullscreen: 1 });
        fs.unlinkSync(waze);
        now += 600;
        r.render(model, settings, now);
        await wait(30);
        assert.strictEqual(r.lastSummary.mapLayout, 'none');
        assert.strictEqual(env.layers.length, 0, 'no map on the cluster: no layer is made');

        // Fullscreen with dials: Cockpit+ 0.9.22's fullscreen, on the panel
        await frame({ state: 'showing', target: 'panel', fullscreen: 1 });
        assert.strictEqual(r.lastSummary.mapLayout, 'panel');
        assert.strictEqual(r.lastSummary.panelAllowed, true);
        assert.strictEqual(r.lastSummary.hostModeActive, 'fullview_dials');
        assert.deepStrictEqual(visibleNames(), FULLSCREEN, 'the four widgets, the gear under the speed and the outer readouts');
        const onPanel = env.shown('panel');
        assert.strictEqual(onPanel.length, FULLSCREEN.length);
        assert.strictEqual(env.shown().length, FULLSCREEN.length, 'and nothing anywhere else');
        const rects = onPanel.map((l) => [l.x, l.y, l.w, l.h].join(','));
        [SPEED_BASE, TURN_CARD_BASE, ETA_PILL_BASE, RIGHT_WIDGET_BASE].forEach((b) => assert(rects.indexOf([b.x, b.y, b.w, b.h].join(',')) >= 0,
            'at Cockpit+\'s place: ' + JSON.stringify(b)));
        assert.strictEqual(r.lastSummary.showClusterSpeed, true, 'the speed readout is on with the panel (the KOMBI\'s digits are under the map)');
        assert.strictEqual(r.lastSummary.speedGpuText, false, 'drawn as a picture: this renderer says nothing of text layers');
        assert.strictEqual(r.lastSummary.rightWidgetPage, 'media');
        assert.strictEqual(env.frames.length, FULLSCREEN.length, 'each drawn once');
        const framesThen = env.frames.length;
        await frame();
        assert.strictEqual(env.frames.length, framesThen, 'the same values draw nothing again');

        // an earlier release's windowed map (fullscreen 2, the map in its slot): nothing, as with Windowed map
        await frame({ state: 'showing', target: 'map', fullscreen: 2 });
        assert.strictEqual(r.lastSummary.mapLayout, 'none');
        assert.strictEqual(env.shown().length, 0, 'the map in its slot: the cluster is BMW\'s');
        await frame({ state: 'showing', target: 'panel', fullscreen: 1 });
        assert.deepStrictEqual(visibleNames(), FULLSCREEN);

        // the route ends: the turn card and the arrival capsule go
        const route = model.telemetry.hudNav;
        model.telemetry.hudNav = { routeActive: false };
        model.telemetry.navRouteActive = false;
        await frame();
        assert(!visibleNames().includes('guidance_turn_card') && !visibleNames().includes('eta_pill'), 'no route: no card');
        model.telemetry.hudNav = route;
        model.telemetry.navRouteActive = true;

        // back to Fullscreen with dials, then to Windowed map: every layer hidden again
        await frame({ state: 'showing', target: 'panel', fullscreen: 1 });
        assert.strictEqual(env.shown('panel').length, FULLSCREEN.length);
        assert.strictEqual(env.shown('map').length, 0);
        await frame({ state: 'showing', target: 'map', fullscreen: 0 });
        assert.strictEqual(env.shown().length, 0, 'Windowed map: the cluster is BMW\'s');

        // switched off in its menu: nothing, whatever the layout
        settings.enabled = false;
        await frame({ state: 'showing', target: 'panel', fullscreen: 1 });
        assert.strictEqual(env.shown().length, 0);
        settings.enabled = true;
        await frame();
        assert.strictEqual(env.shown('panel').length, FULLSCREEN.length);

        // a widget turned off is not drawn; the others stay
        settings.clusterSpeedOverlay = 'off';
        settings.clusterEtaPill = false;
        await frame();
        assert.deepStrictEqual(visibleNames(), FULLSCREEN.filter((n) => n !== 'speed' && n !== 'eta_pill'));
        assert.strictEqual(r.lastSummary.showClusterSpeed, false);
        settings.clusterSpeedOverlay = 'auto';
        settings.clusterEtaPill = true;
        // each outer readout has its switch on the Cluster page: all off leaves the four widgets
        Object.assign(settings, { gearDisplay: 'off', brakeIndicator: 'off', cabinTempDisplay: false, cornerLeftDisplay: 'off', cornerRightDisplay: 'off' });
        await frame();
        assert.deepStrictEqual(visibleNames(), WIDGETS);
        const dflt = defaultSettings();
        ['gearDisplay', 'brakeIndicator', 'cabinTempDisplay', 'cornerLeftDisplay', 'cornerRightDisplay'].forEach((k) => { settings[k] = dflt[k]; });
        await frame();
        assert.deepStrictEqual(visibleNames(), FULLSCREEN);

        // over every frame: never a host, never a layer that asks for a slot, never the HUD, never another kind
        assert.strictEqual(env.ops.filter((m) => m.op === 'host' || m.op === 'unhost').length, 0, 'the map is waze-on-cluster\'s to place');
        env.layers.forEach((l) => {
            assert.strictEqual(l.kind, 'image');
            assert.strictEqual(l.contend, 0, 'a widget never takes a slot: it only shows over the map');
            assert(l.target === 'panel' || l.target === 'map', 'never the HUD: ' + l.target);
            assert(!l.exclusive && !l.prewarm && !l.preload);
        });
        const names = Object.keys(r.layers);
        names.forEach((n) => assert(PANEL_ALL_LAYERS.indexOf(n) >= 0, 'an unexpected layer: ' + n));
        assert(!names.some((n) => /^hud/.test(n)), 'no HUD layer is ever made: ' + names.join(', '));
        assert(r.layerCount() <= FULLSCREEN.length);

        // a panel slot set to another one (cluster-render.local.conf): the panel is left alone
        fs.writeFileSync(path.join(confDir, 'cluster-render.local.conf'), 'panel_slot = 0x202\n');
        await frame();
        assert.strictEqual(r.lastSummary.panelAllowed, false);
        assert.strictEqual(env.shown().length, 0);
        fs.unlinkSync(path.join(confDir, 'cluster-render.local.conf'));

        r.close();
        fs.rmSync(tmp, { recursive: true, force: true });
    });

    await test('Layout: no status, or one from a waze-on-cluster without the layout, draws nothing; the bench names its own', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-layout2-'));
        const waze = path.join(tmp, 'status.json');
        const model = drivingModel();
        // upstream's waze-on-cluster: no "fullscreen" in its status, the map in its slot
        fs.writeFileSync(waze, JSON.stringify({ ev: 'status', state: 'showing', target: 'map' }));
        const r = new OverlayRenderer({ wazeStatusPath: waze, confDir: tmp });
        r.render(model, defaultSettings(), 1000);
        assert.strictEqual(r.lastSummary.mapLayout, 'none');
        assert.strictEqual(Object.keys(r.layers).filter((n) => r.layers[n].visible).length, 0);
        // a map hosted in another app's scene is not this app's to draw over
        fs.writeFileSync(waze, JSON.stringify({ ev: 'status', state: 'showing', target: 'theme', fullscreen: 0, hosted: 1 }));
        r.render(model, defaultSettings(), 2000);
        assert.strictEqual(r.lastSummary.mapLayout, 'none');
        // not JSON
        fs.writeFileSync(waze, '{"ev":"status","sta');
        r.render(model, defaultSettings(), 3000);
        assert.strictEqual(r.lastSummary.mapLayout, 'none');

        // tests and the bench: a named layout, or the panel's without a status file
        const bench = new OverlayRenderer({ allowPanel: true });
        bench.render(model, defaultSettings(), 1000);
        assert.strictEqual(bench.lastSummary.mapLayout, 'panel');
        // the turn card has something drawn on it
        const panel = new OverlayRenderer({ allowPanel: true, mapLayout: 'panel' });
        panel.render(model, defaultSettings(), 1000);
        let lit = 0;
        const d = panel.layers.guidance_turn_card.cv.d;
        for (let i = 3; i < d.length; i += 4) if (d[i] > 0) lit++;
        assert(lit > 2000, 'the turn card has something drawn on it: ' + lit);

        // the gear: under the speed, next to D or not at all, the three the menu offers; a value
        // that is none of them (no build's menu saved one) draws as Off does
        const drawn = (gearDisplay) => {
            const g = new OverlayRenderer({ allowPanel: true, mapLayout: 'panel' });
            g.render(model, defaultSettings({ gearDisplay }), 1000);
            return Object.keys(g.layers).filter((n) => g.layers[n].visible).sort()
                .map((n) => n + ':' + (g.layers[n].cv ? crypto.createHash('sha1').update(Buffer.from(g.layers[n].cv.d)).digest('hex') : '-'))
                .join(' ');
        };
        const off = drawn('off');
        assert.notStrictEqual(drawn('below_speed'), off, 'the gear shows under the speed');
        assert.notStrictEqual(drawn('next_to_d'), off, 'or next to D');
        assert.notStrictEqual(drawn('below_speed'), drawn('next_to_d'), 'in another place');
        assert.strictEqual(drawn('somewhere'), off, 'a value that is no option draws no gear');
        // its colour: under the speed the app's cyan (COL.gear), where white washed out over a day map; beside
        // BMW's own D in the black bottom bar white, as that D
        const has = (layer, rgb) => {
            const px = layer.cv.d;
            for (let i = 0; i < px.length; i += 4) {
                if (px[i + 3] === 255 && px[i] === rgb[0] && px[i + 1] === rgb[1] && px[i + 2] === rgb[2]) return true;
            }
            return false;
        };
        const CYAN = [0x38, 0xc7, 0xff], WHITE = [0xf2, 0xf5, 0xfa];
        const under = new OverlayRenderer({ allowPanel: true, mapLayout: 'panel' });
        under.render(model, defaultSettings({ gearDisplay: 'below_speed' }), 1000);
        assert(has(under.layers.gear_badge, CYAN) && !has(under.layers.gear_badge, WHITE), 'under the speed: cyan, not white');
        const lines = new OverlayRenderer({ allowPanel: true, mapLayout: 'panel' });
        lines.render(model, defaultSettings({ gearDisplay: 'below_speed', belowSpeedLine1: 'efficiency', belowSpeedLine2: 'power' }), 1000);
        assert(has(lines.layers.below_speed, CYAN), 'beside the readings under the speed: cyan too');
        const besideD = new OverlayRenderer({ allowPanel: true, mapLayout: 'panel' });
        besideD.render(model, defaultSettings({ gearDisplay: 'next_to_d' }), 1000);
        assert(has(besideD.layers.gear_d, WHITE) && !has(besideD.layers.gear_d, CYAN), 'next to D: white');
        fs.rmSync(tmp, { recursive: true, force: true });
    });

    await test('Phone call: the panel is asked to give way and the widgets go at once, as Cockpit+ gives its panel back; they return with the map; ' +
        'the steering wheel\'s list, which the renderer gives the panel up for by itself: the widgets go and return with the map, nothing asked', async () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-call-'));
        const confDir = path.join(tmp, 'conf');
        fs.mkdirSync(confDir);
        const waze = path.join(tmp, 'status.json');
        const say = (st) => fs.writeFileSync(waze, JSON.stringify(Object.assign({ ev: 'status', page: '', reason: '', cluster: 1, hud: 0 }, st)));
        const settings = defaultSettings();
        /* the hub's call fields (signals.js snapshot): none, or as given */
        const drive = (callFields) => {
            const m = drivingModel();
            Object.assign(m.telemetry, { callState: 0, callActive: false, callRinging: false, callEndedAt: 0, callHoldActive: false }, callFields);
            return m;
        };
        const RINGING = { callState: 1, callActive: true, callRinging: true, callHoldActive: true };
        const TALKING = { callState: 2, callActive: true, callRinging: false, callHoldActive: true };
        let now = 10000;
        const visible = (r) => Object.keys(r.layers).filter((n) => r.layers[n].visible).sort();
        const asks = (env) => env.ops.filter((m) => m.op === 'give_way').map((m) => m.target + ':' + m.on);

        // a cluster-render that takes the ask (its hello says give_way 1)
        const env = fakeClusterRender({ give_way: 1, giving_way: '' });
        const r = new OverlayRenderer({ ClusterRender: env.Client, confDir, wazeStatusPath: waze });
        const frame = async (model, st) => {
            if (st) say(st);
            now += 600;   // past the 500 ms the status is kept for
            r.render(model, settings, now);
            await wait(30);
        };
        say({ state: 'showing', target: 'panel', fullscreen: 1 });
        r.connect();
        await wait(40);
        await frame(drive());
        assert.deepStrictEqual(visible(r), FULLSCREEN, 'no call: every widget over the fullscreen map');
        assert.deepStrictEqual(asks(env), [], 'and nothing asked of the renderer');
        assert.strictEqual(r.lastSummary.phoneCallYield, false);

        // An incoming call: asked once, and the widgets hidden at once, before the map has moved
        await frame(drive(RINGING));
        assert.deepStrictEqual(asks(env), ['panel:1'], 'the panel asked to give way');
        assert.strictEqual(r.lastSummary.phoneCallYield, true);
        assert.strictEqual(r.lastSummary.giveWayAsked, true);
        assert.strictEqual(r.lastSummary.panelAllowed, false, 'Cockpit+: an incoming call must yield panel 0x203 to BMW\'s call card');
        assert.strictEqual(r.lastSummary.mapLayout, 'panel', 'waze-on-cluster\'s status still has the map on the panel');
        assert.strictEqual(r.lastSummary.callYielding, true);
        assert.deepStrictEqual(visible(r), [], 'no widget stays');
        assert.strictEqual(env.shown().length, 0, 'none shown to the renderer, so the panel can go');

        // waze-on-cluster has taken the map to its slot (still fullscreen 1, gave_way): nothing drawn there
        // either, as Cockpit+ draws nothing during a call; the ask is not sent twice
        await frame(drive(TALKING), { state: 'showing', target: 'map', fullscreen: 1, gave_way: 1 });
        assert.strictEqual(r.lastSummary.mapLayout, 'none');
        assert.strictEqual(r.lastSummary.callYielding, true);
        assert.strictEqual(r.lastSummary.panelAllowed, false, 'Cockpit+: an active call keeps panel 0x203 yielded');
        assert.deepStrictEqual(visible(r), []);
        assert.deepStrictEqual(asks(env), ['panel:1']);

        // Hung up: the ask held 2 s more (the hub's callHoldActive), then taken back; the widgets return
        // only with the map, once waze-on-cluster's status has it on the panel again
        await frame(drive({ callEndedAt: now, callHoldActive: true }));
        assert.deepStrictEqual(asks(env), ['panel:1'], 'held through the 2 s after the call');
        assert.strictEqual(r.lastSummary.phoneCallYield, true);
        await frame(drive({ callEndedAt: now - 2500 }));
        assert.deepStrictEqual(asks(env), ['panel:1', 'panel:0'], 'the ask taken back');
        assert.strictEqual(r.lastSummary.phoneCallYield, false);
        assert.strictEqual(r.lastSummary.callYielding, false);
        assert.deepStrictEqual(visible(r), [], 'the map is still in its slot: nothing drawn yet');
        await frame(drive(), { state: 'showing', target: 'panel', fullscreen: 1 });
        assert.deepStrictEqual(visible(r), FULLSCREEN, 'the map back on the panel: every widget again');
        assert.strictEqual(env.shown('panel').length, FULLSCREEN.length);

        // The steering wheel's list (phone, media): cluster-render lets the panel go for it by itself and
        // waze-on-cluster takes the map to its slot (gave_way), with no call: nothing is drawn, as during
        // a call, and this app asks for nothing; the widgets return with the map
        await frame(drive(), { state: 'showing', target: 'map', fullscreen: 1, gave_way: 1 });
        assert.strictEqual(r.lastSummary.mapLayout, 'none');
        assert.strictEqual(r.lastSummary.phoneCallYield, false);
        assert.deepStrictEqual(visible(r), [], 'the list: no widget while the map is in its slot');
        assert.strictEqual(env.shown().length, 0, 'none wants the panel, so it stays gone for the list');
        assert.deepStrictEqual(asks(env), ['panel:1', 'panel:0'], 'the app asks nothing for the list');
        await frame(drive(), { state: 'showing', target: 'panel', fullscreen: 1 });
        assert.deepStrictEqual(visible(r), FULLSCREEN, 'the list gone, the map back on the panel: every widget again');

        // Windowed map: the panel is not up, so BMW's call card shows anyway, and nothing is drawn; the
        // ask goes all the same (the layout may change during the call)
        await frame(drive(), { state: 'showing', target: 'map', fullscreen: 0 });
        assert.deepStrictEqual(visible(r), []);
        await frame(drive(TALKING));
        assert.deepStrictEqual(asks(env), ['panel:1', 'panel:0', 'panel:1']);
        assert.strictEqual(r.lastSummary.phoneCallYield, true);
        assert.strictEqual(r.lastSummary.callYielding, false, 'nothing of the map in its slot gives way');
        assert.deepStrictEqual(visible(r), [], 'nothing drawn');

        // the widgets switched off during a call: the ask is taken back with them
        settings.enabled = false;
        await frame(drive(TALKING));
        assert.deepStrictEqual(asks(env), ['panel:1', 'panel:0', 'panel:1', 'panel:0']);
        assert.strictEqual(r.lastSummary.phoneCallYield, false);
        assert.strictEqual(env.shown().length, 0);
        settings.enabled = true;
        await frame(drive(TALKING));
        assert.deepStrictEqual(asks(env).slice(-1), ['panel:1'], 'and asked again when they are switched on');
        r.close();

        // A cluster-render that does not take the ask (an older one): nothing is sent, the map stays on the
        // panel, and the widgets with it, as before
        const old = fakeClusterRender();
        const ro = new OverlayRenderer({ ClusterRender: old.Client, confDir, wazeStatusPath: waze });
        say({ state: 'showing', target: 'panel', fullscreen: 1 });
        ro.connect();
        await wait(40);
        now += 600;
        ro.render(drive(TALKING), settings, now);
        await wait(30);
        assert.deepStrictEqual(asks(old), [], 'an older renderer is not asked');
        assert.strictEqual(ro.lastSummary.giveWayAsked, true, 'the ask is kept for a renderer that takes it');
        assert.strictEqual(ro.lastSummary.phoneCallYield, false);
        assert.strictEqual(ro.lastSummary.panelAllowed, true);
        assert.deepStrictEqual(visible(ro), FULLSCREEN, 'the widgets stay over the map that stays');
        ro.close();

        // Without a renderer (headless, as Cockpit+'s own tests run it): the widgets yield as Cockpit+'s do
        const rh = new OverlayRenderer({ confDir, wazeStatusPath: waze });
        now += 600;
        rh.render(drive(RINGING), settings, now);
        assert.strictEqual(rh.lastSummary.phoneCallYield, true);
        assert.strictEqual(rh.lastSummary.panelAllowed, false);
        rh.close();
    });

    await test('Lanes: the lanes of the turn ahead under the turn card; the strip moves with the card and has its own switch, size, background and offsets', async () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-lanes-'));
        const confDir = path.join(tmp, 'conf');
        fs.mkdirSync(confDir);
        const waze = path.join(tmp, 'status.json');
        const say = (st) => fs.writeFileSync(waze, JSON.stringify(Object.assign({ ev: 'status', page: '', reason: '', cluster: 1, hud: 0 }, st)));
        const PANEL = { w: 1920, h: 720 };
        const env = fakeClusterRender();
        const r = new OverlayRenderer({ ClusterRender: env.Client, confDir, wazeStatusPath: waze });
        const model = drivingModel();
        const settings = defaultSettings();
        assert.strictEqual(settings.clusterLaneBar, true, 'on unless switched off');
        let now = 10000;
        const frame = async (st) => {
            if (st) say(st);
            now += 600;   // past the 500 ms the status is kept for
            r.render(model, settings, now);
            await wait(30);
        };
        const visible = () => Object.keys(r.layers).filter((n) => r.layers[n].visible).sort();
        const rectOf = (name) => Object.assign({}, r.layers[name].rect);
        const px = (cv, x, y) => { const o = (y * cv.w + x) * 4; return [cv.d[o], cv.d[o + 1], cv.d[o + 2], cv.d[o + 3]]; };
        const count = (cv, x0, x1, y0, y1, is) => {
            let n = 0;
            for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (is(px(cv, x, y))) n++;
            return n;
        };
        const bright = (p) => p[3] > 200 && p[0] > 225 && p[1] > 225 && p[2] > 225;                 // an arrow to follow
        const dim = (p) => p[3] > 200 && p[0] > 95 && p[0] < 140 && p[2] > 140 && p[2] < 185;       // another arrow, a lane line
        const blue = (p) => p[3] > 200 && p[0] < 110 && p[1] > 170 && p[2] > 230;                   // the line under a lane to take

        // the strip's place: centred under the turn card, a few pixels below it; at the card's place without the card
        assert.deepStrictEqual(laneBarRect(TURN_CARD_BASE, true, 1, PANEL), { x: 822, y: 118, w: 276, h: 74 });
        assert.deepStrictEqual(laneBarRect(TURN_CARD_BASE, true, 1, PANEL),
            { x: 960 - LANE_BAR_BASE.w / 2, y: TURN_CARD_BASE.y + TURN_CARD_BASE.h + LANE_BAR_GAP, w: LANE_BAR_BASE.w, h: LANE_BAR_BASE.h });
        assert.deepStrictEqual(laneBarRect(TURN_CARD_BASE, false, 1, PANEL), { x: 822, y: TURN_CARD_BASE.y, w: 276, h: 74 });
        assert.deepStrictEqual(laneBarRect({ x: 0, y: 0, w: 100, h: 50 }, true, 1.3, PANEL), { x: 0, y: 54, w: 359, h: 96 }, 'kept inside its target');
        assert.deepStrictEqual(laneBarRect(TURN_CARD_BASE, true, 1, PANEL, 30, 12), { x: 852, y: 130, w: 276, h: 74 }, 'its own offsets, from its place under the card');
        assert.deepStrictEqual(LANE_BAR_NUDGE, { minX: -520, maxX: 520, minY: -120, maxY: 520 });
        assert.deepStrictEqual(laneBarRect(TURN_CARD_BASE, true, 1, PANEL, -9999, 9999), { x: 822 - 520, y: 118 + 520, w: 276, h: 74 }, 'as far as the position page moves it');
        assert.deepStrictEqual(laneBarRect({ x: 1800, y: 600, w: 100, h: 50 }, true, 1, PANEL, 520, 520), { x: PANEL.w - 276, y: PANEL.h - 74, w: 276, h: 74 },
            'and never out of the panel');

        // Fullscreen with dials, a route that gives no lanes: Cockpit+'s widgets alone, no layer made for the lanes
        say({ state: 'showing', target: 'panel', fullscreen: 1 });
        r.connect();
        await wait(40);
        await frame();
        assert.deepStrictEqual(visible(), FULLSCREEN);
        assert.strictEqual(r.layers.lane_bar, undefined);
        assert.strictEqual(r.lastSummary.showClusterLaneBar, false);

        // the route gives lanes: the strip under the turn card, on the panel, never asking for a slot
        giveLanes(model, rightTurnLanes());
        await frame();
        assert.deepStrictEqual(visible(), FULLSCREEN.concat('lane_bar').sort());
        assert.strictEqual(r.lastSummary.showClusterLaneBar, true);
        assert.deepStrictEqual(rectOf('lane_bar'), { x: 822, y: 118, w: 276, h: 74 });
        const sent = env.shown('panel').find((l) => l.w === 276 && l.h === 74);
        assert(sent, 'the renderer has the strip on the panel');
        assert.deepStrictEqual([sent.x, sent.y, sent.kind, sent.contend], [822, 118, 'image', 0]);
        assert.strictEqual(env.shown('panel').length, FULLSCREEN.length + 1);
        const tc = rectOf('guidance_turn_card');
        assert.strictEqual(rectOf('lane_bar').y, tc.y + tc.h + LANE_BAR_GAP, 'right under the card');
        assert.strictEqual(rectOf('lane_bar').x + 276 / 2, tc.x + tc.w / 2, 'centred on it');

        // what is drawn: four lanes of 40x50 in the middle; the two to take bright with a blue line under them, the
        // others dim; on the turn card's plate
        const strip = () => r.layers.lane_bar.cv;   // the layer is made anew when its size changes
        const x0 = (LANE_BAR_BASE.w - 4 * LANE_BAR_CELL.w) / 2;
        const lane = (i, is) => count(strip(), x0 + i * LANE_BAR_CELL.w + 3, x0 + (i + 1) * LANE_BAR_CELL.w - 3, 6, 60, is);
        const under = (i) => count(strip(), x0 + i * LANE_BAR_CELL.w, x0 + (i + 1) * LANE_BAR_CELL.w, 60, 68, blue);
        assert.deepStrictEqual([strip().w, strip().h], [276, 74]);
        assert.deepStrictEqual([0, 1].map((i) => lane(i, bright)), [0, 0], 'the lanes not to take have no bright arrow');
        [2, 3].forEach((i) => assert(lane(i, bright) > 150, 'lane ' + i + ' to take has a bright arrow: ' + lane(i, bright)));
        [0, 1, 2].forEach((i) => assert(lane(i, dim) > 100, 'lane ' + i + ' has a dim arrow (the straight-on one is not the route\'s): ' + lane(i, dim)));
        assert.deepStrictEqual([0, 1].map(under), [0, 0], 'no line under the lanes not to take');
        [2, 3].forEach((i) => assert(under(i) > 60, 'a blue line under lane ' + i + ': ' + under(i)));
        assert(px(strip(), 48, 37)[3] > 40, 'the turn card\'s plate (light glass) is behind the lanes');
        assert.strictEqual(px(strip(), 20, 37)[3], 0, 'as wide as the lanes need, no wider');
        const brightAtStandard = count(strip(), 0, 276, 0, 74, bright);

        // the same lanes draw nothing again; neither does NavTracker's promotion animation or BMW's second row
        // (the lanes after these), which the strip does not show
        const framesThen = env.frames.length;
        await frame();
        const stacked = rightTurnLanes();
        stacked.next = { lanes: [{ follow: 'LEFT', follows: ['LEFT'], others: [], hi: true, info: 'NONE' }], rec: 0, markers: ['SOLID', 'SOLID'] };
        stacked.anim = { t: 0.5, droppedRow: stacked.next };
        assert.strictEqual(laneBarKey(stacked), laneBarKey(rightTurnLanes()));
        giveLanes(model, stacked);
        await frame();
        assert.strictEqual(env.frames.length, framesThen, 'nothing sent for the same lanes');
        // other lanes to take: the strip alone is sent again
        const left = rightTurnLanes();
        left.lanes.forEach((l, i) => { l.hi = i === 0; l.follows = i === 0 ? ['LEFT'] : []; l.follow = i === 0 ? 'LEFT' : 'NONE'; l.others = i === 0 ? [] : ['STRAIGHT_ON']; });
        assert.notStrictEqual(laneBarKey(left), laneBarKey(rightTurnLanes()));
        giveLanes(model, left);
        await frame();
        const again = env.frames.slice(framesThen);
        assert(again.length >= 1 && again.every((f) => f.ref === r.layers.lane_bar.ref), 'only the lane strip is redrawn');
        assert(lane(0, bright) > 150 && lane(3, bright) === 0 && under(0) > 60 && under(3) === 0, 'now the left lane is the one to take');
        giveLanes(model, rightTurnLanes());
        await frame();

        // lanes can come before the turn card does (it waits for its distance), or before any manoeuvre: the strip
        // shows as soon as there are lanes, at the same place
        const hn = model.telemetry.hudNav;
        const turn = hn.show;
        hn.turnDistMeters = 600;
        hn.show = Object.assign({}, turn, { dist: '600' });
        now += 3000;   // past the card's 2.5 s hold
        await frame();
        assert.deepStrictEqual(visible(), FULLSCREEN.filter((n) => n !== 'guidance_turn_card').concat('lane_bar').sort());
        assert.deepStrictEqual(rectOf('lane_bar'), { x: 822, y: 118, w: 276, h: 74 });
        hn.show = null;
        await frame();
        assert(visible().indexOf('lane_bar') >= 0, 'lanes without a manoeuvre are shown too');
        hn.turnDistMeters = 200;
        hn.show = turn;
        await frame();
        assert.deepStrictEqual(visible(), FULLSCREEN.concat('lane_bar').sort());

        // its switch (Nav cards and speed): off hides it and nothing else
        settings.clusterLaneBar = false;
        await frame();
        assert.deepStrictEqual(visible(), FULLSCREEN);
        assert.strictEqual(r.lastSummary.showClusterLaneBar, false);
        settings.clusterLaneBar = true;
        await frame();
        assert.deepStrictEqual(visible(), FULLSCREEN.concat('lane_bar').sort());

        // it sits under the turn card and moves with it; a larger card pushes it down and leaves its size alone, and
        // the card's plate is not its own; with the card switched off it takes the card's place
        settings.turnCardNudgeX = 40;
        settings.turnCardNudgeY = 20;
        await frame();
        assert.deepStrictEqual(rectOf('lane_bar'), { x: 862, y: 138, w: 276, h: 74 });
        settings.turnCardNudgeX = 0;
        settings.turnCardNudgeY = 0;
        settings.turnCardScale = 'large';
        settings.turnCardPlate = 'none';
        await frame();
        assert.deepStrictEqual(rectOf('guidance_turn_card'), { x: 730, y: 18, w: 460, h: 110 });
        assert.deepStrictEqual(rectOf('lane_bar'), { x: 822, y: 18 + 110 + LANE_BAR_GAP, w: 276, h: 74 }, 'under the larger card, at its own size');
        assert(px(strip(), 48, 37)[3] > 40, 'on its own plate, the card having none');
        settings.turnCardScale = 'standard';
        settings.turnCardPlate = 'glass_light';
        settings.clusterTurnCard = false;
        await frame();
        assert.deepStrictEqual(visible(), FULLSCREEN.filter((n) => n !== 'guidance_turn_card').concat('lane_bar').sort());
        assert.deepStrictEqual(rectOf('lane_bar'), { x: 822, y: TURN_CARD_BASE.y, w: 276, h: 74 }, 'the card\'s place, the card being off');
        settings.clusterTurnCard = true;
        await frame();

        // its own size and background (Nav cards and speed) and its own offsets (Widget positions)
        const dflt = defaultSettings();
        assert.deepStrictEqual([dflt.laneBarScale, dflt.laneBarPlate, dflt.laneBarNudgeX, dflt.laneBarNudgeY], ['standard', 'glass_light', 0, 0]);
        settings.laneBarScale = 'large';
        await frame();
        assert.deepStrictEqual(rectOf('lane_bar'), { x: 802, y: 118, w: 317, h: 85 });
        assert.deepStrictEqual(rectOf('guidance_turn_card'), Object.assign({}, TURN_CARD_BASE), 'the card keeps its size');
        assert(count(strip(), 0, 317, 0, 85, bright) > brightAtStandard * 1.2, 'larger arrows on the larger strip');
        settings.laneBarScale = 'standard';
        settings.laneBarPlate = 'none';
        await frame();
        assert.strictEqual(px(strip(), 48, 37)[3], 0, 'no plate behind the lanes');
        assert(lane(3, bright) > 150 && under(3) > 60, 'the lanes are drawn all the same');
        assert(px(r.layers.guidance_turn_card.cv, 200, 6)[3] > 40, 'the card keeps its plate');
        settings.laneBarPlate = 'glass';
        await frame();
        assert(px(strip(), 48, 37)[3] > 140, 'the deep glass plate');
        settings.laneBarPlate = 'glass_light';
        settings.laneBarNudgeX = 30;
        settings.laneBarNudgeY = 12;
        await frame();
        assert.deepStrictEqual(rectOf('lane_bar'), { x: 852, y: 130, w: 276, h: 74 }, 'moved from its place under the card');
        assert.deepStrictEqual(rectOf('guidance_turn_card'), Object.assign({}, TURN_CARD_BASE), 'the card stays');
        settings.turnCardNudgeX = 40;
        await frame();
        assert.deepStrictEqual(rectOf('lane_bar'), { x: 892, y: 130, w: 276, h: 74 }, 'and still with the card');
        settings.turnCardNudgeX = 0;
        settings.laneBarNudgeX = -9999;
        settings.laneBarNudgeY = 9999;
        await frame();
        assert.deepStrictEqual(rectOf('lane_bar'), { x: 822 + LANE_BAR_NUDGE.minX, y: 118 + LANE_BAR_NUDGE.maxY, w: 276, h: 74 }, 'no further than the position page goes');
        settings.laneBarNudgeX = 0;
        settings.laneBarNudgeY = 0;
        await frame();
        assert.deepStrictEqual(rectOf('lane_bar'), { x: 822, y: 118, w: 276, h: 74 });
        // the position page keeps to the limits the renderer has (app.js POS_TARGETS)
        const appSrc = fs.readFileSync(path.join(APP_DIR, 'app.js'), 'utf8');
        const lim = /lane_bar:\s*\{[^}]*xKey: 'laneBarNudgeX',\s*yKey: 'laneBarNudgeY',\s*minX: (-?\d+), maxX: (-?\d+), minY: (-?\d+), maxY: (-?\d+)/.exec(appSrc);
        assert(lim, 'app.js has the lane strip among the widgets to move');
        assert.deepStrictEqual(lim.slice(1).map(Number), [LANE_BAR_NUDGE.minX, LANE_BAR_NUDGE.maxX, LANE_BAR_NUDGE.minY, LANE_BAR_NUDGE.maxY]);

        // more lanes than six: the six round the ones to take, the cut ends marked; one lane: a narrow plate
        const eight = { lanes: [], rec: 3, markers: [] };
        for (let i = 0; i < 8; i++) {
            const take = i >= 2 && i <= 4;
            eight.lanes.push({ follow: take ? 'STRAIGHT_ON' : 'NONE', follows: take ? ['STRAIGHT_ON'] : [], others: take ? [] : [i < 2 ? 'LEFT' : 'RIGHT'], hi: take, info: 'NONE' });
            eight.markers.push(i === 0 ? 'SOLID' : 'DASHED');
        }
        eight.markers.push('SOLID');
        const k8 = laneBarKey(eight);
        assert.strictEqual(k8.split('|')[0].split(',').length, 6, 'six lanes of eight: ' + k8);
        assert(/\|LR$/.test(k8), 'cut at both ends: ' + k8);
        giveLanes(model, eight);
        await frame();
        assert.deepStrictEqual(rectOf('lane_bar'), { x: 822, y: 118, w: 276, h: 74 }, 'the strip keeps its size');
        assert(px(strip(), 8, 37)[3] > 40 && px(strip(), 267, 37)[3] > 40, 'six lanes fill the plate');
        const of6 = (i, is) => count(strip(), 18 + i * 40 + 3, 18 + (i + 1) * 40 - 3, 6, 60, is);
        assert.deepStrictEqual([0, 4, 5].map((i) => of6(i, bright)), [0, 0, 0], 'the lanes beside the ones to take are dim');
        [1, 2, 3].forEach((i) => assert(of6(i, bright) > 150, 'lane ' + i + ' of the six is to take'));
        giveLanes(model, { lanes: [{ follow: 'SLIGHT_LEFT', follows: ['SLIGHT_LEFT'], others: [], hi: true, info: 'NONE' }], rec: 0, markers: ['SOLID', 'SOLID'] });
        await frame();
        assert(px(strip(), 138, 8)[3] > 40 && px(strip(), 90, 37)[3] === 0, 'one lane: a plate one lane wide');
        giveLanes(model, rightTurnLanes());
        await frame();

        // the route ends: the strip goes with the cards; Windowed map: nothing
        const route = model.telemetry.hudNav;
        model.telemetry.hudNav = { routeActive: false };
        model.telemetry.navRouteActive = false;
        model.telemetry.navHasLanes = false;
        await frame();
        assert(!visible().includes('lane_bar'), 'no route: no lanes');
        assert.strictEqual(r.lastSummary.showClusterLaneBar, false);
        model.telemetry.hudNav = route;
        model.telemetry.navRouteActive = true;
        await frame();
        assert.deepStrictEqual(visible(), FULLSCREEN.concat('lane_bar').sort());
        await frame({ state: 'showing', target: 'map', fullscreen: 0 });
        assert.strictEqual(env.shown().length, 0, 'Windowed map: the cluster is BMW\'s');

        // over every frame: never a host, never a layer that asks for a slot, never the HUD
        assert.strictEqual(env.ops.filter((m) => m.op === 'host' || m.op === 'unhost').length, 0);
        env.layers.forEach((l) => {
            assert.strictEqual(l.kind, 'image');
            assert.strictEqual(l.contend, 0);
            assert(l.target === 'panel' || l.target === 'map', 'never the HUD: ' + l.target);
        });
        Object.keys(r.layers).forEach((n) => assert(PANEL_ALL_LAYERS.indexOf(n) >= 0, 'an unexpected layer: ' + n));
        assert(PANEL_ALL_LAYERS.indexOf('lane_bar') >= 0);
        r.close();
        const panel = new OverlayRenderer({ allowPanel: true, mapLayout: 'panel' });

        // a phone call gives the fullscreen layout's cluster back: the strip goes with the other widgets
        const call = drivingModel();
        giveLanes(call, rightTurnLanes());
        Object.assign(call.telemetry, { callState: 2, callActive: true, callRinging: false, callEndedAt: 0, callHoldActive: true });
        panel.render(call, defaultSettings(), 2000);
        assert.strictEqual(panel.lastSummary.phoneCallYield, true);
        assert.strictEqual(panel.lastSummary.showClusterLaneBar, false);
        assert.deepStrictEqual(Object.keys(panel.layers).filter((n) => panel.layers[n].visible), []);

        // the navigation services stay asked for while one of the three (turn card, lanes, arrival time) is on
        const { SignalHub } = require(path.join(APP_DIR, 'signals'));
        const values = defaultSettings();
        const quiet = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
        const hub = new SignalHub({ log: quiet, spec: json(path.join(ROOT, 'app.json')), dataDir: tmp,
            settings: { values, get: (k) => values[k], set: (k, v) => { values[k] = v; }, onChange: () => {} } },
        { ipcDir: path.join(tmp, 'ipc'), edriveWantedPath: path.join(tmp, 'edrive-wanted.json'), edriveSharedPath: path.join(tmp, 'edrive.json'),
            probeLogPath: path.join(tmp, 'probe.log') });
        assert.strictEqual(hub.syncDemand(values).nav, true);
        assert.strictEqual(hub.syncDemand(Object.assign({}, values, { clusterTurnCard: false, clusterEtaPill: false })).nav, true, 'the lanes alone need the route');
        assert.strictEqual(hub.syncDemand(Object.assign({}, values, { clusterTurnCard: false, clusterEtaPill: false, clusterLaneBar: false })).nav, false,
            'all three off: the navigation services are not asked for');
        fs.rmSync(tmp, { recursive: true, force: true });
    });

    await test('Cabin temperature: as large as the 12V readout and on its rows (Cockpit+ draws 11 and 20 px); a wider box where the bottom bar ' +
        'has room, the digits a size down at a time where it has none, never cut at the box\'s edge', () => {
        /* the painted rows and columns of a layer from row y0 down (alpha over half) */
        const span = (l, y0) => {
            let top = -1, bot = -1, left = l.cv.w, right = -1;
            for (let y = y0; y < l.cv.h; y++) {
                for (let x = 0; x < l.cv.w; x++) {
                    if (l.cv.d[(y * l.cv.w + x) * 4 + 3] <= 128) continue;
                    if (top < 0) top = y;
                    bot = y;
                    left = Math.min(left, x);
                    right = Math.max(right, x);
                }
            }
            return { h: bot - top + 1, left, right };
        };
        const draw = (type, units, cabinTempC) => {
            const m = drivingModel();
            m.units = units;
            m.profile = Object.assign({}, m.profile, { vehicleType: type, mode: type === 'phev' ? 'hybrid' : 'ice' });
            m.telemetry = Object.assign({}, m.telemetry, { cabinTempC, hvSocPct: 60 });
            const r = new OverlayRenderer({ allowPanel: true, mapLayout: 'panel' });
            r.render(m, defaultSettings(), 1000);
            return r;
        };
        /* a petrol car (metric): right of the stock outside temperature (<= 1674), left of the 12V readout (>= 1816) */
        let r = draw('ice', unitsMod.METRIC_PRESET, 22);
        const ct = r.layers.cabin_temp, v12 = r.layers.corner_right;
        assert.deepStrictEqual(ct.rect, { x: 1696, y: 646, w: 84, h: 66 }, 'a petrol car: 84 px wide about Cockpit+\'s centre');
        assert.deepStrictEqual([ct.rect.y, ct.rect.h], [v12.rect.y, v12.rect.h], 'the 12V readout\'s rows');
        assert.strictEqual(span(ct, 30).h, span(v12, 30).h, 'digits as tall as the 12V readout\'s');
        assert(span(ct, 0).h - span(ct, 30).h >= 14, 'the label above them, its own row');
        /* a plug-in hybrid (metric): the whole room between the ETA capsule (<= 1160) and the stock drive mode (>= 1230) */
        r = draw('phev', unitsMod.METRIC_PRESET, -12);
        const ctPhev = r.layers.cabin_temp;
        assert.deepStrictEqual(ctPhev.rect, { x: 1164, y: 646, w: 64, h: 66 }, 'a plug-in hybrid: 64 px, 1164..1228');
        assert(Math.abs(span(ctPhev, 30).h - span(ct, 30).h) <= 1, '-12 °C at the full size there too (the shapes of the digits give a pixel either way)');
        assert(span(ctPhev, 30).left > 0 && span(ctPhev, 30).right < ctPhev.rect.w - 1, 'not cut at the edge');
        /* a US plug-in hybrid: 51 px between the gear (<= 1487) and the stock outside temperature (>= 1540) */
        r = draw('phev', unitsMod.US_PRESET, -30);
        const ctUs = r.layers.cabin_temp;
        assert.deepStrictEqual(ctUs.rect, { x: 1488, y: 646, w: 51, h: 66 }, 'a US plug-in hybrid: as narrow as Cockpit+\'s');
        const us = span(ctUs, 30);
        assert(us.h < span(ct, 30).h - 1 && us.h >= 15, 'smaller digits where -22 °F does not fit at the full size: ' + us.h);
        assert(us.left > 0 && us.right < ctUs.rect.w - 1, 'not cut at the edge');
    });

    await test('Speed: cluster-render\'s text layers where it has them; a change of speed sends the digits alone', async () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-speed-'));
        const waze = path.join(tmp, 'status.json');
        const say = (st) => fs.writeFileSync(waze, JSON.stringify(Object.assign({ ev: 'status', page: '', reason: '', cluster: 1, hud: 0 }, st)));
        const env = fakeClusterRender({ text: 1 });   // a renderer whose hello has text layers
        const r = new OverlayRenderer({ ClusterRender: env.Client, confDir: tmp, wazeStatusPath: waze });
        const model = drivingModel();
        const settings = defaultSettings();
        let now = 10000;
        const frame = async (st) => {
            if (st) say(st);
            now += 600;
            r.render(model, settings, now);
            await wait(30);
        };
        say({ state: 'showing', target: 'panel', fullscreen: 1 });
        r.connect();
        await wait(40);
        await frame();
        await frame();
        assert.strictEqual(r.lastSummary.speedGpuText, true, 'the digits are a text layer');
        assert.strictEqual(env.ops.filter((m) => m.op === 'font').length, 2, 'two fonts: the digits and their shadow');
        const texts = () => env.state().filter((l) => l.kind === 'text');
        assert.strictEqual(texts().length, 2);
        texts().forEach((l) => {
            assert.strictEqual(l.target, 'panel');
            assert.strictEqual(l.contend, 0, 'a text layer never takes a slot either');
            assert.strictEqual(l.visible, 1);
            assert.strictEqual(l.text, '72');
        });
        assert.strictEqual(env.ops.filter((m) => m.op === 'host' || m.op === 'unhost').length, 0);

        // the car's speed changes between two frames: the two texts, and not one pixel
        const opsThen = env.ops.length;
        const framesThen = env.frames.length;
        r.renderSpeedFast(73, model.units, settings);
        await wait(30);
        const sent = env.ops.slice(opsThen);
        assert.deepStrictEqual(sent.map((m) => m.op + ':' + m.text), ['text:73', 'text:73']);
        assert.strictEqual(env.frames.length, framesThen, 'no picture is sent for a change of speed');
        r.renderSpeedFast(73, model.units, settings);
        await wait(30);
        assert.strictEqual(env.ops.length, opsThen + 2, 'the same speed sends nothing');

        // the map leaves the panel: the digits go with the other widgets; a speed change then draws nothing
        await frame({ state: 'showing', target: 'map', fullscreen: 0 });
        assert.strictEqual(env.shown('panel').length, 0, 'Windowed map: nothing of this app on the panel');
        const opsSlot = env.ops.length;
        r.renderSpeedFast(80, model.units, settings);
        await wait(30);
        assert.strictEqual(env.ops.length, opsSlot);
        await frame({ state: 'showing', target: 'panel', fullscreen: 1 });
        assert.strictEqual(texts().filter((l) => l.visible).length, 2, 'and back with the fullscreen map');

        // the Cockpit+ font or BMW's: another pair of fonts, the old ones dropped
        settings.speedFontStyle = 'oem';
        await frame();
        assert.strictEqual(env.ops.filter((m) => m.op === 'font').length, 4);
        assert(env.ops.filter((m) => m.op === 'drop').length >= 4, 'the first fonts and texts are dropped');
        r.close();
        fs.rmSync(tmp, { recursive: true, force: true });
    });

    await test('Vehicle data recording: what the car tells the app for five minutes, in time order, frequent values thinned and a part that ' +
        'kept still written at once, the cluster\'s slot table and marks; navigation, media and phone left out; kept for Save logs', async () => {
        const R = require(path.join(APP_DIR, 'vehicle_recorder'));
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-rec-'));
        const share = path.join(tmp, 'shm');
        const keep = path.join(tmp, 'data');
        fs.mkdirSync(keep);
        const start = Date.UTC(2026, 11, 9, 8, 0, 0);
        let t = start;
        const make = (o) => new R.VehicleRecorder(Object.assign({ dir: share, keepDir: keep, catalogSource: path.join(tmp, 'no-catalog.json'),
            now: () => t, version: '9.9.9' }, o));
        const rec = make();
        rec.clockOffsetMin = () => 480;
        const demand = [];
        rec.onChange = (on) => demand.push(on);
        let asked = 0;
        rec.askClusterStatus = () => { asked++; };

        // the module the hub gets: every value reaches the app's handler as before and goes past the recorder; navigation,
        // media, phone and the diagnostic link are handed over untouched
        const subs = {};
        const ons = [];
        const fake = {
            watch: (iface, inst, handlers) => { subs[iface] = handlers; return Promise.resolve({ iface, proxy: { iface }, available: true }); },
            proxy: (iface) => Promise.resolve({ iface }),
            on: (p, name, fn) => { ons.push({ p, name, fn }); return Promise.resolve(); },
            call: () => Promise.resolve('called'),
        };
        const signals = rec.tapSignals(fake);
        assert.strictEqual(signals.call, fake.call, 'what it does not tap is the module\'s');
        const got = [];
        const navHandlers = { guidanceState: (v) => got.push(v) };
        await signals.watch('de.bmw.infotainment.vehicle.Vehicle2', '1', { statusCarSpeed2: (v) => got.push(v) });
        await signals.watch('de.bmw.infotainment.navigation.guiding.Guidance', 'Main_Instance', navHandlers);
        assert.strictEqual(subs['de.bmw.infotainment.navigation.guiding.Guidance'], navHandlers, 'navigation: the handlers as they are');
        const speed = subs['de.bmw.infotainment.vehicle.Vehicle2'].statusCarSpeed2;
        speed({ speed: 0, cc: 0, latitude: 31.2 });
        assert.deepStrictEqual(got, [{ speed: 0, cc: 0, latitude: 31.2 }], 'the app\'s handler gets the value');
        assert(!fs.existsSync(share), 'nothing written before a recording');
        // a broadcast of a proxy that proxy() made is recorded; one of the diagnostic link is not
        const kombi = await signals.proxy('de.bmw.infotainment.KombiIF', '1');
        const tasu = await signals.proxy('com.harman.infotainment.systemfunctions.tasu.tasu.InternalTasu', 'SystemFunctionsInternalTasuInst1');
        await signals.on(kombi, 'statusButton', (v) => got.push(v));
        const tasuFn = (v) => got.push(v);
        await signals.on(tasu, 'udsResponse', tasuFn);
        assert.strictEqual(ons[1].fn, tasuFn, 'the diagnostic link\'s handler as it is');

        // the start: its header, the latest value of each (the place hidden), and the hub asks for every service
        assert.strictEqual(rec.start(t), true);
        assert.deepStrictEqual(demand, [true]);
        assert.strictEqual(rec.status(t).active, true);
        // the speed every 100 ms; the part that kept still (cc) changes at 3.5 s and back at 3.6 s
        for (let i = 1; i <= 40; i++) {
            t += 100;
            speed({ speed: i, cc: i === 35 ? 1 : 0, latitude: 31.2 });
            if (i === 20) ons[0].fn({ button: 2 });
            if (i % 2 === 0) rec.tick(t, { map: 'showing@panel layout 1' });
        }
        navHandlers.guidanceState({ road: 'Main Street' });
        assert(asked >= 6, 'the slot table asked for every half second: ' + asked);
        rec.clusterStatus('upload: cap 2500 KB/s\nslot 0x111 status 2: 0x1000360 class 0 map 1\nslot 0x203 status 1: 0x10004f8 class 0 map 1\n', t);
        t += 100;
        assert.strictEqual(rec.mark(t), 1);
        rec.clusterStatus('slot 0x203 status 1: 0x10004f8 class 0 map 1\n', t);
        rec.note('cluster give_way panel on (a stock pop-up)', t);
        t += 1500;
        rec.tick(t);
        const text = fs.readFileSync(path.join(share, R.FILE), 'utf8');
        const lines = text.split('\n');
        assert(/^# Vehicle data recorded by the Cockpit widgets app \(jeffreylyg_cockpit 9\.9\.9\) on 2026-12-09 from 16:00:00\.000, for 300 s; times are the car's time, UTC\+08:00\.$/.test(lines[0]), lines[0]);
        assert(lines.indexOf('16:00:00.000 +0.000 de.bmw.infotainment.vehicle.Vehicle2 statusCarSpeed2 {"speed":0,"cc":0,"latitude":"<hidden>"} (before the start)') >= 0, text);
        const speeds = lines.filter((l) => / statusCarSpeed2 /.test(l));
        assert(speeds.length >= 8 && speeds.length <= 12, 'the speed at most every half second: ' + speeds.length);
        assert(lines.indexOf('16:00:03.500 +3.500 de.bmw.infotainment.vehicle.Vehicle2 statusCarSpeed2 {"speed":35,"cc":1,"latitude":"<hidden>"} ' +
            '| changed after keeping still: cc 0 > 1') >= 0, 'the change of a part that kept still, at once: ' + text);
        const after = speeds.findIndex((l) => /"cc":1/.test(l));
        assert(/"cc":0/.test(speeds[after + 1]), 'and its change back, within half a second: ' + speeds[after + 1]);
        assert(lines.some((l) => / \+2\.000 de\.bmw\.infotainment\.KombiIF statusButton \{"button":2\}$/.test(l)), 'a broadcast');
        assert(lines.some((l) => / \+0\.200 map showing@panel layout 1$/.test(l)), 'the map tool\'s status');
        ['cluster slot 0x111 status 2: 0x1000360 class 0 map 1', 'cluster slot 0x203 status 1: 0x10004f8 class 0 map 1', 'mark 1',
            'cluster slot 0x111 no longer reported', 'cluster give_way panel on (a stock pop-up)']
            .forEach((s) => assert(lines.some((l) => / \+\d+\.\d{3} /.test(l) && l.endsWith(' ' + s)), 'a line: ' + s + '\n' + text));
        assert(!/Main Street|Guidance|InternalTasu|31\.2/.test(text), 'navigation, the diagnostic link and the place left out');
        const secs = lines.filter((l) => /^\d\d:/.test(l)).map((l) => Number(l.split(' ')[1]));
        secs.forEach((s, i) => assert(i === 0 || s >= secs[i - 1], 'in time order: ' + secs.join(' ')));

        // five minutes: it ends by itself, the hub back to what the settings ask for, a copy kept in the data folder
        t = start + R.DURATION_MS;
        rec.tick(t);
        assert.strictEqual(rec.active, false);
        assert.deepStrictEqual(demand, [true, false]);
        const ended = fs.readFileSync(path.join(share, R.FILE), 'utf8');
        assert(/\n# Ended after 300 s: its 5 minutes are up\. \d+ lines, 1 marks; \d+ values of fields that change often were not written; cluster-render sent its slot table 2 times\.\n$/.test(ended), ended.slice(-300));
        assert.strictEqual(fs.readFileSync(path.join(keep, R.FILE), 'utf8'), ended, 'kept in the data folder');
        const done = rec.status(t);
        assert.deepStrictEqual([done.active, done.result.seconds, done.result.marks, done.result.reason], [false, 300, 1, 'its 5 minutes are up']);
        assert.strictEqual(R.localTime(done.result.at, 480), '16:05');
        speed({ speed: 99, cc: 0 });
        assert.strictEqual(fs.readFileSync(path.join(share, R.FILE), 'utf8'), ended, 'nothing after the end');

        // after a restart (shared memory empty): the kept recording goes back for Save logs; the menu says when it was made
        fs.unlinkSync(path.join(share, R.FILE));
        fs.utimesSync(path.join(keep, R.FILE), t / 1000, t / 1000);
        const again = make();
        assert.strictEqual(fs.readFileSync(path.join(share, R.FILE), 'utf8'), ended);
        assert.strictEqual(again.status(t).result.restored, true);
        // a new recording keeps the one before beside it; a link put in its place is moved aside, never written through
        const target = path.join(tmp, 'not-ours');
        fs.writeFileSync(target, 'keep me');
        fs.renameSync(path.join(share, R.FILE), path.join(share, 'x'));
        fs.symlinkSync(target, path.join(share, R.FILE));
        assert.strictEqual(again.start(t), true);
        assert(fs.lstatSync(path.join(share, R.PREV_FILE)).isSymbolicLink() && !fs.lstatSync(path.join(share, R.FILE)).isSymbolicLink());
        again.stop('stopped from the menu', t + 1000);
        assert.strictEqual(fs.readFileSync(target, 'utf8'), 'keep me');
        assert(/# Ended after 1 s: stopped from the menu\./.test(fs.readFileSync(path.join(share, R.FILE), 'utf8')));
        // at its size limit it ends; a shared folder that is a link is refused
        const small = make({ dir: path.join(tmp, 'small'), keepDir: '', maxBytes: 2000 });
        small.start(t);
        for (let i = 0; i < 60; i++) {
            t += 4000;
            small.feed(R.keyOf('de.bmw.infotainment.KombiIF', '1', 'statusX'), { n: i });
            small.tick(t);
        }
        assert.strictEqual(small.active, false);
        assert(/: the file reached 2000 bytes\./.test(fs.readFileSync(path.join(tmp, 'small', R.FILE), 'utf8')));
        fs.symlinkSync(tmp, path.join(tmp, 'linked'));
        const linked = make({ dir: path.join(tmp, 'linked'), keepDir: '' });
        assert.strictEqual(linked.start(t), false);
        assert(/is not this app's folder/.test(linked.status(t).error), linked.status(t).error);

        // the menu deletes the recordings and the list of services, in memory and in the data folder; never while recording;
        // nothing comes back after a restart
        const shareD = path.join(tmp, 'shm-del');
        const keepD = path.join(tmp, 'data-del');
        fs.mkdirSync(keepD);
        fs.writeFileSync(path.join(tmp, 'cat.json'), JSON.stringify({ interfaces: { 'a.B': { fields: { x: { notifier: { id: 1 } } } } } }));
        const del = make({ dir: shareD, keepDir: keepD, catalogSource: path.join(tmp, 'cat.json') });
        const ours = (d) => fs.readdirSync(d).sort().join(',');
        del.start(t);
        while (del.catalog) del.tick((t += 250));
        del.stop('stopped from the menu', t);
        del.start(t + 1000);
        del.stop('stopped from the menu', t + 2000);
        assert.strictEqual(ours(shareD), 'someip-catalog.txt,vehicle-data.1.log,vehicle-data.log');
        assert.strictEqual(ours(keepD), 'someip-catalog.txt,vehicle-data.log');
        assert.strictEqual(fs.readFileSync(path.join(keepD, R.CATALOG_FILE), 'utf8'), fs.readFileSync(path.join(shareD, R.CATALOG_FILE), 'utf8'));
        del.start(t + 3000);
        assert.strictEqual(del.deleteRecorded(t + 3500), -1, 'not while recording');
        del.stop('stopped from the menu', t + 4000);
        assert.strictEqual(del.deleteRecorded(t + 5000), 5);
        assert.deepStrictEqual([ours(shareD), ours(keepD)], ['', '']);
        assert.deepStrictEqual(del.status(t + 5000).result, { at: t + 5000, deleted: true, files: 5 });
        assert.strictEqual(make({ dir: shareD, keepDir: keepD }).status(t).result, null, 'nothing comes back after a restart');
        // a week after a recording, the app's start deletes it, in the data folder and in memory; one written later than now
        // (a clock set back) is kept and put back
        del.start(t + 6000);
        del.stop('stopped from the menu', t + 7000);
        const old = (t + 7000 - 8 * 24 * 3600 * 1000) / 1000;
        fs.utimesSync(path.join(keepD, R.FILE), old, old);
        assert.strictEqual(make({ dir: shareD, keepDir: keepD }).status(t + 7000).result, null);
        assert.deepStrictEqual([ours(shareD), ours(keepD)], ['', ''], 'a week old: deleted');
        del.start(t + 8000);
        del.stop('stopped from the menu', t + 9000);
        const later = (t + 9000 + 30 * 24 * 3600 * 1000) / 1000;
        fs.utimesSync(path.join(keepD, R.FILE), later, later);
        fs.unlinkSync(path.join(shareD, R.FILE));
        assert.strictEqual(make({ dir: shareD, keepDir: keepD }).status(t + 9000).result.restored, true);
        assert(fs.existsSync(path.join(shareD, R.FILE)), 'a clock set back: put back');
        fs.rmSync(tmp, { recursive: true, force: true });
    });

    await test('Vehicle data recording: the list of the head unit\'s SOME/IP services, read from BMW\'s catalog a slice at a time', () => {
        const R = require(path.join(APP_DIR, 'vehicle_recorder'));
        const catalog = {
            interfaces: {
                'de.bmw.dass.Cruise': {
                    fields: {
                        statusCruise: { getter: { id: 1 }, notifier: { id: 32769 }, setter: { id: 0 }, type: { struct: [{ name: 'a\\"b' }, [1, 2, -3.5e2]] } },
                        onlySet: { setter: { id: 7 } },
                    },
                    events: { buttonPressed: { id: 32770, args: [{ name: 'ignored' }] } },
                    methods: { reset: { id: 3 } },
                    version: { major: 1, minor: 0 },
                },
                'de.bmw.infotainment.KombiIF': {
                    attributes: [{ getter: { id: 5 }, name: 'statusKombiSelection', notifier: { id: 6 } }, { name: 'noAccess', getter: { id: 0 } }],
                    broadcasts: [{ name: 'tick' }],
                    description: 'Gesch\u00e4ftslogik \u00fc',
                },
            },
            instanceIDs: { 'de.bmw.dass.Cruise': { 1: 1 }, 'de.bmw.infotainment.KombiIF': ['1', 'Front'], 'de.bmw.only.Instances': { Inst1: 4 } },
            types: { deep: { deeper: { interfaces: { 'not.an.interface': { fields: { x: {} } } } } } },
        };
        const text = 'a dump\'s first line\n' + JSON.stringify(catalog, null, 1);
        const list = R.catalogText(text, '/etc/oap/someip/someip-interfaces.json', '123 bytes', []);
        assert.strictEqual(list, [
            '# The head unit\'s SOME/IP services, from /etc/oap/someip/someip-interfaces.json (123 bytes): 2 services.',
            '# A line: a service, [its instances], then its fields (r: can be read, s: sends each change, w: can be written), events and methods.',
            'de.bmw.dass.Cruise [1] | fields: onlySet(w) statusCruise(rs) | events: buttonPressed | methods: reset',
            'de.bmw.infotainment.KombiIF [1, Front] | fields: noAccess(-) statusKombiSelection(rs) | events: tick',
            'de.bmw.only.Instances [Inst1]',
            '',
        ].join('\n'));
        // the same list whatever the slices
        for (let size = 1; size <= 9; size++) {
            const p = new R.CatalogParser();
            for (let i = 0; i < text.length; i += size) p.write(text.slice(i, i + size));
            p.end();
            assert.strictEqual(p.error, '');
            assert.strictEqual(p.text('/etc/oap/someip/someip-interfaces.json', '123 bytes', p.error), list, 'slices of ' + size);
        }
        // a catalog cut short: what was read, and why it stopped
        const cut = R.catalogText(text.slice(0, text.indexOf('"de.bmw.infotainment.KombiIF"')), 'c', 's');
        assert(/^# Read up to where it stopped: the text ended before its last "\}"$/m.test(cut) && /^de\.bmw\.dass\.Cruise \[\]/m.test(cut), cut);

        // from the recorder: with its first recording, in slices of the file's bytes, into shared memory and the data folder; once
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-catalog-'));
        const source = path.join(tmp, 'someip-interfaces.json');
        fs.writeFileSync(source, text);
        const make = () => new R.VehicleRecorder({ dir: path.join(tmp, 'shm'), keepDir: tmp, catalogSource: source, catalogSlice: 64 });
        const rec = make();
        rec.start(1000);
        let ticks = 0;
        while (rec.catalog && ticks < 1000) { rec.tick(1000 + ticks * 250); ticks++; }
        assert(ticks > 10, 'a slice a tick: ' + ticks);
        const written = fs.readFileSync(path.join(tmp, 'shm', R.CATALOG_FILE), 'utf8');
        const st = fs.statSync(source);
        const stamp = st.size + ' bytes, ' + st.mtime.toISOString();
        assert.strictEqual(written, R.catalogText(text, source, stamp), 'the list, with the entries of DEFINED_SERVICES at its end');
        assert.strictEqual(written.split('\n').slice(2, 5).join('\n'), list.split('\n').slice(2, 5).join('\n'), 'the services as before');
        assert(written.startsWith('# The head unit\'s SOME/IP services, from ' + source + ' (' + stamp + '): 2 services; at its end the whole entries of ' +
            R.DEFINED_SERVICES.length + ' of them (set ' + R.DEFINED_SIG + ').\n'), written.split('\n')[0]);
        assert.strictEqual(fs.readFileSync(path.join(tmp, R.CATALOG_FILE), 'utf8'), written, 'kept in the data folder');
        rec.stop('done', 2000);
        rec.start(3000);
        assert.strictEqual(rec.catalog, null, 'the same catalog is not read again');
        rec.stop('done', 4000);
        // a list an earlier version wrote, without the entries (or for another set of them): made again
        fs.writeFileSync(path.join(tmp, 'shm', R.CATALOG_FILE), list.replace('/etc/oap/someip/someip-interfaces.json (123 bytes)', source + ' (' + stamp + ')'));
        rec.start(5000);
        assert(rec.catalog, 'an earlier version\'s list is made again');
        rec.stop('done', 6000);
        fs.rmSync(tmp, { recursive: true, force: true });
    });

    await test('Vehicle data recording: the list ends with the whole entries of DEFINED_SERVICES and of what they name, ' +
        'read again for those; the first entry of each other section', () => {
        const R = require(path.join(APP_DIR, 'vehicle_recorder'));
        assert(R.DEFINED_SERVICES.indexOf('de.bmw.dass.XView3D') >= 0 && R.DEFINED_SERVICES.indexOf('de.bmw.infotainment.video.cameraproxy.CameraProxy') >= 0);
        const catalog = {
            interfaces: {
                'de.bmw.dass.XView3D': {
                    fields: { CurrentState: { getter: { id: 1 }, notifier: { id: 32769 }, type: 'de.bmw.dass.XView3DTypes.State' } },
                    methods: { changePerspective: { id: 2, in: [{ name: 'p', type: 'de.bmw.dass.XView3DTypes.Perspective' }], note: 'a \u00e4 "q"' } },
                    events: { PerspectiveChangeTriggered: { id: 32770 } },
                },
                'de.bmw.other.Iface': { fields: { x: { getter: { id: 1 } } }, about: 'de.bmw.dass.XView3D' },
            },
            instanceIDs: { 'de.bmw.dass.XView3D': { 1: 1 } },
            types: {
                Unrelated: { big: [1, 2, 3] },
                'de.bmw.dass.XView3DTypes': { Perspective: { enum: ['TOP', 'LEFT', 'RIGHT'] }, State: { struct: [{ name: 's', type: 'Sub' }] } },
                Sub: { struct: [{ name: 'k', type: 'Deeper' }] },
                Deeper: { struct: [{ name: 'z', type: 'Deepest' }] },
                Deepest: { struct: [] },
            },
            list: [{ name: 'first', items: [true, null, -1.5] }, { name: 'second' }],
        };
        const text = JSON.stringify(catalog, null, 2);
        const keep = ['de.bmw.dass.XView3D', 'de.bmw.missing.One'];
        const out = R.catalogText(text, 'src', 'stamp', keep);
        const lines = out.split('\n');
        assert.strictEqual(lines[0], '# The head unit\'s SOME/IP services, from src (stamp): 2 services; at its end the whole entries of 2 of them (set ' +
            out.split('(set ')[1].slice(0, 8) + ').');
        assert.notStrictEqual(out.split('(set ')[1].slice(0, 8), R.DEFINED_SIG, 'another set, another name');
        const tail = lines.slice(lines.indexOf('de.bmw.other.Iface [] | fields: x(r)') + 1);
        assert.deepStrictEqual(tail, [
            '# The catalog\'s sections: interfaces (2), instanceIDs (1), types (5), list (2, a list).',
            '# The whole entries, as the catalog has them, of 2 services (DEFINED_SERVICES in vehicle_recorder.js) and of the names they hold ' +
                'that are entries of the catalog too (3 readings): a line each, its section, its name and the entry as JSON.',
            '# Not in the catalog: de.bmw.missing.One.',
            'interfaces de.bmw.dass.XView3D ' + JSON.stringify(catalog.interfaces['de.bmw.dass.XView3D']),
            'types de.bmw.dass.XView3DTypes ' + JSON.stringify(catalog.types['de.bmw.dass.XView3DTypes']),
            'types Sub ' + JSON.stringify(catalog.types.Sub),
            '# The first entry of each other section, to show its form (at most 300 values):',
            'sample types Unrelated {"big":[1,2,3]}',
            'sample list [0] {"name":"first","items":[true,null,-1.5]}',
            '',
        ], 'three readings at most: Deeper, named by Sub, is left; an interface that names a kept one is not kept');

        // read a slice at a time from the file, read again for what the entries name: the same text
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-defs-'));
        const source = path.join(tmp, 'someip-interfaces.json');
        fs.writeFileSync(source, text);
        const reader = new R.CatalogReader(source, 'stamp', keep);
        let steps = 0;
        while (!reader.step(37) && steps < 10000) steps++;
        assert.strictEqual(reader.passes, 3);
        assert.strictEqual(reader.text(), R.catalogText(text, source, 'stamp', keep));
        // a big entry is cut, and says so
        const big = { interfaces: { 'de.bmw.dass.XView3D': { values: Array.from({ length: 30000 }, (v, i) => i) } } };
        const cut = R.catalogText(JSON.stringify(big), 'src', 'stamp', ['de.bmw.dass.XView3D']);
        assert(/^interfaces de\.bmw\.dass\.XView3D \{"values":\[0,1,2,.*,19998\]\} \(cut at 20000 values\)$/m.test(cut), cut.slice(-200));
        fs.rmSync(tmp, { recursive: true, force: true });
    });

    await test('Vehicle data recording: at its end it says for each service followed for it alone whether the car offered it and which ' +
        'of its fields and events sent a value', async () => {
        const R = require(path.join(APP_DIR, 'vehicle_recorder'));
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-alone-'));
        const rec = new R.VehicleRecorder({ dir: path.join(tmp, 'shm'), catalogSource: path.join(tmp, 'none.json'), now: () => 5000 });
        const handlers = {};
        const answers = {
            'de.bmw.dass.XView3D/1': { available: true },
            'de.bmw.infotainment.video.cameraplayer.CameraPlayer/2': { available: false },
            'de.bmw.infotainment.video.cameraproxy.CameraProxy/1': { available: false, error: 'Error: no SOME/IP config' },
            'de.bmw.dass.parking.PDCFunctions/2': { available: false },
        };
        const tapped = rec.tapSignals({ watch: (iface, inst, h) => {
            handlers[iface + '/' + inst] = h;
            return Promise.resolve(answers[iface + '/' + inst] || null);
        } });
        rec.start(5000);
        await Promise.all(Object.keys(answers).map((k) => tapped.watch(k.split('/')[0], k.split('/')[1], { CurrentState: () => {} })));
        await wait(5);
        handlers['de.bmw.dass.XView3D/1'].CurrentState({ state: 2 });
        handlers['de.bmw.dass.parking.PDCFunctions/2'].CurrentState(1);   // not one of its fields: not counted for it
        rec.stop('done', 6000);
        const file = fs.readFileSync(path.join(tmp, 'shm', R.FILE), 'utf8');
        assert(/\n# The services followed for this recording alone \(RECORDING_SERVICES\):\n/.test(file), file);
        assert(file.indexOf('\n#   de.bmw.dass.XView3D: offered; 1 of its 17 fields and events sent a value (CurrentState).\n') >= 0, file);
        assert(file.indexOf('\n#   de.bmw.infotainment.video.cameraplayer.CameraPlayer/2: not offered: the car never answered; 0 of its 1 fields and events sent a value.\n') >= 0);
        assert(file.indexOf('\n#   de.bmw.infotainment.video.cameraproxy.CameraProxy: not followed (Error: no SOME/IP config); 0 of its 3 fields and events sent a value.\n') >= 0);
        assert(file.indexOf('\n#   de.bmw.infotainment.video.cameraplayer.CameraPlayer: not followed (its set-up had not ended); 0 of its 1 fields and events sent a value.\n') >= 0);
        assert(file.indexOf('\n#   de.bmw.dass.parking.PDCFunctions/2: not offered: the car never answered; 0 of its 2 fields and events sent a value.\n') >= 0);
        assert(/\n# Ended after 1 s: done\. /.test(file), 'the end line last');
        // the next recording starts afresh
        rec.start(7000);
        rec.stop('done', 8000);
        const next = fs.readFileSync(path.join(tmp, 'shm', R.FILE), 'utf8');
        assert(next.indexOf('\n#   de.bmw.dass.XView3D: not followed (its set-up had not ended); 0 of its 17 fields and events sent a value.\n') >= 0, next);
        fs.rmSync(tmp, { recursive: true, force: true });
    });

    await test('Vehicle data recording: on the car it notes the head unit\'s side of the camera picture (the processes, devices, ' +
        'shared memory and sockets so named, the network bytes) at the start, 2 s after the camera view first shows, and at the end', async () => {
        const R = require(path.join(APP_DIR, 'vehicle_recorder'));
        const { CameraProbe } = require(path.join(APP_DIR, 'camera_probe'));
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-probe-'));
        const root = path.join(tmp, 'root');
        const put = (p, text) => {
            fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true });
            fs.writeFileSync(path.join(root, p), text);
        };
        put('proc/1/comm', 'systemd\n');
        put('proc/1/cmdline', '/sbin/init\0');
        put('proc/412/comm', 'ICAM2ProxyApp\n');
        put('proc/412/cmdline', '/usr/bin/ICAM2ProxyApp\0--config\0/etc/cam.json\0');
        put('proc/500/comm', 'navigation\n');
        put('proc/500/cmdline', '/usr/bin/navigation\0');
        fs.mkdirSync(path.join(root, 'proc/412/fd'), { recursive: true });
        fs.symlinkSync('/dev/video3', path.join(root, 'proc/412/fd/7'));
        fs.symlinkSync('socket:[1234]', path.join(root, 'proc/412/fd/8'));
        fs.symlinkSync('/dev/null', path.join(root, 'proc/412/fd/0'));
        put('proc/net/unix', 'Num       RefCount Protocol Flags    Type St Inode Path\n' +
            '0000: 00000002 00000000 00010000 0001 01 1234 /run/camera/stream.sock\n' +
            '0000: 00000002 00000000 00010000 0001 01 1235 /run/someip.sock\n' +
            '0000: 00000002 00000000 00010000 0001 01 1236\n');
        const dev = (rx, tx) => 'Inter-|   Receive                                                |  Transmit\n' +
            ' face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed\n' +
            '  eth0: ' + rx + ' 10 0 0 0 0 0 0 ' + tx + ' 10 0 0 0 0 0 0\n' +
            '    lo: 100 1 0 0 0 0 0 0 100 1 0 0 0 0 0 0\n';
        put('proc/net/dev', dev(1048576, 2097152));
        put('dev/video3', '');
        put('dev/media0', '');
        put('dev/tty0', '');
        put('sys/class/video4linux/video3/name', 'ipu4 csi2 capture\n');
        put('dev/shm/cam_frames', 'x'.repeat(4096));

        const probe = new CameraProbe({ root });
        assert.deepStrictEqual(probe.lines('at the start'), [
            'probe at the start: 3 processes, 3 names: ICAM2ProxyApp navigation systemd',
            'probe at the start: process 412 ICAM2ProxyApp [/usr/bin/ICAM2ProxyApp --config /etc/cam.json] open: /dev/video3, socket',
            'probe at the start: devices: media0 video3',
            'probe at the start: video4linux: video3 "ipu4 csi2 capture"',
            'probe at the start: shared memory (1): cam_frames 4096',
            'probe at the start: unix sockets: 2 paths; so named: /run/camera/stream.sock',
            'probe at the start: unix socket paths: /run/camera/stream.sock, /run/someip.sock',
            'probe at the start: network bytes (received/sent): eth0 1.00 MB/2.00 MB, lo 0.00 MB/0.00 MB',
        ]);
        put('proc/net/dev', dev(6 * 1048576, 2097152));
        const later = probe.lines('at the end');
        assert.strictEqual(later[later.length - 1], 'probe at the end: network bytes since the first probe (received/sent): eth0 5.00 MB/0.00 MB, lo 0.00 MB/0.00 MB');
        // what cannot be read says so
        const none = new CameraProbe({ root: path.join(tmp, 'nothing') }).lines('x');
        assert(none.indexOf('probe x: processes not readable (ENOENT)') >= 0 && none.indexOf('probe x: devices not readable (ENOENT)') >= 0, none.join('\n'));

        // in a recording: at the start, 2 s after XView3D first shows a camera's picture (once), and at the end
        put('proc/net/dev', dev(1048576, 2097152));
        let clock = 10000;
        const rec = new R.VehicleRecorder({ dir: path.join(tmp, 'shm'), catalogSource: path.join(tmp, 'none.json'), probeRoot: root, now: () => clock });
        const tapped = rec.tapSignals({ watch: (iface, inst, h) => { tapped.h = h; return Promise.resolve({}); } });
        rec.start(10000);
        await tapped.watch('de.bmw.dass.XView3D', '1', { CurrentState: () => {} });
        clock = 11000;
        tapped.h.CurrentState({ application: 'DR_STANDBY', mode: 'MODE_MOSAIK', perspective: 7 });
        rec.tick(11500);
        clock = 12000;
        tapped.h.CurrentState({ application: 'TOPREARVIEW', mode: 'FIXED_CAMERA', perspective: 0 });
        rec.tick(13000);
        put('proc/net/dev', dev(3 * 1048576, 2097152));
        rec.tick(14000);
        clock = 15000;
        tapped.h.CurrentState({ application: 'SIDEVIEW', mode: 'SIDEVIEW_REAR', perspective: 0 });
        rec.tick(18000);
        rec.stop('done', 20000);
        const file = fs.readFileSync(path.join(tmp, 'shm', R.FILE), 'utf8');
        const probes = file.split('\n').map((l) => /^\S+ (\+\d+\.\d+) probe ([a-z ]+):/.exec(l)).filter(Boolean).map((m) => m[1] + ' ' + m[2]);
        assert.deepStrictEqual(Array.from(new Set(probes)), ['+0.000 at the start', '+4.000 with the camera view on', '+10.000 at the end'], probes.join('\n'));
        assert(file.indexOf(' probe with the camera view on: network bytes since the first probe (received/sent): eth0 2.00 MB/0.00 MB, lo 0.00 MB/0.00 MB\n') >= 0);
        // without probeRoot (off the car, the other tests): no probe
        const plain = new R.VehicleRecorder({ dir: path.join(tmp, 'shm2'), catalogSource: path.join(tmp, 'none.json') });
        plain.start(1000);
        plain.stop('done', 2000);
        assert(!/ probe /.test(fs.readFileSync(path.join(tmp, 'shm2', R.FILE), 'utf8')));
        fs.rmSync(tmp, { recursive: true, force: true });
    });

    await test('Camera test: the left or right camera asked of the camera unit\'s drive-recorder stream for 20 s (attached as ' +
        'ICAM2Proxy\'s indirect client, changeState, clientDetach), only while the car stands, never over another view; ' +
        'each step and two probes go into a running recording', async () => {
        const { CameraTest, PERSPECTIVE, HOLD_MS, REQUEST_FILE } = require(path.join(APP_DIR, 'camera_test'));
        assert.deepStrictEqual([PERSPECTIVE, HOLD_MS, REQUEST_FILE], [{ left: 3, right: 4 }, 20000, '/dev/shm/jeffreylyg_cockpit/camera-capture.req']);
        const camTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-camreq-'));
        const reqFile = path.join(camTmp, 'shm', 'camera-capture.req');
        const make = (o) => {
            const run = { notes: [], calls: [], probes: [], timers: [], speed: 0, state: { application: 'DR_STANDBY', mode: 'MODE_MOSAIK', perspective: 7 } };
            const t = new CameraTest(Object.assign({
                signals: {
                    proxy: async (iface, inst) => ({ iface, inst, getValue: async (f) => (f === 'currentState' ? run.state : undefined) }),
                    call: async (px, m, args, ms) => {
                        run.calls.push([px.iface, m, args, ms]);
                        if (run.fail && run.fail(m, args)) throw new Error('no ' + m);
                        return m === 'clientAttach' ? { cookie: 42 } : null;
                    },
                },
                speedKmh: () => run.speed,
                note: (text) => run.notes.push(text),
                probe: (what) => run.probes.push(what),
                now: () => 1000,
                wallNow: () => 1767000000000,
                requestFile: reqFile,
                setTimer: (fn, ms) => run.timers.push([ms, fn]),
            }, o || {}));
            return { t, run };
        };
        // the speed: not known, or moving
        let { t, run } = make({ speedKmh: () => undefined });
        assert.strictEqual(await t.ask('left'), false);
        assert.deepStrictEqual([t.result.state, run.calls], ['moving', []]);
        ({ t, run } = make());
        run.speed = 0.6;
        assert.strictEqual(await t.ask('left'), false);
        assert.strictEqual(t.result.state, 'moving');
        run.speed = 0;
        assert.strictEqual(await t.ask('up'), false, 'no such side');
        // standing: attach, changeState to DR_ACTIVE / MODE_MOSAIK / 3 with the cookie, waze-on-cluster asked for a
        // capture; held, one request at a time
        const p = t.ask('left');
        assert.strictEqual(await t.ask('right'), false, 'one at a time');
        assert.strictEqual(await p, true);
        assert.deepStrictEqual(run.calls, [
            ['de.bmw.infotainment.video.cameraproxy.ICAM2Proxy', 'clientAttach', { type: 'CLIENT_INDIRECT' }, 10000],
            ['de.bmw.infotainment.video.cameraproxy.ICAM2Proxy', 'changeState',
                { cookie: 42, desiredState: { application: 'DR_ACTIVE', mode: 'MODE_MOSAIK', perspective: 3 } }, 10000],
        ]);
        assert.deepStrictEqual(JSON.parse(fs.readFileSync(reqFile, 'utf8')), { seq: '1767000000000', stream: 'media_transport.avb_streaming.1',
            label: 'left-3', seconds: '8', at: '1767000000000' }, 'the capture asked of waze-on-cluster');
        assert.strictEqual(fs.statSync(reqFile).mode & 0o777, 0o644);
        assert.deepStrictEqual([t.busy, t.result.state, t.result.until], [true, 'holding', 21000]);
        assert.deepStrictEqual(run.timers.map((x) => x[0]), [5000, 20000], 'a probe after 5 s, the release after 20 s');
        run.timers[0][1]();
        assert.deepStrictEqual(run.probes, ['during the camera test (left)']);
        run.state = { application: 'DR_ACTIVE', mode: 'MODE_MOSAIK', perspective: 3 };
        await run.timers[1][1]();
        await t.release();
        assert.deepStrictEqual(run.calls[2], ['de.bmw.infotainment.video.cameraproxy.ICAM2Proxy', 'clientDetach', { cookie: 42 }, 10000]);
        assert.deepStrictEqual([t.busy, t.result.state, t.result.shown, t.cookie], [false, 'released', 'DR_ACTIVE/MODE_MOSAIK/3', null]);
        assert.deepStrictEqual(run.probes, ['during the camera test (left)', 'before the camera test releases (left)']);
        assert.deepStrictEqual(run.notes, [
            'camera test: the left camera not asked: the car moves (0.6 km/h)',
            'camera test: asking de.bmw.infotainment.video.cameraproxy.ICAM2Proxy for the left camera (drive recorder view 3)',
            'camera test: the camera unit shows DR_STANDBY/MODE_MOSAIK/7',
            'camera test: clientAttach answered {"cookie":42}, cookie 42',
            'camera test: changeState answered null; released in 20 s',
            'camera test: asked waze-on-cluster for a 8 s capture of media_transport.avb_streaming.1 (left-3)',
            'camera test: before the release the camera unit shows DR_ACTIVE/MODE_MOSAIK/3',
            'camera test: clientDetach answered null (cookie 42)',
        ]);
        // ours left over (DR_ACTIVE with 3 or 4): asked again; the right camera is 4, its capture a new seq
        assert.strictEqual(await t.ask('right'), true);
        assert.strictEqual(run.calls[4][2].desiredState.perspective, 4);
        assert.deepStrictEqual([JSON.parse(fs.readFileSync(reqFile, 'utf8')).seq, JSON.parse(fs.readFileSync(reqFile, 'utf8')).label],
            ['1767000000001', 'right-4']);
        await t.release();
        // never over the park menu's views, a crash recording or another client's view; nor without a state read
        for (const st of [{ application: 'TOPREARVIEW', mode: 'FIXED_CAMERA', perspective: 2 }, { application: 'DR_CRASH', mode: 'MODE_MOSAIK', perspective: 1 },
            { application: 'DR_ACTIVE', mode: 'MODE_MOSAIK', perspective: 7 }, null]) {
            ({ t, run } = make());
            run.state = st;
            assert.strictEqual(await t.ask('left'), false, JSON.stringify(st));
            assert.deepStrictEqual([t.result.state, t.busy, run.calls], ['refused', false, []]);
        }
        // names refused: the wire numbers; a failed changeState gives the cookie back
        ({ t, run } = make());
        run.fail = (m, args) => args.type === 'CLIENT_INDIRECT' || (m === 'changeState');
        assert.strictEqual(await t.ask('right'), false);
        assert.deepStrictEqual(run.calls.map((c) => c[1] + ' ' + JSON.stringify(c[2])), [
            'clientAttach {"type":"CLIENT_INDIRECT"}', 'clientAttach {"type":1}',
            'changeState {"cookie":42,"desiredState":{"application":"DR_ACTIVE","mode":"MODE_MOSAIK","perspective":4}}',
            'changeState {"cookie":42,"desiredState":{"application":51,"mode":50,"perspective":4}}',
            'clientDetach {"cookie":42}',
        ]);
        assert.deepStrictEqual([t.result.state, t.result.error, t.busy, t.cookie], ['failed', 'no changeState', false, null]);
        // no SOME/IP module: a failed request that says why
        const off = new CameraTest({ speedKmh: () => 0, now: () => 1000 });
        assert.strictEqual(await off.ask('right'), false);
        assert.deepStrictEqual([off.result.state, off.result.error], ['failed', 'no SOME/IP module']);
        // a request file that cannot be written: said, the test goes on
        ({ t, run } = make({ requestFile: path.join(camTmp, 'file', 'x', 'camera-capture.req') }));
        fs.writeFileSync(path.join(camTmp, 'file'), 'not a folder');
        assert.strictEqual(await t.ask('left'), true);
        assert(run.notes.some((n) => /^camera test: the capture request could not be written: /.test(n)), run.notes.join('\n'));
        await t.release();
        fs.rmSync(camTmp, { recursive: true, force: true });
    });

    await test('Vehicle data recording: while it runs the hub asks for every service, as on the Live data page', () => {
        const { SignalHub } = require(path.join(APP_DIR, 'signals'));
        const values = defaultSettings({ enabled: false });
        const quiet = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-hub-rec-'));
        const hub = new SignalHub({ log: quiet, spec: json(path.join(ROOT, 'app.json')), dataDir: tmp,
            settings: { values, get: (k) => values[k], set: (k, v) => { values[k] = v; }, onChange: () => {} } },
        { ipcDir: path.join(tmp, 'ipc'), edriveWantedPath: path.join(tmp, 'w.json'), edriveSharedPath: path.join(tmp, 's.json'), probeLogPath: path.join(tmp, 'p.log') });
        const off = hub.syncDemand(values);
        assert.strictEqual(off.gapAhead || off.nav || off.climate || off.media, false, 'the widgets off: no optional service');
        const on = hub.setRecording(true);
        Object.keys(on).forEach((k) => assert.strictEqual(on[k], true, k + ' while it records'));
        assert.strictEqual(hub.syncDemand(values, { diagVisible: false }).nav, true, 'leaving the Live data page does not end it');
        assert.deepStrictEqual(hub.setRecording(false), off);
        fs.rmSync(tmp, { recursive: true, force: true });
    });

    await test('Vehicle data recording: the services RECORDING_SERVICES lists (driver assistance, steering wheel, cameras) are followed while it records and only then; ' +
        'app.json asks for them read only, as RECORDING_SERVICES lists them', async () => {
        const R = require(path.join(APP_DIR, 'vehicle_recorder'));
        const { SignalHub } = require(path.join(APP_DIR, 'signals'));
        const spec = json(path.join(ROOT, 'app.json'));
        const manifest = json(path.join(PKG, 'manifest.json'));
        assert(R.RECORDING_SERVICES.length >= 5);
        R.RECORDING_SERVICES.forEach((r) => {
            const e = spec.signals[r.iface];
            assert(e, 'app.json asks for ' + r.iface);
            assert(/^recorded only \(Live data > Record vehicle data\): /.test(e._optional), r.iface + ' is optional and says why');
            const fields = {};
            Object.keys(e).filter((k) => k[0] !== '_').forEach((k) => { fields[k] = e[k]; });
            assert.deepStrictEqual(fields, r.fields || {}, r.iface + ': the same fields');
            assert.deepStrictEqual(e._broadcasts || [], r.events || [], r.iface + ': the same events');
            assert.deepStrictEqual([].concat(e._instances || '1'), r.inst, r.iface + ': the same instances');
            // no method, but those Live data's camera test calls (camera_test.js)
            assert.deepStrictEqual(e._methods, r.iface === 'de.bmw.infotainment.video.cameraproxy.ICAM2Proxy' ?
                ['changeState', 'clientAttach', 'clientDetach'] : undefined, r.iface + ': no method');
            Object.keys(fields).forEach((k) => assert(/^r?s$/.test(fields[k]), r.iface + '.' + k + ' is read only: ' + fields[k]));
            assert(manifest.proxies[r.iface], 'the manifest has ' + r.iface);
        });

        // the hub: none of them until a recording starts, each instance while it runs, each let go when it ends
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-hub-dass-'));
        const values = defaultSettings();
        const watched = [];
        const closed = [];
        const ifaces = R.RECORDING_SERVICES.map((r) => r.iface);
        const ctx = {
            log: { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} },
            spec, dataDir: tmp,
            settings: { values, get: (k) => values[k], set: (k, v) => { values[k] = v; }, onChange: () => {} },
            signals: {
                watch: async (iface, inst, handlers) => {
                    if (ifaces.indexOf(iface) >= 0) watched.push(iface + '/' + inst + ' ' + Object.keys(handlers).sort().join(','));
                    return { iface, available: false, shutdown: () => {
                        if (ifaces.indexOf(iface) >= 0) closed.push(iface + '/' + inst);
                        return Promise.resolve();
                    } };
                },
                proxy: async () => { throw new Error('test'); },
                call: async () => { throw new Error('test'); },
                on: async () => {}, onAvailable: async () => {}, hasNative: () => false,
            },
        };
        const hub = new SignalHub(ctx, { ipcDir: path.join(tmp, 'ipc'), edriveWantedPath: path.join(tmp, 'w.json'),
            edriveSharedPath: path.join(tmp, 's.json'), probeLogPath: path.join(tmp, 'p.log'), noDiag: true });
        hub.start();
        hub.syncDemand(values, { diagVisible: true });
        await wait(20);
        assert.deepStrictEqual(watched, [], 'not followed without a recording, the Live data page open or not');
        hub.setRecording(true);
        await wait(20);
        const expected = [];
        R.RECORDING_SERVICES.forEach((r) => r.inst.forEach((inst) => {
            expected.push(r.iface + '/' + inst + ' ' + Object.keys(r.fields || {}).concat(r.events || []).sort().join(','));
        }));
        assert.deepStrictEqual(watched.slice().sort(), expected.sort(), 'each service and instance, its fields and events');
        assert(watched.indexOf('de.bmw.dass.HMIControlAD/2 ' + Object.keys(R.RECORDING_SERVICES[1].fields).concat(R.RECORDING_SERVICES[1].events).sort().join(',')) >= 0);
        hub.syncDemand(values, { diagVisible: false });
        await wait(20);
        assert.strictEqual(watched.length, expected.length, 'asked for once');
        hub.setRecording(false);
        await wait(20);
        assert.deepStrictEqual(closed.slice().sort(), expected.map((e) => e.split(' ')[0]).sort(), 'each let go when the recording ends');
        hub.stop();

        // the recorder writes what they send, as any other service's value
        const rec = new R.VehicleRecorder({ dir: path.join(tmp, 'shm'), catalogSource: path.join(tmp, 'none.json'), now: () => 5000 });
        const tapped = rec.tapSignals({ watch: (iface, inst, h) => { tapped.h = h; return Promise.resolve({}); } });
        rec.start(5000);
        await tapped.watch('de.bmw.dass.HMIControlAD', '2', { desiredDisplayedVelocity: () => {} });
        tapped.h.desiredDisplayedVelocity({ velocity: 60 });
        rec.stop('done', 6000);
        assert(/ de\.bmw\.dass\.HMIControlAD\/2 desiredDisplayedVelocity \{"velocity":60\}\n/.test(fs.readFileSync(path.join(tmp, 'shm', R.FILE), 'utf8')));
        fs.rmSync(tmp, { recursive: true, force: true });
    });

    await test('Diagnostics as Cockpit+\'s, read-only; no made-up value by default', async () => {
        const { SignalHub } = require(path.join(APP_DIR, 'signals'));
        const { check } = require(path.join(APP_DIR, 'kit', 'readonly-diag'));
        const app = fs.readFileSync(path.join(APP_DIR, 'app.js'), 'utf8');
        assert(/new SignalHub\(bg\)/.test(app), 'app.js makes its hub as Cockpit+ does');
        assert.strictEqual((app.match(/new SignalHub\(/g) || []).length, 1);

        // what may leave the head unit: a read of identifiers from one unit; anything else is refused before it is sent
        check(0x12, 0x22, [0x44, 0x02], false);
        [[0x10, [0x03]], [0x11, [0x01]], [0x14, [0xFF, 0xFF, 0xFF]], [0x27, [0x01]], [0x2E, [0x44, 0x02, 0x00]], [0x2F, [0xDB, 0xE5]],
            [0x31, [0x01, 0x02, 0x03]], [0x3E, [0x00]]]
            .forEach((q) => assert.throws(() => check(0x12, q[0], q[1], false), /read-only/, 'service 0x' + q[0].toString(16)));
        assert.throws(() => check(0xDF, 0x22, [0x44, 0x02], true), /read-only/, 'a read sent to every unit at once');
        // and the hub asks through that module alone
        const hubSrc = fs.readFileSync(path.join(APP_DIR, 'signals.js'), 'utf8');
        assert(/require\('\.\/kit\/readonly-diag'\)/.test(hubSrc), 'signals.js reads through kit/readonly-diag');
        assert(!/require\('\.\/kit\/diag'\)/.test(hubSrc + app), 'and nothing loads the link without that guard');

        const spec = json(path.join(ROOT, 'app.json'));
        const manifest = json(path.join(PKG, 'manifest.json'));
        const TASU = 'com.harman.infotainment.systemfunctions.tasu.tasu.InternalTasu';
        assert(spec.signals[TASU] && manifest.proxies[TASU], 'app.json and the SOME/IP manifest ask for the diagnostic service');
        ['powerSign', 'sme', 'dme', 'egs'].forEach((k) => assert(spec.config.dids[k], 'Cockpit+\'s identifiers: ' + k));
        // not asked for: the HUD's headway
        ['de.bmw.dass.GapVehicleAhead']
            .forEach((i) => assert(!spec.signals[i] && !manifest.proxies[i], 'app.json does not ask for ' + i));
        // asked for as Cockpit+ 0.9.22 asks: the phone's call state, which the panel gives way on
        const CALLS = 'de.bmw.infotainment.connectivity.telephony.ConnectivityAggregator';
        assert.strictEqual(spec.signals[CALLS].aggregatedCallState, 'rs');
        assert(spec.signals[CALLS]._optional, 'marked optional, as Cockpit+ marks it');
        assert.deepStrictEqual(manifest.proxies[CALLS], { instances: '1', attributes: { aggregatedCallState: 'rs' } });
        assert(/watch\('de\.bmw\.infotainment\.connectivity\.telephony\.ConnectivityAggregator', \{\s*aggregatedCallState:/.test(hubSrc),
            'signals.js follows the call state');
        ['de.bmw.infotainment.vehicle.Vehicle2', 'de.bmw.infotainment.navigation.guiding.Guidance',
            'de.bmw.infotainment.navigation.guiding.GuidanceEventList', 'de.bmw.infotainment.hmi.hmimediastate.HmiMediaState',
            'de.bmw.infotainment.KombiIF', 'de.bmw.body.Light', 'de.bmw.infotainment.climate.Climate2',
            'de.bmw.chassis.VehicleStabilizationManagement']
            .forEach((i) => assert(spec.signals[i] && manifest.proxies[i], 'app.json asks for ' + i));

        // the hub as app.js makes it, on a head unit that answers nothing: no throw, no made-up value
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-hub-'));
        const asked = [];
        const values = defaultSettings();
        const ctx = {
            log: { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} },
            spec,
            dataDir: tmp,
            settings: { values, get: (k) => values[k], set: (k, v) => { values[k] = v; }, onChange: () => {} },
            signals: {
                watch: async (iface) => { asked.push(iface); return { iface, available: false, error: 'test', shutdown: () => Promise.resolve() }; },
                proxy: async (iface) => { asked.push('proxy:' + iface); throw new Error('test'); },
                call: async () => { throw new Error('test'); },
                on: async () => {}, onAvailable: async () => {}, hasNative: () => false,
            },
        };
        const hub = new SignalHub(ctx, { ipcDir: path.join(tmp, 'ipc'), edriveWantedPath: path.join(tmp, 'edrive-wanted.json'),
            edriveSharedPath: path.join(tmp, 'edrive.json'), probeLogPath: path.join(tmp, 'probe.log') });
        hub.start();
        await wait(1800);   // past the hub's first shared-file turns
        assert(asked.length > 5, 'the hub asks for its SOME/IP services: ' + asked.length);
        const snap = hub.snapshot(Date.now());
        assert.strictEqual(snap.demo, false, 'no made-up values unless Demo data is chosen');
        assert(snap.speedKmh === null || snap.speedKmh === undefined, 'no speed before the car gives one');
        values.demo = 'ice';
        assert.strictEqual(hub.snapshot(Date.now()).demo, true, 'Demo data is there when asked for');
        values.demo = 'off';
        // beside its own data it writes one file, as Cockpit+ does: the note that tells the eDrive app, where
        // that is installed, which values this app wants, so the two do not both ask the battery's unit
        assert.deepStrictEqual(fs.readdirSync(tmp), ['edrive-wanted.json']);
        hub.stop();
        fs.rmSync(tmp, { recursive: true, force: true });
    });

    await test('Package: the staged tree is what the Store installs, and what tools/gen.js makes of app.json', () => {
        const spec = json(path.join(ROOT, 'app.json'));
        const pkg = json(path.join(PKG, 'package.json'));
        assert.strictEqual(pkg.name, 'jeffreylyg_cockpit');
        assert.strictEqual(pkg.name, spec.id);
        assert.strictEqual(pkg.name, path.basename(ROOT), 'the app\'s folder is its id (release.js)');
        assert(/^\d+\.\d+\.\d+$/.test(pkg.version), 'x.y.z');
        assert.strictEqual(spec.version, undefined, 'the version is package.json\'s alone');
        assert.strictEqual(pkg.main, 'javascript/app.js');
        assert(fs.statSync(path.join(PKG, pkg.main)).isFile());
        assert.strictEqual(pkg.private, false);
        assert.strictEqual(pkg.license, 'GPL-3.0-only', 'Cockpit+\'s licence');
        assert(/Cockpit\+/.test(pkg.author) && /Hyperionism/.test(pkg.author), 'the author names where it is from');
        assert(pkg.engines && typeof pkg.engines.node === 'string');
        assert.strictEqual(pkg.mguAppStartType, 'autostart', 'it draws without being opened');
        assert.strictEqual(pkg.mguLocalOnly, true);
        assert.strictEqual(pkg.mguInternet, undefined, 'it needs no internet');
        assert.deepStrictEqual(pkg.mguHmi, ['ID7']);
        assert.strictEqual(pkg.oapAppSettings.someipManifest, 'manifest.json');
        assert(/^[A-Z0-9]{4}$/.test(pkg.oapAppSettings.loggingId));
        pkg.files.forEach((f) => assert(fs.existsSync(path.join(PKG, f)), 'package.json files[] names ' + f));
        fs.readdirSync(PKG).forEach((f) => assert(pkg.files.indexOf(f) >= 0, f + ' in package/ is not in files[]'));
        assert(!fs.existsSync(path.join(PKG, 'node_modules')), 'no oap-sdk in the package: the head unit links its own');
        assert(/require\('oap-sdk'\)/.test(fs.readFileSync(path.join(APP_DIR, 'kit', 'mgu.js'), 'utf8')), 'which the kit asks for by name');

        const perms = json(path.join(PKG, 'permissions.json'));
        assert(Array.isArray(perms.masterAccessTable) && Array.isArray(perms.masterRegistrationTable));
        const shrink = json(path.join(PKG, 'npm-shrinkwrap.json'));
        assert.strictEqual(shrink.name, pkg.name);
        assert.strictEqual(shrink.version, pkg.version);
        const manifest = json(path.join(PKG, 'manifest.json'));
        assert(manifest.proxies && manifest.services);
        Object.keys(spec.signals).forEach((i) => assert(manifest.proxies[i], 'the manifest has ' + i));

        // the RHMI data: the app's name in English but for zh_CN, its icon, its version, every menu
        const app = json(path.join(PKG, 'rhmiData', 'application.json')).application;
        assert.strictEqual(app.name, pkg.name);
        assert.strictEqual(app.version, pkg.version);
        const titleId = app.entryPoints[0].textId;
        const texts = path.join(PKG, 'rhmiData', 'variantGroups', 'Common', 'texts');
        const en = json(path.join(texts, 'en_GB.json'));
        const zh = json(path.join(texts, 'zh_CN.json'));
        assert.strictEqual(zh[titleId], '仪表盘部件');
        // the menus' texts are kept once, in zh_CN.json; en_GB.json keeps what is English, the app's name, which the
        // car's app list shows on a head unit of another language and the Store's catalog has for its title
        assert.deepStrictEqual(en, { [titleId]: spec.title }, 'en_GB.json: the app\'s English name and nothing else');
        assert.strictEqual(en[titleId], 'Cockpit widgets');
        const release = require(path.join(ROOT, '..', '..', 'release', 'release.js'));
        assert.strictEqual(release.components().find((c) => c.id === pkg.name).title, 'Cockpit widgets', 'the catalog\'s title (release.js appTitle)');
        // the wording is Simplified Chinese and English alone: no Traditional Chinese table, catalogue or choice
        assert.deepStrictEqual(fs.readdirSync(texts).sort(), ['en_GB.json', 'zh_CN.json'], 'zh_TW.json is written when the package is packed, like every other language\'s');
        assert.deepStrictEqual(fs.readdirSync(path.join(APP_DIR, 'kit', 'locales')), ['zh-CN.json'], 'the one catalogue of the app\'s texts');
        assert.deepStrictEqual(spec.settings.find((s) => s.key === 'uiLanguage').options.map((o) => o[0]), ['auto', 'zh-CN', 'en']);
        const icon = fs.readFileSync(path.join(PKG, 'rhmiData', 'variantGroups', 'Common', 'images', app.entryPoints[0].icon));
        assert.strictEqual(icon.slice(0, 8).toString('hex'), '89504e470d0a1a0a');
        assert(icon.length <= 128 << 10, 'the Store draws an icon of at most 128 KiB');
        const ui = json(path.join(PKG, 'rhmiData', 'uiDescriptions', 'ID7', 'uiDescription.json'));
        const screens = Object.keys(ui.containers).map((k) => ui.containers[k].name);
        spec.screens.forEach((sc) => assert(screens.indexOf(sc.name) >= 0, 'the RHMI data has the screen ' + sc.name));
        assert.deepStrictEqual(spec.screens.map((sc) => sc.name), ['MAIN', 'GENERAL', 'UNITS', 'ALERTS', 'CLUSTER', 'COCKPIT_NAV', 'LAYOUT_POS', 'DIAG']);

        // the settings: each in one menu, none of what this build fixes, every fixed one known to the code
        const keys = spec.settings.map((s) => s.key);
        assert.strictEqual(new Set(keys).size, keys.length);
        const seen = new Set();
        spec.screens.forEach((sc) => (sc.settings || []).forEach((ent) => {
            if (typeof ent === 'string') {
                assert(keys.indexOf(ent) >= 0, sc.name + ' lists the unknown setting ' + ent);
                assert(!seen.has(ent), ent + ' is in two menus');
                seen.add(ent);
            }
        }));
        const fixed = appFixed();
        Object.keys(fixed).forEach((k) => assert(keys.indexOf(k) < 0, k + ' is fixed and has no row'));
        assert.strictEqual(fixed.displayTarget, 'cluster', 'never the HUD');
        const sources = ['overlay_renderer.js', 'signals.js'].map((f) => fs.readFileSync(path.join(APP_DIR, f), 'utf8')).join('\n');
        Object.keys(fixed).forEach((k) => assert(sources.indexOf('s.' + k) >= 0, 'the code reads the fixed setting ' + k));
        ['mapHostMode', 'mapBezelFeather', 'mapBezelFeatherCustomPx', 'clusterSlotMode', 'displayTarget', 'hudNavMode', 'hudHeadway', 'hudLine1']
            .forEach((k) => assert(keys.indexOf(k) < 0, k + ' has no row'));
        assert(!spec.screens.some((sc) => sc.name === 'HUD'), 'no HUD page');
        assert.strictEqual(spec.settings.find((s) => s.key === 'demo').default, 'off');
        assert.strictEqual(spec.settings.find((s) => s.key === 'clusterSpeedOverlay').default, 'auto');

        // the texts: every menu text and every tr() of app.js has its Chinese
        const dict = json(path.join(APP_DIR, 'kit', 'locales', 'zh-CN.json'));
        const folded = {};
        Object.keys(dict).forEach((k) => { folded[k.toLowerCase()] = dict[k]; });
        const want = new Set([spec.title]);
        spec.screens.forEach((sc) => {
            want.add(sc.title);
            (sc.items || []).concat((sc.settings || []).filter(Array.isArray)).forEach((it) => want.add(it[2]));
        });
        spec.settings.forEach((s) => { want.add(s.label); (s.options || []).forEach((o) => want.add(o[1])); });
        const appSrc = fs.readFileSync(path.join(APP_DIR, 'app.js'), 'utf8');
        const re = /\btr\('((?:[^'\\]|\\.)*)'\)/g;
        let m;
        while ((m = re.exec(appSrc)) !== null) want.add(m[1]);
        const untranslated = [...want].filter((s) => s && /[A-Za-z]{3}/.test(s) && !/^[A-Za-z]+\/[A-Za-z0-9/]+$/.test(s) &&
            dict[s] === undefined && folded[s.toLowerCase()] === undefined);
        assert.deepStrictEqual(untranslated, [], 'texts without their Chinese in kit/locales/zh-CN.json');
        assert.deepStrictEqual(json(path.join(APP_DIR, 'kit', 'locale.json')), { language: 'zh-CN', strings: dict }, 'the runtime\'s texts are the catalogue\'s');
        assert.strictEqual(json(path.join(APP_DIR, 'kit', 'app-spec.json')).version, undefined, 'the runtime reads the version from package.json');

        // the renderer's client is cluster-render's own, as that tool's README has apps copy it
        assert(fs.readFileSync(path.join(APP_DIR, 'cluster_render_client.js'))
            .equals(fs.readFileSync(path.join(ROOT, '..', '..', 'native', 'cluster-render', 'js', 'cluster_render_client.js'))),
        'copy native/cluster-render/js/cluster_render_client.js over package/javascript/cluster_render_client.js');

        // licences travel with the package
        const notice = fs.readFileSync(path.join(APP_DIR, 'NOTICE'), 'utf8');
        ['Hyperionism/idrive7-cockpit-plus', 'GPL-3.0-only', 'cauliflowermossgrape/idrive7-apps', 'MIT', 'MPL-2.0', 'Ubuntu Font Licence', 'SIL Open Font License',
            'jeffreylyg/idrive-apps'].forEach((x) => assert(notice.indexOf(x) >= 0, 'NOTICE names ' + x));
        assert(/GNU GENERAL PUBLIC LICENSE\s+Version 3/.test(fs.readFileSync(path.join(APP_DIR, 'LICENSE'), 'utf8')));
        assert(fs.readFileSync(path.join(ROOT, 'LICENSE')).equals(fs.readFileSync(path.join(APP_DIR, 'LICENSE'))));
        assert(/MIT License/.test(fs.readFileSync(path.join(ROOT, 'kit', 'LICENSE'), 'utf8')));
        ['LICENSE-UbuntuFont.txt', 'LICENSE-NotoSansCJK.txt'].forEach((f) => assert(fs.existsSync(path.join(APP_DIR, 'kit', 'fonts', f))));

        // generated files are as the generator makes them (where Python 3 is installed)
        const py = cp.spawnSync(process.env.PYTHON || 'python3', ['--version'], { encoding: 'utf8' });
        if (py.status !== 0) {
            console.log('  SKIP tools/gen.js --check (no python3)');
            return;
        }
        const gen = cp.spawnSync(process.execPath, [path.join(ROOT, 'tools', 'gen.js'), '--check'], { encoding: 'utf8' });
        assert.strictEqual(gen.status, 0, 'run node tools/gen.js and commit what it writes:\n' + gen.stdout + gen.stderr);
    });

    await test('Package: packed with a text file for each display language, the staged tree left as it is', () => {
        const { packTree } = require(path.join(ROOT, 'tools', 'build.js'));
        const TEXTS = require(path.join(ROOT, 'tools', 'texts.js'));
        const kept = TEXTS.KEPT.map((lang) => lang + '.json').sort();
        assert.deepStrictEqual(kept, ['en_GB.json', 'zh_CN.json']);
        assert.deepStrictEqual(fs.readdirSync(path.join(PKG, TEXTS.DIR)).sort(), kept, 'the repository keeps these two text files');
        const all = TEXTS.KEPT.concat(TEXTS.COPIES).sort();
        assert.strictEqual(all.length, 33, 'the kit\'s languages (tools/gen.js --check holds the list to the kit\'s build)');
        assert.strictEqual(new Set(all).size, all.length, 'no language twice');
        ['de_DE', 'en_US', 'ja_JP', 'zh_TW'].forEach((lang) => assert(TEXTS.COPIES.indexOf(lang) >= 0, lang + ' is packed as en_GB'));
        assert.deepStrictEqual([TEXTS.MENUS, TEXTS.NAME], ['zh_CN', 'en_GB'], 'the menus\' texts in one file, the app\'s English name in the other');

        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-pack-test-'));
        try {
            const before = snapshot(PKG);
            const tgz = path.join(tmp, 'app.tgz');
            const members = packTree(PKG, tgz);
            assert.strictEqual(snapshot(PKG), before, 'packing writes nothing into package/');
            const packed = untar(tgz);
            assert.deepStrictEqual(Object.keys(packed).sort(), members.slice().sort());
            assert.deepStrictEqual(members.filter((m) => m.startsWith(TEXTS.DIR + '/')).map((m) => path.basename(m, '.json')).sort(), all,
                'a text file for each display language');
            // en_GB.json as packed: the menus' texts (zh_CN.json, kept once) under the app's English name; the other
            // languages' files are that, byte for byte
            const copies = TEXTS.COPIES.map(TEXTS.file);
            const en = packed[TEXTS.file('en_GB')];
            const menus = json(path.join(PKG, TEXTS.file('zh_CN')));
            const name = json(path.join(PKG, TEXTS.file('en_GB')));
            assert.deepStrictEqual(Object.keys(name).length, 1);
            assert.deepStrictEqual(JSON.parse(en.toString('utf8')), Object.assign({}, menus, name), 'the menus under the English name');
            assert.deepStrictEqual(Object.keys(JSON.parse(en.toString('utf8'))), Object.keys(menus), 'in the menus\' order');
            assert(en.equals(TEXTS.table(fs.readFileSync(path.join(PKG, TEXTS.file('zh_CN'))), fs.readFileSync(path.join(PKG, TEXTS.file('en_GB'))))));
            copies.forEach((m) => assert(packed[m].equals(en), m + ' is the packed en_GB.json byte for byte'));
            members.filter((m) => copies.indexOf(m) < 0 && m !== TEXTS.file('en_GB'))
                .forEach((m) => assert(packed[m].equals(fs.readFileSync(path.join(PKG, m))), m + ' is the tree\'s file'));
            // a name that is no text of the menus is refused
            assert.throws(() => TEXTS.table(Buffer.from('{"A":"x"}'), Buffer.from('{"B":"y"}')), /names B, which is no text of/);

            // a text file the repository does not keep is refused, not packed as it is
            const tree = path.join(tmp, 'tree');
            fs.cpSync(PKG, tree, { recursive: true });
            fs.writeFileSync(path.join(tree, TEXTS.file('de_DE')), '{}');
            assert.throws(() => packTree(tree, path.join(tmp, 'stray.tgz')), /the repository keeps en_GB\.json, zh_CN\.json \(/);
            assert(!fs.existsSync(path.join(tmp, 'stray.tgz')));
        } finally {
            fs.rmSync(tmp, { recursive: true, force: true });
        }
    });

    await test('Menus: every page opens, every row fills and every setting sets, against the kit\'s head-unit stub; the fixed settings hold', async () => {
        const { headUnit } = require(path.join(ROOT, 'kit', 'tools', 'hu-stub.js'));
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-hu-'));
        const stage = path.join(tmp, 'stage');
        const dataDir = path.join(tmp, 'data');
        fs.mkdirSync(stage);
        fs.mkdirSync(dataDir);
        fs.symlinkSync(PKG, path.join(stage, 'source'));   // the stub reads the kit's stage folder: its source/ is the package
        const keep = {};
        const ENV = ['CLUSTER_INFO_DIR', 'COCKPIT_PLUS_SOCKET', 'WAZE_STATUS_PATH', 'CLUSTER_RENDER_CONF_DIR', 'EDRIVE_WANTED_PATH', 'EDRIVE_SHARED_PATH',
            'CLUSTER_METRICS_PROBE_LOG', 'COCKPIT_RECORD_DIR', 'COCKPIT_SOMEIP_CATALOG'];
        ENV.forEach((k) => { keep[k] = process.env[k]; });
        process.env.COCKPIT_RECORD_DIR = path.join(tmp, 'rec');
        process.env.COCKPIT_SOMEIP_CATALOG = path.join(tmp, 'no-catalog.json');
        process.env.CLUSTER_INFO_DIR = path.join(tmp, 'ipc');
        process.env.COCKPIT_PLUS_SOCKET = path.join(tmp, 'no-renderer.sock');
        process.env.WAZE_STATUS_PATH = path.join(tmp, 'status.json');
        process.env.CLUSTER_RENDER_CONF_DIR = tmp;
        process.env.EDRIVE_WANTED_PATH = path.join(tmp, 'edrive-wanted.json');
        process.env.EDRIVE_SHARED_PATH = path.join(tmp, 'edrive.json');
        process.env.CLUSTER_METRICS_PROBE_LOG = path.join(tmp, 'probe.log');
        fs.writeFileSync(process.env.WAZE_STATUS_PATH, JSON.stringify({ ev: 'status', state: 'showing', target: 'panel', fullscreen: 1 }));

        const errors = [];
        const warns = [];
        const cells = {};
        const log = { info: () => {}, warn: (...a) => warns.push(a.join(' ')), error: (...a) => errors.push(a.map((x) => x && x.stack || String(x)).join(' ')), debug: () => {} };
        // a saved setting of an earlier build, or of Cockpit+: the fixed ones win
        fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({ displayTarget: 'both', clusterSlotMode: 'map_only',
            hudHeadway: 'full', hudLine1: 'efficiency_gear', demo: 'ice' }));
        const hu = headUnit(stage, { live: true, dataDir, log });
        const origCells = hu.ui.cells;
        hu.ui.cells = (name, row, obj) => { cells[name] = obj; return origCells(name, row, obj); };
        const texts = {};
        const origText = hu.ui.text;
        hu.ui.text = function (name, text, row, cell) {
            if (!row && (!cell || cell === 'Text')) texts[name] = text;
            return origText.apply(this, arguments);
        };
        const press = async (name, ev) => { hu.ui.comp(name).emit('action', ev || {}); await wait(20); };
        const spec = json(path.join(ROOT, 'app.json'));
        const zh = json(path.join(APP_DIR, 'kit', 'locales', 'zh-CN.json'));
        const setting = (k) => spec.settings.find((x) => x.key === k);
        const rowName = (k) => 'SET_' + k.toUpperCase();
        const choose = async (k, v) => {
            const i = setting(k).options.map((o) => o[0]).indexOf(v);
            assert(i >= 0, k + ' has no option ' + v);
            await press(rowName(k), { row: i });
            assert.strictEqual(hu.settings.get(k), v, k + ' takes ' + v);
        };
        const toggle = async (k) => {
            const was = hu.settings.get(k);
            await press(rowName(k));
            assert.strictEqual(hu.settings.get(k), !was, k + ' switches');
            await press(rowName(k));
            assert.strictEqual(hu.settings.get(k), was, k + ' switches back');
        };
        /* Every setting row of a page: a switch goes over and back, a choice takes each option and its default again. */
        const exercise = async (name) => {
            let n = 0;
            for (const row of spec.screens.find((x) => x.name === name).settings || []) {
                if (typeof row !== 'string') continue;
                const st = setting(row);
                if (st.type === 'bool') await toggle(row);
                else if (st.type === 'choice') {
                    for (const o of st.options) await choose(row, o[0]);
                    await choose(row, st.default);
                }
                n++;
            }
            return n;
        };
        try {
            hu.start();
            await wait(150);
            assert.deepStrictEqual(errors, [], 'the app starts without an error');
            const fixed = appFixed();
            Object.keys(fixed).forEach((k) => assert.strictEqual(hu.settings.get(k), fixed[k], 'fixed: ' + k));
            const rt = hu.ctx.background;
            assert(rt && rt.hub && rt.renderer, 'the background runtime runs');
            assert(!rt.hub.opts.noDiag, 'with Cockpit+\'s read-only diagnostics');

            // MAIN: the status and the two pages' summaries
            ['STATUS_SUMMARY', 'TAB_GENERAL', 'TAB_CLUSTER'].forEach((n) => assert(cells[n], n + ' fills on MAIN'));
            // no cluster-render here: the status says so, and that the values are demo ones (a saved "ice")
            assert(cells.STATUS_SUMMARY.Text1stRow.indexOf(zh['Waiting for cluster-render']) >= 0, 'waiting for the renderer: ' + cells.STATUS_SUMMARY.Text1stRow);
            assert(cells.STATUS_SUMMARY.Text1stRow.indexOf(zh.Demo) >= 0, 'and says the values are demo ones');
            // with it, the status names the layout drawn over, in Chinese
            rt.renderer.ready = true;
            rt.tick(Date.now() + 2000, true);
            await wait(20);
            assert(/全屏双表盘/.test(cells.STATUS_SUMMARY.Text1stRow), 'the status names the layout drawn over: ' + cells.STATUS_SUMMARY.Text1stRow);
            // the Cluster row says where the gear shows as that setting's own row does, never by the setting's value
            const gear = setting('gearDisplay');
            let later = 2000;
            const clusterRow = async (v) => {
                hu.settings.set('gearDisplay', v);
                rt.tick(Date.now() + (later += 100), true);
                await wait(20);
                return cells.TAB_CLUSTER.Text2ndRow;
            };
            for (const o of gear.options) {
                const row = await clusterRow(o[0]);
                assert(zh[o[1]], 'the catalog has the option\'s name: ' + o[1]);
                assert(row.indexOf(zh.Gear + ': ' + zh[o[1]]) >= 0, o[0] + ' reads as its menu row does: ' + row);
                assert(!/below_speed|next_to_d/.test(row), 'and not as the setting\'s value: ' + row);
            }
            // a value that is no option draws no gear on the cluster, and the row says Off
            assert((await clusterRow('somewhere')).indexOf(zh.Gear + ': ' + zh.Off) >= 0, 'an unknown value shows no gear: Off');
            await clusterRow(gear.default);
            rt.renderer.ready = false;

            await press('TAB_GENERAL');
            assert(hu.stack.includes('GENERAL'));
            await press('SET_ENABLED');
            assert.strictEqual(hu.settings.get('enabled'), false);
            await wait(300);
            assert.strictEqual(rt.renderer.lastSummary.panelAllowed, false, 'switched off: nothing is drawn');
            await press('SET_ENABLED');
            assert.strictEqual(hu.settings.get('enabled'), true);
            assert(await exercise('GENERAL') >= 6);
            assert.strictEqual(hu.settings.get('demo'), 'off', 'back at no demo data');
            // the language of what the app draws and says: English, and back to the package's
            await choose('uiLanguage', 'en');
            rt.renderer.ready = true;
            rt.tick(Date.now() + 4000, true);
            await wait(20);
            assert(/Fullscreen with dials/.test(cells.STATUS_SUMMARY.Text1stRow), 'in English: ' + cells.STATUS_SUMMARY.Text1stRow);
            later = 4000;
            for (const o of gear.options) {
                const row = await clusterRow(o[0]);
                assert(row.indexOf('Gear: ' + o[1]) >= 0, o[0] + ' in English, as app.json names it: ' + row);
            }
            await clusterRow(gear.default);
            await choose('uiLanguage', 'auto');
            rt.tick(Date.now() + 6000, true);
            await wait(20);
            assert(/全屏双表盘/.test(cells.STATUS_SUMMARY.Text1stRow), 'and Chinese again: ' + cells.STATUS_SUMMARY.Text1stRow);
            // a choice of Traditional Chinese saved by an earlier version (it is no choice any more): Simplified Chinese
            await choose('uiLanguage', 'en');
            hu.settings.set('uiLanguage', 'zh-TW');
            await wait(20);
            rt.tick(Date.now() + 8000, true);
            await wait(20);
            assert(/全屏双表盘/.test(cells.STATUS_SUMMARY.Text1stRow), 'a saved zh-TW shows Simplified Chinese: ' + cells.STATUS_SUMMARY.Text1stRow);
            await choose('uiLanguage', 'auto');
            rt.renderer.ready = false;

            await press('BTN_UNITS_MENU');
            assert(hu.stack.includes('UNITS'));
            assert(await exercise('UNITS') >= 4);

            await press('BTN_ALERTS_MENU');
            assert(hu.stack.includes('ALERTS'));
            assert(cells.ALERT_PREVIEW_STATUS);
            await press('ALERT_TPMS_LOW');
            await wait(60);
            assert.strictEqual(rt.renderer.lastSummary.rightWidgetPage, 'tpms', 'an alert preview brings the tyre page up');
            await press('ALERT_CLEAR');
            for (const b of ['ALERT_TPMS_CRIT', 'ALERT_TPMS_HOT', 'ALERT_GBX_WARN', 'ALERT_GBX_CRIT', 'ALERT_12V_SOC', 'ALERT_12V_VOLT', 'ALERT_CLEAR']) await press(b);

            // Cluster: the right-side card's pages and the outer readouts
            await press('TAB_CLUSTER');
            assert(hu.stack.includes('CLUSTER'));
            assert(await exercise('CLUSTER') >= 12);
            await press('WIDGET_CHARGING');

            // the turn card, the arrival capsule and the speed readout
            await press('BTN_COCKPIT_NAV');
            assert(hu.stack.includes('COCKPIT_NAV'));
            assert(await exercise('COCKPIT_NAV') >= 12);

            // the position studio: a widget, a step, the four moves, the resets
            await press('BTN_NAV_TO_POS');
            assert(hu.stack.includes('LAYOUT_POS'));
            assert(cells.POS_STATUS, 'the position row fills');
            await choose('posTarget', 'eta_pill');
            await choose('posStep', '2');
            await press('BTN_POS_LEFT');
            await press('BTN_POS_UP');
            await press('BTN_POS_UP');
            assert.strictEqual(hu.settings.get('etaPillNudgeX'), -2);
            assert.strictEqual(hu.settings.get('etaPillNudgeY'), -4);
            await press('BTN_POS_RIGHT');
            await press('BTN_POS_DOWN');
            assert.strictEqual(hu.settings.get('etaPillNudgeX'), 0);
            assert.strictEqual(hu.settings.get('etaPillNudgeY'), -2);
            await press('BTN_POS_RESET_ONE');
            assert.strictEqual(hu.settings.get('etaPillNudgeY'), 0);
            for (const t of setting('posTarget').options.map((o) => o[0])) await choose('posTarget', t);
            assert(!setting('posTarget').options.some((o) => /hud/.test(o[0])), 'no HUD target to move');
            // the lane strip is one of the widgets to move
            await choose('posTarget', 'lane_bar');
            await press('BTN_POS_RIGHT');
            await press('BTN_POS_DOWN');
            assert.strictEqual(hu.settings.get('laneBarNudgeX'), 2);
            assert.strictEqual(hu.settings.get('laneBarNudgeY'), 2);
            assert(cells.POS_STATUS.Text1stRow.indexOf(zh['Lane guidance strip']) >= 0, 'the position row names it: ' + cells.POS_STATUS.Text1stRow);
            await choose('posTarget', 'speed_overlay');
            await press('BTN_POS_RIGHT');
            assert.strictEqual(hu.settings.get('speedOverlayNudgeX'), 2);
            await press('BTN_POS_RESET_ALL');
            assert.strictEqual(hu.settings.get('speedOverlayNudgeX'), 0);
            assert.deepStrictEqual([hu.settings.get('laneBarNudgeX'), hu.settings.get('laneBarNudgeY')], [0, 0], 'reset with the others');
            await choose('posTarget', setting('posTarget').default);
            await choose('posStep', setting('posStep').default);
            await press('BTN_LAYOUT_POS');

            // Live telemetry: every row, the read and the brake probe (its log goes where the test says)
            await press('BTN_DIAG');
            assert(hu.stack.includes('DIAG'));
            await wait(300);
            ['DIAG_RENDER', 'DIAG_NAV', 'DIAG_MEDIA', 'DIAG_CHARGING', 'DIAG_BRAKE_ECU', 'DIAG_POWERTRAIN', 'DIAG_BATTERY', 'DIAG_TEMPS', 'DIAG_CHASSIS', 'DIAG_UDS',
                'DIAG_CAMERA']
                .forEach((n) => assert(cells[n] && cells[n].Text2ndRow, n + ' fills on the telemetry page'));
            assert(/woc=showing@panel layout=1/.test(cells.DIAG_RENDER.Text2ndRow), 'it says what the map tool reports: ' + cells.DIAG_RENDER.Text2ndRow);
            await press('BTN_READ_NOW');
            await press('BTN_PROBE_BRAKE');
            await wait(100);

            // Record vehicle data: started and stopped from its button, a mark between; the hub asks for every service
            // meanwhile; the row says how far it is, then that Save logs takes it
            assert(cells.DIAG_RECORDING && cells.DIAG_RECORDING.Text2ndRow.indexOf('尚未录制') === 0, 'not recorded yet: ' +
                (cells.DIAG_RECORDING && cells.DIAG_RECORDING.Text2ndRow));
            await press('BTN_RECORD_VEHICLE');
            assert.strictEqual(rt.recorder.active, true, 'recording');
            assert.strictEqual(rt.hub._recording, true, 'the hub asks for every service');
            assert(/^正在录制 0:00 \/ 5:00：\d+ 行，0 个标记$/.test(cells.DIAG_RECORDING.Text2ndRow), cells.DIAG_RECORDING.Text2ndRow);
            await press('BTN_RECORD_MARK');
            assert(/，1 个标记$/.test(cells.DIAG_RECORDING.Text2ndRow), cells.DIAG_RECORDING.Text2ndRow);
            await press('BTN_RECORD_VEHICLE');
            assert.strictEqual(rt.recorder.active, false, 'stopped');
            assert.strictEqual(rt.hub._recording, false);
            assert(/^\d\d:\d\d 录制完成（0:00，\d+ 行，1 个标记）；在“地图仪表盘显示 → 日志”里按“保存日志”时会一起保存$/.test(cells.DIAG_RECORDING.Text2ndRow),
                cells.DIAG_RECORDING.Text2ndRow);
            const recorded = fs.readFileSync(path.join(tmp, 'rec', 'vehicle-data.log'), 'utf8');
            assert(/^# Vehicle data recorded by the Cockpit widgets app \(jeffreylyg_cockpit \d+\.\d+\.\d+\)/.test(recorded), recorded.slice(0, 200));
            assert(/ mark 1\n/.test(recorded) && /\n# Ended after 0 s: stopped from the menu\./.test(recorded), recorded);
            assert.strictEqual(fs.readFileSync(path.join(dataDir, 'vehicle-data.log'), 'utf8'), recorded, 'kept in the data folder');
            await press('BTN_RECORD_MARK');
            assert.strictEqual(rt.recorder.marks, 1, 'no mark without a recording');
            // Delete recorded data: a first press asks, a second within 5 s deletes, in memory and in the data folder
            assert.strictEqual(texts.BTN_RECORD_DELETE, zh['Delete recorded data']);
            await press('BTN_RECORD_DELETE');
            assert.strictEqual(texts.BTN_RECORD_DELETE, zh['Press again to delete']);
            assert(fs.existsSync(path.join(tmp, 'rec', 'vehicle-data.log')), 'not deleted at the first press');
            await press('BTN_RECORD_DELETE');
            assert(!fs.existsSync(path.join(tmp, 'rec', 'vehicle-data.log')) && !fs.existsSync(path.join(dataDir, 'vehicle-data.log')), 'deleted');
            assert.strictEqual(cells.DIAG_RECORDING.Text2ndRow, zh['Recorded data deleted']);
            assert.strictEqual(texts.BTN_RECORD_DELETE, zh['Delete recorded data']);

            // the camera test: nothing asked while the speed is not known (or not 0); standing, the left or right camera
            // of the drive-recorder stream asked for a while, the row counting down, then given back; a failure says why
            assert.strictEqual(cells.DIAG_CAMERA.Text2ndRow,
                zh['Not tried yet: with the car standing, asks the camera unit for its recorder stream of the left or right camera for 20 s']);
            const camCalls = [];
            let camFail = false;
            rt.cameraTest.holdMs = 600;
            rt.cameraTest.requestFile = path.join(tmp, 'camera-capture.req');
            rt.cameraTest.signals = {
                proxy: async (iface, inst) => ({ iface, inst, getValue: async () => ({ application: 'DR_STANDBY', mode: 'MODE_MOSAIK', perspective: 7 }) }),
                call: async (p, m, args) => {
                    camCalls.push([p.iface, m, args]);
                    if (camFail && m === 'changeState') throw new Error('boom');
                    return m === 'clientAttach' ? { cookie: 7 } : null;
                },
            };
            await press('BTN_CAMERA_LEFT');
            await wait(10);
            assert.strictEqual(cells.DIAG_CAMERA.Text2ndRow, zh['Not asked: only while the car stands']);
            assert.deepStrictEqual(camCalls, [], 'not asked without a known speed');
            rt.hub.live.speedKmh = 0;
            await press('BTN_CAMERA_RIGHT');
            await wait(30);
            assert.deepStrictEqual(camCalls.map((c) => c[1]), ['clientAttach', 'changeState']);
            assert.strictEqual(camCalls[1][2].desiredState.perspective, 4, 'the right camera: view 4');
            assert.strictEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'camera-capture.req'), 'utf8')).label, 'right-4');
            assert(/^\d\d:\d\d 已请求右摄像头画面流；1 秒后归还$/.test(cells.DIAG_CAMERA.Text2ndRow), cells.DIAG_CAMERA.Text2ndRow);
            await wait(900);
            assert.deepStrictEqual(camCalls.map((c) => c[1]), ['clientAttach', 'changeState', 'clientDetach']);
            assert(/^\d\d:\d\d 已归还右摄像头画面流；当时摄像头模块为 DR_STANDBY\/MODE_MOSAIK\/7$/.test(cells.DIAG_CAMERA.Text2ndRow), cells.DIAG_CAMERA.Text2ndRow);
            camFail = true;
            await press('BTN_CAMERA_LEFT');
            await wait(30);
            assert(/^\d\d:\d\d 请求左摄像头失败：boom$/.test(cells.DIAG_CAMERA.Text2ndRow), cells.DIAG_CAMERA.Text2ndRow);
            assert.strictEqual(camCalls[camCalls.length - 1][1], 'clientDetach', 'the cookie given back after the failure');
            rt.hub.live.speedKmh = 12;
            const before = camCalls.length;
            await press('BTN_CAMERA_LEFT');
            await wait(10);
            assert.strictEqual(camCalls.length, before, 'not asked while the car moves');
            assert.strictEqual(cells.DIAG_CAMERA.Text2ndRow, zh['Not asked: only while the car stands']);
            delete rt.hub.live.speedKmh;

            // every row and button the code touches is in the generated menus, and the other way round
            const inMenus = new Set();
            spec.screens.forEach((sc) => (sc.items || []).concat((sc.settings || []).filter(Array.isArray)).forEach((it) => inMenus.add(it[1])));
            const src = fs.readFileSync(path.join(APP_DIR, 'app.js'), 'utf8');
            const used = new Set();
            const reUse = /(?:ui\.(?:onClick|cells|text|enabled|checked|visible)|setTwoRow)\(\s*'([A-Z0-9_]+)'/g;
            let m;
            while ((m = reUse.exec(src)) !== null) used.add(m[1]);
            (src.match(/\['(ALERT_[A-Z0-9_]+)'/g) || []).forEach((x) => used.add(x.slice(2, -1)));
            used.delete('STATUS');   // the bench's own line
            [...used].forEach((n) => assert(inMenus.has(n), 'app.js uses ' + n + ', which no menu has'));
            [...inMenus].forEach((n) => assert(used.has(n), 'the menus have ' + n + ', which app.js never fills or answers'));
            // and every setting the menus show is one of app.json's, none of them a fixed one
            spec.screens.forEach((sc) => (sc.settings || []).filter((r) => typeof r === 'string').forEach((k) => {
                assert(setting(k), sc.name + ' lists the unknown setting ' + k);
                assert(!(k in fixed), k + ' is fixed and has a row');
            }));

            assert.deepStrictEqual(errors, [], 'no error on the way');
        } finally {
            try { hu.ctx.stop && hu.ctx.stop(); } catch (e) { /* stopping */ }
            ENV.forEach((k) => { if (keep[k] === undefined) delete process.env[k]; else process.env[k] = keep[k]; });
            fs.rmSync(tmp, { recursive: true, force: true });
        }
    });

    if (failed.length) {
        console.log('\n' + failed.length + ' of ' + (passed + failed.length) + ' tests FAILED:\n  ' + failed.join('\n  '));
        process.exit(1);
    }
    console.log('\nAll ' + passed + ' tests passed.');
    process.exit(0);
})().catch((err) => {
    console.error('\nTEST FAILED:', err && err.stack ? err.stack : err);
    process.exit(1);
});
