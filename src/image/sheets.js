// IG4: character sheets. Every person RI draws has one sheet: a plain description of how they look, their height, their
// approved photos by view, her face and body picks, and their LoRA once one exists. The scene picture (IG6) reads the
// sheet through sheetPeople(), and LoRA training (IG5) starts from it.
//
// Her rulings this file follows (DECISIONS): nothing is drawn without her tap (27 November); she alone judges pictures and
// every picture goes to her rating page (29 and 30 November), so no code here ranks, passes or holds a picture; the sheet
// lives in RI's settings and the photos stay on the desk, the phone keeping only file names and addresses (O10, 28
// November); "Z-Image portrait, Krea sheet" for a new character (30 November); her IG4 answers of 30 November: "treat
// character C as Persona A", no ChatGPT in the extension, Keep face yes, and both kinds of sheet for a side character's
// first uploads (the FLUX kind waits for its desk workflow, see the ticket).
//
// Paths considered (AGENTS.md): the look line is the one part that needs model output, and the capture call after a reply
// already reads the exchange, so capture writes it inside its own call (capture.js lookRequest) and no call is added.
// The significance test, heights, the look rules, the upload size rules and every desk job body are code.
//
// Pure: runs in node (tests/t_sheets.js). The person page is sheets-page.js.
import { BANDS, TYPICAL_CM, personHeight, plainWords, screenBody, shortLook } from './prompt-builder.js';
// The desk calls load on first use: desk-client.js registers its Setup page when a page is present, which reads the model
// profiles, and capture.js imports this file, so a static import would add that read to every page that loads capture.
const drawOnDesk = (...a) => import('./desk-client.js').then(m => m.drawOnDesk(...a));
const followOnDesk = (...a) => import('./desk-client.js').then(m => m.followOnDesk(...a));

export const SHEET_FUNCTION = 'new_character_sheet';
export const KINDS = Object.freeze({ character: 'Character', persona: 'Persona', side: 'Side character' });
// The sheet's views. The first four are the eye-level views the new character workflow draws today (model-profiles.json
// new_character, steps 2 to 5), in its order. Her ruling of 30 November adds high-angle (camera above) and low-angle
// (camera below) views with the person looking up, down, to each side and back over the shoulder, in varied poses, worded
// per each model's creator. Those views have no step on the desk yet, so the person page shows each as a gap (her answer:
// a view the desk can't make shows as a gap). Their words follow the Krea 2 identity edit's own form, the one the desk's
// sheet steps use ("Show the person from the photo, {description}, ..."; the card's single-person restage), so a desk step
// can take them as written; another model's wording comes from its creator when a workflow for it is added.
export const VIEWS = Object.freeze([
    { id: 'facefront', label: 'Face, front', ref: 'face', angle: 'eye level', desk: true },
    { id: 'facethreequarter', label: 'Face, three-quarter', ref: 'face_three_quarter', angle: 'eye level', desk: true },
    { id: 'faceprofile', label: 'Face, profile', ref: 'face_profile', angle: 'eye level', desk: true },
    { id: 'fullfront', label: 'Full front', ref: 'body', angle: 'eye level', desk: true },
    { id: 'highup', label: 'From above, looking up', ref: 'high_up', angle: 'high angle', desk: false,
      words: 'seen from a high angle with the camera above, tilting the head back to look up toward the camera, standing with one hand resting on the hip' },
    { id: 'highdown', label: 'From above, looking down', ref: 'high_down', angle: 'high angle', desk: false,
      words: 'seen from a high angle with the camera above, looking down at the floor, seated with the elbows on the knees' },
    { id: 'lowup', label: 'From below, looking up', ref: 'low_up', angle: 'low angle', desk: false,
      words: 'seen from a low angle with the camera below, looking up past the camera, standing with the arms folded' },
    { id: 'lowdown', label: 'From below, looking down', ref: 'low_down', angle: 'low angle', desk: false,
      words: 'seen from a low angle with the camera below, looking down into the camera, leaning forward with both hands on a railing' },
    { id: 'lowleft', label: 'From below, looking left', ref: 'low_left', angle: 'low angle', desk: false,
      words: 'seen from a low angle with the camera below, the head turned to look to the left, walking mid-stride' },
    { id: 'highright', label: 'From above, looking right', ref: 'high_right', angle: 'high angle', desk: false,
      words: 'seen from a high angle with the camera above, the head turned to look to the right, kneeling on one knee' },
    { id: 'overshoulder', label: 'Back, over the shoulder', ref: 'over_shoulder', angle: 'eye level', desk: false,
      words: 'seen from behind at eye level, looking back over the left shoulder toward the camera, standing with the weight on one leg' },
]);
/** A view's request in the Krea 2 identity edit's form, for a desk step to take as written. */
export const viewWords = (view, description) => `Show the person from the photo, ${description}, ${view.words}. Keep the exact face and identity of the person from the photo.`;
// Claude's default, hers to change on the person page (the ticket's Create look criterion).
export const CANDIDATES_DEFAULT = 4;
export const CANDIDATES_MAX = 8;
// Upload sizes (design 6.3 and 6.6): a side character's reference photo is at least 800 px on its short side (Claude's
// default, her answer 12 of 29 November); for A, B, C and her personas the training-set sizes apply.
export const SIDE_MIN_PX = 800;
export const TRAIN_AS_IS_PX = 768;
export const TRAIN_MIN_PX = 250;

/**
 * Characters A, B and C: their LoRA ids (model-profiles.json loras), the photos their desk workflows use (make_api.py
 * photo(): the face and full-body photos in ComfyUI's input folder) and their look lines as her ratings drew them
 * and their look lines in her words, from the briefs she pasted on 1 December (DECISIONS 2026-12-01, "Her characters in
 * her words"): A has blue-gray eyes, long thick wavy ash-blond hair past his shoulders, often in partial braids, a short
 * ash-blond and light brown beard and mustache, and is 6'6" (198 cm); B has hazel-green eyes, thick medium-length naturally
 * wavy dark brown hair and short dark stubble; C is 5'2" (157 cm) with warm brown eyes and no freckles. C's look keeps her
 * hair and eyes only, since her photos or her LoRA carry her body, and it names no hair colour, since her LoRA or photos
 * draw her (her answer on C's hair, 1 December). A and B carry no build words: she picked the plain wording over the build
 * wording for both on 3 December, and her note on A's picture drawn with them reads "crazy overly muscular build". toneTag is her skin tone tag for pictures only (her words of 1 December:
 * "purely tags used only for the model generation"), never a story fact. heightCm sets each person's height band and the eye-line between
 * two people.
 */
export const HELD = Object.freeze({
    A: { letter: 'A', lora: 'character-a', sex: 'male', noun: 'man', heightCm: 198, toneTag: 'Nordic', photos: { face: 'Character A face.png', body: 'Character A full body.png' },
        look: 'a man in his thirties, tall, with blue-gray eyes, long thick wavy ash-blond hair past his shoulders in partial braids and a short ash-blond and light brown beard and mustache' },
    B: { letter: 'B', lora: 'character-b', sex: 'male', noun: 'man', toneTag: 'Mediterranean', photos: { face: 'Character B face.png', body: 'Character B full body.png' },
        look: 'a man in his thirties, tall, with hazel-green eyes, thick medium-length naturally wavy dark brown hair and short dark stubble' },
    C: { letter: 'C', lora: 'character-c', sex: 'female', noun: 'woman', heightCm: 157, toneTag: 'British Isles', photos: { face: 'Character C face.png', body: 'Character C full body.png' },
        look: 'warm brown eyes and long thick wavy hair', hairAndEyesOnly: true },
});
export const LETTERS = Object.keys(HELD);

export const foldName = s => String(s ?? '').toLocaleLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const tidy = s => String(s ?? '').replace(/\s+/g, ' ').replace(/\s+([,.;])/g, '$1').replace(/^[\s,;]+|[\s,;]+$/g, '').trim();
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const nameRe = (n, flags = 'iu') => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(n)}(?![\\p{L}\\p{N}])`, flags);

// ---------- the store ----------

/** The sheets block of RI's settings, made once: { version, sheets: { id: sheet }, links: { key: id }, candidates }. */
export function sheetStore(st) {
    const s = st.imageSheets && typeof st.imageSheets === 'object' ? st.imageSheets : (st.imageSheets = {});
    if (!s.sheets || typeof s.sheets !== 'object') s.sheets = {};
    if (!s.links || typeof s.links !== 'object') s.links = {};
    if (!Number.isInteger(s.candidates)) s.candidates = CANDIDATES_DEFAULT;
    s.version = 1;
    return s;
}

/** A sheet's id: a card or persona by its avatar, a side character by story and name. */
export const sheetId = ({ kind, avatar = '', story = '', name = '' }) => (kind === 'side' ? `side:${story}:${foldName(name)}` : `${kind}:${avatar || foldName(name)}`);

/** A new sheet record. Only what she or capture sets is stored; a linked letter supplies the rest (resolve). */
export function newSheet({ kind = 'side', name, aliases = [], avatar = '', story = '', letter = null, now = Date.now() }) {
    if (!KINDS[kind]) throw new Error(`A sheet is for a ${Object.keys(KINDS).join(', ')}.`);
    if (!String(name || '').trim()) throw new Error('A sheet needs the person\'s name.');
    return { id: sheetId({ kind, avatar, story, name }), kind, name: String(name).trim(), aliases: [...new Set(aliases.map(a => String(a).trim()).filter(Boolean))],
        avatar, story, letter: LETTERS.includes(letter) ? letter : null, noun: '', sex: '', heightCm: null, heightBand: null, toneTag: '', look: '', lookShort: '',
        edited: {}, photos: {}, facePick: null, bodyPick: null, lora: null, loraOffer: false, significance: null, lookAsked: false, kept: false,
        training: [], candidates: [], views: {}, created: now, changed: now };
}

/** The sheet with its linked letter filled in: a field she or capture set wins; the letter gives the rest. */
export function resolve(sheet) {
    if (!sheet) return null;
    const held = sheet.letter ? HELD[sheet.letter] : null;
    const pick = (k, fallback) => (sheet[k] !== null && sheet[k] !== undefined && sheet[k] !== '' ? sheet[k] : fallback);
    const look = held?.hairAndEyesOnly && !sheet.edited?.look ? hairAndEyes(pick('look', held.look)) : pick('look', held?.look || '');
    const out = { ...sheet, noun: pick('noun', held?.noun || ''), sex: pick('sex', held?.sex || ''), look, lora: pick('lora', held?.lora || null), heightCm: pick('heightCm', held?.heightCm ?? null), toneTag: pick('toneTag', held?.toneTag || '') };
    out.photos = { ...(held ? { face: { file: held.photos.face, from: 'album' }, body: { file: held.photos.body, from: 'album' } } : {}), ...approvedPhotos(sheet) };
    out.lookShort = sheet.lookShort || (look ? shortLook(look) : '');
    out.beforeLora = !out.lora && Object.keys(out.photos).length > 0;
    return out;
}

/** The photos she approved, by the prompt builder's view names (face, body, face_three_quarter, face_profile). */
export function approvedPhotos(sheet) {
    const out = {};
    for (const v of VIEWS) {
        const got = sheet?.views?.[v.id];
        if (got?.approved && got.photo) out[v.ref] = { file: got.photo, from: 'view', job: got.job };
    }
    if (!out.face && sheet?.facePick?.photo) out.face = { file: sheet.facePick.photo, from: 'face pick', job: sheet.facePick.job };
    if (!out.body && sheet?.bodyPick?.photo) out.body = { file: sheet.bodyPick.photo, from: 'body pick', job: sheet.bodyPick.job };
    return out;
}

/** C's look rule: only the clauses about hair and eyes stay (her photos or her LoRA carry her body). */
export function hairAndEyes(text) {
    const parts = String(text || '').split(/\s*,\s*|\s+with\s+|\s+and\s+(?=\S+\s+(?:\S+\s+)?(?:eyes|hair)\b)/i).map(p => tidy(p.replace(/^(?:with|and)\s+/i, ''))).filter(Boolean);
    const kept = parts.filter(p => /\b(hair|eyes?)\b/i.test(p)).map(p => p.replace(/^(?:a|an)\s+(?:woman|man|person)\b.*?\b(?=\w+\s+(?:eyes|hair)\b)/i, ''));
    return tidy(kept.join(' and ').replace(/\s+and\s+and\s+/g, ' and '));
}

/** Change a sheet's own fields; the ones she typed are marked hers, so a later capture leaves them. */
export function editSheet(sheet, changes, { by = 'her', now = Date.now() } = {}) {
    const allowed = ['look', 'lookShort', 'noun', 'sex', 'heightCm', 'heightBand', 'toneTag', 'aliases', 'lora', 'letter', 'name'];
    for (const [k, v] of Object.entries(changes || {})) {
        if (!allowed.includes(k)) throw new Error(`A sheet has no field ${k}.`);
        if (by !== 'her' && sheet.edited?.[k]) continue;
        if (k === 'heightCm') { const n = Number(v); sheet.heightCm = v === '' || v === null || !Number.isFinite(n) || n <= 0 ? null : Math.round(n); }
        else if (k === 'heightBand') sheet.heightBand = BANDS.includes(v) ? v : null;
        else if (k === 'sex') sheet.sex = ['female', 'male'].includes(v) ? v : '';
        else if (k === 'letter') sheet.letter = LETTERS.includes(v) ? v : null;
        else if (k === 'aliases') sheet.aliases = [...new Set((Array.isArray(v) ? v : String(v).split(',')).map(a => String(a).trim()).filter(Boolean))];
        else sheet[k] = typeof v === 'string' ? tidy(v) : v;
        if (by === 'her') (sheet.edited ||= {})[k] = true;
    }
    sheet.changed = now;
    return sheet;
}

/**
 * Whether a sheet linked to Character A, B or C carries its own look line, which replaces the look held for that letter (the one
 * her LoRA and ratings go with), so the page offers Use the trained look.
 */
export const ownLookOverHeld = sheet => !!(sheet?.letter && HELD[sheet.letter] && String(sheet.look || '').trim());

/** Use the trained look: her look line and its short form are cleared, and the edited marks with them, so resolve() falls back to the letter's held look. */
export function useTrainedLook(sheet, { now = Date.now() } = {}) {
    if (!ownLookOverHeld(sheet)) throw new Error('This sheet already uses the look held for its letter.');
    sheet.look = '';
    sheet.lookShort = '';
    if (sheet.edited) { delete sheet.edited.look; delete sheet.edited.lookShort; }
    sheet.changed = now;
    return sheet;
}

// ---------- heights ----------

/** A height a card, persona or her own entry states, in cm: "188 cm", "1.88 m", "6'2\"", "6 ft 2", "five foot six". */
export function heightFromText(text) {
    const s = String(text || '').toLowerCase();
    let m = s.match(/\b(1\d{2}|2[0-4]\d)\s*(?:cm|centimet(?:er|re)s?)\b/);
    if (m) return Number(m[1]);
    m = s.match(/\b([12])[.,](\d{1,2})\s*(?:m|met(?:er|re)s?)\b/);
    if (m) return Math.round(Number(`${m[1]}.${m[2]}`) * 100);
    m = s.match(/\b([4-7])\s*(?:'|’|ft|feet|foot)\s*(\d{1,2})?\s*(?:"|”|''|in|inch|inches)?(?![\w])/);
    const WORDS = { four: 4, five: 5, six: 6, seven: 7 };
    const INCH = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11 };
    if (!m) {
        const w = s.match(/\b(four|five|six|seven)\s*(?:foot|feet)(?:\s*(?:and\s*)?(one|two|three|four|five|six|seven|eight|nine|ten|eleven|\d{1,2}))?\b/);
        if (w) m = [w[0], WORDS[w[1]], w[2] ? INCH[w[2]] ?? Number(w[2]) : 0];
    }
    if (m) {
        const inches = Number(m[1]) * 12 + Number(m[2] || 0);
        if (Number(m[2] || 0) < 12) return Math.round(inches * 2.54);
    }
    return null;
}

/** The height a sheet gives the prompt builder: a number when one is set, else a band, else the band of its look line, else about average. */
export function heightOf(sheet) {
    const r = resolve(sheet);
    const h = personHeight({ heightCm: r.heightCm, heightBand: r.heightBand, look: r.look, sex: r.sex });
    return { ...h, typical: TYPICAL_CM[r.sex] ?? TYPICAL_CM.unknown };
}

// ---------- the prompt builder's person shape ----------

/**
 * Sheets as the people buildImagePrompt takes (prompt-builder.js: { name, aliases, noun, sex, look, lookShort, heightCm,
 * heightBand, outfit, doing, holding, makeup, position, refs, lora }). scene gives each person's outfit, doing, holding,
 * makeup and position for this picture, by name. refs are the face and body photos (approved views first, then her picks,
 * then a held character's album photos); allViews adds the other approved views.
 */
export function sheetPeople(sheets, scene = {}, { allViews = false } = {}) {
    return sheets.filter(Boolean).map(s => {
        const r = resolve(s);
        const here = scene[r.name] || Object.entries(scene).find(([k]) => [r.name, ...(r.aliases || [])].some(n => foldName(n) === foldName(k)))?.[1] || {};
        const refs = [];
        for (const view of ['face', 'body', ...(allViews ? ['face_three_quarter', 'face_profile'] : [])]) if (r.photos[view]?.file) refs.push({ view, file: r.photos[view].file });
        const person = { name: r.name, aliases: r.aliases || [], noun: r.noun || (r.sex === 'male' ? 'man' : r.sex === 'female' ? 'woman' : 'person'),
            sex: r.sex || 'unknown', look: r.look, lookShort: r.lookShort, heightCm: r.heightCm ?? null, heightBand: r.heightBand ?? null,
            outfit: here.outfit ?? '', doing: here.doing ?? '', holding: here.holding ?? '', makeup: here.makeup ?? '', position: here.position, refs };
        if (r.lora) person.lora = r.lora;
        // IG11: the persona is the viewer of a first-person picture (prompt-builder.js buildImagePrompt, pov).
        if (s.kind === 'persona') person.persona = true;
        return person;
    });
}

// ---------- which sheet a name belongs to ----------

/** The sheet for a name in a story: a linked card or persona first, then a side character of that story, by name or alias. */
export function sheetFor(store, name, { story = '', card = null, persona = null } = {}) {
    const k = foldName(name);
    if (!k) return null;
    const all = Object.values(store.sheets);
    const named = s => [s.name, ...(s.aliases || [])].some(n => foldName(n) === k);
    if (card && foldName(card.name) === k) return store.sheets[sheetId({ kind: 'character', avatar: card.avatar, name: card.name })] || null;
    if (persona && foldName(persona.name) === k) return store.sheets[sheetId({ kind: 'persona', avatar: persona.avatar, name: persona.name })] || null;
    return all.find(s => s.kind === 'side' && s.story === story && named(s)) || all.find(s => s.kind !== 'side' && named(s)) || null;
}

/**
 * Whether a resolved sheet is the chat's persona. The name matches, or the sheet is the persona's own sheet, or the
 * sheet draws the character the persona links: Character C and Persona A are one character (her answer, t_sheets).
 * A story that calls her by another name resolves to a side sheet, and the letter or the LoRA then says it is her.
 */
export function isPersonaSheet(sheet, { persona = null, personaSheet = null } = {}) {
    if (!sheet || !persona) return false;
    if (foldName(sheet.name) === foldName(persona.name)) return true;
    if (sheet.kind === 'persona') return true;
    const held = personaSheet ? resolve(personaSheet) : null;
    if (held?.letter && sheet.letter === held.letter) return true;
    if (held?.lora && sheet.lora && sheet.lora === held.lora) return true;
    return false;
}

/** Link the story's card or her persona to its sheet once: a letter (A, B or C) or its own sheet ('' for its own). */
export function linkSheet(store, { kind, avatar, name, letter = '', now = Date.now() }) {
    if (!['character', 'persona'].includes(kind)) throw new Error('Only a card or a persona is linked.');
    const id = sheetId({ kind, avatar, name });
    const sheet = store.sheets[id] || (store.sheets[id] = newSheet({ kind, name, avatar, now }));
    sheet.letter = LETTERS.includes(letter) ? letter : null;
    store.links[id] = sheet.letter || 'own';
    sheet.changed = now;
    return sheet;
}

// ---------- the significance test (DECISIONS 2026-11-25, image survey calls; 2026-11-26 review item 9) ----------

const SAID = '(?:said|says|asked|asks|replied|replies|answered|answers|whispered|whispers|muttered|mutters|called|calls|shouted|shouts|added|adds|told|tells|murmured|murmurs|snapped|snaps|laughed|laughs)';
const isReply = m => m && !m.is_user && !m.is_system;
const proseOf = m => String(m?.mes ?? '');

/** True when a paragraph has this person speak: a quotation and their name beside a speech verb, or "Name:" before it. */
export function speaksIn(text, names) {
    for (const para of String(text || '').split(/\n+/)) {
        if (!/["“”]/.test(para)) continue;
        for (const n of names.filter(Boolean)) {
            const e = escapeRe(n);
            const re = new RegExp(`(?<![\\p{L}\\p{N}])${e}(?![\\p{L}\\p{N}])\\s+(?:\\p{L}+\\s+)?${SAID}\\b|${SAID}\\s+(?:\\p{L}+\\s+)?${e}(?![\\p{L}\\p{N}])|^\\s*${e}\\s*:\\s*["“]`, 'iu');
            if (re.test(para)) return true;
        }
    }
    return false;
}

/** The scenes of a chat: each reply's scene number, a new scene after one that ended or when the place changes. */
export function sceneNumbers(chat, key) {
    const out = new Map();
    let n = 0, place = null, ended = false;
    for (let i = 0; i < chat.length; i++) {
        if (!isReply(chat[i])) continue;
        const tracker = chat[i]?.extra?.[key]?.tracker || {};
        const raw = tracker.scene?.place;
        const p = foldName(raw && typeof raw === 'object' && 'v' in raw ? raw.v : raw);
        if (n === 0 || ended || (p && place && p !== place)) n += 1;
        if (p) place = p;
        ended = !!tracker.sceneEnded;
        out.set(i, { scene: n, present: [].concat(tracker.scene?.present?.v ?? tracker.scene?.present ?? []).map(foldName) });
    }
    return out;
}

/**
 * Whether a person counts as significant, and by which path: 'scenes' (named and seen in a second scene), 'speaking'
 * (speaking in two replies), 'defined' (in a character card or World Info book: defined holds the books' entry keys and
 * titles, definedText the card's own text), 'kept' (her tap). null when none holds.
 */
export function significance(person, { chat = [], key = '', defined = [], definedText = '', kept = false } = {}) {
    const names = [person.name, ...(person.aliases || [])].filter(Boolean);
    if (kept) return { path: 'kept' };
    if (names.some(n => defined.some(d => foldName(d) === foldName(n)) || (definedText && nameRe(n).test(definedText)))) return { path: 'defined' };
    const scenes = sceneNumbers(chat, key);
    const seen = new Set(), spoke = new Set();
    for (const [i, { scene, present }] of scenes) {
        const prose = proseOf(chat[i]);
        if (names.some(n => present.includes(foldName(n)) || nameRe(n).test(prose))) seen.add(scene);
        if (speaksIn(prose, names)) spoke.add(i);
    }
    if (seen.size >= 2) return { path: 'scenes', scenes: [...seen].sort((a, b) => a - b) };
    if (spoke.size >= 2) return { path: 'speaking', replies: [...spoke] };
    return null;
}

export const PATH_WORDS = Object.freeze({ scenes: 'named and seen in a second scene', speaking: 'spoke in two replies', defined: 'in a character card or World Info book', kept: 'kept by you' });

/**
 * After a capture: every person record of the story that passes the test gets a side sheet (if it has none) marked for a
 * look line in the next capture, and is offered a LoRA (IG5). The story's card and her persona have their own sheets and
 * are left out. Returns the sheets newly marked.
 */
export function markSignificant(store, { records = [], chat = [], key = '', story = '', defined = [], definedText = '', skip = [], now = Date.now() }) {
    const marked = [];
    const out = new Set(skip.map(foldName));
    for (const r of records) {
        if (r.kind !== 'person' || ['retired', 'replaced', 'merged', 'suspect'].includes(r.status) || !String(r.subject || '').trim()) continue;
        if (out.has(foldName(r.subject))) continue;
        const id = sheetId({ kind: 'side', story, name: r.subject });
        const had = store.sheets[id];
        const pass = significance({ name: r.subject, aliases: r.aliases || [] }, { chat, key, defined, definedText, kept: !!had?.kept });
        if (!pass) continue;
        const sheet = had || (store.sheets[id] = newSheet({ kind: 'side', name: r.subject, aliases: r.aliases || [], story, now }));
        if (sheet.significance?.path === pass.path && (sheet.look || sheet.lookAsked)) continue;
        sheet.significance = { path: pass.path, at: now };
        sheet.loraOffer = true;
        if (!sheet.look) sheet.lookAsked = true;
        sheet.changed = now;
        marked.push(sheet);
    }
    return marked;
}

/** Her tap: keep a person, which passes the test at once. */
export function keepPerson(store, { name, aliases = [], story = '', now = Date.now() }) {
    const id = sheetId({ kind: 'side', story, name });
    const sheet = store.sheets[id] || (store.sheets[id] = newSheet({ kind: 'side', name, aliases, story, now }));
    sheet.kept = true;
    sheet.significance = { path: 'kept', at: now };
    sheet.loraOffer = true;
    if (!sheet.look) sheet.lookAsked = true;
    return sheet;
}

// ---------- the look line inside capture (capture.js) ----------

/** The people of a story the next capture writes a look line for: marked, with no look yet and none of hers. */
export function lookRequests(store, story = '') {
    return Object.values(store.sheets).filter(s => s.lookAsked && !s.look && !s.edited?.look && (s.kind !== 'side' || s.story === story))
        .map(s => ({ id: s.id, name: s.name, aliases: s.aliases || [] }));
}

/**
 * Store the looks a capture answer wrote, after code's own checks: only for a person who was asked, a look of 4 to 300
 * characters with every story name taken out, a sex of female, male or unknown, and a noun of one to three words. Her
 * edits stay as she wrote them. Returns { stored: [id], dropped: [{ name, why }] }.
 */
// A tone tag that names a colour is not kept (her word ban of 1 December says skin tone by ethnicity or region).
const TONE_COLOUR = /\b(pale|fair|light|dark|olive|tan|tanned|brown|black|white|pink|red|golden|ivory|ebony|caramel|honey|peach)\b/i;

export function applyLooks(store, answer, asked, { names = [], now = Date.now() } = {}) {
    const stored = [], dropped = [];
    for (const a of Array.isArray(answer) ? answer : []) {
        const who = asked.find(x => [x.name, ...(x.aliases || [])].some(n => foldName(n) === foldName(a?.name)));
        if (!who) { dropped.push({ name: String(a?.name || ''), why: 'not one of the people asked for' }); continue; }
        const sheet = store.sheets[who.id];
        if (!sheet || sheet.edited?.look) { dropped.push({ name: who.name, why: 'her own look line stays' }); continue; }
        const look = plainWords(String(a.look || ''), [...names, who.name, ...(who.aliases || [])]).slice(0, 300);
        if (look.length < 4) { dropped.push({ name: who.name, why: 'no look line in the answer' }); continue; }
        editSheet(sheet, { look }, { by: 'capture', now });
        if (['female', 'male'].includes(a.sex) && !sheet.edited?.sex) sheet.sex = a.sex;
        const noun = tidy(String(a.noun || '')).toLowerCase();
        if (noun && noun.split(/\s+/).length <= 3 && !sheet.edited?.noun) sheet.noun = noun;
        // Her skin tone tag for pictures (1 December): a few words, never a colour; her own tag stays.
        const tag = tidy(String(a.toneTag || ''));
        if (tag && tag.split(/\s+/).length <= 3 && !TONE_COLOUR.test(tag) && !sheet.edited?.toneTag && !sheet.toneTag) sheet.toneTag = tag;
        const cm = heightFromText(a.look);
        if (cm && !sheet.edited?.heightCm && sheet.heightCm == null) sheet.heightCm = cm;
        sheet.lookAsked = false;
        stored.push(sheet.id);
    }
    return { stored, dropped };
}

// ---------- the desk: Create look, the views, Use a picture ----------

/** The description the sheet's workflow gets: the look line with every story name taken out. */
export function description(sheet, names = []) {
    const r = resolve(sheet);
    const said = screenBody(plainWords(r.look, [r.name, ...(r.aliases || []), ...names])).text;
    // Her skin tone tag goes with the description, so a new portrait and its sheet views carry it (pictures only).
    const text = said && r.toneTag ? `${said}, ${r.toneTag} ethnicity` : said;
    if (!text) throw new Error(`${r.name} has no look line yet. Write one on this page, or let the next capture write it.`);
    return text;
}

const baseRequest = (sheet, names) => {
    const r = resolve(sheet);
    return { prompt: description(sheet, names), sex: r.sex || 'unknown', person: r.name, names: [...new Set([r.name, ...(r.aliases || []), ...names].filter(Boolean))] };
};

/** One portrait candidate's desk job: the portrait step alone at its own seed, one batch per Create look tap. */
export function portraitJob(sheet, { seed, batch, names = [] }) {
    return { source: 'ri', function: SHEET_FUNCTION, seed, request: { ...baseRequest(sheet, names), stage: 'portrait', batch } };
}

/** The four sheet views from one photo on the desk (her face pick, her upload or a kept face). */
export function viewsJob(sheet, photo, { names = [], everyVariation = false } = {}) {
    if (!photo) throw new Error('The sheet views start from a photo on the desk.');
    const body = { source: 'ri', function: SHEET_FUNCTION, seed: null, request: { ...baseRequest(sheet, names), stage: 'views', photo } };
    // While her testing setting is on, the desk adds its angle arms (fal and Anygles) for the high and low cells.
    if (everyVariation) body.variations = 'all';
    return body;
}

/** The seeds of one Create look tap: count different seeds from one start. */
export const seedsFor = (count, start) => Array.from({ length: Math.min(CANDIDATES_MAX, Math.max(1, Math.round(count) || CANDIDATES_DEFAULT)) }, (_, i) => start + i * 101);

/**
 * Which size rule an upload meets: { ok, use, words }. use is 'reference' (a side character's photo), 'as is' or 'restore'
 * (a training photo), or null when the photo is left out.
 */
export function uploadRule(kind, width, height) {
    const short = Math.min(Number(width) || 0, Number(height) || 0);
    if (kind === 'side') {
        return short >= SIDE_MIN_PX ? { ok: true, use: 'reference', words: '' }
            : { ok: false, use: null, words: `This photo is ${short} px on its short side. A side character's photo needs at least ${SIDE_MIN_PX} px, so the views keep the face. Pick a larger photo.` };
    }
    if (short >= TRAIN_AS_IS_PX) return { ok: true, use: 'as is', words: 'It joins the training photos as it is.' };
    if (short >= TRAIN_MIN_PX) return { ok: true, use: 'restore', words: `It is ${short} px on its short side, so the desk restores it before training.` };
    return { ok: false, use: null, words: `This photo is ${short} px on its short side. Training photos under ${TRAIN_MIN_PX} px are left out. Pick a larger photo.` };
}

/** A safe file name on the desk for an upload: the sheet's id and the time, never the person's name. */
export function uploadName(sheet, type = 'image/png', now = Date.now()) {
    const ext = /jpe?g/i.test(type) ? 'jpg' : /webp/i.test(type) ? 'webp' : 'png';
    let h = 0x811c9dc5;
    for (const ch of String(sheet.id)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
    return `sheet-${h.toString(16).padStart(8, '0')}-${now}.${ext}`;
}

/** The head box to show for the face crop, in pixels, with a margin: [x, y, w, h], from the desk's [y0, x0, y1, x1] on 0 to 1000. */
export function cropBox(box, width, height, margin = 0.35) {
    const [y0, x0, y1, x1] = box.map(Number);
    const bw = (x1 - x0) * width / 1000, bh = (y1 - y0) * height / 1000;
    const x = Math.max(0, x0 * width / 1000 - bw * margin), y = Math.max(0, y0 * height / 1000 - bh * margin);
    const w = Math.min(width - x, bw * (1 + 2 * margin)), h = Math.min(height - y, bh * (1 + 2 * margin));
    return [Math.round(x), Math.round(y), Math.round(w), Math.round(h)];
}

/** The picture index of each view in a finished views job, from its receipt's steps. */
export function viewFiles(receipt) {
    const files = receipt?.files || [];
    const out = {};
    for (const s of receipt?.steps || []) if (s.kind === 'draw' && s.files?.[0]) { const i = files.indexOf(s.files[0]); if (i >= 0) out[s.id] = i; }
    return out;
}

/**
 * Create look (pure apart from the desk calls it is handed): one portrait job per seed, each recorded on the sheet as it
 * goes, so a reload follows the same jobs. Resolves when every candidate has landed or failed. onChange hears each change.
 */
export async function createLook(sheet, { address, count, start, names = [], draw = drawOnDesk, onChange = () => {}, onNote = () => {}, now = Date.now() }) {
    const batch = `b${now.toString(36)}`;
    const seeds = seedsFor(count, start);
    sheet.candidates = seeds.map(seed => ({ seed, batch, state: 'sent', job: null, url: '', error: '' }));
    const bodies = seeds.map(seed => portraitJob(sheet, { seed, batch, names }));
    onChange(sheet);
    await Promise.all(sheet.candidates.map(async (c, i) => {
        try {
            const r = await draw(address, bodies[i], { onNote: (words, view) => { if (view?.id && !c.job) { c.job = view.id; onChange(sheet); } onNote(words); } });
            Object.assign(c, { state: 'done', job: r.job?.id || c.job, url: r.pictureUrl, error: '' });
        } catch (err) {
            Object.assign(c, { state: err?.unreachable ? 'waiting' : 'failed', error: err?.message || String(err) });
        }
        onChange(sheet);
    }));
    return sheet.candidates;
}

/** The sheet views from one photo: one job; each view lands on the sheet with its address, waiting for her approval. */
export async function makeViews(sheet, photo, { address, names = [], everyVariation = false, draw = drawOnDesk, onChange = () => {}, onNote = () => {}, from = null }) {
    const body = viewsJob(sheet, photo, { names, everyVariation });
    sheet.viewsJob = { state: 'sent', job: null, photo, from, error: '', arms: [] };
    onChange(sheet);
    const keepArms = ids => { if (ids?.length && !sheet.viewsJob.arms.length) sheet.viewsJob.arms = ids.map(job => ({ job, state: 'sent' })); };
    try {
        const r = await draw(address, body, { onNote: (words, view) => {
            if (view?.id && !sheet.viewsJob.job) sheet.viewsJob.job = view.id;
            keepArms(view?.extras);
            onChange(sheet); onNote(words);
        } });
        keepArms(r.extras);
        landViews(sheet, r);
    } catch (err) {
        Object.assign(sheet.viewsJob, { state: err?.unreachable ? 'waiting' : 'failed', error: err?.message || String(err) });
    }
    onChange(sheet);
    // The angle arms land on their own time (landArms); the views are hers to approve without waiting for them.
    return sheet;
}

/**
 * The desk's angle arms beside a views job (her testing setting): each finished arm puts its picture in the cell its
 * receipt names (testArm.view, highup or lowdown). The first arm to land fills an empty cell; another goes to its backups.
 */
export async function landArms(sheet, { address, follow = followOnDesk, onChange = () => {} }) {
    const arms = (sheet.viewsJob?.arms || []).filter(a => ['sent', 'waiting'].includes(a.state));
    await Promise.all(arms.map(async a => {
        try { landArm(sheet, a, await follow(address, a.job, {})); }
        catch (err) { Object.assign(a, { state: err?.unreachable ? 'waiting' : 'failed', error: err?.message || String(err) }); }
        onChange(sheet);
    }));
    return sheet;
}

/** One finished arm onto the sheet, in the cell its receipt names; a receipt with no cell is kept as done and lands nothing. */
export function landArm(sheet, arm, result) {
    const at = VIEWS.find(v => v.id === result.receipt?.testArm?.view);
    if (!at) { Object.assign(arm, { state: 'done', view: null }); return sheet; }
    const drawn = { job: result.job?.id || arm.job, index: 0, url: `${result.pictureUrl.replace(/\/\d+$/, '')}/0`, photo: null, approved: false, arm: result.receipt.testArm.model || '' };
    const old = sheet.views[at.id];
    if (!old?.job) sheet.views[at.id] = { ...drawn, backups: [] };
    else old.backups = [...(old.backups || []), drawn].slice(-6);
    Object.assign(arm, { state: 'done', view: at.id });
    return sheet;
}

/** Put a finished views job's pictures on the sheet; an earlier view she approved stays as her backup until she approves a new one. */
export function landViews(sheet, result) {
    const at = viewFiles(result.receipt);
    const base = result.pictureUrl.replace(/\/\d+$/, '');
    const id = result.job?.id || sheet.viewsJob?.job;
    for (const v of VIEWS) {
        if (!(v.id in at)) continue;
        const old = sheet.views[v.id];
        const backups = [...(old?.backups || []), ...(old?.job ? [{ job: old.job, index: old.index, url: old.url, photo: old.photo || null, approved: !!old.approved }] : [])].slice(-6);
        sheet.views[v.id] = { job: id, index: at[v.id], url: `${base}/${at[v.id]}`, photo: null, approved: false, backups };
    }
    Object.assign(sheet.viewsJob, { state: 'done', job: id, error: '' });
    return sheet;
}

/**
 * Her approval of one view: the picture becomes a photo on the desk (photos/from-job), which the sheet's references use.
 * fromJob is the desk call; the picture itself never comes to the phone.
 */
export async function approveView(sheet, viewId, { fromJob, on = true }) {
    const v = sheet.views[viewId];
    if (!v) throw new Error('That view has not been drawn yet.');
    if (on && !v.photo) v.photo = (await fromJob(v.job, v.index)).photo;
    v.approved = !!on;
    sheet.changed = Date.now();
    return v;
}

/** Her face pick from the candidates: the candidate's picture becomes the photo the views start from. */
export async function pickFace(sheet, candidate, { fromJob }) {
    if (candidate?.state !== 'done' || !candidate.job) throw new Error('That candidate has not landed yet.');
    const photo = (await fromJob(candidate.job, 0)).photo;
    sheet.facePick = { job: candidate.job, index: 0, seed: candidate.seed, photo, url: candidate.url };
    sheet.changed = Date.now();
    return sheet.facePick;
}

/**
 * Keep face (her answer of 30 November): a face she likes in a scene picture starts a side character's sheet. The picture
 * becomes a photo on the desk and the sheet's face pick; she confirms the face crop and makes the views from it.
 */
export async function keepFace(store, { name, story = '', job, index = 0, fromJob, now = Date.now() }) {
    const sheet = keepPerson(store, { name, story, now });
    const photo = (await fromJob(job, index)).photo;
    sheet.facePick = { job, index, photo, from: 'scene picture' };
    sheet.changed = now;
    return sheet;
}

/**
 * One key per album photo: Google Photos keeps some photos two to four times, as "name~2.jpg" to "name~4.jpg" (her note
 * of 30 November), so the copy marks and the extension are taken off and every copy has the same key.
 */
export const photoKey = name => String(name || '').toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/\s*~\s*\d+$/, '').trim();

/**
 * For A, B, C and her personas: an upload joins the sheet's photos and the person's training pool, and draws nothing. A
 * second copy of the same album photo is not added again; returns null for it.
 */
export function addTrainingPhoto(sheet, { photo, original = photo, use, width, height, now = Date.now() }) {
    const key = photoKey(original);
    if ((sheet.training || []).some(p => p.key === key)) return null;
    sheet.training = [...(sheet.training || []), { photo, key, original, use, width, height, at: now }];
    sheet.changed = now;
    return sheet.training;
}

/** Whether a photo she picks is a copy of one the sheet already holds (by its album name, copy marks taken off). */
export const isCopy = (sheet, original) => (sheet.training || []).some(p => p.key === photoKey(original)) || (sheet.uploads || []).some(u => u.key === photoKey(original));

/** Resume every job a sheet still waits on (a reload, or the desk answering again). Returns the sheets changed. */
export async function resumeSheet(sheet, { address, follow = followOnDesk, draw = drawOnDesk, names = [], everyVariation = false, onChange = () => {} }) {
    let changed = false;
    for (const c of sheet.candidates || []) {
        if (!['sent', 'waiting'].includes(c.state)) continue;
        try {
            const r = c.job ? await follow(address, c.job, {}) : await draw(address, portraitJob(sheet, { seed: c.seed, batch: c.batch, names }), {});
            Object.assign(c, { state: 'done', job: r.job?.id || c.job, url: r.pictureUrl, error: '' });
        } catch (err) {
            if (err?.status === 404) Object.assign(c, { job: null, state: 'waiting', error: err.message });
            else Object.assign(c, { state: err?.unreachable ? 'waiting' : 'failed', error: err?.message || String(err) });
        }
        changed = true;
        onChange(sheet);
    }
    const vj = sheet.viewsJob;
    if (vj && ['sent', 'waiting'].includes(vj.state)) {
        try {
            const r = vj.job ? await follow(address, vj.job, {}) : await draw(address, viewsJob(sheet, vj.photo, { names, everyVariation }), {});
            if (!vj.arms?.length && r.extras?.length) vj.arms = r.extras.map(job => ({ job, state: 'sent' }));
            landViews(sheet, r);
        } catch (err) {
            Object.assign(vj, err?.status === 404 ? { job: null, state: 'waiting', error: err.message } : { state: err?.unreachable ? 'waiting' : 'failed', error: err?.message || String(err) });
        }
        changed = true;
        onChange(sheet);
    }
    if (vj?.arms?.some(a => ['sent', 'waiting'].includes(a.state))) { await landArms(sheet, { address, follow, onChange }); changed = true; }
    return changed;
}
