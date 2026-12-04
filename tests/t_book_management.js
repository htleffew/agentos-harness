const assert = require('node:assert/strict');
const L = require('./lib.js');

(async () => {
    L.sync();
    const { browser, page, errors } = await L.open({ width: 390, height: 820 });
    try {
        await L.setupApi(page);
        await L.openChat(page);
        const root = page.locator('#ri_root');
        await L.openPanel(page);
        const names = await page.evaluate(async base => {
            const V = await import(`${base}/src/v10.js`);
            const B = await import(`${base}/src/books.js`);
            const S = await import(`${base}/src/st.js`);
            const { app } = await import(`${base}/src/ui/panel.js`);
            V.prefs().enabled = true;
            const tag = Date.now();
            const upload = async (label, role, entries) => {
                const name = `${label} ${tag}`;
                if (role === 'base') {
                    await S.ctx().saveWorldInfo(name, { entries }, true);
                    await S.refreshWorldList();
                    await V.addBaseBook(name);
                    return name;
                }
                const made = await S.createBook(name, { entries }, 'instruction');
                V.assignReusableBook(made, role);
                return made;
            };
            const odds = await upload('Odds fixture', 'reference', {
                0: { ...B.blankEntry(0), comment: 'An occasional clue', content: 'A clue.', probability: 10,
                    useProbability: true, constant: true, key: ['Archive'], cooldown: 10, sticky: 2 },
                1: { ...B.blankEntry(1), comment: 'A rarer clue', content: 'A different clue.', probability: 3,
                    useProbability: true, constant: false, key: ['Archive door'], cooldown: 12, sticky: 4 },
                2: { ...B.blankEntry(2), comment: 'A disabled roll', content: 'No roll.', probability: 15,
                    useProbability: false, constant: false, key: ['Study'] },
            });
            const pinned = await upload('Base fixture', 'base', {
                0: { ...B.blankEntry(0), comment: 'Old road', content: 'DISPOSABLE_BASE_MARK', constant: true, probability: 100 },
            });
            const story = await V.ensureWorld();
            S.ctx().chatMetadata.world_info = pinned;
            app.openPage('books');
            return { odds, pinned, story };
        }, L.BASE);
        const card = name => root.locator('.ri-book-catalog > .ri-card')
            .filter({ has: page.getByText(name, { exact: true }) });
        const assigned = root.locator('.ri-assigned-book').filter({ has: page.getByText(names.odds, { exact: true }) });
        await assigned.getByText('View entries', { exact: true }).click();
        await assigned.getByText(/Constant · 10% chance · Sticky 2 · Cooldown 10 messages/).waitFor();
        await assigned.getByText(/Normal.*3% chance · Sticky 4 · Cooldown 12 messages/).waitFor();
        await assigned.getByText('Change recall settings for selected entries', { exact: true }).click();
        const chanceField = assigned.getByLabel('Selected entries Trigger %', { exact: true });
        assert.equal(await chanceField.inputValue(), '');
        assert.equal(await assigned.getByLabel('Selected entries activation', { exact: true }).inputValue(), '');
        const contrast = control => control.evaluate(element => {
            const css = getComputedStyle(element);
            const luminance = color => color.match(/\d+/g).slice(0, 3).map(Number)
                .map(channel => channel / 255).map(channel => channel <= 0.04045
                    ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
                .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
            const foreground = luminance(css.webkitTextFillColor);
            const background = luminance(css.backgroundColor);
            return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
        });
        assert.ok(await contrast(chanceField) >= 4.5);
        await assigned.getByLabel('Select all entries', { exact: true }).check();
        await assigned.getByLabel('Selected entries cooldown', { exact: true }).fill('7');
        await assigned.getByRole('button', { name: 'Apply recall settings to selected', exact: true }).click();
        await assigned.getByText(/10% chance · Sticky 2 · Cooldown 7 messages/).waitFor();
        const stored = await page.evaluate(async ([base, name]) => {
            const { loadBook } = await import(`${base}/src/st.js`);
            return Object.values((await loadBook(name)).entries).map(entry =>
                [entry.probability, entry.useProbability, entry.constant, entry.key, entry.sticky, entry.cooldown]);
        }, [L.BASE, names.odds]);
        assert.deepEqual(stored, [
            [10, true, true, ['Archive'], 2, 7],
            [3, true, false, ['Archive door'], 4, 7],
            [15, false, false, ['Study'], null, 7],
        ]);
        const open = path => page.evaluate(async ([base, name]) => {
            const { app } = await import(`${base}/src/ui/panel.js`);
            app.openPage(name);
        }, [L.BASE, path]);
        await open('emotion');
        assert.ok(await contrast(root.getByLabel('Persistence in replies', { exact: true })) >= 4.5);
        L.mode({ reply: 'The scene continues.' });
        L.resetLog();
        await L.send(page, 'I look down the old road.');
        assert.match(L.text(L.requests()[0]), /DISPOSABLE_BASE_MARK/);
        await open('books');
        await card(names.odds).getByRole('button', { name: 'Remove from this chat', exact: true }).click();
        await assigned.waitFor({ state: 'detached' });
        await open('books-memory');
        const baseList = root.locator('[data-ri-books-memory] li').filter({ has: page.getByText(names.pinned, { exact: true }) });
        await baseList.getByText('View entries', { exact: true }).click();
        await baseList.getByRole('button', { name: 'Open in World Info', exact: true }).waitFor();
        assert.equal(await baseList.getByRole('button', { name: 'Delete book everywhere', exact: true }).count(), 0);
        await baseList.getByRole('button', { name: 'Remove from Base books', exact: true }).click();
        await baseList.getByRole('button', { name: 'Remove from Base books', exact: true }).waitFor({ state: 'detached' });
        const state = await page.evaluate(async ([base, name]) => {
            const { baseWorld } = await import(`${base}/src/v10.js`);
            const { ctx, loadBook } = await import(`${base}/src/st.js`);
            return { bases: baseWorld(), attachment: ctx().chatMetadata.world_info, content: (await loadBook(name)).entries[0].content };
        }, [L.BASE, names.pinned]);
        assert.deepEqual(state, { bases: [], attachment: names.pinned, content: 'DISPOSABLE_BASE_MARK' });
        await open('books');
        assert.equal(await card(names.pinned).getByRole('button', { name: 'Delete book everywhere', exact: true }).count(), 0);
        await page.evaluate(async ([base, name]) => {
            const { assignReusableBook } = await import(`${base}/src/v10.js`);
            assignReusableBook(name, 'reference');
        }, [L.BASE, names.odds]);
        await open('books');
        await card(names.odds).getByRole('button',{name:'Open in World Info',exact:true}).click();
        await page.locator('#WorldInfo').waitFor({state:'visible'});
        assert.equal(await root.evaluate(node=>node.classList.contains('ri-expanded')),false);
        assert.equal(await page.locator('#world_editor_select option:checked').textContent(),names.odds);
        assert.deepEqual(errors, []);
        console.log('PASS Instruction book editing and Base book removal with the native attachment intact');
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
