// B85: the log keeps its entries in memory at once and writes browser storage once per burst, not on every
// addLog/updateLog call (the whole list can be ~2.6 MB).
import assert from 'node:assert/strict';
import test from 'node:test';

const STORE = 'roleplay_instructions_log';
const store = new Map();
const writes = { count: 0 };
const handlers = new Map();

globalThis.localStorage = {
    getItem: key => store.has(key) ? store.get(key) : null,
    setItem: (key, value) => { writes.count += 1; store.set(key, String(value)); },
    removeItem: key => store.delete(key),
};
globalThis.addEventListener = (type, fn) => { handlers.set(type, [...(handlers.get(type) || []), fn]); };
globalThis.document = { visibilityState: 'visible' };

const log = await import('../../src/log.js');
const fire = type => { for (const fn of handlers.get(type) || []) fn(); };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

test('an add and its update write storage once, after the burst, and read back at once', async () => {
    const before = writes.count;
    const entry = log.addLog({ what: 'burst one', sent: 'x'.repeat(7000) });
    log.updateLog(entry, { ok: true, got: 'the answer' });
    assert.equal(writes.count, before, 'no storage write inside the burst');
    assert.equal(log.logEntries()[0].ok, true, 'the list reads the new state at once');
    await wait(500);
    assert.equal(writes.count, before + 1, 'one write once the burst stops');
});

test('a page that hides or closes flushes the pending entry', () => {
    const hidden = writes.count;
    log.addLog({ what: 'tab hides' });
    assert.equal(writes.count, hidden);
    const visible = globalThis.document.visibilityState;
    globalThis.document.visibilityState = 'hidden';
    fire('visibilitychange');
    globalThis.document.visibilityState = visible;
    assert.equal(writes.count, hidden + 1, 'a hidden tab writes the pending entry');

    const closed = writes.count;
    log.addLog({ what: 'page closes' });
    fire('pagehide');
    assert.equal(writes.count, closed + 1, 'pagehide writes the pending entry');
});

test('clear writes at once, and a reload writes the pending entry before reading it back', () => {
    const cleared = writes.count;
    log.clearLog();
    assert.equal(writes.count, cleared + 1, 'clear is not left in a timer');
    assert.deepEqual(JSON.parse(store.get(STORE)), []);

    log.addLog({ what: 'reload keeps it' });
    const back = log.reloadLog();
    assert.ok(back.some(entry => entry.what === 'reload keeps it'), 'the pending entry reached storage before the reread');
});

test('the list keeps MAX entries and the stored copy matches after a flush', async () => {
    log.clearLog();
    for (let i = 0; i < 130; i += 1) log.addLog({ what: `entry ${i}` });
    assert.equal(log.logEntries().length, 120);
    fire('pagehide');
    const saved = JSON.parse(store.get(STORE));
    assert.equal(saved.length, 120);
    assert.equal(saved.at(-1).what, 'entry 129');
    log.clearLog();
});
