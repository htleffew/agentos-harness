// IG9 on the page: the layer behind the chat, the tap that draws a backdrop, and the loop that sends a waiting request
// when the image desk answers. The rules themselves are in backdrop.js and run in node.
import { ctx, on, toast } from '../st.js';
import { settings } from '../store.js';
import { sceneAt } from '../state.js';
import { jobStarted, jobFinished, setJobWaiting } from '../job-activity.js';
import { fold } from '../memory/fold.js';
import { knownNames } from '../memory/event-seeds.js';
import { loadProfiles } from './prompt-builder.js';
import { deskJob } from './desk-client.js';
import { BackdropError, RETRY_MS, buildBackdrop, currentBackdrop, newestReply, pictureExtremes, scrimFor, sendBackdrop, shapeFor, waitNote, waitingBackdrops } from './backdrop.js';

const LAYER_ID = 'ri-backdrop';
const state = { mounted: false, busy: false, timer: null, shown: '', objectUrl: '', extremes: null, jobs: new Map() };
const address = () => settings().imageDesk?.address || '';
const chatId = () => String(ctx().getCurrentChatId?.() || '');
const save = async () => { try { await ctx().saveChat?.(); } catch { /* saved with the next change */ } };

function layer() {
    let el = document.getElementById(LAYER_ID);
    if (!el) {
        el = document.createElement('div');
        el.id = LAYER_ID;
        el.setAttribute('aria-hidden', 'true');
        el.append(Object.assign(document.createElement('div'), { className: 'ri-backdrop-scrim' }));
        // Right after SillyTavern's own background (#bg1, z-index -1), so it paints over that picture and under everything else.
        const bg = document.getElementById('bg_custom') || document.getElementById('bg1');
        if (bg) bg.after(el); else document.body.prepend(el);
    }
    return el;
}

const rgbOf = css => (String(css).match(/\d+(\.\d+)?/g) || []).slice(0, 3).map(Number);

// The chat's text colours: body text first (it picks a dark or a light scrim), then narration, quotes, names and times.
const TEXT_SAMPLES = ['#chat .mes_text', '#chat .mes_text em, #chat .mes_text i', '#chat .mes_text q', '#chat .mes_text u', '#chat .name_text', '#chat .timestamp'];

/** Set the scrim for the chat's own text colours, so every one keeps 4.5:1 over the picture's lightest area. */
function setScrim(el) {
    const colours = TEXT_SAMPLES.map(sel => document.querySelector(sel)).filter(Boolean).map(e => rgbOf(getComputedStyle(e).color)).filter(c => c.length === 3);
    if (!colours.length) colours.push(rgbOf(getComputedStyle(document.getElementById('chat') || document.body).color));
    const { colour, alpha } = scrimFor(colours, state.extremes || {});
    el.style.setProperty('--ri-backdrop-scrim', `rgba(${colour.join(', ')}, ${alpha})`);
    el.dataset.scrimAlpha = String(alpha);
}

/** The picture's lightest and darkest areas, from a copy about 128 px wide; null when the picture cannot be read. */
async function extremesOf(blob) {
    try {
        const bmp = await createImageBitmap(blob);
        const w = 128, h = Math.max(1, Math.round(bmp.height * 128 / bmp.width));
        const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
        const g = canvas.getContext('2d', { willReadFrequently: true });
        g.drawImage(bmp, 0, 0, w, h);
        bmp.close?.();
        return pictureExtremes(g.getImageData(0, 0, w, h).data);
    } catch { return null; }
}

/** Show the chat's current backdrop, or take the layer away when it has none. */
export async function renderBackdrop() {
    const el = layer();
    const now = currentBackdrop(ctx().chat || []);
    const url = now?.record.pictureUrl || '';
    if (url === state.shown) { if (url) setScrim(el); return; }
    state.shown = url;
    if (!url) {
        el.classList.remove('ri-backdrop-on');
        el.style.backgroundImage = '';
        document.body.classList.remove('ri-has-backdrop');
        return;
    }
    try {
        // The picture comes from the desk each time; the phone keeps only its address (O10).
        const res = await fetch(url);
        if (!res.ok) throw new Error(`the desk answered ${res.status}`);
        const blob = await res.blob();
        if (state.shown !== url) return;
        state.extremes = await extremesOf(blob);
        if (state.shown !== url) return;
        if (state.objectUrl) URL.revokeObjectURL(state.objectUrl);
        state.objectUrl = URL.createObjectURL(blob);
        el.style.backgroundImage = `url("${state.objectUrl}")`;
        setScrim(el);
        el.classList.add('ri-backdrop-on');
        document.body.classList.add('ri-has-backdrop');
    } catch (err) {
        state.shown = '';
        console.warn('[RI] the backdrop picture did not load from the image desk', err);
    }
}

/** Send one waiting or new backdrop job, with its bar entry, and redraw the layer when it lands. */
async function run(message, body, built = null) {
    const chat = chatId();
    const key = message.send_date || message.mes?.slice(0, 40) || '';
    // The same reply in the chat as it is now: a reload replaces the message objects, and another chat may be open by then.
    const live = m => {
        if (chatId() !== chat) return null;
        const now = ctx().chat || [];
        return now.includes(m) ? m : now.find(x => x.send_date && x.send_date === m.send_date && x.mes === m.mes) || null;
    };
    let id = state.jobs.get(key);
    if (!id) { id = jobStarted({ job: 'backdrop', chatId: chat, key }); state.jobs.set(key, id); }
    const record = await sendBackdrop({ address: address(), message, body, built, live, onNote: words => { if (words) setJobWaiting(id, words.replace(/\.$/, '')); } });
    if (live(message)) await save();
    if (record.state === 'waiting' || record.state === 'sent') {
        setJobWaiting(id, waitNote(address()));
        startRetry();
        return record;
    }
    state.jobs.delete(key);
    if (record.state === 'done') { jobFinished(id, { ok: true, text: 'Backdrop drawn: it shows behind the chat' }); await renderBackdrop(); }
    else jobFinished(id, { ok: false, reason: record.error || 'the desk could not draw it' });
    return record;
}

/** The Backdrop button: one tap, one picture request built from the scene, with nobody in it. */
export async function tapBackdrop() {
    if (state.busy) { toast('info', 'A backdrop is already on its way.'); return null; }
    const c = ctx();
    const chat = c.chat || [];
    const at = newestReply(chat);
    if (at < 0) { toast('warning', 'There is no reply yet to hold a backdrop.'); return null; }
    state.busy = true;
    try {
        const profiles = await loadProfiles();
        const records = fold(chat, c.chatMetadata, {}).current || [];
        const names = knownNames(records, [c.name1, c.name2].filter(Boolean)).map(n => n.name);
        const built = buildBackdrop({ profiles, scene: sceneAt(), names, shape: shapeFor(globalThis.innerWidth, globalThis.innerHeight) });
        // A fresh seed each time, so drawing the backdrop again gives another picture (with none, the desk drew its saved seed every time).
        const body = deskJob(built, { fn: 'backdrop', profiles, seed: Math.floor(Math.random() * 2 ** 31) });
        return await run(chat[at], body, built);
    } catch (err) {
        toast(err instanceof BackdropError ? 'warning' : 'error', err.message || String(err));
        return null;
    } finally {
        state.busy = false;
    }
}

/** Every minute while something waits: try the desk again with the same request. */
function startRetry() {
    if (state.timer) return;
    state.timer = setInterval(retryWaiting, RETRY_MS);
}

export async function retryWaiting() {
    if (settings().enabled === false) return;  // off: a waiting backdrop keeps waiting and nothing is sent until the switch is on again
    const waiting = waitingBackdrops(ctx().chat || []);
    if (!waiting.length) { clearInterval(state.timer); state.timer = null; return; }
    if (state.busy || !address()) return;
    state.busy = true;
    try {
        // The newest request first; an older one still draws, and the newest drawn picture is the one shown.
        for (const { record, index } of waiting) {
            const message = (ctx().chat || [])[index];
            if (!message?.extra) continue;
            const r = await run(message, record.body);
            if (r.state === 'waiting' || r.state === 'sent') break;
        }
    } finally {
        state.busy = false;
    }
}

export function mountBackdrop() {
    if (state.mounted) return;
    state.mounted = true;
    let refreshTimer = 0;
    const refresh = () => {
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(() => {
            renderBackdrop();
            if (waitingBackdrops(ctx().chat || []).length) { startRetry(); retryWaiting(); }
        }, 60);
    };
    for (const name of ['CHAT_CHANGED', 'MESSAGE_SWIPED', 'MESSAGE_DELETED', 'MESSAGE_RECEIVED', 'CHAT_DELETED']) on(name, refresh);
    refresh();
}
