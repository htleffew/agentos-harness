// B11: the card catalog against DESIGN.md 6.2 and 6.3, the card switches and capture's field list, the shared
// templates, and the card builder (order, modes, defaults, carried values). Rendered cards are checked for emoji.
// The host pass (screenshots, touch) runs through the scratchpad drivers named in the ticket's Notes.
// Run with: node --test tests/t_reply_cards.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import needsDocs from './needs-docs.cjs';
import { beforeEach, test } from 'node:test';

// A small DOM, enough for the templates: elements, text, attributes, classes and text content.
class Node_ { constructor() { this.children = []; this.parentNode = null; } }
class Text_ extends Node_ { constructor(text) { super(); this.nodeValue = String(text); } get textContent() { return this.nodeValue; } }
class El_ extends Node_ {
    constructor(tag) {
        super(); this.tagName = tag.toUpperCase(); this.attrs = {}; this.style = { setProperty() {} }; this.listeners = {};
        this.dataset = {}; this.hidden = false; this.open = false;
    }
    get className() { return this.attrs.class || ''; }
    set className(value) { this.attrs.class = value; }
    setAttribute(name, value) {
        this.attrs[name] = String(value);
        if (name.startsWith('data-')) this.dataset[name.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase())] = String(value);
    }
    getAttribute(name) { return this.attrs[name] ?? null; }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    appendChild(node) { node.parentNode = this; this.children.push(node); return node; }
    append(...nodes) { for (const node of nodes) this.appendChild(typeof node === 'string' ? new Text_(node) : node); }
    replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
    get childNodes() { return this.children; }
    focus() { document.activeElement = this; }
    matches() { return false; }
    get textContent() { return this.children.map(child => child.textContent).join(''); }
    find(predicate, out = []) { if (predicate(this)) out.push(this); for (const child of this.children) if (child instanceof El_) child.find(predicate, out); return out; }
    byClass(name) { return this.find(el => el.className.split(' ').includes(name)); }
    querySelectorAll(selector) {
        if (selector === 'details[open]') return this.find(el => el.tagName === 'DETAILS' && el.open);
        const [, name, attr, value] = selector.match(/^\.([\w-]+)(?:\[([\w-]+)="([^"]+)"\])?$/);
        return this.byClass(name).filter(el => !attr || el.getAttribute(attr) === value);
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
}
globalThis.Node = Node_;
globalThis.document = { createElement: tag => (tag === 'canvas' ? { getContext: () => ({}) } : new El_(tag)), createTextNode: text => new Text_(text), documentElement: {}, body: {} };
globalThis.MutationObserver ??= class { observe() {} };

const catalog = await import('../src/cards/catalog.js');
const T = await import('../src/ui/card-templates.js');
const { buildTrayCards, carriedFrom, replyNumber } = await import('../src/ui/reply-cards.js');
const { effectiveModules } = await import('../src/v10.js');
const tray = await import('../src/ui/reply-tray.js');
const { setChatStoryStyle } = await import('../src/story-style.js');
const settingsUi = await import('../src/ui/tray-settings.js');

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const designPath = 'docs/ux-overhaul/DESIGN.md';
const designFixture = needsDocs.options([designPath]);
const design = designFixture.skip ? '' : readFileSync(join(root, designPath), 'utf8');
const EMOJI = /\p{Emoji_Presentation}|️/u;

let host;
beforeEach(() => {
    host = { name1: 'Selka', name2: 'Vesk of Belmere', extensionSettings: {}, chat: [], chatMetadata: {}, characters: [], getCurrentChatId: () => 'chat-a',
        saveSettingsDebounced() {}, saveMetadataDebounced() {} };
    globalThis.SillyTavern = { getContext: () => host };
    document.activeElement = null;
});

test('opening an empty Blend character tells you what will fill it', () => {
    const people = [{ name: 'Mira', outfit: '', meters: [] }, { name: 'Dav', outfit: 'A blue coat', meters: [] }];
    const cards = [{ id: 'characters', label: 'Characters', family: 'story', cast: () => people }];
    const root = tray.replyTray({ id: 2, latest: false, cards, previous: Object.assign(new El_('div'), { dataset: { view: 'compact', position: 'earlier' } }) });
    const [empty, dressed] = root.byClass('ri-blend-person');
    assert.equal(empty.open, true);
    assert.match(empty.textContent, /This space is empty until the extension records an outfit or scores for this character in this reply\./);
    assert.equal(empty.byClass('ri-tray-link')[0].textContent, 'Open character details');
    assert.equal(dressed.byClass('ri-blend-outfit')[0].textContent, 'A blue coat');
    assert.equal(dressed.byClass('ri-tray-link').length, 0);
});

test('changing the tray view keeps Parchment and supports keyboard navigation in Expanded', () => {
    setChatStoryStyle('parchment');
    const cards = ['Scene', 'Characters', 'Notes'].map(label => ({ id: label.toLowerCase(), label, first: label, body: () => new El_('p') }));
    const root = tray.replyTray({ id: 2, latest: false, cards });
    const [,, expanded] = root.byClass('ri-tray-view');
    expanded.focus();
    expanded.listeners.click[0]({ currentTarget: expanded, stopPropagation() {} });
    assert.equal(root.dataset.riStoryStyle, 'parchment');
    assert.equal(document.activeElement.getAttribute('aria-label'), 'Expanded');
    const [tablist] = root.byClass('ri-tray-chips');
    const tabs = tablist.children;
    tabs[0].focus();
    tablist.listeners.keydown[0]({ key: 'End', currentTarget: tablist, target: tabs[0], preventDefault() {} });
    assert.equal(document.activeElement, tabs[2]);
    tablist.listeners.keydown[0]({ key: 'ArrowRight', currentTarget: tablist, target: tabs[2], preventDefault() {} });
    assert.equal(document.activeElement, tabs[0]);
    tablist.listeners.keydown[0]({ key: 'ArrowLeft', currentTarget: tablist, target: tabs[0], preventDefault() {} });
    assert.equal(document.activeElement, tabs[2]);
    tabs[2].listeners.click[0]({ currentTarget: tabs[2] });
    assert.equal(document.activeElement.getAttribute('aria-selected'), 'true');
    assert.equal(document.activeElement.textContent, 'Notes');
    const compact = root.byClass('ri-tray-view')[1];
    compact.listeners.click[0]({ currentTarget: compact, stopPropagation() {} });
    assert.equal(root.dataset.riStoryStyle, 'parchment');
    assert.ok(root.byClass('ri-blend-sheet').length);
    const sent = readFileSync(new URL('../src/ui/sent.js', import.meta.url), 'utf8');
    assert.match(sent, /old\.replaceWith\(tray\);\s*if \(viewHadFocus\) tray\.querySelector\('\.ri-tray-view\[aria-pressed="true"\]'\)\?\.focus\(/);
});

test('Expanded renders the cards without theme controls', () => {
    setChatStoryStyle('parchment');
    const cards = [{ id: 'scene', label: 'Scene', first: 'Scene', body: () => new El_('p') }];
    const previous = Object.assign(new El_('div'), { dataset: { position: 'latest', view: 'expanded' } });
    const root = tray.replyTray({ id: 2, latest: true, cards, previous });
    assert.equal(root.dataset.view, 'expanded');
    assert.equal(root.byClass('ri-tray-chips').length, 1);
    for (const name of ['ri-tray-style-bar', 'ri-tray-style-open', 'ri-tray-style-picker']) {
        assert.equal(root.byClass(name).length, 0, name);
    }
});

test('the visible warning opens a named problem list for a saved reply problem', () => {
    const warnings = ['Reply planning was enabled. The reply contained no readable outline.'];
    const root = tray.replyTray({ id: 2, latest: false, cards: [], warnings });
    const [warning] = root.byClass('ri-tray-warn');
    const [problems] = root.byClass('ri-tray-problems');
    assert.equal(warning.tagName, 'BUTTON');
    assert.equal(warning.textContent, 'Reply problem');
    assert.equal(warning.byClass('fa-triangle-exclamation')[0].getAttribute('aria-hidden'), 'true');
    assert.equal(warning.getAttribute('aria-controls'), problems.getAttribute('id'));
    assert.equal(warning.getAttribute('aria-expanded'), 'false');
    assert.equal(problems.hidden, true);
    warning.listeners.click[0]({ currentTarget: warning });
    assert.equal(warning.getAttribute('aria-expanded'), 'true');
    assert.equal(problems.hidden, false);
    assert.match(problems.textContent, /Reply planning was enabled\. The reply contained no readable outline\./);
    assert.doesNotMatch(root.textContent, /Notes/);
    const refreshed = tray.replyTray({ id: 2, latest: false, cards: [], warnings, previous: root });
    assert.equal(refreshed.byClass('ri-tray-problems')[0].hidden, false);
    const sent = readFileSync(new URL('../src/ui/sent.js', import.meta.url), 'utf8');
    assert.match(sent, /notes: notes\.length \? \{first:firstLine\(notes\[0\]\.textContent\),body:\(\)=>notes\} : null/);
    assert.match(sent, /replyTray\(\{id,latest,cards,modules,warnings,previous\}\)/);
});

// ---------- the tables of DESIGN.md ----------

const tableRows = (text, from, to) => text.slice(text.indexOf(from), to ? text.indexOf(to, text.indexOf(from)) : undefined)
    .split('\n').filter(line => line.startsWith('|') && !/^\|\s*-/.test(line)).map(line => line.split('|').slice(1, -1).map(cell => cell.trim()));

function cardTable() {
    return tableRows(design, '| Card | Family and icon |', '\nThree preset parts are covered outside').slice(1).map(([card, family, sections]) => {
        const [fam, icon] = family.split(',').map(part => part.trim().replace(/`/g, ''));
        return { card, family: fam.toLowerCase(), icon, sections };
    });
}

function presetRows() {
    const block = design.slice(design.indexOf('### 6.3 Card parity'), design.indexOf('### 6.4 Loading states'));
    const out = [];
    let preset = '';
    for (const line of block.split('\n')) {
        const heading = /^\*\*(Vexa|Neon Sola|Deus Ex Machina|Pura's Director)/.exec(line);
        if (heading) { preset = { Vexa: 'Vexa', 'Neon Sola': 'Sola', 'Deus Ex Machina': 'Deus', "Pura's Director": 'Pura' }[heading[1]]; continue; }
        if (!line.startsWith('|') || /^\|\s*(-|Vexa section|Sola part|Deus part|Pura tracker)/.test(line)) continue;
        const [part, where, built] = line.split('|').slice(1, -1).map(cell => cell.trim());
        out.push({ key: `${preset}|${part}`, where, built: built.split(',').map(item => item.trim()) });
    }
    return out;
}

test('the catalog lists every card of 6.2 in its order, with its family and icon', designFixture, () => {
    const table = cardTable();
    assert.equal(table.length, 22, 'the 6.2 table has 22 cards');
    assert.deepEqual(catalog.CARDS.map(card => card.label), table.map(row => row.card));
    for (const [index, row] of table.entries()) {
        const card = catalog.CARDS[index];
        assert.equal(card.family, row.family, `${card.label} family`);
        assert.equal(card.icon, row.icon, `${card.label} icon`);
        assert.ok(card.effect.length > 10 && !card.effect.includes('\n'), `${card.label} has a one-line effect`);
    }
    assert.equal(new Set(catalog.CARDS.map(card => card.id)).size, catalog.CARDS.length, 'no duplicate card');
});

test('Plot lists the sections the 6.2 table names', designFixture, () => {
    const plot = cardTable().find(row => row.card === 'Plot');
    for (const name of ['Open threads', 'Plotlines', 'Tracks', 'Elsewhere', 'Planted details', 'Pending events']) {
        assert.ok(plot.sections.includes(name), `6.2 names ${name}`);
        assert.ok(catalog.cardById('plot').sections.some(section => section.label === name), `catalog has ${name}`);
    }
});

test('every row of the 6.3 tables has a home in the catalog, owned by the ticket the table names', designFixture, () => {
    const rows = presetRows();
    assert.ok(rows.length >= 55, `read ${rows.length} rows`);
    const fields = catalog.allFields();
    const sections = catalog.CARDS.flatMap(card => card.sections.map(section => ({ card, section })));
    let checked = 0;
    for (const row of rows) {
        const owners = row.built.filter(owner => ['B11', 'B20', 'B22'].includes(owner));
        if (!owners.length) continue;   // B10 (scene header), B12 (conflict chip) and existing features have no card
        const homes = fields.filter(({ field }) => field.from.includes(row.key)).map(({ field }) => field.owner)
            .concat(sections.filter(({ section }) => section.from.includes(row.key)).map(({ section }) => section.owner));
        assert.ok(homes.length, `${row.key} has a field`);
        assert.ok(homes.some(owner => owners.includes(owner)), `${row.key} is owned by ${owners.join(' or ')}, found ${homes.join(', ')}`);
        checked++;
    }
    assert.ok(checked >= 50, `checked ${checked} rows`);
});

test('the B20 and B22 rows are built and start off', () => {
    for (const id of ['map', 'holding_back', 'inventory', 'new_faces', 'reputation', 'achievements', 'choices', 'notebook']) {
        const card = catalog.cardById(id);
        assert.ok(catalog.isBuilt(card), `${id} is built (B20)`);
        assert.equal(catalog.defaultMode(card), 'off');
    }
    for (const id of ['stats', 'roll']) {
        const card = catalog.cardById(id);
        assert.ok(catalog.isBuilt(card), `${id} is built (B22 marks it when its renderer registers)`);
        assert.equal(catalog.defaultMode(card), 'off');
    }
    assert.ok(catalog.isBuilt(catalog.cardById('plot').sections.find(section => section.id === 'tracks')));
    assert.ok(catalog.isBuilt(catalog.cardById('scene')) && catalog.isBuilt(catalog.cardById('characters')));
});

// ---------- defaults and switches ----------

const TODAY = ['scene', 'characters', 'emotions', 'relationships', 'knowledge', 'plot', 'changes', 'lore', 'plan', 'roast', 'sent', 'notes'];

test('cards drawn today keep today\'s setting; every new card, section and field starts off', () => {
    const config = catalog.normalizeConfig(undefined);
    for (const card of catalog.CARDS) assert.equal(catalog.cardMode(config, card.id), TODAY.includes(card.id) ? 'tray' : 'off', card.id);
    const NEW_IN_TODAY = ['scene.ambient', 'scene.facts', 'scene.places', 'characters.avatar', 'characters.doing', 'characters.thoughts', 'characters.outfit',
        'characters.holding', 'characters.ego', 'characters.nerve', 'characters.faculty_body', 'characters.faculty_psyche', 'relationships.level', 'relationships.change'];
    for (const key of NEW_IN_TODAY) {
        const [card, field] = key.split('.');
        assert.equal(catalog.fieldOn(config, card, field), false, `${key} starts off`);
    }
    for (const key of ['scene.place', 'scene.time', 'scene.weather', 'scene.environment', 'scene.present', 'characters.mind', 'characters.heart', 'characters.body',
        'characters.psyche', 'characters.facet', 'characters.voice', 'characters.who', 'emotions.axes', 'relationships.pair', 'plot.threads', 'plot.plotlines', 'plot.details', 'plot.elsewhere']) {
        const [card, field] = key.split('.');
        assert.equal(catalog.fieldOn(config, card, field), true, `${key} keeps today's setting`);
    }
    for (const { card, section, field } of catalog.allFields()) {
        if (TODAY.includes(card.id) && section.today && (field.today || section.fields.length === 1)) continue;
        assert.equal(catalog.fieldOn(config, card.id, field.id), false, `${card.id}.${field.id} is not on by default`);
    }
});

test('Capture asks only for built, switched-on fields the reply does not fill itself', () => {
    const config = catalog.normalizeConfig(undefined);
    const keys = catalog.captureFields(config, effectiveModules()).map(item => item.key);
    assert.ok(keys.includes('scene.place') && keys.includes('characters.mind'), 'today\'s fields are asked for');
    assert.ok(!keys.includes('scene.facts') && !keys.includes('characters.ego'), 'new fields are not asked for');
    assert.ok(!keys.includes('plot.tracks') && !keys.includes('map.grid') && !keys.includes('roll.lines'), 'unbuilt fields are never asked for');
    assert.ok(!keys.includes('roast.voice') && !keys.includes('plan.plan'), 'fields the reply fills itself are not asked for');
});

test('a field switched off leaves the list; so does a section, a card and a card on Theirs', () => {
    let config = catalog.normalizeConfig(undefined);
    const keys = (modules = {}) => catalog.captureFields(config, modules).map(item => item.key);
    assert.ok(keys().includes('scene.weather'));
    config = catalog.setOn(config, 'scene.weather', false);
    assert.ok(!keys().includes('scene.weather') && keys().includes('scene.place'), 'one field off');
    config = catalog.setOn(config, 'characters:inner', false);
    assert.deepEqual(keys().filter(key => ['characters.mind', 'characters.heart', 'characters.body', 'characters.psyche'].includes(key)), [], 'a section off');
    assert.ok(keys().includes('characters.facet'), 'its neighbours stay');
    config = catalog.setMode(config, 'emotions', 'off');
    assert.ok(!keys().includes('emotions.axes'), 'a card off');
    assert.ok(keys({ state: false }).every(key => !key.startsWith('scene.') && !key.startsWith('characters.')), 'a card on Theirs');
    config = catalog.setMode(config, 'emotions', 'strip');
    assert.ok(keys().includes('emotions.axes'), 'Strip only still asks for its marks');
});

test('switching a new section on turns its fields on; a new field in an old section stays off until switched', () => {
    let config = catalog.normalizeConfig(undefined);
    config = catalog.setOn(config, 'characters:faculty', true);
    config = catalog.setMode(config, 'characters', 'tray');
    for (const field of ['ego', 'nerve', 'faculty_body', 'faculty_psyche']) assert.equal(catalog.fieldOn(config, 'characters', field), true, field);
    assert.equal(catalog.fieldOn(config, 'characters', 'thoughts'), false);
    config = catalog.setOn(config, 'characters.thoughts', true);
    assert.equal(catalog.fieldOn(config, 'characters', 'thoughts'), true);
    config = catalog.setOn(config, 'scene:facts', true);
    assert.equal(catalog.fieldOn(config, 'scene', 'facts'), true, 'a section\'s only field follows the section');
    assert.ok(catalog.captureFields(config).some(item => item.key === 'scene.facts'));
});

test('the order moves up and down and keeps every card', () => {
    let config = catalog.normalizeConfig(undefined);
    const ids = () => catalog.orderedCards(config).map(card => card.id);
    assert.deepEqual(ids(), catalog.CARDS.map(card => card.id));
    config = catalog.moveCard(config, 'characters', -1);
    assert.deepEqual(ids().slice(0, 3), ['scene', 'characters', 'map']);
    config = catalog.moveCard(config, 'scene', 1);
    assert.deepEqual(ids().slice(0, 3), ['characters', 'scene', 'map']);
    assert.equal(ids().length, catalog.CARDS.length);
    assert.deepEqual(ids(), catalog.orderedCards(catalog.normalizeConfig(JSON.parse(JSON.stringify(config)))).map(card => card.id), 'survives a save');
    assert.equal(catalog.moveCard(config, 'characters', -1).order[0], 'characters', 'the first card stays first');
    assert.deepEqual(catalog.normalizeConfig({ mode: { scene: 'bogus', plot: 'strip' }, on: { 'nope.x': true, 'scene.place': false }, order: ['plot', 'plot', 'nope'] }),
        { mode: { plot: 'strip' }, on: { 'scene.place': false }, order: ['plot'] }, 'unknown ids and modes are dropped');
});

test('Not requested names the switched-off sections and fields of a built card', () => {
    const config = catalog.normalizeConfig(undefined);
    const names = catalog.notRequested(config, 'scene').map(item => item.label);
    assert.ok(names.includes('Observable facts') && names.includes('Known places') && names.includes('Ambient people'));
    assert.ok(names.includes('World detail'), 'a built section that starts off is offered (B20)');
    assert.deepEqual(catalog.notRequested(catalog.setOn(catalog.setMode(config, 'roll', 'tray'), 'roll:lines', true), 'roll'), [], 'a card in the tray whose one section is on offers nothing (B22)');
    assert.deepEqual(catalog.notRequested(catalog.setOn(config, 'scene:facts', true), 'scene').map(item => item.label).includes('Observable facts'), false);
    assert.match(settingsUi.switchAnchor('scene:facts'), /^#ri-card-switch-scene-s-facts$/);
    assert.match(settingsUi.switchAnchor('scene.place'), /^#ri-card-switch-scene-f-place$/);
});

// ---------- templates ----------

const text = node => node.textContent;
const all = nodes => nodes.filter(Boolean).map(text).join('\n');

test('every template draws, with no emoji and no text below 12 px set inline', () => {
    const nodes = [
        T.row('Mind', 'Getting the column out by the second bell'),
        T.blockMeter(6, { label: 'Tenderness' }),
        T.changeChip(2, 'she kept the secret'), T.changeChip(-1), T.gauge(7, { label: 'Level', delta: 1, reason: 'trust' }),
        T.chipList(['Vesk', 'Corven']), T.timelineRows([{ text: 'The column rides at the second bell.', status: 'open' }, { text: 'Wagon loaded', status: 'done', note: 'reply 2' }]),
        T.quoteBlock('He wants an audience for it.', { italic: true }), T.avatar('Vesk of Belmere'), T.textGrid(['#####', '#.@.#']),
        T.starRow(3), T.severityMark('severe', 'Bruised shoulder'), ...T.FACULTIES.map(item => T.emblem(item, 7)),
        T.rollLine({ who: 'Selka', attempt: 'Persuade the lord', stat: 'Charm', difficulty: 'Very hard', total: 15, against: 17, degree: 'Partial failure', die: 12, modifier: 3 }),
        T.bulletList(['A cart with a split axle', 'The bell is cracked']),
    ];
    for (const node of nodes) {
        assert.ok(node, 'drew');
        assert.doesNotMatch(text(node), EMOJI);
        for (const el of node.find(item => item.style && item.style.fontSize)) assert.fail(`inline font size on ${el.tagName}`);
    }
    // B80: meters are styled bars: a fill as wide as the value, the figure after it, the value in the accessible name.
    const six = T.blockMeter(6, { label: 'Angry' });
    assert.equal(six.getAttribute('aria-label'), 'Angry 6 of 10');
    assert.equal(six.byClass('ri-c-bar-fill')[0].style.width, '60%');
    assert.equal(text(six), '6', 'only the figure is text');
    assert.equal(T.blockMeter(3, { max: 5, blocks: 5 }).byClass('ri-c-bar')[0].getAttribute('data-steps'), '5');
    assert.equal(T.blockMeter(7, { tone: 2 }).getAttribute('data-tone'), '2', 'body meters take the second accent');
    assert.match(text(T.meterChip('Scared', 4, { delta: 2 })), /^Scared4.*2$/);
    assert.match(text(T.personChip('Vesk', 'wary')), /^VVeskwary$/);
    assert.equal(text(T.starRow(3)), '★★★☆☆', 'typographic stars');
    assert.equal(T.blockMeter('x'), null);
    assert.match(text(T.rollLine({ who: 'Selka', attempt: 'Persuade the lord', stat: 'Charm', difficulty: 'Very hard', total: 15, against: 17, degree: 'Partial failure', die: 12, modifier: 3 })),
        /Selka: Persuade the lord, Charm, Very hard: 15 vs 17, partial failure\s*d20 12 \+3/);
    assert.match(text(T.changeChip(2, 'trust')), /\+2 trust/);
    assert.match(text(T.changeChip(-1)), /−1/);
    assert.match(text(T.severityMark('severe', 'Bruised shoulder')), /Bruised shoulder.*Severe/);
});

test('a long value folds to one line and keeps its full text; a short one stays plain', () => {
    const long = 'Rain on the stable roof; the first riders wait under the gatehouse arch while the steward finishes his speech at the gate.';
    const folded = T.foldedValue(long);
    assert.equal(folded.tagName, 'DETAILS');
    assert.equal(text(folded), long, 'the full text is in place');
    assert.equal(T.foldedValue('Light rain').tagName, 'SPAN');
    assert.equal(T.row('Empty', ''), null, 'an empty value draws no row');
    assert.equal(T.rows([null, T.row('A', '')]), null, 'and an empty group draws nothing');
});

test('carried values show their source reply', () => {
    assert.equal(text(T.carried(12, 14)), 'from reply 12');
    assert.equal(T.carried(14, 14), null, 'a value set in this reply shows no source');
    assert.equal(T.carried(null, 14), null);
    const line = T.row('Mind', 'Waiting', { from: 12, current: 14 });
    assert.match(text(line), /Mind.*Waiting.*from reply 12/s);
    assert.equal(line.attrs['data-carried'], 'true');
    assert.deepEqual(T.unwrap({ v: 'x', from: 3 }), { value: 'x', from: 3 });
    assert.deepEqual(T.unwrap('plain'), { value: 'plain', from: null });
});

// ---------- the builder ----------

const reply = (extra = {}) => ({ is_user: false, mes: 'prose', extra: { roleplay_instructions: { time: String(Math.random()), v10: true, ...extra } } });

function chatOf(...records) {
    host.chat = [{ is_user: false, mes: 'Opening', extra: {} }, ...records];
    return host.chat;
}

const view = (over = {}) => ({ id: 1, rec: host.chat?.[1]?.extra?.roleplay_instructions || {}, modules: { state: true, emotions: true, relationships: true, plots: true, knowledge: true },
    snapshot: { where: 'Elerian Keep stables', time: '6:40 AM', date: 'Springtide 14, 348', weather: 'light rain', present: 'Vesk of Belmere, Corven', environment: 'Rain on the stable roof.' },
    showState: true, people: [{ name: 'Vesk of Belmere', fields: { mind: 'Getting the column out', heart: 'Protective' }, protected: {} }], profiles: [{ subject: 'Vesk of Belmere', facet: 'Dry', voice: 'Clipped', text: 'A marcher lord' }],
    records: [], planning: '', roast: '', strip: { place: 'Elerian Keep stables', time: '6:40 AM', present: ['Vesk of Belmere'], source: 'header' }, presentNames: ['Vesk of Belmere'],
    saved: null, redraw() {}, extras: {}, ...over });

test('Blend cast uses this reply, retains real zeroes and follows meter and clothing switches',()=>{
    const person='Vesk of Belmere';
    const old=reply({v10Changes:[{kind:'emotion',id:'vesk',subject:person,axes:{fury:2,dread:3}}]});
    const now=reply({tracker:{characters:[{name:person,outfit:'Green coat'}]},v10Changes:[
        {kind:'emotion',id:'vesk',subject:person,axes:{angry:4,scared:0}}]});
    const later=reply({v10Changes:[{kind:'emotion',id:'vesk',subject:person,axes:{angry:10}}]});
    chatOf(old,now,later);
    let config=catalog.setOn(catalog.setMode(catalog.normalizeConfig(),'emotions','tray'),'characters.outfit',true);
    const cast=(cfg=config, v={})=>buildTrayCards(view({id:2,rec:now.extra.roleplay_instructions,presentNames:[person,'Tavin'],...v}),cfg).find(card=>card.id==='characters').cast();
    assert.deepEqual(cast()[0].meters.map(m=>[m.id,m.value,m.delta]),[['angry',4,2],['scared',0,-3]]);
    assert.equal(cast()[0].outfit,'Green coat');
    assert.equal(cast()[1].name,'Tavin');
    assert.deepEqual(cast()[1].meters,[]);
    assert.deepEqual(cast(catalog.setMode(config,'emotions','strip'))[0].meters,[]);
    assert.deepEqual(cast(config,{modules:{emotions:false}})[0].meters,[]);
    assert.deepEqual(cast(catalog.setOn(config,'emotions.axes',false))[0].meters,[]);
    assert.equal(cast(catalog.setOn(config,'characters.outfit',false))[0].outfit,'');
    const savedOrder={...config,order:['changes','relationships','plot']};
    assert.ok(buildTrayCards(view(),savedOrder).every(card=>card.compactRank===undefined));
});

test('the builder draws cards in the saved order and mode, from saved values', () => {
    chatOf(reply({ tracker: { scene: { facts: ['A cart with a split axle'], ambient: ['stable hands'], places: [{ name: 'Gatehouse arch', note: 'riders wait here' }] } } }));
    const config = catalog.setOn(catalog.setOn(catalog.setOn(catalog.normalizeConfig(undefined), 'scene:facts', true), 'scene:places', true), 'scene.ambient', true);
    const cards = buildTrayCards(view(), config);
    assert.deepEqual(cards.map(card => card.id), ['scene', 'characters']);
    const scene = cards[0];
    assert.equal(scene.first, 'Elerian Keep stables · Springtide 14, 348, 6:40 AM');
    const body = all(scene.body().flat(5).filter(node => node instanceof Node_));
    assert.match(body, /Observable facts/);
    assert.match(body, /A cart with a split axle/);
    assert.match(body, /Gatehouse arch/);
    assert.match(body, /stable hands/);
    assert.equal(cards[1].names[0], 'Vesk of Belmere');
    const off = buildTrayCards(view(), catalog.setMode(config, 'scene', 'off'));
    assert.deepEqual(off.map(card => card.id), ['characters']);
    const stripOnly = buildTrayCards(view(), catalog.setMode(config, 'scene', 'strip'));
    assert.equal(stripOnly[0].stripOnly, true, 'Strip only keeps the marks and draws no card');
    assert.ok(stripOnly[0].strip, 'with its Strip mark');
    const moved = buildTrayCards(view(), catalog.moveCard(catalog.moveCard(config, 'characters', -1), 'characters', -1));
    assert.deepEqual(moved.map(card => card.id), ['characters', 'scene']);
});

test('a card with nothing in it is left out, and a switched-off field is not drawn', () => {
    chatOf(reply());
    const bare = buildTrayCards(view({ snapshot: {}, people: [], profiles: [], strip: null, presentNames: [], showState: true }));
    assert.deepEqual(bare, []);
    const config = catalog.setOn(catalog.normalizeConfig(undefined), 'scene.weather', false);
    const scene = buildTrayCards(view(), config)[0];
    assert.doesNotMatch(all(scene.body().flat(5).filter(node => node instanceof Node_)), /light rain/);
});

test('characters show the faculty set, the thoughts and avatars only when their switches are on', () => {
    chatOf(reply({ tracker: { characters: [{ name: 'Vesk of Belmere', doing: 'Checking the girth', thoughts: 'He wants an audience.', ego: 7, nerve: 4, faculty_body: 8, faculty_psyche: 5 }] } }));
    const plain = buildTrayCards(view(), catalog.normalizeConfig(undefined)).find(card => card.id === 'characters');
    const plainText = all(plain.body().flat(5).filter(node => node instanceof Node_));
    assert.doesNotMatch(plainText, /Ego|Nerve|audience|Checking/);
    assert.match(plainText, /Mind.*Getting the column out/s);
    let config = catalog.setOn(catalog.setOn(catalog.normalizeConfig(undefined), 'characters:faculty', true), 'characters:now', true);
    config = catalog.setOn(config, 'characters.thoughts', true);
    const rich = buildTrayCards(view(), config).find(card => card.id === 'characters');
    const richText = all(rich.body().flat(5).filter(node => node instanceof Node_));
    assert.match(richText, /Checking the girth/);
    assert.match(richText, /Ego/);
    assert.match(richText, /Nerve/);
    assert.match(richText, /He wants an audience/);
    assert.doesNotMatch(richText, EMOJI);
});

test('values carried from an earlier reply say which reply they came from', () => {
    const first = reply({ time: 'a', stateChanges: [{ name: 'Vesk of Belmere', fields: { mind: 'Getting the column out', heart: 'Protective' } }] });
    const second = reply({ time: 'b', stateChanges: [{ name: 'Vesk of Belmere', fields: { heart: 'Wary' } }] });
    chatOf({ is_user: true, mes: 'go', extra: {} }, first, { is_user: true, mes: 'on', extra: {} }, second);
    assert.equal(replyNumber(2), 1);
    assert.equal(replyNumber(4), 2);
    assert.equal(carriedFrom(4, 'Vesk of Belmere', 'mind'), 1, 'mind was set in reply 1');
    assert.equal(carriedFrom(4, 'Vesk', 'heart'), null, 'a short name does not match; heart was set here for the full name only');
    assert.equal(carriedFrom(4, 'Vesk of Belmere', 'heart'), null, 'heart was set in this reply');
    const cards = buildTrayCards(view({ id: 4, rec: second.extra.roleplay_instructions, people: [{ name: 'Vesk of Belmere', fields: { mind: 'Getting the column out', heart: 'Wary' }, protected: {} }] }), catalog.normalizeConfig(undefined));
    const characters = cards.find(card => card.id === 'characters');
    const body = all(characters.body().flat(5).filter(node => node instanceof Node_));
    assert.match(body, /Getting the column out.*from reply 1/s);
    assert.doesNotMatch(body, /Wary.*from reply 2/s);
});

test('B80: each closed row carries its own headline, never "As of reply N" alone', () => {
    const earlier = reply({ time: 'a', v10Changes: [
        { kind: 'emotion', id: 'vesk-feel', subject: 'Vesk of Belmere', axes: { angry: 4, scared: 3 } },
        { kind: 'fact', id: 'east-gate', text: 'The east gate is barred at night' },
        { kind: 'knowledge', id: 'vesk-knows', subject: 'Vesk of Belmere', text: 'Corven carries the forged seal' },
    ] });
    const latest = reply({ time: 'b', v10Changes: [
        { kind: 'emotion', id: 'vesk-feel', subject: 'Vesk of Belmere', axes: { angry: 6, scared: 3, happy: 1, pain: 2 } },
        { kind: 'relationship', id: 'vesk-selka', subject: 'Vesk of Belmere', other: 'Selka', level: 7, change: { delta: 1, reason: 'she kept the secret' } },
    ] });
    chatOf({ is_user: true, mes: 'go', extra: {} }, earlier, { is_user: true, mes: 'on', extra: {} }, latest);
    let config = catalog.normalizeConfig(undefined);
    for (const id of ['emotions', 'relationships', 'knowledge', 'changes']) config = catalog.setMode(config, id, 'tray');
    config = catalog.setOn(catalog.setOn(config, 'relationships.level', true), 'relationships.change', true);
    const saved = { load: async () => ({ records: [] }) };
    const cards = buildTrayCards(view({ id: 4, rec: latest.extra.roleplay_instructions, saved, records: [], capture: { pending: true, label: 'As of reply 1' } }), config);
    const byId = id => cards.find(card => card.id === id);
    const nodes = card => card.headline().flat(4).filter(node => node instanceof Node_);
    assert.equal(byId('emotions').first, 'Vesk of Belmere: Angry 6, Scared 3, Pain 2', 'the strongest feelings, highest first');
    const meters = nodes(byId('emotions')).flatMap(node => node.byClass('ri-c-meterchip'));
    assert.equal(meters.length, 3);
    assert.equal(meters[0].byClass('ri-c-bar-fill')[0].style.width, '60%', 'drawn as a bar');
    assert.ok(meters[0].byClass('ri-c-trend').length, 'Angry moved up 2 since the earlier record');
    assert.equal(meters[2].getAttribute('data-tone'), '2', 'Pain is a body meter');
    assert.match(byId('relationships').first, /Vesk of Belmere → Selka · closeness 7 · \+1 · she kept the secret/);
    assert.match(byId('knowledge').first, /Corven carries the forged seal/, 'the newest thing learned, from an earlier reply');
    assert.match(all(nodes(byId('knowledge'))), /reply 1/, 'with the reply it came from');
    assert.equal(byId('changes').first, 'The east gate is barred at night', 'the newest fact instead of "Facts on record"');
    assert.match(byId('characters').first, /Vesk of Belmere \(Protective\)/, 'who is here with their mood');
    for (const card of cards) {
        assert.doesNotMatch(card.first || '', /As of reply/, `${card.id} names no reply in its row`);
        if (card.family === 'story' && !['lore', 'changes'].includes(card.id)) assert.equal(card.asOf, 'As of reply 1', `${card.id} carries the note for the banner`);
    }
});

test('a Strip only card keeps its Strip marks and draws no card in Compact or Expanded', () => {
    chatOf(reply());
    const cards = buildTrayCards(view(), catalog.setMode(catalog.normalizeConfig(undefined), 'scene', 'strip'));
    const shown = tray.visibleCards(cards, {});
    assert.equal(tray.stripMarks(shown).scene.place, 'Elerian Keep stables', 'the Strip keeps the place');
    assert.deepEqual(shown.filter(card => !card.stripOnly).map(card => card.id), ['characters'], 'the tray draws the rest');
});

test('a card without its own mark set to Strip only gets a mark on the Strip instead of vanishing', () => {
    chatOf(reply());
    const config = catalog.setMode(catalog.normalizeConfig(undefined), 'plan', 'strip');
    const cards = buildTrayCards(view({ planning: 'Heather slips out at first light.' }), config);
    const shown = tray.visibleCards(cards, {});
    const marks = tray.stripMarks(shown);
    assert.ok(shown.some(card => card.id === 'plan' && card.stripOnly), 'Director\'s desk is Strip only');
    assert.ok(marks.only.some(item => item.id === 'plan'), 'the desk keeps a mark on the Strip');
    assert.equal(marks.only.find(item => item.id === 'plan').label, "Director's desk");
});

test('Roll draws one line per live roll and nothing for a reply with none (B22, B73)', async () => {
    const dice = await import('../src/dice.js');
    let config = catalog.setMode(catalog.setMode(catalog.normalizeConfig(undefined), 'roll', 'tray'), 'stats', 'tray');
    config = catalog.setOn(config, 'roll:lines', true);
    chatOf(reply());
    assert.ok(!buildTrayCards(view(), config).some(card => card.id === 'roll'), 'no roll, no Roll card');
    const roll = { actor: 'user', name: 'Mira', attempt: 'persuade the lord', stat: 'Charm', mod: 2, step: 'Very hard', dc: 17, stance: 'resisting', die: 13, total: 15, margin: -2, degree: 'Partial failure', source: 'detected', route: 'desktop' };
    // B73: rolls live in memory for the reply just written, never in its saved data.
    const [, rolled] = chatOf(reply());
    dice.storeRolls(rolled, [roll]);
    assert.equal(rolled.extra.roleplay_instructions.dice, undefined, 'nothing stored on the reply');
    const card = buildTrayCards(view(), config).find(item => item.id === 'roll');
    assert.ok(card, 'the Roll card draws');
    const lines = [card.body()].flat(3).flatMap(node => node.byClass('ri-c-oneline'));
    assert.equal(lines.length, 1);
    assert.match(lines[0].textContent, /Persuade the lord, Charm, Very hard: 15 vs 17, partial failure/);
    assert.match(lines[0].textContent, /d20 13 \+2$/);
    assert.equal(catalog.cardById('roll').owner, 'B22');
    assert.equal(catalog.cardById('stats').owner, 'B22');
});

test('no emoji in the catalog, the templates or the settings text', () => {
    for (const file of ['src/cards/catalog.js', 'src/ui/card-templates.js', 'src/ui/reply-cards.js', 'src/ui/reply-world.js', 'src/ui/tray-settings.js']) {
        assert.doesNotMatch(readFileSync(join(root, file), 'utf8'), EMOJI, file);
    }
    for (const card of catalog.CARDS) assert.doesNotMatch(JSON.stringify(card), EMOJI, card.id);
});

test('a reply saved with the old story guidance check shows no problem for it, and keeps its other problems', async () => {
    const { replyIssues } = tray;
    const outline = 'Reply planning was enabled. The reply contained no readable outline.';
    assert.deepEqual(replyIssues({ cardIssues: ['The extension could not find its story guidance in the assembled request.'] }), []);
    assert.deepEqual(replyIssues({ cardIssues: ['The extension could not find its story guidance in the assembled request.', outline] }), [outline]);
    assert.deepEqual(replyIssues({}), []);
});
