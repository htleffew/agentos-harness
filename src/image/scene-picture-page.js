// IG6 on the page: Picture and See prompt first in a reply's menu (and Picture on the composer bar), the prompt panel, the
// picture card under the reply, the full-screen viewer and its buttons, the retry loop, the token in later requests and
// the Scene pictures section of Setup. The rules are in scene-picture.js and run in node.
//
// One tap on Picture draws at once (her words of 1 December: "I want it to just be one click"; DECISIONS 30 November, a
// tap draws straight away): the shot call, the prompt and the desk job run with no panel, and a card under the reply says
// so at once. See prompt first opens the panel before anything is sent; with "Show the prompt before drawing" on, Picture
// opens the panel itself. The finished picture shows under that reply, on the swipe it was drawn for, with no reload.
import { confirmBox, ctx, isChatOpen, KEY, on, toast } from '../st.js';
import { chatState, saveChatState, saveSettings, settings } from '../store.js';
import { snapshotScene, sceneFromReplyHeader } from '../state.js';
import { jobFinished, jobStarted, setJobWaiting } from '../job-activity.js';
import { fold as foldChat, revisionOf } from '../memory/fold.js';
import { knownNames } from '../memory/event-seeds.js';
import { exchangeOf, presentList, previousSceneOf, queueCapture, REPLY_SCENE_SCHEMA, replySceneTracked, SCENE_STATE_RULE,
    sceneContext, sceneTracker, storeReplyTracker, storyKey, strictSchema } from '../memory/capture.js';
import { h } from '../ui/dom.js';
import { selectPictureRegion } from './region-editor.js';
import { registerPage } from '../ui/page-registry.js';
import { INTERCEPTOR } from '../hide.js';
import { indoorsOf, loadProfiles } from './prompt-builder.js';
import { withPrivatePictureProfile } from './private-profile.js';
import { isPersonaSheet, newSheet, resolve, sheetFor, sheetId, sheetStore } from './sheets.js';
import { POV_SETTINGS, choosePov, chatPovSetting, setChatPov } from './pov.js';
import { cancelDeskJob, deskCard, drawOnDesk, followOnDesk, getDeskJob, previewOnDesk, trainOnDesk } from './desk-client.js';
import {
    EARLIER_MESSAGES, POV_WORDS, PictureError, RETRY_MS, SHOT_JOB, addPictureTokens, buildPicture, builderPeople, cardFacts, ADULT_SETTINGS, ADULT_WORDS, adultShot, chatAdultSetting, setChatAdult, everyVariationOn, faceFixJob, fixablePeople, nextNumber, trainLetter,
    comparePictures, ownScene, pendingComparison, peopleSources, pictureBackground, pictureReceipt, pictureScene, pictureVersions, recoveryRedraw, removePicture, redrawWords, savePictureComparison, setPendingComparison,
    pictureJob, pictureOf, picturesOf, planPerson, planPicture, promptFirstOn, readShot, receiptLines, recordFromBuilt, revisePicture,
    sendPicture, shotRequest, storePicture, targetOf, waitNote, waitingPictures, peopleCodes, spellShot,
} from './scene-picture.js';

const CARD = 'ri-picture-card';
/** How long a tapped picture waits on the shot call before it stops and asks for Try again. */
export const SHOT_GIVE_UP_MS = 10 * 60 * 1000;
const state = { mounted: false, timer: null, running: new Set(), comparisons: new Set(), jobs: new Map(), urls: new Map(), panel: null, viewer: null, profiles: null,
    cancelled: new Set(), failedHere: new Set(), barStamp: null };
const address = () => settings().imageDesk?.address || '';
const chatId = () => String(ctx().getCurrentChatId?.() || '');
const save = async () => { try { await ctx().saveChat?.(); } catch { /* saved with the next change */ } };
const foldName = s => String(s ?? '').toLocaleLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const value = v => (v && typeof v === 'object' && !Array.isArray(v) && Object.hasOwn(v, 'v') ? v.v : v);
const sceneReads = new WeakMap();
const profiles = async () => withPrivatePictureProfile(state.profiles ||= await loadProfiles());
const keyOf = message => `${message?.send_date || ''}|${String(message?.mes || '').slice(0, 40)}`;
// A reply can hold several pictures, each drawing on its own: running jobs, job entries and notes are kept per picture.
const pictureKey = (message, number) => `${keyOf(message)}#${number ?? ''}`;
const COMPARISON_WORDS = {
    redraw: { keep: 'Keep the redraw', resume: 'Resume redraw' },
    face: { keep: 'Keep the fixed face', resume: 'Resume face fix' },
    area: { keep: 'Keep the area edit', resume: 'Resume area edit' },
};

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

/**
 * The cast of a reply: its scene, the present people's resolved sheets (card, persona, side characters), this reply's
 * Characters card facts. number names the picture whose saved cast a reply with no scene record uses (the newest by default).
 */
function castAt(index, number = null) {
    const c = ctx();
    const chat = c.chat || [];
    const message = chat[index];
    const ch = c.characters?.[c.characterId];
    const card = ch ? { name: ch.name || c.name2, avatar: ch.avatar || '' } : (c.name2 ? { name: c.name2, avatar: '' } : null);
    const persona = c.name1 ? { name: c.name1, avatar: String(globalThis.user_avatar || c.userAvatar || c.name1) } : null;
    const story = storyKey(c);
    const scene = snapshotScene(index);
    const record = message?.extra?.[KEY];
    const tracked = replySceneTracked(message, KEY);
    const saved = record?.tracker?.scene;
    if (tracked) {
        scene.where = record.sceneSnapshotEdits?.where ?? value(saved.place);
        scene.when = record.sceneSnapshotEdits?.when ?? value(saved.time);
        scene.weather = record.sceneSnapshotEdits?.weather ?? value(saved.weather);
        scene.environment = record.sceneSnapshotEdits?.environment ?? value(saved.environment);
        scene.present = record.sceneSnapshotEdits?.present ?? value(saved.present);
    }
    const store = sheetStore(settings());
    let known = [];
    try { known = knownNames(foldChat(chat, c.chatMetadata, {}).current || [], [c.name1, c.name2].filter(Boolean)); } catch { /* no records yet */ }
    const savedCast = tracked ? null : pictureOf(message, number)?.castNames;
    const names = presentList(savedCast?.length ? savedCast : scene.present);
    const sheets = names.map(name => resolve(sheetFor(store, name, { story, card, persona }) || newSheet({ kind: 'side', name, story })));
    // The persona sheet carries the letter she linked (Character C for Persona A), so a story name that resolves to a
    // side sheet still counts as her. Her answer of 6 December: C and Persona A are one character.
    const personaSheet = persona ? store.sheets?.[sheetId({ kind: 'persona', avatar: persona.avatar, name: persona.name })] || null : null;
    const people = sheets.map(s => planPerson(s, { persona: isPersonaSheet(s, { persona, personaSheet }) }));
    const characters = record?.tracker?.characters;
    const facts = cardFacts(characters);
    // B77: the place and time this reply's own record holds, and what the shot call reads from the reply when it lacks them.
    let header = {};
    try { header = message ? sceneFromReplyHeader(message.mes) : {}; } catch { /* no header */ }
    const own = ownScene(message?.extra?.[KEY], header);
    return { message, scene, own, sheets, people, facts, otherNames: [...new Set([...known.map(n => n.name), card?.name, persona?.name].filter(Boolean))] };
}

/** A picture on a reply from before per-reply tracking first saves that reply's scene. */
async function readReplyScene(index, message, revision, chat) {
    const c = ctx();
    const captured = await queueCapture({ indices: [index] });
    if (captured) {
        let timer;
        try { await Promise.race([captured.pending, new Promise(resolve => { timer = setTimeout(resolve, 30000); })]); }
        finally { clearTimeout(timer); }
    }
    const current = () => chat === chatId() && ctx().chat?.[index] === message && revisionOf(message).hash === revision.hash && revisionOf(message).swipe === revision.swipe;
    if (!current()) throw new PictureError('The reply changed. Open Picture on the reply you want to draw.');
    if (replySceneTracked(message, KEY, revision.hash)) return;
    const previous = previousSceneOf(c.chat, index, KEY);
    const exchange = exchangeOf(c.chat, index);
    const start = previous.tracker.sceneTracked ? previous.index : 0;
    const history = c.chat.slice(start, index).filter((m, i) => start + i !== exchange.playerIndex && !m?.is_system && m?.mes).slice(-EARLIER_MESSAGES)
        .map(m => `${m.name || (m.is_user ? c.name1 : c.name2)}: ${String(m.mes).slice(-1200)}`).join('\n');
    const routing = await import('../routing.js');
    const r = await routing.runChain(routing.chainFor(SHOT_JOB), {
        job: SHOT_JOB, system: `Read the scene at the end of the newest reply. ${SCENE_STATE_RULE}`,
        user: [`Story names: ${[c.name1, c.name2].filter(Boolean).join(', ')}.`, sceneContext(previous.tracker), history && `Earlier messages:\n${history}`,
            `Newest exchange:\nPlayer: ${exchange.player}\nReply: ${exchange.prose}`].filter(Boolean).join('\n\n'),
        schema: { name: 'picture_scene', value: strictSchema(REPLY_SCENE_SCHEMA), read: REPLY_SCENE_SCHEMA },
        tokens: 700, background: false, tap: true, busy: 'wait', label: 'Picture scene', replies: [index],
    });
    if (!r.ok) {
        const skipped = r.attempts?.length && r.attempts.every(a => a.outcome === 'skipped');
        if (skipped) throw new PictureError('Set up the desktop connection in Setup, Connections, then tap Try again.');
        throw Object.assign(new Error(r.reason || 'The desktop did not read this reply yet.'), { waitingShot: true });
    }
    if (!current()) throw new PictureError('The reply changed. Open Picture on the reply you want to draw.');
    if (replySceneTracked(message, KEY, revision.hash)) return;
    const tracker = sceneTracker(c.chat, index, KEY, r.value);
    storeReplyTracker(message, KEY, tracker);
    await save();
}

async function castForPicture(index, number = null) {
    const message = replyAt(index);
    if (!message) throw new PictureError('Open Picture on a story reply.');
    const revision = revisionOf(message);
    if (!replySceneTracked(message, KEY, revision.hash)) {
        const prior = sceneReads.get(message);
        if (prior?.hash === revision.hash && prior.swipe === revision.swipe) await prior.pending;
        else {
            const pending = readReplyScene(index, message, revision, chatId());
            sceneReads.set(message, { ...revision, pending });
            try { await pending; } finally { if (sceneReads.get(message)?.pending === pending) sceneReads.delete(message); }
        }
    }
    if (replyAt(index) !== message || revisionOf(message).swipe !== revision.swipe || !replySceneTracked(message, KEY)) {
        throw new PictureError('The reply changed. Open Picture on the reply you want to draw.');
    }
    return castAt(index, number);
}

/** One shot call, on the shot job's chain (the desktop's decision model; her answer of 30 November: it waits, no cloud). */
async function askShot(cast, index) {
    if (!cast.people.length) throw new PictureError('Nobody is present in this reply.');
    // The three exchanges before this reply (her answer of 1 December), and what each person wears now from the card.
    const earlier = (ctx().chat || []).slice(0, index).filter(m => m && !m.is_system && String(m.mes || '').trim()).slice(-EARLIER_MESSAGES)
        .map(m => ({ user: !!m.is_user, text: String(m.mes) }));
    const piece = o => (o && typeof o === 'object' ? o.item || o.name || o.text || '' : String(o || ''));
    const personFacts = cast.sheets.map(s => cast.facts[foldName(s.name)] || s.aliases?.map(n => cast.facts[foldName(n)]).find(Boolean) || {});
    const outfits = personFacts.map(({ outfit }) => Array.isArray(outfit) ? outfit.map(piece).filter(Boolean).join(', ') : piece(outfit));
    const viewer = cast.people.findIndex(person => person.kind === 'persona');
    const { system, user, schema, codes, tokens } = shotRequest({ people: cast.sheets, reply: cast.message?.mes || '', scene: cast.scene, otherNames: cast.otherNames, earlier, outfits, personFacts, viewer });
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
    return { shot: readShot(res.value, codes), codes, route: res.route, model: res.model };
}

/** The request for a cast and a shot: the plan, the builder's people and the built prompt. */
async function compose(cast, shotInfo, pov, { seed = Math.floor(Math.random() * 2 ** 31), adult = null } = {}) {
    const p = await profiles();
    // Adult or not: her choice for this picture, else the chat's setting, else the shot call's reading (her answer of 1 December).
    // Through her eyes the other people's words call her "the viewer" (6 December); the shot keeps its codes for either view.
    const personaAt = cast.people.findIndex(person => person.kind === 'persona');
    const spelled = pov === 'first' && personaAt >= 0 ? spellShot(shotInfo.shot, peopleCodes(cast.sheets), `P${personaAt + 1}`) : shotInfo.shot;
    const shot = adultShot(spelled, { setting: chatAdultSetting(ctx().chatMetadata), override: adult });
    const plan = planPicture({ people: cast.people, shot, pov, profiles: p });
    const inputs = { facts: cast.facts, shot, codes: shotInfo.codes, profiles: p, pov };
    const people = builderPeople(plan, cast.sheets, inputs);
    const persona = pov === 'first' && cast.people.find(person => person.kind === 'persona');
    const viewer = persona ? builderPeople({ people: [persona] }, cast.sheets, inputs)[0] : null;
    // The reply's own place and time, else what the shot call read from it, else what earlier replies carry (B77).
    const sc = pictureScene({ scene: cast.scene, own: cast.own || {}, shot });
    const background = pictureBackground(sc.place, cast.scene.environment, cast.otherNames);
    // Indoors the light is a lamp's and the sky stays out, as on a backdrop.
    const indoors = indoorsOf(sc.place, typeof cast.scene.environment === 'string' ? cast.scene.environment : '');
    const scene = { place: sc.place, background, time: sc.time, weather: sc.weather, indoors, properNouns: cast.otherNames };
    const built = buildPicture({ profiles: p, plan, people, viewer, scene, shot, pov, seed, custom: settings().imagePrompts || null });
    built.sources = { ...sc.sources, ...peopleSources(people, shot, shotInfo.codes || []) };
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

/** Send a built request as one of the reply's pictures (the number in extra) and follow it to the end, with the bar's job entry. */
async function send(message, built, extra = {}) {
    const p = await profiles();
    const body = pictureJob(built, { profiles: p, everyVariation: everyVariationOn(settings()) });
    const record = { ...extra, ...recordFromBuilt(built, body), state: 'sent', jobId: null, error: null };
    if (built.plan?.gap) { keep(message, { ...record, state: 'no_workflow', error: built.plan.gap }); return; }
    return follow(message, record);
}

async function follow(message, record) {
    const key = pictureKey(message, record.number);
    let id = state.jobs.get(key);
    if (!id) { id = jobStarted({ job: 'picture', chatId: chatId(), key }); state.jobs.set(key, id); }
    state.running.add(key);
    renderCards();
    try {
        const live = liveFor(message);
        const result = await sendPicture({ address: address(), message, record, live, onNote: words => { if (words) { setJobWaiting(id, words.replace(/\.$/, '')); noteCard(message, record.number, words); } } });
        if (live(message)) await save();
        if (!result) { state.jobs.delete(key); jobFinished(id, { ok: false, reason: 'the reply it was drawn for was swiped away or edited, so the picture was dropped' }); return null; }
        if (result.state === 'superseded') return result;  // a newer request for this picture owns the job entry and the card
        if (result.state === 'waiting' || result.state === 'sent') { setJobWaiting(id, waitNote(address())); startRetry(); return result; }
        state.jobs.delete(key);
        if (result.state === 'failed' || result.state === 'no_workflow') state.failedHere.add(key);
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
 * drawing" is on, which opens the panel instead. A reply that already has pictures gets another, with the next number;
 * number names a picture to draw again in its place (Try again, or the retry loop framing it again). framing: the panel's shot
 * call already on its way ({ cast, shotInfo }), when she tapped Draw before it answered; adult: her choice in the panel.
 */
export async function tapPicture(index, { pov = null, panel = promptFirst(), firstAskedAt = null, number = null, framing = null, adult = null } = {}) {
    if (panel) return openPicturePanel(index);
    const message = replyAt(index);
    if (!message) { toast('warning', 'Pictures are drawn for a reply.'); return null; }
    if (number != null && state.running.has(pictureKey(message, number))) { toast('info', `Picture ${number} is already on its way.`); return null; }
    if (!address()) { toast('warning', 'Set the image desk\'s address in Pictures › Image desk.'); return null; }
    const view = pov || chatPov();
    const chat = ctx().chat || [];
    const own = number != null ? pictureOf(message, number) : null;
    const base = { target: targetOf(message), number: own?.number ?? nextNumber(chat), pov: view, adultChoice: adult, askedAt: Date.now(), firstAskedAt: firstAskedAt || Date.now(), state: 'framing', error: null };
    const key = pictureKey(message, base.number);
    state.cancelled.delete(key);
    state.failedHere.delete(key);
    keep(message, base);
    state.running.add(key);
    try {
        const { cast, shotInfo } = framing ? await framing : await frame(index, base.number);
        Object.assign(base, { shotAnswer: shotInfo.shot, codes: shotInfo.codes.map(c => c.code), castNames: shotInfo.codes.map(c => c.name) });
        const { built } = await compose(cast, shotInfo, view, { adult });
        state.running.delete(key);
        if (state.cancelled.has(key)) return null;  // she cancelled it while the shot was being worked out
        return await send(message, built, base);
    } catch (err) {
        state.running.delete(key);
        if (state.cancelled.has(key)) return null;
        if (err?.waitingShot) { keep(message, { ...base, state: 'waiting_shot', error: err.message }); startRetry(); return null; }
        if (own?.state !== 'done') state.failedHere.add(key);
        keep(message, own?.state === 'done' ? own : { ...base, state: 'failed', error: err?.message || String(err) });
        await save();
        toast(err instanceof PictureError ? 'warning' : 'error', err?.message || String(err));
        return null;
    }
}

/** The cast of a reply and its shot call. */
async function frame(index, number = null) {
    const cast = await castForPicture(index, number);
    return { cast, shotInfo: await askShot(cast, index) };
}

/** Picture on the composer bar: the newest reply. */
export async function barPicture() {
    const chat = ctx().chat || [];
    for (let i = chat.length - 1; i >= 0; i--) if (replyAt(i)) return tapPicture(i);
    toast('warning', 'There is no reply yet to draw.');
    return null;
}

/**
 * Draw one of a reply's pictures again in its place (same number) from its saved shot, with no new shot call: from the
 * current sheets (design 6.1), in the view given, with her edited prompt when she gave one.
 */
export async function redrawPicture(index, { pov = null, prompt = null, number = null } = {}) {
    const message = replyAt(index);
    const old = message && pictureOf(message, number);
    if (!old?.shotAnswer) return tapPicture(index, { pov, panel: false, number: old?.number ?? null });
    const view = pov || old.pov || chatPov();
    const cast = castAt(index, old.number);
    const codes = cast.sheets.map((s, i) => ({ code: `P${i + 1}`, name: s.name }));
    try {
        let { built } = await compose(cast, { shot: old.shotAnswer, codes }, view, { adult: old.adultChoice || null });
        if (prompt && prompt.trim() !== built.prompt) built = revisePicture(built, prompt);
        const base = { target: targetOf(message), number: old.number, pov: view, adultChoice: old.adultChoice || null, askedAt: Date.now(), shotAnswer: old.shotAnswer, codes: old.codes, castNames: old.castNames || [] };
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
    // A Node test run stays alive for any interval left behind; the browser timer has no unref and ignores this.
    state.timer.unref?.();
}

/** Stop the retry loop when the chat it belonged to is gone or nothing is waiting. */
function stopRetry() {
    if (!state.timer) return;
    clearInterval(state.timer);
    state.timer = null;
}

/** Every minute while a picture waits: the desk job again, unchanged, or the shot call when the decision model was away. */
export async function retryWaiting() {
    if (settings().enabled === false) return;  // off: a waiting picture keeps waiting and nothing is sent until the switch is on again
    const waiting = waitingPictures(ctx().chat || []);
    if (!waiting.length) { stopRetry(); return; }
    if (!address()) return;
    let framed = false;
    for (const { index, record } of waiting) {
        const message = (ctx().chat || [])[index];
        if (!message || state.running.has(pictureKey(message, record.number))) continue;
        // Only the swipe that is showing can be framed again; a waiting desk job goes on its own swipe either way.
        if (record.state === 'waiting_shot' || record.state === 'framing') {
            if (!pictureOf(message, record.number)) continue;
            // A picture stops waiting on the shot call after SHOT_GIVE_UP_MS, and one picture is framed again per pass:
            // each try reads the whole chat and sends a request, which froze her phone with many waiting (1 December).
            const since = record.firstAskedAt || record.askedAt || 0;
            if (Date.now() - since > SHOT_GIVE_UP_MS) {
                keep(message, { ...record, state: 'failed', error: `The desktop's decision model did not answer for ${Math.round(SHOT_GIVE_UP_MS / 60000)} minutes, so this picture stopped waiting. Tap Try again.` });
                continue;
            }
            if (!framed) { framed = true; await tapPicture(index, { pov: record.pov, panel: false, firstAskedAt: since || Date.now(), number: record.number }); }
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
.${CARD}, .ri-picture-panel, .ri-picture-viewer { font-family: var(--ri-font-read); }
.${CARD} p { margin: 0; overflow-wrap: anywhere; }
.${CARD} .ri-picture-note { font-size: var(--ri-type-help, 13px); color: var(--ri-text-muted, inherit); }
.${CARD} .ri-picture-row, .ri-picture-panel .ri-picture-row, .ri-picture-viewer .ri-picture-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.ri-picture-btn { min-height: 44px; min-width: 44px; padding: 6px 12px; border-radius: var(--ri-radius, 8px); border: 1px solid var(--ri-line, rgba(127,127,127,.5)); background: transparent; color: inherit; font: inherit; cursor: pointer; }
.ri-picture-btn[data-primary] { background: var(--ri-style-accent, #3b6fd8); color: #fff; border-color: transparent; }
.ri-picture-btn:disabled { opacity: .55; }
.${CARD} .ri-picture-thumb { display: block; padding: 0; border: 0; background: none; cursor: zoom-in; max-width: 100%; }
.${CARD} .ri-picture-thumb img { display: block; max-width: 100%; max-height: 60vh; height: auto; border-radius: 6px; }
.ri-picture-mark { font-family: var(--ri-font-heading); display: inline-block; padding: 1px 8px; border-radius: 999px; border: 1px solid currentColor; font-size: 12px; }
.ri-picture-overlay { position: fixed; inset: 0; height: 100dvh; z-index: 30000; background: rgba(0,0,0,.6); display: flex; align-items: flex-end; justify-content: center; }
.ri-picture-panel { box-sizing: border-box; width: min(100%, 640px); max-height: 92dvh; overflow: auto; padding: 16px 16px max(16px, env(safe-area-inset-bottom)); border-radius: 12px 12px 0 0;
  background: var(--ri-bg, var(--SmartThemeBlurTintColor, #1e1f24)); color: var(--ri-text, var(--SmartThemeBodyColor, #e8e8e8)); display: grid; gap: 10px; }
.ri-picture-panel h2, .ri-picture-viewer h2 { font-family: var(--ri-font-heading); margin: 0; font-size: 18px; }
.ri-picture-viewer textarea, .ri-picture-viewer input[type=number], .ri-picture-viewer pre { font-family: var(--ri-font); }
.ri-picture-panel textarea { box-sizing: border-box; width: 100%; min-height: 9em; font: inherit; font-family: var(--ri-font); padding: 8px; border-radius: 8px; color: inherit; background: rgba(127,127,127,.12); border: 1px solid var(--ri-line, rgba(127,127,127,.5)); }
.ri-picture-panel .ri-picture-warn { color: var(--ri-problem, #e0a040); font-size: 13px; }
.ri-picture-switch[aria-checked="true"] { background: var(--ri-style-accent, #3b6fd8); color: #fff; border-color: transparent; }
.ri-picture-viewer { position: fixed; inset: 0; height: 100dvh; z-index: 30001; background: #000; color: #eee; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; }
.ri-picture-viewer .ri-picture-top { padding: 8px 12px; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.ri-picture-viewer .ri-picture-bottom { padding: 8px 12px max(8px, env(safe-area-inset-bottom)); max-height: 45dvh; overflow: auto; display: grid; gap: 8px; min-width: 0; }
.ri-picture-viewer .ri-picture-stage { min-height: 0; display: flex; align-items: center; justify-content: center; gap: 8px; }
.ri-picture-viewer .ri-picture-stage img { max-width: 100%; max-height: 100%; object-fit: contain; min-width: 0; }
.ri-picture-viewer .ri-picture-stage canvas { max-width: 100%; max-height: 100%; width: auto; height: auto; min-width: 0; touch-action: manipulation; cursor: crosshair; }
.ri-picture-viewer .ri-picture-bottom input[type=number] { width: 5em; margin: 4px; }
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

const MAX_URL_CACHE = 24;

/** Revoke cached ObjectURLs and drop transient UI state when leaving a chat or deleting a picture. */
export function revokePictureUrls(onlyUrl = null) {
    if (onlyUrl) {
        const local = state.urls.get(onlyUrl);
        if (local) { try { URL.revokeObjectURL(local); } catch {} state.urls.delete(onlyUrl); }
        return;
    }
    for (const local of state.urls.values()) { try { URL.revokeObjectURL(local); } catch {} }
    state.urls.clear();
    notes.clear();
}

/** The picture itself, fetched from the desk (the phone keeps only its address, O10). */
async function pictureUrl(url) {
    if (state.urls.has(url)) {
        const hit = state.urls.get(url);
        state.urls.delete(url);
        state.urls.set(url, hit);
        return hit;
    }
    const res = await fetch(url);
    if (!res.ok) throw new Error(`the desk answered ${res.status}`);
    const local = URL.createObjectURL(await res.blob());
    if (state.urls.size >= MAX_URL_CACHE) {
        const oldestKey = state.urls.keys().next().value;
        revokePictureUrls(oldestKey);
    }
    state.urls.set(url, local);
    return local;
}

const notes = new Map();
function noteCard(message, number, words) { notes.set(pictureKey(message, number), words); renderCards(); }

// Her ask of 5 December: a picture on its way has no card under the reply. The Picture pin's dot blinks, and a tap on it
// lists each picture with its place on the desk and Cancel.
const DRAWING = new Set(['framing', 'sent', 'waiting', 'waiting_shot']);

function cardFor(index, record, message) {
    const view = h('p', { class: 'ri-picture-note' }, `View: ${POV_WORDS[record.pov] || POV_WORDS.third}.`);
    const n = record.number;
    const card = h('div', { class: CARD, 'data-state': record.state, 'data-ri-picture': String(index), 'data-ri-picture-number': String(n ?? ''), role: 'group', 'aria-label': 'Scene picture' });
    if (record.state === 'done' && record.pictureUrl && record.collapsed) {
        card.dataset.collapsed = 'true';
        card.append(h('div', { class: 'ri-picture-row' }, h('p', { class: 'ri-picture-note' }, `Picture ${record.number} is hidden.`),
            btn('Show', () => setCollapsed(index, n, false)), btn('Delete', () => deletePicture(index, n))));
        return card;
    }
    if (record.state === 'done' && record.pictureUrl) {
        const img = h('img', { alt: `Picture ${record.number}: ${record.summary || 'scene picture'}`, decoding: 'async' });
        pictureUrl(record.pictureUrl).then(u => { img.src = u; }).catch(err => { img.replaceWith(h('p', { class: 'ri-picture-note' }, `The picture did not load from the image desk: ${err.message}.`)); });
        card.append(h('button', { type: 'button', class: 'ri-picture-thumb', 'aria-label': `Open picture ${record.number} full screen`, onclick: () => openViewer(index, n) }, img),
            h('div', { class: 'ri-picture-row' }, view, record.plan?.untested ? h('span', { class: 'ri-picture-mark' }, 'Untested') : null, record.plan?.beforeLora ? h('span', { class: 'ri-picture-mark' }, 'Before LoRA') : null),
            h('div', { class: 'ri-picture-row' }, btn('Hide', () => setCollapsed(index, n, true)), btn('Delete', () => deletePicture(index, n))));
        return card;
    }
    const words = record.state === 'no_workflow' ? record.error : `The picture was not drawn: ${record.error || 'the desk could not draw it'}.`;
    card.append(h('p', {}, words), view, h('div', { class: 'ri-picture-row' },
        btn('Try again', () => tapPicture(index, { pov: record.pov, panel: false, number: n })),
        record.prompt ? btn('See the prompt', () => openPicturePanel(index, { fromRecord: true, number: n })) : null,
        btn('Dismiss', () => { const m = replyAt(index); if (m) { keep(m, { ...record, state: 'dismissed' }); save(); } })));
    return card;
}

/** Fold one drawn picture to one line, or open it again; the choice stays with that picture. */
function setCollapsed(index, number, collapsed) {
    const message = replyAt(index);
    const record = message && pictureOf(message, number);
    if (!record) return;
    const next = { ...record };
    if (collapsed) next.collapsed = true; else delete next.collapsed;
    keep(message, next);
    save();
}

/** Take one picture off its reply, after she says yes; the reply's other pictures stay. The picture stays on the image desk. */
async function deletePicture(index, number) {
    const message = replyAt(index);
    const record = message && pictureOf(message, number);
    if (!record) return;
    if (!await confirmBox(`Delete picture ${record.number} from this reply? Any redraws and edits of it go too. The image desk keeps its copy.`)) return;
    const at = liveFor(message)(message) || message;
    if (removePicture(at, record.number)) {
        if (record.pictureUrl) revokePictureUrls(record.pictureUrl);
        renderCards();
        save();
    }
}

/** Bring every rendered reply's picture cards in line with its showing swipe's records: one card per picture, in number order. */
export function renderCards() {
    if (typeof document === 'undefined') return;
    loadStyle();
    const chat = ctx().chat || [];
    for (const node of document.querySelectorAll('#chat .mes[mesid]')) {
        const index = Number(node.getAttribute('mesid'));
        const message = chat[index];
        const records = message && !message.is_user ? picturesOf(message).filter(r => r.state !== 'dismissed' && !DRAWING.has(r.state)) : [];
        const old = [...node.querySelectorAll(`:scope .${CARD}`)];
        const stamps = records.map(record => `${record.number}|${record.state}|${record.collapsed ? 'hidden' : ''}|${record.pictureUrl || ''}|${record.pov}|${record.error || ''}`);
        if (old.length === stamps.length && old.every((card, i) => card.dataset.stamp === stamps[i])) continue;
        // A card whose picture has not changed stays as it is, so its loaded picture does not flash.
        const cards = records.map((record, i) => {
            const same = old.find(card => card.dataset.stamp === stamps[i]);
            if (same) return same;
            const card = cardFor(index, record, message);
            card.dataset.stamp = stamps[i];
            return card;
        });
        for (const card of old) if (!cards.includes(card)) card.remove();
        let after = node.querySelector('.mes_text');
        for (const card of cards) {
            if (after) after.after(card); else node.append(card);
            after = card;
        }
    }
    syncPictureBar(chat);
}

// ---------- the Picture pin (her ask of 5 December) ----------

/** What the Picture pin lists: every picture on its way in this chat, and the ones that failed since the chat opened. */
function pictureBarView(chat) {
    let last = -1;
    for (let i = chat.length - 1; i >= 0 && last < 0; i--) if (replyAt(i)) last = i;
    const drawing = [], failed = [];
    chat.forEach((message, index) => {
        if (!message || message.is_user || message.is_system) return;
        for (const record of picturesOf(message)) {
            const key = pictureKey(message, record.number);
            const label = `Picture ${record.number}${index === last ? '' : ', on an earlier reply'}`;
            if (DRAWING.has(record.state)) drawing.push({ index, key, label, note: drawingNote(record, key), cancel: () => cancelPicture(index, record.number) });
            else if ((record.state === 'failed' || record.state === 'no_workflow') && state.failedHere.has(key)) failed.push({ index, key, label,
                error: record.state === 'no_workflow' ? record.error : `${record.error || 'The desk could not draw it'}`.replace(/\.?$/, '.'),
                retry: () => tapPicture(index, { pov: record.pov, panel: false, number: record.number }),
                dismiss: () => { state.failedHere.delete(key); syncPictureBar(ctx().chat || []); } });
        }
    });
    return { drawing, failed };
}

function drawingNote(record, key) {
    if (record.state === 'waiting_shot') return `${waitNote('', { shot: true })}.`;
    if (record.state === 'waiting' || (record.state === 'sent' && record.waitingDesk)) return `${waitNote(address())}.`;
    const note = notes.get(key);
    if (note) return note;
    return record.state === 'framing' ? 'Working out the shot.' : 'Sent to the image desk.';
}

let setPictureBar = null;
async function syncPictureBar(chat) {
    const view = pictureBarView(chat);
    // The index is in the stamp so a deleted message never leaves Cancel aimed at the wrong reply.
    const stamp = JSON.stringify([view.drawing.map(x => [x.index, x.key, x.label, x.note]), view.failed.map(x => [x.index, x.key, x.label, x.error])]);
    if (stamp === state.barStamp) return;
    state.barStamp = stamp;
    try {
        setPictureBar ||= (await import('../ui/composer-bar.js')).setBarPicture;
        setPictureBar(view);
    } catch (error) { console.warn('Roleplay Instructions could not show pictures on the Picture pin.', error); }
}

/**
 * Cancel one picture on its way: the desk drops its job, and the picture leaves the reply. An answer that comes back for
 * it later is not kept (the record's newer askedAt makes sendPicture call it superseded).
 */
async function cancelPicture(index, number) {
    const message = replyAt(index);
    const record = message && pictureOf(message, number);
    if (!record || !DRAWING.has(record.state)) return;
    const key = pictureKey(message, number);
    state.cancelled.add(key);
    if (record.jobId) cancelDeskJob(address(), record.jobId).catch(() => {});
    const id = state.jobs.get(key);
    if (id) { state.jobs.delete(key); jobFinished(id, { quiet: true }); }
    keep(message, { ...record, state: 'dismissed', askedAt: Date.now(), error: null });
    await save();
}

// ---------- the prompt panel ----------

function closePanel() { state.panel?.remove(); state.panel = null; }

/**
 * The prompt panel (See prompt first, or Picture with "Show the prompt before drawing" on, or See the prompt on a drawn
 * picture): the prompt in an editable box with the model and workflow it was built for, the point-of-view switch, Reset
 * and Draw. Opening it before a picture runs the shot call (the one added request); flipping the view rebuilds in code.
 * From a drawn picture (fromRecord, with its number), Draw draws that picture again in its place; otherwise Draw adds a
 * picture to the reply.
 */
export async function openPicturePanel(index, { fromRecord = false, number = null } = {}) {
    const message = replyAt(index);
    if (!message) { toast('warning', 'Pictures are drawn for a reply.'); return null; }
    loadStyle();
    closePanel();
    const old = pictureOf(message, fromRecord ? number : null);
    let pov = (fromRecord && old?.pov) || chatPov();
    // Adult for this picture: as the chat says, or her yes or no (her answer of 1 December).
    let adult = (fromRecord && old?.adultChoice) || null;
    let shotInfo = old?.shotAnswer ? { shot: old.shotAnswer } : null;
    let built = null;
    // The words the desk writes itself for this picture (the one-person Krea route), from its preview; null when it draws ours.
    let deskWords = null;
    let draft = fromRecord && old?.edited ? (redrawWords(old) || old.prompt) : null;
    // Her ask of 5 December: Draw works while the shot is worked out. Tapped early, the panel closes and the picture goes on
    // from the same shot call, on the Picture pin.
    const framing = shotInfo ? null : frame(index);
    framing?.catch(() => {});
    const status = h('p', { role: 'status', 'aria-live': 'polite', class: 'ri-picture-note' }, shotInfo ? '' : 'Working out the shot on your desktop. You can tap Draw now, and the picture starts as soon as the shot is ready.');
    const about = h('p', { class: 'ri-picture-note' });
    const marks = h('div', { class: 'ri-picture-row' });
    const warn = h('div', { class: 'ri-picture-warn' });
    const box = h('textarea', { 'aria-label': 'Picture prompt', spellcheck: false, disabled: true });
    const sw = h('button', { type: 'button', class: 'ri-picture-btn ri-picture-switch', role: 'switch', 'aria-checked': String(pov === 'first'), 'aria-label': 'View' }, POV_WORDS[pov]);
    const draw = btn('Draw', null, { 'data-primary': '', disabled: !framing });
    const adultPick = h('select', { class: 'ri-picture-btn', 'aria-label': 'Adult scene' }, [['', 'As the chat says'], ['yes', 'Yes'], ['no', 'No']].map(([v, t]) => h('option', { value: v, selected: (adult || '') === v }, t)));
    const reset = btn('Reset', () => { draft = null; if (built) box.value = deskWords ?? built.prompt; showWarnings(); }, { disabled: true });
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
        if (!built || deskWords) return;
        try {
            const out = box.value.trim() === built.prompt ? built : revisePicture(built, box.value);
            for (const w of out.warnings || []) warn.append(h('p', {}, w));
        } catch (err) { warn.append(h('p', {}, err.message)); }
    };
    box.addEventListener('input', () => {
        draft = built && box.value === (deskWords ?? built.prompt) ? null : box.value;
        showWarnings();
    });
    let generation = 0;
    const fill = async () => {
        const requested = ++generation;
        built = null;
        draw.disabled = !framing;
        reset.disabled = true;
        const cast = castAt(index, old?.number);
        const codes = shotInfo.codes || cast.sheets.map((s, i) => ({ code: `P${i + 1}`, name: s.name }));
        const result = await compose(cast, { shot: shotInfo.shot, codes }, pov, { adult });
        if (generation !== requested) return;
        built = result.built;
        // Her choice of 5 December: the panel shows the workflow the desk will draw on and, where it writes its own words, those.
        let preview = null;
        deskWords = null;
        if (!built.plan.gap && address()) {
            try { preview = await previewOnDesk(address(), pictureJob(built, { profiles: await profiles() })); } catch { preview = null; }
            if (generation !== requested) return;
        }
        const theirs = String(preview?.prompt || '').trim();
        if (theirs && theirs !== String(built.prompt).trim()) deskWords = theirs;
        box.value = draft ?? (fromRecord && old?.prompt && old.pov === pov && (old.adultChoice || null) === adult ? (redrawWords(old) || old.prompt) : deskWords ?? built.prompt);
        box.disabled = false; draw.disabled = false; reset.disabled = false;
        about.textContent = preview?.recipeName
            ? `The image desk draws this on ${preview.recipeName}${preview.variationName ? `, ${preview.variationName}` : ''}.`
            : `Built for ${built.modelLabel}${built.workflow?.label ? `, ${built.workflow.label}` : ''}. The image desk did not answer, so this is the extension's own prompt.`;
        const untested = preview ? !!preview.people?.untested : built.plan.untested;
        marks.replaceChildren(...[untested && h('span', { class: 'ri-picture-mark' }, 'Untested'), built.plan.beforeLora && h('span', { class: 'ri-picture-mark' }, 'Before LoRA')].filter(Boolean));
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
        if (!built) {
            if (framing) return tapPicture(index, { pov, panel: false, framing, adult, number: fromRecord && old ? old.number : null });
            return null;
        }
        // Where the desk writes its own words, her edit of them goes to the desk as the job's prompt.
        const edited = deskWords ? (text.trim() !== deskWords ? { ...built, deskPrompt: text.trim() } : built)
            // With no preview to say which words the desk draws from, an edit also goes as the job's prompt, which every route draws.
            : text.trim() !== built.prompt ? { ...revisePicture(built, text), deskPrompt: text.trim() } : built;
        const base = { target: targetOf(message), number: fromRecord && old ? old.number : nextNumber(ctx().chat || []), pov, adultChoice: adult, askedAt: Date.now(), shotAnswer: shotInfo.shot, codes: (shotInfo.codes || []).map(c => c.code || c), castNames: (shotInfo.codes || []).map(c => c.name || '') };
        await send(message, edited, base);
    });
    try {
        if (!shotInfo) {
            ({ shotInfo } = await framing);
            if (state.panel !== overlay) return overlay;  // she tapped Draw or closed the panel while the shot was worked out
            status.textContent = '';
        }
        await fill();
        box.focus({ preventScroll: true });
    } catch (err) {
        status.textContent = err?.waitingShot ? `${waitNote('', { shot: true })}. Tap Draw to have it wait on the reply and start when the desktop answers.` : err?.message || String(err);
    }
    return overlay;
}

// ---------- the viewer ----------

function closeViewer() { state.viewer?.remove(); state.viewer = null; }

/**
 * The full-screen viewer for one of a reply's pictures (by its number), sized to 100dvh so the phone's toolbars never
 * cover it: the picture, its receipt and its buttons.
 */
export async function openViewer(index, number = null) {
    const message = replyAt(index);
    const record = message && pictureOf(message, number);
    if (!record?.pictureUrl) return null;
    loadStyle();
    closeViewer();
    const img = h('img', { alt: `Picture ${record.number}: ${record.summary || 'scene picture'}` });
    pictureUrl(record.pictureUrl).then(u => { img.src = u; }).catch(() => {});
    const note = h('p', { role: 'status', 'aria-live': 'polite' });
    const { lines, rules } = receiptLines(record);
    const versions = pictureVersions(record);
    const facts = rows => rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]);
    const receiptFacts = h('dl', {}, facts(lines));
    const sentPrompt = h('pre', {}, record.receipt?.promptAsSent || record.prompt || '');
    const receipt = h('details', {}, h('summary', {}, 'Receipt'), receiptFacts,
        h('p', {}, 'Rules that shaped this picture:'),
        h('ul', {}, rules.map(r => h('li', {}, `${r.text} (${r.source})`))),
        h('p', {}, 'Prompt as sent:'), sentPrompt);
    const stage = h('div', { class: 'ri-picture-stage' }, img);
    const sideNames = castAt(index, record.number).sheets.filter(s => s.kind === 'side' && !s.facePick).map(s => s.name);
    const keepFace = async name => {
        try { const m = await import('./sheets-page.js'); await m.keepFaceFromPicture(name, { job: record.jobId, index: 0 }); note.textContent = `${name}'s sheet starts from this face.`; }
        catch (err) { note.textContent = err.message; }
    };
    // Keep for training puts the picture on that character's training list on the rating page (her ask of 1 December), where
    // the Train on it tick decides the next training set. A picture of two people trains nobody's LoRA.
    const letter = trainLetter(record, castAt(index, record.number).sheets);
    const train = btn(record.keepForTraining ? 'Kept for training' : 'Keep for training', async () => {
        const m = replyAt(index);
        const now = m && pictureOf(m, record.number);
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
    const live = liveFor(message);
    const current = () => {
        const m = live(message);
        const now = m && pictureOf(m, record.number);
        return now?.jobId === record.jobId && now.target?.hash === record.target?.hash && now.swipe === record.swipe ? now : null;
    };
    if (!record.receipt?.graphHash && record.jobId) receipt.addEventListener('toggle', async () => {
        if (!receipt.open || !current() || current().receipt?.graphHash) return;
        try {
            const job = await getDeskJob(address(), record.jobId);
            const now = current();
            if (!now || !job.receipt?.graphHash) return;
            const fresh = { ...now, receipt: pictureReceipt(job.receipt) };
            if (!now.fixedFrom) { fresh.sceneRecipe = job.recipe; fresh.sceneVariation = job.variation; }
            keep(live(message), fresh);
            save();
            receiptFacts.replaceChildren(...facts(receiptLines(fresh).lines));
            sentPrompt.textContent = fresh.receipt.promptAsSent || fresh.prompt || '';
        } catch (err) { note.textContent = `The saved scene is available. The desk receipt could not be loaded: ${err.message}`; }
    });
    const compare = (candidate, label, keepLabel) => {
        const now = current();
        if (!now) { note.textContent = 'The reply or its picture changed. Open the picture again.'; return; }
        const other = h('img', { alt: label });
        pictureUrl(candidate.pictureUrl).then(u => { other.src = u; }).catch(e => { note.textContent = e.message; });
        stage.classList.add('ri-picture-pair');
        stage.replaceChildren(h('figure', {}, img, h('figcaption', {}, 'Original')), h('figure', {}, other, h('figcaption', {}, label)));
        const pick = selected => {
            const latest = current();
            if (!latest) { note.textContent = 'The reply or its picture changed. Open the picture again.'; return; }
            if (selected) { keep(live(message), comparePictures(latest, candidate, true)); save(); }
            closeViewer(); openViewer(index, record.number);
        };
        choose.replaceChildren(btn(keepLabel, () => pick(true)), btn('Keep the original', () => pick(false)));
    };
    const comparisonKey = JSON.stringify([chatId(), message.send_date || index, record.swipe, record.jobId]);
    const runComparison = async (requested = null) => {
        const now = current();
        if (!now) { note.textContent = 'The reply or its picture changed. Open the picture again.'; return; }
        if (state.comparisons.has(comparisonKey)) { note.textContent = 'A comparison for this picture is already on its way.'; return; }
        const pending = pendingComparison(now);
        const comparison = pending || requested;
        if (!comparison) { openViewer(index, record.number); return; }
        let pendingId = pending?.jobId;
        state.comparisons.add(comparisonKey);
        const progress = (words, job) => {
            if (words) note.textContent = words;
            if (!job?.id) return;
            pendingId = job.id;
            if (setPendingComparison(live(message), record, pendingId, comparison)) save();
        };
        try {
            const result = pendingId ? await followOnDesk(address(), pendingId, { onNote: progress })
                : await drawOnDesk(address(), comparison.body, { onNote: progress });
            const candidate = { jobId: result.job.id, pictureUrl: result.pictureUrl, receipt: result.receipt };
            const saved = savePictureComparison(live(message), record, comparison, candidate);
            if (!saved) return;
            await save();
            if (current() && viewer.isConnected) {
                const version = pictureVersions(saved).find(v => v.jobId === candidate.jobId);
                if (version) {
                    const words = COMPARISON_WORDS[comparison.kind];
                    compare(version, version.versionLabel, words.keep);
                    note.textContent = 'Choose the picture to show on the reply.';
                }
            }
        } catch (error) {
            if (pendingId && (error.status === 404 || ['failed', 'cancelled'].includes(error.jobState)) &&
                setPendingComparison(live(message), record, pendingId)) save();
            note.textContent = error.message;
        } finally {
            state.comparisons.delete(comparisonKey);
        }
    };
    const redraw = () => {
        if (!record.body?.request?.prompt) { note.textContent = 'This picture has no saved scene request. Use See the prompt.'; return; }
        const box = h('textarea', { 'aria-label': 'Saved scene prompt', value: redrawWords(record) });
        const draw = btn('Draw comparison', async () => {
            if (!current()) return;
            draw.disabled = true;
            try {
                const body = recoveryRedraw(record, box.value, Math.floor(Math.random() * 2 ** 31));
                await runComparison({ kind: 'redraw', body });
            } catch (err) { note.textContent = err.message; } finally { draw.disabled = false; }
        });
        choose.replaceChildren(box, draw);
        note.textContent = 'Edit the saved prompt to keep the same seed. Keep the words to try a new seed.';
        box.focus();
    };
    // The fixed picture beside this one, then her choice; nothing changes on the reply until she picks.
    const fixFace = async person => {
        let body;
        try { body = faceFixJob(record, { photo: person.photo, face: person.face, names: castAt(index, record.number).sheets.map(s => s.name) }); }
        catch (err) { note.textContent = err.message; return; }
        note.textContent = `Fixing ${person.name}'s face on the desk.`;
        await runComparison({ kind: 'face', body, name: person.name });
    };
    const pending = pendingComparison(record);
    const viewer = h('div', { class: 'ri-picture-viewer', role: 'dialog', 'aria-modal': 'true', 'aria-label': `Picture ${record.number}` },
        h('div', { class: 'ri-picture-top' }, h('h2', {}, `Picture ${record.number}`), btn('Close', closeViewer, { 'aria-label': 'Close the picture' })),
        stage,
        h('div', { class: 'ri-picture-bottom' },
            h('div', { class: 'ri-picture-row' },
                pending ? btn(COMPARISON_WORDS[pending.kind].resume, () => runComparison()) : btn('Redraw', redraw),
                !pending && btn('Edit an area', () => {
                    return selectPictureRegion(img, { stage, controls: choose, note, cancel: () => openViewer(index, record.number),
                    submit: async (region, words) => {
                        if (!current()) throw new PictureError('The reply or its picture changed. Open the picture again.');
                        const seed = Math.floor(Math.random() * 2 ** 31);
                        const body = { source: 'ri', function: 'edit', seed, request: { job: 'edit', fromJob: record.jobId, fromFile: 0, region, prompt: words } };
                        note.textContent = 'Editing the selected area…';
                        await runComparison({ kind: 'area', body });
                    } });
                }),
                btn('See the prompt', () => { closeViewer(); openPicturePanel(index, { fromRecord: true, number: record.number }); }),
                !pending && btn('Fix a face', () => {
                    // Her ruling of 28 November: only on her tap, the result beside the original before either is kept.
                    const who = fixablePeople(record, castAt(index, record.number).sheets);
                    if (!who.length) { note.textContent = 'Nobody in this picture has a face pick or a face view yet, so there is no face to fix from.'; return; }
                    if (who.length === 1) { fixFace(who[0]); return; }
                    choose.replaceChildren(...who.map(p => btn(`${p.name}'s face`, () => { choose.replaceChildren(); fixFace(p); })));
                    note.textContent = 'Whose face should the desk redraw?';
                }),
                ...sideNames.map(name => btn(sideNames.length > 1 ? `Keep face: ${name}` : 'Keep face', () => keepFace(name))),
                train),
            versions.length ? h('details', {}, h('summary', {}, 'Other versions'), ...versions.map((v, i) =>
                btn(`${v.versionLabel || 'Original'} (${i + 1})`, () => compare(v, v.versionLabel || 'Earlier picture', 'Keep this version')))) : null,
            choose,
            note,
            receipt));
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
        help: 'Choose whether to review the image prompt first, and set how this chat frames its images.',
        aliases: 'picture pictures scene picture image prompt draw shot see prompt first point of view', render: renderSetup });
    let refreshTimer = null;
    const refresh = () => {
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(() => {
            refreshTimer = null;
            renderCards();
            if (waitingPictures(ctx().chat || []).length) { startRetry(); retryWaiting(); }
        }, 60);
    };
    for (const name of ['CHAT_CHANGED', 'MESSAGE_SWIPED', 'MESSAGE_DELETED', 'MESSAGE_RECEIVED', 'MESSAGE_UPDATED', 'MESSAGE_EDITED', 'CHARACTER_MESSAGE_RENDERED', 'MORE_MESSAGES_LOADED']) on(name, refresh);
    // One chat change closes the old chat's viewer, stops its retry loop, drops its picture URLs, and renders the new chat once.
    on('CHAT_CHANGED', () => {
        clearTimeout(refreshTimer);
        refreshTimer = null;
        stopRetry();
        revokePictureUrls();
        closeViewer();
        refresh();
    });
    on('GENERATION_STARTED', wrapInterceptor);
    // The desktop's GPU manager decides who has the graphics card (her rules of 3 December: chat, voice, pictures, background
    // text, training). The extension no longer asks the desk to hold for a reply. A background job's desktop step still waits
    // here while the desk draws (routing.js setDesktopGate), so it does not spend its time limit in the manager's line.
    let card = { at: 0, drawing: false };
    import('../routing.js').then(r => r.setDesktopGate(async () => {
        if (!address()) return false;
        if (Date.now() - card.at < 2000) return card.drawing;
        try { card = { at: Date.now(), drawing: !!(await deskCard(address())).drawing }; } catch { card = { at: Date.now(), drawing: false }; }
        return card.drawing;
    })).catch(() => {});
    wrapInterceptor();
    if (isChatOpen()) refresh();
}

if (typeof document !== 'undefined') mountPictures();

