// B75: which messages Hide and Show change, the note under the bar, the count, and the Select messages entry and kind.
// Run with: node --test tests/t_message_select.js
import assert from 'node:assert/strict';
import { test } from 'node:test';

globalThis.document ??= { createElement: () => ({ getContext: () => ({}) }), documentElement: {}, body: {} };
globalThis.MutationObserver ??= class { observe() {} };
globalThis.SillyTavern = { getContext: () => ({ chat: [], chatMetadata: {}, extensionSettings: {} }) };
const { allIds, applyPlan, countText, isNotice, noteFor, planChange } = await import('../src/ui/message-select.js');
const { SELECT_ENTRY, selectEntryFor } = await import('../src/ui/message-menu.js');
const { QUICK_ACTION_KINDS, builtinQuickActions, costWords } = await import('../src/quick-actions.js');

const chat = () => [
    { name: 'Vesk', is_user: false, mes: 'The gate creaks.' },                                     // 0 greeting
    { name: 'Sam', is_user: true, mes: 'I step in.' },                                            // 1
    { name: 'Vesk', is_user: false, mes: 'Rain on the slate.', is_system: true },                 // 2 already hidden
    { name: 'Narrator', is_user: false, mes: 'Night falls.', is_system: true, extra: { type: 'narrator' } }, // 3 notice
    { name: 'SillyTavern System', is_user: false, mes: 'Help text.', is_system: true, extra: { type: 'help' } }, // 4 notice
    { name: 'Vesk', is_user: false, mes: 'A lamp gutters.' },                                     // 5
    { name: 'tool', role: 'tool', mes: '', extra: { tool_invocations: [] } },                       // 6 tool call
];

test('SillyTavern notices are an extra.type notice or a tool call; hidden messages and plain ones are not', () => {
    const c = chat();
    assert.deepEqual(c.map(isNotice), [false, false, false, true, true, false, true]);
    assert.equal(isNotice(undefined), false);
});

test('All ticks every message in the chat; the count reads as a number selected', () => {
    assert.deepEqual(allIds(chat()), [0, 1, 2, 3, 4, 5, 6]);
    assert.deepEqual(allIds(null), []);
    assert.equal(countText(0), '0 selected');
    assert.equal(countText(12), '12 selected');
});

test('Hide changes only messages that are shown, counts those already hidden, and skips notices', () => {
    const plan = planChange(chat(), allIds(chat()), 'hide');
    assert.deepEqual(plan, { action: 'hide', change: [0, 1, 5], already: [2], notices: [3, 4, 6], missing: [] });
    assert.equal(noteFor(plan), 'Hid 3 messages. 1 was already hidden. 3 SillyTavern notices were left as they are.');
});

test('Show changes only hidden messages and never a notice SillyTavern hid itself', () => {
    const plan = planChange(chat(), [2, 3, 5], 'show');
    assert.deepEqual(plan, { action: 'show', change: [2], already: [5], notices: [3], missing: [] });
    assert.equal(noteFor(plan), 'Showed 1 message. 1 was already shown. 1 SillyTavern notice was left as it is.');
});

test('applyPlan sets and clears is_system on exactly the planned messages', () => {
    const c = chat();
    assert.equal(applyPlan(c, planChange(c, [0, 1, 2, 3, 5], 'hide')), 3);
    assert.deepEqual(c.map(m => !!m.is_system), [true, true, true, true, true, true, false]);
    assert.equal(applyPlan(c, planChange(c, [0, 2, 3, 4], 'show')), 2);
    assert.deepEqual(c.map(m => !!m.is_system), [false, true, false, true, true, true, false]);
    assert.equal(c[3].extra.type, 'narrator', 'a notice keeps its type and stays hidden');
});

test('ticks are counted once, in chat order, and a ticked message no longer in the chat is named', () => {
    const plan = planChange(chat(), [5, 1, 5, '1', 40], 'hide');
    assert.deepEqual(plan.change, [1, 5]);
    assert.deepEqual(plan.missing, [40]);
    assert.equal(noteFor(plan), 'Hid 2 messages. 1 ticked message is no longer in the chat.');
});

test('a plan that changes nothing says so plainly', () => {
    assert.equal(noteFor(planChange(chat(), [2], 'hide')), 'No message was hidden. 1 was already hidden.');
    assert.equal(noteFor(planChange(chat(), [], 'show')), 'No message was shown.');
});

test('the note has no em or en dash', () => {
    const notes = [noteFor(planChange(chat(), allIds(chat()), 'hide')), noteFor(planChange(chat(), allIds(chat()), 'show'))];
    for (const note of notes) assert.doesNotMatch(note, /[–—]/);
});

test('Select messages is in every message menu but a notice, and leaves while the extension is off', () => {
    const c = chat();
    assert.deepEqual(c.map(m => selectEntryFor(m).length), [1, 1, 1, 0, 0, 1, 0]);
    assert.deepEqual(selectEntryFor(c[1], { enabled: false }), []);
    assert.deepEqual(selectEntryFor(undefined), []);
    assert.equal(SELECT_ENTRY.label, 'Select messages');
    assert.equal(SELECT_ENTRY.call, undefined, 'no amber mark: it runs in code');
    assert.equal(typeof SELECT_ENTRY.run, 'function');
});

test('Select messages is a quick action kind for the bar that runs in code', () => {
    assert.deepEqual(QUICK_ACTION_KINDS.select, { name: 'Select messages', family: 'select', ink: 'review', icon: 'fa-list-check', call: 'code', sheet: false });
    assert.equal(costWords('select'), 'Runs in code');
    assert.ok(builtinQuickActions().some(action => action.id === 'builtin:select:messages' && action.kind === 'select' && action.title === 'Select messages'));
});
