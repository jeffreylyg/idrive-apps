// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Jeffrey Lee
'use strict';
/* logs_delete.js — deletes the logs the tools keep on the unit's flash, for
 * the Maps on cluster app's Logs page (patchd's "logs-delete": patchd runs
 * as root, and each folder has an owner of its own):
 *
 *   SAVED       Save logs' archives, woc-logs-<UTC>.tar.gz (logs.js)
 *   KEPT        the journal keeper's windows, journal-<UTC>-<why>.log
 *               (woc-journal, journal_keep.js)
 *   LOG_FILES   the render's log and cluster-render's, each with its .1
 *
 * Only files of those names, and only regular files: a link is never
 * followed and never deleted, and a folder that is a link is left as it is,
 * so nothing outside the folders goes. A save's partial file and the
 * keeper's temporary one are left: each becomes a whole file later, or its
 * writer removes it. The logs in RAM (the journal keeper's ring and samples,
 * the DLT capture) are not touched: a head-unit restart clears them.
 *
 *   require('./logs_delete.js').run()
 *     -> { files, bytes, failed: ['<path>: <why>', ...] }
 *
 * Node 8 on the unit. No dependencies. */
var fs = require('fs');
var path = require('path');

var env = process.env;
var SAVED = env.WOC_LOGS_DIR || '/var/opt/waze-on-cluster/saved';
var KEPT = env.WOC_JOURNAL_KEPT || '/var/opt/waze-on-cluster/journal';
var LOG_FILES = [env.WOC_LOG_FILE || '/var/opt/waze-on-cluster/log/waze-on-cluster.log',
                 env.WOC_CR_LOG_FILE || '/var/opt/cluster-render/log/cluster-render.log'];
/* logs.js NAME; keeper.rs kept_name */
var ARCHIVE = /^woc-logs-\d{8}T\d{6}Z\.tar\.gz$/;
var KEPT_NAME = /^journal-[0-9]{8}T[0-9]{6}Z-[A-Za-z0-9_-]+\.log$/;

/* The folder at dir, not a link: true; none: false; else throws. */
function realDir(dir) {
    var st;
    try { st = fs.lstatSync(dir); } catch (e) {
        if (e.code === 'ENOENT') return false;
        throw e;
    }
    if (!st.isDirectory()) throw new Error('not a folder');
    return true;
}

/* Deletes file when it is a regular file; adds to out. */
function remove(file, out) {
    var st;
    try { st = fs.lstatSync(file); } catch (e) {
        if (e.code !== 'ENOENT') out.failed.push(file + ': ' + (e.code || e.message));
        return;
    }
    if (!st.isFile()) return;
    try {
        fs.unlinkSync(file);
        out.files++;
        out.bytes += st.size;
    } catch (e) {
        if (e.code !== 'ENOENT') out.failed.push(file + ': ' + (e.code || e.message));
    }
}

/* The files of dir whose names match re. */
function removeIn(dir, re, out) {
    var names;
    try {
        if (!realDir(dir)) return;
        names = fs.readdirSync(dir);
    } catch (e) {
        out.failed.push(dir + ': ' + (e.code || e.message));
        return;
    }
    names.filter(function (n) { return re.test(n); }).sort().forEach(function (n) { remove(path.join(dir, n), out); });
}

function run() {
    var out = { files: 0, bytes: 0, failed: [] };
    removeIn(SAVED, ARCHIVE, out);
    removeIn(KEPT, KEPT_NAME, out);
    LOG_FILES.forEach(function (file) {
        var dir = path.dirname(file);
        try {
            if (!realDir(dir)) return;
        } catch (e) {
            out.failed.push(dir + ': ' + (e.code || e.message));
            return;
        }
        remove(file, out);
        remove(file + '.1', out);
    });
    return out;
}

module.exports = { run: run, SAVED: SAVED, KEPT: KEPT, LOG_FILES: LOG_FILES, ARCHIVE: ARCHIVE, KEPT_NAME: KEPT_NAME };
