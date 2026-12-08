// The dice judge (DESIGN 6.9, memory DESIGN 7.7). Before each reply one judgment call reads her message, the last reply
// and the scene, and returns every attempt whose outcome is uncertain: hers or an NPC's, each with the actor, the attempt,
// the stat, a difficulty step and the stance of whoever resists. Code screens the turn first and skips the call on a turn
// with no action by anyone. The call runs through MB8's routes (src/memory/decide.js: the desktop, the phone, Jev, code), so
// it counts toward the background spend ceiling there. Code then rolls (src/dice.js) and sends the verdicts with the reply.
//
// The living world pre-turn step (W3-2A, design 3 and 13.1) rides the same wiring. Light Mode rolls its sparks in JS with
// zero calls; with dice on, the Contingency Judge (Stage 1, long-tail candidate bundles) merges into the dice call so the
// pre-turn stays one request, and only the winning Conduct Licence reaches the writer; explicit Full Mode with dice off
// runs one small standalone contingency call. Every degraded or unusable contingency answer falls back to the light sparks.
import { ctx, on, isChatOpen, LOG, KEY, names, readComposer } from './st.js';
import { chatState } from './store.js';
import { judge, DICE, STEPS, STANCES, screenTurn, actorFromText, CONTINGENCY, candidateSchema, readCandidates } from './memory/decide.js';
import { currentVars } from './story-rules.js';
import { livingWorldMode, rollLightSparks, dialogueStateCue, ensureLivingWorld, livingWorldPools, cleanSpark } from './living-world.js';
import { autoEventsOn, publishAutoEvent, rollAutoEvent } from './auto-events.js';
import { fold } from './memory/fold.js';
import { speedFor } from './memory/temperament.js';
import { goals } from './goals.js';
import { readScene } from './world.js';
import { pacingGate } from './pacing.js';
import {
    diceOn, rollAttempt, verdictText, publishVerdict, storeRolls, forgetRolls, dropSavedRolls, queuedRoll, clearQueuedRoll, actorOf, actorName, setDiceFeatureReader, statNames,
} from './dice.js';
import { ensurePlainSheet, inferChatSheets, inferNpcSheet } from './stat-sheets.js';

/** The words the Sent card and Connections and models › Spend use for an extension-added call (DESIGN 1.8). */
export const JUDGE_CALL_WORDS = '1 model call · extra request';
export const JUDGE_LABEL = 'Dice judgment';

const clip = (text, n) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const lastOf = (chat, test) => { for (let i = chat.length - 1; i >= 0; i--) if (test(chat[i])) return chat[i]; return null; };

/** The answer: every uncertain attempt of this turn. An empty list means no roll. */
export function judgeSchema(stats = statNames()) {
    return {
        name: 'dice_attempts', strict: true,
        value: {
            type: 'object', required: ['attempts'], additionalProperties: false,
            properties: { attempts: { type: 'array', items: {
                type: 'object', required: ['actor', 'attempt', 'stat', 'difficulty', 'stance'], additionalProperties: false,
                properties: {
                    actor: { type: 'string' }, attempt: { type: 'string' }, stat: { type: 'string', enum: [...stats] },
                    difficulty: { type: 'string', enum: STEPS.map(([name]) => name) }, stance: { type: 'string', enum: [...STANCES] },
                },
            } } },
        },
    };
}

export const JUDGE_SYSTEM = 'You set up dice for one turn of a roleplay. An attempt is an action whose outcome is uncertain and matters: '
    + 'a fight, a climb, a lie, a search, a chase. Talk, plans, feelings and easy actions are not attempts. '
    + 'List each attempt the player makes in the player message, and each attempt an NPC is making right now in the scene '
    + '(started in the last reply and still unresolved). For each, give the actor ("user" for the player, else the NPC by name), '
    + 'the attempt as a short verb phrase such as "persuade the lord", the stat it rests on, its difficulty step and the stance '
    + 'of whoever resists it: helping, neutral or resisting. With no attempt, give an empty list. Answer with JSON and nothing else.';

/** The judge's request text. input: { message, lastReply, scene, npcNames }. */
export function judgeUser({ message = '', lastReply = '', scene = '', npcNames = [] } = {}) {
    return [
        `Stats: ${statNames().join(', ')}.`,
        scene ? `Scene: ${clip(scene, 300)}` : '',
        npcNames.length ? `NPCs in the scene: ${npcNames.join(', ')}.` : '',
        lastReply ? `Last reply: ${clip(lastReply, 1200)}` : '',
        `Player message: ${clip(message, 1500) || '(none)'}`,
    ].filter(Boolean).join('\n');
}

const statOf = value => statNames().find(s => s.toLowerCase() === String(value || '').toLowerCase()) || '';
const stepOf = value => STEPS.find(([name]) => name.toLowerCase() === String(value || '').toLowerCase())?.[0] || '';

/** One attempt as code keeps it, or null when a part is missing or out of range. */
export function readAttempt(item) {
    const stat = statOf(item?.stat), difficulty = stepOf(item?.difficulty);
    const stance = STANCES.find(s => s === String(item?.stance || '').toLowerCase());
    const attempt = clip(item?.attempt, 160);
    if (!stat || !difficulty || !stance || !attempt) return null;
    return { actor: clip(item?.actor, 80) || 'user', attempt, stat, difficulty, stance };
}

// The single-attempt answers of the phone, Jev's typed questions and code's default become a list of one or none.
const single = (value, input) => value?.attempt ? [{ actor: value.actor || 'user', attempt: clip(input.message, 120) || 'act', stat: statOf(value.stat) || statNames()[0] || 'Wits',
    difficulty: value.difficulty || 'Fair', stance: value.stance || 'neutral' }] : [];

/** Code's screen: her message as MB8 screens it, and an NPC whose move in the last reply is still under way keeps the call. */
export function screenDiceTurn(input) {
    const screen = screenTurn(input.message, { threads: input.threads || [] });
    if (!screen.skip) return screen;
    const npc = input.lastReply ? screenTurn(input.lastReply) : null;
    if (npc?.attemptWords && (input.npcNames || []).some(name => new RegExp(`\\b${String(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(input.lastReply))) {
        return { ...screen, skip: false, reason: '', openNpcMove: true };
    }
    return screen;
}

/** The definition decide.js runs: the same routes and fallbacks as MB8's dice judgment, with a list of attempts. */
export const DICE_TURN = Object.freeze({
    name: 'dice',
    get schema() { return judgeSchema(); },
    system: JUDGE_SYSTEM,
    user: judgeUser,
    screen: screenDiceTurn,
    phone: DICE.phone,
    fromPhone: (answers, input, screen) => ({ attempts: single(DICE.fromPhone(answers, input, screen), input) }),
    codeDefault: (input, screen) => ({ attempts: single(DICE.codeDefault(input, screen), input) }),
    decision: { ...DICE.decision, fromAnswers: (answers, input, screen) => ({ attempts: single(DICE.decision.fromAnswers(answers, input, screen), input) }) },
    normalize(value) {
        if (!Array.isArray(value?.attempts)) return null;
        return { attempts: value.attempts.map(readAttempt).filter(Boolean).slice(0, 4) };
    },
});

// ---------------------------------------------------------------- the merged pre-turn call (W3-2A)

const CONTINGENCY_STAGE = 'You are also the Stage 1 Contingency Judge: from the candidate behaviours and the scene, propose 4 to 5 candidate behaviours '
    + 'for the named non-player characters only, never for the player. Each stays in character yet sits in the overlooked long tail of what could happen '
    + 'next (about a 1 in 10 chance or rarer). For each, give the experience the character notices or feels, the move they make, the words they say '
    + '(an empty string when they stay silent), and a weight from 1 to 10 for how well it fits them right now. Code draws one winner at random by weight, '
    + 'so do not hold back a strong candidate.';

/**
 * The merged pre-turn definition (W3-2A): the Stage 2 dice attempts and the Stage 1 contingency candidates ride ONE
 * structured request. A phone or typed-question answer carries attempts only, so its conduct licence falls back to the
 * light sparks while the attempts keep their roll (the Two-Regime Weighting guardrail, design 3).
 */
export const DICE_CONTINGENCY = Object.freeze({
    name: 'dice-contingency',
    get schema() {
        return {
            name: 'dice_contingency', strict: true,
            value: {
                // Both keys are listed in required for strict JSON Schema providers; empty candidates falls back to light sparks.
                type: 'object', required: ['attempts', 'candidates'], additionalProperties: false,
                properties: { attempts: judgeSchema().value.properties.attempts, candidates: candidateSchema() },
            },
        };
    },
    system: `${JUDGE_SYSTEM}\n${CONTINGENCY_STAGE}`,
    user: input => [judgeUser(input), input.lwSparks ? `Candidate behaviours drawn at random from the living world banks:\n${input.lwSparks}` : '',
        input.stateText ? `Character state and commitments:\n${input.stateText}` : ''].filter(Boolean).join('\n\n'),
    screen: screenDiceTurn,
    phone: DICE_TURN.phone,
    fromPhone: DICE_TURN.fromPhone,
    codeDefault: (input, screen) => ({ attempts: single(DICE.codeDefault(input, screen), input), candidates: [] }),
    decision: DICE_TURN.decision,
    normalize(value) {
        if (!Array.isArray(value?.attempts)) return null;
        return { attempts: value.attempts.map(readAttempt).filter(Boolean).slice(0, 4), candidates: readCandidates(value.candidates) };
    },
    tokens: 480,
});

/**
 * The Stage 1 weighted draw (W3-2A, design 3): code picks one candidate by its weight, so the writer model can never bias
 * or reweight the roll, and the player is never a licence's subject. Returns the licence text, or '' when nothing fits.
 */
export function drawConductLicence(candidates, { rng = Math.random } = {}) {
    const weightOf = c => Math.max(1, Math.min(10, Math.round(Number(c?.weight)) || 1));
    const list = (Array.isArray(candidates) ? candidates : []).filter(c => c?.actor && c?.attempt && actorOf(c.actor) !== 'user');
    if (!list.length) return '';
    let u = (typeof rng === 'function' ? rng : Math.random)() * list.reduce((a, c) => a + weightOf(c), 0);
    let won = list[list.length - 1];
    for (const c of list) { u -= weightOf(c); if (u < 0) { won = c; break; } }
    const who = actorName(actorOf(won.actor));
    return `Conduct licence for ${who} this reply. This happens in the reply. Never write for the player.\n`
        + `Notices: ${won.experience}\nDoes: ${won.attempt}\n`
        + (won.speech ? `Speech: ${won.speech}` : 'Speech: none unless the scene gives them a natural opening');
}

// ---------------------------------------------------------------- the living world pre-turn step (W3-2A)

/** The extension prompt key the non-binding living world block goes out under, at depth 1 ahead of the dice verdict. */
export const LIVING_WORLD_PROMPT_KEY = 'RI_LIVING_WORLD';

/** Put the living world block into the next request, or take it out with an empty text. */
export function publishSparks(text) {
    try { ctx().setExtensionPrompt?.(LIVING_WORLD_PROMPT_KEY, text || '', 1, 1, false, 0); } catch { /* the host has no extension prompts */ }
}

const SPARK_RULE = 'Living world inspiration for the non-player characters this reply (non-binding; use only what fits this scene and ignore the rest; never write for the player):';

const cell10 = raw => {
    if (raw === undefined || raw === null) return null;
    const n = Number(raw?.v ?? raw);
    return Number.isFinite(n) ? Math.max(0, Math.min(10, n)) : null;
};

// The spark weighting reads the tension tracker, the newest reply's emotion meters, the leading person's filed
// temperament, and the newest holding-back strain. Lying, seduction and authority have no meter yet.
function sparkState() {
    const tension = Math.max(0, Math.min(10, Math.round(Number(currentVars().find(v => v.id === 'tension')?.value)) || 0));
    const cue = { tension };
    const chat = ctx().chat || [];
    for (let i = chat.length - 1; i >= 0; i--) {
        const tracker = chat[i]?.extra?.[KEY]?.tracker;
        if (!tracker?.emotions && !tracker?.characters) continue;
        const meters = Array.isArray(tracker.emotions) ? tracker.emotions : tracker.emotions ? [tracker.emotions] : [];
        for (const item of meters) {
            const axes = item?.axes || {};
            const set = (key, value) => { if (value !== null) cue[key] = Math.max(cue[key] || 0, value); };
            set('anger', cell10(axes.angry));
            set('fear', cell10(axes.scared));
            set('drunk', cell10(axes.intoxication));
            const energy = cell10(axes.energy);
            if (energy !== null) set('exhausted', 10 - energy);
        }
        break;   // the newest reply that tracks the emotion meters carries the live state
    }
    return { tension, cue };
}

const foldName = value => String(value || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The filed temperament and volatility of the first person present, with neutral values when none is filed. */
function personState(type = 'normal') {
    const present = String(readScene(type).present || '').split(/\s*[,;]\s*/).map(foldName).filter(Boolean);
    const neutral = { temperament: 1, volatility: 0, name: '' };
    if (!present.length) return neutral;
    let people = [];
    try { people = (fold(ctx().chat || [], ctx().chatMetadata || {}).current || []).filter(r => r.kind === 'person' && r.status !== 'suspect'); }
    catch { return neutral; }
    const hit = people.find(r => [r.subject, ...(r.aliases || [])].map(foldName)
        .some(name => name && present.some(here => here === name || here.includes(name) || name.includes(here))));
    if (!hit?.temperament) return neutral;
    const speeds = Object.values(hit.temperament).filter(value => Number.isFinite(Number(value))).map(Number);
    const average = speeds.length ? speeds.reduce((sum, value) => sum + value, 0) / speeds.length : 1;
    const angry = speedFor(hit.temperament, 'angry');
    return {
        temperament: Math.round(Math.max(0.5, Math.min(1.5, average)) * 100) / 100,
        volatility: Math.max(0, Math.min(10, Math.round((angry - 0.5) * 10))),
        name: String(hit.subject || ''),
    };
}

/** The newest holding-back lines and their strongest strain, if any. */
function holdingState() {
    const chat = ctx().chat || [];
    for (let i = chat.length - 1; i >= 0; i--) {
        const dam = chat[i]?.extra?.[KEY]?.tracker?.holding_back?.dam;
        if (!dam) continue;
        const lines = (Array.isArray(dam) ? dam : [dam]).map(item => typeof item === 'string' ? item
            : [item?.pair, item?.shows, item?.held ?? item?.holding, item?.strain].filter(Boolean).join(' | ')).map(line => String(line).trim()).filter(Boolean);
        if (!lines.length) continue;
        const text = lines.join(' ');
        const strain = /\b(?:high|breaking|severe|crack)/i.test(text) ? 'high' : /\b(?:rising|growing|mounting|moderate|medium)/i.test(text) ? 'rising' : 'low';
        return { lines, strain };
    }
    return { lines: [], strain: '' };
}

/** The state blocks the pre-turn choice reads and the spark weighting uses. */
function preTurnState(type = 'normal') {
    const { tension, cue } = sparkState();
    const person = personState(type);
    const holding = holdingState();
    const subs = (goals()?.subgoals || []).filter(sub => sub?.on && sub.status === 'active' && String(sub.text || '').trim())
        .map(sub => ({ id: String(sub.id || ''), text: String(sub.text).trim(), endsWhen: String(sub.endsWhen || '').trim() }));
    const meters = ['anger', 'fear', 'drunk', 'exhausted'].filter(key => Number(cue[key]) > 0).map(key => `${key} ${cue[key]}/10`);
    const lines = [];
    if (meters.length || person.name) lines.push(`Character state: ${[person.name, ...meters].filter(Boolean).join(', ')}.`);
    if (holding.lines.length) lines.push(`Holding back: ${holding.lines.join('; ')}`);
    if (subs.length) lines.push(`Active subgoals: ${subs.map(sub => `${sub.text}${sub.endsWhen ? ` (ends when ${sub.endsWhen})` : ''}`).join('; ')}`);
    return { tension, cue, ...person, holdingBack: holding.strain, holdingLines: holding.lines, subgoals: subs, text: lines.join('\n') };
}

// The spark ids of recent turns, so the same spark never repeats back to back (living-world.js recentIds).
let recentSparkIds = [];
const rememberSparks = ids => { recentSparkIds = [...recentSparkIds, ...(ids || [])].slice(-24); };

const sparkText = id => {
    for (const pool of livingWorldPools()?.values() || []) { const hit = pool.items.find(it => it.id === id); if (hit) return cleanSpark(hit.text); }
    return '';
};

/** 6 to 8 sparks drawn across the pools in JS for the Stage 1 candidates (design 3, Tier 2): zero cost before the call. */
function candidateSparks(pre = preTurnState()) {
    if (!livingWorldPools()) return '';
    const state = pre;
    const ids = [];
    const lines = [];
    // A pool too small to honour the recentIds ban keeps drawing without it, so the candidate list never comes up empty.
    let misses = 0;
    for (let i = 0; i < 8 && lines.length < 7; i++) {
        const roll = rollLightSparks({ tension: state.tension, temperament: state.temperament, volatility: state.volatility,
            holdingBack: state.holdingBack, recentIds: misses >= 2 ? [] : [...recentSparkIds, ...ids] });
        const fresh = roll.ids.filter(id => !ids.includes(id));
        if (!fresh.length) { misses++; continue; }
        misses = 0;
        ids.push(...fresh);
        for (const id of fresh) { const text = sparkText(id); if (text) lines.push(text); }
    }
    rememberSparks(ids);
    return lines.join('\n');
}

/**
 * Publish the turn's living world block: the conduct licence when the Stage 1 draw picked one, else the Light Mode spark
 * roll (zero calls), or nothing when the mode is off or the pools are empty.
 */
function publishLivingWorld(mode, licence, pre = preTurnState()) {
    if (mode === 'off') { publishSparks(''); return; }
    if (licence) { publishSparks(licence); return; }
    const state = pre;
    const roll = rollLightSparks({ tension: state.tension, temperament: state.temperament, volatility: state.volatility,
        holdingBack: state.holdingBack, recentIds: recentSparkIds });
    if (!roll.text) { publishSparks(''); return; }
    const pools = livingWorldPools();
    const rawItems = (roll.ids || []).map(id => {
        if (pools) for (const p of pools.values()) { const hit = p.items.find(it => it.id === id); if (hit) return hit; }
        return { id, tags: [] };
    });
    const gated = pacingGate({ n: (ctx().chat || []).length, sparks: rawItems });
    const allowedIds = new Set(gated.sparks.map(s => s.id));
    const lines = roll.text.split('\n').filter((_, i) => !roll.ids?.[i] || allowedIds.has(roll.ids[i]));
    if (!lines.length) { publishSparks(''); return; }
    rememberSparks(gated.sparks.map(s => s.id));
    const cue = dialogueStateCue(state.cue);
    publishSparks([SPARK_RULE, ...lines.map(line => `- ${line}`), cue].filter(Boolean).join('\n'));
}

/**
 * Judge and roll one turn. input as judgeUser takes; queued is the die button's named roll, which replaces what detection
 * sets for that actor. judgeDef is the judgment definition: DICE_TURN, or DICE_CONTINGENCY for the merged pre-turn call.
 * Returns { rolls, receipt }, plus candidates when the definition answered with contingency bundles.
 * deps reach decide.js (tests pass routes of their own).
 */
export async function judgeTurn(input, { queued = null, deps, random, judgeFn = judge, judgeDef = DICE_TURN } = {}) {
    const started = Date.now();
    const result = await judgeFn(judgeDef, input, deps);
    let attempts = (result?.value?.attempts || []).map(a => ({ ...a, actor: actorOf(a.actor) }));
    if (queued) {
        const actor = actorOf(queued.actor);
        // The named roll replaces what detection set for this actor's attempt; a part it leaves open comes from detection.
        const detected = attempts.find(a => a.actor === actor);
        attempts = attempts.filter(a => a.actor !== actor);
        attempts.unshift({ actor, attempt: queued.attempt || detected?.attempt || clip(input.message, 120) || 'act',
            stat: queued.stat || detected?.stat || statNames()[0], difficulty: queued.step || 'Fair', stance: queued.stance || 'neutral', dc: queued.dc, source: 'die button' });
    }
    const route = result?.skipped ? 'code' : result?.route || 'code';
    const rolls = attempts.map(a => {
        if (a.actor !== 'user' && a.actor !== 'char') ensurePlainSheet(a.actor, a.actor, 'play');
        return rollAttempt({ actor: a.actor, attempt: a.attempt, stat: a.stat, step: a.difficulty, stance: a.stance, dc: a.dc,
            source: a.source || 'detected', route: a.source === 'die button' ? 'die button' : route, model: result?.model || '' }, { random });
    });
    const receipt = {
        label: JUDGE_LABEL, words: JUDGE_CALL_WORDS, at: started, ms: result?.ms ?? Date.now() - started,
        skipped: !!result?.skipped, reason: result?.reason || '', route, model: result?.model || '',
        tried: (result?.attempts || []).map(a => ({ route: a.route, outcome: a.outcome, ...(a.ms != null ? { ms: a.ms } : {}), ...(a.reason ? { reason: String(a.reason).slice(0, 120) } : {}) })),
        found: attempts.length, ...(queued ? { queued: true } : {}),
    };
    return { rolls, receipt, ...(Array.isArray(result?.value?.candidates) ? { candidates: result.value.candidates } : {}) };
}

// ---------------------------------------------------------------- wiring to SillyTavern

let wired = false;
let turn = null;
// The routes the judgment call uses before a reply: decide.js's own, unless a test hands in fakes.
let judgeDeps;
export const setJudgeDeps = deps => { judgeDeps = deps || undefined; };

/** The NPC names the judge is told about: who the scene says is present, apart from the persona and the character. */
async function sceneInput(type) {
    const chat = ctx().chat || [];
    // SillyTavern adds her new message to the chat after this event, so it is still in the message box; with the box
    // empty, her message is the chat's last one when it ends the chat, and none when a reply ends it.
    let typed = '';
    try { typed = String(readComposer()?.text || '').trim(); } catch { /* no message box on this host */ }
    const message = typed || (chat.at(-1)?.is_user ? String(chat.at(-1).mes || '') : '');
    const lastReply = String(lastOf(chat, m => m && !m.is_user && !m.is_system)?.mes || '');
    let scene = '', npcNames = [];
    try {
        const { readScene } = await import('./world.js');
        const read = readScene(type);
        scene = [read.location, read.present].filter(Boolean).join('; ');
        const skip = new Set([names().user, names().char].map(n => String(n).toLowerCase()));
        npcNames = String(read.present || '').split(/\s*[,;]\s*/).map(n => n.trim()).filter(n => n && !skip.has(n.toLowerCase())).slice(0, 8);
    } catch { /* no scene on this host */ }
    return { message, lastReply, scene, npcNames };
}

/** A swipe judges the user message the swiped reply answered, with the reply before it as the last reply. */
function swipeInput(input, chat) {
    let u = chat.length - 2;
    while (u >= 0 && !chat[u]?.is_user) u--;
    if (u < 0) return input;
    let lastReply = '';
    for (let i = u - 1; i >= 0; i--) if (chat[i] && !chat[i].is_user && !chat[i].is_system) { lastReply = String(chat[i].mes || ''); break; }
    return { ...input, message: String(chat[u].mes || ''), lastReply };
}

/** Before the reply request is built: judge, roll and put the verdict in, and run the living world pre-turn step. Awaited by SillyTavern. */
export async function beforeReply(type, opts, dryRun) {
    if (dryRun) return;
    const quiet = type === 'quiet' || !!opts?.quiet_prompt || type === 'impersonate';
    if (quiet || !isChatOpen()) { turn = null; publishVerdict(''); publishSparks(''); publishAutoEvent(''); return; }
    const chat = ctx().chat || [];
    const chatId = String(ctx().getCurrentChatId?.() || '');
    const dice = diceOn();
    try {
        {
            // A new reply, a swipe and a continue all judge and roll afresh (her answers of 30 November, B73: rolls are
            // not stored, and a continue always rolls again). A swipe and a continue judge the message the reply answered.
            let input = await sceneInput(type);
            if (type === 'swipe' || type === 'continue') input = swipeInput(input, chat);
            const queued = queuedRoll();
            // W3-2A: the living world step runs first, in JS; its only model call rides the merged dice call below, or is
            // the one small standalone call of explicit Full Mode. A bank that cannot load, or any other failure here,
            // degrades to no living world block and never touches the dice flow below.
            const lwState = chatState()?.livingWorld !== undefined ? chatState() : (ctx().chatMetadata || {});
            const mode = livingWorldMode(lwState, { diceOn: dice });
            const pre = preTurnState(type);
            if (pre.text) input.stateText = pre.text;
            let licence = '';
            if (mode !== 'off') {
                try {
                    await ensureLivingWorld();
                    if (mode === 'full-merged' && dice) input.lwSparks = candidateSparks(pre);
                    else if (mode === 'full-manual') {
                        const contingency = await judge(CONTINGENCY, { ...input, lwSparks: candidateSparks(pre), stateText: pre.text }, judgeDeps);
                        licence = drawConductLicence(contingency?.value?.candidates);
                    }
                } catch (error) { console.warn(LOG, 'living world sparks', error); }
            }
            // Automatic story events run in every chat from the built-in banks: one event, fitted to the scene by the
            // event wording, with no set to make. It is cleared during a calm window or a quiet request.
            if (autoEventsOn()) {
                try { publishAutoEvent(rollAutoEvent({ type })); }
                catch (error) { console.warn(LOG, 'automatic story events', error); publishAutoEvent(''); }
            } else publishAutoEvent('');
            if (!dice) { turn = null; publishVerdict(''); publishLivingWorld(mode, licence, pre); return; }
            const { rolls, receipt, candidates } = await judgeTurn(input, { queued, deps: judgeDeps, judgeDef: mode === 'full-merged' ? DICE_CONTINGENCY : DICE_TURN });
            if (queued) clearQueuedRoll();
            if (mode === 'full-merged') licence = drawConductLicence(candidates);
            turn = { type, chatId, rolls, receipt: mode === 'off' ? receipt : { ...receipt, livingWorld: mode } };
            publishLivingWorld(mode, licence, pre);
            for (const roll of rolls) if (roll.actor !== 'user' && roll.actor !== 'char') inferNpcSheet(roll.actor, { storyText: [input.lastReply, input.message].join('\n') }).catch(error => console.warn(LOG, 'NPC stat sheet', error));
        }
        publishVerdict(verdictText(turn.rolls));
    } catch (error) {
        console.warn(LOG, 'dice judgment', error);
        turn = null;
        publishVerdict('');
        publishSparks('');
    }
}

/** The reply arrived: keep its rolls in memory for its showing swipe (B73: nothing is saved). */
export function afterReply(id) {
    const message = ctx().chat?.[Number(id)];
    if (!turn || !message || message.is_user) return;
    if (turn.chatId !== String(ctx().getCurrentChatId?.() || '')) return;
    storeRolls(message, turn.rolls, turn.receipt);
}

/** The rolls waiting for the reply now being written (tests and the status slot read it). */
export const pendingTurn = () => turn;

/** Wire the dice to the host once. Called from the extension's entry file. */
export async function startDice() {
    if (wired) return;
    wired = true;
    try {
        const v10 = await import('./v10.js');
        setDiceFeatureReader(() => !v10.enabledV10() || v10.effectiveModules().dice !== false);
    } catch (error) { console.warn(LOG, 'dice feature switch', error); }
    // MB14: stat sheets become Stat sheet records in the memory log.
    try { await (await import('./memory/stat-sheet-store.js')).installSheetStore(); } catch (error) { console.warn(LOG, 'stat sheet records', error); }
    on('GENERATION_AFTER_COMMANDS', beforeReply);
    on('MESSAGE_RECEIVED', afterReply);
    for (const name of ['GENERATION_ENDED', 'GENERATION_STOPPED']) on(name, () => { publishVerdict(''); publishSparks(''); });
    const sheetsAtStart = () => {
        publishVerdict('');
        publishSparks('');
        turn = null;
        forgetRolls();
        // B73: rolls are not stored; a chat that still carries rolls from an older version drops them as it loads.
        try { if (dropSavedRolls(ctx().chat || [])) ctx().saveChat?.()?.catch?.(() => {}); } catch (error) { console.warn(LOG, 'saved rolls', error); }
        if (isChatOpen() && diceOn()) inferChatSheets().catch(error => console.warn(LOG, 'stat sheets', error));
    };
    on('CHAT_CHANGED', sheetsAtStart);
    on('CHAT_CREATED', sheetsAtStart);
}
