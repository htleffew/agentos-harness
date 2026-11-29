// B69: removing a replaced swipe keeps every extension record that names a swipe in step, frozen records included,
// and Undo is the exact inverse. Runs with node --test; the host's swipe deletion is absent, so the local splice runs.
import assert from 'node:assert/strict';
import test from 'node:test';

const key = 'roleplay_instructions';
const { makeEntry, entrySum } = await import('../../src/memory/fold.js');
const entry = makeEntry({ op: 'add', origin: 'capture', record: { id: 'rain', kind: 'fact', text: 'Rain has started.' },
    evidence: [{ mark: 'm1', swipe: 2, quote: 'Rain falls' }], anchor: { mark: 'm1', swipe: 2, hash: 'h' } }, { seq: 1, at: 1 });
const entries = Object.freeze([entry]);
const slot = (n, extra) => ({ send_date: `d${n}`, extra });
const frozenRoll = Object.freeze({ swipe: 2, rolls: Object.freeze([{ text: 'third' }]) });
const message = {
    name: 'Captain', is_user: false, mes: 'C', swipes: ['A', 'B', 'C'], swipe_id: 2,
    extra: { [key]: { time: 3, dice: frozenRoll, stale: { swipe: 1 } }, ri_memory: { mark: 'm1', entries }, api: 'x' },
    swipe_info: [
        slot(0, { [key]: { time: 1, dice: { swipe: 0 } }, ri_memory: { mark: 'm1' } }),
        slot(1, { [key]: { time: 2, dice: { swipe: 1 } }, ri_fired: { swipe: 1, entries: [] } }),
        null,
    ],
};
message.swipe_info[2] = slot(2, message.extra);
const meta = { ri_memory: { log: [{ source: { mark: 'm1', swipe: 1 } }, { source: { mark: 'other', swipe: 2 } }, { source: { mark: 'm1', swipe: 2 } }] } };
const host = { chat: [message], chatMetadata: meta, getCurrentChatId: () => 'chat-1', saveChat: async () => {} };
globalThis.SillyTavern = { getContext: () => host };
const { removeReplacedVersion, undoReplacedVersion, replacedVersionUndo, removedNote } = await import('../../src/replaced-version.js');

test('removing swipe 2 of 3 renumbers later records, marks the removed ones and leaves other messages alone', () => {
    const rec = message.extra[key];
    const receipt = { result: 'Saved on the selected reply.' };
    assert.equal(removeReplacedVersion({ index: 0, swipe: 1, texts: ['B'], rec, receipt }) !== null, true);
    assert.deepEqual(message.swipes, ['A', 'C']);
    assert.equal(message.swipe_info.length, 2);
    assert.equal(message.swipe_id, 1);
    assert.equal(message.swipe_info[0].extra[key].dice.swipe, 0, 'an earlier swipe keeps its number');
    assert.equal(message.extra[key].dice.swipe, 1, 'a frozen record is replaced by a frozen copy with the new number');
    assert(Object.isFrozen(message.extra[key].dice));
    assert.equal(message.extra[key].stale.swipe, -1, 'a value left from the removed swipe no longer matches any swipe');
    const moved = message.extra.ri_memory.entries[0];
    assert.equal(moved.anchor.swipe, 1);
    assert.equal(moved.evidence[0].swipe, 1);
    assert.equal(entrySum(moved), moved.sum, 'a frozen memory entry keeps a valid checksum');
    assert(Object.isFrozen(moved) && Object.isFrozen(moved.anchor) && Object.isFrozen(message.extra.ri_memory.entries));
    assert.deepEqual(meta.ri_memory.log.map(row => row.source.swipe), [-1, 2, 1], 'chat-level sources follow the mark only');
    assert.match(receipt.result, /^Saved on the selected reply\. The earlier version of this reply was removed at /);
    assert.equal(removedNote(rec).startsWith('The earlier version'), true);
    assert(replacedVersionUndo());
});

test('Undo restores the swipe, its slot and every number', async () => {
    await undoReplacedVersion();
    assert.deepEqual(message.swipes, ['A', 'B', 'C']);
    assert.equal(message.swipe_id, 2);
    assert.equal(message.swipe_info[1].extra.ri_fired.swipe, 1);
    assert.equal(message.extra[key].dice.swipe, 2);
    assert.equal(message.extra[key].stale.swipe, 1);
    const back = message.extra.ri_memory.entries[0];
    assert.equal(back.anchor.swipe, 2);
    assert.equal(back.evidence[0].swipe, 2);
    assert.equal(back.sum, entry.sum, 'Undo gives the entry its original checksum back');
    assert.deepEqual(meta.ri_memory.log.map(row => row.source.swipe), [1, 2, 2]);
    assert.equal(message.extra[key].replacedVersion, undefined);
    assert.equal(replacedVersionUndo(), null);
});

test('a swipe whose text changed, or the selected swipe, is never removed', () => {
    assert.equal(removeReplacedVersion({ index: 0, swipe: 1, texts: ['something else'] }), null);
    assert.equal(removeReplacedVersion({ index: 0, swipe: 2, texts: ['C'] }), null);
    assert.deepEqual(message.swipes, ['A', 'B', 'C']);
});

// B70: TauriTavern 2.4.0's deleteSwipe awaits before it splices, so calling it beside the local splice removed a second
// swipe and the counter read "1/0". The removal now splices once, announces the deletion itself and never calls the host.
test('a reply of two versions keeps one swipe after the removal, and Undo works whatever the count reads', async () => {
    const events = [];
    host.eventSource = { emit: async (name, data) => { events.push([name, data]); } };
    host.eventTypes = { MESSAGE_SWIPE_DELETED: 'message_swipe_deleted' };
    const two = { name: 'Captain', is_user: false, mes: 'NEW', swipes: ['OLD', 'NEW'], swipe_id: 1, send_date: 'two',
        extra: { [key]: { time: 9 } }, swipe_info: [slot(0, { [key]: { time: 8 } }), null] };
    two.swipe_info[1] = slot(1, two.extra);
    host.chat = [two];
    const rec = two.extra[key];
    assert(removeReplacedVersion({ index: 0, swipe: 0, texts: ['OLD'], rec }));
    assert.deepEqual(two.swipes, ['NEW']);
    assert.equal(two.swipe_id, 0);
    assert.equal(`${two.swipe_id + 1}/${two.swipes.length}`, '1/1', 'the counter reads 1/1');
    assert.deepEqual(events, [['message_swipe_deleted', { messageId: 0, swipeId: 0, newSwipeId: 0 }]], 'one deletion, announced as the host does');
    // A host that removed a swipe of its own afterwards leaves the 1/0 count; Undo still restores both versions.
    two.swipes.splice(0, 1); two.swipe_info.splice(0, 1);
    assert.equal(`${two.swipe_id + 1}/${two.swipes.length}`, '1/0');
    await undoReplacedVersion();
    assert.deepEqual(two.swipes, ['OLD', 'NEW']);
    assert.equal(two.swipe_id, 1, 'the kept version stays selected');
    assert.equal(two.swipe_info.length, 2);
    assert.equal(two.swipe_info[0].extra[key].time, 8, 'the removed version keeps its slot');
    assert.equal(rec.replacedVersion, undefined);
});

test('Undo finds the reply after the host loaded the chat again from the file', async () => {
    const make = () => ({ name: 'Captain', is_user: false, mes: 'NEW', swipes: ['OLD', 'NEW'], swipe_id: 1, send_date: 'again',
        extra: { [key]: { time: 9 } }, swipe_info: [slot(0, { [key]: { time: 8 } }), slot(1, { [key]: { time: 9 } })] });
    const first = make();
    host.chat = [first];
    assert(removeReplacedVersion({ index: 0, swipe: 0, texts: ['OLD'], rec: first.extra[key] }));
    const reloaded = structuredClone(first);
    host.chat = [reloaded];
    await undoReplacedVersion();
    assert.deepEqual(reloaded.swipes, ['OLD', 'NEW']);
    assert.equal(reloaded.swipe_id, 1);
    assert.equal(reloaded.extra[key].replacedVersion, undefined, 'the receipt line goes with the undo');
    host.chat = [message];
});
