// B66 part 1: background job activity for the composer bar and route notes for every route. Run with: node --test tests/t_job_activity.js
// No host and no model: the queue runs scripted handlers, chain results are written by hand, and the clock is a variable.
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';

const KEY = 'roleplay_instructions';
const host = {
    extensionSettings: { [KEY]: {}, connectionManager: { profiles: [] }, disabledExtensions: [] },
    saveSettingsDebounced() {}, getCurrentChatId: () => 'chat-1', chat: [], chatMetadata: {}, characters: [], name1: 'Mira', name2: 'Captain',
    mainApi: 'openai', chatCompletionSettings: { chat_completion_source: 'openrouter' },
};
globalThis.SillyTavern = { getContext: () => host };
globalThis.toastr = { warning() {}, info() {}, error() {}, success() {} };
globalThis.document ??= { createElement: () => ({ getContext: () => ({}) }), documentElement: {}, body: {} };
globalThis.MutationObserver ??= class { observe() {} };

const A = await import('../src/job-activity.js');
const Q = await import('../src/memory/queue.js');
const view = await import('../src/ui/connections-spend.js');
const store = await import('../src/store.js');

let now = 1_700_000_000_000;
const clock = () => now;
function reset() {
    A.resetJobActivity({ clock, timers: false });
    delete store.settings().jobRuns;
    delete store.settings().fallbackNotices;
    view.resetSpendView();
}

/** A queue with one handler per kind and every event fed to the activity, as desktopQueue() wires it. */
function queueWith(handlers, { plan = () => null, describe = null } = {}) {
    const fed = [];
    let queue = null;
    queue = Q.createQueue({ handlers, timers: false, clock, onEvent: event => { fed.push(A.queueEvent(event, { queue, plan, describe })); } });
    return { queue, settle: () => Promise.all(fed) };
}

test('a queued chapter shows while it runs (after one second) and leaves one note and a last run', async () => {
    reset();
    let seenRunning = null;
    const { queue, settle } = queueWith({ chapter: {
        run: async () => { now += 4000; seenRunning = A.activityView(); return { ok: true, route: 'desktop', value: { inputs: [{ record: { kind: 'chapter', title: 'The Docks at Night' } }] } }; },
        commit: async () => {} } });
    await queue.enqueue({ chatId: 'chat-1', kind: 'chapter', subject: 'close:1', sources: { a: '1' } });
    await queue.pump();
    await settle();
    assert.equal(seenRunning.running.length, 1, 'running while the handler works, once a second has passed');
    assert.equal(seenRunning.running[0].short, 'Chapter');
    const after = A.activityView();
    assert.equal(after.running.length, 0);
    assert.equal(after.notice.ok, true);
    assert.equal(after.notice.text, 'Chapter filed: The Docks at Night');
    assert.equal(after.notice.route, 'desktop');
    assert.equal(A.lastRun('chapter', 'chat-1').text, 'Chapter filed: The Docks at Night');
    assert.match(A.lastRunLine('chapter', { chatId: 'chat-1', now }), /^Last chapter filed \d\d:\d\d today, The Docks at Night\.$/);
    A.clearNotice();
    assert.equal(A.activityView().notice, null, 'once seen, the note clears');
    assert.equal(A.activityView().recent.length, 1, 'and the list keeps the finished job');
});

test('a job that sent no request, a job waiting for its chat and capture leave no note', async () => {
    reset();
    const { queue, settle } = queueWith({
        chapter: { run: async () => ({ ok: true, value: {} }), commit: async () => {} },
        storySoFar: { run: async () => ({ ok: false, waiting: true, reason: 'Its chat is not open.' }) },
        capture: { run: async () => ({ ok: true, route: 'desktop', value: {} }), commit: async () => {} },
    });
    await queue.enqueue({ chatId: 'chat-1', kind: 'chapter', subject: 'x', sources: { a: '1' } });
    await queue.enqueue({ chatId: 'chat-1', kind: 'storySoFar', subject: 'condensed', sources: { a: '1' } });
    await queue.enqueue({ chatId: 'chat-1', kind: 'capture', subject: 'm1', sources: { a: '1' } });
    await queue.pump();
    await settle();
    const v = A.activityView(now + 5000);
    assert.equal(v.running.length, 0);
    assert.equal(v.notice, null);
    assert.equal(v.recent.length, 0);
    assert.equal(A.lastRun('chapter', 'chat-1'), null);
});

test('a failed queued job shows once with its reason, and Retry runs it again at once', async () => {
    reset();
    let tries = 0;
    const { queue, settle } = queueWith({ tidy: { run: async () => { tries += 1; return tries === 1 ? { ok: false, reason: 'No route in the chain answered.' } : { ok: true, route: 'nanogpt', counts: { merge: 3, supersede: 0, flag: 1 } }; }, commit: async () => {} } });
    await queue.enqueue({ chatId: 'chat-1', kind: 'tidy', subject: 'tidy', sources: { q: '2' } });
    await queue.pump();
    await settle();
    const failed = A.activityView().notice;
    assert.equal(failed.ok, false);
    assert.equal(failed.text, 'Tidy failed: No route in the chain answered.');
    assert.equal(typeof failed.retry, 'function');
    failed.retry();
    await queue.pump();
    await settle();
    assert.equal(tries, 2, 'Retry ran the job without waiting for its retry time');
    const done = A.activityView().notice;
    assert.equal(done.text, 'Tidied: 3 merged, 1 flagged');
    assert.match(A.lastRunLine('tidy', { chatId: 'chat-1', now }), /^Last tidied \d\d:\d\d today, 3 merged, 1 flagged\.$/);
});

test('every part of one catch-up is one entry, and it ends with the plan', async () => {
    reset();
    const plan = { kind: 'rebuild', state: 'running', filed: 0, records: 0, chapters: 0 };
    let parts = 0;
    const { queue, settle } = queueWith({ catchUp: { run: async () => {
        parts += 1;
        if (parts < 3) await queue.enqueue({ chatId: 'chat-1', kind: 'catchUp', subject: `p${parts + 1}`, sources: { a: String(parts) } });
        else Object.assign(plan, { state: 'done', filed: 30, records: 12, chapters: 2 });
        now += 2000;
        return { ok: true, route: 'desktop', value: { filed: 10, records: 4 } };
    }, commit: async () => {} } }, { plan: () => plan, describe: p => ({ text: `Rebuilt: ${p.filed} exchanges read, ${p.records} records and ${p.chapters} chapters filed.` }) });
    await queue.enqueue({ chatId: 'chat-1', kind: 'catchUp', subject: 'p1', sources: { a: '0' } });
    await queue.pump();
    await settle();
    assert.equal(parts, 3);
    const v = A.activityView();
    assert.equal(v.recent.length, 1, 'one finished entry for three parts');
    assert.equal(v.recent[0].job, 'rebuild');
    assert.equal(v.notice.text, 'Memory book rebuilt: 30 exchanges read, 12 records and 2 chapters filed.');
    assert.match(A.lastRunLine('rebuild', { chatId: 'chat-1', now }), /^Memory book last rebuilt \d\d:\d\d today, 30 exchanges read/);
});

test('a tapped job shows while it runs, a chain names its route, and a failure keeps its Retry', async () => {
    reset();
    const value = await A.trackJob('behaviorDrafts', async () => {
        A.chainFinished({ job: 'behaviorDrafts', ok: true, route: 'openrouterFree' });
        now += 1500;
        assert.equal(A.activityView().running[0].name, 'Instruction book drafts');
        return { items: [1, 2, 3] };
    }, { chatId: 'chat-1', text: out => `Drafts ready: ${out.items.length} entries to review` });
    assert.deepEqual(value.items, [1, 2, 3]);
    assert.equal(A.activityView().notice.text, 'Drafts ready: 3 entries to review');
    assert.equal(A.activityView().notice.route, 'openrouterFree');
    let retried = 0;
    await assert.rejects(A.trackJob('chapter', async () => { throw new Error('No reply is open after the last chapter.'); }, { chatId: 'chat-1', retry: () => { retried += 1; } }), /No reply is open/);
    const failed = A.activityView().notice;
    assert.equal(failed.text, 'Chapter close failed: No reply is open after the last chapter.');
    failed.retry();
    assert.equal(retried, 1);
    assert.equal(A.lastRun('chapter', 'chat-1'), null, 'a failure is not a last successful run');
});

test('a chain result alone never adds a job, and per-reply jobs are not watched', () => {
    reset();
    A.chainFinished({ job: 'chapter', ok: true, route: 'desktop' });
    A.chainFinished({ job: 'capture', ok: true, route: 'desktop' });
    assert.equal(A.jobStarted({ job: 'capture' }), '');
    assert.equal(A.jobStarted({ job: 'judgment' }), '');
    const v = A.activityView(now + 5000);
    assert.equal(v.running.length + v.recent.length, 0);
});

test('no indicator under one second', async () => {
    reset();
    const id = A.jobStarted({ job: 'tidy', chatId: 'chat-1' });
    assert.equal(A.activityView(now + 500).running.length, 0);
    assert.equal(A.activityView(now + 1000).running.length, 1);
    A.jobFinished(id, { quiet: true });
});

test('at Invisible the finished note stays off the bar and the last run is still kept', async () => {
    reset();
    store.settings().fallbackNotices = 'invisible';
    await A.trackJob('carryOver', async () => 'ok', { chatId: 'chat-1' });
    assert.equal(A.activityView().notice, null);
    assert.equal(A.activityView().recent.length, 1);
    assert.equal(A.lastRun('carryOver', 'chat-1').text, 'Carry-over written: the new chat is ready');
    store.settings().fallbackNotices = 'full';
    await A.trackJob('carryOver', async () => 'ok', { chatId: 'chat-1' });
    assert.ok(A.activityView().notice, 'Fully visible shows it');
});

test('last runs are kept per chat and name the day', () => {
    reset();
    const day = 24 * 60 * 60 * 1000;
    const at = new Date(2026, 10, 28, 22, 10).getTime();
    store.settings().jobRuns = { 'chat-1': { chapter: { at, text: 'Chapter filed: Ashes' }, at }, 'chat-2': { chapter: { at: at - day, text: 'Chapter filed' }, at: at - day } };
    assert.equal(A.lastRunLine('chapter', { chatId: 'chat-1', now: at + 60000 }), 'Last chapter filed 22:10 today, Ashes.');
    assert.equal(A.lastRunLine('chapter', { chatId: 'chat-1', now: at + day }), 'Last chapter filed yesterday 22:10, Ashes.');
    assert.equal(A.lastRunLine('chapter', { chatId: 'chat-2', now: at }), 'Last chapter filed yesterday 22:10.');
    assert.equal(A.lastRunLine('chapter', { chatId: 'chat-3', now: at }), '');
});

// ---- Route notes for every route, and the Local chip ----

const attempt = (route, outcome, reason = '') => ({ route, outcome, reason });

test('a cloud route passed over shows one note per outage, with its reason in plain words, and clears when it answers', () => {
    reset();
    const fail = () => view.recordChainResult({ job: 'capture', ok: true, route: 'openrouterFree', attempts: [attempt('nanogpt', 'invalid', 'schema'), attempt('openrouterFree', 'completed')] }, now);
    fail();
    let notes = view.activeNotes(now);
    assert.equal(notes.length, 1);
    assert.equal(notes[0].route, 'nanogpt');
    assert.match(notes[0].text, /^NanoGPT: sent an answer that could not be used at \d\d:\d\d, jobs on an OpenRouter free model$/);
    fail();
    assert.equal(view.activeNotes(now).length, 1, 'once per outage');
    view.recordChainResult({ job: 'capture', ok: true, route: 'nanogpt', attempts: [attempt('nanogpt', 'completed')] }, now);
    notes = view.activeNotes(now);
    assert.deepEqual(notes, [], 'the note clears when the route answers, and a cloud route shows no back note');
});

test('the Local chip reads one word; its tone and icon carry down, up and a paid fallback', () => {
    reset();
    view.recordChainResult({ job: 'capture', ok: true, route: 'nanogpt', attempts: [attempt('desktop', 'down', 'probe'), attempt('nanogpt', 'completed')] }, now);
    const [down] = view.activeNotes(now);
    assert.equal(view.LABELS.fallback(down), 'Local');
    assert.equal(view.TONES.fallback(down), 'down');
    assert.equal(view.TONE_ICONS.down, 'fa-circle-minus');
    assert.match(down.text, /^Local: desktop down since \d\d:\d\d, jobs on NanoGPT$/);
    view.recordChainResult({ job: 'capture', ok: true, route: 'desktop', attempts: [attempt('desktop', 'completed')] }, now + 60000);
    const [up] = view.activeNotes(now + 60000);
    assert.equal(up.kind, 'back');
    assert.equal(view.LABELS.back(up), 'Local');
    assert.equal(view.TONES.back(up), 'up');
    assert.match(up.text, /^Local: desktop up since \d\d:\d\d, jobs on the desktop again$/);
    assert.equal(view.TONES.fallback({ ...down, paid: true }), 'problem', 'a paid fallback keeps the warning tone');
    assert.equal(view.TONES.ceiling(), 'problem');
});

test('the down and up tones use tokens with no alarm colour for down', () => {
    const css = fs.readFileSync(new URL('../src/ui/composer-bar.css', import.meta.url), 'utf8');
    assert.match(css, /\[data-tone="down"\] \{ --ri-status-ink: var\(--ri-text-muted\)/);
    assert.match(css, /\[data-tone="up"\] \{ --ri-status-ink: var\(--ri-story\)/);
    assert.match(css, /\.ri-bar-chip-label \{[^}]*text-overflow: ellipsis/);
});

// B70: a catch-up part that waits behind other jobs still shows its chip, from the moment it is queued.
test('a catch-up shows from the moment its part is queued, and its parts stay one entry', async () => {
    reset();
    const plan = { kind: 'catch-up', state: 'running', filed: 0, records: 0, chapters: 0 };
    const { queue, settle } = queueWith({ catchUp: { run: async () => ({ ok: true, route: 'desktop', value: { filed: 7, records: 3 } }), commit: async () => {} } },
        { plan: () => plan, describe: () => ({ text: 'Caught up: 7 exchanges read.' }) });
    await queue.enqueue({ chatId: 'chat-1', kind: 'catchUp', subject: 'p1', sources: { a: '0' } });
    await settle();
    now += 1500;
    const waiting = A.activityView();
    assert.equal(waiting.running.length, 1, 'the chip shows while the part waits in the queue');
    assert.equal(waiting.running[0].job, 'catchUp');
    plan.state = 'done';
    await queue.pump();
    await settle();
    const v = A.activityView();
    assert.equal(v.running.length, 0);
    assert.equal(v.recent.length, 1, 'one entry from queued to done');
});

test('a picture shows on the Picture pin: off the chip and its note, kept in the job list (her ask of 5 December)', () => {
    reset();
    const id = A.jobStarted({ job: 'picture', key: 'k#1' });
    now += 5000;
    assert.equal(A.activityView().running.length, 0, 'no chip while it draws');
    A.jobFinished(id, { ok: false, reason: 'the desk could not draw it' });
    const v = A.activityView();
    assert.equal(v.notice, null, 'no note on the chip');
    assert.equal(v.recent[0].job, 'picture', 'the job list keeps it');
});
