// SPDX-License-Identifier: GPL-3.0-only
'use strict';
/**
 * camera_probe.js - (this fork) what a vehicle data recording notes of the head unit's side of the surround view's
 * picture, to find where that picture goes and how another program could take it (the car's camera unit names a
 * video stream for clients, ICAM2Proxy, but not how it travels): the processes whose name or command line speaks of
 * cameras or video, the video and media devices with their names, the shared memory and Unix sockets so named, and
 * each network interface's byte counters, which a later probe gives as what moved since the first. Read only: names,
 * sizes and counters; what cannot be read is named with why.
 *
 * root: the file system's root ("/"; a folder in tests).
 */
const fs = require('fs');
const path = require('path');

/* Names that may be the picture's path: cameras, video, the surround view, its recorder, capture and coding. */
const PATTERN = /cam|video|vid[._-]|icam|xview|surround|park|rvc|record|mosai|ipu|v4l|gst|avb|apix|h26[45]|encod|decod|media/i;
const NAMES_MAX = 400;
const MATCH_MAX = 60;
const FD_MAX = 40;
const SOCKETS_MAX = 120;
const SHM_MAX = 120;
const CMD_MAX = 300;

function read(root, p) {
    return fs.readFileSync(path.join(root, p), 'utf8');
}

function why(e) {
    return (e && (e.code || e.message)) || String(e);
}

/* The processes: pid, name and command line (arguments joined by spaces, at most CMD_MAX characters). */
function processes(root) {
    let pids;
    try {
        pids = fs.readdirSync(path.join(root, 'proc')).filter((n) => /^\d+$/.test(n));
    } catch (e) {
        return { error: why(e), list: [] };
    }
    const list = [];
    pids.sort((a, b) => Number(a) - Number(b)).forEach((pid) => {
        let comm = '';
        let cmd = '';
        try { comm = read(root, 'proc/' + pid + '/comm').trim(); } catch (e) { return; }
        try { cmd = read(root, 'proc/' + pid + '/cmdline').split('\0').join(' ').trim().slice(0, CMD_MAX); } catch (e) { /* gone or hidden */ }
        list.push({ pid, comm, cmd });
    });
    return { error: '', list };
}

/* What a process has open that may carry a picture (devices, shared memory, sockets), or why that cannot be read. */
function openFiles(root, pid) {
    const dir = path.join(root, 'proc', pid, 'fd');
    let fds;
    try {
        fds = fs.readdirSync(dir);
    } catch (e) {
        return 'open files not readable (' + why(e) + ')';
    }
    const seen = new Set();
    fds.forEach((fd) => {
        try {
            const t = fs.readlinkSync(path.join(dir, fd));
            if (/^\/dev\/|^socket:|^anon_inode:|^\/run\/|^\/var\/run\/|^\/tmp\//.test(t) && !/^\/dev\/(null|zero|u?random|pts\/|tty)/.test(t)) {
                seen.add(t.replace(/^socket:\[\d+\]$/, 'socket'));
            }
        } catch (e) { /* closed meanwhile */ }
    });
    const all = Array.from(seen).sort();
    return 'open: ' + (all.length ? all.slice(0, FD_MAX).join(', ') + (all.length > FD_MAX ? ', ...' : '') : 'nothing of note');
}

/* Each network interface's received and sent bytes (/proc/net/dev). */
function netBytes(root) {
    const out = new Map();
    try {
        read(root, 'proc/net/dev').split('\n').slice(2).forEach((l) => {
            const m = /^\s*([^:\s]+):\s*(.*)$/.exec(l);
            if (!m) return;
            const f = m[2].trim().split(/\s+/).map(Number);
            if (f.length >= 9 && isFinite(f[0]) && isFinite(f[8])) out.set(m[1], { rx: f[0], tx: f[8] });
        });
    } catch (e) { /* none */ }
    return out;
}

function mb(n) {
    return (n / 1048576).toFixed(n >= 10485760 ? 0 : 2) + ' MB';
}

class CameraProbe {
    constructor(opts) {
        const o = opts || {};
        this.root = o.root || '/';
        this.first = null;   // the first probe's network counters
    }

    /** The probe as lines, each beginning with "probe <what>": the first sets the counters the later ones count from. */
    lines(what) {
        const root = this.root;
        const out = [];
        const say = (s) => out.push('probe ' + what + ': ' + s);
        try {
            const ps = processes(root);
            if (ps.error) {
                say('processes not readable (' + ps.error + ')');
            } else {
                const names = Array.from(new Set(ps.list.map((p) => p.comm))).sort();
                say(ps.list.length + ' processes, ' + names.length + ' names: ' + names.slice(0, NAMES_MAX).join(' ') +
                    (names.length > NAMES_MAX ? ' ...' : ''));
                const match = ps.list.filter((p) => PATTERN.test(p.comm) || PATTERN.test(p.cmd));
                match.slice(0, MATCH_MAX).forEach((p) => {
                    say('process ' + p.pid + ' ' + p.comm + ' [' + p.cmd + '] ' + openFiles(root, p.pid));
                });
                if (match.length > MATCH_MAX) say('... ' + (match.length - MATCH_MAX) + ' more processes so named');
            }
        } catch (e) {
            say('processes: ' + why(e));
        }
        try {
            const dev = fs.readdirSync(path.join(root, 'dev')).filter((n) => /^(video|media|v4l|ipu|dma_heap|cam|apix|avb)/i.test(n)).sort();
            say('devices: ' + (dev.length ? dev.join(' ') : 'none so named'));
        } catch (e) {
            say('devices not readable (' + why(e) + ')');
        }
        try {
            const v = fs.readdirSync(path.join(root, 'sys/class/video4linux')).sort();
            say('video4linux: ' + (v.length ? v.map((n) => {
                let name = '?';
                try { name = read(root, 'sys/class/video4linux/' + n + '/name').trim(); } catch (e) { /* none */ }
                return n + ' "' + name + '"';
            }).join(', ') : 'none'));
        } catch (e) {
            say('video4linux: ' + why(e));
        }
        try {
            const shm = fs.readdirSync(path.join(root, 'dev/shm')).sort();
            const named = shm.slice(0, SHM_MAX).map((n) => {
                let size = '';
                try {
                    const st = fs.statSync(path.join(root, 'dev/shm', n));
                    size = st.isDirectory() ? '/' : ' ' + st.size;
                } catch (e) { /* gone */ }
                return n + size;
            });
            say('shared memory (' + shm.length + '): ' + (named.length ? named.join(', ') : 'none') + (shm.length > SHM_MAX ? ', ...' : ''));
        } catch (e) {
            say('shared memory not readable (' + why(e) + ')');
        }
        try {
            const socks = new Set();
            read(root, 'proc/net/unix').split('\n').slice(1).forEach((l) => {
                const f = l.trim().split(/\s+/);
                if (f.length >= 8 && f[7]) socks.add(f[7]);
            });
            const all = Array.from(socks).sort();
            const named = all.filter((s) => PATTERN.test(s));
            say('unix sockets: ' + all.length + ' paths; so named: ' + (named.length ? named.slice(0, SOCKETS_MAX).join(', ') : 'none'));
            say('unix socket paths: ' + all.slice(0, SOCKETS_MAX).join(', ') + (all.length > SOCKETS_MAX ? ', ...' : ''));
        } catch (e) {
            say('unix sockets not readable (' + why(e) + ')');
        }
        const net = netBytes(root);
        if (!this.first) {
            this.first = net;
            say('network bytes (received/sent): ' + (net.size ? Array.from(net.keys()).sort().map((k) => k + ' ' + mb(net.get(k).rx) + '/' +
                mb(net.get(k).tx)).join(', ') : 'not readable'));
        } else {
            const first = this.first;
            say('network bytes since the first probe (received/sent): ' + (net.size ? Array.from(net.keys()).sort().map((k) => {
                const a = first.get(k) || { rx: 0, tx: 0 };
                return k + ' ' + mb(Math.max(0, net.get(k).rx - a.rx)) + '/' + mb(Math.max(0, net.get(k).tx - a.tx));
            }).join(', ') : 'not readable'));
        }
        return out;
    }
}

module.exports = { CameraProbe, PATTERN };
