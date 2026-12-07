// The cards under the replies on a long chat (phone freeze on chat change, 3 December audit rank 1):
// one replay of the chat serves every reply's state, and a chat that opens gets its cards in short slices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { slicedPass } from '../../src/ui/sliced-pass.js';

const KEY = 'roleplay_instructions';
const chat = [], chatMetadata = {};
globalThis.SillyTavern = { getContext: () => ({ chat, chatMetadata, extensionSettings: {}, saveChat() {}, saveMetadataDebounced() {} }) };
const S = await import('../../src/state.js');
const reply = rec => ({ extra: { [KEY]: rec } });

function story() {
    chat.length = 0;
    chatMetadata[KEY] = { stateSeed: { hale: { name: 'Hale', fields: { mind: 'Rested' }, protected: {} } } };
    chat.push(reply({ time: 1, scene: { where: 'Inn' }, stateChanges: [{ name: 'Hale', fields: { mind: 'Wait', body: 'Sore' }, temporaryBody: true }] }));
    chat.push({ is_user: true, mes: 'Go on.' });
    chat.push(reply({ time: 2, scene: { where: 'Inn' }, stateChanges: [{ name: 'Marten', fields: { heart: 'Wary' } }], snapshotEdits: [{ name: 'Marten', field: 'heart', value: 'Calm' }] }));
    chat.push(reply({ time: 3, stateStale: true, stateChanges: [{ name: 'Hale', fields: { mind: 'Lost' } }] }));
    chat.push(reply({ time: 4, scene: { where: 'Road' }, stateChanges: [{ name: 'Hale', fields: { mind: 'Ride', heart: null } }], stateEdits: [{ name: 'Marten', field: 'body', value: 'Limping', protected: true }] }));
    chat.push(reply({ time: 5, scene: { where: 'Road' }, v10SceneEnded: true, stateChanges: [{ name: 'Marten', fields: { body: 'Healed', psyche: 'Hiding the letter' } }] }));
    chat.push(reply({ time: 6, scene: { where: 'Keep' }, stateChanges: [{ name: 'Hale', fields: { body: 'Cold' }, temporaryBody: true }] }));
    chat.push(reply({ time: 7, scene: { where: 'Keep' }, stateChanges: [] }));
    chat.push(reply({ time: 8, scene: { where: 'Keep' }, stateChanges: [{ name: 'Hale', fields: { heart: 'Glad' } }] }));
}

test('one replay gives every reply the state snapshotState gives it, in any order asked', () => {
    story();
    const ids = chat.map((_, id) => id);
    const each = ids.map(id => S.snapshotState(id));
    const rising = S.snapshotStates();
    assert.deepEqual(ids.map(id => rising(id)), each);
    const mixed = S.snapshotStates();
    for (const id of [6, 2, 2, 8, 0, 4]) assert.deepEqual(mixed(id), each[id], `reply ${id}`);
    // a snapshot handed out earlier keeps its values when the replay moves on
    const walk = S.snapshotStates(), early = walk(0);
    walk(8);
    assert.deepEqual(early, each[0]);
});

test('drawing every reply of a 400-reply chat reads each message a fixed number of times', () => {
    chat.length = 0;
    chatMetadata[KEY] = {};
    let reads = 0;
    for (let i = 0; i < 400; i++) {
        const extra = { [KEY]: { time: i, scene: { where: 'Inn' }, stateChanges: [{ name: 'Hale', fields: { mind: `Thought ${i}` } }] } };
        chat.push(Object.defineProperty({}, 'extra', { get() { reads++; return extra; } }));
    }
    const stateOf = S.snapshotStates();
    for (let id = 0; id < chat.length; id++) assert.equal(stateOf(id).hale.fields.mind, `Thought ${id}`);
    assert.ok(reads <= chat.length * 3, `${reads} reads for ${chat.length} replies`);
});

/** A clock and timers the test moves by hand. */
function bench() {
    const timers = [];
    const B = { clock: 0, begun: 0, done: [],
        later: (fn, ms) => { const t = { fn, at: B.clock + ms }; timers.push(t); return t; },
        drop: t => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); },
        /** Runs the next waiting timer, moving the clock up to it. */
        tick() { timers.sort((a, b) => a.at - b.at); const t = timers.shift(); if (!t) return false; B.clock = Math.max(B.clock, t.at); t.fn(); return true; },
        waiting: () => timers.length };
    return B;
}
const pieces = (B, count, cost) => function* () { B.begun++; for (let i = 0; i < count; i++) { B.clock += cost; B.done.push(i); if (i < count - 1) yield; } };

test('a burst of requests makes one pass, and no slice works past its budget', () => {
    const B = bench();
    const pass = slicedPass({ begin: pieces(B, 10, 3), budget: 8, now: () => B.clock, later: B.later, drop: B.drop });
    for (let i = 0; i < 40; i++) pass.request(50);
    assert.equal(B.waiting(), 1);
    assert.equal(pass.busy, true);
    const slices = [];
    for (let before = B.clock; B.tick(); before = B.clock) slices.push(B.done.length);
    assert.equal(B.begun, 1);
    assert.equal(B.done.length, 10);
    assert.deepEqual(slices, [3, 6, 9, 10]);     // three 3 ms pieces fit an 8 ms slice, then it yields
    assert.equal(pass.busy, false);
});

test('a request during a pass starts it over, and a later time asked for gets its own pass', () => {
    const B = bench();
    const pass = slicedPass({ begin: pieces(B, 6, 5), budget: 8, now: () => B.clock, later: B.later, drop: B.drop });
    pass.request(0);
    B.tick();
    assert.deepEqual(B.done, [0, 1]);
    pass.request(0);                              // the chat changed under the pass
    while (B.tick());
    assert.equal(B.begun, 2);
    assert.deepEqual(B.done, [0, 1, 0, 1, 2, 3, 4, 5]);

    const C = bench();
    const two = slicedPass({ begin: pieces(C, 1, 1), budget: 8, now: () => C.clock, later: C.later, drop: C.drop });
    two.request(0);
    two.request(300);                             // the host may add the messages after the chat-change event
    C.tick();
    assert.equal(C.begun, 1);
    assert.equal(two.busy, true);
    C.tick();
    assert.equal(C.begun, 2);
    assert.equal(C.clock >= 300, true);
    assert.equal(two.busy, false);
});

test('settle ends a running pass once the caller has done the whole job, and a failing piece is reported once', () => {
    const B = bench();
    const pass = slicedPass({ begin: pieces(B, 6, 5), budget: 8, now: () => B.clock, later: B.later, drop: B.drop });
    pass.request(0);
    B.tick();
    pass.settle();
    assert.equal(pass.busy, false);
    assert.equal(B.tick(), false);
    assert.deepEqual(B.done, [0, 1]);

    const C = bench(), failures = [];
    const bad = slicedPass({ begin: function* () { throw new Error('piece'); }, now: () => C.clock, later: C.later, drop: C.drop, fail: e => failures.push(e.message) });
    bad.request(0);
    while (C.tick());
    assert.deepEqual(failures, ['piece']);
    assert.equal(bad.busy, false);
});

test('host render events and a chat change ask for the sliced pass', () => {
    const read = rel => fs.readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
    const index = read('index.js');
    assert.match(index, /'MORE_MESSAGES_LOADED'\]\) on\(name, \(\) => refreshUnderRepliesSoon\(50\)\)/);
    assert.match(index, /on\('CHAT_CHANGED', \(\) => refreshUnderRepliesSoon\(300\)\)/);
    assert.doesNotMatch(index, /setTimeout\(refreshUnderReplies/);
    assert.match(read('src/ui/panel.js'), /if \(pieces\) refreshUnderRepliesSoon\(\); else refreshUnderReplies\(\);/);
});
