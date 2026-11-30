// IG9: the scene backdrop on tap (her rulings of 25 and 26 November, DECISIONS). A Backdrop button draws the current place
// from the scene fields (place, environment, time, light, weather), with nobody in it, on her desktop's image desk, and
// sets the picture behind the chat for that scene. Nothing draws by itself, and there is no cloud route: with the desk
// off, the request waits on the phone and goes when the desk answers, with a note in the bar.
//
// Where it lives: on the newest reply's showing swipe (extra and the matching swipe_info slot, the way the diagnostics log
// is kept), so a swipe or a delete that takes the scene away takes its backdrop too, and a branch copies it. The backdrop
// behind the chat is the newest one at or before the newest reply, so a new scene keeps the old picture until she taps
// again. The picture itself stays on the desk (O10); the record keeps its address and the phone fetches it to show it.
//
// Paths considered (AGENTS.md): every field comes from capture's scene in code, so the backdrop needs no model call of
// its own; the one request is the picture job to the desk.
//
// The pure part (prompt, record, lookup, wait rules, scrim) runs in node (tests/t_backdrop.js); the button, the layer
// behind the chat and the retry loop mount only when a page is present.

import { deriveLight, plainWords, timePhrase } from './prompt-builder.js';
import { drawOnDesk, followOnDesk } from './desk-client.js';
import { swipeOf } from '../memory/fold.js';

export const BACKDROP_KEY = 'ri_backdrop';
export const BACKDROP_FUNCTION = 'backdrop';
export const RETRY_MS = 60 * 1000;
// The bake-off's style line (the desk's Backdrop recipe opens with the same words).
export const STYLE = 'Photograph, natural light, realistic proportions.';
export const EMPTY = 'The place is empty, with nobody in view.';

export class BackdropError extends Error {}

const tidy = s => String(s ?? '').replace(/\s+/g, ' ').replace(/\s+([,.;])/g, '$1').replace(/([,.;])\1+/g, '$1').replace(/^[\s,.;]+|[\s,;]+$/g, '').trim();
const value = v => (v && typeof v === 'object' && !Array.isArray(v) && Object.hasOwn(v, 'v') ? v.v : v);
const text = v => (typeof value(v) === 'string' ? value(v) : '');
// Capture's time field ("evening, day 3"): the story's day count is no picture fact.
const pictureTime = t => tidy(String(t || '').replace(/,?\s*\bday\s+\d+\b/gi, '').replace(/\b\d{1,2}:\d{2}\b/g, ''));
const INDOORS = /\b(room|inn|tavern|taproom|hall|kitchen|bedroom|bathroom|office|study|library|cellar|attic|corridor|hallway|chamber|parlou?r|shop|store|bar|pub|cafe|restaurant|apartment|flat|house|cabin|church|temple|chapel|cell|lobby|car|carriage|train|ship's cabin|inside|indoors)\b/i;

/** Whether the place reads as indoors, so the light is a lamp's and the sky stays out. */
export const indoorsOf = (place, environment = '') => INDOORS.test(`${place} ${environment}`);

/** The picture's shape for the screen she tapped on: portrait on a tall screen, landscape on a wide one, else square. */
export function shapeFor(width, height) {
    const r = Number(width) / Number(height);
    if (!Number.isFinite(r) || r <= 0) return 'portrait';
    return r < 0.8 ? 'portrait' : r > 1.25 ? 'landscape' : 'square';
}

/** The model the backdrop draws with: her ratings' choice for a place with nobody in it (profiles.backdrop). */
export function backdropModel(profiles) {
    const model = profiles?.backdrop?.model;
    if (!model || !profiles?.models?.[model]) throw new BackdropError('model-profiles.json names no model for the backdrop.');
    return model;
}

/**
 * The scene words a backdrop uses: the place, what the scene says about its surroundings, the time and the light. Story
 * names (everyone present and the names the records hold) are taken out, and who is present never enters.
 */
export function backdropScene(scene = {}, names = []) {
    const place = plainWords(text(scene.where) || text(scene.place), names);
    const environment = plainWords(text(scene.environment), names);
    const weather = plainWords(text(scene.weather), names);
    const time = timePhrase(pictureTime(plainWords(text(scene.time) || text(scene.when), names)));
    const indoors = scene.indoors ?? indoorsOf(place, environment);
    const light = text(scene.light) ? plainWords(text(scene.light), names) : deriveLight(time, weather, indoors);
    // Indoors, the weather is what the windows show (the first redraw on 30 November drew "cottage, kitchen" from outside in sun).
    return { place, environment, weather: indoors && weather ? `${weather} outside the windows` : weather, time, light, indoors };
}

/** Build the backdrop request from the scene: the model's profile settings and size, a prompt with nobody in it. */
export function buildBackdrop({ profiles, scene = {}, names = [], shape = 'portrait', model = null }) {
    model ||= backdropModel(profiles);
    const profile = profiles?.models?.[model];
    if (!profile) throw new BackdropError(`model-profiles.json has no model "${model}".`);
    const size = profile.sizes?.[shape];
    if (!size) throw new BackdropError(`${profile.label} has no ${shape} size.`);
    const allNames = [...new Set([...names, ...(Array.isArray(value(scene.present)) ? value(scene.present) : String(text(scene.present)).split(/\s*,\s*|\s+and\s+/))].map(n => String(n || '').trim()).filter(Boolean))];
    const s = backdropScene(scene, allNames);
    if (!s.place && !s.environment) throw new BackdropError('The scene has no place yet. Add one in the Scene card, or wait for a reply that sets it.');
    const where = tidy([s.place, s.environment].filter(Boolean).join(', '));
    const when = tidy([s.time, s.light, s.weather].filter(Boolean).join(', '));
    const opening = s.indoors ? `Interior view inside ${where}` : `${where.charAt(0).toUpperCase()}${where.slice(1)}`;
    const prompt = tidy(`${STYLE} ${opening}${when ? `, ${when}` : ''}. ${EMPTY} Wide shot.`);
    const settings = { ...profile.settings };
    const negative = settings.cfg > 1 ? profile.negative : null;
    const summary = tidy(`Backdrop: ${where}${s.time ? `, ${s.time}` : ''}`).slice(0, 160);
    const built = { model, job: 'backdrop', prompt, negative, settings, width: size[0], height: size[1], shape, refs: [], summary,
        functionId: BACKDROP_FUNCTION, profileHash: hashOf(profile), modelLabel: profile.label, scene: s };
    Object.defineProperty(built, 'names', { value: allNames, enumerable: false });
    return built;
}

// The same canonical FNV-1a the builder stamps (prompt-builder.js profileHash); kept here so this file needs only the
// builder's word helpers.
function hashOf(v) {
    const canon = x => Array.isArray(x) ? `[${x.map(canon).join(',')}]` : x && typeof x === 'object'
        ? `{${Object.keys(x).sort().map(k => `${JSON.stringify(k)}:${canon(x[k])}`).join(',')}}` : JSON.stringify(x);
    let h = 0x811c9dc5;
    for (const ch of canon(v)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, '0');
}

// ---------- the record on the reply ----------

/** Store a backdrop record on a message's showing swipe: in extra and in the matching swipe_info slot. */
export function storeBackdrop(message, record) {
    if (!message) return null;
    const v = { swipe: swipeOf(message), ...record };
    if (!message.extra || typeof message.extra !== 'object') message.extra = {};
    message.extra[BACKDROP_KEY] = v;
    const info = Array.isArray(message.swipe_info) ? message.swipe_info[v.swipe] : null;
    if (info && typeof info === 'object') {
        if (!info.extra || typeof info.extra !== 'object') info.extra = {};
        info.extra[BACKDROP_KEY] = structuredClone(v);
    }
    return v;
}

/** The backdrop record of a message's showing swipe, or null (one copied from another swipe does not count). */
export function backdropOf(message) {
    const v = message?.extra?.[BACKDROP_KEY];
    return v && typeof v === 'object' && v.swipe === swipeOf(message) ? v : null;
}

const isReplyMessage = m => m && !m.is_user && !m.is_system;

/** The index of the newest reply, or -1. */
export function newestReply(chat = []) {
    for (let i = chat.length - 1; i >= 0; i--) if (isReplyMessage(chat[i])) return i;
    return -1;
}

/** The backdrop behind the chat: the newest drawn one at or before the newest reply, as { index, record }, or null. */
export function currentBackdrop(chat = []) {
    for (let i = newestReply(chat); i >= 0; i--) {
        const r = isReplyMessage(chat[i]) ? backdropOf(chat[i]) : null;
        if (r?.state === 'done' && r.pictureUrl) return { index: i, record: r };
    }
    return null;
}

/** Requests still waiting for the desk, newest first: [{ index, record }]. */
export function waitingBackdrops(chat = []) {
    const out = [];
    for (let i = chat.length - 1; i >= 0; i--) {
        const r = isReplyMessage(chat[i]) ? backdropOf(chat[i]) : null;
        if (r && (r.state === 'waiting' || r.state === 'sent')) out.push({ index: i, record: r });
    }
    return out;
}

/** The note the bar shows while a backdrop waits for the desk. */
export function waitNote(address, reason = '') {
    const where = String(address || '').replace(/^https?:\/\//, '');
    return `Waiting for the image desk${where ? ` at ${where}` : ''}${reason ? `: ${reason}` : ''}. It draws when the desk answers`;
}

/**
 * Send one backdrop job and record what happened on its reply. An unreachable desk leaves the record waiting with the
 * job kept, so the retry loop can send it unchanged; any other failure is final and said plainly.
 * Returns the record as stored.
 */
export async function sendBackdrop({ address, message, body, built = null, draw = drawOnDesk, follow = followOnDesk, live = m => m, onNote, fetchImpl, now = Date.now() }) {
    const before = backdropOf(message) || {};
    let base = storeBackdrop(message, { ...before, state: 'sent', body, summary: built?.summary ?? before.summary ?? '', askedAt: before.askedAt || now, triedAt: now });
    // The desk's job id is kept as soon as the desk names it, so a chat that reloads mid-draw follows the same job.
    const hear = (words, view) => {
        if (view?.id && view.id !== base.jobId) { const at = live(message) || message; base = storeBackdrop(at, { ...base, jobId: view.id }); }
        onNote?.(words, view);
    };
    // live(message) is the same reply in the chat as it is now (a reload replaces the message objects), or null when
    // that chat is no longer open.
    const put = record => storeBackdrop(live(message) || message, record);
    try {
        const r = before.jobId && before.state === 'sent'
            ? await follow(address, before.jobId, { onNote: hear, fetchImpl })
            : await draw(address, body, { onNote: hear, fetchImpl });
        return put({ ...base, state: 'done', jobId: r.job?.id || base.jobId || null, pictureUrl: r.pictureUrl, receipt: r.receipt ? { model: r.receipt.model ?? null, recipe: r.receipt.recipe ?? null } : null, drawnAt: now, error: null });
    } catch (err) {
        if (err?.unreachable || /Set the image desk/.test(err?.message || '')) return put({ ...base, state: base.jobId ? 'sent' : 'waiting', error: err.message, waitingDesk: true });
        // The desk lost a job it had (restarted): send the request again.
        if (err?.status === 404 && before.jobId) return put({ ...base, state: 'waiting', jobId: null, error: err.message });
        return put({ ...base, state: 'failed', error: err?.message || String(err) });
    }
}

// ---------- the scrim ----------

const channel = c => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
export const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
export const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const over = (top, alpha, under) => top.map((c, i) => c * alpha + under[i] * (1 - alpha));

/**
 * The scrim over the picture for the chat's text colours (the body text first, then narration, quotes and the rest):
 * dark when the body text is light, light when it is dark, at the lightest alpha that keeps WCAG 2.2 AA (4.5:1) for
 * every colour against the worst picture pixel (white under a dark scrim, black under a light one). ratio is the
 * lowest contrast left.
 */
export function scrimFor(colours = [[220, 220, 210]], { lightest = null, darkest = null } = {}) {
    const list = (Array.isArray(colours[0]) ? colours : [colours]).filter(c => Array.isArray(c) && c.length === 3);
    if (!list.length) list.push([220, 220, 210]);
    const light = luminance(list[0]) > 0.18;
    const colour = light ? [0, 0, 0] : [255, 255, 255];
    // The worst pixel: white or black, unless the picture's own lightest (or darkest) area is known (pictureExtremes).
    const worst = light ? lightest || [255, 255, 255] : darkest || [0, 0, 0];
    const lowest = alpha => Math.min(...list.map(t => contrast(t, over(colour, alpha, worst))));
    for (let a = 50; a <= 96; a += 2) {
        const alpha = a / 100;
        if (lowest(alpha) >= 4.5) return { colour, alpha, ratio: lowest(alpha) };
    }
    return { colour, alpha: 0.96, ratio: lowest(0.96) };
}

/**
 * The lightest and darkest areas of a picture from its pixels (RGBA, as a canvas gives them), read from a copy scaled
 * down to about 128 px wide so each sample is an area a line of text covers rather than one stray pixel.
 */
export function pictureExtremes(data) {
    let lightest = null, darkest = null, hi = -1, lo = 2;
    for (let i = 0; i + 2 < data.length; i += 4) {
        const px = [data[i], data[i + 1], data[i + 2]];
        const l = luminance(px);
        if (l > hi) { hi = l; lightest = px; }
        if (l < lo) { lo = l; darkest = px; }
    }
    return { lightest, darkest };
}

// ---------- the page: button, layer behind the chat, retry loop ----------

if (typeof document !== 'undefined') {
    import('./backdrop-page.js').then(m => m.mountBackdrop()).catch(err => console.error('[RI] the backdrop did not load', err));
}
