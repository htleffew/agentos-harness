// B64 browser suite: any route for any background job, the desktop Test that checks the model, and the Tailscale
// diagnosis, on Setup, Connections, Background jobs at 360 x 780 with touch. Run with the host variables of tests/README.md.
//   1. Add a route of every kind to a job (a model route with its recommended model and the route's list, the Main API,
//      a saved profile) and a job run tries them in that order (requests recorded at the generate endpoint and the mock log).
//   2. Remove a route; the last route is refused with its line; Reset restores the recommended routes.
//   3. A follower's "Use its own routes" copies the followed chain and leaves the leader as it was.
//   4. A chain saved by an earlier version loads unchanged.
//   5. Desktop Test on the mock: model present and loaded; model missing, Download made once, Test again passes;
//      a tailnet address that stays silent (Tailscale line), one that refuses (server down), and the phone offline.
//   6. No host error toast on a failed Test: TauriTavern's error event is emulated and its toast listener never hears it.
//   7. The Tailscale line in the job's receipt, the fallback note in the bar, the route health line and the voice route.
//   8. 360 px: no sideways scroll, every control at least 44 px.
// No request leaves this machine: 100.64.0.9 (not her desktop) is answered or held by the page's own route handlers.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib.js');

const dir = process.env.RI_EVIDENCE || path.join(__dirname, '..', 'docs', 'ux-overhaul', 'audit', 'evidence', 'build', 'B64');
fs.mkdirSync(dir, { recursive: true });
const width = Number(process.env.RI_WIDTH || 360), height = Number(process.env.RI_HEIGHT || 780);
const B = L.BASE;
const mockUrl = `http://127.0.0.1:${Number(process.env.RI_MOCK_PORT || 8124)}/v1`;
const TAILNET = 'http://100.64.0.9:11434/v1';
const TAILSCALE = 'The desktop did not answer. Tailscale may be off on this phone, or the desktop may be asleep. Open Tailscale on the phone and check both are connected.';
const HOST_ERROR = 'Failed to get chat completions status: The request timed out before the target service responded.';

const shot = (page, name) => page.screenshot({ path: path.join(dir, `${name}-${width}.png`), fullPage: false });
const chainOf = (page, job) => page.evaluate(async ({ B, job }) => { const R = await import(`${B}/src/routing.js`); return R.chainFor(job); }, { B, job });
const card = (page, job) => page.locator(`#ri-job-list [data-job="${job}"]`);
const pulls = () => L.requests('all').filter(row => row.kind === 'pull');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function openJobs(page) {
    await L.openPanel(page, 'background-jobs', {});
    await page.waitForSelector('#ri-job-list .ri-job', { timeout: 10000 });
    await page.waitForTimeout(400);
}
async function resultOf(page, job, index, pattern, timeout = 15000) {
    await page.waitForFunction(({ job, index, source }) => new RegExp(source).test(document.querySelector(`#ri-job-list [data-job="${job}"] [data-index="${index}"] .ri-job-result`)?.textContent || ''),
        { job, index, source: pattern.source }, { timeout });
    return card(page, job).locator(`[data-index="${index}"] .ri-job-result`).innerText();
}
async function setDesktopUrl(page, url) {
    await page.evaluate(async ({ B, url }) => {
        const c = SillyTavern.getContext();
        c.extensionSettings.connectionManager.profiles.find(p => p.id === 'p-desk')['api-url'] = url;
        (await import(`${B}/src/routing.js`)).resetRouteHealth();
    }, { B, url });
}

(async () => {
    L.sync();
    L.resetLog();
    L.mode({});
    const generated = [];
    let passFrom = Infinity;
    // How the next status request for the tailnet address is answered: 'hang' (no answer; TauriTavern's own timeout
    // error event arrives later), 'refused', or 'ok'.
    let tailnet = 'hang';
    const tailnetCalls = [];
    let voice = 'silent';
    const { browser, page, errors } = await L.open({ width, height, hasTouch: true, isMobile: true, setupPage: async p => {
        // TauriTavern's script.js toast listener, registered before any extension loads, as on her phone.
        await p.addInitScript(() => {
            globalThis.__hostToasts = [];
            addEventListener('tauritavern:backend-error', event => { globalThis.__hostToasts.push(event.detail?.message || ''); globalThis.toastr?.error?.(event.detail?.message || '', 'Backend Error'); });
        });
        await p.route('**/api/backends/chat-completions/status', async route => {
            const body = JSON.parse(route.request().postData() || '{}');
            if (body.chat_completion_source === 'custom' && String(body.custom_url).includes('100.64.0.9')) {
                tailnetCalls.push(body);
                const emit = () => p.evaluate(message => dispatchEvent(new CustomEvent('tauritavern:backend-error', { detail: { message } })), HOST_ERROR).catch(() => {});
                if (tailnet === 'refused') {
                    await emit();
                    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ error: true, message: 'connect ECONNREFUSED 100.64.0.9:11434', data: { data: [] } }) });
                    return;
                }
                if (tailnet === 'ok') { await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [{ id: 'gemma4:12b' }] }) }); return; }
                // Silent: RI gives up at 4 s; TauriTavern's own command times out later and raises its toast event.
                await wait(5500);
                await emit();
                await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ error: true, message: HOST_ERROR, data: { data: [] } }) }).catch(() => {});
                return;
            }
            // Cloud sources list a fixed set here, so no key is read and nothing is asked of a provider.
            if (body.chat_completion_source !== 'custom') {
                const lists = { openrouter: ['inclusionai/ling-3.2-flash:free', 'z-ai/glm-5.3-flash:free', 'deepseek/deepseek-v4.1-flash'], nanogpt: ['z-ai/glm-5.3'], makersuite: ['gemma-4-31b-it'] };
                await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: (lists[body.chat_completion_source] || []).map(id => ({ id })) }) });
                return;
            }
            await route.continue();
        });
        // Every generation request: recorded in order, refused with a 503 until the step meant to answer, which reaches the mock.
        await p.route('**/api/backends/chat-completions/generate', async route => {
            const body = JSON.parse(route.request().postData() || '{}');
            generated.push({ source: body.chat_completion_source, model: body.model || '', url: body.custom_url || '' });
            if (generated.length >= passFrom) { await route.continue(); return; }
            await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { message: 'Fixture provider unavailable' } }) });
        });
        // The voice route on the tailnet address: held with no answer, or refused with a 502, never sent.
        await p.route('http://100.64.0.9:8125/**', route => (voice === 'refused' ? route.fulfill({ status: 502, headers: { 'Access-Control-Allow-Origin': '*' }, body: 'bad gateway' }) : route.abort('timedout')));
        await p.route('**/proxy/http://100.64.0.9:8125/**', route => route.abort('failed'));
    } });
    try {
        await L.setupApi(page);
        // Saved connections the routes find: a desktop and a spare server on the mock, and one profile per cloud source.
        const setProfiles = () => page.evaluate(({ mockUrl }) => {
            const c = SillyTavern.getContext();
            const cm = c.extensionSettings.connectionManager ||= { profiles: [] };
            cm.profiles = [
                { id: 'p-desk', name: 'Desktop', api: 'custom', model: 'gemma4:12b', 'api-url': mockUrl, preset: '' },
                { id: 'p-nano', name: 'NanoGPT', api: 'nanogpt', model: 'deepseek/deepseek-v4.1-flash', preset: '' },
                { id: 'p-or', name: 'OpenRouter', api: 'openrouter', model: 'deepseek/deepseek-v4.1-flash', preset: '' },
                { id: 'p-goo', name: 'Google', api: 'makersuite', model: 'gemma-4-31b-it', preset: '' },
                { id: 'p-alt', name: 'Spare server', api: 'custom', model: 'alt-model', 'api-url': mockUrl, preset: '' },
            ];
        }, { mockUrl });
        await setProfiles();
        await page.evaluate(async B => {
            const R = await import(`${B}/src/routing.js`);
            R.resetRouteHealth();
            for (const job of Object.keys(R.JOBS)) R.setJobChain(job, null);
        }, B);
        await openJobs(page);

        // ---- 1. Add every kind of route to Tidy and see a run try them in order ----
        const tidy = card(page, 'tidy');
        const offered = await tidy.locator('.ri-job-add-route option').allInnerTexts();
        assert.deepEqual(offered.slice(1), ['OpenRouter free model', 'Google AI Studio free tier', 'Main API', 'Saved profile: Desktop', 'Saved profile: NanoGPT',
            'Saved profile: OpenRouter', 'Saved profile: Google', 'Saved profile: Spare server'], 'routes already in the chain are not offered, the phone is not offered to Tidy');
        const judgmentOffers = await card(page, 'judgment').locator('.ri-job-add-route option').allInnerTexts();
        assert.ok(!judgmentOffers.includes('On-phone model'), 'the judgment call already has the on-phone model, so it is not offered twice');
        assert.ok(judgmentOffers.includes('NanoGPT plan') && judgmentOffers.includes('Main API'), 'any route can be added to the judgment call');
        // A model route: the recommended model filled in, the route's own list offered.
        await tidy.locator('.ri-job-add-route').selectOption({ label: 'OpenRouter free model' });
        await page.waitForFunction(() => document.querySelectorAll('#ri-job-models-tidy option').length === 3, null, { timeout: 8000 });
        assert.equal(await tidy.locator('.ri-job-add-model').inputValue(), 'inclusionai/ling-3.2-flash:free', 'the recommended model is filled in');
        assert.match(await tidy.locator('.ri-job-add-note').innerText(), /3 models listed by this route/);
        await shot(page, 'add-model');
        await tidy.locator('.ri-job-add-model').fill('z-ai/glm-5.3-flash:free');
        await tidy.locator('.ri-job-add-go').tap();
        await page.waitForTimeout(300);
        assert.match(await tidy.locator('.ri-job-msg').innerText(), /Added OpenRouter free model as route 4/);
        for (const label of ['Google AI Studio free tier', 'Main API', 'Saved profile: Spare server']) {
            await card(page, 'tidy').locator('.ri-job-add-route').selectOption({ label });
            await page.waitForTimeout(200);
            await card(page, 'tidy').locator('.ri-job-add-go').tap();
            await page.waitForTimeout(300);
        }
        const added = await chainOf(page, 'tidy');
        assert.deepEqual(added.map(e => e.profileId ? `profile:${e.profileId}` : e.route), ['desktop', 'nanogpt', 'openrouter', 'openrouterFree', 'googleFree', 'main', 'profile:p-alt']);
        assert.equal(added[3].model, 'z-ai/glm-5.3-flash:free', 'the model she chose');
        assert.equal(added[4].model, 'gemma-4-31b-it', 'the recommended free Gemma');
        assert.ok(!('model' in added[6]), 'a saved profile uses its own model');
        assert.match(await card(page, 'tidy').locator('.ri-job-warn').first().innerText(), /A paid route comes before a free one/, 'the paid-before-free warning stays');
        await card(page, 'tidy').scrollIntoViewIfNeeded();
        await shot(page, 'added');
        // A run tries each route in order; every step before the saved profile fails, the profile answers from the mock.
        passFrom = 7;
        generated.length = 0;
        const mockBefore = L.requests('all').length;
        const run = await page.evaluate(async B => {
            const R = await import(`${B}/src/routing.js`);
            R.resetRouteHealth();
            const r = await R.runJob('tidy', { user: 'Tidy these records.', tokens: 40 });
            return { ok: r.ok, route: r.route, attempts: r.attempts.map(a => `${a.route}:${a.outcome}`) };
        }, B);
        passFrom = Infinity;
        assert.equal(run.ok, true, JSON.stringify(run));
        assert.deepEqual(generated.map(g => `${g.source}:${g.model}`).slice(0, 5), ['custom:gemma4:12b', 'nanogpt:deepseek/deepseek-v4-pro-0813', 'openrouter:deepseek/deepseek-v4-pro',
            'openrouter:z-ai/glm-5.3-flash:free', 'makersuite:gemma-4-31b-it'], `the routes are tried in order: ${JSON.stringify(generated)}`);
        assert.equal(generated.length, 7, `seven requests, the Main API sixth and the saved profile last: ${JSON.stringify(generated)}`);
        assert.equal(generated[6].model, 'alt-model', 'the saved profile sends its own model');
        assert.deepEqual(run.attempts.slice(-1), ['override:completed'], 'the saved profile answered');
        const mockRows = L.requests('all').slice(mockBefore);
        assert.equal(mockRows.length, 1, 'one request reached the mock');
        assert.match(mockRows[0].body, /alt-model/, 'and it is the saved profile\'s');

        // ---- 2. Remove, the last route refused, Reset ----
        await page.evaluate(async B => { const R = await import(`${B}/src/routing.js`); R.resetRouteHealth(); }, B);
        await openJobs(page);
        await card(page, 'tidy').locator('[data-index="5"] .ri-job-remove').tap();
        await page.waitForTimeout(300);
        assert.deepEqual((await chainOf(page, 'tidy')).map(e => e.profileId ? `profile:${e.profileId}` : e.route), ['desktop', 'nanogpt', 'openrouter', 'openrouterFree', 'googleFree', 'profile:p-alt'], 'Remove takes the Main API out');
        assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('ri-job-remove')), true, 'focus stays on the list');
        await card(page, 'tidy').locator('.ri-job-reset').tap();
        await page.waitForTimeout(300);
        const recommended = await page.evaluate(async B => (await import(`${B}/src/routing.js`)).RECOMMENDED_CHAINS.tidy, B);
        assert.deepEqual(await chainOf(page, 'tidy'), recommended, 'Reset restores the recommended routes');
        for (let left = 3; left > 1; left--) {
            await card(page, 'tidy').locator('[data-index="0"] .ri-job-remove').tap();
            await page.waitForTimeout(250);
        }
        assert.equal((await chainOf(page, 'tidy')).length, 1);
        assert.match(await card(page, 'tidy').locator('.ri-job-allpaid').innerText(), /Every route here is paid; jobs wait at the ceiling/, 'only OpenRouter (paid) is left');
        await card(page, 'tidy').locator('[data-index="0"] .ri-job-remove').tap();
        await page.waitForTimeout(250);
        assert.equal(await card(page, 'tidy').locator('.ri-job-msg').innerText(), 'This job needs one route. Add another before you remove this one.');
        assert.equal((await chainOf(page, 'tidy')).length, 1, 'the last route stays');
        await card(page, 'tidy').scrollIntoViewIfNeeded();
        await shot(page, 'last-route');
        await card(page, 'tidy').locator('.ri-job-reset').tap();
        await page.waitForTimeout(300);

        // ---- 3. A follower uses its own routes ----
        const capture = await chainOf(page, 'capture');
        const choices = card(page, 'choices');
        assert.equal(await choices.locator('.ri-job-add').count(), 0, 'a follower has no Add while it follows');
        assert.equal(await choices.locator('.ri-job-remove').count(), 0, 'and no Remove');
        await choices.locator('.ri-job-own').tap();
        await page.waitForTimeout(300);
        assert.deepEqual(await chainOf(page, 'choices'), capture, 'it starts from a copy of Capture\'s routes');
        assert.match(await card(page, 'choices').locator('.ri-help').first().innerText(), /Its own routes\. Reset follows Capture again/);
        await card(page, 'choices').locator('.ri-job-add-route').selectOption({ label: 'Google AI Studio free tier' });
        await page.waitForTimeout(200);
        await card(page, 'choices').locator('.ri-job-add-go').tap();
        await page.waitForTimeout(300);
        assert.equal((await chainOf(page, 'choices')).length, capture.length + 1);
        assert.deepEqual(await chainOf(page, 'capture'), capture, 'Capture keeps its own routes');
        assert.deepEqual(await chainOf(page, 'statSheets'), capture, 'and Stat sheets still follows Capture');
        await card(page, 'choices').scrollIntoViewIfNeeded();
        await shot(page, 'own-routes');
        await card(page, 'choices').locator('.ri-job-reset').tap();
        await page.waitForTimeout(300);
        assert.deepEqual(await chainOf(page, 'choices'), capture, 'Reset follows Capture again');

        // ---- 4. A chain saved by an earlier version ----
        const old = [{ route: 'nanogpt', model: 'deepseek/deepseek-v4.1-flash', effort: 'none' }, { route: 'desktop', model: 'gemma4:12b', timeoutMs: 8000 },
            { route: 'openrouterFree', model: 'inclusionai/ling-3.2-flash:free' }, { route: 'openrouter', model: 'deepseek/deepseek-v4.1-flash', price: { in: 0.0498, out: 0.1992 } }, { route: 'main' }];
        await page.evaluate(async ({ B, old }) => {
            const S = await import(`${B}/src/store.js`);
            const st = S.settings();
            st.routing = { version: 1, routes: {}, chains: { capture: old } };
            S.saveSettings();
        }, { B, old });
        await page.waitForTimeout(2500);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => globalThis.SillyTavern?.getContext && !document.getElementById('preloader'), null, { timeout: 90000 });
        await page.waitForTimeout(1500);
        await setProfiles();
        assert.deepEqual(await chainOf(page, 'capture'), old, 'the saved chain loads as it was');
        assert.deepEqual(await chainOf(page, 'choices'), old, 'and its followers follow it');
        await openJobs(page);
        assert.deepEqual(await card(page, 'capture').locator('.ri-job-route').evaluateAll(rows => rows.map(r => r.dataset.route)), old.map(e => e.route));
        assert.match(await card(page, 'capture').locator('.ri-help').first().innerText(), /Your order/);
        await card(page, 'capture').locator('.ri-job-reset').tap();
        await page.waitForTimeout(300);

        // ---- 5. Desktop Test on the mock ----
        const desktopTest = () => card(page, 'capture').locator('[data-index="0"] .ri-job-test');
        L.mode({ ollama: { models: ['gemma4:12b', 'qwen3:8b'], loaded: ['gemma4:12b'] } });
        await desktopTest().tap();
        let line = await resultOf(page, 'capture', 0, /Healthy/);
        assert.match(line, /^Answered in \d+(\.\d)? (ms|s)\. Healthy: gemma4:12b is on the desktop, loaded now\.$/, line);
        L.mode({ ollama: { models: ['qwen3:8b'], loaded: [], pullMs: 1500 } });
        await desktopTest().tap();
        line = await resultOf(page, 'capture', 0, /not on it/);
        assert.match(line, /The desktop answered in .*, but gemma4:12b is not on it\./);
        const downloadButton = card(page, 'capture').locator('[data-index="0"] .ri-job-download');
        assert.equal(await downloadButton.innerText(), 'Download gemma4:12b');
        await card(page, 'capture').locator('[data-index="0"]').scrollIntoViewIfNeeded();
        await shot(page, 'model-missing');
        const pullsBefore = pulls().length;
        await downloadButton.tap();
        await page.waitForSelector('#ri-job-list [data-job="capture"] [data-index="0"] [data-downloading="true"]', { timeout: 3000 });
        assert.match(await card(page, 'capture').locator('[data-index="0"] .ri-job-result').innerText(), /Downloading gemma4:12b on the desktop/);
        await shot(page, 'downloading');
        line = await resultOf(page, 'capture', 0, /Downloaded gemma4:12b/, 20000);
        assert.match(line, /Downloaded gemma4:12b\. Tested again: Answered in .*\. Healthy: gemma4:12b is on the desktop, not loaded now/, line);
        assert.equal(pulls().length - pullsBefore, 1, 'one download request');
        assert.equal(pulls().at(-1).model, 'gemma4:12b');
        assert.equal(await card(page, 'capture').locator('[data-index="0"] .ri-job-download').count(), 0, 'no Download once it is there');
        await shot(page, 'downloaded');

        // A tailnet address that stays silent: RI's own line, and the host's toast held.
        await setDesktopUrl(page, TAILNET);
        await page.evaluate(() => { globalThis.__hostToasts.length = 0; });
        tailnet = 'hang';
        await desktopTest().tap();
        line = await resultOf(page, 'capture', 0, /Tailscale/, 10000);
        assert.equal(line, `No answer in ${line.match(/No answer in ([\d.]+ s)/)[1]}. ${TAILSCALE}`);
        await shot(page, 'tailnet-silent');
        await page.waitForTimeout(2500);
        assert.deepEqual(await page.evaluate(() => globalThis.__hostToasts), [], 'the host\'s error event never reaches its toast listener');
        assert.equal(await page.locator('#toast-container .toast-error').count(), 0, 'no red toast');
        // Her own status check, with no RI probe waiting, still toasts.
        await page.evaluate(message => dispatchEvent(new CustomEvent('tauritavern:backend-error', { detail: { message } })), HOST_ERROR);
        assert.equal((await page.evaluate(() => globalThis.__hostToasts)).length, 1, 'a host error RI did not cause still shows');
        await page.evaluate(() => { globalThis.__hostToasts.length = 0; globalThis.toastr?.clear?.(); });
        // Refused: the desktop answered and its server is down.
        tailnet = 'refused';
        await desktopTest().tap();
        line = await resultOf(page, 'capture', 0, /server is down/, 10000);
        assert.equal(line, 'The desktop answered, but its model server is down. Start it on the desktop, then try again.');
        await page.waitForTimeout(500);
        assert.deepEqual(await page.evaluate(() => globalThis.__hostToasts), [], 'no toast for the refused probe either');
        // The phone offline.
        await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }));
        tailnet = 'hang';
        await desktopTest().tap();
        line = await resultOf(page, 'capture', 0, /offline/, 10000);
        assert.match(line, /This phone is offline\. Connect to Wi-Fi or mobile data, then try again\.$/);
        await page.evaluate(() => { delete navigator.onLine; });
        await page.waitForTimeout(2500);
        assert.equal(tailnetCalls.length, 3, 'each Test is one status request');

        // ---- 7. The receipt, the fallback note in the bar, the route health line, the voice route ----
        await page.evaluate(async B => {
            const S = await import(`${B}/src/store.js`);
            S.settings().spendView = {};
            (await import(`${B}/src/routing.js`)).resetRouteHealth();
        }, B);
        tailnet = 'hang';
        passFrom = 0;
        const fell = await page.evaluate(async B => {
            const R = await import(`${B}/src/routing.js`);
            const r = await R.runChain([{ route: 'desktop', model: 'gemma4:12b' }, { route: 'override', profileId: 'p-alt' }], { job: 'capture', user: 'x', tokens: 20 });
            return { ok: r.ok, route: r.route, receipt: r.attempts[0].receipt };
        }, B);
        passFrom = Infinity;
        assert.equal(fell.ok, true);
        assert.ok(fell.receipt.endsWith(TAILSCALE), `the job's receipt says why: ${fell.receipt}`);
        await page.waitForTimeout(500);
        const bar = await page.evaluate(async B => { const V = await import(`${B}/src/ui/connections-spend.js`); return V.activeNotes().map(V.noteText); }, B);
        // B66: the note reads the Local chip's words and names the saved profile that took the job.
        assert.match(bar[0], /^Local: desktop down since \d\d:\d\d, jobs on Saved profile: /);
        assert.ok(bar[0].endsWith(`. ${TAILSCALE}`), `the fallback note in the bar says why: ${bar[0]}`);
        // The page draws route health when it opens: leave it and come back.
        await L.openPanel(page, 'spend', {});
        await openJobs(page);
        assert.equal(await card(page, 'capture').locator('[data-index="0"] .ri-job-diag').innerText(), TAILSCALE, 'the route health line on this page');
        await card(page, 'capture').scrollIntoViewIfNeeded();
        await shot(page, 'health-line');
        await page.waitForTimeout(2500);
        const voiceProbe = () => page.evaluate(async B => {
            const S = await import(`${B}/src/store.js`);
            S.settings().voice = { ...(S.settings().voice || {}), url: 'http://100.64.0.9:8125' };
            const V = await import(`${B}/src/voice/client.js`);
            V.forgetReach();
            const result = await V.probe({ ms: 800 });
            S.settings().voice.url = '';
            return result.reason;
        }, B);
        voice = 'silent';
        assert.equal(await voiceProbe(), `The desktop voice is unavailable. ${TAILSCALE}`);
        voice = 'refused';
        assert.equal(await voiceProbe(), 'The desktop voice is unavailable. The desktop answered, but its voice server is down. Start it on the desktop, then try again.');

        // ---- 8. 360 px ----
        await setDesktopUrl(page, mockUrl);
        await openJobs(page);
        await card(page, 'capture').locator('.ri-job-add-route').selectOption({ label: 'Google AI Studio free tier' });
        await page.waitForTimeout(600);
        const o = await page.evaluate(() => { const p = document.querySelector('#ri_panel_page') || document.body; return { page: p.scrollWidth - p.clientWidth, doc: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
        assert.ok(o.page <= 0 && o.doc <= 0, `no sideways scroll ${JSON.stringify(o)}`);
        const wide = await page.evaluate(() => [...document.querySelectorAll('#ri-background-jobs *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length);
        assert.equal(wide, 0, 'nothing runs past the screen');
        const small = await page.evaluate(() => [...document.querySelectorAll('#ri-job-list button, #ri-job-list select, #ri-job-list input')]
            .filter(b => { const r = b.getBoundingClientRect(); return r.width && (r.height < 43 || r.width < 43); }).map(b => b.className));
        assert.deepEqual(small, [], 'every control is at least 44 px');
        await card(page, 'capture').locator('.ri-job-add').scrollIntoViewIfNeeded();
        await shot(page, 'add-open');
        // The host's own lines for the refused fixture requests and for the test profiles saved with no completion preset.
        assert.deepEqual(errors.filter(e => !/Fixture provider unavailable|503|status of 50[23]|chat-completions\/generate|Preset {2}not found/.test(e)), [], 'no page errors');
        console.log('PASS t_route_edit_ui');
    } finally { L.mode({}); await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
