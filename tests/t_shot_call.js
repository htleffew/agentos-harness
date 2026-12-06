// IG6: the shot call on a Picture tap. Its request carries the people as codes and nouns and no name; its answer is read
// against the schema with a default for every missing or out-of-list field; and one tap makes one shot call, also when
// the image desk is down (the kept request goes again, the shot is not asked again).
// Run with: node --test tests/t_shot_call.js
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    CAMERAS, CONTACTS, PLACES, SHAPES, SHOTS, SHOT_DEFAULTS, SHOT_SYSTEM, SHOT_TOKENS, VIEWER_PARTS, codedText, ownScene, peopleCodes, pictureBackground, readShot, sendPicture, shotRequest, shotSchema, spellShot, targetOf,
} from '../src/image/scene-picture.js';
import { JOBS, RECOMMENDED_CHAINS } from '../src/routing.js';

const PEOPLE = [
    { name: 'Lena Vasquez', aliases: ['Lena'], noun: 'woman', sex: 'female' },
    { name: 'Hale', aliases: ['the captain'], sex: 'male' },
];
const REPLY = 'Lena set the lamp down beside Hale. "Captain," she said, and Hale\'s hand found hers across the table of the Gilded Hound while Marten watched from the door.';
const SCENE = { where: 'The Gilded Hound, taproom', time: 'evening, day 3', weather: 'rain', present: ['Lena Vasquez', 'Hale'] };

test('the request names each person only by a code and a noun, and no story name reaches it', () => {
    const r = shotRequest({ people: PEOPLE, reply: REPLY, scene: SCENE, otherNames: ['Marten', 'The Gilded Hound'] });
    assert.match(r.user, /People in the picture: P1, woman; P2, man\./);
    for (const name of ['Lena', 'Vasquez', 'Hale', 'Marten', 'Gilded', 'Hound']) {
        assert.ok(!r.user.includes(name), `${name} stays out of the request: ${r.user}`);
        assert.ok(!r.system.includes(name));
    }
    assert.match(r.user, /P1 set the lamp down beside P2/);
    assert.match(r.user, /P2's hand found hers/);
    assert.deepEqual(r.codes.map(c => c.code), ['P1', 'P2']);
    assert.equal(r.system, SHOT_SYSTEM, 'the standing instructions are the same on every tap (a stable opening)');
    const again = shotRequest({ people: [{ name: 'Mira', sex: 'female' }], reply: 'Mira laughed.', scene: {} });
    assert.equal(again.system, r.system);
});

test('the schema is the fixed vocabulary, with every field required for strict providers', () => {
    const { value, name, strict } = shotSchema(peopleCodes(PEOPLE));
    assert.equal(name, 'picture_shot');
    assert.equal(strict, true);
    assert.deepEqual(value.properties.shot.enum, SHOTS.filter(s => s !== 'pov'), 'her eyes are a view of their own, set by the switch');
    assert.equal(value.properties.shape, undefined, 'the builder picks the shape from the shot (6 December: less on the camera)');
    assert.deepEqual(value.properties.camera.enum, [...CAMERAS]);
    assert.deepEqual(value.properties.people.items.properties.place.enum, [...PLACES]);
    for (const f of ['pose', 'touches']) assert.equal(value.properties.people.items.properties[f].type, 'string', f);
    assert.equal(value.properties.viewerParts, undefined, 'with no persona present, no viewer parts');
    assert.deepEqual(value.properties.people.items.properties.code.enum, ['P1', 'P2']);
    assert.deepEqual(value.required.sort(), Object.keys(value.properties).sort());
    assert.equal(value.properties.adult.type, 'boolean', 'the shot call decides an adult scene (her answer of 30 November)');
    assert.deepEqual(SHOTS, ['close', 'medium', 'wide', 'full_body', 'pov'], 'close, medium, wide, full body and point of view');
});

test('the request carries the three exchanges before the reply, oldest first, and what each person wears, all with codes for names', () => {
    const people = [{ name: 'Aren', noun: 'man', sex: 'male' }, { name: 'Cass', noun: 'woman', sex: 'female' }];
    const earlier = Array.from({ length: 8 }, (_, i) => ({ user: i % 2 === 0, text: `Message ${i}: Aren looks at Cass.` }));
    const r = shotRequest({ people, reply: 'Cass sits down beside Aren.', scene: { place: 'a kitchen' }, earlier, outfits: ['a linen shirt', ''] });
    assert.match(r.user, /Wearing now: P1, a linen shirt\./);
    assert.match(r.user, /Earlier messages, oldest first:\nHer message: Message 2: P1 looks at P2\.\nReply: Message 3/);
    assert.doesNotMatch(r.user, /Message 1:/, 'only the last six messages');
    assert.ok(r.user.indexOf('Earlier messages') < r.user.indexOf('Newest reply'), 'the newest reply comes last');
    assert.doesNotMatch(r.user, /Aren|Cass/);
    const long = shotRequest({ people, reply: 'x', earlier: [{ user: false, text: 'word '.repeat(600) + 'END' }] });
    assert.ok(long.user.length < 1500 + 400 && /END/.test(long.user), 'each earlier message is cut to its end');
    assert.doesNotMatch(shotRequest({ people, reply: 'x' }).user, /Earlier messages|Wearing now/, 'nothing earlier, nothing added');
});

test('a shared action of "none" is read as no shared action, so the prompt never says the people "are none"', () => {
    const codes = peopleCodes(PEOPLE);
    const people = [{ code: 'P1', action: 'standing', expression: '', gaze: '', place: 'left', contact: 'apart' }, { code: 'P2', action: 'sitting', expression: '', gaze: '', place: 'right', contact: 'apart' }];
    for (const word of ['none', 'None.', 'N/A', 'nothing']) assert.equal(readShot({ shot: 'wide', shape: 'cinema', camera: 'eye level', action: word, contactAction: 'none', adult: false, people }, codes).action, '', word);
    assert.equal(readShot({ shot: 'wide', shape: 'cinema', camera: 'eye level', action: 'talking', contactAction: 'none', adult: false, people }, codes).action, 'talking');
});

test('a full answer is read as given', () => {
    const codes = peopleCodes(PEOPLE);
    const s = readShot({ shot: 'close', shape: 'square', camera: 'from below', action: 'holding hands', contactAction: 'other', adult: false,
        people: [{ code: 'P2', pose: '', action: 'reaching across the table', touches: 'his hand over P1\'s hand', expression: 'a soft, worried look', gaze: 'looking at the man across the table', place: 'right' }, { code: 'P1', pose: '', action: 'setting a lamp down', touches: 'her hand under P2\'s hand', expression: '', gaze: '', place: 'left' }] }, codes);
    assert.deepEqual(s.defaults, []);
    assert.equal(s.shot, 'close');
    assert.equal(s.camera, 'from below');
    assert.deepEqual(s.people.map(p => [p.code, p.place, p.contact]), [['P1', 'left', 'touching'], ['P2', 'right', 'touching']]);
    assert.deepEqual(s.people.map(p => p.expression), ['', 'a soft, worried look'], 'the expression as given, empty when the face is not shown');
    assert.deepEqual(s.people.map(p => p.gaze), ['', 'looking at the man across the table'], 'the gaze as given');
});

test('a missing or out-of-list field takes its default, and the answer says which', () => {
    const codes = peopleCodes(PEOPLE);
    const s = readShot({ shot: 'extreme close-up', camera: 'dutch angle', adult: 'yes', people: [{ code: 'P1', place: 'foreground', contact: 'hugging' }, { code: 'P9', action: 'x' }] }, codes);
    assert.equal(s.shot, SHOT_DEFAULTS.shot);
    assert.equal(s.camera, SHOT_DEFAULTS.camera);
    assert.equal(s.adult, false);
    assert.equal(s.shape, null);
    assert.deepEqual(s.people.map(p => [p.code, p.place, p.contact, p.action]), [['P1', 'left', 'apart', ''], ['P2', 'right', 'apart', '']]);
    for (const f of ['shot', 'camera', 'adult', 'action', 'P1.place', 'P1.pose', 'P1.action', 'P2.place']) assert.ok(s.defaults.includes(f), f);
    const empty = readShot(null, codes.slice(0, 1));
    assert.equal(empty.people[0].place, 'middle');
    assert.ok(empty.defaults.includes('people'));
});

test('the shot call is a listed background job that waits for the desktop, with no cloud route', () => {
    assert.equal(JOBS.shot.label, 'Picture shot');
    assert.equal(JOBS.shot.waiting, true);
    assert.deepEqual(RECOMMENDED_CHAINS.shot.map(e => e.route), ['desktop']);
});

test('one tap makes one shot call and one desk job; with the desk down the kept job goes again and the shot is not asked again', async () => {
    const calls = { shot: 0, desk: 0 };
    const askShot = () => { calls.shot++; return readShot({ shot: 'medium', shape: 'portrait', camera: 'eye level', action: '', adult: false, people: [] }, []); };
    const message = { mes: 'She laughed.', swipe_id: 0, swipes: ['She laughed.'], swipe_info: [{ extra: {} }], extra: {} };
    let up = false;
    const draw = async () => { calls.desk++; if (!up) throw Object.assign(new Error('The image desk at 127.0.0.1:1 did not answer.'), { unreachable: true }); return { job: { id: 'j1' }, pictureUrl: 'http://desk/api/desk/picture/j1', receipt: {} }; };
    // The tap: one shot call, then the job.
    const shot = askShot();
    const record = { target: targetOf(message), number: 1, shotAnswer: shot, body: { function: 'one_known', request: {} }, state: 'sent' };
    let r = await sendPicture({ address: '127.0.0.1:1', message, record, draw });
    assert.equal(r.state, 'waiting');
    assert.deepEqual(calls, { shot: 1, desk: 1 });
    // The retry a minute later sends the kept job; no new shot call.
    up = true;
    r = await sendPicture({ address: '127.0.0.1:1', message, record: r, draw });
    assert.equal(r.state, 'done');
    assert.deepEqual(calls, { shot: 1, desk: 2 }, 'two requests in all for the picture once the desk answers: the shot call and the desk job (the first desk try never reached it)');
});

test('codedText replaces aliases and possessives and leaves other words alone', () => {
    const codes = peopleCodes(PEOPLE);
    assert.equal(codedText('the captain smiled at Lena\'s joke', codes), 'P2 smiled at P1\'s joke');
    assert.equal(codedText('Rain on the window.', codes), 'Rain on the window.');
});

test('the shot reads the end-of-reply scene, with only the saved cast as subjects', () => {
    const scene = { where: 'Salt Dock', time: 'dusk' };
    const r = shotRequest({ people: [PEOPLE[1]], reply: 'Alone now, Hale shut the gate after Lena left.', scene,
        otherNames: ['Lena'], outfits: ['a wool coat'], personFacts: [{ location: 'by the gate', doing: 'shutting the gate', condition: 'bandaged left wrist' }] });
    assert.match(r.user, /People in the picture: P1, man\./);
    assert.match(r.user, /P1, Location: by the gate. Action: shutting the gate. Physical condition: bandaged left wrist\./);
    assert.match(r.user, /P1, a wool coat/);
    assert.match(r.user, /Place: Salt Dock. Time: dusk/);
    assert.doesNotMatch(r.user, /Lena|Hale|P2/);
    assert.equal(r.tokens, SHOT_TOKENS);
    assert.deepEqual(r.schema, shotSchema(r.codes));
});

test('a reply uses its saved location, including a carried value or an explicit correction', () => {
    const tracker = { scene: { place: { v: 'The Gilded Hound', from: 4 }, time: 'evening' } };
    assert.deepEqual(ownScene({ tracker }), { place: 'The Gilded Hound', time: 'evening' });
    assert.equal(ownScene({ tracker, sceneSnapshotEdits: { where: 'The north quay' } }).place, 'The north quay');
    assert.equal(pictureBackground('Stone Gatehouse', '', ['Stone Gatehouse']), 'a gatehouse');
    assert.equal(pictureBackground('The Gilded Hound', 'a low-ceilinged room with a hearth', ['The Gilded Hound']), 'a low-ceilinged room with a hearth');
});

test('a person code in any text the shot call writes comes back as that person\'s noun, never as P1 or P2', () => {
    const codes = peopleCodes(PEOPLE);
    const s = readShot({ shot: 'medium', shape: 'portrait', camera: 'eye level', action: 'P1 takes P2\'s hand', adult: false,
        people: [{ code: 'P1', action: 'holding P2\'s hand', expression: 'a steady look at P2', gaze: 'looking down at P2', place: 'left', contact: 'touching' },
            { code: 'P2', action: 'holding P1\'s hand', expression: '', gaze: 'looking up at P1', place: 'right', contact: 'touching' }] }, codes);
    assert.equal(s.action, 'the woman takes the man\'s hand');
    assert.deepEqual(s.people.map(p => [p.action, p.gaze]), [['holding the man\'s hand', 'looking down at the man'], ['holding the woman\'s hand', 'looking up at the woman']]);
    assert.equal(s.people[0].expression, 'a steady look at the man');
    assert.doesNotMatch(JSON.stringify(s.people.map(p => [p.action, p.expression, p.gaze])), /\bP\d/);
});

test('with the persona present the call asks which of her own parts she sees, and through her eyes the others are with "the viewer"', () => {
    const r = shotRequest({ people: PEOPLE, reply: REPLY, scene: SCENE, viewer: 0 });
    assert.equal(r.viewer, 'P1');
    assert.match(r.user, /P1 is the player\. The picture may be drawn through P1's own eyes/);
    assert.deepEqual(r.schema.value.properties.viewerParts.items.enum, [...VIEWER_PARTS]);
    assert.ok(r.schema.value.required.includes('viewerParts'));
    const codes = peopleCodes(PEOPLE);
    const s = readShot({ shot: 'medium', camera: 'from above', action: 'having sex in the missionary position', contactAction: 'other', adult: true, viewerParts: ['breasts', 'thighs', 'face'],
        people: [{ code: 'P1', pose: 'lying on her back beneath P2', action: 'arching up', touches: 'her hands on P2\'s back', expression: '', gaze: 'looking up at P2', place: 'middle' },
            { code: 'P2', pose: 'on top of P1, braced on his forearms', action: 'thrusting', touches: 'his penis inside P1\'s vagina', expression: '', gaze: 'looking down at P1', place: 'middle' }] }, codes);
    assert.deepEqual(s.viewerParts, ['breasts', 'thighs'], 'a part outside the list is dropped');
    assert.equal(s.people[1].action, 'on top of the woman, braced on his forearms, thrusting, his penis inside the woman\'s vagina');
    assert.equal(s.people[1].contact, 'touching');
    const mine = spellShot(s, codes, 'P1');
    assert.equal(mine.people[1].action, 'on top of the viewer, braced on his forearms, thrusting, his penis inside the viewer\'s vagina');
    assert.equal(mine.people[1].gaze, 'looking down at the viewer');
    assert.deepEqual([mine.people[0].pose, mine.people[0].touches], ['lying on her back beneath the man', 'her hands on the man\'s back']);
    assert.equal(spellShot({ people: [] }, codes, 'P1').people.length, 0, 'a shot saved before the coded texts is used as saved');
});