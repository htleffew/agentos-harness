// IG8: the image prompt builder. Pure code, no model call (AGENTS.md: prefer code paths). It turns the scene fields
// capture already records (who is present, place, time, weather, each person's outfit, doing and holding) plus a shot
// (framing, shape, action, camera; IG6's tap call fills it) into the prompt for one model and one job, with that model's
// settings, size, negative, reference slots and layout boxes from src/image/model-profiles.json.
//
// Each model's wording follows its creator's prompting practice (her ruling of 29 November; the practice block of
// model-profiles.json). Code adds only:
// - story names stay out of image prompts (her rule): the names and aliases of everyone present and the scene's
//   properNouns are taken out of every field; a name that reaches a finished prompt through her own template, wildcard
//   or edit is a warning, never a refusal;
// - a model's own practice where her ratings call for one: Qwen-Image-Edit and HiDream exaggerate imperfection and
//   colour words (IG8 item 5, IG2), so on those two a look-line clause with such a word is dropped with a note, or
//   refused when `strict` is set (practice.exaggeration in model-profiles.json);
// - one block per person, then the scene line, then the background line;
// - each person's height as an absolute band, and relative wording with no figures for two or more (ticket item 6).
// Per-model wording lives in src/image/prompt-templates.js.
import { TEMPLATES } from './prompt-templates.js';
import { functionsOf, modelFor, profileFor, referenceLimit, resolveTemplate, workflowFor } from './template-resolve.js';
import { fillWildcards } from './wildcards.js';

export class ImagePromptError extends Error {
    constructor(message, details = {}) {
        super(message);
        this.name = 'ImagePromptError';
        this.details = details;
    }
}

// ---------- story names and model practice ----------

const FUNCTION_WORDS = new Set(['the', 'a', 'an', 'in', 'on', 'at', 'by', 'near', 'inside', 'outside', 'under', 'behind', 'beside', 'of', 'with',
    'and', 'his', 'her', 'their', 'its', 'one', 'two', 'three', 'some', 'late', 'early', 'old', 'small', 'large', 'dim', 'bright']);

const wordRe = term => new RegExp(`(^|[^a-z'-])${term.replace(/[-']/g, m => `\\${m}`)}(?=$|[^a-z'-])`, 'i');

/**
 * The look-line practice of one model: { words, swaps, source }, or null when the model has none.
 * From practice.exaggeration in model-profiles.json, which names the models it applies to (Qwen-Image-Edit and
 * HiDream, from her ratings: IG8 item 5, IG2). Every other model follows its creator.
 */
export function lookPractice(profiles, model) {
    const ex = profiles?.practice?.exaggeration;
    if (!ex || !(ex.models || []).includes(model)) return null;
    return { words: ex.words || [], swaps: (ex.swaps || []).map(s => [new RegExp(s.pattern, 'gi'), s.to]), source: ex.source };
}

/** The words of a list that a text uses, in list order. */
export function wordsIn(text, words = []) {
    const s = String(text || '');
    return words.filter(w => wordRe(w).test(s));
}

/** Fold to plain ASCII: accents dropped, curly quotes and dashes made plain. Used for variation names, the picture token and name matching. */
export function toAscii(text) {
    return String(text ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '')
        .replace(/[‘’‚′]/g, "'").replace(/[“”„″]/g, '"')
        .replace(/\s*[‐-―−]\s*/g, ', ').replace(/…/g, '...').replace(/[^\x20-\x7e]/g, ' ')
        .replace(/\s+/g, ' ').trim();
}

const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const tidy = s => String(s).replace(/\s+([,.;:])/g, '$1').replace(/([,;])(?:\s*[,;])+/g, '$1').replace(/^[\s,;.]+|[\s,;]+$/g, '').replace(/\s+/g, ' ').trim();
// A name as written and with its accents folded, so "Zoë" and "Zoe" both match.
const nameForms = n => [...new Set([String(n).trim(), toAscii(n)])].filter(Boolean);
const nameRe = (form, flags = 'i') => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(form)}(?![\\p{L}\\p{N}])`, `${flags}u`);

/** The story names a text carries, as listed. */
export function namesIn(text, names = []) {
    const s = String(text ?? '');
    return names.filter(n => n && nameForms(n).some(f => nameRe(f).test(s)));
}

/**
 * A free-text field with the names and aliases of everyone present and the scene's properNouns taken out (her rule:
 * story names stay out of image prompts); every other word stays as written.
 */
export function plainWords(text, names = []) {
    let s = String(text ?? '').replace(/\s+/g, ' ').trim();
    for (const n of [...names].filter(Boolean).sort((a, b) => b.length - a.length)) {
        for (const f of nameForms(n)) {
            s = s.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(f)}['’]s(?![\\p{L}\\p{N}])`, 'giu'), ' the ').replace(nameRe(f, 'gi'), ' ');
        }
    }
    // A fragment's opening article or preposition is lower-cased so it reads inside a sentence ("The tavern" becomes "the tavern").
    const words = s.split(/\s+/).filter(Boolean);
    if (words.length && FUNCTION_WORDS.has(words[0].replace(/[^A-Za-z]/g, '').toLowerCase())) words[0] = words[0].toLowerCase();
    // Removing a name can strand an article or a preposition ("the tavern in"); drop them.
    let joined = words.join(' ');
    for (let i = 0; i < 2; i += 1) joined = joined.replace(/\b(the|a|an|in|of|at|on|near|from|by|to|about|with)\s*(?=[,.;]|$)/gi, '');
    return tidy(joined.replace(/\b(the|a|an)\s+(the|a|an)\b/gi, '$2'));
}

/**
 * A look line for one model: names taken out, then the model's look practice (lookPractice) if it has one: its swaps,
 * then clauses (split at commas and at "with") that carry one of its words are dropped and reported; strict mode
 * throws instead.
 */
export function cleanLook(look, { names = [], strict = false, who = 'a person', practice = null } = {}) {
    let s = plainWords(look, names);
    if (!practice) return { text: s, dropped: [] };
    for (const [re, to] of practice.swaps) s = s.replace(re, to);
    const kept = [], dropped = [];
    for (const part of s.split(/\s*,\s*|\s+with\s+/i).filter(Boolean)) {
        const words = wordsIn(part, practice.words);
        if (words.length) dropped.push({ clause: part, words });
        else kept.push(part);
    }
    if (dropped.length && strict) {
        throw new ImagePromptError(`The look line of ${who} uses ${dropped.flatMap(d => d.words).map(w => `"${w}"`).join(', ')}, `
            + 'which this model draws exaggerated (her ratings, IG8 item 5).', { dropped });
    }
    return { text: tidy(dropped.length ? kept.join(', ') : s), dropped };
}

// ---------- her word ban on skin and body (her answers of 1 December) ----------

// Her words: ban "light", "blush", "rosy", "thick", "curvaceous" and "full figure", and colour words for skin or a body part,
// since they derail most models; skin tone is said by a tag for pictures (the sheet's toneTag). Her answer on reach: skin and
// body only, so hair, eyes, beards, clothes and the scene keep their words ("thick wavy hair", "a light blue dress").
const BODY_WORDS = 'skin|complexion|body|build|figure|frame|physique|waist|hips?|thighs?|legs?|arms?|breasts?|chest|nipples?|areolae?|backside|buttocks|bottom|belly|stomach|abs|shoulders?|cheeks?|lips|neck|torso';
const SKIN_COLOURS = 'pale|fair|light|dark|olive|tan|tanned|bronze|bronzed|brown|black|white|pink|rosy|red|ruddy|golden|porcelain|ivory|ebony|caramel|honey|creamy|milky|peachy?|sun-kissed|swarthy|blushing|blushed';
const BANNED_BODY = 'thick|curvaceous|blush|rosy|light';
// A colour or a banned word that describes the skin or a body part within the next two words, with a comma after it.
const BODY_SCREEN = new RegExp(`\\b(?:${SKIN_COLOURS}|${BANNED_BODY})\\b(?:\\s*,)?\\s*(?=(?:[a-z-]+\\s+){0,2}(?:${BODY_WORDS})\\b)`, 'gi');
// One adjective left before its body part with a comma between ("small, nipples" after "dark" goes) joins it again.
const LONE_ADJECTIVE = new RegExp(`(^|,\\s*)([a-z-]+),\\s+(?=(?:${BODY_WORDS})\\b)`, 'gi');
const SKIN_CLAUSE = new RegExp(`\\b(?:(?:${SKIN_COLOURS})[\\s-]+)+(?:skin|complexion)(?:\\s+tone)?\\b`, 'gi');
const FULL_FIGURE = /\b(?:full[- ]figured?|curvaceous)\b\s*,?\s*/gi;

/** Her word ban on one look line, body phrase or nude phrase: returns { text, dropped }. Hair, eyes and clothes are untouched. */
export function screenBody(text) {
    const dropped = [];
    const take = m => { dropped.push(m.replace(/^[,\s]+|[,\s]+$/g, '')); return ''; };
    let s = String(text ?? '');
    const before = s;
    s = s.replace(SKIN_CLAUSE, take).replace(FULL_FIGURE, take).replace(BODY_SCREEN, take);
    if (s !== before) s = s.replace(LONE_ADJECTIVE, '$1$2 ');
    // Tidy what a removal leaves: doubled spaces, a comma with nothing after it, and a "with" or "and" left hanging.
    s = s.replace(/\s{2,}/g, ' ').replace(/\s+,/g, ',').replace(/,\s*(?=,|$)/g, '').replace(/^\s*,\s*/, '')
        .replace(/\s+(?:with|and|of|in)\s*(?=,|$)/gi, '').replace(/,\s*(?=,|$)/g, '').trim();
    return { text: s, dropped: dropped.filter(Boolean) };
}

const FACE_PARTS = /\b(face|faced|jaw|jawline|nose|cheeks?|cheekbones|lips|mouth|chin|brows?|eyebrows|forehead|ears?)\b/i;
/** The short face description for reference models: the references show the face, so face-shape clauses go. */
export function shortLook(text) {
    const parts = String(text).split(/\s*,\s*|\s+with\s+/i).filter(Boolean);
    const kept = parts.filter((p, i) => i === 0 ? true : !FACE_PARTS.test(p) || /\b(eyes|hair|beard|moustache|mustache|glasses)\b/i.test(p));
    return tidy(kept.join(', '));
}

// ---------- heights (ticket item 6) ----------

// Typical adult height by sex, centimetres (approximate adult averages; the band is relative to these).
export const TYPICAL_CM = { female: 162, male: 175, unknown: 168 };
export const BANDS = ['very short', 'short', 'about average', 'tall', 'very tall'];
const BAND_OFFSET = { 'very short': -16, short: -9, 'about average': 0, tall: 9, 'very tall': 16 };
const HEIGHT_IN_LOOK = /\b(very tall|tall|towering|petite|very short|short(?=\s+(?:man|woman|person|stature|build|frame)))\b/i;

export function heightBand(cm, sex) {
    const d = Number(cm) - (TYPICAL_CM[sex] ?? TYPICAL_CM.unknown);
    return d <= -14 ? 'very short' : d <= -6 ? 'short' : d < 6 ? 'about average' : d < 15 ? 'tall' : 'very tall';
}

function bandFromLook(look) {
    const m = String(look).match(HEIGHT_IN_LOOK);
    if (!m) return null;
    const w = m[1].toLowerCase();
    return w === 'towering' ? 'very tall' : w === 'petite' ? 'short' : w;
}

export function personHeight(p) {
    const sex = ['female', 'male'].includes(p.sex) ? p.sex : 'unknown';
    if (Number.isFinite(Number(p.heightCm)) && Number(p.heightCm) > 0) return { band: heightBand(p.heightCm, sex), cm: Number(p.heightCm), source: 'number' };
    const band = BANDS.includes(p.heightBand) ? p.heightBand : bandFromLook(p.look) || 'about average';
    return { band, cm: (TYPICAL_CM[sex]) + BAND_OFFSET[band], source: p.heightBand ? 'band' : bandFromLook(p.look) ? 'look' : 'default' };
}

function bandWords(band, sex) {
    if (band === 'about average') return 'of about average height';
    return sex === 'female' ? `${band} for a woman` : sex === 'male' ? `${band} for a man` : band;
}

/** Relative wording for two people by handle, no figures (thresholds from v2.py height_phrase, inches to cm). */
export function heightPhrase(a, b) {
    const [short, tall] = a.cm <= b.cm ? [a, b] : [b, a];
    const d = tall.cm - short.cm;
    if (d < 10) return `${a.handle} and ${b.handle} are about the same height`;
    if (d <= 23) return `${short.handle}'s eyes are level with ${tall.handle}'s chin`;
    if (d <= 33) return `the top of ${short.handle}'s head reaches ${tall.handle}'s chin`;
    return `the top of ${short.handle}'s head reaches ${tall.handle}'s shoulder`;
}

// ---------- people ----------

const HAIR_COLOURS = ['black', 'brown', 'dark', 'blond', 'blonde', 'red', 'auburn', 'grey', 'gray', 'white', 'silver', 'burgundy', 'chestnut', 'copper', 'ginger', 'fair', 'light'];
const nounBase = noun => String(noun || 'the person').replace(/^(the|a|an)\s+/i, '');
const POSITIONS = {
    1: ['in the centre'],
    2: ['on the left', 'on the right'],
    3: ['on the left', 'in the middle', 'on the right'],
    4: ['on the far left', 'left of centre', 'right of centre', 'on the far right'],
};

function outfitText(outfit, names) {
    if (Array.isArray(outfit)) {
        return outfit.filter(o => o && (typeof o === 'string' || (o.worn !== false && !o.hidden)))
            .map(o => plainWords(typeof o === 'string' ? o : o.item, names)).filter(Boolean).join(', ');
    }
    return plainWords(outfit, names);
}

function handles(people) {
    const counts = {};
    for (const p of people) counts[p.base] = (counts[p.base] || 0) + 1;
    const used = new Set();
    return people.map((p, i) => {
        let h = `the ${p.base}`;
        if (counts[p.base] > 1) {
            const hair = p.look.match(/((?:[a-z]+(?:-[a-z]+)?\s+){1,4})hair\b/i);
            const colour = hair ? hair[1].toLowerCase().split(/\s+/).find(w => HAIR_COLOURS.includes(w)) || null : null;
            h = /\bbald\b/i.test(p.look) ? `the bald ${p.base}` : colour ? `the ${colour}-haired ${p.base}` : null;
            if (!h || used.has(h)) h = `the ${p.base} ${POSITIONS[people.length]?.[i] || `number ${i + 1}`}`;
        }
        used.add(h);
        return h;
    });
}

// A LoRA trigger is one plain token (letters, digits, underscore), so it is the one name-like token in the prompt.
const TRIGGER = /^[A-Za-z][A-Za-z0-9_]{1,31}$/;

/**
 * The person's LoRA for this model: the trigger from the person record (`loraTrigger`) or from the model profile's
 * LoRA entry for that character (`profile.loras[person.lora]`), and the LoRA file when the profile has one.
 */
function loraFor(p, profile, who, notes) {
    const entry = p.lora ? profile.loras?.[p.lora] : null;
    const trigger = p.loraTrigger || entry?.trigger || '';
    if (!trigger) return null;
    if (!TRIGGER.test(trigger)) throw new ImagePromptError(`The LoRA trigger of ${who} must be one word of letters, digits or underscores: "${trigger}".`);
    if (!entry) notes.push(`${profile.label} has no LoRA entry for ${who}; the trigger word is sent without a LoRA file.`);
    return { trigger, file: entry?.file || null, strength: entry?.strength ?? null, id: p.lora || null };
}

const plainNoun = noun => String(noun || 'the person').replace(/\s+/g, ' ').trim();

/**
 * A person's body in her own words for this model family (practice.herBody, DECISIONS 1 December: Character C and Persona A
 * carry it in every picture), as the clause the block takes; '' when the person has none or the family words it as a
 * sentence of its own.
 */
export function bodyWords(profiles, person, family) {
    const entry = person?.lora ? profiles?.practice?.herBody?.[person.lora] : null;
    const f = entry?.byFamily?.[family];
    return f?.form === 'clause' ? f.text : '';
}

function abdominalDetailVisible(person, outfit, doing, shot) {
    if (shot.framing === 'close' || /\bfrom behind\b/i.test(shot.camera || '')) return false;
    if (person.nude) return true;
    const visible = /\b(?:shirtless|bare[- ]chested|bare[- ]torsoed|(?:bare|exposed|visible) (?:abdomen|midriff|stomach|torso)|(?:abdomen|midriff|stomach|torso) (?:bare|exposed|visible))\b/i;
    if (visible.test(outfit) || visible.test(doing)) return true;
    // An open outer layer can still cover a closed shirt. Check each layer separately.
    const layers = outfit.toLowerCase().split(/\s*(?:,|\bover\b|\bunder(?:neath)?\b|\band\b|\bwith\b)\s*/);
    const garment = /\b(shirt|blouse|top|tee|sweater|jersey|tunic|hoodie|cardigan|coat|jacket|vest|dress|robe|bodysuit|armor|armour)\b/i;
    const torso = layers.filter(layer => garment.test(layer));
    if (!torso.length) return false;
    return torso.every(layer => {
        const opening = layer.replace(/\b(?:open|unbuttoned)[- ](?:collar(?:ed)?|neck(?:ed)?|cuffs?)\b|\b(?:collar|neck|cuffs?) (?:open|unbuttoned)\b/g, '');
        if (/\b(?:open|unbuttoned|unzipped|crop(?:ped)?)\b/.test(opening)) return true;
        const name = garment.exec(layer)[1];
        return new RegExp(`\\b(?:open(?:s|ing)?|unbutton(?:s|ing)?|unzip(?:s|ping)?|lift(?:s|ing)?|rais(?:e|es|ing))\\s+(?:his |her |their |the )?(?:[\\w-]+ ){0,2}${name}\\b`, 'i').test(doing);
    });
}

export function hideAbdominalDetail(words) {
    return words.replace(/(?:\s+and\s+|\s+with\s+)?(?:\b(?:a|an|his|her|their|softly|sharply|clearly|well|lightly|slightly|very|highly|prominent|defined|toned|visible|sculpted|muscular|chiseled|chiselled|ripped|washboard|tight)\b[- ]+)*(?:\babs\b|\babdominal muscles\b|\bsix[- ]pack\b)/gi, '')
        .replace(/,\s*,/g, ',').replace(/^\s*[,;]\s*|\s*[,;]\s*$/g, '').trim();
}

// The shot reader sometimes returns just the target. Keep the actor, gaze direction
// and target separate from the expression, and never turn mutual gaze into eye contact with the camera.
function gazePhrase(raw, actor, targets, names) {
    if (!raw) return '';
    const unclear = () => { throw new ImagePromptError(`The gaze for ${actor} needs a clear direction or target. Clarify where this person looks in the reply, then try Picture again.`); };
    let text = String(raw).trim().replace(/[.!]+$/, '');
    for (const target of targets) {
        for (const name of [target.name, ...(target.aliases || [])].filter(Boolean).flatMap(nameForms)) {
            text = text.replace(nameRe(name, 'gi'), target.label);
        }
    }
    const offCamera = targets.find(t => t.label === 'the camera');
    if (offCamera && !targets.some(t => t !== offCamera && t.base === offCamera.base)) {
        text = text.replace(new RegExp(`\\b(at|towards?|past) the ${escapeRe(offCamera.base)}\\b(?: on the (?:left|right)| in the middle)?`, 'gi'), '$1 the camera');
    }
    const bases = new Set(targets.map(t => t.base));
    for (const base of bases) {
        if (targets.filter(t => t.base === base).length > 1 && new RegExp(`\\b(?:at|towards?|past) the ${escapeRe(base)}(?:[.!]?$)`, 'i').test(text)) return unclear();
    }
    text = text.replace(/\b(at|towards?|past|above|below|behind|from)\s+(him|her|them)\b(?=\s*(?:$|[,.;]|and\b))/gi, (_, prep, pronoun) => {
        const sex = { him: 'male', her: 'female' }[pronoun.toLowerCase()];
        const others = targets.filter(t => !sex || t.sex === sex);
        if (others.length !== 1) return unclear();
        return `${prep} ${others[0].label}`;
    });
    if (namesIn(text, names).length || /\bP\d+\b/i.test(text)) return unclear();
    text = plainWords(text, names).replace(/^(?:he|she|they|the (?:man|woman|person))\s+(?:(?:is|are)\s+)?/i, '')
        .replace(/^looks?\b/i, 'looking').replace(/^gazes?\b/i, 'gazing').replace(/^glances?\b/i, 'glancing').replace(/^stares?\b/i, 'staring')
        .replace(/^(?:(?:his|her|their) )?(?:eyes?|gaze)\s+(?:(?:fixed|locked|glued|trained|resting|set)\s+)?on\s+/i, 'looking at ');
    if (/^(?:at|towards?|into|past|over|away|up|down|left|right|back|straight|ahead|out|to the|off[- ]camera)\b/i.test(text)) text = `looking ${text}`;
    if (!/^(?:looking|gazing|glancing|staring|watching|focusing|averting|meeting|following|tracking|squinting|peering|studying|glaring|eyeing|scanning|searching|holding|locking|keeping|casting|turning|lowering|raising|darting|narrowing|fixing)\s+\S/i.test(text)
        || /\b(?:at|towards?|into|past|from)\s*$/i.test(text)) return unclear();
    return text;
}

function prepare(people, { names, strict, refModel, profile, practice, profiles, shot, viewer }) {
    const notes = [];
    const prepped = people.map((p, i) => {
        const who = p.noun ? plainNoun(p.noun) : `person ${i + 1}`;
        const lora = loraFor(p, profile, who, notes);
        if (lora && names.some(n => n.toLowerCase() === lora.trigger.toLowerCase())) throw new ImagePromptError(`The LoRA trigger of ${who} is a story name; give the LoRA its own trigger word.`);
        const { text: lookKept, dropped } = cleanLook(p.look || '', { names, strict, who, practice });
        for (const d of dropped) notes.push(`Dropped "${d.clause}" from the look line of ${who}: ${profile.label} draws ${d.words.join(', ')} exaggerated (her ratings, IG8 item 5).`);
        // Her word ban on skin and body (1 December) on the look, the body words and the nude words; the tone tag says skin tone.
        const banned = [];
        const screen = t => { const r = screenBody(t); banned.push(...r.dropped); return r.text; };
        const outfit = outfitText(p.outfit, names), doing = plainWords(p.doing, names), holding = plainWords(p.holding, names);
        const turnsBack = /\b(?:over (?:the|her|his|their) shoulder|(?:look|glanc|turn)\w* back|turn\w* (?:her|his|their) head)\b/i.test([p.gaze, doing, people.length === 1 ? shot.action : ''].join(' '));
        const faceHidden = (/\bfrom behind\b/i.test(shot.camera || '') && !turnsBack)
            || /\b(?:face (?:is )?(?:hidden|buried)|(?:burying|hiding) (?:his|her|their) face)\b/i.test(doing);
        if (!faceHidden && p.gaze && /\b(?:eyes (?:are )?(?:shut|closed)|(?:closing|shutting) (?:his|her|their) eyes)\b/i.test(p.expression || '')) {
            throw new ImagePromptError(`The face of ${who} has closed eyes and a gaze direction. Clarify which applies in the reply, then try Picture again.`);
        }
        const visible = abdominalDetailVisible(p, outfit, [doing, people.length === 1 ? shot.action : ''].filter(Boolean).join(' '), shot);
        const visibleLook = text => visible ? text : hideAbdominalDetail(text);
        const lookClean = visibleLook(screen(lookKept));
        const height = personHeight({ ...p, look: lookClean });
        const lookHasHeight = HEIGHT_IN_LOOK.test(lookClean);
        const makeup = p.makeup === 'none' ? 'a bare face' : p.makeup ? plainWords(p.makeup, names) : '';
        const location = plainWords(p.location, names);
        const condition = screen(plainWords(p.condition, names)).replace(/\s*\((?:mild|moderate|severe)\)/gi, '');
        const bodyEntry = profiles.practice?.herBody?.[p.lora]?.byFamily?.[profile.family];
        let shapeWords = bodyEntry?.form === 'sentence' ? bodyEntry.text : bodyWords(profiles, p, profile.family);
        if (shot.framing === 'close' || /\b(?:oversized|bulky|shapeless|loose[- ]fitting)\b/i.test(outfit)) {
            shapeWords = '';
        } else if (/\bfrom behind\b/i.test(shot.camera || '') || /\b(?:armor|armour|overcoat|parka|winter coat)\b/i.test(outfit)) {
            shapeWords = shapeWords.replace(/ with large breasts\b/i, '');
        }
        const body = bodyEntry?.form === 'clause' ? screen(shapeWords) : '';
        const bodySentence = bodyEntry?.form === 'sentence' ? screen(shapeWords) : '';
        const lookShort = p.lookShort ? visibleLook(screen(cleanLook(p.lookShort, { names, strict, who, practice }).text)) : shortLook(lookClean);
        const nudeWords = p.nude === true ? screen(plainWords(p.nudeWords || '', names)) : '';
        if (banned.length) notes.push(`Left out of ${who}'s words under her ban on skin and body words: ${[...new Set(banned)].map(w => `"${w}"`).join(', ')}.`);
        // The skin tone tag (her words: "purely tags used only for the model generation"), never a colour.
        const toneTag = screen(plainWords(p.toneTag || '', names));
        return {
            body, bodySentence, toneTag, character: p.lora || null,
            index: i, base: nounBase(plainNoun(p.noun)).toLowerCase(), noun: plainNoun(p.noun).toLowerCase(), sex: p.sex,
            look: lookClean, lookShort,
            height, bandText: lookHasHeight ? '' : bandWords(height.band, p.sex), makeup, outfit, doing, holding, location,
            condition: /^(?:none|unknown)$/i.test(condition) ? '' : condition,
            expression: faceHidden ? '' : plainWords(p.expression || '', names), gaze: faceHidden ? '' : p.gaze || '', faceHidden, nude: p.nude === true, nudeWords,
            touches: plainWords(p.touches || '', names), refs: (p.refs || []).filter(r => r && r.file), known: (p.refs || []).some(r => r && r.file), position: p.position, lora, bareFace: p.makeup === 'none',
        };
    });
    // Order left to right: an explicit position first, then capture's order.
    const rank = { left: 0, 'far left': 0, middle: 1, centre: 1, center: 1, right: 2, 'far right': 2 };
    prepped.sort((a, b) => (rank[a.position] ?? 1.5) - (rank[b.position] ?? 1.5) || a.index - b.index);
    const hs = handles(prepped);
    const targets = prepped.map((p, i) => ({ ...people[p.index], base: p.base, label: hs[i] }));
    if (viewer) targets.push({ ...viewer, base: nounBase(viewer.noun || (viewer.sex === 'female' ? 'woman' : viewer.sex === 'male' ? 'man' : 'person')), label: 'the camera' });
    prepped.forEach((p, i) => {
        p.handle = hs[i];
        p.where = (POSITIONS[prepped.length] || [])[i] || `number ${i + 1} from the left`;
        if (p.gaze) p.gaze = gazePhrase(p.gaze, p.handle, targets.filter((_, j) => j !== i), names);
        const look = refModel && p.known ? p.lookShort : p.look;
        // Her ruling of 27 November: the LoRA trigger opens the person's block. It goes with its noun ("abcd7 woman"), as every
        // training caption of her LoRAs opens (practice.loras.character_loras, caption form).
        // A nude person (the scene's adult flag, DECISIONS 30 November) wears nothing, and her nude wording follows: only the
        // words for parts the shot shows, which the caller chose (DECISIONS 1 December, rear views).
        const dress = p.nude ? ['nude', p.nudeWords] : [p.outfit ? `wearing ${p.outfit}` : ''];
        // The look on the face goes after the person and before the clothes, where her LoRA captions put "neutral expression"
        // and Z-Image's creator example puts expression and gaze (DECISIONS 1 December, expression).
        const appearance = [p.lora ? `${p.lora.trigger} ${p.base}` : '', look, p.toneTag ? `${p.toneTag} ethnicity` : '', p.body ? `with ${p.body}` : '', p.makeup, p.bandText, p.condition, p.expression].filter(Boolean);
        const subject = p.handle.charAt(0).toUpperCase() + p.handle.slice(1);
        const clothes = dress.filter(Boolean).join(', ');
        p.block = p.gaze ? tidy([appearance.join(', '), `${subject} is ${p.gaze}`, clothes && `${subject} is ${clothes}`].filter(Boolean).join('. '))
            : tidy([...appearance, clothes].filter(Boolean).join(', '));
    });
    return { people: prepped, notes };
}

// ---------- framing ----------

const SHOT_SHAPE = { close: 'square', medium: 'portrait', wide: 'landscape', full_body: 'portrait', pov: 'landscape' };

/** A shot (close, medium, wide, full_body, pov) and shape (portrait, square, landscape, cinema) in the model's own words and size. */
export function framing(profile, shot = 'medium', shape, shotShape = SHOT_SHAPE) {
    const words = profile.shotWords?.[shot];
    if (!words) throw new ImagePromptError(`Unknown shot "${shot}". Shots: close, medium, wide, full_body, pov.`);
    const s = shape || shotShape[shot];
    const table = shot === 'full_body' ? profile.fullBodySizes : profile.sizes;
    if (!table?.[s]) throw new ImagePromptError(`Unknown shape "${s}". Shapes: portrait, square, landscape, cinema.`);
    return { shot, shape: s, words, width: table[s][0], height: table[s][1] };
}

// ---------- scene and background ----------

const INDOORS = /\b(room|inn|tavern|taproom|hall|kitchen|bedroom|bathroom|office|study|library|cellar|attic|corridor|hallway|chamber|parlou?r|shop|store|bar|pub|cafe|restaurant|apartment|flat|house|cabin|church|temple|chapel|cell|lobby|car|carriage|train|ship's cabin|inside|indoors)\b/i;

/** Whether the place reads as indoors, so the light is a lamp's and the sky stays out. */
export const indoorsOf = (place, environment = '') => INDOORS.test(`${place} ${environment}`);

export function deriveLight(time = '', weather = '', indoors = false) {
    const t = String(time).toLowerCase(), w = String(weather).toLowerCase();
    const base = /dawn|sunrise/.test(t) ? 'soft early morning light' : /night|midnight/.test(t) ? (indoors ? 'lamplight' : 'night, lit by street lamps and windows')
        : /dusk|sunset|evening/.test(t) ? 'low golden evening light' : /afternoon/.test(t) ? 'clear daylight'
        : /\bnoon|midday/.test(t) ? 'bright midday daylight' : /morning/.test(t) ? 'clear morning daylight' : '';
    const sky = /storm|thunder/.test(w) ? 'dark stormy sky' : /rain|drizzle|shower/.test(w) ? 'overcast light, rain falling'
        : /fog|mist/.test(w) ? 'soft diffuse light in fog' : /snow/.test(w) ? 'soft light, snow falling'
        : /overcast|cloud|grey|gray/.test(w) ? 'soft overcast light' : '';
    return tidy([base, indoors ? '' : sky].filter(Boolean).join(', '));
}

function contactDetails(action, people, shot, pov) {
    if (pov === 'first' || people.length !== 2 || /\bfrom behind\b/i.test(shot.camera || '')) return { action };
    const directions = [action, ...people.map(p => [p.doing, p.expression, p.gaze].join(' '))].join(' ');
    if (/\bkiss/i.test(action) && !/\beyes?\b|\b(?:look|stare|gaze)\w*\b/i.test(directions)) return { action: action + ', eyes closed' };
    if (/\b(?:hug|embrac)/i.test(action) && !people.some(p => p.faceHidden) && !/faces? (?:visible|hidden)|face[- ]down|fac(?:e|ing) away|back to the camera|burying|buried|hid(?:es|ing)/i.test(directions)) return { action, faceVisibility: 'Both faces are visible.' };
    return { action };
}

function sceneParts(people, shot, frame, names, job, place, pov) {
    const { action, faceVisibility } = contactDetails(plainWords(shot.action || '', names).replace(/^(?:is|are)\s+/i, ''), people, shot, pov);
    const camera = shot.camera ? plainWords(shot.camera, names) : '';
    const reciprocalHug = people.length === 2 && shot.showJointAction !== false && /^(?:hugging|embracing) (?:each other|one another)[.!]?$/i.test(action);
    const individualActions = people.map((p, i) => {
        if (!reciprocalHug) return p.doing;
        const target = p.doing.match(/^(?:is )?(?:hugging|embracing) (.+?)[.!]?$/i)?.[1]?.toLowerCase();
        const partner = people[1 - i].handle.toLowerCase();
        return target === partner && partner !== p.handle.toLowerCase() ? '' : p.doing;
    });
    const each = people.flatMap((p, i) => {
        const doing = individualActions[i].replace(/^(?:is|are)\s+/i, '').replace(/[.!]+$/, '');
        const act = [doing.toLowerCase() === p.gaze.toLowerCase() ? '' : doing, p.holding ? `holding ${p.holding}` : ''].filter(Boolean).join(', ');
        const spot = p.location && p.location.toLowerCase() !== place.toLowerCase() ? p.location : '';
        return [act && (people.length > 1 ? `${p.handle} ${p.where} is ${act}` : `${p.handle} is ${act}`),
            spot && `${p.handle} is ${/^(?:at|by|in|on|under|beside|near|behind|against|across|outside|inside|above|below|between)\b/i.test(spot) ? '' : 'at '}${spot}`];
    }).filter(Boolean);
    const heights = [];
    // Height only compares people standing: "the top of her head reaches his shoulder" went into a picture of two people
    // lying down together (6 December).
    const notStanding = /\b(?:lying|lies|lay|kneel\w*|sitting|seated|sits|straddl\w*|riding|on top of|bent over|bending over|on all fours|on (?:his|her|their) (?:back|side|knees|stomach))\b/i;
    if (people.length > 1 && !people.some(p => p.nude || notStanding.test(p.doing))) {
        const tallest = people.reduce((m, p) => p.height.cm > m.height.cm ? p : m, people[0]);
        for (const p of people) if (p !== tallest) heights.push(heightPhrase({ handle: p.handle, cm: p.height.cm }, { handle: tallest.handle, cm: tallest.height.cm }));
    }
    const count = people.length === 1 ? '' : people.length === 2 ? 'the two people' : `the ${['', '', 'two', 'three', 'four'][people.length] || 'group of'} people`;
    const alreadyGazing = people.length === 1 && action.replace(/[.!]+$/, '').toLowerCase() === people[0].gaze.toLowerCase();
    const joint = action && shot.showJointAction !== false && !alreadyGazing ? (people.length > 1 ? `${count} are ${action}` : `${people[0]?.handle || 'the person'} is ${action}`) : '';
    const sentence = [joint, ...each, ...heights].filter(Boolean).map(s => s.charAt(0).toUpperCase() + s.slice(1));
    return { action, camera, faceVisibility, individualActions, sentences: sentence, job };
}

export function sceneLine(parts, frame, view = '') {
    return tidy([`${frame.words}.`, view ? `${view}.` : '', parts.sentences.length ? `${parts.sentences.join('. ')}.` : '', parts.faceVisibility, parts.camera ? `${parts.camera.charAt(0).toUpperCase()}${parts.camera.slice(1)}.` : ''].filter(Boolean).join(' '));
}

const pictureLight = (scene, names) => scene.light ? plainWords(scene.light, names) : deriveLight(scene.time, scene.weather, scene.indoors);

export function backgroundLine(scene, names) {
    const place = plainWords(scene.background || scene.place, names);
    const time = timePhrase(sceneTime(scene.time, names));
    const light = pictureLight(scene, names);
    if (!place && !time && !light) return '';
    const where = place ? `The setting is ${place}` : 'The setting';
    return tidy(`${where}${time ? `, ${time}` : ''}${light ? `, ${light}` : ''}.`);
}

// Capture's time field ("evening, day 3"): the story's day count is no picture fact.
const sceneTime = (time, names) => tidy(plainWords(time, names).replace(/,?\s*\bday\s+\d+\b/gi, ''));

/** "in the morning", "at night", "late at night", "at dusk"; anything else as written. */
export function timePhrase(time) {
    const t = String(time || '').toLowerCase().trim();
    if (!t || /^(at|in|on|during|before|after)\b/.test(t)) return t;
    if (/^(late |early )?(morning|afternoon|evening)$/.test(t)) return `in the ${t}`;
    if (t === 'night') return 'at night';
    if (t === 'late night') return 'late at night';
    if (/^(dawn|dusk|sunset|sunrise|midday|noon|midnight|twilight|daybreak|nightfall)$/.test(t)) return `at ${t}`;
    return t;
}

// ---------- point of view (IG11) ----------

// What the persona may see of herself when the picture is through her eyes. Her words of 1 December were "hands, arms,
// legs"; her ask of 6 December found the narrower list made her all but invisible in intimate scenes, so the list is
// everything a person sees of their own body looking ahead and down, plus hair falling into view. The shot call says which
// of them show in each moment (viewerParts).
export const VIEWER_PARTS = Object.freeze(['hands', 'forearms', 'arms', 'breasts', 'belly', 'lap', 'thighs', 'knees', 'legs', 'feet', 'hair']);
const PART_OF = { hand: 'hands', hands: 'hands', forearm: 'forearms', forearms: 'forearms', arm: 'arms', arms: 'arms', breast: 'breasts', breasts: 'breasts',
    belly: 'belly', stomach: 'belly', lap: 'lap', thigh: 'thighs', thighs: 'thighs', knee: 'knees', knees: 'knees', leg: 'legs', legs: 'legs', foot: 'feet', feet: 'feet', hair: 'hair' };
const OWN_PART = own => new RegExp(`\\b(?:${own}|own)\\s+(?:(?:left|right|bare|own)\\s+)?(${Object.keys(PART_OF).join('|')})\\b`, 'gi');
// The jobs a point of view applies to. Face on body and an edit work on one picture of one person, so they stay in third person.
const POV_JOBS = ['new_person', 'one_known', 'group', 'interaction'];
const listWords = xs => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** The parts of the viewer a shot asks for: the shot call's viewerParts. */
export function viewerParts(shot = {}) {
    const asked = new Set((shot.viewerParts || []).map(p => PART_OF[String(p).toLowerCase()]).filter(Boolean));
    return VIEWER_PARTS.filter(p => asked.has(p));
}

// The parts nobody sees of themselves. A phrase of the viewer's that describes one of hers is left out, so the model does
// not draw a second woman to show it; contact phrases about her mouth or lips stay, since the camera is right there.
const OWN_FACE = own => new RegExp(`\\b(?:${own}|own)\\s+(face|eyes?|brows?|eyebrows|forehead|nose|cheeks?|chin|jaw|ears?|expression)\\b`, 'i');

// A garment shows on the part it covers: gloves and rings on her hands, a sleeve on her forearms and arms, a top over her
// breasts and belly, trousers, a skirt or a dress on her lap, thighs, knees and legs, shoes on her feet.
const GARMENT_PARTS = [
    [/\b(gloves?|mittens?|rings?|nail polish|manicure|nails)\b/i, ['hands']],
    [/\b(bracelets?|bangles?|wrist ?watch|watch)\b/i, ['hands', 'forearms']],
    [/\b(bra|bralette|corset|camisole|tank top|blouse|shirt|t-shirt|top|sweater|jumper|cardigan|hoodie|jacket|coat|overcoat|raincoat|robe|nightgown|slip)\b/i, ['forearms', 'arms', 'breasts', 'belly']],
    [/\b(sleeves?|cuffs?)\b/i, ['forearms', 'arms']],
    [/\b(dress|gown)\b/i, ['breasts', 'belly', 'lap', 'thighs', 'knees']],
    [/\b(trousers|jeans|skirt|shorts|leggings|tights|stockings|pants|slacks|panties|knickers|underwear)\b/i, ['lap', 'thighs', 'knees', 'legs']],
    [/\b(shoes?|boots?|heels|sandals?|socks?|slippers?)\b/i, ['feet']],
];

const clauses = text => String(text || '').split(/\s*[,;]\s*|\s+with\s+|\s+over\s+|\s+and\s+(?=an?\s|the\s|her\s|his\s|their\s)/i).map(s => s.trim()).filter(Boolean);

/**
 * The first-person line the prompt carries and the facts a prompt-writing step needs: the view, whose eyes (by noun and
 * sex, never by name), how she is positioned, which of her own parts show and what they look like (bare or what covers
 * them, her skin tag, her hair, her own body words for the parts in view), and what she does and touches.
 * viewer: the builder's person for her, with the shot call's pose, act and touches (scene-picture.js builderPeople).
 */
export function firstPersonView(viewer, shot, { names = [], profiles = null } = {}) {
    const own = viewer?.sex === 'male' ? 'his' : viewer?.sex === 'female' ? 'her' : 'their';
    const she = viewer?.sex === 'male' ? 'he' : viewer?.sex === 'female' ? 'she' : 'they';
    const notes = [];
    const body = profiles?.practice?.herBody?.[viewer?.lora] || null;
    const never = body?.never || [];
    const face = OWN_FACE(own);
    // Her words under never leave the phrase they are in; a phrase about her own face is left out too.
    const keep = (field, text, splitAnd = false) => clauses(plainWords(text, names)).flatMap(c => (splitAnd ? c.split(/\s+and\s+/i) : [c])).map(c => tidy(c)).filter(Boolean).filter(phrase => {
        const word = never.find(w => phrase.toLowerCase().includes(String(w).toLowerCase()));
        if (word) { notes.push(`Left out "${phrase}" from the persona's ${field}: her words never use "${word}".`); return false; }
        const m = phrase.match(face);
        if (m) notes.push(`Left out "${phrase}" from the persona's ${field}: nobody sees their own ${m[1].toLowerCase()}.`);
        return !m;
    });
    const split = viewer && (viewer.pose || viewer.act || viewer.touches);
    const pose = viewer ? keep('position', split ? viewer.pose : '') : [];
    const doing = viewer ? keep('doing', split ? viewer.act : viewer.doing) : [];
    const touches = viewer ? keep('contact', split ? viewer.touches : '') : [];
    const holding = viewer ? keep('holding', viewer.holding) : [];
    const asked = new Set(viewerParts(shot));
    for (const phrase of [...doing, ...touches, ...holding.map(h => `${own} hands ${h}`)]) for (const m of phrase.matchAll(OWN_PART(own))) asked.add(PART_OF[m[1].toLowerCase()]);
    if (holding.length) asked.add('hands');
    const parts = VIEWER_PARTS.filter(p => asked.has(p));
    // What the parts in view look like: bare when she is nude, else the clothes on them; her own body words for them.
    const items = viewer && !viewer.nude ? (Array.isArray(viewer.outfit) ? viewer.outfit.filter(o => o && (typeof o === 'string' || (o.worn !== false && !o.hidden))).map(o => (typeof o === 'string' ? o : o.item)) : [viewer.outfit]) : [];
    const outfit = [];
    for (const item of items.flatMap(i => keep('outfit', i, true))) {
        const on = GARMENT_PARTS.filter(([re]) => re.test(item)).flatMap(([, ps]) => ps);
        if (on.some(p => parts.includes(p))) outfit.push(item);
        else notes.push(`Left out "${item}" from the persona's outfit: nothing of her in view wears it.`);
    }
    const bodyWords = [];
    if (parts.includes('breasts')) {
        const breasts = String(body?.words || '').match(/\b(?:\w+\s+)?breasts\b/i)?.[0];
        if (breasts) bodyWords.push(breasts);
        if (viewer?.nude) bodyWords.push(...(body?.nudeOnly || []).filter(w => /nipple/i.test(w)));
    }
    if (viewer?.nude && parts.some(p => ['lap', 'thighs'].includes(p))) bodyWords.push(...(body?.nudeOnly || []).filter(w => /pubic/i.test(w)));
    // Her hair from her look line: "a woman in her thirties with long auburn hair" gives "long auburn hair".
    const hair = parts.includes('hair') ? (String(viewer?.look || '').match(/[^,;.]*\bhair\b[^,;.]*/i)?.[0] || '').replace(/^.*\b(?:with|and)\s+/i, '').trim() : '';
    const shown = parts.filter(p => p !== 'hair');
    const partWords = shown.length ? `${own} own ${viewer?.nude ? 'bare ' : ''}${listWords(shown)} in the foreground` : '';
    const look = [viewer?.toneTag ? `${viewer.toneTag} ethnicity` : '', ...bodyWords, outfit.length ? `wearing ${listWords(outfit)}` : ''].filter(Boolean).join(', ');
    const hairWords = hair ? `strands of ${own} own ${hair.replace(/^(?:her|his|their)\s+/i, '')} falling into view` : '';
    const acts = [...doing, ...touches, holding.length ? `holding ${listWords(holding)}` : ''].filter(Boolean);
    const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
    const sentences = [
        pose.length ? `${cap(she)} is ${pose.join(', ')}` : '',
        [partWords && `${cap(partWords)}${look ? `, ${look}` : ''}`, hairWords && cap(hairWords)].filter(Boolean).join('. '),
        acts.length ? `${cap(she)} is ${acts.join(', ')}` : '',
    ].filter(Boolean);
    const lead = `Seen from ${own} own eyes`;
    const line = [pose.length ? `${lead} while ${she} is ${pose.join(', ')}` : lead, ...sentences.slice(pose.length ? 1 : 0)].join('. ');
    const details = sentences.join('. ');
    return {
        line, details, notes,
        view: {
            pov: 'first', eyes: viewer ? { who: 'persona', noun: nounBase(plainNoun(viewer.noun)).toLowerCase(), sex: viewer.sex || 'unknown' } : null,
            parts, mayShow: [...VIEWER_PARTS], pose, doing, touches, holding, outfit, nude: !!viewer?.nude,
            wording: line, wordingSource: 'the shot call\'s pose, contact and viewerParts (6 December)',
        },
    };
}

// ---------- assembly ----------

/** FNV-1a over the profile's canonical JSON, so a result row can name the exact settings it used. */
export function profileHash(value) {
    const canon = v => Array.isArray(v) ? `[${v.map(canon).join(',')}]` : v && typeof v === 'object'
        ? `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}` : JSON.stringify(v);
    let h = 0x811c9dc5;
    for (const ch of canon(value)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, '0');
}

/**
 * Warnings for a finished prompt, never a refusal: a story name it carries (her rule: names stay out of image prompts;
 * one that gets here came from her own template, wildcard or edit), and on a model with a look practice, a word her
 * ratings found that model exaggerates. The layout rows' JSON keys are left out of the search.
 */
export function promptWarnings(prompt, names = [], practice = null) {
    const text = String(prompt).replace(/\[\{.*\}\]\s*$/s, m => m.replace(/"(id|from|src_bbox|tgt_bbox|bbox|desc)"/g, ''));
    const out = namesIn(text, names).map(n => `The prompt names "${n}", a story name; image prompts leave story names out.`);
    const words = practice ? wordsIn(text, practice.words) : [];
    if (words.length) out.push(`The prompt uses ${words.map(w => `"${w}"`).join(', ')}, which her ratings found this model draws exaggerated (IG8 item 5).`);
    return out;
}

export const JOB_NAMES = { new_person: 'new person', one_known: 'one known person', group: 'two or more people', interaction: 'people interacting', face_on_body: 'face on body', edit: 'edit or repaint' };

export const loadProfiles =(url = new URL('./model-profiles.json', import.meta.url).href) => fetch(url).then(r => {
    if (!r.ok) throw new Error(`model-profiles.json: ${r.status}`);
    return r.json();
});

/**
 * Build one image request.
 * @param {object} a
 * @param {object} a.profiles   model-profiles.json
 * @param {string} [a.model]    a key of profiles.models; when left out, the model of the variation chosen for the function,
 *                              else her ratings' choice for the job (profiles.choice)
 * @param {string} [a.job]      new_person | one_known | group | interaction | face_on_body | edit (default: the function's job)
 * @param {string} [a.functionId] the extension function asking (default: the job); picks its chosen variation
 * @param {object} [a.custom]   her saved templates and variations (template-store.js customState()); none means the shipped default
 * @param {string} [a.variation] a variation id to use, or 'default' for the shipped default alone
 * @param {object} a.scene      capture's scene: { place, time, weather, light?, indoors?, background?, properNouns?, style? } (style: LoRA routing's style flags)
 * @param {object[]} a.people   { name, aliases, noun, sex, look, lookShort?, heightCm?, heightBand?, outfit, doing, holding, makeup?, position?, refs: [{ view, file }],
 *                              expression?, gaze?, nude?, nudeWords? } (expression: the look on the face, as "a tense, guarded expression"; gaze: where they look, as "looking up into the camera"; nude: drawn wearing nothing, with nudeWords after the look; the caller picks the words the shot shows)
 * @param {object} a.shot       { framing: close|medium|wide|full_body|pov, shape?, action?, camera? }
 * @param {object} [a.edit]     { source: { file, width, height }, kind: face|change, targets: [{ person, box }], what?, to? }
 * @param {object} [a.wildcards] wildcard lists { name: [option, ...] } (wildcards.js) for any __name__ in the template
 * @param {number} [a.seed]     the picture's seed; wildcards pick by it, so the same seed gives the same picks
 * @param {object} [a.options]  { strict }
 * @param {string} [a.pov]      third (default: everyone present is drawn) or first (the picture is what the persona sees;
 *                              the person with `persona: true` is left out, with her LoRA, photos and body words, and only
 *                              the hands, forearms, knees or lap the shot asks for are named). pov.js choosePov() picks it.
 * @returns the request (prompt, negative, settings, size, references, boxes, LoRAs, summary, notes, warnings) plus what a screen
 * shows beside the editable prompt: modelLabel, jobLabel, functionId, workflow ({ id, label, model } or null) and template
 * ({ source: default | override | variation, variation, overridden }); then `pov`, and with first person `view` (the view,
 * whose eyes, which parts may show). Send an edited prompt through reviseImagePrompt().
 */
export function buildImagePrompt({ profiles, model, job, functionId, custom = null, variation = null, wildcards = null, seed = null, scene = {}, people = [], shot = {}, edit = null, options = {}, pov = 'third' }) {
    if (!['third', 'first'].includes(pov)) throw new ImagePromptError(`The point of view is third or first; "${pov}" is neither.`);
    const fn = functionId || job;
    job ||= functionsOf(profiles).find(f => f.id === fn)?.job;
    if (!job) throw new ImagePromptError(`Unknown image function "${functionId}".`);
    model ||= modelFor(profiles, custom, fn);
    const profile = profileFor(profiles, model);
    if (!profile) throw new ImagePromptError(`Unknown image model "${model}".`);
    const povNotes = [];
    let firstView = null, viewer = null;
    // The story names come from everyone in the scene, the viewer included, so her name stays out of the prompt too.
    const allPeople = people;
    if (pov === 'first' && !POV_JOBS.includes(job)) {
        povNotes.push(`The ${JOB_NAMES[job]} job works on one picture of one person, so it stays in third person.`);
        pov = 'third';
    }
    if (pov === 'first') {
        viewer = people.find(p => p?.persona) || null;
        if (viewer) {
            people = people.filter(p => p !== viewer);
            if (!people.length) throw new ImagePromptError('Through your persona\'s eyes this scene has nobody else to draw; a backdrop has its own builder.');
        } else {
            povNotes.push('No one in the scene is marked as the persona, so everyone present is drawn, seen through the persona\'s eyes.');
        }
        // A pair seen by one of them leaves one person to draw: the one known person job when they are known, else a new person.
        if (['group', 'interaction'].includes(job) && people.length === 1) {
            const p = people[0];
            const known = (profile.references?.max || 0) > 0 ? (p.refs || []).some(r => r?.file) : !!profile.loras?.[p.lora]?.file;
            const next = known ? 'one_known' : 'new_person';
            if (!profile.jobs.includes(next)) throw new ImagePromptError(`Through your persona's eyes this scene draws one person, and ${profile.label} has no template for the ${JOB_NAMES[next]} job.`);
            povNotes.push(`Through the persona's eyes one person is left to draw, so this uses the ${JOB_NAMES[next]} job.`);
            job = next;
        }
        shot = { ...shot, framing: shot.framing || 'pov' };
    }
    if (!profile.jobs.includes(job)) throw new ImagePromptError(`${profile.label} has no template for the ${JOB_NAMES[job] || job} job.`);
    const template = TEMPLATES[profile.family]?.[job];
    if (!template) throw new ImagePromptError(`No ${profile.family} template for ${job}.`);
    let wording;
    try {
        wording = resolveTemplate(profiles, model, job, custom || {}, { variation, functionId: fn });
    } catch (error) {
        throw new ImagePromptError(error.message);
    }
    const names = [...new Set([...allPeople.flatMap(p => [p.name, ...(p.aliases || [])]), ...(scene.properNouns || [])].filter(Boolean))];
    const refModel = (profile.references?.max || 0) > 0;
    const practice = lookPractice(profiles, model);
    if (pov === 'first') {
        firstView = firstPersonView(viewer, shot, { names, profiles });
        povNotes.push(...firstView.notes);
    }
    const { people: ps, notes } = prepare(people, { names, strict: options.strict, refModel, profile, practice, profiles, shot, viewer });
    notes.push(...povNotes);
    if (!ps.length && job !== 'edit') throw new ImagePromptError('An image prompt needs at least one person; a backdrop has its own builder.');
    // A known person comes from their reference pictures, or on a model that takes none, from their own LoRA on that model
    // (her O5 ruling of 28 November: once a LoRA exists it replaces the photo route).
    if (job === 'one_known' && !(refModel ? ps[0]?.known : ps[0]?.lora?.file)) {
        throw new ImagePromptError(refModel ? 'The one known person job needs that person\'s reference pictures.' : `The one known person job on ${profile.label} draws that person from their own LoRA, and ${profile.label} has none for them.`);
    }
    if (job === 'face_on_body' && !(ps[0]?.refs.some(r => r.view === 'face') && ps[0]?.refs.some(r => r.view === 'body'))) {
        throw new ImagePromptError('Face on body needs one face picture and one body picture.');
    }
    if (!refModel && ps.some(p => p.known)) notes.push(`${profile.label} takes no reference pictures; known people are drawn from their look lines only.`);
    const frame = framing(profile, shot.framing || (job === 'face_on_body' ? 'close' : 'medium'), shot.shape, profiles.shotShape);
    if (firstView && frame.shot === 'pov' && /first[- ]person|through (?:the viewer's|their|her|his) eyes/i.test(frame.words)) {
        firstView.line = firstView.details;
        firstView.view.wording = [frame.words, firstView.details].filter(Boolean).join('. ');
    }
    const sceneParts_ = sceneParts(ps, shot, frame, names, job, plainWords(scene.background || scene.place, names), pov);
    const ctx = {
        profile, job, people: ps, frame, scene: sceneLine(sceneParts_, frame, firstView?.line), background: backgroundLine(scene, names), sceneParts: sceneParts_,
        parts: wording.parts, light: pictureLight(scene, names), edit, names, notes,
    };
    let out;
    try {
        out = template(ctx);
    } catch (error) {
        throw error instanceof ImagePromptError ? error : new ImagePromptError(`${profile.label}, ${JOB_NAMES[job]}: ${error.message}`);
    }
    const settings = { ...profile.settings, ...(out.refs.length && profile.withReferences ? profile.withReferences : {}), ...wording.settings };
    const negative = settings.cfg > 1 ? profile.negative : null;
    let { width, height } = frame;
    if (job === 'edit' && edit?.source?.width && edit?.source?.height) [width, height] = [edit.source.width, edit.source.height];
    const maxRefs = referenceLimit(profile, job);
    if (out.refs.length > maxRefs) throw new ImagePromptError(`${profile.label} takes ${maxRefs} reference pictures; this request has ${out.refs.length}.`);
    let filled;
    try {
        filled = fillWildcards(out.prompt, wildcards || {}, seed);
    } catch (error) {
        throw new ImagePromptError(error.message);
    }
    const prompt = filled.text.trim();
    const warnings = promptWarnings(prompt, names, practice);
    const summary = summarize(ps, frame, sceneParts_, scene, names);
    const result = {
        model, job, prompt, negative, settings, width, height, shape: frame.shape, shot: frame.shot,
        refs: out.refs.map(r => r.file), slots: out.refs, upsample: out.upsample ?? null, boxes: out.boxes ?? null, layout: out.layout ?? null,
        loras: ps.filter(p => p.lora).map(p => ({ person: p.handle, ...p.lora })),
        summary, notes, warnings, profileHash: profileHash(profile),
        modelLabel: profile.label, jobLabel: JOB_NAMES[job], functionId: fn, workflow: workflowFor(profiles, model, job),
        template: { source: wording.source, variation: wording.variation, overridden: wording.overridden, ...(Object.keys(wording.settings || {}).length ? { settings: { ...wording.settings } } : {}) },
        seed: seed ?? null, wildcards: filled.picks,
        loraScene: loraScene(ps, frame, sceneParts_, scene, out, names),
        pov,
    };
    if (firstView) result.view = firstView.view;
    // The story names stay with the result for reviseImagePrompt(), kept out of JSON so they never travel with it.
    Object.defineProperty(result, 'names', { value: names, enumerable: false });
    Object.defineProperty(result, 'wildcardLists', { value: wildcards || {}, enumerable: false });
    Object.defineProperty(result, 'practice', { value: practice, enumerable: false });
    return result;
}

/**
 * Her edit of an assembled prompt, before it draws. Her text is hers: a story name, or a word her ratings found this
 * model exaggerates, comes back in `warnings` (promptWarnings) and is never refused. What the request needs to work is
 * checked: reference tokens must match the references sent, and FLUX's layout rows must stay valid JSON naming each
 * box. Returns a copy of the request with the edited prompt, `edited: true`, the built prompt as `builtPrompt` and
 * `warnings`; throws ImagePromptError when the request would not work. A __name__ in the edit is filled from the
 * request's wildcard lists by its seed, and `wildcards` lists the picks.
 */
export function reviseImagePrompt(built, text, { names = built?.names || [], wildcards = built?.wildcardLists || {}, seed = built?.seed ?? null, practice = built?.practice ?? null } = {}) {
    if (!built?.prompt) throw new ImagePromptError('There is no built prompt to edit.');
    let filled;
    try {
        filled = fillWildcards(text, wildcards, seed);
    } catch (error) {
        throw new ImagePromptError(error.message);
    }
    const prompt = String(filled.text ?? '').trim();
    if (!prompt) throw new ImagePromptError('The prompt is empty.');
    const warnings = promptWarnings(prompt, names, practice);
    const refCount = built.refs?.length || 0;
    const tokens = [...prompt.matchAll(/<ref_image_(\d+)>/g)].map(m => Number(m[1]));
    const bad = tokens.filter(i => i >= refCount);
    if (bad.length) throw new ImagePromptError(`The prompt cites <ref_image_${bad[0]}>, and this request sends ${refCount} reference picture${refCount === 1 ? '' : 's'}.`);
    if (built.boxes?.rows) {
        const tail = prompt.match(/(\[\{.*\}\])\s*$/s);
        let rows = null;
        try { rows = tail ? JSON.parse(tail[1]) : null; } catch { rows = null; }
        if (!Array.isArray(rows) || rows.length !== built.boxes.rows.length) throw new ImagePromptError('Keep the layout rows at the end of the prompt as they are; FLUX places each person by them.');
        for (const row of rows) {
            if (!prompt.slice(0, tail.index).includes(`<${row.id}>`)) {
                throw new ImagePromptError(`The prompt no longer names <${row.id}>, which a layout row places.`);
            }
        }
        return keepHidden(built, { ...built, prompt, boxes: { ...built.boxes, rows }, edited: true, builtPrompt: built.prompt, wildcards: filled.picks, warnings });
    }
    return keepHidden(built, { ...built, prompt, edited: true, builtPrompt: built.prompt, wildcards: filled.picks, warnings });
}

// The fields kept off the JSON form (story names, wildcard lists, look practice) stay on an edited copy, so an edited
// prompt still carries its story names to the desk's final check.
const HIDDEN = ['names', 'wildcardLists', 'practice'];
function keepHidden(from, to) {
    for (const k of HIDDEN) if (from && k in from && !Object.prototype.propertyIsEnumerable.call(from, k)) Object.defineProperty(to, k, { value: from[k], enumerable: false });
    return to;
}

/**
 * The structured scene LoRA routing reads (src/image/lora-routing.js routeLoras): each person by handle with sex, look,
 * makeup ('none' for a bare face), what they wear, their character ID and the compatible LoRA file, when present,
 * and their region (place in the row, and their layout box when the model takes boxes); then the shot, the action and
 * the scene's style flags. Story names are already out of every field.
 */
function loraScene(people, frame, parts, scene, out, names) {
    const rows = out?.boxes?.rows || [];
    const place = plainWords(scene.background || scene.place, names);
    const time = sceneTime(scene.time, names);
    const light = pictureLight(scene, names);
    return {
        people: people.map((p, i) => ({
            id: p.handle, character: p.character, lora: p.lora?.file || null, loraTrigger: p.lora?.trigger || null, sex: p.sex || null,
            look: p.look, makeup: p.bareFace ? 'none' : p.makeup || '', outfit: p.outfit,
            ...(p.nude ? { nude: true } : {}),
            ...(parts.individualActions[i] ? { doing: parts.individualActions[i] } : {}),
            ...(p.touches ? { touches: p.touches } : {}),
            ...(p.holding ? { holding: p.holding } : {}),
            ...(p.expression ? { expression: p.expression } : {}), ...(p.gaze ? { gaze: p.gaze } : {}),
            ...(p.condition ? { condition: p.condition } : {}),
            ...(p.location && p.location.toLowerCase() !== place.toLowerCase() ? { location: p.location } : {}),
            region: { where: p.where || null, position: p.position || null, box: rows[i]?.bbox || rows[i]?.tgt_bbox || null },
        })),
        shot: frame.shot, action: parts.action || '', style: scene.style ?? null,
        ...(parts.faceVisibility ? { faceVisibility: parts.faceVisibility } : {}),
        ...(parts.camera ? { camera: parts.camera } : {}), ...(light ? { light } : {}),
        ...(place ? { place } : {}), ...(time ? { time } : {}),
    };
}

function summarize(people, frame, parts, scene, names) {
    const shotWord = { close: 'close shot', medium: 'medium shot', wide: 'wide shot', full_body: 'full-body shot', pov: 'point of view shot' }[frame.shot];
    const who = people.map(p => p.handle).join(' and ');
    const place = plainWords(scene.place, names);
    const time = sceneTime(scene.time, names);
    const s = tidy([`${shotWord} of ${who || 'the scene'}`, parts.action, place, time].filter(Boolean).join(', '));
    return s.length > 160 ? `${s.slice(0, 157).replace(/\s+\S*$/, '')}...` : s;
}

/**
 * The short text token a shown picture sends in later requests (DECISIONS 27 November): its prompt summary, so the
 * reply model can refer to what was drawn while the request stays small.
 */
export function pictureToken(record = {}) {
    let summary = toAscii(record.summary || '');
    if (!summary && record.prompt) {
        summary = toAscii(record.prompt).replace(/\s*\[\{.*\}\]\s*$/s, '').replace(/<[^>]+>/g, '').replace(/\bPicture \d+:[^.]*\.\s*/g, '')
            .split(/\s+/).slice(0, 24).join(' ');
    }
    summary = tidy(summary || 'a picture');
    if (summary.length > 160) summary = `${summary.slice(0, 157).replace(/\s+\S*$/, '')}...`;
    const id = record.id != null ? ` ${toAscii(String(record.id)).replace(/[\]\[]/g, '')}` : '';
    return `[Picture${id}: ${summary}]`;
}
