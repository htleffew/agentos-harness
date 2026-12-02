// The real Presets page hooks, with an invented preset, library and two chats.
import assert from 'node:assert/strict';
import test from 'node:test';

test('Presets startup yields through library load and uses the active chat when the bank publishes', { timeout: 4000 }, async t => {
    const presetName = 'Fixture preset';
    const blockId = 'fixture-prose';
    const preset = {
        prompts: [{ identifier: blockId, name: 'Fixture prose', content: 'Describe the scene clearly.' }],
        prompt_order: [{ character_id: 100001, order: [{ identifier: blockId, enabled: true }] }],
    };
    const edition = {
        key: 'fixture/one',
        recognize: { mode: 'ids', ids: [blockId], hashes: [], own: 1 },
        modules: { style: { ids: [blockId], verdict: 'duplicative' } },
    };
    const chatSettings = dice => ({ roleplay_instructions: { v10: { modules: { dice } } } });
    const chats = { A: chatSettings(false), B: chatSettings(true) };
    let activeChat = 'A';
    const handlers = new Map();
    const manager = {
        getSelectedPresetName: () => presetName,
        getPresetList: () => ({ preset_names: [presetName], presets: [preset] }),
    };
    const host = {
        mainApi: 'openai',
        extensionSettings: { roleplay_instructions: {} },
        get chatMetadata() { return chats[activeChat]; },
        getCurrentChatId: () => activeChat,
        getPresetManager: () => manager,
        chatCompletionSettings: preset,
        saveMetadataDebounced() {},
        saveSettingsDebounced() {},
        eventTypes: { SETTINGS_LOADED_AFTER: 'settings', CHAT_CHANGED: 'chat' },
        eventSource: {
            on(name, fn) {
                if (!handlers.has(name)) handlers.set(name, []);
                handlers.get(name).push(fn);
            },
        },
    };
    const emit = name => { for (const fn of handlers.get(name) || []) fn(); };
    const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));
    const bank = await import('../src/preset-bank.js');
    const workbench = await import('../src/preset-workbench.js');
    const { LIBRARY_SCHEMA } = await import('../src/preset-library.js');
    const { mountPresetsPage } = await import('../src/ui/presets-page.js');
    const clock = Object.getOwnPropertyDescriptor(globalThis, 'performance');
    let time = 0;
    Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => (time += 9) } });
    globalThis.SillyTavern = { getContext: () => host };
    globalThis.document = {
        head: { append() {} },
        createElement: () => ({ setAttribute() {} }),
        addEventListener() {},
        dispatchEvent() {},
    };
    t.after(() => {
        bank.resetBank();
        Object.defineProperty(globalThis, 'performance', clock);
        delete globalThis.SillyTavern;
        delete globalThis.document;
    });

    let releaseLibrary;
    const libraryReply = new Promise(resolve => { releaseLibrary = resolve; });
    t.mock.method(globalThis, 'fetch', async url => String(url).endsWith('/preset-families.json') ? libraryReply : { ok: false });
    mountPresetsPage();

    const changes = [];
    let published;
    const built = new Promise(resolve => { published = resolve; });
    const offBank = bank.onBankChange((reason, background) => {
        changes.push([reason, background]);
        if (background) published();
    });
    let loaded;
    const ready = new Promise(resolve => { loaded = resolve; });
    const offWorkbench = workbench.onSwitchChange(loaded);
    t.after(() => { offBank(); offWorkbench(); });

    emit('settings');
    await nextTask();
    assert.ok(!bank.currentBank(), 'the first startup slice returns control before publishing');
    releaseLibrary({ ok: true, json: async () => ({ schema: LIBRARY_SCHEMA, editions: [edition] }) });
    await ready;
    assert.equal(workbench.libraryStatus(), 'ready');
    assert.ok(!bank.currentBank(), 'library arrival does not start a synchronous working-copy refresh');
    await nextTask();
    assert.ok(!bank.currentBank(), 'the scan with the loaded library still runs in slices');

    activeChat = 'B';
    emit('chat');
    assert.ok(!bank.currentBank(), 'changing chats during startup leaves indexing in the background');
    await built;

    const indexed = bank.currentBank();
    const sourceKey = bank.presetSource(indexed.sids[presetName]);
    assert.deepEqual(indexed.cards.get(bank.cardKey(sourceKey, blockId)).tags, ['style']);
    assert.equal(indexed.cards.get('ri::dice').shippedOn, true, 'RI cards use chat B defaults');
    assert.equal(bank.storedStack(edition.key).ri.some(card => card.key === 'ri::dice' && card.on), true);
    assert.equal(chats.B.roleplay_instructions.v10.moduleOwners[presetName].dice, 'both');
    assert.equal(chats.A.roleplay_instructions.v10.moduleOwners, undefined);
    assert.deepEqual(changes.filter(([reason]) => reason !== 'stack'), [['library', true]]);
});
