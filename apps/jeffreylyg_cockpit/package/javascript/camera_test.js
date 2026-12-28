// SPDX-License-Identifier: GPL-3.0-only
'use strict';
/**
 * camera_test.js - (this fork) Live data's camera test: asks the camera unit's drive-recorder stream for the left or
 * the right camera for HOLD_MS, to learn whether that stream gives the picture a turn signal would want, at what size
 * and rate, and where it comes in. The way IterioDev's Turn View and Drive Recorder ask for their camera
 * (github.com/IterioDev/car-apps, apps/iteriodev_turnview src/camreq.js): attached as ICAM2Proxy's indirect client
 * (clientAttach and clientDetach are CameraProxy's, which ICAM2Proxy extends), then changeState with the cookie to
 * DR_ACTIVE / MODE_MOSAIK and the view (their views: 1 front, 2 rear, 5/6 front and rear, 7 left, 8 right), released
 * after HOLD_MS. The stream does not touch the central display and, by their notes, runs at any speed; the test still
 * asks only while the car stands, one request at a time, and never over a view another app or the park menu has.
 * Each step goes into the vehicle data recording when one runs (note), with probes of the head unit during the hold
 * (probe): the recording's ICAM2Proxy streamInfo and the network bytes show whether a stream came.
 */
const IFACE = 'de.bmw.infotainment.video.cameraproxy.ICAM2Proxy';
/* The drive recorder's views of the side cameras (IterioDev's recorder.js VIEWS). */
const PERSPECTIVE = { left: 7, right: 8 };
const HOLD_MS = 20000;
const PROBE_AFTER_MS = 5000;
const CALL_MS = 10000;
/* Standing: a known speed below this. */
const STANDING_KMH = 0.5;
/* The wire numbers of the enums, for a proxy that refuses their names (DASSTypes, VideoTypes). */
const WIRE = { CLIENT_INDIRECT: 1, DR_ACTIVE: 51, MODE_MOSAIK: 50 };
/* The camera unit's applications in which it is someone else's: the park menu's views, a crash recording, another
 * client's drive-recorder view (DR_ACTIVE with a view this test does not ask). */
const PARKING = /^(?:TOPREARVIEW|SIDEVIEW|RFK|OFFROAD|REMOTE360|1|2|3|20|60)$/;
const CRASH = /^(?:DR_CRASH|52)$/;
const ACTIVE = /^(?:DR_ACTIVE|51)$/;

function text(v) {
    try {
        const s = JSON.stringify(v === undefined ? null : v);
        return s.length > 300 ? s.slice(0, 300) + '...' : s;
    } catch (e) {
        return String(v);
    }
}

function stateText(s) {
    return s && typeof s === 'object' ? s.application + '/' + s.mode + '/' + s.perspective : 'not known';
}

function errText(e) {
    return String((e && e.message) || e).slice(0, 200);
}

class CameraTest {
    /**
     * opts: signals (kit/signals.js: proxy, call), speedKmh (): the car's speed or undefined, note (text, at): a line
     * in the recording, probe (what): a probe of the head unit in the recording, log, now, setTimer (fn, ms) (tests).
     */
    constructor(opts) {
        const o = opts || {};
        this.signals = o.signals || null;
        this.speedKmh = typeof o.speedKmh === 'function' ? o.speedKmh : () => undefined;
        this.note = typeof o.note === 'function' ? o.note : () => {};
        this.probe = typeof o.probe === 'function' ? o.probe : () => false;
        this.log = o.log || null;
        this.now = typeof o.now === 'function' ? o.now : Date.now;
        this.setTimer = typeof o.setTimer === 'function' ? o.setTimer : (fn, ms) => setTimeout(fn, ms);
        this.holdMs = HOLD_MS;
        this.proxy = null;
        this.cookie = null;
        this.busy = false;
        // { side, at, state: 'asking', 'holding' (until), 'released' (shown), 'refused' (shown), 'failed' (error) or
        // 'moving' }
        this.result = null;
        this._releasing = null;
    }

    _say(level, msg) {
        if (this.log && typeof this.log[level] === 'function') this.log[level]('camera test: ' + msg);
    }

    /* A method of ICAM2Proxy, its enum arguments by name, or as wire numbers when the proxy refuses the names. */
    _call(method, byName, byNumber) {
        const s = this.signals;
        return Promise.resolve()
            .then(() => s.call(this.proxy, method, byName, CALL_MS))
            .catch((e) => {
                if (!byNumber) throw e;
                this.note('camera test: ' + method + ' refused the names (' + errText(e) + '), trying numbers', this.now());
                return s.call(this.proxy, method, byNumber, CALL_MS);
            });
    }

    /* The camera unit's state as ICAM2Proxy reads it, or null. */
    _state() {
        const p = this.proxy;
        if (!p || typeof p.getValue !== 'function') return Promise.resolve(null);
        return Promise.resolve().then(() => p.getValue('currentState', CALL_MS)).catch(() => null);
    }

    /**
     * Asks for side ("left" or "right") for holdMs; resolves true once the camera unit was asked (the release follows
     * by itself), false otherwise.
     */
    ask(side, nowMs) {
        const now = typeof nowMs === 'number' ? nowMs : this.now();
        if (!Object.prototype.hasOwnProperty.call(PERSPECTIVE, side) || this.busy) return Promise.resolve(false);
        const speed = this.speedKmh();
        if (typeof speed !== 'number' || !isFinite(speed) || speed >= STANDING_KMH) {
            this.result = { side, at: now, state: 'moving' };
            this.note('camera test: the ' + side + ' camera not asked: ' + (typeof speed === 'number' ? 'the car moves (' + speed + ' km/h)' :
                'the speed is not known'), now);
            return Promise.resolve(false);
        }
        const s = this.signals;
        const view = PERSPECTIVE[side];
        this.busy = true;
        this.result = { side, at: now, state: 'asking' };
        this.note('camera test: asking ' + IFACE + ' for the ' + side + ' camera (drive recorder view ' + view + ')', now);
        this._say('info', 'asking for the ' + side + ' camera');
        let attached = false;
        return Promise.resolve()
            .then(() => {
                if (!s || typeof s.proxy !== 'function' || typeof s.call !== 'function') throw new Error('no SOME/IP module');
                return this.proxy || s.proxy(IFACE, '1');
            })
            .then((p) => {
                this.proxy = p;
                return this._state();
            })
            .then((st) => {
                // fail closed: no state read, or someone else's view
                this.note('camera test: the camera unit shows ' + stateText(st), this.now());
                const mine = st && ACTIVE.test(String(st.application)) && (Number(st.perspective) === 7 || Number(st.perspective) === 8);
                if (!st || PARKING.test(String(st.application)) || CRASH.test(String(st.application)) ||
                    (ACTIVE.test(String(st.application)) && !mine)) {
                    const e = new Error(stateText(st));
                    e.refused = true;
                    throw e;
                }
                return this._call('clientAttach', { type: 'CLIENT_INDIRECT' }, { type: WIRE.CLIENT_INDIRECT });
            })
            .then((r) => {
                this.cookie = r && typeof r === 'object' ? r.cookie : r;
                attached = true;
                this.note('camera test: clientAttach answered ' + text(r) + ', cookie ' + this.cookie, this.now());
                const st = (a, m) => ({ cookie: this.cookie, desiredState: { application: a, mode: m, perspective: view } });
                return this._call('changeState', st('DR_ACTIVE', 'MODE_MOSAIK'), st(WIRE.DR_ACTIVE, WIRE.MODE_MOSAIK));
            })
            .then((r) => {
                const t = this.now();
                this.note('camera test: changeState answered ' + text(r) + '; released in ' + Math.round(this.holdMs / 1000) + ' s', t);
                this.result = { side, at: t, state: 'holding', until: t + this.holdMs };
                this.setTimer(() => { this.probe('during the camera test (' + side + ')'); }, Math.min(PROBE_AFTER_MS, this.holdMs));
                this.setTimer(() => { this.release(); }, this.holdMs);
                return true;
            }, (e) => {
                const t = this.now();
                const msg = errText(e);
                if (e && e.refused) {
                    this.note('camera test: not asked: the cameras are in use (' + msg + ')', t);
                    this.result = { side, at: t, state: 'refused', shown: msg };
                } else {
                    this.note('camera test: asking failed: ' + msg, t);
                    this._say('warn', 'the ' + side + ' camera: ' + msg);
                    this.result = { side, at: t, state: 'failed', error: msg };
                    if (!attached) this.proxy = null;
                }
                const done = attached ? this._detach() : Promise.resolve();
                return done.then(() => {
                    this.busy = false;
                    return false;
                });
            });
    }

    /* clientDetach of the cookie, when there is one. */
    _detach() {
        if (this.cookie === null || this.cookie === undefined) return Promise.resolve();
        const c = this.cookie;
        return this._call('clientDetach', { cookie: c }, null)
            .then((r) => { this.note('camera test: clientDetach answered ' + text(r) + ' (cookie ' + c + ')', this.now()); },
                (e) => { this.note('camera test: clientDetach failed: ' + errText(e), this.now()); })
            .then(() => { this.cookie = null; });
    }

    /** Ends the hold: the camera unit's state read, a probe, the cookie given back. Resolves when done. */
    release() {
        if (this._releasing) return this._releasing;
        const r = this.result;
        if (!r || r.state !== 'holding') return Promise.resolve();
        this._releasing = this._state()
            .then((st) => {
                const t = this.now();
                this.note('camera test: before the release the camera unit shows ' + stateText(st), t);
                this.probe('before the camera test releases (' + r.side + ')');
                return this._detach().then(() => {
                    this.result = { side: r.side, at: this.now(), state: 'released', shown: stateText(st) };
                });
            })
            .then(() => {
                this.busy = false;
                this._releasing = null;
            });
        return this._releasing;
    }
}

module.exports = { CameraTest, IFACE, PERSPECTIVE, HOLD_MS, STANDING_KMH };
