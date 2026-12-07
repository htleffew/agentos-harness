// B17: style colors and fonts, the Setup default, and saved chat choices.
// Run with: node --test tests/t_story_styles.js
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, test } from 'node:test';

globalThis.document ??= { createElement: () => ({ getContext: () => ({}) }), documentElement: { dataset: {} }, body: {}, styleSheets: [] };
globalThis.MutationObserver ??= class { observe() {} };
const style = await import('../src/story-style.js');
const { ratio } = await import('./unit/tokens_contrast.mjs');

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'src/ui/theme/story-styles');
const read = file => readFileSync(join(dir, file), 'utf8');
const token = (css, name) => css.match(new RegExp(`${name}:\\s*([^;]+);`))[1].trim();

let host, saved;
beforeEach(() => {
    saved = 0;
    host = { name1: 'Heather', name2: 'Hale', extensionSettings: {}, chat: [], chatMetadata: {}, characters: [{ name: 'Hale' }], characterId: 0,
        getCurrentChatId: () => 'chat-a', saveSettingsDebounced() { saved++; }, saveMetadataDebounced() { saved++; } };
    globalThis.SillyTavern = { getContext: () => host };
});

const TABLE = {
    parchment: { file: 'parchment.css', surface: '#1B150E', ink: '#EADCC2', muted: '#B8A688', accent: '#D9A95B', ratios: [13.4, 7.6, 8.4] },
    noir: { file: 'noir.css', surface: '#0F0F10', ink: '#E2E2E2', muted: '#A3A3A3', accent: '#C9B98A', ratios: [14.8, 7.6, 9.8] },
    scifi: { file: 'sci-fi.css', surface: '#03100F', ink: '#7FF2E1', muted: '#4FB3A8', accent: '#9CF27F', ratios: [14.5, 7.7, 14.2] },
    modern: { file: 'modern-minimal.css', surface: '#141518', ink: '#F1F2F4', muted: '#A8ACB5', accent: '#8FB4FF', ratios: [16.3, 8.0, 8.8] },
};

test('each style carries the colors and the ratios of the 1.12 table, and none uses amber or red', () => {
    assert.deepEqual(Object.keys(TABLE), style.STORY_STYLES.map(item => item.id));
    for (const [id, row] of Object.entries(TABLE)) {
        const css = read(row.file);
        for (const key of ['surface', 'ink', 'muted', 'accent']) assert.equal(token(css, `--ri-style-${key}`).toUpperCase(), row[key], `${id} ${key}`);
        const got = ['ink', 'muted', 'accent'].map(key => Number(ratio(row[key], row.surface).toFixed(1)));
        assert.deepEqual(got, row.ratios, `${id} ratios`);
        for (const key of ['ink', 'muted', 'accent']) assert.ok(ratio(row[key], row.surface) >= 4.5, `${id} ${key} passes 4.5`);
        assert.ok(ratio(token(css, '--ri-style-rule'), row.surface) >= 3, `${id} rule passes 3`);
        assert.notEqual(row.accent, '#F2A93B', 'not amber');
        assert.notEqual(row.accent, '#FF6464', 'not red');
        assert.match(css, new RegExp(`data-ri-story-style="${id}"`));
    }
});

test('Blend and Expanded share Parchment and the story controls have readable ink without glow', () => {
    const trayCss = readFileSync(join(root, 'src/ui/reply-tray.css'), 'utf8');
    assert.doesNotMatch(read('parchment.css'), /\.ri-blend/);
    const chipRules = trayCss.match(/\.ri-tray-chips\s*\{([^}]*)\}/)[1];
    assert.match(chipRules, /flex-wrap:\s*wrap;/);
    assert.match(chipRules, /background:\s*var\(--ri-style-surface\);/);
    assert.doesNotMatch(chipRules, /overflow(?:-x)?:\s*(?:auto|scroll)|scrollbar|gradient\(|mask(?:-image)?:/);
    assert.match(trayCss, /\.ri-tray-chip\s*\{[^}]*color:\s*var\(--ri-style-ink\)[^}]*font-family:\s*var\(--ri-style-face\)[^}]*text-shadow:\s*none/);
    assert.match(trayCss, /\.ri-tray-panel :is\(\.ri-btn,\.ri-bar-btn\):not\([^}]*background:\s*var\(--ri-style-surface\)[^}]*color:\s*var\(--ri-style-ink\)/);
    assert.match(trayCss, /:is\(\.ri-tray-panel,\.ri-tray-sheet\) :is\(button,a\)\s*\{[^}]*font-family:\s*var\(--ri-style-face\)[^}]*text-shadow:\s*none/);
    assert.match(trayCss, /:is\(a,\.ri-tray-link\)\s*\{\s*color:\s*var\(--ri-style-accent\)/);
    assert.match(trayCss, /\.ri-tray-view\[aria-pressed="true"\]\s*\{[^}]*color:\s*var\(--ri-select\)/);
    for (const [id, row] of Object.entries(TABLE)) {
        const backgrounds = [row.surface, ...token(read(row.file), '--ri-style-sheet').match(/#[0-9a-f]{6}/gi)];
        for (const ink of [row.ink, row.muted, row.accent]) for (const background of backgrounds) {
            assert.ok(ratio(ink, background) >= 4.5, `${id} ${ink} on ${background}`);
        }
    }
});

test('the faces are the bundled ones and nothing loads from a network address', () => {
    assert.match(token(read('parchment.css'), '--ri-style-face'), /RI EB Garamond/);
    assert.match(token(read('noir.css'), '--ri-style-face'), /RI Courier Prime/);
    assert.equal(token(read('sci-fi.css'), '--ri-style-face'), 'var(--ri-font)');
    assert.equal(token(read('modern-minimal.css'), '--ri-style-face'), 'system-ui, sans-serif');
    const faces = read('faces.css');
    assert.doesNotMatch(faces, /https?:|\/\//, 'no address in the face sheet');
    const files = [...faces.matchAll(/url\('([^']+)'\)/g)].map(match => match[1]);
    assert.equal(files.length, 4, 'two faces, two weights each');
    let bytes = 0;
    for (const file of files) {
        const path = join(dir, file);
        assert.ok(existsSync(path), `${file} ships`);
        bytes += statSync(path).size;
    }
    for (const licence of ['OFL-eb-garamond.txt', 'OFL-courier-prime.txt']) {
        assert.match(readFileSync(join(root, 'assets/fonts/story', licence), 'utf8'), /SIL Open Font License/);
    }
    assert.ok(bytes < 100 * 1024, `the four files weigh ${bytes} bytes`);
    for (const name of ['themes.js', 'story-style.js']) {
        const code = readFileSync(join(root, name === 'themes.js' ? 'src/ui/themes.js' : 'src/story-style.js'), 'utf8');
        assert.doesNotMatch(code, /fonts\.googleapis|fonts\.gstatic|https?:\/\/[a-z]/, `${name} names no remote address`);
    }
});

test('the Setup default covers chats without a choice and an empty choice restores it', () => {
    assert.equal(style.effectiveStoryStyle(), 'modern');
    style.setDefaultStoryStyle('parchment');
    assert.equal(host.extensionSettings.roleplay_instructions.storyStyle.default, 'parchment');
    assert.equal(style.effectiveStoryStyle(), 'parchment');

    const cs = host.chatMetadata.roleplay_instructions;
    assert.equal(style.setChatStoryStyle('noir'), true);
    assert.equal(cs.storyStyle, 'noir');
    assert.equal(style.effectiveStoryStyle(), 'noir');
    assert.equal(style.setChatStoryStyle(''), true);
    assert.equal(Object.hasOwn(cs, 'storyStyle'), false);
    assert.equal(Object.hasOwn(cs, 'storyStyleSuggestion'), false);
    assert.equal(style.effectiveStoryStyle(), 'parchment');
    assert.equal(saved, 3, 'changing the default, choosing and clearing each save once');

    style.setDefaultStoryStyle('bogus');
    assert.equal(style.defaultStoryStyle(), 'modern');
});

test('an older pending suggestion is ignored when reading, choosing or clearing a style', () => {
    const legacy = Object.freeze({ style: 'parchment', state: 'pending' });
    const cs = { storyStyleSuggestion: legacy };
    host.chatMetadata.roleplay_instructions = cs;

    assert.equal(style.chatStoryStyle(), '');
    assert.equal(style.effectiveStoryStyle(), 'modern');
    assert.equal(saved, 0);
    style.setDefaultStoryStyle('scifi');
    assert.equal(style.effectiveStoryStyle(), 'scifi');
    style.setChatStoryStyle('noir');
    assert.equal(style.effectiveStoryStyle(), 'noir');
    style.setChatStoryStyle('');
    assert.equal(style.effectiveStoryStyle(), 'scifi');
    assert.equal(cs.storyStyleSuggestion, legacy);
});
