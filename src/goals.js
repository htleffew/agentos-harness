import { promptText } from './prompts.js';
// Character Goals. One goal for {{char}} per chat, with repeatable actions and one-time steps.
// The goal and its lists are kept in the chat. What has been sent and what is done is read from the records on the
// replies, so it follows swipes, deletes and branches like everything else.
import { ctx, KEY, isReply } from './st.js';
import { chatState, saveChatState, settings, saveSettings } from './store.js';
import { rollInt } from './books.js';
import { newId } from './events.js';

export const GOAL_WORLD = 'Roleplay Instructions character goal';
export const isGoal = e => e?.world === GOAL_WORLD;

const clean = t => String(t ?? '').replace(/\s+/g, ' ').trim().replace(/[.]+$/, '');
const num = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };

export function blankGoal() {
    return { on: false, goal: '', goalDoneManual: false, actions: [], steps: [], subgoals: [], turnsWaiting: 0, maxWait: 8, goalLine: true, chance: 35, waitMin: 6, waitMax: 10, autoDone: true, whenDone: 'stop', big: false };
}

/** The tiered subgoal statuses (W3-1D): a subgoal waits pending, works active, or reads done. */
export const SUBGOAL_STATUSES = Object.freeze(['pending', 'active', 'done']);
/** How a subgoal earns its turn: next reply, the pressure roll, or a soft background offer. */
export const SUBGOAL_URGENCIES = Object.freeze(['now', 'pressure', 'background']);

/** Read one subgoal through its picker ranges, in place. */
function tidySubgoal(t) {
    t.status = SUBGOAL_STATUSES.includes(t.status) ? t.status : 'pending';
    t.urgency = SUBGOAL_URGENCIES.includes(t.urgency) ? t.urgency : 'pressure';
    t.endsWhen = String(t.endsWhen || '').slice(0, 200);
    t.priority = num(t.priority, 0, 99, 0);
    t.turnsWaiting = num(t.turnsWaiting, 0, 999, 0);
    t.maxWait = Math.max(1, num(t.maxWait, 1, 200, 8));
}

/** This chat's goal. Returns null when no chat is open. */
export function goals() {
    const cs = chatState();
    if (!cs) return null;
    if (!cs.goals || typeof cs.goals !== 'object') cs.goals = blankGoal();
    const g = cs.goals;
    const d = blankGoal();
    for (const k of Object.keys(d)) if (g[k] === undefined) g[k] = d[k];
    for (const list of ['actions', 'steps', 'subgoals']) {
        if (!Array.isArray(g[list])) g[list] = [];
        // Tidy each task in place. A copy here left the task objects the open page holds out of the list, so Remove,
        // Edit and the tick changed a stale copy and nothing happened.
        g[list] = g[list].filter(t => t && String(t.text || '').trim());
        for (const t of g[list]) { t.id = String(t.id || newId()); t.text = String(t.text); t.on = t.on !== false; if (list === 'subgoals') tidySubgoal(t); }
    }
    g.chance = num(g.chance, 0, 100, 35);
    g.waitMin = num(g.waitMin, 0, 200, 6);
    g.waitMax = Math.max(g.waitMin, num(g.waitMax, 0, 200, 10));
    g.turnsWaiting = num(g.turnsWaiting, 0, 999, 0);
    g.maxWait = Math.max(1, num(g.maxWait, 1, 200, 8));
    return g;
}

export function saveGoals() { saveChatState(); }

/** The World Info entry that carries the goal order. It is made on the fly for each scan and is in no lorebook. */
export function goalEntry() {
    return {
        uid: 0, world: GOAL_WORLD, comment: 'Character goal', content: 'character goal', key: [], keysecondary: [],
        constant: true, vectorized: false, selective: true, selectiveLogic: 0, addMemo: true, order: 100, position: 4, depth: 1, role: 0,
        disable: false, ignoreBudget: true, excludeRecursion: true, preventRecursion: true, delayUntilRecursion: 0,
        probability: 100, useProbability: false, group: '', groupOverride: false, groupWeight: 100,
        scanDepth: null, caseSensitive: null, matchWholeWords: null, useGroupScoring: null, automationId: '',
        sticky: null, cooldown: null, delay: null, triggers: [], outletName: '', displayIndex: 0,
        characterFilter: { isExclude: false, names: [], tags: [] }, extensions: { ri: { type: 'goal' } },
    };
}

/**
 * What the chat's records say about the goal, up to the reply that is about to be written.
 * done: step id -> { quote, id of the reply }. lastSent: task id -> { reply number, wait }.
 * pending: the one-time step sent with the newest reply that has not happened yet, or null.
 */
export function goalProgress(type = 'normal') {
    const chat = ctx().chat || [];
    let end = chat.length;
    if (type === 'swipe' || type === 'continue') end -= 1;
    let replies = 0;
    const done = new Map();
    const lastSent = new Map();
    let pending = null;
    for (let i = 0; i < end; i++) {
        const m = chat[i];
        if (!isReply(m)) continue;
        if (i === 0) continue;
        replies++;
        pending = null;
        for (const it of m.extra?.[KEY]?.items || []) {
            const task = it.goalTask;
            if (!task) continue;
            lastSent.set(task.id, { reply: replies, wait: Number(task.wait) || 0 });
            if (task.type !== 'step') continue;
            if (it.status === 'done') done.set(task.id, { quote: it.quote || '', mesId: i });
            else if (!it.noCheck) pending = { id: task.id, misses: it.misses || 0 };
        }
    }
    return { next: replies + 1, done, lastSent, pending };
}

export const stepDone = (step, p) => !!step.doneManual || p.done.has(step.id);

export function goalDone(g, p) {
    return !!g.goalDoneManual || (g.autoDone && g.steps.length > 0 && g.steps.every(s => stepDone(s, p)));
}

/**
 * The goal order for the reply that is about to be written, or null when nothing is to be sent.
 * Returns { version, misses, task, checkText, noCheck }.
 */
export function buildGoalOrder(g, p, opts = {}) {
    const goal = clean(g?.goal);
    if (!g?.on || !goal || goalDone(g, p)) return null;
    const checking = settings().check.mode !== 'off';
    let task = null;
    let misses = 0;

    // A one-time step that was sent and has not happened yet is sent again until it happens.
    const waiting = checking && p.pending ? g.steps.find(s => s.id === p.pending.id && s.on && !stepDone(s, p)) : null;
    if (waiting) {
        task = { type: 'step', id: waiting.id, text: clean(waiting.text) };
        misses = Math.min(2, p.pending.misses + 1);
    } else if (!opts.noNewTask) {
        const activeSub = (g.subgoals || []).find(s => s.on && s.status === 'active' && clean(s.text));
        // Now sends the subgoal next reply, Pressure keeps the rising roll, Background stays a soft offer.
        const urgency = activeSub?.urgency || 'pressure';
        const roll = activeSub
            ? urgency === 'now' ? { hit: true, binding: true }
                : urgency === 'background' ? { hit: false, binding: false }
                    : pressureRoll({ baseChance: g.chance, turnsWaiting: activeSub.turnsWaiting || 0, maxWait: activeSub.maxWait || g.maxWait || 8 })
            : { hit: rollInt(100) < g.chance, binding: false };
        if (roll.hit) {
            if (activeSub) {
                task = { type: 'step', id: activeSub.id, text: clean(activeSub.text) };
                activeSub.turnsWaiting = 0;
            } else {
                const steps = g.steps.filter(s => s.on && !stepDone(s, p)).map(s => ({ type: 'step', id: s.id, text: clean(s.text) }));
                const actions = g.actions.filter(a => a.on).filter(a => { const l = p.lastSent.get(a.id); return !l || p.next - l.reply > l.wait; })
                    .map(a => ({ type: 'action', id: a.id, text: clean(a.text), wait: g.waitMin + rollInt(g.waitMax - g.waitMin + 1) }));
                const pool = [...steps, ...actions];
                if (pool.length) task = pool[rollInt(pool.length)];
            }
        } else if (activeSub && urgency === 'pressure') {
            activeSub.turnsWaiting = (activeSub.turnsWaiting || 0) + 1;
        }
    }
    if (!task && !g.goalLine) return null;

    const goalText = `{{char}}'s goal: ${goal}`;
    if (!task) return { version: `${promptText('goalOngoing')} ${goalText}.`, misses: 0, task: null, checkText: null, noCheck: true };
    const order = promptText('goalOrder', { task: task.text });
    return {
        version: g.goalLine ? `${order} This serves ${goalText}.` : order,
        misses, task, checkText: `{{char}} must ${task.text}.`,
        noCheck: !(task.type === 'step' && checking),
    };
}

/** Mark a one-time step done by hand, or undo that (also undoes a "done" found by the check). */
export function setStepDone(stepId, isDone) {
    const g = goals();
    const step = g?.steps.find(s => s.id === stepId);
    if (!step) return;
    step.doneManual = !!isDone;
    if (!isDone) {
        for (const m of ctx().chat || []) {
            for (const it of m.extra?.[KEY]?.items || []) if (it.goalTask?.id === stepId && it.status === 'done') { it.status = 'sent'; it.quote = ''; it.noCheck = true; }
        }
        try { ctx().saveChat?.(); } catch { /* saved with the next change */ }
    }
    saveGoals();
}

// ---------- the pressure curve (W3-1D, design section 9): a waiting goal or subgoal earns its turn ----------

/**
 * The rising-pressure roll for an unlocked subgoal or a queued beat, in pure JS so 0-call Light Mode and Full Mode read
 * the same answer: below maxWait the chance scales with turnsWaiting / maxWait, a miss sends nothing, and a hit or the
 * maxWait deadline binds ("must happen in this reply").
 */
export function pressureRoll({ baseChance = 35, turnsWaiting = 0, maxWait = 8, rng = Math.random } = {}) {
    const wait = num(turnsWaiting, 0, 9999, 0);
    const limit = Math.max(1, num(maxWait, 1, 9999, 8));
    const chance = num(baseChance, 0, 100, 35);
    if (wait >= limit) return { hit: true, binding: true, chance: 100 };
    const odds = Math.max(0, Math.min(100, chance * (1 + wait / limit)));
    const roll = (typeof rng === 'function' ? rng : Math.random)() * 100;
    return { hit: roll < odds, binding: roll < odds, chance: Math.round(odds) };
}

/**
 * Capture confirmed subgoals finished (the Capture piggyback in W3-2A): mark each named id done, then unlock the next
 * sequential subgoal when nothing is active (lower priority number first). Returns the ids it unlocked, so the caller
 * saves the state with the chat.
 */
export function advanceGoalFromCapture(goalsState, completedIds = []) {
    const subs = Array.isArray(goalsState?.subgoals) ? goalsState.subgoals : [];
    const unlocked = [];
    for (const id of Array.isArray(completedIds) ? completedIds : []) {
        const s = subs.find(x => x?.id === id);
        if (s && s.status !== 'done') { s.status = 'done'; s.turnsWaiting = 0; }
    }
    if (!subs.some(s => s?.status === 'active')) {
        const next = subs.filter(s => s?.status === 'pending').sort((a, b) => num(a?.priority, 0, 99, 0) - num(b?.priority, 0, 99, 0))[0];
        if (next) { next.status = 'active'; unlocked.push(next.id); }
    }
    return unlocked;
}

// ---------- the list of saved goals (kept in the extension's settings, shared by all chats) ----------

export function library() {
    const st = settings();
    if (!Array.isArray(st.goalLibrary)) st.goalLibrary = [];
    return st.goalLibrary;
}

export function saveToLibrary(name) {
    const g = goals();
    if (!g) return;
    const lib = library();
    const copy = { name, goal: g.goal, actions: g.actions.map(a => ({ text: a.text })), steps: g.steps.map(s => ({ text: s.text })),
        subgoals: g.subgoals.map(s => ({ text: s.text, priority: s.priority, urgency: s.urgency, endsWhen: s.endsWhen })) };
    const i = lib.findIndex(x => x.name === name);
    if (i >= 0) lib[i] = copy; else lib.push(copy);
    saveSettings();
}

/** Start a saved goal in this chat. Its steps start as not done. */
export function loadFromLibrary(name) {
    const g = goals();
    const saved = library().find(x => x.name === name);
    if (!g || !saved) return false;
    g.goal = saved.goal;
    g.goalDoneManual = false;
    g.actions = (saved.actions || []).map(a => ({ id: newId(), text: a.text, on: true }));
    g.steps = (saved.steps || []).map(s => ({ id: newId(), text: s.text, on: true }));
    g.subgoals = (saved.subgoals || []).map((s, i) => ({ id: newId(), text: s.text, on: true, status: i === 0 ? 'active' : 'pending', priority: num(s.priority, 0, 99, 0), urgency: s.urgency, endsWhen: s.endsWhen, turnsWaiting: 0, maxWait: 8 }));
    g.loaded = name;
    saveGoals();
    return true;
}

/** When the goal is done and "start the next goal from my list" is chosen: load the one after the current one. */
export function advanceIfDone() {
    const g = goals();
    if (!g || !g.on || g.whenDone !== 'next') return false;
    if (!goalDone(g, goalProgress('normal'))) return false;
    const lib = library();
    const i = lib.findIndex(x => x.name === g.loaded);
    const next = lib[i + 1];
    return next ? loadFromLibrary(next.name) : false;
}
