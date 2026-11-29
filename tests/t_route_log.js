// B66 part 2: host error toasts, the fallback visibility setting, the route log, the reply marker's data, finish reasons
// and schema retries as their own lines. Run with: node --test tests/t_route_log.js
// No host and no model: a fake SillyTavern whose request service answers or fails per saved profile, and which raises
// TauriTavern's "Backend Error" event for every failed request the way its bridge does (window.dispatchEvent).
import assert from 'node:assert/strict';
import test from 'node:test';

const KEY = 'roleplay_instructions';
const plans = new Map();
const sent = [];
const target = new EventTarget();
const hostToasts = [];
const riToasts = [];
globalThis.dispatchEvent = event => target.dispatchEvent(event);
globalThis.addEventListener = (type, fn) => target.addEventListener(type, fn);
// script.js's listener: one red toast per event that reaches it.
globalThis.addEventListener('tauritavern:backend-error', event => hostToasts.push(String(event.detail?.message || '')));
const raise = message => globalThis.dispatchEvent(new CustomEvent('tauritavern:backend-error', { detail: { message } }));

const host = {
    extensionSettings: { [KEY]: {}, connectionManager: { profiles: [
        { id: 'a', name: 'Relay A', api: 'nanogpt', model: 'model-a' },
        { id: 'b', name: 'Relay B', api: 'nanogpt', model: 'model-b' },
        { id: 'c', name: 'Relay C', api: 'nanogpt', model: 'model-c' },
        { id: 'd', name: 'Relay D', api: 'nanogpt', model: 'model-d' },
    ] }, disabledExtensions: [] },
    saveSettingsDebounced() {}, getCurrentChatId: () => 'chat-1', chatMetadata: {}, characters: [], name1: 'Mira', name2: 'Captain',
    chat: [{ mes: 'Hello', is_user: false, send_date: 's0' }, { mes: 'Hi', is_user: true, send_date: 's1' }, { mes: 'Reply one.', is_user: false, send_date: 's2' },
        { mes: 'Go on', is_user: true, send_date: 's3' }, { mes: 'Reply two.', is_user: false, send_date: 's4' }],
    mainApi: 'openai', chatCompletionSettings: { chat_completion_source: 'nanogpt' },
    ConnectionManagerRequestService: {
        getSupportedProfiles: () => host.extensionSettings.connectionManager.profiles,
        async sendRequest(profileId, messages, tokens, options, override) {
            sent.push({ profileId, override });
            const queue = plans.get(profileId) || [];
            const step = queue.length > 1 ? queue.shift() : queue[0] || { content: 'ok' };
            if (step.fail) {
                // TauriTavern: the Rust command logs a user-visible error and the bridge raises the toast event, then the
                // error reaches SillyTavern's request service, which throws "API request failed" with the cause.
                raise(`Failed to generate chat completion: ${step.fail}`);
                throw new Error('API request failed', { cause: new Error(step.fail) });
            }
            return { choices: [{ index: 0, message: { role: 'assistant', content: step.content }, finish_reason: step.finish || 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 5 } };
        },
    },
};
globalThis.SillyTavern = { getContext: () => host };
globalThis.toastr = { warning: (text) => riToasts.push(String(text)), info() {}, error: (text) => riToasts.push(String(text)), success() {} };
globalThis.document ??= { createElement: () => ({ getContext: () => ({}) }), documentElement: {}, body: {} };
globalThis.MutationObserver ??= class { observe() {} };

const S = await import('../src/st.js');
const R = await import('../src/routing.js');
const RL = await import('../src/route-log.js');
const V = await import('../src/ui/connections-spend.js');
const store = await import('../src/store.js');
const { plainReason } = await import('../src/memory/catchup.js');
const { markerFor } = await import('../src/ui/route-marker.js');
const { lastRunText } = await import('../src/ui/background-jobs.js');
const Q = await import('../src/connection-queue.js');
const { noticeLevel } = await import('../src/job-activity.js');
RL.startRouteLog();
R.onChainResult(result => V.recordChainResult(result));

const chain = ids => ids.map(profileId => ({ route: 'override', profileId, model: `model-${profileId}` }));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
function reset(level = 'marker') {
    plans.clear();
    sent.length = 0;
    hostToasts.length = 0;
    riToasts.length = 0;
    S.resetQuietHost();
    R.resetRouteHealth();
    Q.resetConnectionQueues();
    V.resetSpendView();
    RL.resetRouteLog();
    store.settings().fallbackNotices = level;
    delete store.settings().schemaForms;
}

test('three routes fail before the fourth answers: no host toast at any level; the bar and RI toasts follow the setting', async () => {
    const seen = {};
    for (const level of ['invisible', 'marker', 'full']) {
        reset(level);
        plans.set('a', [{ fail: 'Bad Request' }]);
        plans.set('b', [{ fail: 'Service Unavailable' }]);
        plans.set('c', [{ fail: 'Too Many Requests' }]);
        plans.set('d', [{ content: 'The gate is open.' }]);
        // B67: set to use the next route, the job moves on from Relay C's rate limit while that connection rests.
        const res = await R.runChain(chain(['a', 'b', 'c', 'd']), { job: 'capture', user: 'x', replies: [4], busy: 'next' });
        assert.equal(res.ok, true);
        assert.deepEqual(res.attempts.map(a => a.outcome), ['error', 'down', 'rate-limit', 'completed']);
        // The host raised three toasts; each was held while RI's request was in flight and dropped when it failed.
        assert.equal(hostToasts.length, 0, `${level}: no Backend Error toast reached the host's listener`);
        seen[level] = { bar: V.barNotes().filter(note => note.kind === 'fallback').length, notes: V.activeNotes().filter(note => note.kind === 'fallback').length, ri: [...riToasts],
            marker: markerFor('chat-1', 4, host.chat[4]) };
    }
    await wait(S.HELD_MS + 200);
    assert.equal(hostToasts.length, 0, 'nothing held was released later either');
    assert.deepEqual(seen.invisible.bar, 0, 'Invisible: no route note in the bar');
    assert.equal(seen.invisible.notes, 3, 'Invisible: the Spend page still lists the notes');
    assert.equal(seen.invisible.ri.length, 0, 'Invisible: no RI toast');
    assert.equal(seen.invisible.marker, null, 'Invisible: no reply marker');
    assert.equal(seen.marker.bar, 3, 'Small marker: the notes reach the bar (one shows at a time)');
    assert.equal(seen.marker.ri.length, 0, 'Small marker: no RI toast');
    assert.ok(seen.marker.marker, 'Small marker: the reply carries a marker');
    assert.equal(seen.marker.marker.short, 'Relay D');
    assert.match(seen.marker.marker.name, /^Capture on this reply ran on Saved profile: Relay D after Saved profile: Relay A returned an error\. Show the attempts$/);
    assert.equal(seen.full.ri.length, 1, 'Fully visible: one RI toast for the outage');
    assert.match(seen.full.ri[0], /^At \d\d:\d\d, Saved profile: Relay A returned an error: 400 Bad Request; Saved profile: Relay B did not answer: 503 Service Unavailable; Saved profile: Relay C was busy: 429 Too Many Requests; no wait was stated, so saved profile Relay C \(model-c\) rests 30 s while this job moves on\. Jobs went to Saved profile: Relay D\.$/,
        'one pop-up names each route that failed, why, and the route that answered');
    assert.ok(seen.full.marker, 'Fully visible: the marker too');
});

test('a second failure of the same routes in one outage raises no RI toast at Fully visible', async () => {
    reset('full');
    plans.set('a', [{ fail: 'Bad Request' }]);
    plans.set('d', [{ content: 'ok' }]);
    await R.runChain(chain(['a', 'd']), { job: 'capture', user: 'x' });
    await R.runChain(chain(['a', 'd']), { job: 'capture', user: 'x' });
    assert.equal(riToasts.length, 1);
    assert.equal(hostToasts.length, 0);
});

test('a host error that is not one of RI\'s requests is held for a moment, then shown', async () => {
    reset();
    plans.set('d', [{ content: 'ok', delay: 0 }]);
    // Her own reply fails while a capture is in flight: the capture answers, so nothing claims the toast.
    const slow = host.ConnectionManagerRequestService.sendRequest;
    host.ConnectionManagerRequestService.sendRequest = async (...args) => { raise('Failed to generate chat completion: her own reply'); await wait(20); return slow(...args); };
    try { await R.runChain(chain(['d']), { job: 'capture', user: 'x' }); } finally { host.ConnectionManagerRequestService.sendRequest = slow; }
    assert.equal(hostToasts.length, 0, 'held while the request ran');
    await wait(S.HELD_MS + 200);
    assert.deepEqual(hostToasts, ['Failed to generate chat completion: her own reply'], 'shown once its time was up');
});

test('a toast raised just after the error reaches RI is caught by a ticket', async () => {
    reset();
    const real = host.ConnectionManagerRequestService.sendRequest;
    host.ConnectionManagerRequestService.sendRequest = async () => { setTimeout(() => raise('Failed to generate chat completion: late'), 30); throw new Error('Bad Request'); };
    try { await R.runChain(chain(['a']), { job: 'capture', user: 'x' }); } finally { host.ConnectionManagerRequestService.sendRequest = real; }
    await wait(120);
    assert.equal(hostToasts.length, 0);
});

test('a tapped call that fails keeps one clear error from RI and raises no host toast', async () => {
    reset('marker');
    plans.set('a', [{ fail: 'Unauthorized' }]);
    const res = await R.runChain(chain(['a']), { job: 'chapter', user: 'x', background: false });
    assert.equal(res.ok, false);
    assert.equal(res.reason, 'No route in the chain answered.');
    assert.match(res.attempts[0].reason, /401 Unauthorized/);
    assert.equal(hostToasts.length, 0);
    assert.equal(riToasts.length, 0, 'the page that started the tap shows the error; no extra toast');
    assert.equal(V.activeNotes().length, 0, 'a tap leaves no fallback note');
    assert.equal(RL.routeAttempts().length, 1, 'but the log has it');
});

test('finish reasons: a cut-off answer says so on the attempt, in the receipt and in catch-up words', async () => {
    reset();
    plans.set('a', [{ content: '{"facts": ["The gate is', finish: 'length' }]);
    plans.set('b', [{ content: '{"facts": ["The gate is open."]}', finish: 'stop' }]);
    const schema = { name: 'facts', value: { type: 'object', required: ['facts'], properties: { facts: { type: 'array', items: { type: 'string' } } } } };
    const res = await R.runChain(chain(['a', 'b']), { job: 'catchUp', user: 'x', schema });
    assert.equal(res.ok, true);
    const [cut, done] = res.attempts;
    assert.equal(cut.outcome, 'invalid');
    assert.equal(cut.finish, 'length');
    assert.match(cut.reason, /^The answer was cut off at the token limit: the answer held no JSON\.$/);
    assert.match(cut.receipt, /cut off at the token limit/);
    assert.equal(plainReason(cut), 'the answer was cut off at the token limit');
    assert.equal(plainReason({ outcome: 'invalid', reason: 'The answer held no JSON.' }), 'the answer held no complete JSON (cut off, or not JSON)', 'an answer with no finish reason reads as before');
    assert.equal(done.finish, 'stop');
    assert.equal(R.finishWord('MAX_TOKENS'), 'length');
    assert.equal(R.finishWord('SAFETY'), 'content filter');
    assert.equal(R.finishWord('content_filter'), 'content filter');
    assert.equal(R.finishWord('end_turn'), 'stop');
    const words = RL.routeAttempts({ limit: 5 }).map(V.attemptWords);
    assert.ok(words.some(w => /cut off at the token limit/.test(w)), 'the log says it too');
});

test('schema retries are their own attempt lines in the receipt and the route log', async () => {
    reset();
    // The relay refuses the schema as written with a bare 400, then answers the Gemini-safe form.
    plans.set('a', [{ fail: 'Bad Request' }, { content: '{"facts": ["The gate is open."]}' }]);
    const schema = { name: 'facts', value: { type: 'object', additionalProperties: false, required: ['facts'], properties: { facts: { type: 'array', items: { type: 'string' } } } } };
    const res = await R.runChain(chain(['a']), { job: 'capture', user: 'x', schema });
    assert.equal(res.ok, true);
    assert.equal(res.attempts.length, 1, 'one step of the chain');
    assert.equal(res.attempts[0].retries.length, 1);
    assert.equal(res.attempts[0].retries[0].form, 'native');
    const lines = RL.routeAttempts({ limit: 10 }).reverse();
    assert.deepEqual(lines.map(line => line.outcome), ['schema', 'completed']);
    assert.match(V.attemptWords(lines[0]), /^refused the schema as written: 400 Bad Request; sent again$/);
    assert.equal(hostToasts.length, 0, 'the refused form raised no host toast');
    await wait(S.HELD_MS + 200);
    assert.equal(hostToasts.length, 0);
    // A step that still fails carries each refused form too.
    reset();
    plans.set('a', [{ fail: 'Bad Request' }]);
    const failed = await R.runChain(chain(['a']), { job: 'capture', user: 'x', schema });
    assert.equal(failed.ok, false);
    assert.deepEqual(failed.attempts[0].retries.map(r => r.form), ['native', 'gemini']);
    const failedLines = RL.routeAttempts({ limit: 10 }).reverse();
    assert.deepEqual(failedLines.map(line => line.outcome), ['schema', 'schema', 'error']);
    assert.match(V.attemptWords(failedLines[2]), /^returned an error with the schema in the prompt in \d+ ms: 400 Bad Request\.$/, 'the step\'s own line keeps the last form\'s reason');
});

test('the route log: last answer per job, newest first, failures filter, cap, and Background jobs\' last run', async () => {
    reset();
    plans.set('a', [{ fail: 'Bad Request' }]);
    plans.set('b', [{ content: 'ok' }]);
    await R.runChain(chain(['a', 'b']), { job: 'capture', user: 'x' });
    await R.runChain(chain(['b']), { job: 'tidy', user: 'x' });
    const last = RL.lastAnswers();
    assert.deepEqual(last.map(item => item.job).sort(), ['capture', 'tidy']);
    assert.equal(RL.lastAnswer('capture').profileId, 'b');
    assert.equal(RL.lastAnswer('capture').chatId, 'chat-1');
    assert.match(lastRunText('capture'), /^Last answered \d\d:\d\d today on Saved profile: Relay B \(model-b\), chat chat-1\.$/);
    assert.equal(lastRunText('chapter'), 'No successful run on this device yet.');
    const all = RL.routeAttempts();
    assert.equal(all[0].job, 'tidy', 'newest first');
    assert.deepEqual(RL.routeAttempts({ failures: true }).map(a => a.outcome), ['error']);
    for (let i = 0; i < 70; i++) await R.runChain(chain(['a', 'b']), { job: 'capture', user: 'x' });
    assert.equal(store.settings().routeLog.attempts.length, RL.ATTEMPTS_KEPT, 'capped');
    assert.equal(RL.routeAttempts({ limit: 500 }).length, RL.ATTEMPTS_KEPT);
});

test('the marker: only on replies whose jobs fell back; first-route answers clear it; a changed message drops it', async () => {
    reset('marker');
    plans.set('a', [{ content: 'ok' }]);
    await R.runChain(chain(['a', 'b']), { job: 'capture', user: 'x', replies: [2] });
    assert.equal(markerFor('chat-1', 2, host.chat[2]), null, 'the first route answered: no marker');
    plans.set('a', [{ fail: 'Bad Request' }]);
    plans.set('b', [{ content: 'ok' }]);
    R.resetRouteHealth();
    await R.runChain(chain(['a', 'b']), { job: 'choices', user: 'x', replies: [2] });
    const marker = markerFor('chat-1', 2, host.chat[2]);
    assert.ok(marker);
    assert.equal(marker.record.jobs[0].job, 'choices');
    assert.deepEqual(marker.record.jobs[0].lines.map(line => line.outcome), ['error', 'completed']);
    assert.equal(markerFor('chat-1', 4, host.chat[4]), null, 'another reply has none');
    assert.equal(markerFor('chat-1', 2, { ...host.chat[2], send_date: 'swiped' }), null, 'a swipe that replaced the message drops it');
    assert.equal(markerFor('chat-1', 1, host.chat[1]), null, 'never on her own message');
    plans.set('a', [{ content: 'ok' }]);
    await R.runChain(chain(['a', 'b']), { job: 'choices', user: 'x', replies: [2] });
    assert.equal(markerFor('chat-1', 2, host.chat[2]), null, 'answered on its first route the next time: the marker goes');
    // A route skipped because no connection here carries it is not a fallback.
    reset('marker');
    plans.set('b', [{ content: 'ok' }]);
    await R.runChain([{ route: 'override', profileId: 'gone' }, ...chain(['b'])], { job: 'capture', user: 'x', replies: [4] });
    assert.equal(markerFor('chat-1', 4, host.chat[4]), null);
});

test('the visibility setting: three levels, Small marker by default', () => {
    reset();
    delete store.settings().fallbackNotices;
    assert.equal(noticeLevel(), 'marker');
    assert.throws(() => V.setNoticeLevel('loud'));
    V.setNoticeLevel('full');
    assert.equal(store.settings().fallbackNotices, 'full');
    V.setNoticeLevel('invisible');
    assert.equal(store.settings().fallbackNotices, 'invisible');
    assert.deepEqual(Object.keys(V.NOTICE_WORDS), ['invisible', 'marker', 'full']);
});

// ---- From the live pass in her TauriTavern (28 November): Background jobs warnings and Test ----

const BJ = await import('../src/ui/background-jobs.js');

test('the paid-ahead warning follows the chain as it is now: the recommended order never warns, Remove clears it', () => {
    reset();
    R.setJobChain('capture', null);
    assert.equal(BJ.chainWarnings('capture').paidAhead, false, 'recommended order');
    // Her chat runs on NanoGPT, so the Main API reads as a plan; the recommended order saved as her own still has no warning.
    R.setJobChain('capture', R.RECOMMENDED_CHAINS.capture);
    assert.equal(R.mainCostClass(), 'plan');
    assert.equal(BJ.chainWarnings('capture').paidAhead, false, 'the Main API after a paid route is not a free route ahead of it');
    // OpenRouter (paid) moved to the front warns.
    const rec = R.RECOMMENDED_CHAINS.capture;
    R.setJobChain('capture', [rec[3], rec[0], rec[1], rec[2], rec[4]]);
    assert.equal(BJ.chainWarnings('capture').paidAhead, true, 'a paid route ahead of free ones warns');
    // An extra paid route ahead, then removed: the chain is the recommended order again and the warning goes with it.
    R.setJobChain('capture', [{ route: 'override', profileId: 'paidx' }, ...rec]);
    R.removeRouteFromChain('capture', 0);
    assert.deepEqual(R.chainFor('capture'), rec.map(e => ({ ...e })));
    assert.equal(BJ.chainWarnings('capture').paidAhead, false, 'back in the recommended order after Remove: no warning');
    R.setJobChain('capture', null);
});

test('Test on the on-phone model where it is not downloaded says where it runs', async () => {
    reset();
    const res = await BJ.testRoute({ route: 'phone', model: 'gemma-4-e2b-litert' });
    assert.equal(res.ok, false);
    assert.equal(res.text, BJ.PHONE_SETUP_LINE);
    assert.doesNotMatch(res.text, /Save a connection/);
});

test('Test on a plan route sends one one-token request and shows the provider\'s error; a paid route stays status only', async () => {
    reset();
    const statusCalls = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => { statusCalls.push({ url, body: JSON.parse(init?.body || '{}') }); return { ok: true, json: async () => ({ data: [{ id: 'm' }] }) }; };
    host.extensionSettings.connectionManager.profiles.push({ id: 'paid', name: 'Paid relay', api: 'openrouter', model: 'paid-model' });
    const before = (store.settings().requestStats?.entries || []).filter(e => e.j === 'routeTest').length;
    try {
        // An exhausted NanoGPT account: the status endpoint would say Healthy; the one-token request shows the quota.
        plans.set('a', [{ fail: 'Insufficient balance: your plan quota is used up' }]);
        const spent = await BJ.testRoute({ route: 'override', profileId: 'a' });
        assert.equal(spent.ok, false);
        assert.match(spent.text, /^A one-token request failed after \d+ ms: Insufficient balance: your plan quota is used up\. Unhealthy\.$/);
        assert.equal(sent.length, 1);
        assert.equal(statusCalls.length, 0, 'no status request for a plan route');
        await wait(S.HELD_MS + 100);
        assert.equal(hostToasts.length, 0, 'the failed test raised no host toast');
        plans.set('b', [{ content: 'O' }]);
        sent.length = 0;
        const fine = await BJ.testRoute({ route: 'override', profileId: 'b' });
        assert.equal(fine.ok, true);
        assert.match(fine.text, /^Answered a one-token request in \d+ ms\. Healthy\.$/);
        assert.equal(sent.length, 1);
        const stats = store.settings().requestStats.entries.filter(e => e.j === 'routeTest');
        assert.equal(stats.length - before, 2, 'each test request is counted under Route test');
        assert.equal(V.statJobName('routeTest'), 'Route test');
        sent.length = 0;
        const paid = await BJ.testRoute({ route: 'override', profileId: 'paid' });
        assert.equal(paid.ok, true);
        assert.match(paid.text, /^Answered in \d+ ms\. Healthy\.$/);
        assert.equal(sent.length, 0, 'a paid route sends no completion');
        assert.equal(statusCalls.length, 1);
        assert.equal(statusCalls[0].body.chat_completion_source, 'openrouter');
    } finally {
        globalThis.fetch = realFetch;
        host.extensionSettings.connectionManager.profiles = host.extensionSettings.connectionManager.profiles.filter(p => p.id !== 'paid');
    }
});

// B71: NanoGPT's quota message lost its tail at a fixed 200 characters ("... nano-gpt.com/subscription to . Unhealthy.").
const NANO_QUOTA = 'Too many requests: NanoGPT endpoint failed with status 429: Weekly included input token limit exceeded. Enable "Use balance after limits" in your subscription settings at nano-gpt.com/subscription to continue using this model from your balance, use a paid model, or wait for the weekly reset.';
test('B71: Test keeps the provider\'s whole sentence, and a long text ends at a sentence end', async () => {
    reset();
    plans.set('c', [{ fail: NANO_QUOTA }]);
    const res = await BJ.testRoute({ route: 'override', profileId: 'c' });
    assert.equal(res.ok, false);
    assert.equal(res.text.replace(/after \d+ ms/, 'after N ms'), `A one-token request failed after N ms: ${NANO_QUOTA.replace(/\.$/, '')}. Unhealthy.`);
    assert.doesNotMatch(res.text, / to \. /);
    const long = `${'The first sentence is here. '.repeat(30)}And a last one that runs on`;
    const cut = S.wholeSentences(long, 600);
    assert.ok(cut.length <= 600);
    assert.match(cut, /here\.$/, 'ends at a sentence end');
    assert.equal(S.wholeSentences('A short message without an end', 600), 'A short message without an end');
    assert.equal(S.wholeSentences('word '.repeat(200), 100).endsWith('…'), true, 'no sentence end: the last whole word and an ellipsis');
});

// B71: on her desktop app the desktop rows read "Not set up on this device" while Ollama answered on this computer; the
// rows said nothing of the look itself. "Reset to recommended" also showed while the chain read "Recommended order.".
test('B71: a desktop row names the Ollama found on this computer, or why the look failed, before any Test', async () => {
    reset();
    const statusBodies = [];
    const realFetch = globalThis.fetch;
    let answer = false;
    globalThis.fetch = async (url, init) => {
        statusBodies.push(JSON.parse(init?.body || '{}'));
        return { ok: true, json: async () => (answer ? { data: [{ id: 'gemma4:12b' }] } : { error: true, message: 'error sending request for url (http://127.0.0.1:11434/v1/models)' }) };
    };
    host.ChatCompletionService = { processRequest: async () => ({ choices: [{ message: { content: 'OK' } }] }) };
    try {
        assert.equal(BJ.localDesktopLine(null), '', 'off a desktop host the row says nothing more');
        R.useLocalOllama({ host: true, trusted: true });
        assert.equal(BJ.localDesktopLine(null), 'Looking for Ollama on this computer.');
        await R.detectLocalOllama({ force: true });
        assert.equal(BJ.localDesktopLine(R.resolveRoute({ route: 'desktop' })),
            'Looked for Ollama on this computer at http://127.0.0.1:11434: it answered with an error (error sending request for url (http://127.0.0.1:11434/v1/models)). Start Ollama there, or save a connection for the desktop in SillyTavern.');
        const failed = await BJ.testRoute({ route: 'desktop', model: 'gemma4:12b' });
        assert.doesNotMatch(failed.text, /Not set up/, 'Test names the look and its result');
        assert.match(failed.text, /^Looked for Ollama on this computer at http:\/\/127\.0\.0\.1:11434/);
        answer = true;
        await R.detectLocalOllama({ force: true });
        const target = R.resolveRoute({ route: 'desktop' });
        assert.equal(target?.local, true);
        assert.equal(BJ.localDesktopLine(target), 'Found Ollama on this computer at http://127.0.0.1:11434, with no saved connection. Jobs send to it.');
        assert.ok(statusBodies.every(body => body.custom_url === R.LOCAL_OLLAMA_URL), 'every look went to this computer only');
    } finally {
        R.useLocalOllama({ host: null });
        delete host.ChatCompletionService;
        globalThis.fetch = realFetch;
    }
});

// B72: TauriTavern 2.4.0 sends nothing to a local address until she trusts it once in its "Allow custom endpoint?"
// window; the desktop row names that step, and Test waits for her answer.
test('B72: the desktop row names the one step, says what Test waits for, and reads a cancelled window', async () => {
    reset();
    const realFetch = globalThis.fetch;
    let answer = 'hang';
    globalThis.fetch = async () => {
        if (answer === 'hang') return new Promise(() => {});
        if (answer === 'cancel') return { ok: true, json: async () => ({ cancelled: true, data: [] }) };
        return { ok: true, json: async () => ({ data: [{ id: 'gemma4:12b' }] }) };
    };
    host.ChatCompletionService = { processRequest: async () => ({ choices: [{ message: { content: 'OK' } }] }) };
    try {
        R.useLocalOllama({ host: true });
        assert.equal(BJ.localDesktopLine(null), BJ.TRUST_STEP);
        assert.equal(BJ.TRUST_STEP, 'Jobs can use Ollama on this computer at http://127.0.0.1:11434 once TauriTavern trusts that address. Tap Test, then choose Trust & Connect in TauriTavern\'s Allow custom endpoint window.');
        assert.ok(![0x2013, 0x2014].some(code => BJ.TRUST_STEP.includes(String.fromCharCode(code))), 'no dashes');
        assert.equal(BJ.localDesktopLine(null, { testing: true }), 'Waiting for your answer in TauriTavern\'s Allow custom endpoint window for http://127.0.0.1:11434, up to 2 minutes. Choose Trust & Connect.');
        // Test on the desktop row: the look waits for the window, and a call that never ends stops at the limit.
        const t0 = Date.now();
        const unanswered = await BJ.testRoute({ route: 'desktop', model: 'gemma4:12b' }, { probeMs: 200, trustMs: 300 });
        assert.ok(Date.now() - t0 < 1500);
        assert.equal(unanswered.ok, false);
        assert.equal(unanswered.text, 'Looked for Ollama on this computer at http://127.0.0.1:11434: no answer (timed out). TauriTavern sends nothing there until you choose Trust & Connect in its Allow custom endpoint window; if you cannot see the window, look for it on the taskbar, then tap Test again.');
        answer = 'cancel';
        const cancelled = await BJ.testRoute({ route: 'desktop', model: 'gemma4:12b' }, { probeMs: 200, trustMs: 300 });
        assert.equal(cancelled.text, 'TauriTavern\'s Allow custom endpoint window was cancelled, so it sent nothing to http://127.0.0.1:11434. Tap Test, then choose Trust & Connect.');
        answer = 'ok';
        const found = await BJ.testRoute({ route: 'desktop', model: 'gemma4:12b' }, { probeMs: 200, trustMs: 300 });
        assert.match(found.text, /^Found Ollama on this computer at http:\/\/127\.0\.0\.1:11434, with no saved connection\./);
        assert.equal(R.localOllamaTrusted(), true);
        assert.equal(BJ.localDesktopLine(R.resolveRoute({ route: 'desktop' })), 'Found Ollama on this computer at http://127.0.0.1:11434, with no saved connection. Jobs send to it.');
    } finally {
        R.useLocalOllama({ host: null });
        delete store.settings().routing?.localOllama;
        delete host.ChatCompletionService;
        globalThis.fetch = realFetch;
    }
});

// B72: Test on the Main API read "Answered in 1.9 s. Healthy." on her NanoGPT profile while every NanoGPT completion
// was refused for the week: the Main API was tested by its model list.
test('B72: Test on the Main API on a plan or free source sends one token and shows the quota; a paid source keeps the status check', async () => {
    reset();
    const realFetch = globalThis.fetch;
    const statusCalls = [];
    const direct = [];
    let fail = NANO_QUOTA;
    globalThis.fetch = async (url, init) => { statusCalls.push(JSON.parse(init?.body || '{}')); return { ok: true, json: async () => ({ data: [{ id: 'm' }] }) }; };
    host.ChatCompletionService = { processRequest: async data => {
        direct.push(data);
        if (fail) throw new Error(fail);
        return { choices: [{ message: { content: 'O' } }] };
    } };
    let model = 'zai-org/glm-5.2';
    host.getChatCompletionModel = () => model;
    const before = (store.settings().requestStats?.entries || []).filter(e => e.j === 'routeTest').length;
    try {
        host.chatCompletionSettings = { chat_completion_source: 'nanogpt' };
        assert.deepEqual(BJ.mainTestPlan(), { source: 'nanogpt', model: 'zai-org/glm-5.2' });
        const spent = await BJ.testRoute({ route: 'main' });
        assert.equal(spent.ok, false);
        assert.equal(spent.text.replace(/after \d+ ms/, 'after N ms'), `A one-token request failed after N ms: ${NANO_QUOTA.replace(/\.$/, '')}. Unhealthy.`);
        assert.equal(direct.length, 1, 'one request');
        assert.equal(direct[0].max_tokens, 1, 'of one output token');
        assert.equal(direct[0].chat_completion_source, 'nanogpt');
        assert.equal(direct[0].model, 'zai-org/glm-5.2', 'to the Main API\'s own model');
        assert.equal(statusCalls.length, 0, 'no model list');
        const stats = store.settings().requestStats.entries.filter(e => e.j === 'routeTest');
        assert.equal(stats.length - before, 1, 'counted under Route test');
        fail = '';
        const fine = await BJ.testRoute({ route: 'main' });
        assert.match(fine.text, /^Answered a one-token request in \d+ ms\. Healthy\.$/);
        // An OpenRouter free model and Google AI Studio are free sources too.
        host.chatCompletionSettings = { chat_completion_source: 'openrouter' };
        model = 'inclusionai/ling-3.2-flash:free';
        await BJ.testRoute({ route: 'main' });
        assert.equal(direct.at(-1).chat_completion_source, 'openrouter');
        host.chatCompletionSettings = { chat_completion_source: 'makersuite' };
        model = 'gemini-3-flash';
        await BJ.testRoute({ route: 'main' });
        assert.equal(direct.at(-1).chat_completion_source, 'makersuite');
        assert.equal(statusCalls.length, 0);
        // A paid source keeps the free status check.
        direct.length = 0;
        host.chatCompletionSettings = { chat_completion_source: 'openrouter' };
        model = 'deepseek/deepseek-v4.1-flash';
        assert.equal(BJ.mainTestPlan(), null);
        const paid = await BJ.testRoute({ route: 'main' });
        assert.match(paid.text, /^Answered in \d+ ms\. Healthy\.$/);
        assert.equal(direct.length, 0, 'no completion on a paid source');
        assert.equal(statusCalls.length, 1);
        assert.equal(statusCalls[0].chat_completion_source, 'openrouter');
    } finally {
        host.chatCompletionSettings = { chat_completion_source: 'nanogpt' };
        delete host.getChatCompletionModel;
        delete host.ChatCompletionService;
        globalThis.fetch = realFetch;
    }
});