// B55 browser suite: Setup, Connections, Background jobs at 390 x 780 with touch.
//   1. Every job in JOBS is listed with its chain; a job that shares a chain says which job it follows.
//   2. Up and Down reorder a chain and Reset restores the recommended one; chainFor(job) changes and persists across a reload.
//   3. Test on a route makes exactly one request and shows the time and health: a status request on the desktop, and on
//      a plan route (B66) one completion of one output token, answered here by the page so nothing leaves the host.
//   4. No sideways scroll; a screenshot per state in RI_EVIDENCE.
// Run with the host variables of tests/README.md.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib.js');

const dir = process.env.RI_EVIDENCE || path.join(__dirname, '..', 'docs', 'ux-overhaul', 'audit', 'evidence', 'build', 'B55');
fs.mkdirSync(dir, { recursive: true });
const width = Number(process.env.RI_WIDTH || 390), height = Number(process.env.RI_HEIGHT || 780);
const B = L.BASE;
const mockUrl = `http://127.0.0.1:${Number(process.env.RI_MOCK_PORT || 8124)}/v1`;

const shot = (page, name) => page.screenshot({ path: path.join(dir, `${name}-${width}.png`), fullPage: false });
const chainOf = (page, job) => page.evaluate(async ({ B, job }) => { const R = await import(`${B}/src/routing.js`); return R.chainFor(job).map(e => e.route); }, { B, job });
const overflow = page => page.evaluate(() => { const p = document.querySelector('#ri_panel_page') || document.body; return { page: p.scrollWidth - p.clientWidth, doc: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });

(async () => {
    L.sync();
    const probes = [];
    // B66: Test on a plan route sends one completion of one token. The page answers it, so no request reaches NanoGPT.
    const completions = [];
    let planAnswer = { status: 200, body: { choices: [{ index: 0, message: { role: 'assistant', content: 'O' }, finish_reason: 'length' }] } };
    const { browser, page, errors } = await L.open({ width, height, hasTouch: true, isMobile: true, setupPage: async p => {
        await p.route('**/api/backends/chat-completions/generate', route => {
            completions.push(JSON.parse(route.request().postData() || '{}'));
            route.fulfill({ status: planAnswer.status, contentType: 'application/json', body: JSON.stringify(planAnswer.body) });
        });
        await p.route('**/api/backends/chat-completions/status', route => {
            probes.push(JSON.parse(route.request().postData() || '{}'));
            // B64: the desktop's Test also looks for the job's model in this list.
            route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [{ id: 'gemma4:12b' }] }) });
        });
    } });
    try {
        await L.setupApi(page);
        // Saved connections the routes find: a desktop on a local address, and a NanoGPT plan profile.
        await page.evaluate(async ({ B, mockUrl }) => {
            const c = SillyTavern.getContext();
            const cm = c.extensionSettings.connectionManager ||= { profiles: [] };
            cm.profiles = [
                { id: 'p-desktop', name: 'Desktop', api: 'custom', model: 'gemma4:12b', 'api-url': mockUrl, preset: '' },
                { id: 'p-nano', name: 'NanoGPT', api: 'nanogpt', model: 'deepseek/deepseek-v4.1-flash', preset: '' },
            ];
            const R = await import(`${B}/src/routing.js`);
            R.resetRouteHealth();
            for (const job of Object.keys(R.JOBS)) R.setJobChain(job, null);
        }, { B, mockUrl });
        await L.openPanel(page, 'background-jobs', {});
        await page.waitForSelector('#ri-job-list .ri-job', { timeout: 10000 });
        await page.waitForTimeout(600);

        // 1. Every job, with its chain; shared chains name the job they follow.
        const jobs = await page.evaluate(async B => { const R = await import(`${B}/src/routing.js`); return Object.entries(R.JOBS).map(([id, j]) => ({ id, label: j.label, chain: j.chain || '' })); }, B);
        for (const job of jobs) {
            const card = page.locator(`#ri-job-list [data-job="${job.id}"]`);
            assert.equal(await card.count(), 1, `${job.id} is listed`);
            assert.ok(await card.locator('.ri-job-route').count() > 0, `${job.id} shows its chain`);
            if (job.chain) assert.match(await card.locator('.ri-job-follows').innerText(), new RegExp(`Follows ${jobs.find(j => j.id === job.chain).label}`), `${job.id} says which job it follows`);
        }
        await page.locator('#ri-job-list [data-job="capture"]').scrollIntoViewIfNeeded();
        await shot(page, 'jobs');

        // 2. Reorder and Reset.
        const before = await chainOf(page, 'capture');
        const card = page.locator('#ri-job-list [data-job="capture"]');
        assert.equal(await card.locator('.ri-job-reset').count(), 0, 'no Reset while the chain is the recommended one');
        await card.locator('[data-index="1"] [data-move="up"]').tap();
        await page.waitForTimeout(300);
        const moved = await chainOf(page, 'capture');
        assert.deepEqual(moved.slice(0, 2), [before[1], before[0]], 'Up swaps the route with the one above');
        // A job that follows capture shows the new order.
        assert.deepEqual((await chainOf(page, 'choices')), moved, 'a job that follows Capture shows its new order');
        await card.locator('.ri-job-reset').scrollIntoViewIfNeeded();
        await shot(page, 'reordered');
        await page.waitForTimeout(2500);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => globalThis.SillyTavern?.getContext && !document.getElementById('preloader'), null, { timeout: 90000 });
        await page.waitForTimeout(1500);
        assert.deepEqual(await chainOf(page, 'capture'), moved, 'the order persists across a reload');
        await L.openPanel(page, 'background-jobs', {});
        await page.waitForSelector('#ri-job-list .ri-job', { timeout: 10000 });
        await page.locator('#ri-job-list [data-job="capture"] .ri-job-reset').tap();
        await page.waitForTimeout(300);
        assert.deepEqual(await chainOf(page, 'capture'), before, 'Reset restores the recommended chain');
        assert.deepEqual(await chainOf(page, 'choices'), before, 'and the job that follows it');
        await page.waitForTimeout(2500);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => globalThis.SillyTavern?.getContext && !document.getElementById('preloader'), null, { timeout: 90000 });
        await page.waitForTimeout(1500);
        assert.deepEqual(await chainOf(page, 'capture'), before, 'the reset persists across a reload');
        // B71: a saved chain that matches the recommended order reads "Recommended order." and shows no Reset.
        await page.evaluate(async B => {
            const S = await import(`${B}/src/store.js`);
            const R = await import(`${B}/src/routing.js`);
            const st = S.settings();
            st.routing = { ...(st.routing || {}), chains: { ...(st.routing?.chains || {}), capture: structuredClone(R.RECOMMENDED_CHAINS.capture) } };
            S.saveSettings();
        }, B);
        await L.openPanel(page, 'background-jobs', {});
        await page.waitForSelector('#ri-job-list .ri-job', { timeout: 10000 });
        const same = page.locator('#ri-job-list [data-job="capture"]');
        assert.match(await same.locator('.ri-help').first().innerText(), /^Recommended order\.$/);
        assert.equal(await same.locator('.ri-job-reset').count(), 0, 'no Reset while a saved chain matches the recommended order');

        // 3. Test makes one probe request.
        const rows = page.locator('#ri-job-list [data-job="capture"] .ri-job-route');
        const desktopTest = rows.nth(0).locator('.ri-job-test');
        await desktopTest.scrollIntoViewIfNeeded();
        probes.length = 0;
        const mockBefore = L.requests('all').length;
        await desktopTest.tap();
        await page.waitForFunction(() => document.querySelector('#ri-job-list [data-job="capture"] [data-index="0"] .ri-job-result'), null, { timeout: 8000 });
        assert.equal(probes.length, 1, 'Test on the desktop route makes exactly one probe request');
        assert.match(await rows.nth(0).locator('.ri-job-result').innerText(), /Answered in \d+(\.\d)? (ms|s)\. Healthy/, 'it shows the answer time and health');
        probes.length = 0;
        await rows.nth(1).locator('.ri-job-test').tap();
        await page.waitForFunction(() => document.querySelector('#ri-job-list [data-job="capture"] [data-index="1"] .ri-job-result'), null, { timeout: 8000 });
        assert.equal(probes.length, 0, 'Test on a plan route asks no status request');
        assert.equal(completions.length, 1, 'it sends exactly one completion');
        assert.equal(completions[0].chat_completion_source, 'nanogpt', 'on that route\'s own provider');
        assert.equal(completions[0].max_tokens, 1, 'of one output token');
        assert.match(await rows.nth(1).locator('.ri-job-result').innerText(), /Answered a one-token request in \d+(\.\d)? (ms|s)\. Healthy/);
        assert.equal(L.requests('all').length, mockBefore, 'nothing reaches the mock');
        // An exhausted plan: the provider's own words show (B66).
        planAnswer = { status: 200, body: { error: { message: 'Insufficient balance' } } };
        completions.length = 0;
        await rows.nth(1).locator('.ri-job-test').tap();
        await page.waitForFunction(() => /Insufficient balance/.test(document.querySelector('#ri-job-list [data-job="capture"] [data-index="1"] .ri-job-result')?.textContent || ''), null, { timeout: 8000 });
        assert.match(await rows.nth(1).locator('.ri-job-result').innerText(), /^A one-token request failed after .*Insufficient balance\. Unhealthy\.$/);
        assert.equal(completions.length, 1, 'a failed plan test is still one request');
        // A route nothing carries makes no request and says so.
        probes.length = 0;
        await rows.nth(2).locator('.ri-job-test').tap();
        await page.waitForTimeout(500);
        assert.equal(probes.length, 0, 'a route with no connection makes no request');
        assert.match(await rows.nth(2).locator('.ri-job-result').innerText(), /Not set up/, 'and says it is not set up');
        // Unhealthy: the status endpoint fails.
        await page.unroute('**/api/backends/chat-completions/status');
        await page.route('**/api/backends/chat-completions/status', route => { probes.push(1); route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ error: true }) }); });
        // Unhealthy on the desktop: its status request fails.
        probes.length = 0;
        await rows.nth(0).locator('.ri-job-test').tap();
        await page.waitForFunction(() => document.querySelector('#ri-job-list [data-job="capture"] [data-index="0"] .ri-job-result[data-ok="false"]'), null, { timeout: 8000 });
        assert.equal(probes.length, 1, 'a failed status test is still one request');
        await shot(page, 'tested');

        // B70: on a desktop host with no saved desktop connection, Test finds Ollama on this computer and shows its address.
        // The mock stands in for Ollama at a loopback address; any other address is refused by the code itself.
        await page.unroute('**/api/backends/chat-completions/status');
        await page.route('**/api/backends/chat-completions/status', route => {
            probes.push(JSON.parse(route.request().postData() || '{}'));
            route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [{ id: 'gemma4:12b' }] }) });
        });
        // B71: a fresh page, so no earlier Test result stands in the row.
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => globalThis.SillyTavern?.getContext && !document.getElementById('preloader'), null, { timeout: 90000 });
        await page.waitForTimeout(1500);
        const local = await page.evaluate(async ({ B, mockUrl }) => {
            const c = SillyTavern.getContext();
            c.extensionSettings.connectionManager.profiles = c.extensionSettings.connectionManager.profiles.filter(p => p.id !== 'p-desktop');
            const R = await import(`${B}/src/routing.js`);
            R.resetRouteHealth();
            const refused = (() => { try { R.useLocalOllama({ url: 'http://100.97.15.107:11434/v1', host: true }); return ''; } catch (error) { return error.message; } })();
            R.useLocalOllama({ url: mockUrl, host: true });
            return { refused, before: R.resolveRoute({ route: 'desktop' }) };
        }, { B, mockUrl });
        assert.match(local.refused, /this computer only/);
        assert.equal(local.before, null, 'no saved desktop connection, nothing found yet');
        // B72: before a look has answered on this device, TauriTavern would open its trust window for a look nobody asked
        // for, so the page asks nothing and the desktop row names the one step: Test, then Trust & Connect.
        probes.length = 0;
        await L.openPanel(page, 'background-jobs', {});
        await page.waitForSelector('#ri-job-list .ri-job', { timeout: 10000 });
        const trustStep = await page.evaluate(async B => (await import(`${B}/src/ui/background-jobs.js`)).TRUST_STEP, B);
        await page.waitForFunction(step => document.querySelector('#ri-job-list [data-job="capture"] [data-index="0"] .ri-job-local')?.textContent === step, trustStep, { timeout: 8000 });
        await page.waitForTimeout(400);
        assert.equal(probes.length, 0, 'no look before her Test');
        await shot(page, 'local-ollama-trust-step');
        await rows.nth(0).locator('.ri-job-test').tap();
        await page.waitForFunction(() => /Found Ollama on this computer/.test(document.querySelector('#ri-job-list [data-job="capture"] [data-index="0"] .ri-job-result')?.textContent || ''), null, { timeout: 8000 });
        assert.equal(probes.length, 2, 'Test made the look, then its own check of the model, both to this computer');
        assert.ok(probes.every(body => body.custom_url === mockUrl));
        const trusted = await page.evaluate(async ({ B, mockUrl }) => {
            const R = await import(`${B}/src/routing.js`);
            const saved = (await import(`${B}/src/store.js`)).settings().routing?.localOllama?.url;
            // A fresh look as the page opens, with the answered look remembered on this device.
            R.useLocalOllama({ url: mockUrl, host: true });
            return { saved, trusted: R.localOllamaTrusted() };
        }, { B, mockUrl });
        assert.equal(trusted.saved, mockUrl, 'the answered look is remembered on this device');
        assert.equal(trusted.trusted, true);
        // SillyTavern saves settings on a debounce; let it write before the reload.
        await page.waitForTimeout(3000);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => globalThis.SillyTavern?.getContext && !document.getElementById('preloader'), null, { timeout: 90000 });
        await page.waitForTimeout(1500);
        await page.evaluate(async ({ B, mockUrl }) => {
            const c = SillyTavern.getContext();
            c.extensionSettings.connectionManager.profiles = c.extensionSettings.connectionManager.profiles.filter(p => p.id !== 'p-desktop');
            (await import(`${B}/src/routing.js`)).useLocalOllama({ url: mockUrl, host: true });
        }, { B, mockUrl });
        await L.openPanel(page, 'background-jobs', {});
        await page.waitForSelector('#ri-job-list .ri-job', { timeout: 10000 });
        // B71: the page looks for Ollama on this computer as it opens; the desktop row names the address with no Test.
        await page.waitForFunction(() => /^Found Ollama on this computer at /.test(document.querySelector('#ri-job-list [data-job="capture"] [data-index="0"] .ri-job-local')?.textContent || ''), null, { timeout: 8000 })
            .catch(async error => {
                const seen = await page.evaluate(async B => ({ row: document.querySelector('#ri-job-list [data-job="capture"] [data-index="0"]')?.outerHTML?.slice(0, 1500),
                    probe: (await import(`${B}/src/routing.js`)).localOllamaProbe(), host: (await import(`${B}/src/routing.js`)).desktopHost() }), B);
                throw new Error(`${error.message}\n${JSON.stringify(seen)}`);
            });
        const rowLine = await rows.nth(0).locator('.ri-job-local').innerText();
        assert.equal(rowLine, `Found Ollama on this computer at ${mockUrl.replace(/\/v1$/, '')}, with no saved connection. Jobs send to it.`);
        assert.equal(await rows.nth(0).locator('.ri-job-result').count(), 0, 'before any Test');
        assert.equal(await page.locator('#ri-job-list .ri-job-route[data-route="desktop"] .ri-job-result').count(), 0);
        await shot(page, 'local-ollama-row');
        await page.waitForTimeout(400);
        probes.length = 0;
        await rows.nth(0).locator('.ri-job-test').tap();
        await page.waitForFunction(() => /Found Ollama on this computer/.test(document.querySelector('#ri-job-list [data-job="capture"] [data-index="0"] .ri-job-result')?.textContent || ''), null, { timeout: 8000 });
        const found = await rows.nth(0).locator('.ri-job-result').innerText();
        assert.match(found, new RegExp(`^Found Ollama on this computer at ${mockUrl.replace(/\/v1$/, '').replace(/[.]/g, '\\.')}, with no saved connection\\. Answered in .*Healthy: gemma4:12b is on the desktop`));
        assert.ok(probes.length >= 1 && probes.every(body => body.custom_url === mockUrl), 'every status request went to this computer');
        const target = await page.evaluate(async B => (await import(`${B}/src/routing.js`)).resolveRoute({ route: 'desktop' }), B);
        assert.equal(target.local, true);
        assert.equal(target.url, mockUrl);
        await shot(page, 'local-ollama');
        await page.evaluate(async B => (await import(`${B}/src/routing.js`)).useLocalOllama({ host: null }), B);

        // 4. No sideways scroll.
        const o = await overflow(page);
        assert.ok(o.page <= 0 && o.doc <= 0, `no sideways scroll ${JSON.stringify(o)}`);
        const wide = await page.evaluate(() => [...document.querySelectorAll('#ri-background-jobs *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length);
        assert.equal(wide, 0, 'nothing in the section runs past the screen');
        const small = await page.evaluate(() => [...document.querySelectorAll('#ri-job-list button')].filter(b => { const r = b.getBoundingClientRect(); return r.height < 43 || r.width < 43; }).length);
        assert.equal(small, 0, 'every button is at least 44 px');
        assert.deepEqual(errors, [], 'no page errors');
        console.log('PASS t_background_jobs_ui');
    } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
