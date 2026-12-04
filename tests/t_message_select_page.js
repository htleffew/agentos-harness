// B75 browser suite: hide and show several messages at once, on a real SillyTavern host with touch at 523 and 1006 px.
// Made-up chat only; the replies come from tests/mock.js. Checks, at each width:
//   1. Select messages in a message's menu starts selection with that message ticked: a 44 px box on every message and
//      the bar above the composer with the count, All, None, Hide, Show and Done.
//   2. Tapping a message or its box ticks and unticks it; None clears; All ticks every message in the chat.
//   3. Hide on All: every message but SillyTavern's notice gets is_system and the greyed look, the notice is left as it is
//      and counted in the note, and the chat is saved once. Show on All brings them back.
//   4. Every control at least 44 px, the bar and boxes cover nothing, no sideways scroll; screenshots.
//   5. Two hidden player messages are left out of the next reply request (the mock's request log), and Done removes the
//      boxes and the bar.
//   6. The Select messages quick action from the bar's More list starts with nothing ticked; Escape ends it.
//   7. A chat change ends selection.
// No model call comes from any of it: the mock log holds only the reply requests the suite sends.
// Run with the host variables of tests/README.md. Screenshots go to RI_EVIDENCE or docs/ux-overhaul/audit/evidence/build/B75.
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib.js');

const B = L.BASE;
const dir = process.env.RI_EVIDENCE || path.join(__dirname, '..', 'docs', 'ux-overhaul', 'audit', 'evidence', 'build', 'B75');
fs.mkdirSync(dir, { recursive: true });
const out = { suite: 'tests/t_message_select_page.js', run: new Date().toISOString(), checks: [] };
const check = (name, pass, detail = '') => { out.checks.push({ name, pass: !!pass, detail: String(detail).slice(0, 400) }); console.log(pass ? 'PASS' : 'FAIL', name, detail ? `| ${String(detail).slice(0, 300)}` : ''); if (!pass) process.exitCode = 1; };

const LINES = ['I open the blue door of the boathouse.', 'I count the oars on the wall.', 'I ask Vesk about the lantern.'];
const BAR = '#ri_select_bar';

// Every control in the bar and every box: size, overlap with any other control and with the composer, sideways scroll.
const layout = page => page.evaluate(BAR => {
    const rect = e => e.getBoundingClientRect();
    const seen = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
    const hit = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    const ours = [...document.querySelectorAll(`${BAR} button, #chat .ri-select-box`)].filter(seen);
    const small = ours.map(e => ({ t: (e.textContent.trim() || e.getAttribute('aria-label')).slice(0, 30), w: Math.round(rect(e).width), h: Math.round(rect(e).height) })).filter(x => x.w < 44 || x.h < 44);
    const covered = [];
    for (const box of document.querySelectorAll('#chat .ri-select-box')) {
        if (!seen(box)) continue;
        const others = [...box.closest('.mes').querySelectorAll('.mes_button, .extraMesButtonsHint, .swipe_left, .swipe_right, .avatar, .ch_name, .mes_text, a, button')].filter(e => e !== box && !box.contains(e) && seen(e));
        for (const other of others) if (hit(rect(box), rect(other))) covered.push(`${box.getAttribute('aria-label')} over ${other.className || other.tagName}`);
    }
    const bar = document.querySelector(BAR);
    for (const sel of ['#send_form', '#ri_composer_bar', '#send_textarea']) {
        const node = document.querySelector(sel);
        if (bar && node && seen(node) && hit(rect(bar), rect(node))) covered.push(`bar over ${sel}`);
    }
    const b = bar && rect(bar);
    return { sideways: document.documentElement.scrollWidth - window.innerWidth, small, covered: covered.slice(0, 10), controls: ours.length,
        barInView: !!b && b.top >= 0 && b.bottom <= innerHeight + 1 };
}, BAR);
const state = page => page.evaluate(async B => {
    const S = (await import(`${B}/src/ui/message-select.js`)).selectionState();
    const chat = SillyTavern.getContext().chat;
    return { ...S, length: chat.length, hidden: chat.map(m => !!m.is_system), boxes: document.querySelectorAll('#chat .ri-select-box').length,
        rendered: document.querySelectorAll('#chat .mes[mesid]').length, bar: !!document.querySelector('#ri_select_bar'),
        count: document.querySelector('#ri_select_bar .ri-select-count')?.textContent || '', note: document.querySelector('#ri_select_bar .ri-select-note')?.textContent || '',
        attrs: [...document.querySelectorAll('#chat .mes[mesid]')].map(n => n.getAttribute('is_system')) };
}, B);
const tapButton = (page, key) => page.locator(`${BAR} [data-ri-select="${key}"]`).tap();

(async () => {
    L.sync(); L.mode({});
    for (const width of [523, 1006]) {
        const height = width < 600 ? 1021 : 909;
        const { browser, page, errors } = await L.open({ width, height, hasTouch: true, isMobile: width < 600 });
        page.setDefaultTimeout(30000);
        const shot = name => page.screenshot({ path: path.join(dir, `w${width}-${name}.png`) });
        let saves = 0;
        page.on('request', request => { if (request.method() === 'POST' && /\/api\/chats\/save/.test(request.url())) saves++; });
        try {
            await L.setupApi(page);
            await L.openChat(page);
            for (const line of LINES) await L.send(page, line);
            // A notice of SillyTavern's own, as the narrator writes it.
            await L.slash(page, '/sys The tide turns in the dark.');
            await page.waitForTimeout(800);
            const notice = await page.evaluate(() => SillyTavern.getContext().chat.findLastIndex(m => m.extra?.type));
            check(`${width}: the chat holds a SillyTavern notice`, notice > 0, String(notice));
            const noticeBefore = await page.evaluate(i => ({ ...SillyTavern.getContext().chat[i] }), notice);
            await page.evaluate(async B => (await import(`${B}/src/ui/message-menu.js`)).refreshMessageMenu(), B);
            const users = await page.evaluate(lines => lines.map(line => SillyTavern.getContext().chat.findIndex(m => m.is_user && m.mes === line)), LINES);
            const entries = await page.evaluate(() => [...document.querySelectorAll('#chat .mes[mesid]')].map(n => ({ id: Number(n.getAttribute('mesid')),
                select: !!n.querySelector('.ri-mes-button[data-ri-entry="select"]') })));
            check(`${width}: every message but the notice has Select messages in its menu`, entries.every(e => e.select === (e.id !== notice)), JSON.stringify(entries));
            L.resetLog();

            // 1. From the menu, with that message ticked.
            await L.openMenuEntry(page, 'select', users[1]);
            await page.waitForSelector(BAR);
            let s = await state(page);
            check(`${width}: Select messages in a message's menu starts selection with that message ticked`, s.on && JSON.stringify(s.ticked) === JSON.stringify([users[1]]) && s.count === '1 selected', JSON.stringify(s));
            check(`${width}: every message shows a box`, s.boxes === s.rendered && s.rendered === s.length, `${s.boxes} boxes, ${s.rendered} rendered, ${s.length} in the chat`);
            const labels = await page.locator(`${BAR} button`).allTextContents();
            check(`${width}: the bar holds All, None, Hide, Show and Done`, labels.join(',') === 'All,None,Hide,Show,Done', labels.join(','));
            let m = await layout(page);
            check(`${width}: every box and bar control is at least 44 px, nothing covered, no sideways scroll`, m.small.length === 0 && m.covered.length === 0 && m.sideways <= 0 && m.barInView, JSON.stringify(m));
            await shot('1-started');

            // 2. Tapping a message or its box; None; All.
            await page.locator(`#chat .mes[mesid="${users[2]}"] .mes_text`).tap();
            s = await state(page);
            check(`${width}: tapping a message ticks it`, s.ticked.includes(users[2]) && s.count === '2 selected', JSON.stringify(s.ticked));
            await page.locator(`#chat .mes[mesid="${users[2]}"] .ri-select-box`).tap();
            s = await state(page);
            check(`${width}: tapping its box unticks it`, !s.ticked.includes(users[2]) && s.count === '1 selected', JSON.stringify(s.ticked));
            await tapButton(page, 'none');
            s = await state(page);
            const disabled = await page.evaluate(BAR => ['none', 'hide', 'show'].map(k => document.querySelector(`${BAR} [data-ri-select="${k}"]`).disabled), BAR);
            check(`${width}: None clears every tick and Hide and Show wait for one`, s.ticked.length === 0 && s.count === '0 selected' && disabled.every(Boolean), JSON.stringify({ s: s.ticked, disabled }));
            await tapButton(page, 'all');
            s = await state(page);
            check(`${width}: All ticks every message in the chat`, s.ticked.length === s.length && s.count === `${s.length} selected`, `${s.count} of ${s.length}`);
            await shot('2-all');

            // 3. Hide on All, then Show on All.
            const savesBefore = saves;
            await tapButton(page, 'hide');
            await page.waitForTimeout(1500);
            s = await state(page);
            const others = s.hidden.filter((_, i) => i !== notice);
            const noticeAfter = await page.evaluate(i => ({ ...SillyTavern.getContext().chat[i] }), notice);
            const changed = s.length - 1;
            check(`${width}: Hide sets is_system on every ticked message but the notice, and the screen greys them as SillyTavern does`,
                others.every(Boolean) && s.attrs.filter((_, i) => i !== notice).every(a => a === 'true'), JSON.stringify({ hidden: s.hidden, attrs: s.attrs }));
            check(`${width}: the notice is left as it is`, noticeAfter.is_system === noticeBefore.is_system && noticeAfter.extra?.type === noticeBefore.extra?.type, JSON.stringify({ before: noticeBefore.is_system, after: noticeAfter.is_system }));
            check(`${width}: the note says what happened and counts the notice`, s.note === `Hid ${changed} messages. 1 SillyTavern notice was left as it is.`, s.note);
            check(`${width}: the chat is saved once`, saves - savesBefore === 1, String(saves - savesBefore));
            const ghost = await page.evaluate(id => { const n = document.querySelector(`#chat .mes[mesid="${id}"] .mes_ghost`); return n ? getComputedStyle(n).display : 'none'; }, users[0]);
            check(`${width}: a hidden message shows SillyTavern's hidden mark`, ghost !== 'none', ghost);
            m = await layout(page);
            check(`${width}: with messages hidden, controls stay 44 px, nothing covered, no sideways scroll`, m.small.length === 0 && m.covered.length === 0 && m.sideways <= 0, JSON.stringify(m));
            await shot('3-hidden');
            const savesShow = saves;
            await tapButton(page, 'show');
            await page.waitForTimeout(1500);
            s = await state(page);
            check(`${width}: Show on All brings every message back but leaves the notice`, s.hidden.filter((_, i) => i !== notice).every(h => !h) && s.note === `Showed ${changed} messages. 1 SillyTavern notice was left as it is.` && saves - savesShow === 1,
                JSON.stringify({ hidden: s.hidden, note: s.note, saves: saves - savesShow }));
            await tapButton(page, 'show');
            await page.waitForTimeout(500);
            s = await state(page);
            check(`${width}: Show again says they were already shown`, s.note === `No message was shown. ${changed} were already shown. 1 SillyTavern notice was left as it is.`, s.note);

            // 5. Two hidden player messages leave the next request; Done ends selection.
            await tapButton(page, 'none');
            for (const id of [users[0], users[1]]) await page.locator(`#chat .mes[mesid="${id}"] .ri-select-box`).tap();
            await tapButton(page, 'hide');
            await page.waitForTimeout(1200);
            s = await state(page);
            check(`${width}: Hide on two ticked messages hides those two`, s.note === 'Hid 2 messages.' && s.hidden[users[0]] && s.hidden[users[1]] && !s.hidden[users[2]], JSON.stringify({ note: s.note, hidden: s.hidden }));
            await shot('5-two-hidden');
            await tapButton(page, 'done');
            s = await state(page);
            check(`${width}: Done removes the boxes and the bar`, !s.on && !s.bar && s.boxes === 0, JSON.stringify(s));
            await L.send(page, 'I listen to the rain.');
            const reply = L.requests('reply').pop();
            const sent = reply ? L.text(reply) : '';
            check(`${width}: the hidden messages are left out of the next request`, !!reply && !sent.includes(LINES[0]) && !sent.includes(LINES[1]) && sent.includes(LINES[2]) && sent.includes('I listen to the rain.'),
                reply ? sent.slice(-400) : 'no reply request');
            const calls = L.requests('all').map(r => r.kind);
            check(`${width}: selecting, hiding and showing made no model call`, calls.filter(k => k === 'reply').length === 1, calls.join(','));

            // 6. From the bar's More list, nothing ticked; Escape ends it.
            const folded = page.getByRole('button', { name: 'Open quick actions', exact: true });
            if (await folded.isVisible().catch(() => false)) await folded.tap();
            await page.getByRole('toolbar', { name: 'Quick actions' }).getByRole('button', { name: 'More quick actions', exact: true }).tap();
            await page.getByRole('button', { name: 'Select messages, runs in code', exact: true }).tap();
            await page.waitForSelector(BAR);
            s = await state(page);
            check(`${width}: the Select messages quick action starts selection with nothing ticked`, s.on && s.ticked.length === 0 && s.count === '0 selected' && s.boxes === s.rendered, JSON.stringify(s));
            m = await layout(page);
            check(`${width}: from the bar, controls stay 44 px, nothing covered, no sideways scroll`, m.small.length === 0 && m.covered.length === 0 && m.sideways <= 0, JSON.stringify(m));
            await shot('6-from-bar');
            await page.keyboard.press('Escape');
            s = await state(page);
            check(`${width}: Escape ends selection`, !s.on && !s.bar && s.boxes === 0, JSON.stringify(s));

            // 7. A chat change ends selection.
            await L.openMenuEntry(page, 'select', users[2]);
            await page.waitForSelector(BAR);
            await L.openChat(page);
            await page.waitForTimeout(800);
            s = await state(page);
            check(`${width}: a chat change ends selection`, !s.on && !s.bar && s.boxes === 0, JSON.stringify(s));
            check(`${width}: no page errors`, errors.length === 0, errors.join(' | '));
        } catch (err) {
            check(`${width}: the suite ran to the end`, false, err.stack || err.message);
            await shot('error').catch(() => {});
        } finally {
            await browser.close();
        }
    }
    fs.writeFileSync(path.join(dir, 'message-select-page.json'), JSON.stringify(out, null, 1));
})();
