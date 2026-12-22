#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Jeffrey Lee
/* logs_delete.js and patchd's "logs-delete", over folders of a test's own:
 * Save logs' archives, the journal keeper's windows and both tools' logs
 * (each with its .1) deleted; the files' count and bytes in the result;
 * other names, a save's partial file, the keeper's temporary one and the
 * rest of each folder left; a link never followed nor deleted, a folder
 * that is a link left as it is; a folder that is missing is nothing to
 * delete; one that cannot be read is a failure named in the result. patchd
 * answers the app's request with logs-delete-reply and logs what went. */
'use strict';
var assert = require('assert');
var fs = require('fs');
var net = require('net');
var path = require('path');
var cp = require('child_process');
var tmp = require('./tmp.js');

var fails = 0;
function ok(name, cond, detail) {
    process.stdout.write((cond ? 'ok   ' : 'FAIL ') + name + (cond || detail === undefined ? '' : '  — ' + detail) + '\n');
    if (!cond) fails++;
}
function sleep(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }

var dir = tmp.dir();
var SAVED = path.join(dir, 'saved'), KEPT = path.join(dir, 'journal'), LOG = path.join(dir, 'log', 'waze-on-cluster.log'),
    CR_LOG = path.join(dir, 'cr-log', 'cluster-render.log'), OUTSIDE = path.join(dir, 'outside');
Object.assign(process.env, { WOC_LOGS_DIR: SAVED, WOC_JOURNAL_KEPT: KEPT, WOC_LOG_FILE: LOG, WOC_CR_LOG_FILE: CR_LOG });
var del = require('../logs_delete.js');
assert.strictEqual(del.SAVED, SAVED);

function write(f, bytes) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.alloc(bytes, 120)); }
function exists(f) { try { fs.lstatSync(f); return true; } catch (e) { return false; } }

/* The folders as the unit has them, with what must stay beside what goes. */
function lay() {
    [SAVED, KEPT, path.dirname(LOG), path.dirname(CR_LOG), OUTSIDE].forEach(function (d) { cp.execFileSync('rm', ['-rf', d]); });
    write(path.join(SAVED, 'woc-logs-20261218T081500Z.tar.gz'), 1000);
    write(path.join(SAVED, 'woc-logs-20261219T091500Z.tar.gz'), 2000);
    write(path.join(SAVED, '.woc-logs-20261220T101500Z.tar.gz.part'), 300);
    write(path.join(SAVED, 'notes.txt'), 10);
    write(path.join(KEPT, 'journal-20261218T081500Z-failure.log'), 400);
    write(path.join(KEPT, 'journal-20261219T091500Z-shutdown.log'), 500);
    write(path.join(KEPT, '.journal-20261220T101500Z-stop.4242.tmp'), 50);
    write(LOG, 700);
    write(LOG + '.1', 800);
    write(LOG + '.2', 5);
    write(CR_LOG, 900);
    write(CR_LOG + '.1', 600);
    write(path.join(OUTSIDE, 'woc-logs-20261201T000000Z.tar.gz'), 77);
    write(path.join(OUTSIDE, 'kept.log'), 33);
}

/* ---- the module ---- */
lay();
var r = del.run();
ok('archives, kept windows and both logs with their .1 deleted, counted with their bytes',
    r.files === 8 && r.bytes === 1000 + 2000 + 400 + 500 + 700 + 800 + 900 + 600 && r.failed.length === 0, JSON.stringify(r));
ok('nothing of them left',
    !fs.readdirSync(SAVED).some(function (n) { return del.ARCHIVE.test(n); }) &&
    !fs.readdirSync(KEPT).some(function (n) { return del.KEPT_NAME.test(n); }) &&
    !exists(LOG) && !exists(LOG + '.1') && !exists(CR_LOG) && !exists(CR_LOG + '.1'));
ok('a save\'s partial file, the keeper\'s temporary one, other names and the folders kept',
    exists(path.join(SAVED, '.woc-logs-20261220T101500Z.tar.gz.part')) && exists(path.join(SAVED, 'notes.txt')) &&
    exists(path.join(KEPT, '.journal-20261220T101500Z-stop.4242.tmp')) && exists(LOG + '.2') &&
    fs.statSync(SAVED).isDirectory() && fs.statSync(KEPT).isDirectory() && fs.statSync(path.dirname(LOG)).isDirectory());
r = del.run();
ok('again: nothing to delete, no failure', r.files === 0 && r.bytes === 0 && r.failed.length === 0, JSON.stringify(r));

/* links: a file named as an archive that links out, and a folder that is a link */
lay();
fs.symlinkSync(path.join(OUTSIDE, 'kept.log'), path.join(SAVED, 'woc-logs-20261221T000000Z.tar.gz'));
cp.execFileSync('rm', ['-rf', KEPT]);
fs.symlinkSync(OUTSIDE, KEPT);
fs.renameSync(path.join(OUTSIDE, 'woc-logs-20261201T000000Z.tar.gz'), path.join(OUTSIDE, 'journal-20261201T000000Z-failure.log'));
r = del.run();
ok('a link named as an archive is neither followed nor deleted; its target kept',
    fs.lstatSync(path.join(SAVED, 'woc-logs-20261221T000000Z.tar.gz')).isSymbolicLink() && exists(path.join(OUTSIDE, 'kept.log')));
ok('a folder that is a link: nothing in its target deleted, named in the result',
    exists(path.join(OUTSIDE, 'journal-20261201T000000Z-failure.log')) && r.failed.length === 1 &&
    r.failed[0] === KEPT + ': not a folder', JSON.stringify(r.failed));
ok('the others still deleted', r.files === 6 && !exists(LOG) && !exists(CR_LOG), JSON.stringify(r));

/* missing folders: nothing to delete, no failure; a folder that cannot be read: a failure */
cp.execFileSync('rm', ['-rf', SAVED, KEPT, path.dirname(LOG), path.dirname(CR_LOG)]);
r = del.run();
ok('missing folders: nothing to delete, no failure', r.files === 0 && r.failed.length === 0, JSON.stringify(r));
if (process.getuid && process.getuid() !== 0) {
    lay();
    fs.chmodSync(SAVED, 0o000);
    r = del.run();
    fs.chmodSync(SAVED, 0o755);
    ok('a folder that cannot be read: named in the result, the others deleted',
        r.failed.length === 1 && r.failed[0].indexOf(SAVED + ': ') === 0 && r.files === 6, JSON.stringify(r));
}

/* ---- patchd ---- */
(async function () {
    lay();
    var PATCHD = path.join(__dirname, '..', 'patchd.js'), SOCK = path.join(dir, 'sock', 'patch.sock');
    var ENV = Object.assign({}, process.env, {
        WOC_PATCH_SOCK: SOCK, WOC_PATCH_GROUP: '', WOC_STATE_DIR: path.join(dir, 'state'),
        WOC_CARPLAY: path.join(dir, 'no-carplay'), WOC_AAPD: path.join(dir, 'no-aapd'), WOC_AAPD_CONF: path.join(dir, 'no-aapd.conf'),
        WOC_COMPONENT_JSON: path.join(dir, 'no-component.json'), WOC_PRELOAD_DIR: path.join(dir, 'preload'),
        WOC_RECMGR_CONF: path.join(dir, 'no-recmgr'), WOC_RECMGR_AT_BOOT: path.join(dir, 'no-recmgr-at-boot.json'),
        WOC_PROC_STAT: path.join(dir, 'no-stat'), WOC_BOOT_ID: path.join(dir, 'no-boot-id'), WOC_MOUNT: path.join(dir, 'no-mount'),
        WOC_PROC_MOUNTS: path.join(dir, 'no-mounts'), WOC_CAPTURE_SOCK: path.join(dir, 'no-capture.sock'),
        WOC_DLT_RECEIVE: path.join(dir, 'no-dlt-receive'), WOC_DLT_RETRY_MS: '600000', WOC_REMOUNT_LOCK: path.join(dir, 'remount.lock'),
        WOC_REPORT_AFTER_MS: '600000',
    });
    fs.mkdirSync(ENV.WOC_STATE_DIR, { recursive: true });
    var out = '', c = cp.spawn(process.execPath, [PATCHD], { env: ENV, stdio: ['ignore', 'pipe', 'pipe'] });
    c.stdout.on('data', function (d) { out += d; });
    c.stderr.on('data', function (d) { out += d; });
    for (var t = 0; t < 10000 && out.indexOf('patchd listening') < 0; t += 50) await sleep(50);
    ok('patchd listening', out.indexOf('patchd listening') >= 0, out.slice(-400));
    var reply = await new Promise(function (resolve, reject) {
        var sk = net.connect(SOCK), buf = '';
        sk.setEncoding('utf8');
        sk.on('connect', function () { sk.write('{"cmd":"logs-delete"}\n'); });
        sk.on('data', function (d) {
            buf += d;
            buf.split('\n').forEach(function (l) {
                try { var m = JSON.parse(l); if (m.ev === 'logs-delete-reply') { sk.end(); resolve(m); } } catch (e) { /* a part line */ }
            });
        });
        sk.on('error', reject);
        setTimeout(function () { reject(new Error('no logs-delete-reply')); }, 20000);
    });
    ok('patchd: logs-delete answered ok, with the files and bytes deleted',
        reply.ok === true && reply.files === 8 && reply.bytes === 6900 && !('failed' in reply), JSON.stringify(reply));
    ok('patchd: the files are gone, the rest kept',
        !exists(path.join(SAVED, 'woc-logs-20261218T081500Z.tar.gz')) && !exists(LOG) && !exists(CR_LOG + '.1') &&
        exists(path.join(SAVED, 'notes.txt')) && exists(path.join(OUTSIDE, 'kept.log')));
    for (t = 0; t < 2000 && !/logs deleted on request: 8 files/.test(out); t += 50) await sleep(50);
    ok('patchd logs what went', /logs deleted on request: 8 files, 7 KB/.test(out), out.slice(-400));
    c.kill();
    process.stdout.write(fails ? '\n' + fails + ' check(s) failed\n' : '\nall checks passed\n');
    process.exit(fails ? 1 : 0);
})().catch(function (err) { process.stdout.write('FAIL ' + err.stack + '\n'); process.exit(1); });
