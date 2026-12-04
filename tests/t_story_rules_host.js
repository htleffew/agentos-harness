// B41 on a real SillyTavern host with the mock model: a story rule fires from a captured Angry meter (B76), its private
// direction reaches the request, the firing is stored with the reply on its swipe, a swipe away and a delete take it back
// so a once-only rule fires again, the page lists the rule on Direction, Random sets with a link from Story, Characters,
// and the rules add no model call. B76: the value list holds the eight meters in two groups, an old fury rule reads Angry,
// an old rule on a value no longer tracked shows Edit and Delete and never fires, and the Emotions card shows the eight
// meters with their meanings. Set RI_WIDTH (523 or 1006) and RI_EVIDENCE for story-rules-<width>.json and the screenshots.
const fs = require('fs');
const path = require('path');
const L = require('./lib.js');

const WIDTH = Number(process.env.RI_WIDTH || 390), HEIGHT = 900;
const EV = process.env.RI_EVIDENCE || '';
const B = L.BASE;
const out = { width: WIDTH, checks: [], dumps: {} };
const check = (name, pass, detail = '') => { out.checks.push({ name, pass: !!pass, detail: String(detail) }); console.log(pass ? 'PASS' : 'FAIL', name, detail ? `| ${detail}` : ''); if (!pass) process.exitCode = 1; };

const DIRECTION = 'RULE_DIRECTION_ALPHA: Vesk offers the key.';
const textOf = m => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content));
const replyRequests = () => L.requests('all').filter(r => /^Reply \d+\./.test(r.answer || ''));
const lastReplyText = () => (replyRequests().at(-1)?.messages || []).map(textOf).join('\n');
const settle = async page => { for (let i = 0; i < 50; i++) { await page.waitForTimeout(400); const busy = await page.evaluate(async B => { const Q = await import(`${B}/src/memory/queue.js`); return !!Q.desktopQueue().stats().running; }, B); if (!busy) break; } await page.waitForTimeout(1500); };
const turn = async (page, text) => { await L.send(page, text); await settle(page); };
const captureState = (who, step) => ({
    decisions: { durable_change: false, scene_ended: false, out_of_character: false }, ops: [],
    state: { emotions: [{ name: who, axes: { angry: { step, reason: 'He slams the cup down.' } } }] },
});
/** The fired rule ids stored on the last reply's showing swipe. */
const firedOnLast = page => page.evaluate(async B => {
    const R = await import(`${B}/src/story-rules.js`);
    const chat = globalThis.SillyTavern.getContext().chat;
    const last = [...chat].reverse().find(m => !m.is_user);
    return (R.rulesOf(last)?.fired || []).map(f => f.id);
}, B);

(async () => {
    L.sync(); L.mode({}); L.resetLog();
    const { browser, page, errors } = await L.open({ width: WIDTH, height: HEIGHT, hasTouch: true, isMobile: WIDTH < 600 });
    page.setDefaultTimeout(30000);
    try {
        await L.setupApi(page);
        await L.setSettings(page, { check: { mode: 'off' }, summary: { on: true, hide: true, minExchanges: 30, maxExchanges: 60 } });
        await L.openChat(page);
        await page.waitForFunction(async B => (await import(`${B}/src/memory/import.js`)).memoryActive(), B, { timeout: 30000 });
        const names = await page.evaluate(() => { const c = globalThis.SillyTavern.getContext(); return { persona: c.name1, char: c.name2 }; });
        const pair = names.char;
        // a once-only rule saved before B76 on fury: when the character's fury is at least 7, send a private direction.
        // Loading the chat's rules rewrites it to the Angry meter.
        await page.evaluate(async ({ B, pair, DIRECTION }) => {
            const R = await import(`${B}/src/story-rules.js`);
            const { chatState, saveChatState } = await import(`${B}/src/store.js`);
            chatState().storyRules = [{ id: 'level7', when: { kind: 'field', number: 'emotions.axes.fury', subject: pair, op: 'atLeast', value: 7 }, then: { kind: 'direction', text: DIRECTION }, repeat: { kind: 'once' } }];
            saveChatState();
            R.refresh();
        }, { B, pair, DIRECTION });
        const loaded = await page.evaluate(async B => (await import(`${B}/src/store.js`)).chatState().storyRules[0].when.number, B);
        check('an old rule on fury is rewritten to the Angry meter on load', loaded === 'emotions.axes.angry', loaded);

        // ------------------------------------------------------------ reply 1: Angry moves 5 to 8; nothing fires yet
        L.mode({ capture: captureState(pair, 3) });
        L.resetLog();
        await turn(page, 'I take his hand.');
        check('the first reply carries no rule direction', !lastReplyText().includes('RULE_DIRECTION_ALPHA'), '');
        const level = await page.evaluate(() => { const c = globalThis.SillyTavern.getContext(); const m = [...c.chat].reverse().find(x => !x.is_user); return m?.extra?.roleplay_instructions?.tracker?.emotions?.[0]?.axes?.angry; });
        check('capture applied the B40 step: Angry is 8', Number(level) === 8, String(level));
        const preview = await page.evaluate(async B => (await import(`${B}/src/story-rules.js`)).upcoming()?.fired?.map(f => f.id) || [], B);
        check('after the capture commit the rule shows as ready for the next reply', preview.includes('level7'), preview.join(','));

        // ------------------------------------------------------------ reply 2: the rule fires, its direction is in the request
        L.mode({ capture: captureState(pair, 0) });
        await turn(page, 'I ask what he is hiding.');
        const all = lastReplyText();
        check('the private direction reaches the reply request', all.includes(DIRECTION), (all.match(/Story rule directions[^\n]*\n[^\n]*/) || ['none'])[0]);
        check('the firing is stored with the reply on its swipe', (await firedOnLast(page)).includes('level7'), (await firedOnLast(page)).join(','));
        const lines = await page.evaluate(async B => { const U = await import(`${B}/src/ui/story-rules.js`); const c = globalThis.SillyTavern.getContext(); return U.firedRuleLines([...c.chat].reverse().find(m => !m.is_user)); }, B);
        out.dumps.lines = lines;
        check('the Sent card lines name the condition in words', lines.length === 1 && /'s Angry meter is at least 7 \(.*'s Angry meter is 8\)/.test(lines[0]), lines[0] || 'none');

        // ------------------------------------------------------------ reply 3: once only, so no direction
        L.mode({ capture: captureState(pair, 0) });
        await turn(page, 'I wait.');
        check('a once-only rule does not fire again', !lastReplyText().includes('RULE_DIRECTION_ALPHA') && !(await firedOnLast(page)).length, '');

        // ------------------------------------------------------------ delete reply 3 and 2: reply 2's firing leaves the chat
        await page.evaluate(async () => { await globalThis.SillyTavern.getContext().executeSlashCommandsWithOptions('/del 4'); });
        await settle(page);
        L.mode({ capture: captureState(pair, 0) });
        await turn(page, 'I ask again what he is hiding.');
        check('after a delete takes the firing back, the once-only rule fires again', lastReplyText().includes(DIRECTION) && (await firedOnLast(page)).includes('level7'), '');

        // ------------------------------------------------------------ a swipe away: the new swipe decides again, swiping back restores
        await page.evaluate(() => { document.querySelector('#chat .mes.last_mes .swipe_right')?.click(); });
        await settle(page);
        check('a new swipe of the firing reply fires the rule again', lastReplyText().includes(DIRECTION) && (await firedOnLast(page)).includes('level7'), String(replyRequests().length));
        const swipes = await page.evaluate(() => { const c = globalThis.SillyTavern.getContext(); const m = c.chat.at(-1); return { id: m.swipe_id, slots: (m.swipe_info || []).map(s => (s?.extra?.ri_rules?.fired || []).map(f => f.id).join(',')) }; });
        out.dumps.swipes = swipes;
        check('each swipe keeps its own stored firing', swipes.slots.filter(s => s === 'level7').length >= 2, JSON.stringify(swipes));

        // ------------------------------------------------------------ the page: one home beside Random sets, a link from Story, Characters
        const page1 = await page.evaluate(async B => {
            const R = await import(`${B}/src/ui/page-registry.js`);
            const rules = R.registeredPage('story-rules'), link = R.registeredPage('story-rules-link');
            const body = document.createElement('div');
            rules.render(body, null);
            const lb = document.createElement('div');
            link.render(lb, null);
            return { group: rules.group, tab: rules.tab, linkGroup: link.group, linkTab: link.tab, cards: body.querySelectorAll('[data-story-rule]').length,
                sentence: body.querySelector('[data-rule-sentence]')?.textContent || '', code: body.querySelectorAll('textarea').length, link: lb.textContent };
        }, B);
        out.dumps.page = page1;
        check('the rules page sits on Direction, Random sets', page1.group === 'direction' && page1.tab === 'random-sets', JSON.stringify(page1).slice(0, 200));
        check('Story, Characters links to it', page1.linkGroup === 'story' && page1.linkTab === 'characters' && /Story controls, Story rules/.test(page1.link), page1.link);
        check('a rule reads as one sentence and its only text box is the direction wording', page1.cards === 1 && /once in this chat\.$/.test(page1.sentence) && page1.code === 1, page1.sentence);
        // the live panel: the page opens, a picker change rewrites the sentence, and nothing scrolls sideways
        await L.openPanel(page, 'story-rules');
        const shown = await page.evaluate(() => { const r = document.querySelector('#ri_root [data-story-rule]'); return { here: !!r, wide: document.documentElement.scrollWidth > window.innerWidth + 1 }; });
        check('the page opens in the menu with the rule', shown.here, JSON.stringify(shown));
        check('no sideways scroll on the rules page', !shown.wide, JSON.stringify(shown));
        await page.locator('#ri_root select[aria-label="How often"]').selectOption('every');
        await page.waitForTimeout(500);
        const after = await page.evaluate(() => document.querySelector('#ri_root [data-rule-sentence]')?.textContent || '');
        check('changing a picker rewrites the rule sentence', /at most every 5 replies\.$/.test(after), after);
        if (EV) await page.screenshot({ path: path.join(EV, `story-rules-${WIDTH}.png`), fullPage: false });
        await page.locator('#ri_root select[aria-label="How often"]').selectOption('once');
        await page.waitForTimeout(300);

        // ------------------------------------------------------------ B76: the value list, its meaning line, and an old rule no longer tracked
        const list = await page.evaluate(() => {
            const sel = document.querySelector('#ri_root [data-story-rule] select[aria-label="Card value"]');
            const field = sel?.closest('.ri-field') || sel?.parentElement?.parentElement;
            return { groups: [...(sel?.querySelectorAll('optgroup') || [])].map(g => [g.label, [...g.querySelectorAll('option')].map(o => o.textContent)]), all: [...(sel?.options || [])].map(o => o.textContent), help: field?.textContent || '' };
        });
        out.dumps.valueList = list;
        check('the value list groups the eight meters under Feelings and Body, each 0 to 10', JSON.stringify(list.groups) === JSON.stringify([['Feelings', ['Happy (0 to 10)', 'Angry (0 to 10)', 'Sad (0 to 10)', 'Scared (0 to 10)']], ['Body', ['Energy (0 to 10)', 'Pain (0 to 10)', 'Arousal (0 to 10)', 'Intoxication (0 to 10)']]]), JSON.stringify(list.groups));
        check('the value list has no relationship level, faculty or old axis', !list.all.some(t => /relationship|ego|nerve|faculty|psyche|tenderness|fury|dread|yearning/i.test(t)), list.all.join(', '));
        check('the chosen meter shows its one-line meaning', /Angry: how irritated, resentful or furious they feel\./.test(list.help), list.help.slice(0, 160));
        await page.locator('#ri_root [data-story-rule] select[aria-label="Card value"]').selectOption('emotions.axes.energy');
        await page.waitForTimeout(400);
        const energy = await page.evaluate(() => document.querySelector('#ri_root [data-rule-sentence]')?.textContent || '');
        check('picking a meter rewrites the sentence with its plain name', /Energy meter/.test(energy), energy);
        if (EV) await page.screenshot({ path: path.join(EV, `story-rules-values-${WIDTH}.png`), fullPage: false });
        // old rules on values the extension no longer tracks: tenderness and the relationship level
        await page.evaluate(async ({ B, pair }) => {
            const R = await import(`${B}/src/story-rules.js`);
            const keep = R.chatRules().map(r => ({ ...r, when: { ...r.when, number: 'emotions.axes.angry' } }));
            R.saveRules('', [...keep,
                { id: 'old-tender', when: { kind: 'field', number: 'emotions.axes.tenderness', subject: pair, op: 'atLeast', value: 1 }, then: { kind: 'direction', text: 'OLD_TENDER_DIRECTION' }, repeat: { kind: 'once' } },
                { id: 'old-level', when: { kind: 'field', number: 'relationships.level', subject: pair, op: 'atLeast', value: 0 }, then: { kind: 'direction', text: 'OLD_LEVEL_DIRECTION' }, repeat: { kind: 'once' } }]);
        }, { B, pair });
        await page.waitForTimeout(600);
        const stale = await page.evaluate(() => [...document.querySelectorAll('#ri_root [data-story-rule]')].map(c => ({ id: c.dataset.storyRule, note: c.querySelector('[data-rule-stale]')?.textContent || '', buttons: [...c.querySelectorAll('button')].map(b => b.textContent.trim()), pickers: c.querySelectorAll('select').length })));
        out.dumps.stale = stale;
        const tender = stale.find(c => c.id === 'old-tender'), lvl = stale.find(c => c.id === 'old-level');
        check('an old rule on a value no longer tracked shows the note with Edit and Delete', [tender, lvl].every(c => c && /This rule reads a value the extension no longer tracks/.test(c.note) && c.buttons.includes('Edit') && c.buttons.includes('Delete') && c.pickers === 0), JSON.stringify([tender, lvl]));
        check('the rules page names no old axis', !/tenderness|fury|dread|yearning/i.test(await page.locator('#ri_root #ri_panel_page').innerText()), '');
        if (EV) { await page.locator('#ri_root [data-story-rule="old-tender"]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(EV, `story-rules-stale-${WIDTH}.png`), fullPage: false }); }
        const upcomingStale = await page.evaluate(async B => (await import(`${B}/src/story-rules.js`)).upcoming()?.fired?.map(f => f.id) || [], B);
        check('a rule on a value no longer tracked never fires', !upcomingStale.includes('old-tender') && !upcomingStale.includes('old-level'), upcomingStale.join(','));
        await page.locator('#ri_root [data-story-rule="old-level"] button', { hasText: 'Delete' }).tap();
        await page.waitForTimeout(600);
        await page.locator('#ri_root [data-story-rule="old-tender"] button', { hasText: 'Edit' }).tap();
        await page.waitForTimeout(600);
        const fixed = await page.evaluate(async B => (await import(`${B}/src/story-rules.js`)).chatRules().map(r => [r.id, r.when.number, !!r.when.stale]), B);
        out.dumps.fixed = fixed;
        check('Delete removes the old rule and Edit starts its condition again on a meter', JSON.stringify(fixed) === JSON.stringify([['level7', 'emotions.axes.angry', false], ['old-tender', 'emotions.axes.happy', false]]), JSON.stringify(fixed));
        await page.evaluate(async B => { const R = await import(`${B}/src/story-rules.js`); R.saveRules('', R.chatRules().filter(r => r.id === 'level7')); }, B);

        // ------------------------------------------------------------ B76: the Emotions card shows the eight meters by plain name with their meanings
        const card = await page.evaluate(async ({ B, pair, persona }) => {
            const W = await import(`${B}/src/ui/reply-world.js`);
            const K = await import(`${B}/src/cards/catalog.js`);
            const host = document.createElement('div');
            host.id = 'b76-emotions';
            host.className = 'ri-tray-panel';
            host.style.cssText = 'padding:8px 0;';
            (document.querySelector('#ri_root #ri_panel_page') || document.body).prepend(host);
            const records = [
                { kind: 'emotion', id: 'now', subject: pair, target: persona, text: `${pair} slammed the cup down.`, axes: { happy: 2, angry: 8, sad: 3, scared: 5, energy: 6, pain: 1, arousal: 0, intoxication: 4 }, outward: 'Grips the table' },
                { kind: 'emotion', id: 'old', subject: pair, target: 'the gate', text: `${pair} watched the gate.`, axes: { tenderness: 7, dread: 5, fury: 3, yearning: 9 } },
            ];
            await W.renderWorldCard('emotions', host, { load: async () => ({ records }), modules: { emotions: true }, reply: {}, index: 1, config: K.normalizeConfig(undefined), openSwitch: () => {} });
            host.querySelector('[data-meter-guide]').open = true;
            const blocks = [...host.querySelectorAll('.ri-c-axes')].map(a => [...a.querySelectorAll('[data-axis]')].map(x => [x.dataset.axis, x.querySelector('.ri-c-label')?.textContent]));
            return { blocks, meanings: [...host.querySelectorAll('[data-meter-meaning]')].map(li => li.textContent), text: host.innerText, wide: host.scrollWidth > host.clientWidth + 1 };
        }, { B, pair, persona: names.persona });
        out.dumps.emotionsCard = card;
        check('the Emotions card shows the eight meters by plain name in order', JSON.stringify(card.blocks[0]) === JSON.stringify([['happy', 'Happy'], ['angry', 'Angry'], ['sad', 'Sad'], ['scared', 'Scared'], ['energy', 'Energy'], ['pain', 'Pain'], ['arousal', 'Arousal'], ['intoxication', 'Intoxication']]), JSON.stringify(card.blocks[0]));
        check('an old emotion record shows fury as Angry and dread as Scared, and no tenderness or yearning', JSON.stringify(card.blocks[1]) === JSON.stringify([['angry', 'Angry'], ['scared', 'Scared']]), JSON.stringify(card.blocks[1]));
        check('the Emotions card lists each meter with its one-line meaning', card.meanings.length === 8 && card.meanings[4] === 'Energy: how rested and alert they are (0 drained, 10 full of energy).', card.meanings.join(' | '));
        check('the Emotions card names no old axis and does not scroll sideways', !/tenderness|fury|dread|yearning/i.test(card.text) && !card.wide, '');
        if (EV) { const el = page.locator('#b76-emotions'); await el.scrollIntoViewIfNeeded(); await el.screenshot({ path: path.join(EV, `emotions-card-${WIDTH}.png`) }); }
        await page.evaluate(() => document.getElementById('b76-emotions')?.remove());

        // ------------------------------------------------------------ no model call from the rules
        L.resetLog();
        await page.evaluate(async B => { const R = await import(`${B}/src/story-rules.js`); for (let i = 0; i < 5; i++) R.refresh(); }, B);
        await page.waitForTimeout(1000);
        check('checking the rules makes no model call', L.requests('all').length === 0, `${L.requests('all').length} requests`);
        L.resetLog();
        L.mode({ capture: captureState(pair, 0) });
        await turn(page, 'I nod.');
        const kinds = L.requests('all').map(r => r.kind);
        check('a reply with rules in force makes only the reply and its capture', kinds.filter(k => k === 'reply').length === 1 && kinds.every(k => ['reply', 'capture'].includes(k)), kinds.join(','));
        out.errors = errors.slice(0, 10);
        check('no page error', !errors.some(e => /roleplay-instructions/.test(String(e))), errors.slice(0, 3).join(' | '));
    } catch (error) {
        check('the run finished', false, String(error?.stack || error).slice(0, 600));
    } finally {
        if (EV) fs.writeFileSync(path.join(EV, `story-rules-${WIDTH}.json`), JSON.stringify(out, null, 1));
        await browser.close();
    }
})();
