// W4-1D: the thinking-tag strip, the Layer stats strip, Setup, Memory's pause switch and hiding choice, the memory
// slash commands, and the connection test on Writer and Router connections.
import assert from 'node:assert/strict';
import test from 'node:test';

// ---- A small document, so a page can be built and read without a browser (the shape tests/unit/split_controls.mjs uses).
class Element {
    constructor(tag, text = '') { this.tag = tag; this.children = []; this.attrs = {}; this.dataset = {}; this.style = {}; this.listeners = {}; this.text = text; this.className = ''; this.disabled = false; this.value = ''; }
    set textContent(text) { this.text = text; this.children = []; }
    get textContent() { return this.text + this.children.map(child => child.textContent).join(''); }
    set innerHTML(html) { this.text = String(html); this.children = []; }
    get innerHTML() { return this.text; }
    appendChild(node) { this.children.push(node); return node; }
    append(...nodes) { this.children.push(...nodes); }
    prepend(node) { this.children.unshift(node); }
    replaceChildren(...nodes) { this.children = nodes; }
    setAttribute(name, value) { this.attrs[name] = String(value); }
    getAttribute(name) { return this.attrs[name] ?? null; }
    removeAttribute(name) { delete this.attrs[name]; }
    toggleAttribute(name, on) { if (on) this.setAttribute(name, ''); else delete this.attrs[name]; }
    addEventListener(event, action) { this.listeners[event] = action; }
    removeEventListener() {}
    closest() { return null; }
    matches() { return false; }
    contains() { return false; }
    focus() {}
    remove() {}
    querySelector() { return null; }
    querySelectorAll() { return []; }
    *walk() { yield this; for (const child of this.children) if (child?.walk) yield* child.walk(); }
}
const find = (root, test) => [...root.walk()].find(node => test(node));
const all = (root, test) => [...root.walk()].filter(node => test(node));

globalThis.MutationObserver = class { observe() {} disconnect() {} };
globalThis.Node = Element;
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
globalThis.document = {
    head: new Element('head'), body: new Element('body'),
    createElement: tag => new Element(tag), createTextNode: text => new Element('#text', text),
    getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, dispatchEvent() {},
};
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const chat = [
    { mes: 'Opening line', is_user: false },
    { mes: 'Hello there', is_user: true },
    { mes: 'She greets you.', is_user: false },
    { mes: 'The covered past', is_user: true, is_system: true },
    { mes: 'The latest reply.', is_user: false },
];
const store = { roleplay_instructions: {} };
globalThis.SillyTavern = {
    getContext: () => ({
        chat, chatMetadata: {}, characters: [], name1: 'You', name2: 'Her',
        getCurrentChatId: () => 'chat-w4-1d', substituteParams: text => text,
        eventTypes: {}, event_types: {}, extensionSettings: store, maxContext: 128000,
    }),
};
globalThis.fetch = async () => ({ ok: false, json: async () => ({}) });

// ---- The thinking strip (src/st.js)

const { stripThinking } = await import('../../src/st.js');

test('stripThinking keeps the three tags it already read', () => {
    assert.equal(stripThinking('A <think>hidden plan</think>B'), 'A B');
    assert.equal(stripThinking('<thinking>weighing it</thinking>The reply.'), 'The reply.');
    assert.equal(stripThinking('<reasoning>step one</reasoning> Done.'), 'Done.');
    assert.equal(stripThinking('Start <think>cut off before it closed'), 'Start');
});

test('stripThinking removes a closed Gemini thought channel', () => {
    assert.equal(stripThinking('<|channel>thought\nher private plan<channel|>The reply she sees.'), 'The reply she sees.');
    assert.equal(stripThinking('Before <|channel>thought a <channel|> after'), 'Before  after');
});

test('stripThinking removes a thought channel that was cut off before it closed', () => {
    assert.equal(stripThinking('The reply she sees.<|channel>thought and it never closes'), 'The reply she sees.');
    assert.equal(stripThinking('<|channel>thought only thought'), '');
});

test('stripThinking unwraps output tags and keeps their text', () => {
    assert.equal(stripThinking('<output>The reply.</output>'), 'The reply.');
    assert.equal(stripThinking('Before <output>middle</output> after'), 'Before middle after');
    assert.equal(stripThinking('<output>One</output>\n<output>Two</output>'), 'One\nTwo');
});

test('stripThinking mixes the tags in one answer', () => {
    const answer = '<|channel>thought\nprivate<channel|><output>Her words.</output><think>later plan</think>The end.';
    assert.equal(stripThinking(answer), 'Her words.The end.');
});

// ---- The slash command formatters (src/ui/slash-commands.js)

const { formatMemoryStatus, formatPromptSizes, registerMemorySlashCommands, HIDING_WORDS } = await import('../../src/ui/slash-commands.js');

test('formatMemoryStatus names the filed replies, covered and hidden counts, pause state and cache boundary', () => {
    const text = formatMemoryStatus({ filed: 42, covered: 12, hidden: 9, verbatim: 30, paused: false, mode: 'assembly',
        cache: { firstChanged: 6, messages: 20, lostTokens: 1200 } });
    assert.match(text, /42 replies filed/);
    assert.match(text, /12 covered/);
    assert.match(text, /9 hidden/);
    assert.match(text, /30 verbatim/);
    assert.match(text, /Updates: running/);
    assert.match(text, /Hiding: assembly/i);
    assert.match(text, /message 7 of 20/);
    assert.match(text, /1,200 tokens sent again/);
});

test('formatMemoryStatus says paused, names a silent hiding mode, and marks the first request of a chat', () => {
    const text = formatMemoryStatus({ filed: 1, covered: 0, hidden: 0, verbatim: 1, paused: true, mode: 'mark', cache: null });
    assert.match(text, /1 reply filed/);
    assert.match(text, /Updates: paused/);
    assert.match(text, new RegExp(`Hiding: ${HIDING_WORDS.mark}`, 'i'));
    assert.match(text, /first request of this chat/);
});

test('formatPromptSizes shows each block against its cap and the whole request against the ceiling', () => {
    const text = formatPromptSizes({ view: 1240, recall: 890, tracker: 410, caps: { view: 2000, recall: 2000, tracker: 1200 }, total: 18000, ceiling: 24000 });
    assert.match(text, /view 1,240 of 2,000 tokens/);
    assert.match(text, /recall 890 of 2,000 tokens/);
    assert.match(text, /tracker 410 of 1,200 tokens/);
    assert.match(text, /18,000 of 24,000/);
});

test('formatPromptSizes says a block the last request did not carry, and a chat with no request yet', () => {
    const text = formatPromptSizes({ view: null, recall: 300, tracker: 0, caps: { view: 2000, recall: 2000, tracker: 1200 }, total: null, ceiling: 0 });
    assert.match(text, /view not in the last request/);
    assert.match(text, /recall 300 of 2,000 tokens/);
    assert.match(text, /tracker 0 of 1,200 tokens/);
    assert.match(formatPromptSizes({}), /no assembled request/i);
});

test('registerMemorySlashCommands adds both commands through SlashCommandParser', async () => {
    const { noteLayout } = await import('../../src/context-budget.js');
    noteLayout({ chatId: 'chat-w4-1d', cut: [], layout: { view: 2, recall: 1, instruction: 3, reminder: 4, tokens: { view: 1240, recall: 890, instruction: 85 } }, cache: null, size: { key: 'mid', context: 24000 }, request: { tokens: 18000 } });
    const added = [];
    const host = {
        SlashCommandParser: { addCommandObject: command => added.push(command) },
        SlashCommand: { fromProps: props => props },
    };
    const names = registerMemorySlashCommands(host);
    assert.deepEqual(names, ['ri-memory', 'ri-prompt']);
    assert.deepEqual(added.map(command => command.name), ['ri-memory', 'ri-prompt']);
    assert.equal(typeof added[0].callback, 'function');
    assert.match(added[0].callback(), /replies filed/);
    assert.match(added[1].callback(), /view 1,240 of 2,000 tokens/);
    assert.equal(typeof added[0].helpString, 'string');
    assert.equal(registerMemorySlashCommands(host).length, 0, 'a second call registers nothing twice');
});

test('registerMemorySlashCommands falls back to registerSlashCommand', () => {
    const seen = [];
    const host = { registerSlashCommand: (name, callback, aliases, help) => seen.push({ name, callback, aliases, help }) };
    assert.deepEqual(registerMemorySlashCommands(host), ['ri-memory', 'ri-prompt']);
    assert.deepEqual(seen.map(item => item.name), ['ri-memory', 'ri-prompt']);
    assert.match(seen[0].callback(), /Updates:/);
    assert.deepEqual(seen[0].aliases, []);
});

test('registerMemorySlashCommands reports no host instead of throwing', () => {
    assert.deepEqual(registerMemorySlashCommands(null), []);
    assert.deepEqual(registerMemorySlashCommands({}), []);
});

// ---- The Layer stats strip (src/ui/context-dashboard.js)

const { layerStatsRows, renderContext, renderMemory } = await import('../../src/ui/context-dashboard.js');

test('layerStatsRows gives covered, verbatim, three block sizes and the hiding mode', () => {
    const rows = layerStatsRows({ hidden: 12, open: 30, view: 1240, recall: 890, tracker: 410,
        caps: { view: 2000, recall: 2000, tracker: 1200 }, mode: 'stored' });
    const of = key => rows.find(row => row.key === key);
    assert.equal(rows.length, 6);
    assert.equal(of('covered').value, '12');
    assert.equal(of('verbatim').value, '30');
    assert.equal(of('view').value, '1,240 of 2,000 tokens');
    assert.equal(of('recall').value, '890 of 2,000 tokens');
    assert.equal(of('tracker').value, '410 of 1,200 tokens');
    assert.equal(of('hiding').value, HIDING_WORDS.stored);
});

test('layerStatsRows reads a block the last request did not carry as not in the last request', () => {
    const rows = layerStatsRows({ hidden: 0, open: 2, view: null, recall: null, tracker: 0, caps: { view: 1000, recall: 1000, tracker: 600 }, mode: 'assembly' });
    assert.equal(rows.find(row => row.key === 'view').value, 'not in the last request');
    assert.equal(rows.find(row => row.key === 'tracker').value, '0 of 600 tokens');
});

test('renderContext draws the Layer stats strip with the covered and verbatim counts', () => {
    const body = new Element('div');
    renderContext(body, { render() {}, openPage() {}, openSetting() {} });
    const strip = find(body, node => node.id === 'ri-layer-stats' || node.attrs.id === 'ri-layer-stats');
    assert.ok(strip, 'the Layer stats strip is on Review, Context');
    const words = strip.textContent;
    assert.match(words, /Covered/);
    assert.match(words, /Verbatim/);
    assert.match(words, /Chapter view/);
    assert.match(words, /Recall block/);
    assert.match(words, /Tracker book/);
    assert.match(words, /Hiding/);
});

test('renderMemory saves the pause switch, offers Mark only, and repairs orphan hides', async () => {
    const body = new Element('div');
    renderMemory(body, { render() {}, openPage() {}, openSetting() {} });

    const pause = find(body, node => node.attrs && node.attrs['aria-label'] === 'Pause memory updates');
    assert.ok(pause, 'the pause switch is on Setup, Memory');
    assert.equal(pause.attrs['aria-checked'], 'false');
    pause.listeners.click({ stopPropagation() {} });
    assert.equal(store.roleplay_instructions.summary.pauseUpdates, true, 'a tap saves pauseUpdates');

    const hiding = find(body, node => node.tag === 'select' && node.attrs['aria-label'] === 'How covered messages leave the prompt');
    assert.ok(hiding, 'the hiding selector is on Setup, Memory');
    assert.deepEqual(hiding.children.map(option => option.value), ['assembly', 'stored', 'mark']);
    assert.match(hiding.children[2].textContent, /don.t hide/i);
    hiding.listeners.change();
    assert.equal(store.roleplay_instructions.summary.hiding, 'assembly');

    const repair = find(body, node => node.tag === 'button' && node.textContent === 'Repair orphan hides');
    assert.ok(repair, 'the repair button is on Setup, Memory');
});

// ---- The connection test (src/ui/connections-spend.js)

const { connectionRows, renderSpendPage } = await import('../../src/ui/connections-spend.js');

test('connectionRows lists each connection a Writer or Router job uses once, with a step to test', () => {
    const rows = connectionRows();
    assert.ok(rows.length >= 1);
    assert.ok(rows.every(row => row.entry && row.name && row.key));
    assert.equal(new Set(rows.map(row => row.key)).size, rows.length, 'one row per connection');
    assert.ok(rows.some(row => row.tier === 'Writer'), 'a Writer job connection is listed');
});

test('the Spend page draws a Test connection button and a status line for each connection', () => {
    const body = new Element('div');
    renderSpendPage(body);
    const buttons = all(body, node => node.tag === 'button' && node.textContent === 'Test connection');
    assert.equal(buttons.length, connectionRows().length);
    assert.ok(all(body, node => node.className === 'ri-help ri-conn-test-status').length >= buttons.length);
    assert.ok(find(body, node => node.textContent === 'Writer and router connections'), 'the section names the Writer and router connections');
});
