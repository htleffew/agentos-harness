// W4-1A: the prompt waterfall and the visual cache boundary in Request memory, plus the optional single-shot
// "edit next send" editor. The pure half of inject.js is imported with no host; the view is drawn with a small Element
// stub, the same shape the other unit hosts use.
import { test } from 'node:test';
import assert from 'node:assert/strict';

class Element {
    constructor(tag, text = '') {
        this.tag = tag;
        this.children = [];
        this.attrs = {};
        this.listeners = {};
        this.className = '';
        this.style = {};
        this.value = '';
        this.text = text;
        this.parent = null;
    }
    set textContent(text) { this.text = String(text); this.children = []; }
    get textContent() { return this.text + this.children.map(child => typeof child === 'string' ? child : child.textContent).join(''); }
    get firstChild() { return this.children[0]; }
    appendChild(node) { node.parent = this; this.children.push(node); return node; }
    append(...nodes) { for (const node of nodes) this.appendChild(node); }
    prepend(node) { node.parent = this; this.children.unshift(node); }
    replaceChildren(...nodes) { this.children = nodes; for (const node of nodes) node.parent = this; }
    setAttribute(name, value) { this.attrs[name] = String(value); }
    getAttribute(name) { return this.attrs[name] ?? null; }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    removeEventListener(type, fn) { if (this.listeners[type] === fn) delete this.listeners[type]; }
    remove() { this.removed = true; if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); }
    focus() { this.focused = true; }
    closest() { return null; }
    querySelector() { return null; }
    querySelectorAll() { return []; }
    *walk() { yield this; for (const child of this.children) if (child instanceof Element) yield* child.walk(); }
}

const body = new Element('body');
globalThis.Node = Element;
globalThis.document = { body, createElement: tag => new Element(tag), createTextNode: text => new Element('#text', text), addEventListener() {}, removeEventListener() {} };
globalThis.MutationObserver ??= class { observe() {} };

const inject = await import('../../src/memory/inject.js');
const sent = await import('../../src/ui/what-was-sent.js');
const editor = await import('../../src/ui/prompt-edit-modal.js');

const { MEMORY_INSTRUCTION, RULE_REMINDER, tokensOf } = inject;
const all = node => [...node.walk()];
const findButton = (node, text) => all(node).find(child => child.tag === 'button' && child.textContent === text);
const textOf = parts => (Array.isArray(parts) ? parts : [parts]).map(part => part.textContent).join(' ');

const request = () => [
    { role: 'system', content: 'Preset rules and the character card.' },
    { role: 'system', content: MEMORY_INSTRUCTION },
    { role: 'system', content: '<story_so_far>\n<chapter n="1">They met.</chapter>\n</story_so_far>' },
    { role: 'system', content: '<recall>\n<record id="r1">The key is brass.</record>\n</recall>' },
    { role: 'system', content: RULE_REMINDER },
    { role: 'user', content: 'I knock.' },
    { role: 'assistant', content: 'The door opens.' },
];

test('waterfall labels each part of the request and counts its tokens', () => {
    const rows = inject.waterfall(request());
    assert.deepEqual(rows.map(row => row.label),
        ['System / Preset', 'Memory notes', 'Chapter view', 'Recall block', 'Rule reminder', 'Chat message', 'Chat message']);
    assert.deepEqual(rows.map(row => row.role), ['system', 'system', 'system', 'system', 'system', 'user', 'assistant']);
    assert.deepEqual(rows.map(row => row.index), [0, 1, 2, 3, 4, 5, 6]);
    assert.equal(rows[5].tokens, tokensOf('I knock.'));
    assert.equal(rows[6].tokens, tokensOf('The door opens.'));
});

test('a waterfall preview is one trimmed line, cut at 120 characters', () => {
    const long = `${'word '.repeat(40)}`;
    const [row] = inject.waterfall([{ role: 'user', content: `  first\n\nsecond  ` }]);
    assert.equal(row.preview, 'first second');
    const [many] = inject.waterfall([{ role: 'user', content: long }]);
    assert.ok(many.preview.length > 120 && many.preview.length <= 123);
    assert.ok(many.preview.endsWith('...'));
});

test('prefixReport names the differing message on each side', () => {
    const prev = [{ role: 'system', content: 'same' }, { role: 'user', content: 'old words' }, { role: 'assistant', content: 'reply' }];
    const next = [{ role: 'system', content: 'same' }, { role: 'user', content: 'new words' }, { role: 'assistant', content: 'reply' }];
    const report = inject.prefixReport(prev, next);
    assert.equal(report.firstChanged, 1);
    assert.deepEqual(report.changedPrev, { role: 'user', text: 'old words' });
    assert.deepEqual(report.changedNext, { role: 'user', text: 'new words' });
});

test('a diff snippet stops at 400 characters', () => {
    const prev = [{ role: 'system', content: 'same' }, { role: 'user', content: 'a'.repeat(500) }];
    const next = [{ role: 'system', content: 'same' }, { role: 'user', content: 'b'.repeat(500) }];
    assert.equal(inject.prefixReport(prev, next).changedPrev.text.length, 400);
    assert.equal(inject.prefixReport(prev, next).changedNext.text.length, 400);
});

test('an appended request has no changed side, and a removed message has only the previous side', () => {
    const prev = [{ role: 'user', content: 'one' }, { role: 'assistant', content: 'two' }];
    const appended = inject.prefixReport(prev, [...prev, { role: 'user', content: 'three' }]);
    assert.equal(appended.firstChanged, 2);
    assert.equal(appended.changedPrev, null);
    assert.equal(appended.changedNext, null);
    const removed = inject.prefixReport(prev, prev.slice(0, 1));
    assert.equal(removed.firstChanged, 1);
    assert.deepEqual(removed.changedPrev, { role: 'assistant', text: 'two' });
    assert.equal(removed.changedNext, null);
    const same = inject.prefixReport(prev, prev);
    assert.equal(same.changedPrev, null);
    assert.equal(same.changedNext, null);
});

test('buildSentRecord keeps the waterfall and the changed sides', () => {
    const previous = request();
    const messages = request();
    messages[3] = { role: 'system', content: '<recall>\n<record id="r1">The key is iron.</record>\n</recall>' };
    const record = sent.buildSentRecord({ messages, previous, size: 'mid' });
    assert.equal(record.waterfall.length, messages.length);
    assert.equal(record.waterfall[1].label, 'Memory notes');
    assert.equal(record.cache.firstChanged, 3);
    assert.equal(record.cache.changedPrev.role, 'system');
    assert.match(record.cache.changedPrev.text, /brass/);
    assert.match(record.cache.changedNext.text, /iron/);
});

test('waterfallRows adds a running total in order', () => {
    const rows = sent.waterfallRows([
        { index: 0, role: 'system', label: 'System / Preset', tokens: 5 },
        { index: 1, role: 'user', label: 'Chat message', tokens: 7 },
    ]);
    assert.deepEqual(rows.map(row => [row.tokens, row.cumulative]), [[5, 5], [7, 12]]);
});

test('the view marks the cached prefix, the cache break and the two differing messages', () => {
    const previous = request();
    const messages = request();
    messages[3] = { role: 'system', content: '<recall>\n<record id="r1">The key is iron.</record>\n</recall>' };
    const record = sent.buildSentRecord({ messages, previous, size: 'mid' });
    const view = new Element('div');
    view.append(...sent.sentView(record));
    const text = textOf(view);
    assert.match(text, /Prompt waterfall/);
    assert.match(text, /#1/);
    assert.match(text, /Memory notes/);
    assert.match(text, /in all/);
    assert.match(text, /CACHED PREFIX/);
    assert.match(text, /CACHE BREAK · REPROCESSED/);
    assert.match(text, /Previous/);
    assert.match(text, /Current/);
    const rows = all(view).filter(node => node.getAttribute('data-ri-wf-index') !== null);
    assert.equal(rows.length, messages.length);
    assert.equal(rows[0].getAttribute('data-ri-wf-cached'), 'true');
    assert.equal(rows[2].getAttribute('data-ri-wf-cached'), 'true');
    assert.equal(rows[3].getAttribute('data-ri-wf-cached'), 'false');
    assert.ok(all(view).some(node => node.getAttribute('data-ri-wf-break') !== null));
    assert.ok(all(view).some(node => node.getAttribute('data-ri-wf-diff') !== null));
    assert.ok(all(view).some(node => /in all$/.test(node.textContent) && node.textContent !== '0 in all'));
});

test('an append-only request marks a break at the new message and shows no diff', () => {
    const previous = request();
    const messages = [...request(), { role: 'user', content: 'One more line.' }];
    const record = sent.buildSentRecord({ messages, previous, size: 'mid' });
    const view = new Element('div');
    view.append(...sent.sentView(record));
    assert.match(textOf(view), /CACHE BREAK · REPROCESSED/);
    assert.equal(all(view).some(node => node.getAttribute('data-ri-wf-diff') !== null), false);
});

test('a removed message shows the previous side and no current message', () => {
    const previous = request();
    const messages = request().slice(0, 3);
    const record = sent.buildSentRecord({ messages, previous, size: 'mid' });
    const view = new Element('div');
    view.append(...sent.sentView(record));
    const text = textOf(view);
    assert.match(text, /Previous/);
    assert.match(text, /No message here/);
    assert.doesNotMatch(text, /whole request matches/);
});

test('an unchanged request says the whole thing matches', () => {
    const previous = request();
    const record = sent.buildSentRecord({ messages: request(), previous, size: 'mid' });
    const view = new Element('div');
    view.append(...sent.sentView(record));
    assert.match(textOf(view), /The whole request matches the previous one/);
});

test('the editor is off until armed and a dry run keeps it armed', async () => {
    editor.disarmEditNextSend();
    assert.equal(await editor.interceptEditNextSend({ chat: [{ role: 'user', content: 'x' }] }), null);
    assert.equal(editor.editNextSendArmed(), false);
    editor.armEditNextSend();
    assert.equal(await editor.interceptEditNextSend({ chat: [{ role: 'user', content: 'x' }], dryRun: true }), null);
    assert.equal(editor.editNextSendArmed(), true);
    editor.disarmEditNextSend();
});

test('Save writes the edited list into data.chat and turns the editor off', async () => {
    globalThis.SillyTavern = { getContext: () => ({ stopGeneration() {} }) };
    const data = { chat: [{ role: 'user', content: 'hello' }] };
    editor.armEditNextSend();
    const pending = editor.interceptEditNextSend(data);
    const area = all(body).find(node => node.getAttribute('data-ri-prompt-edit-text') !== null);
    assert.ok(area, 'the editor shows a text area');
    area.value = JSON.stringify([{ role: 'system', content: 'edited' }, { role: 'user', content: 'kept' }]);
    findButton(body, 'Save changes').listeners.click();
    assert.deepEqual(await pending, { action: 'save' });
    assert.deepEqual(data.chat, [{ role: 'system', content: 'edited' }, { role: 'user', content: 'kept' }]);
    assert.equal(editor.editNextSendArmed(), false);
    assert.equal(all(body).some(node => node.getAttribute('data-ri-prompt-edit') !== null), false);
});

test('Discard keeps the assembled request and Cancel generation stops it', async () => {
    let stopped = 0;
    globalThis.SillyTavern = { getContext: () => ({ stopGeneration: () => { stopped += 1; } }) };
    const first = { chat: [{ role: 'user', content: 'keep me' }] };
    editor.armEditNextSend();
    const discarding = editor.interceptEditNextSend(first);
    findButton(body, 'Discard changes').listeners.click();
    assert.deepEqual(await discarding, { action: 'discard' });
    assert.deepEqual(first.chat, [{ role: 'user', content: 'keep me' }]);
    assert.equal(editor.editNextSendArmed(), false);

    const second = { chat: [{ role: 'user', content: 'stop me' }] };
    editor.armEditNextSend();
    const cancelling = editor.interceptEditNextSend(second);
    findButton(body, 'Cancel generation').listeners.click();
    assert.deepEqual(await cancelling, { action: 'cancel' });
    assert.equal(stopped, 1);
    assert.equal(editor.editNextSendArmed(), false);
});

test('a broken list keeps the editor open and says what to fix', async () => {
    globalThis.SillyTavern = { getContext: () => ({ stopGeneration() {} }) };
    const data = { chat: [{ role: 'user', content: 'hello' }] };
    editor.armEditNextSend();
    const pending = editor.interceptEditNextSend(data);
    const area = all(body).find(node => node.getAttribute('data-ri-prompt-edit-text') !== null);
    area.value = JSON.stringify({ role: 'user', content: 'not a list' });
    findButton(body, 'Save changes').listeners.click();
    const error = all(body).find(node => node.getAttribute('data-ri-prompt-edit-error') !== null);
    assert.equal(error.textContent, 'The request must be a list of messages.');
    assert.deepEqual(data.chat, [{ role: 'user', content: 'hello' }]);
    assert.equal(editor.editNextSendArmed(), true);
    findButton(body, 'Discard changes').listeners.click();
    await pending;
});

test('the YAML view is offered when SillyTavern exposes its library, with JSON as the fallback', () => {
    const yaml = { parse: text => JSON.parse(text), stringify: value => JSON.stringify(value) };
    const host = { libs: { yaml } };
    assert.deepEqual(editor.promptFormats(host), ['yaml', 'json']);
    assert.deepEqual(editor.promptFormats({}), ['json']);
    const chat = [{ role: 'user', content: 'hi' }];
    assert.equal(editor.formatPrompt(chat, 'yaml', host), JSON.stringify(chat));
    assert.deepEqual(editor.parsePrompt(JSON.stringify(chat), 'yaml', host), chat);
    assert.equal(editor.formatPrompt(chat, 'json', host), JSON.stringify(chat, null, 2));
});

test('Request memory offers the one-shot editor button and it arms on click', () => {
    editor.disarmEditNextSend();
    const control = sent.editNextSendControl();
    assert.equal(control.textContent, 'Edit next send (1x)');
    assert.equal(control.getAttribute('aria-pressed'), 'false');
    control.listeners.click();
    assert.equal(editor.editNextSendArmed(), true);
    assert.equal(control.textContent, 'Edit next send armed');
    assert.equal(control.getAttribute('aria-pressed'), 'true');
    control.listeners.click();
    assert.equal(editor.editNextSendArmed(), false);
    assert.equal(control.textContent, 'Edit next send (1x)');
});
