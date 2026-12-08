// Setup Wizard and Playstyle Presets (W3-2B). The 30-second yes/no wizard reads chat state in code with 0 model
// calls, and the five one-click presets set the four engine layers at once. Run with:
// node --test tests/unit/setup_wizard_presets.mjs
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..');
const source = rel => readFileSync(path.join(root, rel), 'utf8');
const readJson = rel => JSON.parse(source(rel));
const load = rel => import(pathToFileURL(path.join(root, rel)).href);

// dom.js prepares a canvas at load; a stub document lets the UI modules load without a page.
globalThis.document ??= { createElement: () => ({ getContext: () => ({}) }), documentElement: {}, body: {} };
globalThis.MutationObserver ??= class { observe() {} };
let host;
beforeEach(() => {
    host = { extensionSettings: {}, chat: [], chatMetadata: {}, getCurrentChatId: () => 'A',
        saveSettingsDebounced() {}, saveMetadataDebounced() {} };
    globalThis.SillyTavern = { getContext: () => host };
});

const presets = await load('src/playstyle-presets.js');
const bundles = await load('src/style-bundles.js');
const wizard = await load('src/ui/setup-wizard.js');
const composerBar = await load('src/ui/composer-bar.js');
const destinations = await load('src/ui/destinations.js');

test('five one-click presets exist, each with a plain one-line summary of what changes', () => {
    assert.deepEqual(presets.PLAYSTYLE_PRESETS.map(p => p.id).sort(),
        ['adventure-rpg', 'everyday-drama', 'minimalist', 'slow-burn', 'wild']);
    for (const preset of presets.PLAYSTYLE_PRESETS) {
        assert.ok(preset.name, preset.id);
        assert.ok(preset.description, preset.id);
        assert.ok(!/\n/.test(preset.summary) && preset.summary.length <= 140, `${preset.id}: ${preset.summary}`);
    }
    assert.equal(presets.playstylePreset('everyday-drama').name, 'Everyday Drama');
});

test('switching Minimalist to Adventure/RPG updates all four layer flags cleanly', () => {
    const st = {}, chat = {};
    const minimal = presets.applyPlaystyle('minimalist', st, chat);
    assert.ok(minimal.length <= 140);
    assert.equal(chat.livingWorld, 'off', 'layer 2: living world off');
    assert.equal(chat.liveliness, 'low', 'layer 2: quiet world');
    assert.equal(chat.v10.modules.dice, false, 'layer 3: dice off');
    assert.equal(chat.v10.proseDiscipline.resolution, false, 'layer 4: no anti-resolution');
    assert.equal(st.pace.quiet, 2, 'layer 1: calm-after-event cooldown');
    assert.equal(st.perReply, 1, 'layer 1: one new thing per reply');
    assert.equal(st.writingVibe.styleBundle, '', 'layer 4: no style bundle');
    assert.equal(st.world.head, 10, 'layer 2: quiet ordering into the scene');
    assert.equal(st.autoEvents, false, 'layer 1: automatic story events off');
    // Minimalist keeps Living World, story events and dice off, with the slop screen as the only discipline.
    assert.equal(chat.v10.proseDiscipline.slop, true);

    const adventure = presets.applyPlaystyle('adventure-rpg', st, chat);
    assert.equal(chat.livingWorld, 'light', 'layer 2: living world back on (dice merge it into full mode)');
    assert.equal(chat.liveliness, 'lively', 'layer 2: lively world');
    assert.equal(chat.v10.modules.dice, true, 'layer 3: dice on');
    assert.equal(st.pace.quiet, 1, 'layer 1: complications rise sooner');
    assert.equal(st.perReply, 2, 'layer 1: more room for rising complications');
    assert.equal(st.world.head, 30, 'layer 2: the scene orders more of what is ready');
    assert.equal(st.autoEvents, true, 'layer 1: automatic story events stay on');
    assert.ok(adventure.length <= 140 && adventure && adventure !== minimal);
});

test('slow-burn, wild and everyday-drama set their own layer flags', () => {
    for (const id of ['slow-burn', 'wild', 'everyday-drama']) {
        const st = {}, chat = {};
        presets.applyPlaystyle(id, st, chat);
        assert.ok(['off', 'light'].includes(chat.livingWorld), id);
        assert.ok(['low', 'natural', 'lively', 'wild'].includes(chat.liveliness), id);
        assert.equal(typeof chat.v10.modules.dice, 'boolean', id);
        assert.equal(typeof st.pace.quiet, 'number', id);
        assert.equal(typeof st.writingVibe, 'object', id);
    }
    const burn = presets.applyPlaystyle('slow-burn', {}, {});
    assert.equal(burn && typeof burn, 'string');
    // Slow-burn tension carries anti-resolution and the slow-burn-noir writing voice.
    const st = {}, chat = {};
    presets.applyPlaystyle('slow-burn', st, chat);
    assert.equal(chat.v10.proseDiscipline.resolution, true);
    assert.equal(st.writingVibe.styleBundle, 'slow-burn-noir');
});

test('the World liveliness selector scales living world and the scene together', () => {
    assert.deepEqual(Object.keys(presets.LIVELINESS_LEVELS), ['low', 'natural', 'lively', 'wild']);
    const st = {}, chat = {};
    presets.applyLiveliness('wild', st, chat);
    assert.equal(chat.liveliness, 'wild');
    assert.equal(st.perReply, presets.LIVELINESS_LEVELS.wild.perReply);
    assert.equal(st.world.head, presets.LIVELINESS_LEVELS.wild.head);
    presets.applyLiveliness('natural', st, chat);
    assert.equal(chat.liveliness, 'natural');
    assert.equal(st.world.head, presets.LIVELINESS_LEVELS.natural.head);
});

test('no preset writes a user-agency-override item or the narrator stance', () => {
    const stance = readJson('src/banks/stance.json');
    const overrides = new Set((stance.items || []).filter(item => item.userAgencyOverride).map(item => item.id));
    assert.ok(overrides.size >= 3, 'Active Persona, Vessel & Soul and Director carry the override');
    for (const preset of presets.PLAYSTYLE_PRESETS) {
        const written = JSON.stringify(presets.applyPlaystyle(preset.id, {}, {}));
        for (const id of overrides) assert.ok(!written.includes(id), `${preset.id} writes ${id}`);
        const bundleId = presets.playstylePreset(preset.id).prose?.styleBundle;
        if (!bundleId || bundleId === '') continue;
        const settingsOf = bundles.STYLE_BUNDLES.find(bundle => bundle.id === bundleId).settings;
        assert.ok(!('stance' in settingsOf), `${preset.id} maps the narrator stance`);
        for (const id of Object.values(settingsOf)) assert.ok(!overrides.has(id), `${preset.id} bundles ${id}`);
    }
});

const greeting = { is_user: true, mes: 'Hello there.' };
const story = replies => [greeting, ...replies.map(mes => ({ mes }))];

test('detectWizardState classifies brand-new, untracked existing and intermittent chats', () => {
    assert.equal(wizard.detectWizardState([greeting]).state, 'new-chat');
    assert.equal(wizard.detectWizardState([]).state, 'new-chat');

    const chat = story(['She looks up.', 'A door opens.', 'Rain starts falling.']);
    const untracked = wizard.detectWizardState(chat);
    assert.equal(untracked.state, 'untracked');
    assert.equal(untracked.pendingCount, 3);
    assert.equal(untracked.filedCount, 0);

    const intermittent = wizard.detectWizardState(chat, { filedIndex: 1 });
    assert.equal(intermittent.state, 'intermittent');
    assert.equal(intermittent.pendingCount, 2);
    assert.equal(intermittent.filedCount, 1);

    const tracked = wizard.detectWizardState(chat, { filedIndex: 3 });
    assert.equal(tracked.state, 'tracked');
    assert.equal(tracked.pendingCount, 0);
    assert.equal(tracked.filedCount, 3);
    assert.equal(typeof wizard.openSetupWizard, 'function');
});

test('the composer bar names an options run instead of a bare Stop and View', () => {
    assert.equal(composerBar.statusWords({ state: 'running', kind: 'options', count: 4 }), 'Generating 4 options...');
    assert.equal(composerBar.statusWords({ state: 'ready', kind: 'options', count: 4 }), '4 options ready');
    assert.equal(composerBar.statusWords({ state: 'running', kind: 'reply', title: 'Continue' }), 'Stop');
    assert.equal(composerBar.statusWords({ state: 'running', kind: 'options' }), 'Generating options...');
});

test('Story controls keeps its five top-level tabs and reorganizes into the four sub-tabs', () => {
    assert.deepEqual(destinations.tabs.map(top => top.label), ['Story', 'Story controls', 'Quick actions', 'Review', 'Setup']);
    const direction = destinations.tabs.find(top => top.id === 'direction');
    assert.deepEqual(direction.nested.map(item => item.id), ['plot-goals', 'living-world', 'dice-stats', 'style-rules']);
    for (const item of direction.nested) {
        assert.ok(item.help && item.help.includes('.'), item.id);
        assert.ok(!/[\u2013\u2014]|\p{Emoji_Presentation}/u.test(item.help), item.id);
    }
});

test('legacy route aliases still land on the right new sub-tabs', () => {
    assert.equal(destinations.destinationId('sets'), 'instructions');
    assert.equal(destinations.placeRegistered({ id: 'set-rules', group: 'direction', tab: 'random-sets', label: 'Story pacing', render: () => {} }).tab, 'plot-goals');
    assert.equal(destinations.placeRegistered({ id: 'story-outline', group: 'direction', tab: 'goal', label: 'Story outline', render: () => {} }).tab, 'plot-goals');
    assert.equal(destinations.placeRegistered({ id: 'inline-notes', group: 'direction', tab: 'writing', label: 'Notes inside your message', render: () => {} }).tab, 'style-rules');
    assert.equal(destinations.placeRegistered({ id: 'story-rules', group: 'direction', tab: 'plot-goals', label: 'Story rules', render: () => {} }).tab, 'plot-goals');
    // The four sub-tab tools stay reachable by their old page ids and plain words.
    for (const id of ['goals', 'events', 'instructions', 'style', 'writing']) {
        assert.ok(destinations.destination(id), id);
    }
    assert.equal(destinations.destination('goals').subgroup, 'Plot & Goals');
    assert.equal(destinations.destination('instructions').subgroup, 'Style & Rules');
});

test('setup wizard sheet sits above the full-screen menu, holds the drawer open, and opens the bundle picker in place', () => {
    const helpCss = source('src/ui/help.css');
    assert.match(helpCss, /\.ri-setup-sheet\b[^}]*z-index:\s*30010/);
    const wizardSrc = source('src/ui/setup-wizard.js');
    assert.match(wizardSrc, /holdOpenDrawer\s*\(/);
    assert.doesNotMatch(wizardSrc, /index--;\s*vibe\s*=\s*'pick'/);
});

test('Story rules page imports textInput and renders with an open chat without throwing', async () => {
    const storyRulesUi = await load('src/ui/story-rules.js');
    const mk = tag => {
        const el = {
            tagName: String(tag || 'div').toUpperCase(),
            children: [],
            style: {},
            dataset: {},
            attributes: {},
            className: '',
            textContent: '',
            value: '',
            append(...kids) { this.children.push(...kids); },
            appendChild(k) { this.children.push(k); return k; },
            replaceChildren(...kids) { this.children = [...kids]; },
            setAttribute(k, v) { this.attributes[k] = String(v); },
            getAttribute(k) { return this.attributes[k] ?? null; },
            addEventListener() {},
            querySelector() { return null; },
            querySelectorAll() { return []; },
            getContext() { return {}; },
        };
        return el;
    };
    const prevDoc = globalThis.document;
    const prevNode = globalThis.Node;
    globalThis.Node = Object;
    globalThis.document = {
        createElement: mk,
        createTextNode: text => ({ textContent: String(text) }),
        documentElement: mk('html'),
        body: mk('body'),
    };
    host.chat = [{ is_user: false, mes: 'Hello.' }];
    try {
        const body = mk('div');
        assert.doesNotThrow(() => storyRulesUi.renderStoryRulesPage(body, { render() {} }));
        assert.ok(body.children.length >= 2);
    } finally {
        globalThis.document = prevDoc;
        globalThis.Node = prevNode;
    }
});

test('code review regressions: startup import, writingVibePrompt, return intercept, strict schema, W4 cards', async () => {
    assert.match(source('index.js'), /import '\.\/src\/ui\/setup-wizard\.js';/);
    assert.match(source('src/ui/what-was-sent.js'), /return interceptEditNextSend\(data\)/);
    assert.match(source('src/ui/help.js'), /holdOpenDrawer\s*\(/);
    assert.match(source('src/ui/prompt-edit-modal.js'), /holdOpenDrawer\s*\(/);

    const vibeText = bundles.writingVibePrompt(
        bundles.applyStyleBundle('slow-burn-noir', {}),
        axis => [{ id: bundles.STYLE_BUNDLES.find(b => b.id === 'slow-burn-noir').settings[axis], text: `Cue for ${axis}` }]
    );
    assert.ok(vibeText.includes(bundles.PRECEDENCE_RULE));
    assert.ok(vibeText.includes('Cue for tone'));

    const catalog = await load('src/cards/catalog.js');
    for (const key of ['characters.recovery', 'characters.needs', 'inventory.currency']) {
        assert.ok(catalog.HINTS[key], `missing hint for ${key}`);
    }
    const w4Fields = catalog.allFields().filter(x => x.field.owner === 'W4');
    assert.equal(w4Fields.length, 3);
    for (const x of w4Fields) assert.equal(catalog.isBuilt(x.field), true, x.key);

    const ssf = await load('src/memory/story-so-far.js');
    const replaced = ssf.replaceCondensedPart(
        { id: 'c1', parts: [{ id: 'p1', text: 'old' }], versions: [{ text: 'v0' }], entries: [1], locked: true, sum: 'x' },
        { id: 'condensed:p1' },
        'new text'
    );
    assert.equal(replaced.parts[0].text, 'new text');
    assert.equal(replaced.versions, undefined);
    assert.equal(replaced.entries, undefined);
    assert.equal(replaced.locked, undefined);
    assert.equal(replaced.sum, undefined);
});
