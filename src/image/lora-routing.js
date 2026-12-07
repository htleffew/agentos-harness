// IG8 item 11: LoRA routing from the scene. A pure function, no DOM and no network: from the structured scene, the
// LoRA cards on the desk (IG3 item 13) and her routing rules, it decides which LoRAs a picture uses, at what strength,
// and where (the whole picture, or one person's region), with a reason line for every choice for the picture's receipt.
// A LoRA no rule needs is left out. The graph side (regional LoRA hooks) waits for the two-LoRA regional test.
//
// Scene
//   { people: [{ id, sex, lora?, look?, makeup?, outfit? }],   lora: the card id of that person's character LoRA;
//                                                               makeup 'none' reads as "no makeup"; outfit as worn now
//                                                               (text, or capture's list of { item, worn, hidden })
//     shot, action, style }                                     style: { cinematic: true, ... } or ['cinematic', ...]
// Card (one per LoRA, LoKR or slider)
//   { id, file, family, kind, triggers: [word], strength, scope, label? }
//     family   the model family it was trained for, or a list of them; matched against the model's family or id
//     strength a number, or { min, max, default } (a slider such as PhotoDetail runs -3 to 3)
//     scope    'global' (the whole picture: style, light, detail) or 'person' (one person's region)
// Rule (plain data she views and edits on the desk)
//   { id, label?, off?, if: { ...conditions, all must hold }, then: action }
//   conditions (a value may be a list, meaning any of them):
//     sex: 'female'        a person present with that sex
//     look: 'makeup'       a word or phrase in a person's look (and makeup field); "no makeup" does not match "makeup"
//     outfit: 'leather'    a word or phrase in what a person wears now
//     style: 'cinematic'   a style flag of the scene
//     shot: 'full_body'    the scene's shot
//     action: 'hug'        a word in the scene's action
//   actions:
//     { add: cardId, to: 'picture' | 'person', strength?: number | 'card' }   'card' (the default) is its recommended one;
//                          to 'person' puts it on every person who meets the person conditions (sex, look, outfit)
//     { leave: cardId }    leave it out (of the matching people when the rule has person conditions, else everywhere)
// A variation ({ id, name, loraRules: [rule] }) overrides any rule: a rule with a base rule's id replaces its fields,
// { id, off: true } switches that rule off, and a new id adds a rule.
//
// routeLoras({ scene, cards, rules, model, variation }) returns
//   { ok, model, global: [entry], people: [{ id, loras: [entry], triggers }], globalTriggers, left: [{ card, person, reason }],
//     refused: [{ card, person, reason }], warnings: [text], reasons: [text] }
//   entry: { card, file, strength, triggers, rule, reason }
// ok is false when anything was refused: a LoRA of another model family, or a person LoRA asked for the whole picture
// while two or more people are present (that is what makes faces blend). Refused LoRAs are kept out of the lists, and
// the caller draws nothing until the plan is ok.

const CONDITIONS = ['sex', 'look', 'outfit', 'style', 'shot', 'action'];
const PERSON_CONDITIONS = ['sex', 'look', 'outfit'];
const NEGATORS = new Set(['no', 'not', 'without', 'never', 'nor', 'zero', 'free', 'minus', 'lacking']);

const list = v => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
const lower = v => String(v ?? '').toLowerCase();
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const quoted = vs => vs.map(v => `"${v}"`).join(' or ');

/** The style flags of a scene as a set of lower-case words. */
function styleSet(style) {
    if (Array.isArray(style)) return new Set(style.map(lower));
    if (style && typeof style === 'object') return new Set(Object.entries(style).filter(([, on]) => on).map(([k]) => lower(k)));
    return new Set(list(style).map(lower));
}

/** What a person wears now: worn, visible items only. */
function outfitText(outfit) {
    if (Array.isArray(outfit)) {
        return outfit.filter(o => o && (typeof o === 'string' || (o.worn !== false && !o.hidden)))
            .map(o => (typeof o === 'string' ? o : o.item)).filter(Boolean).join(', ');
    }
    return String(outfit ?? '');
}

const lookText = p => [p.look, p.makeup === 'none' ? 'no makeup' : p.makeup].filter(Boolean).join(', ');

/**
 * True when the phrase (or the same word with a plain ending) appears in the text and is not negated within its clause: "no makeup", "without makeup" and
 * "not wearing makeup" do not count as makeup. A phrase that itself opens with a negation ("no makeup") is matched as written.
 */
export function mentions(text, phrase) {
    const want = lower(phrase).trim();
    if (!want) return false;
    const selfNegated = NEGATORS.has(want.split(/\s+/)[0]);
    // Plain word endings count (hug, hugs, hugging), so a rule reads as she would say it.
    const re = new RegExp(`(^|[^a-z0-9])${escapeRe(want)}(?:s|es|ed|ing|[a-z]ing)?(?=$|[^a-z0-9])`, 'g');
    for (const clause of lower(text).split(/[,;.]|\bbut\b/)) {
        for (const m of clause.matchAll(re)) {
            if (selfNegated) return true;
            const before = clause.slice(0, m.index + m[1].length).split(/[^a-z']+/).filter(Boolean).slice(-3);
            if (!before.some(w => NEGATORS.has(w))) return true;
        }
    }
    return false;
}

/** Does this person meet the rule's person conditions (sex, look, outfit)? */
function personMeets(p, cond) {
    if (cond.sex !== undefined && !list(cond.sex).map(lower).includes(lower(p.sex))) return false;
    if (cond.look !== undefined && !list(cond.look).some(w => mentions(lookText(p), w))) return false;
    if (cond.outfit !== undefined && !list(cond.outfit).some(w => mentions(outfitText(p.outfit), w))) return false;
    return true;
}

/** The first scene condition that fails, as words for the receipt, or '' when all hold. */
function sceneFails(scene, cond) {
    if (cond.style !== undefined) {
        const flags = styleSet(scene.style);
        if (!list(cond.style).some(s => flags.has(lower(s)))) return `the scene is not marked ${quoted(list(cond.style))}`;
    }
    if (cond.shot !== undefined && !list(cond.shot).map(lower).includes(lower(scene.shot))) {
        return `the shot is ${scene.shot ? `"${scene.shot}"` : 'not set'}, not ${quoted(list(cond.shot))}`;
    }
    if (cond.action !== undefined && !list(cond.action).some(w => mentions(scene.action, w))) {
        return `the action does not mention ${quoted(list(cond.action))}`;
    }
    return '';
}

/** Why no person met the rule's person conditions. */
function personFails(cond) {
    const bits = [];
    if (cond.sex !== undefined) bits.push(`is ${list(cond.sex).join(' or ')}`);
    if (cond.look !== undefined) bits.push(`has ${quoted(list(cond.look))} in their look`);
    if (cond.outfit !== undefined) bits.push(`wears ${quoted(list(cond.outfit))}`);
    return `no one present ${bits.join(' and ')}`;
}

/** One plain sentence for a rule, for the desk's rules view and the receipt. */
export function describeRule(rule) {
    const c = rule.if || {};
    const when = [];
    if (c.sex !== undefined) when.push(`a ${list(c.sex).join(' or ')} person is present`);
    if (c.look !== undefined) when.push(`a person's look says ${quoted(list(c.look))}`);
    if (c.outfit !== undefined) when.push(`a person wears ${quoted(list(c.outfit))}`);
    if (c.style !== undefined) when.push(`the scene is ${quoted(list(c.style))}`);
    if (c.shot !== undefined) when.push(`the shot is ${quoted(list(c.shot))}`);
    if (c.action !== undefined) when.push(`the action mentions ${quoted(list(c.action))}`);
    const t = rule.then || {};
    const strength = t.strength === undefined || t.strength === 'card' ? 'at its card strength' : `at ${t.strength}`;
    const what = t.leave ? `leave ${t.leave} out` : t.to === 'person' ? `put ${t.add} on that person ${strength}` : `put ${t.add} on the whole picture ${strength}`;
    return `${when.length ? `When ${when.join(' and ')}, ` : 'Always '}${what}.`;
}

/** Problems with a rule list, for the desk to show before saving: [{ rule, message }]. Cards are optional. */
export function checkRules(rules, cards = null) {
    const problems = [];
    const ids = new Set();
    const cardIds = cards ? new Set(list(cards).map(c => c.id)) : null;
    list(rules).forEach((r, i) => {
        const name = r?.id || `rule ${i + 1}`;
        if (!r || typeof r !== 'object') return problems.push({ rule: name, message: 'A rule is an object with if and then.' });
        if (!r.id) problems.push({ rule: name, message: 'A rule needs an id.' });
        else if (ids.has(r.id)) problems.push({ rule: name, message: `Two rules have the id "${r.id}".` });
        ids.add(r.id);
        if (r.off) return undefined;
        for (const k of Object.keys(r.if || {})) if (!CONDITIONS.includes(k)) problems.push({ rule: name, message: `Unknown condition "${k}". Conditions: ${CONDITIONS.join(', ')}.` });
        const t = r.then || {};
        if (!t.add && !t.leave) problems.push({ rule: name, message: 'The action needs add or leave.' });
        if (t.add && !['picture', 'person'].includes(t.to || 'picture')) problems.push({ rule: name, message: `"to" is picture or person, not "${t.to}".` });
        if (t.strength !== undefined && t.strength !== 'card' && !Number.isFinite(Number(t.strength))) problems.push({ rule: name, message: `Strength is a number or "card", not "${t.strength}".` });
        const card = t.add || t.leave;
        if (card && cardIds && !cardIds.has(card)) problems.push({ rule: name, message: `There is no card "${card}" on the desk.` });
        return undefined;
    });
    return problems;
}

/** Her rules with a variation's overrides applied: same id merges over the rule, { id, off: true } switches it off, a new id adds one. */
export function applyVariation(rules, variation) {
    const out = list(rules).map(r => ({ ...r }));
    for (const o of list(variation?.loraRules)) {
        const at = out.findIndex(r => r.id === o.id);
        if (at >= 0) out[at] = { ...out[at], ...o, varied: true };
        else out.push({ ...o, varied: true });
    }
    return out;
}

/** The card's recommended strength: a number, or { default } inside { min, max }, else the middle of the range, else 1. */
export function cardStrength(card) {
    const s = card?.strength;
    if (Number.isFinite(Number(s)) && s !== null && s !== '') return { value: Number(s), from: 'card' };
    if (s && typeof s === 'object') {
        if (Number.isFinite(Number(s.default))) return { value: Number(s.default), from: 'card' };
        if (Number.isFinite(Number(s.min)) && Number.isFinite(Number(s.max))) return { value: (Number(s.min) + Number(s.max)) / 2, from: 'range' };
    }
    return { value: 1, from: 'none' };
}

const cardLabel = card => card?.label || card?.id;
const familiesOf = card => list(card?.family).map(lower);
const fmt = n => String(Math.round(n * 100) / 100);

/**
 * The LoRA plan for one picture.
 * @param {object} a
 * @param {object} a.scene     { people, shot, action, style }
 * @param {object[]} a.cards   the LoRA cards on the desk
 * @param {object[]} a.rules   her routing rules
 * @param {object} a.model     { id, family, label? } (a model profile works; a card matches its family or its id)
 * @param {object} [a.variation] { id, name, loraRules } overriding any rule
 */
export function routeLoras({ scene = {}, cards = [], rules = [], model = {}, variation = null }) {
    const byId = new Map(list(cards).map(c => [c.id, c]));
    const people = list(scene.people);
    const modelFamilies = [model.family, model.id].filter(Boolean).map(lower);
    const modelName = model.label || model.id || model.family || 'this model';
    const plan = { ok: true, model: { id: model.id || null, family: model.family || null }, global: [], people: people.map(p => ({ id: p.id, loras: [], triggers: [] })), globalTriggers: [], left: [], refused: [], warnings: [], reasons: [] };
    const slotOf = id => plan.people.find(x => x.id === id);
    const active = applyVariation(rules, variation).filter(r => !r.off);
    const varNote = r => (r.varied && variation ? ` (variation "${variation.name || variation.id}")` : '');

    // Leave-outs first, so a leave rule wins over any add, whichever comes first in her list.
    const leaveAll = new Map(), leavePerson = new Map();
    for (const r of active.filter(x => x.then?.leave)) {
        const cond = r.if || {};
        const fail = sceneFails(scene, cond);
        if (fail) continue;
        const hasPerson = PERSON_CONDITIONS.some(k => cond[k] !== undefined);
        const why = `${r.label || r.id}${varNote(r)}`;
        if (!hasPerson) leaveAll.set(r.then.leave, why);
        else for (const p of people.filter(x => personMeets(x, cond))) leavePerson.set(`${r.then.leave}|${p.id}`, why);
    }

    const notes = [];
    const leftOut = (cardId, reason, person = null) => {
        if (!plan.left.some(l => l.card === cardId && l.reason === reason)) plan.left.push({ card: cardId, person, reason });
    };
    const refuse = (cardId, person, reason) => {
        plan.ok = false;
        plan.refused.push({ card: cardId, person: person ?? null, reason });
    };

    // Shared checks for one placement; returns the entry or null.
    const place = (cardId, { person = null, strength, rule = null, why }) => {
        const card = byId.get(cardId);
        if (!card) {
            plan.warnings.push(`There is no card "${cardId}" on the desk${person ? ` for ${person}` : ''}.`);
            leftOut(cardId, `there is no card for it on the desk (${why})`);
            return null;
        }
        if (leaveAll.has(cardId)) { leftOut(cardId, `rule ${leaveAll.get(cardId)} leaves it out`); return null; }
        if (person && leavePerson.has(`${cardId}|${person}`)) { leftOut(cardId, `rule ${leavePerson.get(`${cardId}|${person}`)} leaves it out for ${person}`, person); return null; }
        const fams = familiesOf(card);
        if (!fams.some(f => modelFamilies.includes(f))) {
            refuse(cardId, person, `it was trained for ${fams.join(' or ') || 'an unknown family'}, and ${modelName} is ${model.family || 'of another family'}; a LoRA only works on the model family it was trained on`);
            return null;
        }
        if (!person && card.scope === 'person' && people.length >= 2) {
            refuse(cardId, null, `it is a one-person LoRA asked for the whole picture while ${people.length} people are present, which makes their faces blend; put it on one person instead`);
            return null;
        }
        let value, from;
        if (strength === undefined || strength === 'card') ({ value, from } = cardStrength(card));
        else { value = Number(strength); from = 'rule'; }
        if (from === 'none') plan.warnings.push(`${cardLabel(card)} has no recommended strength on its card; 1 is used.`);
        const range = card.strength && typeof card.strength === 'object' ? card.strength : null;
        if (range && Number.isFinite(Number(range.min)) && Number.isFinite(Number(range.max)) && (value < range.min || value > range.max)) {
            plan.warnings.push(`${cardLabel(card)} at ${fmt(value)} is outside its card's range ${range.min} to ${range.max}.`);
        }
        const strengthWords = from === 'rule' ? `at ${fmt(value)}, set by the rule` : from === 'card' ? `at ${fmt(value)}, its card strength` : from === 'range' ? `at ${fmt(value)}, the middle of its card's range` : `at ${fmt(value)}`;
        const where = person ? `on ${person}` : 'on the whole picture';
        const reason = `${cardLabel(card)} ${where} ${strengthWords}: ${why}.`;
        return { card: card.id, file: card.file, strength: value, triggers: list(card.triggers), rule, reason };
    };

    const pushGlobal = e => {
        if (!plan.global.some(g => g.card === e.card)) plan.global.push(e);
    };
    const pushPerson = (pid, e) => {
        const slot = slotOf(pid);
        if (plan.global.some(g => g.card === e.card)) { notes.push(`${cardLabel(byId.get(e.card))} is already on the whole picture, so ${pid} does not take a second copy.`); return; }
        if (!slot.loras.some(l => l.card === e.card)) slot.loras.push(e);
    };

    // Each person's own character LoRA.
    for (const p of people.filter(x => x.lora)) {
        const e = place(p.lora, { person: p.id, why: `${p.id}'s own character LoRA` });
        if (e) pushPerson(p.id, e);
    }

    // Her add rules, in her order.
    for (const r of active.filter(x => x.then?.add)) {
        const cond = r.if || {}, t = r.then;
        const name = `rule ${r.label || r.id}${varNote(r)}`;
        const fail = sceneFails(scene, cond);
        const hasPerson = PERSON_CONDITIONS.some(k => cond[k] !== undefined);
        const matched = people.filter(p => personMeets(p, cond));
        if (fail) { leftOut(t.add, `${name} does not apply, since ${fail}`); continue; }
        if (hasPerson && !matched.length) { leftOut(t.add, `${name} does not apply, since ${personFails(cond)}`); continue; }
        const why = describeRule(r).replace(/\.$/, '');
        if ((t.to || 'picture') === 'person') {
            const targets = hasPerson ? matched : people;
            if (!targets.length) { leftOut(t.add, `${name} puts it on a person, and no one is present`); continue; }
            for (const p of targets) {
                const e = place(t.add, { person: p.id, strength: t.strength, rule: r.id, why: `${name}: ${why}` });
                if (e) pushPerson(p.id, e);
            }
        } else {
            const e = place(t.add, { strength: t.strength, rule: r.id, why: `${name}: ${why}` });
            if (e) pushGlobal(e);
        }
    }

    // A card one rule passed over but another placed is in the plan, so only a leave-out for one person stays beside it.
    const placed = new Set([...plan.global.map(g => g.card), ...plan.people.flatMap(p => p.loras.map(l => l.card))]);
    const refusedIds = new Set(plan.refused.map(r => r.card));
    plan.left = plan.left.filter(l => l.person || (!placed.has(l.card) && !refusedIds.has(l.card)));
    const label = id => cardLabel(byId.get(id)) || id;
    plan.reasons = [
        ...plan.global.map(g => g.reason),
        ...plan.people.flatMap(p => p.loras.map(l => l.reason)),
        ...notes,
        ...plan.left.map(l => `Left out ${label(l.card)}: ${l.reason}.`),
        ...plan.refused.map(r => `Refused ${label(r.card)}${r.person ? ` on ${r.person}` : ''}: ${r.reason}.`),
    ];

    for (const slot of plan.people) slot.triggers = [...new Set(slot.loras.flatMap(l => l.triggers))];
    plan.globalTriggers = [...new Set(plan.global.flatMap(g => g.triggers))];
    return plan;
}
