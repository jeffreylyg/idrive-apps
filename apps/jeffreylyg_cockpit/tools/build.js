// SPDX-License-Identifier: GPL-3.0-only
'use strict';
/**
 * Packs the app's OAP package, <id>@<version>.tgz, from its staged tree:
 *
 *   node tools/build.js
 *
 * The tree is package/ in the repository, and <id>@<version>/ in a release
 * build (release.js stageTree). It is packed as it is (tools/oap_pack.js:
 * the package.json files[], flat, the same bytes on any machine) with one
 * addition: the display languages' text files. The tree keeps the menus'
 * texts once (zh_CN.json) and the app's English name (en_GB.json); every
 * other language's file, en_GB.json's whole table among them, is those
 * texts under that name (tools/texts.js). They are written into a
 * scratch copy of the tree, and that copy is packed: the tree stays as it
 * is, which a release build asks of a build (release.js buildIn). The
 * app's modules are plain files in javascript/, and what is generated from
 * app.json is committed (tools/gen.js), so this needs Node alone. The
 * package carries no oap-sdk: the head unit's installer links the unit's
 * own (mgu-store, "Packages built elsewhere").
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const HERE = path.join(__dirname, '..');
const REPO = path.join(HERE, '..', '..');
const { pack } = require(path.join(REPO, 'tools', 'oap_pack.js'));
const texts = require('./texts.js');

function stagedTree() {
    const id = path.basename(HERE);
    const named = fs.readdirSync(HERE).filter((n) => n.startsWith(`${id}@`) && fs.existsSync(path.join(HERE, n, 'package.json')));
    if (named.length > 1) {
        throw new Error(`more than one staged tree: ${named.join(', ')}`);
    }
    return path.join(HERE, named.length ? named[0] : 'package');
}

/* Packs the staged tree dir, with every language's text file, into the file out: the packed paths. */
function packTree(dir, out) {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    if (pkg.name !== path.basename(HERE) || pkg.mguLocalOnly !== true || !Array.isArray(pkg.files)) {
        throw new Error(`${path.relative(HERE, dir)}/package.json is not this app's (tools/gen.js writes it)`);
    }
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cockpit-pack-'));
    try {
        const tree = path.join(tmp, 'package');
        fs.cpSync(dir, tree, { recursive: true, dereference: true });
        texts.writeCopies(tree);
        return pack(tree, out);
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
}

function main() {
    const dir = stagedTree();
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    const out = path.join(HERE, `${pkg.name}@${pkg.version}.tgz`);
    const members = packTree(dir, out);
    console.log(JSON.stringify({ tgz: path.basename(out), members: members.length, bytes: fs.statSync(out).size }, null, 2));
}

if (require.main === module) {
    try {
        main();
    } catch (e) {
        console.error(`build: ${e.message}`);
        process.exitCode = 1;
    }
}

module.exports = { packTree, stagedTree };
