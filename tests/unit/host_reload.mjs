import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync(new URL('../../manifest.json', import.meta.url), 'utf8'));
const index = readFileSync(new URL('../../index.js', import.meta.url), 'utf8');

function host() {
    const timers = [], listeners = {};
    let reloads = 0;
    globalThis.location = { reload: () => { reloads += 1; } };
    globalThis.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
    globalThis.SillyTavern = { getContext: () => ({ eventTypes: { SETTINGS_UPDATED: 'settings_updated' }, eventSource: { on: (type, fn) => { listeners[type] = fn; } } }) };
    return { timers, listeners, reloads: () => reloads };
}

test('every hook in the manifest names a function the entry file exports', () => {
    assert.deepEqual(Object.keys(manifest.hooks).sort(), ['disable', 'enable', 'update']);
    const exported = index.match(/export \{([^}]+)\} from '\.\/src\/host-reload\.js'/)[1].split(',').map(name => name.trim());
    for (const name of Object.values(manifest.hooks)) assert.ok(exported.includes(name), name);
});

test('an update reloads the page once, a second after the hook', async () => {
    const real = globalThis.setTimeout;
    const h = host();
    try {
        const { reloadAfterUpdate } = await import('../../src/host-reload.js?update');
        reloadAfterUpdate(); reloadAfterUpdate();
        assert.deepEqual(h.timers.map(t => t.ms), [1000]);
        h.timers[0].fn();
        assert.equal(h.reloads(), 1);
    } finally { globalThis.setTimeout = real; }
});

test('turning the extension on or off reloads after the host saves the switch, or after five seconds', async () => {
    const real = globalThis.setTimeout;
    const h = host();
    try {
        const { reloadAfterSwitch } = await import('../../src/host-reload.js?switch');
        reloadAfterSwitch();
        assert.equal(h.reloads(), 0);
        assert.deepEqual(h.timers.map(t => t.ms), [5000]);
        Object.values(h.listeners)[0]();
        assert.deepEqual(h.timers.map(t => t.ms), [5000, 300]);
        h.timers[1].fn(); h.timers[0].fn();
        assert.equal(h.reloads(), 1);
    } finally { globalThis.setTimeout = real; }
});
