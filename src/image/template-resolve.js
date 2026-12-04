// IG8 item 8: which template wording and settings a request uses. Pure functions over the shipped profile and the
// saved state (template-store.js keeps that state in the extension settings); no storage and no checks here, so the
// builder can import it without a cycle.
//
// Saved state, as template-store.js stores it:
//   { templates: { 'model|job': { part: text } },            her one override per template (only parts that differ)
//     variations: { id: { id, name, parent, model, job,       a named variation; parent is 'default' or another id
//                         parts: { part: text },              parts that differ from its parent
//                         settings: { key: value },           settings that differ from its parent (keys of the model's settings)
//                         functions: [functionId],            the extension functions it is chosen for
//                         created, updated } } }
// A function has at most one chosen variation. The shipped default is never changed; a variation whose parent is
// 'default' starts from the shipped default, not from her override.

export const DEFAULT = 'default';
export const templateKey = (model, job) => `${model}|${job}`;
export const referenceLimit = (profile, job) => profile.references?.maxByJob?.[job] ?? profile.references?.max ?? 0;

const JOB_LABELS = { new_person: 'new person', one_known: 'one known person', group: 'two or more people', interaction: 'people interacting', face_on_body: 'face on body', edit: 'edit or repaint' };

/**
 * The extension's image functions a variation can be chosen for, each with the job it builds. Today each function is
 * one job (IG6's Picture button picks the job from the scene); profiles.functions, when present, adds or renames them.
 */
export function functionsOf(profiles) {
    if (profiles?.functions && typeof profiles.functions === 'object') {
        return Object.entries(profiles.functions).map(([id, f]) => ({ id, label: f.label || id, job: f.job }));
    }
    return (profiles?.jobs || []).map(job => ({ id: job, label: JOB_LABELS[job] || job, job }));
}

/**
 * The model block a key names: a key of models as it is, or a key of workflows.variants as its model's block with the
 * variant's settings over it and, when it names a loraModel, that model's LoRAs (the two-person Regional QKV draws the Base
 * LoRAs on the bf16 Turbo file). null when the key names neither.
 */
export function profileFor(profiles, key) {
    const own = profiles?.models?.[key];
    if (own) return own;
    const v = profiles?.workflows?.variants?.[key];
    const base = v && profiles?.models?.[v.model];
    if (!base) return null;
    return { ...base, settings: { ...base.settings, ...(v.settings || {}) }, loras: v.loraModel ? profiles.models[v.loraModel]?.loras || {} : base.loras, variantOf: v.model };
}

/** The shipped default parts for a model and job, a fresh copy. */
export function defaultParts(profiles, model, job) {
    const family = profileFor(profiles, model)?.family;
    const entry = profiles?.templates?.families?.[family]?.[job];
    if (!entry) throw new Error(`There is no template for ${model} and ${job}.`);
    return { ...entry.parts };
}

/** The variations from the root down to `id` (parent first). Throws on a missing parent or a loop. */
export function variationChain(state, id) {
    const all = state?.variations || {};
    const chain = [];
    const seen = new Set();
    for (let cur = id; cur && cur !== DEFAULT;) {
        if (seen.has(cur)) throw new Error(`Variation ${cur} is its own ancestor.`);
        seen.add(cur);
        const v = all[cur];
        if (!v) throw new Error(`There is no variation ${cur}.`);
        chain.unshift(v);
        cur = v.parent;
    }
    return chain;
}

/** The variation chosen for an extension function, or null. */
export function chosenFor(state, functionId) {
    return Object.values(state?.variations || {}).find(v => (v.functions || []).includes(functionId)) || null;
}

/** A variation's parts and settings with its ancestors folded in (shipped default underneath). */
export function variationContent(profiles, state, id) {
    const chain = variationChain(state, id);
    const v = chain[chain.length - 1];
    const parts = defaultParts(profiles, v.model, v.job);
    const settings = {};
    for (const step of chain) {
        Object.assign(parts, step.parts || {});
        Object.assign(settings, step.settings || {});
    }
    return { variation: v, parts, settings };
}

/**
 * The wording and settings a request uses.
 * - `variation` 'default': the shipped default alone.
 * - `variation` an id: that variation (its model and job must match).
 * - otherwise: the variation chosen for the function `functionId` (default: the job) when it is for this model, else
 *   her override of this template, else the shipped default.
 * Returns { parts, settings, source: 'default' | 'override' | 'variation', variation: { id, name } | null, overridden: [part] }.
 */
export function resolveTemplate(profiles, model, job, state = {}, { variation = null, functionId = job } = {}) {
    const shipped = defaultParts(profiles, model, job);
    let picked = null;
    if (variation && variation !== DEFAULT) {
        picked = state?.variations?.[variation];
        if (!picked) throw new Error(`There is no variation ${variation}.`);
        if (picked.model !== model || picked.job !== job) throw new Error(`Variation "${picked.name}" is for ${picked.model} and ${picked.job}, not ${model} and ${job}.`);
    } else if (!variation) {
        const chosen = chosenFor(state, functionId);
        if (chosen && chosen.model === model && chosen.job === job) picked = chosen;
    }
    if (picked) {
        const { parts, settings } = variationContent(profiles, state, picked.id);
        return { parts, settings, source: 'variation', variation: { id: picked.id, name: picked.name }, overridden: Object.keys(parts).filter(k => parts[k] !== shipped[k]) };
    }
    const own = variation === DEFAULT ? {} : state?.templates?.[templateKey(model, job)] || {};
    const parts = { ...shipped };
    for (const [k, v] of Object.entries(own)) if (k in shipped && typeof v === 'string') parts[k] = v;
    const overridden = Object.keys(parts).filter(k => parts[k] !== shipped[k]);
    return { parts, settings: {}, source: overridden.length ? 'override' : 'default', variation: null, overridden };
}

/** The model a function draws with when no model is named: its chosen variation's model, else her ratings' choice. */
export function modelFor(profiles, state, functionId) {
    const chosen = chosenFor(state, functionId);
    if (chosen) return chosen.model;
    const job = functionsOf(profiles).find(f => f.id === functionId)?.job || functionId;
    return profiles?.choice?.[job]?.model || null;
}

/** The workflow built for a model and job (workflows.list in the profile), or null. */
export function workflowFor(profiles, model, job) {
    const workflows = profiles?.workflows;
    const rootOf = key => workflows?.variants?.[key]?.model || key;
    for (const [id, r] of Object.entries(workflows?.list || {})) {
        if (rootOf(r.model) === rootOf(model) && r.job === job) return { id, label: r.label, model: r.model };
    }
    return null;
}
