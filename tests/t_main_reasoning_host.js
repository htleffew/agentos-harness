// B71 on a real SillyTavern 1.19 host with the mock: a background Writer job on the Main API turns reasoning off on its own
// request. In the live pass, chapter close on the Main API (deepseek through OpenRouter, "Request model reasoning" on) came
// back "No message generated" while capture on the same model answered. The mock's reasoning mode (mode.reasoning) stands
// in for that model: it spends 6,000 output tokens reasoning unless the request asks for reasoning_effort "none", and an
// answer with no room left comes back empty. SillyTavern's generateRaw builds the request from the chat preset; RI sets
// the effort through CHAT_COMPLETION_SETTINGS_READY, which on the Custom source travels in Additional Parameters.
//   1. A background chain on the Main API (a Writer job, 1,800 answer tokens) answers; the mock saw reasoning_effort none.
//   2. A tapped call keeps her preset as before: the same request comes back empty and the receipt says why.
//   3. A chat reply sent after them goes out as her preset has it (no effort added).
// No real model.
const L = require('./lib.js');

const WIDTH = Number(process.env.RI_WIDTH || 390), HEIGHT = Number(process.env.RI_HEIGHT || 780);
const B = L.BASE;
const check = (name, pass, detail = '') => { console.log(pass ? 'PASS' : 'FAIL', name, detail ? `| ${detail}` : ''); if (!pass) process.exitCode = 1; };
const bodyOf = row => { try { return JSON.parse(row.body || '{}'); } catch { return {}; } };

(async () => {
    L.sync(); L.mode({ reasoning: { '*': 6000 } }); L.resetLog();
    const { browser, page, errors } = await L.open({ width: WIDTH, height: HEIGHT, hasTouch: true, isMobile: WIDTH < 600 });
    page.setDefaultTimeout(30000);
    try {
        await L.setupApi(page);
        await L.setSettings(page, { check: { mode: 'off' } });
        await L.openChat(page);
        const run = background => page.evaluate(async ({ B, background }) => {
            const R = await import(`${B}/src/routing.js`);
            R.resetRouteHealth();
            const res = await R.runChain([{ route: 'main' }], { job: 'chapter', system: 'You keep the chapter records of a roleplay story.', user: `B71 chapter input ${background ? 'background' : 'tapped'}`, tokens: 1800, background });
            return { ok: res.ok, text: res.text, reason: res.attempts?.[0]?.reason || '' };
        }, { B, background });

        L.resetLog();
        const bg = await run(true);
        const bgRows = L.requests('all').filter(row => (row.messages || []).some(m => String(m.content).includes('B71 chapter input background')));
        check('the background Writer job on the Main API answers', bg.ok === true, bg.reason);
        check('its one request asked for reasoning off', bgRows.length === 1 && bodyOf(bgRows[0]).reasoning_effort === 'none', JSON.stringify(bgRows.map(r => bodyOf(r).reasoning_effort)));
        check('the output limit leaves room for reasoning', bgRows.length === 1 && Number(bgRows[0].max_tokens) === 1800 + 3600, String(bgRows[0]?.max_tokens));

        L.resetLog();
        const tapped = await run(false);
        const tapRows = L.requests('all').filter(row => (row.messages || []).some(m => String(m.content).includes('B71 chapter input tapped')));
        check('a tapped call keeps her preset: no effort added', tapRows.length === 1 && bodyOf(tapRows[0]).reasoning_effort === undefined, JSON.stringify(tapRows.map(r => bodyOf(r).reasoning_effort)));
        check('and the empty answer says why', tapped.ok === false && /^No message generated: the answer came back empty, as it does when a reasoning model spends its whole output limit reasoning/.test(tapped.reason), tapped.reason);

        L.mode({});
        L.resetLog();
        await L.send(page, 'I ask about the ferry schedule once more.');
        await page.waitForTimeout(1500);
        const reply = L.chatRequests().at(-1);
        check('her own reply after them carries no effort of RI\'s', !!reply && bodyOf(reply).reasoning_effort === undefined, JSON.stringify(reply ? bodyOf(reply).reasoning_effort : null));
        check('no page errors', errors.length === 0, errors.join(' | '));
    } catch (error) {
        console.log('FAIL', error.stack || error.message);
        process.exitCode = 1;
    } finally {
        await browser.close();
    }
})();
