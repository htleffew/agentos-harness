// IG6 on the page: Picture and See prompt first in a reply's menu (and Picture on the composer bar), the prompt panel, the
// picture card under the reply, the full-screen viewer and its buttons, the retry loop, the token in later requests and
// the Scene pictures section of Setup. The rules are in scene-picture.js and run in node.
//
// One tap on Picture draws at once (her words of 1 December: "I want it to just be one click"; DECISIONS 30 November, a
// tap draws straight away): the shot call, the prompt and the desk job run with no panel, and a card under the reply says
// so at once. See prompt first opens the panel before anything is sent; with "Show the prompt before drawing" on, Picture
// opens the panel itself. The finished picture shows under that reply, on the swipe it was drawn for, with no reload.
import { ctx, isChatOpen, KEY, on, toast } from '../st.js';
import { chatState, saveChatState, saveSettings, settings } from '../store.js';
import { sceneAt, sceneFromReplyHeader } from '../state.js';
import { jobFinished, jobStarted, setJobWaiting } from '../job-activity.js';
import { fold as foldChat } from '../memory/fold.js';
import { knownNames } from '../memory/event-seeds.js';
import { storyKey } from '../memory/capture.js';
import { h } from '../ui/dom.js';
import { registerPage } from '../ui/page-registry.js';
import { INTERCEPTOR } from '../hide.js';
import { loadProfiles } from './prompt-builder.js';
import { newSheet, resolve, sheetFor, sheetStore } from './sheets.js';
import { POV_SETTINGS, choosePov, chatPovSetting, setChatPov } from './pov.js';
import { cancelDeskJob, deskCard, deskHold, drawOnDesk, trainOnDesk } from './desk-client.js';
import {
    EARLIER_MESSAGES, POV_WORDS, PictureError, RETRY_MS, SHOT_JOB, addPictureTokens, buildPicture, builderPeople, cardFacts, ADULT_SETTINGS, ADULT_WORDS, adultShot, chatAdultSetting, setChatAdult, everyVariationOn, faceFixJob, fixablePeople, keepFaceFix, nextNumber, trainLetter,
    PICTURE_RULES, ownScene, peopleSources, pictureScene, sceneGaps,
    pictureJob, pictureOf, planPerson, planPicture, presentFromText, promptFirstOn, readShot, receiptLines, recordFromBuilt, revisePicture,
    sendPicture, shotRequest, storePicture, targetOf, waitNote, waitingPictures,
} from './scene-picture.js';

const CARD = 'ri-picture-card';
/** How long a tapped picture waits on the shot call before it stops and asks for Try again. */
export const SHOT_GIVE_UP_MS = 10 * 60 * 1000;
const state = { mounted: false, timer: null, running: new Set(), jobs: new Map(), urls: new Map(), panel: null, viewer: null, profiles: null };
const address = () => settings().imageDesk?.address || '';
const chatId = () => String(ctx().getCurrentChatId?.() || '');
const save = async () => { try { await ctx().saveChat?.(); } catch { /* saved with the next change */ } };
const foldName = s => String(s ?? '').toLocaleLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const value = v => (v && typeof v === 'object' && !Array.isArray(v) && Object.hasOwn(v, 'v') ? v.v : v);
const presentNames = p => { const v = value(p); return (Array.isArray(v) ? v : String(v ?? '').split(/\s*[,;]\s*|\s+and\s+/i)).map(x => String(x).trim()).filter(Boolean); };
const profiles = async () => (state.profiles ||= await loadProfiles());
const keyOf = message => `${message?.send_date || ''}|${String(message?.mes || '').slice(0, 40)}`;

/** The chat's point of view (IG11): the chat's own setting when she set one, else the story's wording read by code. */
export const chatPov = () => {
    const c = ctx();
    return choosePov({ setting: chatPovSetting(c.chatMetadata), messages: c.chat || [], persona: { name: c.name1 } }).pov;
};
const promptFirst = () => promptFirstOn(settings(), chatState());

/** The same reply in the chat as it is now: a reload replaces the message objects, and another chat may be open by then. */
function liveFor(message) {
    const chat = chatId();
    return m => {
        if (chatId() !== chat) return null;
        const now = ctx().chat || [];
        return now.includes(m) ? m : now.find(x => x.send_date && x.send_date === m.send_date && x.swipes?.length === m.swipes?.length) || now.find(x => x.send_date && x.send_date === m.send_date) || null;
    };
}

// ---------- who is in the picture ----------

/** The cast of a reply: its scene, the present people's resolved sheets (card, persona, side characters), this reply's Characters card facts. */
function castAt(index) {
    const c = ctx();
    const chat = c.chat || [];
    const message = chat[index];
    const ch = c.characters?.[c.characterId];
    const card = ch ? { name: ch.name || c.name2, avatar: ch.avatar || '' } : (c.name2 ? { name: c.name2, avatar: '' } : null);
    const persona = c.name1 ? { name: c.name1, avatar: String(globalThis.user_avatar || c.userAvatar || c.name1) } : null;
    const story = storyKey(c);
    const scene = sceneAt(index + 1);
    const store = sheetStore(settings());
    let known = [];
    try { known = knownNames(foldChat(chat, c.chatMetadata, {}).current || [], [c.name1, c.name2].filter(Boolean)); } catch { /* no records yet */ }
    let names = presentNames(scene.present);
    // An older reply with no scene record: who is present is read from the reply itself (her report of 1 December).
    if (!names.length && message) {
        const people = [...known.filter(n => n.kind === 'person').map(n => ({ name: n.subject, aliases: [n.name] })),
            ...Object.values(store.sheets).filter(s => s.kind === 'side' && s.story === story).map(s => ({ name: s.name, aliases: s.aliases || [] }))];
        names = presentFromText({ text: message.mes, card: card?.name, persona: persona?.name, people, fromCard: !message.is_user });
        if (names.length) scene.presentFrom = 'reply';
    }
    const sheets = names.map(name => resolve(sheetFor(store, name, { story, card, persona }) || newSheet({ kind: 'side', name, story })));
    const isPersona = s => persona && foldName(s.name) === foldName(persona.name);
    const people = sheets.map(s => planPerson(s, { persona: isPersona(s) }));
    const tracked = message?.extra?.[KEY]?.tracker?.characters;
    const facts = cardFacts(tracked);
    // B77: the place and time this reply's own record holds, and what the shot call reads from the reply when it lacks them.
    let header = {};
    try { header = message ? sceneFromReplyHeader(message.mes) : {}; } catch { /* no header */ }
    const own = ownScene(message?.extra?.[KEY], header);
    const gaps = sceneGaps({ own, names: sheets.map(s => s.name), tracked });
    return { message, scene, own, gaps, sheets, people, facts, otherNames: known.map(n => n.name) };
}

/** One shot call, on the shot job's chain (the desktop's decision model; her answer of 30 November: it waits, no cloud). */
async function askShot(cast, index) {
    // The three exchanges before this reply (her answer of 1 December), and what each person wears now from the card.
    const earlier = (ctx().chat || []).slice(0, index).filter(m => m && !m.is_system && String(m.mes || '').trim()).slice(-EARLIER_MESSAGES)
        .map(m => ({ user: !!m.is_user, text: String(m.mes) }));
    const piece = o => (o && typeof o === 'object' ? o.item || o.name || o.text || '' : String(o || ''));
    const outfits = cast.sheets.map(s => { const o = cast.facts[foldName(s.name)]?.outfit; return Array.isArray(o) ? o.map(piece).filter(Boolean).join(', ') : piece(o); });
    const { system, user, schema, codes, asked, tokens } = shotRequest({ people: cast.sheets, reply: cast.message?.mes || '', scene: cast.scene, otherNames: cast.otherNames, earlier, outfits, ask: cast.gaps });
    const routing = await import('../routing.js');
    const res = await routing.runChain(routing.chainFor(SHOT_JOB), { job: SHOT_JOB, system, user, schema, tokens, background: false, tap: true, busy: 'wait',
        label: 'Picture shot', replies: [index] });
    // No connection on this device carries any route in the shot chain: waiting would never end (found in the desktop app,
    // 1 December), so the card says what to set up.
    const tried = res.attempts || [];
    if (!res.ok && tried.length && tried.every(a => a.outcome === 'skipped')) {
        throw new PictureError(`No connection on this device reaches ${tried.map(a => a.label || a.route).join(' or ')}, which frames the picture. Set it up in Setup, Connections, then tap Try again.`);
    }
    if (!res.ok) throw Object.assign(new Error(res.reason || 'The desktop\'s decision model did not answer.'), { waitingShot: true });
    return { shot: readShot(res.value, codes, asked), codes, route: res.route, model: res.model };
}

/** The request for a cast and a shot: the plan, the builder's people and the built prompt. */
async function compose(cast, shotInfo, pov, { seed = Math.floor(Math.random() * 2 ** 31), adult = null } = {}) {
    const p = await profiles();
    // Adult or not: her choice for this picture, else the chat's setting, else the shot call's reading (her answer of 1 December).
    const shot = adultShot(shotInfo.shot, { setting: chatAdultSetting(ctx().chatMetadata), override: adult });
    const plan = planPicture({ people: cast.people, shot, pov, profiles: p });
    const people = builderPeople(plan, cast.sheets, { facts: cast.facts, shot, codes: shotInfo.codes, profiles: p });
    // The reply's own place and time, else what the shot call read from it, else what earlier replies carry (B77).
    const sc = pictureScene({ scene: cast.scene, own: cast.own || {}, shot });
    const scene = { place: sc.place, time: sc.time, weather: sc.weather, properNouns: cast.otherNames };
    if (shot.asked) plan.rules = [...plan.rules, PICTURE_RULES.readReply];
    const built = buildPicture({ profiles: p, plan, people, scene, shot, pov, seed, custom: settings().imagePrompts || null });
    built.sources = { ...sc.sources, ...peopleSources(people, shot, shotInfo.codes || [], cast.scene.presentFrom) };
    return { plan, built };
}

// ---------- drawing ----------

/** Keep a record on its reply's swipe and redraw that reply's card. */
function keep(message, record) {
    const at = liveFor(message)(message) || message;
    const stored = storePicture(at, record);
    renderCards();
    return stored;
}

/** Send a built request as the reply's picture and follow it to the end, with the bar's job entry. */
async function send(message, built, extra = {}) {
    const p = await profiles();
    const body = pictureJob(built, { profiles: p, everyVariation: everyVariationOn(settings()) });
    const record = { ...extra, ...recordFromBuilt(built, body), state: 'sent', jobId: null, error: null };
    if (built.plan?.gap) { keep(message, { ...record, state: 'no_workflow', error: built.plan.gap }); return; }
    return follow(message, record);
}

async function follow(message, record) {
    const key = keyOf(message);
    let id = state.jobs.get(key);
    if (!id) { id = jobStarted({ job: 'picture', chatId: chatId(), key }); state.jobs.set(key, id); }
    state.running.add(key);
    renderCards();
    try {
        const live = liveFor(message);
        const result = await sendPicture({ address: address(), message, record, live, onNote: words => { if (words) { setJobWaiting(id, words.replace(/\.$/, '')); noteCard(message, words); } } });
        if (live(message)) await save();
        if (!result) { state.jobs.delete(key); jobFinished(id, { ok: false, reason: 'the reply it was drawn for was swiped away or edited, so the picture was dropped' }); return null; }
        if (result.state === 'superseded') return result;  // a newer picture on this reply owns the job entry and the card
        if (result.state === 'waiting' || result.state === 'sent') { setJobWaiting(id, waitNote(address())); startRetry(); return result; }
        state.jobs.delete(key);
        if (result.state === 'done') jobFinished(id, { ok: true, text: 'Picture drawn: it shows under the reply' });
        else jobFinished(id, { ok: false, reason: result.error || 'the desk could not draw it' });
        return result;
    } finally {
        state.running.delete(key);
        renderCards();
    }
}

const replyAt = index => { const m = (ctx().chat || [])[index]; return m && !m.is_user && !m.is_system ? m : null; };

/**
 * Picture on a reply: one tap draws at once with the chat's view (or the view given), unless "Show the prompt before
 * drawing" is on, which opens the panel instead.
 */
export async function tapPicture(index, { pov = null, panel = promptFirst(), firstAskedAt = null } = {}) {
    if (panel) return openPicturePanel(index);
    const message = replyAt(index);
    if (!message) { toast('warning', 'Pictures are drawn for a reply.'); return null; }
    if (state.running.has(keyOf(message))) { toast('info', 'A picture for this reply is already on its way.'); return null; }
    if (!address()) { toast('warning', 'Set the image desk\'s address in Setup, Connections, Image desk.'); return null; }
    const view = pov || chatPov();
    const chat = ctx().chat || [];
    const own = pictureOf(message);
    const base = { target: targetOf(message), number: firstAskedAt && own?.number ? own.number : nextNumber(chat), pov: view, askedAt: Date.now(), firstAskedAt: firstAskedAt || Date.now(), state: 'framing', error: null };
    keep(message, base);
    state.running.add(keyOf(message));
    try {
        const cast = castAt(index);
        const shotInfo = await askShot(cast, index);
        const { built } = await compose(cast, shotInfo, view);
        state.running.delete(keyOf(message));
        return await send(message, built, { ...base, shotAnswer: shotInfo.shot, codes: shotInfo.codes.map(c => c.code), castNames: shotInfo.codes.map(c => c.name) });
    } catch (err) {
        state.running.delete(keyOf(message));
        if (err?.waitingShot) { keep(message, { ...base, state: 'waiting_shot', error: err.message }); startRetry(); return null; }
        keep(message, { ...base, state: 'failed', error: err?.message || String(err) });
        toast(err instanceof PictureError ? 'warning' : 'error', err?.message || String(err));
        return null;
    }
}

/** Picture on the composer bar: the newest reply. */
export async function barPicture() {
    const chat = ctx().chat || [];
    for (let i = chat.length - 1; i >= 0; i--) if (replyAt(i)) return tapPicture(i);
    toast('warning', 'There is no reply yet to draw.');
    return null;
}

/**
 * Draw again from a reply's saved shot, with no new shot call: from the current sheets (design 6.1), in the view given,
 * with her edited prompt when she gave one.
 */
export async function redrawPicture(index, { pov = null, prompt = null } = {}) {
    const message = replyAt(index);
    const old = message && pictureOf(message);
    if (!old?.shotAnswer) return tapPicture(index, { pov, panel: false });
    const view = pov || old.pov || chatPov();
    const cast = castAt(index);
    const codes = cast.sheets.map((s, i) => ({ code: `P${i + 1}`, name: s.name }));
    try {
        let { built } = await compose(cast, { shot: old.shotAnswer, codes }, view, { adult: old.adultChoice || null });
        if (prompt && prompt.trim() !== built.prompt) built = revisePicture(built, prompt);
        const base = { target: targetOf(message), number: nextNumber(ctx().chat || []), pov: view, adultChoice: old.adultChoice || null, askedAt: Date.now(), shotAnswer: old.shotAnswer, codes: old.codes, castNames: old.castNames || [] };
        // The old job, if it is still queued or drawing, is no longer wanted: free the card for this one.
        if (old.jobId && (old.state === 'sent' || old.state === 'waiting')) cancelDeskJob(address(), old.jobId).catch(() => {});
        return await send(message, built, base);
    } catch (err) {
        toast('error', err?.message || String(err));
        return null;
    }
}

// ---------- the retry loop ----------

function startRetry() {
    if (state.timer) return;
    state.timer = setInterval(retryWaiting, RETRY_MS);
}

/** Every minute while a picture waits: the desk job again, unchanged, or the shot call when the decision model was away. */
export async function retryWaiting() {
    const waiting = waitingPictures(ctx().chat || []);
    if (!waiting.length) { clearInterval(state.timer); state.timer = null; return; }
    if (!address()) return;
    let framed = false;
    for (const { index, record } of waiting) {
        const message = (ctx().chat || [])[index];
        if (!message || state.running.has(keyOf(message))) continue;
        // Only the swipe that is showing can be framed again; a waiting desk job goes on its own swipe either way.
        if (record.state === 'waiting_shot' || record.state === 'framing') {
            if (pictureOf(message)?.number !== record.number) continue;
            // A picture stops waiting on the shot call after SHOT_GIVE_UP_MS, and one picture is framed again per pass:
            // each try reads the whole chat and sends a request, which froze her phone with many waiting (1 December).
            const since = record.firstAskedAt || record.askedAt || 0;
            if (Date.now() - since > SHOT_GIVE_UP_MS) {
                keep(message, { ...record, state: 'failed', error: `The desktop's decision model did not answer for ${Math.round(SHOT_GIVE_UP_MS / 60000)} minutes, so this picture stopped waiting. Tap Try again.` });
                continue;
            }
            if (!framed) { framed = true; await tapPicture(index, { pov: record.pov, panel: false, firstAskedAt: since || Date.now() }); }
            continue;
        }
        const r = await follow(message, record);
        if (r && (r.state === 'waiting' || r.state === 'sent')) break;
    }
}

// ---------- the card under the reply ----------

const STYLE_ID = 'ri-picture-style';
function loadStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const css = `
.${CARD} { margin: 8px 0 4px; padding: 8px; border: 1px solid var(--ri-line, rgba(127,127,127,.4)); border-radius: var(--ri-radius, 8px); display: grid; gap: 8px; max-width: 100%; box-sizing: border-box; }
.${CARD} p { margin: 0; overflow-wrap: anywhere; }
.${CARD} .ri-picture-note { font-size: var(--ri-type-help, 13px); color: var(--ri-text-muted, inherit); }
.${CARD} .ri-picture-row, .ri-picture-panel .ri-picture-row, .ri-picture-viewer .ri-picture-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.ri-picture-btn { min-height: 44px; min-width: 44px; padding: 6px 12px; border-radius: var(--ri-radius, 8px); border: 1px solid var(--ri-line, rgba(127,127,127,.5)); background: transparent; color: inherit; font: inherit; cursor: pointer; }
.ri-picture-btn[data-primary] { background: var(--ri-style-accent, #3b6fd8); color: #fff; border-color: transparent; }
.ri-picture-btn:disabled { opacity: .55; }
.${CARD} .ri-picture-thumb { display: block; padding: 0; border: 0; background: none; cursor: zoom-in; max-width: 100%; }
.${CARD} .ri-picture-thumb img { display: block; max-width: 100%; max-height: 60vh; height: auto; border-radius: 6px; }
.ri-picture-mark { display: inline-block; padding: 1px 8px; border-radius: 999px; border: 1px solid currentColor; font-size: 12px; }
.ri-picture-overlay { position: fixed; inset: 0; height: 100dvh; z-index: 30000; background: rgba(0,0,0,.6); display: flex; align-items: flex-end; justify-content: center; }
.ri-picture-panel { box-sizing: border-box; width: min(100%, 640px); max-height: 92dvh; overflow: auto; padding: 16px 16px max(16px, env(safe-area-inset-bottom)); border-radius: 12px 12px 0 0;
  background: var(--ri-bg, var(--SmartThemeBlurTintColor, #1e1f24)); color: var(--ri-text, var(--SmartThemeBodyColor, #e8e8e8)); display: grid; gap: 10px; }
.ri-picture-panel h2, .ri-picture-viewer h2 { margin: 0; font-size: 18px; }
.ri-picture-panel textarea { box-sizing: border-box; width: 100%; min-height: 9em; font: inherit; padding: 8px; border-radius: 8px; color: inherit; background: rgba(127,127,127,.12); border: 1px solid var(--ri-line, rgba(127,127,127,.5)); }
.ri-picture-panel .ri-picture-warn { color: var(--ri-problem, #e0a040); font-size: 13px; }
.ri-picture-switch[aria-checked="true"] { background: var(--ri-style-accent, #3b6fd8); color: #fff; border-color: transparent; }
.ri-picture-viewer { position: fixed; inset: 0; height: 100dvh; z-index: 30001; background: #000; color: #eee; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; }
.ri-picture-viewer .ri-picture-top { padding: 8px 12px; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.ri-picture-viewer .ri-picture-bottom { padding: 8px 12px max(8px, env(safe-area-inset-bottom)); max-height: 45dvh; overflow: auto; display: grid; gap: 8px; min-width: 0; }
.ri-picture-viewer .ri-picture-stage { min-height: 0; display: flex; align-items: center; justify-content: center; gap: 8px; }
.ri-picture-viewer .ri-picture-stage img { max-width: 100%; max-height: 100%; object-fit: contain; min-width: 0; }
.ri-picture-viewer .ri-picture-pair figure { flex: 1 1 0; min-width: 0; height: 100%; margin: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; }
.ri-picture-viewer .ri-picture-pair img { min-height: 0; }
.ri-picture-viewer .ri-picture-pair figcaption { font-size: 13px; }
.ri-picture-viewer .ri-picture-btn { color: #eee; border-color: rgba(255,255,255,.4); }
.ri-picture-viewer details { font-size: 13px; }
.ri-picture-viewer dl { display: grid; grid-template-columns: minmax(6em, max-content) minmax(0, 1fr); gap: 2px 10px; margin: 6px 0; }
.ri-picture-viewer dd { margin: 0; overflow-wrap: anywhere; }
.ri-picture-viewer pre { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; }
.ri-mes-button[data-ri-call="extra"] { position: relative; }
.ri-mes-button[data-ri-call="extra"]::after { content: ''; position: absolute; top: 2px; right: 2px; width: 6px; height: 6px; border-radius: 50%; background: var(--ri-call, #e8a317); }
`;
    document.head.append(h('style', { id: STYLE_ID }, css));
}

const btn = (label, onclick, attrs = {}) => h('button', { type: 'button', class: 'ri-picture-btn', onclick, ...attrs }, label);

/** The picture itself, fetched from the desk (the phone keeps only its address, O10). */
async function pictureUrl(url) {
    if (state.urls.has(url)) return state.urls.get(url);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`the desk answered ${res.status}`);
    const local = URL.createObjectURL(await res.blob());
    state.urls.set(url, local);
    return local;
}

const notes = new Map();
function noteCard(message, words) { notes.set(keyOf(message), words); renderCards(); }

const WAITING = { framing: 'Drawing a picture... Working out the shot.', sent: 'Drawing a picture...', waiting: 'Drawing a picture...', waiting_shot: 'Waiting to draw a picture.' };

function cardFor(index, record, message) {
    const other = record.pov === 'first' ? 'third' : 'first';
    const view = h('p', { class: 'ri-picture-note' }, `View: ${POV_WORDS[record.pov] || POV_WORDS.third}.`);
    const card = h('div', { class: CARD, 'data-state': record.state, 'data-ri-picture': String(index), role: 'group', 'aria-label': 'Scene picture' });
    if (WAITING[record.state]) {
        const words = record.state === 'waiting' || (record.state === 'sent' && record.waitingDesk) ? waitNote(address())
            : record.state === 'waiting_shot' ? waitNote('', { shot: true }) : notes.get(keyOf(message)) || '';
        card.append(h('p', { role: 'status', 'aria-live': 'polite' }, WAITING[record.state]), words ? h('p', { class: 'ri-picture-note' }, words) : null, view,
            h('div', { class: 'ri-picture-row' }, btn(`Draw in ${POV_WORDS[other].toLowerCase()} instead`, () => redrawPicture(index, { pov: other }), { disabled: record.state === 'framing' })));
        return card;
    }
    if (record.state === 'done' && record.pictureUrl) {
        const img = h('img', { alt: `Picture ${record.number}: ${record.summary || 'scene picture'}`, decoding: 'async' });
        pictureUrl(record.pictureUrl).then(u => { img.src = u; }).catch(err => { img.replaceWith(h('p', { class: 'ri-picture-note' }, `The picture did not load from the image desk: ${err.message}.`)); });
        card.append(h('button', { type: 'button', class: 'ri-picture-thumb', 'aria-label': `Open picture ${record.number} full screen`, onclick: () => openViewer(index) }, img),
            h('div', { class: 'ri-picture-row' }, view, record.plan?.untested ? h('span', { class: 'ri-picture-mark' }, 'Untested') : null, record.plan?.beforeLora ? h('span', { class: 'ri-picture-mark' }, 'Before LoRA') : null));
        return card;
    }
    const words = record.state === 'no_workflow' ? record.error : `The picture was not drawn: ${record.error || 'the desk could not draw it'}.`;
    card.append(h('p', {}, words), view, h('div', { class: 'ri-picture-row' },
        btn('Try again', () => tapPicture(index, { pov: record.pov, panel: false })),
        record.prompt ? btn('See the prompt', () => openPicturePanel(index, { fromRecord: true })) : null,
        btn('Dismiss', () => { const m = replyAt(index); if (m) { keep(m, { ...record, state: 'dismissed' }); save(); } })));
    return card;
}

/** Bring every rendered reply's picture card in line with its showing swipe's record. */
export function renderCards() {
    if (typeof document === 'undefined') return;
    loadStyle();
    const chat = ctx().chat || [];
    for (const node of document.querySelectorAll('#chat .mes[mesid]')) {
        const index = Number(node.getAttribute('mesid'));
        const message = chat[index];
        const record = message && !message.is_user ? pictureOf(message) : null;
        const old = node.querySelector(`:scope .${CARD}`);
        const show = record && record.state !== 'dismissed';
        const stamp = show ? `${record.number}|${record.state}|${record.pictureUrl || ''}|${record.pov}|${notes.get(keyOf(message)) || ''}|${record.error || ''}` : '';
        if (old?.dataset.stamp === stamp) continue;
        old?.remove();
        if (!show) continue;
        const card = cardFor(index, record, message);
        card.dataset.stamp = stamp;
        const text = node.querySelector('.mes_text');
        if (text) text.after(card); else node.append(card);
    }
}

// ---------- the prompt panel ----------

function closePanel() { state.panel?.remove(); state.panel = null; }

/**
 * The prompt panel (See prompt first, or Picture with "Show the prompt before drawing" on, or See the prompt on a drawn
 * picture): the prompt in an editable box with the model and workflow it was built for, the point-of-view switch, Reset
 * and Draw. Opening it before a picture runs the shot call (the one added request); flipping the view rebuilds in code.
 */
export async function openPicturePanel(index, { fromRecord = false } = {}) {
    const message = replyAt(index);
    if (!message) { toast('warning', 'Pictures are drawn for a reply.'); return null; }
    loadStyle();
    closePanel();
    const old = pictureOf(message);
    let pov = (fromRecord && old?.pov) || chatPov();
    // Adult for this picture: as the chat says, or her yes or no (her answer of 1 December).
    let adult = (fromRecord && old?.adultChoice) || null;
    let shotInfo = old?.shotAnswer ? { shot: old.shotAnswer } : null;
    let built = null;
    const status = h('p', { role: 'status', 'aria-live': 'polite', class: 'ri-picture-note' }, shotInfo ? '' : 'Working out the shot on your desktop...');
    const about = h('p', { class: 'ri-picture-note' });
    const marks = h('div', { class: 'ri-picture-row' });
    const warn = h('div', { class: 'ri-picture-warn' });
    const box = h('textarea', { 'aria-label': 'Picture prompt', spellcheck: false, disabled: true });
    const sw = h('button', { type: 'button', class: 'ri-picture-btn ri-picture-switch', role: 'switch', 'aria-checked': String(pov === 'first'), 'aria-label': 'View' }, POV_WORDS[pov]);
    const draw = btn('Draw', null, { 'data-primary': '', disabled: true });
    const adultPick = h('select', { class: 'ri-picture-btn', 'aria-label': 'Adult scene' }, [['', 'As the chat says'], ['yes', 'Yes'], ['no', 'No']].map(([v, t]) => h('option', { value: v, selected: (adult || '') === v }, t)));
    const reset = btn('Reset', () => { if (built) box.value = built.prompt; showWarnings(); }, { disabled: true });
    const panel = h('div', { class: 'ri-picture-panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Picture' },
        h('h2', {}, 'Picture'), status,
        h('div', { class: 'ri-picture-row' }, h('span', {}, 'View:'), sw),
        h('div', { class: 'ri-picture-row' }, h('span', {}, 'Adult scene:'), adultPick),
        about, marks, box, warn,
        h('div', { class: 'ri-picture-row' }, draw, reset, btn('Close', closePanel)));
    const overlay = h('div', { class: 'ri-picture-overlay', onclick: e => { if (e.target === overlay) closePanel(); } }, panel);
    overlay.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); closePanel(); } });
    document.body.append(overlay);
    state.panel = overlay;
    const showWarnings = () => {
        warn.replaceChildren();
        if (!built) return;
        try {
            const out = box.value.trim() === built.prompt ? built : revisePicture(built, box.value);
            for (const w of out.warnings || []) warn.append(h('p', {}, w));
        } catch (err) { warn.append(h('p', {}, err.message)); }
    };
    box.addEventListener('input', showWarnings);
    const fill = async () => {
        const cast = castAt(index);
        const codes = shotInfo.codes || cast.sheets.map((s, i) => ({ code: `P${i + 1}`, name: s.name }));
        ({ built } = await compose(cast, { shot: shotInfo.shot, codes }, pov, { adult }));
        box.value = fromRecord && old?.prompt && old.pov === pov ? old.prompt : built.prompt;
        box.disabled = false; draw.disabled = false; reset.disabled = false;
        about.textContent = `Built for ${built.modelLabel}${built.workflow?.label ? `, ${built.workflow.label}` : ''}.`;
        marks.replaceChildren(...[built.plan.untested && h('span', { class: 'ri-picture-mark' }, 'Untested'), built.plan.beforeLora && h('span', { class: 'ri-picture-mark' }, 'Before LoRA')].filter(Boolean));
        status.textContent = built.plan.gap || '';
        showWarnings();
    };
    adultPick.addEventListener('change', async () => {
        adult = adultPick.value || null;
        if (shotInfo) { try { await fill(); } catch (err) { status.textContent = err.message; } }
    });
    sw.addEventListener('click', async () => {
        pov = pov === 'first' ? 'third' : 'first';
        sw.setAttribute('aria-checked', String(pov === 'first'));
        sw.textContent = POV_WORDS[pov];
        if (shotInfo) { try { await fill(); } catch (err) { status.textContent = err.message; } }
    });
    draw.addEventListener('click', async () => {
        const text = box.value;
        closePanel();
        const edited = text.trim() !== built.prompt ? revisePicture(built, text) : built;
        const base = { target: targetOf(message), number: nextNumber(ctx().chat || []), pov, adultChoice: adult, askedAt: Date.now(), shotAnswer: shotInfo.shot, codes: (shotInfo.codes || []).map(c => c.code || c), castNames: (shotInfo.codes || []).map(c => c.name || '') };
        await send(message, edited, base);
    });
    try {
        if (!shotInfo) {
            const cast = castAt(index);
            shotInfo = await askShot(cast, index);
            status.textContent = '';
        }
        await fill();
        box.focus({ preventScroll: true });
    } catch (err) {
        status.textContent = err?.waitingShot ? `${waitNote('', { shot: true })}. Close this and tap Picture to have it wait on the reply.` : err?.message || String(err);
    }
    return overlay;
}

// ---------- the viewer ----------

function closeViewer() { state.viewer?.remove(); state.viewer = null; }

/** The full-screen viewer, sized to 100dvh so the phone's toolbars never cover it: the picture, its receipt and its buttons. */
export async function openViewer(index) {
    const message = replyAt(index);
    const record = message && pictureOf(message);
    if (!record?.pictureUrl) return null;
    loadStyle();
    closeViewer();
    const img = h('img', { alt: `Picture ${record.number}: ${record.summary || 'scene picture'}` });
    pictureUrl(record.pictureUrl).then(u => { img.src = u; }).catch(() => {});
    const note = h('p', { role: 'status', 'aria-live': 'polite' });
    const { lines, rules } = receiptLines(record);
    const stage = h('div', { class: 'ri-picture-stage' }, img);
    const sideNames = castAt(index).sheets.filter(s => s.kind === 'side' && !s.facePick).map(s => s.name);
    const keepFace = async name => {
        try { const m = await import('./sheets-page.js'); await m.keepFaceFromPicture(name, { job: record.jobId, index: 0 }); note.textContent = `${name}'s sheet starts from this face.`; }
        catch (err) { note.textContent = err.message; }
    };
    // Keep for training puts the picture on that character's training list on the rating page (her ask of 1 December), where
    // the Train on it tick decides the next training set. A picture of two people trains nobody's LoRA.
    const letter = trainLetter(record, castAt(index).sheets);
    const train = btn(record.keepForTraining ? 'Kept for training' : 'Keep for training', async () => {
        const m = replyAt(index);
        const now = m && pictureOf(m);
        if (!now) return;
        if (!letter) { note.textContent = 'A LoRA trains on pictures of one person, and this picture is not of exactly one of Characters A, B or C, so it can\'t go on a training list.'; return; }
        const on = !now.keepForTraining;
        try { await trainOnDesk(address(), now.jobId, { file: 0, on }); }
        catch (err) { note.textContent = err?.message || String(err); return; }
        keep(m, { ...now, keepForTraining: on });
        save();
        train.textContent = on ? 'Kept for training' : 'Keep for training';
        train.setAttribute('aria-pressed', String(on));
        note.textContent = on ? `On Character ${letter}'s training list on your rating page, with Train on it ticked.` : `Taken off Character ${letter}'s training list.`;
    }, { 'aria-pressed': String(!!record.keepForTraining) });
    const choose = h('div', { class: 'ri-picture-row' });
    // The fixed picture beside this one, then her choice; nothing changes on the reply until she picks.
    const fixFace = async person => {
        let body;
        try { body = faceFixJob(record, { photo: person.photo, face: person.face, names: castAt(index).sheets.map(s => s.name) }); }
        catch (err) { note.textContent = err.message; return; }
        note.textContent = `Fixing ${person.name}'s face on the desk.`;
        try {
            const r = await drawOnDesk(address(), body, { onNote: words => { if (words) note.textContent = words; } });
            const fix = { pictureUrl: r.pictureUrl, jobId: r.job?.id || null, name: person.name };
            const fixed = h('img', { alt: `Picture ${record.number} with ${person.name}'s face fixed` });
            pictureUrl(fix.pictureUrl).then(u => { fixed.src = u; }).catch(() => {});
            stage.classList.add('ri-picture-pair');
            stage.replaceChildren(h('figure', {}, img, h('figcaption', {}, 'Original')), h('figure', {}, fixed, h('figcaption', {}, 'Fixed face')));
            const pick = fixedOne => {
                const m = replyAt(index);
                const now = m && pictureOf(m);
                if (now) { keep(m, keepFaceFix(now, fix, { fixed: fixedOne })); save(); }
                closeViewer();
                if (now) openViewer(index);
            };
            choose.replaceChildren(btn('Keep the fixed face', () => pick(true)), btn('Keep the original', () => pick(false)));
            note.textContent = `${person.name}'s face is redrawn. Keep the fixed face or the original.`;
        } catch (err) { note.textContent = err?.message || String(err); }
    };
    const viewer = h('div', { class: 'ri-picture-viewer', role: 'dialog', 'aria-modal': 'true', 'aria-label': `Picture ${record.number}` },
        h('div', { class: 'ri-picture-top' }, h('h2', {}, `Picture ${record.number}`), btn('Close', closeViewer, { 'aria-label': 'Close the picture' })),
        stage,
        h('div', { class: 'ri-picture-bottom' },
            h('div', { class: 'ri-picture-row' },
                btn('Redraw', () => { closeViewer(); redrawPicture(index, { pov: record.pov }); }),
                btn('See the prompt', () => { closeViewer(); openPicturePanel(index, { fromRecord: true }); }),
                btn('Fix a face', () => {
                    // Her ruling of 28 November: only on her tap, the result beside the original before either is kept.
                    const who = fixablePeople(record, castAt(index).sheets);
                    if (!who.length) { note.textContent = 'Nobody in this picture has a face pick or a face view yet, so there is no face to fix from.'; return; }
                    if (who.length === 1) { fixFace(who[0]); return; }
                    choose.replaceChildren(...who.map(p => btn(`${p.name}'s face`, () => { choose.replaceChildren(); fixFace(p); })));
                    note.textContent = 'Whose face should the desk redraw?';
                }),
                ...sideNames.map(name => btn(sideNames.length > 1 ? `Keep face: ${name}` : 'Keep face', () => keepFace(name))),
                train),
            choose,
            note,
            h('details', {}, h('summary', {}, 'Receipt'),
                h('dl', {}, lines.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
                h('p', {}, 'Rules that shaped this picture:'),
                h('ul', {}, rules.map(r => h('li', {}, `${r.text} (${r.source})`))),
                h('p', {}, 'Prompt as sent:'), h('pre', {}, record.prompt || ''))));
    viewer.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); closeViewer(); } });
    document.body.append(viewer);
    state.viewer = viewer;
    viewer.querySelector('button')?.focus({ preventScroll: true });
    return viewer;
}

// ---------- the token in later requests ----------

/** Wrap the extension's generate interceptor so every request carries each shown picture's token at its reply. */
function wrapInterceptor() {
    const inner = globalThis[INTERCEPTOR];
    if (inner?.riPictures) return;
    const wrapped = async (prompt, ...rest) => {
        try { addPictureTokens(prompt); } catch (err) { console.warn('[RI] picture tokens', err); }
        return typeof inner === 'function' ? inner(prompt, ...rest) : undefined;
    };
    wrapped.riPictures = true;
    globalThis[INTERCEPTOR] = wrapped;
}

// ---------- Setup, Scene pictures ----------

function renderSetup(body) {
    const st = settings();
    const device = h('input', { type: 'checkbox', checked: st.imagePicture?.promptFirst === true, onchange: e => {
        st.imagePicture = { ...(st.imagePicture || {}), promptFirst: e.target.checked };
        saveSettings();
        import('../ui/message-menu.js').then(m => m.refreshMessageMenu()).catch(() => {});
    } });
    const cs = chatState();
    const chatChoice = cs ? h('select', { 'aria-label': 'This chat', onchange: e => {
        const v = e.target.value;
        cs.imagePicture = { ...(cs.imagePicture || {}) };
        if (v === 'device') delete cs.imagePicture.promptFirst; else cs.imagePicture.promptFirst = v === 'show';
        saveChatState();
        import('../ui/message-menu.js').then(m => m.refreshMessageMenu()).catch(() => {});
    } }, [['device', 'Use the setting above'], ['show', 'Show the prompt first'], ['draw', 'Draw at once']].map(([v, t]) => h('option', { value: v, selected: (cs.imagePicture?.promptFirst === true ? 'show' : cs.imagePicture?.promptFirst === false ? 'draw' : 'device') === v }, t))) : null;
    body.append(
        h('p', { class: 'ri-help' }, 'Picture in a reply\'s menu draws that moment on your image desk with one tap. It makes one short call to your desktop\'s decision model for the framing, then sends one job to the desk. The picture shows under the reply when the desk finishes.'),
        h('label', { class: 'ri-row' }, device, ' Show the prompt before drawing'),
        h('p', { class: 'ri-help' }, 'Off: Picture draws at once, and See prompt first beside it opens the prompt to read or edit before it goes. On: Picture opens the prompt every time.'),
        chatChoice ? h('label', { class: 'ri-row' }, 'In this chat: ', chatChoice) : h('p', { class: 'ri-help' }, 'Open a chat to choose for that chat alone.'),
        ...(isChatOpen() ? [
            h('label', { class: 'ri-row' }, 'Point of view in this chat: ', h('select', { 'aria-label': 'Point of view in this chat', onchange: e => { setChatPov(ctx(), e.target.value).catch(err => toast('error', err.message)); } },
                POV_SETTINGS.map(v => h('option', { value: v, selected: chatPovSetting(ctx().chatMetadata) === v }, { auto: 'Read from the story', third: 'Third person', first: 'Your persona\'s eyes' }[v])))),
            h('label', { class: 'ri-row' }, 'Adult scenes in this chat: ', h('select', { 'aria-label': 'Adult scenes in this chat', onchange: e => { setChatAdult(ctx(), e.target.value).catch(err => toast('error', err.message)); } },
                ADULT_SETTINGS.map(v => h('option', { value: v, selected: chatAdultSetting(ctx().chatMetadata) === v }, ADULT_WORDS[v])))),
            h('p', { class: 'ri-help' }, 'The agent decides whether a picture is an adult scene from the reply unless you choose always or never here. The prompt panel can change it for one picture.'),
        ] : []),
        h('label', { class: 'ri-row' }, h('input', { type: 'checkbox', checked: everyVariationOn(st), onchange: e => {
            st.imagePicture = { ...(st.imagePicture || {}), everyVariation: e.target.checked };
            saveSettings();
        } }), ' Also draw every variation, for testing'),
        h('p', { class: 'ri-help' }, 'On: each picture is also drawn with every saved variation of its workflow (SNOFS, the two-pass redraw, other settings), on the same seed. The chat shows the usual picture; the rest go to your rating page beside it. Each tap takes a few minutes of the graphics card. Turn it off when testing is done.'),
        h('p', { class: 'ri-help' }, 'The shot call is listed in Background jobs as Picture shot, and waits for your desktop with no cloud route. The image desk draws up to four people in one picture.'));
}

export function mountPictures() {
    if (state.mounted) return;
    state.mounted = true;
    loadStyle();
    registerPage({ id: 'scene-pictures', group: 'setup', tab: 'connections', subgroup: 'Connections', label: 'Scene pictures', withoutChat: true, order: 4,
        help: 'Whether Picture draws at once or shows the prompt first, for every chat or this one.',
        aliases: 'picture pictures scene picture image prompt draw shot see prompt first point of view', render: renderSetup });
    const refresh = () => setTimeout(() => {
        renderCards();
        if (waitingPictures(ctx().chat || []).length) { startRetry(); retryWaiting(); }
    }, 60);
    for (const name of ['CHAT_CHANGED', 'MESSAGE_SWIPED', 'MESSAGE_DELETED', 'MESSAGE_RECEIVED', 'MESSAGE_UPDATED', 'MESSAGE_EDITED', 'CHARACTER_MESSAGE_RENDERED', 'MORE_MESSAGES_LOADED']) on(name, refresh);
    on('GENERATION_STARTED', wrapInterceptor);
    // Her order of 1 December on the desktop's graphics card: her chat reply, then pictures, then background jobs. A reply on
    // the desktop holds the desk (it finishes the picture it is drawing and starts no new one until the reply ends), and a
    // background job's desktop step waits while the desk draws (routing.js setDesktopGate). With no desk set, neither applies.
    let card = { at: 0, drawing: false };
    import('../routing.js').then(r => r.setDesktopGate(async () => {
        if (!address()) return false;
        if (Date.now() - card.at < 2000) return card.drawing;
        try { card = { at: Date.now(), drawing: !!(await deskCard(address())).drawing }; } catch { card = { at: Date.now(), drawing: false }; }
        return card.drawing;
    })).catch(() => {});
    import('../connection-queue.js').then(q => q.watchReplyHolds((key, on) => {
        if (!address() || !String(key).startsWith('address:')) return null;
        return deskHold(address(), on).catch(() => {});
    })).catch(() => {});
    wrapInterceptor();
    if (isChatOpen()) refresh();
}

if (typeof document !== 'undefined') mountPictures();

