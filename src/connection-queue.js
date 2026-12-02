// B67: a queue per connection. Every request the extension sends to a model takes a slot on its connection first: a saved
// connection profile, a direct source with its model, the Main API, or a model server's address (the desktop). One request
// is in flight per connection unless her setting on Setup, Connections, Background jobs allows more. While the connection
// is full, a request waits in line or moves down its chain at once, as its job or function is set:
//   - background jobs wait in the queue (her ruling of 28 November);
//   - tapped functions wait up to 5 s, then use the next route;
//   - judgment calls use the next route at once, since they have a deadline;
//   - a job with only one route always waits.
// The order in line: the chat reply she is waiting on (it holds the connection while it generates, and the extension never
// sends alongside it), then tapped functions, then judgment calls, then capture and stat sheets, then the longer jobs in
// the order of the memory queue's PRIORITY. A request's time limit starts when it is sent, so time in line never counts.
// A rate limit with a stated wait pauses the connection for that long; one with none backs off 30 s, then 60 s.
import { settings, saveSettings } from './store.js';
import { ctx, isLocalUrl, on, profileDetails } from './st.js';
import { PRIORITY } from './memory/queue.js';

/** How long a tapped function waits for a busy connection before it uses the next route. */
export const TAP_WAIT_MS = 5000;
/** Rate limits with no stated wait: the connection rests 30 s, then 60 s; a third in a row sets the route aside. */
export const RATE_BACKOFF_MS = Object.freeze([30 * 1000, 60 * 1000]);
/** At most this many requests in flight on one connection, whatever the setting says. */
export const MAX_AT_ONCE = 4;
/** A chat reply holds its connection at most this long, in case the host never says it ended. */
const REPLY_HOLD_MS = 5 * 60 * 1000;

/** Ranks in line; lower goes first. The longer jobs add the memory queue's PRIORITY to RANK.long. */
export const RANK = Object.freeze({ reply: 0, tap: 10, judgment: 20, quick: 30, long: 40 });
const QUICK_JOBS = new Set(['capture', 'statSheets', 'choices']);

/** The rank of a request: a tap, a judgment call, capture and its kin, or a longer job by PRIORITY. */
export function rankFor(job, { tap = false } = {}) {
    if (tap) return RANK.tap;
    if (job === 'judgment') return RANK.judgment;
    if (QUICK_JOBS.has(job)) return RANK.quick;
    const order = PRIORITY?.[job];
    return RANK.long + (Number.isFinite(order) ? order : 9);
}

/** The choices for a busy connection. 'tap' waits TAP_WAIT_MS, then uses the next route. */
export const BUSY_CHOICES = Object.freeze(['wait', 'next', 'tap']);
/** How long a request waits for its connection under a choice: forever, never, or the tap wait. */
export const waitFor = choice => (choice === 'next' ? 0 : choice === 'tap' ? TAP_WAIT_MS : Infinity);

// ---- Settings ----

function routingSettings() {
    const st = settings();
    return st.routing && typeof st.routing === 'object' ? st.routing : (st.routing = {});
}

/** A job's choice on Background jobs: 'wait' (the default) or 'next' (judgment calls default to 'next'). */
export function jobBusyChoice(job) {
    const saved = routingSettings().busy?.[job];
    if (saved === 'wait' || saved === 'next') return saved;
    return job === 'judgment' ? 'next' : 'wait';
}

/** Save a job's choice, or clear it with null to use the default. */
export function setJobBusyChoice(job, choice) {
    const routing = routingSettings();
    routing.busy = routing.busy && typeof routing.busy === 'object' ? routing.busy : {};
    if (choice === null) delete routing.busy[job];
    else if (choice === 'wait' || choice === 'next') routing.busy[job] = choice;
    else throw new Error('Unknown choice for a busy connection.');
    saveSettings();
}

/** How many requests one connection takes at once: 1 unless she set more on Background jobs. */
export function connectionLimit(key) {
    const n = Number(routingSettings().connections?.[key]?.limit);
    return Number.isInteger(n) && n >= 1 ? Math.min(n, MAX_AT_ONCE) : 1;
}

/** Save how many requests a connection takes at once (1 to 4). 1 clears the setting. */
export function setConnectionLimit(key, limit) {
    const n = Math.round(Number(limit));
    if (!key || !Number.isInteger(n) || n < 1 || n > MAX_AT_ONCE) throw new Error(`A connection takes 1 to ${MAX_AT_ONCE} requests at once.`);
    const routing = routingSettings();
    routing.connections = routing.connections && typeof routing.connections === 'object' ? routing.connections : {};
    if (n === 1) delete routing.connections[key];
    else routing.connections[key] = { limit: n };
    saveSettings();
    grantNext(key);
}

// ---- Which connection a request uses ----

const originOf = url => { try { return new URL(String(url)).host; } catch { return String(url || ''); } };

/**
 * The connection of the Main API: the address of a local model server when her chat runs on one (so the chat reply and a
 * desktop job on the same server share one line), else 'main'.
 */
export function mainConnectionKey() {
    let host = {};
    try { host = ctx() || {}; } catch { /* no host */ }
    const api = String(host.mainApi || host.main_api || '');
    const cc = host.chatCompletionSettings || {};
    if (api === 'openai' && String(cc.chat_completion_source || '') === 'custom' && cc.custom_url && isLocalUrl(cc.custom_url)) return `address:${originOf(cc.custom_url)}`;
    return 'main';
}

/**
 * The connection one resolved chain step uses (routing.resolveRoute's target). A model server on a local or tailnet
 * address is keyed by its address, so two saved profiles for the same desktop share one line; a cloud profile by its id;
 * a direct cloud source by the source and model.
 */
export function connectionKey(entry, target) {
    if (!target) return '';
    if (target.kind === 'main') return mainConnectionKey();
    if (target.kind === 'phone') return 'phone';
    if (target.url && isLocalUrl(target.url)) return `address:${originOf(target.url)}`;
    // A cloud provider limits each model apart (a free model's rate limit leaves a paid one free), so a step that names
    // its model on a saved profile has its own line beside the profile's own model.
    if (target.kind === 'profile') return `profile:${target.profileId}${entry?.model ? `|${entry.model}` : ''}`;
    return `${target.source || entry?.route || ''}:${entry?.model || ''}`;
}

const SOURCE_NAMES = { nanogpt: 'NanoGPT', openrouter: 'OpenRouter', makersuite: 'Google AI Studio', custom: 'Custom' };

/** A connection in her words: "the Main API", "the model server at 100.97.15.107:11434", "NanoGPT (glm-5.3)". */
export function connectionName(key) {
    const text = String(key || '');
    if (text === 'main') return 'the Main API';
    if (text === 'phone') return 'the on-phone model';
    if (text.startsWith('address:')) return `the model server at ${text.slice(8)}`;
    if (text.startsWith('profile:')) {
        const [id, model = ''] = text.slice(8).split('|');
        let name = '';
        try { name = profileDetails().find(p => p.id === id)?.name || ''; } catch { /* no host */ }
        return `${name ? `saved profile ${name}` : 'a saved profile'}${model ? ` (${model})` : ''}`;
    }
    const at = text.indexOf(':');
    const source = at < 0 ? text : text.slice(0, at), model = at < 0 ? '' : text.slice(at + 1);
    return `${SOURCE_NAMES[source] || source}${model ? ` (${model})` : ''}`;
}

/** "1st", "2nd", "3rd", "4th" ... */
export const ordinal = n => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;

// ---- The lines ----

const lines = new Map();
// Rests after a rate limit, by pause key: a connection, or a connection and one model on it (a model server takes many
// models on one address, and a rate limit on one leaves the others free). { until, why, timer }.
const pauses = new Map();
let seq = 0;
let now = () => Date.now();
const listeners = new Set();

const lineOf = key => {
    if (!lines.has(key)) lines.set(key, { active: [], waiting: [], reply: null });
    return lines.get(key);
};
const isFree = (key, line) => !line.reply && line.active.length < connectionLimit(key);
const restOf = pauseKey => { const p = pauses.get(pauseKey); return p && p.until > now() ? p : null; };
const resting = request => !!restOf(request.pause);
const byRank = (a, b) => a.rank - b.rank || a.seq - b.seq;
// The latest rest on a line: the line's own, or one of a model on it.
const lineRest = key => [...pauses].filter(([name, p]) => (name === key || name.startsWith(`${key}#`)) && p.until > now()).reduce((max, [, p]) => Math.max(max, p.until), 0);

function emit() {
    const view = connectionQueues();
    for (const fn of [...listeners]) { try { fn(view); } catch { /* a listener must not stop a request */ } }
}

/** Hear every change of the lines ({ [key]: { active, waiting, pausedUntil } }). Returns a function that stops listening. */
export function onConnectionQueue(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

/** Every line now: who is in flight and who waits, with their place, for the bar and the tests. */
export function connectionQueues() {
    const out = {};
    const keys = new Set([...lines.keys(), ...[...pauses.keys()].map(name => name.split('#')[0])]);
    for (const key of keys) {
        const line = lines.get(key) || { active: [], waiting: [], reply: null };
        const pausedUntil = lineRest(key);
        if (!line.active.length && !line.waiting.length && !line.reply && !pausedUntil) continue;
        out[key] = {
            name: connectionName(key), limit: connectionLimit(key), reply: !!line.reply, pausedUntil,
            active: line.active.map(slot => ({ id: slot.id, job: slot.job, label: slot.label, rank: slot.rank, chatId: slot.chatId })),
            waiting: [...line.waiting].sort(byRank).map((w, i) => ({ id: w.id, job: w.job, label: w.label, rank: w.rank, chatId: w.chatId, place: i + 1 })),
        };
    }
    return out;
}

function tellPlaces(line) {
    [...line.waiting].sort(byRank).forEach((w, i) => { if (w.place !== i + 1) { w.place = i + 1; try { w.onPlace?.(w.place); } catch { /* a listener must not stop a request */ } } });
}

function grant(key, line, request) {
    const slot = { id: request.id, rank: request.rank, job: request.job, label: request.label, chatId: request.chatId, since: now() };
    line.active.push(slot);
    let released = false;
    return {
        key,
        waitedMs: now() - request.queuedAt,
        release() {
            if (released) return;
            released = true;
            line.active = line.active.filter(item => item !== slot);
            grantNext(key);
        },
    };
}

/** Give free slots to the first in line that is not resting after a rate limit; one resting keeps its place. */
function grantNext(key) {
    const line = lines.get(key);
    if (!line) return;
    line.waiting.sort(byRank);
    for (const next of [...line.waiting]) {
        if (!isFree(key, line)) break;
        if (resting(next)) continue;
        line.waiting = line.waiting.filter(w => w !== next);
        clearTimeout(next.timer);
        next.signal?.removeEventListener?.('abort', next.onAbort);
        next.resolve(grant(key, line, next));
    }
    tellPlaces(line);
    emit();
}

/**
 * Take a slot on a connection. Resolves to { key, waitedMs, release() }, or null when the request gave up its place: its
 * wait ran out (waitMs, Infinity for no limit, 0 to move on at once) or its signal stopped it. A request with no key
 * (nothing to queue on) gets a slot at once. onPlace(place) hears its place in line each time it changes. pause: the
 * rest it obeys (pauseConnection), the connection's own by default, or the connection with its model.
 */
export function acquireConnection(key, { rank = RANK.long + 9, waitMs = Infinity, job = '', label = '', chatId = '', signal, onPlace, pause = key } = {}) {
    if (!key) return Promise.resolve({ key: '', waitedMs: 0, release() {} });
    const line = lineOf(key);
    const request = { id: `c${++seq}`, seq, rank, job, label, chatId, queuedAt: now(), signal, onPlace, place: 0, pause };
    // A free slot goes to this request unless one ahead of it in line, and not resting, waits for it.
    if (isFree(key, line) && !resting(request) && !line.waiting.some(w => byRank(w, request) < 0 && !resting(w))) {
        const slot = grant(key, line, request);
        emit();
        return Promise.resolve(slot);
    }
    if (!(waitMs > 0) || signal?.aborted) return Promise.resolve(null);
    return new Promise(resolve => {
        const leave = () => {
            line.waiting = line.waiting.filter(w => w !== request);
            clearTimeout(request.timer);
            signal?.removeEventListener?.('abort', request.onAbort);
            tellPlaces(line);
            emit();
            resolve(null);
        };
        request.resolve = resolve;
        request.onAbort = leave;
        if (Number.isFinite(waitMs)) request.timer = setTimeout(leave, waitMs);
        signal?.addEventListener?.('abort', leave, { once: true });
        line.waiting.push(request);
        tellPlaces(line);
        emit();
    });
}

const clockText = ms => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });

/** Why a connection is busy now, in a few words for a receipt: "busy with Capture", "busy with the chat reply", "rate limited until 3:14:05 PM". */
export function busyText(key, pause = key) {
    const rest = restOf(pause) || (pause !== key ? restOf(key) : null);
    if (rest) return `${rest.why || 'resting'} until ${clockText(rest.until)}`;
    const line = lines.get(key);
    if (!line) return 'busy';
    if (line.reply) return 'busy with the chat reply';
    const first = line.active[0];
    return first?.label ? `busy with ${first.label}${line.active.length > 1 ? ` and ${line.active.length - 1} more` : ''}` : 'busy';
}

/**
 * Rest a connection, or one model on it (pause key `connection#model`), until a time (a rate limit): nothing it covers is
 * sent until then, and those in line keep their place while others on the connection go ahead.
 */
export function pauseConnection(pause, until, why = 'rate limited') {
    if (!pause) return;
    const old = pauses.get(pause);
    if (old && until <= old.until) return;
    clearTimeout(old?.timer);
    const timer = setTimeout(() => { pauses.delete(pause); for (const key of [...lines.keys()]) grantNext(key); }, Math.max(0, until - now()));
    timer.unref?.();
    pauses.set(pause, { until, why, timer });
    emit();
}

// Who hears that a chat reply started or ended (the image desk holds the card for a reply on the desktop, her order of
// 1 December: the reply, then pictures, then background jobs). Each watcher gets (key, on); a watcher that fails is ignored.
const replyWatchers = new Set();
export function watchReplyHolds(fn) { replyWatchers.add(fn); return () => replyWatchers.delete(fn); }
const tellReply = (key, on) => { for (const fn of replyWatchers) { try { Promise.resolve(fn(key, on)).catch(() => {}); } catch { /* a watcher never stops the reply */ } } };

/** The chat reply started on a connection: it holds the whole connection until it ends. */
export function holdForReply(key) {
    if (!key) return;
    const line = lineOf(key);
    clearTimeout(line.reply?.timer);
    const timer = setTimeout(() => releaseReply(key), REPLY_HOLD_MS);
    timer.unref?.();
    line.reply = { since: now(), timer };
    emit();
    tellReply(key, true);
}

/** The chat reply ended (or stopped): the connection goes to the first in line. */
export function releaseReply(key) {
    const keys = key ? [key] : [...lines.keys()];
    for (const name of keys) {
        const line = lines.get(name);
        if (!line?.reply) continue;
        clearTimeout(line.reply.timer);
        line.reply = null;
        tellReply(name, false);
        grantNext(name);
    }
}

/** Whether a chat reply holds a connection now. */
export const replyHolds = key => !!lines.get(key)?.reply;

/**
 * Hold the Main API's connection while SillyTavern sends a chat reply, so the extension sends nothing alongside it.
 * The hold starts once the reply's request is built and about to go (GENERATE_AFTER_DATA, after a real GENERATION_STARTED;
 * a dry run that only builds the prompt is left out). Between the start and that point SillyTavern runs the hooks that
 * build the reply's prompt, and the extension's own calls the reply waits on run there (the dice judgment, the check of
 * the last reply, a Fixed Main API call): held from the start, those calls would wait for the reply that waits for them.
 * The end: GENERATION_ENDED fires whenever its Stop button hides (SillyTavern 1.19 hideStopButton), so a reply that
 * finished, failed or was stopped all end the hold; GENERATION_STOPPED and a chat change end it too, and REPLY_HOLD_MS
 * caps it. A start that sends nothing (a slash command) never reaches GENERATE_AFTER_DATA and holds nothing; the hold
 * also ends once the Stop button has read hidden for 3 s in a row.
 */
export function watchChatReplies({ listen = on, doc = globalThis.document } = {}) {
    let held = '', poll = null, armed = false;
    const end = () => {
        clearInterval(poll);
        poll = null;
        armed = false;
        if (held) releaseReply(held);
        held = '';
    };
    listen('GENERATION_STARTED', (_type, _options, dryRun) => {
        if (dryRun) return;
        end();
        armed = true;
    });
    listen('GENERATE_AFTER_DATA', (_data, dryRun) => {
        if (dryRun || !armed) return;
        armed = false;
        held = mainConnectionKey();
        holdForReply(held);
        const stop = doc?.getElementById?.('mes_stop');
        if (!stop) return;
        let hidden = 0;
        poll = setInterval(() => {
            hidden = stop.isConnected && getComputedStyle(stop).display !== 'none' ? 0 : hidden + 1;
            if (hidden >= 3) end();
        }, 1000);
    });
    for (const name of ['GENERATION_ENDED', 'GENERATION_STOPPED', 'CHAT_CHANGED']) listen(name, end);
    return end;
}

/**
 * How long a provider asked to wait before the next request, in ms, or 0 when it did not say. Read from a Retry-After
 * value the error carries, or from the provider's words ("Please retry in 40.5s", "retryDelay": "12s", "try again in
 * 20 seconds", "Retry-After: 30"). SillyTavern 1.19 passes Google's own message on, and only the status text for an
 * OpenAI-compatible source, so a stated wait is read where the host lets it through.
 */
export function retryAfterMs(error) {
    const seen = new Set();
    let node = error;
    const texts = [];
    for (let depth = 0; node && depth < 6 && !seen.has(node); depth++) {
        seen.add(node);
        const direct = Number(node.retryAfterMs);
        if (Number.isFinite(direct) && direct > 0) return Math.round(direct);
        const header = node.headers?.get?.('retry-after') ?? node.retryAfter;
        if (header !== undefined && header !== null && header !== '') {
            const secs = Number(header);
            if (Number.isFinite(secs) && secs > 0) return Math.round(secs * 1000);
            const at = Date.parse(String(header));
            if (Number.isFinite(at) && at > Date.now()) return at - Date.now();
        }
        texts.push(String(node.message ?? (typeof node === 'string' ? node : '')));
        node = node.cause;
    }
    const text = texts.join(' ');
    const unit = (n, u) => {
        const v = Number(n);
        const word = String(u || 's').toLowerCase();
        return Math.round(/^ms|millisecond/.test(word) ? v : /^m(in|inute)?s?$/.test(word) ? v * 60000 : /^h/.test(word) ? v * 3600000 : v * 1000);
    };
    const patterns = [
        /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)(ms|s)"/i,
        /retry[- ]after[:\s]+(\d+(?:\.\d+)?)\s*(ms|milliseconds?|s|secs?|seconds?|m|mins?|minutes?|h|hours?)?\b/i,
        /(?:retry|try again)(?: the request)? in (\d+(?:\.\d+)?)\s*(ms|milliseconds?|s|secs?|seconds?|m|mins?|minutes?|h|hours?)\b/i,
    ];
    for (const pattern of patterns) {
        const match = pattern.exec(text);
        if (match && Number(match[1]) > 0) return unit(match[1], match[2]);
    }
    return 0;
}

/** The lines' clock, for a pause set from a stated wait. */
export const queueClock = () => now();

let backoff = RATE_BACKOFF_MS;
/** The rests after rate limits with no stated wait, in order (RATE_BACKOFF_MS; tests shorten them). */
export const rateBackoffMs = () => backoff;

/** Test hooks: forget every line, set the clock, and shorten the rests after a rate limit. */
export function resetConnectionQueues({ clock = () => Date.now(), backoffMs = RATE_BACKOFF_MS } = {}) {
    backoff = backoffMs;
    for (const line of lines.values()) {
        clearTimeout(line.reply?.timer);
        for (const w of line.waiting) { clearTimeout(w.timer); w.resolve?.(null); }
    }
    for (const rest of pauses.values()) clearTimeout(rest.timer);
    lines.clear();
    pauses.clear();
    now = clock;
    emit();
}
