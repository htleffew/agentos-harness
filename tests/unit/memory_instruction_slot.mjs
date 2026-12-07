// 3a: the memory instruction has to reach her phone preset, which has no main prompt.
// SillyTavern's IN_PROMPT slot (position 0) put the instruction after the main prompt, so a preset built without one
// dropped it. On 6 December her "FreaKy FranKIMstein - KimiK2.5" request carried the recall block, the chapter view and
// the scene state but no instruction, while a preset with a main prompt carried it. Before-prompt (position 1) at a deep
// depth reached both. This test pins the slot the extension publishes, so a later change back to position 0 fails here.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const KEY = 'roleplay_instructions';
const handlers = {};
const prompts = {};
let metadata = {};

globalThis.SillyTavern = {
    getContext: () => ({
        chat: [{ is_user: true, mes: 'I knock.', name: 'Heather' }],
        chatMetadata: metadata,
        extensionSettings: { [KEY]: { enabled: true } },
        getCurrentChatId: () => 'chat-a',
        name1: 'Heather', name2: 'Rowan', characters: [], characterId: 0,
        saveSettingsDebounced() {}, saveMetadataDebounced() {},
        mainApi: 'openai', chatCompletionSettings: { openai_max_tokens: 1000 },
        eventTypes: { GENERATION_STARTED: 'gs', GENERATION_ENDED: 'ge', GENERATION_STOPPED: 'gstop', CHAT_CHANGED: 'cc', CHAT_COMPLETION_PROMPT_READY: 'ppr' },
        eventSource: { on(type, fn) { (handlers[type] ||= []).push(fn); } },
        setExtensionPrompt(key, value, position, depth, scan, role, filter) { prompts[key] = { value, position, depth, role, filter }; },
    }),
};

const inject = await import('../../src/memory/inject.js');
await inject.startInject();
const emit = async (name, ...args) => { for (const fn of handlers[name] || []) await fn(...args); };

test('the instruction rides before the prompt at a depth past any history', () => {
    assert.equal(inject.INSTRUCTION_POSITION, 1, 'position 1 is the slot that reached a preset with no main prompt');
    assert.ok(inject.INSTRUCTION_DEPTH >= 1000, 'a depth past the history puts it above the first message');
});

test('a chat with memory publishes the instruction at that slot on every reply', async () => {
    metadata = { ri_memory: { imported: { v: 1 } } };
    await emit('gs', 'normal', {}, false);
    const slot = prompts[inject.INSTRUCTION_KEY];
    assert.equal(slot.value, inject.MEMORY_INSTRUCTION);
    assert.equal(slot.position, inject.INSTRUCTION_POSITION);
    assert.equal(slot.depth, inject.INSTRUCTION_DEPTH);
});

test('memory off for the chat sends no instruction, and the same slot comes back when it is on', async () => {
    metadata = { ri_memory: { imported: { v: 1 }, off: true } };
    await emit('gs', 'normal', {}, false);
    assert.equal(prompts[inject.INSTRUCTION_KEY].value, '');
    metadata = { ri_memory: { imported: { v: 1 } } };
    await emit('cc');
    assert.equal(prompts[inject.INSTRUCTION_KEY].value, inject.MEMORY_INSTRUCTION);
    assert.equal(prompts[inject.INSTRUCTION_KEY].position, inject.INSTRUCTION_POSITION);
    assert.equal(prompts[inject.INSTRUCTION_KEY].depth, inject.INSTRUCTION_DEPTH);
});

test('an assembled request with the instruction above the history is recognized by the layout', () => {
    const messages = [
        { role: 'system', content: 'Preset rules.' },
        { role: 'system', content: inject.MEMORY_INSTRUCTION },
        { role: 'system', content: '<story_so_far>\n<chapter n="1">They met.</chapter>\n</story_so_far>' },
        { role: 'user', content: 'I knock.' },
    ];
    const layout = inject.layoutOf(messages);
    assert.equal(layout.instruction, 1);
    assert.equal(layout.view, 2);
    assert.deepEqual(inject.trimCheck(messages, { view: true, recall: false }).cut, []);
});
