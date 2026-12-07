// V1: read a reply aloud. Each quoted line is rendered on the desktop in its speaker's cloned voice, one line per call,
// and played as soon as it lands while the rest render. Playback runs on one AudioContext that the tap resumes, which
// is what an Android WebView needs. Every reading leaves a receipt in the request log that names each line's voice,
// settings, seed and check, how long a line waited for the desktop, and the names to judge by ear.
//
// V2: each line carries its speaker's delivery (delivery.js), this reply's moment change and, when she turned it on, the
// line's own lift. Rendered lines are cached in memory one by one, under the reply and swipe plus everything that shapes
// the audio (voice, seed, the three knobs, the line check, the words), so a replay costs nothing and a changed setting
// renders only the lines it changes. A swipe, an edit, a deletion or a chat change drops the reply's lines.
import { ctx, toast } from '../st.js';
import { addLog, updateLog } from '../log.js';
import { PAUSE, replyLines, replyPassages, seedFor, splitLines } from './text.js';
import { FADE_S, LEVEL, RATE, prepareLine, rmsGain } from './audio.js';
import { canStreamSpeech, ensureReach, forgetReach, readingMode, speak, voiceSettings } from './client.js';
import { DELIVERY_DEFAULT, applyDelivery, deliveryOf, dropMoments, knobsFor, momentFor, momentWords, pauseFactor } from './delivery.js';

const MAX_CACHE_BYTES = 20 * 1024 * 1024;
const cache = new Map();
let cacheBytes = 0;
function cacheSet(key, entry) {
    if (cache.has(key)) {
        const old = cache.get(key);
        cacheBytes -= old?.samples?.byteLength || 0;
        cache.delete(key);
    }
    const size = entry?.samples?.byteLength || 0;
    while (cache.size > 0 && cacheBytes + size > MAX_CACHE_BYTES) {
        const [oldestKey, oldestVal] = cache.entries().next().value;
        cache.delete(oldestKey);
        cacheBytes -= oldestVal?.samples?.byteLength || 0;
    }
    cache.set(key, entry);
    cacheBytes += size;
}
const listeners = new Set();
let audio = null;
let current = null;

/** The people who can speak in this chat: the characters, then her persona. main speaks an unattributed quote. */
export function castFor(message, host = ctx()) {
    const members = [];
    const character = c => c && c.name && members.push({ name: c.name, key: `char:${c.avatar || c.name}`, kind: 'character' });
    if (host.groupId) {
        const group = (host.groups || []).find(item => String(item.id) === String(host.groupId));
        for (const avatar of group?.members || []) character((host.characters || []).find(c => c.avatar === avatar));
    } else if (host.characterId !== undefined && host.characterId !== null) character(host.characters?.[host.characterId]);
    if (host.name1) members.push({ name: host.name1, key: `persona:${host.name1}`, kind: 'persona' });
    const main = members.find(member => member.kind === 'character' && member.name === message?.name)
        || members.find(member => member.kind === 'character') || members[0] || null;
    return { cast: members, main };
}

/** The voice a cast member speaks in: their own clip, else the main character's, else the server's built-in voice. */
export function voiceFor(member, main, voices = voiceSettings().voices) {
    const own = member && voices[member.key];
    if (own?.id) return { id: own.id, delivery: deliveryOf(own), borrowed: '' };
    const lead = main && voices[main.key];
    if (lead?.id) return { id: lead.id, delivery: deliveryOf(lead), borrowed: main.name };
    return { id: 'default', delivery: { ...DELIVERY_DEFAULT }, borrowed: 'the built-in voice' };
}

/**
 * Plan a reply in passages or spoken lines. Moment and lift change delivery when reading line by line.
 */
export function planReading(message, host = ctx(), { mode = readingMode(), streaming = canStreamSpeech(), moment = {}, lift = voiceSettings().lift === true } = {}) {
    const { cast, main } = castFor(message, host);
    if (mode === 'whole') {
        const voice = voiceFor(main, main);
        const passages = replyPassages(message?.mes, streaming);
        return passages.map((text, index) => ({
            text, voice: voice.id, voiceName: voice.borrowed || main.name, seed: seedFor(text, voice.id),
            pause: index < passages.length - 1 ? PAUSE.paragraph : 0,
        }));
    }
    const lines = replyLines(message?.mes || '', { cast, main }).map(line => {
        const voice = voiceFor(line.speaker, main);
        return { ...line, voice: voice.id, delivery: voice.delivery, borrowed: voice.borrowed, seed: seedFor(line.text, voice.id) };
    });
    return applyDelivery(lines, { moment, lift });
}

const chatId = host => String(host.getCurrentChatId?.() || host.chatId || '');
/** A reply's key: its chat, reply, swipe and text. A moment change and its cached lines live under it. */
export const cacheKey = (host, mesId, message) => `${chatId(host)}|${mesId}|${message?.swipe_id ?? 0}|${seedFor(message?.mes || '')}`;

const knobText = knobs => ['exaggeration', 'cfg_weight', 'temperature'].map(name => `${name}=${knobs?.[name]}`).join(',');
/** One line's cache key: the reply's key plus everything that shapes its audio. A line is reused only when all match. */
export const lineKey = (replyKey, line, verify) => `${replyKey}|${line.voice}|${line.seed}|${verify ? 'checked' : 'unchecked'}|${knobText(line.knobs)}|${line.text}`;

/** Drop the cached lines and moment changes of one reply, or of every reply. */
export function dropReply(mesId) {
    for (const key of [...cache.keys()]) {
        if (mesId === undefined || key.split('|')[1] === String(mesId)) {
            const old = cache.get(key);
            cacheBytes -= old?.samples?.byteLength || 0;
            cache.delete(key);
        }
    }
    if (cacheBytes < 0) cacheBytes = 0;
    dropMoments(mesId === undefined ? undefined : `${chatId(ctx())}|${mesId}|`);
    if (current && (mesId === undefined || current.mesId === Number(mesId))) stopReading();
}

/** The cached lines' keys; field 1 of each is the reply. */
export const cachedReplies = () => [...cache.keys()];

/** Hear each change of state: { mesId, status: 'rendering'|'playing'|'done'|'stopped'|'failed', reason }. */
export function onVoiceState(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

function tell(state) {
    if (current) Object.assign(current.state, state);
    for (const fn of listeners) { try { fn({ ...state }); } catch { /* a listener must not stop playback */ } }
}

/** What is reading now, for the message button and the tests. */
export function voiceState() {
    return current ? { mesId: current.mesId, ...current.state, lines: current.lines.map(line => ({ ...line, samples: undefined })) } : null;
}

/** The shared audio context, created and resumed inside the tap so a WebView lets it play. */
export function audioContext() {
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctx) return null;
    if (!audio || audio.state === 'closed') {
        try { audio = new Ctx({ sampleRate: RATE }); } catch { audio = new Ctx(); }
    }
    audio.resume?.().catch(() => {});
    return audio;
}

/** Stop the reading in progress, keeping what was already rendered for a replay. */
export function stopReading() {
    if (!current) return;
    const was = current;
    current = null;
    was.stopped = true;
    was.controller.abort(new Error('Stopped.'));
    stopSources(was);
    for (const fn of listeners) { try { fn({ mesId: was.mesId, status: 'stopped', reason: '' }); } catch { /* ignore */ } }
}

function stopSources(reading) {
    for (const source of reading.sources) {
        try { source.stop(); } catch { /* already ended */ }
        try { source.disconnect(); } catch { /* already disconnected */ }
    }
    reading.sources.length = 0;
}

function schedule(reading, samples, pause, contiguous = false) {
    const context = reading.context;
    if (!context) return 0;
    const buffer = context.createBuffer(1, samples.length, RATE);
    buffer.copyToChannel(samples, 0);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    // Pick up at the last sample whenever audio is ready before the buffer runs out.
    const start = Math.max(reading.at, context.currentTime + (contiguous ? 0 : 0.03));
    source.start(start);
    reading.sources.push(source);
    reading.at = start + buffer.duration + pause;
    return start;
}

const START_BUFFER_S = 2;

function playStream(reading, pause, startSound) {
    const fade = Math.round(FADE_S * RATE);
    const parts = [];
    let tail = new Float32Array(0), length = 0, gain;

    const play = (samples, last) => {
        const ready = samples.map((value, index) => {
            const fadeIn = Math.min(1, (length + index) / fade);
            const fadeOut = last ? Math.min(1, (samples.length - 1 - index) / fade) : 1;
            return Math.max(-LEVEL.peak, Math.min(LEVEL.peak, value * gain)) * fadeIn * fadeOut;
        });
        schedule(reading, ready, last ? pause : 0, length > 0);
        parts.push(ready);
        length += ready.length;
        if (parts.length === 1) startSound();
    };

    return {
        push(samples) {
            const joined = new Float32Array(tail.length + samples.length);
            joined.set(tail);
            joined.set(samples, tail.length);
            // Keep five milliseconds on hand so the end can fade when the stream closes.
            // Nothing plays until two seconds are on hand. VoxCPM2 makes audio at about real time on the desktop (measured
            // 3 December 2026: 0.99 to 1.04 of real time, running up to 1.9 s behind), so without this head start the sound stutters.
            if (!length && joined.length < START_BUFFER_S * RATE) { tail = joined; return; }
            const cut = Math.max(0, joined.length - fade);
            tail = joined.slice(cut);
            if (cut) {
                // Use up to the first second on hand so the first piece can play right away.
                gain ??= rmsGain(joined.subarray(0, RATE));
                play(joined.subarray(0, cut), false);
            }
        },
        finish() {
            gain ??= rmsGain(tail);
            play(tail, true);
            const samples = new Float32Array(length);
            let offset = 0;
            for (const part of parts) {
                samples.set(part, offset);
                offset += part.length;
            }
            return samples;
        },
    };
}

const lineReceipt = (line, n, of) => {
    const parts = [`Line ${n} of ${of}: ${line.speaker?.name || 'unattributed'} (${line.how})`,
        line.borrowed ? `in ${line.borrowed === 'the built-in voice' ? line.borrowed : `${line.borrowed}'s voice`}, no clip of their own` : `voice ${line.voice}`,
        `seed ${line.info?.seed ?? line.seed}`];
    if (line.info) {
        parts.push(`check ${line.info.check}`);
        if (line.info.renders > 1) parts.push(`rendered ${line.info.renders} times`);
        if (line.info.waited >= 0.5) parts.push(`waited ${line.info.waited.toFixed(1)} s for ${line.info.waitedFor || 'the desktop'}`);
        parts.push(`${line.info.elapsed.toFixed(1)} s to render`);
    } else parts.push('from the cache, no call');
    parts.push(`exaggeration ${line.knobs.exaggeration}, cfg_weight ${line.knobs.cfg_weight}, temperature ${line.knobs.temperature}`);
    if (line.lift) parts.push(`lifted ${line.lift} for ${line.liftWhy.join(' and ')}`);
    return `${parts.join(', ')}: "${line.text}"`;
};

const passageReceipt = (passage, index, count) => {
    const seconds = (passage.samples.length / RATE).toFixed(2);
    const source = passage.cached ? (passage.streamed ? 'Originally streamed.' : 'Originally buffered until the full passage arrived.')
        : passage.streamed ? 'Streamed.' : 'Buffered until the full passage arrived.';
    const timing = passage.cached ? ' No request on replay.' : passage.firstSound === undefined ? ''
        : ` First audio scheduled ${passage.firstSound.toFixed(2)} seconds after the request.`;
    return `Passage ${index} of ${count}, ${passage.text.length} characters, ${seconds} seconds of audio, seed ${passage.seed}, ${passage.cached ? 'from the cache' : 'rendered on the desktop'}. ${source}${timing}`;
};

/**
 * Read a reply aloud, or stop it when it is the one reading. moment is this reply's change; left out, the reply's
 * saved moment (memory only) applies. Returns the reading's end state. host and fetcher are test hooks.
 */
export async function readReply(mesId, { host = ctx(), fetcher, moment } = {}) {
    const id = Number(mesId);
    if (current?.mesId === id && moment === undefined) { stopReading(); return { status: 'stopped' }; }
    stopReading();
    const message = host.chat?.[id];
    const key = cacheKey(host, id, message);
    const change = moment ?? momentFor(key);
    const verify = voiceSettings().verify !== false;
    let mode = readingMode(null);
    let streaming = canStreamSpeech();
    const makePlan = () => {
        const lines = planReading(message, host, { mode, streaming, moment: change });
        const keys = lines.map(line => mode === 'whole' ? `${key}|whole|${line.voice}|${line.seed}|${line.text}` : lineKey(key, line, verify));
        return { lines, keys, fromCache: keys.filter(k => cache.has(k)).length };
    };
    let plan = mode ? makePlan() : { lines: [], keys: [], fromCache: 0 };
    const empty = () => {
        const reason = mode === 'whole' ? 'This reply has no text to read.'
            : 'This reply has no spoken dialogue in double quotes, so there is nothing to read. Narration and thoughts are not read.';
        current = null;
        toast('info', reason);
        tell({ mesId: id, status: 'empty', reason });
        return { status: 'empty' };
    };
    if (mode && !plan.lines.length) return empty();
    const context = audioContext();
    const reading = current = { mesId: id, controller: new AbortController(), sources: [], context, at: context ? context.currentTime + 0.05 : 0,
        lines: plan.lines, state: { mesId: id, status: 'rendering', reason: '', started: Date.now(), moment: mode === 'whole' ? {} : change } };
    tell({ mesId: id, status: 'rendering', reason: '' });
    const startLog = () => {
        const { lines, fromCache } = plan;
        if (!lines.length) return addLog({ what: 'Read aloud' });
        const cacheWords = fromCache && fromCache === lines.length ? ', replayed from the cache' : fromCache ? `, ${fromCache} from the cache` : '';
        const words = mode === 'whole' ? '' : momentWords(change);
        const summary = mode === 'whole'
            ? `One voice (${lines[0].voiceName}) across ${lines.length} passage${lines.length === 1 ? '' : 's'}`
            : `Reply ${id}: ${lines.length} spoken line${lines.length === 1 ? '' : 's'} on the desktop voice${words ? `, ${words} for this reply` : ''}`;
        return addLog({ what: 'Read aloud', details: [`${summary}${cacheWords}.`] });
    };
    let log = mode && mode !== 'whole' ? startLog() : null;
    const finish = (status, reason = '', detail = '') => {
        if (current === reading) { tell({ mesId: id, status, reason }); if (status !== 'playing') current = null; }
        const heard = mode === 'whole' ? [] : [...new Set(reading.lines.flatMap(line => String(line.info?.names || '').split(',').map(name => name.trim()).filter(Boolean)))];
        const receipt = mode === 'whole' ? passageReceipt : lineReceipt;
        const details = reading.lines.filter(line => line.info || line.cached).map((line, index) => receipt(line, index + 1, reading.lines.length));
        if (heard.length) details.push(`Names to judge by ear: ${heard.join(', ')}.`);
        if (reason) details.push(detail ? `${reason} (${detail})` : reason);
        updateLog(log || startLog(), { ok: status === 'done', status: status === 'done' ? '' : status === 'stopped' ? 'Stopped' : 'Failed', details,
            result: status === 'done' ? 'Read aloud.' : reason || 'Stopped.' });
        return { status, reason, lines: reading.lines };
    };
    if (!mode || plan.fromCache < plan.lines.length) {
        const signal = reading.controller.signal;
        const reach = await ensureReach({ fetcher, signal }).catch(error => {
            if (signal.aborted) return null;
            throw error;
        });
        if (signal.aborted) return finish('stopped');
        if (!reach.ok) {
            const reason = reach.reason || 'The desktop voice is unavailable.';
            toast('warning', reason);
            return finish('failed', reason, reach.detail || '');
        }
        if (!mode || (mode === 'whole' && streaming !== canStreamSpeech())) {
            mode ||= readingMode();
            streaming = canStreamSpeech();
            plan = makePlan();
            reading.lines = plan.lines;
            tell({ mesId: id, status: 'rendering', reason: '', moment: mode === 'whole' ? {} : change });
            if (signal.aborted) return finish('stopped');
        }
    }
    if (!plan.lines.length) return empty();
    log ||= startLog();
    const whole = mode === 'whole';
    const names = whole ? [] : [...new Set(castFor(message, host).cast.map(member => member.name))];
    const signal = reading.controller.signal;
    let playing = false;
    const startPlaying = () => {
        if (!playing) {
            playing = true;
            tell({ mesId: id, status: 'playing', reason: '' });
        }
    };
    for (const [index, line] of reading.lines.entries()) {
        if (signal.aborted) return finish('stopped');
        const saved = cache.get(plan.keys[index]);
        if (saved) {
            Object.assign(line, saved, { info: null, cached: true });
            schedule(reading, line.samples, line.pause);
            startPlaying();
            continue;
        }
        try {
            const started = performance.now();
            const startSound = () => {
                if (context) line.firstSound = (performance.now() - started) / 1000;
                startPlaying();
            };
            const stream = whole && streaming ? playStream(reading, line.pause, startSound) : null;
            const delivery = whole ? {} : { knobs: line.knobs, verify, names };
            const { samples, info } = await speak({ text: line.text, voice: line.voice, seed: line.seed, whole, ...delivery,
                signal, fetcher, onSamples: stream?.push });
            if (signal.aborted) return finish('stopped');
            line.info = info;
            line.streamed = info.streamed;
            line.samples = info.streamed ? stream.finish() : prepareLine(samples);
            if (signal.aborted) return finish('stopped');
            cacheSet(plan.keys[index], { samples: line.samples, streamed: line.streamed });
            if (!info.streamed) {
                schedule(reading, line.samples, line.pause);
                startSound();
            }
        } catch (error) {
            if (signal.aborted) return finish('stopped');
            if (whole) stopSources(reading);
            forgetReach();
            const reason = `${whole ? 'Passage' : 'Line'} ${index + 1} of ${reading.lines.length} did not render: ${String(error?.message || error)}`;
            toast('warning', reason);
            return finish('failed', reason);
        }
    }
    await waitForEnd(reading);
    return finish(reading.stopped ? 'stopped' : 'done');
}

/** Wait until the scheduled audio has played, or the reading was stopped. */
function waitForEnd(reading) {
    const context = reading.context;
    if (!context) return Promise.resolve();
    return new Promise(resolve => {
        const check = () => {
            if (current !== reading || context.currentTime >= reading.at - 0.01) resolve();
            else setTimeout(check, Math.min(500, Math.max(50, (reading.at - context.currentTime) * 1000)));
        };
        check();
    });
}

/**
 * Render a test line in a voice and play it at once: the card's Play test line, each slider's Hear it, and the A/B.
 * delivery is the character's settings (null plays the default ones); a text of several sentences is read one
 * sentence per call with the paced pause between, as a reply would be.
 */
export async function playSample({ text, voice, delivery = null, eq = true, fetcher } = {}) {
    stopReading();
    const context = audioContext();
    const reach = await ensureReach({ fetcher });
    if (!reach.ok) throw new Error(reach.reason);
    const whole = readingMode() === 'whole';
    const use = delivery || DELIVERY_DEFAULT;
    const knobs = whole ? {} : knobsFor(use);
    const pause = whole ? PAUSE.sentence : Math.round(PAUSE.sentence * pauseFactor(use) * 100) / 100;
    const pieces = splitLines(text);
    const reading = current = { mesId: -1, controller: new AbortController(), sources: [], context, at: context ? context.currentTime + 0.05 : 0, lines: [], state: { mesId: -1, status: 'playing' } };
    let seconds = 0, info = null;
    for (const [index, piece] of pieces.entries()) {
        if (reading.controller.signal.aborted) break;
        const out = await speak({ text: piece.text, voice, seed: seedFor(piece.text, voice), whole, knobs, eq, verify: false, signal: reading.controller.signal, fetcher });
        const prepared = prepareLine(out.samples);
        info ||= out.info;
        seconds += prepared.length / RATE;
        if (context && current === reading) schedule(reading, prepared, index < pieces.length - 1 ? pause : 0);
    }
    if (context) await waitForEnd(reading);
    if (current === reading) current = null;
    return { seconds, info, knobs, pause, lines: pieces.length };
}
