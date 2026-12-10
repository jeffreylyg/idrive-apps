// SPDX-License-Identifier: GPL-3.0-only
'use strict';
/**
 * vehicle_recorder.js - (this fork) records what the car tells this app for a few minutes, to find the data
 * behind something the driver does that the app does not read yet: first, the buttons on the steering wheel's
 * left spoke (cruise control, the distance to the car ahead).
 *
 * While it records it writes a line for each of these, with the car's time and the seconds since the start:
 *  - each value of the vehicle services the app follows (signals.js and its trackers; while it records, the hub
 *    asks for every one of them, as on the Live data page): the latest of each at the start, then each change.
 *    A value that changes often (the speed, the pedal) is written at most every FAST_MS, unless a part of it
 *    changes that had kept still for STILL_MS or more: then at once, the line naming those parts;
 *  - the cluster's slot table as cluster-render reports it (which of the HMI's contents each slot holds), at the
 *    start and at each change, and cluster-render's give_way and target events;
 *  - the map tool's status: where the map is, its layout, whether it gave way;
 *  - each mark added from the menu.
 * Navigation, media, phone, account and diagnostic services are left out: none of them is the car's state, and
 * some hold places, songs and names. So are values named as a place (latitude, GPS) or the VIN.
 *
 * The recording goes to shared memory (SHARE_DIR), where Save logs of Maps on cluster takes it (waze-on-cluster's
 * collect-logs.sh), and is copied to the app's data folder when it ends, from where it goes back to shared memory
 * after a restart. The one before it stays beside it (PREV_FILE). It ends by itself after DURATION_MS, or at
 * MAX_BYTES. A week after it was made it is deleted when the app starts (RESTORE_MS), and the menu deletes it at
 * any time but while a recording runs (deleteRecorded).
 *
 * With its first recording the app also writes the list of the head unit's SOME/IP services (CATALOG_FILE): their
 * fields, events and methods by name, read from BMW's catalog a slice at a time (CatalogParser), so that a later
 * version knows what else there is to follow.
 */
const fs = require('fs');
const path = require('path');
const { StringDecoder } = require('string_decoder');

const SHARE_DIR = '/dev/shm/jeffreylyg_cockpit';
const FILE = 'vehicle-data.log';
const PREV_FILE = 'vehicle-data.1.log';
const CATALOG_FILE = 'someip-catalog.txt';
const CATALOG_SOURCE = '/etc/oap/someip/someip-interfaces.json';
const DURATION_MS = 5 * 60 * 1000;
const MAX_BYTES = 4 * 1024 * 1024;
const FAST_MS = 500;
const STILL_MS = 3000;
const POLL_MS = 500;
/* Lines are written in time order: a held value of a field that changes often comes up to FAST_MS late. */
const HOLD_MS = 1000;
const VALUE_MAX = 1500;
const LEAVES_MAX = 300;
const DEPTH_MAX = 6;
const PARTS_MAX = 8;
const CATALOG_SLICE = 256 * 1024;
/* A slice at most this often, however often the app ticks (every 50 ms while the lanes animate). */
const CATALOG_EVERY_MS = 200;
const CATALOG_MAX = 2 * 1024 * 1024;
/* What the data folder keeps goes back to shared memory after a restart for a week; Save logs is done by then, and an
 * older recording (with its list of services) is deleted when the app starts. */
const RESTORE_MS = 7 * 24 * 3600 * 1000;
/* Services whose values are not written: navigation, media, phone, accounts, projection, the app store's, and the
 * diagnostic link (its answers are the UDS reads, not the car's state). */
const LEFT_OUT = new RegExp('^(?:de\\.bmw\\.infotainment\\.(?:navigation|entertainment|connectivity|personalization|' +
    'dataprivacy|telematic|a4a|sdi|hmi\\.hmimediastate)\\.|com\\.harman\\.infotainment\\.systemfunctions\\.)');
/* Parts of a value that are not written, whatever service sends them. */
const HIDDEN_KEY = /^(?:lat|lon|lng|vin)$|latitude|longitude|coordinat|gps|geo(?:position|location)|vehicleidentification/i;
/**
 * Services the hub follows only while a recording runs, for the recording alone (signals.js syncDemand): what the
 * head unit hears of the driver assistance (cruise control's displayed speed and state, the distance to keep, its
 * messages and pop-ups, its settings) and of the steering wheel's buttons, to find which of them a press of a
 * button on the left spoke changes. Picked from the head unit's list of services (someip-catalog.txt of
 * 2026-12-10). Read only: fields by notifier, with "r" where the list says they can be read too, and events; never
 * a setter or a method. app.json asks for exactly these (test/fork_tests.js holds the two together), each
 * _optional: a head unit without one installs the app without it.
 */
const RECORDING_SERVICES = [
    { iface: 'de.bmw.dass.driverassistanceapplications.StatusDisplayXADAndSpeed', inst: ['1'],
        fields: { statusDisplaySpeed: 's', statusDisplayXAD: 's' } },
    { iface: 'de.bmw.dass.HMIControlAD', inst: ['1', '2'],
        fields: { desiredDisplayedVelocity: 's', stateAD: 's', controlSpeedLock: 's', controlNavigationVisualization: 's', controlParkingVisualization: 's' },
        events: ['popUpPrimaryDisplay', 'popUpSecondaryDisplay'] },
    { iface: 'de.bmw.dass.driverassistanceapplications.KeepDistanceObjectsLegacy', inst: ['1'],
        events: ['keepDistanceParameters'] },
    { iface: 'de.bmw.dass.driverassistanceapplications.DriverAssistanceExtendedMessages', inst: ['1'],
        fields: { coordinatedExtendedMessageDriverAssistance: 'rs' } },
    { iface: 'de.bmw.dass.driverassistanceapplications.MultimodalControlDriverAssistance', inst: ['1'],
        fields: { functionAvailabilityDriverAssistance: 'rs' } },
    { iface: 'de.bmw.dass.AssistedDrivingViewFunctionInput', inst: ['1'],
        events: ['assistedDrivingViewFunctionInputIbVip'] },
    { iface: 'de.bmw.dass.StateAutonomousDrivingLegacy', inst: ['1'],
        fields: { stateAutonomousDriving: 's' } },
    { iface: 'de.bmw.dass.settingsdriverassistancefunctions.SettingsDriverAssistanceFunctions', inst: ['1'],
        fields: { settingAdDistanceToVehicleInFront: 's', settingAdaptiveGap: 's', settingEfficientGap: 's', settingPreferredGap: 's', settingDCC: 's',
            settingUrbanCruiseControlMode: 's', displayStatusUrbanCruiseControl: 's', displayStatusSpeedLimitAssist: 's' } },
    { iface: 'de.bmw.infotainment.controlelements.SteeringWheelPushButton', inst: ['1'],
        fields: { operationSteerWheelFAV: 'rs', operationSteerWheelFC: 'rs', statusSteerWheelFCLED: 'rs', statusAudioVolumeButton: 'rs', statusPTTButton1: 'rs',
            statusRotaryPress: 'rs', statusRotarySteps: 'rs', statusSearchSwitch1: 'rs', statusSpecialFunctionButton: 'rs', statusSpecialFunctionButton2: 'rs',
            statusTelephoneButton: 'rs' } },
];

/* Catalog member kinds, as BMW's catalog names them, and a field's accessors. */
const KINDS = { fields: 'f', attributes: 'f', events: 'e', broadcasts: 'e', methods: 'm' };
const ACCESS = { getter: 'r', notifier: 's', setter: 'w' };

function pad(n, width) {
    return String(n).padStart(width || 2, '0');
}

/* HH:MM:SS.mmm of ms, offsetMin east of UTC (null: UTC). */
function clockText(ms, offsetMin) {
    const d = new Date(ms + (offsetMin || 0) * 60000);
    return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds()) + '.' + pad(d.getUTCMilliseconds(), 3);
}

function dateText(ms, offsetMin) {
    const d = new Date(ms + (offsetMin || 0) * 60000);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
}

function zoneText(offsetMin) {
    if (typeof offsetMin !== 'number') return 'UTC (the car\'s time zone was not known yet)';
    const a = Math.abs(offsetMin);
    return 'the car\'s time, UTC' + (offsetMin < 0 ? '-' : '+') + pad(Math.floor(a / 60)) + ':' + pad(a % 60);
}

/* HH:MM of ms in the car's time, for the menu. */
function localTime(ms, offsetMin) {
    return clockText(ms, offsetMin).slice(0, 5);
}

/* A service's field or event as the recording names it: the service, its instance when not 1, the name. */
function keyOf(iface, inst, name) {
    const i = inst === undefined || inst === null ? '1' : String(inst);
    return iface + (i === '1' ? '' : '/' + i) + ' ' + name;
}

function isBytes(v) {
    return Buffer.isBuffer(v) || (typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView(v));
}

/* Bytes as hex, the first 64 of them. */
function bytesText(v) {
    const b = Buffer.isBuffer(v) ? v : Buffer.from(Array.isArray(v) ? v : Array.prototype.slice.call(v));
    return '0x' + b.slice(0, 64).toString('hex') + (b.length > 64 ? '...(' + b.length + ' bytes)' : '');
}

function replacer(key, v) {
    if (key && HIDDEN_KEY.test(key)) return '<hidden>';
    if (v && typeof v === 'object') {
        if (isBytes(v)) return bytesText(v);
        if (v.type === 'Buffer' && Array.isArray(v.data)) return bytesText(v.data);   // a Buffer's toJSON
    }
    return v;
}

/* A value as JSON, the hidden parts hidden, at most VALUE_MAX characters. */
function toJson(v) {
    let s;
    try {
        s = JSON.stringify(v === undefined ? null : v, replacer);
    } catch (e) {
        s = JSON.stringify('(' + (e.message || 'not JSON') + ')');
    }
    if (s === undefined) s = 'null';
    return s.length > VALUE_MAX ? s.slice(0, VALUE_MAX) + '...(' + s.length + ' characters)' : s;
}

/* A value's parts: path -> its JSON, at most LEAVES_MAX of them, DEPTH_MAX deep. */
function flatten(v) {
    const out = new Map();
    (function walk(x, p, depth) {
        if (out.size >= LEAVES_MAX) return;
        if (x && typeof x === 'object') {
            if (isBytes(x)) {
                out.set(p || '.', bytesText(x));
                return;
            }
            if (depth >= DEPTH_MAX) {
                out.set(p || '.', toJson(x));
                return;
            }
            const arr = Array.isArray(x);
            const keys = Object.keys(x);
            if (!keys.length) {
                out.set(p || '.', arr ? '[]' : '{}');
                return;
            }
            for (let i = 0; i < keys.length && out.size < LEAVES_MAX; i++) {
                const k = keys[i];
                const sub = arr ? p + '[' + k + ']' : (p ? p + '.' + k : k);
                if (!arr && HIDDEN_KEY.test(k)) out.set(sub, '"<hidden>"');
                else walk(x[k], sub, depth + 1);
            }
            return;
        }
        out.set(p || '.', x === undefined || x === null ? 'null' : (typeof x === 'string' ? JSON.stringify(x) : String(x)));
    }(v, '', 0));
    return out;
}

/* The paths whose part differs between two flattened values, either way. */
function changedPaths(was, now) {
    const out = [];
    now.forEach((v, k) => { if (was.get(k) !== v) out.push(k); });
    was.forEach((v, k) => { if (!now.has(k)) out.push(k); });
    return out;
}

function short(s) {
    if (s === undefined) return '-';
    return s.length > 40 ? s.slice(0, 40) + '...' : s;
}

class VehicleRecorder {
    /**
     * opts: dir (default SHARE_DIR, or COCKPIT_RECORD_DIR), keepDir (the app's data folder), catalogSource (default
     * CATALOG_SOURCE, or COCKPIT_SOMEIP_CATALOG), log, version (the app's), durationMs, maxBytes, catalogSlice, now.
     */
    constructor(opts) {
        const o = opts || {};
        this.dir = o.dir || process.env.COCKPIT_RECORD_DIR || SHARE_DIR;
        this.keepDir = o.keepDir || '';
        this.catalogSource = o.catalogSource || process.env.COCKPIT_SOMEIP_CATALOG || CATALOG_SOURCE;
        this.log = o.log || null;
        this.appVersion = o.version || '';
        this.durationMs = o.durationMs || DURATION_MS;
        this.maxBytes = o.maxBytes || MAX_BYTES;
        this.catalogSlice = o.catalogSlice || CATALOG_SLICE;
        this.now = typeof o.now === 'function' ? o.now : Date.now;
        this.onChange = null;          // (on): the hub asks for every service while a recording runs
        this.askClusterStatus = null;  // (): asks cluster-render for its status text; its answer goes to clusterStatus
        this.clockOffsetMin = null;    // (): the car's clock, minutes east of UTC, or null
        this.latest = new Map();       // key -> the latest value, kept while nothing records too
        this.active = false;
        this.startedAt = 0;
        this.until = 0;
        this.lines = 0;
        this.bytes = 0;
        this.marks = 0;
        this.held = 0;
        this.result = null;            // the last recording: { at, seconds, lines, marks, reason }, or { at, restored }
        this.error = '';
        this.catalog = null;           // the list of services being read (CatalogReader)
        this._catalogAt = -Infinity;
        this._fields = new Map();
        this._slots = null;
        this._answers = 0;
        this._map = '';
        this._out = [];
        this._seq = 0;
        this._polledAt = 0;
        this._offset = null;
        this._restore();
    }

    _file(name) {
        return path.join(this.dir, name);
    }

    _say(level, msg) {
        if (this.log && typeof this.log[level] === 'function') this.log[level]('recorder: ' + msg);
    }

    _clockOffset() {
        try {
            const v = typeof this.clockOffsetMin === 'function' ? this.clockOffsetMin() : null;
            return typeof v === 'number' && isFinite(v) ? v : null;
        } catch (e) {
            return null;
        }
    }

    /* The app's folder in shared memory, made when it is not there; one that is not a folder of this user's is
     * refused (another process could have put a link there). */
    _ensureDir() {
        try {
            fs.mkdirSync(this.dir, 0o755);
        } catch (e) {
            if (e.code !== 'EEXIST') throw e;
        }
        const st = fs.lstatSync(this.dir);
        if (!st.isDirectory() || (typeof process.getuid === 'function' && st.uid !== process.getuid())) {
            throw new Error(this.dir + ' is not this app\'s folder');
        }
        fs.chmodSync(this.dir, 0o755);   // Save logs reads it as another user
    }

    _copy(from, to) {
        try { fs.unlinkSync(to); } catch (e) { /* none */ }
        fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
        fs.chmodSync(to, 0o644);
    }

    /* After a restart: what the data folder keeps goes back to shared memory for a week after it was written, for
     * Save logs; older, it is deleted, there and in shared memory. One written later than now (a clock set back) is
     * kept. */
    _restore() {
        if (!this.keepDir) return;
        const now = this.now();
        [FILE, CATALOG_FILE].forEach((name) => {
            const kept = path.join(this.keepDir, name);
            let st;
            try { st = fs.statSync(kept); } catch (e) { return; }
            if (now - st.mtime.getTime() > RESTORE_MS) {
                const n = this._remove(name) + (name === FILE ? this._remove(PREV_FILE) : 0);
                this._say('info', 'deleted ' + name + ', a week old (' + n + ' files)');
                return;
            }
            if (name === FILE && !this.result) this.result = { at: st.mtime.getTime(), restored: true };
            try {
                if (fs.existsSync(this._file(name))) return;
                this._ensureDir();
                this._copy(kept, this._file(name));
            } catch (e) {
                this._say('warn', 'cannot put ' + name + ' back: ' + (e.code || e.message));
            }
        });
    }

    /* The shared folder, when it is this app's: a folder of this user's, not a link. */
    _shareIsOurs() {
        try {
            const st = fs.lstatSync(this.dir);
            return st.isDirectory() && !(typeof process.getuid === 'function' && st.uid !== process.getuid());
        } catch (e) {
            return false;
        }
    }

    /* A file of the recorder's, deleted in shared memory and in the data folder: how many there were. */
    _remove(name) {
        const dirs = (this._shareIsOurs() ? [this.dir] : []).concat(this.keepDir ? [this.keepDir] : []);
        let n = 0;
        dirs.forEach((dir) => {
            try {
                fs.unlinkSync(path.join(dir, name));
                n++;
            } catch (e) {
                if (e.code !== 'ENOENT') this._say('warn', 'cannot delete ' + name + ': ' + (e.code || e.message));
            }
        });
        return n;
    }

    /**
     * Deletes the recordings and the list of services, in shared memory and in the data folder (Save logs' archives
     * keep theirs); not while a recording runs. How many files it deleted, or -1 while recording.
     */
    deleteRecorded(nowMs) {
        if (this.active) return -1;
        if (this.catalog) {
            this.catalog._close();
            this.catalog = null;
        }
        const n = [FILE, PREV_FILE, CATALOG_FILE].reduce((sum, name) => sum + this._remove(name), 0);
        this.result = { at: typeof nowMs === 'number' ? nowMs : this.now(), deleted: true, files: n };
        this.error = '';
        this._say('info', 'deleted the recorded data (' + n + ' files)');
        return n;
    }

    _keep(name) {
        if (!this.keepDir) return;
        try {
            this._copy(this._file(name), path.join(this.keepDir, name));
        } catch (e) {
            this._say('warn', 'cannot keep ' + name + ': ' + (e.code || e.message));
        }
    }

    /**
     * The SOME/IP module (kit/signals.js) with every value it hands to the app going past the recorder first:
     * watch()'s handlers, and on() of a proxy that watch() or proxy() made. The app's handlers get every value
     * as before.
     */
    tapSignals(signals) {
        if (!signals || typeof signals !== 'object') return signals;
        const rec = this;
        const names = new WeakMap();   // proxy -> [iface, instance]
        const tapped = Object.assign({}, signals);
        if (typeof signals.watch === 'function') {
            tapped.watch = (iface, inst, handlers, log, opts) => {
                let wrapped = handlers;
                if (handlers && typeof handlers === 'object' && !LEFT_OUT.test(String(iface))) {
                    wrapped = {};
                    Object.keys(handlers).forEach((f) => {
                        const h = handlers[f];
                        const key = keyOf(iface, inst, f);
                        wrapped[f] = function (v) {
                            rec.feed(key, v);
                            return h.call(this === wrapped ? handlers : this, v);
                        };
                    });
                }
                const r = signals.watch(iface, inst, wrapped, log, opts);
                Promise.resolve(r).then((res) => {
                    if (res && res.proxy && typeof res.proxy === 'object') names.set(res.proxy, [iface, inst]);
                }).catch(() => {});
                return r;
            };
        }
        if (typeof signals.proxy === 'function') {
            tapped.proxy = (iface, inst) => Promise.resolve(signals.proxy(iface, inst)).then((p) => {
                if (p && typeof p === 'object') names.set(p, [iface, inst]);
                return p;
            });
        }
        if (typeof signals.on === 'function') {
            tapped.on = (p, name, fn, log) => {
                const id = p && typeof p === 'object' ? names.get(p) : null;
                if (!id || LEFT_OUT.test(String(id[0])) || typeof fn !== 'function') return signals.on(p, name, fn, log);
                const key = keyOf(id[0], id[1], name);
                return signals.on(p, name, function () {
                    rec.feed(key, arguments.length > 1 ? Array.prototype.slice.call(arguments) : arguments[0]);
                    return fn.apply(this, arguments);
                }, log);
            };
        }
        return tapped;
    }

    /* A value of a service's field or event (key: keyOf). Never throws: it runs inside the app's handlers. */
    feed(key, value) {
        try {
            this.latest.set(key, value);
            if (this.active) this._value(key, value, this.now());
        } catch (e) { /* the recording never stops a handler */ }
    }

    _value(key, value, now, why) {
        const json = toJson(value);
        let st = this._fields.get(key);
        if (st && json === st.seen) return;
        const leaves = flatten(value);
        if (!st) {
            st = { seen: json, leaves, changedAt: new Map(), firstAt: now, wroteAt: now, pending: null };
            this._fields.set(key, st);
            this._line(now, key + ' ' + json + (why ? ' (' + why + ')' : ''));
            return;
        }
        const still = [];
        changedPaths(st.leaves, leaves).forEach((p) => {
            const since = st.changedAt.has(p) ? st.changedAt.get(p) : st.firstAt;
            if (now - since >= STILL_MS) still.push(p + ' ' + short(st.leaves.get(p)) + ' > ' + short(leaves.get(p)));
            st.changedAt.set(p, now);
        });
        st.seen = json;
        st.leaves = leaves;
        if (still.length || now - st.wroteAt >= FAST_MS) {
            if (st.pending) this.held++;
            st.pending = null;
            st.wroteAt = now;
            this._line(now, key + ' ' + json + (still.length ? ' | changed after keeping still: ' +
                still.slice(0, PARTS_MAX).join(', ') + (still.length > PARTS_MAX ? ', ...' : '') : ''));
            return;
        }
        if (st.pending) this.held++;
        st.pending = { json, at: now };
    }

    _line(at, text) {
        this._out.push({ at, n: this._seq++, text });
        this.lines++;
    }

    _write(lines) {
        const text = lines.join('\n') + '\n';
        fs.appendFileSync(this._file(FILE), text);
        this.bytes += Buffer.byteLength(text);
    }

    /* The lines older than HOLD_MS (all of them with all), in time order, to the file. */
    _flush(now, all) {
        if (!this._out.length) return;
        const upTo = all ? Infinity : now - HOLD_MS;
        this._out.sort((a, b) => (a.at - b.at) || (a.n - b.n));
        let k = 0;
        while (k < this._out.length && this._out[k].at <= upTo) k++;
        if (!k) return;
        const done = this._out.splice(0, k);
        const off = this._offset;
        this._write(done.map((l) => clockText(l.at, off) + ' +' + ((l.at - this.startedAt) / 1000).toFixed(3) + ' ' + l.text));
    }

    /** Starts a recording of durationMs; false (and error says why) when the file cannot be made. */
    start(nowMs) {
        if (this.active) return true;
        const now = typeof nowMs === 'number' ? nowMs : this.now();
        const file = this._file(FILE);
        this.error = '';
        try {
            this._ensureDir();
            try {
                fs.renameSync(file, this._file(PREV_FILE));
            } catch (e) {
                if (e.code !== 'ENOENT') throw e;
            }
            fs.writeFileSync(file, '', { flag: 'wx', mode: 0o644 });
            fs.chmodSync(file, 0o644);
        } catch (e) {
            this.error = e.code || e.message || String(e);
            this._say('warn', 'cannot record: ' + this.error);
            return false;
        }
        this.active = true;
        this.startedAt = now;
        this.until = now + this.durationMs;
        this.lines = 0;
        this.bytes = 0;
        this.marks = 0;
        this.held = 0;
        this._fields = new Map();
        this._slots = null;
        this._answers = 0;
        this._map = '';
        this._out = [];
        this._polledAt = 0;
        this._offset = this._clockOffset();
        const off = this._offset;
        try {
            this._write([
                '# Vehicle data recorded by the Cockpit widgets app (jeffreylyg_cockpit ' + this.appVersion + ') on ' + dateText(now, off) +
                    ' from ' + clockText(now, off) + ', for ' + Math.round(this.durationMs / 1000) + ' s; times are ' + zoneText(off) + '.',
                '# A line: the time, the seconds since the start, then a service (with its instance when not 1), one of its fields or ' +
                    'events and its value; or "cluster slot" (the slot table cluster-render reports), "cluster" (its events), "map" (the ' +
                    'map tool\'s status), "mark" (added from the menu).',
                '# A value that changes often is written at most every ' + FAST_MS / 1000 + ' s; "changed after keeping still" names the ' +
                    'parts of a value that changed after ' + STILL_MS / 1000 + ' s or more unchanged.',
            ]);
        } catch (e) {
            this.active = false;
            this.error = e.code || e.message || String(e);
            return false;
        }
        this.latest.forEach((v, key) => this._value(key, v, now, 'before the start'));
        if (typeof this.onChange === 'function') {
            try { this.onChange(true); } catch (e) { /* the hub's */ }
        }
        this._startCatalog();
        this._say('info', 'recording for ' + Math.round(this.durationMs / 1000) + ' s into ' + file);
        return true;
    }

    /** Ends the recording (why: reason), writes what is held and keeps a copy in the data folder. */
    stop(reason, nowMs) {
        if (!this.active) return false;
        const now = typeof nowMs === 'number' ? nowMs : this.now();
        this._fields.forEach((st, key) => {
            if (st.pending) {
                this._line(st.pending.at, key + ' ' + st.pending.json);
                st.pending = null;
            }
        });
        this.active = false;
        const seconds = Math.round((now - this.startedAt) / 1000);
        try {
            this._flush(now, true);
            this._write(['# Ended after ' + seconds + ' s: ' + reason + '. ' + this.lines + ' lines, ' + this.marks + ' marks; ' +
                this.held + ' values of fields that change often were not written; cluster-render sent its slot table ' +
                this._answers + ' times.']);
        } catch (e) {
            this.error = e.code || e.message || String(e);
        }
        this.result = { at: now, seconds, lines: this.lines, marks: this.marks, reason };
        this._keep(FILE);
        // the list of services kept again with it, so that it goes back and is deleted with this recording
        if (fs.existsSync(this._file(CATALOG_FILE))) this._keep(CATALOG_FILE);
        if (typeof this.onChange === 'function') {
            try { this.onChange(false); } catch (e) { /* the hub's */ }
        }
        this._say('info', 'recording ended (' + reason + '): ' + this.lines + ' lines');
        return true;
    }

    /** A mark from the menu; its number (0 while nothing records). */
    mark(nowMs) {
        if (!this.active) return 0;
        this.marks++;
        this._line(typeof nowMs === 'number' ? nowMs : this.now(), 'mark ' + this.marks);
        return this.marks;
    }

    /** A line of another source (cluster-render's events), while a recording runs. */
    note(text, nowMs) {
        if (!this.active) return;
        this._line(typeof nowMs === 'number' ? nowMs : this.now(), String(text));
    }

    /** cluster-render's status text: each slot of its table whose content changed since the last one. */
    clusterStatus(text, nowMs) {
        if (!this.active || typeof text !== 'string') return;
        const now = typeof nowMs === 'number' ? nowMs : this.now();
        this._answers++;
        const rows = Object.create(null);
        text.split('\n').forEach((l) => {
            const m = /^slot (0x[0-9a-fA-F]+) (.+)$/.exec(l.trim());
            if (m) rows[m[1].toLowerCase()] = m[2];
        });
        const was = this._slots;
        if (!was && !Object.keys(rows).length) {
            this._line(now, 'cluster slot table not reported (cluster-render: ' + short(text.split('\n')[0]) + ')');
        }
        Object.keys(rows).sort().forEach((s) => {
            if (!was || was[s] !== rows[s]) this._line(now, 'cluster slot ' + s + ' ' + rows[s]);
        });
        if (was) {
            Object.keys(was).sort().forEach((s) => {
                if (!(s in rows)) this._line(now, 'cluster slot ' + s + ' no longer reported');
            });
        }
        this._slots = rows;
    }

    /**
     * Every quarter second or so: ends the recording when its time is up, writes the values held, the map tool's
     * status when it changed (info.map), asks cluster-render for its slot table every POLL_MS, and reads the next
     * slice of the catalog.
     */
    tick(nowMs, info) {
        const now = typeof nowMs === 'number' ? nowMs : this.now();
        if (this.catalog && Math.abs(now - this._catalogAt) >= CATALOG_EVERY_MS) {
            this._catalogAt = now;
            this._catalogStep();
        }
        if (!this.active) return;
        if (now >= this.until) {
            this.stop('its ' + Math.round(this.durationMs / 60000) + ' minutes are up', now);
            return;
        }
        this._fields.forEach((st, key) => {
            if (st.pending && now - st.wroteAt >= FAST_MS) {
                this._line(st.pending.at, key + ' ' + st.pending.json);
                st.wroteAt = now;
                st.pending = null;
            }
        });
        if (info && typeof info.map === 'string' && info.map !== this._map) {
            this._map = info.map;
            this._line(now, 'map ' + info.map);
        }
        if (typeof this.askClusterStatus === 'function' && now - this._polledAt >= POLL_MS) {
            this._polledAt = now;
            try { this.askClusterStatus(); } catch (e) { /* no renderer */ }
        }
        try {
            this._flush(now, false);
        } catch (e) {
            this.error = e.code || e.message || String(e);
            this.stop('the file could not be written (' + this.error + ')', now);
            return;
        }
        if (this.bytes >= this.maxBytes) {
            this.stop('the file reached ' + (this.maxBytes >= 1048576 ? Math.round(this.maxBytes / 1048576) + ' MB' : this.maxBytes + ' bytes'), now);
        }
    }

    /** For the menu: whether it records, for how long, what it wrote; the last recording. */
    status(nowMs) {
        const now = typeof nowMs === 'number' ? nowMs : this.now();
        return {
            active: this.active,
            elapsedMs: this.active ? Math.max(0, now - this.startedAt) : 0,
            durationMs: this.durationMs,
            lines: this.lines,
            marks: this.marks,
            result: this.result,
            error: this.error,
            offsetMin: this.active ? this._offset : this._clockOffset(),
        };
    }

    /* The list of services, once for each catalog (its size and time in the list's first line). */
    _startCatalog() {
        if (this.catalog) return;
        let st;
        try { st = fs.statSync(this.catalogSource); } catch (e) { return; }
        const stamp = st.size + ' bytes, ' + st.mtime.toISOString();
        try {
            const head = Buffer.alloc(512);
            const fd = fs.openSync(this._file(CATALOG_FILE), 'r');
            try { fs.readSync(fd, head, 0, head.length, 0); } finally { fs.closeSync(fd); }
            if (head.toString('utf8').indexOf('(' + stamp + ')') >= 0) return;
        } catch (e) { /* none yet */ }
        this.catalog = new CatalogReader(this.catalogSource, stamp);
    }

    _catalogStep() {
        const job = this.catalog;
        let done;
        try {
            done = job.step(this.catalogSlice);
        } catch (e) {
            job.fail(e);
            done = true;
        }
        if (!done) return;
        this.catalog = null;
        try {
            this._ensureDir();
            const target = this._file(CATALOG_FILE);
            try { fs.unlinkSync(target); } catch (e) { /* none */ }
            fs.writeFileSync(target, job.text(), { flag: 'wx', mode: 0o644 });
            fs.chmodSync(target, 0o644);
            this._keep(CATALOG_FILE);
            this._say('info', 'listed ' + job.parser.count + ' SOME/IP services' + (job.error ? ' (' + job.error + ')' : ''));
        } catch (e) {
            this._say('warn', 'cannot write the list of services: ' + (e.code || e.message));
        }
    }
}

/**
 * A JSON reader fed text a piece at a time, which keeps of BMW's SOME/IP catalog only what the list needs: under
 * "interfaces", each interface's fields (with a getter, notifier or setter of a non-zero id: r, s, w), events and
 * methods, whether those are objects by name or arrays of objects with a "name"; under "instanceIDs", each
 * interface's instance names. Text before the first "{" is skipped.
 */
class CatalogParser {
    constructor() {
        this.stack = [];          // { arr, key, idx, wantKey }
        this.mode = 0;            // 0 between tokens, 1 in a string, 2 in a number or literal
        this.sbuf = '';
        this.esc = false;
        this.uleft = 0;
        this.ubuf = '';
        this.abuf = '';
        this.started = false;
        this.done = false;
        this.error = '';
        this.cur = null;          // the member being read: { iface, kind, name, flags }
        this.ifaces = Object.create(null);
        this.insts = Object.create(null);
        this.count = 0;
    }

    write(text) {
        const n = text.length;
        let i = 0;
        while (i < n && !this.done && !this.error) {
            if (this.mode === 1) {
                if (this.uleft > 0) {
                    this.ubuf += text[i++];
                    if (--this.uleft === 0) this.sbuf += String.fromCharCode(parseInt(this.ubuf, 16) || 0);
                    continue;
                }
                if (this.esc) {
                    const e = text[i++];
                    this.esc = false;
                    if (e === 'u') {
                        this.uleft = 4;
                        this.ubuf = '';
                    } else {
                        this.sbuf += e === 'n' ? '\n' : e === 't' ? '\t' : e === 'r' ? '\r' : e === 'b' ? '\b' : e === 'f' ? '\f' : e;
                    }
                    continue;
                }
                const q = text.indexOf('"', i);
                const b = text.indexOf('\\', i);
                if (b >= 0 && (q < 0 || b < q)) {
                    this.sbuf += text.slice(i, b);
                    this.esc = true;
                    i = b + 1;
                } else if (q >= 0) {
                    this.sbuf += text.slice(i, q);
                    i = q + 1;
                    this.mode = 0;
                    this._string(this.sbuf);
                    this.sbuf = '';
                } else {
                    this.sbuf += text.slice(i);
                    i = n;
                }
                continue;
            }
            const c = text.charCodeAt(i);
            if (this.mode === 2) {
                if (c === 0x2c || c === 0x7d || c === 0x5d || c === 0x3a || c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09) {
                    this.mode = 0;
                    this._atom(this.abuf);
                    this.abuf = '';
                } else {
                    this.abuf += text[i++];
                }
                continue;
            }
            if (!this.started) {
                if (c === 0x7b) this.started = true;
                else i++;
                continue;
            }
            switch (c) {
            case 0x20: case 0x0a: case 0x0d: case 0x09: case 0x3a:
                i++;
                break;
            case 0x7b:
                this._open(false);
                i++;
                break;
            case 0x5b:
                this._open(true);
                i++;
                break;
            case 0x7d: case 0x5d:
                this._close();
                i++;
                break;
            case 0x2c: {
                const top = this.stack[this.stack.length - 1];
                if (top && !top.arr) top.wantKey = true;
                i++;
                break;
            }
            case 0x22:
                this.mode = 1;
                this.sbuf = '';
                i++;
                break;
            default:
                if ((c >= 0x30 && c <= 0x39) || c === 0x2d || c === 0x74 || c === 0x66 || c === 0x6e) {
                    this.mode = 2;
                    this.abuf = '';
                } else {
                    this.error = 'unexpected "' + text[i] + '"';
                }
            }
        }
    }

    /** The text has all come: a number or literal at its very end is taken; an object left open is an error. */
    end() {
        if (this.mode === 2) {
            this.mode = 0;
            this._atom(this.abuf);
        }
        if (!this.done && !this.error) this.error = this.started ? 'the text ended before its last "}"' : 'no JSON object in it';
    }

    _open(arr) {
        this._valueStart(true);
        this.stack.push({ arr, key: null, idx: -1, wantKey: !arr });
    }

    _close() {
        const s = this.stack;
        if (!s.length) {
            this.error = 'a "}" too many';
            return;
        }
        if (s.length === 5 && this.cur) {
            this._member(this.cur);
            this.cur = null;
        }
        s.pop();
        if (!s.length) this.done = true;
    }

    _string(str) {
        const top = this.stack[this.stack.length - 1];
        if (top && !top.arr && top.wantKey) {
            top.key = str;
            top.wantKey = false;
            return;
        }
        this._valueStart(false, str);
    }

    _atom(a) {
        let v;
        if (a === 'true') v = true;
        else if (a === 'false') v = false;
        else if (a === 'null') v = null;
        else {
            v = Number(a);
            if (!a || !isFinite(v)) {
                this.error = 'not a value: ' + a.slice(0, 20);
                return;
            }
        }
        this._valueStart(false, v);
    }

    /* A value begins (a container, or the primitive v) at the depth the stack has: the stack's frames are the root
     * object, "interfaces" or "instanceIDs", an interface, its kind of member, a member, an accessor. */
    _valueStart(container, v) {
        const s = this.stack;
        const d = s.length;
        const top = s[d - 1];
        if (top && top.arr) top.idx++;
        if (d < 2) return;
        const section = s[0].key;
        if (section === 'interfaces') {
            if (d === 2) {
                if (container) this._iface(s[1].key);
            } else if (d === 4) {
                const kind = KINDS[s[2].key];
                if (!kind) return;
                const rec = { iface: s[1].key, kind, name: s[3].arr ? null : s[3].key, flags: '' };
                if (container) this.cur = rec;
                else this._member(rec);
            } else if (d === 5 && this.cur && !container) {
                const k = s[4].key;
                if (k === 'name' && typeof v === 'string' && !this.cur.name) this.cur.name = v;
                else if (ACCESS[k] && v && v !== 0) this.cur.flags += ACCESS[k];
            } else if (d === 6 && this.cur && !container && s[5].key === 'id' && ACCESS[s[4].key] && typeof v === 'number' && v !== 0) {
                this.cur.flags += ACCESS[s[4].key];
            }
        } else if (section === 'instanceIDs' && d === 3 && s[1].key !== null) {
            // an instance by name ({ "1": ... }), or a list of names
            const name = s[2].arr ? (typeof v === 'string' ? v : null) : s[2].key;
            if (name === null) return;
            const list = this.insts[s[1].key] || (this.insts[s[1].key] = []);
            if (list.indexOf(name) < 0) list.push(name);
        }
    }

    _iface(name) {
        if (name === null || this.ifaces[name]) return this.ifaces[name];
        this.count++;
        return (this.ifaces[name] = { f: Object.create(null), e: [], m: [] });
    }

    _member(rec) {
        if (rec.name === null || rec.name === undefined || rec.iface === null) return;
        const it = this._iface(rec.iface);
        if (rec.kind === 'f') it.f[rec.name] = (it.f[rec.name] || '') + rec.flags;
        else if (it[rec.kind].indexOf(rec.name) < 0) it[rec.kind].push(rec.name);
    }

    /** The list: a header, then a line a service (sorted), at most CATALOG_MAX bytes. */
    text(source, stamp, error) {
        const flags = (f) => ['r', 's', 'w'].filter((c) => f.indexOf(c) >= 0).join('') || '-';
        const names = Object.keys(this.ifaces).concat(Object.keys(this.insts).filter((n) => !this.ifaces[n])).sort();
        const lines = [
            '# The head unit\'s SOME/IP services, from ' + source + ' (' + stamp + '): ' + this.count + ' services.',
            '# A line: a service, [its instances], then its fields (r: can be read, s: sends each change, w: can be ' +
                'written), events and methods.',
        ];
        if (error) lines.push('# Read up to where it stopped: ' + error);
        let bytes = 0;
        for (let i = 0; i < names.length; i++) {
            const it = this.ifaces[names[i]] || { f: {}, e: [], m: [] };
            const parts = [names[i] + ' [' + (this.insts[names[i]] || []).join(', ') + ']'];
            const fields = Object.keys(it.f).sort().map((k) => k + '(' + flags(it.f[k]) + ')');
            if (fields.length) parts.push('fields: ' + fields.join(' '));
            if (it.e.length) parts.push('events: ' + it.e.slice().sort().join(' '));
            if (it.m.length) parts.push('methods: ' + it.m.slice().sort().join(' '));
            const line = parts.join(' | ');
            bytes += Buffer.byteLength(line) + 1;
            if (bytes > CATALOG_MAX) {
                lines.push('# ... the rest left out: the list is at most ' + CATALOG_MAX + ' bytes');
                break;
            }
            lines.push(line);
        }
        return lines.join('\n') + '\n';
    }
}

/* The catalog read a slice at a time (step), so the app's other work goes on meanwhile. */
class CatalogReader {
    constructor(source, stamp) {
        this.source = source;
        this.stamp = stamp;
        this.fd = null;
        this.pos = 0;
        this.decoder = new StringDecoder('utf8');
        this.parser = new CatalogParser();
        this.error = '';
    }

    /** Reads and parses the next bytes; true when the list is complete (or cannot be). */
    step(bytes) {
        if (this.fd === null) this.fd = fs.openSync(this.source, 'r');
        const buf = Buffer.alloc(bytes);
        const n = fs.readSync(this.fd, buf, 0, bytes, this.pos);
        if (n <= 0) {
            this.parser.write(this.decoder.end());
            this.parser.end();
            this.error = this.parser.error;
            this._close();
            return true;
        }
        this.pos += n;
        this.parser.write(this.decoder.write(buf.slice(0, n)));
        if (this.parser.done || this.parser.error) {
            this.error = this.parser.error ? this.parser.error + ' at byte ' + this.pos : '';
            this._close();
            return true;
        }
        return false;
    }

    fail(e) {
        this.error = e.code || e.message || String(e);
        this._close();
    }

    _close() {
        if (this.fd === null) return;
        try { fs.closeSync(this.fd); } catch (e) { /* closed */ }
        this.fd = null;
    }

    text() {
        return this.parser.text(this.source, this.stamp, this.error);
    }
}

/** The list of services of a whole catalog text (tests, and a catalog copied off the car). */
function catalogText(text, source, stamp) {
    const p = new CatalogParser();
    p.write(String(text));
    p.end();
    return p.text(source || CATALOG_SOURCE, stamp || String(Buffer.byteLength(String(text))) + ' bytes', p.error);
}

module.exports = {
    VehicleRecorder, CatalogParser, CatalogReader, catalogText, keyOf, localTime, toJson, flatten, RECORDING_SERVICES,
    SHARE_DIR, FILE, PREV_FILE, CATALOG_FILE, CATALOG_SOURCE, DURATION_MS, MAX_BYTES, FAST_MS, STILL_MS, POLL_MS, HOLD_MS, LEFT_OUT,
};
