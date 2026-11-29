// B66 part 2 browser suite: host error toasts, the reply marker, Fallback notices and the route log, on a real
// SillyTavern 1.19 host with the mock, at 360 x 780 with touch (RI_WIDTH changes the width).
//   1. Capture runs on a chain of four saved profiles; the mock refuses the first three (a bare 400 the schema ladder
//      sends twice more, a 503, a 429) and the fourth answers. TauriTavern's bridge is emulated: every failed generate
//      request raises its "Backend Error" event, and script.js's listener (registered first) counts the toasts. None
//      reaches it, then or four seconds later.
//   2. The reply carries the marker: the answering profile's short name, a 44 px tap area, inside 360 px; a tap lists the
//      attempts (route, outcome, reason, time) with each refused schema form as its own line; Escape returns focus.
//   3. Setup, Connections, Spend: Fallback notices set to Invisible take the marker and the bar note away; the route log
//      shows the last answer per job and the attempts newest first, and Failures only filters them. Fully visible adds
//      one RI pop-up per outage and still no host toast. Background jobs shows the last run of Capture.
//   4. Screenshots of the marker, its attempts, the setting and the log, dark and light, go to RI_EVIDENCE (or
//      docs/ux-overhaul/audit/evidence/build/B66).
// No real model.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib.js');

const B = L.BASE;
const W = Number(process.env.RI_WIDTH || 360);
const H = 780;
const MOCK = `http://127.0.0.1:${Number(process.env.RI_MOCK_PORT || 8124)}`;
const dir = process.env.RI_EVIDENCE || path.join(__dirname, '..', 'docs', 'ux-overhaul', 'audit', 'evidence', 'build', 'B66');
fs.mkdirSync(dir, { recursive: true });
const out = { width: W, checks: {} };

const MODE = {
    ollama: { models: ['b66-fail-a', 'b66-fail-b', 'b66-fail-c', 'b66-good-d'] },
    failModels: {
        'b66-fail-a': { status: 400, message: 'Bad Request' },
        'b66-fail-b': { status: 503, message: 'Service Unavailable' },
        'b66-fail-c': { status: 429, message: 'Too Many Requests' },
    },
};

// A light host theme: SillyTavern's own surfaces and text turned light (as t_job_activity_host.js does).
const LIGHT = `:root { --SmartThemeBodyColor: #1d1d1f !important; --SmartThemeEmColor: #3a3a3c !important; --SmartThemeQuoteColor: #9a4a00 !important;
  --SmartThemeBlurTintColor: rgba(246, 246, 243, 0.96) !important; --SmartThemeChatTintColor: rgba(250, 250, 247, 1) !important;
  --SmartThemeBorderColor: #b9b9b4 !important; --SmartThemeUnderlineColor: #4a7a4a !important; color-scheme: light; }
  body, #bg1, #bg_custom { background: #f4f4f0 !important; background-image: none !important; }
  #chat, #sheld, .mes { background-color: #fafaf7 !important; color: #1d1d1f !important; }
  #send_form, #form_sheld { background-color: #ececE8 !important; }`;

async function setTheme(page, theme) {
    await page.emulateMedia({ colorScheme: theme });
    await page.evaluate(({ theme, css }) => {
        document.querySelector('#ri-b66b-light')?.remove();
        if (theme === 'light') document.head.append(Object.assign(document.createElement('style'), { id: 'ri-b66b-light', textContent: css }));
    }, { theme, css: LIGHT });
    await page.waitForTimeout(150);
}

/** Four saved profiles on the mock, in memory only, and Capture's chain set to them in order. */
const setUp = page => page.evaluate(async ({ B, MOCK }) => {
    const cm = SillyTavern.getContext().extensionSettings.connectionManager;
    cm.profiles = cm.profiles.filter(p => !String(p.id).startsWith('ri-b66-'));
    for (const [id, name, model] of [['a', 'Relay A', 'b66-fail-a'], ['b', 'Relay B', 'b66-fail-b'], ['c', 'Relay C', 'b66-fail-c'], ['d', 'Relay D', 'b66-good-d']]) {
        cm.profiles.push({ id: `ri-b66-${id}`, name, mode: 'cc', api: 'custom', model, 'api-url': `${MOCK}/v1` });
    }
    const R = await import(`${B}/src/routing.js`);
    R.setJobChain('capture', ['a', 'b', 'c', 'd'].map(id => ({ route: 'override', profileId: `ri-b66-${id}` })));
    R.resetRouteHealth();
    // B67: capture set to use the next route, so Relay C's rate limit passes the job on while that model rests (by
    // default a background job waits out the rest and sends again).
    const Q = await import(`${B}/src/connection-queue.js`);
    Q.resetConnectionQueues();
    Q.setJobBusyChoice('capture', 'next');
    (await import(`${B}/src/route-log.js`)).resetRouteLog();
    (await import(`${B}/src/ui/connections-spend.js`)).resetSpendView();
}, { B, MOCK });

const level = (page, value) => page.evaluate(async ({ B, value }) => (await import(`${B}/src/ui/connections-spend.js`)).setNoticeLevel(value), { B, value });

async function clip(page, selector, name, pad = 12) {
    await page.evaluate(() => document.activeElement?.blur?.());
    const box = await page.locator(selector).first().boundingBox();
    const top = Math.max(0, box.y - pad);
    const file = path.join(dir, `${name}.png`);
    await page.screenshot({ path: file, clip: { x: 0, y: top, width: W, height: Math.min(H - top, box.height + pad * 2) } });
    return file;
}

const hostToasts = page => page.evaluate(() => globalThis.__hostToasts.slice());

async function openSpend(page) {
    await page.evaluate(async B => { const { app } = await import(`${B}/src/ui/panel.js`); if (await app.openPage('spend', { focusPage: true })) await app.setExpanded(true); }, B);
    await page.waitForSelector('#ri-notice-levels', { timeout: 15000 });
}

(async () => {
    L.sync(); L.mode(MODE); L.resetLog();
    const failedGenerates = [];
    const { browser, page, errors } = await L.open({ width: W, height: H, hasTouch: true, isMobile: true, setupPage: async p => {
        // TauriTavern's script.js toast listener, registered before any extension loads, as on her phone.
        await p.addInitScript(() => {
            globalThis.__hostToasts = [];
            addEventListener('tauritavern:backend-error', event => { globalThis.__hostToasts.push(event.detail?.message || ''); globalThis.toastr?.error?.(event.detail?.message || '', 'Backend Error'); });
        });
        // TauriTavern's bridge: a failed generate command raises the event, then the error reaches SillyTavern.
        await p.route('**/api/backends/chat-completions/generate', async route => {
            const response = await route.fetch();
            const text = await response.text();
            let json = null;
            try { json = JSON.parse(text); } catch { /* a stream */ }
            if (!response.ok() || json?.error) {
                const message = `Failed to generate chat completion: ${json?.error?.message || response.statusText() || 'error'}`;
                failedGenerates.push(message);
                await p.evaluate(message => dispatchEvent(new CustomEvent('tauritavern:backend-error', { detail: { message } })), message).catch(() => {});
            }
            await route.fulfill({ response, body: text });
        });
    } });
    const shots = [];
    try {
        await L.setupApi(page);
        await L.openChat(page);
        await page.waitForFunction(async B => (await import(`${B}/src/memory/import.js`)).memoryActive(), B, { timeout: 30000 });
        await page.waitForTimeout(1500);
        await setUp(page);
        await level(page, 'marker');
        await setTheme(page, 'dark');

        // 1. A reply, its capture on four routes, three of which fail: no host toast.
        L.resetLog();
        await L.send(page, 'We cross the ford at dusk and make camp under the willows.');
        await page.waitForSelector('#chat .last_mes .ri-route-mark', { timeout: 60000 });
        const caps = L.requests('all').filter(row => row.kind === 'capture');
        out.checks.captureRequests = caps.map(row => row.body?.model || row.model || '');
        assert.ok(failedGenerates.length >= 3, `the bridge raised a toast event for each failed request (${failedGenerates.length})`);
        assert.deepEqual(await hostToasts(page), [], 'no Backend Error toast reached the host listener');
        await page.waitForTimeout(4000);
        assert.deepEqual(await hostToasts(page), [], 'none was released later either');
        out.checks.failedGenerates = failedGenerates.slice();

        // 2. The marker.
        const mark = await page.evaluate(() => {
            const button = document.querySelector('#chat .last_mes .ri-route-mark');
            const face = button.querySelector('.ri-route-mark-face');
            const r = button.getBoundingClientRect(), f = face.getBoundingClientRect();
            const style = getComputedStyle(face);
            return { text: face.textContent.trim(), name: button.getAttribute('aria-label'), w: r.width, h: r.height, right: r.right, faceRight: f.right,
                font: parseFloat(style.fontSize), ink: style.color, bg: style.backgroundColor, scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                others: document.querySelectorAll('#chat .ri-route-mark').length };
        });
        out.checks.marker = mark;
        assert.equal(mark.text, 'Relay D', 'the marker names the answering route');
        assert.match(mark.name, /^Capture on this reply ran on Saved profile: Relay D after Saved profile: Relay A /);
        assert.ok(mark.w >= 44 && mark.h >= 44, `44 px tap area: ${mark.w} x ${mark.h}`);
        assert.ok(mark.right <= W && mark.faceRight <= W, 'inside the screen');
        assert.ok(mark.font >= 12, 'readable');
        assert.ok(mark.scroll <= 0, 'no sideways scroll');
        assert.equal(mark.others, 1, 'only the reply whose job fell back');
        await page.locator('#chat .last_mes').scrollIntoViewIfNeeded();
        shots.push(await clip(page, '#chat .last_mes', `marker-dark-${W}`));
        await setTheme(page, 'light');
        shots.push(await clip(page, '#chat .last_mes', `marker-light-${W}`));
        await setTheme(page, 'dark');

        await page.locator('#chat .last_mes .ri-route-mark').tap();
        await page.waitForSelector('.ri-route-pop', { timeout: 5000 });
        const pop = await page.evaluate(() => {
            const node = document.querySelector('.ri-route-pop');
            const r = node.getBoundingClientRect();
            return { title: node.querySelector('.ri-bar-pop-title').textContent, lines: [...node.querySelectorAll('.ri-route-pop-line')].map(li => ({ outcome: li.dataset.outcome, text: li.textContent })),
                left: r.left, right: r.right, top: r.top, bottom: r.bottom, focus: document.activeElement?.textContent };
        });
        out.checks.popover = pop;
        assert.match(pop.title, /^Routes for Reply \d+$/);
        const outcomes = pop.lines.map(line => line.outcome);
        assert.deepEqual(outcomes.slice(-1), ['completed']);
        assert.ok(outcomes.filter(o => o === 'schema').length >= 1, 'a refused schema form is its own line');
        assert.ok(pop.lines.some(line => /Relay A/.test(line.text) && /400 Bad Request/.test(line.text)));
        assert.ok(pop.lines.some(line => /Relay B/.test(line.text) && /did not answer|503/.test(line.text)));
        assert.ok(pop.lines.some(line => /Relay C/.test(line.text) && /rate limited/.test(line.text)));
        assert.ok(pop.left >= 0 && pop.right <= W && pop.top >= 0 && pop.bottom <= H, 'the attempts fit the screen');
        assert.equal(pop.focus, 'Close');
        shots.push(await page.screenshot({ path: path.join(dir, `marker-attempts-dark-${W}.png`) }).then(() => path.join(dir, `marker-attempts-dark-${W}.png`)));
        await setTheme(page, 'light');
        shots.push(await page.screenshot({ path: path.join(dir, `marker-attempts-light-${W}.png`) }).then(() => path.join(dir, `marker-attempts-light-${W}.png`)));
        await setTheme(page, 'dark');
        await page.keyboard.press('Escape');
        await page.waitForSelector('.ri-route-pop', { state: 'detached', timeout: 3000 });
        assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('ri-route-mark')), true, 'focus returns to the marker');
        const barNote = await page.evaluate(() => document.querySelector('.ri-bar-notice')?.getAttribute('aria-label') || '');
        out.checks.barNoteAtMarker = barNote;
        assert.match(barNote, /Relay/, 'Small marker: the bar note shows');

        // 3. The Spend page: the setting and the log.
        await openSpend(page);
        const options = await page.$$eval('#ri-notice-levels .ri-notice-row', rows => rows.map(r => ({ level: r.dataset.level, checked: r.querySelector('input').checked, h: r.getBoundingClientRect().height, text: r.textContent })));
        out.checks.options = options;
        assert.deepEqual(options.map(o => o.level), ['invisible', 'marker', 'full']);
        assert.deepEqual(options.map(o => o.checked), [false, true, false], 'Small marker is set');
        assert.ok(options.every(o => o.h >= 32), 'each row is a comfortable target');
        await page.locator('#ri-notice-levels').scrollIntoViewIfNeeded();
        shots.push(await clip(page, '#ri-notice-levels', `setting-dark-${W}`));
        await setTheme(page, 'light');
        shots.push(await clip(page, '#ri-notice-levels', `setting-light-${W}`));
        await setTheme(page, 'dark');

        const log = await page.evaluate(() => ({
            last: [...document.querySelectorAll('#ri-route-last .ri-log-last')].map(li => ({ job: li.dataset.job, text: li.textContent })),
            attempts: [...document.querySelectorAll('#ri-route-attempts .ri-log-attempt')].map(li => ({ outcome: li.dataset.outcome, job: li.dataset.job, text: li.textContent })),
            scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            downTint: (() => { const n = document.querySelector('.ri-spend-notice[data-tone="down"]'); return n ? getComputedStyle(n).backgroundColor : 'none'; })(),
        }));
        out.checks.log = log;
        const capture = log.last.find(item => item.job === 'capture');
        assert.ok(capture && /Saved profile: Relay D/.test(capture.text) && /today/.test(capture.text), 'Capture last answered on Relay D');
        assert.equal(log.attempts.find(a => a.job === 'capture')?.outcome, 'completed', 'newest first: the answer leads');
        assert.ok(log.scroll <= 0, 'the page does not scroll sideways');
        await page.locator('#ri-route-log-head').scrollIntoViewIfNeeded();
        await page.evaluate(() => document.querySelector('#ri-route-log-head').scrollIntoView({ block: 'start' }));
        await page.waitForTimeout(200);
        shots.push(await page.screenshot({ path: path.join(dir, `log-dark-${W}.png`) }).then(() => path.join(dir, `log-dark-${W}.png`)));
        await setTheme(page, 'light');
        shots.push(await page.screenshot({ path: path.join(dir, `log-light-${W}.png`) }).then(() => path.join(dir, `log-light-${W}.png`)));
        await setTheme(page, 'dark');
        await page.locator('#ri-route-log-filter').tap();
        await page.waitForSelector('#ri-route-log-filter[aria-pressed="true"]', { timeout: 5000 });
        const failures = await page.$$eval('#ri-route-attempts .ri-log-attempt', list => list.map(li => li.dataset.outcome));
        out.checks.failures = failures;
        assert.ok(failures.length >= 3 && !failures.includes('completed'), 'Failures only leaves out the answers');
        assert.equal(await page.evaluate(() => document.activeElement?.id), 'ri-route-log-filter', 'the filter keeps its focus');
        await page.evaluate(() => document.querySelector('#ri-route-log-head').scrollIntoView({ block: 'start' }));
        shots.push(await page.screenshot({ path: path.join(dir, `log-failures-dark-${W}.png`) }).then(() => path.join(dir, `log-failures-dark-${W}.png`)));

        // Invisible: the marker and the bar note go; the Spend page keeps the notes.
        await page.locator('#ri-notice-invisible').tap();
        await page.waitForFunction(() => !document.querySelector('#chat .ri-route-mark'), null, { timeout: 5000 });
        const invisible = await page.evaluate(() => ({ bar: document.querySelector('.ri-bar-notice')?.getAttribute('aria-label') || '', status: document.querySelector('#ri-spend-status')?.textContent,
            spendNotes: document.querySelectorAll('.ri-spend-notice[data-kind="fallback"]').length }));
        out.checks.invisible = invisible;
        assert.doesNotMatch(invisible.bar, /Relay/, 'Invisible: no route note in the bar');
        assert.equal(invisible.status, 'Fallback notices: Invisible.');
        assert.ok(invisible.spendNotes >= 1, 'the Spend page still lists the note');

        // Fully visible: one RI pop-up per outage, and still no host toast.
        await page.locator('#ri-notice-full').tap();
        await page.evaluate(async B => {
            (await import(`${B}/src/ui/connections-spend.js`)).resetSpendView();
            (await import(`${B}/src/routing.js`)).resetRouteHealth();
            document.querySelectorAll('#toast-container .toast').forEach(t => t.remove());
        }, B);
        const full = await page.evaluate(async B => {
            const R = await import(`${B}/src/routing.js`);
            const res = await R.runJob('capture', { user: 'B66 full visibility check.', system: 'Answer briefly.', tokens: 60, replies: [] });
            await new Promise(r => setTimeout(r, 600));
            return { ok: res.ok, warnings: [...document.querySelectorAll('#toast-container .toast-warning')].map(t => t.textContent) };
        }, B);
        out.checks.full = full;
        assert.equal(full.ok, true);
        assert.equal(full.warnings.length, 1, 'one RI pop-up for the outage');
        assert.match(full.warnings[0], /Saved profile: Relay A .*Jobs went to Saved profile: Relay D\./);
        await page.waitForTimeout(3500);
        assert.deepEqual(await hostToasts(page), [], 'no host toast at Fully visible either');
        assert.equal(await page.locator('#chat .last_mes .ri-route-mark').count(), 1, 'Fully visible shows the marker');

        // Background jobs: the last run of Capture.
        await page.evaluate(async B => { const { app } = await import(`${B}/src/ui/panel.js`); await app.openPage('background-jobs', { focusPage: true }); }, B);
        await page.waitForSelector('.ri-job-last[data-last-job="capture"]', { timeout: 15000 });
        const lastRun = await page.locator('.ri-job-last[data-last-job="capture"]').innerText();
        out.checks.lastRun = lastRun;
        assert.match(lastRun, /^Last answered \d\d:\d\d today on Saved profile: Relay D \(b66-good-d\)|^Last answered \d\d:\d\d today on Saved profile: Relay D/);
        await page.locator('.ri-job-last[data-last-job="capture"]').scrollIntoViewIfNeeded();
        shots.push(await clip(page, '.ri-job-last[data-last-job="capture"]', `jobs-last-run-dark-${W}`, 48));

        await level(page, 'marker');
        assert.deepEqual(errors.filter(e => !/favicon|net::ERR/.test(String(e))), [], 'no page errors');
        out.shots = shots;
        fs.writeFileSync(path.join(dir, `route-marker-${W}.json`), JSON.stringify(out, null, 2));
        console.log(`B66 route marker at ${W}: PASS`);
        console.log(shots.join('\n'));
    } finally {
        await page.evaluate(() => { const cm = SillyTavern.getContext().extensionSettings.connectionManager; cm.profiles = cm.profiles.filter(p => !String(p.id).startsWith('ri-b66-')); }).catch(() => {});
        await browser.close();
    }
})().catch(error => { console.error(error); fs.writeFileSync(path.join(dir, `route-marker-${W}.json`), JSON.stringify(out, null, 2)); process.exit(1); });
