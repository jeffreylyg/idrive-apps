// SPDX-License-Identifier: GPL-3.0-only
'use strict';
/**
 * Writes the generated part of the staged tree (package/) from app.json, with
 * the kit's own build (kit/tools/build.py, Python 3):
 *
 *   node tools/gen.js            write what changed
 *   node tools/gen.js --check    write nothing; exit 1 when something would change
 *
 * package/ is the app as it ships, and the source: the app's modules, the
 * kit's runtime and the font packs live in package/javascript and are edited
 * there. What the kit's build makes from app.json is generated, and committed
 * (GENERATED below): the RHMI data (the menus), the SOME/IP manifest, the
 * permissions, package.json, config/base.json, the runtime's copy of the
 * spec and its texts (zh-CN, LANGUAGE), and the licence notices. One part
 * of it is not kept: the RHMI text files that repeat the menus' texts, which
 * are kept once (zh_CN.json; en_GB.json keeps the app's English name) and
 * which tools/build.js writes when it packs (tools/texts.js).
 * Run this after changing app.json, the kit's tools or the locale;
 * test/fork_tests.js runs it with --check where Python 3 is installed.
 *
 * The build runs in a scratch copy laid out as the kit expects
 * (apps/<id>/, vendor/x/kit/, vendor/x/apps/redline/); nothing of it is kept.
 * The version is package/package.json's, which a release stamps (release.js
 * writeVersion, with npm-shrinkwrap.json and rhmiData/application.json);
 * app.json carries none, and neither does the runtime's copy of the spec
 * (kit/mgu.js reads package.json).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const TEXTS = require('./texts.js');

const HERE = path.join(__dirname, '..');
const PKG = path.join(HERE, 'package');
const JS = path.join(PKG, 'javascript');
const LANGUAGE = 'zh-CN';
const FIRST_VERSION = '0.1.0';
/* What the package ships beside what the kit lists nowhere (npm would take the whole folder). */
const FILES = ['config', 'javascript', 'rhmiData', 'package.json', 'npm-shrinkwrap.json', 'permissions.json',
    'manifest.json', 'CHANGELOG.md'];
/* The kit's output this script owns, relative to package/: files, and folders replaced whole. */
const GENERATED = ['package.json', 'manifest.json', 'permissions.json', 'npm-shrinkwrap.json', 'config/base.json',
    'javascript/kit/app-spec.json', 'javascript/kit/locale.json', 'javascript/LICENSE', 'javascript/NOTICE'];
const GENERATED_DIRS = ['rhmiData'];
/* In the runtime's folder but written by the build, so not part of its source. */
const KIT_GENERATED = ['app-spec.json', 'locale.json', 'missing-interfaces.json'];

function walk(dir, rel, out) {
    fs.readdirSync(path.join(dir, rel)).sort().forEach((name) => {
        if (name === '.DS_Store' || name === '__pycache__') {
            return;
        }
        const r = rel ? `${rel}/${name}` : name;
        if (fs.statSync(path.join(dir, r)).isDirectory()) {
            walk(dir, r, out);
        } else {
            out.push(r);
        }
    });
    return out;
}

function copy(from, to) {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
}

function json(file) {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/* As release.js writes the JSON files it stamps: two spaces and a final newline. */
function pretty(value) {
    return JSON.stringify(value, null, 2) + '\n';
}

function version() {
    const file = path.join(PKG, 'package.json');
    return fs.existsSync(file) ? json(file).version : FIRST_VERSION;
}

/* The scratch tree the kit's build reads; returns { root, vendor }. */
function layOut(tmp, spec) {
    const root = path.join(tmp, 'r');
    const vendor = path.join(tmp, 'v');
    const app = path.join(root, 'apps', spec.id);
    const vendored = {};   // the names app.json's vendorFiles gives the kit's own files in javascript/
    Object.keys(spec.vendorFiles || {}).forEach((name) => { vendored[name] = spec.vendorFiles[name]; });
    fs.mkdirSync(app, { recursive: true });
    fs.writeFileSync(path.join(app, 'app.json'), pretty(Object.assign({}, spec, { version: version() })));
    copy(path.join(HERE, 'icon.png'), path.join(app, 'icon.png'));
    copy(path.join(HERE, 'LICENSE'), path.join(root, 'LICENSE'));
    fs.readdirSync(JS).sort().forEach((name) => {
        const p = path.join(JS, name);
        if (!fs.statSync(p).isFile()) {
            return;
        }
        if (vendored[name]) {
            copy(p, path.join(vendor, vendored[name]));
        } else if (/\.js$/.test(name)) {
            copy(p, path.join(app, name === 'app.js' ? 'main.js' : name));
        } else if (/\.pack$/.test(name)) {
            copy(p, path.join(app, name));
        }
    });
    walk(path.join(JS, 'kit'), '', []).filter((r) => KIT_GENERATED.indexOf(r) < 0)
        .forEach((r) => copy(path.join(JS, 'kit', r), path.join(vendor, 'kit', 'runtime', r)));
    // the build copies the runtime's locale.json before it writes its own
    fs.writeFileSync(path.join(vendor, 'kit', 'runtime', 'locale.json'), '{"language":"en","strings":{}}\n');
    walk(path.join(HERE, 'kit'), '', []).forEach((r) => copy(path.join(HERE, 'kit', r), path.join(vendor, 'kit', r)));
    return { root, vendor };
}

/* The kit's staged package for this app, made in tmp: its folder. */
function build(tmp, spec) {
    const { root, vendor } = layOut(tmp, spec);
    const r = cp.spawnSync(process.env.PYTHON || 'python3', [path.join(vendor, 'kit', 'tools', 'build.py'), '--app-root', root,
        '--language', LANGUAGE, '--omit-sdk', spec.id], {
        cwd: root,
        // no head unit's catalog here: nothing is fitted to this machine
        env: Object.assign({}, process.env, { MGU_SOMEIP_CATALOG: path.join(tmp, 'no-catalog.json'), PYTHONDONTWRITEBYTECODE: '1' }),
        encoding: 'utf8'
    });
    if (r.error || r.status !== 0) {
        throw new Error(`kit/tools/build.py failed: ${r.error ? r.error.message : `exit ${r.status}`}\n${r.stdout || ''}${r.stderr || ''}`);
    }
    return path.join(root, 'dist', spec.id, 'source');
}

/* The kit's files as this repository keeps them. */
function finish(built, spec) {
    const out = new Map();   // relative path -> Buffer
    const pkg = json(path.join(built, 'package.json'));
    pkg.files = FILES;
    pkg.mguLocalOnly = true;   // release.js asks for it; the Store's installer sets it too
    out.set('package.json', Buffer.from(pretty(pkg)));
    out.set('npm-shrinkwrap.json', Buffer.from(pretty(json(path.join(built, 'npm-shrinkwrap.json')))));
    const rt = json(path.join(built, 'javascript', 'kit', 'app-spec.json'));
    delete rt.version;   // package.json's, read by kit/mgu.js
    out.set('javascript/kit/app-spec.json', Buffer.from(JSON.stringify(rt, null, 1) + '\n'));
    GENERATED.filter((rel) => !out.has(rel)).forEach((rel) => out.set(rel, fs.readFileSync(path.join(built, rel))));
    GENERATED_DIRS.forEach((dir) => walk(built, dir, []).forEach((rel) => out.set(rel, fs.readFileSync(path.join(built, rel)))));
    out.set('rhmiData/application.json', Buffer.from(pretty(json(path.join(built, 'rhmiData', 'application.json')))));
    // The menus and the widgets' texts are in LANGUAGE alone: the kit builds one language a package, and
    // writes that one table as every display language's. The repository keeps it once, as zh_CN.json. The
    // app's own name is English everywhere but in zh_CN: the car's app list shows it, and the Store's
    // catalog takes its title from en_GB (release.js appTitle; release/texts has the Chinese one). So
    // en_GB.json keeps that name, its one entry, and tools/build.js packs every language's file but
    // zh_CN's as the menus' texts under it (tools/texts.js). What the kit writes is checked here: these
    // languages, each with the menus' texts.
    const titleId = 'SID_' + (spec.id + '_TITLE').toUpperCase().replace(/[^A-Z0-9]+/g, '_');
    const texts = `${TEXTS.DIR}/`;
    const written = [...out.keys()].filter((rel) => rel.startsWith(texts)).sort();
    const listed = TEXTS.KEPT.concat(TEXTS.COPIES).map(TEXTS.file).sort();
    const only = (a, b) => a.filter((rel) => b.indexOf(rel) < 0).map((rel) => path.basename(rel)).join(', ') || 'none';
    if (written.join() !== listed.join()) {
        throw new Error('tools/texts.js does not list the text files the kit\'s build writes ' +
            `(not listed: ${only(written, listed)}; not written: ${only(listed, written)})`);
    }
    const menus = JSON.parse(out.get(TEXTS.file(TEXTS.MENUS)).toString('utf8'));
    if (typeof menus[titleId] !== 'string') {
        throw new Error(`${TEXTS.file(TEXTS.MENUS)} has no ${titleId}`);
    }
    const atPack = new Set([TEXTS.NAME].concat(TEXTS.COPIES).map(TEXTS.file));
    atPack.forEach((rel) => {
        if (JSON.stringify(JSON.parse(out.get(rel).toString('utf8'))) !== JSON.stringify(menus)) {
            throw new Error(`the kit's ${rel} does not hold the menus' texts (${TEXTS.MENUS}.json), as tools/build.js packs it`);
        }
        out.delete(rel);
    });
    atPack.delete(TEXTS.file(TEXTS.NAME));
    out.set(TEXTS.file(TEXTS.NAME), Buffer.from(pretty({ [titleId]: spec.title })));
    // every other file of the build is a copy of ours: one that differs means the layout above is wrong
    walk(built, '', []).filter((rel) => !out.has(rel) && !atPack.has(rel)).forEach((rel) => {
        const ours = path.join(PKG, rel);
        if (!fs.existsSync(ours) || !fs.readFileSync(ours).equals(fs.readFileSync(path.join(built, rel)))) {
            throw new Error(`the kit's build made ${rel}, which is not package/${rel}`);
        }
    });
    if (pkg.name !== spec.id || pkg.main !== 'javascript/app.js') {
        throw new Error(`package.json is ${pkg.name} with main ${pkg.main}`);
    }
    return out;
}

function main() {
    const check = process.argv.indexOf('--check') >= 0;
    const spec = json(path.join(HERE, 'app.json'));
    if (spec.version !== undefined) {
        throw new Error('app.json carries no version: it is package/package.json\'s');
    }
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-gen-'));
    let changed = [];
    try {
        const out = finish(build(tmp, spec), spec);
        const stale = GENERATED_DIRS.reduce((all, dir) => all.concat(
            fs.existsSync(path.join(PKG, dir)) ? walk(PKG, dir, []).filter((rel) => !out.has(rel)) : []), []);
        out.forEach((data, rel) => {
            const file = path.join(PKG, rel);
            if (!fs.existsSync(file) || !fs.readFileSync(file).equals(data)) {
                changed.push(rel);
                if (!check) {
                    fs.mkdirSync(path.dirname(file), { recursive: true });
                    fs.writeFileSync(file, data);
                }
            }
        });
        stale.forEach((rel) => {
            changed.push(`${rel} (removed)`);
            if (!check) {
                fs.unlinkSync(path.join(PKG, rel));
            }
        });
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
    if (!changed.length) {
        console.log('gen: package/ is as app.json makes it');
        return;
    }
    console.log(`gen: ${check ? 'would write' : 'wrote'} ${changed.length} file${changed.length === 1 ? '' : 's'}:\n  ${changed.join('\n  ')}`);
    if (check) {
        process.exitCode = 1;
    }
}

if (require.main === module) {
    try {
        main();
    } catch (e) {
        console.error(`gen: ${e.message}`);
        process.exitCode = 1;
    }
}

module.exports = { GENERATED, GENERATED_DIRS, FILES, LANGUAGE };
