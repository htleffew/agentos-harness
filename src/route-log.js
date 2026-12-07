// B66 part 2: the route log. Every finished chain (routing.js reportChainResult) leaves its attempts here, newest last,
// with each refused schema form as its own line (B65), the finish reason the provider gave (B68), the route that answered
// most recently per job with its time and chat, and, for a reply whose background job fell back, which route answered
// on that reply and every attempt before it. Connections and models › Spend shows the log; Background jobs shows the last
// run per job; the reply marker (ui/route-marker.js) reads the replies.
// The request stats (B62) count requests per job and day but hold no outcome, reason or chat, and the receipts in the
// diagnostics log are text; so this small store keeps the attempts themselves, trimmed on every write. It sends nothing.
import { settings, saveSettings } from './store.js';
import { onChainResult } from './routing.js';
import { effortRetryWords, profileDetails } from './st.js';

/** The attempts kept, newest last. The Spend page shows the newest of them. */
export const ATTEMPTS_KEPT = 120;
const REPLIES_KEPT = 60;
const CHATS_KEPT = 20;

// An attempt that never reached an answer, or answered badly and was passed over: the route failed this job. Attempts
// skipped for a reason that says nothing about the route (no connection here, judgment calls only, the ceiling, a cold
// desktop someone waits on) are not a fallback.
export const NO_ANSWER = new Set(['down', 'timeout', 'rate-limit', 'failed', 'late', 'error']);
const PASSED_OVER = new Set([...NO_ANSWER, 'invalid', 'refusal']);
export const noAnswer = attempt => NO_ANSWER.has(attempt?.outcome) || (attempt?.outcome === 'skipped' && /^down\b/.test(String(attempt.reason || '')));
export const passedOver = attempt => noAnswer(attempt) || PASSED_OVER.has(attempt?.outcome);

/** Whether a job that answered ran on a route other than its first available one: a route before it failed. */
export function fellBack(result) {
    if (!result?.ok || !result.route) return false;
    const attempts = Array.isArray(result.attempts) ? result.attempts : [];
    const answered = attempts.findIndex(a => a.outcome === 'completed');
    return attempts.slice(0, answered < 0 ? attempts.length : answered).some(passedOver);
}

const listeners = new Set();
/** Hear every change of the log. Returns a function that stops listening. */
export function onRouteLog(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}
const changed = () => { for (const fn of [...listeners]) { try { fn(); } catch { /* a listener must not stop the log */ } } };

function store() {
    const st = settings();
    const log = st.routeLog && typeof st.routeLog === 'object' && !Array.isArray(st.routeLog) ? st.routeLog : (st.routeLog = {});
    log.attempts = Array.isArray(log.attempts) ? log.attempts.filter(a => a && typeof a === 'object') : [];
    log.last = log.last && typeof log.last === 'object' && !Array.isArray(log.last) ? log.last : {};
    log.replies = log.replies && typeof log.replies === 'object' && !Array.isArray(log.replies) ? log.replies : {};
    return log;
}

const text = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

const profileModel = id => { try { return profileDetails().find(p => p.id === String(id))?.model || ''; } catch { return ''; } };
// A step that still failed after the schema ladder (B65) carries every form's reason; its own line keeps the last one,
// since each refused form has a line of its own before it.
const LAST_FORM = /^.*;\s*retried with (the schema as written|the Gemini-safe schema|the schema in the prompt): (.*)$/;
const FORM_OF = { 'the schema as written': 'native', 'the Gemini-safe schema': 'gemini', 'the schema in the prompt': 'prompt' };

/** One attempt as the log keeps it. */
function line(result, attempt, at) {
    const last = Array.isArray(attempt.retries) && attempt.retries.length ? LAST_FORM.exec(String(attempt.reason || '')) : null;
    return {
        t: Number(attempt.at) || at, job: String(result.job || ''), jobLabel: text(result.label, 80), route: String(attempt.route || ''),
        ...(attempt.profileId ? { profileId: String(attempt.profileId) } : {}), routeLabel: text(attempt.label, 80),
        model: text(attempt.model || (attempt.profileId ? profileModel(attempt.profileId) : ''), 80),
        outcome: String(attempt.outcome || ''), reason: text(last ? last[2] : attempt.reason, 300), ...(last ? { form: FORM_OF[last[1]] } : {}), ...(attempt.finish ? { finish: String(attempt.finish) } : {}), ...(attempt.effort ? { effort: attempt.effort } : {}),
        ...(Number.isFinite(attempt.ms) ? { ms: Math.round(attempt.ms) } : {}), n: Number(attempt.n) || 0, of: Number(attempt.of) || 0,
        background: result.background !== false, chatId: String(result.chatId || ''),
    };
}

/** The lines of one chain, with each refusal before its retry. */
export function chainLines(result, at = Date.now()) {
    const out = [];
    for (const attempt of Array.isArray(result?.attempts) ? result.attempts : []) {
        if (!attempt || typeof attempt !== 'object') continue;
        const own = line(result, attempt, at);
        for (const retry of Array.isArray(attempt.retries) ? attempt.retries : []) {
            out.push({ ...own, finish: undefined, ms: undefined,
                ...(retry.effort
                    ? { outcome: 'refusal', form: undefined, effort: retry.effort, nextEffort: retry.nextEffort, reason: effortRetryWords(retry) }
                    : { outcome: 'schema', form: String(retry.form || ''), effort: undefined, reason: text(retry.reason, 300) }) });
        }
        out.push(own);
    }
    return out.map(item => Object.fromEntries(Object.entries(item).filter(([, value]) => value !== undefined)));
}

const messageMark = (chatId, index) => {
    try {
        const c = globalThis.SillyTavern?.getContext?.();
        if (!c || String(c.getCurrentChatId?.() || '') !== chatId) return '';
        const message = c.chat?.[index];
        return message ? String(message.send_date ?? '') : '';
    } catch { return ''; }
};

/** Take in one finished chain. */
export function recordRoutes(result, now = Date.now()) {
    if (!result || !result.job) return;
    const log = store();
    const at = Number(result.at) || now;
    log.attempts.push(...chainLines(result, at));
    if (log.attempts.length > ATTEMPTS_KEPT) log.attempts.splice(0, log.attempts.length - ATTEMPTS_KEPT);
    if (result.ok && result.route) {
        log.last[result.job] = { at, route: String(result.route), ...(result.profileId ? { profileId: String(result.profileId) } : {}),
            model: text(result.model || (result.profileId ? profileModel(result.profileId) : ''), 80), chatId: String(result.chatId || ''), background: result.background !== false };
    }
    const replies = Array.isArray(result.replies) ? result.replies.filter(Number.isInteger) : [];
    if (result.ok && replies.length && result.chatId && result.background !== false) {
        const chat = log.replies[result.chatId] ||= {};
        const back = fellBack(result);
        for (const index of replies) {
            const key = String(index);
            const mark = messageMark(result.chatId, index);
            const prior = chat[key] && (!mark || !chat[key].mark || chat[key].mark === mark) ? chat[key] : null;
            const jobs = { ...(prior?.jobs || {}) };
            // A job that ran on its first route this time takes its marker away.
            if (back) jobs[result.job] = { at, route: String(result.route), ...(result.profileId ? { profileId: String(result.profileId) } : {}), model: text(result.model || (result.profileId ? profileModel(result.profileId) : ''), 80), label: text(result.label, 80), lines: chainLines(result, at) };
            else delete jobs[result.job];
            if (Object.keys(jobs).length) chat[key] = { at, mark, jobs };
            else delete chat[key];
        }
        const keys = Object.keys(chat);
        if (keys.length > REPLIES_KEPT) keys.sort((a, b) => (chat[a].at || 0) - (chat[b].at || 0)).slice(0, keys.length - REPLIES_KEPT).forEach(k => delete chat[k]);
        if (!Object.keys(chat).length) delete log.replies[result.chatId];
        const chats = Object.keys(log.replies);
        const newest = id => Math.max(0, ...Object.values(log.replies[id]).map(r => r.at || 0));
        if (chats.length > CHATS_KEPT) chats.sort((a, b) => newest(a) - newest(b)).slice(0, chats.length - CHATS_KEPT).forEach(id => delete log.replies[id]);
    }
    saveSettings();
    changed();
}

/** The attempts kept, newest first. failures: only the attempts that gave no usable answer. limit: how many. */
export function routeAttempts({ failures = false, limit = 40 } = {}) {
    const list = [...store().attempts].reverse();
    const failed = a => a.outcome !== 'completed' && (a.outcome !== 'skipped' || passedOver(a));
    return (failures ? list.filter(failed) : list).slice(0, limit);
}

/** The route that answered each job most recently: [{ job, at, route, profileId?, model, chatId }], newest first. */
export function lastAnswers() {
    return Object.entries(store().last).map(([job, value]) => ({ job, ...value })).filter(item => item.at).sort((a, b) => b.at - a.at);
}

/** The last answer of one job, or null. */
export const lastAnswer = job => { const value = store().last[job]; return value?.at ? { job, ...value } : null; };

/**
 * The fallback on one reply: { at, jobs: [{ job, route, profileId?, model, label, lines }] }, or null when every background
 * job of that reply answered on its first available route (or none ran). A record whose message changed (a swipe, an
 * edit that replaced the message) no longer matches.
 */
export function replyFallback(chatId, index, mark = '') {
    const record = store().replies[String(chatId || '')]?.[String(index)];
    if (!record || !record.jobs || !Object.keys(record.jobs).length) return null;
    if (mark && record.mark && record.mark !== mark) return null;
    return { at: record.at, jobs: Object.entries(record.jobs).map(([job, value]) => ({ job, ...value })).sort((a, b) => b.at - a.at) };
}

/** Test hook: forget the log. */
export function resetRouteLog() {
    delete settings().routeLog;
    changed();
}

let started = false;
/** Listen to the chains. Called once when the extension loads. */
export function startRouteLog() {
    if (started) return;
    started = true;
    onChainResult(result => recordRoutes(result));
}
