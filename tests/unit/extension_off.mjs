// The whole-extension switch. Switched off, the extension used to load the desktop's text model each time the app came to
// the front, and its queued jobs still ran. Off means nothing it starts by itself reaches a model: the queue holds its jobs, the warm-up is not sent, and a background route chain sends nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const KEY = 'roleplay_instructions';
const st = { enabled: true };
let fetched = 0;
globalThis.fetch = async () => { fetched++; throw new Error('no network in this test'); };
globalThis.SillyTavern = { getContext: () => ({ chat: [], chatMetadata: {}, extensionSettings: { [KEY]: st, connectionManager: { profiles: [] } }, saveSettingsDebounced() {}, eventSource: { on() {} }, eventTypes: {}, event_types: {} }) };
const Q = await import('../../src/memory/queue.js');
const R = await import('../../src/routing.js');

test('a paused queue keeps its jobs, sends no warm-up, and runs them once it is let go', async () => {
    let off = true, warmed = 0;
    const ran = [];
    const q = Q.createQueue({ store: Q.memoryStore(), timers: false, paused: () => off, warm: async () => { warmed++; return true; },
        handlers: { capture: { run: async job => { ran.push(job.subject); return { ok: true, route: 'desktop', value: {} }; }, commit: async () => {} } } });
    assert.equal(await q.warmUp(), false);
    await q.enqueue({ chatId: 'c', kind: 'capture', subject: 'm1', order: 1, model: 'gemma4:12b', sources: { m1: 'a' } });
    await q.pump();
    assert.deepEqual([warmed, ran, q.stats().waiting], [0, [], 1]);
    off = false;
    assert.equal(await q.warmUp(), true);
    await q.pump();
    assert.deepEqual([warmed, ran, q.stats().waiting], [1, ['m1'], 0]);
});

test('a paused queue sets no timer: it does not wake itself while it is paused', async () => {
    let asked = 0;
    const q = Q.createQueue({ store: Q.memoryStore(), paused: () => { asked++; return true; },
        handlers: { capture: { run: async () => ({ ok: true, route: 'desktop', value: {} }), commit: async () => {} } } });
    await q.enqueue({ chatId: 'c', kind: 'capture', subject: 'm1', order: 1, model: 'gemma4:12b', sources: { m1: 'a' } });
    await q.pump();
    const after = asked;
    await new Promise(resolve => setTimeout(resolve, 300));
    assert.equal(asked, after);
    assert.equal(q.stats().waiting, 1);
});

test('a job the off switch stopped keeps its retries: it is queued again with the same count of tries', async () => {
    const q = Q.createQueue({ store: Q.memoryStore(), timers: false,
        handlers: { capture: { run: async () => ({ ok: false, off: true, reason: R.EXTENSION_OFF }), commit: async () => {} } } });
    await q.enqueue({ chatId: 'c', kind: 'capture', subject: 'm1', order: 1, model: 'gemma4:12b', sources: { m1: 'a' } });
    await q.pump();
    const job = q.jobs()[0];
    assert.deepEqual([q.stats().waiting, job.state, job.tries || 0], [1, 'queued', 0]);
});

test('with the extension off a background route chain sends nothing and says why; a tapped one is not stopped by the switch', async () => {
    st.enabled = false;
    fetched = 0;
    const held = await R.runChain([{ route: 'main' }], { job: 'capture', user: 'x' });
    assert.deepEqual([held.ok, held.off, held.reason, held.attempts.length, fetched], [false, true, R.EXTENSION_OFF, 0, 0]);
    const tapped = await R.runChain([{ route: 'main' }], { job: 'capture', user: 'x', tap: true }).catch(error => ({ reason: String(error?.message || error) }));
    assert.notEqual(tapped.reason, R.EXTENSION_OFF);
    st.enabled = true;
});

test('every start-up path that sends by itself reads the switch', () => {
    const read = rel => fs.readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
    assert.match(read('src/memory/queue.js'), /paused: extensionOff/);
    assert.match(read('src/memory/queue.js'), /const reopen = async \(\) => \{\s+if \(extensionOff\(\)\) return;/);
    assert.match(read('src/memory/queue.js'), /if \(onPhone\(\) && !extensionOff\(\)\) autoDownloadPhoneModel/);
    assert.match(read('src/recall.js'), /if \(settings\(\)\.enabled === false \|\| !c\.chatMetadata/);
    assert.match(read('index.js'), /address: \(\) => \(settings\(\)\.enabled === false \? '' :/);
    assert.match(read('src/ui/panel.js'), /if \(v\) resumeDesktopQueue\(\);/);
    // Picture and backdrop retries, the desktop's Ollama probe and a waiting phone-model download. The desk hold during a
    // reply is gone: the desktop's GPU manager orders the card, so the extension sends nothing to the desk when a reply starts.
    assert.match(read('src/image/scene-picture-page.js'), /export async function retryWaiting\(\) \{\s+if \(settings\(\)\.enabled === false\) return;/);
    assert.match(read('src/image/backdrop-page.js'), /export async function retryWaiting\(\) \{\s+if \(settings\(\)\.enabled === false\) return;/);
    assert.doesNotMatch(read('src/image/scene-picture-page.js') + read('src/image/desk-client.js'), /deskHold|api\/desk\/hold/);
    assert.match(read('src/memory/queue.js'), /if \(desktopHost\(\) && !extensionOff\(\)\) detectLocalOllama/);
    assert.match(read('src/memory/phone-model.js'), /state\.status === 'downloading' \|\| settings\(\)\.enabled === false/);
});
