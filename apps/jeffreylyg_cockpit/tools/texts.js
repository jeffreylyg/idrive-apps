// SPDX-License-Identifier: GPL-3.0-only
'use strict';
/**
 * The package's RHMI text files (rhmiData/variantGroups/Common/texts): one
 * for each display language of the head unit, as the kit's build writes them.
 *
 * The menus are in Simplified Chinese alone, so the repository keeps their
 * texts once: zh_CN.json (MENUS), the menus under the app's Chinese name.
 * Every other language's file is those texts under the app's English name.
 * The name is kept, as the one entry of en_GB.json (NAME), where release.js
 * reads the catalog's title; the files are not: tools/build.js writes them,
 * en_GB.json's whole table among them, into the copy of the tree it packs
 * (table, writeCopies), and tools/gen.js checks that the kit's build still
 * writes these languages, each with the menus' texts. Traditional Chinese
 * (zh_TW) is one of them: the repository's wording is Simplified Chinese
 * and English alone, and Cockpit+'s Traditional Chinese texts are not kept.
 */
const fs = require('fs');
const path = require('path');

const DIR = 'rhmiData/variantGroups/Common/texts';
const MENUS = 'zh_CN';
const NAME = 'en_GB';
const KEPT = [NAME, MENUS];
const COPIES = ['ar_AE', 'cs_CZ', 'da_DK', 'de_DE', 'el_GR', 'en_US', 'es_ES', 'fi_FI', 'fr_FR', 'he_IL', 'hu_HU',
    'id_ID', 'it_IT', 'ja_JP', 'ko_KR', 'nb_NO', 'nl_NL', 'no_NO', 'pl_PL', 'pt_BR', 'pt_PT', 'ro_RO', 'ru_RU',
    'sk_SK', 'sl_SI', 'sv_SE', 'th_TH', 'tr_TR', 'uk_UA', 'vi_VN', 'zh_TW'];

/* A language's text file, relative to the tree. */
function file(lang) {
    return `${DIR}/${lang}.json`;
}

/* The table of every language but MENUS, as it is packed: the menus' texts
 * (zh_CN.json's bytes) with what en_GB.json keeps, the app's English name,
 * in its place. */
function table(menus, name) {
    const texts = JSON.parse(menus.toString('utf8'));
    const named = JSON.parse(name.toString('utf8'));
    Object.keys(named).forEach((id) => {
        if (typeof texts[id] !== 'string' || typeof named[id] !== 'string') {
            throw new Error(`${file(NAME)} names ${id}, which is no text of ${file(MENUS)}`);
        }
    });
    return Buffer.from(JSON.stringify(Object.assign({}, texts, named)));
}

/* Writes that table, as en_GB.json and as each of the copies, into tree, a
 * scratch copy of the staged tree, which has the kept files and no other: a
 * text file beside them would be packed as it is, unchecked. */
function writeCopies(tree) {
    const dir = path.join(tree, DIR);
    const has = fs.readdirSync(dir).filter((n) => n !== '.DS_Store' && !n.startsWith('._')).sort();
    const kept = KEPT.map((lang) => `${lang}.json`).sort();
    if (has.join() !== kept.join()) {
        throw new Error(`${DIR} holds ${has.join(', ') || 'nothing'}: the repository keeps ${kept.join(', ')} (node tools/gen.js)`);
    }
    const packed = table(fs.readFileSync(path.join(tree, file(MENUS))), fs.readFileSync(path.join(tree, file(NAME))));
    [NAME].concat(COPIES).forEach((lang) => fs.writeFileSync(path.join(tree, file(lang)), packed));
}

module.exports = { DIR, MENUS, NAME, KEPT, COPIES, file, table, writeCopies };
