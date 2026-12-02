// IG6: a scene picture on her tap. She taps Picture on a reply; one short call to her desktop's decision model (the shot
// call) returns the framing, the shape, each person's action, place and contact, one camera choice and whether it is an
// adult scene; code picks the extension function and model from who is present, builds the prompt (prompt-builder.js) from
// the scene, the Characters card and the character sheets (IG4), and sends one job to the image desk. The picture stays on
// the desk; the reply keeps its record on the swipe it was drawn for. Nothing draws by itself.
//
// Her rulings this file follows (DECISIONS): pictures only on her tap and only on her desktop, waiting while it is off
// (25, 26 and 27 November); story names stay out of image prompts (27 November); the shot comes from one short call on her
// tap and capture gains no picture field (25 and 28 November, O6); her answers of 30 November: the shot call waits for the
// desktop's decision model with no cloud fallback, a pairing with no workflow draws with the nearest method marked
// untested, and the shot call decides whether a picture is an adult scene; a tap draws straight away and the prompt is
// hers to open and edit (30 November correction); no check judges a picture and no receipt carries a score (30 November);
// point of view, third person or the persona's own eyes (1 December, IG11).
//
// Paths considered (AGENTS.md): code alone has who is present, the place, time, weather, outfits and holding, but no
// framing and no action for a picture; a capture field after every reply would add picture work to every reply, which her
// 25 November ruling rules out; the ordinary reply request is not open at the moment she taps. So the framing comes from
// one extra call per tap (the shot call), listed with her background jobs as "Picture shot" (routing.js JOBS.shot), and
// everything else (the people codes, the function and model, the prompt, the record, the token) is code. Two requests per
// picture: the shot call and the desk job. A desk that is off makes the desk job wait; the shot is kept, so the call is
// not made again. B77: when the tapped reply's own record lacks the place, the time or someone's outfit (an older reply,
// from before capture or between catch-up's part ends), the same shot call reads them from the reply too; no call is added.
//
// Pure: runs in node (tests/t_shot_call.js, tests/t_scene_picture.js). The page is scene-picture-page.js.
import { buildImagePrompt, plainWords, pictureToken, reviseImagePrompt } from './prompt-builder.js';
import { workflowFor } from './template-resolve.js';
import { deskJob, drawOnDesk, followOnDesk } from './desk-client.js';
import { revisionOf, swipeOf } from '../memory/fold.js';

export const PICTURE_KEY = 'ri_picture';
/** The routing job the shot call runs under (routing.js JOBS and RECOMMENDED_CHAINS). */
export const SHOT_JOB = 'shot';
export const RETRY_MS = 60 * 1000;
/** The set every phone picture joins on her rating page (DECISIONS 29 November, every picture to her page). The desk reads it once its rating set exists. */
export const RATING_SET = 'phone-pictures';

export class PictureError extends Error {}

const foldWords = s => String(s ?? '').toLocaleLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * Who is present in a reply that has no scene record (an older reply, from before the extension kept scenes for this
 * chat; her report of 1 December, "Nobody is present in this reply" on older scenes). Read by code from the reply:
 * the card's character when the card wrote it, and each known person (the card, her persona, a person record) whose
 * name or alias the reply uses. Returns the names in that order, each once.
 */
export function presentFromText({ text = '', card = '', persona = '', people = [], fromCard = false } = {}) {
    const words = ` ${foldWords(text)} `;
    const said = n => { const f = foldWords(n); return f.length >= 2 && words.includes(` ${f} `); };
    const out = [];
    const add = name => { const n = String(name || '').trim(); if (n && !out.some(o => foldWords(o) === foldWords(n))) out.push(n); };
    if (fromCard && card) add(card);
    for (const p of [{ name: card }, { name: persona }, ...people]) {
        const name = p?.name || p?.subject || '';
        if ([name, ...(p?.aliases || [])].some(said)) add(name);
    }
    return out;
}

// ---------- the fixed vocabulary of the shot call ----------

// The five shots and four shapes of model-profiles.json (DECISIONS 27 November, fixed framing vocabulary).
export const SHOTS = Object.freeze(['close', 'medium', 'wide', 'full_body', 'pov']);
export const SHAPES = Object.freeze(['portrait', 'square', 'landscape', 'cinema']);
// One camera choice from a fixed list (design 5.2 and O6). The list is Claude's call: eye level plus the high, low, side
// and rear angles her 30 November row asks sheets for, worded as plain camera words every model's practice accepts.
export const CAMERAS = Object.freeze(['eye level', 'slightly from above', 'from above', 'slightly from below', 'from below', 'from the side', 'over the shoulder', 'from behind']);
export const PLACES = Object.freeze(['left', 'middle', 'right']);
export const CONTACTS = Object.freeze(['apart', 'touching']);
export const SHOT_DEFAULTS = Object.freeze({ shot: 'medium', camera: 'eye level', adult: false, action: '', place: 'middle', contact: 'apart' });

// ---------- point of view (IG11) ----------

/** The words the Picture panel's switch shows (IG11 design item 3). */
export const POV_WORDS = Object.freeze({ third: 'Third person', first: 'Your eyes' });

// ---------- one tap, or the prompt first ----------

/**
 * Whether Picture opens the prompt panel before it draws: her "Show the prompt before drawing" setting (off by default;
 * her words of 1 December: "I want it to just be one click"), with this chat's own choice over it when she set one.
 * st: RI's settings; cs: this chat's state (store.js chatState) or null.
 */
export function promptFirstOn(st = {}, cs = null) {
    const chat = cs?.imagePicture?.promptFirst;
    if (chat === true || chat === false) return chat;
    return st?.imagePicture?.promptFirst === true;
}

// ---------- people as codes ----------

const NOUNS = { female: 'woman', male: 'man' };
const escapeRe = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const tidy = s => String(s ?? '').replace(/\s+/g, ' ').replace(/\s+([,.;])/g, '$1').trim();

/** Each person the picture draws as a code and a noun ("P1, woman"); the shot call sees nothing else of them. */
export function peopleCodes(people = []) {
    return people.map((p, i) => ({ code: `P${i + 1}`, noun: String(p.noun || NOUNS[p.sex] || 'person').toLowerCase(), name: p.name, aliases: p.aliases || [] }));
}

/**
 * A text with each present person's name and aliases replaced by their code, then every other story name taken out
 * (plainWords), so no name reaches the decision model.
 */
export function codedText(text, codes = [], otherNames = []) {
    let s = String(text ?? '');
    const forms = codes.flatMap(c => [c.name, ...(c.aliases || [])].filter(Boolean).map(n => ({ n: String(n), code: c.code })))
        .sort((a, b) => b.n.length - a.n.length);
    for (const { n, code } of forms) {
        s = s.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(n)}['’]s(?![\\p{L}\\p{N}])`, 'giu'), `${code}'s`)
            .replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(n)}(?![\\p{L}\\p{N}])`, 'giu'), code);
    }
    const others = otherNames.filter(n => n && !forms.some(f => f.n.toLowerCase() === String(n).toLowerCase()));
    return others.length ? plainWords(s, others) : s.replace(/\s+/g, ' ').trim();
}

// ---------- the shot call ----------

const REPLY_CHARS = 3000;
// The three exchanges before the tapped reply (her answer of 1 December): six messages, each cut to its last 1,200 characters.
export const EARLIER_MESSAGES = 6;
const EARLIER_CHARS = 1200;

// ---------- what the reply's own record lacks (B77) ----------

const filledText = v => { const u = v && typeof v === 'object' && !Array.isArray(v) && Object.hasOwn(v, 'v') ? v.v : v; return typeof u === 'string' ? u.trim() : Array.isArray(u) ? u.join(', ').trim() : ''; };

/**
 * The place and time the tapped reply's own record holds: the scene capture or catch-up saved on it (carried values
 * count, since capture writes a full scene), her edits, its saved scene, or the scene header it was written with
 * (`header`, state.js sceneFromReplyHeader). A value inherited from an earlier reply is not its own.
 */
export function ownScene(record = {}, header = {}) {
    const r = record && typeof record === 'object' ? record : {};
    const first = (...vs) => vs.map(filledText).find(Boolean) || '';
    return {
        place: first(r.sceneSnapshotEdits?.where, r.scene?.where, r.scene?.place, r.tracker?.scene?.place, header?.where, header?.place),
        time: first(r.sceneSnapshotEdits?.time, r.sceneSnapshotEdits?.when, r.scene?.time, r.scene?.when, r.tracker?.scene?.time, header?.time, header?.when),
    };
}

/**
 * What the shot call is asked to read from the reply (B77, her question of 1 December): the place and the time when the
 * reply's own record has none, and outfit and condition for each person (in the coded order) with no outfit on this
 * reply's Characters card. `tracked` is the reply's tracker characters list as stored. A reply with a full record asks
 * for nothing, so its request stays the same.
 */
export function sceneGaps({ own = {}, names = [], tracked = [] } = {}) {
    const items = Array.isArray(tracked) ? tracked : [];
    const outfit = names.map(name => {
        const item = items.find(x => x?.name && fold(x.name) === fold(name));
        const o = unwrap(item?.outfit);
        return !(Array.isArray(o) ? o.length : typeof o === 'string' && o.trim());
    });
    return { place: !own.place, time: !own.time, outfit };
}

const asksAny = ask => !!(ask && (ask.place || ask.time || ask.outfit?.some(Boolean)));

/** A text from the shot call with each person code put back as that person's noun ("P2's coat" as "the man's coat"). */
function uncode(text, codes = []) {
    let s = String(text ?? '');
    for (const c of [...codes].sort((a, b) => b.code.length - a.code.length)) {
        s = s.replace(new RegExp(`\\b${c.code}['’]s\\b`, 'g'), `the ${c.noun}'s`).replace(new RegExp(`\\b${c.code}\\b`, 'g'), `the ${c.noun}`);
    }
    return s.replace(/\b[Pp]\d+\b/g, '').replace(/\s+/g, ' ').trim();
}

// The shot call's answer budget. 400 output tokens hold the answer without the reply's own facts (about 70 tokens for
// one person on the mock, 165 for three). Reading the place and time adds about 25 tokens and each person's outfit and
// condition about 30 (ticket B77 Notes), so the budget grows by 80 and by 80 a person, over twice what was measured, so a
// long reading is never cut off. routing.js outputBudget adds its room for reasoning on top.
export const SHOT_TOKENS = 400;
export function shotTokens(codes = [], ask = null) {
    if (!asksAny(ask)) return SHOT_TOKENS;
    // Every person answers the outfit fields once any one is asked, since the schema has one shape for each person.
    const dressed = (ask.outfit || []).some(Boolean) ? codes.length : 0;
    return SHOT_TOKENS + 80 + 80 * dressed;
}

/** The answer's schema: every field required, so strict providers accept it; readShot() still gives a default for anything missing. */
export function shotSchema(codes = [], ask = null) {
    const dress = !!ask?.outfit?.some(Boolean);
    const person = { type: 'object', additionalProperties: false, required: ['code', 'action', 'expression', 'gaze', 'place', 'contact', ...(dress ? ['outfit', 'condition'] : [])], properties: {
        code: { type: 'string', enum: codes.length ? codes.map(c => c.code) : ['P1'] },
        action: { type: 'string', description: 'What this person is doing, as a few words that follow "is", such as "handing her a mug".' },
        expression: { type: 'string', description: 'The look on the face of this person in this moment, as the expression and what the face does, such as "an angry expression, brows drawn together and jaw clenched" or "laughing hard with his mouth wide open", or an empty string when the face is not shown.' },
        gaze: { type: 'string', description: 'Where this person looks, such as "looking straight into the camera", "looking up into the camera", "looking down at the table" or "looking at the woman beside him", or an empty string when the eyes are not shown.' },
        place: { type: 'string', enum: [...PLACES] },
        contact: { type: 'string', enum: [...CONTACTS] },
        ...(dress ? {
            outfit: { type: 'string', description: ASK_WORDS.outfit },
            condition: { type: 'string', description: ASK_WORDS.condition },
        } : {}),
    } };
    const value = { type: 'object', additionalProperties: false, required: ['shot', 'shape', 'camera', 'action', 'adult', 'people', ...(ask?.place ? ['location'] : []), ...(ask?.time ? ['time'] : [])], properties: {
        shot: { type: 'string', enum: [...SHOTS] },
        shape: { type: 'string', enum: [...SHAPES] },
        camera: { type: 'string', enum: [...CAMERAS] },
        action: { type: 'string', description: 'What the people do together, as a few words that follow "are", such as "talking across the table", or an empty string.' },
        adult: { type: 'boolean' },
        people: { type: 'array', items: person },
        ...(ask?.place ? { location: { type: 'string', description: ASK_WORDS.location } } : {}),
        ...(ask?.time ? { time: { type: 'string', description: ASK_WORDS.time } } : {}),
    } };
    return { name: 'picture_shot', strict: true, value };
}

// What each fact read from the reply holds (B77), in the schema and in the request's closing lines.
const ASK_WORDS = Object.freeze({
    location: 'Where the moment happens, as the messages state it, in a few words such as "a farmhouse kitchen" or "the deck of a ship in harbour", or an empty string when they do not say.',
    time: 'The time of day of the moment, as the messages state it, such as "late evening" or "just after dawn", or an empty string when they do not say.',
    outfit: 'What this person wears in this moment, as the messages state it, with the state of the clothes they state, such as "a rain-soaked wool coat over a linen shirt", or an empty string when they do not say.',
    condition: 'The condition of this person in this moment that the messages state, such as "soaked through", "a bandaged left forearm" or "drunk and unsteady", or an empty string when they state none.',
});

// The standing instructions stay the same on every tap (prompt assembly standard: a stable opening); the people, scene
// and reply follow in the user turn.
export const SHOT_SYSTEM = [
    'You choose the camera for one still picture of a moment in a story.',
    'Read the newest reply and the scene, then pick the moment the reply ends on and frame it. The earlier messages, when given, tell you what led up to it: who arrived or left, what was taken off or put on, and where the people moved.',
    `shot is one of: close (head and shoulders), medium (half body), wide (the whole setting), full_body (head to feet), pov (through the eyes of someone in the scene).`,
    'shape is portrait, square, landscape or cinema; pick what the shot needs.',
    `camera is one of: ${CAMERAS.join(', ')}.`,
    'For each person code, give what that person is doing as a few words that follow "is" (such as "handing her a mug"), where they stand in the frame (left, middle or right), and contact: touching when their body touches another person in this moment, else apart.',
    'For each person code, give the look on their face, read from what the reply says they feel, as the expression and what the face does (such as "an angry expression, brows drawn together and jaw clenched", "a drowsy, weary expression, heavy-lidded eyes half closed" or "laughing hard with his mouth wide open"), or an empty string when the face is not shown.',
    'For each person code, give where they look (gaze): a direction, and whether into the camera, such as "looking straight into the camera", "looking up into the camera", "looking down at the table" or "looking at the woman beside him". When the picture is seen through the eyes of someone in the scene, looking into the camera means looking at that person. Give an empty string when the eyes are not shown.',
    'action is what the people do together, as a few words that follow "are" (such as "talking across the table"), or an empty string.',
    'adult is true only when the moment shows sex or nudity between adults.',
    'Use the person codes exactly as given. Write no names.',
    'Answer with the JSON the schema asks for.',
].join('\n');

/**
 * The shot call's request: the people only as codes and nouns ("P1, woman"), the scene facts, and the newest reply with
 * every name replaced by its code. Returns { system, user, schema, codes }.
 */
export function shotRequest({ people = [], reply = '', scene = {}, otherNames = [], earlier = [], outfits = [], ask = null } = {}) {
    const codes = peopleCodes(people);
    const coded = t => codedText(t, codes, otherNames);
    const facts = [['Place', scene.where || scene.place], ['Time', scene.time || scene.when], ['Weather', scene.weather], ['Surroundings', scene.environment]]
        .map(([k, v]) => [k, coded(Array.isArray(v) ? v.join(', ') : typeof v === 'object' && v ? v.v : v)]).filter(([, v]) => v);
    const last = (t, max) => (t.length > max ? `...${t.slice(-max).replace(/^\S*\s/, '')}` : t);
    const text = last(coded(reply), REPLY_CHARS);
    // Her answer of 1 December: the last three exchanges before the reply, oldest first, each trimmed, names as codes.
    const before = earlier.slice(-EARLIER_MESSAGES).map(m => `${m.user ? 'Her message' : 'Reply'}: ${last(coded(m.text), EARLIER_CHARS)}`).filter(l => !/:\s*$/.test(l));
    const wearing = codes.map((c, i) => [c.code, coded(String(outfits[i] || '').trim())]).filter(([, o]) => o);
    // B77: the reply's own record lacks these, so the call also reads them from the messages. They close the user turn,
    // after the reply, so the standing instructions and a reply with a full record keep the same request.
    const dressed = codes.filter((c, i) => ask?.outfit?.[i]).map(c => c.code);
    const reads = [
        ask?.place ? `location: ${ASK_WORDS.location}` : '',
        ask?.time ? `time: ${ASK_WORDS.time}` : '',
        dressed.length ? `outfit, for each person code: ${ASK_WORDS.outfit}` : '',
        dressed.length ? `condition, for each person code: ${ASK_WORDS.condition}` : '',
    ].filter(Boolean);
    const user = [
        `People in the picture: ${codes.length ? codes.map(c => `${c.code}, ${c.noun}`).join('; ') : 'none'}.`,
        wearing.length ? `Wearing now: ${wearing.map(([c, o]) => `${c}, ${o}`).join('; ')}.` : '',
        facts.length ? `Scene: ${facts.map(([k, v]) => `${k}: ${v}`).join('. ')}.` : '',
        before.length ? `Earlier messages, oldest first:\n${before.join('\n')}` : '',
        `Newest reply:\n${text}`,
        reads.length ? `The story's record has no ${[ask?.place && 'place', ask?.time && 'time', dressed.length && 'outfit'].filter(Boolean).join(', ')} for this reply, so also give what the newest reply and the earlier messages state now:\n${reads.join('\n')}` : '',
    ].filter(Boolean).join('\n\n');
    const asked = asksAny(ask) ? { place: !!ask.place, time: !!ask.time, outfit: codes.map((c, i) => !!ask.outfit?.[i]) } : null;
    return { system: SHOT_SYSTEM, user, schema: shotSchema(codes, asked), codes, asked, tokens: shotTokens(codes, asked) };
}

const oneOf = (list, v, fallback) => (list.includes(v) ? v : fallback);
// A place left out: one person in the middle, two left and right, three left, middle and right, then the middle.
const placeByOrder = (i, n) => (n === 1 ? 'middle' : n === 2 ? ['left', 'right'][i] : PLACES[i] || 'middle');
const words = (v, max = 120) => tidy(typeof v === 'string' ? v : '').slice(0, max);

/**
 * Read the shot call's answer against its schema. A missing or out-of-list field takes its default (Claude's call), and
 * `defaults` names every field that did. Each person code the request sent gets an entry, in that order.
 */
export function readShot(answer, codes = [], asked = null) {
    const a = answer && typeof answer === 'object' ? answer : {};
    const defaults = [];
    const pick = (key, list, fallback) => { const v = oneOf(list, a[key], null); if (v === null) { defaults.push(key); return fallback; } return v; };
    const shot = pick('shot', SHOTS, SHOT_DEFAULTS.shot);
    const shape = oneOf(SHAPES, a.shape, null);
    if (!shape) defaults.push('shape');
    const camera = pick('camera', CAMERAS, SHOT_DEFAULTS.camera);
    const adult = typeof a.adult === 'boolean' ? a.adult : (defaults.push('adult'), SHOT_DEFAULTS.adult);
    if (typeof a.action !== 'string') defaults.push('action');
    const given = Array.isArray(a.people) ? a.people : [];
    if (!Array.isArray(a.people)) defaults.push('people');
    const people = codes.map((c, i) => {
        const p = given.find(x => x && x.code === c.code) || {};
        const place = oneOf(PLACES, p.place, null);
        const contact = oneOf(CONTACTS, p.contact, null);
        if (!place) defaults.push(`${c.code}.place`);
        if (!contact) defaults.push(`${c.code}.contact`);
        if (typeof p.action !== 'string') defaults.push(`${c.code}.action`);
        if (typeof p.expression !== 'string') defaults.push(`${c.code}.expression`);
        if (typeof p.gaze !== 'string') defaults.push(`${c.code}.gaze`);
        const out = { code: c.code, action: words(uncode(p.action, codes)), expression: words(uncode(p.expression, codes)), gaze: words(uncode(p.gaze, codes)), place: place || placeByOrder(i, codes.length), contact: contact || SHOT_DEFAULTS.contact };
        // B77: what the reply says this person wears and their condition, read only when the record had no outfit for them.
        if (asked?.outfit?.[i]) {
            for (const key of ['outfit', 'condition']) {
                if (typeof p[key] !== 'string') defaults.push(`${c.code}.${key}`);
                out[key] = words(uncode(p[key], codes), 200);
            }
        }
        return out;
    });
    // Every text the shot call writes has its person codes put back as nouns; "looking down at P2" reached a real prompt (1 December).
    const shotOut = { shot, shape, camera, adult, action: words(uncode(a.action, codes)), people, defaults };
    // B77: the place and time the reply states, read only when its record had none; empty when the answer left them out.
    if (asked) {
        shotOut.asked = asked;
        for (const [key, on] of [['location', asked.place], ['time', asked.time]]) {
            if (!on) continue;
            if (typeof a[key] !== 'string') defaults.push(key);
            shotOut[key] = words(uncode(a[key], codes), 160);
        }
    }
    return shotOut;
}

// ---------- adult or not: her override ----------

/** The chat's adult setting (her answer of 1 December, like the point of view): the shot call decides, or always, or never. */
export const ADULT_SETTINGS = Object.freeze(['auto', 'always', 'never']);
export const ADULT_WORDS = Object.freeze({ auto: 'The agent decides from the reply', always: 'Always an adult scene', never: 'Never an adult scene' });
export function chatAdultSetting(meta) {
    const v = meta?.ri_image?.adult;
    return ADULT_SETTINGS.includes(v) ? v : 'auto';
}
/** Save the open chat's adult setting with the chat's metadata (beside its point of view, in the same block). */
export async function setChatAdult(context, value) {
    if (!ADULT_SETTINGS.includes(value)) throw new Error(`The adult setting is auto, always or never; "${value}" is none of them.`);
    if (!context?.chatMetadata) throw new Error('Open a chat to set whether its pictures are adult scenes.');
    const block = context.chatMetadata.ri_image && typeof context.chatMetadata.ri_image === 'object' ? context.chatMetadata.ri_image : (context.chatMetadata.ri_image = {});
    block.adult = value;
    await (context.saveMetadata?.() ?? context.saveChat?.());
    return chatAdultSetting(context.chatMetadata);
}
/**
 * The shot with adult decided: her choice for this picture ('yes' or 'no') wins, then the chat's setting, then the shot
 * call's reading. adultSource says which decided.
 */
export function adultShot(shot = {}, { setting = 'auto', override = null } = {}) {
    if (override === 'yes' || override === 'no') return { ...shot, adult: override === 'yes', adultSource: 'picture' };
    if (setting === 'always' || setting === 'never') return { ...shot, adult: setting === 'always', adultSource: 'chat' };
    return { ...shot, adult: !!shot.adult, adultSource: 'agent' };
}

/** Whether anyone in the shot touches someone else. */
export const touching = shot => (shot?.people || []).some(p => p.contact === 'touching');

// ---------- who is drawn, and how ----------

const letterOf = lora => String(lora || '').match(/^character-([abc])$/i)?.[1]?.toUpperCase() || null;

// The casts no desk function draws today (C:\image-bench\desk\lib\recipes.mjs FUNCTIONS and deskFunctionFor, read 1 December,
// with the regions workflow of 1 December). A request these cannot take is not sent; the panel says in plain words what was
// not drawn and why. Remove an entry when the desk gains a workflow for it.
export const DESK_GAPS = Object.freeze({
    tooMany: 'Nothing was drawn: the image desk draws at most four people in one picture, and this reply has more than four.',
    noLikeness: 'Nothing was drawn: nobody in this reply has a LoRA, and not everyone has a face photo and a full-body photo, so the image desk has no way to draw them as they look.',
});

const RULES = {
    names: { text: 'Story names stay out of image prompts; the shot call sees each person only as a code and a noun.', source: 'DECISIONS 27 November, image prompt builder; design 5.2' },
    tap: { text: 'Nothing draws by itself; a picture draws on your tap, on your desktop only.', source: 'DECISIONS 25, 26 and 27 November' },
    shotWait: { text: 'The shot call waits for your desktop\'s decision model, with no cloud fallback.', source: 'your answer of 30 November (IG6 question 1)' },
    loraAlone: { text: 'One person with their own LoRA draws alone on Z-Image Base with that LoRA.', source: 'DECISIONS 29 November (O1, your bakeC ratings) and 30 November (A\'s second LoRA, your untU8 ranking)' },
    regional: { text: 'Two people with their own LoRAs, standing apart, draw by Regional LoRA QKV on Z-Image Turbo.', source: 'DECISIONS 30 November, your untU14b ranking' },
    regions: { text: 'Three or four people, or two where one has no LoRA, draw by Regional LoRA QKV on Z-Image Turbo in one region each from the left: each LoRA in its own person\'s region, and anyone without one from their look line in theirs. Your ratings have not covered it yet, so it is marked untested.', source: 'your answer of 1 December ("Regional, 3 regions (Recommended)"), after a picture with someone who has no photos and no LoRA could not be drawn' },
    touchingPair: { text: 'Two people touching draw on FLUX 3 full with layout boxes, then the face repaint.', source: 'DECISIONS 29 November, your ranking (first in 6 of 8)' },
    adult: { text: 'The shot call said this is an adult scene, so it draws with the desk\'s adult workflow for two (Juggernaut Z with C\'s LoRA).', source: 'your answer of 30 November (IG6 question 3); the desk\'s adult function' },
    adultNone: { text: 'The shot call said this is an adult scene, and the adult workflow draws two people one of whom is C, so this picture draws with the nearest method.', source: 'your answers of 30 November (IG6 questions 2 and 3)' },
    nearest: { text: 'No workflow covers this pairing yet, so it draws with the nearest method and is marked untested.', source: 'your answer of 30 November (IG6 question 2); DECISIONS 1 December' },
    beforeLora: { text: 'A persona or main character with photos and no LoRA draws from their photos on FLUX 3 fast, marked before LoRA, until a LoRA exists.', source: 'DECISIONS 28 November, O5' },
    keptFace: { text: 'A side character with a kept face draws from their photos on FLUX 3 fast.', source: 'model-profiles.json, your ratings; DECISIONS 26 November review item 8' },
    words: { text: 'A side character with no photos draws from their look line on Z-Image Turbo.', source: 'model-profiles.json choice.new_person, your ratings' },
    outfit: { text: 'Each person wears what the Characters card says for this reply, with hidden clothes left out; with no outfit on this reply, what the reply states as the shot call read it, else the sheet\'s outfit.', source: 'design 9.2; the reply\'s reading follows your question of 1 December (B77); the sheet fallback is Claude\'s call (adapted from A18 Part 2)' },
    readReply: { text: 'This reply\'s record had no place, time or outfit for someone, so the shot call also read them from the reply and the three exchanges before it. A condition it read (wet, hurt, tired) shows here and stays out of the prompt; the face\'s look and the clothes carry what shows.', source: 'your question of 1 December (B77); keeping condition out of the prompt is Claude\'s call, after your 27 November ruling on skin words' },
    povFirst: { text: 'Your eyes: the picture is what your persona sees, so your persona is not one of the people drawn.', source: 'DECISIONS 1 December, point of view (IG11)' },
    noScore: { text: 'No check judges the picture; you are the one who judges it, on your rating page.', source: 'DECISIONS 30 November' },
};
export const PICTURE_RULES = Object.freeze(RULES);

/**
 * The people a plan reads, from resolved sheets (sheets.js resolve): name, kind, LoRA id, photo count and whether the
 * sheet is her persona. `photos` counts the face and body photos the builder sends.
 */
export function planPerson(sheet, { persona = false } = {}) {
    const photos = ['face', 'body'].filter(v => sheet?.photos?.[v]?.file).length;
    return { name: sheet?.name || '', kind: persona ? 'persona' : sheet?.kind || 'side', lora: sheet?.lora || null, letter: letterOf(sheet?.lora), photos };
}

/**
 * Which extension function, job and model draw this picture, from who is present, the shot call's contact and adult
 * flag, and the point of view. Returns { functionId, job, model, people, untested, beforeLora, gap, rules: [{ text, source }] }.
 * people is the planned people in order (with her persona left out in first person).
 */
export function planPicture({ people = [], shot = {}, pov = 'third', profiles }) {
    const rules = [RULES.tap, RULES.names];
    let drawn = people;
    if (pov === 'first') { drawn = people.filter(p => p.kind !== 'persona'); rules.push(RULES.povFirst); }
    if (!drawn.length) throw new PictureError(people.length ? 'In your eyes view, nobody but your persona is present, so there is nobody to draw.' : 'Nobody is present in this reply, so there is nobody to draw. Draw backdrop in the Scene card draws the place alone.');
    const baseLoras = profiles?.models?.zimage_base?.loras || {};
    const juggLoras = profiles?.models?.juggernaut_z?.loras || {};
    const hasBase = p => !!(p.lora && baseLoras[p.lora]);
    const plan = (o, ...more) => ({ untested: false, beforeLora: false, gap: '', ...o, people: drawn, rules: [...rules, ...more, RULES.outfit, RULES.shotWait, RULES.noScore] });
    const touch = touching(shot);
    const pairLetters = drawn.map(p => p.letter).filter(Boolean).sort().join('');

    if (shot.adult) {
        if (drawn.length === 2 && drawn.some(p => p.lora && juggLoras[p.lora])) {
            return plan({ functionId: 'interaction', job: 'interaction', model: 'juggernaut_z', untested: pairLetters !== 'AC' }, RULES.adult, ...(pairLetters !== 'AC' ? [RULES.nearest] : []));
        }
        rules.push(RULES.adultNone);
    }
    if (drawn.length === 1) {
        const [p] = drawn;
        if (hasBase(p)) return plan({ functionId: 'one_known', job: 'one_known', model: 'zimage_base', untested: !!shot.adult }, RULES.loraAlone, ...(shot.adult ? [RULES.nearest] : []));
        if (p.photos) {
            const main = p.kind !== 'side';
            return plan({ functionId: 'one_known', job: 'one_known', model: 'flux3_distilled', beforeLora: main }, main ? RULES.beforeLora : RULES.keptFace);
        }
        return plan({ functionId: 'new_person', job: 'new_person', model: 'zimage_turbo', untested: p.kind !== 'side' }, RULES.words, ...(p.kind !== 'side' ? [RULES.nearest] : []));
    }
    const everyonePhotos = drawn.every(p => p.photos >= 2);
    if (drawn.length > 4) return plan({ functionId: 'group', job: touch ? 'interaction' : 'group', model: 'zimage_turbo', untested: true, gap: DESK_GAPS.tooMany });
    // Her answer of 1 December: three or four people with at least one LoRA draw one region each (the desk's regions workflow).
    const regions = () => plan({ functionId: 'group', job: touch ? 'interaction' : 'group', model: 'zimage_turbo_bf16', untested: true }, RULES.regions, RULES.nearest);
    if (drawn.length >= 3 && drawn.some(hasBase)) return regions();
    if (drawn.length === 2 && !touch && drawn.every(hasBase) && !shot.adult) {
        const rated = pairLetters === 'AC' || pairLetters === 'BC';
        return plan({ functionId: 'group', job: 'group', model: 'zimage_turbo_bf16', untested: !rated }, RULES.regional, ...(rated ? [] : [RULES.nearest]));
    }
    if (drawn.length === 2 && touch && everyonePhotos && !shot.adult) {
        const rated = pairLetters === 'AC';
        return plan({ functionId: 'interaction', job: 'interaction', model: 'flux3', untested: !rated }, RULES.touchingPair, ...(rated ? [] : [RULES.nearest]));
    }
    // The nearest method (her answer to question 2): with everyone's photos, FLUX 3 full with layout boxes, on the desk's
    // touching workflow. Two people where someone has no photos: both with LoRAs, the two-person Regional QKV workflow; one
    // with a LoRA, one region each (her answer of 1 December). Nobody with a LoRA and someone with no photos: nothing draws them.
    if (everyonePhotos) return plan({ functionId: 'interaction', job: touch ? 'interaction' : 'group', model: 'flux3', untested: true }, RULES.touchingPair, RULES.nearest);
    if (drawn.length === 2 && drawn.every(hasBase)) return plan({ functionId: 'group', job: touch ? 'interaction' : 'group', model: 'zimage_turbo_bf16', untested: true }, RULES.regional, RULES.nearest);
    if (drawn.some(hasBase)) return regions();
    return plan({ functionId: 'group', job: touch ? 'interaction' : 'group', model: 'zimage_turbo', untested: true, gap: DESK_GAPS.noLikeness });
}

// ---------- the people the builder takes ----------

const unwrap = v => (v && typeof v === 'object' && !Array.isArray(v) && Object.hasOwn(v, 'v') ? v.v : v);
const fold = s => String(s ?? '').toLocaleLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * This reply's Characters card facts by name ({ outfit, doing, holding }), from the reply's own tracker (what was recorded
 * on this reply, never a value carried from an earlier one). Clothes marked hidden stay out (design 9.2).
 */
export function cardFacts(tracked = []) {
    const out = {};
    for (const item of Array.isArray(tracked) ? tracked : []) {
        if (!item?.name) continue;
        const outfit = unwrap(item.outfit);
        out[fold(item.name)] = {
            outfit: Array.isArray(outfit) ? outfit.filter(o => o && !(typeof o === 'object' && (o.hidden || o.worn === false))) : typeof outfit === 'string' ? outfit : '',
            doing: typeof unwrap(item.doing) === 'string' ? unwrap(item.doing) : '',
            holding: typeof unwrap(item.holding) === 'string' ? unwrap(item.holding) : '',
        };
    }
    return out;
}

/**
 * The builder's people for a plan: each planned person's resolved sheet (look, noun, sex, height, LoRA, photos) with this
 * reply's outfit, doing and holding from the Characters card, else the sheet's outfit; the shot call's action and place
 * for each code. sheets: resolved sheets in the same order as the people the shot call coded.
 */
// The builder's left-to-right order of places (prompt-builder.js prepare).
const RANK = { left: 0, 'far left': 0, middle: 1, centre: 1, center: 1, right: 2, 'far right': 2 };

// Her nude wording for A and B (DECISIONS 30 November, after the anatomy samples).
const MALE_NUDE = 'a man with a large erect circumcised penis and natural pubic hair';
// Which body parts a shot shows from the front (DECISIONS 1 December: a part's words go in only when the view can show it).
const SHOWS = { close: [], medium: ['chest'], pov: ['chest'], wide: ['chest', 'groin'], full_body: ['chest', 'groin'] };
const partOf = w => (/nipple|breast/i.test(w) ? 'chest' : /pubic|penis|vulva|labia/i.test(w) ? 'groin' : null);

/**
 * A nude person's words for the parts this shot shows: a man's from her 30 November wording, a woman with her own body
 * words (practice.herBody nudeOnly, Character C and Persona A) from those. A view from behind and a head-and-shoulders
 * view carry none.
 */
export function nudeWordsFor(person, shot = {}, profiles = null) {
    const shows = shot.camera === 'from behind' ? [] : SHOWS[shot.shot] || [];
    const words = person.sex === 'male' ? [MALE_NUDE] : (profiles?.practice?.herBody?.[person.lora]?.nudeOnly || []);
    return words.filter(w => shows.includes(partOf(w))).join(', ');
}

export function builderPeople(plan, sheets = [], { facts = {}, shot = {}, codes = [], profiles = null } = {}) {
    return plan.people.map(p => {
        const at = sheets.findIndex(s => fold(s?.name) === fold(p.name));
        const r = sheets[at] || { name: p.name };
        const code = codes[at]?.code;
        const said = (shot.people || []).find(x => x.code === code) || {};
        const card = facts[fold(r.name)] || Object.entries(facts).find(([k]) => (r.aliases || []).some(a => fold(a) === k))?.[1] || {};
        const refs = ['face', 'body'].filter(v => r.photos?.[v]?.file).map(view => ({ view, file: r.photos[view].file }));
        // This reply's Characters card first, then what the shot call read from the reply when the card had none (B77),
        // then the sheet's outfit.
        const onCard = Array.isArray(card.outfit) ? card.outfit.length : card.outfit;
        const outfit = onCard ? card.outfit : said.outfit || r.outfit || '';
        const outfitFrom = onCard ? 'card' : said.outfit ? 'reply' : r.outfit ? 'sheet' : '';
        const person = { name: r.name, aliases: r.aliases || [], noun: r.noun || NOUNS[r.sex] || 'person', sex: r.sex || 'unknown', look: r.look || '', lookShort: r.lookShort || '', outfitFrom,
            heightCm: r.heightCm ?? null, heightBand: r.heightBand ?? null, toneTag: r.toneTag || '', outfit, doing: said.action || card.doing || '', expression: said.expression || '', gaze: said.gaze || '', holding: card.holding || '', position: said.place === 'middle' ? 'centre' : said.place, refs };
        if (r.lora) person.lora = r.lora;
        // The shot call marked the moment adult: everyone drawn is nude, whatever the card last said they wore.
        if (shot.adult) { person.nude = true; person.nudeWords = nudeWordsFor({ sex: person.sex, lora: r.lora }, shot, profiles); person.outfit = ''; }
        return person;
    });
}

/**
 * The builder's scene for a reply (B77): the place and time of the reply's own record, else what the shot call read from
 * the reply, else what the scene carries from earlier replies. `sources` says where each came from ({ text, from }, from
 * 'record', 'reply', 'earlier' or '') for the receipt. scene: sceneAt for the reply; own: ownScene; shot: readShot's answer.
 */
export function pictureScene({ scene = {}, own = {}, shot = {} } = {}) {
    const carried = { place: filledText(scene.where) || filledText(scene.place), time: filledText(scene.time) || filledText(scene.when) };
    // A reply with its own place keeps the value the scene reads for it (sceneAt's order), so its picture is as before.
    const pick = (key, read) => (own[key] ? { text: carried[key] || own[key], from: 'record' } :read ? { text: read, from: 'reply' } : carried[key] ? { text: carried[key], from: 'earlier' } : { text: '', from: '' });
    const place = pick('place', shot.location), time = pick('time', shot.time);
    return { place: place.text, time: time.text, weather: filledText(scene.weather), sources: { place, time } };
}

/**
 * Where a picture's people and their clothes came from, for the receipt (B77): who is present (the scene record, or names
 * the reply uses), and each drawn person's outfit (this reply's card, the reply as the shot call read it, or the sheet)
 * with the condition the shot call read.
 */
export function peopleSources(people = [], shot = {}, codes = [], presentFrom = 'record') {
    return {
        people: presentFrom === 'reply' ? 'reply' : 'record',
        outfits: people.map(p => {
            const at = codes.findIndex(c => fold(c.name) === fold(p.name));
            const said = (shot.people || []).find(x => x.code === codes[at]?.code) || {};
            return { name: p.name, text: p.nude ? '' : typeof p.outfit === 'string' ? p.outfit : (p.outfit || []).map(o => (typeof o === 'string' ? o : o?.item || '')).filter(Boolean).join(', '), from: p.nude ? '' : p.outfitFrom || '', condition: said.condition || '' };
        }),
    };
}

/** The builder's shot from the shot call's answer: framing, shape, the joint action and the camera; in first person the framing is the point of view. */
export function builderShot(shot = {}, pov = 'third') {
    let framing = SHOTS.includes(shot.shot) ? shot.shot : SHOT_DEFAULTS.shot;
    // The switch decides the view (IG11): first person frames through her eyes, third person never does.
    if (pov === 'first') framing = 'pov';
    else if (framing === 'pov') framing = SHOT_DEFAULTS.shot;
    return { framing, shape: SHAPES.includes(shot.shape) ? shot.shape : undefined, action: shot.action || '', camera: shot.camera && shot.camera !== 'eye level' ? `shot ${shot.camera}` : '' };
}

/**
 * Build the picture request for a plan. Returns the builder's request with `pov`, `plan` and the workflow it was built
 * for; throws ImagePromptError when the builder refuses.
 */
export function buildPicture({ profiles, plan, people, scene = {}, shot = {}, pov = 'third', seed = null, custom = null }) {
    const built = buildImagePrompt({ profiles, model: plan.model, job: plan.job, functionId: plan.functionId, custom, seed, scene, people, shot: builderShot(shot, pov) });
    built.pov = pov;
    // Adult or not, and who decided it (her choice, the chat, or the shot call), for the receipt.
    built.adult = { on: !!shot.adult, source: shot.adultSource || 'agent' };
    built.plan = { functionId: plan.functionId, job: plan.job, model: plan.model, untested: plan.untested, beforeLora: plan.beforeLora, gap: plan.gap, rules: plan.rules,
        // Who was drawn, left to right as the builder lays them out (by place, then order), so Fix a face can name a face from the left.
        people: people.map((p, i) => ({ name: p.name, rank: RANK[p.position] ?? 1.5, i })).sort((a, b) => a.rank - b.rank || a.i - b.i).map(p => ({ name: p.name })) };
    built.workflow ||= workflowFor(profiles, plan.model, plan.job);
    // A workflow saved per character names it in its label ("Character {character} - one person"); fill in who this is.
    if (built.workflow?.label?.includes('{character}')) {
        const letter = String(people[0]?.lora || '').match(/^character-([abc])$/i)?.[1]?.toUpperCase();
        built.workflow = { ...built.workflow, label: letter ? built.workflow.label.replace('{character}', letter) : built.workflow.label.replace(/Character \{character\}\s*-\s*/, '') };
    }
    return built;
}

/** Her edit of the prompt, through reviseImagePrompt (warnings, never a refusal of her words); the plan and view stay. */
export function revisePicture(built, text) {
    const out = reviseImagePrompt(built, text);
    out.pov = built.pov;
    out.plan = built.plan;
    if (built.sources) out.sources = built.sources;
    return out;
}

/** The desk job: deskJob's body (function, request, names, structured scene) plus the view and the rating set. */
export function pictureJob(built, { profiles, seed = built.seed, everyVariation = false } = {}) {
    const body = deskJob(built, { fn: built.plan?.functionId || built.functionId, profiles, seed });
    body.request.pov = built.pov || 'third';
    body.ratingSet = RATING_SET;
    // While she is testing (her answer of 1 December), the desk also draws every saved variation of the workflow beside
    // this picture, for her rating page; the chat shows this one.
    if (everyVariation) body.variations = 'all';
    return body;
}

/** Whether each picture also draws every saved variation (Setup, Scene pictures; on until she turns it off). */
export const everyVariationOn = st => st?.imagePicture?.everyVariation !== false;

// ---------- the record on the reply, per swipe ----------

const hashText = text => {
    let h = 0x811c9dc5;
    for (const ch of String(text ?? '')) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, '0');
};
const swipeText = (message, swipe) => (Array.isArray(message?.swipes) && message.swipes.length ? message.swipes[swipe] : swipe === swipeOf(message) ? message?.mes : undefined);

/** Where a picture belongs: the reply's showing swipe and that swipe's text, as revisionOf reads them. */
export function targetOf(message) {
    const r = revisionOf(message);
    return { swipe: r.swipe, hash: hashText(swipeText(message, r.swipe) ?? message?.mes ?? '') };
}

/** Whether the swipe a picture was drawn for is still there with the same text (the revision check capture uses). */
export function stillThere(message, target) {
    if (!message || !target) return false;
    const text = swipeText(message, target.swipe);
    return text !== undefined && hashText(text) === target.hash;
}

/**
 * Store a picture record on the swipe it belongs to: in that swipe_info slot, and in extra when that swipe is showing.
 * Returns the record, or null when the swipe is gone or was edited (the record is dropped).
 */
export function storePicture(message, record) {
    if (!message || !record?.target || !stillThere(message, record.target)) return null;
    const v = { ...record, swipe: record.target.swipe };
    const info = Array.isArray(message.swipe_info) ? message.swipe_info[v.swipe] : null;
    if (info && typeof info === 'object') {
        if (!info.extra || typeof info.extra !== 'object') info.extra = {};
        info.extra[PICTURE_KEY] = structuredClone(v);
    }
    if (swipeOf(message) === v.swipe) {
        if (!message.extra || typeof message.extra !== 'object') message.extra = {};
        message.extra[PICTURE_KEY] = v;
    }
    return v;
}

/** The picture record kept on one swipe of a message, showing or not, or null. */
function onSwipe(message, swipe) {
    const info = Array.isArray(message?.swipe_info) ? message.swipe_info[swipe]?.extra?.[PICTURE_KEY] : null;
    if (info) return info;
    const shown = message?.extra?.[PICTURE_KEY];
    return shown && shown.swipe === swipe && swipeOf(message) === swipe ? shown : null;
}

/** The picture record of a message's showing swipe, or null (a record copied from another swipe does not count). */
export function pictureOf(message) {
    const v = message?.extra?.[PICTURE_KEY];
    return v && typeof v === 'object' && v.swipe === swipeOf(message) ? v : null;
}

const isReplyMessage = m => m && !m.is_user && !m.is_system;

/** Every record in the chat, on any swipe: [{ index, swipe, record }]. */
export function allPictures(chat = []) {
    const out = [];
    chat.forEach((m, index) => {
        if (!isReplyMessage(m)) return;
        const seen = new Set();
        const shown = pictureOf(m);
        if (shown) { out.push({ index, swipe: shown.swipe, record: shown }); seen.add(shown.swipe); }
        (Array.isArray(m.swipe_info) ? m.swipe_info : []).forEach((info, swipe) => {
            const r = info?.extra?.[PICTURE_KEY];
            if (r && r.swipe === swipe && !seen.has(swipe)) out.push({ index, swipe, record: r });
        });
    });
    return out;
}

/** Requests still waiting (for the desk or for the decision model, or framed when the chat closed), newest first. */
export function waitingPictures(chat = []) {
    return allPictures(chat).filter(x => ['waiting', 'sent', 'waiting_shot', 'framing'].includes(x.record.state)).reverse();
}

/** The next picture number in a chat (the token's id). */
export const nextNumber = (chat = []) => 1 + Math.max(0, ...allPictures(chat).map(x => Number(x.record.number) || 0));

/** The note the bar and the card show while a picture waits. */
export function waitNote(address, { shot = false, reason = '' } = {}) {
    if (shot) return `Waiting for your desktop's decision model to frame the picture${reason ? `: ${reason}` : ''}. It goes when the desktop answers`;
    const where = String(address || '').replace(/^https?:\/\//, '');
    return `Waiting for the image desk${where ? ` at ${where}` : ''}${reason ? `: ${reason}` : ''}. It draws when the desk answers`;
}

/** The record's receipt facts from the request as sent (design 6.1; DECISIONS 28 November, O10). */
export function recordFromBuilt(built, body) {
    return {
        shot: built.shot, shape: built.shape, model: built.model, modelLabel: built.modelLabel, functionId: built.plan?.functionId || built.functionId,
        workflow: built.workflow?.label || null, settings: built.settings, seed: built.seed ?? null, size: [built.width, built.height],
        loras: (built.loras || []).map(l => ({ file: l.file, strength: l.strength, trigger: l.trigger })), prompt: built.prompt, edited: !!built.edited,
        builtPrompt: built.builtPrompt || null, summary: built.summary, pov: built.pov || 'third', adult: built.adult || null, plan: built.plan || null, warnings: built.warnings || [], body,
        ...(built.sources ? { sources: built.sources } : {}),
    };
}

/**
 * The people in a drawn picture whose face can be fixed, in the order the picture laid them out (left to right), each
 * with the photo the fix redraws from: the face pick, else the approved face view. sheets are the cast's resolved sheets.
 */
export function fixablePeople(record, sheets = []) {
    const drawn = record?.plan?.people || [];
    return drawn.map((p, i) => {
        const s = sheets.find(x => x.name === p.name);
        return { name: p.name, face: drawn.length > 1 ? i : null, photo: s?.facePick?.photo || s?.photos?.face?.file || null };
    }).filter(p => p.photo);
}

/**
 * The desk job that redraws one face of a drawn picture from that person's photo (design 6.5; her ruling of 28 November:
 * only on her tap, and the result shows beside the original before either is kept). face is the face's place from the
 * left, left out for one person so the desk takes the largest face.
 */
export function faceFixJob(record, { photo, face = null, names = [] }) {
    if (!record?.jobId || record.state !== 'done') throw new PictureError('This picture is not finished on the desk, so there is no face to fix yet.');
    if (!photo) throw new PictureError('That person has no face pick or face view yet, so there is no face to fix from.');
    const request = { job: 'edit', fromJob: record.jobId, fromFile: 0, refs: [photo], names: [...new Set(names.filter(Boolean))], pov: record.pov === 'first' ? 'first' : 'third' };
    if (Number.isInteger(face)) request.face = face;
    return { source: 'ri', function: 'edit', seed: null, request };
}

/**
 * Which of her characters a picture can train, 'A', 'B' or 'C', or null: a LoRA's training set is one person, so only a
 * finished picture of exactly one person linked to one of her characters (a persona linked to C trains C).
 */
export function trainLetter(record, sheets = []) {
    const drawn = record?.plan?.people || [];
    if (record?.state !== 'done' || !record.jobId || drawn.length !== 1) return null;
    const s = sheets.find(x => x.name === drawn[0].name);
    return s?.letter || String(s?.lora || '').match(/^character-([abc])$/i)?.[1]?.toUpperCase() || null;
}

/** Her choice after a face fix: the fixed picture replaces the shown one and the original stays named on the record, or the original stays. */
export function keepFaceFix(record, fix, { fixed }) {
    if (!fixed) return record;
    return { ...record, pictureUrl: fix.pictureUrl, jobId: fix.jobId, fixedFrom: { jobId: record.jobId, pictureUrl: record.pictureUrl, name: fix.name } };
}

/**
 * Send one picture job and keep what happened on the swipe it was drawn for. live(message) is the same reply in the
 * chat as it is now, or null when that chat is no longer open. A swipe that is gone or was edited drops the picture.
 * An unreachable desk leaves the record waiting with the job kept, so the retry loop sends it unchanged; a desk that
 * has no workflow for the request (422) or any other failure is final and said plainly. When a newer picture was asked
 * for on the same swipe meanwhile, this answer is not kept and comes back with state 'superseded'. Returns the stored
 * record, or null when it was dropped.
 */
export async function sendPicture({ address, message, record, draw = drawOnDesk, follow = followOnDesk, live = m => m, onNote, fetchImpl, now = Date.now() }) {
    const at = () => live(message);
    let base = storePicture(at() || message, { ...record, state: 'sent', triedAt: now, error: null });
    if (!base) return null;
    // A redraw or a view change on the same swipe while this job ran is a newer picture; this job's answer never replaces it.
    const newer = m => { const cur = onSwipe(m, base.swipe); return !!cur && cur.number !== base.number && (cur.askedAt || 0) > (base.askedAt || 0); };
    const hear = (words, view) => {
        const m = at();
        if (m && newer(m)) return;
        if (view?.id && view.id !== base.jobId) { const kept = m && storePicture(m, { ...base, jobId: view.id }); if (kept) base = kept; }
        onNote?.(words, view);
    };
    const put = r => { const m = at(); if (!m) return null; return newer(m) ? { ...r, state: 'superseded' } : storePicture(m, r); };
    try {
        const r = record.jobId && record.state === 'sent'
            ? await follow(address, record.jobId, { onNote: hear, fetchImpl })
            : await draw(address, record.body, { onNote: hear, fetchImpl });
        const rc = r.receipt || {};
        return put({ ...base, state: 'done', jobId: r.job?.id || base.jobId || null, pictureUrl: r.pictureUrl, drawnAt: now, error: null,
            receipt: { model: rc.model ?? null, recipe: rc.recipe ?? null, variation: rc.variation ?? null, untested: rc.untested ?? rc.casting?.untested ?? null, notes: rc.notes || rc.casting?.notes || [] } });
    } catch (err) {
        if (err?.unreachable || /Set the image desk/.test(err?.message || '')) return put({ ...base, state: base.jobId ? 'sent' : 'waiting', error: err.message, waitingDesk: true });
        if (err?.status === 404 && record.jobId) return put({ ...base, state: 'waiting', jobId: null, error: err.message });
        if (err?.status === 422) return put({ ...base, state: 'no_workflow', error: err.message });
        return put({ ...base, state: 'failed', error: err?.message || String(err) });
    }
}

// ---------- the token in later requests ----------

/** The token one shown picture sends in later requests (DECISIONS 27 November): "[Picture <n>: <summary>]". */
export const tokenOf = record => pictureToken({ id: record?.number ?? null, summary: record?.summary || '' });

/**
 * Put each shown picture's token into a request's chat, at the end of the reply it belongs to. That reply is in the
 * growing history, so the request's stable opening stays the same from one reply to the next and the token sits at the
 * same place in every later request (prompt assembly standard). The messages are copied, never changed in place, since
 * the chat a generation hands its interceptors holds the chat's own message objects. Returns the number of tokens added.
 */
export function addPictureTokens(prompt = []) {
    let added = 0;
    for (let i = 0; i < prompt.length; i++) {
        const m = prompt[i];
        if (!isReplyMessage(m)) continue;
        const r = pictureOf(m);
        if (r?.state !== 'done') continue;
        const token = tokenOf(r);
        if (String(m.mes || '').includes(token)) continue;
        prompt[i] = { ...m, mes: `${m.mes || ''}\n\n${token}` };
        added++;
    }
    return added;
}

/** The receipt's lines in plain words: what drew it and every rule that shaped it, with its source. No score. */
const ADULT_DECIDED = Object.freeze({ picture: 'your choice for this picture', chat: 'this chat\'s setting', agent: 'the shot call\'s reading' });

export function receiptLines(record = {}) {
    const lines = [];
    const plan = record.plan || {};
    lines.push(['Drawn with', [record.modelLabel || record.model, record.workflow || record.receipt?.recipe].filter(Boolean).join(', ')]);
    if (record.receipt?.variation) lines.push(['Variation', record.receipt.variation]);
    lines.push(['Function', record.functionId]);
    lines.push(['Shot', [record.shot, record.shape, record.size?.join(' by ')].filter(Boolean).join(', ')]);
    lines.push(['View', POV_WORDS[record.pov] || POV_WORDS.third]);
    // What the shot call read from the reply, and who decided adult or not (her ask of 1 December: the variables on the receipt).
    const sa = record.shotAnswer;
    if (sa) {
        lines.push(['Camera', [sa.shot, sa.camera].filter(Boolean).join(', ')]);
        if (sa.action) lines.push(['Together', sa.action]);
        (sa.people || []).forEach((p, i) => {
            const who = record.castNames?.[i] || `Person ${i + 1}`;
            const said = [p.action, p.expression, p.gaze, [p.place, p.contact].filter(Boolean).join(', ')].filter(Boolean).join('; ');
            if (said) lines.push([who, said]);
        });
    }
    // Where the scene's facts came from when the reply's record lacked them (B77).
    const src = record.sources;
    if (src) {
        if (src.people === 'reply') lines.push(['People', `named in the reply, which has no scene record of who is present`]);
        for (const [label, s] of [['Place', src.place], ['Time', src.time]]) {
            if (s?.from === 'reply') lines.push([label, `${s.text}, read from the reply by the shot call`]);
            else if (s?.from === 'earlier') lines.push([label, `${s.text}, carried from an earlier reply`]);
        }
        for (const o of src.outfits || []) {
            if (o.from === 'reply') lines.push([`${o.name} wears`, `${o.text}, read from the reply by the shot call`]);
            else if (o.from === 'sheet') lines.push([`${o.name} wears`, `${o.text}, from the character sheet (the reply's record has none)`]);
            if (o.condition) lines.push([`${o.name}'s condition`, `${o.condition}, read from the reply by the shot call; left out of the prompt`]);
        }
    }
    if (record.adult) lines.push(['Adult scene', `${record.adult.on ? 'yes' : 'no'}, ${ADULT_DECIDED[record.adult.source] || ADULT_DECIDED.agent}`]);
    if (plan.untested || record.receipt?.untested) lines.push(['Untested', 'Your ratings have not covered this pairing on this method yet.']);
    if (plan.beforeLora) lines.push(['Before LoRA', 'Drawn from photos until a LoRA exists.']);
    if (record.loras?.length) lines.push(['LoRAs', record.loras.map(l => `${l.file || l.trigger}${l.strength != null ? ` at ${l.strength}` : ''}`).join('; ')]);
    if (record.settings) lines.push(['Settings', Object.entries(record.settings).filter(([, v]) => v !== null && typeof v !== 'object').map(([k, v]) => `${k} ${v}`).join(', ')]);
    if (record.seed != null) lines.push(['Seed', String(record.seed)]);
    lines.push(['Prompt', record.edited ? 'edited by you' : 'as RI built it']);
    for (const n of record.receipt?.notes || []) lines.push(['Desk note', n]);
    return { lines, rules: plan.rules || [] };
}
