// A picture starts from the selected reply and swipe. Picture shot reads the saved scene, picks framing and action,
// and returns the shot facts. The extension selects a workflow and builds its prompt from the scene and character sheets.
// Image Desk stores the finished file. The swipe keeps the request and receipt so redraws and retries can reuse them.
import { buildImagePrompt, plainWords, pictureToken, reviseImagePrompt } from './prompt-builder.js';
import { workflowFor } from './template-resolve.js';
import { deskJob, drawOnDesk, followOnDesk } from './desk-client.js';
import { revisionOf, swipeOf } from '../memory/fold.js';

export const PICTURE_KEY = 'ri_picture';
/** The routing job the shot call runs under (routing.js JOBS and RECOMMENDED_CHAINS). */
export const SHOT_JOB = 'shot';
export const RETRY_MS = 60 * 1000;
/** The comparison set used by the desk for phone pictures. */
export const RATING_SET = 'phone-pictures';

export class PictureError extends Error {}

// ---------- the fixed vocabulary of the shot call ----------

// The framing and shape vocabulary shared with model-profiles.json.
export const SHOTS = Object.freeze(['close', 'medium', 'wide', 'full_body', 'pov']);
export const SHAPES = Object.freeze(['portrait', 'square', 'landscape', 'cinema']);
// Camera choices for scene pictures and character sheets.
export const CAMERAS = Object.freeze(['eye level', 'slightly from above', 'from above', 'slightly from below', 'from below', 'from the side', 'over the shoulder', 'from behind']);
export const PLACES = Object.freeze(['left', 'middle', 'right']);
export const CONTACTS = Object.freeze(['apart', 'touching']);
export const SHOT_DEFAULTS = Object.freeze({ shot: 'medium', camera: 'eye level', adult: false, action: '', place: 'middle', contact: 'apart' });

// ---------- point of view ----------

/** The words the Picture panel's switch shows. */
export const POV_WORDS = Object.freeze({ third: 'Third person', first: 'Your eyes' });

// ---------- one tap, or the prompt first ----------

/** The current chat can override the default setting for opening the prompt before drawing. */
export function promptFirstOn(st = {}, cs = null) {
    const chat = cs?.imagePicture?.promptFirst;
    if (chat === true || chat === false) return chat;
    return st?.imagePicture?.promptFirst === true;
}

// ---------- people as codes ----------

const NOUNS = { female: 'woman', male: 'man' };
const escapeRe = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const tidy = s => String(s ?? '').replace(/\s+/g, ' ').replace(/\s+([,.;])/g, '$1').trim();

/** Identify each subject with a code and a noun such as "P1, woman". */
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
// Take six messages from the preceding three exchanges, trimmed to 1,200 characters each.
export const EARLIER_MESSAGES = 6;
const EARLIER_CHARS = 1200;

// ---------- what the reply's own record lacks ----------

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

/** Replace each shot person code with its noun, including possessives. */
function uncode(text, codes = [], keepUnknown = false) {
    let s = String(text ?? '');
    for (const c of [...codes].sort((a, b) => b.code.length - a.code.length)) {
        // A model sometimes writes the code in lower case ("looking at p2").
        s = s.replace(new RegExp(`\\b${c.code}['']s\\b`, 'gi'), `the ${c.noun}'s`).replace(new RegExp(`\\b${c.code}\\b`, 'gi'), `the ${c.noun}`);
    }
    return (keepUnknown ? s : s.replace(/\b[Pp]\d+\b/g, '')).replace(/\s+/g, ' ').trim();
}

// The shot call's answer budget. routing.js adds room for reasoning.
export const SHOT_TOKENS = 400;

/** The answer's schema: every field required, so strict providers accept it; readShot() still gives a default for anything missing. */
export function shotSchema(codes = []) {
    const person = { type: 'object', additionalProperties: false, required: ['code', 'action', 'expression', 'gaze', 'place', 'contact'], properties: {
        code: { type: 'string', enum: codes.length ? codes.map(c => c.code) : ['P1'] },
        action: { type: 'string', description: 'What this person is doing, as a few words that follow "is", such as "handing her a mug"; in an adult moment, the sex act, position and contact in plain words.' },
        expression: { type: 'string', description: 'The look on the face of this person in this moment, as the expression and what the face does, such as "an angry expression, brows drawn together and jaw clenched" or "laughing hard with his mouth wide open", or an empty string when the face is not shown.' },
        gaze: { type: 'string', description: 'Where this person looks, such as "looking straight into the camera", "looking up into the camera", "looking down at the table" or "looking at the woman beside him", or an empty string when the eyes are not shown.' },
        place: { type: 'string', enum: [...PLACES] },
        contact: { type: 'string', enum: [...CONTACTS] },
    } };
    const value = { type: 'object', additionalProperties: false, required: ['shot', 'shape', 'camera', 'action', 'contactAction', 'adult', 'people'], properties: {
        shot: { type: 'string', enum: [...SHOTS] },
        shape: { type: 'string', enum: [...SHAPES] },
        camera: { type: 'string', enum: [...CAMERAS] },
        action: { type: 'string', description: 'What the people do together, as a few words that follow "are", such as "talking across the table", or an empty string; in an adult moment, the sex act and position in plain words.' },
        contactAction: { type: 'string', enum: ['hug', 'other', 'none', 'unknown'], description: 'Use hug for two clothed people embracing each other in this frame, other for another kind of contact, none when apart, and unknown when the action or clothing is unclear.' },
        adult: { type: 'boolean' },
        people: { type: 'array', items: person },
    } };
    return { name: 'picture_shot', strict: true, value };
}

// The standing instructions stay the same on every tap (prompt assembly standard: a stable opening); the people, scene
// and reply follow in the user turn.
export const SHOT_SYSTEM = [
    'You choose the camera for one still picture of a moment in a story.',
    'Frame the moment the reply ends on. The scene record gives the people and their current situation. The people listed for the picture are its only subjects. Read the newest reply and the earlier messages for context and expression.',
    `shot is one of: close (head and shoulders), medium (half body), wide (the whole setting), full_body (head to feet), pov (through the eyes of someone in the scene).`,
    'shape is portrait, square, landscape or cinema; pick what the shot needs.',
    `camera is one of: ${CAMERAS.join(', ')}.`,
    'For each person code, give what that person is doing as a few words that follow "is" (such as "handing her a mug"), where they stand in the frame (left, middle or right), and contact: touching when their body touches another person in this moment, else apart.',
    'For each person code, give the look on their face, read from what the reply says they feel, as the expression and what the face does (such as "an angry expression, brows drawn together and jaw clenched", "a drowsy, weary expression, heavy-lidded eyes half closed" or "laughing hard with his mouth wide open"), or an empty string when the face is not shown.',
    'For each person code, give a gaze action and target, such as "looking up into the camera", "looking down at the table" or "looking toward P2". Use the target person code when looking at someone in the scene. Keep a visible face distinct from looking into the camera. In first person the camera is the viewer. Give an empty string when the eyes are closed or hidden.',
    'Use the shared action only when the visible people are doing it together. Give a few words that follow "are", such as "talking across the table". Use an empty string if the action belongs to one person. Put that action on the corresponding person instead.',
    'Set contactAction to hug when the picture shows two clothed people embracing each other. Use other for different contact, none for people apart, and unknown when clothing or contact is unclear.',
    'adult is true only when the moment shows sex or nudity between adults.',
    'When adult is true, write the shared action and each person\'s action as an explicit photo caption would, the way the image model was trained: name the sex act, the position and where the bodies touch in plain words, such as "having sex in the missionary position", "his penis penetrating her from behind", "riding him in the cowgirl position" or "his hands gripping her hips". Never soften it to words like "being intimate" or "making love".',
    'Use the person codes exactly as given. Write no names.',
    'Answer with the JSON the schema asks for.',
].join('\n');

/**
 * The shot call gets the subject codes and nouns, scene facts and newest reply with
 * every name replaced by its code. Returns { system, user, schema, codes }.
 */
export function shotRequest({ people = [], reply = '', scene = {}, otherNames = [], earlier = [], outfits = [], personFacts = [] } = {}) {
    const codes = peopleCodes(people);
    const coded = t => codedText(t, codes, otherNames);
    const facts = [['Place', scene.where || scene.place], ['Time', scene.time || scene.when], ['Weather', scene.weather], ['Surroundings', scene.environment]]
        .map(([k, v]) => [k, coded(Array.isArray(v) ? v.join(', ') : typeof v === 'object' && v ? v.v : v)]).filter(([, v]) => v);
    const last = (t, max) => (t.length > max ? `...${t.slice(-max).replace(/^\S*\s/, '')}` : t);
    const text = last(coded(reply), REPLY_CHARS);
    // Include three prior exchanges in order and replace names with person codes.
    const before = earlier.slice(-EARLIER_MESSAGES).map(m => `${m.user ? 'Your message' : 'Reply'}: ${last(coded(m.text), EARLIER_CHARS)}`).filter(l => !/:\s*$/.test(l));
    const wearing = codes.map((c, i) => [c.code, coded(String(outfits[i] || '').trim())]).filter(([, o]) => o);
    const positions = codes.map((c, i) => {
        const facts = personFacts[i] || {};
        const parts = [['Location', facts.location], ['Action', facts.doing], ['Holding', facts.holding], ['Physical condition', facts.condition]]
            .map(([label, v]) => v && `${label}: ${coded(v)}`).filter(Boolean);
        return parts.length ? `${c.code}, ${parts.join('. ')}.` : '';
    }).filter(Boolean);
    const user = [
        `People in the picture: ${codes.length ? codes.map(c => `${c.code}, ${c.noun}`).join('; ') : 'none'}.`,
        wearing.length ? `Wearing now: ${wearing.map(([c, o]) => `${c}, ${o}`).join('; ')}.` : '',
        facts.length ? `Scene: ${facts.map(([k, v]) => `${k}: ${v}`).join('. ')}.` : '',
        before.length ? `Earlier messages, oldest first:\n${before.join('\n')}` : '',
        `Newest reply:\n${text}`,
        positions.length ? `At the end of this reply, the scene tracker recorded:\n${positions.join('\n')}\nFrame the people listed above and use their recorded positions and actions for the shot.` : '',
    ].filter(Boolean).join('\n\n');
    return { system: SHOT_SYSTEM, user, schema: shotSchema(codes), codes, tokens: SHOT_TOKENS };
}

const oneOf = (list, v, fallback) => (list.includes(v) ? v : fallback);
// A place left out: one person in the middle, two left and right, three left, middle and right, then the middle.
const placeByOrder = (i, n) => (n === 1 ? 'middle' : n === 2 ? ['left', 'right'][i] : PLACES[i] || 'middle');
const words = (v, max = 120) => tidy(typeof v === 'string' ? v : '').slice(0, max);

/**
 * Read the shot call's answer against its schema. A missing or out-of-list field takes its default, and
 * `defaults` names every field that did. Each person code the request sent gets an entry, in that order.
 */
export function readShot(answer, codes = []) {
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
    const gazeTargets = codes.map((c, i) => {
        if (!codes.some(other => other !== c && other.noun === c.noun)) return c;
        const place = oneOf(PLACES, given.find(p => p?.code === c.code)?.place, placeByOrder(i, codes.length));
        return { ...c, noun: `${c.noun} ${place === 'middle' ? 'in the middle' : 'on the ' + place}` };
    });
    const people = codes.map((c, i) => {
        const p = given.find(x => x && x.code === c.code) || {};
        const place = oneOf(PLACES, p.place, null);
        const contact = oneOf(CONTACTS, p.contact, null);
        if (!place) defaults.push(`${c.code}.place`);
        if (!contact) defaults.push(`${c.code}.contact`);
        if (typeof p.action !== 'string') defaults.push(`${c.code}.action`);
        if (typeof p.expression !== 'string') defaults.push(`${c.code}.expression`);
        if (typeof p.gaze !== 'string') defaults.push(`${c.code}.gaze`);
        return { code: c.code, action: words(uncode(p.action, codes)), expression: words(uncode(p.expression, codes)), gaze: words(uncode(p.gaze, gazeTargets, true)), place: place || placeByOrder(i, codes.length), contact: contact || SHOT_DEFAULTS.contact };
    });
    // Replace person codes in the shot response with the corresponding nouns.
    const contactAction = pick('contactAction', ['hug', 'other', 'none', 'unknown'], 'unknown');
    // The shared action follows "The two people are". A model that means "no shared action" sometimes writes the word instead of
    // leaving it empty.
    const shared = words(uncode(a.action, codes));
    const action = /^(none|nothing|n\/?a|unknown|no shared action|not applicable)\.?$/i.test(shared) ? '' : shared;
    return { shot, shape, camera, adult, action, contactAction, people, defaults };
}

// ---------- adult or not: her override ----------

/** Read the chat setting for automatic, always-on or always-off adult routing. */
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

// Show a setup gap before sending a cast the desk cannot draw.
export const DESK_GAPS = Object.freeze({
    tooMany: 'Nothing was drawn: the image desk draws at most four people in one picture, and this reply has more than four.',
    noLikeness: 'Nothing was drawn: nobody in this reply has a LoRA, and not everyone has a face photo and a full-body photo, so the image desk has no way to draw them as they look.',
});

const RULES = {
    names: { text: 'The shot call reads recent messages and scene facts with character names replaced by codes. The image prompt uses descriptions.', source: 'Image prompt builder' },
    tap: { text: 'Nothing draws by itself; a picture draws on your tap, on your desktop only.', source: 'Picture action' },
    shotWait: { text: 'Picture shot uses your configured text model. The default route waits for the desktop.', source: 'Shot routing settings' },
    loraAlone: { text: 'With a matching LoRA and face photo, the desk can draw one character on Krea 2 Turbo when that workflow is configured. The default prompt uses Z-Image Base.', source: 'Single character adapter workflow' },
    regional: { text: 'Two people with their own LoRAs, standing apart, draw by Regional LoRA QKV on Z-Image Turbo.', source: 'Two-person regional workflow' },
    regions: { text: 'Three or four people, or two where one has no LoRA, draw by Regional LoRA QKV on Z-Image Turbo in one region each from the left: each LoRA in its own person\'s region, and anyone without one from their look line in theirs. This workflow is marked untested.', source: 'Mixed-cast regional workflow' },
    touchingPair: { text: 'Two people touching draw on FLUX 3 full with layout boxes, then the face repaint.', source: 'Reference-based contact workflow' },
    bcHug: { text: 'A clothed hug between these two people draws from their approved face photos on Krea.', source: 'Configured two-face Krea contact workflow' },
    acHug: { text: 'This pair uses the contact workflow with separate face references.', source: 'Configured two-person contact workflow' },
    groupPhotos: { text: 'FLUX 3 full places each person from their face and full-body photos. The next pass repaints each face from their own photo.', source: 'Reference-based group workflow' },
    adult: { text: 'The shot call identified an adult scene and selected the configured adult workflow for two.', source: 'Adult pair workflow' },
    adultNone: { text: 'The selected cast uses the closest available workflow for this adult scene.', source: 'Adult scene routing' },
    nearest: { text: 'No workflow covers this pairing yet, so it draws with the nearest method and is marked untested.', source: 'Picture workflow selection' },
    beforeLora: { text: 'A persona or main character with photos and no LoRA draws from their photos on FLUX 3 fast, marked before LoRA, until a LoRA exists.', source: 'Reference-based single character workflow' },
    keptFace: { text: 'A side character with a kept face draws from their photos on FLUX 3 fast.', source: 'Saved face workflow' },
    words: { text: 'A side character with no photos draws from their look line on Z-Image Turbo.', source: 'Description-based character workflow' },
    outfit: { text: 'Each person wears what the Characters card says for this reply, with hidden clothes left out; with no outfit on this reply, what the reply states as the shot call read it, else the sheet\'s outfit.', source: 'Reply and character sheet' },
    povFirst: { text: 'Your eyes: the picture is what your persona sees, so your persona is not one of the people drawn.', source: 'Point of view' },
    noScore: { text: 'The image desk keeps the finished picture for review.', source: 'Picture review' },
};

/**
 * The people a plan reads, from resolved sheets (sheets.js resolve): name, kind, LoRA id, photo count and whether the
 * sheet is the persona. `photos` counts the face and body photos the builder sends.
 */
export function planPerson(sheet, { persona = false } = {}) {
    const photos = ['face', 'body'].filter(v => sheet?.photos?.[v]?.file).length;
    return { name: sheet?.name || '', kind: persona ? 'persona' : sheet?.kind || 'side', lora: sheet?.lora || null, letter: letterOf(sheet?.lora), photos, facePhoto: sheet?.photos?.face?.file || null };
}

/**
 * Which extension function, job and model draw this picture, from who is present, the shot call's contact and adult
 * flag, and the point of view. Returns { functionId, job, model, people, untested, beforeLora, gap, rules: [{ text, source }] }.
 * people is the planned people in order (with the persona left out in first person).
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
    // A cast of at least three with an identity LoRA uses one region per person.
    const regions = () => plan({ functionId: 'group', job: touch ? 'interaction' : 'group', model: 'zimage_turbo_bf16', untested: true }, RULES.regions, RULES.nearest);
    if (drawn.length >= 3 && drawn.some(hasBase)) return regions();
    if (drawn.length === 2 && !touch && drawn.every(hasBase) && !shot.adult) {
        const matched = pairLetters === 'AC' || pairLetters === 'BC';
        return plan({ functionId: 'group', job: 'group', model: 'zimage_turbo_bf16', untested: !matched }, RULES.regional, ...(matched ? [] : [RULES.nearest]));
    }
    if (drawn.length === 2 && touch && everyonePhotos && !shot.adult) {
        const matched = pairLetters === 'AC';
        return plan({ functionId: 'interaction', job: 'interaction', model: 'flux3', untested: !matched }, RULES.touchingPair, ...(matched ? [] : [RULES.nearest]));
    }
    // The fallback uses boxed references when everyone has photos and a regional recipe when a Base adapter is available.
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

// Each framing includes only the body parts it can show.
const SHOWS = { close: [], medium: ['chest'], pov: ['chest'], wide: ['chest', 'groin'], full_body: ['chest', 'groin'] };
const partOf = w => (/nipple|breast/i.test(w) ? 'chest' : /pubic|penis|vulva|labia/i.test(w) ? 'groin' : null);

/**
 * Include configured anatomy wording for the parts visible in this shot.
 */
export function nudeWordsFor(person, shot = {}, profiles = null) {
    const shows = shot.camera === 'from behind' ? [] : SHOWS[shot.shot] || [];
    const practice = profiles?.practice;
    const words = (person.sex === 'male' ? practice?.adultMale : practice?.herBody?.[person.lora]?.nudeOnly) || [];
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
        // This reply's Characters card first, then what the shot call read from the reply when the card had none,
        // then the sheet's outfit.
        const onCard = Array.isArray(card.outfit) ? card.outfit.length : card.outfit;
        const outfit = onCard ? card.outfit : said.outfit || r.outfit || '';
        const outfitFrom = onCard ? (card.outfitCarried ? 'earlier' : 'card') : said.outfit ? 'reply' : r.outfit ? 'sheet' : '';
        const person = { name: r.name, aliases: r.aliases || [], noun: r.noun || NOUNS[r.sex] || 'person', sex: r.sex || 'unknown', look: r.look || '', lookShort: r.lookShort || '', outfitFrom,
            heightCm: r.heightCm ?? null, heightBand: r.heightBand ?? null, toneTag: r.toneTag || '', outfit,
            // In an adult moment the shot call's explicit action leads; the Characters card is written for the tray and stays mild.
            doing: (shot.adult ? said.action || card.doing : card.doing || said.action) || '', expression: said.expression || '', gaze: said.gaze || '',
            holding: card.holding || '', location: card.location || '', condition: card.condition || said.condition || '', position: said.place === 'middle' ? 'centre' : said.place, refs };
        if (r.lora) person.lora = r.lora;
        // Her ruling of 5 December: when the shot call reads nudity in this reply, the picture is drawn nude, over any outfit the
        // tracker recorded; the receipt names the outfit left out.
        const trackedOutfit = Array.isArray(card.outfit) ? card.outfit.map(item => typeof item === 'string' ? item : item?.item || item?.name || item?.text || '').filter(Boolean).join(', ') : String(card.outfit || '').trim();
        const clearWardrobe = onCard && !/^(?:none|unknown|n\/?a|(?:entirely |fully |completely )?(?:nude|naked|unclothed|undressed)|nothing|no (?:clothes|clothing))\.?$/i.test(trackedOutfit);
        if (shot.adult) {
            if (clearWardrobe) person.outfitLeftOut = trackedOutfit;
            person.nude = true;
            person.nudeWords = nudeWordsFor({ sex: person.sex, lora: r.lora }, shot, profiles);
            person.outfit = '';
        }
        return person;
    });
}

/**
 * The builder's scene for a reply: the place and time of the reply's own record, else what the shot call read from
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
 * Where a picture's people and their clothes came from, for the receipt: who is present (the scene record, or names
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
    // First person frames the picture through the eyes of the persona.
    if (pov === 'first') framing = 'pov';
    else if (framing === 'pov') framing = SHOT_DEFAULTS.shot;
    const camera = shot.defaults?.includes('camera') || (pov === 'first' && shot.camera === 'over the shoulder') ? '' : shot.camera;
    const cameraWords = camera === 'eye level' ? 'shot at eye level' : camera ? `shot ${camera}` : '';
    return { framing, shape: SHAPES.includes(shot.shape) ? shot.shape : undefined, action: shot.action || '', camera: cameraWords };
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

/** Apply an edited prompt while preserving the plan and point of view. */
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
    if (built.plan?.recipe) body.recipe = built.plan.recipe;
    if (built.plan?.contactAction) body.request.contactAction = built.plan.contactAction;
    // Her edit of the words the desk writes itself (the panel shows them from the desk's preview) goes as the job's prompt.
    if (built.deskPrompt) body.prompt = built.deskPrompt;
    body.ratingSet = RATING_SET;
    // When comparisons are enabled, the desk also draws saved variations for the comparison set.
    if (everyVariation === true) {
        body.variations = 'all';
        body.comparisonRequested = true;
    }
    return body;
}

/** Whether the user enabled comparison draws in Scene pictures setup. */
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
    if (shot) return `Waiting for the text model to frame the picture${reason ? `: ${reason}` : ''}. Drawing starts when the model answers`;
    const where = String(address || '').replace(/^https?:\/\//, '');
    return `Waiting for the image desk${where ? ` at ${where}` : ''}${reason ? `: ${reason}` : ''}. It draws when the desk answers`;
}

/** Capture the receipt facts from the submitted request. */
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

/** Build a job that redraws one selected face from its approved reference. */
export function faceFixJob(record, { photo, face = null, names = [], seed = Math.floor(Math.random() * 2 ** 31) }) {
    if (!record?.jobId || record.state !== 'done') throw new PictureError('This picture is not finished on the desk, so there is no face to fix yet.');
    if (!photo) throw new PictureError('That person has no face pick or face view yet, so there is no face to fix from.');
    const request = { job: 'edit', fromJob: record.jobId, fromFile: 0, refs: [photo], names: [...new Set(names.filter(Boolean))], pov: record.pov === 'first' ? 'first' : 'third' };
    if (Number.isInteger(face)) request.face = face;
    // A fresh seed each time, so fixing the same face again gives another try (with none, the desk drew its saved seed every time).
    return { source: 'ri', function: 'edit', seed, request };
}

/**
 * Return the linked identity slot for a finished picture of one character.
 */
export function trainLetter(record, sheets = []) {
    const drawn = record?.plan?.people || [];
    if (record?.state !== 'done' || !record.jobId || drawn.length !== 1) return null;
    const s = sheets.find(x => x.name === drawn[0].name);
    return s?.letter || String(s?.lora || '').match(/^character-([abc])$/i)?.[1]?.toUpperCase() || null;
}

/** Apply the selected version and keep the original available in the record. */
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

/** The text token sent in later replies for a shown picture. */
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
    // Show the shot facts and where the adult flag came from.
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
    // Where the scene's facts came from when the reply's record lacked them.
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
    if (plan.untested || record.receipt?.untested) lines.push(['Untested', 'This pairing uses an untested workflow.']);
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
