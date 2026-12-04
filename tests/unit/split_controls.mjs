import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { h } from '../../src/ui/dom.js';
import { renderRegistered, registeredPages } from '../../src/ui/page-registry.js';
import { buildTree, destination, locate } from '../../src/ui/destinations.js';
import { explainer } from '../../src/ui/explainer.js';
import { writeEvent, newEvent, newStyle } from '../../src/events.js';
import { KEY } from '../../src/st.js';
import { chatState, settings } from '../../src/store.js';
import { MEMORY } from '../../src/memory/fold.js';

class Element {
    constructor(tag, text = '') {
        this.tag = tag;
        this.children = [];
        this.attrs = {};
        this.dataset = {};
        this.style = {};
        this.listeners = {};
        this.text = text;
    }
    set textContent(text) { this.text = text; this.children = []; }
    get textContent() { return this.text + this.children.map(child => child.textContent).join(''); }
    appendChild(node) { this.append(node); return node; }
    append(...nodes) { this.children.push(...nodes); }
    prepend(node) { this.children.unshift(node); }
    replaceChildren(...nodes) { this.children = nodes; }
    setAttribute(name, value) { this.attrs[name] = String(value); }
    getAttribute(name) { return this.attrs[name] ?? null; }
    toggleAttribute(name, on) { if (on) this.setAttribute(name, ''); else delete this.attrs[name]; }
    addEventListener(event, action) { this.listeners[event] = action; }
    closest() { return null; }
    *walk() { yield this; for (const child of this.children) yield* child.walk(); }
    querySelector(selector) {
        return [...this.walk()].slice(1).find(node => selector.startsWith('.')
            ? (node.className || '').split(' ').includes(selector.slice(1))
            : selector.split(', ').some(tag => node.tag === tag.split(':')[0])) || null;
    }
}

globalThis.MutationObserver = class { observe() {} };
globalThis.Node = Element;
globalThis.document = {
    head:new Element('head'), createElement:tag => new Element(tag), createTextNode:text => new Element('#text',text),
    getElementById:() => null, addEventListener() {},
};
const fetchBeforeImport = globalThis.fetch;
const profiles = new URL('../../src/image/model-profiles.json', import.meta.url);
globalThis.fetch = async url => {
    assert.equal(String(url), profiles.href);
    return { ok:true, json:async () => JSON.parse(readFileSync(profiles,'utf8')) };
};
const { renderSetList } = await import('../../src/ui/set-list.js');
const { renderSent } = await import('../../src/ui/sent.js');
const { buildSentRecord, sentView } = await import('../../src/ui/what-was-sent.js');
const { mountTrackerBook } = await import('../../src/ui/tracker-book.js');
globalThis.fetch = fetchBeforeImport;

function fixture(t) {
    const books = new Map([['Copper lessons', { entries: {} }], ['Willow atlas', { entries: {} }]]);
    const host = {
        name1:'Lio', name2:'Mira', extensionSettings:{}, chatMetadata:{}, getCurrentChatId: () => 'willow-chat',
        getWorldInfoNames: () => [...books.keys()], loadWorldInfo: async name => structuredClone(books.get(name)),
        chat:[{ name:'Mira', mes:'The path is clear.' }, { name:'Mira', mes:'Mira lifts the lantern.', extra:{ [KEY]:{ v10:true, items:[], v10Request:'Keep the scene at dusk.' } } }],
    };
    const globals = {
        Node: Element, document: { createElement: tag => new Element(tag), createTextNode: text => new Element('#text',text) },
        SillyTavern: { getContext: () => host },
    };
    for (const [key,value] of Object.entries(globals)) {
        const previous = Object.getOwnPropertyDescriptor(globalThis,key);
        Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
        t.after(() => { if (previous) Object.defineProperty(globalThis,key,previous); else delete globalThis[key]; });
    }
    t.mock.method(globalThis,'fetch', () => { assert.fail('a local renderer tried to fetch'); });
    for (const [name, make] of [['Tide turn', newEvent], ['Dusk cadence', newStyle]]) {
        const book = { entries: {} };
        writeEvent(book, make(name));
        books.set(name, book);
    }
    const opened = [];
    const app = { cache:{}, render() {}, openPage: (...args) => { opened.push(args); } };
    return { host, app, opened };
}

const named = (root, tag, label) => [...root.walk()].filter(node => node.tag === tag && node.textContent === label);
const sections = root => [...root.walk()].filter(node => node.className === 'ri-section-title').map(node => node.textContent);
const assertOwners = (roots, controls, read) => {
    for (const [control, owner] of Object.entries(controls)) {
        const hits = Object.entries(roots).flatMap(([id, root]) => read(root, control).map(() => id));
        assert.deepEqual(hits, [owner], control);
    }
};

test('the All sets controls have one home and each list opens its own editor', async t => {
    const { app, opened } = fixture(t);
    const store = settings();
    const tabs = ['instructions','events','style'];
    const names = ['Copper lessons','Tide turn','Dusk cadence'];
    const adds = ['Add instruction list','Add event list','Add style list'];
    const homes = ['instruction-wording','event-wording','style-wording'];
    const roots = Object.fromEntries(tabs.map(kind => [kind,h('div')]));
    renderSetList(roots.instructions,app,'instructions');
    assert.equal(named(roots.instructions,'button','Set up this chat').length,1);
    store.sets = Object.fromEntries(names.map((name,i) => [name,{ kind:tabs[i] }]));
    for (const kind of tabs) {
        roots[kind].replaceChildren();
        renderSetList(roots[kind],app,kind);
    }
    assertOwners(roots, {
        'Add instruction list':'instructions', 'Add event list':'events', 'Add style list':'style',
        'Use an existing book':'instructions', 'Change plot offers':'events',
        'Copper lessons':'instructions', 'Tide turn':'events', 'Dusk cadence':'style',
    }, (root,label) => named(root,'button',label));
    assertOwners(roots, Object.fromEntries(homes.map((name,i) => [name,tabs[i]])),
        (root,key) => [...root.walk()].filter(node => node.dataset.control === key));
    assertOwners(roots, {
        instructionOrder:'instructions', overdueOrder:'instructions', finalOrder:'instructions', instructionAgency:'instructions',
        versionRules:'instructions', modelVersionRules:'instructions', systemVersions:'instructions',
        event:'events', eventWriterRules:'events', anywhere:'events', situationRules:'events', complicationRules:'events',
        driverRules:'events', toneRules:'events', stakeRules:'events', rewriteRules:'events', systemItems:'events', systemRewrite:'events',
        style:'style', styleWriterRules:'style', systemStyleItems:'style',
    }, (root,key) => [...root.walk()].filter(node => node.dataset.promptIds?.split(' ').includes(key)));
    for (const [i, kind] of tabs.entries()) {
        const root = roots[kind];
        const card = [...root.walk()].find(node => node.className === 'ri-card ri-setcard');
        assert.equal(named(card,'button','Open').length,1);
        assert.equal(named(card,'button','Export').length,1);
        assert.equal(named(card,'button','Remove from this list').length,1);
        assert.equal(named(card,'button', ['Delete this list','Delete event list','Delete style list'][i]).length,1);
        await named(card,'button','Open')[0].listeners.click();
        assert.deepEqual([opened.at(-1)[0], opened.at(-1)[1].editor.name],[kind,names[i]]);
        named(root,'button',adds[i])[0].listeners.click();
        root.replaceChildren();
        renderSetList(root,app,kind);
        assert.equal(named(root,'button','Create').length,1);
        assert.equal([...root.walk()].filter(node => node.getAttribute('aria-label') === 'Name for the new list').length,1);
        assert.equal([...root.walk()].filter(node => node.getAttribute('aria-label') === 'Kind of set').length,0);
        named(root,'button','Cancel')[0].listeners.click();
    }
    const root = roots.instructions;
    named(root,'button','Use an existing book')[0].listeners.click();
    root.replaceChildren();
    renderSetList(root,app,'instructions');
    assert.equal(named(root,'label','Book to open').length,1);
    named(root,'button','Cancel')[0].listeners.click();
    await setImmediate();
});

// Use the visible labels for the controls that have no fixed ID.
function listControls(root) {
    const labels = new Map([...root.walk()].filter(node => node.htmlFor).map(node => [node.htmlFor, node.textContent]));
    function* controls(node) {
        if (node.getAttribute('data-ri-prompt')) {
            yield 'prompt: ' + node.getAttribute('data-ri-prompt');
            return;
        }
        if (['button', 'input', 'select', 'summary'].includes(node.tag)) {
            yield node.getAttribute('aria-label') || labels.get(node.id)
                || (node.tag === 'summary' ? node.children[0]?.textContent : node.textContent);
        }
        for (const child of node.children) yield* controls(child);
    }
    return [...controls(root)].sort();
}

test('Random instructions keeps each list, form, limit and prompt control', t => {
    const { app } = fixture(t);
    const root = h('div');
    const draw = () => { root.replaceChildren(); renderSetList(root, app, 'instructions'); };
    draw();
    assert.ok(listControls(root).includes('Set up this chat'));

    settings().sets['Copper lessons'] = { kind:'instructions', limit:'max', max:3 };
    const base = [
        'Add instruction list', 'Use an existing book', 'Copper lessons',
        'Turn Copper lessons on or off for this chat', 'How many instructions can be sent per reply', 'Maximum instructions per reply',
        'Open', 'Export', 'Remove from this list', 'Delete this list',
        'Customize in-chat instruction wording', 'Customize Write with AI prompts',
        ...['instructionOrder', 'overdueOrder', 'finalOrder', 'instructionAgency',
            'versionRules', 'modelVersionRules', 'systemVersions'].map(id => 'prompt: ' + id),
    ];
    draw();
    assert.deepEqual(listControls(root), base.sort());
    const [lists, wording] = root.children;
    assert.equal(lists.children[0].textContent, 'Your instruction lists');
    assert.equal(wording.children[0].textContent, 'Wording sent to the model');
    assert.equal(named(lists, 'button', 'Add instruction list').length, 1);
    const timing = [...lists.walk()].find(node => node.className === 'ri-set-use');
    assert.equal(timing.children[0].textContent, 'When this list is used');
    assert.deepEqual(listControls(timing), [
        'How many instructions can be sent per reply', 'Maximum instructions per reply',
        'Turn Copper lessons on or off for this chat',
    ].sort());
    const promptGroups = wording.children.filter(node => node.tag === 'details');
    assert.equal(promptGroups.length, 2);
    for (const fold of promptGroups) {
        assert.equal(fold.children[0].children.find(node => node.className === 'ri-prompt-advanced')?.textContent, 'Advanced');
    }

    named(root,'button','Add instruction list')[0].listeners.click();
    draw();
    assert.deepEqual(listControls(root), [...base, 'Name for the new list', 'Create', 'Cancel'].sort());
    named(root,'button','Cancel')[0].listeners.click();
    named(root,'button','Use an existing book')[0].listeners.click();
    draw();
    assert.deepEqual(listControls(root), [...base, 'Book to open', 'Open', 'Cancel'].sort());
    named(root,'button','Cancel')[0].listeners.click();
});

test('Random instructions explains the next reply request with one accessible description', t => {
    const { app } = fixture(t);
    const root = h('div');
    renderSetList(root, app, 'instructions');
    assert.ok(![...root.walk()].some(node => node.tag === 'figure'));
    const figure = explainer(destination('instructions').explain);
    assert.equal(figure.tag, 'figure');
    assert.equal(figure.getAttribute('role'), 'img');
    assert.deepEqual(listControls(figure), []);
    const [steps, caption] = figure.children;
    assert.equal(steps.tag, 'ol');
    assert.equal(steps.getAttribute('aria-hidden'), 'true');
    assert.deepEqual(steps.children.map(step => step.tag), ['li', 'li', 'li', 'li']);
    assert.deepEqual(steps.children.map(step => step.children[0].className), [
        'fa-solid fa-book-open', 'fa-solid fa-dice', 'fa-solid fa-paper-plane', 'fa-solid fa-comment',
    ]);
    assert.deepEqual(steps.children.map(step => step.children[1].children.map(part => [part.tag, part.textContent])), [
        [['strong', 'Start a list'], ['span', 'With Add instruction list, the extension saves your list in an Instruction book, a World Info book it makes for lists you edit here.']],
        [['strong', 'Write an instruction'], ['span', 'You can use Add instruction to write what you want and set its chance and timing.']],
        [['strong', 'Use it here'], ['span', 'You can turn the list on for this chat and limit how many instructions the extension can send per reply.']],
        [['strong', 'With a reply'], ['span', 'For new replies, the extension picks instructions using those rules and adds them to SillyTavern’s reply request.']],
    ]);
    assert.deepEqual(steps.children.map(step => step.children[2]?.className), [
        ...Array(3).fill('fa-solid fa-arrow-right ri-explainer-arrow'), undefined,
    ]);
    assert.equal(caption.tag, 'figcaption');
    assert.equal(caption.getAttribute('aria-hidden'), 'true');
    assert.equal(caption.textContent, 'A random instruction is something you ask the model to do from time to time, like giving a character room to speak.');
    assert.equal(figure.getAttribute('aria-label'), [
        'With Add instruction list, the extension saves your list in an Instruction book, a World Info book it makes for lists you edit here.',
        'You can use Add instruction to write what you want and set its chance and timing.',
        'You can turn the list on for this chat and limit how many instructions the extension can send per reply.',
        'For new replies, the extension picks instructions using those rules and adds them to SillyTavern’s reply request.',
        caption.textContent,
    ].join(' '));
});

test('reply receipt controls and request memory sections have separate homes', async t => {
    const { app, opened } = fixture(t);
    chatState().overdue = [{ name:'Keep the lantern lit' }];
    const roots = { sent:h('div'), 'what-was-sent':h('div') };
    renderSent(roots.sent,app);
    assert.ok(renderRegistered('what-was-sent',roots['what-was-sent'],app));
    await setImmediate();
    const view = [...roots['what-was-sent'].walk()].find(node => node.getAttribute('data-ri-sent-view') === 'next');
    assert.ok(view, 'the request picker draws with the next request selected');
    view.replaceChildren(...sentView(buildSentRecord({
        messages:[{ role:'system', content:'<story_so_far>Mira has a lantern.</story_so_far>' }],
        tracker:[{ uid:1, title:'Scene', content:'At night' }],
    }), { receipts:['Capture completed'] }));
    assertOwners(roots, {
        'World Info display settings':'sent','Do not send these again':'sent','Edit writing guidance':'sent',
        'Guidance receipt settings':'sent','Regenerate':'sent','View request memory':'sent',
    }, (root,label) => named(root,'button',label));
    assertOwners(roots, {
        'Chapter view':'what-was-sent','Recall block (0)':'what-was-sent','Held out (0)':'what-was-sent',
        'Sizes':'what-was-sent','Cache':'what-was-sent','Tracker World Info entries':'what-was-sent',
        'World Info entries and roll':'what-was-sent','Trim warnings':'what-was-sent','Background receipts':'what-was-sent',
    }, (root,label) => sections(root).filter(title => title === label));
    assert.equal(named(roots.sent,'summary','Story guidance sent').length,1);
    assert.equal(named(roots['what-was-sent'],'summary','The blocks as they went out').length,1);
    assert.ok([...roots.sent.walk()].some(node => node.id === 'ri-review-reply-1'));
    named(roots.sent,'button','View request memory')[0].listeners.click();
    assert.equal(app.sentReply,1);
    assert.deepEqual(opened.at(-1),['what-was-sent',{ anchor:'#ri-what-was-sent' }]);
});

test('tracker controls and size details each appear once across the two tabs', t => {
    const { host, app } = fixture(t);
    host.chatMetadata[MEMORY] = { trackerBook:{ name:'Willow tracker', reply:4, tokens:42, cap:600,
        entries:[{ comment:'Scene', tokens:42 }], dropped:[{ card:'Emotions' }] } };
    mountTrackerBook();
    const roots = { 'tracker-book':h('div'), 'tracker-book-size':h('div') };
    for (const [id, root] of Object.entries(roots)) assert.ok(renderRegistered(id,root,app));
    const owners = {
        'Open in World Info':'tracker-book','Refresh from saved replies':'tracker-book',
        'Reflects reply 4.':'tracker-book','Scene':'tracker-book-size','42 tokens':'tracker-book-size',
    };
    assertOwners(roots,owners,(root,label) => [...root.walk()].filter(node => node.tag !== '#text' && node.children.length === 1 && node.textContent === label));
    for (const [pattern, id] of [[/The tracker uses 42 tokens of 600 tokens/,'tracker-book-size'],[/Left out to stay inside the size limit/,'tracker-book-size']]) {
        assert.deepEqual(Object.entries(roots).filter(([,root]) => pattern.test(root.textContent)).map(([key]) => key),[id]);
    }
    const tree = buildTree(registeredPages());
    for (const id of ['instructions','events','style','sent','what-was-sent','tracker-book','tracker-book-size']) {
        const { page } = locate(tree,id);
        assert.ok(!page.sub && page.aliases, id);
        assert.ok(page.help.split(/\s+/).length <= 22, page.help);
        assert.match(page.help,/^[^.]+\.$/);
    }
});
