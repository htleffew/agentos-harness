// IG6: the shot call on a Picture tap. Its request carries the people as codes and nouns and no name; its answer is read
// against the schema with a default for every missing or out-of-list field; and one tap makes one shot call, also when
// the image desk is down (the kept request goes again, the shot is not asked again).
// Run with: node --test tests/t_shot_call.js
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    CAMERAS, CONTACTS, PLACES, SHAPES, SHOTS, SHOT_DEFAULTS, SHOT_SYSTEM, SHOT_TOKENS, codedText, ownScene, peopleCodes, presentFromText, readShot, sceneGaps, sendPicture, shotRequest, shotSchema, targetOf,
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
    assert.deepEqual(value.properties.shot.enum, [...SHOTS]);
    assert.deepEqual(value.properties.shape.enum, [...SHAPES]);
    assert.deepEqual(value.properties.camera.enum, [...CAMERAS]);
    assert.deepEqual(value.properties.people.items.properties.place.enum, [...PLACES]);
    assert.deepEqual(value.properties.people.items.properties.contact.enum, [...CONTACTS]);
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

test('a full answer is read as given', () => {
    const codes = peopleCodes(PEOPLE);
    const s = readShot({ shot: 'close', shape: 'square', camera: 'from below', action: 'holding hands', adult: false,
        people: [{ code: 'P2', action: 'reaching across the table', expression: 'a soft, worried look', gaze: 'looking at the man across the table', place: 'right', contact: 'touching' }, { code: 'P1', action: 'setting a lamp down', expression: '', gaze: '', place: 'left', contact: 'touching' }] }, codes);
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
    for (const f of ['shot', 'shape', 'camera', 'adult', 'action', 'P1.place', 'P1.contact', 'P1.action', 'P2.place']) assert.ok(s.defaults.includes(f), f);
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

test('an older reply with no scene record: who is present is read from the reply, the card first when the card wrote it', () => {
    const people = [{ name: 'Lena Vasquez', aliases: ['Lena'] }, { name: 'Marten' }];
    // The card's reply names her persona and a side character by alias.
    assert.deepEqual(presentFromText({ text: 'He pulled Mira close while Lena watched from the stairs.', card: 'Hale', persona: 'Mira', people, fromCard: true }), ['Hale', 'Mira', 'Lena Vasquez']);
    // Her own message names the card; she is not added because she wrote it, only when named.
    assert.deepEqual(presentFromText({ text: 'I reach for Hale\'s hand.', card: 'Hale', persona: 'Mira', people, fromCard: false }), ['Hale']);
    // Each name once, accents and case folded, and a name inside another word does not count.
    assert.deepEqual(presentFromText({ text: 'HALE and hale again. Martens of the guild.', card: 'Hale', persona: 'Mira', people, fromCard: false }), ['Hale']);
    assert.deepEqual(presentFromText({ text: 'Rain on the window.', card: 'Hale', persona: 'Mira', people }), []);
});

// ---------------------------------------------------------------- B77: what the reply's own record lacks

const NAMES = PEOPLE.map(p => p.name);

test('B77: the gaps are what the reply\'s own record lacks; a reply with no record of its own has every gap', () => {
    const full = { tracker: { scene: { place: { v: 'The Gilded Hound', from: 4 }, time: 'evening' }, characters: [{ name: 'Lena Vasquez', outfit: [{ item: 'a green dress' }] }, { name: 'Hale', outfit: 'a captain\'s coat' }] } };
    const own = ownScene(full, {});
    assert.deepEqual(own, { place: 'The Gilded Hound', time: 'evening' }, 'capture\'s carried value counts: capture writes a full scene');
    assert.deepEqual(sceneGaps({ own, names: NAMES, tracked: full.tracker.characters }), { place: false, time: false, outfit: [false, false] });
    // An older reply: no record at all.
    const none = sceneGaps({ own: ownScene(undefined, {}), names: NAMES, tracked: undefined });
    assert.deepEqual(none, { place: true, time: true, outfit: [true, true] });
    // Her edit, the reply's saved scene and its header line count as its own.
    assert.equal(ownScene({ sceneSnapshotEdits: { where: 'The north quay' } }, {}).place, 'The north quay');
    assert.equal(ownScene({}, { where: 'The north quay', time: 'dusk' }).time, 'dusk');
    // A card entry with an empty outfit is a gap for that person only.
    assert.deepEqual(sceneGaps({ own, names: NAMES, tracked: [{ name: 'Lena Vasquez', outfit: '' }, { name: 'hale', outfit: 'a coat' }] }).outfit, [true, false]);
});

test('B77: a reply with a full record keeps the same request; a gap adds the fields, required for strict providers, and more answer room', () => {
    const base = shotRequest({ people: PEOPLE, reply: REPLY, scene: SCENE, otherNames: ['Marten', 'The Gilded Hound'] });
    const full = shotRequest({ people: PEOPLE, reply: REPLY, scene: SCENE, otherNames: ['Marten', 'The Gilded Hound'], ask: { place: false, time: false, outfit: [false, false] } });
    assert.equal(full.user, base.user);
    assert.deepEqual(full.schema, base.schema);
    assert.equal(full.tokens, SHOT_TOKENS);
    assert.equal(full.asked, null);
    const gap = shotRequest({ people: PEOPLE, reply: REPLY, scene: SCENE, otherNames: ['Marten', 'The Gilded Hound'], ask: { place: true, time: true, outfit: [false, true] } });
    assert.equal(gap.system, base.system, 'the standing instructions stay the same (a stable opening)');
    assert.ok(gap.user.startsWith(base.user), 'the asks close the user turn, after the reply');
    assert.match(gap.user, /record has no place, time, outfit for this reply/);
    assert.match(gap.user, /location: Where the moment happens/);
    assert.match(gap.user, /outfit, for each person code/);
    const v = gap.schema.value;
    assert.ok(v.required.includes('location') && v.required.includes('time'));
    assert.deepEqual(v.required.sort(), Object.keys(v.properties).sort(), 'every field required');
    const person = v.properties.people.items;
    assert.deepEqual(person.required.sort(), Object.keys(person.properties).sort());
    assert.ok(person.properties.outfit && person.properties.condition);
    assert.ok(gap.tokens > SHOT_TOKENS, `answer room ${gap.tokens}`);
    // Place alone: no person fields, and no outfit line.
    const placeOnly = shotRequest({ people: PEOPLE, reply: REPLY, scene: {}, ask: { place: true, time: false, outfit: [false, false] } });
    assert.ok(!placeOnly.schema.value.properties.people.items.properties.outfit && !placeOnly.schema.value.properties.time);
    assert.doesNotMatch(placeOnly.user, /outfit/);
    assert.deepEqual(gap.asked, { place: true, time: true, outfit: [false, true] });
});

test('B77: no story name reaches a request that asks for the place, time and outfits', () => {
    const r = shotRequest({ people: PEOPLE, reply: REPLY, scene: SCENE, otherNames: ['Marten', 'The Gilded Hound'], earlier: [{ user: true, text: 'Lena hangs her wet cloak by the Gilded Hound\'s fire.' }], ask: { place: true, time: true, outfit: [true, true] } });
    for (const name of ['Lena', 'Vasquez', 'Hale', 'Marten', 'Gilded', 'Hound']) {
        assert.ok(!r.user.includes(name), `${name} stays out: ${r.user}`);
        assert.ok(!JSON.stringify(r.schema).includes(name));
    }
});

test('B77: readShot reads the place, time, outfits and conditions it asked for, and defaults each one missing to empty', () => {
    const codes = peopleCodes(PEOPLE);
    const asked = { place: true, time: true, outfit: [true, false] };
    const s = readShot({ shot: 'medium', shape: 'portrait', camera: 'eye level', action: '', adult: false, location: 'a taproom by the docks', time: 'late evening',
        people: [{ code: 'P1', action: 'sitting', expression: '', gaze: '', place: 'left', contact: 'apart', outfit: 'a rain-soaked cloak over P2\'s borrowed shirt', condition: 'soaked through' }, { code: 'P2', action: 'standing', expression: '', gaze: '', place: 'right', contact: 'apart' }] }, codes, asked);
    assert.equal(s.location, 'a taproom by the docks');
    assert.equal(s.time, 'late evening');
    assert.equal(s.people[0].outfit, 'a rain-soaked cloak over the man\'s borrowed shirt', 'a code in the answer goes back to the noun, never a name');
    assert.equal(s.people[0].condition, 'soaked through');
    assert.ok(!('outfit' in s.people[1]), 'nothing read for a person whose card had an outfit');
    assert.deepEqual(s.defaults, []);
    assert.deepEqual(s.asked, asked);
    const empty = readShot({ shot: 'medium', people: [{ code: 'P1' }] }, codes, asked);
    assert.deepEqual([empty.location, empty.time, empty.people[0].outfit, empty.people[0].condition], ['', '', '', '']);
    for (const f of ['location', 'time', 'P1.outfit', 'P1.condition']) assert.ok(empty.defaults.includes(f), f);
    const plain = readShot({ shot: 'medium', people: [] }, codes);
    assert.ok(!('location' in plain) && !('asked' in plain), 'a request that asked nothing reads nothing more');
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
