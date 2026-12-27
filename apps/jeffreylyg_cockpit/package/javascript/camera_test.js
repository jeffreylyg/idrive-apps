// SPDX-License-Identifier: GPL-3.0-only
'use strict';
/**
 * camera_test.js - (this fork) Live data's camera test: asks the surround view's 3D view service for the left or the
 * right camera, as the park menu shows them (XView3D.changePerspective: TOPREARVIEW, FIXED_CAMERA, perspective 2 or
 * 3), to learn whether an app can choose the view a turn signal would want. Only while the car stands; one request
 * at a time. What it asked and how the call ended go into the vehicle data recording when one runs (note), where
 * XView3D's CurrentState shows what the camera unit did.
 */
const IFACE = 'de.bmw.dass.XView3D';
/* FIXED_CAMERA's perspectives on the user's car (2026-12-27): 0 the rear camera, 2 the left one, 3 the right one. */
const PERSPECTIVE = { left: 2, right: 3 };
const CALL_MS = 3000;
/* Standing: a known speed below this. */
const STANDING_KMH = 0.5;

function text(v) {
    try {
        const s = JSON.stringify(v === undefined ? null : v);
        return s.length > 300 ? s.slice(0, 300) + '...' : s;
    } catch (e) {
        return String(v);
    }
}

class CameraTest {
    /**
     * opts: signals (kit/signals.js: proxy, call), speedKmh (): the car's speed or undefined, note (text, at): a line
     * in the recording, log, now.
     */
    constructor(opts) {
        const o = opts || {};
        this.signals = o.signals || null;
        this.speedKmh = typeof o.speedKmh === 'function' ? o.speedKmh : () => undefined;
        this.note = typeof o.note === 'function' ? o.note : () => {};
        this.log = o.log || null;
        this.now = typeof o.now === 'function' ? o.now : Date.now;
        this.proxy = null;
        this.busy = false;
        this.result = null;   // { side, at, state: 'asking', 'asked', 'failed' or 'moving', error }
    }

    /** The view asked for a side: the state XView3D reports when the park menu shows that camera. */
    static desired(side) {
        return { application: 'TOPREARVIEW', mode: 'FIXED_CAMERA', perspective: PERSPECTIVE[side] };
    }

    _say(level, msg) {
        if (this.log && typeof this.log[level] === 'function') this.log[level]('camera test: ' + msg);
    }

    /** Asks for side ("left" or "right"); resolves true when the call was answered, false otherwise. */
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
        const want = { xView3DState: CameraTest.desired(side) };
        this.busy = true;
        this.result = { side, at: now, state: 'asking' };
        this.note('camera test: asking ' + IFACE + ' changePerspective ' + text(want), now);
        this._say('info', 'asking for the ' + side + ' camera');
        return Promise.resolve()
            .then(() => {
                if (!s || typeof s.proxy !== 'function' || typeof s.call !== 'function') throw new Error('no SOME/IP module');
                return this.proxy || s.proxy(IFACE, '1');
            })
            .then((p) => {
                this.proxy = p;
                return s.call(p, 'changePerspective', want, CALL_MS);
            })
            .then((r) => {
                const t = this.now();
                this.note('camera test: changePerspective answered ' + text(r), t);
                this.result = { side, at: t, state: 'asked' };
                return true;
            }, (e) => {
                const t = this.now();
                const msg = String((e && e.message) || e).slice(0, 200);
                this.proxy = null;
                this.note('camera test: changePerspective failed: ' + msg, t);
                this._say('warn', 'the ' + side + ' camera: ' + msg);
                this.result = { side, at: t, state: 'failed', error: msg };
                return false;
            })
            .then((ok) => {
                this.busy = false;
                return ok;
            });
    }
}

module.exports = { CameraTest, IFACE, PERSPECTIVE, STANDING_KMH };
