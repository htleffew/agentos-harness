// B8: the stylesheets draw from tokens only, take their radius from the shared tokens, hold the 12 px type floor
// and carry the reduced-motion, more-contrast and forced-colors blocks. The accent picker is gone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const files = ['style.css', ...readdirSync(join(root, 'src/ui')).filter(name => name.endsWith('.css')).map(name => `src/ui/${name}`)];
const css = Object.fromEntries(files.map(file => [file, readFileSync(join(root, file), 'utf8').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '')]));
const outsideTokens = Object.entries(css);

test('no color literal outside the token file', () => {
    for (const [file, text] of outsideTokens) {
        assert.deepEqual(text.match(/#[0-9A-Fa-f]{3,8}\b|rgba?\(|hsla?\(|hwb\(|oklch\(/g) || [], [], `${file} has a color literal`);
    }
});

test('no font size under 12 px is written in a stylesheet', () => {
    for (const [file, text] of outsideTokens) {
        for (const [, size] of text.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) assert.ok(Number(size) >= 12, `${file} sets ${size}px`);
    }
});

test('menu components take their radius from the shared tokens; the square corners, pills and the round dot are named', () => {
    for (const file of ['style.css', 'src/ui/components.css']) {
        for (const [, value] of css[file].matchAll(/border-radius:\s*([^;]+);/g)) {
            assert.match(value.trim(), /^(0|var\(--ri-radius(?:-sm|-lg)?\)|var\(--ri-pill\)|var\(--ri-style-corner\)|50%|var\(--ri-radius-lg\) var\(--ri-radius-lg\) 0 0)$/, `${file} sets border-radius ${value}`);
        }
    }
});

test('motion, contrast and forced-colors blocks exist', () => {
    const components = css['src/ui/components.css'];
    for (const query of ['prefers-reduced-motion: reduce', 'prefers-contrast: more', 'forced-colors: active']) assert.ok(components.includes(query), query);
    assert.match(components, /outline:\s*2px solid var\(--ri-focus\)/);
});

test('the menu group drives shared sections, actions, tabs and dock icons', () => {
    const components = css['src/ui/components.css'];
    const shell = css['src/ui/menu-shell.css'];
    const tokens = readFileSync(join(root, 'src/ui/theme/tokens.css'), 'utf8');
    const groups = [...tokens.matchAll(/--ri-menu-([\w-]+)-ink:/g)].map(([, group]) => group);
    assert.equal(groups.length, 12);
    for (const group of groups) {
        const scope = `:is(.ri-root[data-ri-group="${group}"], .ri-feature-pill[data-ri-feature="${group}"])`;
        assert.ok(components.includes(`${scope} {
    --ri-fam: var(--ri-menu-${group}-ink);
    --ri-fam-line: var(--ri-menu-${group}-line);
    --ri-fam-tint: var(--ri-menu-${group}-tint);`), group);
    }
    assert.match(components, /\.ri-section\s*\{[^}]*border-top:\s*3px solid var\(--ri-fam\)/);
    assert.match(components, /\.ri-section-title\s*\{[^}]*color:\s*var\(--ri-fam\)/);
    assert.match(components, /\.ri-btn-primary\s*\{[^}]*background:\s*var\(--ri-fam\)/);
    assert.match(shell, /\.ri-feature-pill > i\s*\{[^}]*color:\s*var\(--ri-fam\)/);
    assert.match(shell, /\.ri-shell-section\[aria-current="page"\]\s*\{[^}]*var\(--ri-fam-tint\)[^}]*var\(--ri-select-line\)/);
});

test('a surface mounted outside the menu root still resolves the family, so a sheet on the body keeps its button ink and fill', () => {
    const tokens = readFileSync(join(root, 'src/ui/theme/tokens.css'), 'utf8');
    const base = tokens.match(/:root\s*\{([^}]*)\}/)[1];
    for (const [name, ink] of [['--ri-fam', '--ri-setup'], ['--ri-fam-line', '--ri-setup-line'], ['--ri-fam-tint', '--ri-setup-tint']]) {
        assert.ok(base.includes(`${name}: var(${ink});`), `${name} falls back to ${ink}`);
    }
    assert.match(css['src/ui/components.css'], /\.ri-btn-primary\s*\{[^}]*color:\s*var\(--ri-on-ink\)/);
});

test('copy roles keep bright labels, blue notices and neutral dashed prompt folds', () => {
    const components = css['src/ui/components.css'];
    assert.match(components, /\.ri-root :is\(\.ri-intro, \.ri-help, \.ri-hint\)\s*\{[^}]*color:\s*var\(--ri-text-help\)/);
    assert.match(components, /\.ri-field > \.ri-label[^}]*font-weight:\s*700[^}]*color:\s*var\(--ri-text-bright\)/);
    assert.match(components, /\.ri-note\s*\{[^}]*border-left:\s*5px solid var\(--ri-review\)[^}]*background:\s*var\(--ri-review-tint\)/);
    assert.match(components, /:is\(details\.ri-prompt-group, details\.ri-prompt-editor\)\s*\{[^}]*border:\s*1px dashed var\(--ri-setup-line\)/);
    assert.match(components, /\.ri-prompt-advanced\s*\{[^}]*color:\s*var\(--ri-setup\)/);
});

test('the explainer stacks by default and lays out a motionless row when it has room', () => {
    const components = css['src/ui/components.css'];
    assert.match(components, /\.ri-explainer\s*\{[^}]*container-type:\s*inline-size/);
    assert.match(components, /\.ri-explainer-steps\s*\{[^}]*display:\s*grid/);
    assert.match(components, /@container \(min-width: 44em\)\s*\{\s*\.ri-explainer-steps\s*\{[^}]*grid-auto-flow:\s*column/);
    assert.doesNotMatch(components, /\.ri-explainer[^{}]*\{[^}]*(animation|transition):/);
});

test('the accent picker is removed', () => {
    assert.ok(!readFileSync(join(root, 'src/ui/settings.js'), 'utf8').includes('Accent colour'));
    assert.ok(!/data-accent="(magenta|yellow|violet)"/.test(css['src/ui/components.css']));
});

test('one disclosure marker: no stylesheet draws its own triangle, plus or chevron text', () => {
    for (const [file, text] of outsideTokens) {
        if (file.endsWith('components.css')) continue;
        assert.ok(!/summary::before\s*\{[^}]*content:\s*['"][▸▾+\-›⌄▶]/.test(text), `${file} draws a disclosure marker`);
    }
});
