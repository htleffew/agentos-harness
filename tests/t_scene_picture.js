// IG6: who is drawn and how, the request the desk gets, the per-swipe record, the token in later requests and the
// prompt-first setting. A fake fetch tests the Desk requests. Made-up people only.
// Run with: node --test tests/t_scene_picture.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { regionFromPoints } from '../src/image/region-editor.js';
import {
    DESK_GAPS, PICTURE_KEY, POV_WORDS, RATING_SET, SHOT_SYSTEM, addPictureTokens, allPictures, buildPicture, builderPeople, builderShot, cardFacts, nextNumber, pictureJob,
    pictureOf, picturesOf, planPerson, planPicture, promptFirstOn, readShot, receiptLines, recordFromBuilt, removePicture, revisePicture, sendPicture, stillThere, storePicture,
    targetOf, tokenOf, waitingPictures, faceFixJob, fixablePeople, keepFaceFix, nudeWordsFor, trainLetter, everyVariationOn, adultShot, chatAdultSetting, setChatAdult,
    pictureScene, peopleSources, comparePictures, pictureReceipt, pictureVersions, pendingComparison, setPendingComparison, savePictureComparison, recoveryRedraw, redrawWords,
} from '../src/image/scene-picture.js';
import { profileMismatches } from '../src/image/desk-client.js';
import { applyLooks, description, linkSheet, resolve, newSheet, editSheet, sheetStore } from '../src/image/sheets.js';
import { FIXTURE_CAST, fixtureProfiles, seedPictureFixture } from './image_fixtures.js';

const settings = seedPictureFixture();
globalThis.SillyTavern = { getContext: () => ({ extensionSettings: { roleplay_instructions: settings } }) };
const profiles = fixtureProfiles(JSON.parse(readFileSync(new URL('../src/image/model-profiles.json', import.meta.url), 'utf8')));

test('deleting a picture takes it off the showing swipe only, and a hidden picture keeps its place', () => {
    const message = { mes: 'first', swipes: ['first', 'second'], swipe_id: 0, swipe_info: [{}, {}], extra: {} };
    storePicture(message, { target: targetOf(message), jobId: 'one', pictureUrl: '/one', state: 'done', collapsed: true });
    assert.equal(pictureOf(message).collapsed, true);
    message.swipe_id = 1; message.mes = 'second'; message.extra = {};
    storePicture(message, { target: targetOf(message), jobId: 'two', pictureUrl: '/two', state: 'done' });
    assert.equal(removePicture(message), true);
    assert.equal(pictureOf(message), null);
    assert.equal(message.swipe_info[1].extra.ri_scene_picture ?? Object.values(message.swipe_info[1].extra)[0], undefined);
    assert.equal(message.swipe_info[0].extra[PICTURE_KEY][0].jobId, 'one');
    assert.equal(removePicture(message), false);
});

test('an area edit can finish on a hidden swipe and restore its original picture and receipt', () => {
    const region = regionFromPoints({ x: 50, y: 70 }, { x: 2, y: 3 }, 100, 80);
    assert.deepEqual(region, { x: 2, y: 3, width: 48, height: 67 });
    assert.equal(regionFromPoints({ x: 6, y: 10 }, { x: 6, y: 11 }, 100, 80), null);
    const message = { mes: 'first', swipes: ['first', 'second'], swipe_id: 0, swipe_info: [{}, {}], extra: {} };
    const source = storePicture(message, { target: targetOf(message), jobId: 'source', pictureUrl: '/source', receipt: { graphHash: 'first' } });
    message.swipe_id = 1;
    message.mes = 'second';
    message.extra = {};
    const other = storePicture(message, { target: targetOf(message), jobId: 'other', pictureUrl: '/other' });
    const request = { fromJob: 'source', region, prompt: 'Change the scarf to blue.' };
    const area = { kind: 'area', body: { request } };
    assert.equal(pendingComparison(setPendingComparison(message, source, 'edited', area)).jobId, 'edited');
    assert.equal(setPendingComparison(message, source, 'older-failure'), null);
    const result = { jobId: 'edited', pictureUrl: '/edited', receipt: { graphHash: 'second' } };
    const comparison = savePictureComparison(message, source, area, result);
    assert.equal(comparison.jobId, 'source');
    assert.equal(pendingComparison(comparison), null);
    assert.deepEqual(pictureOf(message), other);
    message.swipe_id = 0;
    message.mes = 'first';
    message.extra = structuredClone(message.swipe_info[0].extra);
    const [edited] = pictureVersions(pictureOf(message));
    assert.deepEqual(edited.receipt.areaEdit, request);
    storePicture(message, comparePictures(pictureOf(message), edited, true));
    const [original] = pictureVersions(pictureOf(message));
    assert.deepEqual(original.receipt, source.receipt);
    storePicture(message, comparePictures(pictureOf(message), original, true));
    assert.equal(pictureOf(message).pictureUrl, '/source');
    assert.equal(pictureVersions(pictureOf(message))[0].receipt.graphHash, 'second');
    message.swipes[0] = message.mes = 'changed text';
    assert.equal(savePictureComparison(message, source, area, result), null);
});

test('a redraw stays on its swipe after reload and keeps the saved prompt and receipt', () => {
    const message = { mes: 'first', swipes: ['first', 'second'], swipe_id: 0, swipe_info: [{}, {}], extra: {} };
    const body = { function: 'one_known', seed: 14, request: { prompt: 'A person at the porch.' } };
    const source = storePicture(message, { target: targetOf(message), jobId: 'source', body, pictureUrl: '/source', keepForTraining: true });
    const redraw = { kind: 'redraw', body: { ...body, request: { prompt: 'A person at the porch holding a lantern.' } } };
    setPendingComparison(message, source, 'redrawn', redraw);
    message.swipe_id = 1;
    message.mes = 'second';
    message.extra = {};
    storePicture(message, { target: targetOf(message), jobId: 'other', pictureUrl: '/other' });
    const reopened = structuredClone(message);
    assert.equal(savePictureComparison(reopened, source, redraw, { jobId: 'stale' }), null);
    const saved = savePictureComparison(reopened, source, redraw,
        { jobId: 'redrawn', pictureUrl: '/redrawn', receipt: { graphHash: 'redraw-graph' } });
    assert.equal(pictureOf(reopened).jobId, 'other');
    assert.equal(saved.jobId, 'source');
    assert.equal(saved.keepForTraining, true);
    assert.equal(pendingComparison(saved), null);
    const [version] = pictureVersions(saved);
    assert.equal(version.versionLabel, 'Redraw');
    assert.deepEqual(version.body, redraw.body);
    assert.equal(version.seed, 14);
    assert.equal(version.prompt, redraw.body.request.prompt);
    assert.equal(version.receipt.graphHash, 'redraw-graph');
    assert.equal(version.keepForTraining, false);
});

test('a face fix finishes on its source version while a different version is showing', () => {
    const message = { mes: 'At the porch.', extra: {} };
    const body = { request: { prompt: 'A person at the porch.' } };
    const source = storePicture(message, { target: targetOf(message), jobId: 'source', body, pictureUrl: '/source' });
    const comparison = { kind: 'face', name: 'Lena', body: { request: { fromJob: 'source', refs: ['face.png'] } } };
    const earlier = { ...source, jobId: 'earlier', pictureUrl: '/earlier' };
    storePicture(message, comparePictures(source, earlier, true));
    const started = setPendingComparison(message, source, 'fixed', comparison);
    assert.equal(started.jobId, 'earlier');
    assert.deepEqual(pendingComparison(pictureVersions(started)[0]), { ...comparison, jobId: 'fixed' });
    assert.equal(setPendingComparison(message, source, 'duplicate', comparison), null);
    const saved = savePictureComparison(message, source, comparison,
        { jobId: 'fixed', pictureUrl: '/fixed', receipt: { graphHash: 'face-graph' } });
    assert.equal(saved.jobId, 'earlier');
    const [original, fixed] = pictureVersions(saved);
    assert.equal(pendingComparison(original), null);
    assert.equal(fixed.versionLabel, 'Fixed face');
    assert.deepEqual(fixed.fixedFrom, { jobId: 'source', pictureUrl: '/source', name: 'Lena' });
    assert.deepEqual(fixed.body, body);
    assert.equal(fixed.receipt.graphHash, 'face-graph');
});

test('a saved area edit still resumes from its previous record shape', () => {
    const message = { mes: 'At the porch.', extra: {} };
    const body = { request: { fromJob: 'source', region: { x: 1, y: 2, width: 30, height: 40 }, prompt: 'Change the scarf to blue.' } };
    const source = storePicture(message, { target: targetOf(message), jobId: 'source', pendingAreaEdit: { jobId: 'area', body } });
    const pending = pendingComparison(source);
    assert.deepEqual(pending, { jobId: 'area', kind: 'area', body });
    const saved = savePictureComparison(message, source, pending, { jobId: 'area', pictureUrl: '/area', receipt: { graphHash: 'mask-graph' } });
    assert.equal(pendingComparison(saved), null);
    assert.deepEqual(pictureVersions(saved)[0].receipt.areaEdit, body.request);
});

test('older face edits can restore their original desk picture and compare it again', () => {
    const legacy = { state: 'done', jobId: 'fix', pictureUrl: '/fix', fixedFrom: { jobId: 'orig', pictureUrl: '/orig', name: 'Rowan' } };
    const [original] = pictureVersions(legacy);
    assert.equal(original.jobId, 'orig');
    assert.equal(original.pictureUrl, '/orig');
    assert.equal(original.receipt, null);
    const restored = comparePictures(legacy, original, true);
    assert.equal(restored.jobId, 'orig');
    assert.deepEqual(restored.versions.map(v => v.jobId), ['fix']);
    assert.deepEqual(pictureVersions(comparePictures(restored, restored.versions[0], true)).map(v => v.jobId), ['orig']);
});

test('Picture sends the first-person view to the writer and keeps only the subject in the desk cast', () => {
    const cast = [planPerson(ME), planPerson(VESK)];
    const plan = planPicture({ people: cast, shot: {}, profiles, pov: 'first' });
    const people = builderPeople(plan, [ME, VESK]);
    const viewer = { ...builderPeople({ people: [cast[0]] }, [ME, VESK])[0], holding: 'a teacup' };
    const built = buildPicture({ profiles, plan, people, viewer, scene: { place: 'a kitchen' }, pov: 'first', seed: 18 });
    const req = pictureJob(built, { profiles }).request;
    assert.equal(req.view.eyes.who, 'persona');
    assert.ok(req.view.parts.includes('hands'));
    assert.match(req.prompt, /first-person point of view.*hands.*teacup/i);
    assert.doesNotMatch(req.prompt, /Rowan|short black hair/);
    assert.deepEqual(req.scene.people.map(p => p.character), ['character-a']);
    assert.ok(!JSON.stringify(req.refs).includes('rowan'));
    assert.deepEqual(built.plan.people, [{ name: 'Vesk' }]);
});

// Made-up people: a card linked to Character C, her persona linked to A, B, a persona with photos and no LoRA, side characters.
const sheet = (name, o = {}) => { const s = newSheet({ kind: o.kind || 'side', name, letter: o.letter || null, story: 's' }); if (o.edit) editSheet(s, o.edit); if (o.facePick) s.facePick = o.facePick; if (o.bodyPick) s.bodyPick = o.bodyPick; return resolve(s); };
const LENA = sheet('Lena', { kind: 'character', letter: 'C' });
const VESK = sheet('Vesk', { kind: 'character', letter: 'A' });
const DRELL = sheet('Drell', { kind: 'character', letter: 'B' });
const ME = sheet('Rowan', { kind: 'persona', edit: { look: 'a woman in her twenties with short black hair', sex: 'female', noun: 'woman' }, facePick: { photo: 'desk/rowan_face.png', job: 'j' }, bodyPick: { photo: 'desk/rowan_body.png', job: 'j' } });
const MIRA = sheet('Mira', { edit: { look: 'a woman in her forties with a wiry build and short grey hair', sex: 'female', noun: 'woman' } });
const KEPT = sheet('Tobin', { edit: { look: 'a man in his sixties with a white beard', sex: 'male', noun: 'man' }, facePick: { photo: 'desk/tobin_face.png', job: 'j' }, bodyPick: { photo: 'desk/tobin_body.png', job: 'j' } });
const plan = (sheets, shot = {}, pov = 'third', personaName = 'Rowan') => planPicture({ people: sheets.map(s => planPerson(s, { persona: s.name === personaName })), shot, pov, profiles });
const touch = { people: [{ code: 'P1', contact: 'touching' }, { code: 'P2', contact: 'touching' }] };

test('the known character keeps his identity and wardrobe while abdominal detail follows the visible outfit', () => {
    const selected = plan([VESK]);
    const prompt = (outfit, doing = '', frame = {}) => {
        const [person] = builderPeople(selected, [VESK]);
        const built = buildPicture({ profiles, plan: selected, people: [{ ...person, outfit, doing }], shot: { shot: 'medium', ...frame } });
        return pictureJob(built, { profiles }).request;
    };
    const covered = prompt('a brown cardigan over a white collared shirt', 'shelving books');
    assert.doesNotMatch(covered.prompt, /\babs\b/i);
    assert.match(covered.prompt, /grey eyes.*short curly hair.*broad build/);
    assert.match(covered.prompt, /brown cardigan over a white collared shirt/);
    assert.equal(covered.scene.people[0].character, 'character-a');
    assert.equal(covered.loras[0].file, profiles.models.zimage_base.loras['character-a'].file);
    for (const outfit of ['', 'an open cardigan over a buttoned shirt', 'an open-collar shirt']) {
        assert.doesNotMatch(prompt(outfit).prompt, /\babs\b/i);
    }
    assert.match(prompt('shirtless').prompt, /softly defined abs/);
    assert.match(prompt('an unbuttoned shirt').prompt, /softly defined abs/);
    assert.match(prompt('a white shirt', 'opening his shirt').prompt, /softly defined abs/);
    assert.doesNotMatch(prompt('shirtless', '', { shot: 'close' }).prompt, /\babs\b/i);
    assert.doesNotMatch(prompt('shirtless', '', { camera: 'from behind' }).prompt, /\babs\b/i);
    const missing = structuredClone(profiles);
    delete missing.models.zimage_base.loras['character-a'];
    const known = { ...planPerson(VESK), photos: 0, facePhoto: null };
    assert.match(planPicture({ people: [known], profiles: missing }).gap, /identity LoRA or approved reference photo/);
});

test('only a confirmed clothed hug selects the two-face recipe and its own identities', () => {
    const shot = { ...touch, action: 'hugging each other', contactAction: 'hug', adult: false };
    const bc = [DRELL, LENA].map(s => planPerson(s));
    const ac = [VESK, LENA].map(s => planPerson(s));
    const select = (people, options = {}) => planPicture({ people, shot, pov: 'third', profiles, ...options });
    const selected = select(bc);
    assert.deepEqual([selected.model, selected.recipe], ['krea2_turbo', 'krea-two-face-contact']);
    const built = buildPicture({ profiles, plan: selected, people: builderPeople(selected, [DRELL, LENA]), shot, scene: { place: 'a brick courtyard' }, seed: 17 });
    const body = pictureJob(built, { profiles });
    assert.equal(body.recipe, selected.recipe);
    assert.deepEqual(body.request.refs, [FIXTURE_CAST.B.photos.face, FIXTURE_CAST.C.photos.face]);
    assert.deepEqual(body.request.slots.map(s => s.view), ['face', 'face']);
    assert.deepEqual(body.request.scene.people.map(p => p.character), ['character-b', 'character-c']);
    assert.equal(body.request.contactAction, 'hug');
    assert.match(body.request.prompt, /hugging each other/i);
    assert.match(body.request.prompt, /brick courtyard/i);
    assert.doesNotMatch(body.request.prompt, /\bthe the\b/i);
    assert.doesNotMatch(body.request.prompt, /Drell|Lena/);
    assert.equal(pictureJob(revisePicture(built, 'The two people hug in a rainy courtyard.'), { profiles }).recipe, selected.recipe);
    for (const alt of [{ ...shot, contactAction: 'other' }, { ...shot, contactAction: 'unknown' }, { ...touch, action: 'hugging' },
        { ...shot, adult: true }, { ...shot, people: [{ contact: 'apart' }, { contact: 'touching' }] }]) {
        assert.notEqual(select(bc, { shot: alt }).recipe, selected.recipe);
    }
    assert.notEqual(select([{ ...bc[0], facePhoto: null }, bc[1]]).recipe, selected.recipe);
    assert.notEqual(select([{ ...bc[0], facePhoto: bc[1].facePhoto }, bc[1]]).recipe, selected.recipe);
    const first = select([bc[0], { ...bc[1], kind: 'persona' }], { pov: 'first' });
    assert.deepEqual([first.model, first.people.length], ['zimage_base', 1]);
    assert.equal(select(ac).model, 'flux3');
    assert.ok(select(ac).rules.some(r => /separate face references/.test(r.text)));
    assert.equal(select(ac, { shot: { ...shot, contactAction: 'none', people: [{ contact: 'apart' }, { contact: 'apart' }] } }).model, 'zimage_turbo_bf16');
});

test('the function and model for each pairing the desk has', () => {
    const lena = plan([LENA]);
    assert.deepEqual([lena.functionId, lena.job, lena.model, lena.untested, lena.gap], ['one_known', 'one_known', 'zimage_base', false, ''], 'C alone on Z-Image Base with her LoRA');
    const drell = plan([DRELL]);
    assert.deepEqual([drell.functionId, drell.model], ['one_known', 'zimage_base'], 'B alone');
    const pair = plan([LENA, VESK]);
    assert.deepEqual([pair.functionId, pair.job, pair.model, pair.untested], ['group', 'group', 'zimage_turbo_bf16', false], 'C with A apart: Regional QKV');
    const touching = plan([VESK, LENA], touch);
    assert.deepEqual([touching.functionId, touching.job, touching.model, touching.untested], ['interaction', 'interaction', 'flux3', false], 'two people touching: FLUX 3 full with boxes');
    const adult = plan([VESK, LENA], { ...touch, adult: true });
    assert.deepEqual([adult.functionId, adult.model, adult.untested], ['interaction', 'juggernaut_z', false], 'the shot call said adult: Juggernaut Z');
    assert.ok(adult.rules.some(r => /adult workflow/.test(r.text)));
});

test('a touching photo pair keeps the established character IDs without loading their training LoRAs', () => {
    for (const partner of [VESK, DRELL]) {
        const sheets = [partner, LENA];
        const pair = plan(sheets, touch);
        const people = builderPeople(pair, sheets, { shot: touch, profiles });
        const built = buildPicture({ profiles, plan: pair, people, shot: touch, scene: { place: 'a kitchen' }, seed: 24 });
        const request = pictureJob(built, { profiles }).request;
        assert.equal(request.model, 'flux3');
        assert.deepEqual(request.scene.people.map(p => p.character), sheets.map(s => s.lora));
        assert.deepEqual(request.scene.people.map(p => p.lora), [null, null]);
        assert.deepEqual(request.loras, []);
        assert.deepEqual(request.refs, sheets.flatMap(s => [s.photos.face.file, s.photos.body.file]));
    }
});

test('a persona before LoRA, a side character from words and one with a kept face', () => {
    const me = plan([ME]);
    assert.deepEqual([me.functionId, me.model, me.beforeLora, me.gap], ['one_known', 'flux3_distilled', true, ''], 'from her photos on FLUX 3 fast, marked before LoRA, on the photo workflow the desk gained in IG6');
    const mira = plan([MIRA]);
    assert.deepEqual([mira.functionId, mira.job, mira.model, mira.gap, mira.untested], ['new_person', 'new_person', 'zimage_turbo', '', false], 'from her look line on Z-Image Turbo');
    const kept = plan([KEPT]);
    assert.deepEqual([kept.model, kept.beforeLora, kept.gap], ['flux3_distilled', false, '']);
});

test('pairings without a specific workflow use the nearest method and are marked untested', () => {
    const ab = plan([VESK, DRELL]);
    assert.deepEqual([ab.model, ab.untested], ['zimage_turbo_bf16', true], 'A and B apart: Regional QKV, a pairing marked untested');
    const bc = plan([DRELL, LENA], touch);
    assert.deepEqual([bc.model, bc.untested], ['flux3', true], 'B and C touching');
    const three = plan([VESK, DRELL, LENA]);
    assert.deepEqual([three.functionId, three.job, three.model, three.untested, three.gap], ['group', 'group', 'zimage_turbo_bf16', true, ''], 'three with LoRAs: one region each (the selected workflow)');
    const mixed = plan([LENA, MIRA]);
    assert.deepEqual([mixed.functionId, mixed.model, mixed.untested, mixed.gap], ['group', 'zimage_turbo_bf16', true, ''], 'two where one has no LoRA: one region each, no longer a gap');
    const adultOne = plan([LENA], { adult: true });
    assert.deepEqual([adultOne.model, adultOne.untested], ['zimage_base', true], 'an adult scene for one has no adult workflow yet');
    assert.ok(adultOne.rules.some(r => /nearest method/.test(r.text)));
    for (const p of [ab, bc, three, mixed]) assert.ok(p.rules.some(r => /untested/.test(r.text) && r.source === 'Picture workflow selection'));
});

// Use a cast with two linked identities and one person with no reference photos.
const HER = sheet('Selka', { kind: 'persona', letter: 'C' });
const TAVIN = sheet('Tavin', { edit: { look: 'a man with tight curls and a square jaw', sex: 'male', noun: 'man' } });

test('three people with a LoRA among them draw one region each with an untested workflow receipt', () => {
    for (const [sheets, shot] of [[[VESK, HER, TAVIN], {}], [[VESK, HER, TAVIN], touch], [[TAVIN, VESK, MIRA, KEPT], {}]]) {
        const p = plan(sheets, shot, 'third', 'Selka');
        assert.deepEqual([p.functionId, p.model, p.untested, p.gap], ['group', 'zimage_turbo_bf16', true, ''], sheets.map(s => s.name).join(', '));
        assert.ok(p.rules.some(r => /one region each/.test(r.text) && r.source === 'Mixed-cast regional workflow'));
        assert.ok(!p.rules.some(r => /Two people with their own LoRAs/.test(r.text)));
    }
    // In her own eyes the persona is not drawn: Vesk and Tavin, one with a LoRA, one without.
    const mine = plan([VESK, HER, TAVIN], {}, 'first', 'Selka');
    assert.deepEqual([mine.people.map(x => x.name), mine.functionId, mine.model, mine.gap], [['Vesk', 'Tavin'], 'group', 'zimage_turbo_bf16', '']);
    // Two people with LoRAs touching, without photos for both, keep the two-person Regional QKV workflow.
    const pair = planPicture({ people: [planPerson(VESK), { ...planPerson(LENA), photos: 0 }], shot: touch, profiles });
    assert.deepEqual([pair.model, pair.untested, pair.gap], ['zimage_turbo_bf16', true, '']);
    assert.ok(pair.rules.some(r => /Two people with their own LoRAs/.test(r.text)));
});

test('the job for three people sends each person\'s region data: LoRA id, file and trigger, or their look words', () => {
    const sheets = [VESK, HER, TAVIN];
    const p = plan(sheets, {}, 'third', 'Selka');
    const codes = sheets.map((s, i) => ({ code: `P${i + 1}` }));
    const shot = readShot({ shot: 'medium', people: [{ code: 'P1', place: 'left', action: 'talking', contact: 'apart' }, { code: 'P2', place: 'middle', action: 'listening', contact: 'apart' }, { code: 'P3', place: 'right', action: 'laughing', contact: 'apart' }] }, codes);
    const built = buildPicture({ profiles, plan: p, people: builderPeople(p, sheets, { shot, codes, profiles }), scene: { place: 'a tavern' }, shot, pov: 'third', seed: 9 });
    assert.deepEqual(profileMismatches(built, profiles), []);
    const body = pictureJob(built, { profiles, everyVariation: true });
    assert.deepEqual([body.function, body.variations, body.request.model], ['group', 'all', 'zimage_turbo_bf16']);
    const people = body.request.scene.people;
    assert.deepEqual(people.map(x => [x.character, x.lora, x.loraTrigger]), [
        ['character-a', profiles.models.zimage_base.loras['character-a'].file, 'fixture_a'],
        ['character-c', profiles.models.zimage_base.loras['character-c'].file, 'fixture_c'],
        [null, null, null]]);
    assert.match(people[2].look, /tight curls/, 'the person with no LoRA goes by his look words');
    assert.match(body.request.prompt, /fixture_a man.*fixture_c woman.*tight curls/s, 'left to right, each LoRA person opening with their trigger');
    for (const s of sheets) assert.ok(!body.request.prompt.includes(s.name), s.name);
});

test('the casts the desk cannot draw say in plain words what was not drawn and why, naming no ticket', () => {
    for (const words of Object.values(DESK_GAPS)) {
        assert.match(words, /^Nothing was drawn: /);
        assert.ok(!/\b(IG|B)\d+\b|ticket/i.test(words), words);
    }
    const five = plan([VESK, HER, TAVIN, MIRA, KEPT], {}, 'third', 'Selka');
    assert.equal(five.gap, DESK_GAPS.tooMany);
    const strangers = plan([MIRA, TAVIN]);
    assert.equal(strangers.gap, DESK_GAPS.noLikeness, 'nobody with a LoRA and someone with no photos');
    assert.ok(!('repaint' in DESK_GAPS), 'the repaint gap is gone');
});

test('in your eyes the persona is the viewer and is not drawn; the view goes on the request', () => {
    const p = plan([ME, VESK], {}, 'first');
    assert.deepEqual(p.people.map(x => x.name), ['Vesk']);
    assert.deepEqual([p.functionId, p.model], ['one_known', 'zimage_base']);
    assert.throws(() => plan([ME], {}, 'first'), /nobody but your persona/);
    assert.equal(builderShot({ shot: 'close' }, 'first').framing, 'pov');
    assert.equal(builderShot({ shot: 'pov' }, 'third').framing, 'medium');
    assert.deepEqual(POV_WORDS, { third: 'Third person', first: 'Your eyes' });
});

test('the requested camera reaches the image builder while a missing or incompatible angle stays out', () => {
    const eyeLevel = readShot({ camera: 'eye level' });
    assert.equal(builderShot(eyeLevel).camera, 'shot at eye level');
    assert.equal(builderShot(eyeLevel, 'first').camera, 'shot at eye level');
    for (const answer of [{}, { camera: 'unknown angle' }]) {
        const fallback = readShot(answer);
        assert.equal(fallback.camera, 'eye level');
        assert.equal(builderShot(fallback).camera, '');
    }
    assert.equal(builderShot(readShot({ camera: 'from below' })).camera, 'shot from below');
    const shoulder = readShot({ camera: 'over the shoulder' });
    assert.equal(builderShot(shoulder).camera, 'shot over the shoulder');
    assert.equal(builderShot(shoulder, 'first').camera, '');
});

test('each person wears this reply\'s outfit, hidden clothes left out; with none on this reply, the sheet\'s', () => {
    const facts = cardFacts([{ name: 'Lena', outfit: { v: [{ item: 'a green wool coat' }, { item: 'a red slip', hidden: true }] }, doing: 'pouring tea', holding: { v: 'a teapot' } }, { name: 'Vesk' }]);
    const vesk = { ...VESK, outfit: 'a leather jerkin' };
    const p = plan([LENA, VESK]);
    const shot = readShot({ shot: 'medium', people: [{ code: 'P1', place: 'left', action: 'pouring tea for P2', contact: 'apart' }, { code: 'P2', place: 'right', action: 'leaning back', contact: 'apart' }] }, [{ code: 'P1' }, { code: 'P2' }]);
    const people = builderPeople(p, [LENA, vesk], { facts, shot, codes: [{ code: 'P1' }, { code: 'P2' }] });
    assert.deepEqual(people[0].outfit, [{ item: 'a green wool coat' }]);
    assert.equal(people[0].holding, 'a teapot');
    assert.equal(people[1].outfit, 'a leather jerkin', 'no outfit on this reply: the sheet\'s');
    assert.equal(people[0].position, 'left');
    const built = buildPicture({ profiles, plan: p, people, scene: { place: 'a kitchen', time: 'evening' }, shot, pov: 'third', seed: 7 });
    assert.match(built.prompt, /green wool coat/);
    assert.ok(!/red slip/.test(built.prompt), 'hidden clothes stay out');
    for (const n of ['Lena', 'Vesk']) assert.ok(!built.prompt.includes(n), n);
});

test('clothes carried from an earlier reply are worn but give way to nudity in this one, and a carried action is left for the shot call', () => {
    const facts = cardFacts([{ name: 'Vesk', outfit: { v: 'a coat', from: 3 }, doing: { v: 'reading a map', from: 3 } }]);
    assert.deepEqual([facts.vesk.outfit, facts.vesk.outfitCarried, facts.vesk.doing], ['a coat', true, '']);
    const p = planPicture({ people: [planPerson(VESK)], shot: { adult: true, people: [{ code: 'P1' }] }, profiles });
    const shot = { shot: 'full_body', camera: 'eye level', adult: true, adultSource: 'agent', people: [{ code: 'P1', action: 'stepping out of the bath' }] };
    const [nude] = builderPeople(p, [VESK], { facts, shot, codes: [{ code: 'P1' }], profiles });
    assert.deepEqual([nude.nude, nude.outfit, nude.doing], [true, '', 'stepping out of the bath']);
    assert.doesNotThrow(() => buildPicture({ profiles, plan: p, people: [nude], shot }));
    const [dressed] = builderPeople(p, [VESK], { facts, shot: { ...shot, adult: false }, codes: [{ code: 'P1' }], profiles });
    assert.deepEqual([dressed.outfit, dressed.outfitFrom], ['a coat', 'earlier']);
});

test('in an adult moment the shot call\'s explicit action leads over the Characters card, and the shot call is told to name the act', () => {
    const facts = { vesk: { doing: 'leaning close' } };
    const p = planPicture({ people: [planPerson(VESK)], shot: { adult: true, people: [{ code: 'P1' }] }, profiles });
    const shot = { shot: 'full_body', camera: 'eye level', adult: true, people: [{ code: 'P1', action: 'having sex in the missionary position' }] };
    const [nude] = builderPeople(p, [VESK], { facts, shot, codes: [{ code: 'P1' }], profiles });
    assert.equal(nude.doing, 'having sex in the missionary position');
    const [dressed] = builderPeople(p, [VESK], { facts, shot: { ...shot, adult: false }, codes: [{ code: 'P1' }], profiles });
    assert.equal(dressed.doing, 'leaning close');
    assert.match(SHOT_SYSTEM, /name the sex act, the position and where the bodies touch/);
});

test('a cleared held object never appears in the Picture prompt', () => {
    const facts = cardFacts([{ name: 'Lena', holding: { v: 'none', from: 3 } }]);
    assert.equal(facts.lena.holding, '');
});

test('a saved legacy shot still supplies details when its old reply has no scene record', () => {
    const codes = [{ code: 'P1', name: 'Mira', noun: 'woman' }];
    const shot = { shot: 'medium', shape: 'portrait', camera: 'eye level', action: '', adult: false, location: 'a farmhouse kitchen', time: 'late evening',
        people: [{ code: 'P1', action: 'kneading dough', expression: '', gaze: '', place: 'middle', contact: 'apart', outfit: 'a flour-dusted apron over a green dress', condition: 'a bandaged left forearm' }] };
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
    assert.match(built.prompt, /bandaged left forearm/);
    assert.doesNotMatch(built.prompt, /Mira/);
    // The receipt says where each came from.
    const record = { ...recordFromBuilt({ ...built, sources: { ...sc.sources, ...peopleSources(people, shot, codes, 'reply') }, plan: p }, {}), shotAnswer: shot, castNames: ['Mira'] };
    const lines = receiptLines(record).lines.map(([k, v]) => `${k}: ${v}`);
    for (const want of ['People: named in the reply', 'Place: a farmhouse kitchen, read from the reply by the shot call', 'Time: late evening, read from the reply by the shot call',
        'Mira wears: a flour-dusted apron over a green dress, read from the reply by the shot call', 'Mira\'s condition: a bandaged left forearm']) {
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
    for (const [sheets, shot] of [[[LENA], {}], [[LENA, VESK], {}], [[VESK, LENA], touch], [[VESK, LENA], { ...touch, adult: true }], [[MIRA], {}]]) {
        const p = plan(sheets, shot);
        const codes = sheets.map((s, i) => ({ code: `P${i + 1}` }));
        const people = builderPeople(p, sheets, { shot: readShot(shot, codes), codes });
        const built = buildPicture({ profiles, plan: p, people, scene: { place: 'the Copper Lantern', properNouns: ['Copper Lantern'] }, shot: readShot(shot, codes), pov: 'third', seed: 3 });
        assert.deepEqual(profileMismatches(built, profiles), [], `${p.model} request matches its profile`);
        const body = pictureJob(built, { profiles });
        assert.equal(body.function, p.functionId);
        assert.equal(body.request.pov, 'third');
        assert.equal(body.ratingSet, RATING_SET);
        assert.deepEqual(body.request.names.sort(), [...sheets.flatMap(s => [s.name, ...(s.aliases || [])]), 'Copper Lantern'].sort());
        assert.equal(body.request.scene.people.length, sheets.length);
        for (const s of sheets) assert.ok(!body.request.prompt.includes(s.name), s.name);
        assert.ok(!body.request.prompt.includes('Copper'));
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

test('a nude picture keeps its scene flag through the prompt panel edit and recovery redraw', () => {
    const shot = { shot: 'close', adult: true, adultSource: 'picture' };
    const plan = planPicture({ people: [planPerson(LENA)], shot, profiles });
    const people = builderPeople(plan, [LENA], { shot });
    const built = buildPicture({ profiles, plan, people, scene: {}, shot, pov: 'third', seed: 9 });
    const original = pictureJob(built, { profiles });
    assert.equal(original.request.scene.people[0].nude, true);

    const words = 'A person reading beside a window.';
    const edited = pictureJob(revisePicture(built, words), { profiles });
    assert.equal(edited.request.prompt, words);
    assert.equal(edited.request.scene.people[0].nude, true);
    const recovered = recoveryRedraw({ body: edited }, 'Reading in daylight.', 101);
    assert.equal(recovered.request.prompt, 'Reading in daylight.');
    assert.equal(recovered.request.scene.people[0].nude, true);

    const legacy = structuredClone(original);
    delete legacy.request.scene.people[0].nude;
    assert.equal(recoveryRedraw({ body: legacy }, words, 101).request.scene.people[0].nude, true);
    legacy.request.prompt = 'A person wearing a nude-colored dress.';
    assert.equal(recoveryRedraw({ body: legacy }, words, 101).request.scene.people[0].nude, undefined);
});

test('her edit of the words the desk writes itself goes to the desk as the job prompt, and the request keeps its own', () => {
    const plan = planPicture({ people: [planPerson(LENA)], shot: readShot({ shot: 'medium' }, [{ code: 'P1', noun: 'woman' }]), profiles });
    const people = builderPeople(plan, [LENA], { shot: readShot({ shot: 'medium' }, [{ code: 'P1', noun: 'woman' }]) });
    const built = buildPicture({ profiles, plan, people, scene: {}, shot: readShot({ shot: 'medium' }, [{ code: 'P1', noun: 'woman' }]), pov: 'third', seed: 5 });
    const plain = pictureJob(built, { profiles });
    assert.equal(plain.prompt, undefined);
    const edited = pictureJob({ ...built, deskPrompt: 'This person, laughing at the window.' }, { profiles });
    assert.equal(edited.prompt, 'This person, laughing at the window.');
    assert.equal(edited.request.prompt, plain.request.prompt);
});

test('a redraw of a picture whose words the Desk wrote starts from those words and sends an edit as the job prompt', () => {
    const body = { source: 'ri', function: 'one_known', seed: 7, prompt: 'an earlier edit', variations: 'all',
        request: { model: 'zimage_base', prompt: 'zkc7 woman, reading by the window', scene: { people: [{ handle: 'the woman' }] } } };
    const asSent = 'This person, zkc7 woman, reading by the window, from the waist up. She is wearing a grey sweater.';
    const record = { body, seed: 7, sceneRecipe: 'character-c-solo', receipt: { promptAsSent: asSent } };
    assert.equal(redrawWords(record), asSent);
    const edited = recoveryRedraw(record, 'This person, zkc7 woman, laughing by the window.', 99);
    assert.equal(edited.prompt, 'This person, zkc7 woman, laughing by the window.');
    assert.equal(edited.seed, 7);
    assert.equal(edited.request.prompt, body.request.prompt);
    assert.equal(edited.recipe, 'character-c-solo');
    assert.equal(edited.variations, undefined);
    const again = recoveryRedraw(record, asSent, 99);
    assert.equal(again.prompt, undefined);
    assert.equal(again.seed, 99);
    // Where the Desk drew the request's own words, the box shows them and an edit replaces the request prompt as before.
    const same = { body, receipt: { promptAsSent: body.request.prompt } };
    assert.equal(redrawWords(same), body.request.prompt);
    assert.equal(recoveryRedraw(same, 'zkc7 woman, laughing', 99).request.prompt, 'zkc7 woman, laughing');
});

test('the picture receipt shows a note from the Desk about wider framing', () => {
    const note = 'I widened the picture to show the person from the knees up.';
    const receipt = pictureReceipt({ notes: [{ text: 'I left out a comparison.' }], people: { notes: [note] } });
    const lines = receiptLines({ receipt }).lines;
    assert.deepEqual(lines.filter(([label]) => label === 'Desk note'), [['Desk note', 'I left out a comparison.'], ['Desk note', note]]);
});

test('the record lives on the swipe it was drawn for, and swiping back shows that swipe\'s own picture', () => {
    const m = reply(['First take.', 'Second take.']);
    const r0 = storePicture(m, { target: targetOf(m), number: 1, state: 'done', pictureUrl: 'u1' });
    assert.equal(pictureOf(m).number, 1);
    assert.equal(m.swipe_info[0].extra[PICTURE_KEY][0].number, 1);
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
    assert.equal(m.swipe_info[0].extra[PICTURE_KEY][0].pictureUrl, 'http://d/api/desk/picture/j9', 'it went on the take it was drawn for');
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
    const p = plan([VESK, DRELL]);
    const built = buildPicture({ profiles, plan: p, people: builderPeople(p, [VESK, DRELL], { codes: [{ code: 'P1' }, { code: 'P2' }] }), scene: {}, shot: {}, pov: 'third', seed: 11 });
    const rec = recordFromBuilt(built, pictureJob(built, { profiles }));
    const { lines, rules } = receiptLines({ ...rec, receipt: { recipe: 'two-people-regional', notes: ['This pairing uses an untested workflow.'] } });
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

test('a cleared held object never appears in the Picture prompt', () => {
    const facts = cardFacts([{ name: 'Lena', holding: { v: 'none', from: 3 } }]);
    assert.equal(facts.lena.holding, '');
});

test('a fake desk: the job body, the waiting note, an unreachable desk and the picture address', async () => {
    const posts = [];
    let polls = 0;
    const address = '127.0.0.1:8123';
    const fetchImpl = async (url, { method, body }) => {
        if (url === `http://${address}/api/desk/jobs` && method === 'POST') {
            posts.push(JSON.parse(body));
            return Response.json({ id: 'p1', state: 'waiting', note: 'Waiting for the graphics card: 2 jobs ahead of this one.' }, { status: 202 });
        }
        if (url === `http://${address}/api/desk/jobs/p1` && method === 'GET') {
            return Response.json(++polls < 2 ? { id: 'p1', state: 'running' }
                : { id: 'p1', state: 'done', receipt: { model: 'zimage_base', recipe: 'character-c-one-person' } });
        }
        return Response.json({ error: 'Unknown request.' }, { status: 404 });
    };
    const p = plan([LENA]);
    const built = buildPicture({ profiles, plan: p, people: builderPeople(p, [LENA], { codes: [{ code: 'P1' }] }), scene: {}, shot: {}, pov: 'third', seed: 5 });
    const m = reply(['Take.']);
    const notes = [];
    const fast = (a, b, o) => import('../src/image/desk-client.js').then(d => d.drawOnDesk(a, b, { ...o, pollMs: 10 }));
    const r = await sendPicture({ address, message: m, record: { target: targetOf(m), number: 1, ...recordFromBuilt(built, pictureJob(built, { profiles })) },
        onNote: w => notes.push(w), draw: fast, fetchImpl });
    assert.equal(posts.length, 1, 'one desk job');
    assert.equal(posts[0].function, 'one_known');
    assert.deepEqual(profileMismatches(posts[0].request, profiles), []);
    assert.ok(notes.some(n => /2 jobs ahead/.test(n)), notes.join(' | '));
    assert.equal(r.state, 'done');
    assert.equal(r.pictureUrl, `http://${address}/api/desk/picture/p1`);
    assert.equal(r.receipt.recipe, 'character-c-one-person');
    assert.equal(pictureOf(m).jobId, 'p1');
    const m2 = reply(['Take.']);
    const down = await sendPicture({ address, message: m2, record: { target: targetOf(m2), number: 1, body: { function: 'one_known', request: {} } },
        fetchImpl: async () => { throw new TypeError('Desk offline'); } });
    assert.equal(down.state, 'waiting');
    assert.match(down.error, /did not answer/);
});

test('an adult moment uses optional private wording for the visible areas', () => {
    const P = { practice: { adultMale: ['natural pubic hair'], herBody: { 'character-c': { nudeOnly: ['a scar below the breast', 'light pubic hair'] } } } };
    const man = { sex: 'male', lora: 'character-a' }, c = { sex: 'female', lora: 'character-c' }, other = { sex: 'female', lora: null };
    assert.equal(nudeWordsFor(man, { shot: 'full_body', camera: 'eye level' }, { practice: {} }), '');
    assert.equal(nudeWordsFor(man, { shot: 'full_body', camera: 'eye level' }, P), 'natural pubic hair');
    assert.equal(nudeWordsFor(c, { shot: 'full_body', camera: 'eye level' }, P), 'a scar below the breast, light pubic hair');
    assert.equal(nudeWordsFor(c, { shot: 'medium', camera: 'eye level' }, P), 'a scar below the breast', 'half body: no groin words');
    assert.equal(nudeWordsFor(man, { shot: 'medium', camera: 'eye level' }, P), '', 'half body: no penis words');
    assert.equal(nudeWordsFor(c, { shot: 'close', camera: 'eye level' }, P), '', 'head and shoulders: none');
    assert.equal(nudeWordsFor(man, { shot: 'full_body', camera: 'from behind' }, P), '', 'from behind: none');
    assert.equal(nudeWordsFor(other, { shot: 'full_body', camera: 'eye level' }, P), '', 'a woman with no body words of her own gets none');
    // A deliberate picture override takes precedence over the reply wardrobe.
    const p = planPicture({ people: [planPerson(VESK), planPerson(LENA)], shot: { adult: true, people: [{ code: 'P1', contact: 'touching' }, { code: 'P2', contact: 'touching' }] }, profiles });
    const shot = { shot: 'full_body', camera: 'eye level', adult: true, adultSource: 'picture', people: [{ code: 'P1', place: 'left' }, { code: 'P2', place: 'right' }] };
    const people = builderPeople(p, [VESK, LENA], { facts: { vesk: { outfit: 'a coat' } }, shot, codes: [{ code: 'P1' }, { code: 'P2' }], profiles });
    assert.ok(people.every(x => x.nude === true && x.outfit === ''), JSON.stringify(people.map(x => [x.nude, x.outfit])));
    const automatic = { ...shot, adultSource: 'agent' };
    const tracked = builderPeople(p, [VESK, LENA], { facts: { vesk: { outfit: 'a coat', condition: 'a bandaged left forearm', doing: 'reading a map' } },
        shot: { ...automatic, people: [{ code: 'P1', action: 'waving a bare arm', outfit: 'a vest', condition: 'uninjured' }] }, codes: [{ code: 'P1' }, { code: 'P2' }], profiles });
    // Her ruling of 5 December: the shot call's nudity wins over the outfit the reply recorded, and the receipt names it.
    assert.deepEqual([tracked[0].nude, tracked[0].outfit, tracked[0].outfitLeftOut, tracked[0].doing, tracked[0].condition], [true, '', 'a coat', 'waving a bare arm', 'a bandaged left forearm'], 'in an adult moment the shot call\'s action leads over the card');
    assert.doesNotThrow(() => buildPicture({ profiles, plan: p, people: tracked, shot: automatic }));
});

test('linked sheets take their look, height and references from the local profile', () => {
    for (const letter of ['A', 'B', 'C']) {
        const sheet = resolve(newSheet({ kind: 'character', name: `Person ${letter}`, letter }));
        assert.equal(sheet.look, FIXTURE_CAST[letter].look);
        assert.equal(sheet.heightCm, FIXTURE_CAST[letter].heightCm ?? null);
        assert.equal(sheet.photos.face.file, FIXTURE_CAST[letter].photos.face);
    }
});

test('each person\'s expression from the shot call goes after their look and before their clothes', () => {
    const codes = [{ code: 'P1' }, { code: 'P2' }];
    const shot = readShot({ shot: 'medium', shape: 'landscape', camera: 'eye level', adult: false, action: '', people: [
        { code: 'P1', action: 'leaning on the counter', expression: 'a tense, guarded expression', gaze: 'looking up into the camera', place: 'left', contact: 'apart' },
        { code: 'P2', action: 'holding a mug', expression: '', gaze: '', place: 'right', contact: 'apart' }] }, codes);
    assert.deepEqual(shot.people.map(p => p.expression), ['a tense, guarded expression', '']);
    assert.ok(!shot.defaults.some(d => /expression|gaze/.test(d)));
    assert.ok(readShot({ people: [{ code: 'P1' }] }, [{ code: 'P1' }]).defaults.includes('P1.expression'), 'a missing expression is a default, read as none');
    const p = planPicture({ people: [planPerson(VESK), planPerson(LENA)], shot, profiles });
    const built = buildPicture({ profiles, plan: p, people: builderPeople(p, [VESK, LENA], { facts: { vesk: { outfit: 'a grey coat' } }, shot, codes, profiles }), scene: {}, shot, pov: 'third', seed: 3 });
    assert.match(built.prompt, /a tense, guarded expression\. The man is looking up into the camera\. The man is wearing a grey coat/);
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

test('each picture requests every variation only after the user enables the setting', () => {
    assert.equal(everyVariationOn({}), false, 'a regular tap makes one picture');
    assert.equal(everyVariationOn({ imagePicture: {} }), false);
    assert.equal(everyVariationOn({ imagePicture: { everyVariation: true } }), true);
    assert.equal(everyVariationOn({ imagePicture: { everyVariation: false } }), false);
    const p = planPicture({ people: [planPerson(LENA)], shot: {}, profiles });
    const built = buildPicture({ profiles, plan: p, people: builderPeople(p, [LENA], { codes: [{ code: 'P1' }] }), scene: {}, shot: {}, pov: 'third', seed: 4 });
    const comparison = pictureJob(built, { profiles, everyVariation: true });
    assert.equal(comparison.variations, 'all');
    assert.equal(comparison.comparisonRequested, true);
    assert.ok(!('comparisonRequested' in pictureJob(built, { profiles })));
    assert.ok(!('variations' in pictureJob(built, { profiles })));
});

test('a group picture omits missing wardrobe and named single-actor text from its shared action', () => {
    const people = [
        { name: 'Rae Vale', position: 'left', outfit: 'not specified', doing: 'holding a mug' },
        { name: 'Morgan Lake', position: 'middle', outfit: [{ item: 'unknown' }, { item: 'a green coat' }], doing: 'reading a chart' },
        { name: 'Robin Dale', position: 'right', doing: 'smiling' },
    ];
    const built = buildPicture({ profiles, plan: { model: 'zimage_turbo_bf16', job: 'group' }, people,
        scene: { place: 'a dock' }, shot: { action: 'Rae watches from the wheelhouse' }, seed: 12 });
    assert.doesNotMatch(built.prompt, /not specified|wearing unknown|on the left on the left|in the middle in the middle|people are watches/i);
    assert.match(built.prompt, /wearing a green coat/i);
    assert.match(built.prompt, /holding a mug/i);
    assert.match(built.prompt, /reading a chart/i);
});

test('skin and body filters and the image-only skin tone tag', async () => {
    const { screenBody } = await import('../src/image/prompt-builder.js');
    assert.equal(screenBody('round, rosy cheeks').text, 'round cheeks');
    assert.equal(screenBody('pale skin, thick thighs and rosy cheeks').text, 'thighs and cheeks');
    assert.equal(screenBody('a curvaceous, full-figured woman with olive skin tone').text, 'a woman');
    assert.equal(screenBody('short curly black hair and a trimmed brown beard').text, 'short curly black hair and a trimmed brown beard', 'hair keeps its words');
    assert.equal(screenBody('a light blue dress').text, 'a light blue dress', 'clothes keep theirs');
    assert.deepEqual(['A', 'B', 'C'].map(letter => resolve(newSheet({ name: 'Fixture', letter })).toneTag),
        ['A', 'B', 'C'].map(letter => FIXTURE_CAST[letter].toneTag));
    assert.doesNotMatch(profiles.workflows.list.training_caption.request + profiles.workflows.list.training_caption.rules, /tone/i, 'the tone tag stays out of training captions');
    // In a picture: the tag after the look, her nude words screened.
    const p = planPicture({ people: [planPerson(LENA)], shot: { adult: true }, profiles });
    const shot = { shot: 'full_body', camera: 'eye level', adult: true, people: [{ code: 'P1', place: 'middle' }] };
    const built = buildPicture({ profiles, plan: p, people: builderPeople(p, [LENA], { codes: [{ code: 'P1' }], shot, profiles }), scene: {}, shot, pov: 'third', seed: 9 });
    assert.match(built.prompt, /Central European ethnicity/);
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

test('an older job that finishes after a redraw of the same picture never replaces the newer request', async () => {
    const m = reply(['Take.']);
    let older;
    const first = sendPicture({ address: 'x', message: m, record: { target: targetOf(m), number: 1, askedAt: 100, body: {} },
        draw: () => new Promise(res => { older = res; }) });
    // Draw in your eyes while the first job waits: a newer request for picture 1 finishes first.
    const second = await sendPicture({ address: 'x', message: m, record: { target: targetOf(m), number: 1, askedAt: 200, pov: 'first', body: {} },
        draw: async () => ({ job: { id: 'new' }, pictureUrl: 'u/new', receipt: {} }) });
    assert.equal(second.state, 'done');
    older({ job: { id: 'old' }, pictureUrl: 'u/old', receipt: {} });
    const late = await first;
    assert.equal(late.state, 'superseded');
    assert.deepEqual([pictureOf(m, 1).jobId, pictureOf(m, 1).pov, m.swipe_info[0].extra[PICTURE_KEY].map(r => r.jobId)], ['new', 'first', ['new']], 'the newer request stays on the reply and its swipe');
});

// ---------- several pictures on one reply (her words of 5 December) ----------

test('a second picture on a reply keeps the first, each with its own number, in number order', () => {
    const m = reply(['They met at the docks.']);
    storePicture(m, { target: targetOf(m), number: 1, state: 'done', pictureUrl: 'u1' });
    assert.equal(nextNumber([m]), 2);
    storePicture(m, { target: targetOf(m), number: 2, state: 'framing' });
    assert.deepEqual(picturesOf(m).map(r => [r.number, r.state]), [[1, 'done'], [2, 'framing']]);
    assert.deepEqual(m.swipe_info[0].extra[PICTURE_KEY].map(r => r.number), [1, 2]);
    assert.equal(pictureOf(m, 1).pictureUrl, 'u1');
    assert.equal(pictureOf(m).number, 2, 'with no number, the newest');
    // Storing picture 2 again changes picture 2 only.
    storePicture(m, { ...pictureOf(m, 2), state: 'done', pictureUrl: 'u2' });
    assert.deepEqual(picturesOf(m).map(r => r.pictureUrl), ['u1', 'u2']);
    assert.deepEqual(allPictures([m]).map(x => x.record.number), [1, 2]);
    assert.equal(nextNumber([m]), 3);
});

test('a chat from before keeps one record per swipe, which reads as a one-item list and is saved as a list', () => {
    const m = reply(['Old take.']);
    const old = { target: targetOf(m), swipe: 0, number: 3, state: 'done', pictureUrl: 'u3', summary: 'wide shot of the harbour' };
    m.extra[PICTURE_KEY] = old;
    m.swipe_info[0].extra = { [PICTURE_KEY]: structuredClone(old) };
    assert.deepEqual(picturesOf(m), [old]);
    assert.equal(pictureOf(m, 3), old);
    assert.equal(allPictures([m]).length, 1);
    assert.equal(nextNumber([m]), 4);
    const prompt = [m];
    assert.equal(addPictureTokens(prompt), 1);
    storePicture(m, { target: targetOf(m), number: 4, state: 'sent' });
    assert.ok(Array.isArray(m.extra[PICTURE_KEY]) && Array.isArray(m.swipe_info[0].extra[PICTURE_KEY]));
    assert.deepEqual(m.swipe_info[0].extra[PICTURE_KEY].map(r => [r.number, r.state]), [[3, 'done'], [4, 'sent']]);
    // A record copied from another swipe still does not count.
    const copied = reply(['First.', 'Second.']);
    copied.extra[PICTURE_KEY] = { ...old, swipe: 1 };
    assert.deepEqual(picturesOf(copied), []);
});

test('hiding or deleting one picture touches that picture only', () => {
    const m = reply(['Take.']);
    for (const number of [1, 2, 3]) storePicture(m, { target: targetOf(m), number, state: 'done', pictureUrl: `u${number}` });
    storePicture(m, { ...pictureOf(m, 2), collapsed: true });
    assert.deepEqual(picturesOf(m).map(r => !!r.collapsed), [false, true, false]);
    assert.equal(removePicture(m, 1), true);
    assert.deepEqual(picturesOf(m).map(r => r.number), [2, 3]);
    assert.deepEqual(m.swipe_info[0].extra[PICTURE_KEY].map(r => r.number), [2, 3]);
    assert.equal(removePicture(m, 1), false, 'already gone');
    assert.equal(removePicture(m, 3), true);
    assert.equal(removePicture(m, 2), true);
    assert.equal(PICTURE_KEY in m.extra, false, 'the last one takes the key off');
    assert.equal(PICTURE_KEY in m.swipe_info[0].extra, false);
});

test('two pictures drawing on one reply both land when they finish, and both wait together', async () => {
    const m = reply(['Take.']);
    storePicture(m, { target: targetOf(m), number: 1, state: 'done', pictureUrl: 'u1' });
    const release = {};
    const draw = id => () => new Promise(res => { release[id] = () => res({ job: { id }, pictureUrl: `u/${id}`, receipt: {} }); });
    // The chat as it is on the page: a reload replaced the message object while both jobs drew.
    let live = m;
    const a = sendPicture({ address: 'x', message: m, record: { target: targetOf(m), number: 2, askedAt: 100, body: {} }, draw: draw('a'), live: () => live });
    const b = sendPicture({ address: 'x', message: m, record: { target: targetOf(m), number: 3, askedAt: 200, body: {} }, draw: draw('b'), live: () => live });
    assert.deepEqual(waitingPictures([m]).map(x => x.record.number), [3, 2], 'both wait, newest first');
    live = structuredClone(m);
    release.b();
    assert.equal((await b).state, 'done');
    release.a();
    assert.equal((await a).state, 'done');
    assert.deepEqual(picturesOf(live).map(r => [r.number, r.pictureUrl]), [[1, 'u1'], [2, 'u/a'], [3, 'u/b']]);
    assert.deepEqual(live.swipe_info[0].extra[PICTURE_KEY].map(r => r.jobId ?? null), [null, 'a', 'b']);
    assert.equal(waitingPictures([live]).length, 0);
});

test('waiting pictures on several swipes and replies all come back after a reload', () => {
    const m = reply(['First.', 'Second.']);
    storePicture(m, { target: targetOf(m), number: 1, state: 'waiting_shot' });
    storePicture(m, { target: targetOf(m), number: 2, state: 'sent', jobId: 'j2' });
    m.swipe_id = 1; m.mes = m.swipes[1]; m.extra = structuredClone(m.swipe_info[1].extra || {});
    storePicture(m, { target: targetOf(m), number: 3, state: 'waiting' });
    assert.deepEqual(picturesOf(m).map(r => r.number), [3], 'each swipe keeps its own list');
    const reloaded = structuredClone(m);
    assert.deepEqual(waitingPictures([reloaded]).map(x => [x.swipe, x.record.number]), [[0, 2], [0, 1], [1, 3]]);
});

test('a comparison finishes on its own picture when the reply has several', () => {
    const m = reply(['At the porch.']);
    const body = { request: { prompt: 'A person at the porch.' } };
    const first = storePicture(m, { target: targetOf(m), number: 1, jobId: 'one', body, pictureUrl: '/one', state: 'done' });
    storePicture(m, { target: targetOf(m), number: 2, jobId: 'two', body, pictureUrl: '/two', state: 'done' });
    const redraw = { kind: 'redraw', body: { ...body, request: { prompt: 'A person at the porch holding a lantern.' } } };
    assert.equal(pendingComparison(setPendingComparison(m, first, 'again', redraw)).jobId, 'again');
    assert.equal(pendingComparison(pictureOf(m, 2)), null);
    const saved = savePictureComparison(m, first, redraw, { jobId: 'again', pictureUrl: '/again', receipt: {} });
    assert.equal(saved.number, 1);
    assert.deepEqual(pictureVersions(pictureOf(m, 1)).map(v => v.jobId), ['again']);
    assert.deepEqual(pictureVersions(pictureOf(m, 2)), []);
    storePicture(m, comparePictures(pictureOf(m, 1), pictureVersions(pictureOf(m, 1))[0], true));
    assert.deepEqual(picturesOf(m).map(r => r.pictureUrl), ['/again', '/two'], 'keeping the redraw changes picture 1 in place');
});

test('a reply with several drawn pictures sends one token each, in number order', () => {
    const a = reply(['They met at the docks.']);
    storePicture(a, { target: targetOf(a), number: 2, state: 'done', summary: 'wide shot of the docks' });
    storePicture(a, { target: targetOf(a), number: 1, state: 'done', summary: 'close shot of the woman' });
    storePicture(a, { target: targetOf(a), number: 3, state: 'sent', summary: 'not yet drawn' });
    const prompt = [a];
    assert.equal(addPictureTokens(prompt), 2);
    assert.equal(prompt[0].mes, 'They met at the docks.\n\n[Picture 1: close shot of the woman]\n\n[Picture 2: wide shot of the docks]');
    assert.equal(addPictureTokens(prompt), 0, 'never twice');
});

test('Fix a face sends the desk the picture, the face and the person\'s photo, and her choice decides which picture stays', () => {
    const done = { state: 'done', jobId: 'j1', pictureUrl: '/p/j1.png', pov: 'third', plan: { people: [{ name: 'Vesk' }, { name: 'Lena' }] } };
    const sheets = [{ name: 'Vesk', facePick: { photo: 'vesk_face.png' } }, { name: 'Lena', photos: { face: { file: 'lena_view.png' } } }, { name: 'Tam' }];
    // Left to right in the order the picture laid them out; the face pick first, else the approved face view.
    assert.deepEqual(fixablePeople(done, sheets), [{ name: 'Vesk', face: 0, photo: 'vesk_face.png' }, { name: 'Lena', face: 1, photo: 'lena_view.png' }]);
    // One person drawn: no face number, so the desk takes the largest face; nobody with a photo is left out.
    assert.deepEqual(fixablePeople({ ...done, plan: { people: [{ name: 'Tam' }, { name: 'Lena' }] } }, sheets), [{ name: 'Lena', face: 1, photo: 'lena_view.png' }]);
    assert.deepEqual(fixablePeople({ ...done, plan: { people: [{ name: 'Vesk' }] } }, sheets), [{ name: 'Vesk', face: null, photo: 'vesk_face.png' }]);
    // The request shape the desk's face fix takes (desk tests/ig6.test.mjs): edit, from the job, one reference.
    const body = faceFixJob(done, { photo: 'lena_view.png', face: 1, names: ['Vesk', 'Lena', 'Lena', ''], seed: 9 });
    assert.ok(Number.isInteger(faceFixJob(done, { photo: 'h.png' }).seed), 'each face fix gets a fresh seed');
    assert.deepEqual(body, { source: 'ri', function: 'edit', seed: 9, request: { job: 'edit', fromJob: 'j1', fromFile: 0, refs: ['lena_view.png'], names: ['Vesk', 'Lena'], pov: 'third', face: 1 } });
    assert.ok(!('face' in faceFixJob(done, { photo: 'h.png' }).request), 'no face number for one person');
    assert.throws(() => faceFixJob({ ...done, state: 'sent' }, { photo: 'h.png' }), /not finished/);
    assert.throws(() => faceFixJob(done, { photo: null }), /no face pick/);
    // Her choice: the fixed one replaces the shown picture and names the original; the original leaves the record as it was.
    const fix = { pictureUrl: '/p/j2.png', jobId: 'j2', name: 'Lena' };
    assert.deepEqual(keepFaceFix(done, fix, { fixed: true }), { ...done, pictureUrl: '/p/j2.png', jobId: 'j2', fixedFrom: { jobId: 'j1', pictureUrl: '/p/j1.png', name: 'Lena' } });
    assert.equal(keepFaceFix(done, fix, { fixed: false }), done);
});
