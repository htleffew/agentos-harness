// IG4 on the page: Story, Characters, Character sheets. One person at a time: the look line, height, noun and sex she can
// edit, the photos by view, her picks, the LoRA and the "before LoRA" mark, with Create look and Use a picture. Reached
// from the Characters card and from a person's record in Story World (openPersonPage). A tap that calls the desk opens one
// small panel with Generate (DECISIONS 2026-11-23, D1 call 4). The rules are in sheets.js and run in node.
import { h, button, clear, chip, field, select, textArea, textInput } from '../ui/dom.js';
import { registerPage } from '../ui/page-registry.js';
import { ctx, isChatOpen, toast } from '../st.js';
import { settings, saveSettings } from '../store.js';
import { fold } from '../memory/fold.js';
import { jobStarted, jobFinished, setJobWaiting } from '../job-activity.js';
import { BANDS } from './prompt-builder.js';
import { deskHeads, deskPhotoFromJob, deskPhotoUrl, uploadDeskPhoto } from './desk-client.js';
import {
    CANDIDATES_MAX, KINDS, LETTERS, PATH_WORDS, VIEWS, addTrainingPhoto, approveView, createLook, cropBox, editSheet, foldName, heightOf, isCopy,
    keepFace, keepPerson, landArms, linkSheet, makeViews, newSheet, ownLookOverHeld, photoKey, pickFace, resolve, resumeSheet, sheetId, sheetStore, uploadName, uploadRule,
    useTrainedLook,
} from './sheets.js';
import { storyKey } from '../memory/capture.js';
import { everyVariationOn } from './scene-picture.js';

export const PAGE_ID = 'person';
const state = { selected: '', busy: new Set(), notes: new Map(), body: null };
const address = () => settings().imageDesk?.address || '';
const store = () => sheetStore(settings());
const save = () => { try { saveSettings(); } catch { /* saved with the next change */ } };
const fromJob = (job, file) => deskPhotoFromJob(address(), job, file);

/** Open the person page on one person (the Characters card's Sheet button, Story World's person records). */
export async function openPersonPage(name) {
    state.selected = String(name || '');
    const { app } = await import('../ui/panel.js');
    if (await app.openPage(PAGE_ID, { focusPage: true })) await app.setExpanded(true);
}

/** The story's card and her persona, as the sheets key them. */
function castOf(c = ctx()) {
    const ch = c.characters?.[c.characterId];
    const card = ch ? { name: ch.name || c.name2, avatar: ch.avatar || '' } : (c.name2 ? { name: c.name2, avatar: '' } : null);
    const persona = c.name1 ? { name: c.name1, avatar: String(globalThis.user_avatar || c.userAvatar || c.name1) } : null;
    return { card, persona, story: storyKey(c) };
}

/** Everyone the page lists: the card, her persona, then the story's side characters (with a sheet or a person record). */
export function peopleList(sheets, { card, persona, story, records = [] }) {
    const out = [];
    const seen = new Set();
    const add = (name, sheet, kind) => { const k = foldName(name); if (!k || seen.has(k)) return; seen.add(k); out.push({ name, sheet, kind }); };
    if (card) add(card.name, sheets.sheets[sheetId({ kind: 'character', avatar: card.avatar, name: card.name })] || null, 'character');
    if (persona) add(persona.name, sheets.sheets[sheetId({ kind: 'persona', avatar: persona.avatar, name: persona.name })] || null, 'persona');
    for (const s of Object.values(sheets.sheets).filter(x => x.kind === 'side' && x.story === story)) add(s.name, s, 'side');
    for (const r of records.filter(x => x.kind === 'person' && x.status !== 'retired' && x.subject)) add(r.subject, null, 'side');
    return out;
}

/** The sheet for a listed person, made when she first opens it (a card or persona is linked to its own sheet until she picks a letter). */
function sheetOf(entry, cast) {
    const s = store();
    if (entry.sheet) return entry.sheet;
    if (entry.kind === 'character') return linkSheet(s, { kind: 'character', avatar: cast.card.avatar, name: cast.card.name });
    if (entry.kind === 'persona') return linkSheet(s, { kind: 'persona', avatar: cast.persona.avatar, name: cast.persona.name });
    const id = sheetId({ kind: 'side', story: cast.story, name: entry.name });
    return (s.sheets[id] ||= newSheet({ kind: 'side', name: entry.name, story: cast.story }));
}

const note = (sheet, words) => { state.notes.set(sheet.id, words); const live = state.body?.querySelector('#ri-sheet-status'); if (live) live.textContent = words; };
const picture = (url, alt) => h('img', { src: url, alt, loading: 'lazy', class: 'ri-sheet-img', decoding: 'async' });

function render(body) {
    state.body = body;
    clear(body);
    const c = ctx();
    if (!isChatOpen()) { body.append(h('p', { class: 'ri-help' }, 'Open a chat to see its people here.')); return; }
    const cast = castOf(c);
    const records = fold(c.chat || [], c.chatMetadata || {}).records || [];
    const list = peopleList(store(), { ...cast, records });
    if (!list.length) { body.append(h('p', { class: 'ri-help' }, 'Open a chat to see its people here.')); return; }
    const entry = list.find(p => foldName(p.name) === foldName(state.selected)) || list[0];
    state.selected = entry.name;
    body.append(
        h('p', { class: 'ri-help' }, 'Each person RI draws has one sheet: how they look, their height, their photos and their LoRA. Pictures are drawn on the image desk when you tap, and every picture goes to your rating page.'),
        h('div', { class: 'ri-sheet-people', role: 'group', 'aria-label': 'People' }, list.map(p => {
            const on = p === entry;
            return h('button', { type: 'button', class: `ri-btn ri-sheet-person${on ? ' ri-btn-primary' : ''}`, 'aria-pressed': String(on), onclick: () => { state.selected = p.name; render(body); } },
                p.name, p.sheet?.look || p.kind !== 'side' ? null : h('span', { class: 'ri-visually-hidden' }, ', no sheet yet'));
        })));
    const sheet = sheetOf(entry, cast);
    // The redraw waits a turn: a change fires on blur, and the focused control must not be taken away inside that event.
    body.append(personSection(sheet, entry, cast, () => { save(); setTimeout(() => { if (state.body === body) render(body); }, 0); }));
    // A job that was on its way when the page last closed: follow it again.
    if (address() && !state.busy.has(sheet.id) && [...(sheet.candidates || []), sheet.viewsJob].some(j => j && ['sent', 'waiting'].includes(j.state))) {
        state.busy.add(sheet.id);
        resumeSheet(sheet, { address: address(), everyVariation: everyVariationOn(settings()), onChange: () => save() }).then(changed => { if (changed && state.body === body) render(body); }).finally(() => state.busy.delete(sheet.id));
    }
}

function personSection(sheet, entry, cast, redraw) {
    const r = resolve(sheet);
    const h_ = heightOf(sheet);
    const marks = [chip(KINDS[sheet.kind]), r.lora ? chip(/^character-[abc]$/i.test(r.lora) ? `Has a LoRA (Character ${r.lora.slice(-1).toUpperCase()})` : `Has a LoRA (${r.lora})`, 'ri-chip-keep') : null, r.beforeLora ? chip('before LoRA', 'ri-chip-wait') : null,
        sheet.letter ? chip(`Character ${sheet.letter}`) : null, sheet.significance ? chip(`Significant: ${PATH_WORDS[sheet.significance.path]}`) : null,
        sheet.loraOffer && !r.lora ? chip('LoRA offered') : null];
    const out = h('section', { class: 'ri-card ri-sheet', 'data-ri-sheet': sheet.id, 'aria-label': `${r.name}'s sheet` },
        h('div', { class: 'ri-card-top' }, h('strong', { class: 'ri-card-name' }, r.name), ...marks),
        h('div', { id: 'ri-sheet-status', class: 'ri-hint', role: 'status', 'aria-live': 'polite' }, state.notes.get(sheet.id) || ''));
    // The one-time link of the card or her persona: A, B and C offered by name.
    if (sheet.kind !== 'side') {
        const options = [{ value: '', label: 'Its own sheet' }, ...LETTERS.map(l => ({ value: l, label: `Character ${l}` }))];
        out.append(field(sheet.kind === 'persona' ? 'This persona is' : 'This card is',
            sheet.kind === 'persona' ? 'Pick a letter to draw this persona with that character\'s LoRA and photos. You chose Character C for Persona A.' : 'Pick a letter to draw this card with that character\'s LoRA and photos.',
            select(options, sheet.letter || '', v => { linkSheet(store(), { kind: sheet.kind, avatar: sheet.avatar, name: sheet.name, letter: v }); redraw(); }, { 'aria-label': `${r.name} is` })));
    } else {
        // A side character can be one of hers too: B in A's chat, or a group member (her question of 1 December).
        const options = [{ value: '', label: 'Its own sheet' }, ...LETTERS.map(l => ({ value: l, label: `Character ${l}` }))];
        out.append(field('This person is', 'Pick a letter to draw this person with that character\'s LoRA and photos.',
            select(options, sheet.letter || '', v => { editSheet(sheet, { letter: v }); redraw(); }, { 'aria-label': `${r.name} is` })));
        if (!sheet.kept && !sheet.significance && !sheet.letter) out.append(h('div', { class: 'ri-row' }, button('Keep this person', () => { keepPerson(store(), { name: sheet.name, aliases: sheet.aliases, story: sheet.story }); redraw(); },
            { title: 'Keeps them: their look line is written with the next capture, and they are offered a LoRA.' })));
    }
    out.append(fields(sheet, r, h_, redraw), photos(sheet, r, redraw), actions(sheet, r, cast, redraw));
    return out;
}

function fields(sheet, r, height, redraw) {
    const edit = changes => { editSheet(sheet, changes); redraw(); };
    const look = textArea(r.look, () => {}, { 'aria-label': `${r.name} look line`, rows: 3, placeholder: 'How they look: apparent age, build, hair, eye colour, a height word, face shape.' });
    look.addEventListener('change', () => edit({ look: look.value }));
    const noun = textInput(r.noun, () => {}, { 'aria-label': `${r.name} noun`, placeholder: 'woman, man, girl' });
    noun.addEventListener('change', () => edit({ noun: noun.value }));
    const cm = h('input', { type: 'number', inputmode: 'numeric', min: 50, max: 260, class: 'text_pole ri-input-num', value: sheet.heightCm ?? '', 'aria-label': `${r.name} height in centimetres` });
    cm.addEventListener('change', () => edit({ heightCm: cm.value }));
    const tone = textInput(r.toneTag || '', () => {}, { 'aria-label': `${r.name} skin tone tag`, placeholder: 'Nordic, Mediterranean, British Isles' });
    tone.addEventListener('change', () => edit({ toneTag: tone.value }));
    return h('div', { class: 'ri-sheet-fields' },
        field('Skin tone tag, pictures only', 'A word the image model reads for skin tone, in place of colour words. It is never part of the story.', tone),
        field('Look line', sheet.edited?.look ? 'Yours. Capture leaves it as you wrote it.' : sheet.lookAsked ? 'The next capture writes it.' : 'Capture writes it once this person becomes part of the story; your edit stays.', look),
        // A look line of her own on a sheet linked to A, B or C replaces the look that goes with the letter's LoRA; one tap goes back.
        ownLookOverHeld(sheet) ? h('div', { class: 'ri-row' }, button('Use the trained look', () => {
            useTrainedLook(sheet);
            note(sheet, `${r.name} uses Character ${sheet.letter}'s trained look again.`);
            redraw();
        }, { title: `Clears this look line, so ${r.name} is drawn with the look that goes with Character ${sheet.letter}'s LoRA.` })) : null,
        h('div', { class: 'ri-row ri-sheet-row' },
            field('Height in cm', `Drawn as ${height.band}${height.source === 'number' ? '' : height.source === 'default' ? ' until you give a number or a band' : ' from the look line'}.`, cm),
            field('Height band', 'When there is no number.', select([{ value: '', label: 'From the look line' }, ...BANDS.map(b => ({ value: b, label: b }))], sheet.heightBand || '', v => edit({ heightBand: v }), { 'aria-label': `${r.name} height band` }))),
        h('div', { class: 'ri-row ri-sheet-row' },
            field('Noun', 'The plain word the picture uses.', noun),
            field('Sex', 'Picks the height scale and the sheet wording.', select([{ value: '', label: 'Not set' }, { value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }], r.sex || '', v => edit({ sex: v }), { 'aria-label': `${r.name} sex` }))));
}

function photos(sheet, r, redraw) {
    const tiles = [];
    for (const v of VIEWS) {
        const got = sheet.views?.[v.id];
        const fromAlbum = r.photos[v.ref]?.from === 'album' ? r.photos[v.ref] : null;
        if (got?.url) {
            const approve = h('button', { type: 'button', class: `ri-btn${got.approved ? ' ri-btn-primary' : ''}`, 'aria-pressed': String(!!got.approved),
                onclick: async () => {
                    try { note(sheet, 'Saving the view on the desk.'); await approveView(sheet, v.id, { fromJob, on: !got.approved }); note(sheet, got.approved ? `${v.label} approved for the sheet.` : `${v.label} taken off the sheet; the picture stays on the desk.`); }
                    catch (err) { note(sheet, err.message); }
                    redraw();
                } }, got.approved ? 'Approved' : 'Approve');
            tiles.push(h('figure', { class: 'ri-sheet-tile', 'data-view': v.id }, picture(got.url, `${r.name}, ${v.label}`), h('figcaption', {}, v.label, got.backups?.length ? ` (${got.backups.length} kept before)` : ''), approve));
        } else if (fromAlbum) {
            tiles.push(h('figure', { class: 'ri-sheet-tile', 'data-view': v.id }, address() ? picture(deskPhotoUrl(address(), fromAlbum.file), `${r.name}, album ${v.ref} photo`) : null, h('figcaption', {}, `${v.label}: album photo, ${fromAlbum.file}`)));
        } else {
            tiles.push(h('figure', { class: 'ri-sheet-tile ri-sheet-gap', 'data-view': v.id }, h('div', { class: 'ri-sheet-gapbox', 'aria-hidden': 'true' }), h('figcaption', {}, `${v.label}: ${v.desk ? 'not drawn yet' : 'the desk has no step for this view yet'}`)));
        }
    }
    const kids = [h('h4', {}, 'Photos by view'), h('div', { class: 'ri-sheet-grid' }, tiles)];
    if (sheet.facePick) kids.push(h('p', { class: 'ri-help' }, `Your face pick: ${sheet.facePick.from === 'scene picture' ? 'kept from a scene picture' : `the candidate at seed ${sheet.facePick.seed}`}.`));
    if (sheet.training?.length) kids.push(h('p', { class: 'ri-help' }, `Training photos: ${sheet.training.length} (${sheet.training.map(p => `${p.original} ${p.use}`).join(', ')}).`));
    const cands = (sheet.candidates || []).filter(c => c.state !== 'cancelled');
    if (cands.length) {
        kids.push(h('h4', {}, 'Face candidates'), h('div', { class: 'ri-sheet-grid' }, cands.map((c, i) => h('figure', { class: 'ri-sheet-tile', 'data-candidate': String(i) },
            c.url ? picture(c.url, `${r.name}, candidate ${i + 1}`) : h('div', { class: 'ri-sheet-gapbox', 'aria-hidden': 'true' }),
            h('figcaption', {}, `Candidate ${i + 1}, seed ${c.seed}: ${c.state === 'done' ? 'drawn' : c.state === 'failed' ? c.error : c.state === 'waiting' ? 'waiting for the desk' : 'on its way'}`),
            c.state === 'done' ? button(sheet.facePick?.job === c.job ? 'Your face pick' : 'Use this face', () => useFace(sheet, c, redraw), { kind: sheet.facePick?.job === c.job ? 'primary' : '' }) : null))));
    }
    return h('div', { class: 'ri-sheet-photos' }, kids);
}

function actions(sheet, r, cast, redraw) {
    const panel = h('div', { class: 'ri-sheet-panel', hidden: true, role: 'group', 'aria-label': 'Create look' });
    const count = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: CANDIDATES_MAX, class: 'text_pole ri-input-num', value: String(store().candidates), 'aria-label': 'Portrait candidates' });
    const generate = h('button', { type: 'button', class: 'ri-btn ri-btn-primary', onclick: () => { panel.hidden = true; runCreate(sheet, Number(count.value), cast, redraw); } }, 'Generate');
    panel.append(h('p', { class: 'ri-help' }, `Draws portraits of ${r.name} from the look line on Z-Image Base at different seeds. You pick one face, then the Krea 2 sheet views are made from it. Every picture goes to your rating page.`),
        field('Candidates', 'How many portraits to pick a face from.', count), h('div', { class: 'ri-row' }, generate, button('Cancel', () => { panel.hidden = true; }, { kind: 'ghost' })));
    const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', class: 'ri-visually-hidden', 'aria-label': `Photo of ${r.name}` });
    file.addEventListener('change', () => { if (file.files?.[0]) usePicture(sheet, file.files[0], redraw); file.value = ''; });
    const confirm = h('div', { class: 'ri-sheet-confirm', id: 'ri-sheet-confirm' });
    const busy = state.busy.has(sheet.id);
    return h('div', { class: 'ri-sheet-actions' },
        h('div', { class: 'ri-row' },
            button('Create look', () => { if (!address()) return note(sheet, 'Set the image desk\'s address in Setup, Connections, Image desk.'); if (!r.look) return note(sheet, `${r.name} has no look line yet. Write one above first.`); panel.hidden = false; count.focus(); }, { disabled: busy }),
            button('Use a picture', () => { if (!address()) return note(sheet, 'Set the image desk\'s address in Setup, Connections, Image desk.'); file.click(); }, { disabled: busy }),
            sheet.facePick && !busy ? button('Make the sheet views', () => runViews(sheet, sheet.facePick.photo, redraw, sheet.facePick.from || 'face pick'), { title: 'The Krea 2 sheet views from your face pick.' }) : null),
        panel, file, confirm);
}

async function runCreate(sheet, count, cast, redraw) {
    const s = store();
    s.candidates = Math.min(CANDIDATES_MAX, Math.max(1, Math.round(count) || s.candidates));
    state.busy.add(sheet.id);
    const id = jobStarted({ job: 'sheet', key: sheet.id });
    note(sheet, `Sending ${s.candidates} portraits to the image desk.`);
    redraw();
    try {
        await createLook(sheet, { address: address(), count: s.candidates, start: 1000 + (Date.now() % 900000), names: [cast.card?.name, cast.persona?.name].filter(Boolean),
            onChange: () => save(), onNote: words => { if (words) { note(sheet, words); setJobWaiting(id, words.replace(/\.$/, '')); } } });
        const done = sheet.candidates.filter(c => c.state === 'done').length;
        const waiting = sheet.candidates.filter(c => c.state === 'waiting');
        note(sheet, waiting.length ? `${waiting[0].error} The portraits draw when the desk answers.` : `${done} of ${sheet.candidates.length} portraits drawn. Pick a face below; they are on your rating page under Character sheets.`);
        jobFinished(id, { ok: done > 0, text: `${done} portraits for ${sheet.name}`, reason: sheet.candidates.find(c => c.error)?.error || '' });
    } finally { state.busy.delete(sheet.id); save(); redraw(); }
}

async function useFace(sheet, candidate, redraw) {
    try { await pickFace(sheet, candidate, { fromJob }); save(); await runViews(sheet, sheet.facePick.photo, redraw, 'face pick'); }
    catch (err) { note(sheet, err.message); redraw(); }
}

async function runViews(sheet, photo, redraw, from) {
    state.busy.add(sheet.id);
    const id = jobStarted({ job: 'sheet', key: `${sheet.id}:views` });
    note(sheet, 'Sending the sheet views to the image desk.');
    redraw();
    try {
        await makeViews(sheet, photo, { address: address(), from, everyVariation: everyVariationOn(settings()), onChange: () => save(), onNote: words => { if (words) { note(sheet, words); setJobWaiting(id, words.replace(/\.$/, '')); } } });
        const ok = sheet.viewsJob.state === 'done';
        const arms = sheet.viewsJob.arms?.length || 0;
        note(sheet, ok ? `The sheet views are drawn. Approve each one you want on the sheet; they are on your rating page too.${arms ? ` ${arms} angle test pictures for the high and low cells are still drawing.` : ''}` : sheet.viewsJob.state === 'waiting' ? `${sheet.viewsJob.error} The views draw when the desk answers.` : sheet.viewsJob.error);
        jobFinished(id, { ok, text: `Sheet views for ${sheet.name}`, reason: sheet.viewsJob.error || '' });
    } finally { state.busy.delete(sheet.id); save(); redraw(); }
    // The angle test arms fill the high and low cells as each one finishes.
    if (sheet.viewsJob?.arms?.length) landArms(sheet, { address: address(), onChange: () => { save(); redraw(); } }).catch(() => {});
}

/** Use a picture: the size rule, the upload, the face crop she confirms, then the training pool or the sheet views. */
async function usePicture(sheet, file, redraw) {
    const held = sheet.kind !== 'side';
    if (held && isCopy(sheet, file.name)) return note(sheet, `${file.name} is a copy of a photo this sheet already has, so it is not added again.`);
    let bmp;
    try { bmp = await createImageBitmap(file); } catch { return note(sheet, 'This file does not open as a picture. Pick a PNG, JPEG or WebP photo.'); }
    const { width, height } = bmp;
    const rule = uploadRule(sheet.kind, width, height);
    if (!rule.ok) { bmp.close?.(); return note(sheet, rule.words); }
    state.busy.add(sheet.id);
    note(sheet, 'Sending the photo to the image desk.');
    try {
        const { photo } = await uploadDeskPhoto(address(), uploadName(sheet, file.type), file);
        const { boxes = [] } = await deskHeads(address(), photo).catch(() => ({ boxes: [] }));
        const box = state.body?.querySelector('#ri-sheet-confirm');
        const crops = (boxes.length ? boxes : [[0, 0, 1000, 1000]]).map((b, i) => {
            const [x, y, w, hgt] = cropBox(b, width, height, boxes.length ? 0.35 : 0);
            const canvas = h('canvas', { width: Math.min(320, w), height: Math.round(Math.min(320, w) * hgt / w), class: 'ri-sheet-crop', role: 'img', 'aria-label': `Face ${i + 1} in the photo` });
            canvas.getContext('2d')?.drawImage(bmp, x, y, w, hgt, 0, 0, canvas.width, canvas.height);
            return h('figure', { class: 'ri-sheet-tile' }, canvas, button(boxes.length > 1 ? `This is ${sheet.name}` : 'Yes, this is the face', () => confirmed(photo)));
        });
        const confirmed = async p => {
            clear(box);
            bmp.close?.();
            if (held) {
                addTrainingPhoto(sheet, { photo: p, original: file.name, use: rule.use, width, height });
                note(sheet, `The photo joined ${sheet.name}'s training photos. ${rule.words}`);
                save(); redraw();
                return;
            }
            sheet.uploads = [...(sheet.uploads || []), { photo: p, key: photoKey(file.name), original: file.name, width, height, at: Date.now() }];
            sheet.facePick = { photo: p, from: 'your photo' };
            save();
            await runViews(sheet, p, redraw, 'your photo');
        };
        if (box) box.replaceChildren(h('p', {}, boxes.length ? `Is this ${sheet.name}'s face?` : 'The desk found no face in this photo. Use it anyway?'), h('div', { class: 'ri-sheet-grid' }, crops),
            button('Not this photo', () => { clear(box); bmp.close?.(); note(sheet, 'Nothing was added. The photo stays in the desk\'s photo folder.'); }, { kind: 'ghost' }));
        note(sheet, boxes.length ? 'Confirm the face crop below.' : 'The desk found no face. Confirm below or pick another photo.');
    } catch (err) {
        bmp.close?.();
        note(sheet, err.message);
    } finally { state.busy.delete(sheet.id); }
}

/** Keep face from a scene picture's receipt (her answer of 30 November): starts that side character's sheet from the face. */
export async function keepFaceFromPicture(name, { job, index = 0 }) {
    const sheet = await keepFace(store(), { name, story: castOf().story, job, index, fromJob });
    save();
    toast('info', `${name}'s sheet starts from this face. Open Story, Characters, Character sheets to make the views.`);
    return sheet;
}

registerPage({ id: PAGE_ID, group: 'story', tab: 'characters', label: 'Character sheets', order: 5,
    help: 'Each person\'s look line, height, photos by view and LoRA, with Create look and Use a picture on the image desk.',
    aliases: 'person page sheet look photo picture lora face portrait character sheet persona side character height',
    // The page draws into a box of its own, so a redraw leaves the panel's header (and its Help link) as it is.
    render: body => { const box = h('div', { class: 'ri-sheet-page' }); body.append(box); render(box); } });
