// W4-1B: the three hiding modes, the orphan repair, and the chat's excluded badges.
// Run with: node --test tests/unit/hide_badges_repair.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

// A small page: enough for the badge module to draw a pill and nothing else.
class FakeNode { constructor() { this.children = []; } }
globalThis.Node = FakeNode;
function fakeNode(attributes = {}) {
    const node = Object.assign(new FakeNode(), {
        attrs: { ...attributes }, className: '', textContent: '', style: {},
        dataset: {}, parentElement: null, tagName: 'DIV', listeners: {},
        classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
        getAttribute(key) { return key in node.attrs ? node.attrs[key] : null; },
        setAttribute(key, value) { node.attrs[key] = String(value); },
        removeAttribute(key) { delete node.attrs[key]; },
        appendChild(child) { child.parentElement = node; node.children.push(child); return child; },
        append(...kids) { for (const kid of kids) node.appendChild(kid); },
        insertBefore(child, ref) {
            child.parentElement = node;
            const at = ref ? node.children.indexOf(ref) : -1;
            node.children.splice(at < 0 ? node.children.length : at, 0, child);
            return child;
        },
        remove() {
            const parent = node.parentElement;
            if (!parent) return;
            const at = parent.children.indexOf(node);
            if (at >= 0) parent.children.splice(at, 1);
        },
        querySelector(selector) {
            const want = selector.replace(/^:scope > /, '').replace(/^\./, '');
            const walk = parent => {
                for (const child of parent.children) {
                    const names = String(child.className || '').split(/\s+/);
                    if (names.includes(want)) return child;
                    const hit = walk(child);
                    if (hit) return hit;
                }
                return null;
            };
            return walk(node);
        },
        querySelectorAll() { return []; },
        addEventListener(name, fn) { (node.listeners[name] ||= []).push(fn); },
        click() { for (const fn of node.listeners.click || []) fn({ preventDefault() {}, stopPropagation() {} }); },
    });
    return node;
}

const host = { chat: [], chatMetadata: {}, extensionSettings: {}, getCurrentChatId: () => 'chat-1', saveChat: async () => {} };
globalThis.SillyTavern = { getContext: () => host };
globalThis.$ = () => ({ attr() {} });
globalThis.document = {
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: tag => { const node = fakeNode(); node.tagName = String(tag).toUpperCase(); return node; },
    createTextNode: text => { const node = new FakeNode(); node.textContent = String(text); return node; },
    head: { append() {} },
    addEventListener() {},
};
globalThis.window = {};

const { hidingMode, installAssemblyHiding, lastChapterAssembly, planOrphanedHiding, repairOrphanedHiding, INTERCEPTOR } =
    await import('../../src/hide.js');
const { exclusionStateFor, refreshExcludedBadges, startExcludedBadges, EXCLUDED_EVENTS } =
    await import('../../src/ui/chat-excluded.js');
const source = file => readFileSync(new URL(`../../src/${file}`, import.meta.url), 'utf8');

const freshHost = () => {
    host.chat = [];
    host.chatMetadata = {};
    host.extensionSettings = {};
    return host;
};

const message = (mark, extra = {}) => ({ name: 'Hale', mes: `reply ${mark}`, send_date: mark, extra: { ri_memory: { mark }, ...extra } });

// ---------- the three hiding modes ----------

test('hidingMode reads assembly by default and stored or mark when chosen', () => {
    freshHost();
    assert.equal(hidingMode(), 'assembly');
    host.extensionSettings = { roleplay_instructions: { summary: { hiding: 'stored' } } };
    assert.equal(hidingMode(), 'stored');
    host.extensionSettings = { roleplay_instructions: { summary: { hiding: 'mark' } } };
    assert.equal(hidingMode(), 'mark');
    host.extensionSettings = { roleplay_instructions: { summary: { hiding: 'nonsense' } } };
    assert.equal(hidingMode(), 'assembly');
});

test('assembly mode leaves the covered messages out of the prompt and sets no tag', async () => {
    freshHost();
    host.chat = [{ mes: 'opening' }, message('m1'), message('m2'), message('m3')];
    const covered = new Set(['m1', 'm2']);
    let applied = null;
    installAssemblyHiding(() => ({ covered, view: 'chapter view', chapters: ['c1'], hide: true,
        apply: (prompt, taken) => { applied = [...taken]; return { removed: taken.size, inserted: true, at: 1 }; } }));
    await globalThis[INTERCEPTOR]([{ mark: 'm1' }, { mark: 'm2' }, { mark: 'm3' }], 0, null, 'normal');
    assert.deepEqual(applied, ['m1', 'm2']);
    assert.equal(host.chat[1].is_system, undefined);
    assert.equal(host.chat[1].extra.ri_memory_hidden, undefined);
    assert.equal(lastChapterAssembly().mode, 'assembly');
    assert.equal(lastChapterAssembly().removed, 2);
});

test('mark mode leaves the prompt untouched and tags the covered messages without hiding them', async () => {
    freshHost();
    host.extensionSettings = { roleplay_instructions: { summary: { hiding: 'mark' } } };
    host.chat = [{ mes: 'opening' }, message('m1'), message('m2', { other_memory: true }), message('m3')];
    const covered = new Set(['m1', 'm2']);
    let applied = null;
    installAssemblyHiding(() => ({ covered, view: 'chapter view', chapters: ['c1'], hide: true,
        apply: (prompt, taken, view) => { applied = { taken: [...taken], view }; return { removed: taken.size, inserted: !!view, at: 1 }; } }));
    await globalThis[INTERCEPTOR]([{ mark: 'm1' }, { mark: 'm2' }, { mark: 'm3' }], 0, null, 'normal');
    assert.deepEqual(applied, { taken: [], view: '' }, 'the prompt and its view stay as they were');
    assert.equal(host.chat[1].extra.ri_memory_hidden, true);
    assert.equal(host.chat[2].extra.ri_memory_hidden, true);
    assert.equal(host.chat[2].is_system, undefined, 'another memory extension keeps its own is_system');
    assert.equal(host.chat[3].extra.ri_memory_hidden, undefined);
    assert.equal(host.chat[1].is_system, undefined);
    assert.equal(lastChapterAssembly().mode, 'mark');
    assert.equal(lastChapterAssembly().marked, 2);
    // A later request with m2 no longer covered clears only that tag.
    const next = new Set(['m1']);
    installAssemblyHiding(() => ({ covered: next, view: 'chapter view', chapters: ['c1'], hide: true,
        apply: () => ({ removed: 0, inserted: false, at: -1 }) }));
    await globalThis[INTERCEPTOR]([], 0, null, 'normal');
    assert.equal(host.chat[1].extra.ri_memory_hidden, true);
    assert.equal(host.chat[2].extra.ri_memory_hidden, undefined, 'an uncovered mark is cleared');
});

// ---------- orphaned hiding repair ----------

test('the planner picks stale flags only and says which owned is_system', () => {
    const chat = [
        { mes: 'opening' },
        { mes: 'kept', extra: { ri_memory: { mark: 'm1' }, ri_memory_hidden: true }, is_system: true },
        { mes: 'stale', extra: { ri_memory: { mark: 'm2' }, ri_memory_hidden: true, ri_memory_hidden_system: true }, is_system: true },
        { mes: 'mark only', extra: { ri_memory: { mark: 'm3' }, ri_memory_hidden: true, ri_memory_hidden_system: false }, is_system: true },
        { mes: 'manual hide', is_system: true },
        { mes: 'legacy', extra: { ri_memory: { mark: 'm5' }, ri_memory_hidden: true }, is_system: true },
    ];
    assert.deepEqual(planOrphanedHiding(chat, new Set(['m1'])), [
        { index: 2, restoreSystem: true },
        { index: 3, restoreSystem: false },
        { index: 5, restoreSystem: true },
    ]);
    assert.deepEqual(planOrphanedHiding(null, new Set()), []);
});

test('repair clears stale flags, restores only the is_system it set, and reports how many', () => {
    freshHost();
    host.chat = [
        { mes: 'opening' },
        { mes: 'kept', extra: { ri_memory: { mark: 'm1' }, ri_memory_hidden: true }, is_system: true },
        { mes: 'owned', extra: { ri_memory: { mark: 'm2' }, ri_memory_hidden: true, ri_memory_hidden_system: true }, is_system: true },
        { mes: 'mark only', extra: { ri_memory: { mark: 'm3' }, ri_memory_hidden: true, ri_memory_hidden_system: false }, is_system: true },
        { mes: 'manual', is_system: true },
    ];
    assert.deepEqual(repairOrphanedHiding({ covered: new Set(['m1']), persist: false }), { cleared: 2 });
    assert.equal(host.chat[1].extra.ri_memory_hidden, true);
    assert.equal(host.chat[1].is_system, true);
    assert.equal(host.chat[2].extra.ri_memory_hidden, undefined);
    assert.equal(host.chat[2].is_system, false, 'the hide this extension set is undone');
    assert.equal(host.chat[3].extra.ri_memory_hidden, undefined);
    assert.equal(host.chat[3].is_system, true, 'another extension keeps its is_system');
    assert.equal(host.chat[4].is_system, true, 'a manual hide is never touched');
});

test('repair with no coverage clears every flag it owns', () => {
    freshHost();
    host.chat = [{ mes: 'opening' },
        { mes: 'one', extra: { ri_memory: { mark: 'm1' }, ri_memory_hidden: true }, is_system: true },
        { mes: 'manual', is_system: true }];
    assert.deepEqual(repairOrphanedHiding({ persist: false }), { cleared: 1 });
    assert.equal(host.chat[1].is_system, false);
    assert.equal(host.chat[2].is_system, true);
});

// ---------- the excluded badges ----------

test('a message reads as covered by a chapter, hidden by hand, marked, or not excluded', () => {
    const chapters = new Map([[1, 3]]);
    assert.deepEqual(exclusionStateFor({ mes: 'reply' }, chapters, 1),
        { excluded: true, reason: 'chapter', label: 'In Chapter 3 · not sent' });
    assert.deepEqual(exclusionStateFor({ mes: 'reply', is_system: true }, chapters, 7),
        { excluded: true, reason: 'manual', label: 'Excluded from prompts' });
    assert.deepEqual(exclusionStateFor({ mes: 'reply', extra: { ri_memory_hidden: true } }, chapters, 7),
        { excluded: true, reason: 'mark', label: 'Marked covered' });
    assert.deepEqual(exclusionStateFor({ mes: 'reply' }, chapters, 7), { excluded: false, reason: '', label: '' });
    assert.deepEqual(exclusionStateFor(null, chapters, 2), { excluded: false, reason: '', label: '' });
});

test('a SillyTavern notice is never excluded, and a chapter outranks a manual hide', () => {
    const chapters = new Map([[4, 2]]);
    assert.deepEqual(exclusionStateFor({ mes: 'Night falls.', is_system: true, extra: { type: 'narrator' } }, chapters, 4),
        { excluded: false, reason: '', label: '' });
    assert.equal(exclusionStateFor({ mes: 'x', is_system: true }, chapters, 4).reason, 'chapter');
    assert.equal(exclusionStateFor({ mes: 'x', is_system: true, extra: { ri_memory_hidden: true } }, chapters, 9).reason, 'manual');
});

test('refresh paints the reason on the message and draws one pill, a Show button only for a manual hide', async () => {
    freshHost();
    const nodes = [
        fakeNode({ mesid: '1' }),
        fakeNode({ mesid: '2' }),
        fakeNode({ mesid: '3' }),
    ];
    const chatRoot = fakeNode({ id: 'chat' });
    chatRoot.querySelectorAll = () => nodes;
    globalThis.document.getElementById = id => (id === 'chat' ? chatRoot : null);
    host.chat = [{ mes: 'opening' }, { mes: 'one' }, { mes: 'two', is_system: true }, { mes: 'three' }];

    assert.equal(refreshExcludedBadges({ coverage: new Map([[1, 2]]) }), 2);
    assert.equal(nodes[0].attrs['data-ri-excluded'], 'chapter');
    assert.equal(nodes[0].querySelector('.ri-excluded-pill').tagName, 'SPAN');
    const text = node => String(node.textContent || '') + node.children.map(text).join('');
    assert.match(text(nodes[0].querySelector('.ri-excluded-pill')), /In Chapter 2 · not sent/);
    assert.equal(nodes[1].attrs['data-ri-excluded'], 'manual');
    const pill = nodes[1].querySelector('.ri-excluded-pill');
    assert.equal(pill.tagName, 'BUTTON');
    assert.match(pill.attrs['aria-label'], /Excluded from prompts/);
    assert.equal(nodes[2].attrs['data-ri-excluded'], undefined);

    // One tap on Show brings the manual hide back.
    let saved = 0;
    host.saveChat = async () => { saved++; };
    globalThis.document.querySelector = selector => {
        const found = /mesid="(\d+)"/.exec(selector);
        return found ? nodes.find(node => node.attrs.mesid === found[1]) || null : null;
    };
    pill.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(host.chat[2].is_system, false);
    assert.equal(nodes[1].attrs.is_system, 'false');
    assert.equal(nodes[1].attrs['data-ri-excluded'], undefined, 'the badge goes with the hide');
    assert.equal(saved, 1);
});

test('startExcludedBadges listens for the chat and message events and starts once', () => {
    freshHost();
    globalThis.document.getElementById = () => null;
    host.eventTypes = Object.fromEntries(EXCLUDED_EVENTS.map((name, i) => [name, i + 1]));
    let wired = 0;
    host.eventSource = { on() { wired++; } };
    assert.deepEqual([...EXCLUDED_EVENTS].sort(), ['CHAT_CHANGED', 'MESSAGE_DELETED', 'MESSAGE_EDITED', 'MESSAGE_RECEIVED', 'MESSAGE_SWIPED']);
    assert.equal(startExcludedBadges(), true);
    assert.equal(startExcludedBadges(), false, 'a second start does nothing');
    assert.equal(wired, EXCLUDED_EVENTS.length);
});

test('the pill keeps a 44 px tap area and the tint is a left edge, so 360 px layout never shifts', () => {
    const text = source('ui/chat-excluded.js');
    assert.match(text, /\.ri-excluded-pill\[data-ri-reason="manual"\][^{]*\{[^}]*min-height:\s*44px[^}]*min-width:\s*44px/);
    assert.match(text, /#chat \.mes\[data-ri-excluded\][^{]*\{[^}]*box-shadow:\s*inset/);
});

test('message-select refreshes the badges after Hide or Show', () => {
    const text = source('ui/message-select.js');
    assert.match(text, /import \{[^}]*refreshExcludedBadges[^}]*\} from '\.\/chat-excluded\.js'/);
    assert.match(text, /async function act[\s\S]*?refreshExcludedBadges\(\)/);
});

test('W4-Wrap: a chapter change repairs orphan hides through the chapters import', () => {
    const text = source('chapters.js');
    assert.match(text, /import \{[^}]*repairOrphanedHiding[^}]*\} from '\.\/hide\.js'/);
    assert.match(text, /function afterChapterChange\(\)[\s\S]*?repairOrphanedHiding\(\)/);
});

