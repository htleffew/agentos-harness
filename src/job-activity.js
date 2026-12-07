// B66 part 1: the longer background jobs in the composer bar. A job shows a small indicator with its short name while it
// runs, a brief done mark when it finishes and a failed mark when it fails; a tap opens the running and recently finished
// jobs with their route and time. A finished job leaves one note that says what is ready, with a tap to the page that
// holds the result, and its last successful run is kept per chat for the pages that own each result.
// Two sources feed it, so it adds no request of its own: the queue's events (memory/queue.js) for queued jobs, and
// trackJob() around the tapped runs that do not go through the queue. Chain results (routing.js) only name the route
// that answered a job already shown. Capture, judgment calls and the other per-reply jobs are not shown.
import { settings, saveSettings } from './store.js';
import { ROUTES, onChainResult } from './routing.js';
import { desktopQueue, onQueueEvent } from './memory/queue.js';
import { onConnectionQueue, ordinal } from './connection-queue.js';

/** Her fallback visibility setting (B66 part 2 adds its control): Invisible, Small marker (default) or Fully visible. */
export const NOTICE_LEVELS = Object.freeze(['invisible', 'marker', 'full']);
export function noticeLevel() {
    const value = settings().fallbackNotices;
    return NOTICE_LEVELS.includes(value) ? value : 'marker';
}

/** The jobs the bar shows: short name for the bar, full name for the list, and the page that holds the result. */
export const WATCHED = Object.freeze({
    chapter: { short: 'Chapter', name: 'Chapter close', page: 'world', anchor: '#ri-story-so-far', last: 'Last chapter filed' },
    storySoFar: { short: 'So far', name: 'Story so far', page: 'world', anchor: '#ri-story-so-far', last: 'Story so far last written' },
    catchUp: { short: 'Catch-up', name: 'Catch-up', page: 'world', anchor: '', last: 'Last caught up' },
    rebuild: { short: 'Rebuild', name: 'Memory book rebuild', page: 'world', anchor: '', last: 'Memory book last rebuilt' },
    tidy: { short: 'Tidy', name: 'Tidy', page: 'memory', anchor: '#ri-memory-upkeep-switch', last: 'Last tidied' },
    carryOver: { short: 'Carry-over', name: 'Continue in a new chat', page: 'world', anchor: '', last: 'Last carry-over written' },
    behaviorDrafts: { short: 'Drafts', name: 'Instruction book drafts', page: 'books-memory', anchor: '', last: 'Last drafts written' },
    backdrop: { short: 'Backdrop', name: 'Backdrop', page: 'state', anchor: '#ri-scene-card', last: 'Backdrop last drawn' },
    sheet: { short: 'Sheet', name: 'Character sheet', page: 'person', anchor: '', last: 'Character sheet last drawn' },
    // Her ask of 5 December: a picture on its way shows on the Picture pin itself, so it stays off the bar's chip and keeps
    // its line in the job list.
    picture: { short: 'Picture', name: 'Scene picture', page: '', anchor: '', last: 'Picture last drawn', onPin: true },
});
const FAMILY = { catchUpNow: 'catchUp' };
/** The job the bar shows for a queue or chain job id, or '' for a job it leaves out (capture, judgment calls and the like). */
export const watchedJob = job => (WATCHED[FAMILY[job] || job] ? FAMILY[job] || job : '');

/** No indicator for a job under a second (mobile UX standard, loading lifecycle). */
export const SHOW_AFTER_MS = 1000;
/** The done mark clears by itself after a minute; the list keeps the finished job. */
export const DONE_MS = 60 * 1000;
const RECENT_MAX = 12;
const CHATS_MAX = 60;

const state = { running: new Map(), recent: [], notice: null, seq: 0, clock: () => Date.now(), timers: true };
const listeners = new Set();

/** Hear every change of the activity. Returns a function that stops listening. */
export function onJobActivity(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}
function changed() {
    for (const fn of [...listeners]) { try { fn(); } catch { /* a listener must not stop the jobs */ } }
}
const later = (fn, ms) => { if (!state.timers) return; const timer = setTimeout(fn, ms); timer.unref?.(); };

const currentChat = () => { try { return String(globalThis.SillyTavern?.getContext?.()?.getCurrentChatId?.() || ''); } catch { return ''; } };
export const routeName = route => ROUTES[route]?.label || (route ? String(route) : '');

// ---- Last successful run per job, per chat ----

function runs() {
    const st = settings();
    if (!st.jobRuns || typeof st.jobRuns !== 'object' || Array.isArray(st.jobRuns)) st.jobRuns = {};
    return st.jobRuns;
}

function rememberRun(job, chatId, entry) {
    const all = runs();
    const key = chatId || '_';
    all[key] = { ...(all[key] || {}), [job]: entry, at: entry.at };
    // The chats played longest ago go first once more than CHATS_MAX are kept.
    const keys = Object.keys(all);
    if (keys.length > CHATS_MAX) keys.sort((a, b) => (all[a].at || 0) - (all[b].at || 0)).slice(0, keys.length - CHATS_MAX).forEach(k => delete all[k]);
    saveSettings();
}

/** The last successful run of a job in a chat: { at, text, route } or null. */
export function lastRun(job, chatId = currentChat()) {
    const entry = runs()[chatId || '_']?.[job];
    return entry && typeof entry === 'object' && entry.at ? { ...entry } : null;
}

/** "14:02 today", "yesterday 22:10" or "Nov 25, 14:02". */
export function whenText(at, now = Date.now()) {
    const date = new Date(at);
    const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    const day = d => new Date(d).toDateString();
    if (day(at) === day(now)) return `${time} today`;
    if (day(at) === day(now - 24 * 60 * 60 * 1000)) return `yesterday ${time}`;
    return `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`;
}

/** The line a result page shows, for example "Last chapter filed yesterday 22:10, The Docks at Night". Empty with no run. */
export function lastRunLine(job, { chatId = currentChat(), now = Date.now(), run = lastRun(job, chatId) } = {}) {
    if (!run || !WATCHED[job]) return '';
    const detail = String(run.text || '').split(': ').slice(1).join(': ').replace(/\.$/, '');
    return `${WATCHED[job].last} ${whenText(run.at, now)}${detail ? `, ${detail}` : ''}.`;
}

// ---- What a finished job says ----

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** The note a finished job leaves, for example "Chapter filed: The Docks at Night" or "Tidied: 3 merged, 1 flagged". */
export function doneText(job, detail = {}) {
    if (job === 'chapter') return detail.title ? `Chapter filed: ${detail.title}` : 'Chapter filed';
    if (job === 'storySoFar') return 'Story so far written: the condensed account is current';
    if (job === 'tidy') {
        const c = detail.counts || {};
        const parts = [c.merge && `${c.merge} merged`, c.supersede && `${c.supersede} replaced`, c.flag && `${c.flag} flagged`].filter(Boolean);
        return parts.length ? `Tidied: ${parts.join(', ')}` : 'Tidied: nothing needed a change';
    }
    if (job === 'catchUp' || job === 'rebuild') {
        const verb = job === 'rebuild' ? 'Memory book rebuilt' : 'Caught up';
        if (detail.text) return detail.text;
        return Number.isFinite(detail.filed) ? `${verb}: ${plural(detail.filed, 'exchange', 'exchanges')} read, ${plural(detail.records || 0, 'record', 'records')} filed` : verb;
    }
    if (job === 'carryOver') return 'Carry-over written: the new chat is ready';
    if (job === 'behaviorDrafts') return detail.count ? `Drafts ready: ${plural(detail.count, 'entry', 'entries')} to review` : 'Drafts ready to review';
    return `${WATCHED[job]?.name || job} finished`;
}

// ---- Running and finished jobs ----

/**
 * A watched job started. Returns its id, or '' for a job the bar leaves out. A queued job that runs again under the same
 * key, and every part of one catch-up, keep the one entry.
 */
export function jobStarted({ job, chatId = currentChat(), key = '', retry = null } = {}) {
    const id = watchedJob(job);
    if (!id) return '';
    const same = [...state.running.values()].find(entry => entry.chatId === chatId && (entry.job === id && (entry.key === key || id === 'catchUp' || id === 'rebuild')));
    if (same) { if (key) same.key = key; return same.id; }
    const entry = { id: `job${++state.seq}`, job: id, chatId, key, retry, startedAt: state.clock(), route: '', detail: {} };
    state.running.set(entry.id, entry);
    // The indicator appears only once the job has run for a second, so a job with nothing to do never flashes.
    later(changed, SHOW_AFTER_MS + 20);
    changed();
    return entry.id;
}

/**
 * A watched job ended. ok with text, or a failure with its reason; quiet drops it from the running list without a note
 * (a job that found nothing to do, or one that waits for its chat).
 */
export function jobFinished(id, { ok = true, text = '', reason = '', route = '', retry = null, quiet = false } = {}) {
    const entry = state.running.get(id);
    if (!entry) return null;
    state.running.delete(id);
    if (quiet) { changed(); return null; }
    const at = state.clock();
    const done = { id, job: entry.job, chatId: entry.chatId, ok, at, startedAt: entry.startedAt, route: route || entry.route,
        text: ok ? text || doneText(entry.job, entry.detail) : `${WATCHED[entry.job].name} failed: ${reason || 'no route answered'}`,
        reason: ok ? '' : reason, retry: ok ? null : retry || entry.retry || null };
    state.recent = [done, ...state.recent.filter(item => item.id !== id)].slice(0, RECENT_MAX);
    if (ok) rememberRun(entry.job, entry.chatId, { at, text: done.text, route: done.route });
    // Invisible keeps the finished note off the bar; the list and the last run still have it.
    if (noticeLevel() !== 'invisible' && !WATCHED[entry.job].onPin) {
        state.notice = done;
        if (ok) later(() => { if (state.notice === done) { state.notice = null; changed(); } }, DONE_MS);
    }
    changed();
    return done;
}

/**
 * Run a tapped job and show it in the bar while it runs. text(value) words the finished note; retry() runs it again from
 * the failed note. Returns what fn returns and rethrows its error, so the page that started it reports as before.
 */
export async function trackJob(job, fn, { chatId = currentChat(), text = null, retry = null } = {}) {
    const id = jobStarted({ job, chatId, retry });
    try {
        const value = await fn();
        let words = '';
        try { words = text?.(value) || ''; } catch { /* the default words stand */ }
        jobFinished(id, { ok: true, text: words });
        return value;
    } catch (error) {
        jobFinished(id, { ok: false, reason: String(error?.message || error).slice(0, 200), retry });
        throw error;
    }
}

/** A shown job waits on something outside the queue (IG9: the image desk); the words show in the bar until it runs. */
export function setJobWaiting(id, text = '') {
    const entry = state.running.get(id);
    if (!entry) return;
    entry.ownWait = !!text;
    if ((entry.waiting || '') === text) return;
    entry.waiting = text;
    changed();
}

/** A chain finished: it names the route that answered a job already shown. It never adds a job of its own. */
export function chainFinished(result) {
    if (!result?.ok || !result.route) return;
    const family = watchedJob(result.job);
    const owner = [...state.running.values()].find(entry => entry.job === family) || [...state.running.values()].find(entry => entry.job === 'catchUp' || entry.job === 'rebuild');
    if (owner) owner.route = result.route;
}

const catchUpPlan = () => {
    try { return globalThis.SillyTavern.getContext().chatMetadata?.ri_memory?.catchup || null; } catch { return null; }
};

/** Read one event of the shared queue. */
export async function queueEvent(event, { queue = desktopQueue(), plan = catchUpPlan, describe = null } = {}) {
    const family = watchedJob(event?.kind);
    if (!family) return;
    const isCatchUp = family === 'catchUp';
    // B70: a catch-up shows from the moment its part is queued, so a part that waits behind other jobs still has its chip.
    if (isCatchUp && (event.type === 'add' || event.type === 'replace') && plan()?.state === 'running') {
        const running = [...state.running.values()].find(entry => entry.chatId === event.chatId && (entry.job === 'catchUp' || entry.job === 'rebuild'));
        if (running) { running.key = event.key; return; }
        jobStarted({ job: plan()?.kind === 'rebuild' ? 'rebuild' : family, chatId: event.chatId, key: event.key });
        return;
    }
    if (event.type === 'start') {
        const job = isCatchUp && plan()?.kind === 'rebuild' ? 'rebuild' : family;
        const running = [...state.running.values()].find(entry => entry.chatId === event.chatId && (entry.job === 'catchUp' || entry.job === 'rebuild'));
        if (isCatchUp && running) { running.key = event.key; return; }
        jobStarted({ job, chatId: event.chatId, key: event.key });
        return;
    }
    const entry = [...state.running.values()].find(item => item.key === event.key)
        || (isCatchUp ? [...state.running.values()].find(item => item.chatId === event.chatId && (item.job === 'catchUp' || item.job === 'rebuild')) : null);
    if (!entry) return;
    if (event.type === 'done' || event.type === 'already-saved') {
        if (event.route) entry.route = event.route;
        const detail = event.detail || {};
        if (isCatchUp) {
            entry.detail.filed = (entry.detail.filed || 0) + (detail.filed || 0);
            entry.detail.records = (entry.detail.records || 0) + (detail.records || 0);
            // One catch-up runs as several queued parts; it is done when no part waits and its plan says so.
            const more = queue.jobs().some(job => job.kind === event.kind && job.chatId === event.chatId);
            const saved = plan();
            if (more || saved?.state === 'running') return;
            if (saved?.state === 'done') {
                let words = '';
                try { words = (describe || (await import('./memory/catchup.js')).describe)(saved).text || ''; } catch { /* counted words stand */ }
                jobFinished(entry.id, { ok: true, text: entry.job === 'rebuild' && words ? words.replace(/^Rebuilt/, 'Memory book rebuilt') : words });
            } else if (saved?.state === 'paused') jobFinished(entry.id, { ok: false, reason: saved.note || 'the route did not answer' });
            else jobFinished(entry.id, { quiet: true });
            return;
        }
        // A job that sent no request found nothing to do; it leaves no note.
        if (event.type === 'already-saved' || !event.route) { jobFinished(entry.id, { quiet: true }); return; }
        entry.detail = { ...entry.detail, ...detail };
        jobFinished(entry.id, { ok: true });
        return;
    }
    if (event.type === 'fail') {
        if (event.waiting) { jobFinished(entry.id, { quiet: true }); return; }
        const key = event.key;
        jobFinished(entry.id, { ok: false, reason: event.reason || 'no route answered', retry: () => queue.retry?.(key) });
        return;
    }
    if (event.type === 'stale' || event.type === 'drop-late') jobFinished(entry.id, { quiet: true });
}

/** What the bar draws: the running jobs a second or more old, the finished jobs, and the one note waiting. */
export function activityView(now = state.clock()) {
    const running = [...state.running.values()].filter(entry => now - entry.startedAt >= SHOW_AFTER_MS && !WATCHED[entry.job].onPin)
        .sort((a, b) => b.startedAt - a.startedAt).map(entry => ({ ...entry, name: WATCHED[entry.job].name, short: WATCHED[entry.job].short }));
    const recent = state.recent.map(entry => ({ ...entry, name: WATCHED[entry.job].name, short: WATCHED[entry.job].short }));
    const notice = state.notice ? { ...state.notice, name: WATCHED[state.notice.job].name, short: WATCHED[state.notice.job].short } : null;
    return { running, recent, notice };
}

/** She read the note (or tapped Dismiss): it clears from the bar. The list keeps the job. */
export function clearNotice() {
    if (!state.notice) return;
    state.notice = null;
    changed();
}

/** Open the page that holds a job's result. */
export async function openResult(job) {
    const def = WATCHED[job];
    if (!def) return;
    const { app } = await import('./ui/panel.js');
    if (await app.openPage(def.page, { focusPage: true })) await app.setExpanded(true);
    if (def.anchor) setTimeout(() => globalThis.document?.querySelector(def.anchor)?.scrollIntoView?.({ block: 'start' }), 120);
}

/** Test hooks: forget the activity, set the clock, switch timers off. */
export function resetJobActivity({ clock = () => Date.now(), timers = true } = {}) {
    state.running.clear();
    state.recent = [];
    state.notice = null;
    state.clock = clock;
    state.timers = timers;
}

// ---- The bar ----

let setActivity = null;
async function syncBar() {
    if (typeof globalThis.document?.querySelector !== 'function') return;
    try {
        setActivity ||= (await import('./ui/composer-bar.js')).setBarActivity;
        const view = activityView();
        const level = noticeLevel();
        setActivity(view.running.length || view.notice ? { ...view, level, routeName,
            onOpen: job => openResult(job), onSeen: () => clearNotice(), onRetry: item => { clearNotice(); item.retry?.(); } } : null);
    } catch (error) { console.warn('Roleplay Instructions could not show background job activity in the bar.', error); }
}

/**
 * B67: a shown job that waits for its connection says so, with its place in line ("Waiting for the model server at
 * 100.97.15.107:11434, 2nd in line"); the words clear once it is sent. Returns true when a shown job changed.
 */
export function connectionWaits(queues) {
    const waits = Object.values(queues || {}).flatMap(line => line.waiting.map(w => ({ ...w, name: line.name })));
    let moved = false;
    for (const entry of state.running.values()) {
        // A job that waits on the image desk (setJobWaiting) keeps its own words; the connection queues do not hold it.
        if (entry.ownWait) continue;
        const mine = waits.find(w => watchedJob(w.job) === entry.job && (!w.chatId || w.chatId === entry.chatId))
            || (entry.job === 'rebuild' ? waits.find(w => watchedJob(w.job) === 'catchUp') : null);
        const text = mine ? `Waiting for ${mine.name}, ${ordinal(mine.place)} in line` : '';
        if ((entry.waiting || '') !== text) { entry.waiting = text; moved = true; }
    }
    return moved;
}

let started = false;
/** Listen to the queue and the chains, and keep the bar current. Called once when the extension loads. */
export function startJobActivity() {
    if (started) return;
    started = true;
    onQueueEvent(event => { queueEvent(event).catch(() => {}); });
    onChainResult(result => chainFinished(result));
    onConnectionQueue(queues => { if (connectionWaits(queues)) changed(); });
    onJobActivity(() => { syncBar(); });
}
