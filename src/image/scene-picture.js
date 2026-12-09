// IG6: a scene picture on her tap. She taps Picture on a reply; one short call to her desktop's decision model (the shot
// call) returns the framing, the shape, each person's action, place and contact, one camera choice and whether it is an
// adult scene; code picks the extension function and model from who is present, builds the prompt (prompt-builder.js) from
// the scene, the Characters card and the character sheets (IG4), and sends one job to the image desk. The picture stays on
// the desk; the reply keeps its record on the swipe it was drawn for, beside any pictures drawn for it before. Nothing
// draws by itself.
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
// not made again. The shot reads the scene saved on the reply. A reply from before per-reply capture gets a record first.
//
// Pure: runs in node (tests/t_shot_call.js, tests/t_scene_picture.js). The page is scene-picture-page.js.
import { VIEWER_PARTS, buildImagePrompt, indoorsOf, plainWords, pictureToken, reviseImagePrompt } from './prompt-builder.js';
export { VIEWER_PARTS };
import { workflowFor } from './template-resolve.js';
import { deskJob, drawOnDesk, followOnDesk } from './desk-client.js';
import { revisionOf, swipeOf } from '../memory/fold.js';
import { ACTS, actOf } from './act-list.js';

export const PICTURE_KEY = 'ri_picture';
/** The routing job the shot call runs under (routing.js JOBS and RECOMMENDED_CHAINS). */
export const SHOT_JOB = 'shot';
export const RETRY_MS = 60 * 1000;
/** The set every phone picture joins on her rating page (DECISIONS 29 November, every picture to her page). The desk reads it once its rating set exists. */
export const RATING_SET = 'phone-pictures';

export class PictureError extends Error {}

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

// ---------- the one act vocabulary (IG12) ----------

// The act names and their position/contact words, pasted into the shot call's instructions so the caller and the desk's
// guard read one vocabulary. Built from act-list.js so the two cannot drift.
const ACTGLOSSARY = Object.entries(ACTS).filter(([, act]) => act.words.length).map(([name, act]) => `${name}: ${act.words.join(', ')}`).join('; ');

/** The act the built request names, resolved once here and carried to the desk so it is not re-derived from prose there. */
function requestAct(built) {
    const text = [built.prompt, built.summary, built.loraScene?.action, built.shot].filter(Boolean).join(' ');
    return actOf(text);
}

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
        place: first(r.sceneSnapshotEdits?.where, r.tracker?.scene?.place, r.scene?.where, r.scene?.place, header?.where, header?.place),
        time: first(r.sceneSnapshotEdits?.time, r.sceneSnapshotEdits?.when, r.tracker?.scene?.time, r.scene?.time, r.scene?.when, header?.time, header?.when),
    };
}

/** A text from the shot call with each person code put back as that person's noun ("P2's coat" as "the man's coat"). */
function uncode(text, codes = [], keepUnknown = false) {
    let s = String(text ?? '');
    for (const c of [...codes].sort((a, b) => b.code.length - a.code.length)) {
        // A model sometimes writes the code in lower case ("looking at p2").
        s = s.replace(new RegExp(`\\b${c.code}['']s\\b`, 'gi'), `the ${c.noun}'s`).replace(new RegExp(`\\b${c.code}\\b`, 'gi'), `the ${c.noun}`);
    }
    return (keepUnknown ? s : s.replace(/\b[Pp]\d+\b/g, '')).replace(/\s+/g, ' ').trim();
}

// The shot call's answer budget. routing.js adds room for reasoning. Her ask of 6 December wants each body's position and
// every point of contact written out, so the answer has room for them.
export const SHOT_TOKENS = 900;

/**
 * The answer's schema: every field required, so strict providers accept it; readShot() still gives a default for anything
 * missing. With a persona among the people (viewer: her code), the answer also says which of her own parts she would see
 * through her own eyes (her ask of 6 December: in first person her hands, arms, legs and hair can show).
 */
export function shotSchema(codes = [], { viewer = null } = {}) {
    const text = description => ({ type: 'string', description });
    const person = { type: 'object', additionalProperties: false, required: ['code', 'pose', 'action', 'touches', 'expression', 'gaze', 'place'], properties: {
        code: { type: 'string', enum: codes.length ? codes.map(c => c.code) : ['P1'] },
        pose: text('The body position in plain physical words, as words that follow "is": posture, which way the body faces, where it is relative to the others, and where the arms and legs are.'),
        action: text('What this person is doing in this moment, as a few words that follow "is", such as "pouring wine".'),
        touches: text('Every point where this person\'s body touches another person, as their body part on or in the other\'s body part, or an empty string when they touch no one.'),
        expression: text('The look on the face and what the face does, or an empty string when the face is not shown.'),
        gaze: text('Where this person looks, or an empty string when the eyes are closed or hidden.'),
        place: { type: 'string', enum: [...PLACES] },
    } };
    const properties = {
        shot: { type: 'string', enum: SHOTS.filter(s => s !== 'pov') },
        camera: { type: 'string', enum: [...CAMERAS] },
        action: text('What the people do together, as a few words that follow "are", or an empty string; in an adult moment, the sex act and the named position.'),
        contactAction: { type: 'string', enum: ['hug', 'other', 'none', 'unknown'] },
        adult: { type: 'boolean' },
        people: { type: 'array', items: person },
    };
    if (viewer) properties.viewerParts = { type: 'array', items: { type: 'string', enum: [...VIEWER_PARTS] }, description: `The parts of ${viewer}'s own body ${viewer} would see through ${viewer}'s own eyes in this moment.` };
    const value = { type: 'object', additionalProperties: false, required: Object.keys(properties), properties };
    return { name: 'picture_shot', strict: true, value };
}

// The standing instructions stay the same on every tap (prompt assembly standard: a stable opening); the people, scene
// and reply follow in the user turn. Her ask of 6 December: less on the camera, and the attention on each body's exact
// position and contact.
export const SHOT_SYSTEM = [
    'You plan one still picture of the moment the newest reply ends on. An image model draws only what you write, so put your words into the bodies: how each person is positioned and exactly where they touch.',
    'The people listed for the picture are its only subjects. The scene tracker gives their current situation; the reply and the earlier messages give the moment and the feeling.',
    'shot is close (head and shoulders), medium (half body), wide (the whole setting) or full_body (head to feet). camera is one of: ' + CAMERAS.join(', ') + '.',
    'For each person code:',
    '- pose: the body position in plain physical words: posture, which way the body faces, where it is relative to the others, and where the arms and legs are. Such as "lying on her back on the bed, knees raised and apart", "kneeling behind P1, upright, hands on her hips" or "sitting on the sofa turned toward P2, one leg tucked under her".',
    '- action: what they are doing in this moment, as words that follow "is", such as "pouring wine" or "kissing P2\'s neck".',
    '- touches: every point where their body touches another person, as their body part on or in the other\'s body part, such as "his right hand on P1\'s lower back, his chest against her breasts". Give an empty string when they touch no one.',
    '- expression: the look on the face and what the face does, such as "a tense look, jaw clenched", or an empty string when the face is not shown.',
    '- gaze: where they look, such as "looking at P2" or "looking into the camera", or an empty string when the eyes are closed or hidden.',
    '- place: left, middle or right in the frame.',
    'action is what the people do together, as words that follow "are", or an empty string. contactAction is hug for two clothed people embracing, other for any other contact, none when nobody touches, and unknown when it is unclear.',
    'adult is true only when the moment shows sex or nudity between adults. Then write it as an explicit photo caption would: name the sex act and the position in action, and in each pose and touches say exactly which body parts meet, such as "his penis inside her vagina", "her mouth on his penis" or "her thighs straddling his hips". Never soften it to words like "being intimate" or "making love".',
    `Name the act and the points of contact from this one list, and keep the whole scene on one act: ` + ACTGLOSSARY,
    'Use the person codes exactly as given. Write no names. Answer with the JSON the schema asks for.',
].join('\n');

/**
 * The shot call's request: the people only as codes and nouns ("P1, woman"), the scene facts, and the newest reply with
 * every name replaced by its code. viewer: the persona's index in people, when she is present. Returns { system, user,
 * schema, codes, viewer }.
 */
export function shotRequest({ people = [], reply = '', scene = {}, otherNames = [], earlier = [], outfits = [], personFacts = [], viewer = -1 } = {}) {
    const codes = peopleCodes(people);
    const viewerCode = codes[viewer]?.code || null;
    const coded = t => codedText(t, codes, otherNames);
    const facts = [['Place', scene.where || scene.place], ['Time', scene.time || scene.when], ['Weather', scene.weather], ['Surroundings', scene.environment]]
        .map(([k, v]) => [k, coded(Array.isArray(v) ? v.join(', ') : typeof v === 'object' && v ? v.v : v)]).filter(([, v]) => v);
    const last = (t, max) => (t.length > max ? `...${t.slice(-max).replace(/^\S*\s/, '')}` : t);
    const text = last(coded(reply), REPLY_CHARS);
    // Her answer of 1 December: the last three exchanges before the reply, oldest first, each trimmed, names as codes.
    const before = earlier.slice(-EARLIER_MESSAGES).map(m => `${m.user ? 'Her message' : 'Reply'}: ${last(coded(m.text), EARLIER_CHARS)}`).filter(l => !/:\s*$/.test(l));
    const wearing = codes.map((c, i) => [c.code, coded(String(outfits[i] || '').trim())]).filter(([, o]) => o);
    const positions = codes.map((c, i) => {
        const facts = personFacts[i] || {};
        const parts = [['Location', facts.location], ['Action', facts.doing], ['Holding', facts.holding], ['Physical condition', facts.condition]]
            .map(([label, v]) => v && `${label}: ${coded(v)}`).filter(Boolean);
        return parts.length ? `${c.code}, ${parts.join('. ')}.` : '';
    }).filter(Boolean);
    const user = [
        `People in the picture: ${codes.length ? codes.map(c => `${c.code}, ${c.noun}`).join('; ') : 'none'}.`,
        viewerCode ? `${viewerCode} is the player. The picture may be drawn through ${viewerCode}'s own eyes, so also give viewerParts: the parts of ${viewerCode}'s own body ${viewerCode} would see in this moment, looking ahead and down (${VIEWER_PARTS.join(', ')}). Give an empty list when none would show. Describe ${viewerCode}'s pose, action and touches as fully as anyone else's.` : '',
        wearing.length ? `Wearing now: ${wearing.map(([c, o]) => `${c}, ${o}`).join('; ')}.` : '',
        facts.length ? `Scene: ${facts.map(([k, v]) => `${k}: ${v}`).join('. ')}.` : '',
        before.length ? `Earlier messages, oldest first:\n${before.join('\n')}` : '',
        `Newest reply:\n${text}`,
        positions.length ? `At the end of this reply, the scene tracker recorded:\n${positions.join('\n')}\nUse these positions and actions where the reply does not change them.` : '',
    ].filter(Boolean).join('\n\n');
    return { system: SHOT_SYSTEM, user, schema: shotSchema(codes, { viewer: viewerCode }), codes, tokens: SHOT_TOKENS, viewer: viewerCode };
}

const oneOf = (list, v, fallback) => (list.includes(v) ? v : fallback);
// A place left out: one person in the middle, two left and right, three left, middle and right, then the middle.
const placeByOrder = (i, n) => (n === 1 ? 'middle' : n === 2 ? ['left', 'right'][i] : PLACES[i] || 'middle');
const words = (v, max = 240) => tidy(typeof v === 'string' ? v : '').slice(0, max).replace(/[,;\s]+$/, '');
const NO_TEXT = /^(none|nothing|n\/?a|unknown|no one|nobody|not applicable|no shared action)\.?$/i;
const said = v => (NO_TEXT.test(words(v)) ? '' : words(v));

/**
 * The shot's texts in plain nouns: each person code becomes "the woman" or "the man", and in first person the viewer's
 * code becomes "the viewer" (her ask of 6 December), so a man drawn through her eyes is "on top of the viewer". Reads the
 * coded texts readShot keeps; a shot saved before them keeps its own texts.
 */
export function spellShot(shot, codes = [], viewerCode = null) {
    if (!shot?.coded) return shot;
    const named = codes.map(c => (c.code === viewerCode ? { ...c, noun: 'viewer' } : c));
    const gazeTargets = named.map((c, i) => {
        if (c.code === viewerCode || !named.some(other => other !== c && other.noun === c.noun)) return c;
        const place = shot.people?.find(p => p.code === c.code)?.place || placeByOrder(i, named.length);
        return { ...c, noun: `${c.noun} ${place === 'middle' ? 'in the middle' : 'on the ' + place}` };
    });
    const people = (shot.people || []).map(p => {
        const raw = shot.coded.people?.[p.code];
        if (!raw) return p;
        const pose = uncode(raw.pose, named), act = uncode(raw.act, named), touches = uncode(raw.touches, named);
        return { ...p, pose, act, touches, action: tidy([pose, act, touches].filter(Boolean).join(', ')), expression: uncode(raw.expression, named), gaze: uncode(raw.gaze, gazeTargets, true) };
    });
    return { ...shot, action: uncode(shot.coded.action, named), people, viewer: viewerCode };
}

/**
 * Read the shot call's answer against its schema. A missing or out-of-list field takes its default (Claude's call), and
 * `defaults` names every field that did. Each person code the request sent gets an entry, in that order. Each person's
 * `action` is their pose, what they do and where they touch, in that order, for the builder; `coded` keeps the texts with
 * their codes for spellShot.
 */
export function readShot(answer, codes = []) {
    const a = answer && typeof answer === 'object' ? answer : {};
    const defaults = [];
    const pick = (key, list, fallback) => { const v = oneOf(list, a[key], null); if (v === null) { defaults.push(key); return fallback; } return v; };
    const shot = pick('shot', SHOTS, SHOT_DEFAULTS.shot);
    const shape = oneOf(SHAPES, a.shape, null);
    const camera = pick('camera', CAMERAS, SHOT_DEFAULTS.camera);
    const adult = typeof a.adult === 'boolean' ? a.adult : (defaults.push('adult'), SHOT_DEFAULTS.adult);
    if (typeof a.action !== 'string') defaults.push('action');
    const given = Array.isArray(a.people) ? a.people : [];
    if (!Array.isArray(a.people)) defaults.push('people');
    const contactAction = pick('contactAction', ['hug', 'other', 'none', 'unknown'], 'unknown');
    const coded = { action: said(a.action), people: {} };
    const people = codes.map((c, i) => {
        const p = given.find(x => x && x.code === c.code) || {};
        const place = oneOf(PLACES, p.place, null);
        if (!place) defaults.push(`${c.code}.place`);
        for (const f of ['pose', 'action', 'touches', 'expression', 'gaze']) if (typeof p[f] !== 'string' && !(f === 'touches' && p.contact)) defaults.push(`${c.code}.${f}`);
        const touches = said(p.touches);
        coded.people[c.code] = { pose: said(p.pose), act: said(p.action), touches, expression: words(p.expression), gaze: words(p.gaze) };
        // Touching when they name a point of contact; an answer of the older form says so itself.
        const contact = touches ? 'touching' : oneOf(CONTACTS, p.contact, null) || (contactAction === 'hug' || (contactAction === 'other' && codes.length === 2) ? 'touching' : SHOT_DEFAULTS.contact);
        return { code: c.code, place: place || placeByOrder(i, codes.length), contact };
    });
    const viewerParts = Array.isArray(a.viewerParts) ? [...new Set(a.viewerParts.filter(p => VIEWER_PARTS.includes(p)))] : [];
    // Every text the shot call writes has its person codes put back as nouns; "looking down at P2" reached a real prompt (1 December).
    // The shared action follows "The two people are"; "The two people are none." reached a real prompt (3 December).
    const out = spellShot({ shot, shape, camera, adult, contactAction, people, viewerParts, coded }, codes);
    const { viewer: _none, ...rest } = out;
    return { ...rest, defaults };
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

// The casts no desk function draws today (the desk's function list, read 1 December,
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
    loraAlone: { text: 'Character A, B or C alone draws on the desk\'s Krea 2 Turbo workflow from their own LoRA and face photo. The desk writes the words from the scene sent here; its previous default on Z-Image Base uses the prompt as sent.', source: 'DECISIONS 3 December: your 24 pair answers and "I think we should be going LoRA all the way"' },
    regional: { text: 'Two people with their own LoRAs, standing apart, draw by Regional LoRA QKV on Z-Image Turbo.', source: 'DECISIONS 30 November, your untU14b ranking' },
    regions: { text: 'Three or four people, or two where one has no LoRA, draw by Regional LoRA QKV on Z-Image Turbo in one region each from the left: each LoRA in its own person\'s region, and anyone without one from their look line in theirs. Your ratings have not covered it yet, so it is marked untested.', source: 'your answer of 1 December ("Regional, 3 regions (Recommended)"), after a picture with someone who has no photos and no LoRA could not be drawn' },
    touchingPair: { text: 'Two people touching draw on FLUX 3 full with layout boxes, then the face repaint.', source: 'DECISIONS 29 November, your ranking (first in 6 of 8)' },
    bcHug: { text: 'A clothed hug between these two people draws from their approved face photos on Krea.', source: 'Your B/C hug comparison, 2 December' },
    acHug: { text: 'For this pair, the FLUX comparison kept both likenesses in a side hug. Regional captured the embrace and lost their likenesses.', source: 'Your A/C hug comparison, 2 December' },
    groupPhotos: { text: 'FLUX 3 full places each person from their face and full-body photos. The next pass repaints each face from their own photo.', source: 'Your answer of 30 November (IG6 question 2), the nearest method when everyone has photos.' },
    adult: { text: 'The shot call said this is an adult scene, so it draws with the desk\'s adult workflow for two (Juggernaut Z with C\'s LoRA).', source: 'your answer of 30 November (IG6 question 3); the desk\'s adult function' },
    adultNone: { text: 'The shot call said this is an adult scene, and the adult workflow draws two people one of whom is C, so this picture draws with the nearest method.', source: 'your answers of 30 November (IG6 questions 2 and 3)' },
    nearest: { text: 'No workflow covers this pairing yet, so it draws with the nearest method and is marked untested.', source: 'your answer of 30 November (IG6 question 2); DECISIONS 1 December' },
    beforeLora: { text: 'A persona or main character with photos and no LoRA draws from their photos on FLUX 3 fast, marked before LoRA, until a LoRA exists.', source: 'DECISIONS 28 November, O5' },
    keptFace: { text: 'A side character with a kept face draws from their photos on FLUX 3 fast.', source: 'model-profiles.json, your ratings; DECISIONS 26 November review item 8' },
    words: { text: 'A side character with no photos draws from their look line on Z-Image Turbo.', source: 'model-profiles.json choice.new_person, your ratings' },
    outfit: { text: 'Each person wears what the Characters card says for this reply, with hidden clothes left out; with no outfit on this reply, what the reply states as the shot call read it, else the sheet\'s outfit.', source: 'design 9.2; the reply\'s reading follows your question of 1 December (B77); the sheet fallback is Claude\'s call (adapted from A18 Part 2)' },
    povFirst: { text: 'Your eyes: the picture is what your persona sees, so your persona is not one of the people drawn.', source: 'DECISIONS 1 December, point of view (IG11)' },
    noScore: { text: 'No check judges the picture; you are the one who judges it, on your rating page.', source: 'DECISIONS 30 November' },
};

/**
 * The people a plan reads, from resolved sheets (sheets.js resolve): name, kind, LoRA id, photo count and whether the
 * sheet is her persona. `photos` counts the face and body photos the builder sends.
 */
export function planPerson(sheet, { persona = false } = {}) {
    const photos = ['face', 'body'].filter(v => sheet?.photos?.[v]?.file).length;
    return { name: sheet?.name || '', kind: persona ? 'persona' : sheet?.kind || 'side', lora: sheet?.lora || null, letter: letterOf(sheet?.lora), photos, facePhoto: sheet?.photos?.face?.file || null };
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
    const hasBase = p => !!(p.lora && baseLoras[p.lora]?.file);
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
        if (p.letter) return plan({ functionId: 'one_known', job: 'one_known', model: 'zimage_base', gap: 'This character has no matching identity LoRA or approved reference photo. Open the character sheet and link one before drawing.' });
        return plan({ functionId: 'new_person', job: 'new_person', model: 'zimage_turbo', untested: p.kind !== 'side' }, RULES.words, ...(p.kind !== 'side' ? [RULES.nearest] : []));
    }
    const everyonePhotos = drawn.every(p => p.photos >= 2);
    const clothedHug = pov === 'third' && drawn.length === 2 && shot.contactAction === 'hug' &&
        shot.adult === false && !shot.defaults?.includes('adult') && shot.people?.length === 2 && shot.people.every(p => p.contact === 'touching');
    if (clothedHug && pairLetters === 'BC' && drawn.every(p => p.facePhoto) && drawn[0].facePhoto !== drawn[1].facePhoto) {
        return plan({ functionId: 'interaction', job: 'interaction', model: 'krea2_turbo', recipe: 'krea-two-face-contact' }, RULES.bcHug);
    }
    if (clothedHug && pairLetters === 'AC') rules.push(RULES.acHug);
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
    if (everyonePhotos) return plan({ functionId: 'interaction', job: touch ? 'interaction' : 'group', model: 'flux3', untested: true }, RULES.groupPhotos, RULES.nearest);
    if (drawn.length === 2 && drawn.every(hasBase)) return plan({ functionId: 'group', job: touch ? 'interaction' : 'group', model: 'zimage_turbo_bf16', untested: true }, RULES.regional, RULES.nearest);
    if (drawn.some(hasBase)) return regions();
    return plan({ functionId: 'group', job: touch ? 'interaction' : 'group', model: 'zimage_turbo', untested: true, gap: DESK_GAPS.noLikeness });
}

// ---------- the people the builder takes ----------

const unwrap = v => (v && typeof v === 'object' && !Array.isArray(v) && Object.hasOwn(v, 'v') ? v.v : v);
// The tracker wraps a value it carried from an earlier reply as { v, from }; a value recorded on this reply is bare.
const carriedValue = v => !!(v && typeof v === 'object' && !Array.isArray(v) && Object.hasOwn(v, 'v'));
const fold = s => String(s ?? '').toLocaleLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * This reply's Characters card facts by name ({ outfit, outfitCarried, doing, holding, ... }), from the reply's own tracker.
 * Clothes carried from an earlier reply are still worn, so the outfit keeps them and says so (outfitCarried); what someone
 * is doing is this reply's only, so a carried one is left for the shot call. Clothes marked hidden stay out (design 9.2).
 */
const NO_GARMENT = /^\s*(?:none|nothing|n\/a|-|naked|nude)\.?\s*$/i;

export function cardFacts(tracked = []) {
    const out = {};
    for (const item of Array.isArray(tracked) ? tracked : []) {
        if (!item?.name) continue;
        const outfit = unwrap(item.outfit);
        const holding = filledText(item.holding);
        out[fold(item.name)] = {
            // "none" or "nothing" names no garment; whether a person is drawn nude is the adult setting's call.
            outfit: Array.isArray(outfit) ? outfit.filter(o => o && !(typeof o === 'string' && NO_GARMENT.test(o)) && !(typeof o === 'object' && (o.hidden || o.worn === false)))
                : typeof outfit === 'string' && !NO_GARMENT.test(outfit) ? outfit : '',
            outfitCarried: carriedValue(item.outfit),
            doing: !carriedValue(item.doing) && typeof item.doing === 'string' ? item.doing : '',
            holding: /^none\.?$/i.test(holding) ? '' : holding,
            location: filledText(item.location),
            condition: filledText(item.conditions),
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
// The words of every nude of A or B she rated well on 4 and 5 December (her answer of 5 December: use what she rated highly).
// Her answers of 5 December evening added Diverse penis's trigger words for both men: circumcised, and always erect.
const MALE_NUDE = 'a man with a large, erect, circumcised penis';
// Which body parts a shot shows from the front (DECISIONS 1 December: a part's words go in only when the view can show it).
// Through her eyes (pov) a man facing her shows his chest and groin; leaving his groin words out made his half of a sex act vague (6 December).
const SHOWS = { close: [], medium: ['chest'], pov: ['chest', 'groin'], wide: ['chest', 'groin'], full_body: ['chest', 'groin'] };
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

export function builderPeople(plan, sheets = [], { facts = {}, shot = {}, codes = [], profiles = null, pov = 'third' } = {}) {
    // Through her eyes the framing is the point of view, whatever shot the call chose for third person.
    const seen = pov === 'first' ? { ...shot, shot: 'pov', camera: '' } : shot;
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
        const outfitFrom = onCard ? (card.outfitCarried ? 'earlier' : 'card') : said.outfit ? 'reply' : r.outfit ? 'sheet' : '';
        const person = { name: r.name, aliases: r.aliases || [], noun: r.noun || NOUNS[r.sex] || 'person', sex: r.sex || 'unknown', look: r.look || '', lookShort: r.lookShort || '', outfitFrom,
            heightCm: r.heightCm ?? null, heightBand: r.heightBand ?? null, toneTag: r.toneTag || '', outfit,
            // In an adult moment, or when bodies touch, the shot call's pose and contact lead (her ask of 6 December: exact body
            // position and contact); the Characters card is written for the tray and stays mild.
            doing: (shot.adult || said.touches ? said.action || card.doing : card.doing || said.action) || '', expression: said.expression || '', gaze: said.gaze || '',
            pose: said.pose || '', act: said.act || '', touches: said.touches || '',
            holding: card.holding || '', location: card.location || '', condition: card.condition || said.condition || '', position: said.place === 'middle' ? 'centre' : said.place, refs };
        if (r.lora) person.lora = r.lora;
        // Her ruling of 5 December: when the shot call reads nudity in this reply, the picture is drawn nude, over any outfit the
        // tracker recorded; the receipt names the outfit left out.
        const trackedOutfit = Array.isArray(card.outfit) ? card.outfit.map(item => typeof item === 'string' ? item : item?.item || item?.name || item?.text || '').filter(Boolean).join(', ') : String(card.outfit || '').trim();
        const clearWardrobe = onCard && !/^(?:none|unknown|n\/?a|(?:entirely |fully |completely )?(?:nude|naked|unclothed|undressed)|nothing|no (?:clothes|clothing))\.?$/i.test(trackedOutfit);
        if (shot.adult) {
            if (clearWardrobe) person.outfitLeftOut = trackedOutfit;
            person.nude = true;
            person.nudeWords = nudeWordsFor({ sex: person.sex, lora: r.lora }, seen, profiles);
            person.outfit = '';
        }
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
 * The scene facts the prompt builder reads, from the reply's own place and time and what the shot call read from it: the
 * setting, how much of it shows, the time, the weather, whether it is indoors, and the story names that stay out of the
 * words. Every key here reaches the prompt or is named out on the receipt (A5, nothing dropped in translation).
 */
export function promptScene({ scene = {}, own = {}, shot = {}, environment = '', otherNames = [] } = {}) {
    const sc = pictureScene({ scene, own, shot });
    const background = pictureBackground(sc.place, environment, otherNames);
    return {
        place: sc.place,
        background,
        time: sc.time,
        weather: sc.weather,
        // Indoors the light is a lamp's and the sky stays out, as on a backdrop.
        indoors: indoorsOf(sc.place, typeof environment === 'string' ? environment : ''),
        properNouns: otherNames,
    };
}

/** Keep a setting readable after a story place name is removed. */
export function pictureBackground(place, environment, names) {
    if (plainWords(place, names)) return '';
    const surroundings = plainWords(environment, names);
    const type = String(place ?? '').match(/\b(abbey|alley|attic|barn|bridge|camp|castle|cave|chapel|courtyard|dock|forest|forge|gatehouse|hall|harbor|harbour|inn|kitchen|library|market|palace|port|river|road|room|ship|square|street|tavern|temple|tower|yard)$/i)?.[1]?.toLowerCase();
    if (!type) return surroundings;
    const setting = `${/^[aeiou]/.test(type) ? 'an' : 'a'} ${type}`;
    if (!surroundings) return setting;
    return /^(?:an?|the) /i.test(surroundings) ? surroundings : `${setting} with ${surroundings}`;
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
            return { name: p.name, text: p.nude ? '' : typeof p.outfit === 'string' ? p.outfit : (p.outfit || []).map(o => (typeof o === 'string' ? o : o?.item || '')).filter(Boolean).join(', '), from: p.nude ? '' : p.outfitFrom || '', leftOut: p.nude ? p.outfitLeftOut || '' : '', condition: p.condition || said.condition || '' };
        }),
    };
}

/** The builder's shot from the shot call's answer: framing, shape, the joint action and the camera; in first person the framing is the point of view. */
export function builderShot(shot = {}, pov = 'third') {
    let framing = SHOTS.includes(shot.shot) ? shot.shot : SHOT_DEFAULTS.shot;
    // The switch decides the view (IG11): first person frames through her eyes, third person never does.
    if (pov === 'first') framing = 'pov';
    else if (framing === 'pov') framing = SHOT_DEFAULTS.shot;
    // Through her eyes the camera is where her eyes are; the shot call's angle is for third person only (6 December).
    const camera = shot.defaults?.includes('camera') || pov === 'first' ? '' : shot.camera;
    const cameraWords = camera === 'eye level' ? 'shot at eye level' : camera ? `shot ${camera}` : '';
    return { framing, shape: SHAPES.includes(shot.shape) ? shot.shape : undefined, action: shot.action || '', camera: cameraWords, viewerParts: Array.isArray(shot.viewerParts) ? shot.viewerParts : [] };
}

/**
 * Build the picture request for a plan. Returns the builder's request with `pov`, `plan` and the workflow it was built
 * for; throws ImagePromptError when the builder refuses.
 */
export function buildPicture({ profiles, plan, people, viewer = null, scene = {}, shot = {}, pov = 'third', seed = null, custom = null }) {
    const frame = builderShot(shot, pov);
    if (people.length === 1 && people[0].doing) {
        frame.action = people[0].doing;
        frame.showJointAction = false;
    }
    const subjects = pov === 'first' && viewer ? [...people, { ...viewer, persona: true }] : people;
    const built = buildImagePrompt({ profiles, model: plan.model, job: plan.job, functionId: plan.functionId, custom, seed, scene, people: subjects, shot: frame, pov });
    // Adult or not, and who decided it (her choice, the chat, or the shot call), for the receipt.
    built.adult = { on: !!shot.adult, source: shot.adultSource || 'agent' };
    built.plan = { functionId: plan.functionId, job: plan.job, model: plan.model, ...(plan.recipe ? { recipe: plan.recipe } : {}),
        ...(shot.contactAction ? { contactAction: shot.contactAction } : {}),
        untested: plan.untested, beforeLora: plan.beforeLora, gap: plan.gap, rules: plan.rules,
        // Who was drawn, left to right as the builder lays them out (by place, then order), so Fix a face can name a face from the left.
        people: people.map((p, i) => ({ name: p.name, rank: RANK[p.position] ?? 1.5, i })).sort((a, b) => a.rank - b.rank || a.i - b.i).map(p => ({ name: p.name })) };
    built.workflow ||= workflowFor(profiles, plan.model, plan.job);
    if (plan.recipe === 'krea-two-face-contact') built.workflow = { id: plan.recipe, label: 'Krea contact from two face photos', model: plan.model };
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
    body.request.act = built.act ?? requestAct(built);
    if (built.plan?.recipe) body.recipe = built.plan.recipe;
    if (built.plan?.contactAction) body.request.contactAction = built.plan.contactAction;
    // Her edit of the words the desk writes itself (the panel shows them from the desk's preview) goes as the job's prompt.
    if (built.deskPrompt) body.prompt = built.deskPrompt;
    body.ratingSet = RATING_SET;
    // While she is testing (her answer of 1 December), the desk also draws every saved variation of the workflow beside
    // this picture, for her rating page; the chat shows this one.
    if (everyVariation === true) {
        body.variations = 'all';
        body.comparisonRequested = true;
    }
    return body;
}

/** Whether the user enabled comparison variations in Setup, Scene pictures. */
export const everyVariationOn = st => st?.imagePicture?.everyVariation === true;

// ---------- the records on the reply, per swipe ----------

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

// Each swipe keeps a list of pictures, one record per picture number (her words of 5 December: drawing an image on a
// response must not replace an existing image). A chat from before kept one record, which reads as a one-item list and is
// written as a list on its next save.
const listOf = v => (Array.isArray(v) ? v : v ? [v] : []).filter(r => r && typeof r === 'object');
const byNumber = (a, b) => (Number(a.number) || 0) - (Number(b.number) || 0);
const sameNumber = (a, b) => (a?.number ?? null) === (b?.number ?? null);

/** Write one swipe's list of pictures: in that swipe_info slot, and in extra when that swipe is showing. An empty list takes the key off. */
function writeSwipe(message, swipe, list) {
    const info = Array.isArray(message.swipe_info) ? message.swipe_info[swipe] : null;
    if (info && typeof info === 'object') {
        if (!info.extra || typeof info.extra !== 'object') info.extra = {};
        if (list.length) info.extra[PICTURE_KEY] = structuredClone(list); else delete info.extra[PICTURE_KEY];
    }
    if (swipeOf(message) === swipe) {
        if (list.length && (!message.extra || typeof message.extra !== 'object')) message.extra = {};
        if (list.length) message.extra[PICTURE_KEY] = list; else if (message.extra) delete message.extra[PICTURE_KEY];
    }
}

/**
 * Store a picture record on the swipe it belongs to, in place of the record with the same number or added to that swipe's
 * list. The list is read from the message at the moment of storing, so two pictures finishing on one reply both stay.
 * Returns the record, or null when the swipe is gone or was edited (the record is dropped).
 */
export function storePicture(message, record) {
    if (!message || !record?.target || !stillThere(message, record.target)) return null;
    const v = { ...record, swipe: record.target.swipe };
    writeSwipe(message, v.swipe, [...onSwipe(message, v.swipe).filter(r => !sameNumber(r, v)), v].sort(byNumber));
    return v;
}

/** Take one picture of the showing swipe off a reply, by its number, from the message and from that swipe's own copy. Returns whether it was there. */
export function removePicture(message, number = null) {
    const v = pictureOf(message, number);
    if (!v) return false;
    writeSwipe(message, v.swipe, onSwipe(message, v.swipe).filter(r => !sameNumber(r, v)));
    return true;
}

/** The pictures kept on one swipe of a message, showing or not, in number order. */
function onSwipe(message, swipe) {
    const info = Array.isArray(message?.swipe_info) ? message.swipe_info[swipe]?.extra?.[PICTURE_KEY] : null;
    if (info) return listOf(info).filter(r => r.swipe === swipe).sort(byNumber);
    return swipeOf(message) === swipe ? picturesOf(message) : [];
}

/** The pictures of a message's showing swipe, in number order (a record copied from another swipe does not count). */
export function picturesOf(message) {
    return listOf(message?.extra?.[PICTURE_KEY]).filter(v => v.swipe === swipeOf(message)).sort(byNumber);
}

/** One picture of a message's showing swipe by its number, or the newest when no number is given; null when there is none. */
export function pictureOf(message, number = null) {
    const list = picturesOf(message);
    return (number == null ? list.at(-1) : list.find(v => sameNumber(v, { number }))) || null;
}

const isReplyMessage = m => m && !m.is_user && !m.is_system;

/** Every record in the chat, on any swipe: [{ index, swipe, record }]. */
export function allPictures(chat = []) {
    const out = [];
    chat.forEach((m, index) => {
        if (!isReplyMessage(m)) return;
        const seen = new Set();
        const add = (swipe, record) => {
            const key = `${swipe}|${record.number ?? ''}`;
            if (!seen.has(key)) { out.push({ index, swipe, record }); seen.add(key); }
        };
        for (const record of picturesOf(m)) add(record.swipe, record);
        (Array.isArray(m.swipe_info) ? m.swipe_info : []).forEach((info, swipe) => {
            for (const r of listOf(info?.extra?.[PICTURE_KEY])) if (r.swipe === swipe) add(swipe, r);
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
        builtPrompt: built.builtPrompt || null, summary: built.summary, pov: built.pov || 'third', act: built.act ?? body?.request?.act ?? null, adult: built.adult || null, plan: built.plan || null, warnings: built.warnings || [], body,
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
export function faceFixJob(record, { photo, face = null, names = [], seed = Math.floor(Math.random() * 2 ** 31) }) {
    if (!record?.jobId || record.state !== 'done') throw new PictureError('This picture is not finished on the desk, so there is no face to fix yet.');
    if (!photo) throw new PictureError('That person has no face pick or face view yet, so there is no face to fix from.');
    const request = { job: 'edit', fromJob: record.jobId, fromFile: 0, refs: [photo], names: [...new Set(names.filter(Boolean))], pov: record.pov === 'first' ? 'first' : 'third' };
    if (Number.isInteger(face)) request.face = face;
    // A fresh seed each time, so fixing the same face again gives another try (with none, the desk drew its saved seed every time).
    return { source: 'ri', function: 'edit', seed, request };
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
 * The words a redraw starts from: the prompt the Desk drew from when it wrote its own (the one-person Krea route builds its
 * words from the scene), else the saved request's prompt.
 */
export function redrawWords(record) {
    const sent = String(record?.receipt?.promptAsSent || '').trim();
    const asked = String(record?.body?.request?.prompt || '').trim();
    return sent && sent !== asked ? sent : asked;
}

/** Replay the saved scene. An edited prompt keeps its seed; unchanged words get a new draw. */
export function recoveryRedraw(record, words, newSeed) {
    const source = record?.body;
    if (!source?.request?.prompt) throw new PictureError('This picture has no saved scene request. Open See the prompt to build one.');
    const shown = redrawWords(record);
    if (shown !== String(source.request.prompt).trim()) {
        // The Desk wrote these words itself, so an edit goes to it as the job's own prompt, which it draws from in their place.
        const changed = String(words ?? '').trim() !== shown;
        const { variations, prompt: _earlier, ...body } = source;
        return { ...body, ...(record.sceneRecipe ? { recipe: record.sceneRecipe, variation: record.sceneVariation ?? null } : {}),
            seed: changed ? (source.seed ?? record.seed) : newSeed, ...(changed ? { prompt: String(words).trim() } : {}) };
    }
    const edited = revisePicture({ ...source.request, seed: source.seed }, words);
    const changed = edited.prompt !== source.request.prompt;
    let scene = source.request.scene;
    // Older saved scenes can carry nude intent in the prompt alone.
    const person = scene?.people?.length === 1 ? scene.people[0] : null;
    const original = source.request.prompt.replace(/\b(?:(?:not|never|without)\s+(?:fully\s+)?(?:nude|naked|unclothed|undressed)|nude[- ](?:colou?r(?:ed)?|makeup|lipstick|dress|heels|shoes|underwear))\b/gi, '');
    if (person && person.nude == null && /\b(?:nude|naked|unclothed|undressed|no (?:clothes|clothing)|wearing nothing)\b/i.test(original)) {
        scene = { ...scene, people: [{ ...person, nude: true }] };
    }
    const { variations, ...body } = source;
    return { ...body, ...(record.sceneRecipe ? { recipe: record.sceneRecipe, variation: record.sceneVariation ?? null } : {}),
        seed: changed ? (source.seed ?? record.seed) : newSeed,
        request: { ...source.request, scene, prompt: edited.prompt, boxes: edited.boxes } };
}

/** Keep flat snapshots, one per completed desk job, including the request and receipt for that version. */
export function comparePictures(current, other, selectOther = false) {
    const { versions, ...shown } = current;
    const { versions: unused, ...candidate } = other;
    const picked = selectOther ? candidate : shown;
    const choices = new Map(pictureVersions(current).map(v => [v.jobId, v]));
    choices.set(shown.jobId, shown);
    choices.set(candidate.jobId, candidate);
    choices.delete(picked.jobId);
    return { ...picked, versions: [...choices.values()] };
}

export function pictureVersions(record) {
    if (Array.isArray(record.versions)) return record.versions;
    const old = record.fixedFrom;
    if (!old?.jobId || !old.pictureUrl || record.jobId === old.jobId) return [];
    // Before the viewer kept versions, a face edit carried the original URL and job ID
    // beside the original scene request. Retrieve that job's actual receipt when opened.
    return [{ ...record, jobId: old.jobId, pictureUrl: old.pictureUrl, receipt: null, fixedFrom: null,
        versionLabel: 'Original', keepForTraining: false }];
}

export function pendingComparison(record) {
    return record?.pendingComparison
        || (record?.pendingAreaEdit ? { ...record.pendingAreaEdit, kind: 'area' } : null);
}

function withoutPending(record) {
    const { pendingComparison: current, pendingAreaEdit: legacy, ...rest } = record;
    return rest;
}

function comparisonSource(message, original) {
    if (!stillThere(message, original.target)) return null;
    const shown = onSwipe(message, original.target.swipe).find(r => sameNumber(r, original));
    if (!shown) return null;
    const versions = pictureVersions(shown);
    const source = [shown, ...versions].find(v => v.jobId === original.jobId);
    return source ? { shown, versions, source } : null;
}

/** Store the acknowledged job on its source version, even when a different swipe or version is showing. */
export function setPendingComparison(message, original, jobId, comparison = null) {
    const at = comparisonSource(message, original);
    if (!at) return null;
    const { shown, versions, source } = at;
    const pending = pendingComparison(source);
    if (comparison ? pending : pending?.jobId !== jobId) return null;
    const updated = withoutPending(source);
    if (comparison) updated.pendingComparison = { ...comparison, jobId };
    return storePicture(message, source === shown ? updated
        : { ...shown, versions: versions.map(v => v === source ? updated : v) });
}

/** Attach the finished alternative without changing the version the reader selected while it drew. */
export function savePictureComparison(message, original, comparison, result) {
    const at = comparisonSource(message, original);
    if (!at) return null;
    const { shown, source } = at;
    const pending = pendingComparison(source);
    if (pending && pending.jobId !== result.jobId) return null;
    const base = withoutPending(source);
    const { body, kind, name } = comparison;
    const { jobId, pictureUrl } = result;
    const receipt = result.receipt || {};
    const version = kind === 'face' ? keepFaceFix(base, { jobId, pictureUrl, name }, { fixed: true })
        : { ...base, jobId, pictureUrl, fixedFrom: null };
    const candidate = {
        ...version,
        receipt: pictureReceipt(kind === 'area' ? { ...receipt, request: body.request } : receipt),
        keepForTraining: false, versionLabel: kind === 'face' ? 'Fixed face' : 'Area edit',
    };
    if (kind === 'redraw') {
        Object.assign(candidate, { body, prompt: body.request.prompt, seed: body.seed,
            edited: base.edited || body.request.prompt !== base.body?.request?.prompt, versionLabel: 'Redraw' });
    }
    const compared = comparePictures(source === shown ? base : shown, candidate);
    compared.versions = compared.versions.map(v => v.jobId === base.jobId ? withoutPending(v) : v);
    return storePicture(message, compared);
}

export function pictureReceipt(rc = {}) {
    return { model: rc.model ?? null, recipe: rc.recipe?.name || rc.recipe?.id || rc.recipe || null,
        ...(rc.request?.region ? { areaEdit: { fromJob: rc.request.fromJob, region: rc.request.region, prompt: rc.request.prompt } } : {}),
        variation: rc.variation?.name || rc.variation?.id || rc.variation || null,
        untested: rc.untested ?? rc.people?.untested ?? rc.casting?.untested ?? null,
        notes: [...new Set([...(rc.notes || []).map(note => typeof note === 'string' ? note : note?.text),
            ...(rc.people?.notes || []), ...(rc.casting?.notes || [])].filter(Boolean))],
        function: rc.function, graphHash: rc.graphHash, stack: rc.stack, photos: rc.photos, seed: rc.seed, promptAsSent: rc.promptAsSent };
}

/**
 * Send one picture job and keep what happened on the swipe it was drawn for. live(message) is the same reply in the
 * chat as it is now, or null when that chat is no longer open. A swipe that is gone or was edited drops the picture.
 * An unreachable desk leaves the record waiting with the job kept, so the retry loop sends it unchanged; a desk that
 * has no workflow for the request (422) or any other failure is final and said plainly. When this picture was asked for
 * again meanwhile (a redraw in place, keeping its number), this answer is not kept and comes back with state 'superseded'.
 * Another picture on the same swipe is a separate record and is left alone. Returns the stored record, or null when it
 * was dropped.
 */
export async function sendPicture({ address, message, record, draw = drawOnDesk, follow = followOnDesk, live = m => m, onNote, fetchImpl, now = Date.now() }) {
    const at = () => live(message);
    let base = storePicture(at() || message, { ...record, state: 'sent', triedAt: now, error: null });
    if (!base) return null;
    // A redraw or a view change of this picture while this job ran is newer; this job's answer never replaces it.
    const newer = m => { const cur = onSwipe(m, base.swipe).find(r => sameNumber(r, base)); return !!cur && (cur.askedAt || 0) > (base.askedAt || 0); };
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
            sceneRecipe: rc.recipe?.id || null, sceneVariation: rc.variation?.id || null, receipt: pictureReceipt(rc) });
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
        // A reply with several pictures carries one token each, in number order.
        const tokens = picturesOf(m).filter(r => r.state === 'done').map(tokenOf).filter(token => !String(m.mes || '').includes(token));
        if (!tokens.length) continue;
        prompt[i] = { ...m, mes: `${m.mes || ''}\n\n${tokens.join('\n\n')}` };
        added += tokens.length;
    }
    return added;
}

/** The receipt's lines in plain words: what drew it and every rule that shaped it, with its source. No score. */
const ADULT_DECIDED = Object.freeze({ picture: 'your choice for this picture', chat: 'this chat\'s setting', agent: 'the shot call\'s reading' });

export function receiptLines(record = {}) {
    const lines = [];
    const plan = record.plan || {};
    const rc = record.receipt || {};
    lines.push(['Drawn with', rc.graphHash ? rc.recipe : [record.modelLabel || record.model, record.workflow || rc.recipe].filter(Boolean).join(', ')]);
    if (rc.graphHash) lines.push(['Desk graph', rc.graphHash]);
    if (rc.areaEdit) {
        const { fromJob, prompt, region } = rc.areaEdit;
        lines.push(['Edited area', `${region.width} by ${region.height} pixels at ${region.x}, ${region.y}`], ['Edited from', fromJob], ['Requested change', prompt]);
    }
    if (rc.photos) lines.push(['Reference photos', rc.photos.join(', ') || 'None']);
    if (record.receipt?.variation) lines.push(['Variation', record.receipt.variation]);
    if (rc.function || record.functionId) lines.push(['Function', rc.function || record.functionId]);
    const shot = [record.shot, record.shape, record.size?.join(' by ')].filter(Boolean).join(', ');
    if (shot) lines.push(['Shot', shot]);
    lines.push(['View', POV_WORDS[record.pov] || POV_WORDS.third]);
    // What the shot call read from the reply, and who decided adult or not (her ask of 1 December: the variables on the receipt).
    const sa = record.shotAnswer;
    if (sa) {
        lines.push(['Camera', [sa.shot, sa.camera].filter(Boolean).join(', ')]);
        if (sa.action) lines.push(['Together', sa.action]);
        if (record.pov === 'first' && sa.viewerParts?.length) lines.push(['You see of yourself', sa.viewerParts.join(', ')]);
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
            else if (o.from === 'earlier') lines.push([`${o.name} wears`, `${o.text}, carried from an earlier reply`]);
            else if (o.leftOut) lines.push([`${o.name} wears`, `nothing: the shot call read nudity in this reply, so ${o.leftOut} was left out`]);
            else if (o.from === 'sheet') lines.push([`${o.name} wears`, `${o.text}, from the character sheet (the reply's record has none)`]);
            if (o.condition) lines.push([`${o.name}'s condition`, o.condition]);
        }
    }
    if (record.adult) lines.push(['Adult scene', `${record.adult.on ? 'yes' : 'no'}, ${ADULT_DECIDED[record.adult.source] || ADULT_DECIDED.agent}`]);
    if (plan.untested || record.receipt?.untested) lines.push(['Untested', 'Your ratings have not covered this pairing on this method yet.']);
    if (plan.beforeLora) lines.push(['Before LoRA', 'Drawn from photos until a LoRA exists.']);
    const loras = rc.stack?.loras || record.loras;
    if (loras?.length) lines.push(['LoRAs', loras.map(l => `${l.file || l.trigger}${l.strength != null ? ` at ${l.strength}` : ''}`).join('; ')]);
    if (rc.stack) {
        lines.push(['Model files', (rc.stack.models || []).join(', ')]);
        for (const pass of rc.stack.samplers || []) lines.push(['Sampling', Object.entries(pass).map(([k, v]) => `${k} ${v}`).join(', ')]);
    } else if (record.settings) lines.push(['Settings', Object.entries(record.settings).filter(([, v]) => v !== null && typeof v !== 'object').map(([k, v]) => `${k} ${v}`).join(', ')]);
    if ((rc.seed ?? record.seed) != null) lines.push(['Seed', String(rc.seed ?? record.seed)]);
    lines.push(['Prompt', record.edited ? 'edited by you' : 'as RI built it']);
    for (const n of record.receipt?.notes || []) lines.push(['Desk note', n]);
    return { lines, rules: plan.rules || [] };
}
