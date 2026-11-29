// B64: editing a background job's chain and reading why a local route failed. Run with: node --test tests/t_route_edit.js
// A fake host holds the settings and the saved profiles; the status endpoint is a stub, so nothing leaves this process.
import assert from 'node:assert/strict';
import test from 'node:test';

const KEY = 'roleplay_instructions';
const profiles = [
    { id: 'p-desktop', name: 'Desktop', api: 'custom', model: 'gemma4:12b', 'api-url': 'http://100.97.0.9:11434/v1', preset: '' },
    { id: 'p-nano', name: 'NanoGPT', api: 'nanogpt', model: 'deepseek/deepseek-v4.1-flash', preset: '' },
    { id: 'p-extra', name: 'Second desktop', api: 'custom', model: 'llama', 'api-url': 'http://127.0.0.1:9/v1', preset: '' },
];
const host = {
    extensionSettings: { [KEY]: {}, connectionManager: { profiles }, disabledExtensions: [] },
    saveSettingsDebounced() {}, getCurrentChatId: () => 'chat-1', chat: [], characters: [],
    mainApi: 'openai', chatCompletionSettings: { chat_completion_source: 'custom', custom_url: 'http://127.0.0.1:9/v1' },
    getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
    // A profile on the slow server below sends to it; every other profile refuses, so no other model is called.
    ConnectionManagerRequestService: { getSupportedProfiles: () => profiles, sendRequest: async (profileId, messages, maxTokens, custom = {}) => {
        const profile = profiles.find(p => p.id === profileId);
        if (!profile?.slow) throw new Error('no model call in this suite');
        const response = await realFetch(`${profile['api-url']}/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ messages, max_tokens: maxTokens }), signal: custom.signal });
        return response.json();
    } },
    generateRaw: async () => rawAnswers.shift() ?? '',
};
const rawAnswers = [];
// B64: a slow desktop. It answers after slowMs, as her gemma4:12b does for a 13,000-token capture (9 to 17 s).
const http = await import('node:http');
let slowMs = 0;
let slowContent = 'The gate is open.';
const slowServer = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => setTimeout(() => {
        if (res.destroyed) return;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ index: 0, message: { role: 'assistant', content: slowContent }, finish_reason: 'stop' }], usage: { prompt_tokens: 13000, completion_tokens: 500 } }));
    }, slowMs));
});
await new Promise(resolve => slowServer.listen(0, '127.0.0.1', resolve));
const slowUrl = `http://127.0.0.1:${slowServer.address().port}/v1`;
const realFetch = globalThis.fetch;
globalThis.SillyTavern = { getContext: () => host };
globalThis.toastr = { warning() {}, info() {}, error() {} };
// The window the TauriTavern bridge dispatches its error event on.
const win = new EventTarget();
globalThis.addEventListener = win.addEventListener.bind(win);
globalThis.dispatchEvent = win.dispatchEvent.bind(win);

let status = { kind: 'ok', models: ['gemma4:12b'] };
const statusCalls = [];
globalThis.fetch = async (url, init) => {
    if (String(url) === '/api/backends/chat-completions/status') {
        statusCalls.push(JSON.parse(init.body));
        if (status.kind === 'hang') return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
        if (status.kind === 'refused') return new Response(JSON.stringify({ error: true, data: { data: [] } }));
        if (status.kind === 'tt-timeout') return new Response(JSON.stringify({ error: true, message: 'The request timed out before the target service responded.', data: { data: [] } }));
        return new Response(JSON.stringify({ data: status.models.map(id => ({ id })) }));
    }
    throw new Error(`unexpected fetch ${url}`);
};

const routing = await import('../src/routing.js');
const st = await import('../src/st.js');
const { JOBS, RECOMMENDED_CHAINS, chainFor, setJobChain, addableRoutes, addRouteToChain, removeRouteFromChain, useOwnChain, followedJob, routeEntry,
    LAST_ROUTE_LINE, diagnoseLocal, isTailnetUrl, TAILSCALE_LINE, OFFLINE_LINE, runChain, resetRouteHealth, routeHealth } = routing;

function reset() {
    host.extensionSettings[KEY] = {};
    status = { kind: 'ok', models: ['gemma4:12b'] };
    statusCalls.length = 0;
    resetRouteHealth();
}
const routesOf = job => chainFor(job).map(routing.entryKey);

// First, so no earlier probe's hold is still open.
test('a failed probe holds the host\'s one error toast; an answered probe and other errors still reach it', async () => {
    reset();
    const toasts = [];
    status = { kind: 'refused' };
    await st.probeStatus({ chat_completion_source: 'custom', custom_url: 'x' });
    // TauriTavern's script.js listener (on her phone it is added before any extension loads; the browser suite checks that).
    globalThis.addEventListener('tauritavern:backend-error', event => toasts.push(event.detail.message));
    const fire = message => globalThis.dispatchEvent(new CustomEvent('tauritavern:backend-error', { detail: { message } }));
    fire('Failed to get chat completions status: connection refused');
    assert.deepEqual(toasts, [], 'the failed probe\'s toast is held');
    fire('Failed to get chat completions status: connection refused');
    assert.equal(toasts.length, 1, 'only one per failed probe');
    status = { kind: 'ok', models: [] };
    await st.probeStatus({ chat_completion_source: 'custom', custom_url: 'x' });
    fire('Failed to get chat completions status: hers');
    assert.equal(toasts.length, 2, 'a probe that answered holds nothing');
    fire('Failed to save settings');
    assert.equal(toasts.length, 3, 'other host errors are untouched');
});

test('Add offers every route kind and each saved profile not already in the chain, the phone for the judgment call only', () => {
    reset();
    const keys = addableRoutes('capture').map(item => item.key);
    // Capture's recommended chain holds desktop, nanogpt, openrouterFree, openrouter and main.
    assert.deepEqual(keys, ['googleFree', 'profile:p-desktop', 'profile:p-nano', 'profile:p-extra']);
    assert.ok(!keys.includes('phone'), 'the on-phone model is offered to the judgment call only');
    assert.deepEqual(addableRoutes('judgment').map(item => item.key).filter(key => !key.startsWith('profile:')), ['nanogpt', 'openrouterFree', 'googleFree', 'openrouter', 'main']);
    assert.deepEqual(addableRoutes('tidy').map(item => item.key).slice(0, 4), ['openrouterFree', 'googleFree', 'main', 'profile:p-desktop']);
});

test('an added route carries the recommended model, a model she names, and a saved profile its own', () => {
    reset();
    let done = addRouteToChain('tidy', { route: 'main' });
    assert.equal(done.ok, true);
    assert.deepEqual(chainFor('tidy').at(-1), { route: 'main' });
    done = addRouteToChain('tidy', { route: 'googleFree' });
    assert.deepEqual(chainFor('tidy').at(-1), { route: 'googleFree', model: 'gemma-4-31b-it' }, 'the usual free Gemma');
    done = addRouteToChain('tidy', { route: 'openrouterFree' }, 'some/other:free');
    assert.deepEqual(chainFor('tidy').at(-1), { route: 'openrouterFree', model: 'some/other:free' });
    done = addRouteToChain('tidy', { route: 'override', profileId: 'p-extra' });
    assert.deepEqual(chainFor('tidy').at(-1), { route: 'override', profileId: 'p-extra' }, 'a saved profile uses its own model');
    assert.deepEqual(routesOf('tidy'), ['desktop', 'nanogpt', 'openrouter', 'main', 'googleFree', 'openrouterFree', 'profile:p-extra']);
    // The recommended step of the job is reused for a route it already recommends (Chapter close's NanoGPT model).
    assert.deepEqual(routeEntry('storySoFar', 'nanogpt'), { route: 'nanogpt', model: 'z-ai/glm-5.3' });
    // A paid route keeps its price only with the model it was read for.
    assert.ok(routeEntry('capture', 'openrouter').price, 'the recommended paid model keeps its price');
    assert.equal(routeEntry('capture', 'openrouter', 'other/model').price, undefined);
});

test('a route already in the chain, a profile twice, the phone on another job and a follower are refused', () => {
    reset();
    assert.equal(addRouteToChain('capture', { route: 'desktop' }).problem, 'That route is already in this chain.');
    assert.equal(addRouteToChain('capture', { route: 'override', profileId: 'p-nano' }).ok, true);
    assert.equal(addRouteToChain('capture', { route: 'override', profileId: 'p-nano' }).problem, 'That route is already in this chain.');
    assert.equal(addRouteToChain('capture', { route: 'phone' }).problem, 'The on-phone model takes judgment calls only.');
    assert.match(addRouteToChain('choices', { route: 'googleFree' }).problem, /follows Capture/);
    assert.equal(addRouteToChain('capture', { route: 'googleFree' }, '   ').ok, true, 'a blank model takes the recommended one');
    assert.equal(chainFor('capture').at(-1).model, 'gemma-4-31b-it');
});

test('Remove takes a route out and refuses the last one', () => {
    reset();
    setJobChain('tidy', [{ route: 'desktop', model: 'gemma4:12b' }, { route: 'main' }]);
    assert.equal(removeRouteFromChain('tidy', 0).ok, true);
    assert.deepEqual(chainFor('tidy'), [{ route: 'main' }]);
    const refused = removeRouteFromChain('tidy', 0);
    assert.equal(refused.ok, false);
    assert.equal(refused.problem, LAST_ROUTE_LINE);
    assert.deepEqual(chainFor('tidy'), [{ route: 'main' }], 'the last route stays');
});

test('Use its own routes copies the followed chain; Reset follows again; the leader is untouched', () => {
    reset();
    assert.equal(followedJob('choices'), 'capture');
    const own = useOwnChain('choices');
    assert.deepEqual(own, chainFor('capture'));
    assert.equal(followedJob('choices'), '');
    assert.equal(addRouteToChain('choices', { route: 'googleFree' }).ok, true);
    assert.equal(chainFor('choices').length, chainFor('capture').length + 1);
    assert.deepEqual(chainFor('capture'), RECOMMENDED_CHAINS.capture, 'Capture keeps its routes');
    setJobChain('choices', null);
    assert.equal(followedJob('choices'), 'capture');
    assert.deepEqual(chainFor('choices'), chainFor('capture'));
});

test('a chain saved by an earlier version loads as it was', () => {
    reset();
    const old = [{ route: 'nanogpt', model: 'deepseek/deepseek-v4.1-flash', effort: 'none' }, { route: 'desktop', model: 'gemma4:12b', timeoutMs: 8000 },
        { route: 'override', profileId: 'p-nano' }, { route: 'main' }];
    host.extensionSettings[KEY] = { routing: { version: 1, routes: {}, chains: { capture: structuredClone(old) } } };
    assert.deepEqual(chainFor('capture'), old);
    assert.deepEqual(chainFor('statSheets'), old, 'and the jobs that follow it');
    for (const id of Object.keys(JOBS)) assert.ok(chainFor(id).length > 0);
});

test('the diagnosis: tailnet silence, phone offline, a refused connection, a server on another address', () => {
    reset();
    assert.equal(isTailnetUrl('http://100.97.0.9:11434/v1'), true);
    assert.equal(isTailnetUrl('http://desk.tail1234.ts.net:11434'), true);
    assert.equal(isTailnetUrl('http://192.168.1.4:11434'), false);
    assert.equal(diagnoseLocal('silent', 'http://100.97.0.9:11434/v1'), TAILSCALE_LINE);
    assert.equal(diagnoseLocal('refused', 'http://100.97.0.9:11434/v1'), 'The desktop answered, but its model server is down. Start it on the desktop, then try again.');
    assert.match(diagnoseLocal('silent', 'http://192.168.1.4:11434/v1'), /^The desktop did not answer at 192\.168\.1\.4:11434\. Check that it is awake/);
    const saved = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', { value: { onLine: false }, configurable: true });
    try {
        assert.equal(diagnoseLocal('silent', 'http://100.97.0.9:11434/v1'), OFFLINE_LINE);
    } finally { if (saved) Object.defineProperty(globalThis, 'navigator', saved); else delete globalThis.navigator; }
});

test('a job whose desktop probe fails says why in its receipt and the route health', async () => {
    reset();
    status = { kind: 'tt-timeout' };
    const run = await runChain([{ route: 'desktop', model: 'gemma4:12b' }], { job: 'capture', user: 'x' });
    assert.equal(run.ok, false);
    assert.match(run.attempts[0].receipt, /no answer to the 4 s probe; skipped for 10 minutes/);
    assert.ok(run.attempts[0].receipt.endsWith(TAILSCALE_LINE), run.attempts[0].receipt);
    assert.equal(routeHealth()['desktop:p-desktop'].diagnosis, TAILSCALE_LINE);
    reset();
    status = { kind: 'refused' };
    const refused = await runChain([{ route: 'desktop', model: 'gemma4:12b' }], { job: 'capture', user: 'x' });
    assert.match(refused.attempts[0].receipt, /its model server is down/);
});

test('probeStatus reads silence, refusal and the model list in one request each', async () => {
    reset();
    status = { kind: 'hang' };
    const silent = await st.probeStatus({ chat_completion_source: 'custom', custom_url: 'http://100.97.0.9:11434/v1' }, { timeoutMs: 50 });
    assert.deepEqual([silent.ok, silent.kind], [false, 'silent']);
    status = { kind: 'refused' };
    assert.equal((await st.probeStatus({ chat_completion_source: 'custom', custom_url: 'x' })).kind, 'refused');
    status = { kind: 'tt-timeout' };
    assert.equal((await st.probeStatus({ chat_completion_source: 'custom', custom_url: 'x' })).kind, 'silent', 'TauriTavern\'s timeout message reads as silence');
    status = { kind: 'ok', models: ['gemma4:12b', 'qwen3:8b'] };
    const ok = await st.probeStatus({ chat_completion_source: 'custom', custom_url: 'x' });
    assert.deepEqual([ok.ok, ok.models], [true, ['gemma4:12b', 'qwen3:8b']]);
    assert.equal(statusCalls.length, 4);
    assert.equal(st.hasModel(['gemma4:latest'], 'gemma4'), true);
    assert.equal(st.hasModel(['gemma4:12b'], 'gemma4:12b'), true);
    assert.equal(st.hasModel(['gemma4:27b'], 'gemma4:12b'), false);
    assert.equal(st.serverRoot('http://100.97.0.9:11434/v1/'), 'http://100.97.0.9:11434');
});

// ---- B64 additions of 28 November: the desktop's time limit and the unusable answers in the log ----

test.after(() => { slowServer.closeAllConnections?.(); slowServer.close(); });
const withSlowProfile = async fn => {
    profiles.push({ id: 'p-slow', name: 'Slow desktop', api: 'custom', model: 'gemma4:12b', 'api-url': slowUrl, preset: '', slow: true });
    try { return await fn(); } finally { profiles.splice(profiles.findIndex(p => p.id === 'p-slow'), 1); }
};

test('a background job waits for a desktop that takes 12 s, even on a chain saved with the old 8 s limit, and the desktop stays up', async () => {
    reset();
    slowMs = 12000;
    await withSlowProfile(async () => {
        const started = Date.now();
        const run = await runChain([{ route: 'override', profileId: 'p-slow', timeoutMs: 8000 }, { route: 'main' }], { job: 'capture', user: 'File this.' });
        const took = Date.now() - started;
        assert.equal(run.ok, true, JSON.stringify(run.attempts.map(a => a.receipt)));
        assert.equal(run.route, 'override', 'the desktop answered');
        assert.ok(took >= 12000 && took < 20000, `it waited for the answer (${took} ms)`);
        assert.equal(routeHealth()['override:p-slow'].down, false, 'and is not marked down');
        assert.equal(routing.DESKTOP_BACKGROUND_MS, 60000);
    });
});

test('a desktop that answered its probe and then runs past a tapped call\'s limit is not marked down; the judgment call keeps its short limit', async () => {
    reset();
    slowMs = 2000;
    await withSlowProfile(async () => {
        const tapped = await runChain([{ route: 'override', profileId: 'p-slow', timeoutMs: 500 }, { route: 'main' }], { job: 'capture', user: 'x', background: false });
        assert.equal(tapped.attempts[0].outcome, 'timeout');
        assert.match(tapped.attempts[0].receipt, /it answered its probe, so only this job moves on/);
        assert.equal(routeHealth()['override:p-slow'].down, false, 'the next job still tries the desktop');
        const next = await runChain([{ route: 'override', profileId: 'p-slow', timeoutMs: 500 }], { job: 'capture', user: 'x', background: false });
        assert.notEqual(next.attempts[0].outcome, 'skipped', 'it is tried again');
        const started = Date.now();
        const judged = await runChain([{ route: 'override', profileId: 'p-slow', timeoutMs: 500 }], { job: 'judgment', user: 'x' });
        assert.equal(judged.attempts[0].outcome, 'timeout');
        assert.ok(Date.now() - started < 1800, 'the judgment call keeps its own limit in the background');
    });
    slowMs = 0;
});

test('the log keeps each unusable answer, first and repair, labelled and capped', async () => {
    reset();
    const { logEntries } = await import('../src/log.js');
    const long = `Sure! ${'x'.repeat(5000)}`;
    rawAnswers.push(long, 'Here are the records: none.');
    const schema = { name: 'capture', value: { type: 'object', required: ['facts'], properties: { facts: { type: 'array' } } } };
    const run = await runChain([{ route: 'main' }], { job: 'capture', user: 'File this.', schema, label: 'B64 unusable' });
    assert.equal(run.ok, false);
    const entry = logEntries().find(e => e.what === 'B64 unusable');
    assert.match(entry.got, /^Attempt 1, Main API, first answer:\nSure! x+\n\[1006 more characters left out\]/);
    assert.match(entry.got, /\n\nAttempt 1, Main API, repair answer:\nHere are the records: none\.$/);
    assert.match(entry.details.at(-1), /could not be used: The answer held no JSON\. The repair request did not fix it/);
    // A later route that answers keeps the earlier unusable answers above its own.
    reset();
    rawAnswers.push('no json', 'still none');
    slowMs = 0;
    slowContent = '{"facts":["The gate is open."]}';
    await withSlowProfile(async () => {
        const fell = await runChain([{ route: 'main' }, { route: 'override', profileId: 'p-slow' }], { job: 'capture', user: 'x', schema, label: 'B64 later', tokens: 20 });
        assert.equal(fell.ok, true);
    });
    slowContent = 'The gate is open.';
    const later = logEntries().find(e => e.what === 'B64 later');
    assert.equal(later.got, 'Attempt 1, Main API, first answer:\nno json\n\nAttempt 1, Main API, repair answer:\nstill none\n\nAttempt 2 answered:\n{"facts":["The gate is open."]}');
});