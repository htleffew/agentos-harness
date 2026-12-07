// IG8 item 8: her editable image prompt defaults, saved in the extension settings. The interface IG3's desk and IG6's
// Picture button call. Every function takes the profile (model-profiles.json) first and an optional last argument
// { store, names }:
//   store  { read(): object, save(): void }, where read() returns the saved state object (created when missing).
//          Default: the extension settings, settings().imagePrompts, saved through SillyTavern (src/store.js).
//   names  the story names to warn about (characters, aliases, places); pass every name the chat knows.
// Her text is hers: a story name in it, or a word her ratings found the model exaggerates (practice.exaggeration),
// comes back as a warning and is saved. A write is refused only when the template would not work (an unknown part
// or slot, a dropped slot that carries the people or the references, a stray brace, a bad setting); then
// ImagePromptError names what is wrong and nothing is saved.
//
// Templates (one override per model and job)
//   listTemplates(profiles)                       [{ model, job, family, modelLabel, jobLabel, source, overridden }]
//   getTemplate(profiles, model, job)             { model, job, parts, defaults, slots, source, overridden }
//   checkTemplate(profiles, model, job, parts)    { ok, problems: [{ part, message }], warnings: [{ part, message }] }
//   saveTemplate(profiles, model, job, parts)     saves the parts that differ from the shipped default; returns getTemplate() plus warnings
//   resetTemplate(profiles, model, job, part?)    back to the shipped default (one part, or all)
// Variations (named, with a parent, chosen per extension function)
//   listVariations(profiles, { model?, job? })    [{ id, name, parent, model, job, functions, parts, settings, created, updated }]
//   getVariation(profiles, id)                    the variation with its full parts and settings (ancestors folded in)
//   createVariation(profiles, { name, from, model?, job?, parts?, settings? })   from 'default' or a variation id (a duplicate)
//   updateVariation(profiles, id, { parts?, settings? })   a part or setting equal to the parent's is dropped from the delta
//   renameVariation(profiles, id, name)
//   deleteVariation(profiles, id)                 children keep their wording: they take its changes and its parent
//   chooseVariation(profiles, id, functionId)     the builder uses it for that function; one variation per function
//   unchooseVariation(profiles, functionId)       the function goes back to the override or the default
//   functionsOf(profiles)                         [{ id, label, job }]
// Wildcards
//   checkWildcardList(name, text)                  { ok, options, problems: [{ line, message }], warnings: [{ line, message }] }
// customState() returns the saved state for buildImagePrompt({ custom }).
import { ImagePromptError, lookPractice, namesIn, toAscii, wordsIn } from './prompt-builder.js';
import { slotsOf } from './prompt-templates.js';
import { parseWildcards } from './wildcards.js';
import { DEFAULT, defaultParts, functionsOf, profileFor, resolveTemplate, templateKey, variationChain, variationContent } from './template-resolve.js';
import { saveSettings, settings } from '../store.js';

export { DEFAULT, functionsOf };

// Slots a saved part must keep: the ones that carry people, references or the edit itself. Anything else she may drop.
export const REQUIRED_SLOTS = ['people', 'block', 'targets', 'lead', 'id', 'ref', 'faceRef', 'n', 'slots', 'what', 'to'];
const NAME_MAX = 60;

/** The extension settings: settings().imagePrompts, saved through SillyTavern's debounced settings save. */
function defaultStore() {
    return {
        read() {
            const st = settings();
            if (!st.imagePrompts || typeof st.imagePrompts !== 'object') st.imagePrompts = {};
            return st.imagePrompts;
        },
        save() { saveSettings(); },
    };
}

/** A store over a plain object, for tests and for the desk's own copy. */
export function memoryStore(state = {}) {
    let saves = 0;
    return { read: () => state, save: () => { saves += 1; }, get saves() { return saves; }, state };
}

function stateOf(store) {
    const st = store.read();
    if (!st.templates || typeof st.templates !== 'object') st.templates = {};
    if (!st.variations || typeof st.variations !== 'object') st.variations = {};
    return st;
}

/** The saved state for buildImagePrompt({ custom }). */
export function customState({ store = defaultStore() } = {}) {
    return stateOf(store);
}

const JOB_LABELS = { new_person: 'new person', one_known: 'one known person', group: 'two or more people', interaction: 'people interacting', face_on_body: 'face on body', edit: 'edit or repaint' };

function needTemplate(profiles, model, job) {
    const profile = profileFor(profiles, model);
    if (!profile) throw new ImagePromptError(`Unknown image model "${model}".`);
    if (!profile.jobs.includes(job)) throw new ImagePromptError(`${profile.label} has no template for the ${JOB_LABELS[job] || job} job.`);
    try {
        return { profile, shipped: defaultParts(profiles, model, job) };
    } catch (error) {
        throw new ImagePromptError(error.message);
    }
}

// ---------- checks ----------

/** Warnings for her own text: a story name, and a word her ratings found this model exaggerates. Never a refusal. */
function textWarnings(text, names, practice) {
    const out = namesIn(text, names).map(n => `It names "${n}", a story name; image prompts leave story names out.`);
    const words = practice ? wordsIn(text, practice.words) : [];
    if (words.length) out.push(`It uses ${words.map(w => `"${w}"`).join(', ')}, which her ratings found this model draws exaggerated (IG8 item 5).`);
    return out;
}

/**
 * Check template parts against the shipped default: plain text, only the slots its default part uses, and every slot
 * that carries people or references kept (problems, which refuse the save). A story name or a word this model
 * exaggerates comes back in warnings, and the save goes ahead.
 */
export function checkTemplate(profiles, model, job, parts, { names = [] } = {}) {
    const { shipped } = needTemplate(profiles, model, job);
    const practice = lookPractice(profiles, model);
    const problems = [], warnings = [];
    for (const [part, text] of Object.entries(parts || {})) {
        const add = message => problems.push({ part, message });
        if (!(part in shipped)) { add(`There is no part "${part}" in this template; its parts are ${Object.keys(shipped).join(', ')}.`); continue; }
        if (typeof text !== 'string') { add('A template part is plain text.'); continue; }
        if (!text.trim() && slotsOf(shipped[part]).some(s => REQUIRED_SLOTS.includes(s))) { add('This part carries the people or the references, so it cannot be empty.'); continue; }
        for (const message of textWarnings(text.replace(/\{[A-Za-z][A-Za-z0-9_]*\}/g, ' '), names, practice)) warnings.push({ part, message });
        const allowed = new Set(slotsOf(shipped[part]));
        const used = slotsOf(text);
        const unknown = [...new Set(used.filter(s => !allowed.has(s)))];
        if (unknown.length) add(`{${unknown.join('}, {')}} ${unknown.length > 1 ? 'are' : 'is'} not filled here; this part can use ${allowed.size ? `{${[...allowed].join('}, {')}}` : 'no slots'}.`);
        const missing = [...allowed].filter(s => REQUIRED_SLOTS.includes(s) && !used.includes(s));
        if (missing.length) add(`Keep {${missing.join('}, {')}}; ${missing.length > 1 ? 'they carry' : 'it carries'} the people or the references.`);
        if (/[{}]/.test(text.replace(/\{[A-Za-z][A-Za-z0-9_]*\}/g, ''))) add('A brace is only used around a slot name.');
    }
    return { ok: problems.length === 0, problems, warnings };
}

function refuse(result) {
    if (result.ok) return;
    throw new ImagePromptError(result.problems.map(p => `${p.part}: ${p.message}`).join(' '), { problems: result.problems });
}

function checkSettings(profile, settings) {
    const problems = [];
    for (const [key, value] of Object.entries(settings || {})) {
        if (!(key in profile.settings)) { problems.push({ part: `settings.${key}`, message: `${profile.label} has no setting "${key}".` }); continue; }
        const want = profile.settings[key];
        const okType = typeof want === 'number' ? Number.isFinite(value) && value >= 0
            : typeof want === 'string' ? typeof value === 'string' && value.trim() !== '' && /^[\x20-\x7e]+$/.test(value)
                : typeof want === 'boolean' ? typeof value === 'boolean' : false;
        if (!okType) problems.push({ part: `settings.${key}`, message: `${key} takes ${typeof want === 'number' ? 'a number of 0 or more' : typeof want === 'string' ? 'plain text' : typeof want === 'boolean' ? 'on or off' : 'no change'}.` });
    }
    return problems;
}

// ---------- templates ----------

export function listTemplates(profiles, { store = defaultStore() } = {}) {
    const st = stateOf(store);
    const out = [];
    for (const [model, p] of Object.entries(profiles.models)) {
        for (const job of p.jobs) {
            const r = resolveTemplate(profiles, model, job, { templates: st.templates }, { variation: null, functionId: null });
            out.push({ model, job, family: p.family, modelLabel: p.label, jobLabel: JOB_LABELS[job] || job, source: r.source, overridden: r.overridden });
        }
    }
    return out;
}

export function getTemplate(profiles, model, job, { store = defaultStore() } = {}) {
    const { shipped } = needTemplate(profiles, model, job);
    const st = stateOf(store);
    const r = resolveTemplate(profiles, model, job, { templates: st.templates }, { variation: null, functionId: null });
    return { model, job, parts: r.parts, defaults: shipped, slots: Object.fromEntries(Object.entries(shipped).map(([k, v]) => [k, slotsOf(v)])), source: r.source, overridden: r.overridden };
}

export function saveTemplate(profiles, model, job, parts, { store = defaultStore(), names = [] } = {}) {
    const { shipped } = needTemplate(profiles, model, job);
    const checked = checkTemplate(profiles, model, job, parts, { names });
    refuse(checked);
    const st = stateOf(store);
    const key = templateKey(model, job);
    const next = { ...(st.templates[key] || {}) };
    for (const [part, text] of Object.entries(parts)) {
        if (text === shipped[part]) delete next[part];
        else next[part] = text;
    }
    if (Object.keys(next).length) st.templates[key] = next;
    else delete st.templates[key];
    store.save();
    return { ...getTemplate(profiles, model, job, { store }), warnings: checked.warnings };
}

export function resetTemplate(profiles, model, job, part = null, { store = defaultStore() } = {}) {
    needTemplate(profiles, model, job);
    const st = stateOf(store);
    const key = templateKey(model, job);
    if (part && st.templates[key]) {
        delete st.templates[key][part];
        if (!Object.keys(st.templates[key]).length) delete st.templates[key];
    } else {
        delete st.templates[key];
    }
    store.save();
    return getTemplate(profiles, model, job, { store });
}

// ---------- variations ----------

function needVariation(st, id) {
    const v = st.variations[id];
    if (!v) throw new ImagePromptError(`There is no variation ${id}.`);
    return v;
}

function cleanName(st, name, selfId = null) {
    const n = toAscii(name ?? '').trim();
    if (!n) throw new ImagePromptError('Give the variation a name.');
    if (n.length > NAME_MAX) throw new ImagePromptError(`Keep the name to ${NAME_MAX} characters.`);
    const clash = Object.values(st.variations).find(v => v.id !== selfId && v.name.toLowerCase() === n.toLowerCase());
    if (clash) throw new ImagePromptError(`A variation is already called "${clash.name}".`);
    return n;
}

function newId(st) {
    let i = Object.keys(st.variations).length + 1;
    while (st.variations[`v${i}`]) i += 1;
    return `v${i}`;
}

const now = () => new Date().toISOString();

export function listVariations(profiles, { model = null, job = null, store = defaultStore() } = {}) {
    const st = stateOf(store);
    return Object.values(st.variations).filter(v => (!model || v.model === model) && (!job || v.job === job))
        .map(v => ({ id: v.id, name: v.name, parent: v.parent, model: v.model, job: v.job, functions: [...(v.functions || [])], parts: { ...v.parts }, settings: { ...v.settings }, created: v.created, updated: v.updated }));
}

export function getVariation(profiles, id, { store = defaultStore() } = {}) {
    const st = stateOf(store);
    const v = needVariation(st, id);
    const { parts, settings } = variationContent(profiles, st, id);
    return { id: v.id, name: v.name, parent: v.parent, model: v.model, job: v.job, functions: [...(v.functions || [])], created: v.created, updated: v.updated,
        parts, settings, own: { parts: { ...v.parts }, settings: { ...v.settings } } };
}

/** Parts and settings that differ from what the parent gives. */
function delta(profiles, st, parent, model, job, parts, settings) {
    const base = parent === DEFAULT ? { parts: defaultParts(profiles, model, job), settings: {} } : variationContent(profiles, st, parent);
    const profileSettings = profileFor(profiles, model).settings;
    const p = {}, s = {};
    for (const [k, v] of Object.entries(parts || {})) if (v !== base.parts[k]) p[k] = v;
    for (const [k, v] of Object.entries(settings || {})) if (v !== (k in base.settings ? base.settings[k] : profileSettings[k])) s[k] = v;
    return { parts: p, settings: s };
}

function checkVariation(profiles, model, job, parts, settings, names) {
    const { profile } = needTemplate(profiles, model, job);
    const result = checkTemplate(profiles, model, job, parts, { names });
    const problems = [...result.problems, ...checkSettings(profile, settings)];
    refuse({ ok: !problems.length, problems });
    return result.warnings;
}

export function createVariation(profiles, { name, from = DEFAULT, model, job, parts = {}, settings = {} } = {}, { store = defaultStore(), names = [] } = {}) {
    const st = stateOf(store);
    if (from !== DEFAULT) {
        const parent = needVariation(st, from);
        if ((model && model !== parent.model) || (job && job !== parent.job)) throw new ImagePromptError(`A variation of "${parent.name}" keeps its model and job.`);
        ({ model, job } = parent);
    }
    if (!model || !job) throw new ImagePromptError('A variation of the default names its model and job.');
    const warnings = checkVariation(profiles, model, job, parts, settings, names);
    const id = newId(st);
    const d = delta(profiles, st, from, model, job, parts, settings);
    st.variations[id] = { id, name: cleanName(st, name), parent: from, model, job, parts: d.parts, settings: d.settings, functions: [], created: now(), updated: now() };
    store.save();
    return { ...getVariation(profiles, id, { store }), warnings };
}

export function updateVariation(profiles, id, { parts = {}, settings = {} } = {}, { store = defaultStore(), names = [] } = {}) {
    const st = stateOf(store);
    const v = needVariation(st, id);
    const warnings = checkVariation(profiles, v.model, v.job, parts, settings, names);
    const d = delta(profiles, st, v.parent, v.model, v.job, { ...v.parts, ...parts }, { ...v.settings, ...settings });
    v.parts = d.parts;
    v.settings = d.settings;
    v.updated = now();
    store.save();
    return { ...getVariation(profiles, id, { store }), warnings };
}

export function renameVariation(profiles, id, name, { store = defaultStore() } = {}) {
    const st = stateOf(store);
    const v = needVariation(st, id);
    v.name = cleanName(st, name, id);
    v.updated = now();
    store.save();
    return getVariation(profiles, id, { store });
}

export function deleteVariation(profiles, id, { store = defaultStore() } = {}) {
    const st = stateOf(store);
    const v = needVariation(st, id);
    for (const child of Object.values(st.variations).filter(c => c.parent === id)) {
        // The child keeps the wording it had: it takes over the deleted variation's changes beneath its own.
        child.parts = { ...v.parts, ...child.parts };
        child.settings = { ...v.settings, ...child.settings };
        child.parent = v.parent;
        child.updated = now();
    }
    delete st.variations[id];
    store.save();
    return { deleted: id, functions: [...(v.functions || [])] };
}

export function chooseVariation(profiles, id, functionId, { store = defaultStore() } = {}) {
    const st = stateOf(store);
    const v = needVariation(st, id);
    const fn = functionsOf(profiles).find(f => f.id === functionId);
    if (!fn) throw new ImagePromptError(`Unknown image function "${functionId}".`);
    if (fn.job !== v.job) throw new ImagePromptError(`"${v.name}" is a ${JOB_LABELS[v.job] || v.job} template; ${fn.label} builds ${JOB_LABELS[fn.job] || fn.job}.`);
    variationChain(st, id);
    for (const other of Object.values(st.variations)) other.functions = (other.functions || []).filter(f => f !== functionId);
    v.functions.push(functionId);
    v.updated = now();
    store.save();
    return getVariation(profiles, id, { store });
}

export function unchooseVariation(profiles, functionId, { store = defaultStore() } = {}) {
    const st = stateOf(store);
    for (const v of Object.values(st.variations)) v.functions = (v.functions || []).filter(f => f !== functionId);
    store.save();
    return { functionId, variation: null };
}

// ---------- wildcards ----------

/**
 * Check a wildcard file before the desk saves it. Problems (refused): a name that __name__ cannot match (letters,
 * digits, _ and - only) and a list with no option. Warnings (saved anyway): a line that names a story name. Options may
 * name other wildcards as __name__; the builder warns per model when a pick carries a word that model exaggerates.
 */
export function checkWildcardList(name, text, { names = [] } = {}) {
    const problems = [], warnings = [];
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(String(name ?? ''))) problems.push({ line: 0, message: 'A wildcard name uses letters, digits, _ and - only.' });
    String(text ?? '').split(/\r?\n/).forEach((raw, i) => {
        const line = raw.trim();
        if (!line || line.startsWith('#')) return;
        for (const message of textWarnings(line.replace(/__[A-Za-z0-9][A-Za-z0-9_-]*?__/g, ' '), names, null)) warnings.push({ line: i + 1, message });
    });
    const options = parseWildcards(text);
    if (!options.length) problems.push({ line: 0, message: 'A wildcard list needs at least one option.' });
    return { ok: problems.length === 0, options, problems, warnings };
}
