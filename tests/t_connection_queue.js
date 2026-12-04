// B67: a queue per connection, and per job a choice to wait or fall back. Run with: node --test tests/t_connection_queue.js
// The suite starts its own copy of tests/mock.js on a free port (its own request log and mode file) and a fake
// SillyTavern host whose request services post to it, so every count and order below is what the mock recorded.
// No real model: every request goes to the mock on 127.0.0.1.
import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KEY = 'roleplay_instructions';
const here = path.dirname(fileURLToPath(import.meta.url));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ri-b67-'));
const LOG = path.join(dir, 'requests.jsonl'), MODE = path.join(dir, 'mode.json');
fs.writeFileSync(MODE, '{}');
const port = await new Promise(resolve => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/_API_KEY$|_TOKEN$/.test(k)));
const mock = spawn(process.execPath, [path.join(here, 'mock.js')], { env: { ...env, RI_MOCK_PORT: String(port), RI_MOCK_LOG: LOG, RI_MOCK_MODE: MODE, RI_MOCK_DIR: dir }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((resolve, reject) => { mock.stdout.on('data', d => { if (/mock on/.test(String(d))) resolve(); }); mock.on('exit', code => reject(new Error(`mock exited ${code}`))); });
test.after(() => { mock.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
const base = `http://127.0.0.1:${port}/v1`;

const setMode = value => fs.writeFileSync(MODE, JSON.stringify(value));
const resetLog = () => fs.writeFileSync(LOG, '');
const rows = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : []);
const markOf = row => ((row.messages || []).map(m => String(m.content)).join('\n').match(/ORDER (\w+)/) || [])[1] || '';

// SillyTavern's request services, posting to the mock. Like SillyTavern for a Google source, the provider's own words
// come back in the error, so a stated wait ("Please retry in 0.4s") reaches the extension.
async function post(data, signal) {
    const response = await fetch(`${base}/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: data.messages, model: data.model, max_tokens: data.max_tokens, stream: false }), signal });
    const json = await response.json();
    if (!response.ok || json.error) throw Object.assign(new Error(String(json.error?.message || response.statusText)), { status: response.status });
    return json;
}
const profiles = [
    { id: 'p-mock', name: 'Mock desktop', api: 'custom', model: 'mock-a', 'api-url': base, preset: '' },
    { id: 'p-cloud', name: 'Mock cloud', api: 'openrouter', model: 'mock-b', preset: '' },
];
const host = {
    extensionSettings: { [KEY]: {}, connectionManager: { profiles }, disabledExtensions: [] },
    saveSettingsDebounced() {}, getCurrentChatId: () => 'chat-1', chat: [], characters: [], name1: 'Mira', name2: 'Captain',
    mainApi: 'openai', chatCompletionSettings: { chat_completion_source: 'custom', custom_url: base, custom_include_body: '' },
    getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
    generateRaw: async ({ prompt, systemPrompt, responseLength }) => {
        const json = await post({ messages: [...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []), ...prompt], model: 'mock-main', max_tokens: responseLength });
        return json.choices[0].message.content;
    },
    ChatCompletionService: { processRequest: (data, _o, _extract, signal) => post(data, signal) },
    ConnectionManagerRequestService: {
        getSupportedProfiles: () => profiles,
        async sendRequest(profileId, prompt, maxTokens, custom = {}, override = {}) {
            const profile = profiles.find(p => p.id === profileId);
            const json = await post({ messages: prompt, max_tokens: maxTokens, model: override.model || profile.model }, custom.signal);
            return custom.extractData === false ? json : { content: json.choices[0].message.content };
        },
    },
};
globalThis.SillyTavern = { getContext: () => host };
globalThis.toastr = { warning() {}, info() {}, error() {} };
const store = new Map();
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
const realFetch = globalThis.fetch;
// The local route's probe asks SillyTavern's status endpoint; the mock desktop is up.
globalThis.fetch = async (url, init) => (String(url) === '/api/backends/chat-completions/status' ? new Response(JSON.stringify({ data: [{ id: 'mock-a' }] })) : realFetch(url, init));

const routing = await import('../src/routing.js');
const Q = await import('../src/connection-queue.js');
const { createQueue } = await import('../src/memory/queue.js');
const { executionSetting, runOperationChain, setExecutionSetting } = await import('../src/execution.js');
const activity = await import('../src/job-activity.js');
const { logEntries } = await import('../src/log.js');
const { runChain, resetRouteHealth, routeHealth, meterCall } = routing;

const DESKTOP = { route: 'desktop', profileId: 'p-mock', model: 'mock-a' };
const CLOUD = { route: 'openrouter', profileId: 'p-cloud', model: 'mock-b' };
const MAIN = { route: 'main', timeoutMs: 400 };
const LINE = `address:127.0.0.1:${port}`;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function reset(mode = {}) {
    resetRouteHealth();
    Q.resetConnectionQueues();
    host.extensionSettings[KEY] = {};
    setMode(mode);
    resetLog();
}

test('B67: the connection of each route: one address for the desktop and a local Main API, a profile with its model, a source with its model', () => {
    reset();
    assert.equal(Q.mainConnectionKey(), LINE, 'her chat on a local server shares the line of that server');
    assert.equal(Q.connectionKey(DESKTOP, routing.resolveRoute(DESKTOP)), LINE);
    assert.equal(Q.connectionKey(CLOUD, routing.resolveRoute(CLOUD)), 'profile:p-cloud|mock-b');
    assert.equal(Q.connectionKey({ route: 'nanogpt', model: 'glm' }, { kind: 'direct', source: 'nanogpt' }), 'nanogpt:glm');
    assert.equal(Q.connectionName('profile:p-cloud|mock-b'), 'saved profile Mock cloud (mock-b)');
    assert.equal(Q.connectionName(LINE), `the model server at 127.0.0.1:${port}`);
    host.chatCompletionSettings = { chat_completion_source: 'openrouter' };
    assert.equal(Q.mainConnectionKey(), 'main');
    host.chatCompletionSettings = { chat_completion_source: 'custom', custom_url: base, custom_include_body: '' };
});

test('B67: everything on one connection sends one at a time: the reply, then a tap, a judgment call, capture and tidy, with no timeout and no route set aside', async () => {
    reset({ delayMs: 150 });
    // Her chat reply starts first and holds the connection while it generates.
    Q.holdForReply(LINE);
    const reply = post({ messages: [{ role: 'user', content: 'ORDER reply' }], model: 'mock-main', max_tokens: 50 });
    await sleep(20);
    const started = Date.now();
    // Queued in the reverse of their order; each limit (400 ms) is shorter than the time in line.
    const runs = [
        runChain([MAIN], { job: 'tidy', user: 'ORDER tidy' }),
        runChain([MAIN], { job: 'capture', user: 'ORDER capture' }),
        runChain([MAIN], { job: 'judgment', user: 'ORDER judgment' }),
        runChain([MAIN], { job: 'carryOver', user: 'ORDER tap', background: false }),
    ];
    await sleep(30);
    const view = Q.connectionQueues()[LINE];
    assert.equal(view.reply, true);
    assert.deepEqual(view.waiting.map(w => w.job), ['carryOver', 'judgment', 'capture', 'tidy'], 'the line reads tap, judgment, capture, tidy');
    await reply;
    Q.releaseReply(LINE);
    const results = await Promise.all(runs);
    assert.ok(results.every(r => r.ok), results.map(r => r.reason).join(' | '));
    const sent = rows();
    assert.deepEqual(sent.map(markOf), ['reply', 'tap', 'judgment', 'capture', 'tidy'], 'the mock saw them in the stated order');
    for (let i = 1; i < sent.length; i++) assert.ok(sent[i].t - sent[i - 1].t >= 130, `request ${i} went after the one before it answered (${sent[i].t - sent[i - 1].t} ms)`);
    assert.ok(Date.now() - started > 400, 'the last one spent longer in line than its limit');
    assert.ok(results.every(r => r.attempts.length === 1 && r.attempts[0].outcome === 'completed'), 'no timeout from waiting');
    assert.equal(Object.values(routeHealth()).some(h => h.down), false, 'no route set aside');
    const entry = logEntries().find(item => /Tidy/.test(item.what));
    assert.ok(entry.details.some(line => /^Waiting for the model server at 127\.0\.0\.1:\d+: \d(st|nd|rd|th) in line\. The time limit starts when it is sent\.$/.test(line)), entry.details.join(' | '));
    assert.ok(entry.details.some(line => /^Waited \d+\.\d s in line for the model server/.test(line)));
});

test('B67: two requests in flight on a connection when its setting allows two', async () => {
    reset({ delayMs: 300 });
    Q.setConnectionLimit(LINE, 2);
    assert.equal(Q.connectionLimit(LINE), 2);
    const results = await Promise.all(['one', 'two', 'three'].map(name => runChain([MAIN], { job: 'capture', user: `ORDER ${name}` })));
    assert.ok(results.every(r => r.ok));
    const sent = rows();
    assert.equal(sent.length, 3);
    assert.ok(sent[1].t - sent[0].t < 150, 'the second went beside the first');
    assert.ok(sent[2].t - sent[0].t >= 250, 'the third waited for a slot');
    Q.setConnectionLimit(LINE, 1);
    assert.equal(host.extensionSettings[KEY].routing.connections[LINE], undefined, 'one clears the setting');
    assert.throws(() => Q.setConnectionLimit(LINE, 5), /1 to 4/);
});

test('B67: a job set to use the next route moves on from a busy connection at once; one set to wait waits; the defaults', async () => {
    reset();
    assert.equal(Q.jobBusyChoice('capture'), 'wait', 'background jobs wait by default');
    assert.equal(Q.jobBusyChoice('judgment'), 'next', 'judgment calls use the next route by default');
    assert.equal(executionSetting('writerItems').busy, 'tap', 'a tapped function waits 5 s, then uses the next route');
    assert.equal(Q.waitFor('tap'), 5000);

    // Another request holds the desktop's connection.
    let other = await Q.acquireConnection(LINE, { label: 'another request' });
    let t0 = Date.now();
    Q.setJobBusyChoice('capture', 'next');
    const moved = await runChain([DESKTOP, CLOUD], { job: 'capture', user: 'ORDER moved' });
    assert.equal(moved.route, 'openrouter');
    assert.equal(moved.attempts[0].outcome, 'skipped');
    assert.match(moved.attempts[0].receipt, /the model server at 127\.0\.0\.1:\d+ is busy with another request, so the job moved on at once/);
    assert.ok(Date.now() - t0 < 1000);

    Q.setJobBusyChoice('capture', null);
    t0 = Date.now();
    setTimeout(() => other.release(), 300);
    const waited = await runChain([DESKTOP, CLOUD], { job: 'capture', user: 'ORDER waited' });
    assert.equal(waited.route, 'desktop', 'the default waits for its connection');
    assert.ok(Date.now() - t0 >= 280);

    // A judgment call moves on at once by default.
    other = await Q.acquireConnection(LINE, { label: 'another request' });
    t0 = Date.now();
    const judged = await runChain([DESKTOP, CLOUD], { job: 'judgment', user: 'ORDER judged' });
    assert.equal(judged.route, 'openrouter');
    assert.ok(Date.now() - t0 < 1000);

    // A job with only one route waits whatever it is set to.
    Q.setJobBusyChoice('capture', 'next');
    t0 = Date.now();
    setTimeout(() => other.release(), 300);
    const only = await runChain([DESKTOP], { job: 'capture', user: 'ORDER only' });
    assert.equal(only.route, 'desktop');
    assert.ok(Date.now() - t0 >= 280);
    assert.deepEqual(rows().map(markOf), ['moved', 'waited', 'judged', 'only'], 'one request each, on the route that answered');
});

test('B67: a tapped function waits 5 s for its connection, then uses the next route; set to wait, it waits', { timeout: 20000 }, async () => {
    reset();
    const other = await Q.acquireConnection(LINE, { label: 'another request' });
    let t0 = Date.now();
    const tapped = await runChain([DESKTOP, CLOUD], { job: 'carryOver', user: 'ORDER tapped', background: false });
    const took = Date.now() - t0;
    assert.equal(tapped.route, 'openrouter');
    assert.ok(took >= 4900 && took < 6500, `waited ${took} ms`);
    assert.match(tapped.attempts[0].receipt, /so the job moved on after 5 s in line/);
    // Its own setting: Use the next route at once, through the function's chain.
    setExecutionSetting('writerItems', { mode: 'fixed', profileId: 'p-mock', fallback: true, busy: 'next' });
    assert.equal(executionSetting('writerItems').busy, 'next');
    t0 = Date.now();
    const fn = await runOperationChain('writerItems', { user: 'ORDER fn', tap: true });
    assert.equal(fn.ok, true);
    assert.equal(fn.attempts[0].outcome, 'skipped');
    assert.ok(Date.now() - t0 < 1000);
    setExecutionSetting('writerItems', { busy: 'wait' });
    t0 = Date.now();
    setTimeout(() => other.release(), 300);
    const fnWait = await runOperationChain('writerItems', { user: 'ORDER fnwait', tap: true });
    assert.equal(fnWait.attempts[0].outcome, 'completed');
    assert.ok(Date.now() - t0 >= 280);
    assert.throws(() => setExecutionSetting('writerItems', { busy: 'later' }), /Unknown choice/);
});

test('B67: a rate limit with a stated wait rests the connection, then sends again; the route stays up', async () => {
    reset({ rateLimit: { times: 1, model: 'mock-a', retryAfter: 1, message: 'Rate limit reached for mock-a. Please retry in 0.4s.' } });
    const t0 = Date.now();
    const run = await runChain([DESKTOP, CLOUD], { job: 'capture', user: 'ORDER limited' });
    assert.equal(run.route, 'desktop', 'it waited and sent again on the same route');
    assert.ok(Date.now() - t0 >= 380, 'it rested the stated 0.4 s');
    assert.deepEqual(run.attempts.map(a => a.outcome), ['rate-limit', 'completed']);
    assert.match(run.attempts[0].receipt, /the provider asked for a wait of 1 s, so the model server at .* rests that long then sends again/);
    const sent = rows();
    assert.deepEqual(sent.map(r => r.body && JSON.parse(r.body).model), ['mock-a', 'mock-a'], 'the mock saw the refused request and the one sent again, nothing else');
    assert.equal(routing.routeDownUntil('desktop'), 0, 'not set aside');
    // A route used by a job set to move on: the rest makes the connection busy, so it moves on at once.
    reset({ rateLimit: { times: 1, model: 'mock-a', message: 'Please retry in 2s.' } });
    const next = await runChain([DESKTOP, CLOUD], { job: 'capture', user: 'ORDER next', busy: 'next' });
    assert.equal(next.route, 'openrouter');
    assert.deepEqual(next.attempts.map(a => a.outcome), ['rate-limit', 'completed']);
    assert.match(next.attempts[0].receipt, /rests that long while this job moves on/);
    assert.equal(routing.routeDownUntil('desktop'), 0);
});

test('B67: a rate limit with no stated wait backs off twice, then sets the route aside and moves on; the mock counts each try', async () => {
    reset({ rateLimit: { times: 3, model: 'mock-a', message: 'Too many requests.' } });
    Q.resetConnectionQueues({ backoffMs: [200, 400] });
    const t0 = Date.now();
    const run = await runChain([DESKTOP, CLOUD], { job: 'capture', user: 'ORDER backoff' });
    assert.ok(Date.now() - t0 >= 580, 'it rested 0.2 s, then 0.4 s');
    assert.deepEqual(run.attempts.map(a => a.outcome), ['rate-limit', 'rate-limit', 'rate-limit', 'completed']);
    assert.match(run.attempts[0].receipt, /no wait was stated, so the model server at .* rests 1 s then sends again/);
    assert.match(run.attempts[2].receipt, /rate limited 3 times in a row, so it is skipped for 10 minutes/);
    assert.equal(run.route, 'openrouter');
    assert.deepEqual(rows().map(r => JSON.parse(r.body).model), ['mock-a', 'mock-a', 'mock-a', 'mock-b']);
    assert.ok(routing.routeDownUntil('desktop') > Date.now(), 'only now is the route set aside');
    Q.resetConnectionQueues();
});

// B72: live pass 5, her NanoGPT weekly quota. Capture rested 30 s and 60 s on NanoGPT and sent to it again each time,
// and never reached its later routes; a one-route chapter close did the same.
const NANO_QUOTA = 'Too many requests: NanoGPT endpoint failed with status 429: Weekly included input token limit exceeded. Enable "Use balance after limits" in your subscription settings at nano-gpt.com/subscription to continue using this model from your balance, use a paid model, or wait for the weekly reset.';

test('B72: a 429 that names a usage limit sets the route aside at once, and the job answers on the next route in the same run', async () => {
    reset({ rateLimit: { times: 5, model: 'mock-a', message: NANO_QUOTA } });
    const t0 = Date.now();
    // Her capture waits for a busy connection by default; the usage limit moves it on anyway.
    const run = await runChain([DESKTOP, CLOUD], { job: 'capture', user: 'ORDER quota' });
    assert.ok(Date.now() - t0 < 1500, `no rest before the next route (${Date.now() - t0} ms)`);
    assert.equal(run.ok, true);
    assert.equal(run.route, 'openrouter', 'answered on the next route in the same run');
    assert.deepEqual(run.attempts.map(a => a.outcome), ['rate-limit', 'completed']);
    assert.equal(run.attempts[0].usageLimit, true);
    assert.match(run.attempts[0].receipt, /^Attempt 1 of 2: Desktop over Tailscale \(mock-a\) hit its usage limit: .*Weekly included input token limit exceeded\..*; it is skipped for 10 minutes and the job moves on in \d+\.\d s\.$/);
    assert.doesNotMatch(run.attempts[0].receipt, /rests|sends again/);
    assert.deepEqual(rows().map(r => JSON.parse(r.body).model), ['mock-a', 'mock-b'], 'one request to the used-up route, then the next route');
    assert.ok(routing.routeDownUntil('desktop') > Date.now() + 9 * 60 * 1000, 'set aside for the usual 10 minutes');
    assert.ok(!(Q.connectionQueues()[LINE]?.pausedUntil > Date.now()), 'no rest on the connection: the route itself is set aside');
    const entry = logEntries().find(e => e.details?.some(line => /hit its usage limit/.test(line)));
    assert.ok(entry, 'the request log carries the same words');
    // A later job skips it at once and keeps the failure that set it aside, for the bar note.
    const later = await runChain([DESKTOP, CLOUD], { job: 'capture', user: 'ORDER later' });
    assert.equal(later.route, 'openrouter');
    assert.equal(later.attempts[0].outcome, 'skipped');
    assert.equal(later.attempts[0].cause.outcome, 'rate-limit');
    assert.ok(routing.isUsageLimit(later.attempts[0].cause.reason));
    assert.deepEqual(rows().map(r => JSON.parse(r.body).model), ['mock-a', 'mock-b', 'mock-b'], 'nothing more went to the used-up route');

    // Her one-route Writer chain (chapter close): one request, no rests, and the job ends at once for the queue's backoff.
    reset({ rateLimit: { times: 5, model: 'mock-a', message: NANO_QUOTA } });
    const t1 = Date.now();
    const alone = await runChain([DESKTOP], { job: 'chapter', user: 'ORDER chapter' });
    assert.ok(Date.now() - t1 < 1500);
    assert.equal(alone.ok, false);
    assert.deepEqual(alone.attempts.map(a => a.outcome), ['rate-limit']);
    assert.equal(rows().length, 1, 'one request, not three');

    // The Main API keeps its own time (B70): a usage limit pauses it for 60 s at once, and the job moves on.
    reset({ rateLimit: { times: 5, model: 'mock-main', message: NANO_QUOTA } });
    const main = await runChain([{ route: 'main' }, CLOUD], { job: 'capture', user: 'ORDER main' });
    assert.equal(main.route, 'openrouter');
    assert.match(main.attempts[0].receipt, /Main API hit its usage limit: .*; it pauses until .* and the job moves on/);
    const pause = routing.routeDownUntil('main') - Date.now();
    assert.ok(pause > 50000 && pause <= 60000, `the Main API pauses 60 s (${pause} ms)`);
});

test('B72: a plain 429 still rests 30 s, then 60 s, then sets the route aside; the receipt words for each', async () => {
    reset({ rateLimit: { times: 9, model: 'mock-a', message: 'Rate limit exceeded: free-models-per-min.' } });
    assert.deepEqual(Q.rateBackoffMs(), [30000, 60000], 'the rests are 30 s and 60 s');
    assert.equal(routing.isUsageLimit('Rate limit exceeded: free-models-per-min.'), false, 'a per-minute limit is a plain rate limit');
    // Set to use the next route, each job moves on while the connection rests, so the rests show without waiting them out.
    const first = await runChain([DESKTOP, CLOUD], { job: 'capture', user: 'ORDER plain1', busy: 'next' });
    assert.equal(first.route, 'openrouter');
    assert.match(first.attempts[0].receipt, /^Attempt 1 of 2: Desktop over Tailscale \(mock-a\) was rate limited: 429 Rate limit exceeded: free-models-per-min; no wait was stated, so the model server at .* \(mock-a\) rests 30 s while this job moves on/);
    const rest = Q.connectionQueues()[LINE].pausedUntil - Date.now();
    assert.ok(rest > 25000 && rest <= 30000, `rests 30 s (${rest} ms)`);
    assert.equal(routing.routeDownUntil('desktop'), 0, 'the route stays up');
    Q.resetConnectionQueues();
    const second = await runChain([DESKTOP, CLOUD], { job: 'capture', user: 'ORDER plain2', busy: 'next' });
    assert.match(second.attempts[0].receipt, /was rate limited: .*rests 1 min while this job moves on/, 'then 60 s');
    const rest2 = Q.connectionQueues()[LINE].pausedUntil - Date.now();
    assert.ok(rest2 > 55000 && rest2 <= 60000, `rests 60 s (${rest2} ms)`);
    Q.resetConnectionQueues();
    const third = await runChain([DESKTOP, CLOUD], { job: 'capture', user: 'ORDER plain3', busy: 'next' });
    assert.match(third.attempts[0].receipt, /was rate limited: .*rate limited 3 times in a row, so it is skipped for 10 minutes/);
    assert.ok(routing.routeDownUntil('desktop') > Date.now());
    assert.ok(![first, second, third].some(run => run.attempts[0].usageLimit));
});

test('B67: a rate limit rests one model on a server; another model on the same address goes ahead', async () => {
    reset({ rateLimit: { times: 1, model: 'mock-a', message: 'Please retry in 3s.' } });
    const other = { route: 'desktop', profileId: 'p-mock', model: 'mock-c' };
    const run = await runChain([DESKTOP, other], { job: 'capture', user: 'ORDER permodel', busy: 'next' });
    assert.deepEqual(run.attempts.map(a => a.outcome), ['rate-limit', 'completed']);
    assert.equal(run.model, 'mock-c');
    assert.match(run.attempts[0].receipt, /the model server at 127\.0\.0\.1:\d+ \(mock-a\) rests that long while this job moves on/);
    assert.ok(Q.connectionQueues()[LINE].pausedUntil > Date.now() + 2000, 'the line shows the rest of the model on it');
    const again = await runChain([DESKTOP, CLOUD], { job: 'capture', user: 'ORDER resting', busy: 'next' });
    assert.match(again.attempts[0].receipt, /is rate limited until .*, so the job moved on at once/, 'a later job skips the resting model');
    assert.deepEqual(rows().map(r => JSON.parse(r.body).model), ['mock-a', 'mock-c', 'mock-b']);
});

test('B67: the wait a provider states is read from Retry-After and from its words', () => {
    assert.equal(Q.retryAfterMs({ retryAfterMs: 1500 }), 1500);
    assert.equal(Q.retryAfterMs({ headers: new Headers({ 'retry-after': '2' }) }), 2000);
    assert.equal(Q.retryAfterMs(new Error('429 Resource exhausted. Please retry in 40.5s.')), 40500);
    assert.equal(Q.retryAfterMs(new Error('quota', { cause: new Error('{"retryDelay": "12s"}') })), 12000);
    assert.equal(Q.retryAfterMs(new Error('Rate limited, try again in 2 minutes')), 120000);
    assert.equal(Q.retryAfterMs(new Error('Retry-After: 30')), 30000);
    assert.equal(Q.retryAfterMs(new Error('429 Too Many Requests')), 0);
});

test('B67: a Fixed call and the chat reply share the Main API line; the call waits for the reply to end', async () => {
    reset();
    const events = new Map();
    Q.watchChatReplies({ listen: (name, fn) => events.set(name, fn), doc: null });
    events.get('GENERATION_STARTED')('normal', {}, true);
    assert.equal(Q.replyHolds(LINE), false, 'a dry run holds nothing');
    events.get('GENERATION_STARTED')('normal', {}, false);
    assert.equal(Q.replyHolds(LINE), false, 'while the reply builds its prompt, the calls it waits on go ahead');
    const before = await Q.acquireConnection(LINE, { waitMs: 0, job: 'judgment', label: 'a judgment call' });
    assert.ok(before, 'a judgment call made while the prompt is built gets the connection at once');
    before.release();
    events.get('GENERATE_AFTER_DATA')({}, true);
    assert.equal(Q.replyHolds(LINE), false, 'a dry run of the request data holds nothing');
    events.get('GENERATE_AFTER_DATA')({}, false);
    assert.equal(Q.replyHolds(LINE), true);
    let sent = 0;
    const call = meterCall({ cost: 'local', route: 'main', job: 'carryOver', statJob: 'writerItems', tap: true }, async () => { sent = Date.now(); return { text: 'ok' }; });
    await sleep(200);
    assert.equal(sent, 0, 'nothing sent beside her reply');
    const ended = Date.now();
    events.get('GENERATION_ENDED')();
    await call;
    assert.ok(sent >= ended);
    assert.equal(Q.replyHolds(LINE), false);
});

test('B67: a judgment call on the desktop moves on at once when the desktop is busy, or waits to its deadline when set to wait', async () => {
    reset();
    const q = createQueue({ timers: false, connection: () => LINE });
    const other = await Q.acquireConnection(LINE, { label: 'capture' });
    let ran = false;
    const t0 = Date.now();
    const busy = await q.desktopTurn(async () => { ran = true; return { route: 'desktop' }; }, { withinMs: 1000 });
    assert.match(busy.skipped, /the desktop is busy with capture, so the judgment call moved on at once/);
    assert.ok(Date.now() - t0 < 100);
    Q.setJobBusyChoice('judgment', 'wait');
    const late = await q.desktopTurn(async () => { ran = true; return {}; }, { withinMs: 150 });
    assert.deepEqual(late, { late: true });
    assert.equal(ran, false);
    setTimeout(() => other.release(), 50);
    const onTime = await q.desktopTurn(async () => ({ route: 'desktop', ok: true }), { withinMs: 500 });
    assert.equal(onTime.route, 'desktop');
});

test('B67: a job shown in the bar says it waits for its connection, with its place in line', async () => {
    reset();
    activity.resetJobActivity({ timers: false });
    const id = activity.jobStarted({ job: 'tidy', chatId: 'chat-1' });
    const other = await Q.acquireConnection(LINE, { label: 'capture' });
    const second = Q.acquireConnection(LINE, { job: 'chapter', chatId: 'chat-1', rank: Q.rankFor('chapter') });
    const third = Q.acquireConnection(LINE, { job: 'tidy', chatId: 'chat-1', rank: Q.rankFor('tidy') });
    assert.equal(activity.connectionWaits(Q.connectionQueues()), true);
    const entry = activity.activityView(Date.now() + 5000).running.find(item => item.id === id);
    assert.equal(entry.waiting, `Waiting for the model server at 127.0.0.1:${port}, 2nd in line`);
    other.release();
    (await second).release();
    (await third).release();
    activity.connectionWaits(Q.connectionQueues());
    assert.equal(activity.activityView(Date.now() + 5000).running.find(item => item.id === id).waiting, '');
});

test('switched off while a background job stands in line: it sends nothing when its turn comes, and no later try goes either', async () => {
    reset();
    const other = await Q.acquireConnection(LINE, { label: 'another request' });
    const waiting = runChain([DESKTOP, CLOUD], { job: 'capture', user: 'ORDER offline' });
    await sleep(100);
    host.extensionSettings[KEY].enabled = false;
    other.release();
    const held = await waiting;
    assert.deepEqual([held.ok, held.reason, held.attempts.length], [false, routing.EXTENSION_OFF, 0]);
    assert.equal(rows().filter(r => markOf(r) === 'offline').length, 0, 'nothing reached a model');
    // The slot went back: a tapped call on the same connection goes at once.
    const tapped = await runChain([DESKTOP], { job: 'carryOver', user: 'ORDER tapoff', background: false });
    assert.equal(tapped.ok, true);
    // Off after a first try failed: the next route in the chain is not tried.
    reset({ rateLimit: { times: 9, model: 'mock-a', message: 'Too many requests.' } });
    const seen = [];
    const falling = runChain([DESKTOP, CLOUD], { job: 'capture', user: 'ORDER fallback', onAttempt: a => { seen.push(a.route); host.extensionSettings[KEY].enabled = false; } });
    const stopped = await falling;
    assert.ok(seen.length >= 1, 'the first route was tried and refused');
    assert.deepEqual([stopped.ok, stopped.reason, rows().filter(r => markOf(r) === 'fallback' && r.model === 'mock-b').length], [false, routing.EXTENSION_OFF, 0]);
});

test('switched off after a first answer came back unusable: the repair request is not sent, and the route is not set aside', async () => {
    reset();
    const real = host.generateRaw;
    let calls = 0;
    host.generateRaw = async () => { calls++; host.extensionSettings[KEY].enabled = false; return 'not json at all'; };
    try {
        const schema = { name: 'answer', value: { type: 'object', additionalProperties: false, required: ['ok'], properties: { ok: { type: 'boolean' } } } };
        const stopped = await runChain([MAIN], { job: 'capture', user: 'ORDER repair', schema });
        assert.deepEqual([calls, stopped.ok, stopped.off, stopped.reason], [1, false, true, routing.EXTENSION_OFF]);
        assert.ok(!(routeHealth().main?.downUntil > Date.now()), 'the Main API is not set aside for it');
    } finally { host.generateRaw = real; }
});

test('the image desk goes before background jobs: a background job waits while the desk draws, a tapped call does not, and the reply hold is heard', { timeout: 30000 }, async () => {
    reset({ delayMs: 20 });
    let drawing = true;
    routing.setDesktopGate(async () => drawing);
    try {
        const started = Date.now();
        const tapped = await runChain([DESKTOP], { job: 'carryOver', user: 'ORDER tap', background: false });
        assert.ok(tapped.ok && Date.now() - started < 2000, 'a tapped call goes while the desk draws');
        const background = runChain([DESKTOP], { job: 'capture', user: 'ORDER capture' });
        await sleep(1500);
        assert.equal(rows().filter(r => markOf(r) === 'capture').length, 0, 'the background job is still in line for the desk');
        drawing = false;
        const done = await background;
        assert.ok(done.ok && done.route === 'desktop', done.reason);
        const entry = logEntries().find(item => /Capture/i.test(item.what));
        assert.ok(entry.details.some(line => /^Waiting for the image desk, which is drawing: pictures go before background jobs\./.test(line)), entry.details.join(' | '));
        assert.equal(Object.values(routeHealth()).some(h => h.down), false, 'nothing set aside');
    } finally { routing.setDesktopGate(null); }
    // Her reply on a connection: each watcher hears it start and end.
    const heard = [];
    const stop = Q.watchReplyHolds((key, on) => { heard.push([key, on]); });
    Q.holdForReply(LINE);
    Q.releaseReply(LINE);
    stop();
    assert.deepEqual(heard, [[LINE, true], [LINE, false]]);
});
