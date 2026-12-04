import { KEY } from '../st.js';

export const PICTURE_LETTERS = Object.freeze(['A', 'B', 'C']);
const EMPTY = Object.freeze({ held: Object.freeze({}), body: Object.freeze({}), adapters: Object.freeze({}) });
const validId = /^[a-z0-9_-]+$/i;
// A file may sit in subfolders, written with either slash (ComfyUI on Windows lists a LoRA as "folder\\file").
const validFile = value => /^[^/\\:]+(?:[/\\][^/\\:]+)*$/.test(value) && !value.split(/[/\\]/).some(part => part === '..' || part === '.');

const localSettings = () => globalThis.SillyTavern?.getContext?.()?.extensionSettings?.[KEY];
export function privatePictureProfile(settings = localSettings()) {
    const profile = settings?.imagePrivateProfile;
    return profile?.version === 1 && profile.held && profile.body && profile.adapters ? profile : EMPTY;
}

function object(value, field) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Invalid ${field}.`);
    return value;
}

function text(value, field, test = () => true) {
    if (typeof value !== 'string' || !test(value)) throw new Error(`Invalid ${field}.`);
    return value;
}

function entries(value, label, convert, validKey = key => validId.test(key)) {
    return Object.fromEntries(Object.entries(object(value ?? {}, label)).map(([key, entry]) => {
        if (!validKey(key)) throw new Error(`Invalid ${label} identifier.`);
        return [key, convert(object(entry, label))];
    }));
}

function heldPerson(person) {
    const result = {};
    for (const field of ['noun', 'sex', 'toneTag', 'look']) {
        if (person[field] !== undefined) result[field] = text(person[field], field);
    }
    if (person.lora !== undefined) result.lora = text(person.lora, 'character adapter identifier', value => validId.test(value));
    if (person.heightCm !== undefined) {
        if (!Number.isFinite(person.heightCm) || person.heightCm <= 0) throw new Error('Invalid character height.');
        result.heightCm = person.heightCm;
    }
    if (person.hairAndEyesOnly !== undefined) {
        if (typeof person.hairAndEyesOnly !== 'boolean') throw new Error('Invalid character visibility setting.');
        result.hairAndEyesOnly = person.hairAndEyesOnly;
    }
    result.photos = {};
    if (person.photos !== undefined) {
        const photos = object(person.photos, 'character references');
        for (const field of ['face', 'body']) {
            if (photos[field] !== undefined) result.photos[field] = text(photos[field], 'reference filename', validFile);
        }
    }
    return result;
}

function anatomyWords(value = []) {
    if (!Array.isArray(value)) throw new Error('Invalid anatomy wording list.');
    return value.map(word => text(word, 'anatomy wording'));
}

function bodyWords(body) {
    return {
        ...(body.words === undefined ? {} : { words: text(body.words, 'body description') }),
        nudeOnly: anatomyWords(body.nudeOnly),
        never: anatomyWords(body.never),
        byFamily: entries(body.byFamily, 'model family wording', row => ({
            form: text(row.form, 'wording form', value => value === 'clause' || value === 'sentence'),
            text: text(row.text, 'model family description'),
        })),
    };
}

function adaptersByModel(adapters) {
    return entries(adapters, 'model adapters', model => entries(model, 'character adapters', adapter => {
        if (!Number.isFinite(adapter.strength)) throw new Error('Invalid adapter strength.');
        return { file: text(adapter.file, 'adapter filename', validFile), strength: adapter.strength,
            trigger: text(adapter.trigger, 'adapter trigger', value => /^\w+$/.test(value)) };
    }));
}

/** Load only the data used for drawing. Extra notes and provenance stay in the source file. */
export function importPrivatePictureProfile(settings, json) {
    const raw = object(JSON.parse(json), 'private picture profile');
    if (raw.version !== 1) throw new Error('Unsupported private picture profile version.');
    const profile = {
        version: raw.version,
        held: entries(raw.held, 'character slot', heldPerson, key => PICTURE_LETTERS.includes(key)),
        body: entries(raw.body, 'character body wording', bodyWords),
        adultMale: anatomyWords(raw.adultMale),
        adapters: adaptersByModel(raw.adapters),
    };
    settings.imagePrivateProfile = profile;
    return profile;
}

/** Apply the local image configuration at read time so new imports take effect without a reload. */
export function withPrivatePictureProfile(base, settings) {
    const local = privatePictureProfile(settings);
    if (local === EMPTY) return base;
    const models = Object.fromEntries(Object.entries(base.models || {}).map(([name, model]) => [
        name, Object.hasOwn(local.adapters, name) ? { ...model, loras: { ...model.loras, ...local.adapters[name] } } : model,
    ]));
    return { ...base, models, practice: { ...base.practice, adultMale: local.adultMale, herBody: { ...base.practice?.herBody, ...local.body } } };
}
