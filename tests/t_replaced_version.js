// B69: keeping a guided replacement removes the version it replaced, with Undo in the bar for about a minute.
// Guide a swipe keeps the new version and removes the replaced one, other swipes and their records untouched; Undo puts
// it back at its place; after the window it stays gone; the next request (request recorder) holds neither the guided
// direction nor the removed text; the automatic replacement of a missed reply removes the reply it replaced the same way.
const L = require('./lib.js');
const assert = require('node:assert/strict');

const ev = (page, fn, value) => page.evaluate(fn, { B: L.BASE, value });
// Per-swipe data stands in for anything a swipe carries (rolls used to; B73 stopped storing them): a marker in the extension's record, kept the way
// SillyTavern keeps swipe data, in the showing swipe's extra and in its swipe_info slot.
const state = page => ev(page, async () => {
    const m = SillyTavern.getContext().chat.at(-1);
    const markOf = swipe => (swipe === m.swipe_id ? m.extra : m.swipe_info?.[swipe]?.extra)?.roleplay_instructions?.ri_test_mark || null;
    return { swipes: [...(m.swipes || [])], id: m.swipe_id, mes: m.mes, infos: (m.swipe_info || []).length,
        dice: (m.swipes || []).map((_, swipe) => markOf(swipe)),
        replaced: m.extra?.roleplay_instructions?.replacedVersion || null,
        auto: m.extra?.roleplay_instructions?.automaticSwipeExecution?.result || '' };
});
const undoOpen = page => ev(page, async ({ B }) => (await import(`${B}/src/replaced-version.js`)).replacedVersionUndo());
const roll = (page, text) => ev(page, async ({ value }) => {
    const m = SillyTavern.getContext().chat.at(-1);
    const mark = { swipe: m.swipe_id, text: value };
    ((m.extra ||= {}).roleplay_instructions ||= {}).ri_test_mark = mark;
    if (m.swipe_info?.[m.swipe_id]) ((m.swipe_info[m.swipe_id].extra ||= {}).roleplay_instructions ||= {}).ri_test_mark = structuredClone(mark);
    await SillyTavern.getContext().saveChat();
}, text);
const guide = (page, direction) => ev(page, async ({ B, value }) => {
    const actions = await import(`${B}/src/guided-turns.js`);
    const result = await actions.runGuidedTurn('swipe', { target: actions.guidedTarget(), direction: value });
    return result.receipt?.result || '';
}, direction);
const notice = page => page.locator('.ri-bar-notice').filter({ hasText: 'Old version removed' });

(async () => {
    L.sync();
    L.mode({});
    const { browser, page, errors } = await L.open({ width: 390, height: 780, hasTouch: true, isMobile: true });
    try {
        await L.setupApi(page);
        await L.setSettings(page, { check: { mode: 'off', regenOnMiss: false, agency: 'off' } });
        await L.openChat(page);

        // Two versions of the latest reply, each with its own swipe data.
        L.mode({ reply: 'FIRST_VERSION_PROSE The lamp flickers.' });
        await L.send(page, 'I light the lamp.');
        await roll(page, 'ROLL_FIRST');
        L.mode({ reply: 'REMOVED_VERSION_PROSE The lamp goes out.' });
        await L.swipe(page);
        await roll(page, 'ROLL_REMOVED');
        let s = await state(page);
        assert.equal(s.swipes.length, 2);
        assert.equal(s.id, 1);

        // Guide a swipe and keep it: the replaced version (swipe 2) is gone, the new one selected, the first one untouched.
        await ev(page, async () => {
            const c = SillyTavern.getContext();
            globalThis.__riSwipeDeleted = [];
            c.eventSource.on(c.eventTypes.MESSAGE_SWIPE_DELETED, event => globalThis.__riSwipeDeleted.push(event));
        });
        L.resetLog();
        L.mode({ reply: 'GUIDED_VERSION_PROSE The lamp burns steady.' });
        const receipt = await guide(page, 'ONE_GUIDED_DIRECTION');
        assert.equal(L.requests().length, 1, 'one reply request for the guided swipe');
        s = await state(page);
        assert.deepEqual(s.swipes, ['FIRST_VERSION_PROSE The lamp flickers.', 'GUIDED_VERSION_PROSE The lamp burns steady.']);
        assert.equal(s.id, 1);
        assert.equal(s.mes, 'GUIDED_VERSION_PROSE The lamp burns steady.');
        assert.equal(s.infos, 2, 'swipe_info stays in step with swipes');
        assert.deepEqual(s.dice[0], { swipe: 0, text: 'ROLL_FIRST' }, 'the other swipe keeps its data at its place');
        assert.equal(s.dice[1], null, 'the removed version leaves no data on the new one');
        assert.equal(s.replaced?.kind, 'guided');
        assert.match(receipt, /Saved on the selected reply\. The earlier version of this reply was removed at /);
        assert(await undoOpen(page), 'Undo is open');
        const deleted = await page.evaluate(() => globalThis.__riSwipeDeleted.map(({ swipeId, newSwipeId }) => ({ swipeId, newSwipeId })));
        assert.deepEqual(deleted, [{ swipeId: 1, newSwipeId: 1 }], 'one deletion, announced the way SillyTavern announces its own');
        console.log('PASS guided swipe kept: replaced version removed, new one selected, swipe 1 and its data untouched, receipt line');

        // Undo from the bar: the removed version is back at its place with its data; the new version stays selected.
        await notice(page).waitFor({ state: 'visible', timeout: 5000 });
        await notice(page).tap();
        await page.locator('.ri-bar-pop').getByRole('button', { name: 'Undo', exact: true }).tap();
        await page.waitForFunction(() => SillyTavern.getContext().chat.at(-1).swipes.length === 3);
        s = await state(page);
        assert.deepEqual(s.swipes, ['FIRST_VERSION_PROSE The lamp flickers.', 'REMOVED_VERSION_PROSE The lamp goes out.', 'GUIDED_VERSION_PROSE The lamp burns steady.']);
        assert.equal(s.id, 2);
        assert.equal(s.infos, 3);
        assert.deepEqual(s.dice.slice(0, 2), [{ swipe: 0, text: 'ROLL_FIRST' }, { swipe: 1, text: 'ROLL_REMOVED' }]);
        assert.equal(s.replaced, null, 'the receipt line goes with the undo');
        assert.equal(await undoOpen(page), null);
        assert.equal(await notice(page).count(), 0, 'the bar note closes');
        console.log('PASS Undo in the bar restored the version at its place with its data');

        // After the window the deletion stands.
        await ev(page, async ({ B }) => (await import(`${B}/src/replaced-version.js`)).setReplacedUndoWindow(800));
        L.mode({ reply: 'SECOND_GUIDED_PROSE The lamp hums.' });
        await guide(page, 'TWO_GUIDED_DIRECTION');
        s = await state(page);
        assert.deepEqual(s.swipes, ['FIRST_VERSION_PROSE The lamp flickers.', 'REMOVED_VERSION_PROSE The lamp goes out.', 'SECOND_GUIDED_PROSE The lamp hums.']);
        assert.equal(s.id, 2);
        await page.waitForTimeout(1500);
        assert.equal(await undoOpen(page), null, 'Undo closes after the window');
        assert.equal(await notice(page).count(), 0);
        const late = await ev(page, async ({ B }) => (await import(`${B}/src/replaced-version.js`)).undoReplacedVersion().then(() => 'undone', error => error.message));
        assert.match(late, /time to undo has passed/);
        s = await state(page);
        assert.equal(s.swipes.length, 3, 'the removal stands');
        assert.deepEqual(s.dice.slice(0, 2), [{ swipe: 0, text: 'ROLL_FIRST' }, { swipe: 1, text: 'ROLL_REMOVED' }], 'swipes other than the replaced one are untouched');
        const saved = await ev(page, async () => {
            const c = SillyTavern.getContext();
            await c.saveChat();
            const response = await fetch('/api/chats/get', { method: 'POST', headers: c.getRequestHeaders(),
                body: JSON.stringify({ ch_name: c.characters[c.characterId].name, file_name: c.getCurrentChatId(), avatar_url: c.characters[c.characterId].avatar }) });
            const rows = await response.json();
            return rows.at(-1).swipes;
        });
        assert(!saved.includes('GUIDED_VERSION_PROSE The lamp burns steady.'), 'the chat file no longer holds the removed version');
        console.log('PASS after the window the removed version stays gone, in memory and in the saved chat');
        await ev(page, async ({ B }) => (await import(`${B}/src/replaced-version.js`)).setReplacedUndoWindow(60000));

        // Prompt assembly: the next reply request holds neither direction nor the removed text.
        L.resetLog();
        L.mode({ reply: 'NEXT_REPLY_PROSE The door opens.' });
        await L.send(page, 'I open the door.');
        const next = L.text(L.requests('reply').at(-1));
        for (const absent of ['ONE_GUIDED_DIRECTION', 'TWO_GUIDED_DIRECTION', 'GUIDED_VERSION_PROSE', 'REMOVED_VERSION_PROSE']) assert(!next.includes(absent), absent);
        assert(next.includes('SECOND_GUIDED_PROSE'), 'the kept version is the history');
        console.log('PASS the next request holds the kept version and neither direction nor removed text');

        // The automatic replacement of a missed reply removes the reply it replaced, with the same Undo.
        await L.setSettings(page, { check: { mode: 'full', maxResend: 2, holdNew: true, regenOnMiss: true, agency: 'off' } });
        await L.openChat(page);
        L.resetLog();
        L.mode({ done: false });
        await L.makeSet(page, 'tReplace' + Date.now(), [{ name: 'R', versions: ['R1', 'R2'], wait: 50 }]);
        await L.send(page, 'go');
        await page.waitForFunction(() => !!SillyTavern.getContext().chat.at(-1)?.extra?.roleplay_instructions?.replacedVersion, null, { timeout: 60000 });
        await L.idle(page); await L.waitChecks(page);
        s = await state(page);
        assert.equal(s.swipes.length, 1, 'the missed reply is removed');
        assert.equal(s.replaced.kind, 'automatic');
        assert.match(s.auto, /accepted a replacement swipe\. The earlier version of this reply was removed at /);
        assert.equal(L.chatRequests().length, 2, 'the first reply and one automatic replacement');
        const missed = L.requests('reply')[0].answer;
        assert(await undoOpen(page), 'Undo is open after an automatic replacement');
        await ev(page, async ({ B }) => (await import(`${B}/src/replaced-version.js`)).undoReplacedVersion());
        s = await state(page);
        assert.equal(s.swipes.length, 2);
        assert.equal(s.swipes[0], missed, 'Undo restores the missed reply at its place');
        assert.equal(s.id, 1);
        console.log('PASS automatic replacement removed the missed reply, with Undo');

        // B70: a reply of one version, guided and kept, reads 1/1 (TauriTavern read 1/0 when its own deleteSwipe removed a
        // second swipe after the extension's); the Sent card says when the earlier version was removed; Undo restores it
        // even after a host takes the kept swipe too.
        await L.setSettings(page, { check: { mode: 'off', regenOnMiss: false, agency: 'off' } });
        await L.openChat(page);
        L.mode({ reply: 'ONLY_VERSION_PROSE The kettle sings.' });
        await L.send(page, 'I boil water.');
        await L.idle(page);
        L.mode({ reply: 'KEPT_VERSION_PROSE The kettle hums.' });
        await guide(page, 'THREE_GUIDED_DIRECTION');
        await L.idle(page);
        await page.waitForTimeout(600);
        const counter = () => page.evaluate(() => {
            const c = SillyTavern.getContext();
            return document.querySelector(`#chat .mes[mesid="${c.chat.length - 1}"] .swipes-counter`)?.textContent.replace(/​/g, '');
        });
        s = await state(page);
        assert.deepEqual(s.swipes, ['KEPT_VERSION_PROSE The kettle hums.']);
        assert.equal(await counter(), '1/1', 'the counter reads 1/1, not 1/0');
        await ev(page, async ({ B }) => { const P = await import(`${B}/src/ui/panel.js`); await P.app.openPage('sent', { via: 'tab' }); });
        const line = page.locator('[data-ri-removed-version]').first();
        await line.waitFor({ state: 'attached', timeout: 5000 });
        assert.match(await line.textContent(), /^The earlier version of this reply was removed at .+\.$/);
        console.log('PASS one-version reply guided and kept reads 1/1, Sent card says when the earlier version was removed');
        await ev(page, () => { const m = SillyTavern.getContext().chat.at(-1); m.swipes.splice(0, 1); m.swipe_info?.splice(0, 1); });
        s = await state(page);
        assert.equal(s.swipes.length, 0, 'the 1/0 state a second host deletion left');
        assert.equal(await ev(page, async ({ B }) => (await import(`${B}/src/replaced-version.js`)).undoReplacedVersion().then(() => 'undone', error => error.message)), 'undone');
        s = await state(page);
        assert.deepEqual(s.swipes, ['ONLY_VERSION_PROSE The kettle sings.', 'KEPT_VERSION_PROSE The kettle hums.']);
        assert.equal(s.id, 1);
        await page.waitForTimeout(400);
        assert.equal(await counter(), '2/2');
        console.log('PASS Undo restored both versions from the 1/0 count, counter 2/2');

        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
