// The only module that talks to SillyTavern. Everything goes through SillyTavern.getContext(),
// so the same code runs in desktop SillyTavern and in TauriTavern.

import { geminiSchema, geminiSource, geminiModel, schemaRejected } from './gemini-schema.js';
import { timed } from './perf.js';

export const KEY = 'roleplay_instructions';
export const LOG = '[Roleplay Instructions]';

export const ctx = () => globalThis.SillyTavern.getContext();

export function eventTypes() {
    const c = ctx();
    return c.eventTypes || c.event_types || {};
}

/** Listen to a SillyTavern event by its name in event_types. Returns false when this app does not have it. */
export function on(name, fn) {
    const type = eventTypes()[name];
    if (!type) return false;
    ctx().eventSource.on(type, timed(name, fn));
    return true;
}

export function hasEvent(name) {
    return !!eventTypes()[name];
}

export function sub(text) {
    try { return ctx().substituteParams(String(text ?? '')); } catch { return String(text ?? ''); }
}

export function isChatOpen() {
    try { return !!ctx().getCurrentChatId(); } catch { return false; }
}

export function onPhone(nav = globalThis.navigator) {
    return !!nav?.userAgentData?.mobile || /Android|iPhone|iPad|Mobile/i.test(String(nav?.userAgent || ''));
}

export function names() {
    const c = ctx();
    return { char: String(c.name2 || 'the character'), user: String(c.name1 || 'the user') };
}

export function characterKey() {
    const c = ctx();
    if (c.groupId) return `group:${c.groupId}`;
    const ch = c.characters?.[c.characterId];
    return ch?.avatar ? `char:${ch.avatar}` : '';
}

export function setChatVariable(name, value) {
    try { ctx().variables.local.set(name, value); return true; } catch (e) { console.warn(LOG, 'could not set variable', name, e); return false; }
}

/**
 * A message that was hidden from the AI (the /hide command, or anything that hides older messages for you). It is
 * still part of the story. SillyTavern marks it the same way as its own notices, which carry a type.
 */
export const isHidden = m => !!m && m.is_system === true && !m.extra?.type && m.role !== 'tool' && !(m.extra && 'tool_invocations' in m.extra);
/** A reply of the story: a message that you did not write, whether or not it is hidden from the AI now. */
export const isReply = m => !!m && !m.is_user && (!m.is_system || isHidden(m));
export function replyLabels(chat = ctx().chat || []) {
    let number = 0;
    return chat.map((message, index) => index && isReply(message) ? `Reply ${++number}` : 'First message');
}
/** A message of the story, yours or not, whether or not it is hidden from the AI now. */
export const isStory = m => !!m && (!m.is_system || isHidden(m));

// How many chat messages were in the finished prompt of the last reply. It is counted from the prompt itself, after
// every extension (Message Limit included) has had its turn, so it is what the AI was really sent.
let handed = null;
/** Record the finished prompt. messages: the prompt's list of { role, content }. */
export function notePromptSent(messages) {
    try {
        const chat = ctx().chat || [];
        const n = messages.filter(m => m && (m.role === 'user' || m.role === 'assistant')).length;
        const open = chat.filter(m => m && !m.is_system).length;
        handed = { n, open, chatId: String(ctx().getCurrentChatId?.() || '') };
    } catch { /* only a count */ }
}

/** What the AI is sent from this chat: how many messages there are, how many are hidden, and how many went out last. */
export function chatReach() {
    const chat = ctx().chat || [];
    const hidden = chat.filter(isHidden).length;
    const open = chat.filter(m => m && !m.is_system).length;
    const mine = handed && handed.chatId === String(ctx().getCurrentChatId?.() || '') ? handed : null;
    // One message of slack: a swipe leaves out the reply being replaced.
    return { total: chat.length, hidden, open, last: mine ? mine.n : null, cut: mine ? Math.max(0, mine.open - mine.n - 1) : 0 };
}

/** Number of messages World Info counts for the scan of this generation. */
export function scanLength(type) {
    const chat = ctx().chat || [];
    let n = chat.filter(m => !m.is_system).length;
    if (type === 'swipe') n -= 1;
    return Math.max(0, n);
}

export function toast(kind, message) {
    try {
        const t = globalThis.toastr;
        (t?.[kind] || t?.info)?.call(t, String(message), 'Roleplay Instructions');
    } catch { console.log(LOG, message); }
}

export async function confirmBox(text) {
    const c = ctx();
    try {
        const escaped = String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
        const r = await c.callGenericPopup(escaped, c.POPUP_TYPE?.CONFIRM ?? 2);
        return r === (c.POPUP_RESULT?.AFFIRMATIVE ?? 1) || r === true;
    } catch { return globalThis.confirm(String(text)); }
}

export async function inputBox(text, value = '') {
    const c = ctx();
    try {
        const r = await c.callGenericPopup(String(text), c.POPUP_TYPE?.INPUT ?? 3, String(value));
        return typeof r === 'string' ? r.trim() : '';
    } catch { return (globalThis.prompt(String(text), String(value)) || '').trim(); }
}

export function listProfiles() {
    try {
        const list = ctx().extensionSettings?.connectionManager?.profiles;
        return Array.isArray(list) ? list.map(p => ({ id: String(p.id), name: String(p.name || p.id) })) : [];
    } catch { return []; }
}

/**
 * Saved connection profiles the request service can send through, with what routing needs to classify them:
 * the API source, model, address and completion preset. Key values never leave SillyTavern's server.
 */
export function profileDetails() {
    const host = ctx();
    let list = [];
    try {
        const service = host.ConnectionManagerRequestService;
        list = typeof service?.getSupportedProfiles === 'function' ? service.getSupportedProfiles()
            : host.extensionSettings?.connectionManager?.profiles;
    } catch { list = host.extensionSettings?.connectionManager?.profiles; }
    const map = host.CONNECT_API_MAP || {};
    const sourceOf = api => String(map[api]?.source || (api === 'google' ? 'makersuite' : api));
    return (Array.isArray(list) ? list : []).filter(p => p && p.id).map(p => ({
        id: String(p.id), name: String(p.name || p.id), api: sourceOf(String(p.api || '')), model: String(p.model || ''),
        url: String(p['api-url'] || ''), preset: String(p.preset || ''),
    }));
}

/** A model server on this device, on the home network or on the tailnet. */
export function isLocalUrl(url) {
    let host = '', port = '';
    try { ({ hostname: host, port } = new URL(String(url))); } catch { return false; }
    host = host.replace(/^\[|\]$/g, '');
    if (port === '11434' || /\.ts\.net$/i.test(host) || /^(localhost|127\.\d+\.\d+\.\d+|::1)$/i.test(host)) return true;
    const ip = host.split('.').map(Number);
    if (ip.length !== 4 || ip.some(n => !Number.isInteger(n))) return false;
    return ip[0] === 100 && ip[1] >= 64 && ip[1] <= 127 || ip[0] === 10 || ip[0] === 192 && ip[1] === 168 || ip[0] === 172 && ip[1] >= 16 && ip[1] <= 31;
}

// SillyTavern maps the reasoning effort it receives for NanoGPT one step down (NANOGPT_REASONING_EFFORT_MAP in
// src/constants.js), so the value sent is the one that arrives at NanoGPT as the effort the tier asks for.
const NANOGPT_EFFORT = Object.freeze({ none: 'min', minimal: 'low', low: 'medium', medium: 'high', high: 'max' });

/** Set one key in the Additional Parameters text of a Custom source, keeping every other line as written. */
export function includeBodyWith(text, key, value) {
    const base = String(text ?? '').trim();
    if (base.startsWith('{')) {
        try { return JSON.stringify({ ...JSON.parse(base), [key]: value }); } catch { /* read it as YAML lines below */ }
    }
    const kept = base.split(/\r?\n/).filter(line => line.trim() && !new RegExp(`^\\s*${key}\\s*:`).test(line));
    return (value === undefined ? kept : [...kept, `${key}: ${value}`]).join('\n');
}

// TauriTavern files a Custom source's Additional Parameters under its API format (openai.js getAdditionalParametersSourceKey).
const CUSTOM_FORMAT_KEYS = Object.freeze({ openai_responses: 'custom_openai_responses', claude_messages: 'custom_claude_messages',
    gemini_interactions: 'custom_gemini_interactions', gemini_generate_content: 'custom_gemini_generate_content' });

/**
 * The Additional Parameters a saved preset puts on a request. TauriTavern keeps them per source in
 * additional_parameters_by_source and picks the entry for the preset's own source, with the app's settings under the
 * preset's (custom-request.js presetToGeneratePayload, openai.js applyAdditionalParametersToRequest). SillyTavern keeps
 * one custom_include_body.
 */
export function presetIncludeBody(preset, settings = {}) {
    const merged = { ...(settings || {}), ...(preset || {}) };
    const store = merged.additional_parameters_by_source;
    if (store && typeof store === 'object' && !Array.isArray(store)) {
        const source = String(merged.chat_completion_source || 'openai');
        const key = source === 'custom' ? CUSTOM_FORMAT_KEYS[merged.custom_api_format] || 'custom' : source;
        const body = store[key]?.include_body;
        return typeof body === 'string' ? body : '';
    }
    return typeof merged.custom_include_body === 'string' ? merged.custom_include_body : '';
}

/**
 * The extra request fields for one structured background call, as SillyTavern's chat completion request reads them.
 * schema: { name, value, description }. mode: 'schema' sends the JSON schema (SillyTavern turns it into
 * response_format), 'tool' forces one tool whose parameters are the schema.
 * includeBody: the profile's Additional Parameters, which a Custom source needs for its reasoning effort.
 */
export function overridePayloadFor(source, { schema, mode = 'schema', effort = '', toolName = '', includeBody = '', model = '', form = '', raised = false } = {}) {
    const payload = {};
    // A saved profile may name Google AI Studio 'google' or 'makersuite'; Vertex AI is 'vertexai'. All three reach Gemini.
    const gemini = geminiSource(source);
    // The schema form: 'native' as written, 'gemini' the Gemini-safe subset (a Gemini model behind NanoGPT,
    // OpenRouter or a Custom relay may be handed the schema unconverted), 'prompt' no schema field at all (askFull states
    // the schema in the system text). A Gemini source always gets the converted responseSchema.
    const shape = form || (gemini || geminiModel(model, source) ? 'gemini' : 'native');
    const safe = shape === 'gemini';
    if (model) payload.model = String(model);
    if (schema?.value && mode === 'schema' && shape !== 'prompt') {
        // OpenAI's strict mode needs additionalProperties: false on every object, which the Gemini-safe subset leaves
        // out, so that form goes with strict off.
        payload.json_schema = { name: String(schema.name || 'answer'), strict: !(safe && !gemini), value: safe && !gemini ? geminiSchema(schema.value) : schema.value,
            ...(schema.description ? { description: String(schema.description) } : {}) };
        // SillyTavern sends responseSchema to Gemini in place of json_schema.value when the request carries one, and
        // still sets the JSON mime type from json_schema.
        if (gemini) payload.responseSchema = geminiSchema(schema.value);
    }
    if (schema?.value && mode === 'tool' && shape !== 'prompt') {
        const name = String(toolName || schema.name || 'answer');
        const parameters = gemini || safe ? geminiSchema(schema.value) : schema.value;
        payload.tools = [{ type: 'function', function: { name, description: String(schema.description || 'Record the answer.'), parameters } }];
        payload.tool_choice = { type: 'function', function: { name } };
    }
    // TauriTavern adds Additional Parameters to the request of every source, and Google refuses a field it does not
    // know ("Unknown name "reasoning_effort": Cannot find field"), so a Gemini source is sent them without that line.
    if (gemini && /(?:^|[\s{,])["']?reasoning_effort["']?\s*:/.test(String(includeBody))) payload.custom_include_body = includeBodyWith(includeBody, 'reasoning_effort', undefined);
    if (effort === 'default') {
        payload.reasoning_effort = undefined;
        payload.include_reasoning = undefined;
        if (source === 'custom') payload.custom_include_body = includeBodyWith(includeBody, 'reasoning_effort', undefined);
    } else if (effort) {
        // A Custom source forwards reasoning_effort only for OpenAI's own models, so it travels in Additional Parameters.
        if (source === 'custom') payload.custom_include_body = includeBodyWith(includeBody, 'reasoning_effort', effort);
        else if (source === 'nanogpt') payload.reasoning_effort = NANOGPT_EFFORT[effort] || effort;
        else if (gemini !== 'makersuite' || raised) payload.reasoning_effort = effort;
        // Reasoning off also turns off SillyTavern's "Request model reasoning" a saved preset may carry, which the
        // server reads as thinking on for Claude, Gemini, Moonshot and Z.AI.
        if (source === 'openrouter' || effort === 'none') payload.include_reasoning = false;
        else if (raised && (gemini || source === 'claude')) payload.include_reasoning = true;
    }
    return payload;
}

/** Read the answer, its reasoning, a forced tool's arguments, usage and any reported cost from a raw completion. */
export function readCompletion(json) {
    const choice = json?.choices?.[0] || {};
    const message = choice.message || {};
    const content = Array.isArray(message.content) ? message.content.map(part => part?.text || '').join('') : String(message.content ?? choice.text ?? '');
    const call = Array.isArray(message.tool_calls) ? message.tool_calls[0] : null;
    const usage = json?.usage && typeof json.usage === 'object' ? json.usage : null;
    const reported = [usage?.cost, json?.cost, json?.x_nanogpt_pricing?.cost].find(value => Number.isFinite(Number(value)) && value !== null && value !== '');
    return {
        text: content, reasoning: String(message.reasoning || message.reasoning_content || ''), finish: String(choice.finish_reason || ''),
        toolArguments: call?.function?.arguments ?? null, usage, cost: reported === undefined ? null : Number(reported),
    };
}

/**
 * Ask SillyTavern's server whether a Custom (OpenAI-compatible) address answers, within a time limit.
 * The server makes the call, so the phone's WebView needs no access to the address itself.
 */
export async function probeCustomUrl(url, { timeoutMs = 4000, signal } = {}) {
    return (await probeStatus({ chat_completion_source: 'custom', custom_url: String(url) }, { timeoutMs, signal })).ok;
}

// TauriTavern (2.4.0 and later) turns a failed status command into a red "Backend Error" toast from its Rust side,
// whoever asked: the command logs a user-visible error, the bridge (backend-error-bridge.js) calls
// `window.dispatchEvent(new CustomEvent('tauritavern:backend-error'))`, and the listener script.js added at startup calls
// toastr. A listener of RI's cannot stop it: on window, listeners run in the order they were added, capture or not
// (checked in Chrome), and script.js adds its own first. So RI wraps window.dispatchEvent once and drops one matching
// event per quiet ticket; every other event passes through untouched. Each probe that fails holds one ticket, which
// lasts until the host's own command can have ended (two minutes after a probe RI timed out, five seconds after the host
// answered with an error); a probe that answers holds none, so her own status checks still toast.
const HOST_ERROR_EVENT = 'tauritavern:backend-error';
const STATUS_ERROR = /status/i;
// The host shows "Failed to generate chat completion" when a model request fails.
const REQUEST_ERROR = /chat completion|generat|request/i;
const quietTickets = [];
let quietWrapped = false;
let hostDispatch = null;

// While one of RI's own model requests is in flight, a host error toast is held back for HELD_MS. A request of RI's
// that fails claims one held toast and drops it; a toast nobody claims is shown when its time is up, so an error of her
// own (a reply that failed while a capture ran) still reaches her, a moment late. TauriTavern raises the toast just
// before the error reaches RI, and a ticket (below) catches one that comes just after.
export const HELD_MS = 3000;
const heldErrors = [];
let requestsInFlight = 0;

function holdHostError(event) {
    const item = { event };
    item.timer = setTimeout(() => {
        const at = heldErrors.indexOf(item);
        if (at < 0) return;
        heldErrors.splice(at, 1);
        hostDispatch?.call(globalThis, event);
    }, HELD_MS);
    heldErrors.push(item);
}

function claimHostError() {
    const item = heldErrors.shift();
    if (!item) return false;
    clearTimeout(item.timer);
    return true;
}

function takeTicket(event) {
    const detail = event?.detail;
    const message = String(typeof detail === 'string' ? detail : detail?.message || '');
    const now = Date.now();
    for (let i = quietTickets.length - 1; i >= 0; i--) if (quietTickets[i].until < now) quietTickets.splice(i, 1);
    const index = quietTickets.findIndex(ticket => ticket.pattern.test(message));
    if (index < 0) return false;
    quietTickets.splice(index, 1);
    return true;
}

function wrapHostErrors() {
    if (quietWrapped || typeof globalThis.dispatchEvent !== 'function') return;
    quietWrapped = true;
    const dispatch = globalThis.dispatchEvent;
    hostDispatch = dispatch;
    globalThis.dispatchEvent = function riDispatchEvent(event) {
        if (event?.type === HOST_ERROR_EVENT) {
            if (takeTicket(event)) return true;
            if (requestsInFlight > 0) { holdHostError(event); return true; }
        }
        return dispatch.call(globalThis, event);
    };
}

/**
 * Send one of RI's own model requests without the host's error toast. The background jobs, route tests and the
 * taps she waits on all send through here, so a chain of failed routes raises no stack of "Backend Error" toasts; a tap
 * that fails shows its one error from RI, on the page that started it. A request RI stopped (its time limit or her Stop)
 * holds a two-minute ticket, since the host's command can still end later with an error.
 */
export async function quietRequest(send, { signal } = {}) {
    wrapHostErrors();
    requestsInFlight += 1;
    let failed = false;
    try { return await send(); } catch (error) { failed = true; throw error; } finally {
        requestsInFlight = Math.max(0, requestsInFlight - 1);
        if (failed && !claimHostError()) quietHostError(REQUEST_ERROR, signal?.aborted ? 120000 : 5000);
    }
}

/** Test hook: forget held toasts, tickets and requests in flight. */
export function resetQuietHost() {
    for (const item of heldErrors.splice(0)) clearTimeout(item.timer);
    quietTickets.splice(0);
    requestsInFlight = 0;
}

/** Hold one host error toast that matches pattern for ms. Returns a function that gives the ticket back unused. */
export function quietHostError(pattern = STATUS_ERROR, ms = 120000) {
    wrapHostErrors();
    const ticket = { pattern, until: Date.now() + ms };
    quietTickets.push(ticket);
    return () => { const at = quietTickets.indexOf(ticket); if (at >= 0) quietTickets.splice(at, 1); };
}

// What a failed probe tells about the far end. 'silent': no answer in time, or the host could not reach the address
// (a tailnet address with Tailscale off on the phone looks like this). 'refused': the address answered with an error or
// refused the connection, so the machine is up and the server on it is not.
const SILENT_TEXT = /timed? ?out|timeout|unreachable|no route|resolve|could not connect|could not establish|network|cancel/i;

/**
 * Ask SillyTavern's status endpoint about one source (body as the endpoint reads it) within a time limit.
 * Returns { ok, kind, models, message, ms }: kind is 'ok', 'silent' or 'refused'; models are the ids the source lists.
 * The request is one status call, which lists models and sends no prompt. A failure holds its host toast (above).
 */
export async function probeStatus(body, { timeoutMs = 4000, signal, clock = Date.now } = {}) {
    const host = ctx();
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(new Error('The probe timed out.')); }, timeoutMs);
    const stop = () => controller.abort(signal?.reason);
    signal?.addEventListener?.('abort', stop, { once: true });
    const quiet = quietHostError(STATUS_ERROR, 120000);
    const started = clock();
    // The host answered: its command has ended, so a toast for it comes now or never. Only a probe RI timed out keeps
    // its two-minute ticket, since the host's command is still running.
    const done = (kind, extra = {}, answered = true) => {
        if (answered) { quiet(); if (kind !== 'ok') quietHostError(STATUS_ERROR, 5000); }
        return { ok: kind === 'ok', kind, models: [], message: '', ms: clock() - started, ...extra };
    };
    // A hard limit. TauriTavern 2.4.0's status command for a Custom address waits, with no time limit, for an answer
    // in its own "Allow custom endpoint?" window, and a host fetch need not end when its signal aborts; so the probe
    // stops waiting at its limit whatever the host does.
    let expire;
    const expired = new Promise((_, reject) => { expire = reject; });
    expired.catch(() => {});
    controller.signal.addEventListener('abort', () => expire(controller.signal.reason || new Error('The probe was stopped.')), { once: true });
    const settle = promise => Promise.race([promise, expired]);
    try {
        const headers = typeof host.getRequestHeaders === 'function' ? host.getRequestHeaders() : { 'Content-Type': 'application/json' };
        const response = await settle(globalThis.fetch('/api/backends/chat-completions/status', { method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal }));
        if (!response.ok) return done('refused', { message: `status ${response.status}` });
        const data = await settle(Promise.resolve(response.json()).catch(() => null));
        if (!data || data.bypass) return done('refused', { message: 'no answer body' });
        if (data.error || data.cancelled) {
            const message = String(data.message || data.category || data.code || '');
            // TauriTavern answers { cancelled: true } when its command was cancelled, its "Allow custom endpoint?"
            // window answered Cancel included.
            return done(data.cancelled || SILENT_TEXT.test(message) ? 'silent' : 'refused', { message, ...(data.cancelled ? { cancelled: true } : {}) });
        }
        const list = Array.isArray(data.data) ? data.data : Array.isArray(data.models) ? data.models : Array.isArray(data) ? data : [];
        return done('ok', { models: list.map(item => String(item?.id ?? item?.name ?? item ?? '')).filter(Boolean) });
    } catch (error) {
        return done('silent', { message: timedOut ? 'timed out' : String(error?.message || error).slice(0, 160) }, !timedOut && !signal?.aborted);
    }
    finally { clearTimeout(timer); signal?.removeEventListener?.('abort', stop); }
}

/** Whether a model id is in a listed set; Ollama lists "name:tag" and reads a bare name as "name:latest". */
export function hasModel(models, model) {
    const norm = id => { const text = String(id || '').trim().toLowerCase(); return text.includes(':') ? text : `${text}:latest`; };
    const want = norm(model);
    return (models || []).some(id => norm(id) === want);
}

/** The server root of an OpenAI-compatible address: Ollama's own /api routes sit beside /v1. */
export const serverRoot = url => String(url || '').trim().replace(/\/+$/, '').replace(/\/v1$/i, '');

/**
 * Whether Ollama holds the model in memory now, from /api/ps asked directly from this device (no host route exists).
 * true or false when the server answered, null when it could not be reached this way (CORS or the address).
 */
export async function ollamaLoaded(url, model, { timeoutMs = 2500 } = {}) {
    const controller = new AbortController();
    let expire;
    const expired = new Promise((_, reject) => { expire = reject; });
    expired.catch(() => {});
    // A hard limit, as for probeStatus: the look ends at its limit even when the host's fetch ignores the abort.
    const timer = setTimeout(() => { controller.abort(); expire(new Error('timed out')); }, timeoutMs);
    try {
        const response = await Promise.race([globalThis.fetch(`${serverRoot(url)}/api/ps`, { signal: controller.signal }), expired]);
        if (!response.ok) return null;
        const data = await Promise.race([Promise.resolve(response.json()).catch(() => null), expired]);
        if (!Array.isArray(data?.models)) return null;
        return hasModel(data.models.map(item => item?.name || item?.model), model);
    } catch { return null; }
    finally { clearTimeout(timer); }
}

/**
 * Ask the desktop's Ollama to download a model through SillyTavern's own route (POST
 * /api/backends/text-completions/ollama/download, which pulls with stream off and answers when the pull ends).
 * Returns { ok, missing, message }: missing is true when this SillyTavern has no such route.
 */
export async function downloadOllamaModel(url, name, { signal } = {}) {
    const host = ctx();
    const headers = typeof host.getRequestHeaders === 'function' ? host.getRequestHeaders() : { 'Content-Type': 'application/json' };
    try {
        const response = await globalThis.fetch('/api/backends/text-completions/ollama/download', {
            method: 'POST', headers, body: JSON.stringify({ name: String(name), api_server: serverRoot(url) }), signal,
        });
        const data = await response.json().catch(() => null);
        if (response.ok && data?.ok) return { ok: true, missing: false, message: '' };
        if (response.status === 404 || response.status === 405 || (response.ok && !data)) return { ok: false, missing: true, message: `status ${response.status}` };
        return { ok: false, missing: false, message: String(data?.message || `status ${response.status}`) };
    } catch (error) {
        return { ok: false, missing: false, message: String(error?.message || error).slice(0, 160) };
    }
}

export function canUseProfiles() {
    const host = ctx();
    return typeof host.ConnectionManagerRequestService?.sendRequest === 'function' &&
        !host.extensionSettings?.disabledExtensions?.includes('connection-manager');
}

export function stripThinking(text) {
    // Closed thinking blocks, then a thinking block that was cut off before it closed.
    return String(text ?? '').replace(/<\s*(think|thinking|reasoning)\s*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '').replace(/<\s*(think|thinking|reasoning)\s*>[\s\S]*$/i, '').trim();
}

// The status line SillyTavern passes on for an OpenAI-compatible source, read back to its code.
const HTTP_STATUS = Object.freeze({ 'Bad Request': 400, Unauthorized: 401, 'Payment Required': 402, Forbidden: 403, 'Not Found': 404,
    'Request Timeout': 408, Conflict: 409, 'Payload Too Large': 413, 'Unprocessable Entity': 422, 'Too Many Requests': 429,
    'Internal Server Error': 500, 'Bad Gateway': 502, 'Service Unavailable': 503, 'Gateway Timeout': 504 });

/**
 * a provider's sentence kept whole. Text up to max characters stays as it is; a longer text ends at the last sentence
 * end before max (a period, question or exclamation mark followed by a space), else at the last word with an ellipsis.
 * NanoGPT's quota message lost its tail mid-sentence ("... at nano-gpt.com/subscription to .") at a fixed 200 characters.
 */
export function wholeSentences(text, max = 600) {
    const s = String(text ?? '').replace(/\s+/g, ' ').trim();
    if (s.length <= max) return s;
    const head = s.slice(0, max);
    const ends = [...head.matchAll(/[.!?](?=\s)/g)].map(m => m.index + 1);
    const end = ends.at(-1);
    if (end && end >= max / 3) return head.slice(0, end);
    const space = head.lastIndexOf(' ');
    return `${head.slice(0, space > max / 2 ? space : max).replace(/[\s,;:]+$/, '')}…`;
}

/**
 * The provider's own words from an error SillyTavern's request services threw, kept whole to 600 characters.
 * ConnectionManagerRequestService.sendRequest throws "API request failed" with the real error as its cause;
 * ChatCompletionService.sendRequest throws json.error.message: Google's own message for makersuite and vertexai, and only
 * the HTTP status text ("Bad Request") for OpenAI-compatible sources, whose body SillyTavern 1.19 logs on its server only.
 */
export function providerError(error) {
    let inner = error;
    for (let depth = 0; depth < 5 && inner?.cause && /^API request failed\.?$/i.test(String(inner.message || '').trim()); depth++) inner = inner.cause;
    let text = String(inner?.error?.message ?? inner?.message ?? inner ?? '').replace(/\s+/g, ' ').trim();
    if (!text) text = String(error?.message ?? error ?? '').replace(/\s+/g, ' ').trim();
    const status = Number(inner?.status ?? inner?.code ?? inner?.error?.status ?? inner?.error?.code);
    if (HTTP_STATUS[text]) text = `${HTTP_STATUS[text]} ${text}`;
    else if (Number.isInteger(status) && status >= 400 && status < 600 && !text.startsWith(String(status))) text = `${status} ${text}`;
    return wholeSentences(text, 600);
}

/** Send through SillyTavern and throw any failure with the provider's own message. A stop or a time limit stays as it was. */
async function withProviderError(send, signal) {
    try {
        const answer = await send();
        // TauriTavern can wrap an upstream HTTP failure in a successful assistant completion.
        const content = typeof answer === 'string' ? answer : answer?.choices?.[0]?.message?.content ?? answer?.content;
        if (answer?.error?.message) throw Object.assign(new Error(answer.error.message), { status: answer.error.status ?? answer.error.code });
        if (typeof content === 'string' && (/^tauritavern-error-/.test(answer?.id || '') || /^\[API Error\]\s+[^\n]*\bstatus\s+[45]\d\d\b/i.test(content))) {
            throw new Error(content.replace(/^\[API Error\]\s*/i, ''));
        }
        return answer;
    } catch (error) {
        if (signal?.aborted || error?.name === 'AbortError' || error?.cause?.name === 'AbortError') throw error;
        const message = providerError(error);
        if (!message || message === String(error?.message || '')) throw error;
        throw new Error(message, { cause: error });
    }
}

// ---------------------------------------------------------------- the schema form ladder

/** The schema forms in the order a refusal steps through them. */
export const SCHEMA_FORMS = Object.freeze(['native', 'gemini', 'prompt']);
export const FORM_TEXT = Object.freeze({ native: 'the schema as written', gemini: 'the Gemini-safe schema', prompt: 'the schema in the prompt' });
const MODELS_KEPT = 40;
const EFFORTS = Object.freeze(['none', 'minimal', 'low', 'medium', 'high', 'default']);
export const reasoningWords = effort => effort === 'none' ? 'reasoning off' : effort === 'default' ? 'the model default for reasoning' : `reasoning at ${effort}`;
export const effortRetryWords = retry => `${reasoningWords(retry.effort)}. Sent again ${retry.nextEffort === 'default' ? 'with the model default' : `at ${retry.nextEffort}`}.`;

const REASONING_SETTING = String.raw`\b(?:reasoning(?:[ .](?:effort|level|budget|mode|enabled))?|thinking(?:[ .]?(?:config|budget|level|mode|type))?|effort)\b(?!\s+(?:models?|tokens?|output)\b)`;
const SETTING_REFUSAL = String.raw`(?:not supported|unsupported|does not support|invalid|must be|must not be|cannot be disabled|can t be disabled|required|mandatory|not allowed|cannot be set|must remain enabled|input should be)`;
const REASONING_REFUSAL = new RegExp([
    String.raw`${REASONING_SETTING}(?:[\s:=]*(?:off|none|minimal|low|medium|high|disabled|enabled|false|true)\b)?[:\s]*(?:(?:is|are|was|value|setting|parameter|for this model)\s+)*${SETTING_REFUSAL}\b`,
    String.raw`\b(?:unsupported|invalid|unknown|unrecognized)(?:\s+(?:parameter|value for|field|name|setting))?[:\s]+${REASONING_SETTING}`,
    String.raw`\b(?:does not support|only supports|requires?|not supported (?:with|for))\s+(?:(?:disabling|enabled|a|the)\s+)*${REASONING_SETTING}`,
].join('|'));

/** A provider validation error that names the reasoning control or its value. */
export function effortRejected(message) {
    const text = String(message ?? '').toLowerCase().replace(/[_'"`-]/g, ' ').replace(/\s+/g, ' ');
    if (/^(?:\d{3}\s+)?(?:unauthorized|forbidden|rate limit|quota)|(?:^|\b(?:http|status)\s+)(?:401|402|403|404|408|429|5\d\d)\b/.test(text)) return false;
    return REASONING_REFUSAL.test(text);
}

/** The wording the Main API route uses (routing.js schemaInstruction), for the prompt form. */
const schemaInPrompt = schema => `Answer with one JSON value and nothing else. It matches this JSON schema:\n${JSON.stringify(schema.value)}`;

/** The key a remembered form is kept under: the profile id or source, and the model. */
const formKey = (route, model) => `${String(route || '')}|${String(model || '')}`;

const effortAddress = value => {
    try {
        const url = new URL(value);
        return `${url.origin}${url.pathname}`;
    } catch { return ''; }
};

/** The model and connection used by the request, including the active Main API source. */
export function effortKey({ profileId = '', source = '', model = '', customUrl = '' } = {}) {
    if (profileId || source) {
        const id = model || (profileId ? profileDetails().find(p => p.id === String(profileId))?.model : '');
        return id ? formKey(profileId || (customUrl ? `${source}:${effortAddress(customUrl)}` : source), id) : '';
    }
    const host = ctx();
    const cc = host.chatCompletionSettings || {};
    const api = String(cc.chat_completion_source || '');
    let active = '';
    try { active = String(host.getChatCompletionModel?.() || ''); } catch { /* The host may have no active model. */ }
    return api && active ? formKey(`main:${api}${api === 'custom' && cc.custom_url ? `:${effortAddress(cc.custom_url)}` : ''}`, active) : '';
}

export function effortFloorFor(key) {
    const effort = key && ctx().extensionSettings?.[KEY]?.effortFloors?.[key]?.effort;
    return EFFORTS.indexOf(effort) > 0 ? effort : '';
}

export function clearEffortFloor(key) {
    const host = ctx();
    const floors = host.extensionSettings?.[KEY]?.effortFloors;
    if (floors && Object.hasOwn(floors, key)) {
        delete floors[key];
        host.saveSettingsDebounced?.();
    }
}

/** The form that last worked for a route and model, or ''. */
export function schemaFormFor(key) {
    const form = ctx().extensionSettings?.[KEY]?.schemaForms?.[key]?.form;
    return SCHEMA_FORMS.includes(form) ? form : '';
}

function rememberModelSetting(field, key, value) {
    const host = ctx();
    if (!key || !host.extensionSettings) return;
    const store = host.extensionSettings[KEY] ||= {};
    const values = store[field] && typeof store[field] === 'object' ? store[field] : {};
    store[field] = Object.fromEntries([[key, { ...value, at: Date.now() }], ...Object.entries(values).filter(([id]) => id !== key)]
        .sort((a, b) => (b[1]?.at || 0) - (a[1]?.at || 0)).slice(0, MODELS_KEPT));
    host.saveSettingsDebounced?.();
}

/**
 * Retry the setting the provider refused while keeping the other setting in place. Remember schema forms and effort
 * floors for the next request. Return refusals in send order, including when the last request fails.
 */
async function withRequestLadder(send, { key = '', start = '', effortKey: floorKey = '', effort = '', signal, beforeSend, onEffortRetry }) {
    const remembered = key ? schemaFormFor(key) : '';
    let form = SCHEMA_FORMS.indexOf(remembered) > SCHEMA_FORMS.indexOf(start) ? remembered : start;
    const floor = EFFORTS.includes(effort) ? effortFloorFor(floorKey) : '';
    const fromFloor = EFFORTS.indexOf(floor) >= EFFORTS.indexOf(effort);
    let sentEffort = floor && fromFloor ? floor : effort;
    const firstEffort = sentEffort;
    const retries = [];
    for (;;) {
        try {
            if (retries.length) signal?.throwIfAborted();
            beforeSend?.();
            const json = await send(form, sentEffort);
            if (!signal?.aborted) {
                if (form !== start && form !== remembered) rememberModelSetting('schemaForms', key, { form });
                if (sentEffort !== firstEffort && (effort === 'none' || fromFloor) && effortFloorFor(floorKey) === floor) {
                    rememberModelSetting('effortFloors', floorKey, { effort: sentEffort });
                }
            }
            return { json, form, retries, effort: sentEffort };
        } catch (error) {
            const reason = String(error?.message || error);
            const refusedEffort = sentEffort && effortRejected(reason);
            const nextEffort = EFFORTS[EFFORTS.indexOf(sentEffort) + 1];
            const stopped = signal?.aborted || error?.name === 'AbortError' || error?.off;
            if (!stopped && refusedEffort && nextEffort && EFFORTS.includes(sentEffort)) {
                const retry = { effort: sentEffort, nextEffort, reason: reason.slice(0, 200) };
                retries.push(retry);
                onEffortRetry?.(retry);
                sentEffort = nextEffort;
                continue;
            }
            const next = form && SCHEMA_FORMS[SCHEMA_FORMS.indexOf(form) + 1];
            if (stopped || refusedEffort || !next || !schemaRejected(reason)) {
                const schemaRetries = retries.filter(retry => retry.form);
                const steps = schemaRetries.length ? [...schemaRetries.map((r, i) => i ? `retried with ${FORM_TEXT[r.form]}: ${r.reason}` : r.reason), `retried with ${FORM_TEXT[form]}: ${reason}`] : [];
                const failure = steps.length && !stopped ? new Error(steps.join('; '), { cause: error }) : error;
                if (retries.length) Object.assign(failure, { retries });
                throw failure;
            }
            retries.push({ form, reason: reason.slice(0, 200) });
            console.info(LOG, `The provider refused ${FORM_TEXT[form]} on ${key} (${reason.slice(0, 200)}). Retrying once with ${FORM_TEXT[next]}.`);
            try { (await import('./request-stats.js')).recordRequest({ job: 'schemaRetry', route: key.split('|')[0], model: key.split('|').slice(1).join('|'), ok: false }); }
            catch { /* the stats are a record only */ }
            form = next;
        }
    }
}

/**
 * B71: the Main API sends through generateRaw, which builds its request from her chat preset, "Request model reasoning"
 * and reasoning effort included. Through OpenRouter an effort gives the model a share of max_tokens for reasoning, so a
 * Writer job (a chapter close with the capture of 16 messages) came back empty ("No message generated") where a short
 * capture on the same model answered. SillyTavern hands each Chat Completion request to CHAT_COMPLETION_SETTINGS_READY
 * before it sends it; while one of RI's own Main API requests is in flight, this listener sets the effort on that request
 * only (the one whose messages hold RI's own text and whose type is quiet), with the same fields a routed step sends
 * (overridePayloadFor). Her own replies and her saved preset are untouched. Returns a function that removes the listener.
 */
export function mainEffortHook(c, effort, mark, raised = false) {
    const type = c?.eventTypes?.CHAT_COMPLETION_SETTINGS_READY || c?.event_types?.CHAT_COMPLETION_SETTINGS_READY;
    const source = c?.eventSource;
    if (!type || typeof source?.on !== 'function') return () => {};
    const ours = data => data && data.type === 'quiet' && Array.isArray(data.messages)
        && data.messages.some(m => typeof m?.content === 'string' && m.content === mark);
    let used = false;
    const listener = data => {
        if (used || !ours(data)) return;
        used = true;
        const { reasoning_effort: effortField, include_reasoning: include, custom_include_body: body } = overridePayloadFor(String(data.chat_completion_source || ''),
            { effort, raised, includeBody: data.custom_include_body ?? '' });
        if (effort === 'default') {
            delete data.reasoning_effort;
            delete data.include_reasoning;
        }
        else if (effortField !== undefined) data.reasoning_effort = effortField;
        if (include !== undefined) data.include_reasoning = include;
        if (body !== undefined) data.custom_include_body = body;
    };
    source.on(type, listener);
    return () => { (source.removeListener || source.off)?.call(source, type, listener); };
}

/**
 * Send one background request and return the text of the answer.
 * With a connection profile: ConnectionManagerRequestService. Otherwise generateRaw on the chat's own connection.
 */
export async function askFull({ system = '', user = '', tokens = 600, profileId = '', signal, useProfilePreset = true,
    source = '', model = '', schema = null, mode = 'schema', effort = '', toolName = '', customUrl = '', beforeSend, onEffortRetry,
    floorKey = effort ? effortKey({ profileId, source, model, customUrl }) : '' }) {
    const c = ctx();
    const messages = [{ role: 'user', content: String(user) }];
    const msgs = [...(system ? [{ role: 'system', content: String(system) }] : []), ...messages];
    let raw = '';
    let reasoning = '';
    let transport = {};
    // A schema, a forced tool, a reasoning effort or a model of the route's own needs the override payload and the raw
    // response, which also carries the usage and cost the spend meter records.
    const routed = !!(schema?.value || effort || model);
    if (routed && (profileId || source)) {
        let profile = null;
        if (profileId) {
            profile = profileDetails().find(p => p.id === String(profileId));
            if (!canUseProfiles() || !profile) throw new Error('The saved connection profile is unavailable in this SillyTavern. Choose an available connection in Execution settings.');
        } else if (typeof c.ChatCompletionService?.processRequest !== 'function') {
            throw new Error('SillyTavern cannot send a direct background request.');
        }
        const api = profile ? profile.api : String(source);
        let includeBody = '';
        // A Custom source needs the preset's Additional Parameters for its effort; a Gemini source needs them to take a
        // reasoning_effort line out (overridePayloadFor).
        if (((api === 'custom' && effort) || geminiSource(api)) && profile?.preset && useProfilePreset) {
            try {
                const preset = c.getPresetManager?.('openai')?.getCompletionPresetByName?.(profile.preset);
                if (preset) includeBody = presetIncludeBody(preset, c.chatCompletionSettings);
            } catch { /* The preset is read for its Additional Parameters only. */ }
        }
        const send = (form, sentEffort) => {
            const override = overridePayloadFor(api, { schema, mode, effort: sentEffort, raised: sentEffort !== effort, toolName, includeBody, model, form });
            // The prompt form states the schema in the system text, as the Main API route does.
            const sent = form === 'prompt' ? [{ role: 'system', content: [system, schemaInPrompt(schema)].filter(Boolean).join('\n\n') }, ...messages] : msgs;
            return withProviderError(() => quietRequest(() => profile
                ? c.ConnectionManagerRequestService.sendRequest(String(profileId), sent, tokens, {
                    stream: false, extractData: false, includePreset: useProfilePreset, includeInstruct: true, signal,
                }, override)
                : c.ChatCompletionService.processRequest({ stream: false, messages: sent, max_tokens: tokens, chat_completion_source: api, ...(customUrl ? { custom_url: String(customUrl) } : {}), ...override }, {}, false, signal), { signal }), signal);
        };
        const { json, form, retries, effort: sentEffort } = await withRequestLadder(send, { effort, effortKey: floorKey, signal, beforeSend, onEffortRetry,
            ...(schema?.value ? { key: formKey(profile ? profile.id : api, model || profile?.model),
                start: geminiSource(api) || geminiModel(model || profile?.model, api) ? 'gemini' : 'native' } : {}) });
        const read = readCompletion(json);
        raw = mode === 'tool' && read.toolArguments != null && !read.text.trim()
            ? (typeof read.toolArguments === 'string' ? read.toolArguments : JSON.stringify(read.toolArguments)) : read.text;
        reasoning = read.reasoning;
        const text = stripThinking(raw);
        return { text, raw: reasoning ? `[thinking]\n${reasoning}\n[answer]\n${raw}` : raw, thinking: reasoning.length,
            usage: read.usage, cost: read.cost, finish: read.finish, source: api,
            ...(form ? { schemaForm: form } : {}), ...(form || effort ? { retries } : {}), ...(sentEffort ? { effort: sentEffort } : {}) };
    }
    if (profileId) {
        beforeSend?.();
        if (!canUseProfiles() || !listProfiles().some(p => p.id === String(profileId))) {
            throw new Error('The saved connection profile is unavailable in this SillyTavern. Choose an available connection in Execution settings.');
        }
        const r = await withProviderError(() => quietRequest(() => c.ConnectionManagerRequestService.sendRequest(String(profileId), msgs, tokens, {
            stream: false, extractData: true, includePreset: useProfilePreset, includeInstruct: true, signal,
        }), { signal }), signal);
        raw = String(typeof r === 'string' ? r : (r?.content ?? ''));
        reasoning = String((r && typeof r === 'object' && r.reasoning) || '');
    } else {
        if (typeof c.generateRaw !== 'function') throw new Error('SillyTavern does not expose direct generation on Main API.');
        const send = async (_form, sentEffort) => {
            const unhook = sentEffort ? mainEffortHook(c, sentEffort, String(user), sentEffort !== effort) : () => {};
            try {
                return await withProviderError(() => quietRequest(() => c.generateRaw({ prompt: messages, systemPrompt: String(system), responseLength: tokens, trimNames: false }), { signal }), signal);
            } finally { unhook(); }
        };
        const result = await withRequestLadder(send, { effort, effortKey: floorKey, signal, beforeSend, onEffortRetry });
        raw = String(result.json ?? '');
        if (effort) transport = { effort: result.effort, retries: result.retries };
    }
    const text = stripThinking(raw);
    // How many characters were the model thinking: a reasoning field, or thinking tags inside the answer.
    const thinking = reasoning.length + (raw.length - text.length > 0 && /<\s*(think|thinking|reasoning)\s*>/i.test(raw) ? raw.length - text.length : 0);
    return { text, raw: reasoning ? `[thinking]\n${reasoning}\n[answer]\n${raw}` : raw, thinking, ...transport };
}

/** The text of the answer only. */
export async function ask(options) {
    return (await askFull(options)).text;
}

/** Pull the first JSON list or object out of a model answer. Returns null when there is none. */
export function parseJson(text, { object = false } = {}) {
    const s = String(text ?? '').replace(/```(?:json)?/gi, '');
    for (const [open, close] of object ? [['{','}']] : [['[', ']'], ['{', '}']]) {
        const a = s.indexOf(open);
        const b = s.lastIndexOf(close);
        if (a >= 0 && b > a) {
            try { return JSON.parse(s.slice(a, b + 1)); } catch { /* try the next shape */ }
        }
    }
    return null;
}

export function worldNames() {
    try { return ctx().getWorldInfoNames?.() || []; } catch { return []; }
}

export async function loadBook(name) {
    return await ctx().loadWorldInfo(name);
}

export async function storedBook(name) {
    const host = ctx();
    if (typeof globalThis.window === 'undefined' || !host.getRequestHeaders) return loadBook(name);
    const response = await fetch('/api/worldinfo/get', {
        method: 'POST', headers: host.getRequestHeaders(), cache: 'no-store', body: JSON.stringify({ name }),
    });
    if (!response.ok) throw new Error(`SillyTavern could not verify "${name}".`);
    return response.json();
}

const OWNED_BOOK = 'ri_owned_book';
const BOOK_PURPOSES = ['memory', 'tracker', 'carry-over', 'instruction', 'bank'];
const CHAT_BOOKS = ['memory', 'tracker', 'carry-over'];

function bookSettings() {
    const root = ctx().extensionSettings;
    return root ? (root[KEY] ||= {}) : {};
}

function ownedBooks() {
    return bookSettings().ownedBooks ||= {};
}

export function bookIdentity(name, data) {
    const marker = data?.extensions?.[OWNED_BOOK];
    if (!marker?.id) return null;
    const books = ownedBooks();
    const saved = Object.hasOwn(books, name) ? books[name] : null;
    return saved?.id && BOOK_PURPOSES.includes(saved.purpose) && marker?.id === saved.id &&
        marker.purpose === saved.purpose && marker.chat === saved.chat && marker.owner === saved.owner ? saved : null;
}

export async function ownedBook(name, purpose, chat) {
    if (!name || !Object.hasOwn(ownedBooks(), name)) return null;
    const identity = bookIdentity(name, await loadBook(name));
    return identity && (!purpose || identity.purpose === purpose) && (chat === undefined ||
        (identity.chat === chat && (chat !== currentBookChat() || sameBookChat(identity)))) ? identity : null;
}

export const currentBookChat = () => String(ctx().getCurrentChatId?.() || '');
const sameBookChat = identity => identity.chat === currentBookChat() && (identity.owner === undefined || identity.owner === characterKey());

export async function requireOwnedBook(name, purpose, chat) {
    const identity = Object.hasOwn(ownedBooks(), name) ? bookIdentity(name, await storedBook(name)) : null;
    if (!identity) throw new Error(`"${name}" is a base book, so the extension did not change it.`);
    if ((purpose && identity.purpose !== purpose) || (chat !== undefined && identity.chat !== chat)) {
        throw new Error(`"${name}" belongs to another book feature or chat, so the extension did not change it.`);
    }
    return identity;
}

export async function findOwnedBook(purpose, chat, preferred, matches = () => true) {
    const listed = new Set(worldNames());
    const names = Object.keys(ownedBooks()).filter(name => listed.has(name));
    if (preferred) names.sort((a, b) => Number(b === preferred) - Number(a === preferred));
    for (const name of names) {
        const saved = ownedBooks()[name];
        if (saved.purpose !== purpose || (chat !== undefined && saved.chat !== chat)) continue;
        const data = await loadBook(name);
        if (bookIdentity(name, data) && matches(data)) return name;
    }
    return '';
}

export function safeBookName(name) {
    return String(name ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim()
        .replace(/^[. ]+|[. ]+$/g, '').slice(0, 110).trimEnd().replace(/\.+$/g, '');
}

let bookWrites = Promise.resolve();
function changeBook(action) {
    const pending = bookWrites.then(action);
    bookWrites = pending.catch(() => {});
    return pending;
}

function withBookIdentity(data, identity) {
    return { ...data, extensions: { ...data.extensions, [OWNED_BOOK]: identity } };
}

function rememberBook(name, identity) {
    Object.defineProperty(ownedBooks(), name, { value: identity, writable: true, enumerable: true, configurable: true });
    ctx().saveSettingsDebounced?.();
}

function newBookIdentity(purpose, chat, owner) {
    if (!BOOK_PURPOSES.includes(purpose) || (CHAT_BOOKS.includes(purpose) && !chat)) throw new Error('Choose a Memory book or Instruction book purpose.');
    return { id: globalThis.crypto.randomUUID(), purpose, chat: CHAT_BOOKS.includes(purpose) ? chat : '',
        owner: CHAT_BOOKS.includes(purpose) ? owner : '' };
}

export function createBook(preferred, data, purpose, { chat = currentBookChat(), reserved = [], exact = false } = {}) {
    const owner = characterKey();
    return changeBook(async () => {
        const identity = newBookIdentity(purpose, chat, owner);
        const stem = safeBookName(preferred);
        if (!stem) throw new Error('Enter a book name.');
        if (/^(?:CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9])(?:\.|$)/i.test(stem)) throw new Error('Choose a different book name.');
        await refreshWorldList();
        const taken = new Set([...worldNames(), ...Object.keys(ownedBooks()), ...reserved].map(name => name.toLowerCase()));
        let name = stem;
        for (let suffix = 2; ; suffix++) {
            const existing = taken.has(name.toLowerCase()) ? null : await loadBook(name);
            if (!taken.has(name.toLowerCase()) && !Object.keys(existing?.entries || {}).length && !Object.keys(existing?.extensions || {}).length) break;
            if (exact) throw new Error(`A World Info book named "${name}" already exists.`);
            name = `${stem} (${suffix})`;
        }
        if (identity.chat && !sameBookChat(identity)) throw new Error('The open chat changed.');
        await writeHostBook(name, withBookIdentity(data, identity));
        if ((await storedBook(name))?.extensions?.[OWNED_BOOK]?.id !== identity.id) throw new Error(`SillyTavern could not confirm that "${name}" was saved.`);
        rememberBook(name, identity);
        await refreshWorldList();
        return name;
    });
}

/** Confirm the origin of a book whose legacy data cannot prove it. */
export function adoptBook(name, purpose, { chat = currentBookChat(), owner = characterKey(), expected } = {}) {
    return changeBook(async () => {
        const data = await storedBook(name);
        if (!worldNames().includes(name) || !data?.entries) throw new Error(`"${name}" could not be read.`);
        const existing = bookIdentity(name, data);
        if (existing) return existing;
        if (expected && !expected(data)) return null;
        const identity = newBookIdentity(purpose, chat, owner);
        await writeHostBook(name, withBookIdentity(data, identity));
        if ((await storedBook(name))?.extensions?.[OWNED_BOOK]?.id !== identity.id) throw new Error(`SillyTavern could not confirm that "${name}" was saved.`);
        rememberBook(name, identity);
        return identity;
    });
}

export function saveBook(name, data, { purpose, chat, id } = {}) {
    const from = data?.extensions?.[OWNED_BOOK];
    const current = currentBookChat(), owner = characterKey();
    return changeBook(async () => {
        const identity = await requireOwnedBook(name, purpose, chat);
        if ((id && id !== identity.id) || (from && from.id !== identity.id)) throw new Error(`"${name}" changed while it was open. Read it again before editing.`);
        if (identity.chat && (identity.chat !== current || !sameBookChat(identity) || characterKey() !== owner)) {
            throw new Error(`"${name}" belongs to another chat, so the extension did not change it.`);
        }
        const next = withBookIdentity(data, identity);
        await writeHostBook(name, next);
        return next;
    });
}

async function writeHostBook(name, data) {
    const c = ctx();
    if (await c.saveWorldInfo(name, data, true) === false) throw new Error(`SillyTavern could not save "${name}".`);
    try { c.reloadWorldInfoEditor?.(name, false); } catch { /* the World Info editor is not open */ }
}

export function deleteBook(name, expected = {}) {
    return changeBook(async () => {
        const identity = await requireOwnedBook(name, expected.purpose, expected.chat);
        if (expected.id && identity.id !== expected.id) throw new Error(`"${name}" changed before it could be deleted.`);
        const metadata = ctx().chatMetadata;
        await deleteHostBook(name);
        if (ctx().chatMetadata === metadata && metadata?.world_info === name) delete metadata.world_info;
        delete ownedBooks()[name];
        ctx().saveSettingsDebounced?.();
    });
}

async function deleteHostBook(name) {
    const host = ctx();
    const remove = typeof host.deleteWorldInfo==='function' ? host.deleteWorldInfo.bind(host) :
        (await import('../../../../world-info.js')).deleteWorldInfo;
    if (typeof remove!=='function' || await remove(name) === false) throw new Error('SillyTavern could not delete this World Info book.');
    await refreshWorldList();
    if (worldNames().includes(name)) throw new Error('SillyTavern still lists this book. Reload World Info before trying again.');
}

export function setChatBook(name, { metadata = ctx().chatMetadata, removing = '' } = {}) {
    return changeBook(async () => {
        const id = currentBookChat();
        const prior = metadata.world_info;
        if (removing && prior !== removing) return;
        if (prior && prior !== name) await requireOwnedBook(prior);
        if (name && !sameBookChat(await requireOwnedBook(name, 'carry-over', id))) throw new Error('That Memory book belongs to another chat.');
        if (ctx().chatMetadata !== metadata || currentBookChat() !== id || metadata.world_info !== prior) throw new Error('The open chat changed.');
        if (name) metadata.world_info = name;
        else delete metadata.world_info;
    });
}

export async function refreshWorldList() {
    try { await ctx().updateWorldInfoList?.(); } catch { /* not fatal */ }
}

export function regexScripts() {
    try {
        const list = ctx().extensionSettings?.regex;
        return Array.isArray(list) ? list : [];
    } catch { return []; }
}

export async function triggerSwipe({ append = false } = {}) {
    const c = ctx();
    const message = c.chat?.at(-1);
    if (append && message?.swipes?.length && Number(message.swipe_id || 0)<message.swipes.length-1) {
        if (typeof c.swipe?.to!=='function') throw new Error('SillyTavern needs the newest swipe selected to generate another one.');
        await c.swipe.to(null,'right',{message,forceSwipeId:message.swipes.length});
        return true;
    }
    if (typeof c.swipe?.right === 'function') { await c.swipe.right(); return true; }
    try {
        const button = globalThis.document?.querySelector('#chat .last_mes .swipe_right');
        if (!button) return false;
        button.click();
        return true;
    } catch { return false; }
}

export function isGenerating() {
    return globalThis.document?.body?.dataset?.generating === 'true';
}

/** A guided request reserves one generation. Host autoretry settings stay in force for ordinary sends. */
export async function withSingleHostRequest(action) {
    const prefs = ctx().powerUserSettings;
    const continuing = prefs?.auto_continue;
    const disableSwipe = prefs?.auto_swipe === true;
    const disableContinue = continuing?.enabled === true;
    if (disableSwipe) prefs.auto_swipe = false;
    if (disableContinue) continuing.enabled = false;
    try { return await action(); }
    finally {
        if (disableSwipe && prefs.auto_swipe === false) prefs.auto_swipe = true;
        if (disableContinue && continuing.enabled === false) continuing.enabled = true;
    }
}

export function readComposer() {
    const input = globalThis.document?.querySelector('#send_textarea');
    return input ? { text: input.value, start: input.selectionStart, end: input.selectionEnd, direction: input.selectionDirection } : null;
}

export function writeComposer(snapshot) {
    const input = globalThis.document?.querySelector('#send_textarea');
    if (!input || !snapshot) return false;
    input.value = snapshot.text;
    if (snapshot.start != null) input.setSelectionRange(snapshot.start, snapshot.end ?? snapshot.start, snapshot.direction ?? 'none');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
}

let heldGroupDraft;

function groupDraftOwner(hold) {
    const current = ctx();
    return current.chat === hold.chat && current.getCurrentChatId?.() === hold.chatId && characterKey() === hold.character;
}

/** The origin's draft during the host's temporary input clear for a group continuation. */
export function heldGroupContinuationComposer() {
    return heldGroupDraft && groupDraftOwner(heldGroupDraft) ? heldGroupDraft.draft : null;
}

export async function triggerContinuation() {
    const host = ctx();
    if (typeof host.generate !== 'function') return false;
    if (!host.groupId) {
        // SillyTavern's depth flag keeps the composer out of a continuation.
        await host.generate('continue', { depth: 1 });
        return true;
    }
    // Group generation invokes the host command a second time without the depth
    // option. Temporarily clear the composer and restore only in this same chat.
    const draft = readComposer();
    const hold = { draft, chat: host.chat, chatId: host.getCurrentChatId?.(), character: characterKey() };
    if (draft?.text) {
        heldGroupDraft = hold;
        writeComposer({ text: '' });
    }
    try { await host.generate('continue'); }
    finally {
        if (heldGroupDraft === hold) heldGroupDraft = null;
        if (groupDraftOwner(hold) && draft?.text && readComposer()?.text === '') writeComposer(draft);
    }
    return true;
}

const swipeSnapshot = message => ({
    send_date: message.send_date, gen_started: message.gen_started, gen_finished: message.gen_finished,
    extra: structuredClone(message.extra || {}),
});

/** Apply a generated historical version to the chosen host message only. */
export function setReplyVersion(index, text, { append = false } = {}) {
    const message = ctx().chat?.[index];
    if (!message || !isReply(message) || message.is_system) throw new Error('The selected reply is unavailable.');
    const before = structuredClone(message);
    message.swipes = Array.isArray(message.swipes) ? [...message.swipes] : [];
    message.swipe_info = Array.isArray(message.swipe_info) ? structuredClone(message.swipe_info) : [];
    const original = Number(message.swipe_id ?? 0);
    message.swipes[original] = message.mes;
    message.swipe_info[original] = swipeSnapshot(message);
    const swipe = append ? original : message.swipes.length;
    message.swipe_id = swipe;
    message.mes = text;
    const extra = structuredClone(message.extra || {});
    delete extra.display_text;
    if (!append) for (const field of [KEY, 'api', 'model', 'reasoning', 'reasoning_signature', 'reasoning_duration', 'token_count']) delete extra[field];
    message.extra = extra;
    message.swipes[swipe] = text;
    message.swipe_info[swipe] = swipeSnapshot(message);
    return { message, before };
}

export function selectReplyVersion(index, swipe) {
    const message = ctx().chat?.[index];
    if (!message || typeof message.swipes?.[swipe] !== 'string') throw new Error('That swipe is no longer available.');
    const original = Number(message.swipe_id ?? 0);
    if (original === swipe) return message;
    message.swipe_info ??= [];
    message.swipes[original] = message.mes;
    message.swipe_info[original] = swipeSnapshot(message);
    const chosen = message.swipe_info[swipe];
    message.swipe_id = swipe;
    message.mes = message.swipes[swipe];
    if (chosen) {
        for (const key of ['send_date', 'gen_started', 'gen_finished']) message[key] = chosen[key];
        message.extra = structuredClone(chosen.extra || {});
    } else {
        message.extra = structuredClone(message.extra || {});
        delete message.extra[KEY];
    }
    updateReplyVersion(index);
    return message;
}

export function updateReplyVersion(index) {
    const host = ctx(), message = host.chat?.[index];
    if (!message) return;
    if (message.swipes?.[message.swipe_id] !== undefined) {
        message.swipes[message.swipe_id] = message.mes;
        message.swipe_info ??= [];
        message.swipe_info[message.swipe_id] = swipeSnapshot(message);
    }
    host.updateMessageBlock?.(index, message);
    host.swipe?.refresh?.(true, false);
}

export function restoreReplySnapshot(index, before, expected = ctx().chat?.[index]) {
    const message = ctx().chat?.[index];
    if (!message || message !== expected || !before) return false;
    for (const key of Object.keys(message)) delete message[key];
    Object.assign(message, structuredClone(before));
    const host = ctx();
    host.updateMessageBlock?.(index, message);
    host.swipe?.refresh?.(true, false);
    return true;
}
