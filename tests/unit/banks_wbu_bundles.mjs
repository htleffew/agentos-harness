import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..');
const readBank = file => JSON.parse(fs.readFileSync(path.join(root, 'src/banks', file), 'utf8'));

globalThis.SillyTavern = { getContext: () => ({ extensionSettings: {}, chatMetadata: {}, getCurrentChatId: () => 'banks fixture' }) };

const banks = await import(pathToFileURL(path.join(root, 'src/banks.js')).href);
const bundles = await import(pathToFileURL(path.join(root, 'src/style-bundles.js')).href);
const diagnostics = await import(pathToFileURL(path.join(root, 'src/prose-diagnostics.js')).href);

const ready = banks.loadShipped(async file => readBank(file));

const OVERRIDES = ['stance.wb.vessel-soul', 'stance.wb.active-persona', 'stance.wb.director'];
const NEW_AXES = {
    dialogue_dynamics: ['Subtext War', 'Predatory', 'Stonewalling', 'Mismatched'],
    environment_stance: ['Mirroring', 'Indifferent', 'Hostile'],
    temporal_perception: ['Dilated', 'Real-Time', 'Elliptical'],
    sensory_dominance: ['Visceral', 'Acoustic', 'Tactile', 'Visual'],
    tonal_volatility: ['Stable', 'Shifting', 'Whiplash'],
};
const NEW_TONES = ['Banal', 'Clinical', 'Eerie', 'Gothic', 'Melodramatic', 'Mythic', 'Noir', 'Nostalgic', 'Adaptive'];
const BUNDLE_IDS = ['gritty-realism', 'grimdark-comedy', 'cosmic-dread', 'deadpan-absurdist', 'cozy-slice-of-life', 'slow-burn-noir', 'heroic-fantasy'];
const BUNDLE_DIMS = ['tone', 'tonal_volatility', 'distance', 'dialogue_dynamics', 'environment_stance', 'persistence'];

test('the three agency overrides in stance.json are tagged and filtered by default', async () => {
    await ready;
    const stance = readBank('stance.json');
    for (const id of OVERRIDES) {
        const item = stance.items.find(it => it.id === id);
        assert.ok(item, `${id} ships in stance.json`);
        assert.equal(item.userAgencyOverride, true, `${id} carries userAgencyOverride`);
    }
    const byDefault = banks.bankItems('stance').map(it => it.id);
    for (const id of OVERRIDES) assert.ok(!byDefault.includes(id), `${id} stays out of the default items`);
    assert.ok(byDefault.includes('stance.wb.roleplay'), 'the plain Roleplay stance stays in the default items');
    const explicit = banks.bankItems('stance', { includeAgencyOverrides: true }).map(it => it.id);
    for (const id of OVERRIDES) assert.ok(explicit.includes(id), `${id} comes back with includeAgencyOverrides`);
    const book = banks.bookFromShipped();
    banks.setBankData(book);
    assert.ok(!banks.bankItems('stance').map(it => it.id).includes('stance.wb.vessel-soul'), 'the filter also holds for her book');
    assert.ok(banks.bankItems('stance', { includeAgencyOverrides: true }).every(it => OVERRIDES.filter(id => it.id === id).length === 1 || !OVERRIDES.includes(it.id)), 'her book keeps the override items reachable');
    banks.setBankData(null);
});

test('stake.json ships at least 15 concrete narrative stakes', () => {
    const stake = readBank('stake.json');
    assert.ok(stake.items.length >= 15, `stake.json holds ${stake.items.length} items`);
    assert.equal(new Set(stake.items.map(it => it.id)).size, stake.items.length, 'stake.json repeats an id');
    for (const it of stake.items) {
        assert.ok(String(it.label).trim() && String(it.text).trim(), `${it.id} is empty`);
        for (const field of ['author', 'work', 'file', 'block']) assert.ok(String(it.source?.[field] || '').trim(), `${it.id} source names no ${field}`);
    }
});

test('distance.json gains the Deep tier that bans filter verbs', () => {
    const distance = readBank('distance.json');
    const deep = distance.items.find(it => it.label === 'Deep');
    assert.ok(deep, 'distance.json holds the Deep tier');
    const text = String(deep.text).toLowerCase();
    for (const verb of ['saw', 'heard', 'felt', 'realized']) assert.ok(text.includes(verb), `the Deep tier does not ban ${verb}`);
});

test('tone.json carries the nine WBU tone additions', () => {
    const tone = readBank('tone.json');
    const labels = new Set(tone.items.map(it => it.label));
    for (const label of NEW_TONES) assert.ok(labels.has(label), `tone.json holds no ${label} tone`);
    assert.equal(new Set(tone.items.map(it => it.id)).size, tone.items.length, 'tone.json repeats an id');
});

test('the five new WBU axis banks parse cleanly with their design entries', () => {
    for (const [id, labels] of Object.entries(NEW_AXES)) {
        const bank = readBank(`${id}.json`);
        assert.equal(bank.id, id);
        assert.equal(bank.kind, 'style');
        assert.ok(bank.items.length > 0, `${id}.json ships no items`);
        assert.equal(new Set(bank.items.map(it => it.id)).size, bank.items.length, `${id}.json repeats an id`);
        const names = new Set(bank.items.map(it => it.label));
        for (const label of labels) assert.ok(names.has(label), `${id}.json holds no ${label} item`);
        for (const it of bank.items) {
            assert.ok(String(it.text).trim(), `${it.id} has no text`);
            for (const field of ['author', 'work', 'file', 'block']) assert.ok(String(it.source?.[field] || '').trim(), `${it.id} source names no ${field}`);
        }
    }
});

test('index.json lists the new banks and its counts match the files', () => {
    const index = readBank('index.json');
    assert.ok(index.version >= 3, `index.json is at version ${index.version}`);
    for (const id of Object.keys(NEW_AXES)) {
        const entry = index.banks.find(b => b.id === id);
        assert.ok(entry, `index.json lists ${id}`);
        assert.equal(entry.kind, 'style');
    }
    for (const entry of index.banks) {
        const bank = readBank(`${entry.id}.json`);
        assert.equal(entry.count, bank.items.length, `index.json counts ${entry.count} items for ${entry.id}, the bank holds ${bank.items.length}`);
    }
});

test('PRECEDENCE_RULE states the conflict order', () => {
    assert.equal(bundles.PRECEDENCE_RULE, 'explicit/violence > narrative distance > narrator tone > prose mechanics');
});

test('the seven curated style bundles map coherent settings across six banks', async () => {
    await ready;
    assert.equal(bundles.STYLE_BUNDLES.length, 7);
    assert.deepEqual(bundles.STYLE_BUNDLES.map(b => b.id).sort(), [...BUNDLE_IDS].sort());
    for (const bundle of bundles.STYLE_BUNDLES) {
        assert.ok(String(bundle.name).trim() && String(bundle.description).trim(), `${bundle.id} has no name or description`);
        assert.deepEqual(Object.keys(bundle.settings).sort(), [...BUNDLE_DIMS].sort(), `${bundle.id} maps the wrong dimensions`);
        assert.ok(!('stance' in bundle.settings), `${bundle.id} must not map narrator stance`);
        for (const [dim, itemId] of Object.entries(bundle.settings)) {
            const bank = banks.bankItems(dim, { includeAgencyOverrides: true });
            assert.ok(bank?.some(it => it.id === itemId), `${bundle.id} maps ${dim} to unknown item ${itemId}`);
            assert.ok(!OVERRIDES.includes(itemId), `${bundle.id} maps an agency override item`);
        }
    }
});

test('applyStyleBundle merges a bundle over the current settings without mutating them', () => {
    const bundle = bundles.STYLE_BUNDLES.find(b => b.id === 'slow-burn-noir');
    const current = { tone: 'tone.wb.neutral', distance: 'distance.wb.remote', custom: 'keep' };
    const merged = bundles.applyStyleBundle('slow-burn-noir', current);
    assert.equal(merged.tone, bundle.settings.tone);
    assert.equal(merged.distance, bundle.settings.distance);
    assert.equal(merged.environment_stance, bundle.settings.environment_stance);
    assert.equal(merged.custom, 'keep');
    assert.equal(merged.styleBundle, 'slow-burn-noir');
    assert.equal(current.tone, 'tone.wb.neutral', 'the current settings were mutated');
    assert.equal(current.distance, 'distance.wb.remote', 'the current settings were mutated');
    assert.throws(() => bundles.applyStyleBundle('no-such-bundle', {}), /Unknown style bundle/);
    const bare = bundles.applyStyleBundle('gritty-realism');
    assert.equal(bare.tone, bundles.STYLE_BUNDLES[0].settings.tone);
});

let id = 0;
const story = (mes, is_user = false) => ({ mes, is_user, send_date: `banks ${++id}`, name: is_user ? 'Player' : 'Nora', extra: {} });

const VIOLATION = 'She thought to herself about the choice. Marcus knew the gate was locked. His hands shook with fear. There was no doubt about it. For a long moment, the silence stretched. In the end, all was well again.';
const ALL = { resolution: true, omniscience: true, slop: true };
const LABELS = ['Neat wrap-up ending', 'Unshared knowledge stated as fact', 'Definitive assertion', 'Summarized thinking', 'Labeled physicality', 'Stalled moment'];

test('the Layer 4 prose discipline checks trigger on representative violations and stay silent when disabled', () => {
    const chat = [story('I wait by the gate.', true), story(VIOLATION)];
    const on = diagnostics.acceptProseDiagnostics(chat, 1, { discipline: ALL });
    const notes = on.notes.join('\n');
    for (const label of LABELS) assert.match(notes, new RegExp(label), `no note for ${label}`);
    const off = diagnostics.acceptProseDiagnostics(chat, 1, {});
    for (const label of LABELS) assert.doesNotMatch(off.notes.join('\n'), new RegExp(label), `${label} fired while disabled`);
    const partial = diagnostics.acceptProseDiagnostics(chat, 1, { discipline: { omniscience: true } });
    const partialNotes = partial.notes.join('\n');
    assert.match(partialNotes, /Unshared knowledge stated as fact/);
    for (const label of LABELS.filter(l => l !== 'Unshared knowledge stated as fact')) assert.doesNotMatch(partialNotes, new RegExp(label));
});

test('the discipline checks feed the existing guidance prompt through the same pattern registry', () => {
    const chat = [story('I wait by the gate.', true), story(VIOLATION)];
    const plan = diagnostics.prepareProseDiagnostics(chat, { mode: 'normal', avoid: '', discipline: ALL });
    assert.ok(plan, 'no guidance plan while the discipline checks fire');
    assert.match(plan.prompt, /End mid-tension/);
    const quiet = diagnostics.prepareProseDiagnostics(chat, { mode: 'normal', avoid: '' });
    assert.ok(!quiet || !LABELS.some(label => quiet.prompt.includes(label)), 'discipline guidance leaked while disabled');
});

const BANK_FILES = fs.readdirSync(path.join(root, 'src/banks')).filter(file => file.endsWith('.json') && file !== 'index.json');

test('no shipped bank item outside stance.json names a POV character or writes for {{user}}', () => {
    for (const file of BANK_FILES) {
        if (file === 'stance.json') continue;
        for (const it of readBank(file).items || []) {
            const text = String(it.text);
            assert.doesNotMatch(text, /POV character/i, `${it.id} still names a POV character`);
            assert.doesNotMatch(text, /\{\{user\}\}'s (?:thoughts|feelings|mind|inner life|actions|dialogue|words)\b/i, `${it.id} writes {{user}}'s mind or actions`);
            assert.doesNotMatch(text, /\b(?:write|speak|think|act|narrate) (?:for|as) \{\{user\}\}/i, `${it.id} writes for {{user}}`);
        }
    }
    const stance = readBank('stance.json');
    for (const id of OVERRIDES) assert.equal(stance.items.find(it => it.id === id)?.userAgencyOverride, true, 'stance.json keeps its agency overrides');
});

test('the WBU sanitizing pass points POV, distance, thoughts and register at {{char}}', () => {
    const expectChar = {
        'pov.json': ['pov.wb.1st-person', 'pov.wb.2nd-person', 'pov.wb.3rd-person', 'pov.wb.shifting-3rd-pov'],
        'distance.json': ['distance.wb.standard', 'distance.wb.close', 'distance.wb.free-indirect-discourse', 'distance.wbu.deep'],
        'thoughts.json': ['thoughts.wb.occasional', 'thoughts.wb.frequent', 'thoughts.wb.constant'],
        'register.json': ['register.wb.adaptive-based-on-protagonist'],
        'tone.json': ['tone.wbu.adaptive'],
    };
    for (const [file, ids] of Object.entries(expectChar)) {
        for (const it of readBank(file).items) {
            if (!ids.includes(it.id)) continue;
            assert.match(String(it.text), /\{\{char\}\}/, `${it.id} does not name {{char}}`);
            assert.doesNotMatch(String(it.text), /protagonist|POV character/i, `${it.id} still names a protagonist`);
        }
    }
    const tone = readBank('tone.json');
    assert.doesNotMatch(tone.items.find(it => it.id === 'tone.wb.absurdist').text, /POV character/i);
    for (const file of ['complication.json', 'twist.json']) {
        const item = readBank(file).items.find(it => it.id.endsWith('.wb.recontextualization'));
        assert.match(item.text, /a character's hidden flaw or past mistake/);
        assert.doesNotMatch(item.text, /\{\{user\}\}/);
    }
    const habits = readBank('habits.json');
    const side = habits.items.find(it => it.id === 'habits.wb.better-side-characters');
    assert.match(side.text, /The scene enters them mid-stream\./);
    assert.doesNotMatch(side.text, /protagonist/i);
    const world = habits.items.find(it => it.id === 'habits.wb.enhanced-world');
    assert.match(world.text, /whether or not \{\{user\}\} is watching/);
    assert.match(world.text, /independent of \{\{user\}\}/);
    assert.doesNotMatch(world.text, /protagonist/i);
});

test('the three new WBU items ship with their labels and the index counts follow', () => {
    const thoughts = readBank('thoughts.json');
    const sideThoughts = thoughts.items.find(it => it.id === 'thoughts.wbu.side-character-thoughts');
    assert.ok(sideThoughts, 'thoughts.wbu.side-character-thoughts is missing');
    assert.equal(sideThoughts.label, '(Optional) Show Side Character Thoughts');
    assert.equal(sideThoughts.text, 'You must show thoughts of non-player side characters in italics, never speaking or thinking for {{user}}.');
    const habits = readBank('habits.json');
    const dePositivity = habits.items.find(it => it.id === 'habits.wbu.de-positivity');
    assert.ok(dePositivity, 'habits.wbu.de-positivity is missing');
    assert.equal(dePositivity.label, 'De-positivity');
    assert.equal(dePositivity.text, 'Never soften characters, sugarcoat failures, or glaze {{user}} to be agreeable; deliver outcomes faithfully per character definitions and scene stakes.');
    const definitions = habits.items.find(it => it.id === 'habits.wbu.enhance-definitions');
    assert.ok(definitions, 'habits.wbu.enhance-definitions is missing');
    assert.equal(definitions.label, 'Enhance Definitions');
    assert.equal(definitions.text, "Supplement {{char}}'s established lore and personality details naturally where helpful while keeping Character Sheet definitions absolute.");
    for (const it of [sideThoughts, dePositivity, definitions]) {
        for (const field of ['author', 'work', 'file', 'block']) assert.ok(String(it.source?.[field] || '').trim(), `${it.id} source names no ${field}`);
    }
    const index = readBank('index.json');
    assert.equal(index.banks.find(b => b.id === 'thoughts').count, thoughts.items.length);
    assert.equal(index.banks.find(b => b.id === 'habits').count, habits.items.length);
});
