import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { destination, findDestinations, groups, startingPage, normalizeGroup, tabs, pages } from '../../src/ui/destinations.js';

test('each panel page has one stable destination and a first-open route',()=>{
    const ids=pages.map(page=>page.id);
    assert.equal(new Set(ids).size,ids.length);
    const content=pages;
    assert.equal(content.length,22);
    assert(groups.every(group=>group.pages.every(page=>destination(page.id).section===group.label)));
    assert.equal(startingPage(true),'state');
    assert.equal(startingPage(false),'v10');
    assert.equal(destination('unknown'),undefined);
    assert.deepEqual(groups.map(group=>group.id),tabs.map(top=>top.id));
    assert.equal(normalizeGroup('characters'),'story');
    assert.equal(destination('portrayal').subgroup,'Characters');
});

test('Opening comes first on Scene only while the chat holds its first message',async()=>{
    const { buildTree, setTreeHints, destination: find } = await import('../../src/ui/destinations.js');
    const scene=()=>buildTree([]).find(top=>top.id==='story').nested.find(item=>item.id==='scene').pages.map(page=>page.id);
    setTreeHints({openingFirst:()=>true});
    assert.deepEqual(scene(),['opening','state','corrections']);
    setTreeHints({openingFirst:()=>false});
    assert.deepEqual(scene(),['state','opening','corrections']);
    assert.equal(find('world').label,'Memory book');
    assert.equal(find('v10').label,'Advanced');
    assert.equal(find('settings').label,'Connections');
});

test('plain language and old terms find the actual task in the right surface',()=>{
    const match=(query,id)=>findDestinations(query).find(page=>page.id===id);
    assert.equal(match('fix a fact','corrections').label,'Correct story facts');
    assert.equal(match('connection','settings').subgroup,'Connections');
    assert.equal(match('roast','display').section,'Setup');
    assert.equal(match('lorebook','books').section,'Story');
    assert.equal(match('characters','emotion').subgroup,'Characters');
    assert.deepEqual(findDestinations('an unnamed figment'),[]);
});

test('every built-in menu route explains itself, including fallback pages and linked views', async () => {
    // Keep the fixture in this test process while the registration hooks finish.
    const host = { extensionSettings: {} };
    globalThis.SillyTavern = { getContext: () => host };
    globalThis.Node = class {};
    globalThis.document = {
        head: { append() {} }, documentElement: { dataset: {}, style: { setProperty() {}, removeProperty() {} } }, styleSheets: [],
        createElement: () => ({ setAttribute() {}, appendChild() {}, addEventListener() {} }),
        createTextNode: () => ({}),
        getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
        addEventListener() {}, dispatchEvent() {},
    };
    globalThis.MutationObserver = class { observe() {} };
    const profiles = new URL('../../src/image/model-profiles.json', import.meta.url);
    globalThis.fetch = async url => {
        assert.equal(String(url), profiles.href);
        return { ok: true, json: async () => JSON.parse(readFileSync(profiles, 'utf8')) };
    };

    const { buildTree } = await import('../../src/ui/destinations.js');
    const { buildDock } = await import('../../src/ui/feature-dock.js');
    const { registeredPages } = await import('../../src/ui/page-registry.js');
    await import('../../src/ui/panel.js');
    await import('../../src/diagnostics-log.js');
    await import('../../src/image/scene-picture-page.js');
    await import('../../src/image/sheets-page.js');
    await import('../../src/ui/connections-spend.js');
    await import('../../src/ui/memory-settings.js');
    await import('../../src/ui/preset-cleanup.js');
    await import('../../src/ui/presets-page.js');
    await import('../../src/ui/prompts-home.js');
    await import('../../src/ui/stat-sheet.js');
    await import('../../src/ui/story-outline.js');
    await import('../../src/ui/story-rules.js');
    await import('../../src/ui/story-world.js');
    await import('../../src/ui/tracker-book.js');
    await import('../../src/ui/what-was-sent.js');
    await import('../../src/ui/setup-wizard.js');
    await import('../../src/voice/ui.js');
    const { mountReplyTray } = await import('../../src/ui/reply-tray.js');
    const { mountQuickActions } = await import('../../src/ui/quick-actions.js');
    const { installInlineUi } = await import('../../src/ui/inline-direction.js');
    mountReplyTray();
    mountQuickActions();
    installInlineUi();
    await setImmediate();

    const installed = buildTree(registeredPages());
    const dock = buildDock(installed);
    assert.deepEqual(Object.fromEntries(dock.map(group => [group.id, group.pages.map(page => page.id)])), {
        story: ['state', 'opening', 'corrections', 'portrayal', 'emotion', 'speakers'],
        pictures: ['scene-pictures', 'person', 'image-desk'],
        direction: ['plot-goals', 'events', 'goals', 'story-rules', 'set-rules', 'story-outline', 'living-world', 'dice-stats', 'stat-sheets', 'style', 'writing', 'instructions', 'inline-notes', 'story-rules-link'],
        quick: ['quick-bar', 'quick-library'],
        memory: ['world', 'memory', 'books', 'tracker-book', 'books-memory', 'facts', 'plots'],
        voice: ['voices'],
        review: ['sent', 'context', 'what-was-sent', 'diagnostics-log', 'log', 'tracker-book-size'],
        connections: ['settings', 'background-jobs', 'spend'],
        presets: ['presets', 'prompts', 'preset-cleanup'],
        appearance: ['look', 'look-theme', 'look-story-style', 'reply-tray', 'display'],
        settings: ['v10'],
        help: ['help'],
    });

    const captions = new Map();
    const checkText = (value, where) => {
        assert.ok(typeof value === 'string' && value.trim(), where);
        assert.doesNotMatch(value, /[\u2013\u2014\uFE0F]|\p{Emoji_Presentation}|\b(?:seamless|robust|leverage|delve|matters)\b/iu, where);
    };
    for (const tree of [buildTree([]), installed]) {
        for (const top of tree) for (const tab of top.nested) for (const page of tab.pages) {
            const { id, explain } = page;
            assert.ok(explain, id);
            const { caption, steps } = explain;
            checkText(caption, id);
            assert.match(caption, /[.?"'\u2019\u201d]$/u, `${id}: ${caption}`);
            assert.ok(caption.length <= 160, id);
            const comparable = text => text?.trim().toLowerCase().replace(/[.!?]$/, '');
            const normalized = comparable(caption);
            assert.notEqual(normalized, comparable(page.help || tab.help), id);
            if (captions.has(normalized)) assert.equal(captions.get(normalized), id, caption);
            captions.set(normalized, id);

            assert.ok(steps.length === 3 || steps.length === 4, id);
            for (const { icon, label, description } of steps) {
                assert.match(icon || '', /^fa-(?:[a-z0-9]+-)*[a-z0-9]+$/, id);
                checkText(label, id);
                const words = label.trim().split(/\s+/).length;
                assert.ok(words >= 2 && words <= 4, `${id}: ${label}`);
                checkText(description, id);
                assert.match(description, /[.?"'\u2019\u201d]$/u, `${id}: ${description}`);
                assert.ok(description.length <= 160, `${id}: ${description}`);
            }
        }
    }
});
