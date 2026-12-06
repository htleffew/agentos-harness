// B80 in the browser: the reply tray redesigned as an in-world status panel in the chat's story style. One fixture reply
// (invented people Hale and Marten, never her chats) carries saved records for every story card, then the tray is drawn
// in all four story styles, closed (Compact) and with each card open (Expanded), at RI_WIDTH with touch.
//   - every closed row shows its own headline (the strongest feelings as bars, the closest relationship shift, the newest
//     secret, the active thread, the latest story change, who is here with their mood); no row reads "As of reply" alone;
//   - story card labels are never uppercase and the Strip keeps its own face;
//   - Reply panel theme sets a style for this chat and restores the Setup default;
//   - every tray control is at least 44 px tall, nothing scrolls sideways, and the tray never covers the composer.
// Environment: RI_HOST_URL, RI_PLAYWRIGHT, RI_CHROME, RI_MOCK_*, RI_EVIDENCE, RI_WIDTH (default 523), RI_HEIGHT.
const L = require('./lib.js');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const WIDTH = Number(process.env.RI_WIDTH || 523);
const HEIGHT = Number(process.env.RI_HEIGHT || (WIDTH < 760 ? 1021 : 909));
const OUT = process.env.RI_EVIDENCE || path.join(__dirname, '../docs/ux-overhaul/audit/evidence/build/B80');
fs.mkdirSync(OUT, { recursive: true });
const STYLES = ['parchment', 'noir', 'scifi', 'modern'];
const OPEN = ['scene', 'characters', 'emotions', 'relationships', 'knowledge', 'plot', 'changes', 'lore', 'roast', 'plan'];
const results = { width: WIDTH, height: HEIGHT, checks: [], shots: [] };
const ok = (label, data = {}) => { results.checks.push({ label, ...data }); console.log('ok', label); };
const REPLY = '**◆ Garrison Yard, Elerian Keep** · ◷ Leafturn 28, 348, 6:40 AM · ≈ light rain, cold · ◎ Hale, Marten\n\nHale tightens the last girth strap and looks over at Marten. "We ride at the second bell," she says. Marten laughs and passes her the flask.';

(async () => {
    L.sync();
    const { browser, page, errors } = await L.open({ width: WIDTH, height: HEIGHT, hasTouch: true, isMobile: WIDTH < 760 });
    const B = L.BASE;
    const tray = '#chat .last_mes .ri-tray:not(.ri-tray-loading)';
    const shot = async (name) => {
        const file = `b80-w${WIDTH}-${name}.png`;
        await page.locator(tray).first().scrollIntoViewIfNeeded();
        await page.screenshot({ path: path.join(OUT, file) });
        results.shots.push(file);
    };
    const fullCompactShot=async style=>{
        const original=page.viewportSize();
        const height=await page.locator(tray).evaluate(node=>Math.ceil(node.getBoundingClientRect().height)+450);
        try {
            await page.setViewportSize({...original,height:Math.max(original.height,height)});
            await page.locator(tray).evaluate(node=>node.scrollIntoView({block:'center'}));
            await page.screenshot({path:path.join(OUT,`blend-${WIDTH}-${style}.png`)});
        } finally { await page.setViewportSize(original); }
    };
    await L.setupApi(page);
    await page.evaluate(async BASE => {
        const S = await import(`${BASE}/src/store.js`);
        S.settings().enabled = true;
        S.settings().showUnder = 'off';
        S.saveSettings();
    }, B);
    await L.openChat(page);
    await page.evaluate(async BASE => {
        const V = await import(`${BASE}/src/v10.js`), S = await import(`${BASE}/src/store.js`);
        V.prefs().enabled = true;
        (await import(`${BASE}/src/story-style.js`)).setDefaultStoryStyle('modern');
        V.prefs().modules = { ...(V.prefs().modules || {}), state: true, emotions: true, relationships: true, knowledge: true, plots: true, worldEvents: true, roast: true };
        // Every story card in the tray, so each style is seen with each card.
        const T = await import(`${BASE}/src/ui/tray-settings.js`), C = await import(`${BASE}/src/cards/catalog.js`);
        let config = T.trayCardConfig();
        for (const id of ['scene', 'characters', 'emotions', 'relationships', 'knowledge', 'plot', 'changes', 'lore', 'roast', 'plan']) config = C.setMode(config, id, 'tray');
        config = C.setOn(config, 'knowledge:secrets', true);
        for (const key of ['relationships.level', 'relationships.change', 'characters.thoughts', 'characters.outfit', 'characters.holding', 'scene.environment', 'scene.ambient']) config = C.setOn(config, key, true);
        T.saveCardConfig(config);
        S.saveChatState();
    }, B);
    L.mode({ reply: REPLY });
    await L.send(page, 'I check my own saddle and nod to them both.');
    await L.send(page, 'Ready. Let us go.');
    await page.waitForSelector(tray, { timeout: 30000 });
    await page.waitForFunction(() => !document.querySelector('#chat .ri-tray-loading'), null, { timeout: 30000 }).catch(() => {});

    // The fixture records, on the last two replies, as capture and filing save them.
    await page.evaluate(async BASE => {
        const host = SillyTavern.getContext();
        const { KEY } = await import(`${BASE}/src/st.js`);
        const replies = host.chat.map((m, i) => [m, i]).filter(([m, i]) => !m.is_user && i > 0);
        const [earlier, latest] = replies.slice(-2).map(([m]) => (m.extra ||= {})[KEY] ||= {});
        earlier.v10Changes = [
            { kind: 'emotion', id: 'hale-feelings', subject: 'Hale', axes: { happy: 3, angry: 4, scared: 4, energy: 6 } },
            { kind: 'knowledge', id: 'hale-knows-seal', subject: 'Hale', text: 'Marten carries the steward\'s seal' },
            { kind: 'fact', id: 'east-gate', text: 'The east gate is barred after dark' },
        ];
        latest.v10Changes = [
            { kind: 'emotion', id: 'hale-feelings', subject: 'Hale', text: 'Tight with worry under a calm face.', axes: { happy: 2, angry: 6, sad: 1, scared: 4, energy: 3, pain: 2, arousal: 0, intoxication: 0 }, outward: 'Short answers, hands busy with the straps', counterweight: 'Fond of Marten' },
            { kind: 'emotion', id: 'marten-feelings', subject: 'Marten', axes: { happy: 7, angry: 0, sad: 0, scared: 1, energy: 8, pain: 0, arousal: 1, intoxication: 3 } },
            { kind: 'relationship', id: 'hale-marten', subject: 'Hale', other: 'Marten', level: 6, change: { delta: 2, reason: 'he took the night watch for her' }, text: 'Old comrades; she trusts him with her back.' },
            { kind: 'arc', id: 'reach-the-ford', text: 'Reach the ford before the column', subject: 'Hale', status: 'open' },
            { kind: 'fact', id: 'second-bell', text: 'The column rides at the second bell' },
        ];
        latest.tracker = {
            scene: { environment: 'Wet straw, torchlight on the wall, the gate bell ringing the hour', ambient: ['stable hands', 'two sentries'] },
            characters: [{ name: 'Hale', doing: 'checking the girth straps', heart: 'wary', outfit:'Green riding coat, left sleeve pinned.' },
                { name: 'Marten', doing: 'passing the flask', heart: 'cheerful', outfit:'Rain-darkened cape.' }],
            knowledge: { secrets: ['The steward forged the muster roll | owner: Marten | known: Hale'] },
        };
        latest.v10Lore = ['Elerian Keep', 'The Marcher Lords', 'Garrison customs', 'Leafturn', 'The east gate', 'Horses of the march'].map((title, uid) => ({ title, book: 'Elerian Keep', uid, role: 'Base World', confirmed: true }));
        latest.roast = '*Marten*, a man who has never once ridden at the second bell, promises to ride at the second bell.';
        latest.v10Plan = 'Keep the scene in the yard; let Marten tease and Hale deflect; end on the bell.';
        // The open cards read the chat's Story World book as it stood at the reply, so the same records go there too,
        // as filing writes them (worldflow.js): one entry per record, its data the record with the reply it came from.
        const V = await import(`${BASE}/src/v10.js`), W = await import(`${BASE}/src/world.js`), St = await import(`${BASE}/src/st.js`);
        const world = await V.ensureWorld();
        const data = await St.loadBook(world) || { entries: {} };
        const newer = new Set(latest.v10Changes.map(record => record.id));
        for (const [rec, list] of [[earlier, earlier.v10Changes.filter(record => !newer.has(record.id))], [latest, latest.v10Changes]]) {
            if (!rec.time) rec.time = String(Date.now() + Math.random());
            for (const record of list) {
                const entry = W.newWorldEntry(data, record.kind === 'seed' ? 'payoff' : record.kind);
                entry.name = record.id;
                entry.auto = true;
                entry.fields.data = JSON.stringify({ ...record, source: rec.time });
                W.writeWorldEntry(data, entry, world);
            }
        }
        await St.saveBook(world, data);
        const sent = await import(`${BASE}/src/ui/sent.js`);
        for (const node of document.querySelectorAll('.ri-tray')) node.dataset.stamp = '';
        sent.refreshUnderReplies();
    }, B);
    await page.waitForTimeout(800);

    const setStyle = async id => {
        await page.evaluate(async ({ BASE, id }) => (await import(`${BASE}/src/story-style.js`)).setChatStoryStyle(id), { BASE: B, id });
        await page.waitForFunction(({ sel, id }) => document.querySelector(sel)?.dataset.riStoryStyle === id, { sel: tray, id }, { timeout: 8000 });
        await page.waitForTimeout(300);
    };
    const view = async name => {
        const current = await page.evaluate(sel => document.querySelector(sel)?.dataset.view, tray);
        if (current !== name) await page.locator(`${tray} .ri-tray-view[aria-label="${name[0].toUpperCase()}${name.slice(1)}"]`).tap();
        await page.waitForFunction(({ sel, name }) => document.querySelector(sel)?.dataset.view === name, { sel: tray, name }, { timeout: 8000 });
        await page.waitForTimeout(250);
    };
    const touchAndLayout = async label => {
        const out = await page.evaluate(sel => {
            const root = document.querySelector(sel);
            const compact=root.dataset.view==='compact';
            const small = [...root.querySelectorAll('button, summary, a, [role="tab"]')].filter(el => el.offsetParent && (el.getBoundingClientRect().height < 44 || compact && el.getBoundingClientRect().width < 44))
                .map(el => `${el.className || el.tagName} ${Math.round(el.getBoundingClientRect().height)}`);
            const edge = root.getBoundingClientRect().right + 1;
            const past = [...root.querySelectorAll('*')].filter(el => el.offsetParent && el.getBoundingClientRect().right > edge)
                .slice(0, 3).map(el => `${el.className || el.tagName} ${Math.round(el.getBoundingClientRect().right)}`);
            const tabs = root.querySelector('.ri-tray-chips');
            const tabsOverflow = tabs && tabs.scrollWidth > tabs.clientWidth + 1;
            const wide = tabsOverflow || document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 || past.length
                ? past.join(', ') || (tabsOverflow ? 'card tabs' : 'page') : false;
            const form = document.querySelector('#send_form').getBoundingClientRect();
            const at = document.elementFromPoint(form.left + form.width / 2, form.top + Math.min(20, form.height / 2));
            const covered = !!at?.closest('.ri-tray');
        return { small, wide, covered, trayWidth:Math.round(root.getBoundingClientRect().width),
            targetMin:Math.min(...[...root.querySelectorAll('button,summary')].filter(el=>el.offsetParent).map(el=>{const r=el.getBoundingClientRect();return Math.round(compact ? Math.min(r.width,r.height) : r.height);})) };
        }, tray);
        assert.deepEqual(out.small, [], `${label}: every control is at least 44 px tall`);
        assert.equal(out.wide, false, `${label}: nothing scrolls sideways`);
        assert.equal(out.covered, false, `${label}: the tray never covers the composer`);
        (results.layout ||= []).push({label,...out});
    };

    // ---- the closed rows: real headlines, story faces, no filler ----
    await setStyle('parchment');
    await view('compact');
    const rows = await page.evaluate(sel => [...document.querySelectorAll(`${sel} .ri-tray-line`)].map(line => ({
        card: line.parentElement.dataset.card,
        label: line.querySelector('.ri-tray-line-label').textContent,
        value: line.querySelector('.ri-tray-line-value').textContent.replace(/\s+/g, ' ').trim(),
        bars: line.querySelectorAll('.ri-c-bar-fill').length,
        transform: getComputedStyle(line.querySelector('.ri-tray-line-label')).textTransform,
        face: getComputedStyle(line.querySelector('.ri-tray-line-label')).fontFamily,
    })), tray);
    results.rows = rows;
    const row = id => rows.find(item => item.card === id) || {};
    assert.match(row('emotions').value, /Hale.*Angry.*6/, 'Emotions: the strongest feelings');
    assert.ok(row('emotions').bars >= 3, 'drawn as bars');
    assert.match(row('relationships').value, /Hale → Marten/, 'Relationships: the closest shift');
    assert.match(row('relationships').value, /night watch/, 'with its reason');
    assert.match(row('knowledge').value, /steward forged the muster roll/, 'Knowledge: the newest secret');
    assert.match(row('plot').value, /Reach the ford/, 'Plot: the active thread');
    assert.match(row('changes').value, /second bell/, 'Story changes: the latest change');
    const hale=page.locator(`${tray} .ri-blend-person[data-cast-name="Hale"]`);
    const marten=page.locator(`${tray} .ri-blend-person[data-cast-name="Marten"]`);
    assert.match(await hale.locator('summary').innerText(), /Hale[\s\S]*wary[\s\S]*Energy 3 · Scared 4/);
    assert.match(await marten.locator('summary').innerText(), /Marten[\s\S]*cheerful/);
    await hale.locator('.ri-blend-outfit').waitFor();
    assert.match(await hale.innerText(), /Green riding coat/);
    assert.equal(await hale.locator('[data-meter]').count(),8);
    assert.equal(await hale.locator('[data-meter="angry"] .ri-blend-delta').textContent(),'+2');
    assert.equal(await hale.locator('[data-meter="energy"] .ri-blend-delta').textContent(),'-3');
    assert.equal(await hale.locator('[data-meter="arousal"] .ri-blend-score').textContent(),'0');
    const beforeCastTaps = L.requests().length;
    // Every cast tile starts open, so a tap closes one. Hale closes; Marten closes and opens again.
    await hale.locator('summary').tap();
    await marten.locator('summary').tap();
    await marten.locator('summary').tap();
    await marten.locator('.ri-blend-outfit').waitFor();
    assert.equal(await hale.locator('.ri-blend-outfit').isVisible(),false);
    await page.locator(`${tray} .ri-blend-panels [data-card="plot"] button`).tap();
    await page.locator(`${tray}[data-selected="plot"] .ri-tray-panel`).waitFor();
    await view('compact');
    assert.equal(await marten.locator('.ri-blend-outfit').isVisible(),true);
    assert.equal(await hale.locator('.ri-blend-outfit').isVisible(),false);
    await marten.locator('summary').tap();
    await hale.locator('summary').tap();
    assert.equal(L.requests().length, beforeCastTaps, 'cast and story panel taps make no model requests');
    assert.match(row('lore').value, /6.*Elerian Keep/, 'World Info: count and entries');
    for (const item of rows) {
        assert.doesNotMatch(item.value, /^As of reply \d+$/, `${item.card} is never the filler alone`);
        assert.notEqual(item.transform, 'uppercase', `${item.card} label is not uppercase`);
    }
    assert.match(rows[0].face, /Garamond/, 'Parchment labels in the serif');
    const banner = await page.locator(`${tray} .ri-tray-banner`).innerText();
    assert.match(banner, /Garrison Yard, Elerian Keep/);
    assert.match(banner, /Leafturn 28/);
    const strip = await page.evaluate(sel => getComputedStyle(document.querySelector(`${sel} .ri-tray-summary`)).fontFamily, tray);
    assert.match(strip, /system-ui|Segoe UI/, 'the Strip keeps the reading face');
    ok('closed rows carry real headlines in the story face', { rows: rows.map(item => `${item.label}: ${item.value}`) });

    // ---- every style, closed and each card open ----
    for (const style of STYLES) {
        await setStyle(style);
        await view('compact');
        await touchAndLayout(`${style} compact`);
        if (style==='parchment') {
            const colors=await page.locator(`${tray} [data-card="lore"] .ri-c-chip`).first().evaluate(el=>{
                const rgb=key=>getComputedStyle(el)[key].match(/[\d.]+/g).slice(0,3).map(Number);
                return {ink:rgb('color'),paper:rgb('backgroundColor')};
            });
            const lum=rgb=>rgb.map(k=>{const n=k/255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4}).reduce((s,n,i)=>s+n*[.2126,.7152,.0722][i],0);
            const pair=[lum(colors.ink),lum(colors.paper)].sort((a,b)=>a-b);
            results.chipContrast=(pair[1]+.05)/(pair[0]+.05);
            assert.ok(results.chipContrast>=4.5,'World Info chips remain readable on light paper');
        }
        await fullCompactShot(style);
        await shot(`${style}-closed`);
        await view('expanded');
        const names = await page.evaluate(async ({ BASE, ids }) => { const C = await import(`${BASE}/src/cards/catalog.js`); return ids.map(id => C.cardById(id)?.label || id); }, { BASE: B, ids: OPEN });
        for (const [i, card] of OPEN.entries()) {
            const chip = page.locator(`${tray} .ri-tray-chip`).filter({ hasText: new RegExp(`^\\s*${names[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`) }).first();
            if (!await chip.count()) continue;
            await chip.scrollIntoViewIfNeeded();
            await chip.tap();
            await page.waitForTimeout(450);
            const labels = await page.evaluate(sel => [...document.querySelectorAll(`${sel} .ri-tray-panel :is(.ri-c-label, .ri-c-head, .ri-tray-card-title)`)].map(el => getComputedStyle(el).textTransform), `${tray}`);
            assert.ok(!labels.includes('uppercase'), `${style} ${card}: no uppercase labels in the open card`);
            await touchAndLayout(`${style} ${card}`);
            await shot(`${style}-open-${card}`);
        }
        ok(`${style}: closed and every card open`);
    }

    await view('compact');
    await page.evaluate(async ({B,tray})=>{
        const {settings}=await import(`${B}/src/store.js`);
        Object.assign(settings().tray,{cardText:'comfortable',cardTextScale:130});
        document.querySelector(tray).dataset.stamp='';
        (await import(`${B}/src/ui/sent.js`)).refreshUnderReplies();
    },{B,tray});
    await page.waitForFunction(sel=>document.querySelector(sel)?.style.getPropertyValue('--ri-card-text-scale')==='1.3',tray);
    await touchAndLayout('comfortable text at 130%');
    await view('expanded');
    await L.openPanel(page, 'look-story-style');
    const appearance = page.locator('#ri-story-style');
    const noir = appearance.locator('.ri-style-grid').nth(1).locator('.ri-style-sample[data-style="noir"]');
    await noir.scrollIntoViewIfNeeded();
    await noir.tap();
    await page.waitForFunction(sel => document.querySelector(sel)?.dataset.riStoryStyle === 'noir', tray);
    assert.equal(await page.evaluate(() => SillyTavern.getContext().chatMetadata.roleplay_instructions.storyStyle), 'noir', 'the picker saves the choice');
    const useDefault = appearance.getByRole('button', { name: 'Use Setup default', exact: true });
    await useDefault.scrollIntoViewIfNeeded();
    await useDefault.tap();
    await page.waitForFunction(sel => document.querySelector(sel)?.dataset.riStoryStyle === 'modern', tray);
    assert.equal(await page.evaluate(() => SillyTavern.getContext().chatMetadata.roleplay_instructions.storyStyle), undefined, 'the reset clears the chat choice');
    await page.getByRole('button', { name: 'Close full screen', exact: true }).tap();
    await touchAndLayout('Expanded after restoring the Setup default');
    await view('compact');
    await shot('setup-default');
    ok('Reply panel theme sets and clears a chat style');

    assert.deepEqual(errors.filter(line => !/ResizeObserver|net::ERR/.test(line)), [], 'no page errors');
    fs.writeFileSync(path.join(OUT, `b80-w${WIDTH}-results.json`), JSON.stringify(results, null, 2));
    console.log(`PASS t_tray_styles_host ${WIDTH}: ${results.checks.length} checks, ${results.shots.length} screenshots`);
    await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
