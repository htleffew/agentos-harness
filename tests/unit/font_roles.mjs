import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../../', import.meta.url);
const read = file => readFileSync(new URL(file, root), 'utf8');

function cssFiles(dir) {
    return readdirSync(new URL(dir, root), { withFileTypes: true }).flatMap(entry => {
        const path = dir + entry.name;
        return entry.isDirectory() ? cssFiles(path + '/') : path.endsWith('.css') ? [path] : [];
    });
}

function splitSelectors(text, separator) {
    const parts = [];
    let depth = 0;
    let start = 0;
    for (let index = 0; index < text.length; index++) {
        const char = text[index];
        if (char === '(' || char === '[') depth++;
        if (char === ')' || char === ']') depth--;
        if (depth === 0 && separator.test(char)) {
            parts.push(text.slice(start, index).trim());
            start = index + 1;
        }
    }
    return [...parts, text.slice(start).trim()].filter(Boolean);
}

function rules(css) {
    const source = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@import[^;]+;/g, '');
    return [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, selectors, body]) => {
        const declarations = [...body.matchAll(/(?:^|;)\s*([\w-]+)\s*:\s*([^;]+)/g)]
            .map(([, name, value]) => [name, value.trim()]);
        const face = declarations.findLast(([name]) => name === 'font-family' || name === 'font')?.[1];
        return splitSelectors(selectors, /,/).map(selector => ({
            selector: selector.replace(/\s+/g, ' '), declarations, face,
        }));
    });
}

function templateRules(file) {
    const source = read(file);
    return source.match(/const css = \x60([\s\S]*?)\x60;/)[1].replace(/\$\{(\w+)\}/g, (_, name) => {
        return source.match(new RegExp("const " + name + " = '([^']+)';"))[1];
    });
}

function chapterStyles() {
    const source = read('src/chapters.js');
    const divider = source.match(/const DIVIDER = '([^']+)';/)[1];
    const style = name => [...source.match(new RegExp('const ' + name + ' = ([\\s\\S]*?);\\r?\\n'))[1]
        .matchAll(/'([^']*)'/g)].map(match => match[1]).join('');
    return '.' + divider + ' {' + style('DIVIDER_STYLE') + '}'
        + '.' + divider + ' > button {' + style('REPAIR_STYLE') + '}';
}

const statInput = read('src/ui/stat-sheet.js').match(/fontFamily:\s*'([^']+)'/)[1];
const sheets = new Map([
    ...['style.css', ...cssFiles('src/')].map(file => [file, rules(read(file))]),
    ...['src/ui/message-select.js', 'src/image/scene-picture-page.js'].map(file => [file, rules(templateRules(file))]),
    ['src/chapters.js', rules(chapterStyles())],
    ['src/ui/stat-sheet.js', rules('.ri-stat-input { font-family: ' + statInput + '; }')],
]);

const roles = {
    sentence: '--ri-font-read',
    heading: '--ri-font-heading',
    code: '--ri-font',
};

const expected = {
    'style.css': {
        sentence: ['.ri-spend', '.ri-pool-sheet', '.ri-where-kind'],
        heading: ['.ri-prompt-default > summary', '.ri-impersonation > summary', '.ri-root .ri-context-metric-label', '.ri-spend-head', '.ri-spend-chip', '.ri-where-name', '.ri-cardset-title > strong', '.ri-pool-title', '.ri-route-mark-face'],
        code: ['.ri-prompt-default pre', '.ri-root .ri-impersonation :is(textarea, pre)', '.ri-root .ri-preset-workbench textarea', '.ri-variation-diff pre', '.ri-root .ri-context-metric strong', '.ri-book-text pre',
            '#ri-stats-days tbody td:nth-last-child(2)', '#ri-stats-days tbody td:nth-last-child(3)', '#ri-stats-week tbody td:last-child', '.ri-tray-panel .ri-c-grid', '[data-ri-caps] .ri-v', '.ri-tracker-size', '.ri-setcard .ri-grid > .ri-kv:nth-child(2) > .ri-v'],
    },
    'src/ui/components.css': {
        sentence: ['.ri-root', '.ri-root :is(.ri-field > .ri-label, label.ri-field, label[for])', '.ri-explainer-step', '.ri-tab', '.ri-root .ri-input', '.ri-root textarea', '.ri-root select', '.ri-sheet', '.ri-quick-sheet'],
        heading: ['.ri-root :is(h1, h2, h3, h4)', '.ri-page-title', '.ri-section-title', '.ri-k:where(:not(.ri-under *))', '.ri-label:where(:not(label, .ri-field > *, .ri-under *))', '.ri-h2',
            '.ri-explainer-words > strong', '.ri-card-name', '.ri-card-top > strong', '.ri-chip:where(:not(.ri-prompt-count, .ri-under *))', '.ri-prompt-badge', '.ri-module-status', '.ri-root :is(.ri-prompt-group, .ri-prompt-editor) > summary'],
        code: ['.ri-pre', '.ri-preview', '.ri-token-raw', '.ri-prompt-count', '.ri-root input[type="number"]', '.ri-root .ri-num input', '.ri-root .ri-prompt-editor textarea'],
    },
    'src/ui/menu-shell.css': {
        sentence: ['.ri-shell', '.ri-shell :is(.ri-shell-head, .ri-shell-page, .ri-shell-search, .ri-shell-foot)',
            '.ri-shell :is(.ri-shell-back, .ri-shell-icon, .ri-shell-section, .ri-shell-crumb, .ri-shell-result, .ri-shell-foot-link, .ri-shell-helplink)',
            '.ri-shell .ri-shell-search-input', '.ri-feature-dock :is(.ri-feature-pill,summary)', '.ri-shell .ri-feature-pages .ri-shell-section'],
        heading: ['.ri-shell-onoff', '.ri-shell-title', '.ri-shell-pill', '.ri-shell-result-path', '.ri-shell-result-kind'],
    },
    'src/ui/composer-bar.css': {
        sentence: ['.ri-bar', '.ri-bar-pop', '.ri-bar-btn', '.ri-gsheet', '.ri-look', '.ri-gsheet-label', '.ri-gsheet-box'],
        heading: ['.ri-bar-status-button', '.ri-bar-pop-title', '.ri-bar-pop-group', '.ri-gsheet-title', '.ri-gsheet-label:not(label)', '.ri-look legend'],
        code: ['.ri-gsheet-prompt-box'],
    },
    'src/ui/results-sheet.css': {
        sentence: ['.ri-results-count', '.ri-gsheet .ri-option-card .ri-option-body'],
        heading: ['.ri-option-title'],
        code: ['.ri-queue-sheet .ri-gsheet-box'],
    },
    'src/ui/quick-action-library.css': {
        sentence: ['.ri-qa-page', '.ri-qa-page .ri-label', '.ri-qa-page .ri-input', '.ri-qa-switch', '.ri-qa-cost', '.ri-qa-pin-text strong'],
        heading: ['.ri-qa-head', '.ri-qa-head-title', '.ri-qa-pill', '.ri-qa-section-title', '.ri-qa-details > summary'],
        code: ['.ri-qa-page .ri-input:is(textarea, input[type="number"])'],
    },
    'src/ui/reply-tray.css': {
        sentence: ['.ri-tray', '.ri-tray-warn', '.ri-tray > .ri-tray-problems'],
        heading: ['.ri-tray-subhead'],
    },
    'src/ui/cards/cards.css': { sentence: ['.ri-c-cost'] },
    'src/ui/preset-bank.css': {
        sentence: ['.ri-bk', '.ri-bk-compare'],
        heading: ['.ri-bk-card .ri-bk-name', '.ri-bk-compare .ri-bk-name', '.ri-bk-compare-head > strong', '.ri-bk-landmark', '.ri-bk-fold-title', '.ri-bk-col-head'],
        code: ['.ri-bk-tok', '.ri-bk-text', '.ri-bk .ri-bk-edit'],
    },
    'src/ui/presets-page.css': {
        sentence: ['.ri-ps'],
        heading: ['.ri-ps-title', '.ri-ps-heading', 'span.ri-ps-chip'],
        code: ['.ri-ps-doc', '.ri-ps-code'],
    },
    'src/ui/help.css': {
        sentence: ['.ri-help-sheet'],
        heading: ['.ri-help-title', '.ri-help-h', '.ri-help-settings-fold > summary'],
        code: ['.ri-help-entry code'],
    },
    'src/ui/theme/themes/chrome.css': { sentence: ['.ri-tray-style-picker'] },
    'src/chapters.js': { sentence: ['.ri-chapter-divider > button'], heading: ['.ri-chapter-divider'] },
    'src/ui/message-select.js': { sentence: ['#ri_select_bar'] },
    'src/ui/stat-sheet.js': { code: ['.ri-stat-input'] },
    'src/image/scene-picture-page.js': {
        sentence: ['.ri-picture-card', '.ri-picture-panel', '.ri-picture-viewer'],
        heading: ['.ri-picture-mark', '.ri-picture-panel h2', '.ri-picture-viewer h2'],
        code: ['.ri-picture-panel textarea', '.ri-picture-viewer textarea', '.ri-picture-viewer input[type=number]', '.ri-picture-viewer pre'],
    },
};

test('the reading face uses system fonts and headings share the bundled typewriter face', () => {
    const base = new Map(sheets.get('src/ui/theme/tokens.css').find(rule => rule.selector === ':root').declarations);
    assert.equal(base.get('--ri-font'), "'RI Plex Mono', ui-monospace, monospace");
    assert.equal(base.get('--ri-font-read'), 'system-ui, "Segoe UI", sans-serif');
    assert.doesNotMatch(base.get('--ri-font-read'), /mono|courier/i);
    assert.equal(base.get('--ri-font-heading'), 'var(--ri-font)');
    assert.ok(parseFloat(base.get('--ri-track-read')) < parseFloat(base.get('--ri-track-label')));
});

const uses = (value, token) => value?.endsWith('var(' + token + ')') || false;
const selectorCount = Object.values(expected).flatMap(file => Object.values(file).flat()).length;
test('font roles are assigned to ' + selectorCount + ' selectors', () => {
    for (const [file, assignments] of Object.entries(expected)) {
        for (const [role, selectors] of Object.entries(assignments)) {
            for (const selector of selectors) {
                const rule = sheets.get(file).findLast(rule => rule.selector === selector && rule.face);
                assert.ok(rule, file + ' ' + selector + ' declares a face');
                assert.ok(uses(rule.face, roles[role]), file + ' ' + selector + ' uses the ' + role + ' face. Found ' + rule.face);
            }
        }
    }
});

function ordinaryText(selector) {
    const target = splitSelectors(selector, /[\s>+~]/).at(-1).replace(/:not\([^()]*\)/g, '');
    if (/::/.test(target)) return false;
    return /\.ri-(?:help|note|btn|flag|hint|label|input)(?![\w-])/.test(target)
        || /(?:^|[(,]\s*)(?:label|input|select|textarea)(?![\w-])/.test(target);
}

test('help, notes, buttons, field labels and ordinary controls have no typewriter rule', () => {
    for (const [file, sheet] of sheets) {
        for (const { selector, face } of sheet) {
            if (!face || !ordinaryText(selector)) continue;
            if (expected[file]?.code?.includes(selector)) continue;
            // Heading labels use this guarded selector. Actual field captions use the reading face.
            if (selector === '.ri-label:where(:not(label, .ri-field > *, .ri-under *))') continue;
            assert.doesNotMatch(face, /--ri-font(?:-heading)?(?![\w-])|mono|courier/i, file + ' ' + selector);
        }
    }
});

test('story panels, card titles and card content still take their story style face', () => {
    const tray = sheets.get('src/ui/reply-tray.css');
    for (const selector of ['.ri-tray-scene-text', '.ri-tray-card-title', '.ri-tray .ri-tray-panel.ri-root',
        '.ri-tray-line-label', '.ri-tray-line-value', '.ri-tray-person-card h4']) {
        const rule = tray.find(rule => rule.selector === selector && rule.face);
        assert.equal(rule?.face, 'var(--ri-style-face)', selector);
    }
});
