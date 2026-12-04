import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';

class Element extends EventTarget {
    constructor(tag, text = '') {
        super();
        this.tag = tag;
        this.text = text;
        this.children = [];
        this.attrs = new Map();
        this.classes = new Set();
        this.classList = { add: name => this.classes.add(name), remove: name => this.classes.delete(name) };
        this.styles = new Map();
        this.style = { setProperty: (name, value) => this.styles.set(name, value) };
        this.value = '';
        this.hidden = this.disabled = false;
    }
    set textContent(text) { this.text = text; }
    get textContent() { return this.text + this.children.map(node => node.textContent).join(''); }
    get data() { return this.text; }
    get parentElement() { return this.parent; }
    get nextElementSibling() { return this.parent?.children[this.parent.children.indexOf(this) + 1]; }
    get id() { return this.getAttribute('id'); }
    append(...nodes) { for (const node of nodes) this.appendChild(node); }
    appendChild(node) { this.children.push(node); node.parent = this; }
    before(node) { this.insert(node, 0); }
    after(node) { this.insert(node, 1); }
    insert(node, offset) {
        node.remove();
        this.parent.children.splice(this.parent.children.indexOf(this) + offset, 0, node);
        node.parent = this.parent;
    }
    remove() {
        if (!this.parent) return;
        this.parent.children.splice(this.parent.children.indexOf(this), 1);
        this.parent = null;
    }
    setAttribute(name, value) { this.attrs.set(name, String(value)); }
    getAttribute(name) { return this.attrs.get(name) ?? null; }
    *walk() { yield this; for (const node of this.children) yield* node.walk(); }
    contains(node) { return [...this.walk()].includes(node); }
    querySelector(selector) {
        if (selector.startsWith('.')) return [...this.walk()].find(node => node.className === selector.slice(1));
        return null;
    }
    closest() { return null; }
    focus() { document.activeElement = this; }
    getBoundingClientRect() {
        if (this.id === 'ri_find_bar') return { left: 0, right: this.fixtureWidth ?? 320, top: 680, bottom: 790, height: 110 };
        return this.rect || { top: 0, bottom: 800, height: 800 };
    }
    click() { if (!this.disabled) this.dispatchEvent(new Event('click')); }
}

const doc = new EventTarget();
globalThis.Node = Element;
globalThis.document = doc;
const { startChatFind, endChatFind } = await import('../src/ui/chat-find.js');
const { builtinQuickActions, costWords, listQuickActions } = await import('../src/quick-actions.js');

let host, body, chatNode, composer, rendered, writes, prompts, events;

function draw(index, parts = [host.chat[index].mes]) {
    const node = new Element('div');
    node.setAttribute('mesid', index);
    node.rect = { top: 100 + index * 90, bottom: 170 + index * 90, height: 70 };
    const area = new Element('div');
    area.className = 'mes_text';
    for (const [i, part] of parts.entries()) {
        const span = new Element(i % 2 ? 'em' : 'span');
        span.append(new Element('#text', part));
        area.append(span);
    }
    node.append(area);
    rendered.set(index, node);
    return node;
}

beforeEach(() => {
    rendered = new Map();
    writes = [];
    prompts = [];
    body = new Element('body');
    body.dataset = {};
    chatNode = new Element('div');
    chatNode.scrollTop = 0;
    composer = new Element('div');
    composer.setAttribute('id', 'ri_composer_bar');
    body.append(chatNode, composer);
    Object.assign(doc, {
        head: new Element('head'), documentElement: { clientHeight: 800 }, body, activeElement: composer,
        createElement: tag => new Element(tag), createTextNode: text => new Element('#text', text),
        getElementById: id => [...doc.head.walk(), ...body.walk()].find(node => node.id === id),
        querySelector(selector) {
            if (selector === '#chat') return chatNode;
            if (selector === '#chat .mes[mesid]') return rendered.get(Math.min(...rendered.keys()));
            const match = /^#chat \.mes\[mesid="(\d+)"\]$/.exec(selector);
            return match ? rendered.get(Number(match[1])) : null;
        },
        createTreeWalker(area) {
            const nodes = [...area.walk()].filter(node => node.tag === '#text');
            return { nextNode() { return this.currentNode = nodes.shift(); } };
        },
        createRange() {
            return {
                setStart(node, offset) { this.start = [node.text, offset]; },
                setEnd(node, offset) { this.end = [node.text, offset]; },
                getBoundingClientRect: () => ({ top: 115, height: 18 }),
            };
        },
    });
    events ??= new Map();
    host = {
        chat: [{ mes: 'Rain' }, { mes: 'rain rain', extra: { keep: 1 } }, { mes: 'no match' }],
        chatMetadata: {}, extensionSettings: {},
        getCurrentChatId: () => 'fixture-chat',
        eventTypes: Object.fromEntries(['MORE_MESSAGES_LOADED', 'CHAT_CHANGED', 'MESSAGE_DELETED', 'MESSAGE_UPDATED',
            'MESSAGE_SWIPED', 'CHARACTER_MESSAGE_RENDERED', 'USER_MESSAGE_RENDERED'].map(name => [name, name])),
        eventSource: {
            on(name, fn) { events.set(name, fn); },
            async emit(name, ...args) {
                if (name === 'MESSAGE_UPDATED') writes.push(['event', ...args]);
                await events.get(name)?.(...args);
            },
        },
        updateMessageBlock(index, message) {
            writes.push(['render', index, message.mes]);
            if (message.extra) message.extra.keep = 2;
            if (rendered.has(index)) draw(index);
        },
        async saveChat() { writes.push(['save', ...host.chat.map(message => message.mes)]); },
        async showMoreMessages(count) {
            const first = Math.min(...rendered.keys());
            for (let index = first - count; index < first; index++) draw(index);
            await this.eventSource.emit('MORE_MESSAGES_LOADED');
        },
    };
    globalThis.SillyTavern = { getContext: () => host };
    globalThis.confirm = question => { prompts.push(question); return true; };
    globalThis.CSS = { highlights: new Map() };
    globalThis.Highlight = class { constructor(range) { this.range = range; } };
    globalThis.NodeFilter = { SHOW_TEXT: 4 };
    draw(1, ['ra', 'in rain']);
    draw(2);
});

afterEach(() => { endChatFind(); delete globalThis.visualViewport; });

const bar = () => document.getElementById('ri_find_bar');
const count = () => bar().querySelector('.ri-find-count').textContent;
const note = () => bar().querySelector('.ri-find-note').textContent;
const controls = () => [...bar().walk()];
const button = (label, attrs = null) => controls().find(node => node.tag === 'button' && node.textContent === label && (!attrs || node.getAttribute(attrs) !== null));
const field = label => controls().find(node => node.tag === 'input' && node.getAttribute('aria-label') === label);
const mark = () => CSS.highlights.get('ri-chat-find')?.range;
const key = (node, value) => node.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: value }));

async function type(value) {
    const input = field('Find in chat');
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await wait(180);
}

test('find loads earlier messages, counts matches, wraps and highlights across formatted text without saving', async () => {
    startChatFind();
    assert.ok(body.children.indexOf(bar()) < body.children.indexOf(composer));
    assert.equal(bar().querySelector('.ri-find-count').getAttribute('aria-live'), 'polite');
    await type('rain');
    assert.equal(count(), '1 of 3');
    assert.ok(rendered.has(0));
    assert.deepEqual(mark().start, ['Rain', 0]);
    button('Previous').click();
    assert.equal(count(), '3 of 3');
    key(field('Find in chat'), 'Enter');
    assert.equal(count(), '1 of 3');
    button('Next').click();
    assert.equal(count(), '2 of 3');
    assert.deepEqual(mark().start, ['ra', 0]);
    assert.deepEqual(mark().end, ['in rain', 2]);
    button('Match case').click();
    assert.equal(count(), '1 of 2');
    assert.deepEqual(writes, []);
    assert.deepEqual(prompts, []);
    button('Done').click();
    assert.equal(bar(), undefined);
    assert.equal(mark(), undefined);
    assert.equal(doc.activeElement, composer);
});

test('a missing host loader keeps earlier matches in the count and gives the Show more messages instruction', async () => {
    delete host.showMoreMessages;
    startChatFind();
    await type('rain');
    assert.equal(count(), '1 of 3');
    assert.equal(note(), 'This match is in an earlier message. Tap Show more messages to see it.');
    draw(0);
    await host.eventSource.emit('MORE_MESSAGES_LOADED');
    assert.equal(note(), '');
    assert.ok(mark());
    assert.deepEqual(writes, []);
});

test('Replace all asks once, redraws and emits one update per changed message, saves once and can undo', async () => {
    host.chatMetadata.ri_memory = { imported: true };
    startChatFind();
    await type('rain');
    button('Replace', 'aria-expanded').click();
    field('Replace with').value = 'sun';
    button('Replace all').click();
    await wait(0);
    assert.deepEqual(prompts, ['Replace 3 matches in 2 messages? You will change the saved text of those messages. Roleplay Instructions may leave out saved story details tied to the old text. It may use a model later to rebuild chapter summaries that cover the edited messages.']);
    assert.deepEqual(writes, [
        ['render', 0, 'sun'], ['render', 1, 'sun sun'], ['save', 'sun', 'sun sun', 'no match'], ['event', 0], ['event', 1],
    ]);
    assert.deepEqual(host.chat[1].extra, { keep: 1 });
    assert.equal(count(), 'No matches');
    assert.equal(button('Undo').hidden, false);
    button('Undo').click();
    await wait(0);
    assert.deepEqual(writes.slice(5), [
        ['render', 0, 'Rain'], ['render', 1, 'rain rain'], ['save', 'Rain', 'rain rain', 'no match'], ['event', 0], ['event', 1],
    ]);
    assert.equal(button('Undo').hidden, true);
});

test('canceling Replace all changes nothing and Replace changes only the selected match', async () => {
    startChatFind(1);
    await type('rain');
    assert.equal(count(), '2 of 3');
    const disclosure = button('Replace', 'aria-expanded');
    disclosure.click();
    assert.equal(disclosure.getAttribute('aria-expanded'), 'true');
    field('Replace with').value = 'sun';
    const ask = globalThis.confirm;
    globalThis.confirm = question => { ask(question); return false; };
    button('Replace all').click();
    assert.equal(prompts.length, 1);
    assert.deepEqual(writes, []);
    controls().find(node => node.tag === 'button' && node.textContent === 'Replace' && !node.getAttribute('aria-expanded')).click();
    await wait(0);
    assert.deepEqual(writes, [['render', 1, 'sun rain'], ['save', 'Rain', 'sun rain', 'no match'], ['event', 1]]);
    assert.equal(prompts.length, 1);
});

test('failed saves restore text and leave the replacement available to retry', async () => {
    const save = host.saveChat;
    host.saveChat = async () => { throw new Error('fixture save failure'); };
    startChatFind();
    await type('rain');
    button('Replace', 'aria-expanded').click();
    field('Replace with').value = 'sun';
    button('Replace all').click();
    await wait(0);
    assert.equal(note(), "Couldn't save your changes. Try again.");
    assert.deepEqual(host.chat.map(message => message.mes), ['Rain', 'rain rain', 'no match']);
    assert.equal(button('Undo').hidden, true);
    host.saveChat = save;
    button('Replace all').click();
    await wait(0);
    assert.equal(note(), 'Replaced 3 matches.');
});

test('the bar follows the visual viewport, works without inline highlighting and clears on chat change', async () => {
    const viewport = new EventTarget();
    Object.assign(viewport, { width: 320, height: 480, offsetLeft: 0, offsetTop: 10 });
    globalThis.visualViewport = viewport;
    delete globalThis.Highlight;
    startChatFind();
    for (const width of [320, 523, 1006]) {
        bar().fixtureWidth = viewport.width = width;
        viewport.dispatchEvent(new Event('resize'));
        assert.equal(bar().classes.has('ri-find-keyboard'), true);
        assert.equal(bar().styles.get('--ri-find-bottom'), '310px');
        assert.equal(bar().styles.get('--ri-find-width'), `${width}px`);
    }
    viewport.height = 790;
    viewport.dispatchEvent(new Event('resize'));
    assert.equal(bar().classes.has('ri-find-keyboard'), false);
    await type('rain');
    assert.equal(count(), '1 of 3');
    assert.notEqual(chatNode.scrollTop, 0);
    assert.equal(mark(), undefined);
    await host.eventSource.emit('CHAT_CHANGED');
    assert.equal(bar(), undefined);
});

test('Find in chat is a built-in bar action that runs in code', () => {
    const id = 'builtin:find:messages';
    assert.deepEqual(builtinQuickActions().find(action => action.id === id), { id, family: 'find', kind: 'find', title: 'Find in chat' });
    assert.ok(listQuickActions('', { allKinds: true }).some(action => action.id === id && action.barOnly));
    assert.equal(costWords('find'), 'Runs in code');
});
