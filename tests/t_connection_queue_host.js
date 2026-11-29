// B67 on a real SillyTavern 1.19 host with the mock: a queue per connection, and per job a choice to wait or fall back.
//   1. Setup, Connections, Background jobs at 375 px and at 1006 px: every job card has "When the connection is busy"
//      (Wait in its queue for each job, Use the next route for the judgment call), the choice saves; the connections list
//      has "Requests at once" (1 to 4) and the setting saves; 44 px controls and no sideways scroll; a screenshot each.
//   2. A tapped function's settings fold has "When the connection is busy" with the 5 s default.
//   3. Her chat reply holds the Main API: a background job started while the reply is written reaches the mock only
//      after the reply's answer, and its time limit (shorter than the wait) is not spent in line.
//   4. Everything on one connection goes one at a time in order: a tap, a judgment call, capture, tidy.
//   5. A rate limit through SillyTavern (the mock answers 429 once; SillyTavern passes only "Too Many Requests", so no
//      wait is stated) rests the connection and sends again: the mock logs the refused request and the one sent again.
// No real model.
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib.js');

const B = L.BASE;
const dir = process.env.RI_EVIDENCE || path.join(__dirname, '..', 'docs', 'ux-overhaul', 'audit', 'evidence', 'build', 'B67');
fs.mkdirSync(dir, { recursive: true });
const mockUrl = `http://127.0.0.1:${Number(process.env.RI_MOCK_PORT || 8124)}/v1`;
const check = (name, pass, detail = '') => { console.log(pass ? 'PASS' : 'FAIL', name, detail ? `| ${detail}` : ''); if (!pass) process.exitCode = 1; };
const marked = mark => L.requests('all').filter(row => (row.messages || []).some(m => String(m.content).includes(mark)));
const overflow = page => page.evaluate(() => { const p = document.querySelector('#ri_panel_page') || document.body; return Math.max(p.scrollWidth - p.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth); });

async function pages(width) {
    const height = width < 600 ? 780 : 909;
    const { browser, page, errors } = await L.open({ width, height, hasTouch: true, isMobile: width < 600 });
    page.setDefaultTimeout(30000);
    try {
        await L.setupApi(page);
        await page.evaluate(async ({ B, mockUrl }) => {
            const c = SillyTavern.getContext();
            const cm = c.extensionSettings.connectionManager ||= { profiles: [] };
            cm.profiles = [{ id: 'p-desktop', name: 'Desktop', api: 'custom', model: 'gemma4:12b', 'api-url': mockUrl, preset: '' }];
            const R = await import(`${B}/src/routing.js`);
            for (const job of Object.keys(R.JOBS)) R.setJobChain(job, null);
        }, { B, mockUrl });
        await L.openPanel(page, 'background-jobs', {});
        await page.waitForSelector('#ri-job-list .ri-job .ri-job-busy', { timeout: 10000 });
        await page.waitForTimeout(500);
        const cards = await page.evaluate(() => [...document.querySelectorAll('#ri-job-list .ri-job')].map(card => {
            const select = card.querySelector('.ri-job-busy');
            return { job: card.dataset.job, value: select?.value, options: [...(select?.options || [])].map(o => o.textContent), height: select?.getBoundingClientRect().height || 0 };
        }));
        check(`${width}: every job has When the connection is busy`, cards.length > 5 && cards.every(c => c.options.join('|') === 'Wait in its queue|Use the next route'), JSON.stringify(cards.map(c => c.job)));
        check(`${width}: the judgment call uses the next route, every other job waits`, cards.every(c => c.value === (c.job === 'judgment' ? 'next' : 'wait')), JSON.stringify(cards.map(c => `${c.job}=${c.value}`)));
        check(`${width}: the busy choice is 44 px tall at least`, cards.every(c => c.height >= 44), JSON.stringify(cards.map(c => c.height)));
        await page.selectOption('[data-job="capture"] .ri-job-busy', 'next');
        const saved = await page.evaluate(async B => (await import(`${B}/src/connection-queue.js`)).jobBusyChoice('capture'), B);
        check(`${width}: the choice saves`, saved === 'next', saved);
        const note = await page.textContent('[data-job="capture"] .ri-job-busy-note');
        check(`${width}: its line follows the choice`, /uses the next route at once/.test(note), note);
        await page.selectOption('[data-job="capture"] .ri-job-busy', 'wait');

        const conns = await page.evaluate(() => [...document.querySelectorAll('.ri-conn')].map(row => ({ key: row.dataset.connection, text: row.textContent, options: [...row.querySelector('.ri-conn-limit').options].map(o => o.value), height: row.querySelector('.ri-conn-limit').getBoundingClientRect().height })));
        check(`${width}: the connections list names each connection with Requests at once`, conns.length >= 1 && conns.every(c => c.options.join() === '1,2,3,4' && c.height >= 44), JSON.stringify(conns));
        const desktop = conns.find(c => /model server at 127\.0\.0\.1/.test(c.text));
        check(`${width}: the desktop is listed by its address`, !!desktop, JSON.stringify(conns.map(c => c.text)));
        check(`${width}: routes on one server share its row (here the Main API and the desktop both reach the mock)`, !!desktop && /Main API, Desktop over Tailscale/.test(desktop.text), desktop?.text);
        if (desktop) {
            await page.selectOption(`.ri-conn[data-connection="${desktop.key}"] .ri-conn-limit`, '2');
            const limit = await page.evaluate(async ({ B, key }) => (await import(`${B}/src/connection-queue.js`)).connectionLimit(key), { B, key: desktop.key });
            check(`${width}: Requests at once saves`, limit === 2, String(limit));
            await page.selectOption(`.ri-conn[data-connection="${desktop.key}"] .ri-conn-limit`, '1');
        }
        await page.locator('.ri-conns').scrollIntoViewIfNeeded();
        await page.screenshot({ path: path.join(dir, `b67-connections-${width}.png`) });
        await page.locator('[data-job="capture"]').scrollIntoViewIfNeeded();
        await page.screenshot({ path: path.join(dir, `b67-job-busy-${width}.png`) });
        check(`${width}: no sideways scroll`, (await overflow(page)) <= 1, String(await overflow(page)));

        // 2. A tapped function's fold.
        await L.openPanel(page, 'settings', {});
        await page.waitForSelector('[data-ri-operation="writerItems"]', { timeout: 10000 });
        const fold = await page.evaluate(() => {
            const card = document.querySelector('[data-ri-operation="writerItems"]');
            card.open = true;
            const select = [...card.querySelectorAll('select')].find(s => /when the connection is busy/.test(s.getAttribute('aria-label') || ''));
            card.scrollIntoView();
            return select ? { value: select.value, options: [...select.options].map(o => o.textContent), height: select.getBoundingClientRect().height } : null;
        });
        check(`${width}: a tapped function waits 5 s, then uses the next route, by default`, fold?.value === 'tap' && fold.options.length === 3 && fold.height >= 44, JSON.stringify(fold));
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(dir, `b67-function-busy-${width}.png`) });
        check(`${width}: no sideways scroll on Setup, Connections`, (await overflow(page)) <= 1);
        check(`${width}: no page errors`, errors.length === 0, errors.join(' | '));
    } finally { await browser.close(); }
}

async function behaviour() {
    L.mode({});
    const { browser, page, errors } = await L.open({ width: 390, height: 780, hasTouch: true, isMobile: true });
    page.setDefaultTimeout(60000);
    try {
        await L.setupApi(page);
        await L.setSettings(page, { check: { mode: 'off' } });
        await L.openChat(page);
        // 3. The chat reply holds the Main API. Every answer takes 2.5 s; the job's 4 s limit is shorter than its time in
        // line plus its own answer, so it answers only because the limit starts when it is sent.
        L.mode({ delayMs: 2500 });
        L.resetLog();
        const reply = L.send(page, 'I hand the ferryman two coins and wait.');
        // The hold starts once the reply's request goes out (GENERATE_AFTER_DATA); before that SillyTavern builds the prompt,
        // and the calls the reply waits on (the dice judgment, the check) run there. The job starts once the mock has the
        // reply, so it starts while SillyTavern writes the reply.
        const sentAt = Date.now();
        while (!L.requests('all').some(row => (row.messages || []).some(m => String(m.content).includes('two coins')))) {
            if (Date.now() - sentAt > 30000) throw new Error('the reply request never reached the mock');
            await page.waitForTimeout(50);
        }
        const behind = await page.evaluate(async B => {
            const R = await import(`${B}/src/routing.js`);
            const t0 = Date.now();
            const res = await R.runChain([{ route: 'main', timeoutMs: 4000 }], { job: 'capture', user: 'B67 behind the reply' });
            return { ok: res.ok, ms: Date.now() - t0, outcomes: res.attempts.map(a => a.outcome), reason: res.attempts.map(a => a.reason).join(' | ') };
        }, B);
        await reply;
        const replyRow = L.requests('all').find(row => (row.messages || []).some(m => String(m.content).includes('two coins')));
        const jobRow = marked('B67 behind the reply')[0];
        check('a job started during her reply answers, with no timeout', behind.ok && behind.outcomes.join() === 'completed', behind.reason);
        check('it spent longer than its limit from start to answer, in line and sending', behind.ms > 4000, `${behind.ms} ms`);
        check('it reached the mock only after the reply answered', !!replyRow && !!jobRow && jobRow.t - replyRow.t >= 2400, `${jobRow?.t - replyRow?.t} ms after`);

        // 4. One connection, one at a time, in order.
        L.mode({ delayMs: 400 });
        await L.idle(page);
        const order = await page.evaluate(async B => {
            const R = await import(`${B}/src/routing.js`);
            const Q = await import(`${B}/src/connection-queue.js`);
            const key = Q.mainConnectionKey();
            const hold = await Q.acquireConnection(key, { label: 'a held request' });
            const go = (job, mark, extra = {}) => R.runChain([{ route: 'main', timeoutMs: 1500 }], { job, user: mark, ...extra });
            const runs = [go('tidy', 'B67 order tidy'), go('capture', 'B67 order capture'), go('judgment', 'B67 order judgment'), go('carryOver', 'B67 order tap', { background: false })];
            await new Promise(r => setTimeout(r, 100));
            const line = Q.connectionQueues()[key].waiting.map(w => `${w.place}:${w.job}`);
            hold.release();
            const results = await Promise.all(runs);
            return { key, line, ok: results.every(r => r.ok && r.attempts.length === 1), down: Object.values(R.routeHealth()).some(h => h.down) };
        }, B);
        const rows = ['tap', 'judgment', 'capture', 'tidy'].map(name => marked(`B67 order ${name}`)[0]);
        check('the line reads tap, judgment, capture, tidy', order.line.join() === '1:carryOver,2:judgment,3:capture,4:tidy', order.line.join());
        check('the mock saw them in that order, one after another', rows.every(Boolean) && rows.every((row, i) => !i || row.t - rows[i - 1].t >= 380), rows.map(r => r?.t).join());
        check('each answered on its one try, with no route set aside', order.ok && !order.down, JSON.stringify(order));

        // 5. A rate limit through SillyTavern rests the connection, then sends again.
        L.mode({ rateLimit: { times: 1, model: 'gemma4:12b' } });
        L.resetLog();
        const limited = await page.evaluate(async ({ B, mockUrl }) => {
            const R = await import(`${B}/src/routing.js`);
            const Q = await import(`${B}/src/connection-queue.js`);
            Q.resetConnectionQueues({ backoffMs: [500, 1000] });
            R.resetRouteHealth();
            const c = SillyTavern.getContext();
            const cm = c.extensionSettings.connectionManager ||= { profiles: [] };
            cm.profiles = [{ id: 'p-desktop', name: 'Desktop', api: 'custom', model: 'gemma4:12b', 'api-url': mockUrl, preset: '' }];
            const t0 = Date.now();
            const res = await R.runChain([{ route: 'desktop', profileId: 'p-desktop', model: 'gemma4:12b' }], { job: 'capture', user: 'B67 rate limited' });
            Q.resetConnectionQueues();
            return { ok: res.ok, ms: Date.now() - t0, outcomes: res.attempts.map(a => a.outcome), receipt: res.attempts[0]?.receipt || '', down: R.routeDownUntil('desktop') };
        }, { B, mockUrl });
        const tries = marked('B67 rate limited');
        check('a rate limit with no stated wait rests the connection, then the job sends again and answers', limited.ok && limited.outcomes.join() === 'rate-limit,completed' && limited.ms >= 480, JSON.stringify(limited));
        check('its receipt says why', /no wait was stated, so the model server at 127\.0\.0\.1:\d+ \(gemma4:12b\) rests 1 s then sends again/.test(limited.receipt), limited.receipt);
        check('the mock logged the refused request and the one sent again', tries.length === 2, String(tries.length));
        check('the route stays up', limited.down === 0, String(limited.down));
        check('no page errors', errors.length === 0, errors.join(' | '));
    } finally { await browser.close(); }
}

(async () => {
    L.sync();
    try {
        await pages(375);
        await pages(1006);
        await behaviour();
    } catch (error) {
        console.log('FAIL', error.stack || error.message);
        process.exitCode = 1;
    }
})();
