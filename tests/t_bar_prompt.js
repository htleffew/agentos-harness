// B79: the standing prompt on the bar's Generate sheet. Which field each kind shows, a run-only edit that saves
// nothing, a saved edit that the Library editor shows, the built-in's original put back, and the sheet's words.
// Run with: node --test tests/t_bar_prompt.js
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

globalThis.document ??= { createElement: () => ({ getContext: () => ({}) }), documentElement: {}, body: {} };
globalThis.MutationObserver ??= class { observe() {} };
let host;
beforeEach(() => {
    host = { name1: 'Elin', name2: 'Tavi', extensionSettings: {}, chat: [], chatMetadata: {}, getCurrentChatId: () => 'A', saveSettingsDebounced() {} };
    globalThis.SillyTavern = { getContext: () => host };
});
const Q = await import('../src/quick-actions.js');
const { draftOf, restoreStandingPrompt, saveStandingPrompt } = await import('../src/ui/quick-action-fields.js');
const { promptNote } = await import('../src/ui/generate-sheet.js');

const NPC = 'builtin:options:npc';

test('each Generate sheet kind shows the field the Library edits as its prompt; kinds with no sheet have none', () => {
    const npc = Q.standingPrompt(Q.readQuickAction(NPC));
    assert.deepEqual([npc.field, npc.text, npc.original], ['prompt', Q.NPC_OPTIONS_PROMPT, Q.NPC_OPTIONS_PROMPT]);
    const emotional = Q.standingPrompt(Q.readQuickAction('builtin:swipe:emotional'));
    assert.equal(emotional.field, 'text');
    assert.match(emotional.text, /show what they feel/);
    assert.equal(emotional.original, emotional.text);
    const plain = Q.standingPrompt(Q.readQuickAction('builtin:continue:plain'));
    assert.deepEqual([plain.field, plain.text, plain.original], ['text', '', '']);
    // Impersonate: Prompt, unless only the Direction text holds wording (the older draft directions).
    assert.equal(Q.standingPrompt(Q.readQuickAction('builtin:draft:plain')).field, 'prompt');
    assert.equal(Q.standingPrompt(Q.readQuickAction('builtin:draft:bold')).field, 'text');
    // Her own action has no original to restore.
    const own = Q.saveQuickAction({ kind: 'options', title: 'Rivals', prompt: 'Suggest a rival.' });
    assert.equal(Q.standingPrompt(own).original, null);
    for (const id of ['builtin:steer:conflict', 'builtin:review:sent', 'builtin:check:d20']) assert.equal(Q.standingPrompt(Q.readQuickAction(id)), null, id);
});

test('a run-only edit changes the request and saves nothing', () => {
    const saved = Q.readQuickAction(NPC);
    const edited = Q.withStandingPrompt(saved, 'Suggest a smuggler who owes Tavi money.');
    assert.match(Q.optionsRequest(edited).prompt, /^Suggest a smuggler who owes Tavi money\. Write each option in four to six sentences\.$/);
    assert.equal(Q.readQuickAction(NPC).prompt, Q.NPC_OPTIONS_PROMPT);
    assert.equal(Q.readQuickAction(NPC).changed, false);
    assert.equal(Q.actionLibrary().undo, undefined, 'no library change, so no Undo record');
    // Swipe: the edited direction is what the run resolves.
    const swipe = Q.withStandingPrompt(Q.readQuickAction('builtin:swipe:plain'), 'Let the rain carry the scene.');
    assert.equal(Q.resolveQuickAction(swipe).text, 'Let the rain carry the scene.');
    assert.equal(Q.readQuickAction('builtin:swipe:plain').text, '');
});

test('a saved edit goes through the Library store; the Library editor shows the same text with its Undo', () => {
    saveStandingPrompt(NPC, 'Suggest a stranger with a sealed letter.');
    const action = Q.readQuickAction(NPC);
    assert.equal(action.prompt, 'Suggest a stranger with a sealed letter.');
    assert.equal(action.status, 'Customized');
    assert.equal(draftOf(action).prompt, 'Suggest a stranger with a sealed letter.', 'the Library editor draft holds the saved prompt');
    assert.equal(Q.actionLibrary().undo.label, 'Edit button');
    assert.match(Q.optionsRequest(action).prompt, /^Suggest a stranger with a sealed letter\./);
    // The Library's Undo takes it back.
    assert.equal(Q.undoQuickActionLibrary(), true);
    assert.equal(Q.readQuickAction(NPC).prompt, Q.NPC_OPTIONS_PROMPT);
});

test('a save keeps every other setting and refuses what the Library editor refuses', () => {
    Q.saveQuickAction({ id: NPC, count: 6, length: 'short' });
    saveStandingPrompt(NPC, 'Suggest a guard.');
    const action = Q.readQuickAction(NPC);
    assert.deepEqual([action.count, action.length, action.title, action.kind], [6, 'short', 'NPC options', 'options']);
    assert.throws(() => saveStandingPrompt(NPC, '   '), /Enter a prompt for these options\./);
    assert.equal(Q.readQuickAction(NPC).prompt, 'Suggest a guard.');
    // A plain continue given a standing direction keeps it.
    saveStandingPrompt('builtin:continue:plain', 'Keep the pace slow.');
    assert.equal(Q.readQuickAction('builtin:continue:plain').text, 'Keep the pace slow.');
});

test('Restore the original puts the built-in text back and keeps her other changes', () => {
    Q.saveQuickAction({ id: NPC, count: 3 });
    saveStandingPrompt(NPC, 'Suggest a thief.');
    restoreStandingPrompt(NPC);
    const action = Q.readQuickAction(NPC);
    assert.equal(action.prompt, Q.NPC_OPTIONS_PROMPT);
    assert.equal(action.count, 3);
    saveStandingPrompt('builtin:swipe:emotional', 'Make it louder.');
    restoreStandingPrompt('builtin:swipe:emotional');
    assert.match(Q.readQuickAction('builtin:swipe:emotional').text, /show what they feel/);
    assert.equal(Q.readQuickAction('builtin:swipe:emotional').changed, false);
    const own = Q.saveQuickAction({ kind: 'options', title: 'Rivals', prompt: 'Suggest a rival.' });
    assert.throws(() => restoreStandingPrompt(own.id), /Only a built-in/);
});

test('the note under the prompt says what Generate will use', () => {
    assert.equal(promptNote({ kind: 'options', saved: 'A', original: 'A' }), 'The built-in prompt.');
    assert.match(promptNote({ kind: 'options', saved: 'B', original: 'A' }), /^Your saved prompt\. Restore the original/);
    assert.equal(promptNote({ kind: 'options', saved: 'B', original: null }), 'Your saved prompt.');
    assert.match(promptNote({ kind: 'options', saved: 'A', edited: true }), /this run only, unless you save it/);
    assert.match(promptNote({ kind: 'options', saved: 'B', justSaved: true }), /The Library shows the same text/);
    assert.match(promptNote({ kind: 'swipe', saved: '' }), /plain swipe/);
    assert.match(promptNote({ kind: 'continue', saved: '' }), /plain continue/);
    assert.match(promptNote({ kind: 'impersonate', saved: '' }), /Prompts and presets › Prompts/);
    assert.match(promptNote({ kind: 'swipe', saved: '', follows: true }), /World Info book entry/);
    for (const words of [promptNote({ kind: 'swipe' }), promptNote({ edited: true })]) assert.doesNotMatch(words, new RegExp('[\\u2013\\u2014]'));
});
