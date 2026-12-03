// SPDX-License-Identifier: GPL-3.0-only
'use strict';
/**
 * The package's RHMI text files (rhmiData/variantGroups/Common/texts): one
 * for each display language of the head unit, as the kit's build writes them.
 *
 * The repository keeps three (KEPT): zh_CN.json, the menus in Simplified
 * Chinese under the app's Chinese name; zh_TW.json, Cockpit+'s Traditional
 * Chinese menus; and en_GB.json, the Simplified Chinese menus under the
 * app's English name, which release.js reads for the catalog's title. The
 * file of every other language (COPIES) is en_GB.json byte for byte, so it
 * is not kept: tools/build.js writes them into the copy of the tree it
 * packs, and tools/gen.js checks that the kit's build still writes these
 * languages, each as en_GB.json.
 */
const fs = require('fs');
const path = require('path');

const DIR = 'rhmiData/variantGroups/Common/texts';
const SOURCE = 'en_GB';
const KEPT = [SOURCE, 'zh_CN', 'zh_TW'];
const COPIES = ['ar_AE', 'cs_CZ', 'da_DK', 'de_DE', 'el_GR', 'en_US', 'es_ES', 'fi_FI', 'fr_FR', 'he_IL', 'hu_HU',
    'id_ID', 'it_IT', 'ja_JP', 'ko_KR', 'nb_NO', 'nl_NL', 'no_NO', 'pl_PL', 'pt_BR', 'pt_PT', 'ro_RO', 'ru_RU',
    'sk_SK', 'sl_SI', 'sv_SE', 'th_TH', 'tr_TR', 'uk_UA', 'vi_VN'];

/* A language's text file, relative to the tree. */
function file(lang) {
    return `${DIR}/${lang}.json`;
}

/* Writes the copies into tree, a scratch copy of the staged tree, which has
 * the kept files and no other: a text file beside them would be packed as
 * it is, unchecked. */
function writeCopies(tree) {
    const dir = path.join(tree, DIR);
    const has = fs.readdirSync(dir).filter((n) => n !== '.DS_Store' && !n.startsWith('._')).sort();
    const kept = KEPT.map((lang) => `${lang}.json`).sort();
    if (has.join() !== kept.join()) {
        throw new Error(`${DIR} holds ${has.join(', ') || 'nothing'}: the repository keeps ${kept.join(', ')} (node tools/gen.js)`);
    }
    const source = fs.readFileSync(path.join(tree, file(SOURCE)));
    COPIES.forEach((lang) => fs.writeFileSync(path.join(tree, file(lang)), source));
}

module.exports = { DIR, SOURCE, KEPT, COPIES, file, writeCopies };
