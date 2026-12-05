import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import * as st from '../../src/st.js';
import { settings, chatState } from '../../src/store.js';
import { adoptSet, createSet, deleteSet, editSet, instructionBookName, moveSet, newInstruction, writeInstruction } from '../../src/books.js';
import { setChatWorld, listWorld } from '../../src/world.js';
import { addBaseBook, addConfiguredBooks, baseWorld, normalizeRecord, removeBaseBook } from '../../src/v10.js';
import { removeChatBook, replaceBookInChat } from '../../src/chat-books.js';
import { addStarterWorld } from '../../src/chapters.js';
import { applyStoryCorrection, findCorrectionSources, undoStoryCorrection } from '../../src/corrections.js';
import { editQuickActionSource, quickActionFingerprint } from '../../src/quick-actions.js';
import { setEventLayer } from '../../src/ui/preset-bank.js';
import { correctedLoreEntry } from '../../src/correction-rules.js';
import { editBankBook, ensureBankBook, setShipped } from '../../src/banks.js';
import { saveDrafts } from '../../src/memory/behavior-books.js';
import { buildBook } from '../../src/memory/book-writer.js';
import { createStoryWorld, deleteGeneratedBook, hostGeneratedWriter, hostStoryWorld } from '../../src/memory/story-world-book.js';

const books = new Map();
const writes = [];
const copies = name => structuredClone(books.get(name));
const base = (content = 'The gate is open.') => ({ entries: { 0: { uid: 0, key: ['gate'], content, constant: true } } });
const host = {
    getWorldInfoNames: () => [...books.keys()],
    getCurrentChatId: () => 'Alder Crossing',
    loadWorldInfo: async name => copies(name),
    saveWorldInfo: async (name, data) => { writes.push(['save', name]); books.set(name, structuredClone(data)); },
    deleteWorldInfo: async name => { writes.push(['delete', name]); return books.delete(name); },
    saveSettingsDebounced() {},
    saveMetadataDebounced() {},
    async saveChat() {},
    name1: 'Linn',
    name2: 'Oren',
};
globalThis.SillyTavern = { getContext: () => host };

beforeEach(() => {
    books.clear();
    writes.length = 0;
    host.chat = [];
    host.characterId = undefined;
    host.characters = [];
    host.chatMetadata = {};
    host.extensionSettings = {};
});

test('central guards allow reads and refuse every mutation to a Base book', async () => {
    books.set('North Quay', base());
    host.chatMetadata.world_info = 'North Quay';
    assert.deepEqual(await st.loadBook('North Quay'), base());
    const refused = /"North Quay" is a base book, so the extension did not change it/;
    await assert.rejects(st.saveBook('North Quay', base('Changed')), refused);
    await assert.rejects(st.deleteBook('North Quay'), refused);
    await assert.rejects(st.setChatBook(''), refused);
    await assert.rejects(removeChatBook('North Quay', { everywhere: true }), refused);
    // Leaving this chat changes neither the book nor SillyTavern's attachment (her ruling of 4 December).
    await removeChatBook('North Quay');
    assert.ok(chatState().excludedHostBooks.includes('North Quay'));
    chatState().excludedHostBooks = [];
    const carry = await st.createBook('The passage', base(), 'carry-over');
    writes.length = 0;
    await assert.rejects(st.setChatBook(carry), refused);
    assert.equal(host.chatMetadata.world_info, 'North Quay');
    assert.equal(writes.length, 0);
    assert.deepEqual(copies('North Quay'), base());
    delete host.chatMetadata.world_info;
    await st.setChatBook(carry);
    assert.equal(host.chatMetadata.world_info, carry);
    await removeChatBook(carry, { everywhere: true });
    assert.deepEqual(writes, [['delete', carry]]);
    assert.equal(host.chatMetadata.world_info, undefined);
});

test('ownership requires the current marker and saved record, and creation never replaces a name', async () => {
    books.set('North Quay', { entries: {} });
    const name = await st.createBook('north quay', base(), 'instruction');
    assert.equal(name, 'north quay (2)');
    const record = settings().ownedBooks[name];
    assert.deepEqual(copies(name).extensions.ri_owned_book, record);
    assert.match(record.id, /^[0-9a-f-]{36}$/);
    const imported = copies(name);
    books.set('Copy of North Quay', imported);
    books.set(name, base());
    writes.length = 0;
    await assert.rejects(st.saveBook(name, imported), /base book/);
    await assert.rejects(st.saveBook('Copy of North Quay', imported), /base book/);
    await assert.rejects(st.createBook('Unused', base(), 'reference'), /purpose/);
    assert.deepEqual(writes, []);
    assert.deepEqual(copies('North Quay'), { entries: {} });
    await st.adoptBook('Copy of North Quay', 'instruction');
    assert.notEqual((await st.ownedBook('Copy of North Quay')).id, record.id);
    await st.saveBook('Copy of North Quay', base('Changed with consent'), { purpose: 'instruction' });
    assert.equal(copies('Copy of North Quay').entries[0].content, 'Changed with consent');
});

test('a failed creation leaves no ownership record', async () => {
    const save = host.saveWorldInfo;
    host.saveWorldInfo = async () => false;
    try {
        await assert.rejects(st.createBook('Island Gate', base(), 'memory'), /could not save/);
        assert.equal(settings().ownedBooks?.['Island Gate'], undefined);
        assert.equal(books.size, 0);
    } finally { host.saveWorldInfo = save; }
});

test('only the legacy Tracker with matching chat receipt and entry evidence is adopted automatically', async () => {
    const name = 'Tracker, Alder Crossing';
    const spec = { name, kind: 'tracker', chat: { id: 'Alder Crossing' },
        stamp: { text: 'About this book' }, entries: [{ id: 'weather', content: 'Clouds move in.' }] };
    books.set(name, buildBook(spec));
    books.set('Tracker copy', copies(name));
    const writer = hostGeneratedWriter(st);
    assert.equal(await writer.resolve(spec), '');
    assert.equal(writes.length, 0);
    host.chatMetadata.ri_memory = { trackerBook: { name, entries: [{ id: 'weather' }] } };
    const copied = copies(name);
    books.get(name).entries[1].content = 'A different entry.';
    assert.equal(await writer.resolve(spec), '');
    assert.equal(writes.length, 0);
    books.set(name, copied);
    assert.equal(await writer.resolve(spec), name);
    assert.deepEqual(copies(name).entries, copied.entries);
    assert.equal((await st.ownedBook(name)).purpose, 'tracker');
    assert.equal(await st.ownedBook('Tracker copy'), null);
});

test('a generated Memory book skips empty and copied-marker collisions and reuses its own name', async () => {
    const world = createStoryWorld({ store: { view: () => ({ current: [], flags: [], byId: new Map(), retired: [] }) }, host: hostStoryWorld() });
    const name = world.name();
    books.set(name, { entries: {} });
    const copied = buildBook(world.spec());
    books.set(name + ' (2)', copied);
    const made = await world.write();
    assert.equal(made.name, name + ' (3)');
    assert.equal((await st.ownedBook(made.name)).chat, st.currentBookChat());
    assert.deepEqual(writes, [['save', made.name]]);
    assert.deepEqual(copies(name), { entries: {} });
    assert.deepEqual(copies(name + ' (2)'), copied);
    const again = await world.write();
    assert.equal(again.name, made.name);
    assert.equal(again.unchanged, true);
});

test('adopting a set is read-only and a denied move writes to neither side', async () => {
    books.set('River Stories', base());
    const [id] = await adoptSet('River Stories');
    assert.deepEqual(writes, []);
    await assert.rejects(editSet(id, data => { data.entries[0].content = 'Changed'; }), /base book/);
    await assert.rejects(deleteSet(id), /base book/);
    await assert.rejects(moveSet(id, 'Tide Stories'), /base book/);
    settings().home = 'River Stories';
    const made = await createSet('Events', 'events');
    assert.notEqual(settings().home, 'River Stories');
    await editSet(made, data => { data.entries[0] = base('An event begins.').entries[0]; });
    writes.length = 0;
    await assert.rejects(moveSet(made, 'River Stories'), /base book/);
    assert.deepEqual(writes, []);
    await moveSet(made, '');
    assert.deepEqual(copies('River Stories'), base());
});

test('a failed shared move restores the destination and retains the source set', async () => {
    const id = await createSet('Watch', 'instructions', base(), 'Island sets');
    await createSet('Watch', 'instructions', base(), 'Harbor sets');
    const original = copies('Harbor sets');
    const save = host.saveWorldInfo;
    host.saveWorldInfo = async (name, data) => name === 'Island sets' ? false : save(name, data);
    try { await assert.rejects(moveSet(id, 'Harbor sets'), /could not save/); }
    finally { host.saveWorldInfo = save; }
    assert.deepEqual(copies('Harbor sets'), original);
    assert.ok(settings().sets[id]);
    assert.equal(Object.keys(copies('Island sets').entries).length, 1);
});

test('Quick Action source edits and event layers check the physical book', async () => {
    const data = { entries: {} };
    const draft = newInstruction(data);
    draft.name = 'Watch the gate';
    draft.versions = [{ text: 'The guard watches the gate.', keep: false }];
    writeInstruction(data, draft);
    books.set('Alder rules', data);
    await adoptSet('Alder rules');
    const source = { set: 'Alder rules', uid: draft.uid, version: 0, versionFingerprint: quickActionFingerprint(draft.versions[0].text) };
    await assert.rejects(editQuickActionSource(source, 'The guard walks to the river.'), /base book/);
    assert.deepEqual(writes, []);
    const mine = await createSet('Alder instructions', 'instructions', data, '');
    await editQuickActionSource({ ...source, set: mine }, 'The guard walks to the river.');
    assert.match(copies(mine).entries[draft.uid].content, /walks to the river/);
    const category = { name: 'Ambient pulse', gate: { die: 1 }, on: false };
    const event = { entries: { 0: { uid: 0, extensions: { ri: { type: 'event', categories: [category] } } } },
        extensions: { ri: { kind: 'events' } } };
    books.set('Alder events', structuredClone(event));
    await adoptSet('Alder events');
    const owned = await createSet('Harbor events', 'events', event, '');
    writes.length = 0;
    assert.equal(await setEventLayer('ambient', true), 1);
    assert.deepEqual(writes, [['save', owned]]);
    assert.deepEqual(copies('Alder events'), event);
});

test('orphan deletion rejects a generated-looking Base book and deletes an owned orphan', async () => {
    const name = 'RI Tracker, Salt Orchard';
    const owner = { id: 'Alder Crossing' };
    const data = buildBook({ name, kind: 'tracker', chat: owner, entries: [] });
    books.set(name, data);
    const io = { load: st.loadBook, remove: st.deleteBook, chatExists: async () => false,
        owned: (candidate, marker) => st.ownedBook(candidate, 'tracker', marker.chat.id) };
    const refusal = await deleteGeneratedBook(name, io);
    assert.match(refusal.reason, /base book/);
    assert.deepEqual(writes, []);
    const made = await st.createBook(name, data, 'tracker');
    assert.equal((await deleteGeneratedBook(made, io)).deleted, true);
    assert.deepEqual(copies(name), data);
});

test('the same chat name on another character does not grant write authority', async () => {
    host.characters = [{ avatar: 'oren.png' }, { avatar: 'linn.png' }];
    host.characterId = 0;
    const name = await st.createBook('River notes', base(), 'memory');
    host.characterId = 1;
    assert.equal(await st.ownedBook(name, 'memory', st.currentBookChat()), null);
    writes.length = 0;
    await assert.rejects(st.saveBook(name, base('Changed')), /another chat/);
    assert.deepEqual(writes, []);
});

test('bank initialization and edits choose a free owned name', async () => {
    setShipped({ version: 1, banks: [] });
    books.set('RI Option banks', base());
    await ensureBankBook();
    await editBankBook(book => { book.extensions.note = 'Saved in the Instruction book'; });
    assert.deepEqual(writes, [['save', 'RI Option banks (2)'], ['save', 'RI Option banks (2)']]);
    assert.equal((await st.ownedBook('RI Option banks (2)')).purpose, 'bank');
    assert.deepEqual(copies('RI Option banks'), base());
});

test('drafts save only to an Instruction book', async () => {
    books.set('Briar Gate', base());
    const items = [{ kind: 'event', title: 'Arrival', content: 'A rider arrives at the gate.', keys: ['gate'] }];
    await assert.rejects(saveDrafts('Briar Gate', items), /base book/);
    assert.deepEqual(writes, []);
    const name = await st.createBook('Briar Gate', { entries: {} }, 'instruction');
    assert.deepEqual(await saveDrafts(name, items), [0]);
    assert.equal(copies(name).entries[0].content, items[0].content);
    assert.deepEqual(copies('Briar Gate'), base());
});

test('old single Base book, duplicate entry IDs, request order and removal', async () => {
    books.set('Briar Gate', base());
    books.set('Alder Ford', base('The ford is flooded.'));
    host.chatMetadata.world_info = 'Briar Gate';
    chatState().v10 = { base: { name: 'Briar Gate', pins: ['0'], entries: base().entries } };
    assert.deepEqual(baseWorld().map(row => row.name), ['Briar Gate']);
    await addBaseBook('Alder Ford');
    const lore = { chatLore: [], globalLore: [{ world: 'Briar Gate', ...base().entries[0] }] };
    await addConfiguredBooks(lore, Object.values(lore), {}, {});
    assert.deepEqual(lore.chatLore.map(row => [row.world, row.content]), [
        ['Briar Gate', 'The gate is open.'], ['Alder Ford', 'The ford is flooded.'],
    ]);
    assert.deepEqual(lore.globalLore, []);
    const input = { id: 'ford', kind: 'fact', subject: 'Ford', text: 'The ford is deep.', baseEntry: '0', baseBook: 'Alder Ford' };
    const linked = normalizeRecord(input, { modules: { world: true, facts: true }, rows: new Map(), base: baseWorld().map(book => ({ ...book, ...copies(book.name) })), manual: true });
    assert.equal(linked.baseBook, 'Alder Ford');
    removeBaseBook('Briar Gate');
    assert.deepEqual(baseWorld().map(row => row.name), ['Alder Ford']);
    assert.equal(host.chatMetadata.world_info, 'Briar Gate');
    assert.deepEqual(writes, []);
});

test('a correction to a Base book selected as legacy Memory is a chat-local override', async () => {
    books.set('Briar Gate', base());
    settings().sets['Briar Gate'] = { kind: 'world' };
    setChatWorld('Briar Gate');
    const review = await findCorrectionSources({ truth: 'The gate is closed.', wording: 'The gate is open.' });
    const source = [...review.sources, ...review.candidates].find(row => row.kind === 'lore');
    const result = await applyStoryCorrection(review, [{ id: source.id, quote: 'open', replacement: 'closed' }]);
    assert.equal(correctedLoreEntry(copies('Briar Gate').entries[0], 'Briar Gate').content, 'The gate is closed.');
    await undoStoryCorrection(result.id);
    assert.equal(correctedLoreEntry(copies('Briar Gate').entries[0], 'Briar Gate').content, 'The gate is open.');
    assert.deepEqual(writes, []);
});

test('reviewed starter lines go to a fresh Memory book when the legacy target is Base', async () => {
    books.set('Briar Gate', base());
    settings().sets['Briar Gate'] = { kind: 'world' };
    setChatWorld('Briar Gate');
    await addStarterWorld([{ k: 'place', a: 'Alder Ford', b: 'The ford is flooded.' }]);
    const memory = chatState().world;
    assert.equal((await st.ownedBook(memory)).purpose, 'memory');
    assert.equal(listWorld(copies(memory), memory)[0].fields.what, 'The ford is flooded.');
    assert.deepEqual(baseWorld().map(row => row.name), ['Briar Gate']);
    assert.ok(writes.length > 0 && writes.every(([, name]) => name === memory));
    assert.deepEqual(copies('Briar Gate'), base());
});

test('a converted Lore book is named as an Instruction book, takes the old set\'s place in this chat, and the original leaves only this chat', async () => {
    assert.equal(instructionBookName('Weather events'), 'Weather events (Instruction book)');
    assert.equal(instructionBookName('Night rules (instructions)'), 'Night rules (Instruction book)');
    assert.equal(instructionBookName('Night rules (Instruction book) (2)'), 'Night rules (Instruction book)');
    books.set('Weather events', base('Rain starts.'));
    const [old] = await adoptSet('Weather events');
    chatState().activeSets = [old];
    const made = await createSet(instructionBookName('Weather events'), 'instructions', base('Rain starts.'), '');
    writes.length = 0;
    await replaceBookInChat('Weather events', old, made);
    assert.deepEqual(chatState().activeSets, [made]);
    assert.ok(chatState().excludedHostBooks.includes('Weather events'));
    assert.deepEqual(copies('Weather events'), base('Rain starts.'));
    assert.deepEqual(writes, []);
    assert.equal(made, 'Weather events (Instruction book)');
});
