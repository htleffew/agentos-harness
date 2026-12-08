// B5: the menu tree, placement of registered pages, and menu search. Run with: node --test tests/unit/menu_shell.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { buildTree, locate, pathName, placeRegistered, tabs, pages } from '../../src/ui/destinations.js';
import { harvest, pageEntries, parseQuery, searchMenu, SILLYTAVERN_TERMS } from '../../src/ui/menu-search.js';
import { buildDock, featurePath } from '../../src/ui/feature-dock.js';

const render = () => {};
const source = file => readFileSync(new URL(`../../src/ui/${file}`, import.meta.url), 'utf8');

test('the dock preserves every page ID once and includes later registrations',()=>{
    const tree=buildTree([{id:'new-page',group:'setup',label:'New page',render},
        {id:'scene-pictures',group:'story',label:'Scene pictures',render},
        {id:'quick-bar',group:'quick',tab:'bar',label:'Bar',render},
        {id:'quick-library',group:'quick',tab:'library',label:'Library',render}]);
    const dock=buildDock(tree);
    assert.deepEqual(dock.slice(0,4).map(group=>group.id),['story','pictures','direction','quick']);
    assert.deepEqual(dock.slice(0,4).map(group=>group.label),['Story now','Pictures','Story controls','Quick actions']);
    const ids=dock.flatMap(group=>group.pages.map(page=>page.id));
    assert.deepEqual(ids.slice().sort(),tree.flatMap(top=>top.nested.flatMap(tab=>tab.pages.map(page=>page.id))).sort());
    assert.equal(featurePath(dock,'new-page'),'Settings, New page');
});

test('the dock can scroll its intact labels without clipping More, and Story now pages use compact tabs',()=>{
    const css = source('menu-shell.css');
    assert.match(source('panel.js'), /class:'ri-feature-primary'[^\n]*primary\.map\(buttonFor\)\),more/);
    assert.match(css, /\.ri-feature-primary\s*\{[^}]*overflow-x:\s*auto/);
    assert.match(css, /\.ri-feature-dock :is\(\.ri-feature-pill,summary\)\s*\{[^}]*min-height:\s*max\(44px,[^}]*overflow-wrap:\s*normal;\s*word-break:\s*normal;\s*hyphens:\s*none/);
    assert.match(css, /\.ri-shell \.ri-feature-pages\s*\{[^}]*flex-flow:\s*row nowrap;\s*overflow-x:\s*auto/);
    assert.match(css, /\.ri-shell \.ri-feature-pages \.ri-shell-section\s*\{[^}]*flex:\s*0 0 auto;\s*width:\s*auto/);
    assert.match(css, /\.ri-shell-section\s*\{[^}]*display:\s*inline-flex;\s*flex-direction:\s*row;\s*align-items:\s*center;\s*gap:\s*8px/);
    assert.match(css, /\.ri-shell-section-icon\s*\{[^}]*color:\s*var\(--ri-fam\);\s*font-size:\s*var\(--ri-icon-size\)/);
    assert.match(css, /\.ri-shell-section\[aria-current="page"\]\s*\{[^}]*border-color:\s*var\(--ri-select-line\)/);
    assert.match(css, /\.ri-feature-pill\[aria-current="page"\][^\n]*\{[^}]*border-color:\s*var\(--ri-select-line\)/);
});

test('field labels are stronger than help and the switch announces its own state',()=>{
    const components = source('components.css');
    assert.match(components, /\.ri-field > \.ri-label[^\n]*\{[^}]*font-size:\s*var\(--ri-type-body\);\s*font-weight:\s*700/);
    assert.match(components, /\.ri-intro, \.ri-help, \.ri-hint\)\s*\{[^}]*color:\s*var\(--ri-text-help\)/);
    assert.match(source('menu-shell.css'), /\.ri-shell-switch\s*\{[^}]*border-inline-end:/);
    assert.match(source('panel.js'), /'Enable the extension'\),\s*h\('span',\{class:'ri-shell-onoff','aria-hidden':'true'\}[^\n]*\n[^\n]*class:'ri-shell-title'/);
    assert.match(source('dom.js'), /role: 'switch', 'aria-checked': String\(!!checked\), 'aria-label': label/);
});

test('Quick actions uses the shell header and keeps the labelled native pin controls',()=>{
    const bar = source('quick-action-bar-editor.js'), library = source('quick-action-library.js');
    assert.match(library, /id: 'quick-bar'[^\n]*label: 'Bar'[^\n]*\n\s*help: 'Choose and arrange/);
    assert.match(library, /id: 'quick-library'[^\n]*label: 'Library'[^\n]*\n\s*help: 'Find quick actions/);
    assert.doesNotMatch(bar + library, /'ri-qa-head-title'\s*\},\s*'(Bar|Library)'/);
    assert.doesNotMatch(bar + library, /Choose which quick actions sit above|Every quick action, by kind/);
    assert.match(bar, /h\('button', \{ type: 'button', class: 'ri-bar-btn ri-qa-pin-control'[^\n]*\n[^\n]*'aria-label': `\$\{name\} \$\{label\}`/);
    for (const action of ["'Move up', 'Up', 'fa-arrow-up'", "'Move down', 'Down', 'fa-arrow-down'", "'Unpin', 'Unpin', 'fa-xmark'"]) assert.ok(bar.includes(action));
    assert.match(source('quick-action-library.css'), /\.ri-qa-pin-control\s*\{[^}]*text-transform:\s*none/);
});

test('the shared band contains the group icon, page title, status, Help and its description', () => {
    const panel = source('panel.js');
    assert.match(panel, /app\.root\.dataset\.riGroup = feature\.id/);
    assert.match(panel, /h\('div',\{class:'ri-shell-band'\},\s*h\('div',\{class:'ri-shell-pagehead'\},/);
    assert.match(panel, /\$\{feature\.icon\} ri-shell-pageicon[^]*?\),heading\),\s*h\('div',\{class:'ri-shell-page-actions'\},\s*h\('span',\{class:`ri-shell-pill/);
    assert.match(panel, /class:'ri-shell-helplink'[^]*?h\('p',\{class:'ri-shell-help'\},page\.help \|\| nested\.help\)\)\s*,/);
    assert.match(source('menu-shell.css'), /\.ri-shell-band\s*\{[^}]*border-inline-start:\s*6px solid var\(--ri-fam\)[^}]*linear-gradient/);
});

test('the shell places one page explainer after the band and the tabs and before rendering controls', () => {
    const panel = source('panel.js');
    assert.match(panel, /h\('h2',\{class:'ri-page-title'[^}]+\},page\.label\);/);
    assert.match(panel, /h\('p',\{class:'ri-shell-help'\},page\.help \|\| nested\.help\)\),[^]*?sections,crumbs,\s*page\.explain && explainer\(page\.explain\)\),[^]*?renderPage\(app\.tab, app\.body, app\);/);
    assert.equal([...panel.matchAll(/\bexplainer\(/g)].length, 1);
    assert.doesNotMatch(panel, /aria-(?:label|describedby)[^\n]*page\.explain/);
    assert.doesNotMatch(source('set-list.js'), /\bexplainer\(/);

    const figure = source('explainer.js');
    assert.equal([...figure.matchAll(/'aria-label'/g)].length, 1);
    assert.match(figure, /h\('figure', \{[^}]*role: 'img', 'aria-label': description/);
    assert.match(figure, /h\('ol', \{[^}]*'aria-hidden': 'true'/);
    assert.match(figure, /h\('figcaption', \{ 'aria-hidden': 'true' \}, caption\)/);
    assert.doesNotMatch(figure, /h\('h[1-6]'/);
});

test('five top tabs with the nested tabs of DESIGN.md 3.1, in order',()=>{
    assert.deepEqual(tabs.map(top=>top.label),['Story','Story controls','Quick actions','Review','Setup']);
    assert.deepEqual(tabs.map(top=>top.nested.map(item=>item.label)),[
        ['Scene','Characters','Memory book','World Info'],
        ['Plot & Goals','Living World','Dice & Stats','Style & Rules'],
        ['Bar','Library'],
        ['Reply guidance history','Context','Request log'],
        ['Advanced','Preset prompts','Memory','Connections','Look','Prompts','Help'],
    ]);
    assert.equal(tabs.flatMap(top=>top.nested).length,20);
    assert.deepEqual(tabs.map(top=>top.family),['story','direction','reply','review','setup']);
    assert.equal(tabs.find(top=>top.id==='quick').short,'Quick');
    for (const top of tabs) for (const item of top.nested) assert.match(item.icon,/^fa-/);
});

test('every nested tab has a page, so any page is a top tab and a nested tab away',async()=>{
    // Bar, Library, Preset prompts, Memory, Prompts and the casual UX pages get their pages from their own modules.
    globalThis.document ??= { createElement: () => ({ getContext: () => ({}) }), documentElement: {}, body: {} };
    globalThis.SillyTavern ??= { getContext: () => ({ extensionSettings: {} }) };
    await import('../../src/ui/setup-wizard.js');
    const { registeredPages } = await import('../../src/ui/page-registry.js');
    const tree=buildTree([...registeredPages(),
        {id:'quick-bar',group:'quick',tab:'bar',label:'Bar',render},
        {id:'quick-library',group:'quick',tab:'library',label:'Library',render},
        {id:'presets',group:'setup',tab:'presets',label:'Preset prompts',render},
        {id:'memory',group:'setup',tab:'memory',label:'Memory',render},
        {id:'prompts',group:'setup',tab:'prompts',label:'Prompts',render},
    ]);
    for (const top of tree) for (const item of top.nested) assert(item.pages.length>0,`${top.label}, ${item.label} has no page`);
    for (const page of pages) assert(locate(tree,page.id),`${page.id} is placed`);
    // Today's pages sit where the four Story controls sub-tabs put them (W3-2B).
    const at=id=>{ const found=locate(tree,id); return `${found.top.label}, ${found.nested.label}`; };
    assert.equal(at('state'),'Story, Scene');
    assert.equal(at('corrections'),'Story, Scene');
    assert.equal(at('goals'),'Story controls, Plot & Goals');
    assert.equal(at('speakers'),'Story, Characters');
    assert.equal(at('events'),'Story controls, Plot & Goals');
    assert.equal(at('sent'),'Review, Reply guidance history');
    assert.equal(at('settings'),'Setup, Connections');
    assert.equal(at('display'),'Setup, Look');
    assert.equal(at('quick-bar'),'Quick actions, Bar');
    // The three casual UX pages lead their sub-tabs (W3-2B).
    assert.equal(at('plot-goals'),'Story controls, Plot & Goals');
    assert.equal(locate(tree,'living-world').nested.id,'living-world');
    assert.equal(locate(tree,'dice-stats').nested.id,'dice-stats');
});

test('registered pages land in the nested tab of the 3.1 tree and lead it',()=>{
    const look={id:'look',group:'setup',label:'Look',render};
    const bar={id:'quick-bar',group:'quick-actions',label:'Bar',render};
    const library={id:'qa-library',group:'quick',label:'Library',render};
    const presets={id:'presets-page',group:'setup',label:'Preset prompts',render};
    const spend={id:'connections-spend',group:'setup',tab:'connections',label:'Spend',render};
    const prompts={id:'prompts-home',group:'setup',subgroup:'Prompts',label:'Every prompt',render};
    const stray={id:'b1-fixture',group:'review',label:'Fixture page',render};
    const tree=buildTree([look,bar,library,presets,spend,prompts,stray]);
    const at=id=>{ const found=locate(tree,id); return [found.top.id,found.nested.id,found.nested.pages.indexOf(found.page)]; };
    assert.deepEqual(at('look'),['setup','look',0]);
    assert.deepEqual(at('display'),['setup','look',1]);
    assert.deepEqual(at('quick-bar'),['quick','bar',0]);
    assert.deepEqual(at('qa-library'),['quick','library',0]);
    assert.deepEqual(at('presets-page'),['setup','presets',0]);
    assert.deepEqual(at('connections-spend'),['setup','connections',1]);
    assert.deepEqual(at('settings'),['setup','connections',0]);
    assert.deepEqual(at('prompts-home'),['setup','prompts',0]);
    for (const id of ['bridge-bar','bridge-library','bridge-presets','bridge-prompts','bridge-memory']) assert.equal(locate(tree,id),null,id);
    // A page that names no nested tab of its top tab gets its own tab at the end, so it is never lost.
    const fixture=locate(tree,'b1-fixture');
    assert.equal(fixture.top.id,'review');
    assert.equal(fixture.nested.label,'Fixture page');
    assert.equal(fixture.top.nested.at(-1),fixture.nested);
    assert.equal(placeRegistered({id:'x',group:'nowhere',label:'X'}).top,'setup');
});

test('pages are named as the navigation shows them',()=>{
    const tree=buildTree([]);
    assert.equal(pathName(tree,'sent'),'Review, Reply guidance history');
    assert.equal(pathName(tree,'instructions'),'Style & Rules, Random instructions');
    assert.equal(pathName(tree,'events'),'Story controls, Plot & Goals');
    assert.equal(pathName(tree,'sets'),'Style & Rules, Random instructions');
    for (const id of ['instructions','events','style']) assert.ok(!locate(tree,id).page.sub);
});

test('SillyTavern words find their page and setting',()=>{
    const tree=buildTree([{id:'look',group:'setup',label:'Look',render},{id:'quick-bar',group:'quick',tab:'bar',label:'Bar',render}]);
    const harvested=[
        {kind:'setting',page:'portrayal',label:'Pronouns for {{user}}',match:'Pronouns for {{user}}',terms:'pronouns for {{user}}'},
        {kind:'setting',page:'memory',label:'Current state prompt budget',match:'Current state prompt budget',terms:'current state prompt budget approximate token budget'},
        {kind:'section',page:'world',label:'How story notes are sent',match:'How story notes are sent',terms:'how story notes are sent'},
    ];
    const entries=[...pageEntries(tree),...harvested];
    const first=query=>searchMenu(entries,query)[0];
    assert.equal(first('Author’s Note').page,'writing');
    assert.equal(first("author's note").synonym,'Author’s Note');
    assert.equal(first('impersonate').page,'quick-bar');
    assert.equal(first('summarize').page,'world');
    assert.equal(first('World Info').page,'books');
    assert.equal(first('lorebook').page,'books');
    const pronouns=first('pronouns');
    assert.equal(pronouns.page,'portrayal');
    assert.equal(pronouns.match,'Pronouns for {{user}}');
    assert.equal(pronouns.kind,'setting');
    const budget=searchMenu(entries,'budget');
    assert.equal(budget[0].match,'Current state prompt budget');
    assert.equal(budget[0].page,'memory');
    assert.equal(first('theme').page,'look');
    // Plain words: every word must start a word in the entry.
    assert.equal(first('story notes').page,'world');
    assert.equal(first('request log').page,'log');
    // "he" matches at the start of a word (Help, B58) and never inside one ("the").
    assert.ok(searchMenu(entries,'he').every(item=>/(^|[^a-z])he/.test(item.terms)));
    assert.ok(searchMenu(entries,'he').some(item=>item.page==='writing')); // Heightened drama is in its explanation.
    assert.deepEqual(searchMenu(entries,''),[]);
});

test('menu search finds unvisited pages by their explanation words', () => {
    const tree = buildTree([{ id:'diagnostics-log', group:'review', tab:'context',
        label:'Diagnostics log', help:'Record skipped prompts and World Info entries.', render }]);
    const entries = pageEntries(tree);
    for (const query of ['left out', 'save the logs']) {
        assert.equal(searchMenu(entries, query)[0]?.page, 'diagnostics-log', query);
    }
});

test('quick-action and preset searches reach the installed pages',()=>{
    const tree=buildTree([
        {id:'quick-bar',group:'quick',tab:'bar',label:'Bar',render},
        {id:'quick-library',group:'quick',tab:'library',label:'Library',render},
        {id:'presets',group:'setup',tab:'presets',label:'Preset prompts',render},
    ]);
    const entries=pageEntries(tree);
    const matches=query=>searchMenu(entries,query).filter(item=>item.synonym).map(item=>item.page);
    assert.deepEqual(matches('QR'),['quick-bar','quick-library']);
    assert.deepEqual(matches('regenerate'),['quick-bar']);
    assert.deepEqual(matches('impersonate'),['quick-bar','v10']);
    assert.deepEqual(matches('preset'),['presets']);
});

function mockMenuHost(t, dom = {}) {
    const globals = { document: globalThis.document, SillyTavern: globalThis.SillyTavern, MutationObserver: globalThis.MutationObserver };
    t.after(async () => {
        await new Promise(resolve => setTimeout(resolve, 0));
        for (const [key, value] of Object.entries(globals)) {
            if (value === undefined) delete globalThis[key];
            else globalThis[key] = value;
        }
    });
    const host = { extensionSettings: {} };
    globalThis.SillyTavern = { getContext: () => host };
    globalThis.document = {
        head: { append() {} }, documentElement: { dataset: {} }, styleSheets: [],
        createElement: () => ({ setAttribute() {} }), getElementById: () => null, addEventListener() {}, dispatchEvent() {},
        ...dom,
    };
    const profiles = new URL('../../src/image/model-profiles.json', import.meta.url);
    t.mock.method(globalThis, 'fetch', async url => {
        assert.equal(String(url), profiles.href);
        return { ok: true, json: async () => JSON.parse(readFileSync(profiles, 'utf8')) };
    });
    globalThis.MutationObserver = class { observe() {} };
}

test('old menu names find the current pages by their original routes', async t => {
    mockMenuHost(t);
    await import('../../src/ui/settings.js');
    await import('../../src/ui/world.js');
    await import('../../src/ui/presets-page.js');
    await import('../../src/ui/preset-cleanup.js');
    await import('../../src/ui/quick-action-library.js');
    const { mountThemes } = await import('../../src/ui/themes.js');
    const { registeredPages } = await import('../../src/ui/page-registry.js');
    mountThemes();
    await import('../../src/ui/tracker-book.js');
    await import('../../src/ui/what-was-sent.js');
    const tree = buildTree(registeredPages());
    const dock = buildDock(tree);
    const entries = pageEntries(tree).map(entry => ({
        ...entry, label: locate(tree, entry.page).page.label, path: featurePath(dock, entry.page),
    }));
    const cases = [
        ['Direction', 'instructions', 'Random instructions', 'Story controls, Random instructions'],
        ['Story World', 'world', 'Memory book', 'Memory and World Info, Memory book'],
        ['Sets and pacing', 'set-rules', 'Story pacing', 'Story controls, Story pacing'],
        ['Presets', 'presets', 'Preset prompts', 'Prompts and presets, Preset prompts'],
        ['Books and memory', 'books-memory', 'World Info permissions', 'Memory and World Info, World Info permissions'],
        ['Options', 'quick-bar', 'Bar', 'Quick actions, Bar'],
        ['Options', 'quick-library', 'Library', 'Quick actions, Library'],
        ['Story style', 'look-story-style', 'Reply panel theme', 'Appearance, Reply panel theme'],
    ];
    for (const [query, id, label, path] of cases) {
        const result = searchMenu(entries, query).find(item => item.kind === 'page' && item.page === id);
        assert.equal(result?.label, label, query);
        assert.equal(result?.path, path, query);
    }
    const payloadLabel = { page:'log', kind:'section', label:'What was sent', terms:'what was sent' };
    for (const [oldId, oldLabel, id] of [
        ['sets', 'All sets', 'instructions'], ['sent', 'What was sent', 'sent'], ['tracker-book', 'Tracker book', 'tracker-book'],
    ]) {
        assert.equal(locate(tree, oldId).page.id, id, oldId);
        assert.equal(featurePath(dock, oldId), featurePath(dock, id));
        assert.equal(searchMenu([...entries, payloadLabel], oldLabel)[0]?.page, id, oldLabel);
    }
    assert.equal(locate(tree, 'what-was-sent').page.label, 'Request memory');
    assert.equal(locate(tree, 'tracker-book-size').page.label, 'Tracker token use');
    assert.equal(searchMenu(entries, 'Presets')[0].synonym, 'Presets');
    assert.equal(searchMenu(entries, "Author's Note")[0].synonym, 'Author’s Note');
    assert.equal(locate(tree, 'preset-cleanup').nested.id, 'presets');
});

test('menu tabs show the first explanation icon before the label', async t => {
    class Element {
        constructor(tag, text = '') {
            this.tag = tag;
            this.text = text;
            this.childNodes = [];
            this.attributes = new Map();
            this.classList = { contains: () => false };
            this.dataset = {};
            this.style = {};
        }
        get firstChild() { return this.childNodes[0]; }
        get textContent() { return this.text + this.childNodes.map(node => node.textContent).join(''); }
        appendChild(node) { this.childNodes.push(node); }
        append(...nodes) { this.childNodes.push(...nodes); }
        removeChild(node) { this.childNodes.splice(this.childNodes.indexOf(node), 1); }
        getAttribute(name) { return this.attributes.get(name) ?? null; }
        setAttribute(name, value) { this.attributes.set(name, String(value)); }
        addEventListener() {}
        querySelector(tag) { return this.childNodes.find(node => node.tag === tag) ?? null; }
        querySelectorAll() { return []; }
    }
    const previous = { Node: globalThis.Node, requestAnimationFrame: globalThis.requestAnimationFrame };
    t.after(() => {
        for (const [key, value] of Object.entries(previous)) {
            if (value === undefined) delete globalThis[key];
            else globalThis[key] = value;
        }
    });
    mockMenuHost(t, { activeElement: null,
        createElement: tag => new Element(tag), createTextNode: text => new Element('#text', text) });
    globalThis.Node = Element;
    globalThis.requestAnimationFrame = fn => fn();
    const { app } = await import('../../src/ui/panel.js');
    const { registerPage, registeredPages } = await import('../../src/ui/page-registry.js');
    const id = 'tab-without-explanation';
    t.after(registerPage({ id, group: 'setup', label: 'Plain label', render }));
    const dock = buildDock(buildTree(registeredPages()));
    const expected = dock.find(group => group.id === 'settings').pages.filter(page => !page.sub);
    const appState = { ...app };
    t.after(() => Object.assign(app, appState));
    app.root = new Element('div');
    app.tab = id;
    app.render();

    const shell = app.body.childNodes[0];
    const row = shell.childNodes.find(node => node.className?.split(' ').includes('ri-shell-sections'));
    assert.deepEqual(row.childNodes.map(button => button.getAttribute('data-ri-page')), expected.map(page => page.id));
    for (const [index, page] of expected.entries()) {
        const button = row.childNodes[index];
        const iconClass = page.explain?.steps[0]?.icon;
        assert.equal(button.tag, 'button');
        assert.equal(button.textContent, page.label);
        assert.equal(button.getAttribute('aria-label'), null);
        assert.equal(button.getAttribute('aria-current'), page.id === id ? 'page' : null);
        assert.equal(button.childNodes.at(-1).textContent, page.label);
        assert.equal(button.childNodes.length, iconClass ? 2 : 1);
        if (!iconClass) continue;
        const icon = button.firstChild;
        assert.equal(icon.tag, 'i');
        assert.equal(icon.getAttribute('aria-hidden'), 'true');
        assert.ok(icon.className.split(' ').includes('ri-shell-section-icon'));
        assert.ok(icon.className.split(' ').includes(iconClass));
    }
    assert.ok(expected.some(page => page.explain?.steps[0]?.icon));
});

test('menu search indexes a prompt fold by its title', () => {
    const summary = {
        closest: () => null,
        childNodes: [
            { textContent:'Customize in-chat instruction wording' },
            { textContent:'Advanced', classList:{ contains:name => name === 'ri-prompt-advanced' } },
            { textContent:'Default', classList:{ contains:name => name === 'ri-prompt-badge' } },
        ],
    };
    const body = { querySelectorAll:selector => selector.includes('summary') ? [summary] : [] };
    assert.deepEqual(harvest(body,'instructions').map(entry => entry.label), ['Customize in-chat instruction wording']);
});

test('queries split into SillyTavern terms and plain words',()=>{
    const {terms,words}=parseQuery('Where is the Author’s Note budget for impersonate?');
    assert.deepEqual(terms.map(term=>term.label).sort(),['Author’s Note','Budget','Impersonate']);
    assert.deepEqual(words,['where','is']);
    for (const term of SILLYTAVERN_TERMS) for (const target of term.targets)
        assert(pages.some(page=>page.id===target.page) || ['look','memory','prompts','stat-sheets','quick-bar','quick-library','presets'].includes(target.page),`${term.label} points at ${target.page}`);
});

test('the group navigation is drawn under the header, above the page, and More opens downward',()=>{
    const panel=readFileSync(new URL('../../src/ui/panel.js',import.meta.url),'utf8');
    const css=readFileSync(new URL('../../src/ui/menu-shell.css',import.meta.url),'utf8');
    const head=panel.indexOf('app.root.append(head,navigation);'), body=panel.indexOf('app.root.append(app.body);');
    assert.ok(head>0 && body>head, 'the navigation is appended with the header, before the page body');
    assert.match(css, /\.ri-shell \.ri-feature-dock\s*\{[^}]*border-bottom:\s*1px solid/);
    assert.match(css, /\.ri-feature-options\s*\{[^}]*top:\s*100%/);
    assert.doesNotMatch(css, /\.ri-feature-options\s*\{[^}]*bottom:\s*100%/);
});
