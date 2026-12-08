// W4-1C: pause memory updates, regenerate one chapter or one condensed entry, and the inline Memory chunks list.
// Every check runs with no host and no model: the Writer route is a generateRaw stub that answers in JSON.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

globalThis.SillyTavern = { getContext: () => ({ extensionSettings: { roleplay_instructions: {} }, chat: [], chatMetadata: {}, getCurrentChatId: () => '' }) };

const { KEY } = await import('../../src/st.js');
const { MEMORY, fold, hashText, proseOf, storedMark } = await import('../../src/memory/fold.js');
const { settings, chatState } = await import('../../src/store.js');
const { memoryStore } = await import('../../src/memory/store.js');
const SF = await import('../../src/memory/story-so-far.js');
const chapters = await import('../../src/chapters.js');
const world = await import('../../src/ui/story-world.js');

const LINES = [
    'Hale crossed the ford by the old bridge.',
    'A carter waited with a cart of salt.',
    'The guard wrote the name in his book.',
    'The innkeeper kept a letter behind the bar.',
    'The lantern guttered on the table.',
    'Rowan brought two horses to the door.',
];

const REGEN_SUMMARY = 'Hale crossed the ford before dawn and met a carter carrying salt toward the eastern market. The bridge creaked under the cart, so Hale walked beside it through the shallow water. On the far bank the guard asked for the toll and wrote the name in his book. Hale paid two silver pieces and asked after the missing courier. The guard said the courier crossed three days earlier and left a sealed letter at the inn. Hale reached the inn before noon and asked the innkeeper for the letter.';
const CLOSE_SUMMARY = 'The lantern guttered on the table while Hale read the letter. The seal carried the mark of the eastern house. Hale folded the page, put it in the coat pocket and walked to the stable. Rowan waited by the door with two horses and a full water skin. They rode east at first light and did not speak on the road. The letter named a meeting at the mill two days out.';

const chapterAnswer = ({ title, summary, quote }) => JSON.stringify({ evidence: [{ message: 'any', quote }], title, summary, people: ['Hale'], places: [] });
const condensedAnswer = (id, text) => JSON.stringify({ parts: [{ id, text }] });

let sequence = 0;

function fixture({ replies = 6, pause = false, answers = [] } = {}) {
    const chatId = `chunk-chat-${++sequence}`;
    const chat = [{ name: 'Hale', is_user: false, is_system: false, mes: 'The gate opens on a cold morning.', send_date: '2026-12-01T07:00:00.000Z', extra: {} }];
    for (let i = 1; i <= replies; i++) chat.push({ name: 'Hale', is_user: false, is_system: false, mes: `Reply ${i}: ${LINES[(i - 1) % LINES.length]}`,
        send_date: `2026-12-01T08:00:${String(i).padStart(2, '0')}.000Z`, extra: {} });
    const meta = { [MEMORY]: { v: 1, imported: true, log: [], seq: 0 } };
    const extensionSettings = { [KEY]: {
        enabled: true,
        summary: { on: true, pauseUpdates: pause, onSceneEnd: false, every: 0, minReplies: 1, minExchanges: 1, maxExchanges: 100,
            hide: true, keepShown: 0, fullChapters: 2, size: 'mid' },
        execution: { version: 1, functions: {
            chapterSummary: { mode: 'fixed', profileId: '', automatic: true },
            chapterCombine: { mode: 'fixed', profileId: '' },
        } },
    } };
    const requests = [];
    const queue = [...answers];
    const host = {
        name1: 'Rowan', name2: 'Hale', mainApi: 'openai', chatCompletionSettings: { chat_completion_source: 'custom' },
        getChatCompletionModel: () => 'test-model',
        chat, chatMetadata: meta, extensionSettings, getCurrentChatId: () => chatId,
        async saveChat() {}, saveMetadataDebounced() {}, saveSettingsDebounced() {},
        generateRaw: async args => {
            requests.push(args);
            if (!queue.length) throw new Error(`Unexpected writer call: ${String(args?.prompt?.[0]?.content || '').slice(0, 120)}`);
            return queue.shift();
        },
    };
    globalThis.SillyTavern = { getContext: () => host };
    chapters.useStoryWorldBook(() => ({ schedule() {} }));
    memoryStore().marks();
    for (let i = 1; i < chat.length; i++) chat[i].extra[MEMORY] = { mark: storedMark(chat[i]), capture: { hash: hashText(proseOf(chat[i])), at: 1 } };
    const byId = id => fold(chat, meta).byId.get(id);
    const seedChapter = async (from, to, title, text) => {
        const record = SF.chapterRecord({ title, summary: text, people: ['Hale'], places: [] }, { chat, from, to });
        await memoryStore().record([{ op: 'add', record, origin: { type: 'chapter' }, anchor: { mark: record.to }, reason: 'Seed.' }]);
        return record;
    };
    const seedCondensed = async parts => {
        const inputs = parts.map(part => ({ id: part.id, kind: 'chapter', ids: [part.id], record: byId(part.id), target: Math.max(8, part.text.split(/\s+/).length) }));
        const record = SF.condensedRecord({ parts }, inputs);
        await memoryStore().record([{ op: 'add', record, origin: { type: 'chapter' }, anchor: { mark: record.parts.length ? inputs.at(-1).record.to : undefined }, reason: 'Seed.' }]);
        return record;
    };
    return { chatId, chat, meta, host, requests, queue, extensionSettings, byId, seedChapter, seedCondensed, state: () => chapters.chapterState() };
}

test('pause updates: the saved setting or this chat pauses chapter closes and condensed rebuilds', async () => {
    const f = fixture();
    assert.equal(chapters.pauseUpdates(), false);
    assert.equal(chapters.automaticChaptersAllowed(), true);
    f.host.extensionSettings[KEY].summary.pauseUpdates = true;
    assert.equal(chapters.pauseUpdates(), true);
    assert.equal(chapters.automaticChaptersAllowed(), false);
    f.host.extensionSettings[KEY].summary.pauseUpdates = false;
    assert.equal(chapters.pauseUpdates(), false);
    const cs = chatState();
    cs.memory = { pauseUpdates: true };
    assert.equal(chapters.pauseUpdates(), true);
    assert.equal(chapters.automaticChaptersAllowed(), false);
    cs.memory = { pauseUpdates: false };
    assert.equal(chapters.pauseUpdates(), false);
    assert.equal(chapters.automaticChaptersAllowed(), true);
});

test('paused updates leave the automatic chapter close alone', async () => {
    const f = fixture({ replies: 3, pause: true });
    assert.equal(chapters.chapterAfterReply(1, 2), undefined);
    assert.equal(f.requests.length, 0);
});

test('a paused chat keeps its story so far view and its coverage', async () => {
    const f = fixture({ replies: 4, pause: true });
    await f.seedChapter(1, 2, 'The ford crossing', 'Hale crossed the ford and paid the toll in silver.');
    await f.seedChapter(3, 4, 'The letter at the inn', 'The innkeeper gave Hale the sealed letter.');
    const state = f.state();
    assert.equal(state.chapters.filter(ch => ch.valid).length, 2);
    assert.equal(state.covered.size, 4);
    assert.match(state.view.text, /^<story_so_far>/);
    assert.match(state.view.text, /Hale crossed the ford/);
    assert.equal(f.requests.length, 0);
});

test('regenerateChapter rewrites one chapter from its covered replies and keeps the others', async () => {
    const f = fixture({ replies: 10, answers: [chapterAnswer({ title: 'The ford at dawn', summary: REGEN_SUMMARY, quote: 'The lantern guttered on the table.' })] });
    const first = await f.seedChapter(1, 2, 'Chapter one', 'Hale crossed the ford and paid the toll in silver.');
    const second = await f.seedChapter(3, 4, 'Chapter two', 'A carter waited with a cart of salt on the bank.');
    const third = await f.seedChapter(5, 6, 'Chapter three', 'The guard wrote the name in his book at the gate.');
    await f.seedChapter(7, 8, 'Chapter four', 'The innkeeper kept a letter behind the bar.');
    const fifth = await f.seedChapter(9, 10, 'Chapter five', 'Rowan brought two horses to the door at dawn.');
    const title = await chapters.regenerateChapter(third.id);
    assert.equal(title, 'The ford at dawn');
    assert.equal(f.state().chapters.find(ch => ch.id === third.id).record.text, REGEN_SUMMARY);
    assert.equal(f.byId(first.id).text, 'Hale crossed the ford and paid the toll in silver.');
    assert.equal(f.byId(second.id).text, 'A carter waited with a cart of salt on the bank.');
    assert.equal(f.byId(fifth.id).text, 'Rowan brought two horses to the door at dawn.');
    assert.deepEqual(f.byId(third.id).covers.map(src => src.mark), third.covers.map(src => src.mark));
    assert.match(f.state().view.text, /Hale crossed the ford before dawn/);
    // every other chapter goes to the Writer as context: earlier as prior story, later for names only
    const sent = f.requests[0].prompt.map(message => message.content).join('\n');
    assert.match(sent, /Titles of the chapters before it, oldest first: "Chapter one", "Chapter two"\./);
    assert.match(sent, /Titles of the chapters after it, for names only: "Chapter four", "Chapter five"\./);
    assert.doesNotMatch(sent, /"Chapter three"/);
});

test('regenerateChapter makes a chapter current again after its replies changed', async () => {
    const f = fixture({ replies: 4, answers: [chapterAnswer({ title: 'The ford at dawn', summary: REGEN_SUMMARY, quote: 'The bridge held all night.' })] });
    const first = await f.seedChapter(1, 2, 'The ford crossing', 'Hale crossed the ford and paid the toll in silver.');
    f.chat[1].mes = 'Reply 1: Hale crossed the ford by the old bridge. The bridge held all night.';
    f.chat[1].extra[MEMORY].capture.hash = hashText(proseOf(f.chat[1]));
    assert.equal(f.state().chapters.find(ch => ch.id === first.id).valid, false);
    await chapters.regenerateChapter(first.id);
    const chapter = f.state().chapters.find(ch => ch.id === first.id);
    assert.equal(chapter.valid, true);
    assert.equal(chapter.record.text, REGEN_SUMMARY);
    assert.match(f.state().view.text, /The ford at dawn/);
});

test('regenerateChapter keeps the chapter when the Writer answer fails the checks', async () => {
    const short = chapterAnswer({ title: 'Too short', summary: 'One line.', quote: 'Hale crossed the ford by the old bridge.' });
    const f = fixture({ replies: 4, answers: [short, short] });
    const first = await f.seedChapter(1, 2, 'The ford crossing', 'Hale crossed the ford and paid the toll in silver.');
    await assert.rejects(chapters.regenerateChapter(first.id), /not changed|stays/);
    assert.equal(f.byId(first.id).text, 'Hale crossed the ford and paid the toll in silver.');
    assert.equal(f.requests.length, 2, 'one answer and one repair retry');
});

test('regenerateCondensedChunk rebuilds one entry and leaves the healthy parts and chapters in place', async () => {
    const f = fixture({ replies: 4 });
    const first = await f.seedChapter(1, 1, 'The ford crossing', 'Hale crossed the ford and paid the toll in silver.');
    const second = await f.seedChapter(2, 2, 'The carter', 'A carter waited with a cart of salt.');
    const third = await f.seedChapter(3, 3, 'The guard', 'The guard wrote the name in his book.');
    const fourth = await f.seedChapter(4, 4, 'The inn', 'The innkeeper kept a letter behind the bar.');
    await f.seedCondensed([
        { id: first.id, text: 'Hale crossed the ford and paid the toll in silver.' },
        { id: second.id, text: 'A carter waited with a cart of salt on the bank.' },
    ]);
    f.queue.push(condensedAnswer(first.id, 'Hale crossed the ford and reached the inn at noon.'));
    await chapters.regenerateCondensedChunk(first.id);
    const condensed = f.byId('condensed');
    assert.equal(condensed.parts.find(part => part.id === first.id).text, 'Hale crossed the ford and reached the inn at noon.');
    assert.equal(condensed.parts.find(part => part.id === second.id).text, 'A carter waited with a cart of salt on the bank.');
    assert.deepEqual(condensed.inputs, [first.id, second.id]);
    for (const chapter of [first, second, third, fourth]) assert.equal(f.byId(chapter.id).text, chapter.text);
    // the regenerated part alone went to the Writer, built from its stored chapter record
    const sent = f.requests[0].prompt.map(message => message.content).join('\n');
    assert.match(sent, /Hale crossed the ford and paid the toll in silver\./);
    assert.doesNotMatch(sent, /A carter waited with a cart of salt on the bank\./);
});

test('a paused chat closes the chapter but does not rebuild the condensed account', async () => {
    const paused = fixture({ replies: 6, pause: true, answers: [chapterAnswer({ title: 'The letter', summary: CLOSE_SUMMARY, quote: 'The lantern guttered on the table.' })] });
    await paused.seedChapter(1, 2, 'The ford crossing', 'Hale crossed the ford and paid the toll in silver.');
    await paused.seedChapter(3, 4, 'The letter at the inn', 'The innkeeper gave Hale the sealed letter.');
    await chapters.closeChapterHere(6);
    assert.equal(paused.state().chapters.length, 3);
    assert.equal(paused.byId('condensed'), undefined);
    assert.equal(paused.requests.length, 1, 'only the chapter call ran');

    const open = fixture({ replies: 6, answers: [chapterAnswer({ title: 'The letter', summary: CLOSE_SUMMARY, quote: 'The lantern guttered on the table.' })] });
    const first = await open.seedChapter(1, 2, 'The ford crossing', 'Hale crossed the ford and paid the toll in silver.');
    await open.seedChapter(3, 4, 'The letter at the inn', 'The innkeeper gave Hale the sealed letter.');
    open.queue.push(condensedAnswer(first.id, 'Hale crossed the ford, paid the toll and reached the inn before noon.'));
    await chapters.closeChapterHere(6);
    assert.equal(open.requests.length, 2, 'the chapter call and the condensed rebuild');
    assert.equal(open.byId('condensed').parts[0].id, first.id);
});

test('memoryChunkRows lists every chapter and condensed entry with tokens and its covered reply span', async () => {
    const f = fixture({ replies: 4 });
    const first = await f.seedChapter(1, 1, 'The ford crossing', 'Hale crossed the ford and paid the toll in silver.');
    const second = await f.seedChapter(2, 2, 'The carter', 'A carter waited with a cart of salt.');
    await f.seedChapter(3, 3, 'The guard', 'The guard wrote the name in his book.');
    await f.seedChapter(4, 4, 'The inn', 'The innkeeper kept a letter behind the bar.');
    await f.seedCondensed([
        { id: first.id, text: 'Hale crossed the ford and paid the toll in silver.' },
        { id: second.id, text: 'A carter waited with a cart of salt on the bank.' },
    ]);
    const rows = world.memoryChunkRows(f.chat, fold(f.chat, f.meta));
    const chapterRows = rows.filter(row => row.kind === 'chapter');
    const condensedRows = rows.filter(row => row.kind === 'condensed');
    assert.equal(chapterRows.length, 4);
    assert.equal(condensedRows.length, 2);
    const firstRow = chapterRows.find(row => row.id === first.id);
    assert.equal(firstRow.title, 'The ford crossing');
    assert.equal(firstRow.tokens, SF.tokensOf('Hale crossed the ford and paid the toll in silver.'));
    assert.deepEqual([firstRow.from, firstRow.to], [1, 1]);
    const condensedRow = condensedRows.find(row => row.partId === first.id);
    assert.equal(condensedRow.id, `condensed:${first.id}`);
    assert.equal(condensedRow.tokens, SF.tokensOf('Hale crossed the ford and paid the toll in silver.'));
    assert.deepEqual([condensedRow.from, condensedRow.to], [1, 1]);
    assert.equal(chapterRows.at(-1).to, 4);
});

test('the Memory chunks list is full height and offers inline editing and Regenerate', async () => {
    const source = readFileSync(new URL('../../src/ui/story-world.js', import.meta.url), 'utf8');
    assert.match(source, /data-ri-memory-chunks/);
    assert.match(source, /data-ri-chunk-edit/);
    assert.match(source, /data-ri-chunk-regen/);
    assert.doesNotMatch(source, /max-?height:\s*['"]?300px/i);
});

test('saveChunkText edits one chapter or one condensed entry without touching the rest', async () => {
    const f = fixture({ replies: 4 });
    const first = await f.seedChapter(1, 1, 'The ford crossing', 'Hale crossed the ford and paid the toll in silver.');
    await f.seedChapter(2, 2, 'The carter', 'A carter waited with a cart of salt.');
    await f.seedChapter(3, 3, 'The guard', 'The guard wrote the name in his book.');
    await f.seedChapter(4, 4, 'The inn', 'The innkeeper kept a letter behind the bar.');
    await f.seedCondensed([
        { id: first.id, text: 'Hale crossed the ford and paid the toll in silver.' },
    ]);
    await world.saveChunkText(first.id, 'A plainer account of the crossing.');
    assert.equal(f.byId(first.id).text, 'A plainer account of the crossing.');
    assert.equal(f.byId(first.id).covers.length, 1, 'the covered replies stay as they were');
    await world.saveChunkText(`condensed:${first.id}`, 'Hale forded the river and reached the inn.');
    assert.equal(f.byId('condensed').parts[0].text, 'Hale forded the river and reached the inn.');
    assert.equal(f.byId(first.id).text, 'A plainer account of the crossing.', 'the chapter keeps her edit');
});
