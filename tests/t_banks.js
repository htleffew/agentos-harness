// B37: option banks, pools, pick counts, seeded rolls and roll records. Runs with node --test, no host needed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.join(__dirname, '..');
const extensionSettings = {};
globalThis.SillyTavern = { getContext: () => ({ extensionSettings, chat: [{ is_user: false, mes: 'The last reply.' }], saveSettingsDebounced() {} }) };
const load = rel => import(pathToFileURL(path.join(root, rel)).href);
const read = file => JSON.parse(fs.readFileSync(path.join(root, 'src/banks', file), 'utf8'));
const ROLLS = 1000;

let B; let E;
const ready = (async () => { B = await load('src/banks.js'); E = await load('src/events.js'); await B.loadShipped(async f => read(f)); })();

// B74: every shipped item is an author's own text; no shipped item may be marked ours. What it puts at stake ships
// its curated sixteen from the UX overhaul design notes, Section 13.5 (ratified 7 December 2026), which supersedes
// the 30 November answer that left the bank empty; every bank holds authors' items.
const isOurs = it => !!(it.source?.ours || it.source?.file === 'ours');

const category = (name, items, extra = {}) => E.newCategory(name, items, extra);
const roll = (ri, prev, seed, extra = {}) => E.rollEvent(ri, prev, { seed, ...extra });

test('every shipped item names its author, work, file and block', async () => {
    await ready;
    const index = read('index.json');
    for (const entry of index.banks) {
        const bank = read(`${entry.id}.json`);
        assert.ok(bank.items.length > 0, `${entry.id} is empty`);
        assert.equal(entry.count, bank.items.length, `index.json counts ${entry.count} items for ${entry.id}, the bank holds ${bank.items.length}`);
        for (const it of bank.items) {
            assert.ok(it.source && typeof it.source === 'object', `${it.id} has no source field`);
            assert.ok(String(it.text).trim() && String(it.label).trim(), `${it.id} is empty`);
            // Labels drop the presets' icons; the text stays exactly as the author wrote it, so only the label is checked.
            assert.doesNotMatch(it.label, /\p{Emoji_Presentation}|️/u, `${it.id} has an emoji in its label`);
            for (const field of ['author', 'work', 'file', 'block']) assert.ok(String(it.source[field] || '').trim(), `${it.id} source names no ${field}`);
        }
        assert.equal(new Set(bank.items.map(i => i.id)).size, bank.items.length, `${entry.id} repeats an id`);
    }
    const sources = new Set(index.banks.flatMap(b => read(`${b.id}.json`).items.map(i => i.source.work)));
    for (const work of ["Pura's Director Preset 16.0", "Writer's Block Unlimited 2.1", 'HawThorne V3, loadout General', "Writer's Workbench", 'From AI anti-slop to a classic writer (LoreBary plugin)']) assert.ok(sources.has(work), `no item from ${work}`);
    const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
    for (const name of ['Pura', 'bell333', 'Deiomo', "Writer's Block Unlimited", 'HawThorne']) assert.match(readme, new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), `the README credits name no ${name}`);
    assert.doesNotMatch(readme, /\| Roleplay Instructions \| ours \|/, 'the README credits still carry an ours row');
});

test('no shipped item is marked ours', async () => {
    await ready;
    const holding = read('index.json').banks.map(b => [b.id, read(`${b.id}.json`).items.filter(isOurs).length]).filter(([, n]) => n);
    assert.deepEqual(holding, [], `these banks hold lines marked ours: ${holding.map(([id, n]) => `${id} (${n})`).join(', ')}`);
});

test('the five banks no author wrote are seeded with copies of the nearest authors\' items, and stakes ship the curated sixteen', async () => {
    await ready;
    const ids = id => read(`${id}.json`).items.map(it => it.id);
    const tail = id => id.split('.').slice(1).join('.');
    const copied = (to, from) => {
        const there = new Map(read(`${from}.json`).items.map(it => [tail(it.id), it]));
        const mine = read(`${to}.json`).items.filter(it => there.has(tail(it.id)));
        for (const it of mine) {
            const src = there.get(tail(it.id));
            assert.deepEqual([it.label, it.text, it.source, it.tags], [src.label, src.text, src.source, src.tags], `${it.id} differs from ${src.id}`);
            assert.equal(it.gate, undefined, `${it.id} kept a gate`);
        }
        return mine.length;
    };
    assert.equal(copied('constraint', 'rule'), read('rule.json').items.length);
    assert.ok(ids('constraint').includes('constraint.pura.constraint-introduced') && ids('constraint').includes('constraint.pura.tightened-constraint'));
    const heavy = read('subtext.json').items.filter(it => it.gate?.tier === 'heavy').length;
    assert.equal(copied('twist', 'subtext'), heavy);
    for (const id of ['twist.pura.information-rupture', 'twist.pura.character-rupture', 'twist.wb.recontextualization', 'twist.wb.discovery']) assert.ok(ids('twist').includes(id), id);
    assert.equal(copied('pacing', 'pace'), read('pace.json').items.length);
    assert.equal(copied('pacing', 'engine'), 3);
    assert.equal(copied('mood', 'lens'), read('lens.json').items.length);
    assert.equal(read('mood.json').items.length, read('lens.json').items.length);
    assert.equal(read('stake.json').items.length, 16);
    // The stakes bank carries the curated Section 13.5 items, so the entry ships text and a roll can put a stake in the event.
    const book = B.bookFromShipped();
    assert.ok(Object.values(book.entries).find(e => e.extensions.ri.dim === 'stake').content.length > 0);
    const ev = E.newEvent('Stakes');
    const stakeTexts = new Set(read('stake.json').items.map(it => it.text));
    let fired = 0; let stakesSeen = 0;
    for (let s = 0; s < 50; s++) {
        const r = E.rollEvent(ev, null, { seed: s, reply: 20 });
        if (!r) continue;
        fired++;
        for (const p of r.parts) if (p.name === E.STAKES_NAME) {
            stakesSeen++;
            for (const t of p.items) assert.ok(stakeTexts.has(t), `a stakes part text is not a shipped stake: ${t}`);
        }
    }
    assert.ok(fired > 0 && stakesSeen > 0, 'a Stakes event roll puts a shipped stake in the event');
});

test('a shipped update removes ours lines she left alone, keeps one she edited, and adds the authors\' lines as new', async () => {
    await ready;
    try { await updateCase(); } finally { await B.loadShipped(async f => read(f)); }
});

async function updateCase() {
    const ours = (id, text) => ({ id, label: text, text, source: { author: 'Roleplay Instructions', work: 'Roleplay Instructions', file: 'ours', ours: true } });
    const pura = (id, text) => ({ id, label: text, text, source: { author: 'Pura (platberlitz)', work: "Pura's Director Preset 16.0", file: 'pura.json', block: 'Genre Randomiser' } });
    const kept = pura('tone.pura.kept', 'an author line she already has');
    const before = { version: 1, banks: [{ id: 'tone', name: 'Tone', kind: 'both', items: [ours('tone.ours.a', 'line a'), ours('tone.ours.b', 'line b'), ours('tone.ours.c', 'line c'), kept] }] };
    const book = B.bookFromShipped(B.setShipped(before));
    const toneEntry = () => Object.values(book.entries).find(e => e.extensions.ri.dim === 'tone');
    const entry = () => toneEntry().extensions.ri;
    B.setBankItems(book, 'tone', entry().items.map(i => (i.id === 'tone.ours.b' ? { ...i, text: 'line b in her words' } : i)));
    const retired = Object.fromEntries(before.banks[0].items.filter(isOurs).map(it => [it.id, B.itemPrint(it)]));
    const after = { version: 2, retired, banks: [{ id: 'tone', name: 'Tone', kind: 'both', items: [kept, pura('tone.pura.fresh', 'a line from the author')] }] };
    const changed = B.mergeShipped(book, B.setShipped(after));
    const items = entry().items;
    assert.ok(!items.some(i => i.id === 'tone.ours.a' || i.id === 'tone.ours.c'), 'an ours line she left alone stayed');
    assert.equal(items.find(i => i.id === 'tone.ours.b')?.text, 'line b in her words', 'the line she edited was lost');
    assert.equal(items.find(i => i.id === 'tone.pura.fresh')?.new, true, 'the author line came without the new tag');
    assert.ok(!items.find(i => i.id === 'tone.pura.kept').new, 'an item she already had was tagged new');
    assert.equal(changed, 3);
    assert.ok(!toneEntry().content.includes('line a'), 'the plain list still sends a removed line');
    assert.equal(B.mergeShipped(book, B.shippedBanks()), 0, 'a second run changed the book again');
    // An item turned off or weighted counts as edited too.
    const off = B.bookFromShipped(B.setShipped(before));
    B.setBankItems(off, 'tone', Object.values(off.entries)[0].extensions.ri.items.map(i => (i.id === 'tone.ours.a' ? { ...i, on: false } : i.id === 'tone.ours.c' ? { ...i, bias: 4 } : i)));
    B.mergeShipped(off, B.setShipped(after));
    assert.deepEqual(Object.values(off.entries)[0].extensions.ri.items.filter(isOurs).map(i => i.id).sort(), ['tone.ours.a', 'tone.ours.c']);
    // A reworded author line she left alone takes the new wording, tagged new.
    const old = pura('tone.pura.reworded', 'Label: the author line');
    const was = B.bookFromShipped(B.setShipped({ version: 1, banks: [{ id: 'tone', name: 'Tone', kind: 'both', items: [old] }] }));
    B.mergeShipped(was, B.setShipped({ version: 2, retired: { [old.id]: B.itemPrint(old) }, banks: [{ id: 'tone', name: 'Tone', kind: 'both', items: [{ ...old, text: 'the author line' }] }] }));
    const swapped = Object.values(was.entries)[0].extensions.ri.items[0];
    assert.equal(swapped.text, 'the author line');
    assert.equal(swapped.new, true);
}

test('the shipped fingerprints name only items that are gone, reworded, or still marked ours', async () => {
    await ready;
    const index = read('index.json');
    assert.ok(Object.keys(index.retired || {}).length > 0);
    const now = new Map(index.banks.flatMap(b => read(`${b.id}.json`).items.map(it => [it.id, it])));
    for (const [id, print] of Object.entries(index.retired)) {
        const it = now.get(id);
        if (it) assert.ok(isOurs(it) || B.itemPrint(it) !== print, `${id} is retired but ships unchanged`);
    }
    for (const it of now.values()) if (isOurs(it)) assert.ok(index.retired[it.id], `${it.id} is marked ours but has no fingerprint`);
    // Every one of the 301 ours lines version 1 shipped has a fingerprint, so an update takes her untouched copies out.
    assert.equal(Object.keys(index.retired).filter(id => id.includes('.ours.')).length, 301);
    for (const id of ['stance.pura.in-the-style-of-albert-camus', 'driver.ours.item', 'distance.hw.authored-narrator', 'distance.hw.objective', 'habits.bell.what-stays-under-the-water']) assert.ok(index.retired[id], `${id} has no fingerprint`);
});

// Her rule: "If it has an author's name, then identify it as belonging to the author block." The names are the
// authors the shipped banks have ever named; Paivio is a psychologist, so his habit stays in Writing habits.
const AUTHOR_NAMES = /\b(In the style of|Camus|Kafka|Ligotti|Hemingway|Maupassant|McCarthy|Dickens|Easton Ellis|Lemony Snicket|Pratchett|Douglas Adams)\b/;

test('an item that names an author lives only in Author\'s style', async () => {
    await ready;
    const index = read('index.json');
    const author = read('author.json').items;
    assert.equal(author.length, 11);
    assert.ok(author.every(it => AUTHOR_NAMES.test(it.text)));
    for (const id of ['author.hw.authored-narrator', 'author.hw.objective', 'author.bell.what-stays-under-the-water']) assert.ok(author.some(it => it.id === id), id);
    for (const b of index.banks.filter(x => x.id !== 'author')) {
        for (const it of read(`${b.id}.json`).items) assert.doesNotMatch(`${it.label} ${it.text}`, AUTHOR_NAMES, `${it.id} names an author outside Author's style`);
    }
    assert.ok(read('stance.json').items.every(it => !it.id.startsWith('stance.pura.')));
    assert.ok(read('habits.json').items.some(it => /Paivio/.test(it.text)), 'the Paivio habit left Writing habits');
});

test('who drives an event is an event setting in code; the roll still draws an origin', async () => {
    await ready;
    const index = read('index.json');
    assert.ok(!index.banks.some(b => b.id === 'driver'), 'the banks index still lists the driver bank');
    assert.ok(!fs.existsSync(path.join(root, 'src/banks/driver.json')));
    assert.deepEqual(index.dropped, ['driver']);
    assert.equal(E.DRIVERS.length, 5);
    const drive = E.defaultCategories().find(c => c.driver);
    assert.equal(drive.bank, '');
    assert.deepEqual(drive.items.map(i => i.id), E.DRIVERS.map(d => d.id));
    const ev = E.newEvent('Origins');
    const origins = new Map();
    for (let s = 0; s < 400; s++) {
        const r = E.rollEvent(ev, null, { seed: s, reply: 20 });
        if (!r) continue;
        const part = r.parts.find(p => p.catId === ev.categories.find(c => c.driver).id);
        assert.ok(part && E.DRIVERS.some(d => d.id === part.ids[0]), `seed ${s}: no driver drawn`);
        assert.equal(r.state.origin, E.DRIVERS.find(d => d.id === part.ids[0]).from, `seed ${s}: the origin does not match the driver`);
        origins.set(r.state.origin, (origins.get(r.state.origin) || 0) + 1);
    }
    assert.deepEqual([...origins.keys()].sort(), ['char', 'other', 'world']);
    // A set saved before B74 links the list to the old driver bank; with no such bank it reads the origins in code.
    const old = { ...ev, categories: ev.categories.map(c => (c.driver ? { ...c, bank: 'driver', items: [] } : c)) };
    assert.deepEqual(E.liveCategory(old.categories.find(c => c.driver)).items.map(i => i.id), E.DRIVERS.map(d => d.id));
    const r = E.rollEvent(old, null, { seed: 7, reply: 20 });
    assert.ok(['char', 'other', 'world'].includes(r.state.origin));
});

test('an update moves untouched writer voices to Author\'s style and drops the untouched driver bank', async () => {
    await ready;
    try {
        const voice = { id: 'stance.pura.camus', label: 'In the style of Albert Camus', text: 'In the style of Albert Camus: a voice.', source: { author: 'Pura (platberlitz)', work: 'w', file: 'f', block: 'Voice: Randomised' } };
        const mode = { id: 'stance.wb.mode', label: 'Mode', text: 'a narrative mode', source: { author: 'w', work: 'w', file: 'f', block: 'Mode' } };
        const ours = id => ({ id, label: id, text: `line ${id}`, source: { author: 'Roleplay Instructions', work: 'Roleplay Instructions', file: 'ours', ours: true } });
        const before = { version: 1, banks: [{ id: 'stance', name: 'Narrator stance', kind: 'style', items: [voice, mode] }, { id: 'author', name: "Author's style", kind: 'style', items: [ours('author.ours.a')] },
            { id: 'driver', name: 'Who drives it', kind: 'event', items: [ours('driver.ours.a'), ours('driver.ours.b')] }] };
        const retired = Object.fromEntries([voice, ours('author.ours.a'), ours('driver.ours.a'), ours('driver.ours.b')].map(it => [it.id, B.itemPrint(it)]));
        const after = { version: 2, dropped: ['driver'], retired, banks: [{ id: 'stance', name: 'Narrator stance', kind: 'style', items: [mode] },
            { id: 'author', name: "Author's style", kind: 'style', items: [{ ...voice, id: 'author.pura.camus', label: 'Camus' }] }] };
        const dims = book => Object.values(book.entries).map(e => e.extensions.ri.dim).sort();
        const items = (book, dim) => Object.values(book.entries).find(e => e.extensions.ri.dim === dim)?.extensions.ri.items || [];
        const untouched = B.bookFromShipped(B.setShipped(before));
        B.mergeShipped(untouched, B.setShipped(after));
        assert.deepEqual(items(untouched, 'stance').map(i => i.id), ['stance.wb.mode']);
        assert.deepEqual(items(untouched, 'author').map(i => [i.id, !!i.new]), [['author.pura.camus', true]]);
        assert.deepEqual(dims(untouched), ['author', 'stance'], 'the untouched driver bank stayed');
        const edited = B.bookFromShipped(B.setShipped(before));
        B.setBankItems(edited, 'driver', items(edited, 'driver').map(i => (i.id === 'driver.ours.b' ? { ...i, text: 'her own driver' } : i)));
        B.setBankItems(edited, 'stance', items(edited, 'stance').map(i => (i.id === voice.id ? { ...i, text: 'her own voice' } : i)));
        B.mergeShipped(edited, B.setShipped(after));
        assert.deepEqual(items(edited, 'driver').map(i => i.text), ['her own driver']);
        assert.equal(items(edited, 'stance').find(i => i.id === voice.id)?.text, 'her own voice');
        assert.equal(B.mergeShipped(edited, B.shippedBanks()), 0);
    } finally { await B.loadShipped(async f => read(f)); }
});

test('adult banks ship off: flagged, hidden from the default choices, never linked by default', async () => {
    await ready;
    const adult = read('index.json').banks.filter(b => b.adult);
    assert.ok(adult.length >= 1);
    assert.ok(!B.bankChoices('event').some(b => b.adult));
    assert.ok(B.bankChoices('event', { adult: true }).some(b => b.adult));
    const linked = [...E.defaultCategories(), ...E.defaultStyleCategories()].map(c => c.bank);
    assert.ok(!linked.some(id => adult.some(a => a.id === id)));
});

test('first use makes one disabled entry per dimension; her edits survive an update that adds new items', async () => {
    await ready;
    const shipped = B.shippedBanks();
    const book = B.bookFromShipped(shipped);
    const entries = Object.values(book.entries);
    assert.equal(entries.length, shipped.banks.size);
    assert.ok(entries.every(e => e.disable === true && e.extensions.ri.type === 'bank'));
    assert.ok(entries.every(e => e.content.startsWith('{{random::') || (!e.extensions.ri.items.length && e.content === '')));
    const tone = entries.find(e => e.extensions.ri.dim === 'tone');
    const [first, second] = tone.extensions.ri.items;
    B.setBankItems(book, 'tone', tone.extensions.ri.items.filter(i => i.id !== second.id).map(i => i.id === first.id ? { ...i, text: 'MY OWN WORDING', on: false } : i));
    const update = { version: shipped.version + 1, banks: [...shipped.banks.values()].map(b => b.id === 'tone' ? { ...b, items: [...b.items, { id: 'tone.x.brand-new', label: 'Brand new', text: 'brand new tone', source: { author: 'x', work: 'x', file: 'x.json', block: 'x' } }] } : b) };
    const added = B.mergeShipped(book, B.setShipped(update));
    assert.equal(added, 1);
    const after = Object.values(book.entries).find(e => e.extensions.ri.dim === 'tone').extensions.ri.items;
    assert.equal(after.find(i => i.id === first.id).text, 'MY OWN WORDING');
    assert.equal(after.find(i => i.id === first.id).on, false);
    assert.ok(!after.some(i => i.id === second.id), 'a removed shipped item came back');
    assert.equal(after.find(i => i.id === 'tone.x.brand-new').new, true);
    assert.equal(B.mergeShipped(book, B.shippedBanks()), 0);
    B.setShipped({ version: shipped.version, banks: [...shipped.banks.values()], retired: shipped.retired });
});

test('pools: none ticked draws from every item that is on, one ticked is fixed, several limit the draw', async () => {
    await ready;
    B.setBankData(B.bookFromShipped());
    const base = () => category('Tone', [], { bank: 'tone' });
    const items = B.bankItems('tone');
    const off = items[3].id;
    const book = B.bookFromShipped();
    B.setBankItems(book, 'tone', items.map(i => i.id === off ? { ...i, on: false } : i));
    B.setBankData(book);
    const none = base(); const seen = new Set();
    for (let s = 0; s < ROLLS; s++) { const r = roll({ type: 'event', categories: [none] }, null, s); assert.notEqual(r.parts[0].ids[0], off); seen.add(r.parts[0].ids[0]); }
    assert.equal(seen.size, items.length - 1, 'with none ticked every item that is on is drawn');
    const one = base(); one.pool = [items[5].id];
    for (let s = 0; s < ROLLS; s++) assert.deepEqual(roll({ type: 'event', categories: [one] }, null, s).parts[0].ids, [items[5].id]);
    const several = base(); several.pool = [items[1].id, items[2].id, items[7].id];
    const got = new Set();
    for (let s = 0; s < ROLLS; s++) { const id = roll({ type: 'event', categories: [several] }, null, s).parts[0].ids[0]; assert.ok(several.pool.includes(id)); got.add(id); }
    assert.equal(got.size, 3);
    B.setBankData(null);
});

test('pick counts draw different values, the whole pool when the count is larger, joined by the send rule', async () => {
    await ready;
    const cat = category('Tone', ['wry', 'tense', 'warm', 'cold', 'bright'], { count: 3 });
    for (let s = 0; s < ROLLS; s++) { const r = roll({ type: 'style', categories: [cat] }, null, s); assert.equal(new Set(r.parts[0].ids).size, 3); }
    const small = category('Tone', ['wry', 'tense'], { count: 5 });
    assert.equal(roll({ type: 'style', categories: [small] }, null, 1).parts[0].ids.length, 2);
    assert.equal(B.joinValues(['a', 'b'], 'together'), 'a and b');
    assert.equal(B.joinValues(['a', 'b', 'c'], 'together'), 'a, b and c');
    assert.equal(B.joinValues(['a', 'b'], 'beat'), 'one for each beat, in turn: a, then b');
    assert.equal(B.joinValues(['a', 'b'], 'paragraph'), 'one for each paragraph, in turn: a, then b');
    const beat = category('Tone', ['wry', 'tense', 'warm'], { count: 2, send: 'beat' });
    assert.match(roll({ type: 'style', categories: [beat] }, null, 3).text, /Tone: one for each beat, in turn: \w+, then \w+/);
    const held = category('Mood', ['a', 'b', 'c', 'd', 'e'], { count: 2, mode: 'keepRandom', keepMin: 3, keepMax: 3 });
    const ri = { type: 'style', categories: [held] };
    let prev = null; let first = null;
    for (let n = 0; n < 4; n++) { const r = roll(ri, prev, 100 + n); if (!first) first = r.parts[0].ids; else if (n < 3) assert.deepEqual(r.parts[0].ids, first, 'a held pick keeps all its values together'); prev = r.state; }
});

test('pools and counts save per set, survive a reload and an export and import, and recipes restore them', async () => {
    await ready;
    const make = (name, pool, count) => { const ev = E.newStyle(name); const c = ev.categories.find(x => x.bank === 'tone'); c.pool = pool; c.count = count; return ev; };
    const ids = B.bankItems('tone').map(i => i.id);
    const a = make('A', ids.slice(0, 2), 2); const b = make('B', ids.slice(5, 9), 3);
    const books = [a, b].map(ev => { const data = { entries: {} }; E.writeEvent(data, ev); return JSON.parse(JSON.stringify(data)); });
    const back = books.map(data => E.readEvent(E.findEventEntry(data, 'style'), 'x'));
    assert.deepEqual(back[0].categories.find(c => c.bank === 'tone').pool, ids.slice(0, 2));
    assert.equal(back[0].categories.find(c => c.bank === 'tone').count, 2);
    assert.deepEqual(back[1].categories.find(c => c.bank === 'tone').pool, ids.slice(5, 9));
    assert.equal(back[1].categories.find(c => c.bank === 'tone').count, 3);
    const recipe = E.snapshotSettings(back[0].categories);
    const tone = back[0].categories.find(c => c.bank === 'tone');
    tone.pool = []; tone.count = 1; tone.send = 'paragraph';
    E.loadSettings(back[0].categories, recipe);
    assert.deepEqual(tone.pool, ids.slice(0, 2));
    assert.equal(tone.count, 2);
    assert.equal(tone.send, 'beat');
});

test('prompt text is built in code: one line per category, none for an empty one, in her order; all fixed repeats exactly', async () => {
    await ready;
    const a = category('Second', ['beta'], { mode: 'keepFixed' }); a.fixed = a.items[0].id;
    const b = category('First', ['alpha'], { mode: 'keepFixed' }); b.fixed = b.items[0].id;
    const empty = category('Nothing', []);
    const ri = { type: 'event', categories: [b, empty, a] };
    const first = roll(ri, null, 1);
    assert.match(first.text, /built from these parts: First: alpha; Second: beta\./);
    assert.doesNotMatch(first.text, /Nothing/);
    let prev = first.state;
    for (let s = 2; s < 52; s++) { const r = roll(ri, prev, s); assert.equal(r.text, first.text); prev = r.state; }
    assert.equal(E.buildLine({ name: 'Tone', items: ['wry.', 'warm'], send: 'together', after: '' }), 'Tone: wry and warm');
});

test('a roll makes no network request: fetch and the route layer stay untouched across 1,000 rolls', async () => {
    await ready;
    let calls = 0;
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => { calls++; throw new Error('no network in a roll'); };
    const routing = await load('src/routing.js');
    const offRoute = routing.onChainResult(() => { calls++; });
    try {
        const ev = E.newEvent('Net'); const st = E.newStyle('Net style');
        st.categories.forEach(c => { if (!c.locked) c.on = true; });
        let pe = null; let ps = null;
        for (let s = 0; s < ROLLS; s++) {
            const r = E.rollEvent(ev, pe, { seed: s, reply: s + 1 }); if (r) { pe = r.state; assert.ok(!r.polish); }
            const t = E.rollEvent(st, ps, { seed: s, reply: s + 1 }); ps = t.state; assert.ok(!t.polish);
        }
    } finally { globalThis.fetch = realFetch; offRoute?.(); }
    assert.equal(calls, 0);
});

test('every roll keeps a record that a replay with its seed reproduces, and that keeps its values after a bank change', async () => {
    await ready;
    const ev = E.newEvent('Record');
    const r = E.rollEvent(ev, null, { seed: 4242, reply: 9 });
    const rec = r.roll;
    assert.equal(rec.seed, 4242);
    assert.equal(rec.reply, 9);
    assert.ok(rec.bank && Number.isInteger(rec.bank.v) && rec.bank.revs.situation >= 1);
    assert.ok(rec.cats.every(c => Array.isArray(c.pool) && Number.isInteger(c.count)));
    assert.equal(rec.drawn.length, r.parts.length);
    assert.ok(rec.drawn.every(d => d.ids.length && d.texts.length === d.ids.length));
    const again = E.replayRoll(ev, rec);
    assert.ok(E.sameDraw(rec, again.roll));
    assert.equal(again.text, r.text);
    for (let s = 0; s < 200; s++) { const x = E.rollEvent(ev, null, { seed: s }); assert.ok(E.sameDraw(x.roll, E.replayRoll(ev, x.roll).roll)); }
    const saved = JSON.parse(JSON.stringify(rec));
    const sit = ev.categories.find(c => c.bank === 'situation'); sit.pool = [B.bankItems('situation')[0].id];
    assert.deepEqual(saved.drawn, rec.drawn, 'the record keeps the values it drew');
    const changed = E.replayRoll({ ...ev, categories: ev.categories }, { ...rec, cats: rec.cats.filter(c => c.id !== sit.id) });
    assert.ok(changed);
});

test('never-together pairs and the active-category cap hold across 1,000 seeded rolls', async () => {
    await ready;
    const cats = [
        category('A', [['calm one', 'calm'], ['loud one', 'loud'], ['plain a', '']], { count: 2 }),
        category('B', [['calm two', 'calm'], ['loud two', 'loud'], ['plain b', '']], { count: 2 }),
        ...['C', 'D', 'E', 'F', 'G', 'H', 'I'].map(n => category(n, [`${n}1`, `${n}2`, `${n}3`])),
    ];
    const ri = { type: 'style', categories: cats, neverTogether: 'calm+loud', cap: 6 };
    let prev = null; const used = new Map();
    for (let s = 0; s < ROLLS; s++) {
        const r = roll(ri, prev, s);
        const tags = r.parts.flatMap(p => p.ids.map(id => cats.flatMap(c => c.items).find(i => i.id === id).tags));
        assert.ok(!(tags.includes('calm') && tags.includes('loud')), `roll ${s} put calm with loud`);
        assert.ok(r.parts.length <= 6, `roll ${s} used ${r.parts.length} categories`);
        for (const p of r.parts) used.set(p.catId, (used.get(p.catId) || 0) + 1);
        prev = r.state;
    }
    assert.equal(used.size, cats.length, 'every category gets a turn under the cap');
});

test('hidden subtext and ambient items keep their earliest reply, chance, duration, rest and the cap of two', async () => {
    await ready;
    const items = [
        { id: 'light', text: 'light', on: true, weight: 1, tags: '', gate: { reply: 12, die: 3, dur: [2, 3], rest: [10, 15] } },
        { id: 'mid', text: 'mid', on: true, weight: 1, tags: '', gate: { reply: 18, die: 2, dur: [2, 3], rest: [15, 20] } },
        { id: 'heavy', text: 'heavy', on: true, weight: 1, tags: '', gate: { reply: 28, die: 2, dur: [2, 3], rest: [25, 30] } },
        { id: 'amb', text: 'amb', on: true, weight: 1, tags: '', gate: { reply: 8, die: 1, dur: [1, 1], rest: [3, 6] } },
    ];
    const cat = E.newCategory('Hidden subtext', items, { gate: 'tier', gateMax: 2 });
    cat.items.forEach((it, i) => { it.gate = items[i].gate; it.id = items[i].id; });
    const ri = { type: 'event', categories: [cat] };
    let prev = null; const runs = new Map(); const lastEnd = new Map(); let firings = 0;
    for (let reply = 1; reply <= ROLLS; reply++) {
        const r = E.rollEvent(ri, prev, { seed: reply * 7, reply });
        const shown = r ? r.parts[0].ids : [];
        assert.ok(shown.length <= 2, `reply ${reply} had ${shown.length} active`);
        for (const it of items) {
            const on = shown.includes(it.id);
            if (on) assert.ok(reply >= it.gate.reply, `${it.id} before reply ${it.gate.reply}`);
            const run = runs.get(it.id) || 0;
            if (on) {
                if (!run && lastEnd.has(it.id)) assert.ok(reply - lastEnd.get(it.id) > it.gate.rest[0], `${it.id} rested too little`);
                if (!run) firings++;
                runs.set(it.id, run + 1);
            } else if (run) {
                assert.ok(run >= it.gate.dur[0] && run <= it.gate.dur[1], `${it.id} lasted ${run}`);
                runs.set(it.id, 0); lastEnd.set(it.id, reply - 1);
            }
        }
        prev = r ? r.state : prev && { ...prev, reply };
    }
    assert.ok(firings > 20);
});

test('polish is off by default, runs through the routed model when on, and falls back to the raw parts', async () => {
    await ready;
    assert.equal(E.readEvent({ uid: 0, extensions: { ri: { type: 'event', categories: [] } } }, 'x').polish, false);
    const ev = E.newEvent('Polish'); ev.polish = true;
    const rolled = E.rollEvent(ev, null, { seed: 5 });
    assert.equal(rolled.polish, true);
    const ok = await B.polishParts({ type: 'event', parts: rolled.parts, run: async o => ({ ok: true, text: `Smooth: ${o.user.length > 0}` }) });
    assert.deepEqual(ok, { ok: true, text: 'Smooth: true' });
    const slow = await B.polishParts({ type: 'event', parts: rolled.parts, timeoutMs: 30, run: () => new Promise(() => {}) });
    assert.equal(slow.ok, false);
    const item = { key: 'k', sentAs: 'system', version: 'RAW', text: 'RAW', parts: rolled.parts, polishWanted: true, polishType: 'event' };
    const failed = { ...item, key: 'f' };
    const notes = []; const texts = new Map(); const entries = new Map([['k', { content: 'RAW' }]]);
    let call = 0;
    await B.polishItems([item, failed], { entries, texts, lastScan: { items: [{ key: 'k', version: 'RAW' }] }, wrap: (s, t) => `[${t}]`, note: n => notes.push(n),
        run: async () => (call++ === 0 ? { ok: true, text: 'POLISHED' } : { ok: false, reason: 'error' }) });
    assert.equal(item.text, '[POLISHED]');
    assert.equal(entries.get('k').content, '[POLISHED]');
    assert.deepEqual(item.polished, { raw: 'RAW', text: 'POLISHED', ok: true });
    assert.equal(failed.version, 'RAW');
    assert.equal(failed.polished.ok, false);
    assert.equal(notes.length, 1);
    assert.equal(B.POLISH_MS, 8000);
});
