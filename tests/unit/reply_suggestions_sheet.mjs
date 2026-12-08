// W3-1A (14.8): the unified Reply Suggestions sheet. One short route badge in the header with the
// full fallback chain behind a tap-to-toggle detail, a results sheet that stands at 60% of the
// screen and expands to 85%, a Minimize that collapses into the composer bar's status slot without
// cancelling a run, category pins that generate at once in the background, and a clean pre-flight
// sheet for Director and Custom pins with the standing prompt tucked behind a fold.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// dom.js prepares a canvas at load; a stub document lets the UI modules load without a page.
globalThis.document ??= { createElement: () => ({ getContext: () => ({}) }), documentElement: {}, body: {} };
globalThis.MutationObserver ??= class { observe() {} };

let host;
beforeEach(() => {
    host = { name1: 'Elin', name2: 'Tavi', extensionSettings: {}, chat: [], chatMetadata: {}, getCurrentChatId: () => 'A',
        saveSettingsDebounced() {} };
    globalThis.SillyTavern = { getContext: () => host };
});

const { sheetText, routeBadge, optionsPinMode, OPTION_CATEGORIES } = await import('../../src/ui/generate-sheet.js');
const { readQuickAction } = await import('../../src/quick-actions.js');

test('the route badge keeps one short route and drops the chain essay', () => {
    assert.equal(routeBadge(''), '');
    assert.equal(routeBadge('DeepSeek V3'), 'DeepSeek V3');
    assert.equal(routeBadge('Main API (openai · openai · gemma)'), 'Main API');
    assert.equal(routeBadge('Main API (openai · openai · gemma). If it fails, falls back to Tailscale: Desktop over Tailscale (Gemma), then Backup: NanoGPT'), 'Main API');
    assert.equal(routeBadge('Automatic: Tailscale: Desktop over Tailscale (Gemma), then Backup: NanoGPT. Runs first today: Tailscale: Desktop over Tailscale (Gemma)'), 'Desktop over Tailscale');
    assert.equal(routeBadge('Automatic: Backup: NanoGPT. Runs first today: Backup: NanoGPT'), 'NanoGPT');
    assert.equal(routeBadge('Automatic: no step answers'), 'Automatic');
});

test('only Director and Custom pins open the pre-flight sheet, with the clean scene box', () => {
    const director = { title: 'Scene director', kind: 'options', requiresDirection: true, prompt: 'Aim the scene.', count: 4 };
    assert.deepEqual([sheetText('options', director).boxLabel, sheetText('options', director).saved],
        ['Where should the scene go?', 'Prompt: Aim the scene.']);
    const custom = { title: 'Rumors', kind: 'options', prompt: 'Suggest rumors.', count: 4 };
    assert.equal(sheetText('options', custom).boxLabel, 'Add to these options');
    // Category pins keep the plain Options labels (and composer_bar.mjs's deepEqual stays true).
    const npc = { title: 'NPC options', kind: 'options', prompt: 'Suggest a new NPC.', count: 4 };
    assert.equal(sheetText('options', npc).boxLabel, 'Add to these options');
});

test('pins classify: category generates at once, Director and Custom open the sheet first', () => {
    assert.deepEqual(OPTION_CATEGORIES, ['Context-Aware', 'Plot Twist', 'New Character', 'Spicy', 'Genre']);
    assert.equal(optionsPinMode(readQuickAction('builtin:options:npc')), 'category');
    assert.equal(optionsPinMode({ title: 'Plot Twist', kind: 'options' }), 'category');
    assert.equal(optionsPinMode({ title: 'Scene director', kind: 'options', requiresDirection: true }), 'director');
    assert.equal(optionsPinMode({ title: 'Ask the director', kind: 'options', id: 'action:director-1' }), 'director');
    assert.equal(optionsPinMode({ title: 'Rumors', kind: 'options' }), 'custom');
    assert.equal(optionsPinMode({ title: 'Swipe', kind: 'swipe' }), '');
    assert.equal(optionsPinMode({}), '');
});

test('the results sheet stands at 60% of the screen by default and expands to 85%', () => {
    const css = readFileSync(new URL('../../src/ui/composer-bar.css', import.meta.url), 'utf8');
    // results-sheet.css loads after this file and caps the sheet at the raw Look setting; the
    // tripled class outranks it so the 60% default and the 85% expand take effect.
    assert.match(css, /\.ri-gsheet\.ri-gsheet\.ri-gsheet\[data-results="true"\]:not\(\[data-expanded="true"\]\)/);
    assert.match(css, /max\(var\(--ri-sheet-height, 40\), 60\)/);
    assert.match(css, /\[data-expanded="true"\]/);
    assert.match(css, /\* 85 \/ 100\)/);
    assert.doesNotMatch(css, /var\(--ri-vv-height, 100vh\) \* var\(--ri-sheet-height\) \/ 100/);
});

test('the header carries the tap-to-toggle route detail, Expand and Minimize', () => {
    const sheet = readFileSync(new URL('../../src/ui/generate-sheet.js', import.meta.url), 'utf8');
    assert.match(sheet, /ri-gsheet-route-detail/);
    assert.match(sheet, /ri-gsheet-cost-toggle/);
    assert.match(sheet, /data-ri-minimize/);
    assert.match(sheet, /dataset\.expanded/);
    assert.match(sheet, /'Where should the scene go\?'/);
    // The standing prompt tucks behind a fold on the Options pre-flight sheet.
    assert.match(sheet, /ri-gsheet-prompt-fold/);
});

test('a category pin starts the run with no sheet; the job survives a null sheet and Minimize', () => {
    const ui = readFileSync(new URL('../../src/ui/quick-actions.js', import.meta.url), 'utf8');
    assert.match(ui, /import \{[^}]*optionsPinMode[^}]*\} from '\.\/generate-sheet\.js'/);
    assert.match(ui, /optionsPinMode\(action\) === 'category'/);
    assert.match(ui, /generateFromBar\(action, '', null\)/);
    // Null-sheet guards: the background run never touches sheet methods.
    assert.match(ui, /const keepOpen = !!sheet && kind === 'options'/);
    assert.match(ui, /sheet\?\.close\(\{ reason: 'generate' \}\)/);
    assert.match(ui, /if \(sheet && !sheet\.closed\)/);
    assert.match(ui, /if \(job\.sheet && !job\.sheet\.closed\)/);
    // Minimize collapses into the status slot: mid-run Stop stays, post-run View returns the cache.
    assert.match(ui, /reason ?=== ?'minimize'/);
    const sheet = readFileSync(new URL('../../src/ui/generate-sheet.js', import.meta.url), 'utf8');
    assert.match(sheet, /minimize\(\) \{ sheet\.close\(\{ reason: 'minimize' \}\); \}/);
});
