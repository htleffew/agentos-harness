// IG8 item 8, wildcards: __name__ in a template or prompt, filled by seed from lists of one option per line.
// Run with: node --test tests/t_image_wildcards.js. The wildcard text lives in this file (invented options only); the
// folder loader is tried on a temporary folder the test writes and removes.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildImagePrompt, reviseImagePrompt } from '../src/image/prompt-builder.js';
import { checkWildcardList, memoryStore, saveTemplate, customState } from '../src/image/template-store.js';
import { fillWildcards, loadWildcardFolder, parseWildcards, wildcardNames, wildcardsFromTexts } from '../src/image/wildcards.js';

const profiles = JSON.parse(readFileSync(new URL('../src/image/model-profiles.json', import.meta.url), 'utf8'));

// The wildcard files, as she would write them on the desk.
const TEXTS = {
    'light.txt': '# light for an evening scene\nwarm lamplight\n\nsoft window light\nlow golden light from the side\n',
    'weather.txt': 'light rain on the glass\nclear sky outside\n',
    'mood.txt': 'a calm, still room with __light__\na busy room with __light__\n',
    'loop_a.txt': 'then __loop_b__\n',
    'loop_b.txt': 'and __loop_a__\n',
    'empty.txt': '# nothing yet\n',
};
const LISTS = wildcardsFromTexts(TEXTS);
const MIRA = { name: 'Mira Vance', aliases: ['Mira'], noun: 'the woman', sex: 'female', heightCm: 165,
    refs: [{ view: 'face', file: 'invented/mira_face.png' }, { view: 'body', file: 'invented/mira_body.png' }],
    look: 'a woman in her late twenties, dark brown eyes, straight black hair', outfit: 'a dark green wool coat' };

test('a wildcard file is one option per line; blank lines and # lines are left out', () => {
    assert.deepEqual(LISTS.light, ['warm lamplight', 'soft window light', 'low golden light from the side']);
    assert.deepEqual(parseWildcards('a\r\nb\r\n\r\n'), ['a', 'b']);
    assert.deepEqual(LISTS.empty, []);
    assert.deepEqual(wildcardNames('__light__ and __weather__ and __light__'), ['light', 'weather']);
});

test('the same seed gives the same picks; picks are recorded in order, nested wildcards included', () => {
    const a = fillWildcards('Scene with __mood__, __weather__.', LISTS, 4242);
    const b = fillWildcards('Scene with __mood__, __weather__.', LISTS, 4242);
    assert.deepEqual(a, b);
    assert.equal(a.picks.length, 3, 'mood, the light inside it, weather');
    assert.deepEqual(a.picks.map(p => p.name), ['mood', 'light', 'weather']);
    for (const p of a.picks) assert.equal(LISTS[p.name][p.index], p.pick);
    assert.ok(!/__/.test(a.text), a.text);
    const seen = new Set();
    for (let seed = 1; seed <= 60; seed += 1) seen.add(fillWildcards('__light__', LISTS, seed).text);
    assert.equal(seen.size, 3, 'over many seeds every option comes up');
    const twice = fillWildcards('__light__ then __light__', LISTS, 7);
    assert.equal(twice.picks.length, 2, 'each use picks on its own');
});

test('an unknown list, an empty list, a loop or a missing seed is refused with the reason', () => {
    assert.throws(() => fillWildcards('__fog__', LISTS, 1), /no wildcard list "fog"/);
    assert.throws(() => fillWildcards('__empty__', LISTS, 1), /"empty" has no options/);
    assert.throws(() => fillWildcards('__loop_a__', LISTS, 1), /names itself/);
    assert.throws(() => fillWildcards('__light__', LISTS, null), /needs a seed/);
    assert.deepEqual(fillWildcards('no wildcard here', {}, null), { text: 'no wildcard here', picks: [] });
});

test('a template with a wildcard: the builder fills it by seed, returns the picks, and the warnings cover the filled prompt', () => {
    const store = memoryStore();
    const main = profiles.templates.families.flux3.one_known.parts.main.replace('{scene} {background}', '{scene} {background} The room has __light__.');
    saveTemplate(profiles, 'flux3', 'one_known', { main }, { store });
    const args = { profiles, model: 'flux3', job: 'one_known', custom: customState({ store }), scene: { place: 'a kitchen' }, people: [MIRA], shot: {}, wildcards: LISTS };
    const r = buildImagePrompt({ ...args, seed: 901 });
    assert.equal(r.seed, 901);
    assert.equal(r.wildcards.length, 1);
    assert.ok(r.prompt.endsWith(`The room has ${r.wildcards[0].pick}.`), r.prompt);
    assert.deepEqual(buildImagePrompt({ ...args, seed: 901 }).prompt, r.prompt, 'same seed, same prompt');
    assert.throws(() => buildImagePrompt({ ...args, seed: null }), /needs a seed/);
    assert.throws(() => buildImagePrompt({ ...args, seed: 1, wildcards: {} }), /no wildcard list "light"/);
    // A pick is kept as written; a story name in it comes back as a warning, and skin words or a negation pass on FLUX.
    const named = buildImagePrompt({ ...args, seed: 3, wildcards: { light: ['Mira\'s lamp'] } });
    assert.match(named.prompt, /The room has Mira's lamp\.$/);
    assert.deepEqual(named.warnings, ['The prompt names "Mira", a story name; image prompts leave story names out.']);
    for (const pick of ['smooth skin', 'no lamps lit']) {
        const r2 = buildImagePrompt({ ...args, seed: 3, wildcards: { light: [pick] } });
        assert.ok(r2.prompt.endsWith(`The room has ${pick}.`));
        assert.deepEqual(r2.warnings, []);
    }
    // A prompt with no wildcard needs no seed and reports no picks.
    const plain = buildImagePrompt({ ...args, custom: null, seed: null });
    assert.deepEqual(plain.wildcards, []);
});

test('an edited prompt may add a wildcard; it is filled from the request\'s lists and seed, then checked', () => {
    const r = buildImagePrompt({ profiles, model: 'flux3', job: 'one_known', scene: { place: 'a kitchen' }, people: [MIRA], shot: {}, wildcards: LISTS, seed: 77 });
    const e = reviseImagePrompt(r, `${r.prompt} Outside, __weather__.`);
    assert.equal(e.wildcards.length, 1);
    assert.ok(e.prompt.endsWith(`Outside, ${e.wildcards[0].pick}.`));
    assert.equal(reviseImagePrompt(r, `${r.prompt} Outside, __weather__.`).prompt, e.prompt, 'same seed, same pick');
    assert.throws(() => reviseImagePrompt(r, `${r.prompt} __fog__`), /no wildcard list "fog"/);
    assert.deepEqual(reviseImagePrompt(r, `${r.prompt} __weather__`, { wildcards: { weather: ['a pale sky'] } }).warnings, [], 'FLUX has no exaggeration practice');
    const q = buildImagePrompt({ profiles, model: 'qwenedit', job: 'one_known', scene: { place: 'a kitchen' }, people: [MIRA], shot: {}, wildcards: LISTS, seed: 77 });
    const qe = reviseImagePrompt(q, `${q.prompt} __weather__`, { wildcards: { weather: ['a pale sky'] } });
    assert.ok(qe.prompt.endsWith('a pale sky'));
    assert.match(qe.warnings[0], /"pale", which her ratings found this model draws exaggerated/);
});

test('a wildcard file is saved with a warning for a line that names a story name; only a bad name or an empty list is refused', () => {
    const good = checkWildcardList('light', TEXTS['light.txt']);
    assert.deepEqual([good.ok, good.options.length, good.warnings], [true, 3, []]);
    const mixed = checkWildcardList('mood', 'calm\nsmooth skin\nno lamps\nMira by the fire\ncafé light\n', { names: ['Mira'] });
    assert.deepEqual([mixed.ok, mixed.options.length, mixed.problems], [true, 5, []]);
    assert.deepEqual(mixed.warnings, [{ line: 4, message: 'It names "Mira", a story name; image prompts leave story names out.' }]);
    assert.match(checkWildcardList('bad name', 'x').problems[0].message, /letters, digits/);
    assert.match(checkWildcardList('empty', '# none').problems[0].message, /at least one option/);
});

test('loadWildcardFolder reads every .txt file in a folder it is given', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ri-wildcards-'));
    try {
        for (const [f, t] of Object.entries(TEXTS)) writeFileSync(join(dir, f), t);
        writeFileSync(join(dir, 'notes.md'), 'not a list');
        const lists = await loadWildcardFolder(dir);
        assert.deepEqual(lists, LISTS);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
