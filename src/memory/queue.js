// The background job queue (memory DESIGN 10). One saved queue in the device database, keyed so a repeat merges,
// resumed after the app pauses and rebuilt from the chat when the database is gone. Jobs run one at a time, in the
// order of PRIORITY, with the oldest uncaptured reply first inside a chat. The desktop keeps gemma4:12b and
// nomic-embed-text loaded during play; a job that names another model waits for an idle window (no message for 10
// minutes, or the end of the session) and runs with every other such job as one group, after which the resident
// model loads again. Judgment calls take the desktop ahead of any waiting job and give up at their own deadline.
// Every swap of the desktop model is counted, so a play session can show it caused none.
import { askFull, on, toast } from '../st.js';
import { settings } from '../store.js';
import { chainFor, desktopHost, detectLocalOllama, resolveRoute, withJobCycle } from '../routing.js';
import { RANK, acquireConnection, busyText, connectionKey, jobBusyChoice, watchChatReplies } from '../connection-queue.js';
import { autoDownloadPhoneModel } from './phone-model.js';
import { recordRequest } from '../request-stats.js';

/** Lower runs first. Judgment calls are dropped when they are late. */
export const PRIORITY = Object.freeze({
    judgment: 0, capture: 1, statSheets: 1, chapter: 2, storySoFar: 2, catchUp: 3, catchUpNow: 3, tidy: 4, tidyScreen: 4, booster: 5,
});
export const RESIDENT = Object.freeze(['gemma4:12b', 'nomic-embed-text']);
export const IDLE_MS = 10 * 60 * 1000;
// B70: a failed job tries again after 30 s, 60 s, 2 min and 5 min; after that it is held until the next reply or a tap
// (Retry), so a route that keeps failing sends nothing while nothing new happens in the chat.
export const BACKOFF_MS = Object.freeze([30 * 1000, 60 * 1000, 2 * 60 * 1000, 5 * 60 * 1000]);
const WAIT_MS = 10 * 60 * 1000;

/** A short revision mark for a source text (FNV-1a, 32 bits). Two texts with the same mark are treated as the same. */
export function revOf(text) {
    let hash = 0x811c9dc5;
    for (const ch of String(text ?? '')) {
        hash ^= ch.codePointAt(0);
        hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, '0');
}

/** The revision of a job: every source it reads with its own revision, in a fixed order. */
export const sourcesRev = sources => revOf(Object.keys(sources || {}).sort().map(key => `${key}=${sources[key]}`).join('|'));
export const jobKey = ({ chatId = '', kind = '', subject = '' }) => `${chatId}|${kind}|${subject}`;
const bare = model => String(model || '').replace(/:latest$/, '');

/**
 * The few facts of a finished job the bar's finished-job note reads (B66): Tidy's counts, a chapter's title, a catch-up
 * part's filed exchanges and records. Nothing else of the result leaves the queue.
 */
export function detailOf(result) {
    const value = result?.value && typeof result.value === 'object' ? result.value : {};
    const counts = result?.counts && typeof result.counts === 'object' ? { ...result.counts } : null;
    const chapter = (Array.isArray(value.inputs) ? value.inputs : []).map(input => input?.record).find(record => record?.kind === 'chapter');
    const out = {};
    if (counts) out.counts = counts;
    if (chapter?.title || chapter?.subject) out.title = String(chapter.title || chapter.subject).slice(0, 120);
    if (Number.isFinite(value.filed)) out.filed = value.filed;
    if (Number.isFinite(value.records)) out.records = value.records;
    return out;
}

/** A queue store held in memory. Tests use it, and the queue falls back to it where no device database exists. */
export function memoryStore() {
    const jobs = new Map(), done = new Map();
    return {
        async all() { return [...jobs.values()].map(job => structuredClone(job)); },
        async put(job) { jobs.set(job.key, structuredClone(job)); },
        async remove(key) { jobs.delete(key); },
        async isDone(key, rev) { return done.get(key) === rev; },
        async markDone(key, rev) { done.set(key, rev); },
        async clear() { jobs.clear(); done.clear(); },
    };
}

/** The queue store in the device database (IndexedDB): one table of jobs and one of finished job revisions. */
export function deviceStore({ name = 'roleplay_instructions_memory', idb = globalThis.indexedDB } = {}) {
    if (!idb) return memoryStore();
    let opened = null;
    const db = () => opened ||= new Promise((resolve, reject) => {
        const request = idb.open(name, 1);
        request.onupgradeneeded = () => {
            const base = request.result;
            if (!base.objectStoreNames.contains('jobs')) base.createObjectStore('jobs', { keyPath: 'key' });
            if (!base.objectStoreNames.contains('done')) base.createObjectStore('done');
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
    const step = async (table, mode, act) => {
        const base = await db();
        return new Promise((resolve, reject) => {
            const tx = base.transaction(table, mode);
            const request = act(tx.objectStore(table));
            tx.oncomplete = () => resolve(request?.result);
            tx.onerror = () => reject(tx.error);
        });
    };
    return {
        all: () => step('jobs', 'readonly', table => table.getAll()).then(list => list || []),
        put: job => step('jobs', 'readwrite', table => table.put(structuredClone(job))),
        remove: key => step('jobs', 'readwrite', table => table.delete(key)),
        isDone: (key, rev) => step('done', 'readonly', table => table.get(key)).then(saved => saved === rev),
        markDone: (key, rev) => step('done', 'readwrite', table => table.put(rev, key)),
        clear: async () => { await step('jobs', 'readwrite', table => table.clear()); await step('done', 'readwrite', table => table.clear()); },
    };
}

/**
 * Create a queue.
 * store: memoryStore() or deviceStore(). handlers: { [kind]: { run(job, { signal }), commit(job, result), saved?(job, result) } }.
 * run returns { ok, value, route, waiting }; route 'desktop' means the desktop answered with the job's model.
 * warm: a function that loads the resident model with one tiny call; it returns true when the desktop answered.
 * clock: test hook for time. onEvent: hears { type, ... } for receipts and tests. desktopHere: whether this device has a
 * desktop route; a job for a desktop model other than the resident ones waits for the idle window only when it does.
 * connection: the desktop's connection key in the per-connection queues (B67), or '' when this device has none; with
 * one, a judgment call takes its slot there instead of waiting for whatever job this queue runs.
 */
export function createQueue({ store = memoryStore(), handlers = {}, warm = null, clock = Date.now, resident = RESIDENT, idleMs = IDLE_MS, onEvent = null, timers = true, paused = () => false, desktopHere = () => true, connection = null } = {}) {
    const jobs = new Map();
    const residentSet = new Set(resident.map(bare));
    let loaded = new Set();
    let swaps = 0, lastActivity = clock(), sessionEnded = false, running = null, judgmentsWaiting = 0, opened = null, pumping = null, inGroup = false, timer = null;
    const log = event => { try { onEvent?.({ time: clock(), ...event }); } catch { /* a listener must not stop the queue */ } };

    /** Record that the desktop now holds a model, counting a swap whenever a loaded model had to make room. */
    function use(model) {
        const name = bare(model);
        if (!name || loaded.has(name)) return;
        const together = residentSet.has(name) && [...loaded].every(m => residentSet.has(m));
        if (!together && loaded.size) {
            swaps += 1;
            log({ type: 'swap', from: [...loaded], to: name });
        }
        loaded = together ? new Set([...loaded, name]) : new Set([name]);
    }

    // B71: the idle window spares the desktop a model swap during play. On a device with no desktop route the job's model
    // loads nowhere, so the job runs at once and walks its chain (a catch-up part on her desktop app waited there).
    const here = () => { try { return !!desktopHere(); } catch { return true; } };
    const isResident = job => !job.model || residentSet.has(bare(job.model)) || !here();
    const idle = () => sessionEnded || clock() - lastActivity >= idleMs;

    async function open() {
        return opened ||= (async () => {
            for (const job of await store.all()) {
                // A job that was running when the app stopped goes back to waiting under the same key, so it runs once.
                if (job.state === 'running') {
                    job.state = 'queued';
                    job.tries = (job.tries || 0) + 1;
                    await store.put(job);
                }
                jobs.set(job.key, job);
            }
            log({ type: 'open', jobs: jobs.size });
        })();
    }

    /**
     * Add a job, or merge it with the waiting job under the same key. A job whose sources changed replaces the old one;
     * a job whose result is already saved for these sources is not added.
     */
    // A capture job is made only for a reply with no capture stamp, so its done record never decides (the handler's saved()
    // check still guards a retry). A reply deleted and sent again with the same words in the same minute has the same key
    // and sources as the first, and the first one's records left the chat with it.
    const doneBefore = job => job.kind !== 'capture' && store.isDone(job.key, job.rev);

    async function enqueue(input) {
        await open();
        const key = jobKey(input);
        const sources = { ...(input.sources || {}) };
        const rev = sourcesRev(sources);
        if (await doneBefore({ kind: input.kind, key, rev })) { log({ type: 'skip-done', key }); return null; }
        const existing = jobs.get(key);
        if (existing && existing.rev === rev) {
            existing.payload = { ...existing.payload, ...(input.payload || {}) };
            // B71: a job queued again names the model it runs with now (a saved job may carry an older one).
            if (input.model !== undefined) existing.model = input.model ? String(input.model) : '';
            await store.put(existing);
            log({ type: 'merge', key });
            return existing;
        }
        const job = {
            key, kind: String(input.kind), chatId: String(input.chatId || ''), subject: String(input.subject ?? ''),
            sources, rev, order: Number.isFinite(Number(input.order)) ? Number(input.order) : 0,
            model: input.model ? String(input.model) : '', priority: PRIORITY[input.kind] ?? 9,
            deadline: input.deadline || 0, payload: input.payload || {}, state: 'queued', tries: 0,
            added: existing?.added ?? clock(), notBefore: 0,
        };
        jobs.set(key, job);
        await store.put(job);
        log({ type: existing ? 'replace' : 'add', key, kind: job.kind, chatId: job.chatId });
        return job;
    }

    /** Rebuild missing work from the chat: each candidate is added unless it waits already or its result is saved. */
    async function rebuild(candidates) {
        const added = [];
        for (const candidate of candidates) {
            const before = jobs.get(jobKey(candidate));
            const job = await enqueue(candidate);
            if (job && job !== before) added.push(job.key);
        }
        log({ type: 'rebuild', added: added.length });
        return added;
    }

    const order = (a, b) => a.priority - b.priority || (a.chatId === b.chatId ? a.order - b.order : 0) || a.added - b.added || (a.key < b.key ? -1 : 1);

    /** The next job to run, or null. In an idle window the jobs for other models run first, grouped by model. */
    function pick() {
        const now = clock();
        const waiting = [...jobs.values()].filter(job => job.state === 'queued' && job.notBefore <= now);
        const held = waiting.filter(job => !isResident(job));
        if (idle() && held.length) {
            held.sort((a, b) => (bare(a.model) === [...loaded][0] ? -1 : 0) - (bare(b.model) === [...loaded][0] ? -1 : 0)
                || bare(a.model).localeCompare(bare(b.model)) || order(a, b));
            return held[0];
        }
        return waiting.filter(isResident).sort(order)[0] || null;
    }

    async function settle(job, patch) {
        Object.assign(job, patch);
        if (jobs.get(job.key) === job) await store.put(job);
    }

    async function runOne(job) {
        const handler = handlers[job.kind];
        if (!handler?.run) {
            await settle(job, { state: 'queued', notBefore: clock() + WAIT_MS, why: 'No handler takes this job yet.' });
            return;
        }
        if (job.kind === 'judgment' && job.deadline && clock() > job.deadline) {
            jobs.delete(job.key);
            await store.remove(job.key);
            log({ type: 'drop-late', key: job.key });
            return;
        }
        await settle(job, { state: 'running' });
        const controller = new AbortController();
        running = { job, controller };
        log({ type: 'start', key: job.key, kind: job.kind, chatId: job.chatId, model: job.model });
        let result = null;
        try {
            // B70: the chain this run sends writes into the job's one log entry for this cycle of retries.
            result = await withJobCycle({ key: job.key, kind: job.kind, tries: job.tries || 0 }, () => handler.run(job, { signal: controller.signal }));
        } catch (error) {
            result = { ok: false, reason: String(error?.message || error) };
        } finally {
            running = null;
        }
        if (result?.route === 'desktop') use(job.model || resident[0]);
        const current = jobs.get(job.key);
        // Stopped by the off switch before anything was sent: it is not a failed try, so it costs the job none of its retries.
        if (!result?.ok && result?.off) {
            if (current === job) await settle(job, { state: 'queued', tries: job.tries || 0, notBefore: clock() + 1000, why: result.reason || '' });
            log({ type: 'off', key: job.key, kind: job.kind, chatId: job.chatId });
            return;
        }
        if (!result?.ok) {
            const tries = (job.tries || 0) + 1;
            const held = !result?.waiting && tries > BACKOFF_MS.length;
            if (current === job) {
                await settle(job, held
                    ? { state: 'held', tries, notBefore: 0, why: `${result?.reason || 'It failed'} Tried ${tries} times; it waits for the next reply or Retry.` }
                    : { state: 'queued', tries, notBefore: clock() + (result?.waiting ? WAIT_MS : BACKOFF_MS[tries - 1]), why: result?.reason || '' });
            }
            log({ type: 'fail', key: job.key, kind: job.kind, chatId: job.chatId, waiting: !!result?.waiting, held, tries, reason: String(result?.reason || '').slice(0, 300) });
            return;
        }
        // A newer job under the same key read newer sources; this result is out of date and is not filed.
        if (current && current !== job) { log({ type: 'stale', key: job.key, kind: job.kind, chatId: job.chatId }); return; }
        const already = await doneBefore(job) || await handler.saved?.(job, result);
        if (!already) await handler.commit?.(job, result);
        await store.markDone(job.key, job.rev);
        jobs.delete(job.key);
        await store.remove(job.key);
        log({ type: already ? 'already-saved' : 'done', key: job.key, kind: job.kind, chatId: job.chatId, route: result.route || '', detail: detailOf(result) });
    }

    /** Run a waiting job now instead of at its retry time (B66: Retry on a failed job's note). False when it is not waiting. */
    function retry(key) {
        const job = jobs.get(key);
        if (!job || job.state !== 'queued' && job.state !== 'held') return false;
        // A tap starts a new cycle of retries for a held job.
        if (job.state === 'held') Object.assign(job, { state: 'queued', tries: 0 });
        job.notBefore = 0;
        pump();
        return true;
    }

    /** B70: a new reply wakes every held job for one more cycle of retries. */
    function wakeHeld() {
        let woke = 0;
        for (const job of jobs.values()) {
            if (job.state !== 'held') continue;
            Object.assign(job, { state: 'queued', tries: 0, notBefore: 0 });
            store.put(job);
            woke += 1;
        }
        if (woke) log({ type: 'wake', jobs: woke });
        return woke;
    }

    /** Load the resident model again after a group that used another model. */
    async function warmBack() {
        if (!warm || paused()) return false;
        const ok = await warm(resident[0]);
        if (ok) use(resident[0]);
        log({ type: 'warm', ok: !!ok, after: 'group' });
        return ok;
    }

    /** Run waiting jobs one at a time until none can run now. Resolves when the queue is quiet. */
    function pump() {
        return pumping ||= (async () => {
            await open();
            try {
                for (;;) {
                    if (judgmentsWaiting || paused()) break;
                    const job = pick();
                    if (!job) break;
                    const grouped = !isResident(job);
                    if (grouped && !inGroup) { inGroup = true; log({ type: 'group-start', model: job.model }); }
                    await runOne(job);
                    // The group ends when no job for another model is left, or when play resumes.
                    if (inGroup && (!idle() || !pick() || isResident(pick()))) {
                        inGroup = false;
                        log({ type: 'group-end' });
                        if ([...loaded].some(m => !residentSet.has(m))) await warmBack();
                    }
                }
            } finally {
                pumping = null;
                schedule();
            }
        })();
    }

    /** Wake the queue when the next held job may run: a retry time, or the start of the idle window. */
    function schedule() {
        clearTimeout(timer);
        // Paused: no timer is set, so nothing wakes the queue until it is let go and pumped again.
        if (!timers || paused()) return;
        const now = clock();
        const times = [...jobs.values()].filter(job => job.state === 'queued').map(job => Math.max(job.notBefore, isResident(job) ? 0 : lastActivity + idleMs));
        if (!times.length) return;
        timer = setTimeout(() => pump(), Math.max(50, Math.min(...times) - now));
        timer.unref?.();
    }

    /**
     * Run a judgment call on the desktop ahead of waiting jobs. A running job is never interrupted; when it does not
     * finish before the deadline the call is late and fn is not run. Returns { late: true } or fn's result.
     */
    async function desktopTurn(fn, { withinMs = 0, deadline = clock() + (withinMs || 1000) } = {}) {
        if (withinMs) deadline = clock() + withinMs;
        judgmentsWaiting += 1;
        try {
            // B67: with the desktop's connection known, the judgment call takes its slot there, in line ahead of every job
            // but a tap, and with its choice for a busy connection: by default it moves on at once (it has a deadline); set
            // to wait, it waits until its deadline. A job running on another route no longer holds it back.
            const key = connection?.() || '';
            if (key) {
                const choice = jobBusyChoice('judgment');
                const slot = await acquireConnection(key, { rank: RANK.judgment, waitMs: choice === 'wait' ? Math.max(0, deadline - clock()) : 0, job: 'judgment', label: 'a judgment call' });
                if (!slot) return choice === 'wait' ? { late: true } : { skipped: `the desktop is ${busyText(key)}, so the judgment call moved on at once` };
                try {
                    if (deadline - clock() <= 0) return { late: true };
                    const result = await fn({ deadline });
                    if (result?.route === 'desktop') use(result.model || resident[0]);
                    return result;
                } finally { slot.release(); }
            }
            while (running) {
                const left = deadline - clock();
                if (left <= 0) return { late: true };
                await Promise.race([pumping || Promise.resolve(), new Promise(resolve => setTimeout(resolve, Math.min(left, 25)))]);
            }
            if (deadline - clock() <= 0) return { late: true };
            const result = await fn({ deadline });
            if (result?.route === 'desktop') use(result.model || resident[0]);
            return result;
        } finally {
            judgmentsWaiting -= 1;
            if (!judgmentsWaiting) pump();
        }
    }

    /** A message was sent or received: play is on, so the idle window closes. */
    function activity() {
        lastActivity = clock();
        sessionEnded = false;
        schedule();
    }

    /** The chat closed or the app went to the background: an idle window opens now. */
    function endSession() {
        sessionEnded = true;
        return pump();
    }

    /** Load the resident model with one tiny call, so the first job of a chat meets a warm model. */
    async function warmUp() {
        if (!warm || paused()) return false;
        const ok = await warm(resident[0]);
        if (ok) use(resident[0]);
        log({ type: 'warm', ok: !!ok, after: 'open' });
        return ok;
    }

    /** Register the runner and filer for one kind of job. MB3, MB6, MB7 and MB9 add theirs. */
    function handle(kind, handler) {
        handlers[kind] = handler;
    }

    return {
        open, enqueue, rebuild, pump, desktopTurn, activity, endSession, warmUp, handle, retry, wakeHeld,
        /** Counts for the status line and the tests. */
        stats: () => ({ waiting: [...jobs.values()].filter(job => job.state === 'queued').length, held: [...jobs.values()].filter(job => !isResident(job)).length,
            running: running?.job.key || '', swaps, loaded: [...loaded], idle: idle() }),
        jobs: () => [...jobs.values()].map(job => ({ ...job })),
    };
}

/**
 * Capture jobs for every reply past the capture watermark, oldest first. captured(message, index) tells whether a
 * reply's capture is already filed (MB3 keeps that mark); a reply's revision is the text of its shown swipe.
 */
export function captureCandidates(chat, { chatId, captured = () => false, model = RESIDENT[0] } = {}) {
    const out = [];
    (chat || []).forEach((message, index) => {
        if (!message || message.is_user || message.is_system || captured(message, index)) return;
        const mark = String(message.send_date || index);
        out.push({ chatId, kind: 'capture', subject: mark, order: index, model, sources: { [mark]: revOf(message.mes) }, payload: { index } });
    });
    return out;
}

// The queue this device runs, wired to the host: a warm-up at chat open and when the app comes back after a pause,
// activity on every message, and an idle window when the app goes to the background.
let shared = null;
const rebuilders = [];
const WARM_TIMEOUT_MS = 15000;

/** B67: the desktop's connection in the per-connection queues, or '' when this device has no desktop route. */
export function desktopConnection() {
    try {
        const target = resolveRoute({ route: 'desktop' });
        return target && (target.kind === 'profile' || target.local) ? connectionKey({ route: 'desktop' }, target) : '';
    } catch { return ''; }
}

/** One tiny call that loads the model on the desktop. True when the desktop answered. */
export async function warmDesktop(model = RESIDENT[0]) {
    const target = resolveRoute({ route: 'desktop' });
    if (!target || target.kind !== 'profile' && !target.local) return false;
    // B67: a desktop busy with a request has a model loaded already; the warm-up never waits in line for it.
    const slot = await acquireConnection(connectionKey({ route: 'desktop' }, target), { waitMs: 0, job: 'warmUp', label: 'the warm-up' });
    if (!slot) return false;
    try { return await warmCall(target, model); } finally { slot.release(); }
}

async function warmCall(target, model) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('The warm-up ran past its time limit.')), WARM_TIMEOUT_MS);
    let res = null;
    try {
        // B70: the Ollama found on this computer is warmed through SillyTavern's Custom source at its loopback address.
        const via = target.local ? { source: 'custom', customUrl: target.url } : { profileId: target.profileId };
        res = await askFull({ user: 'Reply with OK.', tokens: 4, ...via, model, effort: 'none', signal: controller.signal });
        return !!String(res?.text || '').trim();
    } catch { return false; }
    finally {
        clearTimeout(timer);
        // B62: the warm-up is one entry in the request stats, answered or not.
        recordRequest({ job: 'warmUp', route: 'desktop', model, usage: res?.usage || null, inChars: 14, outChars: String(res?.raw ?? '').length, ok: !!res });
    }
}

/** Add a function that lists the missing work of a chat: (chat, chatId) => candidates for enqueue. */
export function addRebuilder(fn) {
    if (typeof fn === 'function') rebuilders.push(fn);
}

/** The desktop model a job names: the model of its chain's desktop entry. */
export function desktopModelFor(kind) {
    try { return chainFor(kind).find(entry => entry.route === 'desktop')?.model || ''; } catch { return ''; }
}

// B66: listeners hear the shared queue's events, so the bar can show a longer job while it runs and when it ends.
const queueListeners = new Set();
/** Hear every event of the queue on this device ({ type, key, kind, chatId, ... }). Returns a function that stops listening. */
export function onQueueEvent(fn) {
    queueListeners.add(fn);
    return () => queueListeners.delete(fn);
}
const queueEvent = event => { for (const fn of [...queueListeners]) { try { fn(event); } catch { /* a listener must not stop the queue */ } } };

/** The queue on this device, created on first use with the device database. */
export function desktopQueue() {
    return shared ||= createQueue({ store: deviceStore(), warm: warmDesktop, onEvent: queueEvent, desktopHere: () => !!resolveRoute({ route: 'desktop' }), connection: desktopConnection, paused: extensionOff });
}

/** The whole extension is switched off: the queue keeps its jobs and sends nothing, the warm-up included, until it is on again. */
const extensionOff = () => settings().enabled === false;
let reopenQueue = null;
/** The extension was switched back on: warm the desktop and run what waited. */
export function resumeDesktopQueue() {
    return reopenQueue ? reopenQueue() : null;
}

function onPhone(nav = globalThis.navigator) {
    return !!nav?.userAgentData?.mobile || /Android|iPhone|iPad|Mobile/i.test(String(nav?.userAgent || ''));
}

/** Start the queue and listen to the host. Called once when the extension loads. */
export function startDesktopQueue({ doc = globalThis.document } = {}) {
    const queue = desktopQueue();
    let lastWarm = 0;
    const warm = () => { lastWarm = Date.now(); return queue.warmUp(); };
    const reopen = async () => {
        if (extensionOff()) return;
        const c = globalThis.SillyTavern?.getContext?.();
        const chatId = String(c?.getCurrentChatId?.() || '');
        if (!chatId) return;
        warm();
        for (const fn of rebuilders) {
            try { await queue.rebuild(await fn(c.chat || [], chatId)); } catch { /* one rebuilder must not stop the others */ }
        }
        queue.pump();
    };
    reopenQueue = reopen;
    on('CHAT_CHANGED', reopen);
    // B67: the chat reply holds the Main API's connection while it generates, so no request of the extension's goes alongside it.
    watchChatReplies();
    on('MESSAGE_SENT', () => queue.activity());
    on('MESSAGE_RECEIVED', () => { queue.activity(); queue.wakeHeld(); queue.pump(); });
    doc?.addEventListener?.('visibilitychange', () => {
        if (doc.visibilityState === 'hidden') queue.endSession();
        else if (Date.now() - lastWarm > IDLE_MS - 60 * 1000) warm();
    });
    queue.open().then(() => queue.pump());
    // B71: the desktop app looks for its own Ollama as it loads, so the routes and the Background jobs rows know it early.
    if (desktopHost() && !extensionOff()) detectLocalOllama().catch(() => {});
    // The 2.0 GB on-phone model is for phones (DECISIONS, routing row): a desktop browser or the desktop app never
    // starts it by itself, and Download in Background jobs stays available there.
    if (onPhone() && !extensionOff()) autoDownloadPhoneModel({ note: text => toast('info', text) }).catch(() => {});
    return queue;
}
