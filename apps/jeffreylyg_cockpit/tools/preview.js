// SPDX-License-Identifier: GPL-3.0-only
'use strict';
/**
 * Draws what the app would put on the cluster into PNG files, on a computer:
 *
 *   node tools/preview.js [out folder]        (default: the system's temp folder)
 *
 * One picture per layout: the 1920x720 cluster with Fullscreen with dials
 * (every widget and outer readout, on the panel), and with Windowed map (the turn card, the
 * lanes and the arrival capsule, in the 1088x480 map slot at 416,120). The cluster's
 * own gauges and the map are not drawn: a dark field stands for the map, an
 * outline for the map slot. The values are made up (a route with its lanes, a song).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const JS = path.join(__dirname, '..', 'package', 'javascript');
const { OverlayRenderer, MAP_SLOT } = require(path.join(JS, 'overlay_renderer'));
const { Canvas } = require(path.join(JS, 'kit', 'canvas'));
const units = require(path.join(JS, 'units'));

const PANEL = { w: 1920, h: 720 };
const SLOT_AT = { x: 416, y: 120 };

/* The lanes before a right turn: two to take, of four. */
const LANES = {
    lanes: [
        { follow: 'NONE', follows: [], others: ['LEFT'], hi: false, info: 'NONE' },
        { follow: 'NONE', follows: [], others: ['STRAIGHT_ON'], hi: false, info: 'NONE' },
        { follow: 'RIGHT', follows: ['RIGHT'], others: ['STRAIGHT_ON'], hi: true, info: 'NONE' },
        { follow: 'RIGHT', follows: ['RIGHT'], others: [], hi: true, info: 'NONE' },
    ],
    rec: 3,
    markers: ['SOLID', 'DASHED', 'DASHED', 'DASHED', 'SOLID'],
};

function model(road) {
    return {
        units: units.METRIC_PRESET,
        profile: { vehicleType: 'ice', engineOn: true, mode: 'ice', isEv: false, isCold: false, coldCeilingRpm: null, alert: null },
        efficiency: { evKmPerKwh: null, fuelLPer100km: 7.1, isDfco: false },
        telemetry: {
            speedKmh: 72, rpm: 1800, stage: 'D', program: 'D', gear: 5, navRouteActive: true, navHasLanes: false,
            fuelRangeKm: 512, tripDistKm: 23.4,
            oilTempC: 92, coolantTempC: 90, gearboxOilC: 78, v12: 14.1, soc12: 88, cabinTempC: 22, brakeBar: 14, frictionG: 0.18, driverBraking: true,
            hudNav: {
                routeActive: true,
                show: { kind: 'turn', dir: 'RIGHT', dist: '200', unit: 'm', road, lanes: LANES },
                lanes: LANES,
                hasLanes: true,
                turnDistMeters: 200,
                eta: { hour: 20, min: 45, text: '20:45', remainSec: 1320, remainMeters: 12400 },
            },
            media: { active: true, title: 'Midnight City', artist: 'M83', cover: null, playing: true, page: 'media', bcStep: 0, positionSec: 75, durationSec: 244 },
        },
    };
}

/* A layer's pixels over the picture, alpha over. */
function blit(dst, cv, ox, oy) {
    for (let y = 0; y < cv.h; y++) {
        for (let x = 0; x < cv.w; x++) {
            const px = ox + x;
            const py = oy + y;
            if (px < 0 || py < 0 || px >= dst.w || py >= dst.h) continue;
            const s = (y * cv.w + x) * 4;
            const a = cv.d[s + 3] / 255;
            if (a <= 0) continue;
            const d = (py * dst.w + px) * 4;
            for (let c = 0; c < 3; c++) dst.d[d + c] = Math.round(cv.d[s + c] * a + dst.d[d + c] * (1 - a));
            dst.d[d + 3] = 255;
        }
    }
}

function picture(layout, settings, road) {
    const r = new OverlayRenderer({ allowPanel: true, mapLayout: layout });
    r.render(model(road), settings, 1000);
    const out = new Canvas(PANEL.w, PANEL.h);
    out.clear([14, 22, 34, 255]);
    // the map slot's outline
    const edge = [70, 92, 120, 255];
    for (let x = SLOT_AT.x; x < SLOT_AT.x + MAP_SLOT.w; x++) {
        [SLOT_AT.y, SLOT_AT.y + MAP_SLOT.h - 1].forEach((y) => { const d = (y * out.w + x) * 4; edge.forEach((v, i) => { out.d[d + i] = v; }); });
    }
    for (let y = SLOT_AT.y; y < SLOT_AT.y + MAP_SLOT.h; y++) {
        [SLOT_AT.x, SLOT_AT.x + MAP_SLOT.w - 1].forEach((x) => { const d = (y * out.w + x) * 4; edge.forEach((v, i) => { out.d[d + i] = v; }); });
    }
    const drawn = [];
    Object.keys(r.layers).forEach((name) => {
        const l = r.layers[name];
        if (!l.visible) return;
        const at = l.target === 'map' ? SLOT_AT : { x: 0, y: 0 };
        blit(out, l.cv, at.x + l.rect.x, at.y + l.rect.y);
        drawn.push(`${name}@${l.target} ${l.rect.x},${l.rect.y} ${l.rect.w}x${l.rect.h}`);
    });
    return { png: out.png(), drawn };
}

function main() {
    const dir = path.resolve(process.argv[2] || os.tmpdir());
    fs.mkdirSync(dir, { recursive: true });
    const spec = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'app.json'), 'utf8'));
    const settings = {};
    spec.settings.forEach((s) => { settings[s.key] = s.default; });
    // what app.js fixes (FIXED_SETTINGS): the cluster only, nothing for the HUD
    Object.assign(settings, {
        displayTarget: 'cluster', clusterSlotMode: 'panel_only', hudNavMode: 'yield_route', hudHeadway: 'off',
        hudLine1: 'off', hudLine2: 'off', hudLine3: 'off',
    });
    [['panel', 'fullscreen-with-dials', 'Main Street'], ['slot', 'windowed-map', '中关村大街']].forEach(([layout, name, road]) => {
        const p = picture(layout, settings, road);
        const file = path.join(dir, `cockpit-${name}.png`);
        fs.writeFileSync(file, p.png);
        console.log(`${file}\n  ${p.drawn.join('\n  ')}`);
    });
}

main();
