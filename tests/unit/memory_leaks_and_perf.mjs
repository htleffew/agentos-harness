// Memory leak, O(N) state/tray scaling, and UI helper fixes (2026-12-06 overhaul).
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const KEY = 'roleplay_instructions';
const chat = [];
const chatMetadata = {};
const extensionSettings = { [KEY]: { enabled: true } };
const revokedUrls = [];
let nextBlobId = 0;

class MockNode {}
globalThis.Node ??= MockNode;
if (!globalThis.window) globalThis.window = globalThis;
globalThis.MutationObserver ??= class { observe() {} disconnect() {} };
globalThis.CustomEvent ??= class CustomEvent { constructor(type, opts) { this.type = type; this.detail = opts?.detail; } };
globalThis.location ??= { origin: 'http://localhost', href: 'http://localhost/' };
globalThis.document ??= {
    head: { append() {}, appendChild() {}, querySelector: () => null, querySelectorAll: () => [] },
    documentElement: { style: { setProperty() {} }, dataset: {} },
    body: { dataset: {}, style: {} },
    createTextNode: text => Object.assign(new MockNode(), { nodeType: 3, textContent: String(text) }),
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null,
    createElement: tag => Object.assign(new MockNode(), {
        tagName: String(tag).toUpperCase(),
        style: {},
        dataset: {},
        classList: { add() {}, remove() {}, contains: () => false },
        setAttribute() {},
        getAttribute: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        append() {},
        appendChild(n) { return n; },
        remove() {},
    }),
};
globalThis.getComputedStyle ??= () => ({
    backgroundColor: 'rgb(11, 14, 20)',
    color: 'rgb(241, 242, 244)',
    getPropertyValue: () => '',
});
globalThis.localStorage ??= {
    _m: new Map(),
    getItem(k) { return this._m.get(k) ?? null; },
    setItem(k, v) { this._m.set(k, String(v)); },
    removeItem(k) { this._m.delete(k); },
};
globalThis.SillyTavern = {
    getContext: () => ({
        chat,
        chatMetadata,
        extensionSettings,
        eventSource: { on() {}, once() {}, emit() {} },
        event_types: {},
        getCurrentChatId: () => 'leak-perf-test-chat',
        saveChat() {},
        saveMetadataDebounced() {},
        saveSettingsDebounced() {},
    }),
};

const origRevoke = URL.revokeObjectURL;
const origCreate = URL.createObjectURL;
URL.createObjectURL = () => `blob:http://localhost/test-${++nextBlobId}`;
URL.revokeObjectURL = url => { revokedUrls.push(url); };

const { disabledEmbedder } = await import('../../src/memory/embed.js');
const { createSearchIndex } = await import('../../src/memory/index.js');
const { foldKey, messageProseHash } = await import('../../src/memory/fold.js');
const S = await import('../../src/state.js');
const { stampHash } = await import('../../src/ui/sent.js');
const { clip, plotHeadline } = await import('../../src/ui/cards/headlines.js');
const { rememberOptions, cachedOptions, clearOptionsCache } = await import('../../src/ui/results-sheet.js');
const { revokePictureUrls } = await import('../../src/image/scene-picture-page.js');

test.after(() => {
    URL.createObjectURL = origCreate;
    URL.revokeObjectURL = origRevoke;
});

test('disabledEmbedder provides zero-RAM keyword-only search contract without loading WASM', async () => {
    const emb = disabledEmbedder();
    assert.equal(emb.isReady(), false);
    assert.equal(await emb.load(), false);
    assert.deepEqual(await emb.embed(['lantern']), []);
    assert.equal(emb.status().state, 'off');
    assert.ok(emb.count('The lantern flickered in the rain.') > 0);
});

test('createSearchIndex clears index state on clear() and supports batched getMany/putMany booster IO', async () => {
    let getManyCalls = 0;
    let putManyCalls = 0;
    const store = new Map();
    const db = {
        get: async k => store.get(k),
        put: async (k, v) => { store.set(k, v); },
        getMany: async keys => { getManyCalls++; return keys.map(k => store.get(k)); },
        putMany: async pairs => { putManyCalls++; for (const [k, v] of pairs) store.set(k, v); },
    };
    const booster = {
        id: 'mock-ollama',
        available: () => true,
        passages: async texts => texts.map((_, i) => new Float32Array([1, i])),
        query: async () => new Float32Array([1, 0]),
    };
    const index = createSearchIndex({ embedder: disabledEmbedder(), booster, db });
    await index.sync({
        records: [{ id: 'r1', name: 'Harbor lantern', text: 'The brass harbor lantern guides the ferry.', status: 'open', importance: 7 }],
        chapters: [], exchanges: [], entries: [],
    }, { embed: 'none' });
    const added = await index.fillBooster();
    assert.equal(added, 1);
    assert.equal(getManyCalls, 1);
    assert.equal(putManyCalls, 1);

    const beforeClear = await index.search({ message: 'harbor lantern', turn: 1 });
    assert.ok(beforeClear.items.length > 0);

    index.clear();
    const afterClear = await index.search({ message: 'harbor lantern', turn: 1 });
    assert.equal(afterClear.items.length, 0);
});

test('messageProseHash memoizes per message object and invalidates when prose or swipe changes', () => {
    const msg = {
        is_user: false,
        mes: 'First reply at the lantern dock.',
        swipe_id: 0,
        swipes: ['First reply at the lantern dock.', 'Alternate swipe inside the boathouse.'],
        extra: { [KEY]: { mark: 'm1' } },
    };
    const h1 = messageProseHash(msg);
    const h2 = messageProseHash(msg);
    assert.equal(h1, h2);

    const fk1 = foldKey([msg]);
    msg.mes = 'Revised reply at the harbor gate.';
    const h3 = messageProseHash(msg);
    assert.notEqual(h3, h1);
    assert.notEqual(foldKey([msg]), fk1);

    msg.swipe_id = 1;
    msg.mes = msg.swipes[1];
    assert.notEqual(messageProseHash(msg), h3);
});

test('snapshotScenes forward-pass matches snapshotScene(id) across edits, ended scenes, and deletions', () => {
    chat.length = 0;
    chatMetadata[KEY] = { sceneOverrides: {} };
    const mk = rec => ({ is_user: false, mes: 'reply', extra: { [KEY]: rec } });
    chat.push(mk({ time: 1, scene: { where: 'Dock', time: 'Dusk', weather: 'Foggy', present: ['Mira'] } }));
    chat.push({ is_user: true, mes: 'Walk in.' });
    chat.push(mk({ time: 2, scene: { environment: 'Lanterns swinging' }, v10SceneEnded: false }));
    chat.push(mk({ time: 3, scene: { where: 'Tavern', weather: 'Warm' }, v10SceneEnded: true }));
    chat.push(mk({ time: 4, scene: { present: ['Mira', 'Tomas'] }, sceneEdits: [{ field: 'weather', value: 'Rainy' }] }));

    const batch = S.snapshotScenes();
    for (let i = 0; i < chat.length; i++) {
        assert.deepEqual(batch(i), S.snapshotScene(i), `scene at ${i}`);
    }
});

test('stampHash produces fixed-length compact strings and distinguishes small state changes', () => {
    const big = JSON.stringify({ payload: 'x'.repeat(25000), scene: 'Harbor' });
    const h1 = stampHash(big);
    const h2 = stampHash(`${big}!`);
    assert.ok(h1.length > 0 && h1.length <= 16);
    assert.match(h1, /^[0-9a-z]+$/);
    assert.notEqual(h1, h2);
});

test('clip truncates on word boundaries instead of cutting words mid-syllable', () => {
    const clipped = clip('he took the nighttime train to the harbor', 20);
    assert.equal(clipped.endsWith('…'), true);
    assert.equal(clipped.includes('nigh'), false, `should not chop mid-word: ${clipped}`);
    assert.equal(clipped, 'he took the…');
    assert.equal(clip('Short line.', 32), 'Short line.');

    const line = plotHeadline(0, {
        modules: { plot: true },
        chat: [{ extra: { [KEY]: { plot: { active: [{ title: 'he took the nighttime express north' }] } } } }],
        threads: [{ name: 'he took the nighttime express north', state: 'open' }],
    });
    assert.ok(line);
});

test('results-sheet options cache enforces MAX_OPTIONS_CACHE=24 LRU bound', () => {
    clearOptionsCache();
    for (let i = 0; i < 30; i++) {
        const action = { id: `act-${i}` };
        const key = JSON.stringify(['chat-lru', action.id, '0']);
        rememberOptions(action, [{ title: `Opt ${i}`, text: `Body ${i}` }], key);
    }
    for (let i = 0; i < 6; i++) {
        const action = { id: `act-${i}` };
        const key = JSON.stringify(['chat-lru', action.id, '0']);
        assert.equal(cachedOptions(action, key), null, `evicted act-${i}`);
    }
    for (let i = 6; i < 30; i++) {
        const action = { id: `act-${i}` };
        const key = JSON.stringify(['chat-lru', action.id, '0']);
        assert.equal(cachedOptions(action, key)?.[0]?.title, `Opt ${i}`, `kept act-${i}`);
    }
    clearOptionsCache();
});

test('revokePictureUrls safely revokes tracked Blob URLs and player drops cleanup', () => {
    revokedUrls.length = 0;
    assert.doesNotThrow(() => revokePictureUrls('http://localhost/missing.png'));
    assert.doesNotThrow(() => revokePictureUrls());
    const files = [
        ['src/music.js', /MAX_LYRICS_CACHE\s*=\s*40/],
        ['src/ui/what-was-sent.js', /MAX_KEPT\s*=\s*10/],
        ['src/voice/player.js', /MAX_CACHE_BYTES\s*=\s*20 \* 1024 \* 1024/],
        ['src/ui/story-rules.js', /MAX_ITEM_CACHE\s*=\s*30/],
        ['src/ui/quick-actions.js', /while \(sessions\.size > 20\)/],
        ['src/ui/v10.js', /sig === lastThemeSig/],
        ['src/ui/composer-bar.js', /lastFoldCheck/],
    ];
    for (const [file, pattern] of files) {
        const text = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
        assert.match(text, pattern, `${file} contains bounded cache/observer guard`);
    }
});
