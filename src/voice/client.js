// V1: the desktop voice server (estate/apps/chatterbox-voice, branch ri-v1), reached over Tailscale only.
//
// Reach: RI runs in TauriTavern's WebView, a browser, so the call is either direct (the server answers with CORS
// headers) or through SillyTavern's own CORS proxy (`/proxy/<url>`, when its config enables it). The probe tries the
// direct call first and keeps whichever answers; the answer is saved per device for the session. No model call: the
// voice server renders audio, and RI's text routes are untouched.
import { settings, saveSettings } from '../store.js';
import { diagnoseLocal, noteVoiceHealth, voiceRoute } from '../routing.js';
import { pcm16ToFloat } from './audio.js';

export const PROBE_MS = 4000;
const SPEAK_MS = 180 * 1000;
/** Server defaults. The client sends a setting when its value differs from the default. */
export const VOICE_DEFAULTS = Object.freeze({ exaggeration: 0.65, cfg_weight: 0.5, temperature: 0.8, steps: 24 });
/**
 * The saved voice settings: { url, key, verify, lift, presets, voices: { [castKey]: { id, name, seconds, at, delivery } } }.
 * delivery holds the three settings from delivery.js. deliveryOf also reads legacy raw values.
 */
export function voiceSettings() {
    const st = settings();
    const config = st.voice && typeof st.voice === 'object' ? st.voice : (st.voice = {});
    config.voices ||= {};
    if (config.verify === undefined) config.verify = true;
    return config;
}

export function saveVoiceSettings(patch = {}) {
    Object.assign(voiceSettings(), patch);
    saveSettings();
}

let reach = null;

function savedReach() {
    const route = voiceRoute();
    return route.ok && reach?.url === route.url && reach.key === route.key ? reach : null;
}

/** The choice wins. Until a connection reports its engine, the default is line by line. */
export function readingMode(fallback = 'lines') {
    const choice = voiceSettings().readingMode;
    if (choice === 'whole' || choice === 'lines') return choice;
    const saved = savedReach();
    return saved ? (saved.status?.engine === 'voxcpm2' ? 'whole' : 'lines') : fallback;
}

export function canStreamSpeech() {
    return savedReach()?.status?.streaming === true && typeof globalThis.ReadableStream?.prototype?.getReader === 'function'
        && 'body' in (globalThis.Response?.prototype || {});
}

/** How this device reaches the server: 'direct', 'proxy', or '' before a probe. */
export const reachMode = () => savedReach()?.mode || '';

function endpoint(route, path, mode = reachMode()) {
    return mode === 'proxy' ? `/proxy/${route.url}${path}` : `${route.url}${path}`;
}

function timeout(ms, signal) {
    const controller = new AbortController();
    const late = () => controller.abort(new Error('The desktop voice did not answer in time.'));
    let timer = setTimeout(late, ms);
    const stop = () => controller.abort(signal?.reason);
    signal?.addEventListener?.('abort', stop, { once: true });
    // A streamed passage can take longer than the limit to arrive in full, so each piece of audio starts the wait again.
    const again = () => { clearTimeout(timer); timer = setTimeout(late, ms); };
    return { signal: controller.signal, again, done: () => { clearTimeout(timer); signal?.removeEventListener?.('abort', stop); } };
}

async function call(route, path, { method = 'GET', body, headers = {}, ms = PROBE_MS, signal, mode, fetcher = globalThis.fetch, read } = {}) {
    if (signal?.aborted) throw signal.reason;
    const limit = timeout(ms, signal);
    try {
        const response = await fetcher(endpoint(route, path, mode), { method, body, signal: limit.signal,
            headers: { ...(route.key ? { Authorization: `Bearer ${route.key}` } : {}), ...headers } });
        return read ? await read(response, limit.signal, limit.again) : response;
    } finally { limit.done(); }
}

/**
 * Check the voice server: { ok, mode, status, reason }. status is the server's /status answer, which names its
 * defaults, whether it has the line check, and whether a speed control exists (ri-v1 has none).
 */
export async function probe({ fetcher = globalThis.fetch, signal, ms = PROBE_MS } = {}) {
    const route = voiceRoute();
    if (!route.ok) return { ok: false, mode: '', status: null, reason: route.problem };
    const reasons = [];
    // An HTTP answer on the direct call means the desktop is reachable and its voice server is not working; no
    // answer at all reads as Tailscale off on the phone or the desktop asleep (diagnoseLocal). The proxy's own errors
    // come from SillyTavern, so they say nothing about the desktop.
    let answered = false;
    for (const mode of ['direct', 'proxy']) {
        try {
            const status = await call(route, '/status', { mode, ms, signal, fetcher });
            if (!status.ok) { reasons.push(`${mode}: status ${status.status}`); if (mode === 'direct') answered = true; continue; }
            const body = await status.json();
            const keyed = await call(route, '/v1/models', { mode, ms, signal, fetcher });
            if (keyed.status === 401) return { ok: false, mode, status: body, reason: 'The desktop voice refused the key. Copy the key from the .key file beside its server.' };
            if (!keyed.ok) { reasons.push(`${mode}: models ${keyed.status}`); answered = true; continue; }
            if (signal?.aborted) throw signal.reason;
            reach = { url: route.url, key: route.key, mode, status: body };
            noteVoiceHealth(true);
            return { ok: true, mode, status: body, reason: '' };
        } catch (error) {
            if (signal?.aborted) throw error;
            reasons.push(`${mode}: ${String(error?.message || error).slice(0, 80)}`);
        }
    }
    forgetReach();
    const diagnosis = diagnoseLocal(answered ? 'refused' : 'silent', route.url, { server: 'voice server' });
    const reason = `The desktop voice is unavailable. ${diagnosis}`;
    noteVoiceHealth(false, 'probe', Date.now, diagnosis);
    return { ok: false, mode: '', status: null, detail: reasons.join('; '), reason };
}

/** Reach the server, probing first when this device has not reached it at this address yet. */
export async function ensureReach(options = {}) {
    const route = voiceRoute();
    if (!route.ok) return { ok: false, reason: route.problem };
    const saved = savedReach();
    if (saved) return { ok: true, mode: saved.mode, status: saved.status };
    return probe(options);
}

/** Forget how the server was reached, so the next call probes again (after a failure or a new address). */
export function forgetReach() { reach = null; }

const header = (response, name) => {
    const value = response.headers.get(`X-Chatterbox-${name}`);
    if (value === null) return '';
    try { return decodeURIComponent(value); } catch { return value; }
};

async function readPcmStream(body, signal, onSamples, arrived) {
    const reader = body.getReader();
    const cancel = () => { void reader.cancel().catch(() => {}); };
    signal.addEventListener('abort', cancel, { once: true });
    let spare = null, count = 0, done = false;
    try {
        while (!done) {
            if (signal.aborted) throw signal.reason;
            const next = await reader.read();
            if (signal.aborted) throw signal.reason;
            done = next.done;
            if (done || !next.value.length) continue;
            arrived();
            let bytes = next.value;
            if (spare !== null) {
                bytes = new Uint8Array(bytes.length + 1);
                bytes[0] = spare;
                bytes.set(next.value, 1);
            }
            spare = bytes.length % 2 ? bytes[bytes.length - 1] : null;
            const samples = pcm16ToFloat(bytes);
            if (samples.length) {
                count += samples.length;
                onSamples(samples);
            }
        }
        if (!count || spare !== null) throw new Error('The desktop voice sent incomplete audio.');
        return count;
    } finally {
        signal.removeEventListener('abort', cancel);
        if (!done && !signal.aborted) cancel();
        reader.releaseLock();
    }
}

/**
 * Render one line or passage as 24 kHz samples, with the seed and timing in info.
 * When onSamples receives a stream, the returned samples field is null.
 */
export async function speak({ text, voice = 'default', seed, whole = false, knobs = {}, verify = false, names = [], eq = true, signal, fetcher = globalThis.fetch, onSamples } = {}) {
    const route = voiceRoute();
    if (!route.ok) throw Object.assign(new Error(route.problem), { kind: 'setup' });
    const body = { ...(whole ? {} : { model: 'chatterbox' }), input: text, voice, response_format: 'pcm', seed };
    const stream = whole && onSamples && canStreamSpeech();
    if (stream) body.stream = true;
    if (!whole) {
        Object.assign(body, { verify, names, ...(eq === false ? { eq: false } : {}) });
        for (const [name, value] of Object.entries(knobs || {})) if (Number.isFinite(value) && value !== VOICE_DEFAULTS[name]) body[name] = value;
    }
    const started = Date.now();
    const read = async (response, requestSignal, arrived) => {
        if (!response.ok) {
            const reason = await response.json().then(data => data.error, () => '').catch(() => '');
            throw Object.assign(new Error(reason || `The desktop voice answered ${response.status}.`), { kind: response.status === 401 ? 'key' : 'server' });
        }
        const streamed = Boolean(stream && typeof response.body?.getReader === 'function');
        const samples = streamed ? null : pcm16ToFloat(new Uint8Array(await response.arrayBuffer()));
        const count = streamed ? await readPcmStream(response.body, requestSignal, onSamples, arrived) : samples.length;
        return { response, samples, count, streamed };
    };
    const { response, samples, count, streamed } = await call(route, '/v1/audio/speech', {
        method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' }, ms: SPEAK_MS, signal, fetcher, read,
    });
    let settingsUsed = null;
    try { settingsUsed = JSON.parse(response.headers.get('X-Chatterbox-Settings') || 'null'); } catch { settingsUsed = null; }
    return { samples, info: {
        seed: Number(header(response, 'Seed')) || seed, check: header(response, 'Check') || (verify ? 'not reported' : 'off'),
        heard: header(response, 'Heard'), diffs: header(response, 'Diffs'), names: header(response, 'Names'),
        renders: Number(header(response, 'Renders')) || 1, waited: Number(header(response, 'Waited')) || 0,
        waitedFor: header(response, 'Waited-For'), streamed, seconds: Number(header(response, 'Seconds')) || count / 24000,
        elapsed: (Date.now() - started) / 1000, settings: settingsUsed,
    } };
}

/** Send a checked reference clip (WAV bytes) as a voice: { voice_id, seconds }. */
export async function addVoice(name, wav, { fetcher = globalThis.fetch, signal } = {}) {
    const route = voiceRoute();
    if (!route.ok) throw new Error(route.problem);
    const form = new FormData();
    form.append('name', name);
    form.append('files', new Blob([wav], { type: 'audio/wav' }), `${name}.wav`);
    const response = await call(route, '/v1/audio/voices', { method: 'POST', body: form, ms: 60000, signal, fetcher });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `The desktop voice answered ${response.status}.`);
    return data;
}

/** Forget a voice on the server. A voice already gone counts as removed. */
export async function removeVoice(id, { fetcher = globalThis.fetch } = {}) {
    const route = voiceRoute();
    if (!route.ok) throw new Error(route.problem);
    const response = await call(route, `/v1/audio/voices/${encodeURIComponent(id)}`, { method: 'DELETE', fetcher });
    if (!response.ok && response.status !== 404) throw new Error(`The desktop voice answered ${response.status}.`);
}
