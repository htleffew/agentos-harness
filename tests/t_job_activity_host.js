// B66 part 1 browser suite: the composer bar's route chip and background job activity, on a real SillyTavern 1.19 host
// with the mock, at 360 x 780 with touch (RI_WIDTH changes the width).
//   1. The route chip reads "Local" for the desktop, greyed when down, green when up, the warning tone on a paid
//      fallback; its label sits inside the chip with even padding and nothing clipped; the state is in its accessible name.
//   2. A real Close the chapter here through the mock shows the activity chip while it runs and a done mark after, with
//      the result note, Open to Story World, and the "Last chapter filed" line there. Nothing is added to the chat.
//   3. A failed job shows its reason and Retry; the activity chip sits beside a running bar request without taking its
//      slot; the row never scrolls sideways.
//   4. Screenshots of the bar in the dark host theme and a light host theme for each chip state go to RI_EVIDENCE (or
//      docs/ux-overhaul/audit/evidence/build/B66).
// No real model.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib.js');

const B = L.BASE;
const W = Number(process.env.RI_WIDTH || 360);
const dir = process.env.RI_EVIDENCE || path.join(__dirname, '..', 'docs', 'ux-overhaul', 'audit', 'evidence', 'build', 'B66');
fs.mkdirSync(dir, { recursive: true });
const delayFile = process.env.RI_MOCK_DIR ? path.join(process.env.RI_MOCK_DIR, 'delay.txt') : '';
const setDelay = ms => { if (delayFile) fs.writeFileSync(delayFile, String(ms)); };
const out = { width: W, checks: {} };

// A light host theme: SillyTavern's own surfaces and text turned light. The extension's bar keeps its near-black surface.
// SillyTavern writes its theme variables inline on <html>, so these need !important; its background image is hidden.
const LIGHT = `:root { --SmartThemeBodyColor: #1d1d1f !important; --SmartThemeEmColor: #3a3a3c !important; --SmartThemeQuoteColor: #9a4a00 !important;
  --SmartThemeBlurTintColor: rgba(246, 246, 243, 0.96) !important; --SmartThemeChatTintColor: rgba(250, 250, 247, 1) !important;
  --SmartThemeBorderColor: #b9b9b4 !important; --SmartThemeUnderlineColor: #4a7a4a !important; color-scheme: light; }
  body, #bg1, #bg_custom { background: #f4f4f0 !important; background-image: none !important; }
  #chat, #sheld, .mes { background-color: #fafaf7 !important; color: #1d1d1f !important; }
  #send_form, #form_sheld { background-color: #ececE8 !important; }`;

async function setTheme(page, theme) {
    await page.emulateMedia({ colorScheme: theme });
    await page.evaluate(({ theme, css }) => {
        document.querySelector('#ri-b66-light')?.remove();
        if (theme === 'light') document.head.append(Object.assign(document.createElement('style'), { id: 'ri-b66-light', textContent: css }));
    }, { theme, css: LIGHT });
    await page.waitForTimeout(150);
}

/** The bar's box and the 140 px above it, so a screenshot shows the bar against the host's chat. */
async function shot(page, name, above = 140) {
    // A chip left focused after a popover closes draws the focus ring; the screenshot shows its plain state colour.
    await page.evaluate(() => { if (!document.querySelector('.ri-bar-pop')) document.activeElement?.blur?.(); });
    const box = await page.locator('#ri_composer_bar').boundingBox();
    const top = Math.max(0, box.y - above);
    const file = path.join(dir, `${name}.png`);
    await page.screenshot({ path: file, clip: { x: 0, y: top, width: W, height: Math.min(780 - top, box.height + above + 60) } });
    return file;
}

/** Fit of a chip: its label is not clipped, it ends inside the bar, and its left and right padding match. */
const fit = (page, selector) => page.evaluate(selector => {
    const chip = document.querySelector(selector);
    if (!chip) return null;
    const label = chip.querySelector('.ri-bar-chip-label');
    const icon = chip.querySelector('i');
    const c = chip.getBoundingClientRect(), l = label.getBoundingClientRect(), i = icon.getBoundingClientRect();
    const row = document.querySelector('#ri_composer_bar_row');
    const style = getComputedStyle(chip);
    return { text: label.textContent, shown: getComputedStyle(label).textTransform, clipped: label.scrollWidth > label.clientWidth + 1,
        left: Math.round(i.left - c.left), right: Math.round(c.right - l.right), chipRight: c.right, rowRight: row.getBoundingClientRect().right,
        width: Math.round(c.width), tone: chip.dataset.tone || chip.dataset.state, name: chip.getAttribute('aria-label'),
        ink: style.color, border: style.borderTopColor, rowScroll: row.scrollWidth - row.clientWidth };
}, selector);

const spendUi = (page, fn, arg) => page.evaluate(async ({ B, fn, arg }) => {
    const V = await import(`${B}/src/ui/connections-spend.js`);
    const attempt = (route, outcome) => ({ route, outcome, reason: outcome === 'down' ? 'no answer to the 4 s probe' : '' });
    if (fn === 'reset') { V.resetSpendView(); V.recordChainResult({ ok: false, attempts: [] }); return; }
    if (fn === 'down') V.recordChainResult({ job: 'capture', ok: true, route: arg || 'nanogpt', attempts: [attempt('desktop', 'down'), attempt(arg || 'nanogpt', 'completed')] });
    if (fn === 'up') V.recordChainResult({ job: 'capture', ok: true, route: 'desktop', attempts: [attempt('desktop', 'completed')] });
}, { B, fn, arg });

const activity = (page, fn, arg) => page.evaluate(async ({ B, fn, arg }) => {
    const A = await import(`${B}/src/job-activity.js`);
    if (fn === 'reset') { A.resetJobActivity(); A.clearNotice(); globalThis.__b66 = null; return; }
    if (fn === 'start') { globalThis.__b66 = A.jobStarted({ job: arg }); return; }
    if (fn === 'done') { A.jobFinished(globalThis.__b66, { ok: true, text: arg, route: 'desktop' }); return; }
    if (fn === 'fail') { await A.trackJob('tidy', async () => { throw new Error(arg); }, { retry: () => { globalThis.__b66retry = (globalThis.__b66retry || 0) + 1; } }).catch(() => {}); return; }
}, { B, fn, arg });

(async () => {
    L.sync(); L.mode({}); L.resetLog(); setDelay(0);
    const { browser, page, errors } = await L.open({ width: W, height: 780, hasTouch: true, isMobile: true });
    const shots = [];
    try {
        await L.setupApi(page);
        await L.openChat(page);
        await page.waitForFunction(async B => (await import(`${B}/src/memory/import.js`)).memoryActive(), B, { timeout: 30000 });
        await page.waitForSelector('#ri_composer_bar_row', { timeout: 20000 });
        await page.waitForTimeout(1500);
        await spendUi(page, 'reset');
        await activity(page, 'reset');

        // 1. The route chip, in both host themes.
        for (const theme of ['dark', 'light']) {
            await setTheme(page, theme);
            await spendUi(page, 'reset');
            await spendUi(page, 'down');
            await page.waitForSelector('.ri-bar-notice[data-tone="down"]', { timeout: 5000 });
            const down = await fit(page, '.ri-bar-notice');
            out.checks[`down-${theme}`] = down;
            assert.equal(down.text, 'Local', 'the chip reads just Local');
            assert.equal(down.shown, 'uppercase');
            assert.equal(down.clipped, false, 'the label is not clipped');
            assert.ok(down.chipRight <= down.rowRight, 'the chip ends inside the bar');
            assert.ok(Math.abs(down.left - down.right) <= 3, `even padding: ${down.left} left, ${down.right} right`);
            assert.match(down.name, /^Local: desktop down since \d\d:\d\d, jobs on NanoGPT/, 'the state is in words in the accessible name');
            assert.equal(down.ink, 'rgb(154, 164, 181)', 'down is muted text, no alarm colour');
            shots.push(await shot(page, `chip-down-${theme}-${W}`));

            await page.locator('.ri-bar-notice').tap();
            await page.waitForSelector('.ri-bar-pop .ri-bar-notice-text', { timeout: 5000 });
            assert.match(await page.locator('.ri-bar-pop .ri-bar-notice-text').innerText(), /Local: desktop down since \d\d:\d\d, jobs on NanoGPT/, 'the popover says the state in words');
            if (theme === 'dark') shots.push(await shot(page, `chip-down-popover-${theme}-${W}`, 260));
            await page.keyboard.press('Escape');

            await spendUi(page, 'up');
            await page.waitForSelector('.ri-bar-notice[data-tone="up"]', { timeout: 5000 });
            const up = await fit(page, '.ri-bar-notice');
            out.checks[`up-${theme}`] = up;
            assert.equal(up.text, 'Local');
            assert.equal(up.clipped, false);
            assert.ok(Math.abs(up.left - up.right) <= 3, `even padding when up: ${up.left} and ${up.right}`);
            assert.match(up.name, /^Local: desktop up since \d\d:\d\d, jobs on the desktop again/);
            assert.equal(up.ink, 'rgb(63, 227, 155)', 'up is green');
            // The old "DESKTOP BACK" label was the one she saw clipped; the back note now reads Local.
            shots.push(await shot(page, `chip-back-${theme}-${W}`));

            await spendUi(page, 'reset');
            await spendUi(page, 'down', 'openrouter');
            await page.waitForSelector('.ri-bar-notice[data-tone="problem"]', { timeout: 5000 });
            const paid = await fit(page, '.ri-bar-notice');
            out.checks[`paid-${theme}`] = paid;
            assert.match(paid.name, /jobs on OpenRouter \(paid, within your US\$\d+\.\d\d monthly ceiling\)/);
            assert.equal(paid.clipped, false);
            shots.push(await shot(page, `chip-paid-${theme}-${W}`));
            await spendUi(page, 'reset');
        }
        await setTheme(page, 'dark');

        // 2. A real chapter close through the mock: the indicator while it runs, the done mark, the note and its page.
        await L.send(page, 'We cross the ford at dusk and make camp under the willows.');
        await page.waitForTimeout(2500);
        await L.send(page, 'At dawn I wake Vesk and we break camp before the riders come.');
        await page.waitForTimeout(3000);
        const before = await page.evaluate(() => SillyTavern.getContext().chat.length);
        setDelay(3500);
        L.resetLog();
        const closing = page.evaluate(async B => {
            try { return { title: await (await import(`${B}/src/chapters.js`)).closeChapterHere(-1) }; } catch (error) { return { error: error.message }; }
        }, B).catch(error => ({ error: String(error.message || error) }));
        await page.waitForSelector('.ri-bar-activity[data-state="running"]', { timeout: 15000 });
        const running = await fit(page, '.ri-bar-activity');
        out.checks.running = running;
        assert.equal(running.text, 'Chapter');
        assert.equal(running.clipped, false);
        assert.ok(running.chipRight <= running.rowRight && running.rowScroll <= 0, 'the activity chip fits the bar at this width');
        assert.match(running.name, /^Chapter close running in the background/);
        const pins = await page.locator('#ri_composer_bar_row .ri-bar-pin:not([hidden])').count();
        out.checks.pinsBesideActivity = pins;
        assert.ok(pins >= 1, 'pins stay beside the activity chip');
        shots.push(await shot(page, `activity-running-dark-${W}`));
        await page.locator('.ri-bar-activity').tap();
        await page.waitForSelector('.ri-bar-pop .ri-bar-job[data-state="running"]', { timeout: 5000 });
        shots.push(await shot(page, `activity-list-dark-${W}`, 260));
        await page.keyboard.press('Escape');
        await setTheme(page, 'light');
        shots.push(await shot(page, `activity-running-light-${W}`));
        await setTheme(page, 'dark');
        const closed = await closing;
        setDelay(0);
        out.checks.closed = closed;
        assert.ok(!closed.error, `the chapter closed: ${closed.error || ''}`);
        assert.ok(L.requests('all').some(row => row.kind === 'chapter'), 'the chapter request went to the mock');
        await page.waitForSelector('.ri-bar-activity[data-state="done"]', { timeout: 15000 });
        const done = await fit(page, '.ri-bar-activity');
        out.checks.done = done;
        assert.match(done.name, /^Chapter filed/);
        assert.equal(done.ink, 'rgb(63, 227, 155)', 'done is green');
        assert.equal(await page.evaluate(() => SillyTavern.getContext().chat.length), before, 'nothing is added to the chat');
        shots.push(await shot(page, `activity-done-dark-${W}`));
        await setTheme(page, 'light');
        shots.push(await shot(page, `activity-done-light-${W}`));
        await setTheme(page, 'dark');
        await page.locator('.ri-bar-activity').tap();
        await page.waitForSelector('.ri-bar-pop .ri-bar-notice-actions button', { timeout: 5000 });
        const buttons = await page.$$eval('.ri-bar-pop .ri-bar-notice-actions button', list => list.map(b => b.textContent.trim()));
        assert.deepEqual(buttons, ['Open', 'Dismiss']);
        shots.push(await shot(page, `activity-done-note-dark-${W}`, 320));
        await page.locator('.ri-bar-pop .ri-bar-notice-actions button', { hasText: 'Open' }).tap();
        await page.waitForSelector('[data-ri-last-run="chapter"]', { timeout: 15000 });
        const line = await page.locator('[data-ri-last-run="chapter"]').first().innerText();
        out.checks.lastRunLine = line;
        assert.match(line, /^Last chapter filed \d\d:\d\d today/);
        await page.locator('[data-ri-last-run="chapter"]').first().scrollIntoViewIfNeeded();
        await page.screenshot({ path: path.join(dir, `last-run-chapter-${W}.png`) });
        shots.push(path.join(dir, `last-run-chapter-${W}.png`));
        await page.waitForFunction(() => !document.querySelector('.ri-bar-activity'), null, { timeout: 5000 }).catch(() => {});
        assert.equal(await page.locator('.ri-bar-activity').count(), 0, 'once seen, the done mark clears');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(400);
        await page.evaluate(async B => { const { app } = await import(`${B}/src/ui/panel.js`); await app.setExpanded?.(false); }, B).catch(() => {});
        await page.waitForTimeout(400);

        // 3. A failure keeps its reason and Retry; a bar request keeps its slot beside a running job.
        await activity(page, 'fail', 'No route in the chain answered.');
        await page.waitForSelector('.ri-bar-activity[data-state="failed"]', { timeout: 5000 });
        const failed = await fit(page, '.ri-bar-activity');
        out.checks.failed = failed;
        assert.equal(failed.clipped, false);
        assert.match(failed.name, /^Tidy failed: No route in the chain answered\./);
        shots.push(await shot(page, `activity-failed-dark-${W}`));
        await setTheme(page, 'light');
        shots.push(await shot(page, `activity-failed-light-${W}`));
        await setTheme(page, 'dark');
        await page.locator('.ri-bar-activity').tap();
        await page.waitForSelector('.ri-bar-pop .ri-bar-notice-actions button', { timeout: 5000 });
        assert.deepEqual(await page.$$eval('.ri-bar-pop .ri-bar-notice-actions button', list => list.map(b => b.textContent.trim())), ['Retry', 'Open the page', 'Dismiss']);
        await page.locator('.ri-bar-pop .ri-bar-notice-actions button', { hasText: 'Retry' }).tap();
        assert.equal(await page.evaluate(() => globalThis.__b66retry), 1, 'Retry runs the job again');

        await activity(page, 'start', 'catchUp');
        await page.waitForTimeout(1300);
        await activity(page, 'start', 'catchUp');
        await page.evaluate(async B => (await import(`${B}/src/ui/composer-bar.js`)).setBarStatus({ state: 'running', title: 'NPC options', kind: 'options', startedAt: Date.now() }), B);
        await page.waitForSelector('.ri-bar-status .ri-bar-status-button[data-tone="call"]', { timeout: 5000 });
        const both = await page.evaluate(() => ({ stop: !!document.querySelector('.ri-bar-status .ri-bar-status-button[aria-label^="Stop"]'),
            activity: document.querySelector('.ri-bar-activity')?.dataset.state, compact: document.querySelector('.ri-bar-activity')?.dataset.compact || 'false',
            name: document.querySelector('.ri-bar-activity')?.getAttribute('aria-label'), scroll: document.querySelector('#ri_composer_bar_row').scrollWidth - document.querySelector('#ri_composer_bar_row').clientWidth }));
        out.checks.withBarRequest = both;
        assert.equal(both.stop, true, 'the tapped request keeps the status slot');
        assert.equal(both.activity, 'running', 'the job keeps its own chip');
        assert.ok(both.scroll <= 0, 'the row does not scroll sideways');
        shots.push(await shot(page, `activity-beside-request-dark-${W}`));
        await page.evaluate(async B => (await import(`${B}/src/ui/composer-bar.js`)).setBarStatus({ state: 'idle' }), B);
        await activity(page, 'reset');

        assert.deepEqual(errors.filter(e => !/favicon|net::ERR/.test(String(e))), [], 'no page errors');
        out.shots = shots;
        fs.writeFileSync(path.join(dir, `job-activity-${W}.json`), JSON.stringify(out, null, 2));
        console.log(`B66 job activity at ${W}: PASS`);
        console.log(shots.join('\n'));
    } finally {
        setDelay(0);
        await browser.close();
    }
})().catch(error => { console.error(error); fs.writeFileSync(path.join(dir, `job-activity-${W}.json`), JSON.stringify(out, null, 2)); process.exit(1); });
