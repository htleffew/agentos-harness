import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import { startPerfRecorder, timed } from '../src/perf.js';

test('an offline desk keeps the newest 400 measurements and retries one batch at a time', async t => {
    let tick;
    let clock = 0;
    let finish;
    const requests = [];
    t.mock.method(globalThis, 'setInterval', fn => { tick = fn; });
    t.mock.method(performance, 'now', () => clock);
    t.mock.method(globalThis, 'fetch', (_url, options) => {
        if (!options) return Promise.resolve({ json: async () => ({ version: 'test' }) });
        requests.push(JSON.parse(options.body));
        return new Promise(resolve => { finish = resolve; });
    });
    const host = globalThis.SillyTavern;
    globalThis.SillyTavern = { getContext: () => ({ chat: [] }) };
    t.after(() => { if (host) globalThis.SillyTavern = host; else delete globalThis.SillyTavern; });
    startPerfRecorder({ address: () => 'localhost:8295' });
    function recordRange(start, end) {
        for (let i = start; i < end; i++) timed('event-' + i, () => { clock += 60; })();
    }
    recordRange(0, 400);
    tick();
    recordRange(400, 700);
    tick();
    assert.equal(requests.length, 1);
    finish({ ok: false, status: 503 });
    await setImmediate();
    tick();
    assert.equal(requests.length, 2);
    assert.deepEqual(requests[1].rows.map(row => row.event),
        Array.from({ length: 400 }, (_, i) => 'event-' + (300 + i)));
    finish({ ok: true });
    await setImmediate();
    tick();
    assert.equal(requests.length, 2);
});
