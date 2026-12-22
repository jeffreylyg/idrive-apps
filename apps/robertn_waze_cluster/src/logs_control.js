// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Robert Nisipeanu
/**
 * logs_control - the Logs page's client of waze-on-cluster's logs socket
 * (LOGS_PATH, group tm_oap_app). Connecting starts the logs service, which
 * serves the saved archives to a phone on the car's hotspot while the app
 * stays connected and for 15 minutes after a save; the app holds the
 * connection while the Logs page is visible.
 *
 *   app  -> logs  {"cmd":"save"}, {"cmd":"state"} (the state again, the archives read anew)
 *   logs -> app   {"ev":"state","url":"http://<address>:8475/<token>/"|null,"saving",
 *                  "error":null|"no-space"|"too-large"|"failed","saved","archives":[{"name","size","mtime"}]}
 *
 * Delete logs: patchd deletes the logs the tools keep on the flash (Save
 * logs' archives, the journal windows, the render's and cluster-render's
 * logs: its logs-delete), asked through the app's patch connection
 * (options.patch, a WazeClusterControl, which passes the answer on as
 * 'logs-delete'). A press arms the row for ASK_MS; a second one within
 * that deletes. The result shows for SHOWN_MS; no answer within TIMEOUT_MS,
 * or patchd gone meanwhile, is a failure. Not while a save runs.
 */
'use strict';

const EventEmitter = require('events');
const { LineSocket } = require('./waze_cluster_control.js');
const { t } = require('./i18n.js');

const LOGS_PATH = '/dev/shm/waze-on-cluster/logs.sock';
const ROWS = 5;
const ASK_MS = 5000;
const SHOWN_MS = 5000;
const TIMEOUT_MS = 15000;
/* A failed save, by the service's error (English keys of src/i18n.js). */
const ERRORS = { 'no-space': 'Not enough space', 'too-large': 'Too large to save', failed: 'Save failed' };

function size(bytes) {
    return bytes >= 1048576 ? t('{0} MB', (bytes / 1048576).toFixed(1)) : t('{0} KB', Math.max(1, Math.round(bytes / 1024)));
}

class LogsControl extends EventEmitter {
    /* options: path, retryMs, log, patch (Delete logs), askMs, shownMs,
     * timeoutMs (tests). Emits 'change'. */
    constructor(options) {
        const o = options || {};
        super();
        this.state = null;
        this.patch = o.patch || null;
        this._log = o.log || null;
        this._ms = { ask: o.askMs || ASK_MS, shown: o.shownMs || SHOWN_MS, timeout: o.timeoutMs || TIMEOUT_MS };
        this._askUntil = 0;
        this._deleting = false;
        this._result = null;   /* { ok, until } */
        this._timers = {};
        this._patchUp = null;
        if (this.patch) {
            this.patch.on('logs-delete', (msg) => this._deleted(msg));
            this.patch.on('change', () => {
                const up = this.patch.connectedPatch();
                if (up === this._patchUp) {
                    return;
                }
                this._patchUp = up;
                if (!up) {
                    this._deleted({ ok: false, reason: 'patchd gone' });
                }
                this.emit('change');
            });
        }
        this.socket = new LineSocket({
            path: o.path || LOGS_PATH,
            retryMs: o.retryMs,
            log: o.log,
            onMessage: (msg) => {
                if (msg.ev === 'state') {
                    this.state = msg;
                    this.emit('change');
                }
            }
        });
        this.socket.on('connect', () => this.emit('change'));
        this.socket.on('close', () => {
            this.state = null;
            this.emit('change');
        });
    }

    open() {
        this.socket.open();
        this.emit('change');
    }

    close() {
        this.socket.close();
        this.state = null;
        this._askUntil = 0;
        this.emit('change');
    }

    /* The state again from the service, the archives read anew. */
    refresh() {
        if (this.state) {
            this.socket.send({ cmd: 'state' });
        }
    }

    save() {
        if (this.canSave()) {
            this.socket.send({ cmd: 'save' });
        }
    }

    canSave() {
        return !!(this.state && !this.state.saving);
    }

    url() {
        return (this.state && this.state.url) || null;
    }

    statusText() {
        return t('Saved logs: {0}', this._saved());
    }

    _saved() {
        const s = this.state;
        if (!s) {
            return this.socket.link === 'absent' ? t('Unavailable') : t('Connecting…');
        }
        if (s.saving) {
            return t('Saving…');
        }
        if (s.error) {
            return t(ERRORS[s.error] || ERRORS.failed);
        }
        return s.archives && s.archives.length ? String(s.archives.length) : t('None');
    }

    urlText() {
        return t('Address: {0}', this.state ? this.url() || t('Wi-Fi hotspot off') : '—');
    }

    /* ---- Delete logs ---- */
    canDelete() {
        return !!(this.patch && this.patch.connectedPatch() && !this._deleting && !(this.state && this.state.saving));
    }

    /* The row's press: the first arms it for ASK_MS, a second within that
     * asks patchd to delete. */
    askDelete(now) {
        const at = now === undefined ? Date.now() : now;
        if (!this.canDelete()) {
            return;
        }
        if (at < this._askUntil) {
            this._askUntil = 0;
            if (!this.patch.deleteLogs()) {
                return;
            }
            this._deleting = true;
            this._result = null;
            this._timer('deleting', this._ms.timeout, () => this._deleted({ ok: false, reason: 'no answer' }));
        } else {
            this._askUntil = at + this._ms.ask;
            this._timer('ask', this._ms.ask, () => this.emit('change'));
        }
        this.emit('change');
    }

    deleteText(now) {
        const at = now === undefined ? Date.now() : now;
        if (this._deleting) {
            return t('Deleting…');
        }
        if (this._result && at < this._result.until) {
            return this._result.ok ? t('Logs deleted') : t('Delete failed');
        }
        return at < this._askUntil ? t('Press again to delete') : t('Delete logs');
    }

    _deleted(msg) {
        if (!this._deleting) {
            return;
        }
        this._deleting = false;
        clearTimeout(this._timers.deleting);
        this._result = { ok: !!msg.ok, until: Date.now() + this._ms.shown };
        if (this._log) {
            this._log.info(msg.ok ? `logs deleted: ${msg.files} files, ${Math.ceil((msg.bytes || 0) / 1024)} KB`
                : `logs not all deleted: ${(msg.failed || [msg.reason || 'refused']).join('; ')}`);
        }
        this._timer('shown', this._ms.shown, () => this.emit('change'));
        this.refresh();
        this.emit('change');
    }

    _timer(name, ms, fn) {
        clearTimeout(this._timers[name]);
        this._timers[name] = setTimeout(fn, ms);
    }

    /* ROWS rows: the archives, newest first, then empty ones. */
    rows() {
        const list = (this.state && this.state.archives) || [];
        return Array.from({ length: ROWS }, (_, i) => {
            if (!list[i]) {
                return '';
            }
            // The archive's UTC timestamp and size fit together on one line.
            const label = list[i].name.replace(/^woc-logs-(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z\.tar\.gz$/, '$1-$2-$3 $4:$5:$6 UTC');
            return `${label} · ${size(list[i].size)}`;
        });
    }
}

module.exports = { LogsControl, LOGS_PATH, ROWS, ERRORS, ASK_MS, SHOWN_MS, TIMEOUT_MS };
