// Synthetic legacy chat data covering chapter anchors, staged edits and old emotion axes.
import { storyRevision } from '../../../src/history-source.js';

export const KEY = 'roleplay_instructions';
export const CHARACTER = 'Mira Vale';
export const USER = 'Canal Surveyor';
export const CHAT_ID = 'Canal survey test';
const BOOK = 'Canal survey records';
const START = Date.parse('2001-01-01T09:00:00Z');

function view(uid, kind, name, fields, n) {
    return { uid, kind, name, fields, on: true, aliases: [], status: '', show: 'shadow', auto: true,
        locked: false, at: { chat: CHAT_ID, n }, span: null, rollup: false };
}

function bookEntry({ uid, kind, name, fields, at, span }) {
    return { uid, comment: name, key: [], disable: false, content: name,
        extensions: { ri: { v: 1, type: 'world', kind, aliases: [], fields, at, ...(span ? { span } : {}), auto: true } } };
}

export function buildLegacyChat() {
    const messages = Array.from({ length: 65 }, (_, index) => {
        const is_user = index % 2 === 1;
        const send_date = new Date(START + index * 60_000).toISOString();
        const segment = Math.ceil(index / 2);
        const mes = index === 0 ? 'Mira opens the canal survey ledger.' : is_user
            ? `Check survey marker ${segment}.` : `Mira records the water level at marker ${segment}.`;
        const record = { time: send_date, memoryTurn: send_date,
            scene: { where: 'North canal', present: `${CHARACTER}, ${USER}`, time: 'morning' } };
        const extra = is_user ? {} : { [KEY]: record };
        const message = { name: is_user ? USER : CHARACTER, is_user, is_system: false, send_date, mes, extra };
        if (!is_user) Object.assign(message, { swipe_id: 0, swipes: [mes], swipe_info: [{ send_date, extra: structuredClone(extra) }] });
        return message;
    });
    const facts = Array.from({ length: 20 }, (_, i) => view(i, 'fact', `Marker ${i + 1}`, {
        data: JSON.stringify({ id: `marker-${i + 1}`, kind: 'fact', subject: 'North canal', text: `Marker ${i + 1} has a legible number.` }),
    }, i + 1));
    const person = view(20, 'profile', CHARACTER, { data: JSON.stringify({ id: 'surveyor', kind: 'profile', subject: CHARACTER, text: 'Mira keeps the survey ledger.' }) }, 2);
    const thread = view(21, 'arc', 'The upstream gate', {
        data: JSON.stringify({ id: 'upstream', kind: 'arc', subject: 'North canal', text: 'The upstream gate needs a new lever.', status: 'open' }),
    }, 3);
    const chapter = view(22, 'chapter', 'First canal survey', {
        summary: 'Mira catalogued the first ten markers along the north canal.', when: 'Morning',
        people: CHARACTER, places: 'North canal', settled: '', closed: '',
    }, 10);
    chapter.span = { chat: CHAT_ID, from: 1, to: 10, time: messages[20].send_date };
    const book = { entries: Object.fromEntries([...facts, person, thread, chapter].map(row => [row.uid, bookEntry(row)])) };
    messages[8].extra[KEY].v10Changes = [{ id: 'canal-emotion', kind: 'emotion', subject: CHARACTER, axes: { tenderness: 7, dread: 5 } }];
    for (const [index, uid] of [[60, 23], [64, 24]]) {
        const message = messages[index];
        const name = `Survey follow-up ${uid}`;
        const entry = view(uid, 'fact', name, { data: JSON.stringify({ id: name, kind: 'fact', subject: CHARACTER, text: `Mira marked ${uid} for a follow-up.` }) }, index / 2);
        message.extra[KEY].update = { world: BOOK, changes: [], pending: { chat: CHAT_ID,
            revision: storyRevision(message, index), changes: [{ uid, name, kind: 'fact', type: 'create', entry }] } };
        message.swipe_info[0].extra = structuredClone(message.extra);
    }
    const state = { world: BOOK, worldOwner: CHAT_ID };
    return { messages, chatMetadata: { [KEY]: state, integrity: CHAT_ID }, book, bookName: BOOK, chatId: CHAT_ID };
}
