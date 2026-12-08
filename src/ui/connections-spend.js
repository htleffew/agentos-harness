// Setup, Connections: the Spend and Background jobs sections (DESIGN.md 9, B19), carrying out the 23 November rulings
// (DECISIONS.md): paid calls pause at a monthly ceiling of US$5 with a warning at US$4 (every paid call counts, B59), free and local routes
// come first, a route that stops answering shows one dismissible note per outage and a "back" note when it returns, and
// routes are checked only when a job needs them. The meter is src/spend.js (MB1) and the route chains are src/routing.js;
// this file reads both, keeps a small ledger of calls per route, and draws the sections and the notes.
import { h, button, howItWorks } from './dom.js';
import { registerPage } from './page-registry.js';
import { settings, saveSettings } from '../store.js';
import { FORM_TEXT, confirmBox, profileDetails, toast, wholeSentences } from '../st.js';
import { JOBS, ROUTES, chainFor, isUsageLimit, mainCostClass, onChainResult, profileCostClass, resolveRoute, routeDownUntil, routeHealth, untilText } from '../routing.js';
import { DEFAULT_CEILING, DEFAULT_WARNING, monthOf, onSpend, setSpendLimits, spendState } from '../spend.js';
import { PHONE_MODEL, deletePhoneModel, onPhoneModel, phoneModelStatus, tapDownloadPhoneModel } from '../memory/phone-model.js';
import { hasJevKey, setJevKey } from '../memory/decide.js';
import { connectionKey, connectionName } from '../connection-queue.js';
import { entryLabel, jobsSection, testRoute } from './background-jobs.js';
import { desktopQueue } from '../memory/queue.js';
import { clearRequestStats, dailyStats, dayOf, onRequestStats, weeklyJobStats } from '../request-stats.js';
import { EXECUTION_OPERATIONS } from '../execution.js';
import { NOTICE_LEVELS, noticeLevel, startJobActivity, whenText } from '../job-activity.js';
import { lastAnswers, onRouteLog, passedOver, routeAttempts, startRouteLog } from '../route-log.js';

export const SPEND_PAGE = 'spend';
export const JOBS_PAGE = 'background-jobs';
export const GUIDE_URL = 'https://github.com/htleffew/agentos-harness/blob/roleplay-instructions-v10/DESKTOP_GUIDE.md';
export const PAUSED_TEXT = 'Paused, monthly ceiling reached';

const usd = (value, digits = 2) => `US$${Number(value || 0).toFixed(digits)}`;
const count = value => Number(value || 0).toLocaleString('en-US');

// How each route is named in rows and notes. kind groups the rows of the Spend section; chip is the bar chip's word (B66:
// "Local" for the desktop and the on-phone model, whose colour carries the state).
const NAMES = {
    desktop: { name: 'Desktop', phrase: 'the desktop', word: 'desktop', kind: 'Local', chip: 'Local' },
    phone: { name: 'On-phone model', phrase: 'the on-phone model', word: 'on-phone model', kind: 'Local', chip: 'Local' },
    nanogpt: { name: 'NanoGPT plan', phrase: 'NanoGPT', word: 'NanoGPT', kind: 'Plan', chip: 'NanoGPT' },
    openrouterFree: { name: 'OpenRouter free model', phrase: 'an OpenRouter free model', word: 'OpenRouter free model', kind: 'Free tier', chip: 'Free tier' },
    googleFree: { name: 'Google AI Studio free tier', phrase: 'the Google AI Studio free tier', word: 'Google AI Studio free tier', kind: 'Free tier', chip: 'Free tier' },
    openrouter: { name: 'OpenRouter', phrase: 'OpenRouter', word: 'OpenRouter', kind: 'Paid', chip: 'OpenRouter' },
    main: { name: 'Main API', phrase: 'the Main API', word: 'Main API', kind: 'Main connection', chip: 'Main API' },
};
// B66: a step on a saved profile (a Fixed model function, or a profile added to a chain) is kept under "profile:<id>",
// so two profiles in one chain are two routes, each named and billed by the profile itself (B64 found the notes called
// every profile "Connection Profile" and paid).
const PROFILE = 'profile:';
/** The key a chain step is kept under in the ledger and the notes. */
export const routeKeyOf = (route, profileId = '') => (profileId ? `${PROFILE}${profileId}` : String(route || ''));
const profileOf = key => {
    if (!String(key).startsWith(PROFILE)) return null;
    try { return profileDetails().find(p => p.id === String(key).slice(PROFILE.length)) || { id: String(key).slice(PROFILE.length), name: '', api: '', url: '' }; } catch { return null; }
};
// B88 (B64): a saved profile bills as local when its address stays on this device, the home network or the tailnet,
// or its source is a local model server. profileCostClass in routing.js is the one place that reads it, and the
// reserve, record and ceiling skip use the same function, so the Spend row and the meter never disagree.
// The saved profiles a ledger key stands for. A `profile:<id>` key names one. A bare 'override' (the Fixed connection
// path records its money under 'override' with no id) names the saved profiles it could be; when they all bill alike
// that class holds, and a local-only set keeps a local call out of the Paid column.
const savedProfilesFor = key => {
    const profile = profileOf(key);
    if (profile) return [profile];
    return key === 'override' || key === 'profile' ? profileDetails() : [];
};
const classOfSaved = saved => {
    const classes = [...new Set(saved.map(profileCostClass))];
    return classes.length === 1 ? classes[0] : 'paid';
};
const nameOf = route => {
    const profile = profileOf(route);
    if (profile) return profile.name ? `Saved profile: ${profile.name}` : 'Saved profile';
    if (route === 'override' || route === 'profile') {
        const saved = profileDetails();
        return saved.length === 1 ? `Saved profile: ${saved[0].name}` : 'Saved profile';
    }
    return NAMES[route]?.name || ROUTES[route]?.label || String(route);
};
const phraseOf = route => NAMES[route]?.phrase || nameOf(route);
// The word after "Local:" on a local route's note: "desktop", or a local saved profile's own name.
const wordOf = route => NAMES[route]?.word || profileOf(route)?.name || nameOf(route);

/** A route's name in the log and the reply marker; a saved profile goes by its own name. */
export const routeName = (route, profileId = '') => nameOf(routeKeyOf(route, profileId));

/** The route's short name on the reply marker: Local, NanoGPT, Free tier, OpenRouter, Main API, or a profile's name. */
export const routeShort = (route, profileId = '') => chipOf(routeKeyOf(route, profileId));
const isLocal = route => (profileOf(route) ? costClassOf(route) === 'local' : ROUTES[route]?.cost === 'local');

/** How a route bills a background job: local, plan, free, paid. The Main API follows the chat model's provider. */
export function costClassOf(route) {
    const profile = profileOf(route);
    if (profile) return profileCostClass(profile);
    const cost = ROUTES[route]?.cost || 'paid';
    return cost === 'main' ? mainCostClass() : cost;
}

// ---- The ledger: calls and health per route, and the notes in the bar ----

function view(now = Date.now()) {
    const st = settings();
    const v = st.spendView && typeof st.spendView === 'object' ? st.spendView : (st.spendView = {});
    v.calls ||= {};
    v.health ||= {};
    v.outages ||= {};
    v.notes = Array.isArray(v.notes) ? v.notes : [];
    v.lastRoute ||= '';
    const month = monthOf(now);
    if (v.month !== month) {
        v.month = month;
        v.calls = {};
        // The warning and the ceiling notes belong to their month.
        v.notes = v.notes.filter(note => note.kind !== 'warning' && note.kind !== 'ceiling');
    }
    return v;
}

const listeners = new Set();
const changed = () => { for (const fn of [...listeners]) { try { fn(); } catch { /* a listener must not stop the ledger */ } } };

/** Hear every change to the ledger or the notes. Returns a function that stops listening. */
export function onSpendView(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

const outage = (v, route) => v.outages[route] ||= { down: false, since: 0, shown: false, n: 0 };
const healthOf = (v, route) => v.health[route] ||= { ok: 0, fail: 0, reason: '' };

// An attempt that never reached an answer: the route is down. Attempts skipped for a reason that says nothing about the
// route leave its state alone. B66: a route that answered badly (an error, a refusal, an answer that could not be used)
// and was passed over is in an outage too, so a cloud route's failure also reaches the bar once. The tests live in
// route-log.js, which the reply marker reads too.

// ---- B66 part 2: her fallback visibility setting ----

export const NOTICE_WORDS = Object.freeze({
    invisible: { label: 'Invisible', help: 'Fallbacks show only here, in the route log below and on Background jobs.' },
    marker: { label: 'Small marker', help: 'A small route mark on the reply whose jobs fell back, and one short note in the bar per outage.' },
    full: { label: 'Fully visible', help: 'The mark and the bar note, plus one pop-up per outage naming the route that failed, why, and the route that answered.' },
});

/** Set her fallback visibility: 'invisible', 'marker' or 'full'. */
export function setNoticeLevel(level) {
    if (!NOTICE_LEVELS.includes(level)) throw new Error('Unknown fallback visibility.');
    settings().fallbackNotices = level;
    saveSettings();
    changed();
    for (const fn of [...levelListeners]) { try { fn(level); } catch { /* a listener must not stop the setting */ } }
}
const levelListeners = new Set();
/** Hear a change of the visibility setting. Returns a function that stops listening. */
export function onNoticeLevel(fn) {
    levelListeners.add(fn);
    return () => levelListeners.delete(fn);
}

// What happened to a route, in plain words for the note.
const FAILURE_WORDS = { down: 'did not answer', skipped: 'did not answer', late: 'did not answer in time', timeout: 'did not answer in time', 'rate-limit': 'was busy',
    refusal: 'refused the request', invalid: 'sent an answer that could not be used', error: 'returned an error', failed: 'returned an error' };
/**
 * B71: what happened to a route, by failure kind: "hit its usage limit" for a 429 whose text names a quota, "was busy" for
 * any other rate limit, "did not answer" only for a timeout or a network failure. A route skipped while it rests after a
 * failure reads by the failure that set it aside (cause: { outcome, reason } from routing.js).
 */
export function failureWords(outcome, reason = '', cause = null) {
    if (outcome === 'skipped' && cause?.outcome) return failureWords(cause.outcome, cause.reason);
    // B72: the chain's own test (routing.js isUsageLimit), so the note and the chain read a 429 the same way.
    if (outcome === 'rate-limit') return isUsageLimit(reason) ? 'hit its usage limit' : 'was busy';
    return FAILURE_WORDS[outcome] || 'did not answer';
}

const addNote = (v, note, now) => {
    v.notes = [{ at: now, ...note }, ...v.notes.filter(item => item.id !== note.id)].slice(0, 12);
};

/** 14:02, the time a note names. */
export const clockText = time => new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
const chipOf = route => {
    const profile = profileOf(route);
    if (profile) return !profile.name ? 'Profile' : profile.name.length > 16 ? `${profile.name.slice(0, 15)}…` : profile.name;
    return NAMES[route]?.chip || nameOf(route);
};

/**
 * The words of a fallback note, which are also its accessible name and its popover: "Local: desktop down since 14:02, jobs
 * on NanoGPT", or for a cloud route "NanoGPT: returned an error at 14:02, jobs on an OpenRouter free model". A paid target
 * says so.
 */
export function fallbackText(route, target, { since = Date.now(), outcome = 'down', reason = '', cause = null } = {}) {
    const paid = costClassOf(target) === 'paid';
    const tail = `, jobs on ${phraseOf(target)}` + (paid ? ` (paid, within your ${usd(spendState().ceiling)} monthly ceiling)` : '');
    if (isLocal(route)) return `Local: ${wordOf(route)} down since ${clockText(since)}${tail}`;
    const chip = chipOf(route);
    const word = NAMES[route]?.word || nameOf(route);
    const who = word === chip ? '' : `${word} `;
    return `${chip}: ${who}${failureWords(outcome, reason, cause)} at ${clockText(since)}${tail}`;
}

/** The words of a back note: "Local: desktop up since 14:20, jobs on the desktop again". */
export const backText = (route, since = Date.now()) => `Local: ${wordOf(route)} up since ${clockText(since)}, jobs on ${phraseOf(route)} again`;

/**
 * Take in one finished background job, as routing.js and memory/decide.js report it: the calls per route, each route's
 * last answer and last failure, and the outage notes. A fallback note shows once per outage of any route that was passed
 * over while a later route answered; when that route answers again its note clears, and a local route shows one "back"
 * note. Nothing here sends a request.
 */
export function recordChainResult(result, now = Date.now()) {
    if (!result || result.background === false) return;
    const v = view(now);
    const attempts = Array.isArray(result.attempts) ? result.attempts : [];
    const failed = new Map();
    const reasons = new Map();
    const causes = new Map();
    const toasts = [];
    // B64: why a local route failed, as far as RI can tell (Tailscale off on the phone, the desktop asleep, its server down).
    const diagnosis = {};
    for (const attempt of attempts) {
        if (!attempt.route) continue;
        const key = routeKeyOf(attempt.route, attempt.profileId);
        if (passedOver(attempt)) {
            const health = healthOf(v, key);
            health.fail = now;
            health.reason = String(attempt.reason || attempt.outcome).slice(0, 160);
            if (attempt.diagnosis) diagnosis[key] = String(attempt.diagnosis);
            const state = outage(v, key);
            if (!state.down) Object.assign(state, { down: true, since: now, shown: false, n: (state.n || 0) + 1 });
            if (!failed.has(key)) { failed.set(key, attempt.outcome); reasons.set(key, String(attempt.reason || '').slice(0, 600)); if (attempt.cause) causes.set(key, attempt.cause); }
        } else if (attempt.outcome === 'completed') {
            healthOf(v, key).ok = now;
            comeBack(v, key, now);
        }
    }
    const answered = routeKeyOf(result.route, result.profileId);
    if (result.ok && result.route) {
        v.calls[answered] = (v.calls[answered] || 0) + 1;
        v.lastRoute = answered;
        for (const [route, outcome] of failed) {
            if (route === answered) continue;
            const state = outage(v, route);
            if (state.shown) continue;
            state.shown = true;
            // The back note of an earlier outage gives way to the new fallback note for the same route.
            v.notes = v.notes.filter(note => !(note.route === route && note.kind === 'back'));
            addNote(v, { id: `fallback:${route}:${state.n}`, kind: 'fallback', route, target: answered, outcome, since: state.since, paid: costClassOf(answered) === 'paid',
                text: fallbackText(route, answered, { since: state.since, outcome, reason: reasons.get(route), cause: causes.get(route) }),
                ...(diagnosis[route] ? { detail: diagnosis[route] } : {}) }, now);
            if (noticeLevel() === 'full') toasts.push({ route, outcome, reason: reasons.get(route), cause: causes.get(route), detail: diagnosis[route] });
        }
    }
    saveSettings();
    changed();
    // Fully visible: one pop-up for the routes this job found newly down, never one per request.
    if (toasts.length) toast('warning', outageToast(toasts, answered, now));
}

/**
 * The pop-up of an outage at Fully visible, naming every route that newly failed on one job, why, and the route that
 * answered: "At 14:02, NanoGPT plan returned an error: 400 Bad Request. Jobs went to the Main API."
 */
export function outageToast(failed, target = '', now = Date.now()) {
    const parts = failed.map(({ route, outcome, reason = '', cause = null, detail = '' }) => {
        const why = String(detail || reason || '').replace(/\.$/, '');
        return `${nameOf(route)} ${failureWords(outcome, reason, cause)}${why ? `: ${why}` : ''}`;
    });
    return `At ${clockText(now)}, ${parts.join('; ')}. Jobs went to ${phraseOf(target)}.`;
}

function comeBack(v, route, now) {
    const state = outage(v, route);
    if (!state.down) return;
    const showed = state.shown;
    Object.assign(state, { down: false, shown: false });
    v.notes = v.notes.filter(note => !(note.route === route && note.kind === 'fallback'));
    // A cloud route's note just clears; a local route says once that it is back.
    if (!showed || !isLocal(route)) return;
    addNote(v, { id: `back:${route}:${state.n}`, kind: 'back', route, since: now, text: backText(route, now) }, now);
}

/** The notes waiting for her, newest first. Each stays until she dismisses it. */
export function activeNotes(now = Date.now()) {
    return view(now).notes.map(note => ({ ...note }));
}

export function dismissNote(id, now = Date.now()) {
    const v = view(now);
    const before = v.notes.length;
    v.notes = v.notes.filter(note => note.id !== id);
    if (v.notes.length === before) return false;
    saveSettings();
    changed();
    return true;
}

// The warning and the ceiling reach her once each month, in the bar and on the Spend section.
function spendEvent(event, now = Date.now()) {
    const v = view(now);
    const state = event.state;
    const month = state.month;
    if (event.type === 'warning' && v.warnedMonth !== month) {
        v.warnedMonth = month;
        addNote(v, { id: `warning:${month}`, kind: 'warning', text: `${usd(state.total)} of ${usd(state.ceiling)} used this month; paid calls pause at the ceiling` }, now);
    } else if (event.type === 'ceiling' && v.ceilingMonth !== month) {
        v.ceilingMonth = month;
        addNote(v, { id: `ceiling:${month}`, kind: 'ceiling', text: `${usd(state.ceiling)} monthly ceiling reached; paid calls are paused, free and local routes carry on` }, now);
    } else return;
    saveSettings();
    changed();
}

/** Test hook: forget the ledger. */
export function resetSpendView() {
    delete settings().spendView;
}

// ---- What the Spend section shows ----

const COST_KIND = { local: 'Local', plan: 'Plan', free: 'Free tier', paid: 'Paid' };
const lastWithin = (a, b) => Math.max(Number(a) || 0, Number(b) || 0);

/** One line per route: calls and cost this month, and the route's health. Paid routes read the meter in spend.js. */
export function spendRows(now = Date.now()) {
    const v = view(now);
    const state = spendState(now);
    const probes = routeHealth(now);
    // B66: each saved profile a job used is its own row, named and billed by the profile.
    const profiles = [...new Set([...Object.keys(v.calls), ...Object.keys(v.health)].filter(id => id.startsWith(PROFILE)))];
    const ids = [...Object.keys(NAMES), ...Object.keys(state.routes).filter(id => !NAMES[id]), ...profiles];
    return ids.map(id => {
        const meter = state.routes[id];
        const probeKey = id.startsWith(PROFILE) ? `override:${id.slice(PROFILE.length)}` : id;
        const probe = Object.entries(probes).filter(([key]) => key === probeKey || (!id.startsWith(PROFILE) && key.startsWith(`${id}:`))).map(([, value]) => value);
        const health = v.health[id] || { ok: 0, fail: 0, reason: '' };
        const lastOk = lastWithin(health.ok, Math.max(0, ...probe.map(item => item.lastOk || 0)));
        // B88 (B64): a saved profile's row is named and billed by the profile itself, so a local profile (a Custom
        // address, Ollama or another server on this device, the home network or the tailnet) reads Local, never
        // "Connection Profile", Paid. A bare override key resolves to the saved profiles it could be.
        const saved = savedProfilesFor(id);
        const kind = NAMES[id]?.kind || (saved.length ? COST_KIND[classOfSaved(saved)] : '') || (id.startsWith(PROFILE) ? COST_KIND[costClassOf(id)] : '') || 'Paid';
        return {
            id, name: saved.length === 1 && saved[0].name ? `Saved profile: ${saved[0].name}` : nameOf(id), kind,
            calls: meter ? meter.calls : (v.calls[id] || 0), usd: meter ? meter.usd : 0,
            lastAnswered: lastOk, lastFailure: health.fail, failureReason: health.reason,
            // B70: the same time the Background jobs badge shows, read from one place.
            downUntil: routeDownUntil(probeKey, now), inUse: v.lastRoute === id,
        };
    });
}

/** The line at the top of the Spend section, for example "US$1.12 of US$5.00 used, US$3.88 left, 3,214 calls". */
export function summaryLine(now = Date.now()) {
    const state = spendState(now);
    const calls = spendRows(now).reduce((sum, row) => sum + row.calls, 0);
    const left = Math.max(0, state.ceiling - state.total);
    return `${usd(state.total)} of ${usd(state.ceiling)} used, ${usd(left)} left, ${count(calls)} ${calls === 1 ? 'call' : 'calls'}`;
}

/** Queued jobs that wait on the ceiling, each with the words the job shows. */
export function pausedJobs(jobs = desktopQueue().jobs()) {
    return jobs.filter(job => /^Paused, monthly ceiling reached/.test(String(job.why || '')))
        .map(job => ({ key: job.key, label: JOBS[job.kind]?.label || job.kind, text: PAUSED_TEXT }));
}

// ---- Test the connections the Writer and router jobs use ----

const TIER_WORDS = Object.freeze({ writer: 'Writer', quick: 'Quick', cleanup: 'Cleanup' });

/**
 * The distinct connections the chapter-writing and background-router jobs use on this device, one row each, with the
 * chain step to test on it. A connection two jobs share appears once.
 */
export function connectionRows() {
    const rows = new Map();
    for (const jobId of Object.keys(JOBS)) {
        for (const entry of chainFor(jobId)) {
            let target = null;
            try { target = resolveRoute(entry); } catch { /* a route this device does not have */ }
            const key = connectionKey(entry, target) || `${entry.route}:${entry.model || ''}`;
            if (rows.has(key)) continue;
            rows.set(key, { key, entry, name: entryLabel(entry), connection: connectionName(key), tier: TIER_WORDS[JOBS[jobId]?.tier] || '' });
        }
    }
    return [...rows.values()];
}

/**
 * One Test connection per written-connection row. The test sends the same one-token request Background jobs sends (a
 * status look on the desktop), keeps its pass or fail and its latency on the row, and survives the page redrawing.
 */
function connectionTests(results, redraw) {
    const rows = connectionRows();
    if (!rows.length) return [];
    const views = rows.map(item => {
        const result = results.get(item.key);
        const status = h('p', { class: 'ri-help ri-conn-test-status', role: 'status', 'data-ok': result && !result.busy ? String(!!result.ok) : '' },
            result?.busy ? 'Sending a one-token request.' : result ? `${result.ok ? 'Passed' : 'Failed'}: ${result.text}` : '');
        const run = button(result?.busy ? 'Testing' : 'Test connection', async () => {
            if (results.get(item.key)?.busy) return;
            results.set(item.key, { busy: true });
            redraw();
            let out;
            try { out = await testRoute(item.entry); }
            catch (error) { out = { ok: false, text: wholeSentences(String(error?.message || error), 300) }; }
            results.set(item.key, { ok: !!out.ok, text: String(out.text || '') });
            redraw();
        }, { kind: 'ghost', disabled: !!result?.busy });
        return h('li', { class: 'ri-spend-row ri-conn-test', 'data-connection': item.key },
            h('div', { class: 'ri-spend-row-head' }, h('span', { class: 'ri-spend-route' }, item.name), h('span', { class: 'ri-spend-kind' }, item.tier)),
            h('p', { class: 'ri-help' }, item.connection), status, run);
    });
    return [
        h('h4', { class: 'ri-spend-head', id: 'ri-conn-tests-head' }, 'Writer and router connections'),
        hint(['Each connection your chapter writing and your background router use on this device, once. Test sends one short request the way a job would, and shows its answer and how long it took.',
            howItWorks('A desktop or local server is checked with a status look that sends no prompt. A plan, free or paid route sends a one-token request to check its quota; a paid test counts toward your monthly ceiling. Background jobs, Test on that page, and this button send the same request.')]),
        h('ul', { class: 'ri-spend-rows ri-conn-tests', 'aria-labelledby': 'ri-conn-tests-head' }, views),
    ];
}

const ago = (time, now = Date.now()) => {
    const seconds = Math.max(0, Math.round((now - time) / 1000));
    if (seconds < 60) return 'just now';
    if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
    if (seconds < 86400) return `${Math.round(seconds / 3600)} h ago`;
    return `${Math.round(seconds / 86400)} d ago`;
};

// ---- The notes in the bar's status slot ----

// B66, her ruling of 28 November: a route chip carries one short word ("Local" for the desktop and the on-phone model) and
// its colour and icon carry the state. Down is greyed out (muted, no alarm colour), up is green, and a fallback onto a
// paid route or the spend ceiling keeps the warning tone. The words "down" and "up" stay in the accessible name and the
// popover, so the state never rests on colour alone.
export const LABELS = { fallback: note => chipOf(note.route), back: note => chipOf(note.route), warning: () => 'Spend note', ceiling: () => 'Spend paused' };
export const TONES = { fallback: note => (note.paid ? 'problem' : 'down'), back: () => 'up', warning: () => 'problem', ceiling: () => 'problem' };
export const TONE_ICONS = { down: 'fa-circle-minus', up: 'fa-circle-check', problem: 'fa-triangle-exclamation' };
const toneOf = note => TONES[note.kind]?.(note) || 'problem';
// The state in words beside a one-word label, so two notes for the same route keep distinct names.
const STATE_WORDS = { fallback: ' down', back: ' up' };
/** A note's full words: its text, led by its label when the text does not already start with it. */
/** A note as she reads it: the note, then why the route failed when RI can tell (B64). */
export const noteText = note => (note.detail ? `${note.text}. ${note.detail}` : note.text);
const fullText = note => {
    const label = LABELS[note.kind]?.(note) || 'Spend note';
    const text = noteText(note);
    return String(text || '').startsWith(`${label}:`) ? text : `${label}: ${text}`;
};

export async function openSpend() {
    const { app } = await import('./panel.js');
    if (await app.openPage(SPEND_PAGE, { focusPage: true })) await app.setExpanded(true);
}

const ROUTE_NOTES = new Set(['fallback', 'back']);
/** The notes the bar shows at her visibility setting: at Invisible, the spend notes only. */
export const barNotes = (now = Date.now()) => activeNotes(now).filter(note => noticeLevel() !== 'invisible' || !ROUTE_NOTES.has(note.kind));

let barNotice = null;
async function syncBar() {
    if (typeof globalThis.document?.querySelector !== 'function') return;
    try {
        barNotice ||= (await import('./composer-bar.js')).setBarNotice;
        // Invisible keeps route notes off the bar (the Spend page still lists them); the spend warning and ceiling stay.
        const notes = barNotes();
        const note = notes[0];
        const tone = note ? toneOf(note) : '';
        barNotice(note ? { id: note.id, label: LABELS[note.kind]?.(note) || 'Spend note', text: fullText(note), tone, icon: TONE_ICONS[tone], count: notes.length,
            actions: [{ label: 'Open Spend', run: () => openSpend() }], onDismiss: () => dismissNote(note.id) } : null);
    } catch (error) { console.warn('Roleplay Instructions could not show the spend note in the bar.', error); }
}

// ---- The sections ----

const hint = text => h('p', { class: 'ri-help' }, text);

function limitsForm(rerender, status) {
    const state = spendState();
    const input = (label, value, key) => {
        const control = h('input', { type: 'number', class: 'ri-input ri-input-num ri-spend-input', inputMode: 'decimal', min: '0', step: '0.5', value: String(value), 'aria-label': label });
        control.addEventListener('change', () => {
            const next = Number(control.value);
            if (!Number.isFinite(next) || next < 0) { status.textContent = `${label} needs a number of dollars, 0 or more.`; control.value = String(spendState()[key]); return; }
            const patch = { [key]: next };
            const now = spendState();
            // The warning stays at or under the ceiling.
            if (key === 'ceiling' && now.warning > next) patch.warning = next;
            if (key === 'warning' && next > now.ceiling) patch.warning = now.ceiling;
            const after = setSpendLimits(patch);
            status.textContent = key === 'warning' && next > now.ceiling ? `The warning stays at the ceiling, ${usd(after.ceiling)}.` : `${label} is ${usd(after[key])}.`;
            rerender();
        });
        return h('label', { class: 'ri-spend-limit' }, h('span', { class: 'ri-spend-limit-name' }, label), h('span', { class: 'ri-num' }, h('span', { class: 'ri-unit' }, 'US$'), control));
    };
    return h('div', { class: 'ri-spend-limits' }, input('Monthly ceiling', state.ceiling, 'ceiling'), input('Warning at', state.warning, 'warning'),
        button('Restore US$5 and US$4', () => { setSpendLimits({ ceiling: DEFAULT_CEILING, warning: DEFAULT_WARNING }); status.textContent = 'Limits restored.'; rerender(); }, { kind: 'ghost' }));
}

function rowView(row, now) {
    const facts = [];
    if (row.inUse) facts.push(h('span', { class: 'ri-spend-chip ri-spend-inuse' }, 'In use'));
    facts.push(h('span', { class: 'ri-spend-fact' }, row.lastAnswered ? `Last answered ${ago(row.lastAnswered, now)}` : 'No answer yet this session'));
    if (row.lastFailure) facts.push(h('span', { class: 'ri-spend-fact' }, `Last failure ${ago(row.lastFailure, now)}${row.failureReason ? `: ${row.failureReason}` : ''}`));
    if (row.downUntil > now) facts.push(h('span', { class: 'ri-spend-chip ri-spend-down' }, `Skipped until ${untilText(row.downUntil)}`));
    const cost = row.kind === 'Paid' || row.usd ? usd(row.usd, row.usd && row.usd < 0.01 ? 4 : 2) : 'free';
    return h('li', { class: 'ri-spend-row', 'data-route': row.id },
        h('div', { class: 'ri-spend-row-head' }, h('span', { class: 'ri-spend-route' }, row.name), h('span', { class: 'ri-spend-kind' }, row.kind),
            h('span', { class: 'ri-spend-calls' }, `${count(row.calls)} ${row.calls === 1 ? 'call' : 'calls'}, ${cost}`)),
        h('div', { class: 'ri-spend-row-facts' }, facts));
}

/** One notice with its own Dismiss. The bar shows the same note, and dismissing in either place clears both. */
function noticeRow(note) {
    const label = LABELS[note.kind]?.(note) || 'Spend note';
    const rest = fullText(note).slice(label.length + 2);
    return h('div', { class: 'ri-spend-notice', role: 'note', 'data-kind': note.kind, 'data-tone': toneOf(note), 'data-note': note.id },
        h('span', { class: 'ri-spend-notice-text' }, h('strong', {}, `${label}: `), rest),
        h('button', { type: 'button', class: 'ri-btn ri-btn-ghost ri-spend-dismiss', 'aria-label': `Dismiss ${label}${STATE_WORDS[note.kind] || ''}`, onclick: () => dismissNote(note.id) }, 'Dismiss'));
}

// ---- B66 part 2: the visibility control and the route log ----

/** Fallback notices: Invisible, Small marker, Fully visible, as a group of three radio rows. */
function noticeControl(status) {
    const current = noticeLevel();
    const rows = NOTICE_LEVELS.map(level => {
        const id = `ri-notice-${level}`;
        const input = h('input', { type: 'radio', name: 'ri-notice-level', id, value: level, class: 'ri-notice-radio', checked: level === current,
            onchange: () => { if (!input.checked) return; setNoticeLevel(level); status.textContent = `Fallback notices: ${NOTICE_WORDS[level].label}.`; } });
        return h('label', { class: 'ri-notice-row', for: id, 'data-level': level }, input,
            h('span', { class: 'ri-notice-words' }, h('span', { class: 'ri-notice-name' }, NOTICE_WORDS[level].label, level === 'marker' ? h('span', { class: 'ri-notice-default' }, ' (default)') : null),
                h('span', { class: 'ri-notice-help' }, NOTICE_WORDS[level].help)));
    });
    return h('fieldset', { class: 'ri-notice-levels', id: 'ri-notice-levels' }, h('legend', { class: 'ri-spend-head' }, 'Fallback notices'), rows);
}

// What became of an attempt, in the log's words.
const LOG_WORDS = { completed: 'answered', skipped: 'skipped', down: 'did not answer', timeout: 'timed out', 'rate-limit': 'was rate limited',
    refusal: 'refused', invalid: 'sent an answer that could not be used', error: 'returned an error', failed: 'returned an error', cancelled: 'cancelled' };

/** One attempt as the log reads it: "answered in 3.1 s", "refused the schema as written: 400 Bad Request". */
export function attemptWords(attempt) {
    if (attempt.outcome === 'schema') return `refused ${FORM_TEXT[attempt.form] || 'the schema'}${attempt.reason ? `: ${attempt.reason}` : ''}; sent again`;
    const took = !Number.isFinite(attempt.ms) ? '' : attempt.ms < 1000 ? ` in ${Math.round(attempt.ms)} ms` : ` in ${(attempt.ms / 1000).toFixed(1)} s`;
    const form = attempt.form && FORM_TEXT[attempt.form] ? ` with ${FORM_TEXT[attempt.form]}` : '';
    const cut = attempt.finish === 'length' && !/token limit/i.test(attempt.reason || '') ? ' Cut off at the token limit.' : '';
    if (attempt.outcome === 'completed') return `answered${took}${cut}`;
    const reason = String(attempt.reason || '').replace(/\.$/, '');
    const words = attempt.outcome === 'rate-limit' && (attempt.usageLimit || isUsageLimit(reason)) ? 'hit its usage limit' : LOG_WORDS[attempt.outcome] || attempt.outcome || 'failed';
    return `${words}${form}${took}${reason ? `: ${reason}` : ''}.${cut}`;
}

const chatWords = id => (id ? (id.length > 40 ? `${id.slice(0, 39)}…` : id) : 'no chat open');

function routeLogSection(open, redraw) {
    const now = Date.now();
    const last = lastAnswers();
    const attempts = routeAttempts({ failures: open.failures, limit: 30 });
    const filter = h('button', { type: 'button', class: 'ri-btn ri-btn-ghost ri-log-filter', id: 'ri-route-log-filter', 'aria-pressed': String(!!open.failures),
        onclick: () => { open.failures = !open.failures; redraw('#ri-route-log-filter'); } }, open.failures ? 'Show every attempt' : 'Failures only');
    const lastRow = item => h('li', { class: 'ri-spend-row ri-log-last', 'data-job': item.job },
        h('div', { class: 'ri-spend-row-head' }, h('span', { class: 'ri-spend-route' }, statJobName(item.job)),
            h('span', { class: 'ri-spend-fact' }, `${routeName(item.route, item.profileId)}${item.model ? ` (${item.model})` : ''}, ${whenText(item.at, now)}`)),
        h('div', { class: 'ri-spend-row-facts' }, h('span', { class: 'ri-spend-fact' }, `Chat: ${chatWords(item.chatId)}`)));
    const attemptRow = item => h('li', { class: 'ri-spend-row ri-log-attempt', 'data-outcome': item.outcome, 'data-job': item.job },
        h('div', { class: 'ri-spend-row-head' }, h('span', { class: 'ri-spend-route' }, routeName(item.route, item.profileId)),
            h('span', { class: 'ri-spend-kind' }, statJobName(item.job)), h('span', { class: 'ri-spend-calls' }, clockText(item.t))),
        h('div', { class: 'ri-spend-row-facts' }, item.model ? h('span', { class: 'ri-spend-fact' }, item.model) : null,
            h('span', { class: 'ri-spend-fact ri-log-words' }, attemptWords(item))));
    return [
        h('h4', { class: 'ri-spend-head', id: 'ri-route-log-head' }, 'Route log'),
        hint(['Each background job and tap, the route that answered it last, and every attempt with its route, model, outcome and reason, newest first.',
            howItWorks('The log keeps the newest 120 attempts on this device; a schema the provider refused and sent again is its own line. Fallback notices above set what reaches the chat and the bar; this log always has everything.')]),
        h('h4', { class: 'ri-spend-head' }, 'Last answer per job'),
        last.length ? h('ul', { class: 'ri-spend-rows', id: 'ri-route-last', 'aria-label': 'The route that answered each job most recently' }, last.map(lastRow)) : hint('No job has answered yet on this device.'),
        h('div', { class: 'ri-row ri-log-tools' }, h('h4', { class: 'ri-spend-head', id: 'ri-route-attempts-head' }, open.failures ? 'Recent failures' : 'Recent attempts'), filter),
        attempts.length ? h('ul', { class: 'ri-spend-rows', id: 'ri-route-attempts', 'aria-labelledby': 'ri-route-attempts-head' }, attempts.map(attemptRow))
            : hint(open.failures ? 'No failed attempt in the log.' : 'No attempt in the log yet.'),
    ];
}

// ---- Request stats (B62) ----

const STAT_NAMES = { help: 'Help question', styleSuggest: 'Reply panel theme from a model', warmUp: 'Desktop warm-up', schemaRetry: 'Schema refused, sent again', routeTest: 'Route test', other: 'Other' };
/** The name a job or function shows in the request stats. */
export const statJobName = job => JOBS[job]?.label || EXECUTION_OPERATIONS[job]?.label || STAT_NAMES[job] || String(job);

// Token counts read short at 360 px: 950, 12.4k, 1.2M. An estimate carries a leading ~.
const tokensText = (value, estimated = false) => {
    const n = Number(value || 0);
    const text = n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}k` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n);
    return estimated ? `~${text}` : text;
};
const costText = value => (value ? usd(value, value < 0.01 ? 4 : 2) : 'free');

/** The day a row names: Today, Yesterday, else the short date. */
export function dayName(day, now = Date.now()) {
    if (day === dayOf(now)) return 'Today';
    if (day === dayOf(now - 24 * 60 * 60 * 1000)) return 'Yesterday';
    const [y, m, d] = day.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function statsSection(redraw, status, open) {
    const now = Date.now();
    const days = dailyStats(now);
    const week = weeklyJobStats(now);
    const cell = (text, attrs = {}) => h('td', attrs, text);
    const head = (...names) => h('thead', {}, h('tr', {}, names.map(name => h('th', { scope: 'col' }, name))));
    const dayRows = days.flatMap(row => {
        const expanded = open.day === row.day;
        const label = dayName(row.day, now);
        const toggle = h('button', { type: 'button', class: 'ri-stats-day', 'aria-expanded': String(expanded), 'data-day': row.day,
            'aria-label': `${label}, ${row.requests} ${row.requests === 1 ? 'request' : 'requests'}. ${expanded ? 'Hide' : 'Show'} the jobs`,
            onclick: () => { open.day = expanded ? '' : row.day; redraw(row.day); } },
        h('i', { class: `fa-solid ${expanded ? 'fa-chevron-down' : 'fa-chevron-right'}`, 'aria-hidden': 'true' }), label);
        const line = h('tr', { class: 'ri-stats-dayrow', 'data-day': row.day },
            h('th', { scope: 'row' }, toggle), cell(count(row.requests), { 'data-cell': 'requests' }),
            cell(tokensText(row.tokensIn, row.estimated > 0)), cell(tokensText(row.tokensOut, row.estimated > 0)), cell(costText(row.usd)));
        if (!expanded) return [line];
        return [line, ...row.jobs.map(job => h('tr', { class: 'ri-stats-job', 'data-day': row.day, 'data-job': job.job },
            cell(statJobName(job.job)), cell(count(job.requests), { 'data-cell': 'requests' }),
            cell(tokensText(job.tokensIn, job.estimated > 0)), cell(tokensText(job.tokensOut, job.estimated > 0)), cell(costText(job.usd))))];
    });
    const clear = button('Clear stats', async () => {
        if (!await confirmBox('Clear the request stats? The counts for every day and job are removed; the spend meter stays.')) return;
        open.day = '';
        clearRequestStats();
        status.textContent = 'Request stats cleared.';
    }, { kind: 'ghost' });
    return [
        h('h4', { class: 'ri-spend-head', id: 'ri-stats-head' }, 'Requests by day'),
        hint(['Every model call the extension sends counts here, free, local and paid. Replies you write through SillyTavern itself are not counted.',
            howItWorks('Each request adds one entry with its job, route, model, tokens in and out, and its cost when the route is paid. Token counts come from the provider when it reports them; a count marked ~ is estimated from the length of the text. The last 31 days are kept. Tap a day to see its jobs.')]),
        days.length ? h('table', { class: 'ri-stats-table', id: 'ri-stats-days', 'aria-labelledby': 'ri-stats-head' },
            head('Day', 'Requests', 'In', 'Out', 'Cost'), h('tbody', {}, dayRows)) : hint('No requests in the last 31 days.'),
        h('h4', { class: 'ri-spend-head', id: 'ri-stats-week-head' }, 'Requests by job, last 7 days'),
        week.length ? h('table', { class: 'ri-stats-table', id: 'ri-stats-week', 'aria-labelledby': 'ri-stats-week-head' },
            head('Job', 'Requests', 'Per day', 'Median tokens'),
            h('tbody', {}, week.map(job => h('tr', { 'data-job': job.job }, h('th', { scope: 'row' }, statJobName(job.job)),
                cell(count(job.requests), { 'data-cell': 'requests' }), cell(String(job.perDay)), cell(tokensText(job.medianTokens)))))) : hint('No requests in the last 7 days.'),
        days.length ? h('div', { class: 'ri-row' }, clear) : null,
    ];
}

/** Connections and models › Spend. */
export function renderSpendPage(body) {
    const host = h('div', { class: 'ri-spend', id: 'ri-spend' });
    const status = h('p', { class: 'ri-help', role: 'status', id: 'ri-spend-status' });
    const statsStatus = h('p', { class: 'ri-help', role: 'status', id: 'ri-stats-status' });
    const open = { day: '', failures: false };
    const testResults = new Map();
    const draw = () => {
        const now = Date.now();
        const state = spendState(now);
        const used = state.ceiling > 0 ? Math.min(1, state.total / state.ceiling) : 1;
        const bar = h('div', { class: 'ri-spend-meter', role: 'meter', 'aria-label': 'Paid spend this month', 'aria-valuemin': '0', 'aria-valuemax': String(state.ceiling), 'aria-valuenow': String(state.total), 'data-state': state.atCeiling ? 'ceiling' : state.overWarning ? 'warning' : 'ok' },
            h('div', { class: 'ri-spend-meter-fill', style: { width: `${Math.round(used * 100)}%` } }));
        const notes = activeNotes(now);
        // The standing line stays until a note says the same thing, so a dismissed note never hides the state.
        const stated = notes.some(note => note.kind === (state.atCeiling ? 'ceiling' : 'warning'));
        const paused = pausedJobs();
        const paidCalls = state.calls.slice(-20).reverse();
        const rows = spendRows(now);
        host.replaceChildren(...[
            h('p', { class: 'ri-spend-summary', id: 'ri-spend-summary' }, summaryLine(now)), bar,
            hint(['This month’s paid spend resets on the first. Every paid model call the extension makes counts toward the ceiling, tapped or in the background; chat replies through your main connection stay outside it.', howItWorks('Paid calls are the extension’s model calls on a paid route, the Main API on a paid provider included. They cover background work such as capture, filing, catch-up, upkeep, follow-through checks, roll judgments and Choices, and the buttons you tap, such as Write a chapter now and help questions. At the ceiling a paid route is skipped and a free or local route takes the call; a tap with none left says the ceiling is reached.')]),
            state.overWarning && !stated ? h('p', { class: 'ri-spend-warning', role: 'note' }, state.atCeiling ? `${usd(state.ceiling)} ceiling reached. Paid calls pause until the first of next month or until you raise it; free and local routes carry on.`
                : `${usd(state.warning)} warning point passed. Paid calls pause at ${usd(state.ceiling)}.`) : null,
            notes.length ? h('div', { class: 'ri-spend-notices', role: 'group', 'aria-label': 'Notices' }, notes.map(noticeRow)) : null,
            noticeControl(status),
            h('h4', { class: 'ri-spend-head' }, 'Limits'), limitsForm(draw, status), status,
            ...connectionTests(testResults, () => redraw()),
            h('h4', { class: 'ri-spend-head' }, 'This month, by route'),
            h('ul', { class: 'ri-spend-rows', 'aria-label': 'Calls, cost and health per route' }, rows.map(row => rowView(row, now))),
            hint('Each background job tries the desktop first, then the NanoGPT plan, then free tiers, then paid routes within the ceiling, then the Main API. A route that does not answer is skipped for 10 minutes and checked again only when a job needs it; the Main API is tried again by the next job and rests for 60 seconds only after three failures in a row.'),
            ...routeLogSection(open, focus => { draw(); host.querySelector(focus)?.focus(); }),
            ...statsSection(day => { draw(); host.querySelector(`.ri-stats-day[data-day="${day}"]`)?.focus(); }, statsStatus, open), statsStatus,
            paused.length ? h('div', { class: 'ri-spend-paused' }, h('h4', { class: 'ri-spend-head' }, 'Paused jobs'),
                h('ul', { class: 'ri-spend-rows' }, paused.map(job => h('li', { class: 'ri-spend-row' }, h('span', { class: 'ri-spend-route' }, job.label), ' ',
                    h('span', { class: 'ri-spend-fact' }, job.text), ' ',
                    h('a', { href: '#ri-spend-summary', class: 'ri-spend-link', onclick: event => { event.preventDefault(); host.querySelector('#ri-spend-summary')?.scrollIntoView({ block: 'start' }); } }, 'Spend'))))) : null,
            h('details', { class: 'ri-spend-calls-list' }, h('summary', {}, `Paid calls this month (${state.calls.length})`),
                paidCalls.length ? h('ul', { class: 'ri-spend-rows' }, paidCalls.map(call => h('li', { class: 'ri-spend-row' },
                    h('span', { class: 'ri-spend-route' }, nameOf(call.route)), ' ', h('span', { class: 'ri-spend-fact' }, `${call.model || 'model not named'}, ${call.job || 'job'}, ${new Date(call.time).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`), ' ',
                    h('span', { class: 'ri-spend-calls' }, usd(call.usd, call.usd && call.usd < 0.01 ? 4 : 2))))) : hint('No paid call yet this month.'))].filter(Boolean));
    };
    draw();
    body.append(host);
    const redraw = () => {
        if (!host.isConnected) { stop(); stopStats(); stopLog(); return; }
        // A redraw would pull the number field out from under a thumb.
        if (host.contains(document.activeElement) && document.activeElement?.matches?.('input')) return;
        // A tapped day keeps its focus through the redraw.
        const day = document.activeElement?.matches?.('.ri-stats-day') && host.contains(document.activeElement) ? document.activeElement.dataset.day : '';
        draw();
        if (day) host.querySelector(`.ri-stats-day[data-day="${day}"]`)?.focus();
    };
    const stop = onSpendView(redraw);
    const stopStats = onRequestStats(redraw);
    const stopLog = onRouteLog(redraw);
}

function phoneRow(host) {
    const row = h('div', { class: 'ri-spend-phone', id: 'ri-phone-model' });
    let busy = null;
    const words = info => {
        if (info.status === 'downloading') return `Downloading, ${Math.round((info.progress || 0) * 100)} percent of ${PHONE_MODEL.size}`;
        if (info.status === 'loaded') return 'On the phone and loaded';
        if (info.status === 'ready') return 'On the phone';
        if (info.status === 'error') return `Did not download: ${info.error}`;
        return `Not on the phone. ${PHONE_MODEL.size} download`;
    };
    // phoneModelStatus reports its own reading as a change, so a redraw waits for a status or a tenth of progress that differs.
    let shown = '', drawing = false;
    const stamp = info => `${info.status}|${Math.round((info.progress || 0) * 10)}|${info.error || ''}`;
    const draw = async () => {
        if (drawing) return;
        drawing = true;
        const info = await phoneModelStatus().finally(() => { drawing = false; });
        shown = stamp(info);
        const act = info.action === 'Download' ? () => {
            busy = new AbortController();
            tapDownloadPhoneModel({ signal: busy.signal }).catch(() => {}).finally(() => { busy = null; draw(); });
            draw();
        } : info.action === 'Cancel' ? () => busy?.abort()
            : async () => { if (await confirmBox(`Delete the on-phone model? It frees ${PHONE_MODEL.size}, and Download stays off until you tap it.`)) { await deletePhoneModel(); draw(); } };
        row.replaceChildren(h('div', { class: 'ri-spend-route' }, info.label), h('div', { class: 'ri-spend-fact', role: 'status' }, words(info)),
            button(info.action, act, { kind: info.action === 'Delete' ? 'ghost' : '' }));
    };
    draw();
    const stop = onPhoneModel(state => { if (!host.isConnected) { stop(); return; } if (stamp(state) !== shown) draw(); });
    return row;
}

function keyForm() {
    const status = h('p', { class: 'ri-help', role: 'status', id: 'ri-jev-status' }, hasJevKey() ? 'A key is saved.' : 'No key is saved.');
    // The field never holds a saved key: it starts empty and clears after Save, so the value is not on the screen.
    const input = h('input', { type: 'password', class: 'ri-input ri-spend-key', id: 'ri-jev-key', autocomplete: 'off', autocapitalize: 'off', spellcheck: false,
        'aria-label': 'OpenRouter key for jev-1.13', placeholder: hasJevKey() ? 'Saved. Enter a new key to replace it' : 'Paste your OpenRouter key' });
    const save = button('Save key', () => {
        const value = input.value.trim();
        if (!value) { status.textContent = 'Paste a key first.'; return; }
        setJevKey(value);
        input.value = '';
        input.placeholder = 'Saved. Enter a new key to replace it';
        status.textContent = 'Key saved. Judgment calls use jev-1.13 when the desktop and the phone give no answer.';
    });
    const remove = button('Remove key', () => {
        setJevKey('');
        input.value = '';
        input.placeholder = 'Paste your OpenRouter key';
        status.textContent = 'Key removed. Judgment calls use jev-router through your saved OpenRouter connection.';
    }, { kind: 'ghost' });
    return h('div', { class: 'ri-spend-key-form' }, h('label', { class: 'ri-label', for: 'ri-jev-key' }, 'OpenRouter key for jev-1.13'), input,
        h('div', { class: 'ri-row' }, save, remove), status,
        hint(['Used for judgment calls on OpenRouter after the desktop and the on-phone model gave no answer. It stays on this device, goes only to OpenRouter and is never shown again.', howItWorks('The key calls jev-1.13 and is kept in this extension’s settings. Without a key, judgment calls use jev-router through your saved OpenRouter connection. Calls count toward the ceiling.')]));
}

/** Setup, Connections, Background jobs. */
export function renderBackgroundJobsPage(body) {
    const host = h('div', { class: 'ri-spend', id: 'ri-background-jobs' });
    host.append(jobsSection(), h('h4', { class: 'ri-spend-head' }, 'Decision model'), keyForm(),
        h('h4', { class: 'ri-spend-head' }, 'On-phone model'), phoneRow(host),
        hint('The on-phone model answers short judgment items when the desktop does not. It downloads by itself on Wi-Fi; Delete turns that off until you tap Download.'),
        h('h4', { class: 'ri-spend-head' }, 'Desktop'),
        h('a', { class: 'ri-spend-link', href: GUIDE_URL, target: '_blank', rel: 'noopener noreferrer' }, 'Desktop setup guide for background memory jobs'));
    body.append(host);
}

let mounted = false;
/** Register the two sections and start hearing the routes and the meter. Called once when the extension loads. */
export function mountConnectionsSpend() {
    if (mounted || !globalThis.SillyTavern?.getContext) return;
    mounted = true;
    registerPage({ id: SPEND_PAGE, group: 'setup', tab: 'connections', subgroup: 'Connections', label: 'Spend', withoutChat: true, order: 1,
        help: 'Set a monthly limit for paid model requests and see what they cost.',
        aliases: 'spend ceiling budget cost money paid routes health fallback warning paused requests stats statistics tokens frequency usage per day per job clear fallback notices invisible small marker fully visible toast route log attempts failures last answer', render: renderSpendPage });
    registerPage({ id: JOBS_PAGE, group: 'setup', tab: 'connections', subgroup: 'Connections', label: 'Background jobs', withoutChat: true, order: 2,
        help: 'Choose which connections background requests try first, test them, and set up the models they use.',
        aliases: 'jobs routes chain reorder reset recommended test probe jev key openrouter on-phone model gemma download delete desktop ollama tailscale guide', render: renderBackgroundJobsPage });
    onChainResult(result => recordChainResult(result));
    onSpend(event => spendEvent(event));
    onSpendView(() => { syncBar(); });
    syncBar();
    // B66: the longer background jobs in the bar (src/job-activity.js keeps its own timers).
    startJobActivity();
    // B66 part 2: the route log, the reply marker, and the bar at her visibility setting.
    startRouteLog();
    onNoticeLevel(() => { syncBar(); });
    import('./route-marker.js').then(({ startRouteMarkers }) => startRouteMarkers()).catch(error => console.warn('Roleplay Instructions could not add the reply route marker.', error));
}
try { mountConnectionsSpend(); } catch (error) { console.warn('Roleplay Instructions could not add Connections and models › Spend.', error); }
