// Only entries authored by the player count as "your entries".
// The extension's modules run in Node on a host in SillyTavern's shape; the Cleanup call is a recorder that rules every
// pair it is sent a clash, so the test sees exactly which pairs go out.
//   node --test tests/t_own_entries.js
import assert from 'node:assert/strict';
import test from 'node:test';

const books = new Map();
const host = {
    chat: [], chatMetadata: {}, extensionSettings: {}, name1: 'Selka', name2: 'Vesk of Belmere', characters: [{ name: 'Vesk of Belmere' }], characterId: 0,
    getCurrentChatId: () => 'b78-chat', saveChat: async () => {}, saveSettingsDebounced() {}, saveMetadataDebounced() {}, saveMetadata() {},
    loadWorldInfo: async name => structuredClone(books.get(name) || null), saveWorldInfo: async (name, data) => { books.set(name, structuredClone(data)); },
    eventSource: { on() {} }, eventTypes: {}, getWorldInfoNames: () => [...books.keys()],
};
globalThis.SillyTavern = { getContext: () => host };
globalThis.toastr = { warning() {}, info() {}, error() {}, success() {} };

const F = await import('../src/memory/fold.js');
const S = await import('../src/memory/store.js');
const U = await import('../src/memory/upkeep.js');
const A = await import('../src/memory/additions.js');
const ST = await import('../src/st.js');
const FL = await import('../src/memory/flags.js');
const BW = await import('../src/memory/book-writer.js');
const AU = await import('../src/memory/authorship.js');
const SW = await import('../src/memory/story-world-book.js');

const t0 = Date.parse('2026-12-01T10:00:00Z');
let clock = t0;
function message(i, text, user = false) {
    const send_date = new Date(t0 + i * 60000).toISOString();
    return { name: user ? 'Selka' : 'Vesk of Belmere', is_user: user, mes: text, send_date, swipe_id: 0, swipes: [text], swipe_info: [{ send_date, extra: {} }], extra: {} };
}
function freshChat(replies = 4) {
    host.chat = [message(0, 'Vesk waits at the gatehouse of Elerian Keep.')];
    for (let r = 1; r <= replies; r++) host.chat.push(message(2 * r - 1, `I ask about turn ${r}.`, true), message(2 * r, `Reply ${r}: the column rides on.`));
    host.chatMetadata = { [F.MEMORY]: { v: 1, seq: 0, log: [], imported: true } };
    books.clear();
    const store = S.createStore({ chat: () => host.chat, meta: () => host.chatMetadata, chatId: () => host.getCurrentChatId(), save: async () => {}, now: () => (clock += 1000) });
    store.marks();
    return store;
}
const reply = r => 2 * r;
const view = () => F.fold(host.chat, host.chatMetadata, { cache: false });
const rec = (id, subject, text, extra = {}) => ({ id, kind: 'fact', subject, text, status: 'current', importance: 7, ...extra });
const file = (store, index, record) => store.recordOnReply(index, [{ op: 'add', record, origin: { type: 'capture', route: 'desktop' }, evidence: [{ quote: record.text.slice(0, 30) }] }]);
const entry = (uid, comment, key, content, extra = {}) => ({ ...structuredClone(BW.ENTRY_DEFAULTS), uid, displayIndex: uid, comment, key, content, ...extra });
const NIGHT = "Flint is Vesk's black destrier.";
const herBook = () => ({ entries: { 0: entry(0, 'Flint', ['Flint'], NIGHT) } });
const nightRecord = () => rec('flint-grey', 'Flint', "Flint is Vesk's grey destrier now.");
const refs = pairs => pairs.map(p => [p.a.ref, p.b.ref].join(' | ')).sort();

// ---------------------------------------------------------------- her own entries, exactly as before

test('her hand-written entries pair and flag exactly as before: her full text, the same pairs, the same flag text', () => {
    const records = [nightRecord()];
    const data = { entries: { 0: entry(0, 'Flint', ['Flint'], NIGHT), 1: entry(1, 'Flint, the horse', ['Flint'], 'Flint is a black horse that Vesk rides.'), 2: entry(2, 'Off', ['Flint'], 'Flint is white.', { disable: true }) } };
    const pairs = FL.entryPairs([{ name: 'Vesk book', data }], records);
    assert.deepEqual(refs(pairs), ['Vesk book#0 | Vesk book#1', 'Vesk book#0 | record:flint-grey', 'Vesk book#1 | record:flint-grey']);
    assert.equal(pairs.find(p => p.b.ref === 'record:flint-grey' && p.a.uid === 0).a.text, NIGHT, 'her entry goes out as she wrote it');
    assert.deepEqual(refs(FL.entryPairs([{ name: 'Vesk book', data }], records, { additions: [] })), refs(pairs), 'an empty additions log changes nothing');
    const clash = pairs.find(p => p.a.uid === 0 && p.b.record);
    const [flag] = FL.flagInputs([{ pair: clash.pair, ruling: 'clash' }], pairs, { type: 'upkeep', job: 'tidy' });
    assert.equal(flag.reason, 'The story contradicts your entry Flint.');
    assert.equal(flag.record.kind, FL.FLAG_KINDS.entryClash);
    assert.deepEqual(Object.keys(flag.record).sort(), ['a', 'b', 'kind', 'pair', 'subject']);
    const [dup] = FL.flagInputs([{ pair: pairs.find(p => !p.b.record).pair, ruling: 'duplicate' }], pairs, {});
    assert.equal(dup.reason, 'Your entries Flint and Flint, the horse say the same thing.');
});

// ---------------------------------------------------------------- each exclusion

test('a book the shared writer wrote (Story World, Tracker) is left out whatever it is called', () => {
    for (const kind of ['story-world', 'tracker']) {
        const data = BW.buildBook({ name: 'renamed', kind, entries: [{ id: 'flint', comment: 'Fact: Flint', key: ['Flint'], content: NIGHT }] });
        assert.deepEqual(FL.entryPairs([{ name: 'Renamed by hand', data }], [nightRecord()]), [], kind);
    }
});

test('the carry-over book: entries it wrote are left out, an entry she changed or added there counts as hers', () => {
    const data = BW.buildBook({ name: 'RI Carry-over, x', kind: 'carry-over', entries: [{ id: 'flint', comment: 'Flint', key: ['Flint'], content: NIGHT }, { id: 'gate', comment: 'Gate', key: ['Flint'], content: 'The gate of the keep is red.' }] });
    assert.deepEqual(FL.entryPairs([{ name: 'RI Carry-over, x', data }], [nightRecord()]), [], 'as written, nothing is hers');
    data.entries[1].content = "Flint is Vesk's black destrier, a gift from his father.";
    data.entries[3] = entry(3, 'Flint again', ['Flint'], 'Flint is the fastest horse in the column.');
    const pairs = FL.entryPairs([{ name: 'RI Carry-over, x', data }], [nightRecord()]);
    assert.ok(pairs.some(p => p.a.uid === 1 && p.b.record), 'the entry she changed is paired');
    assert.ok(pairs.every(p => p.a.uid !== 2 && p.b.uid !== 2), 'the untouched entry stays out');
    assert.equal(AU.entryAuthor({ name: 'RI Carry-over, x', data, entry: data.entries[3] }).by, AU.BY.you, 'the entry she added is hers');
});

test('an entry carrying the extension\'s marker in her own book is left out until she changes it', () => {
    const data = herBook();
    data.entries[1] = BW.makeBookEntry(1, { id: 'flint', comment: 'Fact: Flint', key: ['Flint'], content: "Flint is Vesk's black destrier and is lame." }, 'story-world');
    let pairs = FL.entryPairs([{ name: 'Vesk book', data }], [nightRecord()]);
    assert.ok(pairs.every(p => p.a.uid !== 1 && p.b.uid !== 1), 'the marked entry is not paired');
    data.entries[1].content = "Flint is Vesk's black destrier and is lame in the left foreleg.";
    pairs = FL.entryPairs([{ name: 'Vesk book', data }], [nightRecord()]);
    assert.ok(pairs.some(p => p.a.uid === 1), 'once she changes it, it is hers');
});

test('an entry the additions log says the extension added is left out until she edits it; a story event too', () => {
    const data = herBook();
    data.entries[1] = entry(1, 'Flint', ['Flint', 'the destrier'], "Flint is Vesk's grey destrier.");
    data.entries[2] = entry(2, 'Riders at the ford', ['Flint'], 'Riders wait for Flint at the ford.');
    const additions = [
        { id: 'a1', book: 'Vesk book', uid: 1, kind: 'entry', value: "Flint is Vesk's grey destrier.", keys: ['Flint', 'the destrier'], source: { mark: 'm', record: 'flint-grey' }, state: 'live' },
        { id: 'a2', book: 'Vesk book', uid: 2, kind: 'entry', value: 'Riders wait for Flint at the ford.', keys: ['Flint'], source: { mark: 'm', record: 'ch1' }, state: 'live', event: { chapter: 'ch1', seed: 's' } },
    ];
    let pairs = FL.entryPairs([{ name: 'Vesk book', data }], [nightRecord()], { additions });
    assert.ok(pairs.every(p => ![p.a.uid, p.b.uid].includes(1) && ![p.a.uid, p.b.uid].includes(2)), 'neither added entry is paired');
    assert.ok(pairs.some(p => p.a.uid === 0), 'her own entry still is');
    data.entries[1].content = "Flint is Vesk's grey destrier, bought at Fenbury.";
    pairs = FL.entryPairs([{ name: 'Vesk book', data }], [nightRecord()], { additions });
    assert.ok(pairs.some(p => p.a.uid === 1 || p.b.uid === 1), 'an added entry she edited is hers');
});

test('lines the extension appended to her entry stay out of the text that is compared', () => {
    const data = herBook();
    const line = " Since chapter 2: Flint is Vesk's grey destrier now.";
    data.entries[0].content = NIGHT + line;
    const additions = [{ id: 'a1', book: 'Vesk book', uid: 0, kind: 'line', value: line, source: { mark: 'm', record: 'flint-grey' }, state: 'live', chapter: 2 }];
    const pairs = FL.entryPairs([{ name: 'Vesk book', data }], [nightRecord()], { additions });
    const clash = pairs.find(p => p.b.record);
    assert.ok(clash, 'her entry is still paired with the record');
    assert.equal(clash.a.text, NIGHT, 'on her own text only');
    const only = { entries: { 0: entry(0, '', ['Flint'], line) } };
    assert.deepEqual(FL.entryPairs([{ name: 'Vesk book', data: only }], [nightRecord()], { additions }), [], 'an entry holding nothing but the extension\'s lines is not hers');
});

test('a Story World export: a new export is marked and left out; an entry she changes there is hers; an old export is known by its name', () => {
    const records = [nightRecord(), rec('gate', 'Gate', 'The gate is red.')];
    const copy = SW.standaloneBook({ current: records, records, byId: new Map(records.map(r => [r.id, r])) }, { chatName: 'Vesk - 2026-12-01@10h00m' });
    assert.match(copy.name, /^Story World export, Vesk - 2026-12-01@10h00m$/);
    assert.ok(AU.exportMarkerOf(copy.data), 'the book carries ri_export');
    assert.ok(Object.values(copy.data.entries).every(e => Object.keys(e.extensions).length === 0), 'no entry carries a marker');
    assert.ok(!copy.file.includes(BW.GENERATED), 'nor the generated marker');
    const asHers = AU.isExportName(copy.name) ? 'Flint notes' : copy.name;
    assert.deepEqual(FL.entryPairs([{ name: asHers, data: copy.data }], records), [], 'a marked export is left out even under another name');
    const uid = Object.values(copy.data.entries).find(e => e.content.includes('Flint')).uid;
    copy.data.entries[uid].content = "Flint is Vesk's black destrier, as I want him.";
    assert.ok(FL.entryPairs([{ name: asHers, data: copy.data }], records).some(p => p.a.uid === uid), 'an entry she changed in the export is hers');
    const old = { entries: { 0: entry(0, 'Fact: Flint', ['Flint'], "Flint is Vesk's black destrier.") } };
    assert.deepEqual(FL.entryPairs([{ name: 'Story World export, Vesk - 2026-11-20@09h00m', data: old }], records), [], 'an export saved before B78 is known by its name');
    assert.deepEqual(FL.entryPairs([{ name: 'Story World export, Vesk - 2026-11-20@09h00m (2)', data: old }], records), [], 'and a second copy of it');
    assert.equal(FL.entryPairs([{ name: 'Flint notes', data: old }], records).length > 0, true, 'the same entries in a book of hers are hers');
});

test('entries the older Story World filed by itself are left out', () => {
    const data = herBook();
    data.entries[1] = entry(1, 'Flint', ['Flint'], "[Character] Flint is Vesk's grey destrier.", { extensions: { ri: { v: 1, type: 'world', kind: 'character', auto: true } } });
    data.entries[2] = entry(2, 'Before', ['Flint'], "Flint was Vesk's black destrier.", { extensions: { ri: { v: 1, type: 'world', kind: 'chapter', rollup: true } } });
    data.entries[3] = entry(3, 'Flint by hand', ['Flint'], "[Character] Flint is Vesk's horse.", { extensions: { ri: { v: 1, type: 'world', kind: 'character' } } });
    const pairs = FL.entryPairs([{ name: 'Old world', data }], [nightRecord()]);
    const uids = new Set(pairs.flatMap(p => [p.a.uid, p.b.uid]));
    assert.ok(!uids.has(1) && !uids.has(2), 'auto and rollup entries stay out');
    assert.ok(uids.has(3) && uids.has(0), 'one she typed into the older Story World is hers');
});

// ---------------------------------------------------------------- Tidy sends only her pairs

test('a Tidy run sends only pairs of her own entries, and only those can become flags', async () => {
    const store = freshChat(4);
    await file(store, reply(2), nightRecord());
    const name = 'Vesk book';
    const data = herBook();
    data.entries[1] = entry(1, 'Flint', ['Flint', 'the destrier'], "Flint is Vesk's black destrier, shod in iron.");
    books.set(name, data);
    A.additionsLog(host.chatMetadata).push({ id: 'a1', book: name, uid: 1, kind: 'entry', value: "Flint is Vesk's black destrier, shod in iron.", keys: ['Flint', 'the destrier'], source: { mark: F.storedMark(host.chat[reply(1)]), record: 'old' }, state: 'live' });
    let sent = '';
    const runChainFn = async ({ user }) => {
        sent = user;
        const ids = [...user.matchAll(/^Pair (P\d+):/gm)].map(m => m[1]);
        return { ok: true, route: 'desktop', model: 'recorder', value: { clusters: [], entries: ids.map(pair => ({ pair, ruling: 'clash', reason: '' })) } };
    };
    await U.runTidy({ context: host, store, runChainFn, books: [{ name, data }] });
    assert.ok(sent.includes(`[${name}#0]`), 'her entry goes out');
    assert.ok(!sent.includes(`[${name}#1]`), 'the entry the extension added does not');
    const list = FL.reviewList(host.chat, host.chatMetadata, view());
    assert.equal(list.length, 1);
    assert.equal(list[0].mine.uid, 0);
    assert.equal(list[0].whose, AU.BY.you);
    assert.equal(list[0].reason, 'The story contradicts your entry Flint.');
});

// ---------------------------------------------------------------- flags already raised: taken off once, with Undo

test('flags already raised on entries the extension wrote leave the list once, with a reason; Put it back returns one, worded as not hers', async () => {
    const store = freshChat(4);
    await file(store, reply(2), nightRecord());
    const name = 'Vesk book';
    const data = herBook();
    data.entries[1] = entry(1, 'Flint', ['Flint'], "Flint is Vesk's black destrier, shod in iron.");
    books.set(name, data);
    A.additionsLog(host.chatMetadata).push({ id: 'a1', book: name, uid: 1, kind: 'entry', value: "Flint is Vesk's black destrier, shod in iron.", keys: ['Flint'], source: { mark: F.storedMark(host.chat[reply(1)]), record: 'old' }, state: 'live' });
    // the flags an earlier build raised: one on her entry, one on the entry the extension added
    const side = uid => ({ ref: `${name}#${uid}`, book: name, uid, title: 'Flint', text: data.entries[uid].content });
    const story = { ref: 'record:flint-grey', record: 'flint-grey', title: 'Flint', text: nightRecord().text, quote: '' };
    const raise = uid => ({ op: 'flag', target: [`${name}#${uid}`, 'record:flint-grey'], record: { kind: 'entry-clash', pair: `${name}#${uid}|record:flint-grey`, a: side(uid), b: story, subject: 'Flint' }, origin: { type: 'upkeep', job: 'tidy' }, reason: 'The story contradicts your entry Flint.' });
    await store.record([raise(0), raise(1)]);
    assert.equal(FL.reviewList(host.chat, host.chatMetadata, view()).length, 2);
    const first = await U.clearOwnFlags({ context: host, store });
    assert.equal(first.cleared, 1);
    let list = FL.reviewList(host.chat, host.chatMetadata, view());
    assert.deepEqual(list.map(r => r.mine.uid), [0], 'her own flag stays, the other leaves');
    assert.equal(list[0].reason, 'The story contradicts your entry Flint.', 'hers reads as before');
    const flagged = view().flags.length;
    const clears = FL.ownEntryClears(host.chat, host.chatMetadata, view());
    assert.equal(clears.length, 1);
    assert.ok(clears[0].counts);
    assert.equal(clears[0].reason, `The extension wrote Flint in ${name}, not you. The extension added this entry under Story may add to this book.`);
    assert.ok(!/\byour entry\b/i.test(clears[0].reason));
    const logged = host.chatMetadata[F.MEMORY].log.find(e => e.id === clears[0].revert);
    assert.equal(logged.op, 'revert', 'taken off by a revert entry, so nothing is deleted');
    assert.ok(host.chatMetadata[F.MEMORY].log.some(e => e.op === 'flag' && e.record?.a?.uid === 1), 'the flag entry itself is still in the log');
    assert.equal((await U.clearOwnFlags({ context: host, store })).cleared, 0, 'a second pass changes nothing');
    assert.equal(view().flags.length, flagged);
    // Put it back: the revert is reverted
    await store.revert(clears[0].revert, 'Put back on the review list.');
    list = FL.reviewList(host.chat, host.chatMetadata, view());
    const back = list.find(r => r.mine.uid === 1);
    assert.ok(back, 'the flag is back on the list');
    assert.equal(back.whose, AU.BY.extension);
    assert.ok(!/\byour entr/i.test(back.reason), `no "your entry" for an entry she did not write: ${back.reason}`);
    assert.equal(back.reason, 'The story contradicts the entry Flint.');
    assert.match(back.whoseNote, /^The extension wrote Flint/);
    assert.equal(FL.EXTENSION_ACTION_LABELS['edit-mine'], 'Edit the entry');
    assert.equal(FL.EXTENSION_ACTION_LABELS['keep-mine'], 'Keep the entry');
    assert.equal((await U.clearOwnFlags({ context: host, store })).cleared, 0, 'a flag she put back is not taken off again');
    assert.equal(FL.reviewList(host.chat, host.chatMetadata, view()).length, 2);
});

// ---------------------------------------------------------------- what happens instead: the extension's copies follow the records

test('the extension\'s own copies in her book follow the record that holds now; one she edited stays; a retired record takes its copy back', async () => {
    const store = freshChat(6);
    const name = 'Vesk book';
    const first = rec('flint-black', 'Flint', "Flint is Vesk's black destrier.");
    await file(store, reply(1), first);
    await file(store, reply(1), rec('gate-red', 'Ford', 'The ford at Fenbury is guarded.', { kind: 'place' }));
    const data = { entries: { 0: entry(0, 'Vesk', ['Vesk'], 'Vesk is a knight of Belmere.'), 1: entry(1, 'Ford', ['Ford'], 'The ford at Fenbury is guarded.') } };
    const lineText = A.lineValue("Flint is Vesk's black destrier.", 1);
    data.entries[0].content += lineText;
    books.set(name, data);
    await ST.adoptBook(name, 'memory');
    const mark = F.storedMark(host.chat[reply(1)]);
    const log = A.additionsLog(host.chatMetadata);
    log.push(
        { id: 'a1', book: name, uid: 0, kind: 'line', value: lineText, source: { mark, record: 'flint-black' }, state: 'live', chapter: 1 },
        { id: 'a2', book: name, uid: 1, kind: 'entry', value: 'The ford at Fenbury is guarded.', keys: ['Ford'], source: { mark, record: 'gate-red' }, state: 'live' },
    );
    // the story moves on: Flint is grey now (a supersede), and the ford record is retired
    await store.recordOnReply(reply(3), [{ op: 'supersede', target: ['flint-black'], record: rec('flint-grey', 'Flint', "Flint is Vesk's grey destrier now."), origin: { type: 'upkeep', job: 'tidy' } }]);
    const io = { loadBook: ST.loadBook, saveBook: ST.saveBook, allowed: (name, data) => ST.bookIdentity(name, data)?.purpose === 'memory', now: () => (clock += 1000) };
    let out = await A.refreshAdditions({ io, meta: host.chatMetadata, byId: view().byId });
    assert.equal(out.refreshed.length, 1);
    assert.equal(books.get(name).entries[0].content, `Vesk is a knight of Belmere.${A.lineValue("Flint is Vesk's grey destrier now.", 1)}`, 'the line now says what the story says; her text is untouched');
    assert.equal(log[0].holder, 'flint-grey');
    assert.equal(log[0].value, A.lineValue("Flint is Vesk's grey destrier now.", 1), 'Undo still finds the line');
    await store.recordOnReply(reply(4), [{ op: 'retire', target: ['gate-red'], origin: { type: 'upkeep', job: 'tidy' } }]);
    out = await A.refreshAdditions({ io, meta: host.chatMetadata, byId: view().byId });
    assert.equal(out.removed.length, 1);
    assert.equal(books.get(name).entries[1], undefined, 'the copy of a retired record is taken back');
    assert.equal(log[1].state, 'removed');
    assert.equal(log[1].note, 'its record was retired');
    // a copy she edited stays as her text
    await store.recordOnReply(reply(5), [{ op: 'supersede', target: ['flint-grey'], record: rec('night-white', 'Flint', "Flint is Vesk's white destrier."), origin: { type: 'upkeep', job: 'tidy' } }]);
    const edited = structuredClone(books.get(name));
    edited.entries[0].content = edited.entries[0].content.replace('grey destrier now', 'grey destrier, I decided');
    books.set(name, edited);
    out = await A.refreshAdditions({ io, meta: host.chatMetadata, byId: view().byId });
    assert.equal(out.refreshed.length, 0);
    assert.equal(books.get(name).entries[0].content, edited.entries[0].content, 'her edit stays');
    // and taking every live addition back still gives the book she wrote
    assert.ok(!A.withoutAdditions(books.get(name), log).entries[0].content.includes('white'));
});

test('after each reply, upkeep leaves an old Base book addition alone and keeps the new fact in chat memory', async () => {
    const store = freshChat(4);
    const name = 'Vesk book';
    await file(store, reply(1), rec('flint-black', 'Flint', "Flint is Vesk's black destrier."));
    const lineText = A.lineValue("Flint is Vesk's black destrier.", 1);
    books.set(name, { entries: { 0: entry(0, 'Vesk', ['Vesk'], `Vesk is a knight of Belmere.${lineText}`) } });
    A.additionsLog(host.chatMetadata).push({ id: 'a1', book: name, uid: 0, kind: 'line', value: lineText, source: { mark: F.storedMark(host.chat[reply(1)]), record: 'flint-black' }, state: 'live', chapter: 1 });
    await store.recordOnReply(reply(2), [{ op: 'supersede', target: ['flint-black'], record: rec('flint-grey', 'Flint', "Flint is Vesk's grey destrier now."), origin: { type: 'upkeep', job: 'tidy' } }]);
    const res = await U.afterReply({ context: host, store });
    assert.ok(!res.skipped, 'upkeep ran');
    assert.ok(books.get(name).entries[0].content.endsWith(lineText));
    assert.equal(view().byId.get('flint-grey').text, "Flint is Vesk's grey destrier now.");
    assert.equal(res.due, '', 'no Tidy call was due');
});
