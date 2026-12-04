// IG4 browser suite: Story, Characters, Character sheets on a real SillyTavern host with touch, at 523 and 1006 px.
// A fake image desk on a free port stands in for the desktop (CORS open to the host), and serves plain grey squares as its
// pictures, so nothing is drawn and no picture of anyone is made. Checks, at each width:
//   1. The page opens on a person from openPersonPage (the Characters card's Sheet button and Story World use it), with no
//      sideways scroll and every control at least 24 px.
//   2. Linking the card to Character A shows its LoRA; her edit of the look line, height and noun is kept. Then (B81) Use
//      the trained look shows, and a tap clears her look line so A's held look applies again, with nothing sent.
//   3. Create look opens one small panel with Generate; Generate sends one portrait job per candidate (four by default),
//      the candidates show, Use this face sends one views job from her pick, the views show and Approve keeps one.
//   4. Use a picture: a side character's photo under 800 px is refused with a plain message and sends nothing; a large one
//      goes to the desk, the face crop shows for her to confirm, and confirming sends one views job from that photo.
//   5. The views the desk cannot draw yet (high and low angles) show as gaps.
// Run with the host variables of tests/README.md. Screenshots go to RI_EVIDENCE or docs/ux-overhaul/audit/evidence/build/IG4.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const zlib = require('node:zlib');
const L = require('./lib.js');

const B = L.BASE;
const dir = process.env.RI_EVIDENCE || path.join(__dirname, '..', 'docs', 'ux-overhaul', 'audit', 'evidence', 'build', 'IG4');
fs.mkdirSync(dir, { recursive: true });
const out = { suite: 'tests/t_sheets_page.js', run: new Date().toISOString(), checks: [] };
const check = (name, pass, detail = '') => { out.checks.push({ name, pass: !!pass, detail: String(detail).slice(0, 400) }); console.log(pass ? 'PASS' : 'FAIL', name, detail ? `| ${String(detail).slice(0, 300)}` : ''); if (!pass) process.exitCode = 1; };

// ---------- a plain grey PNG of any size ----------
function crc32(buf) { let c = 0xffffffff; for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return (c ^ 0xffffffff) >>> 0; }
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, c]); };
function png(width, height, shade = 150) {
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
    const row = Buffer.alloc(1 + width * 3, shade); row[0] = 0;
    const raw = Buffer.concat(Array.from({ length: height }, () => row));
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// ---------- the fake desk ----------
function fakeDesk() {
    const jobs = new Map(), posts = [], uploads = [];
    let n = 0;
    const tile = png(256, 256, 120);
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
                const id = `job${++n}`;
                jobs.set(id, { id, polls: 0, views: b.request?.stage === 'views' });
                return send(202, { id, state: 'waiting', note: 'Waiting for the graphics card. A test holds it.' });
            }
            const m = url.pathname.match(/^\/api\/desk\/jobs\/(\w+)$/);
            if (m) {
                const j = jobs.get(m[1]);
                if (!j) return send(404, { error: 'No such job.' });
                if (++j.polls < 2) return send(200, { id: j.id, state: 'running', note: 'Drawing now.' });
                const steps = j.views ? ['facefront', 'facethreequarter', 'faceprofile', 'fullfront'].map(s => ({ id: s, kind: 'draw', files: [`C:/r/${j.id}_${s}.png`] })) : [{ id: 'portrait', kind: 'draw', files: [`C:/r/${j.id}_portrait.png`] }];
                return send(200, { id: j.id, state: 'done', note: 'Done.', receipt: { files: [...steps].reverse().map(s => s.files[0]), steps } });
            }
            if (url.pathname.startsWith('/api/desk/picture/') || url.pathname === '/api/desk/photo') { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(tile); }
            if (url.pathname === '/api/desk/photos/from-job') { const b = JSON.parse(body.toString()); return send(201, { photo: `desk/sheets/${b.job}_${b.file}.png` }); }
            if (url.pathname === '/api/desk/photos' && req.method === 'POST') { uploads.push({ name: url.searchParams.get('name'), size: body.length }); return send(201, { photo: `desk/${url.searchParams.get('name')}` }); }
            if (url.pathname === '/api/desk/photos/heads') return send(200, { boxes: [[150, 300, 550, 700]] });
            send(404, { error: 'Not on this fake desk.' });
        });
    });
    return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, posts, uploads, address: `127.0.0.1:${server.address().port}` })));
}

const metrics = page => page.evaluate(() => {
    const root = document.querySelector('[data-ri-sheet]')?.closest('.ri-body, #ri_root') || document.body;
    const small = [...document.querySelectorAll('[data-ri-sheet] button, [data-ri-sheet] select, [data-ri-sheet] input:not([type=file]), [data-ri-sheet] textarea, .ri-sheet-people button')]
        .filter(e => e.getClientRects().length).map(e => { const r = e.getBoundingClientRect(); return { t: e.textContent.trim() || e.getAttribute('aria-label'), w: Math.round(r.width), h: Math.round(r.height) }; })
        .filter(x => x.w < 24 || x.h < 24);
    return { sideways: document.documentElement.scrollWidth - window.innerWidth, small, width: window.innerWidth, root: !!root };
});

(async () => {
    L.sync(); L.mode({});
    const desk = await fakeDesk();
    const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'ig4-'));
    const largePhoto = path.join(tmp, 'side-photo-1000.png'), smallPhoto = path.join(tmp, 'side-photo-600.png');
    fs.writeFileSync(largePhoto, png(1000, 1200, 170));
    fs.writeFileSync(smallPhoto, png(600, 700, 170));
    try {
        for (const width of [523, 1006]) {
            const height = width < 600 ? 1021 : 909;
            const { browser, page, errors } = await L.open({ width, height, hasTouch: true, isMobile: width < 600 });
            page.setDefaultTimeout(30000);
            const shot = name => page.screenshot({ path: path.join(dir, `w${width}-${name}.png`) });
            try {
                await L.setupApi(page);
                await L.openChat(page);
                const { privatePictureFixture } = await import('./image_fixtures.js');
                const names = await page.evaluate(async ({ B, address, profile }) => {
                    const c = globalThis.SillyTavern.getContext();
                    const { settings } = await import(`${B}/src/store.js`);
                    const st = settings();
                    st.imageDesk = { ...(st.imageDesk || {}), address };
                    const { importPrivatePictureProfile } = await import(`${B}/src/image/private-profile.js`);
                    importPrivatePictureProfile(st, JSON.stringify(profile));
                    delete st.imageSheets;
                    const S = await import(`${B}/src/image/sheets.js`);
                    const { storyKey } = await import(`${B}/src/memory/capture.js`);
                    const store = S.sheetStore(st);
                    const side = S.keepPerson(store, { name: 'Mira', story: storyKey(c) });
                    S.editSheet(side, { look: 'a woman in her forties with a wiry build, short grey hair and dark brown eyes', sex: 'female', noun: 'woman' });
                    return { char: c.name2, persona: c.name1 };
                }, { B, address: desk.address, profile: privatePictureFixture() });

                // 1. The page opens on the card's person.
                await page.evaluate(async ({ B, name }) => { const m = await import(`${B}/src/image/sheets-page.js`); await m.openPersonPage(name); }, { B, name: names.char });
                await page.waitForSelector('[data-ri-sheet]');
                await page.waitForTimeout(400);
                let m = await metrics(page);
                check(`${width}: the page opens on ${names.char}, with no sideways scroll`, m.sideways <= 0, JSON.stringify(m));
                check(`${width}: every control is at least 24 px`, m.small.length === 0, JSON.stringify(m.small));
                const listed = await page.locator('.ri-sheet-people button').allTextContents();
                check(`${width}: the list holds the card, her persona and the side character`, listed.some(t => t.includes(names.char)) && listed.some(t => t.includes(names.persona)) && listed.some(t => t.includes('Mira')), listed.join(' | '));
                await shot('1-card');

                // 2. Link the card to Character A; edit the look line, height and noun.
                await page.locator('[data-ri-sheet] select').first().selectOption('A');
                await page.waitForTimeout(300);
                const chips = await page.locator('[data-ri-sheet] .ri-card-top').innerText();
                check(`${width}: linked to Character A, the sheet shows A's LoRA and no "before LoRA" mark`, /Has a LoRA \(Character A\)/i.test(chips) && !/before LoRA/i.test(chips), chips.replace(/\n/g, ' | '));
                const album = await page.locator('[data-ri-sheet] figure[data-view="facefront"] figcaption').innerText();
                check(`${width}: A's album face photo fills the face view`, /Character A face\.png/.test(album), album);
                const look = page.locator('[data-ri-sheet] textarea').first();
                await look.fill('a man in his thirties, tall and broad-shouldered, blue-grey eyes, long dirty-blond hair in braids');
                await look.dispatchEvent('change');
                await page.waitForTimeout(300);
                const cm = page.getByLabel(`${names.char} height in centimetres`);
                await cm.fill('191');
                await cm.dispatchEvent('change');
                await page.waitForTimeout(300);
                const kept = await page.evaluate(async B => { const { settings } = await import(`${B}/src/store.js`); return Object.values(settings().imageSheets.sheets).find(s => s.kind === 'character'); }, B);
                check(`${width}: her look line and height are stored and marked hers`, kept?.edited?.look && kept.heightCm === 191 && /braids/.test(kept.look), JSON.stringify({ edited: kept?.edited, cm: kept?.heightCm }));
                const help = await page.locator('[data-ri-sheet] .ri-sheet-fields').innerText();
                check(`${width}: the page says her look line stays and the height band it draws`, /Capture leaves it as you wrote it/.test(help) && /Drawn as very tall/.test(help), help.replace(/\n/g, ' | ').slice(0, 300));
                await shot('2-linked-edited');

                // 2b (B81). With her own look line on a sheet linked to A, Use the trained look shows; a tap clears her edit and
                // A's held look fills the look line again, and the button goes.
                const trained = page.locator('[data-ri-sheet] button', { hasText: 'Use the trained look' });
                check(`${width}: her own look line on a sheet linked to A offers Use the trained look`, await trained.count() === 1 && await trained.isVisible());
                const trainedBox = await trained.boundingBox();
                check(`${width}: Use the trained look is at least 24 px and inside the page width`, trainedBox && trainedBox.height >= 24 && trainedBox.width >= 24 && trainedBox.x >= 0 && trainedBox.x + trainedBox.width <= width, JSON.stringify(trainedBox));
                const tPosts = desk.posts.length;
                await trained.tap();
                await page.waitForTimeout(400);
                const back = await page.evaluate(async B => {
                    const { settings } = await import(`${B}/src/store.js`);
                    const { privatePictureProfile } = await import(`${B}/src/image/private-profile.js`);
                    const s = Object.values(settings().imageSheets.sheets).find(x => x.kind === 'character');
                    return { look: s.look, edited: !!s.edited?.look, held: privatePictureProfile().held.A.look, cm: s.heightCm };
                }, B);
                const shown = await page.locator('[data-ri-sheet] textarea').first().inputValue();
                check(`${width}: the tap clears her look line and its mark, and A's held look shows again`, back.look === '' && !back.edited && shown === back.held, JSON.stringify({ ...back, shown }));
                check(`${width}: her height stays, and the tap sends nothing to the desk`, back.cm === 191 && desk.posts.length === tPosts, JSON.stringify({ cm: back.cm, posts: desk.posts.length - tPosts }));
                check(`${width}: with the held look in use, the button is gone`, await page.locator('[data-ri-sheet] button', { hasText: 'Use the trained look' }).count() === 0);
                const said = await page.locator('#ri-sheet-status').innerText();
                check(`${width}: the page says the trained look is in use again`, /trained look again/.test(said), said);
                m = await metrics(page);
                check(`${width}: no sideways scroll after the tap`, m.sideways <= 0, JSON.stringify(m));
                await shot('2b-trained-look');

                // 3. Create look on the side character.
                await page.locator('.ri-sheet-people button', { hasText: 'Mira' }).click();
                await page.waitForTimeout(300);
                const p0 = desk.posts.length;
                await page.locator('[data-ri-sheet] button', { hasText: 'Create look' }).click();
                const panel = page.locator('.ri-sheet-panel');
                check(`${width}: Create look opens one small panel with Generate and makes no request`, await panel.isVisible() && await panel.locator('button', { hasText: 'Generate' }).count() === 1 && desk.posts.length === p0, `${desk.posts.length - p0} requests`);
                check(`${width}: the panel offers four candidates by default`, (await panel.locator('input[type=number]').inputValue()) === '4');
                await shot('3-create-look-panel');
                const before = desk.posts.length;
                await panel.locator('button', { hasText: 'Generate' }).click();
                await page.waitForFunction(() => document.querySelectorAll('[data-candidate] img').length === 4, null, { timeout: 30000 });
                const sent = desk.posts.slice(before);
                check(`${width}: Generate sent four portrait jobs at four seeds, each with Mira's look line and no name in it`, sent.length === 4 && new Set(sent.map(b => b.seed)).size === 4
                    && sent.every(b => b.function === 'new_character_sheet' && b.request.stage === 'portrait' && /short grey hair/.test(b.request.prompt) && !/Mira/.test(b.request.prompt)), JSON.stringify(sent.map(b => [b.seed, b.request.stage])));
                await page.waitForTimeout(300);
                m = await metrics(page);
                check(`${width}: with the candidates showing, still no sideways scroll and no small control`, m.sideways <= 0 && m.small.length === 0, JSON.stringify(m));
                await shot('4-candidates');
                const v0 = desk.posts.length;
                await page.locator('[data-candidate="1"] button', { hasText: 'Use this face' }).click();
                await page.waitForFunction(() => document.querySelectorAll('[data-view] img').length >= 4, null, { timeout: 30000 });
                const vj = desk.posts.slice(v0);
                check(`${width}: Use this face sent one views job starting from that candidate`, vj.length === 1 && vj[0].request.stage === 'views' && /^desk\/sheets\/job\d+_0\.png$/.test(vj[0].request.photo), JSON.stringify(vj.map(b => b.request)));
                const gaps = await page.locator('.ri-sheet-gap figcaption').allTextContents();
                check(`${width}: the high-angle and low-angle views show as gaps the desk has no step for`, gaps.length === 7 && gaps.every(t => /the desk has no step for this view yet/.test(t)), gaps.join(' | '));
                await page.locator('[data-view="facefront"] button', { hasText: 'Approve' }).click();
                await page.waitForFunction(() => document.querySelector('[data-view="facefront"] button[aria-pressed="true"]'));
                const approved = await page.evaluate(async B => { const { settings } = await import(`${B}/src/store.js`); return Object.values(settings().imageSheets.sheets).find(s => s.name === 'Mira').views.facefront; }, B);
                check(`${width}: Approve keeps the view as a photo on the desk for the sheet`, approved.approved === true && /^desk\/sheets\/job\d+_3\.png$/.test(approved.photo), JSON.stringify(approved));
                await page.locator('[data-view="facefront"]').scrollIntoViewIfNeeded();
                await shot('5-views-approved');

                // 4. Use a picture: too small, then a good one with the face crop.
                const u0 = desk.posts.length, up0 = desk.uploads.length;
                await page.locator('[data-ri-sheet] input[type=file]').setInputFiles(smallPhoto);
                await page.waitForFunction(() => /800 px/.test(document.querySelector('#ri-sheet-status')?.textContent || ''));
                const refused = await page.locator('#ri-sheet-status').innerText();
                check(`${width}: a side character's photo under 800 px is refused plainly and nothing goes to the desk`, /600 px on its short side/.test(refused) && desk.uploads.length === up0 && desk.posts.length === u0, refused);
                await page.locator('#ri-sheet-status').scrollIntoViewIfNeeded();
                await shot('6-photo-too-small');
                const ups = desk.uploads.length;
                await page.locator('[data-ri-sheet] input[type=file]').setInputFiles(largePhoto);
                await page.waitForSelector('#ri-sheet-confirm canvas', { timeout: 30000 });
                check(`${width}: a large photo goes to the desk under a name without the person's name, and the face crop shows`, desk.uploads.length === ups + 1 && !/mira/i.test(desk.uploads.at(-1).name), JSON.stringify(desk.uploads.at(-1)));
                await page.locator('#ri-sheet-confirm').scrollIntoViewIfNeeded();
                m = await metrics(page);
                check(`${width}: the face crop and its buttons fit with no sideways scroll`, m.sideways <= 0 && m.small.length === 0, JSON.stringify(m));
                await shot('7-face-crop');
                const c0 = desk.posts.length;
                await page.locator('#ri-sheet-confirm button', { hasText: 'Yes, this is the face' }).click();
                await page.waitForFunction(n => document.querySelectorAll('[data-view] img').length >= 4 && !document.querySelector('#ri-sheet-confirm canvas'), c0, { timeout: 30000 });
                await page.waitForTimeout(800);
                const cj = desk.posts.slice(c0);
                check(`${width}: confirming sends one views job from her photo`, cj.length === 1 && cj[0].request.stage === 'views' && /^desk\/sheet-[0-9a-f]{8}-\d+\.png$/.test(cj[0].request.photo), JSON.stringify(cj.map(b => b.request.photo)));
                await shot('8-views-from-photo');

                // 6. A side character can be one of hers: link Mira to Character B, then back to her own sheet.
                const sideLink = page.getByLabel('Mira is');
                await sideLink.selectOption('B');
                await page.waitForTimeout(300);
                const sideChips = await page.locator('[data-ri-sheet] .ri-card-top').innerText();
                const sideStored = await page.evaluate(async B => { const { settings } = await import(`${B}/src/store.js`); return Object.values(settings().imageSheets.sheets).find(s => s.kind === 'side' && s.name === 'Mira')?.letter; }, B);
                check(`${width}: a side character linked to Character B shows B's LoRA and keeps the letter`, /Has a LoRA \(Character B\)/i.test(sideChips) && sideStored === 'B', sideChips.replace(/\n/g, ' | '));
                const box = await page.getByLabel('Mira is').boundingBox();
                check(`${width}: the side link control is on screen`, box && box.x >= 0 && box.x + box.width <= width + 1, JSON.stringify(box));
                await page.getByLabel('Mira is').scrollIntoViewIfNeeded();
                await shot('9-side-linked-b');
                await page.getByLabel('Mira is').selectOption('');
                await page.waitForTimeout(300);
                check(`${width}: Its own sheet takes the letter off again`, !/Character B/.test(await page.locator('[data-ri-sheet] .ri-card-top').innerText()));
                check(`${width}: no page errors`, !errors.length, errors.join(' | '));
            } finally {
                await browser.close();
            }
        }
    } catch (err) {
        check('the suite ran to its end', false, err.stack || err.message);
    } finally {
        desk.server.close();
        fs.rmSync(tmp, { recursive: true, force: true });
        fs.writeFileSync(path.join(dir, 'sheets-page.json'), JSON.stringify(out, null, 1));
        const failed = out.checks.filter(c => !c.pass).length;
        console.log(`${out.checks.length - failed} of ${out.checks.length} checks passed`);
    }
})();
