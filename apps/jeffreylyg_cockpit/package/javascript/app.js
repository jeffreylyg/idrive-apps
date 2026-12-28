'use strict';
/**
 * app.js - the cluster widgets of this fork (jeffreylyg/idrive-apps), for BMW iDrive 7 (MGU OAP).
 *
 * The app of Cockpit+ (github.com/Hyperionism/idrive7-cockpit-plus, GPL-3.0-only), its main.js of
 * 0.9.22: a digital speed readout, a turn card, an arrival-time capsule, a right-side card
 * (media, trip, tyres) and its outer readouts (gear, temperatures, 12 V, brake bar), drawn over
 * the cluster map. Changed for this fork (NOTICE lists every change):
 *   - It never hosts or masks the map. waze-on-cluster shows the map, in the layout Maps on
 *     cluster picks; this app reads that layout from waze-on-cluster's status and draws over it
 *     (overlay_renderer.js, _mapLayout). The map-mode and bezel-fade rows are not in its menus.
 *   - It draws on the cluster only, never on the HUD (FIXED_SETTINGS): the HUD page and the
 *     HUD rows are not in its menus.
 *   - During a phone call it asks cluster-render for the whole-cluster panel to give way, so
 *     waze-on-cluster takes the fullscreen map to its slot and BMW's call card shows, as
 *     Cockpit+ gives its own panel and map back (overlay_renderer.js, _syncGiveWay).
 *   - It draws the lanes of the turn ahead under the turn card (overlay_renderer.js,
 *     _paintClusterLaneBar), with the lane painter of Cockpit+'s HUD; Cockpit+ 0.9.22 draws lanes
 *     on its HUD only.
 *   - Live data can record for five minutes what the car tells the app and the cluster's slot
 *     table, for Save logs of Maps on cluster (vehicle_recorder.js).
 * As in Cockpit+, some readouts come from read-only UDS requests (signals.js, kit/readonly-diag).
 *
 * Uses BMW's native full-screen-width RHMI list (`LT_State_Wide`):
 *   - MAIN: native switches, dropdowns, live status summary, and a button to open Diagnostics.
 *   - DIAG: native full-width Live Telemetry & Diagnostics view to inspect live sensors & UDS reads.
 *
 * Strict Node 8.16.2 (ES2017): no optional chaining, no ??, no dependencies.
 */

const mgu = require('./kit/mgu');
const fontsMod = require('./kit/fonts');
const { t: tr, getLanguage, setLanguage } = require('./kit/i18n');
const { installStockBmwFonts, getFontStatus } = require('./bmw_font');
const { SignalHub } = require('./signals');
const { EfficiencyTracker } = require('./efficiency');
const { VehicleProfile } = require('./vehicle_profile');
const { OverlayRenderer } = require('./overlay_renderer');
const { formatTemp, formatSpeed } = require('./units');
const { VehicleRecorder, localTime } = require('./vehicle_recorder');
const { CameraTest } = require('./camera_test');

/* Settings of Cockpit+ that this build fixes: its HUD widgets are not drawn (the HUD is the map
 * tool's). They have no row in the menus; the renderer and the signal hub read them as any
 * other setting. clusterSlotMode is one Cockpit+ dropped at 0.9.21 that its signal hub still
 * reads: a value saved by an older build would take the hub's navigation and media away. */
const FIXED_SETTINGS = {
    displayTarget: 'cluster',
    clusterSlotMode: 'panel_only',
    hudNavMode: 'yield_route',
    hudHeadway: 'off',
    hudLine1: 'off',
    hudLine2: 'off',
    hudLine3: 'off',
};

function applyFixedSettings(settings) {
    Object.keys(FIXED_SETTINGS).forEach((k) => { settings.values[k] = FIXED_SETTINGS[k]; });
}

/* Where the current gear shows, in words: the names app.json gives gearDisplay's options, so
 * the main page's Cluster row says it as the setting's own row does. With a value that is none
 * of them the renderer draws no gear on the cluster, which the row calls Off. */
const GEAR_DISPLAY_NAMES = {
    below_speed: 'Below speed',
    next_to_d: 'Next to D (bottom bar)',
    off: 'Off',
};

/* The app's version: the package's, which kit/mgu.js also puts in the spec. */
function appVersion(spec) {
    if (spec && spec.version) return String(spec.version);
    try { return String(require('../package.json').version || ''); } catch (e) { return ''; }
}

/* The map tool's status as the vehicle data recording writes it (overlay_renderer.js _readWazeStatus). */
function mapStatusText(ws) {
    if (!ws) return 'no status';
    return (ws.state || '?') + '@' + (ws.target || '?') + ' layout ' + (ws.fullscreen || 0) + (ws.gaveWay ? ' gave_way' : '');
}

/* m:ss of ms. */
function minSec(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

/* A translated text with {0}, {1}... filled in. */
function fill(text, args) {
    return String(text).replace(/\{(\d)\}/g, (m, i) => String(args[Number(i)]));
}

function asciiOnly(str) {
    const out = tr(String(str == null ? '' : str));
    if (getLanguage() === 'en') {
        return out.replace(/\u00B0/g, ' ').replace(/[^\x20-\x7e]/g, '');
    }
    return out.replace(/[\x00-\x1f\x7f]/g, '');
}

function fmtTempAscii(tempC, units) {
    return asciiOnly(formatTemp(tempC, units).text);
}

function buildPreviewTpms(liveTpms, overrideCorner, overrideVal) {
    const base = {
        FL: { pressureBar: 2.41, targetBar: 2.41, tempC: 24 },
        FR: { pressureBar: 2.41, targetBar: 2.41, tempC: 24 },
        RL: { pressureBar: 2.62, targetBar: 2.62, tempC: 23 },
        RR: { pressureBar: 2.62, targetBar: 2.62, tempC: 23 },
    };
    const src = liveTpms && typeof liveTpms === 'object' ? liveTpms : {};
    ['FL', 'FR', 'RL', 'RR'].forEach((k) => {
        if (src[k] && typeof src[k].pressureBar === 'number') {
            base[k] = Object.assign({}, base[k], src[k]);
        }
    });
    if (overrideCorner && base[overrideCorner]) {
        base[overrideCorner] = Object.assign({}, base[overrideCorner], overrideVal);
    }
    return base;
}

function buildPreviewAlertByKey(key, units, seq, liveTpms) {
    const isBar = units && units.pressUnit === 'bar';
    const isF = units && units.tempUnit === 'F';
    if (key === 'tpms_low') {
        return {
            id: 'tpms', severity: 'amber', corner: 'FL', seq,
            label: isBar ? 'FL 1.9b' : 'FL 28psi',
            hudText: 'Tire Pressure Low',
            title: 'TIRE PRESSURE LOW',
            heroVal: isBar ? '1.9 bar' : '28 psi',
            detail: isBar ? 'Front Left: 1.9 bar (Target 2.4 bar)' : 'Front Left: 28 psi (Target 35 psi)',
            advice: 'Inflate tire when safe',
            previewTpms: buildPreviewTpms(liveTpms, 'FL', { pressureBar: 1.93, targetBar: 2.41 }),
            desc: 'TPMS Low Pressure (Amber)',
        };
    }
    if (key === 'tpms_crit') {
        return {
            id: 'tpms', severity: 'red', corner: 'FL', seq,
            label: isBar ? 'FL 1.4b' : 'FL 21psi',
            hudText: 'Tire Pressure Critical',
            title: 'TIRE FLAT - CRITICAL',
            heroVal: isBar ? '1.4 bar' : '21 psi',
            detail: isBar ? 'Front Left: 1.4 bar (Target 2.4 bar)' : 'Front Left: 21 psi (Target 35 psi)',
            advice: 'Stop safely & inspect tire',
            previewTpms: buildPreviewTpms(liveTpms, 'FL', { pressureBar: 1.44, targetBar: 2.41 }),
            desc: 'TPMS Critical Flat (Red)',
        };
    }
    if (key === 'tpms_hot') {
        return {
            id: 'tpms_temp', severity: 'amber', corner: 'FR', seq,
            label: isF ? 'FR 187\u00B0F' : 'FR 86\u00B0C',
            hudText: 'Tire Temp High',
            title: 'TIRE TEMP HIGH',
            heroVal: isF ? '187\u00B0F' : '86\u00B0C',
            detail: isF ? 'Front Right: 187\u00B0F (Limit 185\u00B0F)' : 'Front Right: 86\u00B0C (Limit 85\u00B0C)',
            advice: 'Reduce speed & let tire cool',
            previewTpms: buildPreviewTpms(liveTpms, 'FR', { tempC: 86 }),
            desc: 'TPMS Hot Tire (Amber)',
        };
    }
    if (key === 'gbx_warn') {
        return {
            id: 'gbox', severity: 'amber', seq,
            label: isF ? 'GBX 226\u00B0F' : 'GBX 108\u00B0C',
            hudText: 'Gearbox Hot',
            title: 'GEARBOX OIL HOT',
            heroVal: isF ? '226\u00B0F' : '108\u00B0C',
            detail: isF ? 'Transmission oil > 221\u00B0F' : 'Transmission oil > 105\u00B0C',
            advice: 'Reduce load & allow cooling',
            desc: 'Gearbox Hot (Amber)',
        };
    }
    if (key === 'gbx_crit') {
        return {
            id: 'gbox', severity: 'red', seq,
            label: isF ? 'GBX 244\u00B0F' : 'GBX 118\u00B0C',
            hudText: 'Gearbox Critical',
            title: 'GEARBOX TEMP CRITICAL',
            heroVal: isF ? '244\u00B0F' : '118\u00B0C',
            detail: isF ? 'Transmission oil > 239\u00B0F' : 'Transmission oil > 115\u00B0C',
            advice: 'Pull over safely & cool down',
            desc: 'Gearbox Critical (Red)',
        };
    }
    if (key === 'soc12') {
        return {
            id: 'soc12', severity: 'amber', seq,
            label: '12V 52%',
            hudText: '12V Battery Low',
            title: '12V BATTERY LOW',
            heroVal: '52%',
            detail: '12V Aux State of Charge < 55%',
            advice: 'Drive or charge to replenish 12V',
            desc: '12V Battery Low % (Amber)',
        };
    }
    if (key === 'v12') {
        return {
            id: 'v12', severity: 'red', seq,
            label: '12V 11.5V',
            hudText: '12V Battery Critical',
            title: '12V VOLTAGE CRITICAL',
            heroVal: '11.5 V',
            detail: '12V Aux Voltage < 11.7 V',
            advice: 'Check charging system / battery',
            desc: '12V Battery Critical V (Red)',
        };
    }
    return null;
}

function createBackgroundRuntime(bg) {
    const { settings, log, dataDir } = bg;
    setLanguage(settings.get('uiLanguage') || 'auto');
    installStockBmwFonts(fontsMod, { cacheDir: dataDir, log });
    applyFixedSettings(settings);

    // Migrate legacy v0.6/v0.7.0 rightWidgetMode dropdown into widgetMedia + widgetTrip checkboxes once
    if (settings.values && settings.values.rightWidgetMode !== undefined) {
        const leg = settings.values.rightWidgetMode;
        delete settings.values.rightWidgetMode;
        if (leg === 'media') {
            settings.set('widgetMedia', true);
            settings.set('widgetTrip', false);
        } else if (leg === 'trip') {
            settings.set('widgetMedia', false);
            settings.set('widgetTrip', true);
        } else if (leg === 'off') {
            settings.set('widgetMedia', false);
            settings.set('widgetTrip', false);
        } else {
            settings.set('widgetMedia', true);
            settings.set('widgetTrip', true);
        }
    }

    // (this fork) Live data > Record vehicle data: every value the car's services give the app goes past the
    // recorder on its way (vehicle_recorder.js); the hub is the same hub, on the same services. Its probe looks at the
    // head unit's side of the camera picture (camera_probe.js).
    const recorder = new VehicleRecorder({ log, keepDir: dataDir, version: appVersion(bg.spec), probeRoot: '/' });
    bg = Object.assign({}, bg, { signals: recorder.tapSignals(bg.signals) });
    const hub = new SignalHub(bg);
    // (this fork) Live data's camera test (camera_test.js): the left or right camera of the camera unit's
    // drive-recorder stream asked for 20 s, the car standing; probes of the head unit in the recording meanwhile
    const cameraTest = new CameraTest({
        signals: bg.signals,
        speedKmh: () => (hub.live ? hub.live.speedKmh : undefined),
        note: (text, at) => recorder.note(text, at),
        probe: (what) => recorder.probeNow(what),
        log,
    });
    const effTracker = new EfficiencyTracker();
    const profileEval = new VehicleProfile();
    const renderer = new OverlayRenderer({ log, dataDir });
    let prevEnabled = settings.get('enabled') !== false;

    const state = {
        hub,
        effTracker,
        profileEval,
        renderer,
        recorder,
        cameraTest,
        diagVisible: false,
        alertPreviewKey: null,
        alertPreviewSeq: 0,
        alertPreviewUntilMs: 0,
        onUiTick: null,
        setAlertPreview(key, nowMs) {
            const now = typeof nowMs === 'number' ? nowMs : Date.now();
            if (!key) {
                state.alertPreviewKey = null;
                state.alertPreviewUntilMs = 0;
                return false;
            }
            state.alertPreviewKey = key;
            state.alertPreviewSeq = (state.alertPreviewSeq + 1) % 1000000;
            state.alertPreviewUntilMs = now + 30000;
            return true;
        },
        computeModel(nowMs) {
            const now = typeof nowMs === 'number' ? nowMs : Date.now();
            const telemetry = hub.snapshot(now);
            const units = hub.resolvedUnits();
            const profile = profileEval.evaluate(telemetry, settings.values, units, now);
            const efficiency = effTracker.update({
                speedKmh: telemetry.speedKmh,
                rpm: telemetry.rpm,
                engineOn: profile.engineOn,
                hvKw: telemetry.hvKw,
                dmeFuelLh: telemetry.dmeFuelLh,
                injVolumeRaw: telemetry.injVolumeRaw,
                bcFuelLPer100km: telemetry.bcFuelLPer100km,
            }, now);
            let previewAlert = null;
            let alertPreviewRemSec = 0;
            if (state.alertPreviewKey && state.alertPreviewUntilMs > now) {
                previewAlert = buildPreviewAlertByKey(state.alertPreviewKey, units, state.alertPreviewSeq, telemetry.tpms);
                alertPreviewRemSec = Math.ceil((state.alertPreviewUntilMs - now) / 1000);
            } else if (state.alertPreviewUntilMs > 0) {
                state.alertPreviewKey = null;
                state.alertPreviewUntilMs = 0;
            }
            return { telemetry, units, profile, efficiency, previewAlert, alertPreviewRemSec };
        },
        tick(nowMs, forceUi) {
            const now = typeof nowMs === 'number' ? nowMs : Date.now();
            const model = state.computeModel(now);
            renderer.render(model, settings.values, now);
            try {
                recorder.tick(now, { map: mapStatusText(renderer.lastSummary && renderer.lastSummary.wazeStatus) });
            } catch (e) { log.warn('recorder: ' + (e.message || e)); }
            const animating = Boolean(model.telemetry && model.telemetry.hudNav && model.telemetry.hudNav.laneAnimating);
            syncLaneAnimTimer(animating);
            if (typeof state.onUiTick === 'function') {
                state.onUiTick(model, now, Boolean(forceUi));
            }
            return model;
        },
        cleanup() {
            clearInterval(timer);
            if (speedFastTimer) {
                clearTimeout(speedFastTimer);
                speedFastTimer = null;
            }
            if (mediaFastTimer) {
                clearTimeout(mediaFastTimer);
                mediaFastTimer = null;
            }
            syncLaneAnimTimer(false);
            cameraTest.release();
            recorder.stop('the app stopped');
            hub.stop();
            renderer.close();
        },
    };

    let laneAnimTimer = null;
    function syncLaneAnimTimer(active) {
        if (active && !laneAnimTimer) {
            laneAnimTimer = setInterval(() => {
                try { state.tick(Date.now(), false); } catch (e) { log.warn('anim tick: ' + (e.message || e)); }
            }, 50);
            if (laneAnimTimer && typeof laneAnimTimer.unref === 'function') laneAnimTimer.unref();
        } else if (!active && laneAnimTimer) {
            clearInterval(laneAnimTimer);
            laneAnimTimer = null;
        }
    }

    let lastSpeedFastAt = 0;
    let speedFastTimer = null;
    let pendingSpeedKmh = null;
    const flushSpeedFast = () => {
        speedFastTimer = null;
        if (pendingSpeedKmh === null) return;
        const spd = pendingSpeedKmh;
        pendingSpeedKmh = null;
        lastSpeedFastAt = Date.now();
        try {
            if (settings.get('enabled') !== false && typeof renderer.renderSpeedFast === 'function') {
                renderer.renderSpeedFast(spd, hub.resolvedUnits(), settings.values, lastSpeedFastAt);
            }
        } catch (e) { log.warn('speed fast: ' + (e.message || e)); }
    };
    hub.onSpeedChange = (val, nowMs) => {
        pendingSpeedKmh = val;
        const now = typeof nowMs === 'number' ? nowMs : Date.now();
        const elapsed = now - lastSpeedFastAt;
        if (elapsed >= 33 && !speedFastTimer) {
            flushSpeedFast();
        } else if (!speedFastTimer) {
            speedFastTimer = setTimeout(flushSpeedFast, Math.max(5, 33 - elapsed));
            if (speedFastTimer && typeof speedFastTimer.unref === 'function') speedFastTimer.unref();
        }
    };

    let mediaFastTimer = null;
    const flushMediaFast = () => {
        mediaFastTimer = null;
        const now = Date.now();
        try {
            if (settings.get('enabled') === false) return;
            if (hub.mediaTracker && typeof renderer.renderMediaFast === 'function') {
                const snap = hub.mediaTracker.snapshot(now, Boolean(settings.get('demoMode')));
                const handled = renderer.renderMediaFast(snap, settings.values, now);
                if (!handled && renderer._lastMediaCtx && renderer._lastMediaCtx.panelAllowed &&
                    renderer._lastMediaCtx.page === 'media') {
                    return;
                }
            }
        } catch (e) { log.warn('media fast: ' + (e.message || e)); }
    };

    hub.onCallStateChange = () => {
        try { state.tick(Date.now(), false); } catch (e) { log.warn('call tick: ' + (e.message || e)); }
    };
    hub.start();
    if (hub.mediaTracker) {
        hub.mediaTracker.onBcClick = () => {
            try { state.tick(Date.now(), false); } catch (e) { log.warn('bc tick: ' + (e.message || e)); }
        };
        hub.mediaTracker.onMediaChange = () => {
            if (!mediaFastTimer) {
                mediaFastTimer = setTimeout(flushMediaFast, 25);
                if (mediaFastTimer && typeof mediaFastTimer.unref === 'function') mediaFastTimer.unref();
            }
        };
    }
    renderer.onHostStateChange = () => {
        try { state.tick(Date.now(), false); } catch (e) { log.warn('host tick: ' + (e.message || e)); }
    };
    renderer.connect();
    // the recording asks the hub for every service while it runs, and takes cluster-render's slot table (its status,
    // asked for every half second) and events, with the car's clock
    recorder.onChange = (on) => { hub.setRecording(on); };
    recorder.clockOffsetMin = () => (hub.live && typeof hub.live.carClockOffsetMin === 'number' ? hub.live.carClockOffsetMin : null);
    recorder.askClusterStatus = () => {
        if (renderer.cr && renderer.ready && typeof renderer.cr.status === 'function') renderer.cr.status();
    };
    if (renderer.cr && typeof renderer.cr.on === 'function') {
        renderer.cr.on('status', (text) => recorder.clusterStatus(text));
        renderer.cr.on('give_way', (target, on, app) => recorder.note('cluster give_way ' + target + ' ' + (on ? 'on' : 'off') +
            (on ? (app ? ' (asked by ' + app + ')' : ' (a stock pop-up)') : '')));
        renderer.cr.on('target', (target, st, holder, reason) => recorder.note('cluster target ' + target + ' ' + st +
            (holder ? ' (' + holder + ')' : '') + (reason ? ': ' + reason : '')));
    }
    hub.syncDemand(settings.values, { diagVisible: false });

    settings.onChange(() => {
        setLanguage(settings.get('uiLanguage') || 'auto');
        hub.syncDemand(settings.values, { diagVisible: state.diagVisible });
        const nowEnabled = settings.get('enabled') !== false;
        if (!prevEnabled && nowEnabled) {
            if (hub.mediaTracker && typeof hub.mediaTracker.refresh === 'function') {
                hub.mediaTracker.refresh();
            }
            hub.pollNow().then(() => state.tick(Date.now(), true)).catch(() => {});
        }
        prevEnabled = nowEnabled;
        state.tick(Date.now(), true);
    });

    const timer = setInterval(() => {
        try { state.tick(Date.now(), false); } catch (e) { log.warn('tick: ' + (e.message || e)); }
    }, 250);
    state.tick(Date.now(), false);

    return state;
}

mgu.run({
    async background(bg) {
        return createBackgroundRuntime(bg);
    },
    async start(ctx) {
        const { ui, settings, log } = ctx;
        setLanguage(settings.get('uiLanguage') || 'auto');
        const runtime = ctx.background || createBackgroundRuntime(ctx);
        const { hub, renderer, computeModel, tick, recorder, cameraTest } = runtime;

        let mainVisible = true;
        let clusterVisible = false;
        let alertsVisible = false;
        let layoutPosVisible = false;
        let diagVisible = false;
        let lastProbeActive = false;
        let lastMainUpdate = 0;
        let lastDiagUpdate = 0;
        let lastChargingActive = null;
        const lastRowCache = Object.create(null);

        function setTwoRow(name, row1, row2) {
            const r1 = asciiOnly(row1);
            const r2 = asciiOnly(row2);
            const key = r1 + '\n' + r2;
            if (lastRowCache[name] === key) return;
            lastRowCache[name] = key;
            ui.cells(name, 0, { Text1stRow: r1, Text2ndRow: r2 });
        }

        /* Live data > Record vehicle data (vehicle_recorder.js): its button, the mark button, the row under them and the
         * delete button, whose first press asks: a second one within 5 s deletes. */
        let lastRecordingKey = '';
        let deleteAskedUntil = 0;
        function syncRecording(now, force) {
            if (!recorder) return;
            const st = recorder.status(now);
            let button;
            let row;
            if (st.active) {
                button = fill(tr('Stop recording ({0} left)'), [minSec(st.durationMs - st.elapsedMs)]);
                row = fill(tr('Recording {0} of {1}: {2} lines, {3} marks'), [minSec(st.elapsedMs), minSec(st.durationMs), st.lines, st.marks]);
            } else {
                button = tr('Record vehicle data (5 min)');
                if (st.error) {
                    row = fill(tr('Could not record: {0}'), [st.error]);
                } else if (st.result && st.result.deleted) {
                    row = tr('Recorded data deleted');
                } else if (st.result && st.result.restored) {
                    row = fill(tr('Recorded at {0}: Save logs of Maps on cluster takes it'), [localTime(st.result.at, st.offsetMin)]);
                } else if (st.result) {
                    row = fill(tr('Recorded at {0} ({1}, {2} lines, {3} marks): Save logs of Maps on cluster takes it'),
                        [localTime(st.result.at, st.offsetMin), minSec(st.result.seconds * 1000), st.result.lines, st.result.marks]);
                } else {
                    row = tr('Not recorded yet: start it, press the buttons to look into, then Save logs in Maps on cluster');
                }
            }
            const deleteText = !st.active && now < deleteAskedUntil ? tr('Press again to delete') : tr('Delete recorded data');
            const key = button + '\n' + row + '\n' + st.active + '\n' + deleteText;
            if (!force && key === lastRecordingKey) return;
            lastRecordingKey = key;
            ui.text('BTN_RECORD_VEHICLE', button);
            ui.enabled('BTN_RECORD_MARK', st.active);
            ui.text('BTN_RECORD_DELETE', deleteText);
            ui.enabled('BTN_RECORD_DELETE', !st.active);
            setTwoRow('DIAG_RECORDING', tr('Vehicle data recording'), row);
        }

        /* Live data's camera test (camera_test.js): its two buttons, greyed while a request runs, and the row under them. */
        let lastCameraKey = '';
        function syncCamera(now, force) {
            if (!cameraTest) return;
            const r = cameraTest.result;
            const at = r ? localTime(r.at, recorder.status(now).offsetMin) : '';
            const left = r && r.side === 'left';
            let row;
            if (!r) row = tr('Not tried yet: with the car standing, asks the camera unit for its recorder stream of the left or right camera for 20 s');
            else if (r.state === 'moving') row = tr('Not asked: only while the car stands');
            else if (r.state === 'asking') row = left ? tr('Asking for the left camera...') : tr('Asking for the right camera...');
            else if (r.state === 'holding') {
                const sec = Math.max(0, Math.ceil((r.until - now) / 1000));
                row = fill(left ? tr('{0}: left camera stream asked; given back in {1} s') : tr('{0}: right camera stream asked; given back in {1} s'),
                    [at, sec]);
            } else if (r.state === 'released') {
                row = fill(left ? tr('{0}: left camera stream given back; the camera unit showed {1}') :
                    tr('{0}: right camera stream given back; the camera unit showed {1}'), [at, r.shown]);
            } else if (r.state === 'refused') {
                row = fill(tr('Not asked: the cameras are in use ({0})'), [r.shown]);
            } else {
                row = fill(left ? tr('{0}: asking for the left camera failed: {1}') : tr('{0}: asking for the right camera failed: {1}'),
                    [at, r.error || '?']);
            }
            const key = row + '\n' + cameraTest.busy;
            if (!force && key === lastCameraKey) return;
            lastCameraKey = key;
            ui.enabled('BTN_CAMERA_LEFT', !cameraTest.busy);
            ui.enabled('BTN_CAMERA_RIGHT', !cameraTest.busy);
            setTwoRow('DIAG_CAMERA', tr('Camera test'), row);
        }

        function syncChargingWidgetCheckbox(model, force) {
            const active = Boolean(model && model.telemetry && model.telemetry.charging && model.telemetry.charging.active);
            if (!force && lastChargingActive === active) return;
            lastChargingActive = active;
            ui.enabled('WIDGET_CHARGING', false);
            ui.checked('WIDGET_CHARGING', active);
        }

        const POS_TARGETS = {
            turn_card:      { label: 'Top-center iOS turn card', xKey: 'turnCardNudgeX',      yKey: 'turnCardNudgeY',     minX: -520, maxX: 520, minY: -18,  maxY: 500 },
            turn_card_text: { label: 'Turn card text offset',    xKey: 'turnCardTextOffsetX', yKey: 'turnCardNudgeY',     minX: -80,  maxX: 80,  minY: -18,  maxY: 500 },
            lane_bar:       { label: 'Lane guidance strip',      xKey: 'laneBarNudgeX',       yKey: 'laneBarNudgeY',      minX: -520, maxX: 520, minY: -120, maxY: 520 },
            eta_pill:       { label: 'Bottom ETA capsule',       xKey: 'etaPillNudgeX',       yKey: 'etaPillNudgeY',      minX: -520, maxX: 520, minY: -560, maxY: 60  },
            speed_overlay:  { label: 'Digital speed overlay',    xKey: 'speedOverlayNudgeX',  yKey: 'speedOverlayNudgeY', minX: -300, maxX: 960, minY: -300, maxY: 220 },
            gear_d:         { label: 'Gear display',             xKey: 'gearNudgeX',          yKey: 'gearNudgeY',         minX: -300, maxX: 960, minY: -360, maxY: 220 },
            cluster_all:    { label: 'Cluster outer readouts',   xKey: 'clusterNudgeX',       yKey: 'clusterNudgeY',      minX: -12,  maxX: 12,  minY: -12,  maxY: 12  },
        };

        function currentPosTarget() {
            const k = String(settings.get('posTarget') || 'turn_card');
            return POS_TARGETS[k] || POS_TARGETS.turn_card;
        }

        function currentPosStep() {
            const n = Number(settings.get('posStep'));
            return (n === 2 || n === 10 || n === 30) ? n : 10;
        }

        function syncLayoutPosStatus() {
            const cfg = currentPosTarget();
            const step = currentPosStep();
            const vx = Math.round(Number(settings.get(cfg.xKey)) || 0);
            const vy = Math.round(Number(settings.get(cfg.yKey)) || 0);
            const fmtSigned = (n) => (n > 0 ? ('+' + n) : String(n));
            setTwoRow(
                'POS_STATUS',
                tr(cfg.label) + '  |  X ' + fmtSigned(vx) + ' px, Y ' + fmtSigned(vy) + ' px',
                tr('Step') + ': ' + step + ' px  |  X [' + cfg.minX + '..+' + cfg.maxX + '], Y [' + cfg.minY + '..+' + cfg.maxY + ']'
            );
        }

        function nudgeSelectedPos(dx, dy) {
            const cfg = currentPosTarget();
            const step = currentPosStep();
            if (dx) {
                const curX = Math.round(Number(settings.get(cfg.xKey)) || 0);
                const nextX = Math.max(cfg.minX, Math.min(cfg.maxX, curX + dx * step));
                settings.set(cfg.xKey, nextX);
            }
            if (dy) {
                const curY = Math.round(Number(settings.get(cfg.yKey)) || 0);
                const nextY = Math.max(cfg.minY, Math.min(cfg.maxY, curY + dy * step));
                settings.set(cfg.yKey, nextY);
            }
            syncLayoutPosStatus();
        }

        function syncAlertPreviewStatus(model) {
            const pa = model && model.previewAlert;
            const rem = model && model.alertPreviewRemSec ? model.alertPreviewRemSec : 0;
            const dismissed = Boolean(renderer.lastSummary && renderer.lastSummary.alertDismissed);
            if (pa && rem > 0) {
                setTwoRow(
                    'ALERT_PREVIEW_STATUS',
                    (dismissed ? 'Dismissed via BC: ' : 'Showing: ') + (pa.hudText || pa.label) + ' (' + rem + 's left)',
                    (pa.desc || 'Preview active') + (dismissed ? ' - tap any alert to re-trigger' : ' - press BC to dismiss')
                );
            } else {
                setTwoRow(
                    'ALERT_PREVIEW_STATUS',
                    'No Alert Preview Active',
                    'Tap any alert below to switch the right-side card for 30s'
                );
            }
        }

        /* What is drawn right now, in words: it follows the cluster map's layout. */
        function layoutNote(sum) {
            if (sum.callYielding) return tr('Phone call: map in its small slot, widgets hidden');
            if (sum.mapLayout === 'panel') return tr('Fullscreen with dials: all widgets');
            return tr('Nothing drawn: no fullscreen map on the cluster');
        }

        function updateMainSummary(model) {
            const t = model.telemetry;
            const units = model.units;
            const sum = renderer.lastSummary || {};
            const hero = sum.hero || { value: '--', unit: '' };
            const enabled = settings.get('enabled') !== false;

            if (renderer.slotStatus && (renderer.slotStatus.conflictSlot || renderer.slotStatus.conflictScene)) {
                const isScene = Boolean(renderer.slotStatus.conflictScene && !renderer.slotStatus.conflictSlot);
                setTwoRow(
                    'STATUS_SUMMARY',
                    isScene
                        ? (tr('Action Needed: Stale cluster-render.local.conf') + ' (' + renderer.slotStatus.sceneId + ')')
                        : (tr('Action Needed: Revert cluster-render.local.conf') + ' (' + renderer.slotStatus.panelSlot + ')'),
                    isScene
                        ? tr('panel_scene_id 0x010004f0 conflicts with the map; set 0x010004f8')
                        : tr('Slot 0x202 hides the power gauge; restore panel_slot 0x203')
                );
                return;
            }

            const clusterNote = '  |  ' + layoutNote(sum) + (sum.isCharging ? ('  |  ' + tr('Charging (auto)')) : '');
            const stateTag = !enabled ? tr('Metrics Paused')
                : (renderer.ready ? tr('Metrics Active') : tr('Waiting for cluster-render')) +
                  '  |  ' + (t.demo ? tr('Demo') : tr('Live')) + ' ' + model.profile.mode.toUpperCase().replace('_', ' ') +
                  clusterNote;

            const socPart = (typeof t.soc === 'number' && isFinite(t.soc)) ? ('SOC ' + Math.round(t.soc) + '%')
                : (tr('OIL') + ' ' + fmtTempAscii(t.oilTempC, units));
            const gearPart = sum.isCharging ? (tr('Stage') + ' P') : (sum.inNormalD ? (tr('Gear') + ' D' + Math.round(t.gear)) : (tr('Stage') + ' ' + (t.stage || '--')));
            const detailLine = hero.value + ' ' + hero.unit +
                '  |  ' + asciiOnly(sum.subText || '--') +
                '  |  ' + socPart +
                '  |  ' + gearPart;

            setTwoRow('STATUS_SUMMARY', stateTag, detailLine);

            const genLine = (enabled ? tr('Enabled') : tr('Paused')) + '  |  ' + tr('Units') + ': ' + units.system.toUpperCase();
            setTwoRow('TAB_GENERAL', tr('General'), genLine);

            const rwParts = [];
            if (settings.get('widgetMedia') !== false) rwParts.push(tr('Media'));
            if (settings.get('widgetTrip') !== false) rwParts.push(tr('Trip'));
            if (settings.get('widgetTpms') !== false) rwParts.push(tr('Tires'));
            if (sum.isCharging) rwParts.push(tr('Charging'));
            const clusExtras = [];
            if (settings.get('clusterTurnCard') !== false) clusExtras.push(tr('Turn'));
            if (settings.get('clusterLaneBar') !== false) clusExtras.push(tr('Lanes'));
            if (settings.get('clusterEtaPill') !== false) clusExtras.push('ETA');
            if (sum.showClusterSpeed) clusExtras.push(tr('Spd'));
            if (settings.get('cabinTempDisplay') !== false) clusExtras.push(tr('Cabin'));
            if (settings.get('hvSocGauge') !== false && (model.profile.vehicleType === 'phev' || model.profile.vehicleType === 'bev')) clusExtras.push('HV%');
            const gearName = GEAR_DISPLAY_NAMES[settings.get('gearDisplay') || 'below_speed'] || GEAR_DISPLAY_NAMES.off;
            const clusLine = tr('Widgets') + ': ' + (rwParts.length ? rwParts.join('+') : tr('Off')) +
                (clusExtras.length ? ('  |  +' + clusExtras.join('/')) : '') +
                '  |  ' + tr('Gear') + ': ' + tr(gearName);
            setTwoRow('TAB_CLUSTER', tr('Cluster'), clusLine);
        }

        function updateDiagRows(model) {
            const t = model.telemetry;
            const units = model.units;
            const profile = model.profile;
            const sum = renderer.lastSummary || {};
            const hero = sum.hero || { value: '--', unit: '' };
            const spd = formatSpeed(t.speedKmh, units);
            const diagStats = (hub.uds && hub.uds.stats) || {};

            const connState = renderer.ready ? tr('Connected') : (renderer.connected ? tr('Handshake') : tr('Disconnected'));
            const clusterModeNote = renderer.slotStatus.conflictSlot
                ? (renderer.slotStatus.panelSlot + ' (BLOCKS POWER GAUGE - revert local.conf!)')
                : (renderer.slotStatus.conflictScene
                    ? (renderer.slotStatus.sceneId + ' (CONFLICTS WITH MAP - set 0x010004f8!)')
                    : (sum.callYielding ? ('panel ' + renderer.slotStatus.panelSlot + ' given back for a phone call')
                        : (sum.mapLayout === 'panel' ? ('panel ' + renderer.slotStatus.panelSlot + ' [RW:' + (sum.rightWidgetPage || 'off') + ']')
                            : 'idle (no layout to draw over)')));
            const fSt = getFontStatus();
            const fontTag = fSt.source === 'bmw_stock_ttf'
                ? 'BMW TTF'
                : (fSt.source === 'bundled_vector_sans'
                    ? 'Vector Sans'
                    : ('Ubuntu' + (fSt.error ? ' (' + fSt.error + ')' : '')));
            const refusedNote = renderer.refused.length ? (' | Refused: ' + renderer.refused[renderer.refused.length - 1]) : '';
            const wocTag = sum.wazeStatus
                ? ('woc=' + (sum.wazeStatus.state || '?') + '@' + (sum.wazeStatus.target || '?') + ' layout=' + (sum.wazeStatus.fullscreen || 0) +
                    (sum.wazeStatus.error ? '(' + sum.wazeStatus.error + ')' : ''))
                : 'woc=absent';
            setTwoRow(
                'DIAG_RENDER',
                'Cluster Renderer (' + connState + ' - Font: ' + fontTag + ')',
                clusterModeNote + ' | ' + wocTag + ' | Layers: ' + renderer.layerCount() + '/64 (' +
                    (renderer.pixelBytesTotal() / 1048576).toFixed(2) + ' MiB)' + refusedNote
            );

            const hn = t.hudNav || {};
            const cockpitNavNote = (sum.showClusterTurnCard ? ' | Card:On' : '') +
                (sum.showClusterLaneBar ? ' | Lanes:On' : '') +
                (sum.showClusterEtaPill ? ' | ETA:On' : '') +
                (typeof sum.turnDistMeters === 'number' ? (' | Turn:' + sum.turnDistMeters + 'm') : '') +
                (hn.show && hn.show.src ? (' | Src:' + hn.show.src) : '') +
                (hn.routeActive ? (' | ev=' + (hn.lastEventCount || 0) + '/' + (hn.lastEventRaw || 0) + (hn.lastEventKinds && hn.lastEventKinds.length ? '(' + hn.lastEventKinds.join(',') + ')' : '')) : '');
            setTwoRow(
                'DIAG_NAV',
                'Navigation (Turn Card & Arrival Time)',
                (hn.summary || 'No active route') + cockpitNavNote
            );

            const md = t.media || {};
            const rwPage = sum.rightWidgetPage || 'off';
            const mdTrack = md.active
                ? (md.title + (md.artist ? (' - ' + md.artist) : '') + (md.cover ? ' [Art OK]' : ' [No Art]'))
                : 'No active media';
            const bcInfo = 'Page: ' + rwPage.toUpperCase() + ' (BC clicks: ' + (md.bcClicks || 0) +
                (md.lastBcSource ? ' via ' + md.lastBcSource : '') +
                ', meta=' + (md.rawShape || '--') +
                ', stalk=' + (md.rawStalk !== null && md.rawStalk !== undefined ? md.rawStalk : '--') +
                ', sel=' + (md.rawKombiSel || '--') + ')';
            setTwoRow(
                'DIAG_MEDIA',
                'Right Widget (' + bcInfo + ')',
                mdTrack
            );

            const chg = t.charging || {};
            const chgKw = (typeof chg.chargeKw === 'number' && isFinite(chg.chargeKw)) ? (chg.chargeKw.toFixed(1) + ' kW') : '-- kW';
            const chgAmps = chg.maxAmps ? (' (' + Math.round(chg.maxAmps) + 'A)') : '';
            const chgRem = chg.remainText ? (' (' + chg.remainText + ' left)') : '';
            const chgHvV = (typeof t.hvVolts === 'number' && isFinite(t.hvVolts)) ? (' | Pack: ' + Math.round(t.hvVolts) + 'V') : '';
            const tzOff = typeof t.localClockOffsetMin === 'number'
                ? (' | TZ: UTC' + (t.localClockOffsetMin >= 0 ? '+' : '') + (t.localClockOffsetMin / 60).toFixed(t.localClockOffsetMin % 60 === 0 ? 0 : 1) +
                    (t.carClockSource ? ' (' + t.carClockSource + ')' : ''))
                : '';
            const chgDetail = chg.active
                ? ('Finish: ' + (chg.finishTimeText || '--:--') + chgRem + chgHvV + ' | ' + chgKw + chgAmps + tzOff)
                : ('Plug: ' + (chg.plugConnected ? 'Connected (' + (chg.source || 'idle') + ')' : 'Unplugged') + tzOff);
            setTwoRow(
                'DIAG_CHARGING',
                'Plug-In Charging (' + (chg.active ? 'ACTIVE - ' + (chg.source || 'charging') : 'Inactive') + ')',
                chgDetail
            );

            const dsc = t.dscBrake || {};
            const fmtBar = (v) => (typeof v === 'number' && isFinite(v) ? v.toFixed(1) + 'b' : '--');
            const dscTitle = 'Brake ECU (DSC 0x29' + (dsc.sgbd ? ' SGBD ' + dsc.sgbd : '') + (dsc.did ? ' DID 0x' + dsc.did : '') + ')';
            const pedPart = (typeof dsc.wegIstMm === 'number')
                ? (' | Pedal: ' + dsc.wegIstMm.toFixed(1) + '/' + (typeof dsc.wegLeerMm === 'number' ? dsc.wegLeerMm.toFixed(1) : '--') + 'mm')
                : '';
            const regPart = (typeof dsc.regenIstNm === 'number')
                ? (' | Regen: ' + dsc.regenIstNm + 'Nm')
                : '';
            const dscLine = t.demo
                ? 'Demo mode (connect to car for live DSC 0x29 hydraulic pressure & 30s probe)'
                : ('Caliper: ' + fmtBar(dsc.caliperBar) + ' | K1/K2: ' + fmtBar(dsc.k1Bar) + '/' + fmtBar(dsc.k2Bar) +
                    ' | VA/HA: ' + fmtBar(dsc.ch4Bar) + '/' + fmtBar(dsc.ch8Bar) + pedPart + regPart +
                    (dsc.nrc ? (' | NRC ' + dsc.nrc) : ''));
            setTwoRow('DIAG_BRAKE_ECU', dscTitle, dscLine);

            if (t.probeRemainingSec > 0) {
                ui.text('BTN_PROBE_BRAKE', 'Recording Probe (' + t.probeRemainingSec + 's)...');
            } else if (lastProbeActive) {
                lastProbeActive = false;
                ui.text('BTN_PROBE_BRAKE', 'Saved ' + asciiOnly(t.probeSavedPath || '/tmp/cluster-metrics-probe.log'));
            }

            const tripDiag = (typeof t.tripDistKm === 'number' && isFinite(t.tripDistKm))
                ? (' | Trip: ' + (units.distUnit === 'mi' ? (t.tripDistKm * 0.621371).toFixed(1) + ' mi' : t.tripDistKm.toFixed(1) + ' km') +
                    (typeof t.rawWayPassed === 'number' ? ' (raw=' + t.rawWayPassed + ')' : ''))
                : '';
            setTwoRow(
                'DIAG_POWERTRAIN',
                'Powertrain (' + profile.vehicleType.toUpperCase() + (t.demo ? ' DEMO' : ' LIVE') + ' - ' + profile.mode.toUpperCase() + ')',
                'Efficiency: ' + hero.value + ' ' + hero.unit + ' | Secondary: ' + (sum.subText || '--') +
                    ' | Speed: ' + spd.value + ' ' + spd.unit + ' @ ' + Math.round(t.rpm || 0) + ' rpm' + tripDiag
            );

            const socStr = (typeof t.soc === 'number' && isFinite(t.soc)) ? (t.soc.toFixed(1) + '%') : '--';
            const kwStr = (typeof t.hvKw === 'number' && isFinite(t.hvKw))
                ? (t.hvKw < -0.05 ? ('+' + Math.abs(t.hvKw).toFixed(1) + ' kW CHG') : (Math.abs(t.hvKw).toFixed(1) + ' kW'))
                : '--';
            const erangeStr = (typeof t.erangeKm === 'number' && isFinite(t.erangeKm))
                ? (units.distUnit === 'mi' ? Math.round(t.erangeKm * 0.621371) + ' mi' : Math.round(t.erangeKm) + ' km')
                : '--';
            const hybExtra = (t.opModeHybrid !== null && t.opModeHybrid !== undefined ? ' | Op:' + t.opModeHybrid : '') +
                (t.iceStartReason && t.iceStartReason !== 'NONE' ? ' | ICE:' + t.iceStartReason : '');
            setTwoRow(
                'DIAG_BATTERY',
                'HV Battery (Charge / Power / Temp)',
                'SoC: ' + socStr + ' | Power: ' + kwStr + ' | Temp: ' + fmtTempAscii(t.battTempC, units) + ' | EV Range: ' + erangeStr + hybExtra
            );

            const hvacTag = t.cabinHvacMode === 'cooling' ? ' [AC]'
                : (t.cabinHvacMode === 'heating' ? ' [HEAT]'
                    : (t.cabinHvacMode === 'fan' ? ' [FAN]'
                        : (t.cabinHvacMode === 'off' ? ' [OFF]' : '')));
            const rawCabinTag = typeof t.rawCabinTemp === 'number' ? (' (raw=' + t.rawCabinTemp + ')') : '';
            setTwoRow(
                'DIAG_TEMPS',
                'Engine, Gearbox & Cabin Temperatures',
                'Oil: ' + fmtTempAscii(t.oilTempC, units) +
                    ' | Cool: ' + fmtTempAscii(t.coolantTempC, units) +
                    ' | GBX: ' + fmtTempAscii(t.gearboxOilC, units) +
                    ' | Cabin: ' + fmtTempAscii(t.cabinTempC, units) + rawCabinTag + hvacTag +
                    ' | IAT: ' + fmtTempAscii(t.iatC, units)
            );

            const gearDesc = sum.inNormalD
                ? ('D' + Math.round(t.gear) + ' (white digit shown next to D)')
                : ((t.stage || '--') + ' / prog=' + (t.program || 'D') + ' / gear=' + (t.gear !== null ? t.gear : '--') + ' (hidden)');
            const swTag = t.driverBraking === true ? 'ON' : (t.driverBraking === false ? 'OFF' : '--');
            const barTag = (typeof t.brakeBar === 'number' && isFinite(t.brakeBar)) ? (t.brakeBar.toFixed(1) + ' bar, ') : '';
            const brakeDesc = sum.brakeMode === 'off'
                ? 'Off'
                : (sum.isParked ? 'Hidden in Park'
                    : (sum.brakeHold ? ('Pedal hold 1/20 (' + barTag + 'sw=' + swTag + ')')
                        : (t.frictionG > 0.02
                            ? (barTag + t.frictionG.toFixed(2) + 'g (' + sum.brakeLit + '/20, sw=' + swTag + ')' + (t.absActive ? ' ABS' : ''))
                            : (sum.iceChargeActive
                                ? ('ICE Chg +' + sum.iceChargeKw.toFixed(1) + ' kW (' + sum.iceChargeLit + '/20)')
                                : ('0.00g idle (' + barTag + 'sw=' + swTag + ')')))));
            setTwoRow(
                'DIAG_CHASSIS',
                'Gearbox & Friction Brake',
                'Gear: ' + gearDesc + ' | Brake: ' + brakeDesc
            );

            const v12Parts = [];
            if (typeof t.v12 === 'number' && isFinite(t.v12)) v12Parts.push(t.v12.toFixed(2) + 'V');
            if (typeof t.soc12 === 'number' && isFinite(t.soc12)) v12Parts.push(Math.round(t.soc12) + '%');
            const v12Str = v12Parts.length ? v12Parts.join(' ') : '--';
            const alertStr = profile.alert ? profile.alert.label : 'Nominal';
            const srcTag = t.ipcActive ? 'IPC+UDS' : ((hub.uds && hub.uds.smeSilentSince) ? 'UDS(auto-wake)' : 'UDS');
            setTwoRow(
                'DIAG_UDS',
                'Read-Only UDS & Aux Telemetry (Units: ' + units.system.toUpperCase() + ')',
                srcTag + ' sent=' + (diagStats.sent || 0) + ' ok=' + (diagStats.replies || 0) +
                    ' miss=' + (diagStats.missed || 0) + ' blk=' + (diagStats.blocked || 0) +
                    ' | 12V: ' + v12Str + ' | Alerts: ' + alertStr
            );
        }

        runtime.onUiTick = (model, now, forceUi) => {
            const sum = renderer.lastSummary || {};
            const heroStr = sum.hero ? (sum.hero.value + ' ' + sum.hero.unit) : '--';
            if (process.env.COCKPIT_PLUS_BENCH === '1' || process.env.CLUSTER_METRICS_BENCH === '1') {
                const statusLine = (settings.get('enabled') === false ? 'OFF' : model.profile.mode.toUpperCase()) +
                    '  |  ' + heroStr +
                    '  |  ' + layoutNote(sum);
                try { ui.text('STATUS', asciiOnly(statusLine)); } catch (e) { /* optional bench hook */ }
            }

            syncChargingWidgetCheckbox(model, clusterVisible || forceUi);
            if (alertsVisible || forceUi) syncAlertPreviewStatus(model);
            if (layoutPosVisible || forceUi) syncLayoutPosStatus();

            if ((mainVisible || forceUi) && (forceUi || now - lastMainUpdate >= 1000)) {
                lastMainUpdate = now;
                try { updateMainSummary(model); } catch (e) { log.warn('main summary: ' + (e.message || e)); }
            }
            if ((diagVisible || forceUi) && (forceUi || now - lastDiagUpdate >= 240)) {
                lastDiagUpdate = now;
                try { updateDiagRows(model); } catch (e) { log.warn('diag update: ' + (e.message || e)); }
                try { syncRecording(now, forceUi); } catch (e) { log.warn('recording row: ' + (e.message || e)); }
                try { syncCamera(now, forceUi); } catch (e) { log.warn('camera row: ' + (e.message || e)); }
            }
        };

        ui.onClick('TAB_GENERAL', () => {
            ui.open('GENERAL');
        });

        ui.onClick('BTN_UNITS_MENU', () => {
            ui.open('UNITS');
        });

        ui.onClick('BTN_ALERTS_MENU', () => {
            alertsVisible = true;
            syncAlertPreviewStatus(computeModel(Date.now()));
            ui.open('ALERTS');
        });

        const alertButtons = [
            ['ALERT_TPMS_LOW', 'tpms_low'],
            ['ALERT_TPMS_CRIT', 'tpms_crit'],
            ['ALERT_TPMS_HOT', 'tpms_hot'],
            ['ALERT_GBX_WARN', 'gbx_warn'],
            ['ALERT_GBX_CRIT', 'gbx_crit'],
            ['ALERT_12V_SOC', 'soc12'],
            ['ALERT_12V_VOLT', 'v12'],
            ['ALERT_CLEAR', null],
        ];
        alertButtons.forEach((pair) => {
            ui.onClick(pair[0], () => {
                runtime.setAlertPreview(pair[1], Date.now());
                tick(Date.now(), true);
            });
        });

        ui.onClick('TAB_CLUSTER', () => {
            clusterVisible = true;
            syncChargingWidgetCheckbox(computeModel(Date.now()), true);
            ui.open('CLUSTER');
        });

        ui.onClick('BTN_COCKPIT_NAV', () => {
            ui.open('COCKPIT_NAV');
        });

        function openLayoutPos(targetKey) {
            if (targetKey && POS_TARGETS[targetKey] && settings.get('posTarget') !== targetKey) {
                settings.set('posTarget', targetKey);
            }
            layoutPosVisible = true;
            syncLayoutPosStatus();
            ui.open('LAYOUT_POS');
        }

        ui.onClick('BTN_LAYOUT_POS', () => {
            openLayoutPos(null);
        });

        ui.onClick('BTN_NAV_TO_POS', () => {
            openLayoutPos(null);
        });

        ui.onClick('BTN_POS_LEFT', () => { nudgeSelectedPos(-1, 0); });
        ui.onClick('BTN_POS_RIGHT', () => { nudgeSelectedPos(1, 0); });
        ui.onClick('BTN_POS_UP', () => { nudgeSelectedPos(0, -1); });
        ui.onClick('BTN_POS_DOWN', () => { nudgeSelectedPos(0, 1); });
        ui.onClick('BTN_POS_RESET_ONE', () => {
            const cfg = currentPosTarget();
            settings.set(cfg.xKey, 0);
            settings.set(cfg.yKey, 0);
            syncLayoutPosStatus();
        });
        ui.onClick('BTN_POS_RESET_ALL', () => {
            Object.keys(POS_TARGETS).forEach((k) => {
                settings.set(POS_TARGETS[k].xKey, 0);
                settings.set(POS_TARGETS[k].yKey, 0);
            });
            syncLayoutPosStatus();
        });

        ui.onClick('WIDGET_CHARGING', () => {
            // Auto-managed read-only status indicator: cannot be turned off while charging or enabled when not charging
            ui.enabled('WIDGET_CHARGING', false);
            ui.checked('WIDGET_CHARGING', Boolean(lastChargingActive));
        });

        ui.onClick('BTN_DIAG', () => {
            diagVisible = true;
            runtime.diagVisible = true;
            hub.syncDemand(settings.values, { diagVisible: true });
            tick(Date.now(), true);
            ui.open('DIAG');
        });

        ui.onClick('BTN_READ_NOW', () => {
            ui.text('BTN_READ_NOW', tr('Reading UDS...'));
            hub.pollNow().then(() => {
                ui.text('BTN_READ_NOW', tr('Read UDS Sensors Now'));
                tick(Date.now(), true);
            }).catch(() => {
                ui.text('BTN_READ_NOW', tr('Read UDS Sensors Now'));
            });
        });

        ui.onClick('BTN_PROBE_BRAKE', () => {
            lastProbeActive = true;
            ui.text('BTN_PROBE_BRAKE', tr('Recording Probe (30s)...'));
            hub.startProbe(30000).then(() => {
                tick(Date.now(), true);
            }).catch(() => {});
        });

        // (this fork) five minutes of what the car tells the app, or the end of them; a mark in the recording
        ui.onClick('BTN_RECORD_VEHICLE', () => {
            const now = Date.now();
            if (recorder.active) recorder.stop('stopped from the menu', now);
            else recorder.start(now);
            syncRecording(now, true);
        });

        ui.onClick('BTN_RECORD_MARK', () => {
            const now = Date.now();
            recorder.mark(now);
            syncRecording(now, true);
        });

        // (this fork) the camera test: the surround view asked for the left or right camera, the car standing
        function askCamera(side) {
            if (!cameraTest) return;
            const p = cameraTest.ask(side, Date.now());
            syncCamera(Date.now(), true);
            p.then(() => syncCamera(Date.now(), true)).catch(() => {});
        }
        ui.onClick('BTN_CAMERA_LEFT', () => askCamera('left'));
        ui.onClick('BTN_CAMERA_RIGHT', () => askCamera('right'));

        // the recordings and the list of services deleted, in memory and in the data folder: a second press within 5 s
        ui.onClick('BTN_RECORD_DELETE', () => {
            const now = Date.now();
            if (recorder.active) return;
            if (now < deleteAskedUntil) {
                deleteAskedUntil = 0;
                recorder.deleteRecorded(now);
            } else {
                deleteAskedUntil = now + 5000;
            }
            syncRecording(now, true);
        });

        ui.onVisible((name, shown) => {
            if (name === 'MAIN') {
                mainVisible = shown;
                if (shown) tick(Date.now(), true);
            } else if (name === 'CLUSTER') {
                clusterVisible = shown;
                if (shown) {
                    syncChargingWidgetCheckbox(computeModel(Date.now()), true);
                }
            } else if (name === 'ALERTS') {
                alertsVisible = shown;
                if (shown) syncAlertPreviewStatus(computeModel(Date.now()));
            } else if (name === 'LAYOUT_POS') {
                layoutPosVisible = shown;
                if (shown) syncLayoutPosStatus();
            } else if (name === 'DIAG') {
                diagVisible = shown;
                runtime.diagVisible = shown;
                hub.syncDemand(settings.values, { diagVisible: shown });
                if (shown) tick(Date.now(), true);
            }
        });

        tick(Date.now(), true);

        ctx.stop = runtime.cleanup;
        return runtime.cleanup;
    },
});
