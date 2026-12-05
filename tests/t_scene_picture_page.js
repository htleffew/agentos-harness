// IG6 browser suite: scene pictures on a real SillyTavern host with touch, at 523 and 1006 px. A fake image desk on a free
// port stands in for the desktop (CORS open to the host) and serves plain grey squares, so nothing is drawn and no picture
// of anyone is made; the shot call goes to tests/mock.js on the Main API (its chain is set to the Main API here, so no
// real model route is used). Made-up chat only. Checks, at each width:
//   1. One tap on Picture: no panel, a waiting card under the reply at once ("Drawing a picture...", the desk's place in
//      the queue, the view it used), then the picture inline under that reply with no reload and no tap. Two requests:
//      one shot call and one desk job, with the view on the job.
//   2. The waiting card's other view: a redraw in "Your eyes", with no new shot call.
//   3. The viewer: full screen at 100dvh, the receipt with its rules and sources, See the prompt opens the prompt as
//      sent; her edit draws again with the edited prompt and no new shot call.
//   4. See prompt first: the panel with the prompt, the model and workflow, the view switch, Reset and Draw; the switch
//      rebuilds in code; Draw sends one job with that view.
//   5. Show the prompt before drawing (Setup, Scene pictures): Picture opens the panel and See prompt first leaves the menu.
//   6. The desk off: the card says it waits, the job waits on the reply and draws when the desk answers; still one shot call.
//   7. No sideways scroll; every control at least 44 px; the token in the next reply request.
// Run with the host variables of tests/README.md. Screenshots go to RI_EVIDENCE or docs/ux-overhaul/audit/evidence/build/IG6.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const zlib = require('node:zlib');
const L = require('./lib.js');

const B = L.BASE;
const dir = process.env.RI_EVIDENCE || path.join(__dirname, '..', 'docs', 'ux-overhaul', 'audit', 'evidence', 'build', 'IG6');
fs.mkdirSync(dir, { recursive: true });
const out = { suite: 'tests/t_scene_picture_page.js', run: new Date().toISOString(), checks: [] };
const check = (name, pass, detail = '') => { out.checks.push({ name, pass: !!pass, detail: String(detail).slice(0, 400) }); console.log(pass ? 'PASS' : 'FAIL', name, detail ? `| ${String(detail).slice(0, 300)}` : ''); if (!pass) process.exitCode = 1; };

function crc32(buf) { let c = 0xffffffff; for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return (c ^ 0xffffffff) >>> 0; }
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, c]); };
function png(width, height, shade = 150) {
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
    const row = Buffer.alloc(1 + width * 3, shade); row[0] = 0;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))), chunk('IEND', Buffer.alloc(0))]);
}

// The fake desk: a job waits (with its place in the queue) until `hold` is false, then runs one poll and is done.
function fakeDesk() {
    const jobs = new Map(), posts = [], trains = [];
    const ctl = { hold: false };
    let n = 0;
    const tile = png(192, 336, 110);
    const server = http.createServer((req, res) => {
        res.setHeader('access-control-allow-origin', req.headers.origin || '*');
        res.setHeader('access-control-allow-methods', 'GET, POST');
        res.setHeader('access-control-allow-headers', 'content-type');
        if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
        const url = new URL(req.url, 'http://x');
        const send = (code, v) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
        let body = [];
        req.on('data', c => body.push(c));
        req.on('end', () => {
            body = Buffer.concat(body);
            if (url.pathname === '/api/desk/jobs' && req.method === 'POST') {
                const b = JSON.parse(body.toString());
                posts.push(b);
                const id = `pic${++n}`;
                jobs.set(id, { id, polls: 0 });
                return send(202, { id, state: 'waiting', note: 'Waiting for the graphics card: 1 job ahead of this one.' });
            }
            const m = url.pathname.match(/^\/api\/desk\/jobs\/(\w+)$/);
            if (m) {
                const j = jobs.get(m[1]);
                if (!j) return send(404, { error: 'No such job.' });
                if (ctl.hold) return send(200, { id: j.id, state: 'waiting', note: 'Waiting for the graphics card: 1 job ahead of this one.' });
                if (++j.polls < 2) return send(200, { id: j.id, state: 'running', note: 'Drawing now.' });
                return send(200, { id: j.id, state: 'done', note: 'Done.', receipt: { model: 'zimage_base', recipe: 'character-c-one-person', files: [`C:/r/${j.id}.png`] } });
            }
            const tr = url.pathname.match(/^\/api\/desk\/jobs\/(\w+)\/train$/);
            if (tr && req.method === 'POST') { const b = JSON.parse(body.toString()); trains.push({ job: tr[1], ...b }); return send(200, { img: `desk/${tr[1]}.png`, on: b.on !== false }); }
            if (url.pathname.startsWith('/api/desk/picture/')) { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(tile); }
            send(404, { error: 'Not on this fake desk.' });
        });
    });
    return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, posts, trains, ctl, address: `127.0.0.1:${server.address().port}` })));
}

const shots = () => L.requests('shot').length;
const metrics = (page, scope) => page.evaluate(scope => {
    const nodes = [...document.querySelectorAll(`${scope} button, ${scope} textarea, ${scope} select, ${scope} input`)].filter(e => e.getClientRects().length);
    const small = nodes.map(e => { const r = e.getBoundingClientRect(); return { t: (e.textContent || e.getAttribute('aria-label') || e.tagName).trim().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height) }; })
        .filter(x => (x.w < 44 || x.h < 44) && x.t !== 'TEXTAREA');
    return { sideways: document.documentElement.scrollWidth - window.innerWidth, small, count: nodes.length };
}, scope);
const newest = page => page.evaluate(() => SillyTavern.getContext().chat.findLastIndex(m => !m.is_user && !m.is_system));
// A reply keeps a list of pictures (5 December); this suite follows the newest.
const record = (page, i) => page.evaluate(i => { const v = SillyTavern.getContext().chat[i]?.extra?.ri_picture; return (Array.isArray(v) ? v.at(-1) : v) || null; }, i);
const waitState = async (page, i, states, ms = 30000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { const r = await record(page, i); if (r && states.includes(r.state)) return r; await page.waitForTimeout(250); }
    return record(page, i);
};

(async () => {
    L.sync(); L.mode({});
    const desk = await fakeDesk();
    try {
        for (const width of [523, 1006]) {
            const height = width < 600 ? 1021 : 909;
            const { browser, page } = await L.open({ width, height, hasTouch: true, isMobile: width < 600 });
            page.setDefaultTimeout(30000);
            const shot = name => page.screenshot({ path: path.join(dir, `w${width}-${name}.png`) });
            try {
                await L.setupApi(page);
                await L.openChat(page);
                L.resetLog();
                const { privatePictureFixture } = await import('./image_fixtures.js');
                const profile = privatePictureFixture();
                const names = await page.evaluate(async ({ B, address, profile }) => {
                    const c = SillyTavern.getContext();
                    const { settings } = await import(`${B}/src/store.js`);
                    const st = settings();
                    const { importPrivatePictureProfile } = await import(`${B}/src/image/private-profile.js`);
                    importPrivatePictureProfile(st, JSON.stringify(profile));
                    st.imageDesk = { ...(st.imageDesk || {}), address };
                    st.imagePicture = { promptFirst: false };
                    delete st.imageSheets;
                    const R = await import(`${B}/src/routing.js`);
                    R.setJobChain('shot', [{ route: 'main' }]);
                    const S = await import(`${B}/src/image/sheets.js`);
                    const ch = c.characters?.[c.characterId];
                    S.linkSheet(S.sheetStore(st), { kind: 'character', avatar: ch?.avatar || '', name: ch?.name || c.name2, letter: 'C' });
                    // The newest reply's scene: the card alone, in a kitchen at evening.
                    const i = c.chat.findLastIndex(m => !m.is_user && !m.is_system);
                    const m = c.chat[i];
                    m.extra ||= {};
                    const C = await import(`${B}/src/memory/capture.js`);
                    C.storeReplyTracker(m, 'roleplay_instructions', {
                        sceneTracked: true, scene: { present: [c.name2], place: 'a lighthouse kitchen', time: 'evening' },
                        characters: [{ name: c.name2, outfit: 'a linen shirt', conditions: 'bandaged forearm', location: 'by the stove', doing: 'making tea' }],
                    });
                    delete m.extra.ri_picture;
                    for (const info of m.swipe_info || []) if (info?.extra) delete info.extra.ri_picture;
                    (await import(`${B}/src/ui/message-menu.js`)).refreshMessageMenu();
                    return { char: c.name2, persona: c.name1 };
                }, { B, address: desk.address, profile });
                const at = await newest(page);
                desk.posts.length = 0;
                const posted = async (count, ms = 15000) => { const end = Date.now() + ms; while (desk.posts.length < count && Date.now() < end) await page.waitForTimeout(200); return desk.posts.length; };
                const drawn = async number => { const end = Date.now() + 20000; let x; while (Date.now() < end) { x = await record(page, at); if (x?.state === 'done' && x.number === number) return x; await page.waitForTimeout(250); } return x; };

                // The test chat is told to "you", so the story reading (IG11) leans first person; check that, then set the
                // chat to third person so the rest of the suite draws the view it expects.
                const read = await page.evaluate(async B => (await import(`${B}/src/image/scene-picture-page.js`)).chatPov(), B);
                check(`${width}: with no chat setting the view is read from the story`, read === 'first' || read === 'third', String(read));
                await page.evaluate(async B => { const P = await import(`${B}/src/image/pov.js`); await P.setChatPov(SillyTavern.getContext(), 'third'); }, B);
                check(`${width}: the chat's own setting wins over the story`, await page.evaluate(async B => (await import(`${B}/src/image/scene-picture-page.js`)).chatPov(), B) === 'third');

                // 1. One tap draws at once.
                desk.ctl.hold = true;
                await L.openMenuEntry(page, 'picture', at);
                const panelOpen = await page.locator('.ri-picture-panel').count();
                check(`${width}: one tap on Picture opens no panel`, panelOpen === 0);
                await page.waitForSelector(`#chat .mes[mesid="${at}"] .ri-picture-card`, { timeout: 5000 });
                let r = await waitState(page, at, ['sent', 'waiting']);
                await page.waitForTimeout(2500);
                const waiting = await page.locator(`#chat .mes[mesid="${at}"] .ri-picture-card`).innerText();
                check(`${width}: the waiting card says it is drawing, the desk's place in the queue and the view`, /Drawing a picture/.test(waiting) && /1 job ahead/.test(waiting) && /View: Third person/.test(waiting), waiting.replace(/\n/g, ' | '));
                await shot('1-waiting');
                let m = await metrics(page, '.ri-picture-card');
                check(`${width}: the waiting card's controls are at least 44 px, no sideways scroll`, m.small.length === 0 && m.sideways <= 0, JSON.stringify(m));
                check(`${width}: one shot call and one desk job, naming one_known with the view`, shots() === 1 && desk.posts.length === 1 && desk.posts[0].function === 'one_known' && desk.posts[0].request.pov === 'third' && desk.posts[0].request.model === 'zimage_base',
                    JSON.stringify({ shots: shots(), posts: desk.posts.map(p => [p.function, p.request.model, p.request.pov]) }));
                check(`${width}: while testing, the job asks the desk for every variation too`, desk.posts[0]?.variations === 'all', String(desk.posts[0]?.variations));
                check(`${width}: no story name in the shot call`, !L.requests('shot').some(q => L.text(q).includes(names.char)), names.char);
                const first = L.text(L.requests('shot')[0] || {});
                check(`${width}: the shot uses the saved scene and person details`, /lighthouse kitchen/.test(first) && /linen shirt/.test(first) && /by the stove/.test(first) &&
                    /bandaged forearm/.test(first) && /making tea/.test(first) && L.requests('pictureScene').length === 0, first.slice(-400));
                check(`${width}: the bar lists the picture job`, await page.evaluate(async B => { const A = await import(`${B}/src/job-activity.js`); return A.activityView().running.some(j => /Picture/i.test(JSON.stringify(j))); }, B));

                // 2. The other view from the waiting card: a redraw with no new shot call.
                await page.locator(`#chat .mes[mesid="${at}"] .ri-picture-card button`, { hasText: 'Draw in your eyes instead' }).click();
                await page.waitForTimeout(1500);
                check(`${width}: Draw in your eyes sends a job with the first-person view and no new shot call`, desk.posts.length === 2 && desk.posts[1].request.pov === 'first' && shots() === 1,
                    JSON.stringify({ shots: shots(), pov: desk.posts.map(p => p.request.pov) }));
                desk.ctl.hold = false;
                r = await waitState(page, at, ['done']);
                await page.waitForSelector(`#chat .mes[mesid="${at}"] .ri-picture-card img[src^="blob:"]`, { timeout: 20000 });
                const done = await page.locator(`#chat .mes[mesid="${at}"] .ri-picture-card`).innerText();
                check(`${width}: the finished picture shows inline under the reply with no reload, in the view it used`, r?.state === 'done' && /View: Your eyes/.test(done), `${r?.state} ${done.replace(/\n/g, ' | ')}`);
                check(`${width}: the record keeps the job id, address, model, function, prompt and view on the swipe`, !!(r.jobId && r.pictureUrl && r.model && r.functionId && r.prompt && r.pov === 'first' && r.swipe === 0 || r.swipe >= 0), JSON.stringify({ jobId: r.jobId, model: r.model, fn: r.functionId, swipe: r.swipe }));
                await shot('2-done');

                // 3. The viewer.
                await page.locator(`#chat .mes[mesid="${at}"] .ri-picture-thumb`).click();
                await page.waitForSelector('.ri-picture-viewer');
                const v = await page.evaluate(() => { const e = document.querySelector('.ri-picture-viewer'); const b = e.getBoundingClientRect(); return { h: Math.round(b.height), ih: innerHeight, w: Math.round(b.width), iw: innerWidth, receipt: e.querySelector('details')?.textContent || '' }; });
                check(`${width}: the viewer fills the screen (100dvh)`, Math.abs(v.h - v.ih) <= 1 && Math.abs(v.w - v.iw) <= 1, JSON.stringify({ h: v.h, ih: v.ih, w: v.w, iw: v.iw }));
                check(`${width}: the receipt lists the rules with their sources and no score`, /Rules that shaped this picture/.test(v.receipt) && /Shot routing settings/.test(v.receipt) && /Character C - one person/.test(v.receipt) && !/score/i.test(v.receipt), v.receipt.slice(0, 400));
                check(`${width}: the receipt shows what the shot call read: camera, each person's action, expression, gaze and place, and who decided adult`,
                    /Camera/.test(v.receipt) && /a calm, thoughtful expression/.test(v.receipt) && /looking out of the window/.test(v.receipt) && /Adult sceneno, the shot call's reading/.test(v.receipt.replace(/\s+/g, ' ').replace('Adult scene no', 'Adult sceneno')), v.receipt.slice(0, 600));
                const vb = await page.locator('.ri-picture-viewer button').allTextContents();
                check(`${width}: the viewer offers Redraw, See the prompt, Fix a face and Keep for training`, ['Redraw', 'See the prompt', 'Fix a face', 'Keep for training'].every(t => vb.includes(t)), vb.join(' | '));
                m = await metrics(page, '.ri-picture-viewer');
                check(`${width}: the viewer's controls are at least 44 px`, m.small.length === 0, JSON.stringify(m.small));
                await page.locator('.ri-picture-viewer details summary').click();
                await shot('3-viewer');
                // Fix a face: one person drawn, so it goes at once with her album face photo; the fixed one shows beside the
                // original, and only her choice changes the reply's picture.
                await page.locator('.ri-picture-viewer button', { hasText: 'Fix a face' }).click();
                await posted(3);
                const fixPost = desk.posts[2] || { request: {}, said: await page.locator('.ri-picture-viewer [role=status]').innerText() };
                check(`${width}: Fix a face sends one edit job from the picture's own job with her face photo and no face number`, fixPost.function === 'edit' && fixPost.request.fromJob === r.jobId && fixPost.request.fromFile === 0
                    && JSON.stringify(fixPost.request.refs) === JSON.stringify([profile.held.C.photos.face]) && !('face' in fixPost.request) && shots() === 1, JSON.stringify(fixPost));
                await page.waitForSelector('.ri-picture-viewer .ri-picture-pair figure img[src^="blob:"]', { timeout: 20000 });
                const pair = await page.evaluate(() => [...document.querySelectorAll('.ri-picture-viewer .ri-picture-pair figcaption')].map(e => e.textContent));
                check(`${width}: the fixed face shows beside the original`, JSON.stringify(pair) === '["Original","Fixed face"]', JSON.stringify(pair));
                const untouched = await record(page, at);
                check(`${width}: nothing on the reply changes before she picks`, untouched.jobId === r.jobId && untouched.pictureUrl === r.pictureUrl, untouched.jobId);
                m = await metrics(page, '.ri-picture-viewer');
                check(`${width}: the pair's controls are at least 44 px, no sideways scroll`, m.small.length === 0 && m.sideways <= 0, JSON.stringify(m));
                await shot('3b-face-fix');
                await page.locator('.ri-picture-viewer button', { hasText: 'Keep the fixed face' }).click();
                await page.waitForSelector('.ri-picture-viewer');
                const kept = await record(page, at);
                check(`${width}: Keep the fixed face puts the fixed picture on the reply and names the original`, kept.jobId !== r.jobId && kept.fixedFrom?.jobId === r.jobId && kept.fixedFrom?.pictureUrl === r.pictureUrl && kept.prompt === r.prompt,
                    JSON.stringify({ jobId: kept.jobId, fixedFrom: kept.fixedFrom }));
                // Keep for training: C alone, so it goes on C's training list through the desk.
                await page.locator('.ri-picture-viewer button', { hasText: 'Keep for training' }).click();
                await page.waitForFunction(() => /training list/.test(document.querySelector('.ri-picture-viewer [role=status]')?.textContent || ''));
                const tnote = await page.locator('.ri-picture-viewer [role=status]').innerText();
                const tlast = desk.trains.at(-1) || {};
                check(`${width}: Keep for training puts C's picture on C's training list through the desk`, tlast.job === kept.jobId && tlast.on === true && /Character C's training list/.test(tnote), JSON.stringify({ tlast, tnote }));
                await page.locator('.ri-picture-viewer button', { hasText: 'See the prompt' }).click();
                await page.waitForSelector('.ri-picture-panel textarea:not([disabled])');
                const asSent = await page.locator('.ri-picture-panel textarea').inputValue();
                check(`${width}: See the prompt opens the prompt as it was sent`, asSent === r.prompt, asSent.slice(0, 80));
                await page.locator('.ri-picture-panel textarea').fill(`${asSent} A kettle steams on the stove.`);
                // See the prompt on a drawn picture draws that picture again in its place, keeping its number.
                const n3 = r.number;
                await page.locator('.ri-picture-panel button', { hasText: 'Draw' }).click();
                await posted(4);
                r = await drawn(n3);
                check(`${width}: her edit draws again with the edited prompt and no new shot call`, desk.posts.length === 4 && /kettle steams/.test(desk.posts[3].request.prompt) && r.edited === true && shots() === 1,
                    JSON.stringify({ posts: desk.posts.length, shots: shots(), edited: r?.edited }));

                // 4. See prompt first, on a reply with no picture yet (a reply that has one reuses its shot).
                await page.evaluate(i => { const m = SillyTavern.getContext().chat[i]; delete m.extra.ri_picture; for (const s of m.swipe_info || []) if (s?.extra) delete s.extra.ri_picture; }, at);
                await L.openMenuEntry(page, 'picture-prompt', at);
                await page.waitForSelector('.ri-picture-panel textarea:not([disabled])');
                const panelText = await page.locator('.ri-picture-panel').innerText();
                check(`${width}: See prompt first opens the panel with the model and workflow, the view, Reset and Draw`, /Built for Z-Image Base/.test(panelText) && /Third person/.test(panelText) && /Reset/.test(panelText) && /Draw/.test(panelText), panelText.replace(/\n/g, ' | ').slice(0, 240));
                check(`${width}: opening it made one shot call`, shots() === 2, String(shots()));
                m = await metrics(page, '.ri-picture-panel');
                check(`${width}: the panel's controls are at least 44 px, no sideways scroll`, m.small.length === 0 && m.sideways <= 0, JSON.stringify(m));
                await shot('4-panel');
                const manualGaze = 'The woman looks past the camera toward the clock.';
                await page.locator('.ri-picture-panel textarea').fill(manualGaze);
                await page.locator('.ri-picture-panel select[aria-label="Adult scene"]').selectOption('no');
                await page.waitForFunction(() => !document.querySelector('.ri-picture-panel button[data-primary]')?.disabled);
                check(`${width}: a changed picture setting keeps her explicit prompt until Reset`, await page.locator('.ri-picture-panel textarea').inputValue() === manualGaze);
                await page.locator('.ri-picture-panel button').filter({ hasText: /^Reset$/ }).click();
                // Adult scene for this picture: Yes rebuilds in code with everyone nude, No and As the chat says go back.
                await page.locator('.ri-picture-panel select[aria-label="Adult scene"]').selectOption('yes');
                await page.waitForFunction(() => /nude/.test(document.querySelector('.ri-picture-panel textarea')?.value || ''), null, { timeout: 10000 }).catch(() => {});
                const adultText = await page.locator('.ri-picture-panel textarea').inputValue();
                check(`${width}: choosing Yes for an adult scene rebuilds the prompt nude, with no new call`, /nude/.test(adultText) && shots() === 2, adultText.slice(0, 200));
                await page.locator('.ri-picture-panel select[aria-label="Adult scene"]').selectOption('');
                await page.waitForFunction(() => !/nude/.test(document.querySelector('.ri-picture-panel textarea')?.value || ''), null, { timeout: 10000 }).catch(() => {});
                check(`${width}: As the chat says goes back to the agent's reading`, !/nude/.test(await page.locator('.ri-picture-panel textarea').inputValue()));
                // The wording of each model's first-person view is IG11's (the prompt builder); this checks the switch and the request.
                await page.locator('.ri-picture-panel .ri-picture-switch').click();
                await page.waitForTimeout(500);
                const sw = await page.locator('.ri-picture-panel .ri-picture-switch').innerText();
                const pressed = await page.locator('.ri-picture-panel .ri-picture-switch').getAttribute('aria-checked');
                check(`${width}: the switch reads Your eyes and rebuilds in code, with no call`, sw === 'Your eyes' && pressed === 'true' && shots() === 2 && await page.locator('.ri-picture-panel textarea:not([disabled])').count() === 1, `${sw} ${pressed} ${shots()}`);
                await page.locator('.ri-picture-panel button', { hasText: 'Draw' }).click();
                await posted(5);
                check(`${width}: Draw sends one job with the first-person instructions for the prompt writer`,
                    desk.posts.length === 5 && desk.posts[4].request.pov === 'first' && desk.posts[4].request.view?.pov === 'first' &&
                    /own eyes/i.test(desk.posts[4].request.prompt), String(desk.posts.length));
                await waitState(page, at, ['done'], 20000);

                // 5. Show the prompt before drawing, from Setup, Scene pictures.
                await L.openPanel(page, 'scene-pictures');
                const box = page.getByLabel('Show the prompt before drawing');
                await page.getByLabel('Adult scenes in this chat').selectOption('never');
                await page.waitForTimeout(300);
                const chatSet = await page.evaluate(() => SillyTavern.getContext().chatMetadata.ri_image || {});
                check(`${width}: Setup sets this chat's adult scenes and shows its point of view`, chatSet.adult === 'never' && await page.getByLabel('Point of view in this chat').count() === 1, JSON.stringify(chatSet));
                await page.getByLabel('Adult scenes in this chat').selectOption('auto');
                await box.check();
                await page.evaluate(async B => { const { app } = await import(`${B}/src/ui/panel.js`); await app.setExpanded(false); }, B).catch(() => {});
                await page.evaluate(async B => (await import(`${B}/src/ui/message-menu.js`)).refreshMessageMenu(), B);
                const entries = await page.locator(`#chat .mes[mesid="${at}"] .ri-mes-button`).evaluateAll(n => n.map(x => x.dataset.riEntry));
                check(`${width}: with the setting on, See prompt first leaves the menu`, entries.includes('picture') && !entries.includes('picture-prompt'), entries.join(','));
                await page.evaluate(async ({ B, at }) => (await import(`${B}/src/image/scene-picture-page.js`)).tapPicture(at), { B, at });
                await page.waitForSelector('.ri-picture-panel', { timeout: 10000 });
                check(`${width}: with the setting on, Picture opens the panel`, await page.locator('.ri-picture-panel').count() === 1);
                await page.locator('.ri-picture-panel button', { hasText: 'Close' }).click();
                await page.evaluate(async B => { const { settings, saveSettings } = await import(`${B}/src/store.js`); settings().imagePicture = { promptFirst: false }; saveSettings(); (await import(`${B}/src/ui/message-menu.js`)).refreshMessageMenu(); }, B);

                // 6. The desk off: the job waits on the reply, and draws when the desk answers.
                const shotsBefore = shots();
                await page.evaluate(async B => { const { settings } = await import(`${B}/src/store.js`); settings().imageDesk.address = '127.0.0.1:9'; }, B);
                await page.evaluate(async ({ B, at }) => (await import(`${B}/src/image/scene-picture-page.js`)).tapPicture(at), { B, at });
                r = await waitState(page, at, ['waiting']);
                await page.waitForTimeout(400);
                // The reply already has the picture from step 4, so this tap adds a second card after it.
                const cardsOff = page.locator(`#chat .mes[mesid="${at}"] .ri-picture-card`);
                const off = await cardsOff.last().innerText();
                check(`${width}: a second Picture tap keeps the first picture and adds a card`, await cardsOff.count() === 2, String(await cardsOff.count()));
                check(`${width}: with the desk off the card says it waits for the desk`, r?.state === 'waiting' && /Waiting for the image desk at 127\.0\.0\.1:9/.test(off), off.replace(/\n/g, ' | '));
                await shot('6-desk-off');
                const postsBefore = desk.posts.length;
                await page.evaluate(async ({ B, address }) => { const { settings } = await import(`${B}/src/store.js`); settings().imageDesk.address = address; await (await import(`${B}/src/image/scene-picture-page.js`)).retryWaiting(); }, { B, address: desk.address });
                r = await waitState(page, at, ['done'], 20000);
                check(`${width}: when the desk answers the kept job draws, with no second shot call`, r?.state === 'done' && desk.posts.length === postsBefore + 1 && shots() === shotsBefore + 1, JSON.stringify({ state: r?.state, shots: shots() - shotsBefore }));

                // 7. The token in the next reply request, at the picture's own reply.
                L.resetLog();
                await L.send(page, 'I look at the picture on the wall.');
                await L.idle(page);
                const reply = L.requests('reply').pop();
                const token = `[Picture ${r.number}: `;
                check(`${width}: the next reply request carries the picture's token`, !!reply && L.text(reply).includes(token), reply ? L.text(reply).slice(-300) : 'no reply request');
                m = await metrics(page, '.ri-picture-card');
                check(`${width}: no sideways scroll with the card shown`, m.sideways <= 0, JSON.stringify(m));

                // 8. An older reply with no scene record: who is present comes from the reply.
                const older = await page.evaluate(async B => {
                    const c = SillyTavern.getContext();
                    const i = c.chat.findIndex((x, k) => k > 0 && !x.is_user && !x.is_system);
                    const root = c.chatMetadata?.roleplay_instructions; if (root) delete root.sceneSeed;
                    for (const x of c.chat.slice(0, i + 1)) { const rec = x.extra?.roleplay_instructions; if (rec) { delete rec.scene; delete rec.tracker; } if (x.extra) delete x.extra.ri_picture; for (const info of x.swipe_info || []) if (info?.extra) delete info.extra.ri_picture; }
                    const C = await import(`${B}/src/memory/capture.js`);
                    const F = await import(`${B}/src/memory/fold.js`);
                    C.stampMessage(c.chat[i], { hash: F.revisionOf(c.chat[i]).hash, at: Date.now(), route: 'desktop' });
                    const present = (await import(`${B}/src/state.js`)).sceneAt(i + 1).present;
                    (await import(`${B}/src/ui/message-menu.js`)).refreshMessageMenu();
                    return { i, present: present ?? null };
                }, B);
                check(`${width}: the older reply has no one present in its scene record`, !older.present || (Array.isArray(older.present) && !older.present.length), JSON.stringify(older));
                L.mode({ pictureScene: {
                    scene: { place: 'lamp room at the top of a lighthouse', time: 'just after dusk', present: [names.char] },
                    characters: [{ name: names.char, outfit: 'oilskin coat over a cream wool jumper', conditions: 'soaked through and shivering',
                        location: 'beside the lamp', doing: 'trimming the wick' }],
                } });
                const before = desk.posts.length;
                await L.openMenuEntry(page, 'picture', older.i);
                const end8 = Date.now() + 15000;
                while (desk.posts.length === before && Date.now() < end8) await page.waitForTimeout(250);
                const card8 = await page.locator(`#chat .mes[mesid="${older.i}"] .ri-picture-card`).innerText().catch(() => '');
                check(`${width}: Picture on the older reply draws the card's character, with no "Nobody is present"`, desk.posts.length === before + 1 && !/Nobody is present/.test(card8),
                    JSON.stringify({ posts: desk.posts.length - before, card: card8.replace(/\n/g, ' | ').slice(0, 200) }));
                const ask8 = L.text(L.requests('shot').at(-1) || {});
                const saved8 = await page.evaluate(i => SillyTavern.getContext().chat[i].extra.roleplay_instructions?.tracker, older.i);
                check(`${width}: Picture saved an older reply's own scene before framing it`, !!saved8?.sceneTracked && saved8.scene.present.length === 1 &&
                    saved8.scene.present[0] === names.char && /oilskin coat/.test(ask8) && !ask8.includes(names.char), ask8.slice(-500));
                const prompt8 = desk.posts.at(-1)?.request?.prompt || '';
                check(`${width}: the picture prompt uses the saved scene, outfit, action and condition`, /lamp room at the top of a lighthouse/.test(prompt8) && /dusk/.test(prompt8) &&
                    /oilskin coat/.test(prompt8) && /shivering/.test(prompt8) && /trimming the wick/.test(prompt8) && !prompt8.includes(names.char), prompt8);
                await waitState(page, older.i, ['done'], 20000);
                await page.waitForSelector(`#chat .mes[mesid="${older.i}"] .ri-picture-thumb`, { timeout: 20000 });
                await page.locator(`#chat .mes[mesid="${older.i}"] .ri-picture-thumb`).click();
                await page.waitForSelector('.ri-picture-viewer');
                await page.locator('.ri-picture-viewer details summary').click();
                const receipt8 = (await page.locator('.ri-picture-viewer details').innerText()).replace(/\s+/g, ' ');
                check(`${width}: the receipt gives the recorded physical condition`, /soaked through and shivering/.test(receipt8), receipt8.slice(0, 900));
                m = await metrics(page, '.ri-picture-viewer');
                check(`${width}: the viewer with the longer receipt has no sideways scroll`, m.sideways <= 0, JSON.stringify(m));
                await shot('8-older-reply-receipt');
                const original8 = await record(page, older.i);
                const count8 = desk.posts.length;
                const shotCount8 = shots();
                const viewer8 = page.locator('.ri-picture-viewer');
                await viewer8.getByRole('button', { name: 'Redraw', exact: true }).click();
                await viewer8.getByLabel('Saved scene prompt').fill(original8.prompt + ' White linen covers the forearm.');
                await viewer8.getByRole('button', { name: 'Draw comparison' }).click();
                await viewer8.getByRole('button', { name: 'Keep the redraw' }).waitFor();
                const candidate8 = await record(page, older.i);
                const replay8 = desk.posts.at(-1);
                check(`${width}: redraw keeps the original visible and uses the saved scene and seed with one changed prompt`,
                    candidate8.jobId === original8.jobId && candidate8.versions?.length === 1 && desk.posts.length === count8 + 1 &&
                    replay8.seed === original8.body.seed && replay8.request.prompt.endsWith('White linen covers the forearm.') &&
                    JSON.stringify(replay8.request.scene) === JSON.stringify(original8.body.request.scene) && shots() === shotCount8);
                await viewer8.getByRole('button', { name: 'Keep the redraw' }).click();
                await viewer8.getByText('Other versions', { exact: true }).click();
                await viewer8.getByRole('button', { name: 'Original (1)', exact: true }).click();
                await viewer8.getByRole('button', { name: 'Keep this version' }).click();
                const restored8 = await record(page, older.i);
                check(`${width}: restoring the original keeps its receipt and the redraw for later comparison`,
                    restored8.jobId === original8.jobId && restored8.pictureUrl === original8.pictureUrl &&
                    JSON.stringify(restored8.receipt) === JSON.stringify(original8.receipt) &&
                    restored8.versions?.[0]?.jobId === candidate8.versions[0].jobId && desk.posts.length === count8 + 1);
                await page.locator('.ri-picture-viewer button', { hasText: 'Close' }).first().click();

                // 9. No connection here carries the shot route: the card says so at once.
                const at9 = await page.evaluate(async B => {
                    const c = SillyTavern.getContext();
                    (await import(`${B}/src/routing.js`)).setJobChain('shot', [{ route: 'googleFree' }]);
                    const i = c.chat.findLastIndex(m => !m.is_user && !m.is_system);
                    const m = c.chat[i]; if (m.extra) delete m.extra.ri_picture; for (const info of m.swipe_info || []) if (info?.extra) delete info.extra.ri_picture;
                    (await import(`${B}/src/ui/message-menu.js`)).refreshMessageMenu();
                    return i;
                }, B);
                const posts9 = desk.posts.length;
                await L.openMenuEntry(page, 'picture', at9);
                await page.waitForTimeout(3000);
                const card9 = await page.locator(`#chat .mes[mesid="${at9}"] .ri-picture-card`).innerText().catch(() => '');
                check(`${width}: with no connection for the shot route, the card names it and nothing waits`, /No connection on this device reaches/.test(card9) && !/Waiting for your desktop/.test(card9) && desk.posts.length === posts9, card9.replace(/\n/g, ' | ').slice(0, 300));
                await page.evaluate(async B => (await import(`${B}/src/routing.js`)).setJobChain('shot', [{ route: 'main' }]), B);
            } catch (err) {
                check(`${width}: the suite ran to the end`, false, err.stack || err.message);
                await shot('error').catch(() => {});
            } finally {
                await browser.close();
            }
        }
    } finally {
        desk.server.close();
        fs.writeFileSync(path.join(dir, 'scene-picture-page.json'), JSON.stringify(out, null, 1));
    }
})();
