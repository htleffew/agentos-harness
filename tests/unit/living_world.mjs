import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Living World (W3-1C): the V7.132 pools, the Light Mode roller, the mode picker, the
// dialogue state cue, the lazy World Info book, and the pacing gate. The fake host is installed before
// any test body runs, so store.js and pacing.js read it instead of a live SillyTavern.

const KEY = 'roleplay_instructions';
const chat = [
    { is_user: true, mes: 'I challenge him to settle it.' },
    { is_user: false, mes: 'The duel ends fast.', extra: { [KEY]: { items: [{ name: 'the duel', big: true, status: 'done' }] } } },
    { is_user: false, mes: 'A quiet afternoon follows.' },
];
const hostContext = {
    extensionSettings: { [KEY]: {
        pace: { quiet: 3, silent: 4, phasesOn: true, phases: [{ name: 'Calm', from: 1, chance: 40, line: '' }] },
        check: { mode: 'full' },
    } },
    chat,
    chatMetadata: {},
    saveSettingsDebounced() {},
    getCurrentChatId: () => 'test-chat',
    name1: 'Heather', name2: 'Kade',
};
globalThis.SillyTavern = { getContext: () => hostContext };

const POOLS = ['mind', 'conduct', 'world', 'modulation', 'psychology', 'context'];
const TAGS = ['guarded', 'volatile', 'high-strain', 'silent', 'off-agenda', 'social'];
const readPool = file => JSON.parse(readFileSync(new URL(`../../src/banks/living-world/${file}`, import.meta.url), 'utf8'));

test('the six living-world pools parse, hold at least 100 entries, and deduplicate cleanly', () => {
    const pools = POOLS.map(id => readPool(`${id}.json`));
    const seen = new Set();
    let total = 0;
    for (const pool of pools) {
        assert.equal(typeof pool.id, 'string');
        assert.equal(typeof pool.name, 'string');
        assert.ok(Array.isArray(pool.items), `${pool.id} needs an items array`);
        assert.ok(pool.items.length >= 100, `${pool.id} has ${pool.items.length} items, the floor is 100`);
        const ids = new Set();
        for (const it of pool.items) {
            assert.equal(typeof it.id, 'string');
            assert.ok(it.id.length > 0);
            assert.equal(typeof it.text, 'string');
            assert.ok(it.text.trim().length >= 8, `${it.id} text is too short to be a spark`);
            assert.ok(!it.text.includes('{{user}}'), `${it.id} must not direct {{user}}`);
            assert.ok(!it.text.includes('{{char}}'), `${it.id} must stay character-neutral`);
            for (const tag of it.tags || []) assert.ok(TAGS.includes(tag), `${it.id} carries unknown tag "${tag}"`);
            assert.ok(!ids.has(it.id), `${it.id} repeats an id inside ${pool.id}`);
            ids.add(it.id);
            assert.ok(!seen.has(it.text), `${it.id} repeats the text of an entry in another pool`);
            seen.add(it.text);
        }
        total += pool.items.length;
    }
    assert.ok(total >= 3000, `the pools total ${total} entries, the floor is 3000`);
    assert.equal(pools.length, 6);
});

test('every affinity tag and pool sees use, so the state weighting has something to weigh', () => {
    const used = new Set();
    for (const id of POOLS) for (const it of readPool(`${id}.json`).items) for (const tag of it.tags || []) used.add(tag);
    for (const tag of TAGS) assert.ok(used.has(tag), `tag "${tag}" is never used`);
});

test('controller vocabulary stays in the bank and reads as story in a spark', async () => {
    const lw = await import('../../src/living-world.js');
    assert.equal(lw.cleanSpark('Two NPCs quietly disagree.'), 'Two people quietly disagree.');
    assert.equal(lw.cleanSpark("An NPC's reply is not evidence."), "A person's reply is not evidence.");
    assert.equal(lw.cleanSpark('Continues an exchange with a different NPC.'), 'Continues an exchange with a different person.');
    assert.equal(lw.cleanSpark('An internal thought in the diagnostic is not proof.'), 'An internal thought in the read is not proof.');
});

const lw = await import('../../src/living-world.js');
const reader = async file => readPool(file);

test('livingWorldMode picks the mode from the stored choice and the dice toggle', () => {
    const { livingWorldMode } = lw;
    assert.equal(livingWorldMode({}), 'light');
    assert.equal(livingWorldMode({}, { diceOn: true }), 'full-merged');
    assert.equal(livingWorldMode({}, { diceOn: true, enabled: false }), 'off');
    assert.equal(livingWorldMode({ livingWorld: 'full-manual' }, { diceOn: true }), 'full-manual');
    assert.equal(livingWorldMode({ livingWorld: 'full-manual' }, { diceOn: false }), 'full-manual');
    assert.equal(livingWorldMode({ livingWorld: 'off' }), 'off');
    assert.equal(livingWorldMode({ livingWorld: 'light' }, { diceOn: true }), 'full-merged');
});

test('rollLightSparks returns a short biased draw with wildcard slots from a second pool', async () => {
    await lw.loadLivingWorld(reader);
    const { rollLightSparks, livingWorldPools } = lw;
    assert.ok(livingWorldPools()?.size === 6);
    let rng = 0.42;
    const out = rollLightSparks({ temperament: 1, tension: 2, rng: () => (rng = (rng * 9301 + 49297) % 233280) / 233280 });
    assert.ok(out && typeof out.text === 'string');
    assert.ok(Array.isArray(out.ids) && out.ids.length >= 1 && out.ids.length <= 2);
    assert.ok(out.tokensEstimate > 0 && out.tokensEstimate <= 120, `tokensEstimate ${out.tokensEstimate} exceeds the cap`);
    const poolOf = id => POOLS.find(name => readPool(`${name}.json`).items.some(it => it.id === id));
    if (out.ids.length === 2) assert.notEqual(poolOf(out.ids[0]), poolOf(out.ids[1]), 'the two sparks come from different pools (wildcard slot)');
    assert.ok(out.text.split('\n').every(line => line.trim()));
});

test('rollLightSparks shifts weights toward high-strain sparks while strained, and honours recentIds', async () => {
    await lw.loadLivingWorld(reader);
    const { rollLightSparks } = lw;
    const hits = state => {
        let strained = 0;
        for (let i = 0; i < 300; i++) {
            const out = rollLightSparks(state);
            for (const id of out.ids) {
                const pool = POOLS.map(name => readPool(`${name}.json`)).flatMap(p => p.items).find(it => it.id === id);
                if ((pool.tags || []).includes('high-strain')) strained++;
            }
        }
        return strained;
    };
    const calm = hits({ temperament: 1, tension: 0, holdingBack: 'low' });
    const strained = hits({ temperament: 1.4, tension: 9, holdingBack: 'breaking' });
    assert.ok(strained > calm * 1.5, `strain bias failed: calm drew ${calm}, strained drew ${strained}`);
    const again = rollLightSparks({ temperament: 1, rng: () => 0.5 });
    const recent = rollLightSparks({ temperament: 1, rng: () => 0.5, recentIds: again.ids });
    for (const id of again.ids) assert.ok(!recent.ids.includes(id), 'recentIds must not repeat in the next draw');
});

test('dialogueStateCue returns one line for the dominant state and nothing without one', () => {
    const { dialogueStateCue } = lw;
    assert.equal(dialogueStateCue({}), '');
    assert.equal(dialogueStateCue({ anger: 0 }), '');
    const cue = dialogueStateCue({ anger: 3, fear: 9 });
    assert.equal(cue.split('\n').length, 1);
    assert.match(cue, /fear|Fear/);
    assert.match(dialogueStateCue({ anger: 9 }), /anger|Anger/);
    assert.match(dialogueStateCue({ drunk: true }), /[Dd]runk/);
    assert.match(dialogueStateCue({ lying: 5 }), /[Ll]ying/);
    assert.match(dialogueStateCue({ exhausted: 6 }), /[Ee]xhaust/);
    assert.match(dialogueStateCue({ seduction: 7 }), /[Ss]eduction/);
    assert.match(dialogueStateCue({ authority: 4 }), /[Aa]uthority/);
});

test('materializeLivingWorldBook writes the disabled book once and only when called', async () => {
    const { materializeLivingWorldBook, LIVING_WORLD_BOOK } = lw;
    const saved = [];
    let calls = 0;
    const booksApi = {
        findOwnedBook: async () => (calls++ ? 'RI Living World' : ''),
        loadBook: async name => ({ name, entries: {} }),
        createBook: async (name, book) => { saved.push({ name, book }); return name; },
        saveBook: async (name, book) => { saved.push({ name, book }); return book; },
    };
    const first = await materializeLivingWorldBook(booksApi);
    assert.equal(saved.length, 1, 'the book is written exactly once');
    assert.equal(first, LIVING_WORLD_BOOK);
    const book = saved[0].book;
    const entries = Object.values(book.entries);
    assert.equal(entries.length, 7, 'one disabled entry per pool plus the principles card');
    for (const entry of entries) {
        assert.equal(entry.disable, true, 'every entry ships disabled: the book sends nothing by itself');
        assert.ok(!entry.content.includes('{{user}}'), 'no entry writes for {{user}}');
    }
    const second = await materializeLivingWorldBook(booksApi);
    assert.equal(saved.length, 1, 'an existing book is left alone');
    assert.equal(second, LIVING_WORLD_BOOK);
});

test('the Tier 3 principles card stays opt-in, sized, and agency-safe', async () => {
    const { riCardList } = await import('../../src/preset-bank-ri.js');
    const { CORE_CONTROLLER_CARD } = lw;
    const tokens = Math.ceil(CORE_CONTROLLER_CARD.text.length / 4);
    assert.ok(tokens >= 280 && tokens <= 440, `card is ~${tokens} tokens, band is 280 to 440`);
    assert.ok(!CORE_CONTROLLER_CARD.text.includes('{{user}}') || !/write for \{\{user\}\}|act for \{\{user\}\}/i.test(CORE_CONTROLLER_CARD.text));
    const cards = riCardList({});
    const card = cards.find(c => c.id === CORE_CONTROLLER_CARD.id);
    assert.ok(card, 'the card rides the RI card list');
    assert.equal(card.on, false, 'the card is opt-in and ships off');
    assert.equal(card.text, CORE_CONTROLLER_CARD.text);
});

const pacing = await import('../../src/pacing.js');

test('pacingGate holds high-escalation sparks out during a quiet cooldown and passes them otherwise', () => {
    const { pacingGate, quietNow, phaseFor } = pacing;
    const sparks = [
        { id: 'a', tags: ['volatile'] },
        { id: 'b', tags: ['high-strain'] },
        { id: 'c', tags: ['off-agenda'] },
        { id: 'd', tags: [] },
    ];
    // The fake chat has a big completed event three replies back, so the cooldown window is open.
    const quiet = quietNow('reply');
    assert.ok(quiet && quiet.left >= 1, 'the fixture must open the quiet window');
    const gated = pacingGate({ n: 3, type: 'reply', sparks });
    assert.deepEqual(gated.quiet, quiet, 'pacingGate reads the same cooldown quietNow reports, with no second cooldown clock');
    assert.deepEqual(gated.sparks.map(s => s.id), ['c', 'd'], 'volatile and high-strain sparks stay out while the scene is quiet');
    const open = pacingGate({ n: 3, type: 'reply', sparks: [] });
    assert.equal(open.sparks.length, 0);
    const phase = phaseFor(3);
    assert.equal(gated.scale, phase.chance / 100, 'the phase chance scales Pressure rolls');
});

test('pacingGate returns the sparks unchanged when nothing is quiet and no phase is on', () => {
    const { pacingGate } = pacing;
    const saved = chat.splice(1, 1)[0];
    const pace = hostContext.extensionSettings[KEY].pace;
    const was = pace.phasesOn;
    pace.phasesOn = false;
    const sparks = [{ id: 'a', tags: ['volatile'] }];
    const gated = pacingGate({ n: 1, sparks });
    pace.phasesOn = was;
    chat.splice(1, 0, saved);
    assert.equal(gated.quiet, null);
    assert.deepEqual(gated.sparks, sparks);
    assert.equal(gated.scale, 1);
});

test('the Light Mode cue set carries the five missing WBU rules within the token cap', async () => {
    await lw.loadLivingWorld(reader);
    const cues = lw.CUES;
    assert.ok(cues && typeof cues === 'object', 'CUES is not exported');
    for (const key of ['subtext', 'revelation', 'nomenclature', 'autonomy', 'dialogue']) {
        assert.equal(typeof cues[key], 'string', `no ${key} cue`);
        assert.ok(cues[key].trim() && !cues[key].includes('\n'), `${key} is not one line`);
        assert.ok(!/\b(?:write|speak|think|act) for \{\{user\}\}/i.test(cues[key]), `${key} writes for {{user}}`);
    }
    assert.equal(Object.keys(cues).length, 9, 'the cue set keeps exactly the nine universal rules');
    const reached = new Set();
    let rng = 0.137;
    const next = () => (rng = (rng * 9301 + 49297) % 233280) / 233280;
    const states = [
        { temperament: 1, tension: 0, holdingBack: 'low' },
        { temperament: 1, tension: 6, holdingBack: 'rising' },
        { temperament: 1.4, tension: 9, holdingBack: 'breaking' },
        { temperament: 1.3, tension: 2 },
        { temperament: 0.6, tension: 1 },
    ];
    for (let i = 0; i < 600; i++) {
        const out = lw.rollLightSparks({ ...states[i % states.length], rng: next });
        assert.ok(out.tokensEstimate <= 120, `${out.tokensEstimate} tokens exceeds the cap`);
        for (const key of Object.keys(cues)) if (out.text.includes(cues[key])) reached.add(key);
    }
    for (const key of Object.keys(cues)) assert.ok(reached.has(key), `the ${key} cue is not reachable from a roll`);
});

test('the optional scene plan tone tag and the survival and currency fields stay opt-in', async () => {
    const { PROMPTS } = await import('../../src/prompts.js');
    assert.match(PROMPTS.planGuidance.text, /tag each bullet with its active tone/);
    const { allFields } = await import('../../src/cards/catalog.js');
    const fields = allFields();
    const expected = [
        ['characters.recovery', 'Recovery time', 'conditions'],
        ['characters.needs', 'Hunger / Thirst / Fatigue', 'conditions'],
        ['inventory.currency', 'Currency / Wealth', 'items'],
    ];
    for (const [key, label, section] of expected) {
        const hit = fields.find(entry => entry.key === key);
        assert.ok(hit, `${key} is missing from the catalog`);
        assert.equal(hit.field.label, label);
        assert.equal(hit.field.type, 'text');
        assert.equal(hit.field.owner, 'W4');
        assert.equal(hit.field.today, false, `${key} must start off`);
        assert.equal(hit.section.id, section);
    }
});
