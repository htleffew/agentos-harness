// B5 touch pass: the menu shell on a real SillyTavern 1.19.0 host with the mock model. Runs at 523 x 1021
// (cover screen, SillyTavern's mobile layout) and 1006 x 909 (inner screen, desktop layout) with touch input.
//
// Environment:
//   RI_HOST_URL      SillyTavern with this checkout installed (default http://127.0.0.1:8175)
//   RI_PLAYWRIGHT    path to playwright-core (default: require('playwright-core'))
//   RI_CHROME        Chrome executable
//   RI_EVIDENCE      folder for screenshots and results.json
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.RI_PLAYWRIGHT || 'playwright-core');

const HOST = process.env.RI_HOST_URL || 'http://127.0.0.1:8175';
const OUT = process.env.RI_EVIDENCE || path.join(__dirname, '../docs/ux-overhaul/audit/evidence/build/B5');
const CHROME = process.env.RI_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = '/scripts/extensions/third-party/roleplay-instructions';
const results = { host: HOST, runs: [] };

async function boot(browser, viewport) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 2.0625, hasTouch: true, isMobile: viewport.width < 1000, colorScheme: 'dark' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(HOST, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => globalThis.SillyTavern?.getContext()?.characters?.length > 0, null, { timeout: 60000 });
    await page.evaluate(async () => {
        for (const button of document.querySelectorAll('dialog[open] .popup-button-ok')) button.click();
        const host = SillyTavern.getContext();
        if (host.characterId === undefined) await host.selectCharacterById(host.characters.findIndex(item => item.name));
    });
    await page.waitForSelector('#ri_root', { state: 'attached', timeout: 30000 });
    await page.waitForTimeout(1500);
    return { page, errors };
}

const shell = page => page.evaluate(() => {
    const box = node => { if (!node) return null; const r = node.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
    const head = document.querySelector('.ri-shell-head');
    return {
        head: box(head), rows: [...head.children].map(row => box(row).h),
        top: document.querySelector('[data-ri-feature][aria-current="page"]')?.dataset.riFeature,
        nested: document.querySelector('.ri-feature-pages [aria-current="page"]')?.dataset.riPage,
        title: document.querySelector('[data-ri-heading]')?.textContent,
        pill: document.querySelector('.ri-shell-pill')?.textContent,
        help: document.querySelector('.ri-shell-help')?.textContent,
        back: document.querySelector('[data-ri-back]')?.getAttribute('aria-label') || null,
        page: document.querySelector('#ri_panel_page')?.dataset.page,
        content: box(document.querySelector('.ri-shell-page')),
    };
});

async function tap(page, selector) {
    // A background redraw can replace the page while the row is scrolled into view, which detaches the target
    // before the tap. Re-query the selector once the redraw settles, then tap the attached element.
    for (let attempt = 0; ; attempt++) {
        try {
            await page.locator(selector).first().scrollIntoViewIfNeeded();
            break;
        } catch (error) {
            if (attempt >= 5) throw error;
            await page.waitForTimeout(200);
        }
    }
    await page.locator(selector).first().tap();
    await page.waitForTimeout(250);
}

const { tapFeature: feature } = require('./lib');

async function run(browser, viewport, tag) {
    const { page, errors } = await boot(browser, viewport);
    const out = { viewport, tag };
    const shot = name => page.screenshot({ path: path.join(OUT, `${tag}-${name}.png`) });
    await page.evaluate(async BASE => {
        (await import(`${BASE}/src/ui/theme/styles.js`)).saveLook({ targets: 'compact', text: 'compact', icons: 'compact' });
        const { app } = await import(`${BASE}/src/ui/panel.js`);
        await app.setExpanded(true);
    }, BASE);
    await page.waitForTimeout(400);
    // Measure the pages once the bundled faces have loaded, so a late font swap cannot read as a sideways scroll.
    await page.evaluate(() => document.fonts?.ready);

    await feature(page,'story');
    out.compact = await shell(page);
    assert.equal(out.compact.rows.length,1);
    await page.evaluate(async BASE=>{
        const registry=await import(`${BASE}/src/ui/page-registry.js`);
        window.probeRenders=0;
        registry.registerPage({id:'unvisited-probe',label:'Unvisited probe',group:'settings',withoutChat:true,
            render:body=>{window.probeRenders++;body.append('Visible probe');}});
    },BASE);
    await tap(page,'[data-ri-search]');
    await page.fill('#ri-menu-search','Dialogue and thought attribution');
    const prepared=page.locator('.ri-shell-result').filter({hasText:'Dialogue and thought attribution'}).first();
    await prepared.waitFor();
    assert.equal(await page.evaluate(()=>window.probeRenders),0,'search never renders the probe or any other unvisited page');
    await prepared.tap();
    await page.waitForFunction(()=>document.activeElement?.tagName==='TEXTAREA');
    assert.equal(await page.evaluate(()=>window.probeRenders),0);
    await page.evaluate(async BASE=>(await import(`${BASE}/src/ui/page-registry.js`)).unregisterPage('unvisited-probe'),BASE);
    await feature(page,'story');
    const primary = await page.locator('.ri-feature-primary > button').count();
    assert.equal(primary,4);
    const power=page.getByRole('switch',{name:'Enable the extension'});
    await power.tap();
    await page.waitForFunction(()=>document.querySelector('[data-ri-saved]')?.textContent==='Settings saved');
    await power.tap();
    await shot('header-compact');
    await page.evaluate(async BASE => (await import(`${BASE}/src/ui/theme/styles.js`)).saveLook({ targets: 'comfortable',text:'comfortable',textScale:130 }), BASE);
    out.comfortable=await shell(page);
    await shot('header-comfortable');
    out.pages=[];
    for (const group of await page.locator('[data-ri-feature]').evaluateAll(nodes=>nodes.map(node=>node.dataset.riFeature))) {
        await feature(page,group);
        const options=await page.locator('.ri-feature-pages [data-ri-page]').evaluateAll(nodes=>nodes.map(node=>node.dataset.riPage));
        if (!options.length) options.push((await shell(page)).page);
        for (const id of options) {
            const target=page.locator(`.ri-feature-pages [data-ri-page="${id}"]`);
            if (await target.count()) await target.tap();
            await page.waitForTimeout(80);
            const state=await shell(page);
            assert.equal(state.page,id);
            assert.equal(state.top,group);
            assert(state.title && state.help && state.pill);
            const anatomy = await page.locator('#ri_panel_page').evaluate(node => {
                const figures = node.querySelectorAll('.ri-explainer');
                const figure = figures[0];
                const band = node.querySelector('.ri-shell-band');
                const box = node.getBoundingClientRect();
                const over = [...node.querySelectorAll('*')].map(el => ({ el, r: el.getBoundingClientRect() }))
                    .filter(x => x.r.width && x.r.right > box.right + 2)
                    .slice(0, 3).map(x => `${x.el.tagName}.${x.el.className?.baseVal || x.el.className || ''} +${Math.round(x.r.right - box.right)}px`);
                const wide = [...node.querySelectorAll('*')]
                    .filter(el => el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0)
                    .slice(0, 4).map(el => `${el.tagName}.${el.className?.baseVal || el.className || ''} ${el.scrollWidth}>${el.clientWidth}`);
                return {
                    fit: node.scrollWidth <= node.clientWidth + 2,
                    width: node.scrollWidth, client: node.clientWidth, over, wide,
                    count: figures.length,
                    hasHow: !!band?.querySelector('.ri-shell-howbtn'),
                    afterBand: !!figure && !!band && (band.compareDocumentPosition(figure) & Node.DOCUMENT_POSITION_FOLLOWING) === Node.DOCUMENT_POSITION_FOLLOWING,
                    steps: figure?.querySelectorAll('ol > li').length,
                    role: figure?.getAttribute('role'),
                    named: !!figure?.getAttribute('aria-label'),
                    hidden: [...(figure?.children || [])].every(child => child.getAttribute('aria-hidden') === 'true'),
                };
            });
            if (!anatomy.fit) await shot(`overflow-${id}`);
            assert.ok(anatomy.fit, `${group}/${id} overflows at ${viewport.width} (${anatomy.width} > ${anatomy.client}: ${anatomy.over.join('; ')}${anatomy.wide.length ? ` | wide: ${anatomy.wide.join('; ')}` : ''})`);
            // The How it works button and the explainer render together. A page with the button has exactly one
            // explainer with its steps; a page that explains itself inline (Music and its login steps) has neither.
            assert.ok(anatomy.count <= 1, `${group}/${id} shows at most one explainer`);
            if (anatomy.hasHow) {
                assert.equal(anatomy.count, 1, id);
                assert.ok(anatomy.afterBand && anatomy.named && anatomy.hidden, id);
                assert.equal(anatomy.role, 'img', id);
                assert.ok(anatomy.steps === 3 || anatomy.steps === 4, id);
            } else {
                assert.equal(anatomy.count, 0, `${id} has no How it works button and no explainer`);
            }
            out.pages.push({group,id});
        }
        await shot('feature-'+group);
    }
    await page.evaluate(async BASE => (await import(`${BASE}/src/ui/theme/styles.js`)).saveLook({ targets:'compact',text:'compact',textScale:100 }), BASE);

    // Page anatomy: the group band and the Prompts foot row.
    await feature(page, 'direction');
    out.anatomy = await page.evaluate(() => {
        const band = document.querySelector('.ri-shell-band');
        return {
            icon: band?.querySelector('.ri-shell-pageicon')?.className,
            title: band?.querySelector('[data-ri-heading]')?.textContent,
            pill: band?.querySelector('.ri-shell-pill')?.textContent,
            help: band?.querySelector('[data-ri-help-link]')?.textContent,
            description: band?.querySelector(':scope > .ri-shell-help')?.textContent,
            foot: document.querySelector('.ri-shell-foot-link')?.textContent || null,
        };
    });
    assert.match(out.anatomy.icon, /fa-compass/);
    assert.equal(out.anatomy.title, 'Random instructions');
    assert.ok(out.anatomy.pill);
    assert.equal(out.anatomy.help, 'Help');
    // The band shows the page's own help line, whatever its wording. The copy itself is checked by t_labels.
    const pageHelp = await page.evaluate(async BASE => {
        const D = await import(`${BASE}/src/ui/destinations.js`);
        return (D.pages || []).find(page => page.id === 'instructions')?.help || '';
    }, BASE);
    assert.ok(pageHelp, 'the Random instructions page has a help line');
    assert.equal(out.anatomy.description, pageHelp);
    assert.match(out.anatomy.foot, /^Prompts for this page \(\d+ customized\)$/);
    await shot('page-anatomy');
    await tap(page, '.ri-shell-foot-link');
    out.footOpens = await shell(page);
    assert.match(out.footOpens.page, /prompts$/);
    out.footList = await page.locator('.ri-prompts-home [data-ri-prompt]').count();
    assert(out.footList > 0);
    await shot('prompts-filtered');

    // Registered pages land in their nested tab: B1's Look, B3's Bar and Library and B12's Presets replace the
    // stand-ins; a fixture with no matching tab gets a nested tab of its own.
    await page.evaluate(async BASE => {
        const { registerPage } = await import(`${BASE}/src/ui/page-registry.js`);
        const page = (id, group, label) => registerPage({ id, group, label, help: `${label} fixture.`, withoutChat: true,
            render: body => body.append(Object.assign(document.createElement('p'), { id: `${id}-body`, textContent: `${label} fixture rendered` })) });
        page('b5-spend', 'setup', 'Spend');
    }, BASE);
    await feature(page, 'quick');
    out.registered = { bar: await shell(page) };
    assert.equal(out.registered.bar.page, 'quick-bar');
    await tap(page, '.ri-feature-pages [data-ri-page="quick-library"]');
    out.registered.library = (await shell(page)).page;
    assert.equal(out.registered.library, 'quick-library');
    await shot('registered-bar');
    await feature(page, 'presets');
    out.registered.presets = (await shell(page)).page;
    assert.equal(out.registered.presets, 'presets');
    await feature(page, 'appearance');
    out.registered.look = (await shell(page)).page;
    assert.equal(out.registered.look, 'look');
    await feature(page, 'settings');
    assert.equal(await page.locator('[data-ri-page="b5-spend"]').textContent(), 'Spend');
    await page.evaluate(async BASE => {
        const { unregisterPage } = await import(`${BASE}/src/ui/page-registry.js`);
        for (const id of ['b5-spend']) unregisterPage(id);
    }, BASE);

    // B86: the page's How it works button folds and unfolds its explainer, and the sub-tab row scrolls sideways.
    await feature(page, 'direction');
    const guideState = () => page.evaluate(() => {
        const button = document.querySelector('.ri-shell-howbtn');
        const guide = document.querySelector('.ri-shell-page > .ri-explainer');
        return { text: button?.textContent.trim() || '', expanded: button?.getAttribute('aria-expanded') || null,
            open: guide?.dataset.open || null,
            visibleSteps: guide ? [...guide.querySelectorAll('.ri-explainer-steps > li')].filter(li => li.getClientRects().length).length : -1 };
    });
    out.howItWorks = await guideState();
    assert.equal(out.howItWorks.text, 'How it works');
    assert.equal(out.howItWorks.expanded, 'false');
    assert.equal(out.howItWorks.open, null, 'the guide starts folded');
    assert.equal(out.howItWorks.visibleSteps, 0, 'no step is drawn while it is folded');
    await tap(page, '.ri-shell-howbtn');
    out.howItWorksOpen = await guideState();
    assert.equal(out.howItWorksOpen.expanded, 'true');
    assert.equal(out.howItWorksOpen.open, 'true');
    assert.ok(out.howItWorksOpen.visibleSteps >= 3, `the steps show (${out.howItWorksOpen.visibleSteps})`);
    await shot('how-it-works-open');
    await tap(page, '.ri-shell-howbtn');
    out.howItWorksFolded = await guideState();
    assert.equal(out.howItWorksFolded.expanded, 'false', 'a second tap folds it again');
    assert.equal(out.howItWorksFolded.visibleSteps, 0);

    // The sub-tab row keeps its own sideways scroll, so a phone never scrolls the whole page to reach a tab.
    await feature(page, 'direction');
    out.subtabs = await page.evaluate(() => {
        const row = document.querySelector('.ri-feature-pages');
        const shellPage = document.querySelector('.ri-shell-page');
        const style = row && getComputedStyle(row);
        const tabs = [...(row?.querySelectorAll('[data-ri-page]') || [])];
        const height = node => Math.round(node.getBoundingClientRect().height);
        const before = row?.scrollLeft || 0;
        if (row) row.scrollLeft = row.scrollWidth;
        return { count: tabs.length, overflowX: style?.overflowX, wrap: style?.flexWrap, direction: style?.flexDirection,
            scrolls: !!row && row.scrollWidth > row.clientWidth + 2, moved: (row?.scrollLeft || 0) - before,
            minHeight: tabs.length ? Math.min(...tabs.map(height)) : 0,
            rowFits: !!row && row.getBoundingClientRect().right <= shellPage.getBoundingClientRect().right + 2 };
    });
    assert.ok(out.subtabs.count >= 5, 'Story controls shows its nested tabs');
    assert.equal(out.subtabs.overflowX, 'auto');
    assert.equal(out.subtabs.wrap, 'nowrap');
    assert.equal(out.subtabs.direction, 'row');
    assert.ok(out.subtabs.minHeight >= 36, `tabs are at least 36 px tall (${out.subtabs.minHeight})`);
    assert.ok(out.subtabs.rowFits, 'the tab row stays inside the page');
    if (out.subtabs.scrolls) assert.ok(out.subtabs.moved > 0, 'the tab row scrolls sideways to the last tab');
    await page.evaluate(() => { const row = document.querySelector('.ri-feature-pages'); if (row) row.scrollLeft = 0; });
    const tabIds = await page.locator('.ri-feature-pages [data-ri-page]').evaluateAll(nodes => nodes.map(node => node.dataset.riPage));
    const firstTab = page.locator('.ri-feature-pages [data-ri-page]').first();
    await firstTab.focus();
    await firstTab.press('ArrowRight');
    out.subtabs.focusedAfterArrow = await page.evaluate(() => document.activeElement?.dataset?.riPage || null);
    assert.equal(out.subtabs.focusedAfterArrow, tabIds[1], 'ArrowRight moves focus to the next tab');

    // Search: SillyTavern words, landing on the control with its folds open, and a Back that names its place.
    await feature(page, 'review');
    await tap(page, '.ri-feature-pages [data-ri-page="log"]');
    out.search = {};
    const search = async (query, name, ready) => {
        if (!await page.locator('#ri-menu-search').count()) await tap(page, '[data-ri-search]');
        await page.fill('#ri-menu-search', query);
        await page.waitForTimeout(900);
        if (ready) await page.waitForFunction(re => [...document.querySelectorAll('.ri-shell-result')].some(node => new RegExp(re).test(node.innerText.replace(/\s+/g, ' '))), ready.source, { timeout: 20000 });
        const list = await page.evaluate(() => [...document.querySelectorAll('.ri-shell-result')].slice(0, 4).map(node => node.innerText.replace(/\s+/g, ' ')));
        if (name) await shot(name);
        await tap(page, '.ri-shell-result');
        await page.waitForTimeout(400);
        const landed = await page.evaluate(() => {
            const active = document.activeElement;
            return { page: document.querySelector('#ri_panel_page').dataset.page, tag: active?.tagName,
                label: active?.getAttribute('aria-label') || active?.labels?.[0]?.textContent || active?.textContent?.slice(0, 60),
                foldsOpen: (() => { const all = []; for (let d = active?.closest('details'); d; d = d.parentElement?.closest('details')) all.push(d.open); return all; })(),
                back: document.querySelector('[data-ri-back]')?.getAttribute('aria-label') || null };
        });
        return { query, list, landed };
    };
    out.search.authorsNote = await search('Author\'s Note', 'search-authors-note');
    assert.equal(out.search.authorsNote.landed.page, 'writing');
    assert.equal(out.search.authorsNote.landed.back, 'Back to Review, Request log');
    await shot('back-named');
    await tap(page, '[data-ri-back]');
    assert.equal((await shell(page)).page, 'log');
    // The pronouns and budget fields show only in V10 mode, which follows the active preset; pin it for this chat
    // so another suite's preset choice cannot hide them (the Characters page is a V10 page).
    const pinned = await page.evaluate(async BASE => {
        const { chatState } = await import(`${BASE}/src/store.js`);
        const state = chatState();
        if (!state) return false;
        state.v10 = { ...(state.v10 || {}), enabled: true };
        return true;
    }, BASE);
    assert.ok(pinned, 'a chat is open for the pronouns and budget searches');
    out.search.pronouns = await search('pronouns', 'search-pronouns');
    assert.equal(out.search.pronouns.landed.page, 'portrayal');
    assert.equal(out.search.pronouns.landed.tag, 'SELECT');
    await shot('landed-pronouns');
    out.search.budget = await search('budget');
    assert.match(out.search.budget.landed.label || '', /budget/i, JSON.stringify(out.search.budget));
    out.search.impersonate = await search('impersonate');
    out.search.summarize = await search('summarize');
    assert.equal(out.search.summarize.landed.page, 'world');
    out.search.worldInfo = await search('World Info');
    assert.equal(out.search.worldInfo.landed.page, 'books');
    out.search.quickReply = await search('QR');
    assert.equal(out.search.quickReply.landed.page, 'quick-bar');
    out.search.regenerate = await search('regenerate');
    assert.equal(out.search.regenerate.landed.page, 'quick-bar');
    assert.equal(await page.locator('#ri-menu-search').count(), 0, 'choosing the open page also closes search');
    assert.equal((await search('preset')).landed.page, 'presets');
    out.search.foldedPrompt = await search('Dialogue and thought attribution', 'search-folded', /Dialogue and thought attribution PROMPT/);
    assert.equal(out.search.foldedPrompt.landed.tag, 'TEXTAREA');
    assert(out.search.foldedPrompt.landed.foldsOpen.length && out.search.foldedPrompt.landed.foldsOpen.every(Boolean));
    await shot('landed-folded-prompt');

    // Reopening lands on the last page reached through tabs, after a cross-link and after a reload.
    await feature(page, 'review');
    await tap(page, '.ri-feature-pages [data-ri-page="log"]');
    await search('pronouns');
    await page.evaluate(async BASE => { const { app } = await import(`${BASE}/src/ui/panel.js`); await app.setExpanded(false); await app.setExpanded(true); }, BASE);
    await page.waitForTimeout(300);
    out.reopen = (await shell(page)).page;
    assert.equal(out.reopen, 'log');
    await page.waitForTimeout(1500);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#ri_root', { state: 'attached', timeout: 30000 });
    await page.waitForTimeout(1500);
    await page.evaluate(async BASE => { const { app } = await import(`${BASE}/src/ui/panel.js`); await app.setExpanded(true); }, BASE);
    await page.waitForTimeout(300);
    out.reopenAfterReload = (await shell(page)).page;
    await page.evaluate(async () => { const host = SillyTavern.getContext(); if (host.characterId === undefined) await host.selectCharacterById(host.characters.findIndex(item => item.name)); });
    await page.waitForTimeout(1500);
    out.reopenAfterChat = (await shell(page)).page;
    assert.equal(out.reopenAfterChat, 'log');
    assert.equal(out.reopenAfterReload, 'log');

    // Breadcrumbs inside a sub-view replace the in-page backs.
    const setName = await page.evaluate(async BASE => {
        const { createSet } = await import(`${BASE}/src/books.js`);
        const name = await createSet(`B5 crumbs ${Date.now() % 100000}`);
        return name;
    }, BASE);
    await feature(page, 'direction');
    await page.evaluate(async ({ BASE, setName }) => { const { app } = await import(`${BASE}/src/ui/panel.js`); app.cache = {}; await app.openPage('instructions', { editor: { view: 'set', name: setName } }); }, { BASE, setName });
    await page.waitForTimeout(900);
    const crumbState = () => page.evaluate(() => ({
        crumbs: [...document.querySelectorAll('.ri-shell-crumbs li')].map(node => node.textContent.replace(/[›\s]+/g, ' ').trim()),
        visibleInPageBacks: [...document.querySelectorAll('#ri_panel_page button')].filter(node => !node.closest('[data-ri-shell]') && /Back to/i.test(node.textContent) && node.getClientRects().length).length,
        headerBack: !!document.querySelector('[data-ri-back]'),
    }));
    out.crumbs = { set: await crumbState() };
    assert.equal(out.crumbs.set.visibleInPageBacks, 0);
    assert.equal(out.crumbs.set.crumbs[0], 'Random instructions');
    await shot('breadcrumbs-set');
    const addInstruction = page.locator('#ri_panel_page button', { hasText: /^Add (an )?instruction$/ });
    if (await addInstruction.count()) {
        await addInstruction.first().tap();
        await page.waitForTimeout(600);
        out.crumbs.edit = await crumbState();
        assert.equal(out.crumbs.edit.crumbs.length, 3);
        assert.equal(out.crumbs.edit.visibleInPageBacks, 0);
        await shot('breadcrumbs-edit');
        await page.locator('.ri-shell-crumbs button').first().tap();
        await page.waitForTimeout(300);
        if (await page.locator('dialog[open] .popup-button-ok').count()) await page.locator('dialog[open] .popup-button-ok').first().tap();
        await page.waitForTimeout(600);
    } else {
        await page.locator('.ri-shell-crumbs button').first().tap();
        await page.waitForTimeout(600);
    }
    out.crumbs.afterRoot = await page.evaluate(async BASE => (await import(`${BASE}/src/ui/panel.js`)).app.route.view, BASE);
    assert.equal(out.crumbs.afterRoot, 'sets');
    await page.evaluate(async ({ BASE, setName }) => { const { deleteSet } = await import(`${BASE}/src/books.js`); await deleteSet?.(setName); }, { BASE, setName }).catch(() => {});

    out.errors = errors;
    assert.deepEqual(errors,[],`${tag}: no browser errors`);
    results.runs.push(out);
    await page.close();
}

(async () => {
    fs.mkdirSync(OUT, { recursive: true });
    const browser = await chromium.launch({ executablePath: CHROME, headless: true });
    try {
        await run(browser, { width: 339, height: 780 }, 'w339');
        await run(browser, { width: 523, height: 1021 }, 'w523');
        await run(browser, { width: 1006, height: 909 }, 'w1006');
        // The content column at 1006 px caps at 720 px and centers.
        const last = results.runs.at(-1);
        assert(last.compact.content.w <= 720, `content ${last.compact.content.w}`);
    } finally {
        fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
        await browser.close();
    }
    console.log('menu shell touch pass: passed');
})().catch(error => { console.error(error); process.exit(1); });
