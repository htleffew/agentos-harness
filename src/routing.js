// Route chains for background jobs (memory DESIGN 9.1 to 9.4). Each job belongs to a tier (Quick, Writer, Cleanup)
// and runs on a chain of routes tried in order: the desktop over Tailscale, the NanoGPT plan, free tiers, paid routes
// within the monthly spend ceiling, then the Main API. A route that fails, times out, refuses or is rate limited
// passes the job on; a route that is down or timed out is skipped for 10 minutes (the Main API, 60 s after three failures in a row). Every attempt leaves
// a receipt that reads "attempt n of chain length". B67: each step takes a slot on its connection first
// (connection-queue.js); a rate limit rests the connection for its stated wait, else 30 s then 60 s, and only a third
// in a row sets the route aside for 10 minutes. B72: a rate limit whose words name a usage limit (isUsageLimit) sets the
// route aside at once and the job moves on.
import { FORM_TEXT, askFull, ctx, effortRetryWords, isLocalUrl, reasoningWords, parseJson, probeStatus, profileDetails, wholeSentences } from './st.js';
import { settings, saveSettings } from './store.js';
import { addLog, logEntries, updateLog } from './log.js';
import { CEILING_LINE, canSpend, catalogCost, recordSpend, releaseSpend, reserveSpend } from './spend.js';
import { recordRequest } from './request-stats.js';
import { BUSY_CHOICES, rateBackoffMs, acquireConnection, busyText, connectionKey, connectionName, jobBusyChoice, mainConnectionKey, ordinal,
    pauseConnection, queueClock, rankFor, retryAfterMs, waitFor } from './connection-queue.js';

export const PROBE_MS = 4000;
export const DOWN_MS = 10 * 60 * 1000;
export const WARM_MS = 10 * 60 * 1000;
export const EXTENSION_OFF = 'Roleplay Instructions is off, so nothing was sent.';
const PROBE_FRESH_MS = 60 * 1000;
const CLOUD_TIMEOUT_MS = 90 * 1000;
const DESKTOP_TIMEOUT_MS = 8000;
// B64: her capture requests are 10,000 to 13,500 prompt tokens and take 9 to 17 s on gemma4:12b (Ollama's log,
// 28 November), so the 8 s limit cut every one at 7.98 s. A background job waits on nobody: its desktop step gets 60 s,
// whatever limit a chain saved earlier holds. The judgment call keeps its own 1 s, and a tapped call keeps its limit.
export const DESKTOP_BACKGROUND_MS = 60 * 1000;
// B70: the Main API is her own chat connection, so one failure never sets it aside for 10 minutes. A failed step moves
// this job on and the next job tries it again; three failures in a row pause it for 60 s at most.
export const MAIN_PAUSE_MS = 60 * 1000;
export const MAIN_FAILS_IN_A_ROW = 3;
// Her order of 1 December, when the image desk shares the desktop's graphics card: her chat reply, then pictures, then
// background jobs. The image page sets the gate: it answers whether the desk is drawing now. While it is, a background job's
// desktop step waits in line for it (time in line never counts), and a desktop step that timed out while the desk drew is
// sent again once it is done, where it would have been set aside for 10 minutes.
let desktopGate = null;
export function setDesktopGate(fn) { desktopGate = typeof fn === 'function' ? fn : null; }
export const DESK_POLL_MS = 3000;
const deskDrawing = async () => { try { return !!(desktopGate && await desktopGate()); } catch { return false; } };

/**
 * B70: the output limit one background step sends: the answer's tokens plus room for reasoning (twice the answer, 1,024
 * at least and 4,096 at most). A reasoning model given a 500-token limit spent all of it reasoning and answered nothing;
 * a model that does not reason stops at its answer, so the larger limit costs nothing.
 */
export const outputBudget = tokens => {
    const answer = Math.max(1, Math.round(Number(tokens) || 0));
    return answer + Math.min(4096, Math.max(1024, answer * 2));
};

/** Reasoning effort per tier on the cloud routes for a tapped call. A background job and the desktop run with reasoning off (B70). */
export const TIERS = Object.freeze({
    quick: { label: 'Quick', effort: 'none' },
    writer: { label: 'Writer', effort: 'low' },
    cleanup: { label: 'Cleanup', effort: 'high' },
});

/**
 * Routes. cost: local and plan routes cost nothing per call, free routes are free tiers, paid routes count against
 * the ceiling, and the Main API counts as paid when the chat model is on a paid provider.
 * match picks a saved connection profile for the route when none is set by hand.
 */
export const ROUTES = Object.freeze({
    desktop: { label: 'Desktop over Tailscale', cost: 'local', source: 'custom', match: p => p.api === 'custom' && isLocalUrl(p.url) },
    nanogpt: { label: 'NanoGPT plan', cost: 'plan', source: 'nanogpt', match: p => p.api === 'nanogpt' },
    openrouterFree: { label: 'OpenRouter free model', cost: 'free', source: 'openrouter', match: p => p.api === 'openrouter' },
    googleFree: { label: 'Google AI Studio free tier', cost: 'free', source: 'makersuite', match: p => p.api === 'makersuite' },
    openrouter: { label: 'OpenRouter', cost: 'paid', source: 'openrouter', match: p => p.api === 'openrouter' },
    phone: { label: 'On-phone model', cost: 'local', kind: 'phone', judgmentOnly: true },
    main: { label: 'Main API', cost: 'main', kind: 'main' },
    // V1: reading replies aloud. Not a text route and in no chain; voiceRoute() below resolves it.
    voice: { label: 'Desktop voice over Tailscale', cost: 'local', kind: 'voice' },
});

// V1, the voice route. Chatterbox on her desktop, reachable over Tailscale only and never through Funnel or the public
// internet (DECISIONS 2026-11-25; A19 section 2.6). The address is a tailnet address (100.64.0.0/10 or
// fd7a:115c:a1e0::/48), a MagicDNS name on a port Funnel cannot publish, or this machine. Funnel publishes only ports
// 443, 8443 and 10000, so a ts.net name on one of those ports is refused.
export const FUNNEL_PORTS = Object.freeze(['443', '8443', '10000']);
const TAILNET_V4 = ip => ip.length === 4 && ip.every(n => Number.isInteger(n) && n >= 0 && n <= 255) && ip[0] === 100 && ip[1] >= 64 && ip[1] <= 127;

/** Why a voice server address is refused, or '' when it stays on her own devices. */
export function voiceUrlProblem(url) {
    let parsed;
    try { parsed = new URL(String(url || '').trim()); } catch { return 'Enter the desktop voice address, for example http://100.97.15.107:8125.'; }
    if (!/^https?:$/.test(parsed.protocol)) return 'The voice address starts with http:// or https://.';
    const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    const port = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
    if (/^(localhost|127(?:\.\d+){3}|::1)$/.test(host)) return '';
    if (TAILNET_V4(host.split('.').map(Number))) return '';
    if (/^fd7a:115c:a1e0:/.test(host)) return '';
    if (/\.ts\.net$/.test(host)) {
        return FUNNEL_PORTS.includes(port) ? `Port ${port} of a ts.net name can be published by Tailscale Funnel. Use the desktop's 100.x address and the voice server's own port.` : '';
    }
    return 'Use the desktop\'s Tailscale address (100.x) or its ts.net name, so the voice never leaves your own devices.';
}

/** The voice route on this device: { ok, url, key, problem }. The address and key are saved on the Voices page. */
export function voiceRoute(config = settings().voice) {
    const url = String(config?.url || '').trim().replace(/\/+$/, '');
    const key = String(config?.key || '').trim();
    if (!url) return { ok: false, url: '', key, problem: 'No desktop voice is set up. Add its address on Story, Characters, Voices.' };
    const problem = voiceUrlProblem(url);
    return problem ? { ok: false, url, key, problem } : { ok: true, url, key, problem: '' };
}

/** Record whether the voice server answered, so route health shows the voice route beside the others. */
export function noteVoiceHealth(ok, reason = '', clock = Date.now, diagnosis = '') {
    const state = healthOf('voice');
    if (ok) { state.lastOk = clock(); state.downUntil = 0; state.reason = ''; state.diagnosis = ''; }
    else { state.downUntil = clock() + DOWN_MS; state.reason = String(reason || 'down'); state.diagnosis = String(diagnosis || ''); }
}

// B64: what a failed tailnet route means. RI cannot read the phone's Tailscale state, so it reasons from what it sees:
// a tailnet address that gives no answer while the phone is online most likely means Tailscale is off on the phone or
// the desktop is asleep; a refused connection or an HTTP error means the desktop answered and its server is down.

/** An address on the tailnet: 100.64.0.0/10, fd7a:115c:a1e0::/48, or a MagicDNS ts.net name. */
export function isTailnetUrl(url) {
    let host = '';
    try { host = new URL(String(url || '').trim()).hostname.replace(/^\[|\]$/g, '').toLowerCase(); } catch { return false; }
    return TAILNET_V4(host.split('.').map(Number)) || /^fd7a:115c:a1e0:/.test(host) || /\.ts\.net$/.test(host);
}

const RECENT_MS = 5 * 60 * 1000;

/** Whether this phone is online: another route answered in the last five minutes, or the browser says it is online. */
export function phoneOnline(now = Date.now()) {
    for (const [key, value] of health) if (key !== 'desktop' && !key.startsWith('desktop:') && key !== 'voice' && now - value.lastOk < RECENT_MS) return true;
    return globalThis.navigator?.onLine !== false;
}

export const TAILSCALE_LINE = 'The desktop did not answer. Tailscale may be off on this phone, or the desktop may be asleep. Open Tailscale on the phone and check both are connected.';
export const OFFLINE_LINE = 'This phone is offline. Connect to Wi-Fi or mobile data, then try again.';

/**
 * The line for a local server that failed: kind is 'silent' (no answer in time) or 'refused' (it answered with an error
 * or refused the connection). server names what runs there, for example "model server" or "voice server".
 */
export function diagnoseLocal(kind, url, { server = 'model server', now = Date.now() } = {}) {
    if (kind === 'ok') return '';
    if (kind === 'refused') return `The desktop answered, but its ${server} is down. Start it on the desktop, then try again.`;
    if (!phoneOnline(now)) return OFFLINE_LINE;
    if (isTailnetUrl(url)) return TAILSCALE_LINE;
    let where = '';
    try { where = new URL(String(url)).host; } catch { where = String(url || ''); }
    return `The desktop did not answer${where ? ` at ${where}` : ''}. Check that it is awake and its ${server} is running.`;
}

/** Jobs and their tiers. chain names the job whose chain this one shares. judgment: may use the on-phone model. */
export const JOBS = Object.freeze({
    judgment: { label: 'Judgment call', tier: 'quick', judgment: true },
    capture: { label: 'Capture', tier: 'quick' },
    statSheets: { label: 'Stat sheets', tier: 'quick', chain: 'capture' },
    choices: { label: 'Choices', tier: 'quick', chain: 'capture' },
    chapter: { label: 'Chapter close', tier: 'writer' },
    storySoFar: { label: 'Story so far', tier: 'writer', chain: 'chapter' },
    tidy: { label: 'Tidy', tier: 'cleanup' },
    catchUp: { label: 'Catch-up map', tier: 'writer' },
    catchUpNow: { label: 'Catch-up map, run now', tier: 'writer' },
    carryOver: { label: 'Continue in a new chat', tier: 'writer', waiting: true },
    behaviorDrafts: { label: 'Instruction book drafts', tier: 'writer', chain: 'carryOver', waiting: true },
    // B52: free routes only. story-outline.js drops every paid step of this chain before it runs, so it never spends.
    outline: { label: 'Story outline', tier: 'writer', chain: 'chapter', freeOnly: true },
    // IG6: the shot call on a Picture tap. Her answer of 30 November: it waits for the desktop's decision model, with no
    // cloud fallback, so its recommended chain is the desktop alone; she can add routes on Background jobs.
    shot: { label: 'Picture shot', tier: 'quick', waiting: true },
});

const DESKTOP = 'gemma4:12b';
const FLASH = 'deepseek/deepseek-v4.1-flash';
const FLASH_PRICE = { in: 0.0498, out: 0.1992 };
const HAIKU = { route: 'openrouter', model: 'anthropic/claude-haiku-5.5', price: { in: 0.10, out: 0.50 } };
const OPENROUTER_FREE = 'openrouter/free';
const GEMMA_FREE = 'gemma-4-31b-it';
const PHONE_MODEL = 'gemma-4-e2b-litert';

/** The chains of DESIGN 9.2, with OpenRouter prices read 2026-11-23 for the spend estimate. */
export const RECOMMENDED_CHAINS = Object.freeze({
    judgment: [{ route: 'desktop', model: DESKTOP, timeoutMs: 1000 }, { route: 'phone', model: PHONE_MODEL, timeoutMs: 6000 }],
    capture: [
        { route: 'desktop', model: DESKTOP, timeoutMs: DESKTOP_TIMEOUT_MS },
        { route: 'nanogpt', model: FLASH, effort: 'none' },
        { route: 'openrouterFree', model: OPENROUTER_FREE },
        { route: 'openrouter', model: FLASH, price: FLASH_PRICE },
        { route: 'main' },
    ],
    chapter: [
        { route: 'desktop', model: DESKTOP, timeoutMs: 60000 },
        { route: 'nanogpt', model: 'z-ai/glm-5.3' },
        { route: 'googleFree', model: GEMMA_FREE },
        HAIKU,
        { route: 'main' },
    ],
    tidy: [
        { route: 'desktop', model: DESKTOP, timeoutMs: 60000 },
        { route: 'nanogpt', model: 'deepseek/deepseek-v4-pro-0813', effort: 'high' },
        { route: 'openrouter', model: 'deepseek/deepseek-v4-pro', price: { in: 0.90, out: 1.50 } },
    ],
    catchUp: [
        { route: 'desktop', model: DESKTOP, timeoutMs: 60000 },
        { route: 'nanogpt', model: FLASH, effort: 'low' },
        { route: 'phone', model: PHONE_MODEL },
    ],
    catchUpNow: [
        { route: 'desktop', model: DESKTOP, timeoutMs: 60000 },
        { route: 'nanogpt', model: FLASH, effort: 'low' },
        { route: 'googleFree', model: GEMMA_FREE },
        { route: 'openrouter', model: FLASH, price: FLASH_PRICE },
    ],
    // IG6: 60 s, since the decision model reloads in 5 to 11 s after a picture held the graphics card (ticket question 1).
    shot: [{ route: 'desktop', model: DESKTOP, timeoutMs: 60000 }],
    carryOver: [
        { route: 'desktop', model: DESKTOP, timeoutMs: 60000, warmOnly: true },
        { route: 'nanogpt', model: 'z-ai/glm-5.3' },
        HAIKU,
        { route: 'main' },
    ],
});

// Route health on this device: down until a time, the last good answer and the last good probe.
const health = new Map();
let phoneModel = null;

const healthOf = key => {
    if (!health.has(key)) health.set(key, { downUntil: 0, lastOk: 0, probedAt: 0, reason: '', diagnosis: '', fails: 0 });
    return health.get(key);
};

/**
 * B70: the one "down until" of a route, read by the Spend page, the Background jobs badge and the chain's receipts.
 * A route id covers the route and each saved profile that carries it (`nanogpt`, `nanogpt:<profile>`); a key with its
 * profile (`override:<profile>`) is that profile alone. The latest time any of them is down until, or 0 when it is up.
 */
export function routeDownUntil(id, now = Date.now()) {
    const key = String(id || '');
    let until = 0;
    for (const [name, value] of health) {
        if (name === key || !key.includes(':') && name.startsWith(`${key}:`)) until = Math.max(until, value.downUntil > now ? value.downUntil : 0);
    }
    return until;
}

/** The time a route is down until, in the words every page shows ("3:14 PM"). */
export const untilText = ms => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** B70: a Test that answered brings the route back at once, so the page never reads Healthy beside "Skipped until". */
export function noteRouteTested(entry, ok, clock = Date.now) {
    if (!ok) return;
    let target = null;
    try { target = resolveRoute(entry); } catch { /* not set up here */ }
    const key = target ? routeKey(entry, target) : entry?.profileId ? `${entry.route}:${entry.profileId}` : String(entry?.route || '');
    for (const [name, state] of health) {
        if (name !== key && !(!key.includes(':') && name.startsWith(`${key}:`))) continue;
        Object.assign(state, { downUntil: 0, lastOk: clock(), reason: '', diagnosis: '', fails: 0 });
    }
}

/** The on-phone model's runner, set by the build that downloads it. Without one the phone route is skipped. */
export function registerPhoneModel(run) {
    phoneModel = typeof run === 'function' ? run : null;
}

/** Forget route health. Tests and a "Test routes" button start from a clean state. */
export function resetRouteHealth() {
    health.clear();
}

/** Route health for the status line: per route, whether it is down and until when. */
export function routeHealth(now = Date.now()) {
    return Object.fromEntries([...health].map(([key, value]) => [key, { down: value.downUntil > now, downUntil: value.downUntil, reason: value.reason, lastOk: value.lastOk, diagnosis: value.diagnosis || '' }]));
}

function routingSettings() {
    const st = settings();
    const routing = st.routing && typeof st.routing === 'object' ? st.routing : (st.routing = {});
    routing.version ||= 1;
    routing.routes ||= {};
    routing.chains ||= {};
    return routing;
}

/** Save a route's binding: { profileId } for a saved connection profile, { direct: true } for a saved key with no profile. */
export function setRouteBinding(routeId, binding) {
    if (!ROUTES[routeId]) throw new Error('Unknown route.');
    routingSettings().routes[routeId] = { ...binding };
    saveSettings();
}

/** Save a job's chain, or clear it with null to use the recommended chain. */
export function setJobChain(jobId, chain) {
    if (!JOBS[jobId]) throw new Error('Unknown background job.');
    const chains = routingSettings().chains;
    if (chain === null) delete chains[jobId];
    else chains[jobId] = chain.map(entry => ({ ...entry }));
    saveSettings();
}

/** The chain a job runs on: the saved chain, else the recommended one, following shared chains. */
export function chainFor(jobId) {
    const job = JOBS[jobId];
    if (!job) throw new Error('Unknown background job.');
    const saved = routingSettings().chains;
    const own = Array.isArray(saved[jobId]) ? saved[jobId] : null;
    const shared = job.chain && Array.isArray(saved[job.chain]) ? saved[job.chain] : null;
    const chain = own || shared || RECOMMENDED_CHAINS[jobId] || RECOMMENDED_CHAINS[job.chain] || [{ route: 'main' }];
    return chain.map(entry => ({ ...entry }));
}

// ---- B64: editing a chain (Setup, Connections, Background jobs) ----
// A chain entry is { route, model?, timeoutMs?, effort?, price?, warmOnly? } for a named route, or { route: 'override',
// profileId } for a saved connection profile, the same entry a Fixed model function uses (execution.js). Saved chains of
// earlier versions hold the same entries, so they load as they were.

/** Routes she can add, in the order the Add menu lists them. The on-phone model takes judgment calls only. */
export const ADDABLE_ROUTES = Object.freeze(['desktop', 'nanogpt', 'openrouterFree', 'googleFree', 'openrouter', 'main', 'phone']);
/** Routes that send to a model she names; a saved profile uses its own model and the Main API the chat's. */
export const MODEL_ROUTES = Object.freeze(['desktop', 'nanogpt', 'openrouterFree', 'googleFree', 'openrouter']);
const FALLBACK_MODEL = { desktop: DESKTOP, nanogpt: FLASH, openrouterFree: OPENROUTER_FREE, googleFree: GEMMA_FREE, openrouter: FLASH, phone: PHONE_MODEL };

/** The identity of an entry within one chain: a named route once, a saved profile once. */
export const entryKey = entry => (entry?.profileId ? `profile:${entry.profileId}` : String(entry?.route || ''));

/** The job whose chain a job follows now, or '' when it runs its own (a saved chain of its own ends the following). */
export function followedJob(jobId) {
    const job = JOBS[jobId];
    return job?.chain && !Array.isArray(routingSettings().chains[jobId]) ? job.chain : '';
}

/**
 * The entry a route gets when she adds it to a job: the job's recommended step for that route when it has one (its
 * model, time limit and price), else the route's usual model with the tier's desktop time limit. model, when given,
 * replaces the model; the price stays only with the model it was read for.
 */
export function routeEntry(jobId, routeId, model = '') {
    if (!JOBS[jobId]) throw new Error('Unknown background job.');
    if (!ROUTES[routeId] || ROUTES[routeId].kind === 'voice') throw new Error('Unknown route.');
    const recommended = (RECOMMENDED_CHAINS[jobId] || RECOMMENDED_CHAINS[JOBS[jobId].chain] || []).find(item => item.route === routeId && !item.profileId);
    const fallbackFlash = routeId === 'openrouter' ? { price: FLASH_PRICE } : {};
    const base = recommended ? { ...recommended } : routeId === 'main' ? { route: 'main' }
        : { route: routeId, model: FALLBACK_MODEL[routeId], ...fallbackFlash, ...(routeId === 'desktop' ? { timeoutMs: JOBS[jobId].tier === 'quick' ? DESKTOP_TIMEOUT_MS : 60000 } : {}) };
    const name = String(model || '').trim();
    if (name && MODEL_ROUTES.includes(routeId) && name !== base.model) { base.model = name; delete base.price; }
    return base;
}

/** The model she is offered first for a route on a job: the recommended one. */
export const recommendedModel = (jobId, routeId) => routeEntry(jobId, routeId).model || '';

/**
 * What the Add menu offers a job: every route kind and every saved profile not already in its chain.
 * Returns [{ key, route, profileId?, label }]. The on-phone model shows for the judgment call only.
 */
export function addableRoutes(jobId) {
    const job = JOBS[jobId];
    if (!job) throw new Error('Unknown background job.');
    const taken = new Set(chainFor(jobId).map(entryKey));
    const named = ADDABLE_ROUTES.filter(id => (id !== 'phone' || job.judgment) && !taken.has(id)).map(id => ({ key: id, route: id, label: ROUTES[id].label }));
    const profiles = profileDetails().filter(p => !taken.has(`profile:${p.id}`)).map(p => ({ key: `profile:${p.id}`, route: 'override', profileId: p.id, label: `Saved profile: ${p.name}` }));
    return [...named, ...profiles];
}

/**
 * Add a route to the end of a job's own chain. option is an addableRoutes item; model names the model for a route that
 * needs one. Returns { ok, problem, chain }. A follower is refused until it has a list of its own.
 */
export function addRouteToChain(jobId, option, model = '') {
    if (!JOBS[jobId]) throw new Error('Unknown background job.');
    if (followedJob(jobId)) return { ok: false, problem: `${JOBS[jobId].label} follows ${JOBS[followedJob(jobId)].label}. Tap Edit routes first.`, chain: chainFor(jobId) };
    const chain = chainFor(jobId);
    const entry = option?.profileId ? { route: 'override', profileId: String(option.profileId) } : routeEntry(jobId, option?.route, model);
    if (entry.route === 'phone' && !JOBS[jobId].judgment) return { ok: false, problem: 'The on-phone model takes judgment calls only.', chain };
    if (entry.profileId && !profileDetails().some(p => p.id === entry.profileId)) return { ok: false, problem: 'That saved profile is not on this device.', chain };
    if (MODEL_ROUTES.includes(entry.route) && !String(entry.model || '').trim()) return { ok: false, problem: 'Name the model for this route.', chain };
    if (chain.some(item => entryKey(item) === entryKey(entry))) return { ok: false, problem: 'That route is already in this chain.', chain };
    const next = [...chain, entry];
    setJobChain(jobId, next);
    return { ok: true, problem: '', chain: chainFor(jobId) };
}

export const LAST_ROUTE_LINE = 'This job needs one route. Add another before you remove this one.';

/** Remove one step of a job's own chain. The last route stays: { ok: false, problem: LAST_ROUTE_LINE }. */
export function removeRouteFromChain(jobId, index) {
    if (!JOBS[jobId]) throw new Error('Unknown background job.');
    if (followedJob(jobId)) return { ok: false, problem: `${JOBS[jobId].label} follows ${JOBS[followedJob(jobId)].label}. Tap Edit routes first.`, chain: chainFor(jobId) };
    const chain = chainFor(jobId);
    if (chain.length <= 1) return { ok: false, problem: LAST_ROUTE_LINE, chain };
    if (!Number.isInteger(index) || index < 0 || index >= chain.length) return { ok: false, problem: 'No such route in this chain.', chain };
    setJobChain(jobId, chain.filter((_, i) => i !== index));
    return { ok: true, problem: '', chain: chainFor(jobId) };
}

/** A follower takes a copy of the chain it follows as its own, so she can change it there. Reset follows again. */
export function useOwnChain(jobId) {
    if (!JOBS[jobId]) throw new Error('Unknown background job.');
    setJobChain(jobId, chainFor(jobId));
    return chainFor(jobId);
}

/** How the Main API is billed: a local server, a NanoGPT plan, or a paid provider. */
export function mainCostClass() {
    const host = ctx();
    const api = String(host.mainApi || host.main_api || '');
    if (api === 'openai') {
        const cc = host.chatCompletionSettings || {};
        const source = String(cc.chat_completion_source || '');
        if (source === 'nanogpt') return 'plan';
        if (source === 'custom' && isLocalUrl(cc.custom_url)) return 'local';
        return 'paid';
    }
    const type = String(host.textCompletionSettings?.type || '');
    return ['openrouter', 'mancer', 'togetherai', 'infermaticai', 'dreamgen', 'featherless', 'huggingface'].includes(type) ? 'paid' : 'local';
}

/**
 * Where a route sends: { kind: 'profile', profileId, url } for a saved connection profile, { kind: 'direct', source }
 * for a saved key, { kind: 'main' }, { kind: 'phone' }, or null when nothing on this host can carry it.
 * entry.profileId is a per-operation override and always wins.
 */
export function resolveRoute(entry) {
    const def = ROUTES[entry.route];
    if (entry.profileId) {
        const profile = profileDetails().find(p => p.id === String(entry.profileId));
        return profile ? { kind: 'profile', profileId: profile.id, url: profile.url, api: profile.api, name: profile.name, model: profile.model } : null;
    }
    if (!def) return null;
    if (def.kind === 'main') return { kind: 'main' };
    if (def.kind === 'phone') return phoneModel ? { kind: 'phone' } : null;
    const found = detectRoutes()[entry.route];
    if (!found) return null;
    if (found.kind === 'profile') return { kind: 'profile', profileId: found.profileId, url: found.url, api: found.api, name: found.name };
    return found.local ? { kind: 'direct', source: found.source, url: found.url, local: true, name: found.name } : { kind: found.kind, source: found.source };
}

/** Sources that run a model server on this device or the local network, so a saved profile on one bills as local. */
const LOCAL_PROFILE_SOURCES = new Set(['ollama', 'koboldcpp', 'llamacpp', 'textgenerationwebui', 'oobabooga', 'tabby', 'vllm']);

/** How a saved profile chosen for one operation is billed, read from its source and address. */
export function profileCostClass(target) {
    const api = String(target?.api || '').toLowerCase();
    if (LOCAL_PROFILE_SOURCES.has(api) || (api === 'custom' && isLocalUrl(target?.url))) return 'local';
    return api === 'nanogpt' ? 'plan' : 'paid';
}

/** How one chain step is billed once resolved: the Main API follows the chat model, a named route its own class, a profile its source. */
export function stepCostClass(entry, target) {
    if (target?.kind === 'main') return mainCostClass();
    return ROUTES[entry?.route]?.cost || profileCostClass(target);
}

/**
 * B59: meter one call made outside runChain (a Fixed Main API or Connection Profile that a tap or an automatic function
 * sends to directly). A paid call reserves its estimate, is refused with CEILING_LINE at the ceiling (kind 'ceiling', no
 * request sent), and settles at the cost the provider reports, else the estimate. Free, plan and local calls pass through.
 */
export async function meterCall({ cost = 'paid', route = 'main', model = '', job = '', estimate = 0, chars = 0, statJob = '', profileId = '', tap = true, signal, label = '' } = {}, send) {
    // B67: a Fixed call has one route, so it always waits for its connection (the Main API, or the saved profile), in line
    // as a tap or as its job when an automatic trigger sent it.
    let target = null;
    if (profileId) { try { target = resolveRoute({ route: 'override', profileId }); } catch { /* the send reports it */ } }
    const key = profileId ? connectionKey({ route: 'override', profileId }, target) || `profile:${profileId}` : mainConnectionKey();
    const slot = await acquireConnection(key, { rank: rankFor(job, { tap }), waitMs: Infinity, job, label: label || statJob || job, signal });
    if (!slot) throw Object.assign(new Error('The request was cancelled while it waited for its connection.'), { name: 'AbortError' });
    try { return await meteredSend({ cost, route, model, job, estimate, chars, statJob }, send); }
    finally { slot.release(); }
}

async function meteredSend({ cost, route, model, job, estimate, chars, statJob }, send) {
    // B62: every request sent here is one entry in the request stats, under statJob (the function) when given; chars is
    // the prompt's length, for the estimate.
    const stat = (res, usd, ok) => recordRequest({ job: statJob || job, route, model, usage: res?.usage || null, inChars: chars,
        outChars: String(res?.raw ?? res?.text ?? '').length, usd, ok });
    if (cost !== 'paid') {
        let res;
        try { res = await send(); }
        catch (error) { stat(null, 0, false); throw error; }
        stat(res, 0, true);
        return res;
    }
    const reservation = reserveSpend({ route, estimate });
    if (!reservation) throw Object.assign(new Error(CEILING_LINE), { kind: 'ceiling' });
    let res;
    try { res = await send(); }
    catch (error) { releaseSpend(reservation); stat(null, 0, false); throw error; }
    const reported = Number.isFinite(res?.cost) ? res.cost : null;
    const usage = res?.usage || null;
    recordSpend({ route, model, cost: reported ?? estimate, basis: reported !== null ? 'usage' : 'unpriced', reservation, job,
        tokens: usage ? { in: Number(usage.prompt_tokens) || 0, out: Number(usage.completion_tokens) || 0 } : null });
    stat(res, reported ?? estimate, true);
    return res;
}

// How well a saved profile fits a route, so the best one is picked when several match. The desktop route prefers a
// profile on the tailnet with the resident model, since that one reaches the desktop from the phone at home and away.
const FIT = {
    desktop: p => (/^gemma4/i.test(p.model) ? 4 : 0) + (/^https?:\/\/(100\.|[^/]*\.ts\.net)/i.test(p.url) ? 2 : 0) + (/:11434\b/.test(p.url) ? 1 : 0),
};

/**
 * Find every route this host can carry, with no user action: each saved connection profile classified by its source
 * and address, a binding saved by hand where there is one, and the on-phone model once it is registered.
 * Returns { [routeId]: { kind, profileId?, name?, url?, source?, detected } }.
 */
// ---- B70: the desktop app's own Ollama ----
// Her desktop TauriTavern had no saved desktop connection, so the desktop route read "skipped, no connection here" while
// Ollama answered on 127.0.0.1:11434 beside it. On a desktop host the route is found there: one status request to this
// computer's own loopback address through SillyTavern (the list of models, no prompt), never any other address. A
// desktop host is TauriTavern on a computer (its host ABI, window.__TAURITAVERN__, and no phone user agent). Stock
// SillyTavern in a browser is left out, because a browser there cannot tell whether its server shares the computer with
// Ollama, and the test hosts run that way beside her own Ollama.
export const LOCAL_OLLAMA_URL = 'http://127.0.0.1:11434/v1';
const LOCAL_RECHECK_MS = 10 * 60 * 1000;
// B72: TauriTavern 2.4.0 sends nothing to a Custom address until its user trusts that address once, in a window of its
// own ("Allow custom endpoint?", Trust & Connect or Cancel; src-tauri .../commands/user_endpoint_access.rs). Its status
// and generate commands wait for that answer with no time limit, and one window left open holds every later Custom
// request behind it. That is why her desktop's look read "no answer (timed out)" while Ollama answered curl: the request
// never left TauriTavern. No other path reaches Ollama from the page there (Ollama refuses the page's origin,
// http://tauri.localhost; the app grants the page no HTTP plugin; its text-completions routes are not built). So the
// extension looks on its own only once a look has answered on this device, which means she trusted the address; before
// that the row asks her to tap Test, which looks with time to answer the window.
export const LOCAL_TRUST_MS = 120 * 1000;
const local = { found: null, probing: null, probedAt: 0, url: LOCAL_OLLAMA_URL, host: null, last: null, trusted: null };

/** Whether a look at this computer's Ollama has answered on this device, so TauriTavern trusts the address (B72). */
export function localOllamaTrusted() {
    if (local.trusted !== null) return local.trusted;
    return String(settings().routing?.localOllama?.url || '') === local.url;
}

function rememberLocalTrust(at) {
    if (local.trusted !== null) { local.trusted = true; return; }
    if (localOllamaTrusted()) return;
    routingSettings().localOllama = { url: local.url, at };
    saveSettings();
}
const localListeners = new Set();
const LOOPBACK = url => { try { return /^(127(?:\.\d+){3}|localhost|\[::1\])$/i.test(new URL(url).hostname); } catch { return false; } };

/** A step that reaches a server on a local address: a saved Custom profile, or the Ollama found on this computer. */
const localTarget = target => !!target && (target.kind === 'profile' || target.local === true) && isLocalUrl(target.url);

/** Whether this extension runs on a desktop host that may have its own Ollama. */
export function desktopHost(win = globalThis) {
    if (local.host !== null) return local.host;
    // B71: TauriTavern states its own platform (window.__TAURITAVERN_HOST__, kind 'desktop' or 'mobile'); it is read first.
    const identity = win.__TAURITAVERN_HOST__;
    if (identity && typeof identity === 'object' && (identity.kind === 'desktop' || identity.kind === 'mobile')) return identity.kind === 'desktop';
    const nav = win.navigator || {};
    const phone = !!nav.userAgentData?.mobile || /Android|iPhone|iPad|Mobile/i.test(String(nav.userAgent || ''));
    return !phone && !!win.__TAURITAVERN__ && typeof win.__TAURITAVERN__ === 'object';
}

/**
 * Tests: act as a desktop host whose Ollama answers at a loopback address (the mock). Any other address is refused.
 * trusted: true or false stands in for the saved record of an answered look (B72); null reads the saved record.
 */
export function useLocalOllama({ url = LOCAL_OLLAMA_URL, host = null, trusted = null } = {}) {
    if (!LOOPBACK(url)) throw new Error('The desktop app looks for Ollama on this computer only.');
    Object.assign(local, { url: String(url).replace(/\/+$/, ''), host, found: null, probing: null, probedAt: 0, last: null, trusted });
}

/** The Ollama found on this computer: { url, models, at }, or null. */
export const localOllama = () => (local.found ? { ...local.found, models: [...local.found.models] } : null);

/**
 * B71: what the last look for Ollama on this computer found: { ok, url, kind, message, models, at }, or null before the
 * first look (and always on a phone or in a browser host). The Background jobs rows read it, so a desktop row names the
 * detected address, or why the look failed, before any Test.
 */
export const localOllamaProbe = () => (local.last ? { ...local.last, models: [...local.last.models] } : null);

/** Hear each finished look for Ollama on this computer. Returns a function that stops listening. */
export function onLocalOllama(fn) {
    localListeners.add(fn);
    return () => localListeners.delete(fn);
}

/**
 * Look for Ollama on this computer: one status request to the loopback address, at most every 10 minutes unless forced
 * (Test). Resolves with localOllama(). Nothing is asked on a phone or in a browser host.
 */
export function detectLocalOllama({ force = false, timeoutMs = PROBE_MS, trustMs = LOCAL_TRUST_MS, clock = Date.now } = {}) {
    if (!desktopHost() || !LOOPBACK(local.url)) return Promise.resolve(null);
    if (local.probing) return local.probing;
    // B72: before a look has answered here, TauriTavern would open its trust window for a look she did not ask for, and
    // the look would hang behind it. Only Test (force) looks then, and it waits up to trustMs for her answer.
    const trusted = localOllamaTrusted();
    if (!force && !trusted) {
        if (!local.last) local.last = { ok: false, url: local.url, kind: 'untrusted', message: '', models: [], at: clock() };
        return Promise.resolve(null);
    }
    if (!force && clock() - local.probedAt < LOCAL_RECHECK_MS) return Promise.resolve(localOllama());
    local.probedAt = clock();
    local.probing = probeStatus({ chat_completion_source: 'custom', custom_url: local.url }, { timeoutMs: trusted ? timeoutMs : Math.max(timeoutMs, trustMs) })
        .then(probe => {
            local.found = probe.ok ? { url: local.url, models: [...(probe.models || [])], at: clock() } : null;
            const kind = probe.cancelled ? 'cancelled' : String(probe.kind || '');
            local.last = { ok: !!probe.ok, url: local.url, kind, message: String(probe.message || '').slice(0, 200), models: [...(probe.models || [])], at: clock(), trusted };
            if (probe.ok) rememberLocalTrust(clock());
            return localOllama();
        })
        .catch(error => {
            local.found = null;
            local.last = { ok: false, url: local.url, kind: 'silent', message: String(error?.message || error).slice(0, 200), models: [], at: clock() };
            return null;
        })
        .finally(() => {
            local.probing = null;
            for (const fn of [...localListeners]) { try { fn(localOllamaProbe()); } catch { /* a listener must not stop detection */ } }
        });
    return local.probing;
}

export function detectRoutes() {
    const profiles = profileDetails();
    const bindings = routingSettings().routes;
    const found = {};
    for (const [id, def] of Object.entries(ROUTES)) {
        if (def.kind === 'main') { found[id] = { kind: 'main', detected: true }; continue; }
        if (def.kind === 'phone') { if (phoneModel) found[id] = { kind: 'phone', detected: true }; continue; }
        if (def.kind === 'voice') continue;
        const bound = bindings[id]?.profileId && profiles.find(p => p.id === String(bindings[id].profileId));
        const fit = FIT[id] || (() => 0);
        const match = bound || profiles.filter(def.match).sort((a, b) => fit(b) - fit(a))[0];
        if (match) found[id] = { kind: 'profile', profileId: match.id, name: match.name, url: match.url, api: match.api, detected: !bound };
        else if (bindings[id]?.direct && def.source && typeof ctx().ChatCompletionService?.processRequest === 'function') found[id] = { kind: 'direct', source: def.source, detected: false };
    }
    // B70: no saved connection carries the desktop route; on a desktop host, this computer's own Ollama does.
    if (!found.desktop && desktopHost()) {
        if (local.found && typeof ctx().ChatCompletionService?.processRequest === 'function') {
            found.desktop = { kind: 'direct', source: 'custom', url: local.found.url, name: 'Ollama on this computer', detected: true, local: true };
        } else detectLocalOllama().catch(() => {});
    }
    return found;
}

// Listeners hear each finished chain: { job, background, ok, route, model, waiting, attempts }. Setup, Connections,
// Spend (B19) reads them for its fallback notices and per-route counts. A listener never stops a chain.
const chainListeners = new Set();

/** Hear every finished chain. Returns a function that stops listening. */
export function onChainResult(fn) {
    chainListeners.add(fn);
    return () => chainListeners.delete(fn);
}

/** Tell the listeners a background job finished. Chains call it; judgment calls (memory/decide.js) call it for theirs. */
export function reportChainResult(result) {
    for (const fn of chainListeners) { try { fn(result); } catch { /* a listener must not stop the job */ } }
}

const routeKey = (entry, target) => target?.profileId ? `${entry.route}:${target.profileId}` : entry.route;

// B70: one log entry per cycle of retries of a queued job. The queue runs one job at a time and names it here while its
// handler runs; a chain of that job's kind sent in the background writes into the entry its first try opened, with a
// count of retries, where each retry made an entry of its own before (about 40 in 20 minutes on her phone).
let jobCycle = null;
const cycleEntries = new Map();

/** Run fn as one try of a queued job: { key, kind, tries }. */
export async function withJobCycle(cycle, fn) {
    const before = jobCycle;
    jobCycle = cycle && cycle.key ? cycle : null;
    try { return await fn(); } finally { jobCycle = before; }
}

function cycleEntry(job, background, { what, sent, details }) {
    const cycle = background && jobCycle && (jobCycle.kind === job || JOBS[job]?.chain === jobCycle.kind) ? jobCycle : null;
    if (!cycle) return addLog({ what, details, sent });
    const open = cycle.tries > 0 ? cycleEntries.get(cycle.key) : null;
    if (open && logEntries().includes(open)) {
        const retries = cycle.tries;
        updateLog(open, { what: `${what}, ${retries} ${retries === 1 ? 'retry' : 'retries'}`, ok: null, status: '', result: '', retries, sent,
            details: [`Retry ${retries} at ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. ${details.join(' ')}`] });
        return open;
    }
    const entry = addLog({ what, details, sent });
    cycleEntries.set(cycle.key, entry);
    if (cycleEntries.size > 60) cycleEntries.delete(cycleEntries.keys().next().value);
    return entry;
}

const TYPES = { object: v => v && typeof v === 'object' && !Array.isArray(v), array: Array.isArray, string: v => typeof v === 'string',
    number: v => typeof v === 'number' && Number.isFinite(v), integer: Number.isInteger, boolean: v => typeof v === 'boolean', null: v => v === null };

/** Check a value against the parts of JSON Schema the extension's schemas use. Returns the first problem, or ''. */
export function schemaProblem(value, schema, path = 'answer') {
    if (!schema || typeof schema !== 'object') return '';
    const types = [].concat(schema.type || []);
    if (types.length && !types.some(type => TYPES[type]?.(value))) return `${path} should be ${types.join(' or ')}`;
    if (Array.isArray(schema.enum) && !schema.enum.includes(value)) return `${path} should be one of ${schema.enum.map(v => JSON.stringify(v)).join(', ')}`;
    if (TYPES.object(value)) {
        for (const key of schema.required || []) if (!Object.hasOwn(value, key)) return `${path} is missing ${key}`;
        for (const [key, sub] of Object.entries(schema.properties || {})) {
            if (Object.hasOwn(value, key)) {
                const problem = schemaProblem(value[key], sub, `${path}.${key}`);
                if (problem) return problem;
            }
        }
    }
    if (Array.isArray(value) && schema.items) {
        for (const [index, item] of value.entries()) {
            const problem = schemaProblem(item, schema.items, `${path}[${index}]`);
            if (problem) return problem;
        }
    }
    return '';
}

const allowsNull = schema => [].concat(schema?.type || []).includes('null') || (Array.isArray(schema?.enum) && schema.enum.includes(null));

/**
 * B70: real models send null for an empty optional field (NanoGPT's deepseek sent `"mind": null`). A null in an optional
 * property whose schema does not take null reads as empty: '' for a string, [] for an array, and left out for a number,
 * an enum or an object, which the readers treat as not given. A null in a required property stays, so the check names it.
 * Changes the parsed value in place and returns it.
 */
export function emptyNulls(value, schema) {
    if (!schema || typeof schema !== 'object' || !value || typeof value !== 'object') return value;
    if (Array.isArray(value)) {
        if (schema.items) for (const item of value) emptyNulls(item, schema.items);
        return value;
    }
    const required = new Set(schema.required || []);
    for (const [key, sub] of Object.entries(schema.properties || {})) {
        if (!Object.hasOwn(value, key)) continue;
        if (value[key] !== null || required.has(key) || allowsNull(sub)) { emptyNulls(value[key], sub); continue; }
        const types = [].concat(sub?.type || []);
        if (types.includes('string') && !Array.isArray(sub.enum)) value[key] = '';
        else if (types.includes('array')) value[key] = [];
        else delete value[key];
    }
    return value;
}

/** The answer's problem against the schema after optional nulls read as empty, or ''. Every schema reader goes through it. */
export function schemaAnswerProblem(value, schema) {
    return schemaProblem(emptyNulls(value, schema), schema);
}

/**
 * Read a schema answer from text: the first JSON value in it, checked against the schema. schema.read, when given, is the
 * schema code checks against; providers get schema.value (capture sends the strict form and reads the plain one, MB3).
 */
export function readSchemaAnswer(text, schema) {
    const value = parseJson(text, { object: schema?.value?.type === 'object' });
    if (value === null) return { value: null, problem: 'The answer held no JSON.' };
    const problem = schemaAnswerProblem(value, schema?.read || schema?.value);
    return { value, problem: problem ? `The JSON does not match the schema: ${problem}.` : '' };
}

const schemaInstruction = schema => `Answer with one JSON value and nothing else. It matches this JSON schema:\n${JSON.stringify(schema.value)}`;

/**
 * A schema answer through a route that cannot carry a schema (the Main API): the schema goes in the system prompt,
 * the answer is read with parseJson, and one repair request sends the problem and the first answer back.
 */
export async function askWithSchemaInPrompt(send, { system = '', user = '', schema, tokens, signal }) {
    const withSchema = [system, schemaInstruction(schema)].filter(Boolean).join('\n\n');
    const first = await send({ system: withSchema, user, tokens, signal });
    const firstRead = readSchemaAnswer(first.text, schema);
    if (!firstRead.problem) return { ...first, value: firstRead.value, repaired: false };
    const repairUser = `${user}\n\nYour previous answer:\n${first.text}\n\n${firstRead.problem} Send the corrected JSON only.`;
    const second = await send({ system: withSchema, user: repairUser, tokens, signal });
    const secondRead = readSchemaAnswer(second.text, schema);
    if (secondRead.problem) throw Object.assign(new Error(`${secondRead.problem} The repair request did not fix it.`), { kind: 'invalid', partialText: second.text });
    return { ...second, value: secondRead.value, repaired: true, firstText: first.text };
}

function classify(error, timedOut) {
    if (timedOut) return 'timeout';
    const text = String(error?.message || error || '');
    if (error?.kind) return error.kind;
    if (/\b429\b|rate.?limit|too many requests|quota/i.test(text)) return 'rate-limit';
    if (/safety|blocked|prohibited|refus|content.?filter|policy/i.test(text)) return 'refusal';
    if (/fetch failed|failed to fetch|network|ECONN|ENOTFOUND|unreachable|not ok|\b50[234]\b|status 5\d\d|unavailable/i.test(text)) return 'down';
    return 'error';
}

// B71's words for a rate limit that names a quota or plan limit: the account is used up, which no wait of a minute fixes.
const QUOTA = /quota|usage limit|limit exceeded|limit reached|included [\w\s]*limit|insufficient (credit|balance|funds)|out of credits|credits? (are |is )?exhausted|billing|(daily|weekly|monthly) (limit|cap)/i;
// B72: a limit per minute or per second is a short rate limit even when its words say "quota" or "limit exceeded"
// (Google's "GenerateRequestsPerMinute", OpenRouter's "Rate limit exceeded: free-models-per-min"), unless they also name a
// day, week or month. A bare "Rate limit exceeded" is a short one too, unless it names a longer period, credits or a plan.
const SHORT_LIMIT = /per[\s_-]?(second|minute)|per[\s_-]?(sec|min)\b|\b(rpm|tpm)\b|(requests?|tokens?) per minute/i;
const LONG_PERIOD = /per[\s_-]?(day|week|month)|\b(day|daily|week|weekly|month|monthly)\b/i;
const ACCOUNT_WORDS = /credits?\b|\bplan\b|subscription|billing|balance|funds/i;

/**
 * B72: whether a rate limit's words name a usage limit (a weekly plan quota, a daily free allowance, an empty balance).
 * The one test the chain and the bar note share: such a 429 sets its route aside at once, where a short "busy" 429 rests
 * its connection (B67), and the note reads "hit its usage limit" where the other reads "was busy".
 */
export function isUsageLimit(text) {
    const s = String(text || '');
    if (!QUOTA.test(s)) return false;
    if (SHORT_LIMIT.test(s) && !LONG_PERIOD.test(s)) return false;
    if (/rate.?limit exceeded/i.test(s) && !LONG_PERIOD.test(s) && !ACCOUNT_WORDS.test(s)) return false;
    return true;
}

const BREAKS = new Set(['timeout', 'down', 'rate-limit']);
// B67: a rate-limited step is sent again at most this many times before its job moves on.
export const MAX_RESENDS = 3;
const waitWords = ms => (ms < 60000 ? `${Math.max(1, Math.round(ms / 1000))} s` : `${Math.round(ms / 60000)} min`);
export const UNUSABLE_CAP = 4000;

// B64: what each answer that could not be used said, for the log's "What came back", one block per answer, labelled
// with its attempt and whether it was the first answer or the repair request's.
function unusableLines(n, base, answered) {
    const kinds = ['first answer', 'repair answer'];
    return answered.map((res, index) => {
        const text = String(res?.raw ?? res?.text ?? '');
        const shown = text.length > UNUSABLE_CAP ? `${text.slice(0, UNUSABLE_CAP)}\n[${text.length - UNUSABLE_CAP} more characters left out]` : text;
        return `Attempt ${n}, ${base.label}${base.model ? ` (${base.model})` : ''}, ${kinds[index] || `answer ${index + 1}`}:\n${shown || '(empty)'}`;
    });
}
const OUTCOME_TEXT = { timeout: 'timed out', down: 'did not answer', 'rate-limit': 'was rate limited', refusal: 'refused', invalid: 'returned an answer that could not be used', error: 'failed' };

// B66 (from B68): why the model stopped, as the provider reports it, in three words the log and catch-up read: 'length'
// (cut off at the token limit), 'stop' (it finished) and 'content filter' (the provider withheld it). Gemini's own names
// arrive through SillyTavern as the OpenAI ones; both are read.
export function finishWord(finish) {
    const text = String(finish || '').trim().toLowerCase();
    if (!text) return '';
    if (/^(length|max_tokens|max_output_tokens|model_length)$/.test(text)) return 'length';
    if (/content_filter|safety|recitation|blocklist|prohibited/.test(text)) return 'content filter';
    if (/^(stop|end_turn|stop_sequence|eos|tool_calls|function_call)$/.test(text)) return 'stop';
    return text;
}
export const CUT_OFF = 'cut off at the token limit';

/** A refused schema form, as its own line in the receipt and the route log (B65 retries, B66). */
export const retryLine = (base, retry) => `Attempt ${base.n} of ${base.of}, sent again: ${base.label}${base.model ? ` (${base.model})` : ''} refused ${FORM_TEXT[retry.form] || 'the schema'}: ${wholeSentences(String(retry.reason || ''), 300)}.`;

/** The schema forms refused on the way to the answers a step got (askFull's retries, B65). */
const retriesOf = answered => answered.flatMap(res => (Array.isArray(res?.retries) ? res.retries : []));

function timed(promise, ms, controller) {
    let timer;
    const limit = new Promise((_, reject) => {
        timer = setTimeout(() => {
            controller.abort(new Error('The route ran past its time limit.'));
            reject(Object.assign(new Error('The route ran past its time limit.'), { timedOut: true }));
        }, ms);
    });
    return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

/**
 * Run one job on a chain. Returns { ok, value, text, route, model, attempts, waiting, reason }.
 * value is the parsed schema answer when a schema is given, else the text. waiting is true when no route can take the
 * job now and a paid route was skipped at the spend ceiling, so the job waits for a free or local route.
 * Every paid step counts against the ceiling (B59). background: a call no tap started; it decides the receipt words and
 * the route notices, and a tapped call refused at the ceiling reads CEILING_LINE. clock: test hook for time. statJob: the
 * name each request goes under in the request stats (B62), when it is not the job (a function of Setup, Connections).
 */
export async function runChain(chain, { job = 'capture', system = '', user = '', schema = null, tokens = 800, signal, background = true,
    toolName = 'commit_memory_ops', label = '', probeMs = PROBE_MS, clock = Date.now, onAttempt, statJob = '', replies = [], tap = false, busy = '' } = {}) {
    const def = JOBS[job] || { tier: 'quick', label: job };
    // B67: a call no tap started is a background job and takes its job's choice for a busy connection; a tapped call (a
    // tapped function, a help question, a tapped outline) waits 5 s unless its own setting (busy) says otherwise.
    const tapped = !!tap || !background;
    // The whole extension is off: nothing the extension starts by itself reaches a model. A call the user taps for still goes.
    if (!tapped && settings().enabled === false) return { ok: false, value: null, text: '', route: '', model: '', attempts: [], waiting: false, off: true, reason: EXTENSION_OFF };
    const busyChoice = BUSY_CHOICES.includes(busy) ? busy : tapped ? 'tap' : jobBusyChoice(job);
    const rank = rankFor(job, { tap: tapped });
    // A job whose later routes are all missing here, or set aside, has only this route left, so it always waits for it.
    const onlyRouteLeft = index => !chain.slice(index + 1).some(later => {
        if (ROUTES[later.route]?.judgmentOnly && !def.judgment) return false;
        let found = null;
        try { found = resolveRoute(later); } catch { return false; }
        return !!found && !(healthOf(routeKey(later, found)).downUntil > clock());
    });
    const tier = TIERS[def.tier] || TIERS.quick;
    const of = chain.length;
    const attempts = [];
    const entry = cycleEntry(job, background, { what: label || `${def.label} (background)`, details: [`Route chain of ${of} for ${def.label}, ${tier.label} tier.`], sent: system ? `${system}\n\n${user}` : user });
    let ceilingSkipped = false;
    const unusable = [];
    // B66: the chat and the replies a job ran for, so the reply marker can name the route that answered on that reply.
    let chatId = '';
    try { chatId = String(ctx().getCurrentChatId?.() || ''); } catch { /* no chat open */ }
    const report = result => reportChainResult({ ...result, label: label || def.label, chatId, replies: Array.isArray(replies) ? replies.filter(Number.isInteger) : [], statJob, at: clock() });
    const note = attempt => {
        attempt.at = clock();
        const retryReceipts = [];
        for (const retry of attempt.retries || []) {
            const detail = retry.effort
                ? `Attempt ${attempt.n} of ${of}: ${attempt.label} refused ${effortRetryWords(retry)}`
                : retryLine(attempt, retry);
            updateLog(entry, { details: [detail] });
            if (retry.effort) retryReceipts.push(detail);
        }
        attempts.push(attempt);
        // B72: a rate limit whose words name a usage limit reads "hit its usage limit", as the bar note does.
        const failed = attempt.outcome === 'rate-limit' && attempt.usageLimit ? 'hit its usage limit' : OUTCOME_TEXT[attempt.outcome] || 'failed';
        const effort = attempt.effort ? ` with ${reasoningWords(attempt.effort)}` : '';
        const line = `Attempt ${attempt.n} of ${of}: ${attempt.label}${attempt.model ? ` (${attempt.model})` : ''} ${attempt.outcome === 'completed' ? `answered${effort}` : attempt.outcome === 'skipped' ? `skipped, ${attempt.reason}` : `${failed}: ${attempt.reason}`}${attempt.ms != null ? ` in ${(attempt.ms / 1000).toFixed(1)} s` : ''}${attempt.cost ? `, US$${attempt.cost.toFixed(4)}` : ''}.`;
        const receipt = attempt.diagnosis ? `${line} ${attempt.diagnosis}` : line;
        attempt.receipt = [...retryReceipts, receipt].join('\n');
        updateLog(entry, { details: [receipt] });
        try { onAttempt?.(attempt); } catch { /* a listener must not stop the chain */ }
    };
    // B71: a chain that stops on an unexpected error still closes its log entry, so no entry reads Running forever.
    try {
        chainLoop: for (const [index, item] of chain.entries()) {
            if (signal?.aborted) break;
            const n = index + 1;
            const route = ROUTES[item.route] || {};
            const base = { n, of, route: item.route, label: route.label || (item.profileId ? 'Saved connection profile' : item.route), model: item.model || '', ...(item.profileId ? { profileId: String(item.profileId) } : {}) };
            if (route.judgmentOnly && !def.judgment) { note({ ...base, outcome: 'skipped', reason: 'the on-phone model takes judgment calls only' }); continue; }
            const target = resolveRoute(item);
            if (!target) { note({ ...base, outcome: 'skipped', reason: 'no connection here carries this route' }); continue; }
            const key = routeKey(item, target);
            const state = healthOf(key);
            const now = clock();
            if (state.downUntil > now) { note({ ...base, outcome: 'skipped', reason: `down until ${untilText(state.downUntil)}`, ...(state.cause ? { cause: { ...state.cause } } : {}) }); continue; }
            if (item.warmOnly && now - state.lastOk > WARM_MS) { note({ ...base, outcome: 'skipped', reason: 'the desktop is cold and someone is waiting' }); continue; }
            const conn = connectionKey(item, target);
            // A rate limit rests this step's model on its connection; other models on the same server go ahead.
            const restModel = item.model || target.model || '';
            const pause = restModel && !conn.endsWith(restModel) ? `${conn}#${restModel}` : conn;
            const restName = `${connectionName(conn)}${pause !== conn ? ` (${restModel})` : ''}`;
            for (let resend = 0; ; resend++) {
                if (!tapped && localTarget(target)) {
                    let toldDesk = false;
                    while (await deskDrawing()) {
                        if (!toldDesk) { toldDesk = true; updateLog(entry, { details: ['Waiting for the image desk, which is drawing: pictures go before background jobs. The time limit starts when it is sent.'] }); }
                        await new Promise(r => setTimeout(r, DESK_POLL_MS));
                        if (signal?.aborted) break chainLoop;
                    }
                }
                const paid = stepCostClass(item, target) === 'paid';
                const estimate = paid ? catalogCost(item.price, Math.ceil((system.length + user.length) / 4), tokens) ?? 0 : 0;
                if (paid && !canSpend(estimate)) { ceilingSkipped = true; note({ ...base, outcome: 'skipped', reason: 'the monthly spend ceiling is reached' }); continue chainLoop; }
                // B67: the step takes a slot on its connection before anything is sent. Its time limit starts when it is sent, so
                // time in line never counts. A busy connection makes it wait or move on, as its job or function is set.
                const waitMs = onlyRouteLeft(index) ? Infinity : waitFor(busyChoice);
                let told = false;
                const slot = await acquireConnection(conn, { pause, rank, waitMs, job, label: label || def.label, chatId, signal,
                    onPlace: place => { if (told) return; told = true; updateLog(entry, { details: [`Waiting for ${connectionName(conn)}: ${ordinal(place)} in line. The time limit starts when it is sent.`] }); } });
                if (!slot) {
                    if (signal?.aborted) break chainLoop;
                    note({ ...base, outcome: 'skipped', busy: true, reason: `${connectionName(conn)} is ${busyText(conn, pause)}, so the job moved on${waitMs > 0 ? ` after ${Math.round(waitMs / 1000)} s in line` : ' at once'}` });
                    continue chainLoop;
                }
                // Switched off while this job stood in line, or between two of its tries: it gives the slot back and sends nothing.
                if (!tapped && settings().enabled === false) {
                    slot.release();
                    updateLog(entry, { ok: false, status: 'Waiting', result: EXTENSION_OFF });
                    return { ok: false, value: null, text: '', route: '', model: '', attempts, waiting: false, off: true, reason: EXTENSION_OFF };
                }
                if (slot.waitedMs >= 50) updateLog(entry, { details: [`Waited ${(slot.waitedMs / 1000).toFixed(1)} s in line for ${connectionName(conn)}.`] });
                let again = false;
                try {
                    // A local route is probed before it is used, so a desktop that is off costs at most the probe's limit.
                    if (localTarget(target) && now - state.probedAt > PROBE_FRESH_MS && now - state.lastOk > PROBE_FRESH_MS) {
                        const started = clock();
                        const probe = await probeStatus({ chat_completion_source: 'custom', custom_url: String(target.url) }, { timeoutMs: probeMs, signal });
                        state.probedAt = clock();
                        if (!probe.ok) {
                            state.downUntil = clock() + DOWN_MS;
                            state.reason = 'probe';
                            // B64: the receipt, the route health line and the fallback note say why, as far as RI can tell.
                            state.diagnosis = diagnoseLocal(probe.kind, target.url);
                            note({ ...base, outcome: 'down', reason: `no answer to the ${Math.round(probeMs / 1000)} s probe; skipped for 10 minutes`, ms: clock() - started, diagnosis: state.diagnosis });
                            continue chainLoop;
                        }
                    }
                    const reservation = paid ? reserveSpend({ route: item.route, estimate }) : null;
                    if (paid && !reservation) { ceilingSkipped = true; note({ ...base, outcome: 'skipped', reason: 'the monthly spend ceiling is reached' }); continue chainLoop; }
                    // B70: a background job asks for reasoning off (NanoGPT's lowest step, "min"); a tapped call keeps its tier's effort.
                    // B71: a background step on the Main API asks for reasoning off too, set on its one request (st.js mainEffortHook),
                    // so her preset's reasoning no longer spends a Writer job's budget; a tapped call there keeps her preset.
                    const effort = item.route === 'desktop' || localTarget(target) ? 'none'
                        : item.effort ?? (target.kind === 'phone' ? '' : target.kind === 'main' ? (background ? 'none' : '') : background ? 'none' : tier.effort);
                    const mode = item.mode || (item.caps?.schema === false ? (item.caps?.tools ? 'tool' : 'prompt') : 'schema');
                    // B70: a model that reasons anyway counts its reasoning against the same output limit, so the step asks for the
                    // answer's tokens plus room for reasoning. The spend estimate stays on the answer's tokens.
                    const budget = target.kind === 'phone' ? tokens : outputBudget(tokens);
                    const SPENT_REASONING = `The model spent its budget reasoning: ${budget} output tokens went to reasoning and no answer came back.`;
                    const localStep = item.route === 'desktop' || localTarget(target);
                    const limitMs = localStep && background && !def.judgment ? Math.max(item.timeoutMs || 0, DESKTOP_BACKGROUND_MS)
                        : item.timeoutMs || (item.route === 'desktop' ? DESKTOP_TIMEOUT_MS : CLOUD_TIMEOUT_MS);
                    const controller = new AbortController();
                    const stop = () => controller.abort(signal?.reason);
                    signal?.addEventListener?.('abort', stop, { once: true });
                    const started = clock();
                    // Every answer the provider sent back on this step, so each paid request is billed once, a repair request and an
                    // answer that could not be used included (B59).
                    const answered = [];
                    const refusedEfforts = [];
                    // What one answered request cost: the provider's figure, else the catalog price for its usage, else the estimate.
                    const priceOf = res => {
                        const usage = res?.usage || {};
                        const fromCatalog = catalogCost(item.price, Number(usage.prompt_tokens) || 0, Number(usage.completion_tokens) || 0);
                        const reported = Number.isFinite(res?.cost) ? res.cost : null;
                        const usd = reported ?? (res?.usage ? fromCatalog : null) ?? estimate;
                        const basis = reported !== null ? 'usage' : res?.usage && fromCatalog !== null ? 'catalog' : item.price ? 'catalog' : 'unpriced';
                        return { usd, basis };
                    };
                    const send = async ({ system: s, user: u, tokens: t }) => {
                        const beforeSend = () => {
                            if (!tapped && settings().enabled === false) throw Object.assign(new Error(EXTENSION_OFF), { off: true });
                        };
                        beforeSend();
                        let res;
                        // B62: every request this step sends is one entry in the request stats, answered or not, free or paid.
                        const stat = (answer, ok) => recordRequest({ job: statJob || job, route: item.route, model: item.model || '', usage: answer?.usage || null,
                            inChars: String(s || '').length + String(u || '').length, outChars: String(answer?.raw ?? answer?.text ?? '').length,
                            usd: paid && answer ? priceOf(answer).usd : 0, ok });
                        const onEffortRetry = retry => { refusedEfforts.push(retry); stat(null, false); };
                        try {
                            if (target.kind === 'phone') res = await phoneModel({ system: s, user: u, schema, tokens: t, signal: controller.signal });
                            else if (target.kind === 'main') res = await askFull({ system: s, user: u, tokens: t, signal: controller.signal, ...(effort ? { effort } : {}), beforeSend, onEffortRetry });
                            else res = await askFull({ system: s, user: u, tokens: t, signal: controller.signal, model: item.model || '', effort, beforeSend, onEffortRetry,
                                ...(target.kind === 'profile' ? { profileId: target.profileId } : { source: target.source, ...(target.local ? { customUrl: target.url } : {}) }),
                                ...(schema && mode !== 'prompt' ? { schema, mode, toolName } : {}) });
                        } catch (error) {
                            if (!error?.off) stat(null, false);
                            throw error;
                        }
                        stat(res, true);
                        answered.push(res);
                        return res;
                    };
                    // Record each answered request at the provider's cost, else the catalog price, else the estimate. A request that
                    // timed out keeps its estimate as spent. Returns the total. The reservation settles with the first record.
                    const bill = ({ timedOut = false } = {}) => {
                        let total = 0, held = reservation;
                        const record = (cost, basis, tokens = null) => {
                            recordSpend({ route: item.route, model: item.model || '', cost, basis, reservation: held, job, tokens });
                            held = '';
                            total += cost;
                        };
                        for (const res of answered) {
                            const usage = res?.usage || {};
                            const { usd, basis } = priceOf(res);
                            record(usd, basis, res?.usage ? { in: Number(usage.prompt_tokens) || 0, out: Number(usage.completion_tokens) || 0 } : null);
                        }
                        if (timedOut) record(estimate, 'reserved');
                        if (held) releaseSpend(held);
                        return total;
                    };
                    try {
                        const work = (async () => {
                            if (schema && (target.kind === 'main' || mode === 'prompt')) return askWithSchemaInPrompt(send, { system, user, schema, tokens: budget, signal: controller.signal });
                            const res = await send({ system, user, tokens: budget });
                            if (/content_filter|safety/i.test(String(res.finish || ''))) throw Object.assign(new Error('The provider withheld the answer.'), { kind: 'refusal' });
                            if (!String(res.text || '').trim() && !res.value) throw Object.assign(new Error(res.thinking ? SPENT_REASONING : 'The answer was empty.'), { kind: 'refusal' });
                            if (!schema) return { ...res, value: res.text };
                            if (res.value !== undefined && res.value !== null && target.kind === 'phone') return res;
                            const read = readSchemaAnswer(res.text, schema);
                            if (read.problem) throw Object.assign(new Error(read.problem), { kind: 'invalid', partialText: res.text });
                            return { ...res, value: read.value };
                        })();
                        const res = await timed(work, limitMs, controller);
                        const ms = clock() - started;
                        state.lastOk = clock();
                        state.downUntil = 0;
                        state.diagnosis = '';
                        state.fails = 0;
                        state.rateHits = 0;
                        const usd = paid ? bill() : 0;
                        note({ ...base, outcome: 'completed', reason: '', ms, cost: usd, finish: finishWord(answered.at(-1)?.finish), effort: res.effort, retries: retriesOf(answered) });
                        const got = res.raw || res.text || '';
                        updateLog(entry, { ok: true, result: `Answered on attempt ${n} of ${of}.`, got: unusable.length ? [...unusable, `Attempt ${n} answered:\n${got}`].join('\n\n') : got });
                        report({ job, background, ok: true, route: item.route, model: item.model || '', ...(base.profileId ? { profileId: base.profileId } : {}), waiting: false, attempts });
                        return { ok: true, value: res.value, text: res.text, route: item.route, model: item.model || '', attempts, waiting: false, reason: '' };
                    } catch (error) {
                        // Stopped by the off switch: what was already answered is billed, no route is blamed, and the job says why.
                        if (error?.off) {
                            if (paid && reservation) bill();
                            updateLog(entry, { ok: false, status: 'Waiting', result: EXTENSION_OFF });
                            return { ok: false, value: null, text: '', route: '', model: '', attempts, waiting: false, off: true, reason: EXTENSION_OFF };
                        }
                        const ms = clock() - started;
                        const cancelled = signal?.aborted;
                        const outcome = cancelled ? 'cancelled' : classify(error, error?.timedOut);
                        // A provider may bill a request that timed out, and bills one whose answer came back unusable.
                        if (paid && reservation) bill({ timedOut: outcome === 'timeout' });
                        let diagnosis = '';
                        // B64: a local server that answered its probe (or a job) in the last minute and then ran past the limit is
                        // slow on this request, not down: this job moves on and the next job still tries it.
                        const deskDrew = outcome === 'timeout' && localStep && !cancelled && await deskDrawing();
                        const slowNotDown = outcome === 'timeout' && localStep && (deskDrew || Math.max(state.probedAt, state.lastOk) >= started - PROBE_FRESH_MS);
                        if (deskDrew && resend < MAX_RESENDS) again = true;
                        const mainStep = target.kind === 'main';
                        let mainNote = '';
                        // B67: a rate limit rests the connection where it used to set the route aside for 10 minutes. With a
                        // stated wait (Retry-After or the provider's retry delay) the connection rests that long and the step
                        // is sent again; with none it rests 30 s, then 60 s, and a third rate limit in a row sets it aside.
                        let rateNote = '', rateHandled = false;
                        // B72: a rate limit whose words name a usage limit (her NanoGPT weekly quota) is used up for days, so
                        // resting 30 s and 60 s only sent the same request to it again and kept the job from its next route.
                        const usageLimit = outcome === 'rate-limit' && !cancelled && isUsageLimit(String(error?.message || error));
                        if (outcome === 'rate-limit' && !cancelled) {
                            const stated = retryAfterMs(error);
                            // This job sends again after the rest only when it would wait that long for its connection
                            // anyway (its choice for a busy connection); else it moves on now and the rest holds for later jobs.
                            const rest = (ms) => {
                                pauseConnection(pause, queueClock() + ms, 'rate limited');
                                again = resend < MAX_RESENDS && waitMs >= ms;
                                return again ? 'then sends again' : resend < MAX_RESENDS ? 'while this job moves on' : `while this job moves on, having sent it again ${MAX_RESENDS} times`;
                            };
                            if (stated && stated <= DOWN_MS) {
                                rateHandled = true;
                                const word = rest(stated);
                                rateNote = `; the provider asked for a wait of ${waitWords(stated)}, so ${restName} rests that long ${word}`;
                            } else if (stated) {
                                rateHandled = true;
                                state.downUntil = clock() + stated;
                                state.reason = outcome;
                                rateNote = `; the provider asked for a wait of ${waitWords(stated)}, so it is skipped until ${untilText(state.downUntil)}`;
                            } else if (usageLimit) {
                                // A stated wait still wins above (a per-minute quota that says "retry in 40s" rests and sends
                                // again). With none, the route is set aside at once for its usual time (the Main API its
                                // 60 s pause, B70), and this job moves on down its chain in the same run.
                                rateHandled = true;
                                state.downUntil = clock() + (mainStep ? MAIN_PAUSE_MS : DOWN_MS);
                                state.reason = outcome;
                                state.rateHits = 0;
                                state.fails = 0;
                                rateNote = mainStep ? `; it pauses until ${untilText(state.downUntil)} and the job moves on`
                                    : '; it is skipped for 10 minutes and the job moves on';
                            } else if (!mainStep) {
                                rateHandled = true;
                                state.rateHits = (state.rateHits || 0) + 1;
                                if (state.rateHits <= rateBackoffMs().length) {
                                    const ms = rateBackoffMs()[state.rateHits - 1];
                                    const word = rest(ms);
                                    rateNote = `; no wait was stated, so ${restName} rests ${waitWords(ms)} ${word}`;
                                } else {
                                    state.downUntil = clock() + DOWN_MS;
                                    state.reason = outcome;
                                    state.rateHits = 0;
                                    rateNote = `; rate limited ${rateBackoffMs().length + 1} times in a row, so it is skipped for 10 minutes`;
                                }
                            }
                        }
                        if (rateHandled) state.diagnosis = '';
                        else if (mainStep && !cancelled) {
                            // B70: the Main API is never set aside by one failure; three in a row pause it for 60 s at most.
                            state.fails = (state.fails || 0) + 1;
                            if (state.fails >= MAIN_FAILS_IN_A_ROW) {
                                state.downUntil = clock() + MAIN_PAUSE_MS;
                                state.reason = outcome;
                                state.fails = 0;
                                mainNote = `; ${MAIN_FAILS_IN_A_ROW} failures in a row, so it pauses until ${untilText(state.downUntil)}`;
                            } else mainNote = '; the next job tries it again';
                        } else if (BREAKS.has(outcome) && !slowNotDown) {
                            state.downUntil = clock() + DOWN_MS;
                            state.reason = outcome;
                            // A local server that stopped answering mid-job reads the same way as a failed probe (B64).
                            if (outcome !== 'rate-limit' && localTarget(target)) {
                                const refused = outcome === 'down' && /\b5\d\d\b|refused|status/i.test(String(error?.message || error));
                                diagnosis = diagnoseLocal(refused ? 'refused' : 'silent', target.url);
                            }
                            state.diagnosis = diagnosis;
                        }
                        if (answered.some(res => res)) unusable.push(...unusableLines(n, base, answered));
                        // B66 (from B68): an answer the model ran out of room for says so, where it read "held no JSON" before.
                        const finish = finishWord(error?.finish || answered.at(-1)?.finish);
                        let message = wholeSentences(String(error?.message || error), 600);
                        if (finish === 'length' && outcome === 'invalid') message = `The answer was ${CUT_OFF}: ${message.charAt(0).toLowerCase()}${message.slice(1)}`;
                        // B71: SillyTavern's words for an empty Main API answer, which a reasoning model gives when its reasoning takes
                        // the whole output limit.
                        if (mainStep && /^No message generated\.?$/i.test(message.trim())) message = 'No message generated: the answer came back empty, as it does when a reasoning model spends its whole output limit reasoning';
                        // B71: what set the route aside, so a later job that skips it can say why (a usage limit reads apart from a busy route).
                        if (!cancelled && state.downUntil > clock()) state.cause = { outcome, reason: message.slice(0, 300) };
                        const retries = [...retriesOf(answered), ...(Array.isArray(error?.retries) ? error.retries : [])];
                        if (outcome === 'timeout') retries.push(...refusedEfforts.filter(retry => !retries.includes(retry)));
                        note({ ...base, outcome, reason: deskDrew ? `${message.replace(/\.$/, '')}; the image desk was drawing, so ${again ? 'it waits for the desk and sends again' : 'this job moves on and the route stays in use'}`
                            : slowNotDown ? `${message.replace(/\.$/, '')}; it answered its probe, so only this job moves on`
                            : mainNote || rateNote ? `${message.replace(/\.$/, '')}${rateNote || mainNote}` : message, ms, diagnosis,
                            ...(usageLimit ? { usageLimit: true } : {}),
                            ...(finish ? { finish } : {}), retries });
                        if (cancelled) break chainLoop;
                    } finally {
                        signal?.removeEventListener?.('abort', stop);
                    }
                } finally {
                    slot.release();
                }
                if (!again) break;
            }
        }
    } catch (error) {
        updateLog(entry, { ok: false, status: 'Failed', result: `Stopped on an error: ${wholeSentences(String(error?.message || error), 300)}` });
        throw error;
    }
    const waiting = ceilingSkipped && !signal?.aborted;
    const reason = signal?.aborted ? 'Cancelled.' : waiting ? (background ? 'Paused, monthly ceiling reached. The job waits for a free or local route.' : CEILING_LINE) : 'No route in the chain answered.';
    updateLog(entry, { ok: false, status: signal?.aborted ? 'Cancelled' : waiting ? 'Waiting' : 'Failed', result: reason, ...(unusable.length ? { got: unusable.join('\n\n') } : {}) });
    report({ job, background, ok: false, route: '', model: '', waiting, attempts });
    return { ok: false, value: null, text: '', route: '', model: '', attempts, waiting, reason };
}

/** Run a background job on its own chain. */
export function runJob(jobId, options = {}) {
    return runChain(chainFor(jobId), { ...options, job: jobId });
}
