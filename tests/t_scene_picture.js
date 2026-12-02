// IG6: who is drawn and how, the request the desk gets, the per-swipe record, the token in later requests and the
// prompt-first setting. A fake desk on a free port stands in for her desktop. Made-up people only.
// Run with: node --test tests/t_scene_picture.js
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
    DESK_GAPS, PICTURE_KEY, POV_WORDS, RATING_SET, addPictureTokens, allPictures, buildPicture, builderPeople, builderShot, cardFacts, nextNumber, pictureJob,
    pictureOf, planPerson, planPicture, promptFirstOn, readShot, receiptLines, recordFromBuilt, revisePicture, sendPicture, stillThere, storePicture,
    targetOf, tokenOf, waitingPictures, faceFixJob, fixablePeople, keepFaceFix, nudeWordsFor, trainLetter, everyVariationOn, adultShot, chatAdultSetting, setChatAdult,
    pictureScene, peopleSources,
} from '../src/image/scene-picture.js';
import { profileMismatches } from '../src/image/desk-client.js';
import { HELD, applyLooks, description, linkSheet, resolve, newSheet, editSheet, sheetStore } from '../src/image/sheets.js';

const profiles = JSON.parse(readFileSync(new URL('../src/image/model-profiles.json', import.meta.url), 'utf8'));

// Made-up people: a card linked to Character C, her persona linked to A, B, a persona with photos and no LoRA, side characters.
const sheet = (name, o = {}) => { const s = newSheet({ kind: o.kind || 'side', name, letter: o.letter || null, story: 's' }); if (o.edit) editSheet(s, o.edit); if (o.facePick) s.facePick = o.facePick; if (o.bodyPick) s.bodyPick = o.bodyPick; return resolve(s); };
const LENA = sheet('Lena', { kind: 'character', letter: 'C' });
const HALE = sheet('Hale', { kind: 'character', letter: 'A' });
const BRAM = sheet('Bram', { kind: 'character', letter: 'B' });
const ME = sheet('Rowan', { kind: 'persona', edit: { look: 'a woman in her twenties with short black hair', sex: 'female', noun: 'woman' }, facePick: { photo: 'desk/rowan_face.png', job: 'j' }, bodyPick: { photo: 'desk/rowan_body.png', job: 'j' } });
const MIRA = sheet('Mira', { edit: { look: 'a woman in her forties with a wiry build and short grey hair', sex: 'female', noun: 'woman' } });
const KEPT = sheet('Tobin', { edit: { look: 'a man in his sixties with a white beard', sex: 'male', noun: 'man' }, facePick: { photo: 'desk/tobin_face.png', job: 'j' }, bodyPick: { photo: 'desk/tobin_body.png', job: 'j' } });
const plan = (sheets, shot = {}, pov = 'third', personaName = 'Rowan') => planPicture({ people: sheets.map(s => planPerson(s, { persona: s.name === personaName })), shot, pov, profiles });
const touch = { people: [{ code: 'P1', contact: 'touching' }, { code: 'P2', contact: 'touching' }] };

test('the function and model for each pairing the desk has', () => {
    const lena = plan([LENA]);
    assert.deepEqual([lena.functionId, lena.job, lena.model, lena.untested, lena.gap], ['one_known', 'one_known', 'zimage_base', false, ''], 'C alone on Z-Image Base with her LoRA');
    const bram = plan([BRAM]);
    assert.deepEqual([bram.functionId, bram.model], ['one_known', 'zimage_base'], 'B alone');
    const pair = plan([LENA, HALE]);
    assert.deepEqual([pair.functionId, pair.job, pair.model, pair.untested], ['group', 'group', 'zimage_turbo_bf16', false], 'C with A apart: Regional QKV');
    const touching = plan([HALE, LENA], touch);
    assert.deepEqual([touching.functionId, touching.job, touching.model, touching.untested], ['interaction', 'interaction', 'flux3', false], 'two people touching: FLUX 3 full with boxes');
    const adult = plan([HALE, LENA], { ...touch, adult: true });
    assert.deepEqual([adult.functionId, adult.model, adult.untested], ['interaction', 'juggernaut_z', false], 'the shot call said adult: Juggernaut Z');
    assert.ok(adult.rules.some(r => /adult workflow/.test(r.text)));
});

test('a persona before LoRA, a side character from words and one with a kept face', () => {
    const me = plan([ME]);
    assert.deepEqual([me.functionId, me.model, me.beforeLora, me.gap], ['one_known', 'flux3_distilled', true, ''], 'from her photos on FLUX 3 fast, marked before LoRA, on the photo workflow the desk gained in IG6');
    const mira = plan([MIRA]);
    assert.deepEqual([mira.functionId, mira.job, mira.model, mira.gap, mira.untested], ['new_person', 'new_person', 'zimage_turbo', '', false], 'from her look line on Z-Image Turbo');
    const kept = plan([KEPT]);
    assert.deepEqual([kept.model, kept.beforeLora, kept.gap], ['flux3_distilled', false, '']);
});

test('pairings no workflow covers draw with the nearest method, marked untested (her answer of 30 November)', () => {
    const ab = plan([HALE, BRAM]);
    assert.deepEqual([ab.model, ab.untested], ['zimage_turbo_bf16', true], 'A and B apart: Regional QKV, a pairing her ratings never covered');
    const bc = plan([BRAM, LENA], touch);
    assert.deepEqual([bc.model, bc.untested], ['flux3', true], 'B and C touching');
    const three = plan([HALE, BRAM, LENA]);
    assert.deepEqual([three.functionId, three.job, three.model, three.untested, three.gap], ['group', 'group', 'zimage_turbo_bf16', true, ''], 'three with LoRAs: one region each (her answer of 1 December)');
    const mixed = plan([LENA, MIRA]);
    assert.deepEqual([mixed.functionId, mixed.model, mixed.untested, mixed.gap], ['group', 'zimage_turbo_bf16', true, ''], 'two where one has no LoRA: one region each, no longer a gap');
    const adultOne = plan([LENA], { adult: true });
    assert.deepEqual([adultOne.model, adultOne.untested], ['zimage_base', true], 'an adult scene for one has no adult workflow yet');
    assert.ok(adultOne.rules.some(r => /nearest method/.test(r.text)));
    for (const p of [ab, bc, three, mixed]) assert.ok(p.rules.some(r => /untested/.test(r.text) && /30 November/.test(r.source)));
});

// B81: her Picture tap of 1 December (Hale as A, her persona as C, Jory with no photos and no LoRA) and her answer "Regional,
// 3 regions (Recommended)".
const HER = sheet('Heather', { kind: 'persona', letter: 'C' });
const JORY = sheet('Jory', { edit: { look: 'a wiry young man with a shaved head and a scar on his chin', sex: 'male', noun: 'man' } });

test('three people with a LoRA among them draw one region each, untested, with the rule naming her answer of 1 December', () => {
    for (const [sheets, shot] of [[[HALE, HER, JORY], {}], [[HALE, HER, JORY], touch], [[JORY, HALE, MIRA, KEPT], {}]]) {
        const p = plan(sheets, shot, 'third', 'Heather');
        assert.deepEqual([p.functionId, p.model, p.untested, p.gap], ['group', 'zimage_turbo_bf16', true, ''], sheets.map(s => s.name).join(', '));
        assert.ok(p.rules.some(r => /one region each/.test(r.text) && /1 December/.test(r.source) && /Regional, 3 regions/.test(r.source)));
        assert.ok(!p.rules.some(r => /Two people with their own LoRAs/.test(r.text)));
    }
    // In her own eyes the persona is not drawn: Hale and Jory, one with a LoRA, one without.
    const mine = plan([HALE, HER, JORY], {}, 'first', 'Heather');
    assert.deepEqual([mine.people.map(x => x.name), mine.functionId, mine.model, mine.gap], [['Hale', 'Jory'], 'group', 'zimage_turbo_bf16', '']);
    // Two people with LoRAs touching, without photos for both, keep the two-person Regional QKV workflow.
    const pair = planPicture({ people: [planPerson(HALE), { ...planPerson(LENA), photos: 0 }], shot: touch, profiles });
    assert.deepEqual([pair.model, pair.untested, pair.gap], ['zimage_turbo_bf16', true, '']);
    assert.ok(pair.rules.some(r => /Two people with their own LoRAs/.test(r.text)));
});

test('the job for three people sends each person\'s region data: LoRA id, file and trigger, or their look words', () => {
    const sheets = [HALE, HER, JORY];
    const p = plan(sheets, {}, 'third', 'Heather');
    const codes = sheets.map((s, i) => ({ code: `P${i + 1}` }));
    const shot = readShot({ shot: 'medium', people: [{ code: 'P1', place: 'left', action: 'talking', contact: 'apart' }, { code: 'P2', place: 'middle', action: 'listening', contact: 'apart' }, { code: 'P3', place: 'right', action: 'laughing', contact: 'apart' }] }, codes);
    const built = buildPicture({ profiles, plan: p, people: builderPeople(p, sheets, { shot, codes, profiles }), scene: { place: 'a tavern' }, shot, pov: 'third', seed: 9 });
    assert.deepEqual(profileMismatches(built, profiles), []);
    const body = pictureJob(built, { profiles, everyVariation: true });
    assert.deepEqual([body.function, body.variations, body.request.model], ['group', 'all', 'zimage_turbo_bf16']);
    const people = body.request.scene.people;
    assert.deepEqual(people.map(x => [x.character, x.lora, x.loraTrigger]), [
        ['character-a', profiles.models.zimage_base.loras['character-a'].file, 'zka7'],
        ['character-c', profiles.models.zimage_base.loras['character-c'].file, 'zkc7'],
        [null, null, null]]);
    assert.match(people[2].look, /shaved head/, 'the person with no LoRA goes by his look words');
    assert.match(body.request.prompt, /zka7 man.*zkc7 woman.*shaved head/s, 'left to right, each LoRA person opening with their trigger');
    for (const s of sheets) assert.ok(!body.request.prompt.includes(s.name), s.name);
});

test('the casts the desk cannot draw say in plain words what was not drawn and why, naming no ticket', () => {
    for (const words of Object.values(DESK_GAPS)) {
        assert.match(words, /^Nothing was drawn: /);
        assert.ok(!/\b(IG|B)\d+\b|ticket/i.test(words), words);
    }
    const five = plan([HALE, HER, JORY, MIRA, KEPT], {}, 'third', 'Heather');
    assert.equal(five.gap, DESK_GAPS.tooMany);
    const strangers = plan([MIRA, JORY]);
    assert.equal(strangers.gap, DESK_GAPS.noLikeness, 'nobody with a LoRA and someone with no photos');
    assert.ok(!('repaint' in DESK_GAPS), 'the repaint gap is gone');
});

test('in your eyes the persona is the viewer and is not drawn; the view goes on the request', () => {
    const p = plan([ME, HALE], {}, 'first');
    assert.deepEqual(p.people.map(x => x.name), ['Hale']);
    assert.deepEqual([p.functionId, p.model], ['one_known', 'zimage_base']);
    assert.throws(() => plan([ME], {}, 'first'), /nobody but your persona/);
    assert.equal(builderShot({ shot: 'close' }, 'first').framing, 'pov');
    assert.equal(builderShot({ shot: 'pov' }, 'third').framing, 'medium');
    assert.deepEqual(POV_WORDS, { third: 'Third person', first: 'Your eyes' });
});

test('each person wears this reply\'s outfit, hidden clothes left out; with none on this reply, the sheet\'s', () => {
    const facts = cardFacts([{ name: 'Lena', outfit: { v: [{ item: 'a green wool coat' }, { item: 'a red slip', hidden: true }] }, doing: 'pouring tea', holding: { v: 'a teapot' } }, { name: 'Hale' }]);
    const hale = { ...HALE, outfit: 'a leather jerkin' };
    const p = plan([LENA, HALE]);
    const shot = readShot({ shot: 'medium', people: [{ code: 'P1', place: 'left', action: 'pouring tea for P2', contact: 'apart' }, { code: 'P2', place: 'right', action: 'leaning back', contact: 'apart' }] }, [{ code: 'P1' }, { code: 'P2' }]);
    const people = builderPeople(p, [LENA, hale], { facts, shot, codes: [{ code: 'P1' }, { code: 'P2' }] });
    assert.deepEqual(people[0].outfit, [{ item: 'a green wool coat' }]);
    assert.equal(people[0].holding, 'a teapot');
    assert.equal(people[1].outfit, 'a leather jerkin', 'no outfit on this reply: the sheet\'s');
    assert.equal(people[0].position, 'left');
    const built = buildPicture({ profiles, plan: p, people, scene: { place: 'a kitchen', time: 'evening' }, shot, pov: 'third', seed: 7 });
    assert.match(built.prompt, /green wool coat/);
    assert.ok(!/red slip/.test(built.prompt), 'hidden clothes stay out');
    for (const n of ['Lena', 'Hale']) assert.ok(!built.prompt.includes(n), n);
});

test('B77: a reply with no record draws the place, time and outfit the shot call read from it; the card and the reply\'s own place still come first', () => {
    const codes = [{ code: 'P1', name: 'Mira', noun: 'woman' }];
    const asked = { place: true, time: true, outfit: [true] };
    const shot = readShot({ shot: 'medium', shape: 'portrait', camera: 'eye level', action: '', adult: false, location: 'a farmhouse kitchen', time: 'late evening',
        people: [{ code: 'P1', action: 'kneading dough', expression: '', gaze: '', place: 'middle', contact: 'apart', outfit: 'a flour-dusted apron over a green dress', condition: 'a bandaged left forearm' }] }, codes, asked);
    const p = plan([MIRA]);
    const people = builderPeople(p, [MIRA], { facts: {}, shot, codes });
    assert.equal(people[0].outfit, 'a flour-dusted apron over a green dress');
    assert.equal(people[0].outfitFrom, 'reply');
    // What earlier replies carry gives way to what this reply states.
    const sc = pictureScene({ scene: { where: 'Mira\'s old cottage', when: 'noon' }, own: { place: '', time: '' }, shot });
    assert.deepEqual([sc.place, sc.time, sc.sources.place.from, sc.sources.time.from], ['a farmhouse kitchen', 'late evening', 'reply', 'reply']);
    const built = buildPicture({ profiles, plan: p, people, scene: { place: sc.place, time: sc.time, properNouns: ['Mira'] }, shot, pov: 'third', seed: 3 });
    assert.match(built.prompt, /flour-dusted apron over a green dress/);
    assert.match(built.prompt, /farmhouse kitchen/);
    assert.match(built.prompt, /late evening/);
    assert.doesNotMatch(built.prompt, /bandaged/, 'a condition stays out of the prompt');
    assert.doesNotMatch(built.prompt, /Mira/);
    // The receipt says where each came from.
    const record = { ...recordFromBuilt({ ...built, sources: { ...sc.sources, ...peopleSources(people, shot, codes, 'reply') }, plan: p }, {}), shotAnswer: shot, castNames: ['Mira'] };
    const lines = receiptLines(record).lines.map(([k, v]) => `${k}: ${v}`);
    for (const want of ['People: named in the reply', 'Place: a farmhouse kitchen, read from the reply by the shot call', 'Time: late evening, read from the reply by the shot call',
        'Mira wears: a flour-dusted apron over a green dress, read from the reply by the shot call', 'Mira\'s condition: a bandaged left forearm, read from the reply by the shot call; left out of the prompt']) {
        assert.ok(lines.some(l => l.startsWith(want)), `${want}\n${lines.join('\n')}`);
    }
    // The card's outfit on this reply and the reply's own place come first; a reading left empty falls back to what earlier replies carry.
    assert.equal(builderPeople(p, [MIRA], { facts: { mira: { outfit: 'a riding cloak' } }, shot, codes })[0].outfit, 'a riding cloak');
    assert.equal(pictureScene({ scene: { where: 'The mill' }, own: { place: 'The mill' }, shot }).sources.place.from, 'record');
    assert.deepEqual(pictureScene({ scene: { where: 'The mill' }, own: {}, shot: { location: '' } }).sources.place, { text: 'The mill', from: 'earlier' });
    // A reply with a full record: no source lines beyond what it always showed.
    const plainRecord = { ...recordFromBuilt(built, {}), sources: { place: { text: 'x', from: 'record' }, time: { text: 'y', from: 'record' }, people: 'record', outfits: [{ name: 'Mira', text: 'a coat', from: 'card', condition: '' }] } };
    assert.ok(!receiptLines(plainRecord).lines.some(([k]) => /Place|Time|People|wears|condition/.test(k)));
});

test('the desk job names the extension function, keeps names in names and the scene in scene, and matches its profile', () => {
    for (const [sheets, shot] of [[[LENA], {}], [[LENA, HALE], {}], [[HALE, LENA], touch], [[HALE, LENA], { ...touch, adult: true }], [[MIRA], {}]]) {
        const p = plan(sheets, shot);
        const codes = sheets.map((s, i) => ({ code: `P${i + 1}` }));
        const people = builderPeople(p, sheets, { shot: readShot(shot, codes), codes });
        const built = buildPicture({ profiles, plan: p, people, scene: { place: 'the Gilded Hound', properNouns: ['Gilded Hound'] }, shot: readShot(shot, codes), pov: 'third', seed: 3 });
        assert.deepEqual(profileMismatches(built, profiles), [], `${p.model} request matches its profile`);
        const body = pictureJob(built, { profiles });
        assert.equal(body.function, p.functionId);
        assert.equal(body.request.pov, 'third');
        assert.equal(body.ratingSet, RATING_SET);
        assert.deepEqual(body.request.names.sort(), [...sheets.flatMap(s => [s.name, ...(s.aliases || [])]), 'Gilded Hound'].sort());
        assert.equal(body.request.scene.people.length, sheets.length);
        for (const s of sheets) assert.ok(!body.request.prompt.includes(s.name), s.name);
        assert.ok(!body.request.prompt.includes('Gilded'));
        if (p.model === 'zimage_base') assert.equal(body.request.scene.people[0].character, 'character-c', 'the desk finds C by her LoRA');
    }
});

test('an edited prompt keeps its story names for the desk\'s check, and its warnings never refuse her words', () => {
    const p = plan([LENA]);
    const built = buildPicture({ profiles, plan: p, people: builderPeople(p, [LENA], { codes: [{ code: 'P1' }] }), scene: {}, shot: {}, pov: 'third' });
    const edited = revisePicture(built, `${built.prompt} Lena smiles.`);
    assert.equal(edited.edited, true);
    assert.ok(edited.warnings.some(w => /Lena/.test(w)));
    const body = pictureJob(edited, { profiles });
    assert.ok(body.request.names.includes('Lena'));
    assert.equal(recordFromBuilt(edited, body).edited, true);
});

// ---------- the record per swipe ----------

const reply = (texts, at = 0) => ({ mes: texts[at], swipe_id: at, swipes: [...texts], swipe_info: texts.map(() => ({ extra: {} })), extra: {} });

test('the record lives on the swipe it was drawn for, and swiping back shows that swipe\'s own picture', () => {
    const m = reply(['First take.', 'Second take.']);
    const r0 = storePicture(m, { target: targetOf(m), number: 1, state: 'done', pictureUrl: 'u1' });
    assert.equal(pictureOf(m).number, 1);
    assert.equal(m.swipe_info[0].extra[PICTURE_KEY].number, 1);
    // Swipe to the second take (SillyTavern copies that slot's extra into the message).
    m.swipe_id = 1; m.mes = m.swipes[1]; m.extra = structuredClone(m.swipe_info[1].extra);
    assert.equal(pictureOf(m), null, 'the second swipe has no picture');
    storePicture(m, { target: targetOf(m), number: 2, state: 'done', pictureUrl: 'u2' });
    m.swipe_id = 0; m.mes = m.swipes[0]; m.extra = structuredClone(m.swipe_info[0].extra);
    assert.equal(pictureOf(m).pictureUrl, 'u1');
    assert.equal(r0.swipe, 0);
    assert.equal(allPictures([{ is_user: true, mes: 'hi' }, m]).length, 2);
    assert.equal(nextNumber([m]), 3);
});

test('a picture drawn while she swiped goes on the swipe it was drawn for, and is dropped if that swipe was edited or deleted', async () => {
    const m = reply(['First take.']);
    const target = targetOf(m);
    let release;
    const draw = () => new Promise(res => { release = () => res({ job: { id: 'j9' }, pictureUrl: 'http://d/api/desk/picture/j9', receipt: { recipe: 'r' } }); });
    const sending = sendPicture({ address: 'x', message: m, record: { target, number: 1, body: {} }, draw });
    // She swipes to a new take while it draws.
    m.swipes.push('A new take.'); m.swipe_info.push({ extra: {} }); m.swipe_id = 1; m.mes = m.swipes[1]; m.extra = {};
    release();
    const r = await sending;
    assert.equal(r.state, 'done');
    assert.equal(pictureOf(m), null, 'nothing shows on the new take');
    assert.equal(m.swipe_info[0].extra[PICTURE_KEY].pictureUrl, 'http://d/api/desk/picture/j9', 'it went on the take it was drawn for');
    // Edited meanwhile: dropped.
    const e = reply(['Old words.']);
    const t2 = targetOf(e);
    const late = sendPicture({ address: 'x', message: e, record: { target: t2, number: 1, body: {} }, draw });
    e.mes = 'New words.'; e.swipes[0] = 'New words.';
    release();
    assert.equal(await late, null);
    assert.equal(stillThere(e, t2), false);
    // A deleted reply (no longer in the chat): live() gives null, so nothing is written.
    const d = reply(['Gone soon.']);
    const lost = sendPicture({ address: 'x', message: d, record: { target: targetOf(d), number: 1, body: {} }, draw, live: () => null });
    release();
    assert.equal(await lost, null);
});

test('a reload follows the same job by its saved id; a desk that lost it gets the request again; no workflow is said plainly', async () => {
    const m = reply(['Take.']);
    const followed = [];
    const r = await sendPicture({ address: 'x', message: m, record: { target: targetOf(m), number: 1, body: {}, jobId: 'j4', state: 'sent' },
        follow: async (a, id) => { followed.push(id); return { job: { id }, pictureUrl: `u/${id}`, receipt: {} }; }, draw: () => { throw new Error('no new job'); } });
    assert.deepEqual(followed, ['j4']);
    assert.equal(r.state, 'done');
    const lost = await sendPicture({ address: 'x', message: m, record: { target: targetOf(m), number: 2, body: {}, jobId: 'j5', state: 'sent' }, follow: async () => { throw Object.assign(new Error('No such job.'), { status: 404 }); } });
    assert.deepEqual([lost.state, lost.jobId], ['waiting', null]);
    assert.equal(waitingPictures([m]).length, 1);
    const none = await sendPicture({ address: 'x', message: m, record: { target: targetOf(m), number: 3, body: {} }, draw: async () => { throw Object.assign(new Error('One known person draws Character A, B or C alone.'), { status: 422 }); } });
    assert.equal(none.state, 'no_workflow');
    assert.match(none.error, /Character A, B or C/);
});

// ---------- the token ----------

test('a shown picture goes into later requests as one short token at its own reply, so the opening stays the same', () => {
    const a = reply(['They met at the docks.']);
    storePicture(a, { target: targetOf(a), number: 4, state: 'done', pictureUrl: 'u', summary: 'medium shot of the woman, at the docks' });
    const b = reply(['Later, the rain.']);
    storePicture(b, { target: targetOf(b), number: 5, state: 'sent', summary: 'not yet drawn' });
    const chat = [{ is_user: false, mes: 'Opening.' }, { is_user: true, mes: 'Hello.' }, a, { is_user: true, mes: 'And?' }, b];
    const prompt = [...chat];
    assert.equal(addPictureTokens(prompt), 1);
    assert.equal(tokenOf(pictureOf(a)), '[Picture 4: medium shot of the woman, at the docks]');
    assert.equal(prompt[2].mes, 'They met at the docks.\n\n[Picture 4: medium shot of the woman, at the docks]');
    assert.equal(a.mes, 'They met at the docks.', 'the chat itself is not changed');
    assert.deepEqual(prompt.slice(0, 2), chat.slice(0, 2), 'everything before the picture\'s reply is as it was');
    const next = [...chat, { is_user: true, mes: 'Next.' }];
    addPictureTokens(next);
    assert.equal(next[2].mes, prompt[2].mes, 'the next request carries the same token at the same place');
    assert.equal(addPictureTokens(prompt), 0, 'never twice');
});

test('the receipt names every rule with its source and carries no score', () => {
    const p = plan([HALE, BRAM]);
    const built = buildPicture({ profiles, plan: p, people: builderPeople(p, [HALE, BRAM], { codes: [{ code: 'P1' }, { code: 'P2' }] }), scene: {}, shot: {}, pov: 'third', seed: 11 });
    const rec = recordFromBuilt(built, pictureJob(built, { profiles }));
    const { lines, rules } = receiptLines({ ...rec, receipt: { recipe: 'two-people-regional', notes: ['A pairing your ratings have not covered yet.'] } });
    assert.ok(rules.length >= 5 && rules.every(r => r.text && r.source));
    assert.ok(lines.some(([k]) => k === 'Untested'));
    assert.ok(lines.some(([k, v]) => k === 'View' && v === 'Third person'));
    assert.ok(!JSON.stringify(lines).match(/score|rating of|quality/i));
});

test('Show the prompt before drawing is off by default, with this chat\'s choice over the setting', () => {
    assert.equal(promptFirstOn({}, null), false);
    assert.equal(promptFirstOn({ imagePicture: { promptFirst: true } }, null), true);
    assert.equal(promptFirstOn({ imagePicture: { promptFirst: true } }, { imagePicture: { promptFirst: false } }), false);
    assert.equal(promptFirstOn({}, { imagePicture: { promptFirst: true } }), true);
});

// ---------- against a fake desk ----------

test('a fake desk: the job body, the waiting note, an unreachable desk and the picture address', async () => {
    const posts = [];
    let polls = 0;
    const server = http.createServer((req, res) => {
        let body = '';
        req.on('data', c => { body += c; });
        req.on('end', () => {
            const send = (code, v) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
            if (req.url === '/api/desk/jobs' && req.method === 'POST') { posts.push(JSON.parse(body)); return send(202, { id: 'p1', state: 'waiting', note: 'Waiting for the graphics card: 2 jobs ahead of this one.' }); }
            if (req.url === '/api/desk/jobs/p1') return send(200, ++polls < 2 ? { id: 'p1', state: 'running' } : { id: 'p1', state: 'done', receipt: { model: 'zimage_base', recipe: 'character-c-one-person' } });
            send(404, { error: 'no' });
        });
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const address = `127.0.0.1:${server.address().port}`;
    try {
        const p = plan([LENA]);
        const built = buildPicture({ profiles, plan: p, people: builderPeople(p, [LENA], { codes: [{ code: 'P1' }] }), scene: {}, shot: {}, pov: 'third', seed: 5 });
        const m = reply(['Take.']);
        const notes = [];
        const fast = (a, b, o) => import('../src/image/desk-client.js').then(d => d.drawOnDesk(a, b, { ...o, pollMs: 10 }));
        const r = await sendPicture({ address, message: m, record: { target: targetOf(m), number: 1, ...recordFromBuilt(built, pictureJob(built, { profiles })) }, onNote: w => notes.push(w), draw: fast });
        assert.equal(posts.length, 1, 'one desk job');
        assert.equal(posts[0].function, 'one_known');
        assert.deepEqual(profileMismatches(posts[0].request, profiles), []);
        assert.ok(notes.some(n => /2 jobs ahead/.test(n)), notes.join(' | '));
        assert.equal(r.state, 'done');
        assert.equal(r.pictureUrl, `http://${address}/api/desk/picture/p1`);
        assert.equal(r.receipt.recipe, 'character-c-one-person');
        assert.equal(pictureOf(m).jobId, 'p1');
    } finally { server.close(); }
    const m2 = reply(['Take.']);
    const down = await sendPicture({ address: '127.0.0.1:9', message: m2, record: { target: targetOf(m2), number: 1, body: { function: 'one_known', request: {} } } });
    assert.equal(down.state, 'waiting');
    assert.match(down.error, /did not answer/);
});

test('an adult moment draws everyone nude, with her nude wording only for the parts the shot shows', () => {
    const P = { practice: { herBody: { 'character-c': { nudeOnly: ['small, dark nipples', 'trimmed pubic hair'] } } } };
    const man = { sex: 'male', lora: 'character-a' }, c = { sex: 'female', lora: 'character-c' }, other = { sex: 'female', lora: null };
    assert.equal(nudeWordsFor(man, { shot: 'full_body', camera: 'eye level' }, P), 'a man with a large erect circumcised penis and natural pubic hair');
    assert.equal(nudeWordsFor(c, { shot: 'full_body', camera: 'eye level' }, P), 'small, dark nipples, trimmed pubic hair');
    assert.equal(nudeWordsFor(c, { shot: 'medium', camera: 'eye level' }, P), 'small, dark nipples', 'half body: no groin words');
    assert.equal(nudeWordsFor(man, { shot: 'medium', camera: 'eye level' }, P), '', 'half body: no penis words');
    assert.equal(nudeWordsFor(c, { shot: 'close', camera: 'eye level' }, P), '', 'head and shoulders: none');
    assert.equal(nudeWordsFor(man, { shot: 'full_body', camera: 'from behind' }, P), '', 'from behind: none (DECISIONS 1 December)');
    assert.equal(nudeWordsFor(other, { shot: 'full_body', camera: 'eye level' }, P), '', 'a woman with no body words of her own gets none');
    // The card's outfit drops, and the builder writes nude and the words.
    const p = planPicture({ people: [planPerson(HALE), planPerson(LENA)], shot: { adult: true, people: [{ code: 'P1', contact: 'touching' }, { code: 'P2', contact: 'touching' }] }, profiles });
    const shot = { shot: 'full_body', camera: 'eye level', adult: true, people: [{ code: 'P1', place: 'left' }, { code: 'P2', place: 'right' }] };
    const people = builderPeople(p, [HALE, LENA], { facts: { hale: { outfit: 'a coat' } }, shot, codes: [{ code: 'P1' }, { code: 'P2' }], profiles });
    assert.ok(people.every(x => x.nude === true && x.outfit === ''), JSON.stringify(people.map(x => [x.nude, x.outfit])));
});

test('A, B and C carry her brief\'s words and their heights; C names no hair colour', () => {
    assert.equal(HELD.A.heightCm, 198);
    assert.equal(HELD.C.heightCm, 157);
    assert.match(HELD.A.look, /blue-gray eyes, long thick wavy ash-blond hair past his shoulders in partial braids/);
    assert.doesNotMatch(HELD.A.look, /muscular/, 'her note: slightly too muscular build');
    assert.match(HELD.B.look, /hazel-green eyes, thick medium-length naturally wavy dark brown hair/);
    assert.doesNotMatch(HELD.C.look, /burgundy|red|copper|auburn/);
    const c = resolve(linkSheet(sheetStore({}), { kind: 'persona', avatar: 'c.png', name: 'Cass', letter: 'C' }));
    assert.equal(c.heightCm, 157, 'a linked sheet takes the height');
});

test('each person\'s expression from the shot call goes after their look and before their clothes', () => {
    const codes = [{ code: 'P1' }, { code: 'P2' }];
    const shot = readShot({ shot: 'medium', shape: 'landscape', camera: 'eye level', adult: false, action: '', people: [
        { code: 'P1', action: 'leaning on the counter', expression: 'a tense, guarded expression', gaze: 'looking up into the camera', place: 'left', contact: 'apart' },
        { code: 'P2', action: 'holding a mug', expression: '', gaze: '', place: 'right', contact: 'apart' }] }, codes);
    assert.deepEqual(shot.people.map(p => p.expression), ['a tense, guarded expression', '']);
    assert.ok(!shot.defaults.some(d => /expression|gaze/.test(d)));
    assert.ok(readShot({ people: [{ code: 'P1' }] }, [{ code: 'P1' }]).defaults.includes('P1.expression'), 'a missing expression is a default, read as none');
    const p = planPicture({ people: [planPerson(HALE), planPerson(LENA)], shot, profiles });
    const built = buildPicture({ profiles, plan: p, people: builderPeople(p, [HALE, LENA], { facts: { hale: { outfit: 'a grey coat' } }, shot, codes, profiles }), scene: {}, shot, pov: 'third', seed: 3 });
    assert.match(built.prompt, /a tense, guarded expression, looking up into the camera, wearing a grey coat/);
    assert.equal((built.prompt.match(/expression/g) || []).length, 1, 'no words for a face the shot call left empty');
});

test('adult or not: her choice for the picture wins, then the chat setting, then the shot call', async () => {
    assert.equal(chatAdultSetting({}), 'auto');
    assert.equal(chatAdultSetting({ ri_image: { adult: 'never', pov: 'first' } }), 'never');
    assert.deepEqual(adultShot({ adult: true }), { adult: true, adultSource: 'agent' });
    assert.deepEqual(adultShot({ adult: true }, { setting: 'never' }), { adult: false, adultSource: 'chat' });
    assert.deepEqual(adultShot({ adult: false }, { setting: 'always' }), { adult: true, adultSource: 'chat' });
    assert.deepEqual(adultShot({ adult: false }, { setting: 'never', override: 'yes' }), { adult: true, adultSource: 'picture' });
    const context = { chatMetadata: { ri_image: { pov: 'third' } }, saved: 0, saveMetadata() { this.saved++; } };
    assert.equal(await setChatAdult(context, 'always'), 'always');
    assert.deepEqual([context.chatMetadata.ri_image, context.saved], [{ pov: 'third', adult: 'always' }, 1], 'kept beside the point of view');
    await assert.rejects(setChatAdult(context, 'sometimes'), /auto, always or never/);
});

test('every variation goes with each picture while she tests, and stops when she turns it off', () => {
    assert.equal(everyVariationOn({}), true, 'on until she turns it off');
    assert.equal(everyVariationOn({ imagePicture: { everyVariation: false } }), false);
    const p = planPicture({ people: [planPerson(LENA)], shot: {}, profiles });
    const built = buildPicture({ profiles, plan: p, people: builderPeople(p, [LENA], { codes: [{ code: 'P1' }] }), scene: {}, shot: {}, pov: 'third', seed: 4 });
    assert.equal(pictureJob(built, { profiles, everyVariation: true }).variations, 'all');
    assert.ok(!('variations' in pictureJob(built, { profiles })));
});

test('her word ban on skin and body, and the skin tone tag for pictures only', async () => {
    const { screenBody } = await import('../src/image/prompt-builder.js');
    assert.equal(screenBody('small, dark nipples').text, 'small nipples');
    assert.equal(screenBody('pale skin, thick thighs and rosy cheeks').text, 'thighs and cheeks');
    assert.equal(screenBody('a curvaceous, full-figured woman with olive skin tone').text, 'a woman');
    assert.equal(screenBody('long thick wavy hair and a short ash-blond and light brown beard').text, 'long thick wavy hair and a short ash-blond and light brown beard', 'hair keeps its words');
    assert.equal(screenBody('a light blue dress').text, 'a light blue dress', 'clothes keep theirs');
    assert.deepEqual([HELD.A.toneTag, HELD.B.toneTag, HELD.C.toneTag], ['Nordic', 'Mediterranean', 'British Isles']);
    assert.doesNotMatch(profiles.workflows.list.training_caption.request + profiles.workflows.list.training_caption.rules, /tone/i, 'her answer: the tag stays out of training captions');
    // In a picture: the tag after the look, her nude words screened.
    const p = planPicture({ people: [planPerson(LENA)], shot: { adult: true }, profiles });
    const shot = { shot: 'full_body', camera: 'eye level', adult: true, people: [{ code: 'P1', place: 'middle' }] };
    const built = buildPicture({ profiles, plan: p, people: builderPeople(p, [LENA], { codes: [{ code: 'P1' }], shot, profiles }), scene: {}, shot, pov: 'third', seed: 9 });
    assert.match(built.prompt, /British Isles ethnicity/);
    assert.match(built.prompt, /small nipples/);
    assert.doesNotMatch(built.prompt, /dark nipples/);
    // Capture suggests a tag for a new person; a colour is not kept, and her own tag stays.
    const store = sheetStore({});
    const side = newSheet({ kind: 'side', name: 'Tam', story: 's' });
    store.sheets[side.id] = side;
    const asked = [{ id: side.id, name: 'Tam' }];
    applyLooks(store, [{ name: 'Tam', look: 'a woman in her forties, short grey hair', sex: 'female', noun: 'woman', toneTag: 'olive' }], asked);
    assert.equal(store.sheets[side.id].toneTag, '', 'a colour is not a tag');
    store.sheets[side.id].lookAsked = true;
    store.sheets[side.id].edited = {};
    applyLooks(store, [{ name: 'Tam', look: 'a woman in her forties, short grey hair', sex: 'female', noun: 'woman', toneTag: 'West African' }], asked);
    assert.equal(store.sheets[side.id].toneTag, 'West African');
    assert.match(description(store.sheets[side.id]), /, West African ethnicity$/, 'a new portrait carries the tag');
});

test('the receipt shows what the shot call read and who decided adult', () => {
    const { lines } = receiptLines({ shot: 'medium', pov: 'third', castNames: ['Aren', 'Cass'], adult: { on: true, source: 'picture' },
        shotAnswer: { shot: 'medium', camera: 'from below', action: 'arguing', people: [
            { action: 'pointing at her', expression: 'an angry expression, brows drawn together', gaze: 'looking at the woman', place: 'left', contact: 'apart' },
            { action: '', expression: '', gaze: '', place: 'right', contact: 'apart' }] } });
    const get = k => lines.find(([key]) => key === k)?.[1];
    assert.equal(get('Camera'), 'medium, from below');
    assert.equal(get('Together'), 'arguing');
    assert.equal(get('Aren'), 'pointing at her; an angry expression, brows drawn together; looking at the woman; left, apart');
    assert.equal(get('Cass'), 'right, apart');
    assert.equal(get('Adult scene'), 'yes, your choice for this picture');
});

test('Keep for training names the one character a picture can train, and nobody for a picture of two', () => {
    const one = { state: 'done', jobId: 'j1', plan: { people: [{ name: 'Cass' }] } };
    const sheets = [{ name: 'Cass', letter: 'C' }, { name: 'Aren', lora: 'character-a' }, { name: 'Tam' }];
    assert.equal(trainLetter(one, sheets), 'C', 'a persona linked to C trains C');
    assert.equal(trainLetter({ ...one, plan: { people: [{ name: 'Aren' }] } }, sheets), 'A', 'by the LoRA when no letter');
    assert.equal(trainLetter({ ...one, plan: { people: [{ name: 'Cass' }, { name: 'Aren' }] } }, sheets), null, 'a LoRA set is one person');
    assert.equal(trainLetter({ ...one, plan: { people: [{ name: 'Tam' }] } }, sheets), null, 'not one of hers');
    assert.equal(trainLetter({ ...one, state: 'sent' }, sheets), null, 'not finished');
});

test('an older job that finishes after a redraw on the same swipe never replaces the newer picture', async () => {
    const m = reply(['Take.']);
    let older;
    const first = sendPicture({ address: 'x', message: m, record: { target: targetOf(m), number: 1, askedAt: 100, body: {} },
        draw: () => new Promise(res => { older = res; }) });
    // Draw in your eyes while the first job waits: a newer request on the same swipe finishes first.
    const second = await sendPicture({ address: 'x', message: m, record: { target: targetOf(m), number: 2, askedAt: 200, pov: 'first', body: {} },
        draw: async () => ({ job: { id: 'new' }, pictureUrl: 'u/new', receipt: {} }) });
    assert.equal(second.state, 'done');
    older({ job: { id: 'old' }, pictureUrl: 'u/old', receipt: {} });
    const late = await first;
    assert.equal(late.state, 'superseded');
    assert.deepEqual([pictureOf(m).jobId, pictureOf(m).number, m.swipe_info[0].extra[PICTURE_KEY].jobId], ['new', 2, 'new'], 'the newer picture stays on the reply and its swipe');
});

test('Fix a face sends the desk the picture, the face and the person\'s photo, and her choice decides which picture stays', () => {
    const done = { state: 'done', jobId: 'j1', pictureUrl: '/p/j1.png', pov: 'third', plan: { people: [{ name: 'Hale' }, { name: 'Lena' }] } };
    const sheets = [{ name: 'Hale', facePick: { photo: 'hale_face.png' } }, { name: 'Lena', photos: { face: { file: 'lena_view.png' } } }, { name: 'Tam' }];
    // Left to right in the order the picture laid them out; the face pick first, else the approved face view.
    assert.deepEqual(fixablePeople(done, sheets), [{ name: 'Hale', face: 0, photo: 'hale_face.png' }, { name: 'Lena', face: 1, photo: 'lena_view.png' }]);
    // One person drawn: no face number, so the desk takes the largest face; nobody with a photo is left out.
    assert.deepEqual(fixablePeople({ ...done, plan: { people: [{ name: 'Tam' }, { name: 'Lena' }] } }, sheets), [{ name: 'Lena', face: 1, photo: 'lena_view.png' }]);
    assert.deepEqual(fixablePeople({ ...done, plan: { people: [{ name: 'Hale' }] } }, sheets), [{ name: 'Hale', face: null, photo: 'hale_face.png' }]);
    // The request shape the desk's face fix takes (desk tests/ig6.test.mjs): edit, from the job, one reference.
    const body = faceFixJob(done, { photo: 'lena_view.png', face: 1, names: ['Hale', 'Lena', 'Lena', ''] });
    assert.deepEqual(body, { source: 'ri', function: 'edit', seed: null, request: { job: 'edit', fromJob: 'j1', fromFile: 0, refs: ['lena_view.png'], names: ['Hale', 'Lena'], pov: 'third', face: 1 } });
    assert.ok(!('face' in faceFixJob(done, { photo: 'h.png' }).request), 'no face number for one person');
    assert.throws(() => faceFixJob({ ...done, state: 'sent' }, { photo: 'h.png' }), /not finished/);
    assert.throws(() => faceFixJob(done, { photo: null }), /no face pick/);
    // Her choice: the fixed one replaces the shown picture and names the original; the original leaves the record as it was.
    const fix = { pictureUrl: '/p/j2.png', jobId: 'j2', name: 'Lena' };
    assert.deepEqual(keepFaceFix(done, fix, { fixed: true }), { ...done, pictureUrl: '/p/j2.png', jobId: 'j2', fixedFrom: { jobId: 'j1', pictureUrl: '/p/j1.png', name: 'Lena' } });
    assert.equal(keepFaceFix(done, fix, { fixed: false }), done);
});
