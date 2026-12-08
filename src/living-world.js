// Living World (W3-1C). A curated, deduplicated seed of the upstream GPT-6 Living World RP Controller (V7.132)
// banks, kept in memory like the option banks (src/banks.js) and rolled in JS with zero extra model calls in
// Light Mode. The six pools in src/banks/living-world/*.json carry an optional affinity tag each, so a roll can
// lean toward a character's live state while one slot stays a pure wildcard from a different pool. Nothing here
// writes for {{user}}: every entry is non-binding inspiration about the people around the protagonist, and the
// raw upstream prompt never reaches chat context.
import { findOwnedBook, loadBook, createBook, saveBook } from './st.js';
import { CORE_CONTROLLER_CARD } from './preset-bank-ri.js';

/** The distilled Tier 3 principles card, defined in src/preset-bank-ri.js and re-exported here for its consumers. */
export { CORE_CONTROLLER_CARD };

export const LIVING_WORLD_BOOK = 'RI Living World';

// The six V7.132 pools hold the full reference corpus, about 3,300 entries, so long sessions see few repeats
const POOLS = ['mind', 'conduct', 'world', 'modulation', 'psychology', 'context'];
/** The universal WBU behaviour cues appended to every Light Mode roll (design 12.2). */
export const CUES = {
    impulse: 'Impulse before action: the flaw-driven urge surfaces first, and reason only decides afterwards whether it wins.',
    empathy: 'Empathy costs energy: someone hurt, exhausted or strained turns blunt and self-protective before they turn kind.',
    pressure: 'Pressure doubles down: stress pushes a trait further out of balance instead of back toward it.',
    superiority: 'Anti-superiority: they do not refine anyone else\'s sound ideas or chase the cleverest line.',
    subtext: 'Subtext: silence, subject changes and deflections carry what a character will not say; insecurity misreads the moment, and hard questions get evaded rather than answered.',
    revelation: 'Revelation: backstory arrives in small pieces across scenes rather than as one explanatory dump.',
    nomenclature: 'Nomenclature: new people, places and groups get names rooted in the setting\'s own culture and language, not generic fantasy labels.',
    autonomy: 'Autonomy: every NPC pursues an independent goal that may conflict with {{user}}, and they can push back, correct or confront.',
    dialogue: 'Dialogue: each line is baseline voice plus regional texture plus current state; use em-dashes for interruptions.',
};
/** One runtime cue per dominant dialogue state (design 12.2), checked in this order. */
const STATE_CUES = [
    ['anger', 'Anger: lines come out clipped and sharp, and blame surfaces before patience does.'],
    ['fear', 'Fear: speech shrinks into careful, hedged fragments that look for the exit.'],
    ['drunk', 'Drunk: words loosen, drift and repeat, and volume creeps up.'],
    ['exhausted', 'Exhausted: speech drops to short, plain lines that lose the thread mid-sentence.'],
    ['lying', 'Lying: answers over-explain, dodge the question, or steer it somewhere else.'],
    ['seduction', 'Seduction: speech slows and lowers, and every compliment lands with weight.'],
    ['authority', 'Authority: speech gives directions instead of requests, and interruptions are cut off rather than answered.'],
];

async function fetchJson(file) {
    const response = await fetch(new URL(`./banks/living-world/${file}`, import.meta.url));
    if (!response.ok) throw new Error(`The living world bank file ${file} could not be read.`);
    return response.json();
}

let pools = null;   // Map(id -> { id, name, items: [{ id, text, tags, pool }] })

const normalItem = (it, poolId) => ({
    id: String(it.id ?? ''),
    text: String(it.text ?? '').trim(),
    tags: (Array.isArray(it.tags) ? it.tags : String(it.tags || '').split(/[,;]/)).map(t => String(t).trim().toLowerCase()).filter(Boolean),
    pool: poolId,
});

/** Read the shipped living-world pools once. read(file) returns parsed JSON; tests pass a reader over the files on disk. */
export async function loadLivingWorld(read = fetchJson) {
    const list = await Promise.all(POOLS.map(async id => [id, await read(`${id}.json`)]));
    pools = new Map(list.map(([id, data]) => [id, {
        id,
        name: String(data.name || id),
        items: (Array.isArray(data.items) ? data.items : []).map(it => normalItem(it, id)).filter(it => it.id && it.text),
    }]));
    return pools;
}

/** Set the living-world pools directly (tests). */
export function setLivingWorldPools(data) {
    pools = data ? new Map(Object.entries(data).map(([id, pool]) => [id, {
        id,
        name: String(pool.name || id),
        items: (Array.isArray(pool.items) ? pool.items : []).map(it => normalItem(it, id)).filter(it => it.id && it.text),
    }])) : null;
    return pools;
}

/** The pools in memory, or null before the first load. */
export const livingWorldPools = () => pools;

/** Load once when the first roll needs it; the extension also calls this at startup. Safe to call often. */
export async function ensureLivingWorld() {
    if (pools) return pools;
    return loadLivingWorld();
}

// ---------- the mode ----------

/**
 * The living world mode of a chat: 'off', 'light' (0 extra calls, JS-rolled sparks), 'full-merged' (Contingency
 * Judge rides the Dice Judge call) or 'full-manual' (an explicit Full Mode with dice off). chatMeta is the per-chat
 * state object; an explicit 'full-manual' or 'off' setting wins, everything else follows the dice toggle.
 */
export function livingWorldMode(chatMeta, { diceOn = false, enabled = true } = {}) {
    if (enabled === false) return 'off';
    const set = String(chatMeta?.livingWorld ?? '').trim();
    if (set === 'off') return 'off';
    if (set === 'full-manual') return 'full-manual';
    return diceOn ? 'full-merged' : 'light';
}

// ---------- Light Mode sparks ----------

const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

/** How much strain the draw should lean into: 0 calm, 1 rising, 2 high or breaking. */
function strainLevel({ tension, holdingBack } = {}) {
    const t = Number(tension) || 0;
    const strain = String(typeof holdingBack === 'string' ? holdingBack : holdingBack?.strain ?? holdingBack?.level ?? '').toLowerCase();
    if (strain === 'high' || strain === 'breaking' || t >= 8) return 2;
    if (strain === 'rising' || t >= 5) return 1;
    return 0;
}

/** The draw weight of one entry given the character's live state. */
function weightOf(it, state) {
    let w = 1;
    const has = tag => it.tags.includes(tag);
    if (has('high-strain')) w *= state.strain === 2 ? 3 : state.strain === 1 ? 2 : 0.6;
    if (has('volatile')) w *= state.temp >= 1.2 || state.vol >= 7 ? 3 : state.temp <= 0.75 && state.vol <= 3 ? 0.5 : 1;
    if (has('guarded')) w *= state.strain >= 1 || state.temp <= 0.8 ? 2 : 1;
    if (has('silent')) w *= state.strain === 2 || state.temp <= 0.7 ? 2 : 1;
    if (has('social')) w *= state.vol >= 6 ? 2 : 1;
    return w;
}

/** One weighted random pick; weights are frozen before the draw so a roll cannot be steered after the fact. */
function draw(list, weight, rng) {
    const weights = list.map(weight);
    const total = weights.reduce((a, b) => a + b, 0);
    if (!(total > 0)) return list[Math.floor(rng() * list.length)] || null;
    let u = rng() * total;
    for (let i = 0; i < list.length; i++) { u -= weights[i]; if (u < 0) return list[i]; }
    return list[list.length - 1];
}

/** The one universal cue this roll carries, chosen by the same live state. */
function pickCue(state, rng) {
    const options = state.strain === 2 ? ['pressure', 'empathy', 'subtext', 'autonomy']
        : state.strain === 1 ? ['pressure', 'empathy', 'impulse', 'subtext', 'revelation']
        : state.temp >= 1.2 || state.vol >= 7 ? ['pressure', 'impulse', 'autonomy', 'dialogue']
        : state.temp <= 0.75 ? ['empathy', 'impulse', 'subtext']
        : ['impulse', 'superiority', 'nomenclature', 'dialogue', 'revelation'];
    return CUES[options[Math.floor(rng() * options.length)]] || CUES.impulse;
}

const estimateTokens = text => Math.ceil(String(text).length / 4);

// A few upstream lines use the controller's own vocabulary. The bank keeps them; the spark wording reads as story.
const SPARK_WORDS = [
    [/\bAn NPC's\b/gi, "A person's"], [/\bthe NPC's\b/gi, "the person's"], [/\bNPC's\b/gi, "person's"],
    [/\bNPCs\b/gi, 'people'], [/\bNPC\b/gi, 'person'],
    [/\bprotagonists\b/gi, "the player's character"], [/\bprotagonist\b/gi, "the player's character"],
    [/\bnoncanonical\b/gi, 'unexpected'], [/\bcandidates\b/gi, 'possibilities'], [/\bcandidate\b/gi, 'possibility'],
    [/\bdiagnostics\b/gi, 'reads'], [/\bdiagnostic\b/gi, 'read'],
    [/\bStage 1\b/g, 'the first pass'], [/\bStage 2\b/g, 'the second pass'],
];
export function cleanSpark(text) {
    let out = String(text ?? '');
    for (const [pattern, word] of SPARK_WORDS) out = out.replace(pattern, word);
    return out;
}

/**
 * Light Mode roll: a biased 1-to-2 spark draw across the living-world pools plus one universal behaviour cue.
 * state: { temperament (0.5 guarded to 1.5 volatile), volatility (0 to 10), tension (0 to 10), holdingBack
 * ('low' | 'rising' | 'high' | 'breaking'), recentIds (ids burnt on earlier turns), rng }. Returns
 * { text, ids, tokensEstimate } with tokensEstimate <= 120, or an empty result when no pool is loaded.
 */
export function rollLightSparks({ temperament = 1, volatility = 0, tension = 0, holdingBack = null, recentIds = [], rng = Math.random } = {}) {
    if (!pools) return { text: '', ids: [], tokensEstimate: 0 };
    const state = {
        temp: clamp(Number(temperament) || 1, 0.5, 1.5),
        vol: clamp(Number(volatility) || 0, 0, 10),
        strain: strainLevel({ tension, holdingBack }),
    };
    const all = [...pools.values()].flatMap(pool => pool.items);
    const recent = new Set((Array.isArray(recentIds) ? recentIds : []).map(String));
    let candidates = all.filter(it => !recent.has(it.id));
    if (!candidates.length) candidates = all;
    if (!candidates.length) return { text: '', ids: [], tokensEstimate: 0 };
    const first = draw(candidates, it => weightOf(it, state), rng);
    const picked = [first];
    // The wildcard slot comes from a different pool, with off-agenda and silent entries favoured, so the roll
    // never collapses into one predictable region of the banks.
    const wildPool = candidates.filter(it => it.pool !== first.pool);
    const wildList = (wildPool.length ? wildPool : candidates.filter(it => it.id !== first.id))
        .filter(it => !picked.some(p => p.id === it.id));
    if (wildList.length) picked.push(draw(wildList, it => weightOf(it, state) * (it.tags.includes('off-agenda') || it.tags.includes('silent') ? 2 : 1), rng));
    // The token cap comes first: a pair that would not fit drops back to one spark.
    const cue = pickCue(state, rng);
    const textOf = list => [...list.map(it => cleanSpark(it.text)), cue].join('\n');
    let chosen = picked;
    if (estimateTokens(textOf(chosen)) > 120) chosen = [first];
    const text = textOf(chosen);
    return { text, ids: chosen.map(it => it.id), tokensEstimate: estimateTokens(text) };
}

// ---------- the dialogue state cue ----------

/**
 * The single runtime cue matching the dominant active state, or '' when none is live. state holds one number or
 * boolean per state key (anger, fear, drunk, exhausted, lying, seduction, authority); ties keep the earlier state.
 */
export function dialogueStateCue(state = {}) {
    let best = '';
    let bestVal = 0;
    for (const [key] of STATE_CUES) {
        const v = Number(state?.[key]) || 0;
        if (v > bestVal) { bestVal = v; best = key; }
    }
    return best ? STATE_CUES.find(([key]) => key === best)[1] : '';
}

// ---------- the World Info book ----------

/** One pool's World Info entry: disabled, so the book sends nothing by itself (the same rule as the option banks). */
function poolEntry(uid, pool) {
    return {
        uid, displayIndex: uid, key: [], keysecondary: [], comment: `Living World: ${pool.name}`,
        content: pool.items.map(it => it.text).join('\n'),
        constant: false, selective: false, disable: true, order: 100, position: 0, depth: 4, probability: 100, useProbability: true,
        excludeRecursion: true, preventRecursion: true,
        extensions: { ri: { v: 1, type: 'living-world', pool: pool.id, name: pool.name, items: pool.items.map(({ id, text, tags }) => ({ id, text, tags })) } },
    };
}

/** The core controller principles as the first entry, disabled like the rest: opt-in reading, never a dump. */
function coreEntry(uid) {
    return {
        uid, displayIndex: uid, key: [], keysecondary: [], comment: `Living World: ${CORE_CONTROLLER_CARD.name}`,
        content: CORE_CONTROLLER_CARD.text,
        constant: false, selective: false, disable: true, order: 100, position: 0, depth: 4, probability: 100, useProbability: true,
        excludeRecursion: true, preventRecursion: true,
        extensions: { ri: { v: 1, type: 'living-world', pool: 'core', name: CORE_CONTROLLER_CARD.name, id: CORE_CONTROLLER_CARD.id, items: [] } },
    };
}

/** A fresh "RI Living World" book: one disabled entry per pool, with the principles card first. */
export function livingWorldBook() {
    const book = { entries: {}, extensions: { ri: { v: 1, type: 'living-world' } } };
    let uid = 0;
    book.entries[uid] = coreEntry(uid); uid++;
    for (const id of POOLS) {
        const pool = pools?.get(id);
        if (pool?.items.length) { book.entries[uid] = poolEntry(uid, pool); uid++; }
    }
    return book;
}

/**
 * Lazily write the disabled "RI Living World" book, only when the user asks to customise it; the in-memory JSON
 * stays the default until then. booksApi defaults to the host helpers; tests pass their own. Returns the book name.
 */
export async function materializeLivingWorldBook(booksApi = {}) {
    const api = {
        findOwnedBook: booksApi.findOwnedBook || findOwnedBook,
        loadBook: booksApi.loadBook || loadBook,
        createBook: booksApi.createBook || createBook,
        saveBook: booksApi.saveBook || saveBook,
    };
    if (!pools) await ensureLivingWorld();
    const name = await api.findOwnedBook('bank', undefined, LIVING_WORLD_BOOK);
    if (name) return name;
    const book = livingWorldBook();
    const entries = Object.keys(book.entries).length;
    if (entries <= 1) throw new Error('The living world pools are not loaded, so the book would be empty.');
    await api.createBook(LIVING_WORLD_BOOK, book, 'bank');
    return LIVING_WORLD_BOOK;
}
