// B79: the standing prompt on the bar's Generate sheet, on a real SillyTavern 1.19.0 host with the mock model.
// At 523 x 1021 and 1006 x 909 with touch: the prompt shows folded above "Add to these options", opens with Show all,
// every control is at least 44 px with nothing covered and no sideways scroll; a run-only edit reaches the request and
// saves nothing; Save keeps it as the action's prompt and the Library editor shows the same text; Restore the original
// puts the built-in back; a plain swipe takes a run-only direction; an unsent edit stays as a draft after Close.
//
// Environment: RI_HOST_URL, RI_MOCK_LOG, RI_PLAYWRIGHT, RI_CHROME, RI_EVIDENCE (screenshots and results.json).
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.RI_PLAYWRIGHT || 'playwright-core');

const HOST = process.env.RI_HOST_URL || 'http://127.0.0.1:8133';
const LOG = process.env.RI_MOCK_LOG;
const OUT = process.env.RI_EVIDENCE || path.join(__dirname, '../docs/ux-overhaul/audit/evidence/build/B79');
const CHROME = process.env.RI_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = '/scripts/extensions/third-party/roleplay-instructions';
const NPC = 'builtin:options:npc';
const results = { host: HOST, runs: [] };
const rows = () => (LOG && fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line))
    .filter(row => !['capture', 'chapter', 'condensed'].includes(row.kind) && !String(row.url).includes('models')) : []);

async function boot(browser, viewport) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 2.0625, hasTouch: true, isMobile: viewport.width < 1000, colorScheme: 'dark' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(HOST, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => globalThis.SillyTavern?.getContext()?.characters?.length > 0, null, { timeout: 60000 });
    await page.evaluate(async () => {
        for (const button of document.querySelectorAll('dialog[open] .popup-button-ok')) button.click();
        const host = SillyTavern.getContext();
        if (host.characterId === undefined) await host.selectCharacterById(host.characters.findIndex(item => item.name));
        document.querySelector('#api_button_openai')?.click();
    });
    await page.waitForFunction(() => SillyTavern.getContext().onlineStatus && SillyTavern.getContext().onlineStatus !== 'no_connection', null, { timeout: 30000 }).catch(() => {});
    await page.waitForSelector('#ri_composer_bar .ri-bar-pin', { state: 'attached', timeout: 30000 });
    await page.evaluate(async ({ BASE, NPC }) => {
        const Q = await import(`${BASE}/src/quick-actions.js`);
        Q.setBarFolded(false);
        if (Q.hasChatBar()) Q.useChatBar(false);
        for (const id of [NPC, 'builtin:swipe:plain']) { Q.restoreQuickAction(id); if (!Q.barPins().includes(id)) Q.pinToBar(id); }
        (await import(`${BASE}/src/ui/composer-bar.js`)).renderBar();
    }, { BASE, NPC });
    await page.waitForTimeout(800);
    const has = await page.evaluate(() => SillyTavern.getContext().chat.some(message => !message.is_user && !message.is_system));
    if (!has) {
        await page.evaluate(() => { jQuery('#send_textarea').val('I watch the gate.').trigger('input'); jQuery('#send_but').trigger('click'); });
        await page.waitForFunction(() => !SillyTavern.getContext().chat.at(-1).is_user, null, { timeout: 60000 });
    }
    return { page, errors };
}

const rect = (page, selector) => page.evaluate(sel => {
    const node = document.querySelector(sel);
    if (!node) return null;
    const box = node.getBoundingClientRect();
    return { x: box.x, y: box.y, w: box.width, h: box.height };
}, selector);

async function tap(page, selector) {
    await page.evaluate(sel => document.querySelector(sel)?.scrollIntoView({ block: 'nearest' }), selector);
    const box = await rect(page, selector);
    assert.ok(box && box.w > 0, `${selector} is on screen`);
    await page.touchscreen.tap(box.x + box.w / 2, box.y + box.h / 2);
    await page.waitForTimeout(250);
}

async function openSheet(page, kind) {
    await page.evaluate(async BASE => (await import(`${BASE}/src/ui/results-sheet.js`)).clearOptionsCache(), BASE);
    await tap(page, `#ri_composer_bar .ri-bar-pin[data-kind="${kind}"]`);
    await page.waitForSelector('.ri-gsheet [data-ri-prompt]', { timeout: 5000 });
}

async function closeSheet(page) {
    if (await rect(page, '.ri-gsheet [data-ri-close]')) await tap(page, '.ri-gsheet [data-ri-close]');
    await page.waitForTimeout(200);
}

const prompt = page => page.evaluate(() => {
    const sheet = document.querySelector('.ri-gsheet');
    const box = sheet?.querySelector('.ri-gsheet-prompt-box');
    if (!box) return null;
    const shown = selector => { const node = sheet.querySelector(selector); return !!node && node.getClientRects().length > 0; };
    return {
        label: sheet.querySelector('.ri-gsheet-prompt .ri-gsheet-label').textContent,
        value: box.value, folded: box.dataset.folded, height: box.getBoundingClientRect().height, scrollHeight: box.scrollHeight,
        lineHeight: parseFloat(getComputedStyle(box).lineHeight),
        expanded: sheet.querySelector('[data-ri-prompt-fold]').getAttribute('aria-expanded'),
        note: sheet.querySelector('[data-ri-prompt-note]').textContent,
        choices: shown('[data-ri-prompt-save]'), restore: shown('[data-ri-prompt-restore]'),
        aboveDirection: !!(box.compareDocumentPosition(sheet.querySelector('.ri-gsheet-box')) & Node.DOCUMENT_POSITION_FOLLOWING),
        focused: document.activeElement === box || document.activeElement === sheet.querySelector('.ri-gsheet-box'),
    };
});

// Every visible control in the sheet: at least 44 px tall (and wide for icons), its centre reaches it, and nothing scrolls sideways.
const layout = page => page.evaluate(() => {
    const sheet = document.querySelector('.ri-gsheet');
    const controls = [...sheet.querySelectorAll('button, textarea')].filter(node => node.getClientRects().length > 0);
    const small = [], covered = [];
    for (const node of controls) {
        node.scrollIntoView({ block: 'nearest' });
        const box = node.getBoundingClientRect();
        const name = node.textContent.trim() || node.getAttribute('aria-label') || node.className;
        if (box.height < 44 || (node.classList.contains('ri-bar-icon') && box.width < 44)) small.push(`${name} ${Math.round(box.width)}x${Math.round(box.height)}`);
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + Math.min(box.height / 2, 20));
        if (!node.contains(hit)) covered.push(`${name} under ${hit?.className || hit?.tagName}`);
    }
    const doc = document.scrollingElement;
    return { controls: controls.length, small, covered, pageSideways: doc.scrollWidth > innerWidth + 1,
        sheetSideways: [sheet, ...sheet.querySelectorAll('*')].some(node => node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).overflowX !== 'visible' && getComputedStyle(node).overflowX !== 'hidden'),
        sheetInView: (r => r.left >= 0 && r.right <= innerWidth + 0.5)(sheet.getBoundingClientRect()) };
});

const savedPrompt = (page, id) => page.evaluate(async ({ BASE, id }) => {
    const action = (await import(`${BASE}/src/quick-actions.js`)).readQuickAction(id);
    return { prompt: action.prompt, text: action.text, status: action.status };
}, { BASE, id });

async function run(browser, label, viewport) {
    const { page, errors } = await boot(browser, viewport);
    const run = { label, viewport, checks: {}, shots: [] };
    results.runs.push(run);
    const shot = async name => { await page.screenshot({ path: path.join(OUT, `${label}-${name}.png`) }); run.shots.push(`${label}-${name}.png`); };
    const original = await page.evaluate(async BASE => (await import(`${BASE}/src/quick-actions.js`)).NPC_OPTIONS_PROMPT, BASE);

    // 1. Opening shows the built-in prompt folded above her box, with no focus and no request.
    let start = rows().length;
    await openSheet(page, 'options');
    const opened = await prompt(page);
    run.checks.opened = opened;
    assert.equal(opened.label, 'The prompt this action sends');
    assert.equal(opened.value, original);
    assert.equal(opened.folded, 'true');
    assert.equal(opened.expanded, 'false');
    assert.ok(opened.height <= opened.lineHeight * 3 + 16, `folded to three lines (${opened.height} px)`);
    assert.equal(opened.aboveDirection, true);
    assert.equal(opened.focused, false, 'no box takes focus, so the keyboard stays down');
    assert.equal(opened.note, 'The built-in prompt.');
    assert.equal(opened.choices, false);
    assert.equal(rows().length - start, 0, 'opening makes no request');
    await shot('options-folded');
    run.checks.foldedLayout = await layout(page);
    await tap(page, '.ri-gsheet [data-ri-prompt-fold]');
    const expanded = await prompt(page);
    run.checks.expanded = { folded: expanded.folded, aria: expanded.expanded, height: expanded.height, scrollHeight: expanded.scrollHeight };
    assert.equal(expanded.folded, 'false');
    assert.equal(expanded.expanded, 'true');
    assert.ok(expanded.height >= expanded.scrollHeight - 2, 'Show all shows the whole prompt');
    await shot('options-expanded');
    run.checks.expandedLayout = await layout(page);
    for (const key of ['foldedLayout', 'expandedLayout']) {
        const check = run.checks[key];
        assert.deepEqual(check.small, [], `${key}: every control is at least 44 px`);
        assert.deepEqual(check.covered, [], `${key}: nothing is covered`);
        assert.equal(check.pageSideways || check.sheetSideways, false, `${key}: no sideways scroll`);
        assert.equal(check.sheetInView, true);
    }

    // 2. A run-only edit reaches the request with her typed words and saves nothing.
    const runOnly = 'Suggest a smuggler who owes the innkeeper money.';
    await page.fill('.ri-gsheet .ri-gsheet-prompt-box', runOnly);
    await page.fill('.ri-gsheet .ri-gsheet-box', 'Make one of them nervous');
    const edited = await prompt(page);
    run.checks.edited = { note: edited.note, choices: edited.choices, restore: edited.restore };
    assert.equal(edited.choices, true);
    assert.match(edited.note, /this run only/);
    await shot('options-edited');
    run.checks.editedLayout = await layout(page);
    assert.deepEqual(run.checks.editedLayout.small, []);
    assert.deepEqual(run.checks.editedLayout.covered, []);
    start = rows().length;
    await tap(page, '.ri-gsheet [data-ri-generate]');
    await page.waitForSelector('.ri-gsheet .ri-option-card', { timeout: 30000 });
    await page.waitForTimeout(300);
    let sent = rows().slice(start);
    const options = sent.filter(row => row.kind === 'options');
    run.checks.runOnly = { requests: sent.length, options: options.length,
        editedPrompt: options.length === 1 && options[0].body.includes(runOnly),
        builtInPrompt: options.some(row => row.body.includes(original)),
        typed: options.length === 1 && options[0].body.includes('Make one of them nervous'),
        promptBeforeTyped: options.length === 1 && options[0].body.indexOf(runOnly) < options[0].body.indexOf('Make one of them nervous'),
        saved: await savedPrompt(page, NPC) };
    assert.equal(run.checks.runOnly.options, 1);
    assert.equal(run.checks.runOnly.editedPrompt, true, 'the request carries the edited prompt');
    assert.equal(run.checks.runOnly.builtInPrompt, false);
    assert.equal(run.checks.runOnly.typed, true);
    assert.equal(run.checks.runOnly.promptBeforeTyped, true, 'the prompt goes first and her words after it');
    assert.equal(run.checks.runOnly.saved.prompt, original, 'a run-only edit saves nothing');
    await shot('options-run-only-results');
    await closeSheet(page);

    // 3. After the run, the sheet opens on the saved prompt again.
    await openSheet(page, 'options');
    run.checks.afterRun = (await prompt(page)).value;
    assert.equal(run.checks.afterRun, original);

    // 4. Save keeps it as the action's prompt; the Library editor shows the same text.
    const keep = 'Suggest a courier with a sealed letter for someone in the room.';
    await page.fill('.ri-gsheet .ri-gsheet-prompt-box', keep);
    await tap(page, '.ri-gsheet [data-ri-prompt-save]');
    const afterSave = await prompt(page);
    run.checks.saved = { note: afterSave.note, choices: afterSave.choices, restore: afterSave.restore, store: await savedPrompt(page, NPC) };
    assert.match(afterSave.note, /Saved as this action’s prompt/);
    assert.equal(afterSave.choices, false);
    assert.equal(run.checks.saved.store.prompt, keep);
    assert.equal(run.checks.saved.store.status, 'Customized');
    await shot('options-saved');
    await closeSheet(page);
    await openSheet(page, 'options');
    const reopened = await prompt(page);
    run.checks.reopenedSaved = { value: reopened.value, note: reopened.note, restore: reopened.restore };
    assert.equal(reopened.value, keep);
    assert.equal(reopened.restore, true, 'a changed built-in offers Restore the original');
    await shot('options-restore-offered');
    run.checks.restoreLayout = await layout(page);
    assert.deepEqual(run.checks.restoreLayout.small, []);
    assert.deepEqual(run.checks.restoreLayout.covered, []);
    await closeSheet(page);
    run.checks.library = await page.evaluate(async ({ BASE, NPC }) => {
        (await import(`${BASE}/src/ui/quick-action-library.js`)).requestQuickActionEdit(NPC);
        const { app } = await import(`${BASE}/src/ui/panel.js`);
        await app.openPage('quick-library', { focusPage: true });
        await app.setExpanded(true);
        await new Promise(resolve => setTimeout(resolve, 600));
        const area = [...document.querySelectorAll('#ri-qa-library .ri-qa-section')].find(node => node.querySelector('h4')?.textContent === 'Prompt')?.querySelector('textarea');
        return { prompt: area?.value, undo: document.querySelector('#ri-qa-library [data-ri-cancel]') ? 'editor' : '' };
    }, { BASE, NPC });
    await shot('library-shows-saved');
    assert.equal(run.checks.library.prompt, keep, 'the Library editor shows the prompt saved from the bar');
    await page.evaluate(async BASE => {
        document.querySelector('#ri-qa-library [data-ri-cancel]')?.click();
        const { app } = await import(`${BASE}/src/ui/panel.js`);
        await app.setExpanded(false);
    }, BASE);
    await page.waitForTimeout(300);

    // 5. Restore the original puts the built-in text back, in the sheet and the store.
    await openSheet(page, 'options');
    await tap(page, '.ri-gsheet [data-ri-prompt-restore]');
    const restored = await prompt(page);
    run.checks.restored = { value: restored.value === original, note: restored.note, restore: restored.restore, store: await savedPrompt(page, NPC) };
    assert.equal(restored.value, original);
    assert.equal(restored.restore, false);
    assert.equal(run.checks.restored.store.prompt, original);
    assert.equal(run.checks.restored.store.status, 'Default');
    await shot('options-restored');

    // 6. An unsent edit stays as a draft after Close; Undo my edit puts the saved prompt back.
    await page.fill('.ri-gsheet .ri-gsheet-prompt-box', 'A draft I have not sent.');
    await closeSheet(page);
    await openSheet(page, 'options');
    const draft = await prompt(page);
    run.checks.draft = { value: draft.value, choices: draft.choices };
    assert.equal(draft.value, 'A draft I have not sent.');
    assert.equal(draft.choices, true);
    await tap(page, '.ri-gsheet [data-ri-prompt-undo]');
    run.checks.undoEdit = (await prompt(page)).value === original;
    assert.equal(run.checks.undoEdit, true);
    await closeSheet(page);

    // 7. A plain swipe: empty prompt with its note; a run-only direction rides the reply request and saves nothing.
    await openSheet(page, 'swipe');
    const swipe = await prompt(page);
    run.checks.swipeOpened = { value: swipe.value, note: swipe.note };
    assert.equal(swipe.value, '');
    assert.match(swipe.note, /plain swipe/);
    await shot('swipe-plain');
    run.checks.swipeLayout = await layout(page);
    assert.deepEqual(run.checks.swipeLayout.small, []);
    assert.deepEqual(run.checks.swipeLayout.covered, []);
    const direction = 'Let the rain on the shutters carry the scene.';
    await page.fill('.ri-gsheet .ri-gsheet-prompt-box', direction);
    start = rows().length;
    await tap(page, '.ri-gsheet [data-ri-generate]');
    await page.waitForTimeout(400);
    await page.waitForFunction(() => !document.querySelector('.ri-bar-status-button[data-tone="reply"]'), null, { timeout: 60000 });
    await page.waitForTimeout(800);
    sent = rows().slice(start);
    run.checks.swipe = { requests: sent.length, carriesDirection: sent.some(row => row.body.includes(direction)), saved: await savedPrompt(page, 'builtin:swipe:plain') };
    assert.equal(run.checks.swipe.carriesDirection, true, 'the swipe request carries the edited direction');
    assert.equal(run.checks.swipe.saved.text, '', 'the plain swipe stays plain');

    await page.evaluate(async ({ BASE, NPC }) => {
        const Q = await import(`${BASE}/src/quick-actions.js`);
        Q.restoreQuickAction(NPC);
        Q.restoreQuickAction('builtin:swipe:plain');
    }, { BASE, NPC });
    run.errors = errors;
    assert.deepEqual(errors, [], 'no page errors');
    await page.close();
}

(async () => {
    fs.mkdirSync(OUT, { recursive: true });
    const browser = await chromium.launch({ executablePath: CHROME, headless: true });
    try {
        await run(browser, 'w523', { width: 523, height: 1021 });
        await run(browser, 'w1006', { width: 1006, height: 909 });
    } finally {
        fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
        await browser.close();
    }
    console.log('B79 bar prompt pass complete');
})().catch(error => { console.error(error); fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ ...results, error: String(error.stack || error) }, null, 1)); process.exit(1); });
