// Send picture jobs to Image Desk, which keeps the picture and receipt. The extension fetches each finished picture to show it in chat.
//
// The logic here runs in node as well as in the browser (tests/t_desk_client.js); the Setup page section is registered
// only when a page is present.

import { profileFor, referenceLimit, variationContent } from './template-resolve.js';
import { importPrivatePictureProfile, privatePictureProfile, withPrivatePictureProfile } from './private-profile.js';
import { onPhone } from '../st.js';

export const DESK_PORT = 8295;
export const DESK_PAGE = 'image-desk';

/** Normalize the user-entered desk address to a base URL. */
export function deskAddress(text) {
    const raw = String(text ?? '').trim().replace(/\/+$/, '');
    if (!raw) return null;
    let url;
    try { url = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `http://${raw}`); } catch { throw new Error(`"${raw}" is not an address. Type the desk's address, for example 100.64.0.1:8295.`); }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('The desk\'s address starts with http.');
    if (!url.port) url.port = String(DESK_PORT);
    return `${url.protocol}//${url.host}`;
}

// The same canonical FNV-1a the image prompt builder stamps on each request, so a request can be checked against its profile.
export function profileHash(value) {
    const canon = v => Array.isArray(v) ? `[${v.map(canon).join(',')}]` : v && typeof v === 'object'
        ? `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}` : JSON.stringify(v);
    let h = 0x811c9dc5;
    for (const ch of canon(value)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, '0');
}

/**
 * Every way a built request differs from model-profiles.json: the profile's hash, its settings, a size the profile has for
 * this model, and a negative prompt only when CFG uses one. An empty list means the request is what the profile says.
 */
export function profileMismatches(built, profiles) {
    const profile = profileFor(profiles, built?.model);
    if (!profile) return [`model-profiles.json has no model "${built?.model}".`];
    const out = [];
    if (built.profileHash && built.profileHash !== profileHash(profile)) out.push('The request was built from another version of the profile.');
    // A saved variation may change settings on purpose; those count as the profile's for this request.
    const settings = { ...profile.settings, ...(built.refs?.length && profile.withReferences ? profile.withReferences : {}), ...(built.template?.settings || {}) };
    for (const [k, v] of Object.entries(settings)) if (JSON.stringify(built.settings?.[k]) !== JSON.stringify(v)) out.push(`Setting ${k} is ${JSON.stringify(built.settings?.[k])}; the profile says ${JSON.stringify(v)}.`);
    for (const k of Object.keys(built.settings || {})) if (!(k in settings)) out.push(`Setting ${k} is not in the profile.`);
    const sizes = [...Object.values(profile.sizes || {}), ...Object.values(profile.fullBodySizes || {})].map(s => `${s[0]}x${s[1]}`);
    if (built.job !== 'edit' && !sizes.includes(`${built.width}x${built.height}`)) out.push(`Size ${built.width}x${built.height} is not one of the profile's sizes.`);
    const negative = settings.cfg > 1 ? profile.negative : null;
    if ((built.negative ?? null) !== (negative ?? null)) out.push('The negative prompt differs from the profile.');
    const maxRefs = referenceLimit(profile, built.job);
    if ((built.refs?.length || 0) > maxRefs) out.push(`${profile.label} takes ${maxRefs} reference pictures.`);
    return out;
}

/**
 * Send the builder request and seed under the requested function. The desk maps that function to its recipe and variation.
 * Names and aliases let the desk warn about story names in the final prompt. The structured scene supplies the cast,
 * clothing, regions, shot, action and style for LoRA routing.
 */
export function deskJob(built, { fn = built?.functionId, seed, profiles, names = built?.names, scene = built?.loraScene } = {}) {
    if (!fn) throw new Error('A desk job names the extension function it is for.');
    if (profiles) {
        const bad = profileMismatches(built, profiles);
        if (bad.length) throw new Error(`The picture request does not match its model profile. ${bad.join(' ')}`);
    }
    const { model, job, prompt, negative, settings, width, height, refs, slots, upsample, boxes, layout, loras, summary, profileHash: hash } = built;
    // The point of view travels with every job (third where the builder set none), and with first person the facts
    // a prompt-writing step needs (built.view: the view, whose eyes, which parts of the viewer may show).
    const request = { model, job, prompt, negative, settings, width, height, refs: refs || [], slots, upsample, boxes, layout, loras, summary, profileHash: hash,
        names: [...new Set((names || []).filter(Boolean))], scene: scene || null, pov: built.pov === 'first' ? 'first' : 'third' };
    if (request.pov === 'first' && built.view) request.view = built.view;
    return { source: 'ri', function: fn, seed: seed ?? null, request };
}

/** The words she sees while a job waits or runs on the desk. */
export function waitingNote(view) {
    if (!view) return '';
    if (view.state === 'waiting' || view.state === 'queued') return `Image desk: ${view.note}`;
    if (view.state === 'running') return 'Image desk: drawing now.';
    return '';
}

export function unreachableWords(address, err) {
    const where = String(address || '').replace(/^https?:\/\//, '');
    if (err?.name === 'TimeoutError') return `The image desk at ${where} did not answer in time. Check that Tailscale is running on this phone and the desk is running on the PC.`;
    return `The image desk at ${where} did not answer. Check that Tailscale is running on this phone and the desk is running on the PC.`;
}

const sleep = (ms, signal) => new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); reject(signal.reason || new Error('Stopped.')); }, { once: true });
});

async function call(address, path, { fetchImpl = globalThis.fetch, method = 'GET', body, timeoutMs = 10000, signal } = {}) {
    let res;
    try {
        const timeout = AbortSignal.timeout(timeoutMs);
        res = await fetchImpl(`${address}${path}`, { method, body: body ? JSON.stringify(body) : undefined, headers: body ? { 'content-type': 'application/json' } : {},
            signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    } catch (err) {
        if (signal?.aborted) throw err;
        throw Object.assign(new Error(unreachableWords(address, err)), { unreachable: true });
    }
    const type = res.headers.get('content-type') || '';
    const data = type.includes('json') ? await res.json() : null;
    if (!res.ok) throw Object.assign(new Error(data?.error || data?.words || `The image desk answered ${res.status}.`), { status: res.status, data });
    return data;
}

/** The Setup page's Test: is the desk there, and is the card free. */
export async function testDesk(address, { fetchImpl, timeoutMs = 8000 } = {}) {
    let base;
    try { base = deskAddress(address); } catch (err) { return { ok: false, words: err.message }; }
    if (!base) return { ok: false, words: 'Type the desk\'s address first.' };
    try {
        const ping = await call(base, '/api/desk/ping', { fetchImpl, timeoutMs });
        if (!ping?.desk) return { ok: false, words: `Something answered at ${base.replace(/^https?:\/\//, '')}, but it is not the image desk.` };
        const card = await call(base, '/api/desk/card', { fetchImpl, timeoutMs });
        const busy = card.held ? ` The graphics card is busy: ${card.holders.map(h => h.words).join('; ')}.` : ' The graphics card is free.';
        return { ok: true, words: `The image desk answered.${busy}`, card };
    } catch (err) {
        return { ok: false, words: err.message };
    }
}

/**
 * Read the private picture profile (each character's look and LoRAs) from the desk and keep it in settings. Her choice of
 * 5 December: the phone fetches it whenever the desk answers, so she never imports a file. A copy fresher than maxAgeMs is
 * kept; a desk that is down or has no profile leaves the saved one as it is. Returns { ok, words, fetched }.
 */
export async function syncDeskProfile(address, { settings, save = () => {}, fetchImpl, maxAgeMs = 10 * 60000, now = Date.now(), force = false } = {}) {
    let base;
    try { base = deskAddress(address); } catch (err) { return { ok: false, words: err.message }; }
    if (!base || !settings) return { ok: false, words: 'Type the desk\'s address first.' };
    const at = Number(settings.imageDesk?.profileFetchedAt) || 0;
    if (!force && at && now - at < maxAgeMs && privatePictureProfile(settings).version === 1) return { ok: true, fetched: false, words: '' };
    try {
        const data = await call(base, '/api/desk/picture-profile', { fetchImpl, timeoutMs: 8000 });
        importPrivatePictureProfile(settings, JSON.stringify(data));
        settings.imageDesk = { ...(settings.imageDesk || {}), profileFetchedAt: now };
        save();
        return { ok: true, fetched: true, words: 'Your characters\' looks and LoRAs came from the desk.' };
    } catch (err) {
        return { ok: false, fetched: false, words: err.status === 404 ? 'The desk has no picture profile, so pictures of your characters use only what their sheets say.' : err.message };
    }
}

/**
 * What the desk would draw for this job, without drawing it: { recipeName, variationName, prompt, people, ... }. Her choice
 * of 5 December: the picture panel shows the desk's own workflow and words.
 */
export async function previewOnDesk(address, body, { fetchImpl, timeoutMs = 15000 } = {}) {
    const base = deskAddress(address);
    if (!base) throw new Error('Set the image desk\'s address in Setup, Connections, Image desk.');
    return call(base, '/api/desk/preview', { fetchImpl, method: 'POST', body, timeoutMs });
}

/**
 * Send one job and follow it to its picture. onNote(words, view) hears each change of the waiting note, the first time
 * with the job's id in view.id; the result carries the receipt and the picture's address on the desk. A desk that is
 * down fails at once with a plain message.
 */
export async function drawOnDesk(address, body, { fetchImpl, onNote, pollMs = 2000, timeoutMs = 45 * 60000, signal } = {}) {
    const base = deskAddress(address);
    if (!base) throw new Error('Set the image desk\'s address in Setup, Connections, Image desk.');
    const view = await call(base, '/api/desk/jobs', { fetchImpl, method: 'POST', body, signal });
    // The desk's answer to the post names the test arms it queued beside this job (extras); later polls do not repeat them.
    const extras = Array.isArray(view.extras) ? view.extras : [];
    return { ...await followOnDesk(address, view.id, { fetchImpl, onNote, pollMs, timeoutMs, signal, view }), extras };
}

/**
 * Follow a job the desk already has to its picture, by its id (a backdrop sent before the chat reloaded picks up
 * the same job, so the desk draws it once). Same result and errors as drawOnDesk.
 */
export async function followOnDesk(address, id, { fetchImpl, onNote, pollMs = 2000, timeoutMs = 45 * 60000, signal, view = null } = {}) {
    const base = deskAddress(address);
    if (!base) throw new Error('Set the image desk\'s address in Setup, Connections, Image desk.');
    view ||= await call(base, `/api/desk/jobs/${encodeURIComponent(id)}`, { fetchImpl, signal });
    let last;
    const tell = v => { const w = waitingNote(v); if (w !== last) { last = w; try { onNote?.(w, v); } catch { /* a listener must not stop the job */ } } };
    tell(view);
    const end = Date.now() + timeoutMs;
    while (!['done', 'failed', 'cancelled'].includes(view.state)) {
        if (Date.now() > end) throw new Error('The image desk has not finished this picture yet. It stays in the desk\'s queue and on its page.');
        await sleep(pollMs, signal);
        view = await call(base, `/api/desk/jobs/${encodeURIComponent(view.id)}`, { fetchImpl, signal });
        tell(view);
    }
    if (view.state !== 'done') {
        throw Object.assign(new Error(view.note || 'The image desk could not draw this picture.'), { jobState: view.state });
    }
    return { job: view, receipt: view.receipt, pictureUrl: `${base}/api/desk/picture/${encodeURIComponent(view.id)}` };
}

// ---------- the one-time copy of the phone's variations into the desk ----------

/**
 * The variations saved on this phone (template-store.js state), each with its wording and settings folded in from its
 * ancestors, ready for the desk. `done` lists the ids already copied, which are left out.
 */
export function phoneVariations(state, profiles, { done = [] } = {}) {
    const out = [];
    for (const v of Object.values(state?.variations || {})) {
        if (done.includes(v.id)) continue;
        let content = { parts: { ...(v.parts || {}) }, settings: { ...(v.settings || {}) } };
        try { content = variationContent(profiles, state, v.id); } catch { /* a variation for a model this profile no longer has keeps its own changes */ }
        out.push({ id: v.id, name: v.name, model: v.model, job: v.job, family: profileFor(profiles, v.model)?.family || null,
            functions: [...(v.functions || [])], parts: { ...content.parts }, settings: { ...content.settings } });
    }
    return out;
}

/** Copy them to the desk once. Returns the desk's answer: { imported: [{ id, words }], skipped: [{ id, words }] }. */
export async function copyVariationsToDesk(address, list, opts = {}) {
    const base = deskAddress(address);
    if (!base) throw new Error('Set the image desk\'s address in Setup, Connections, Image desk.');
    return call(base, '/api/desk/variations/import', { ...opts, method: 'POST', body: { variations: list }, timeoutMs: opts.timeoutMs ?? 30000 });
}

// ---------- photos on the desk (Use a picture, the face pick, Keep face) ----------

/** Send one photo from the phone to the desk's photo folder. Resolves { photo } (its path in ComfyUI's input folder). */
export async function uploadDeskPhoto(address, name, blob, { fetchImpl = globalThis.fetch, timeoutMs = 120000 } = {}) {
    const base = deskAddress(address);
    if (!base) throw new Error('Set the image desk\'s address in Setup, Connections, Image desk.');
    let res;
    try {
        res = await fetchImpl(`${base}/api/desk/photos?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob, headers: { 'content-type': blob?.type || 'application/octet-stream' }, signal: AbortSignal.timeout(timeoutMs) });
    } catch (err) { throw Object.assign(new Error(unreachableWords(base, err)), { unreachable: true }); }
    const data = (res.headers.get('content-type') || '').includes('json') ? await res.json() : null;
    if (!res.ok) throw Object.assign(new Error(data?.error || `The image desk answered ${res.status}.`), { status: res.status });
    return data;
}

/** A picture the desk drew, as a photo a sheet job can start from. Resolves { photo }. */
export const deskPhotoFromJob = (address, job, file = 0, opts = {}) => call(deskAddress(address), '/api/desk/photos/from-job', { ...opts, method: 'POST', body: { job, file } });

/** Where the heads are in a photo on the desk, as [y0, x0, y1, x1] on 0 to 1000, left to right. Resolves { boxes, words }. */
export const deskHeads = (address, photo, opts = {}) => call(deskAddress(address), `/api/desk/photos/heads?p=${encodeURIComponent(photo)}`, { ...opts, timeoutMs: opts.timeoutMs ?? 120000 });

/** The address of a photo in the desk's photo folder, for the phone to show it. */
export const deskPhotoUrl = (address, photo) => `${deskAddress(address)}/api/desk/photo?p=${encodeURIComponent(photo)}`;

/** Add or remove a picture from the character's training list on the desk. Resolves { img, on }. */
export const trainOnDesk = (address, id, { file = 0, on = true } = {}, opts = {}) => call(deskAddress(address), `/api/desk/jobs/${encodeURIComponent(id)}/train`, { ...opts, method: 'POST', body: { file, on } });

/** Whether the desk holds the graphics card now (drawing: a picture is drawing or more wait). Resolves { held, drawing, holders }. */
export const deskCard = (address, opts = {}) => call(deskAddress(address), '/api/desk/card', { ...opts, timeoutMs: opts.timeoutMs ?? 3000 });

/** Cancel a job that has not started drawing. */
export const cancelDeskJob = (address, id, opts = {}) => call(deskAddress(address), `/api/desk/jobs/${encodeURIComponent(id)}/cancel`, { ...opts, method: 'POST', body: {} });
export const getDeskJob = (address, id, opts = {}) => call(deskAddress(address), `/api/desk/jobs/${encodeURIComponent(id)}`, opts);

// ---------- Setup, Connections, Image desk ----------

/**
 * The desk's address field with Test. store is { get: () => address, set: address => void }; phone, when given, is
 * { list: () => phoneVariations(...), markDone: ids => void } and adds the one-time copy of the phone's variations.
 */
export function renderDeskSetup(body, store, { fetchImpl, phone = null, privateConfig = null, syncProfile = null, mobile = onPhone() } = {}) {
    const doc = body.ownerDocument;
    const el = (tag, attrs = {}, ...kids) => { const e = doc.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'text') e.textContent = v; else e.setAttribute(k, v); } e.append(...kids); return e; };
    const input = el('input', { id: 'ri-desk-address', type: 'url', inputmode: 'url', autocomplete: 'off', spellcheck: 'false',
        placeholder: mobile ? '100.64.0.1:8295' : 'http://127.0.0.1:8295', class: 'text_pole', 'aria-describedby': 'ri-desk-address-help' });
    input.value = store.get() || '';
    const status = el('div', { class: 'ri-hint', role: 'status', 'aria-live': 'polite' });
    const test = el('button', { type: 'button', class: 'menu_button' }, 'Test');
    const save = () => {
        try { const a = deskAddress(input.value); store.set(a || ''); if (a) input.value = a; return a; } catch (err) { status.textContent = err.message; return null; }
    };
    input.addEventListener('change', () => { if (save() !== null) status.textContent = input.value ? 'Saved.' : ''; });
    test.addEventListener('click', async () => {
        const a = save();
        if (!a) return;
        test.disabled = true;
        status.textContent = 'Asking the desk.';
        const r = await testDesk(a, { fetchImpl });
        const synced = r.ok && syncProfile ? await syncProfile(a) : null;
        status.textContent = [r.words, synced?.words].filter(Boolean).join(' ');
        test.disabled = false;
    });
    body.append(
        el('label', { class: 'ri-label', for: 'ri-desk-address', text: 'Image desk address' }),
        el('div', { class: 'ri-hint', id: 'ri-desk-address-help', text: mobile
            ? 'The image desk draws and saves pictures on your PC. Enter its Tailscale address. TauriTavern may ask you to trust it the first time.'
            : 'The image desk draws and saves pictures on the PC. Enter its address. If it runs on this computer, use http://127.0.0.1:8295.' }),
        el('div', { class: 'ri-row' }, input, test), status);
    if (privateConfig) {
        const file = el('input', { type: 'file', accept: 'application/json,.json', hidden: '', 'aria-label': 'Private picture profile file' });
        const chooseFile = el('button', { type: 'button', class: 'menu_button' }, 'Import a private picture profile');
        chooseFile.addEventListener('click', () => file.click());
        const note = el('div', { class: 'ri-hint', role: 'status', 'aria-live': 'polite',
            text: privateConfig.loaded() ? 'Your characters\' looks and LoRAs are saved on this device. The extension refreshes them from the desk.' : 'The extension reads your characters\' looks and LoRAs from the desk once it answers. You can also import a version 1 JSON file.' });
        file.addEventListener('change', async () => {
            const selected = file.files?.[0];
            if (!selected) return;
            try {
                await privateConfig.import(await selected.text());
                note.textContent = 'Private picture profile saved. Picture jobs now use it on your configured Image Desk.';
            } catch (err) {
                note.textContent = err.message;
            } finally {
                file.value = '';
            }
        });
        body.append(chooseFile, file, note);
    }
    // The one-time offer: variations saved on this phone go to the desk, which keeps every variation from now on.
    const pending = phone?.list() || [];
    let copy = null;
    if (pending.length) {
        const said = el('div', { class: 'ri-hint', role: 'status', 'aria-live': 'polite' });
        copy = el('button', { type: 'button', class: 'menu_button' }, pending.length === 1 ? 'Copy it to the desk' : `Copy all ${pending.length} to the desk`);
        copy.addEventListener('click', async () => {
            const a = save();
            if (!a) { said.textContent = 'Type the desk\'s address first.'; return; }
            copy.disabled = true;
            said.textContent = 'Copying.';
            try {
                const r = await copyVariationsToDesk(a, pending, { fetchImpl });
                phone.markDone([...r.imported, ...r.skipped.filter(s => s.variation)].map(x => x.id));
                said.textContent = [...r.imported, ...r.skipped].map(x => `${x.name}: ${x.words}`).join(' ');
                copy.remove();
            } catch (err) {
                said.textContent = err.message;
                copy.disabled = false;
            }
        });
        body.append(
            el('label', { class: 'ri-label', text: mobile ? 'Variations saved on this phone' : 'Variations saved on this computer' }),
            el('div', { class: 'ri-hint', text: `${pending.map(v => v.name).join(', ')}. The desk keeps the copied variations and chooses which one to use for each function. Your edits to a single prompt stay on this device.` }),
            el('div', { class: 'ri-row' }, copy), said);
    }
    return { input, test, status, copy };
}

if (typeof document !== 'undefined') {
    Promise.all([import('../ui/page-registry.js'), import('../store.js'), import('./prompt-builder.js')]).then(([{ registerPage }, { settings, saveSettings }, { loadProfiles }]) => {
        const desk = () => settings().imageDesk || {};
        const store = { get: () => desk().address || '', set: a => { settings().imageDesk = { ...desk(), address: a }; saveSettings(); } };
        let profiles = null;
        loadProfiles().then(p => { profiles = p; }).catch(err => console.error('[RI] model profiles not loaded for the image desk page', err));
        const phone = {
            list: () => (profiles ? phoneVariations(settings().imagePrompts, withPrivatePictureProfile(profiles), { done: desk().copiedVariations || [] }) : []),
            markDone: ids => { settings().imageDesk = { ...desk(), copiedVariations: [...new Set([...(desk().copiedVariations || []), ...ids])] }; saveSettings(); },
        };
        registerPage({ id: DESK_PAGE, group: 'setup', tab: 'connections', subgroup: 'Connections', label: 'Image desk', withoutChat: true, order: 3,
            help: 'Connect to the desktop service that draws images and copy saved image variations to it.',
            aliases: 'image desk pictures comfyui tailscale address desktop picture variations copy',
            render: b => renderDeskSetup(b, store, { phone, syncProfile: a => syncDeskProfile(a, { settings: settings(), save: saveSettings, force: true }), privateConfig: {
                loaded: () => privatePictureProfile(settings()).version === 1,
                import: text => { importPrivatePictureProfile(settings(), text); saveSettings(); },
            } }) });
        // A saved desk address brings the profile in at load, so the sheets show each character before the first picture.
        if (desk().address) syncDeskProfile(desk().address, { settings: settings(), save: saveSettings }).catch(() => {});
    }).catch(err => console.error('[RI] image desk page not registered', err));
}
