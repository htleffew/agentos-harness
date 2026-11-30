// B74: every shipped option bank item is its author's own text, word for word. For each item the check finds the
// source block its `source` names in the author's file and asks whether the item's text appears in that block once
// whitespace is normalised (every run of spaces, tabs and line breaks read as one space). It prints the pass count
// and every mismatch, and fails when there is one.
//
// The five source files stay outside the repo. Set RI_BANK_SOURCES to their folder; the default is
// C:\ri-references\banks. When the folder is missing the check prints one SKIP line and passes, so a checkout
// without the files still runs the node suites. Runs with node --test, no host needed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const SOURCES = process.env.RI_BANK_SOURCES || 'C:\\ri-references\\banks';
const banks = path.join(root, 'src/banks');
const norm = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const nameKey = s => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** Read the string literals of a `const NAME = [ ... ];` array in a script, decoding JavaScript escapes. */
function arrayStrings(html, name) {
    const start = html.indexOf(`const ${name} = [`);
    if (start < 0) return null;
    const out = [];
    let i = html.indexOf('[', start) + 1;
    let depth = 1;
    while (i < html.length && depth > 0) {
        const c = html[i];
        if (c === '[') depth++;
        else if (c === ']') depth--;
        else if (c === '"' || c === "'" || c === '`') {
            let j = i + 1; let s = '';
            while (j < html.length && html[j] !== c) {
                if (html[j] === '\\') {
                    const n = html[j + 1];
                    s += n === 'n' ? '\n' : n === 't' ? '\t' : n === 'u' ? String.fromCharCode(parseInt(html.slice(j + 2, j + 6), 16)) : n;
                    j += n === 'u' ? 6 : 2;
                    continue;
                }
                s += html[j]; j++;
            }
            out.push(s);
            i = j;
        }
        i++;
    }
    return out;
}

/** Every string inside a parsed JSON value. */
const stringsIn = v => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(stringsIn) : v && typeof v === 'object' ? Object.values(v).flatMap(stringsIn) : []);

/** The texts of the block a source names, as a list (one block name may appear more than once in a preset). */
function blockTexts(file, block, cache) {
    if (!cache.has(file)) {
        const raw = fs.readFileSync(path.join(SOURCES, file), 'utf8');
        cache.set(file, file.endsWith('.html') ? { html: raw } : JSON.parse(raw));
    }
    const data = cache.get(file);
    if (data.html) { const list = arrayStrings(data.html, block); return list ? [list.join('\n')] : []; }
    if (Array.isArray(data.prompts)) {
        // Block names in the banks drop the presets' icons and markers, so a name is matched on its letters and digits.
        const want = nameKey(block);
        const found = data.prompts.filter(p => p && (p.name === block || nameKey(p.name) === want));
        const near = found.length ? found : data.prompts.filter(p => p && want && nameKey(p.name).includes(want));
        return near.map(p => `${p.name}\n${p.content || ''}`);
    }
    if (data.entries && typeof data.entries === 'object') {
        // A LoreBary plugin: the entry's actions hold the text, in a pool of wordings.
        return Object.values(data.entries).filter(e => e && e.name === block).map(e => stringsIn(e.actions).join('\n'));
    }
    return [];
}

/** Every shipped item checked against its source. Returns { pass, ours, fails }. */
function checkAll() {
    const index = JSON.parse(fs.readFileSync(path.join(banks, 'index.json'), 'utf8'));
    const cache = new Map();
    let pass = 0; let ours = 0; const fails = [];
    for (const entry of index.banks) {
        const bank = JSON.parse(fs.readFileSync(path.join(banks, `${entry.id}.json`), 'utf8'));
        for (const it of bank.items) {
            const src = it.source || {};
            if (src.ours || src.file === 'ours') { ours++; continue; }
            if (!src.file || !src.block) { fails.push(`${it.id}: source names no file or block`); continue; }
            if (!fs.existsSync(path.join(SOURCES, src.file))) { fails.push(`${it.id}: ${src.file} is not in ${SOURCES}`); continue; }
            const texts = blockTexts(src.file, src.block, cache);
            if (!texts.length) { fails.push(`${it.id}: no block "${src.block}" in ${src.file}`); continue; }
            const want = norm(it.text);
            if (texts.some(t => norm(t).includes(want))) pass++;
            else fails.push(`${it.id}: text not found word for word in "${src.block}" of ${src.file}`);
        }
    }
    return { pass, ours, fails };
}

test('every shipped item matches its source block word for word (whitespace normalised)', t => {
    if (!fs.existsSync(SOURCES)) { console.log(`SKIP t_bank_sources: the source folder ${SOURCES} is missing; set RI_BANK_SOURCES to check against the authors' files`); t.skip('no source files'); return; }
    const { pass, ours, fails } = checkAll();
    console.log(`Bank source check: ${pass} items match their source block, ${fails.length} mismatches, ${ours} items still marked ours (not checked)`);
    for (const f of fails) console.log(`MISMATCH ${f}`);
    assert.equal(fails.length, 0, `${fails.length} items do not match their source block`);
});

module.exports = { checkAll };
