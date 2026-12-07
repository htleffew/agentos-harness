// IG4: character sheets. Run with: node --test tests/t_sheets.js
// The sheet record and its person shape, the significance test, heights, the look rules, the upload size rules, the look
// line inside capture (with a request recorder), and Create look and Use a picture against a fake desk on a free port.
// No picture is drawn and nothing leaves this machine. Side characters here are invented; A, B and C are her cast's
// sheets as the extension ships them (no picture of anyone is made).
import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import net from 'node:net';
import { readFileSync } from 'node:fs';

const KEY = 'roleplay_instructions';
const t0 = Date.parse('2026-11-30T10:00:00Z');
function message(i, text, user = false) {
    const send_date = new Date(t0 + i * 60000).toISOString();
    return { name: user ? 'Heather' : 'Hale', is_user: user, mes: text, send_date, swipe_id: 0, swipes: [text], swipe_info: [{ send_date, extra: {} }], extra: {} };
}
const host = {
    chat: [message(0, 'Hale waits at the ferry landing.')], chatMetadata: {}, extensionSettings: {}, name1: 'Heather', name2: 'Hale',
    characters: [{ name: 'Hale', avatar: 'hale.png', description: 'Hale runs the ferry. His sister Orla keeps the toll house.' }], characterId: 0,
    getCurrentChatId: () => 'ig4-chat', saveChat: async () => {}, saveSettingsDebounced() {}, saveMetadataDebounced() {}, saveMetadata() {},
    eventSource: { on() {} }, eventTypes: {},
};
globalThis.SillyTavern = { getContext: () => host };
globalThis.toastr = { warning() {}, info() {}, error() {}, success() {} };

const S = await import('../src/image/sheets.js');
const P = await import('../src/image/prompt-builder.js');
const C = await import('../src/memory/capture.js');
const K = await import('../src/cards/catalog.js');
const M = await import('../src/memory/store.js');
const PROFILES = JSON.parse(readFileSync(new URL('../src/image/model-profiles.json', import.meta.url), 'utf8'));

// ---------------------------------------------------------------- the record and the person shape

test('a sheet becomes the prompt builder\'s person shape, field for field, and builds on every model that takes the job', () => {
    const st = S.sheetStore({});
    const side = S.newSheet({ kind: 'side', name: 'Mira Vance', aliases: ['Mira'], story: 'hale.png' });
    S.editSheet(side, { look: 'a woman in her forties with a wiry build, short grey hair and dark brown eyes, a narrow face', noun: 'woman', sex: 'female', heightCm: 158 });
    st.sheets[side.id] = side;
    const [p] = S.sheetPeople([side], { Mira: { outfit: 'a waxed oilskin coat', doing: 'coiling a rope', holding: 'a lantern' } });
    // design 5.1 and 9.3: the builder's shape at prompt-builder.js buildImagePrompt, no field renamed
    for (const k of ['name', 'aliases', 'noun', 'sex', 'look', 'lookShort', 'heightCm', 'heightBand', 'outfit', 'doing', 'holding', 'makeup', 'position', 'refs']) assert.ok(k in p, k);
    assert.deepEqual([p.outfit, p.doing, p.holding, p.heightCm], ['a waxed oilskin coat', 'coiling a rope', 'a lantern', 158]);
    const words = [];
    for (const [model, m] of Object.entries(PROFILES.models)) {
        if (!m.jobs.includes('new_person')) continue;
        const b = P.buildImagePrompt({ profiles: PROFILES, model, job: 'new_person', scene: { place: 'a ferry landing', time: 'dusk' }, people: [p], shot: { framing: 'medium' } });
        assert.ok(!/Mira|Vance/.test(b.prompt), `${model}: no story name`);
        assert.match(b.prompt, /grey hair/, model);
        words.push(model);
    }
    assert.ok(words.length >= 3, words.join(', '));
    // With approved views it is a known person: every model with the one known person job takes it.
    side.views.facefront = { job: 'j1', index: 0, url: 'x', photo: 'desk/sheets/j1_0.png', approved: true };
    side.views.fullfront = { job: 'j1', index: 3, url: 'y', photo: 'desk/sheets/j1_3.png', approved: true };
    const [known] = S.sheetPeople([side]);
    assert.deepEqual(known.refs, [{ view: 'face', file: 'desk/sheets/j1_0.png' }, { view: 'body', file: 'desk/sheets/j1_3.png' }]);
    for (const [model, m] of Object.entries(PROFILES.models)) {
        if (!m.jobs.includes('one_known') || !(m.references?.max > 0)) continue;
        const b = P.buildImagePrompt({ profiles: PROFILES, model, job: 'one_known', scene: { place: 'a ferry landing' }, people: [known], shot: { framing: 'close' } });
        assert.equal(b.refs.length, 2, model);
    }
    const face = P.buildImagePrompt({ profiles: PROFILES, job: 'face_on_body', people: [known], shot: { framing: 'close' } });
    assert.equal(face.model, 'flux3_distilled', 'face on body is FLUX 3 fast (28 November ratings)');
});

test('Character C is her persona by the link as well as by name, so a story name that draws C is her', () => {
    const st = S.sheetStore({});
    const personaSheet = S.linkSheet(st, { kind: 'persona', avatar: 'heather.png', name: 'Persona A', letter: 'C' });
    const persona = { name: 'Persona A', avatar: 'heather.png' };
    assert.equal(S.isPersonaSheet(S.resolve(personaSheet), { persona, personaSheet }), true, 'her own sheet');
    const side = S.resolve(S.newSheet({ kind: 'side', name: 'Mira', story: 'hale.png', letter: 'C' }));
    assert.equal(S.isPersonaSheet(side, { persona, personaSheet }), true, 'a side sheet drawing C is her');
    const other = S.resolve(S.newSheet({ kind: 'side', name: 'Orla', story: 'hale.png', letter: 'B' }));
    assert.equal(S.isPersonaSheet(other, { persona, personaSheet }), false, 'a side sheet drawing B is not');
    const plain = S.resolve(S.newSheet({ kind: 'side', name: 'Mira', story: 'hale.png' }));
    assert.equal(S.isPersonaSheet(plain, { persona, personaSheet: null }), false, 'no link, no letter to match');
    assert.equal(S.isPersonaSheet(null, { persona }), false);
});

test('A, B and C link to their LoRA ids and album photos; Persona A is drawn as Character C; a photo with no LoRA is "before LoRA"', () => {
    const st = S.sheetStore({});
    const card = S.linkSheet(st, { kind: 'character', avatar: 'a.png', name: 'Bram', letter: 'A' });
    const r = S.resolve(card);
    assert.deepEqual([r.lora, r.photos.face.file, r.photos.body.file, r.sex], ['character-a', 'Character A face.png', 'Character A full body.png', 'male']);
    assert.equal(r.beforeLora, false);
    const persona = S.linkSheet(st, { kind: 'persona', avatar: 'heather.png', name: 'Persona A', letter: 'C' });
    const pr = S.resolve(persona);
    assert.equal(pr.lora, 'character-c', 'her answer: treat character C as Persona A');
    assert.equal(pr.photos.face.file, 'Character C face.png');
    assert.equal(st.links[persona.id], 'C');
    // C's look keeps her hair and eyes only, dark burgundy and no freckles; B's eyes are hazel.
    assert.equal(pr.look, 'warm brown eyes and long thick wavy hair', 'no hair colour where her LoRA or photos draw her (1 December)');
    assert.ok(!/freckle|build|tall|slim/i.test(pr.look));
    assert.match(S.HELD.B.look, /hazel-green eyes/);
    assert.equal(S.hairAndEyes('a woman in her early twenties, slim build, with brown eyes and long thick wavy dark burgundy hair, tall'), 'brown eyes and long thick wavy dark burgundy hair');
    // A side character from photos with no LoRA shows the mark, and it goes once a LoRA id is set.
    const side = S.newSheet({ kind: 'side', name: 'Orla', story: 'hale.png' });
    side.facePick = { job: 'j', index: 0, photo: 'desk/sheets/j_0.png' };
    assert.equal(S.resolve(side).beforeLora, true);
    S.editSheet(side, { lora: 'orla-test' });
    assert.equal(S.resolve(side).beforeLora, false);
    // Unlinking leaves its own sheet; a later link is a letter again.
    S.linkSheet(st, { kind: 'character', avatar: 'a.png', name: 'Bram', letter: '' });
    assert.equal(S.resolve(st.sheets[card.id]).lora, null);
});

// B81: a sheet linked to A, B or C with a look line of her own offers Use the trained look, which clears her edit so the
// letter's held look applies again.
test('Use the trained look clears her look line on a sheet linked to A, B or C, and the held look applies again', () => {
    const st = S.sheetStore({});
    const persona = S.linkSheet(st, { kind: 'persona', avatar: 'me.png', name: 'Heather', letter: 'C' });
    assert.equal(S.ownLookOverHeld(persona), false, 'no look of her own: nothing to offer');
    S.editSheet(persona, { look: 'a woman in her twenties with short black hair and green eyes', lookShort: 'short black hair' });
    assert.equal(S.ownLookOverHeld(persona), true);
    assert.match(S.resolve(persona).look, /short black hair/, 'her edit wins over the held look');
    S.useTrainedLook(persona, { now: 5 });
    assert.deepEqual([persona.look, persona.lookShort, persona.edited.look, persona.edited.lookShort, persona.changed], ['', '', undefined, undefined, 5]);
    const r = S.resolve(persona);
    assert.equal(r.look, S.HELD.C.look, 'Character C\'s held look again');
    assert.ok(!/black/.test(r.lookShort), 'the short look follows the held look too');
    assert.equal(S.ownLookOverHeld(persona), false);
    assert.throws(() => S.useTrainedLook(persona), /already uses the look held for its letter/);
    // A capture can write a look again afterwards, since the sheet is no longer marked hers.
    S.editSheet(persona, { look: 'brown eyes' }, { by: 'capture' });
    assert.equal(persona.look, 'brown eyes');
    // A side character with no letter, or a card with its own sheet, has no trained look to go back to.
    const side = S.newSheet({ kind: 'side', name: 'Jory', story: 's' });
    S.editSheet(side, { look: 'a wiry young man' });
    assert.equal(S.ownLookOverHeld(side), false);
});

test('the sheet lists eye-level, high-angle and low-angle views, looking up, down, to each side and back over the shoulder', () => {
    const angles = new Set(S.VIEWS.map(v => v.angle));
    assert.deepEqual([...angles].sort(), ['eye level', 'high angle', 'low angle']);
    const words = S.VIEWS.filter(v => v.words).map(v => v.words).join(' ');
    for (const w of ['look up', 'looking down', 'to the left', 'to the right', 'over the left shoulder']) assert.ok(words.includes(w), w);
    assert.deepEqual(S.VIEWS.filter(v => v.desk).map(v => v.id), ['facefront', 'facethreequarter', 'faceprofile', 'fullfront'], 'the desk draws the eye-level four today');
    assert.match(S.viewWords(S.VIEWS[4], 'a woman with grey hair'), /^Show the person from the photo, a woman with grey hair, seen from a high angle/);
});

test('one copy per album photo: Google Photos copies named ~2 to ~4 join a training pool once', () => {
    const s = S.newSheet({ kind: 'character', name: 'Bram', avatar: 'a.png', letter: 'A' });
    assert.ok(S.addTrainingPhoto(s, { photo: 'desk/p1.png', original: 'PXL_0042.jpg', use: 'as is' }));
    assert.equal(S.addTrainingPhoto(s, { photo: 'desk/p2.png', original: 'PXL_0042~2.jpg', use: 'as is' }), null);
    assert.equal(S.isCopy(s, 'PXL_0042~4.JPG'), true);
    assert.equal(S.isCopy(s, 'PXL_0043.jpg'), false);
    assert.equal(s.training.length, 1);
});

// ---------------------------------------------------------------- heights and size rules

test('height from a number, a band, a word in the look line and the default; a stated height is read from text', () => {
    const s = S.newSheet({ kind: 'side', name: 'Orla', story: 'x' });
    S.editSheet(s, { sex: 'female', look: 'a woman in her thirties with red hair' });
    assert.deepEqual([S.heightOf(s).band, S.heightOf(s).source], ['about average', 'default']);
    S.editSheet(s, { look: 'a very tall woman in her thirties with red hair' });
    assert.deepEqual([S.heightOf(s).band, S.heightOf(s).source], ['very tall', 'look']);
    S.editSheet(s, { heightBand: 'short' });
    assert.deepEqual([S.heightOf(s).band, S.heightOf(s).source], ['short', 'band']);
    S.editSheet(s, { heightCm: 180 });
    assert.deepEqual([S.heightOf(s).band, S.heightOf(s).source, S.heightOf(s).cm], ['very tall', 'number', 180]);
    assert.deepEqual(['6\'2"', '188 cm', '1.68 m', 'five foot six', 'six feet', 'about 5 ft 4 in'].map(S.heightFromText), [188, 188, 168, 168, 183, 163]);
    assert.equal(S.heightFromText('a tall woman'), null);
});

test('upload sizes: 800 px for a side character; 768 as is, 250 to 767 restored, under 250 left out for A, B, C and personas', () => {
    assert.equal(S.uploadRule('side', 1200, 800).ok, true);
    const small = S.uploadRule('side', 1200, 799);
    assert.equal(small.ok, false);
    assert.match(small.words, /799 px on its short side.*at least 800 px/);
    assert.equal(S.uploadRule('character', 768, 1024).use, 'as is');
    assert.equal(S.uploadRule('persona', 300, 1024).use, 'restore');
    assert.equal(S.uploadRule('character', 249, 1024).ok, false);
    assert.doesNotMatch(S.uploadName({ id: 'side:hale.png:mira vance' }, 'image/jpeg', 5), /mira|vance|hale/i, 'no story name in a file name on the desk');
    assert.match(S.uploadName({ id: 'side:hale.png:mira' }, 'image/jpeg', 5), /^sheet-[0-9a-f]{8}-5\.jpg$/);
    assert.deepEqual(S.cropBox([100, 200, 400, 500], 1000, 1000, 0), [200, 100, 300, 300]);
});

// ---------------------------------------------------------------- the significance test

const reply = (text, scene = null, ended = false) => { const m = message(9, text); if (scene) m.extra[KEY] = { tracker: { scene: { place: scene }, ...(ended ? { sceneEnded: true } : {}) } }; return m; };

test('the significance test: a second scene, speaking in two replies, defined in a card or book, kept by her tap, and none', () => {
    const mira = { name: 'Mira', aliases: [] };
    const scenes = [message(0, 'x', true), reply('Mira passed the toll house.', 'the ferry landing'), reply('They crossed.', 'the ferry landing', true), reply('At the inn Mira was waiting.', 'the Lamplight Inn')];
    assert.equal(S.significance(mira, { chat: scenes, key: KEY })?.path, 'scenes');
    const once = [message(0, 'x', true), reply('Mira passed the toll house.', 'the ferry landing'), reply('Mira waved.', 'the ferry landing')];
    assert.equal(S.significance(mira, { chat: once, key: KEY }), null, 'named twice in one scene is not enough');
    const talk = [message(0, 'x', true), reply('"Pay the toll," Mira said.', 'the ferry landing'), reply('"Fine," Hale answered. Mira asked, "Where to?"', 'the ferry landing')];
    assert.equal(S.significance(mira, { chat: talk, key: KEY })?.path, 'speaking');
    assert.equal(S.significance(mira, { chat: talk.slice(0, 2), key: KEY }), null, 'one reply of speech is not enough');
    assert.equal(S.significance({ name: 'Orla' }, { chat: [], definedText: host.characters[0].description })?.path, 'defined');
    assert.equal(S.significance({ name: 'Tam' }, { chat: [], defined: ['Tam', 'the toll house'] })?.path, 'defined');
    assert.equal(S.significance({ name: 'Tam' }, { chat: [], kept: true })?.path, 'kept');
    assert.equal(S.significance({ name: 'Tam' }, { chat: once, key: KEY }), null);
});

test('a look line from capture stays out of a sheet she edited, and a story name in it never reaches the built prompt', () => {
    const st = S.sheetStore({});
    const s = S.keepPerson(st, { name: 'Mira', story: 'hale.png' });
    const asked = S.lookRequests(st, 'hale.png');
    assert.deepEqual(asked.map(a => a.name), ['Mira']);
    const got = S.applyLooks(st, [{ name: 'Mira', look: 'a woman in her forties, Mira has short grey hair and dark eyes, 5\'4"', sex: 'female', noun: 'woman' }, { name: 'Tam', look: 'a boy', sex: 'male', noun: 'boy' }], asked, { names: ['Hale'] });
    assert.deepEqual(got.stored, [s.id]);
    assert.equal(got.dropped[0].name, 'Tam');
    assert.ok(!/Mira/.test(s.look), s.look);
    assert.equal(s.heightCm, 163);
    assert.equal(s.lookAsked, false);
    S.editSheet(s, { look: 'a woman in her forties with a long grey braid' });
    s.lookAsked = true;
    S.applyLooks(st, [{ name: 'Mira', look: 'a woman with black hair', sex: 'female', noun: 'woman' }], [{ id: s.id, name: 'Mira' }]);
    assert.equal(s.look, 'a woman in her forties with a long grey braid', 'her edit stays when capture writes again');
    S.editSheet(s, { look: 'a woman in her forties, Mira, with a long grey braid' });
    const [p] = S.sheetPeople([s]);
    const b = P.buildImagePrompt({ profiles: PROFILES, job: 'new_person', people: [p], scene: { place: 'a ferry landing' }, shot: { framing: 'medium' } });
    assert.ok(!/Mira/.test(b.prompt), b.prompt);
});

// ---------------------------------------------------------------- capture carries the look request (request recorder)

const store = M.memoryStore();
const say = (player, text) => { const n = host.chat.length; host.chat.push(message(n, player, true), message(n + 1, text)); return n + 1; };
function scripted(...answers) {
    const sent = [];
    const run = async request => { sent.push(request); const value = answers.shift(); return value === undefined ? { ok: false, reason: 'no answer' } : { ok: true, value, route: 'desktop', model: 'gemma4:12b' }; };
    return { run, sent };
}
const allOff = { trayCards: { mode: Object.fromEntries(K.CARDS.map(c => [c.id, 'off'])) } };
const quiet = { decisions: { durable_change: false, scene_ended: false, out_of_character: false }, ops: [], state: {} };

test('capture asks for a look line only on the reply after someone passes the test, inside its own call, and stores it', async () => {
    const st = { ...allOff };
    const i1 = say('I wave the ferry over.', '"Two coins," Mira said, holding out her hand.');
    const c1 = scripted({ decisions: { durable_change: true, scene_ended: false, out_of_character: false },
        ops: [{ op: 'add', id: 'mira', target: [], kind: 'person', subject: 'Mira', text: 'Mira collects the ferry toll.', quote: '"Two coins," Mira said' }], state: {} });
    const r1 = await C.runCapture([i1], { runChainFn: c1.run, store, settingsValue: st });
    assert.ok(r1.ok, r1.reason);
    assert.equal(c1.sent.length, 1, 'one request');
    assert.doesNotMatch(c1.sent[0].system, /looks:/, 'nobody had passed before this capture');
    assert.ok(!('looks' in c1.sent[0].schema.value.properties));
    assert.deepEqual(r1.sheets.marked, [], 'speaking in one reply is not yet enough');

    const i2 = say('I pay.', '"Mind the rail," Mira said as the ferry pushed off.');
    const c2 = scripted(quiet);
    const r2 = await C.runCapture([i2], { runChainFn: c2.run, store, settingsValue: st });
    assert.equal(c2.sent.length, 1);
    assert.doesNotMatch(c2.sent[0].system, /looks:/, 'the reply on which she passes carries no request yet');
    assert.deepEqual(r2.sheets.marked, ['side:hale.png:mira'], 'she passes after the capture: speaking in two replies');

    const i3 = say('I sit.', 'The ferry drifted toward the far bank.');
    const look = { name: 'Mira', look: 'a woman in her forties with a wiry build, short grey hair, dark brown eyes and a narrow face', sex: 'female', noun: 'woman' };
    const c3 = scripted({ ...quiet, looks: [look] });
    const r3 = await C.runCapture([i3], { runChainFn: c3.run, store, settingsValue: st });
    assert.equal(c3.sent.length, 1, 'the look line comes inside the capture call, with no request of its own');
    const sys = c3.sent[0].system;
    assert.ok(sys.endsWith(C.LOOK_RULE), 'the look rule follows every stable rule');
    assert.equal(sys.slice(0, sys.length - C.LOOK_RULE.length - 1), c2.sent[0].system, 'the stable prefix is unchanged');
    assert.match(c3.sent[0].user, /Write a look line for: Mira\.$/);
    assert.deepEqual(c3.sent[0].schema.value.required.includes('looks'), true);
    assert.deepEqual(r3.sheets.stored, ['side:hale.png:mira']);
    const sheet = st.imageSheets.sheets['side:hale.png:mira'];
    assert.equal(sheet.look, look.look);
    assert.equal(sheet.loraOffer, true, 'a side character who passes is offered a LoRA (IG5)');

    const i4 = say('I wait.', 'The far bank came closer.');
    const c4 = scripted(quiet);
    await C.runCapture([i4], { runChainFn: c4.run, store, settingsValue: st });
    assert.doesNotMatch(c4.sent[0].system, /looks:/, 'once written, the request goes');
    assert.equal(c4.sent.length, 1);
});

// ---------------------------------------------------------------- the desk: Create look and Use a picture

const listen = handler => new Promise(resolve => { const s = http.createServer(handler).listen(0, '127.0.0.1', () => resolve(s)); });
const readBody = req => new Promise(r => { let b = ''; req.on('data', c => { b += c; }); req.on('end', () => r(b)); });
const freePort = () => new Promise(resolve => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });

/** A desk that queues each job behind another session's card for one poll, then finishes it. */
async function fakeDesk() {
    const jobs = new Map(), bodies = [], uploads = [];
    let n = 0;
    const server = await listen(async (req, res) => {
        const url = new URL(req.url, 'http://x');
        const send = (code, v) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
        if (url.pathname === '/api/desk/jobs' && req.method === 'POST') {
            const b = JSON.parse(await readBody(req));
            bodies.push(b);
            const id = `job${++n}`;
            const views = b.request.stage === 'views';
            jobs.set(id, { id, polls: 0, views });
            return send(202, { id, state: 'waiting', note: 'Waiting for the graphics card. Another session is drawing.' });
        }
        const m = url.pathname.match(/^\/api\/desk\/jobs\/(\w+)$/);
        if (m) {
            const j = jobs.get(m[1]);
            if (!j) return send(404, { error: 'No such job.' });
            j.polls += 1;
            if (j.polls < 2) return send(200, { id: j.id, state: 'running', note: 'Drawing now.' });
            const steps = j.views ? ['facefront', 'facethreequarter', 'faceprofile', 'fullfront'].map(s => ({ id: s, kind: 'draw', files: [`C:/r/${j.id}_${s}.png`] })) : [{ id: 'portrait', kind: 'draw', files: [`C:/r/${j.id}_portrait.png`] }];
            const files = [...steps].reverse().map(s => s.files[0]);
            return send(200, { id: j.id, state: 'done', note: 'Done.', receipt: { files, steps } });
        }
        if (url.pathname === '/api/desk/photos/from-job') { const b = JSON.parse(await readBody(req)); return send(201, { photo: `desk/sheets/${b.job}_${b.file}.png` }); }
        if (url.pathname === '/api/desk/photos' && req.method === 'POST') { const buf = await readBody(req); uploads.push({ name: url.searchParams.get('name'), size: buf.length, type: req.headers['content-type'] }); return send(201, { photo: `desk/${url.searchParams.get('name')}` }); }
        if (url.pathname === '/api/desk/photos/heads') return send(200, { boxes: [[100, 300, 400, 600]] });
        send(404, { error: 'no' });
    });
    return { server, bodies, uploads, address: `127.0.0.1:${server.address().port}` };
}

test('Create look sends one portrait job per seed, she picks a face, and the views come from her pick; every body is the sheet\'s', async () => {
    const desk = await fakeDesk();
    try {
        const D = await import('../src/image/desk-client.js');
        const draw = (a, b, o) => D.drawOnDesk(a, b, { ...o, pollMs: 5 });
        const st = S.sheetStore({});
        const s = S.linkSheet(st, { kind: 'character', avatar: 'a.png', name: 'Bram', letter: 'B' });
        const notes = [];
        await S.createLook(s, { address: desk.address, count: 4, start: 5000, names: ['Hale'], draw, onNote: w => notes.push(w), now: t0 });
        assert.equal(desk.bodies.length, 4, 'four candidates, Claude\'s default');
        assert.deepEqual(desk.bodies.map(b => b.seed), [5000, 5101, 5202, 5303], 'different seeds');
        for (const b of desk.bodies) {
            assert.deepEqual([b.source, b.function, b.request.stage, b.request.sex, b.request.person], ['ri', 'new_character_sheet', 'portrait', 'male', 'Bram']);
            assert.equal(b.request.prompt, `${S.HELD.B.look}, ${S.HELD.B.toneTag} ethnicity`, 'the look line and the skin tone tag are the description');
            assert.ok(b.request.names.includes('Bram') && b.request.names.includes('Hale'));
            assert.equal(b.request.batch, desk.bodies[0].request.batch, 'one batch per tap, for her rating page');
        }
        assert.ok(notes.some(w => /Waiting for the graphics card/.test(w)), 'the waiting note reaches the page');
        assert.ok(s.candidates.every(c => c.state === 'done' && /\/api\/desk\/picture\/job\d$/.test(c.url)));
        const fromJob = (job, file) => D.deskPhotoFromJob(desk.address, job, file);
        await S.pickFace(s, s.candidates[2], { fromJob });
        assert.equal(s.facePick.photo, 'desk/sheets/job3_0.png');
        await S.makeViews(s, s.facePick.photo, { address: desk.address, draw });
        const v = desk.bodies.at(-1);
        assert.deepEqual([v.request.stage, v.request.photo, v.request.prompt], ['views', 'desk/sheets/job3_0.png', `${S.HELD.B.look}, ${S.HELD.B.toneTag} ethnicity`]);
        assert.deepEqual(Object.keys(s.views), ['facefront', 'facethreequarter', 'faceprofile', 'fullfront']);
        assert.equal(s.views.fullfront.index, 0, 'the receipt lists the last step first');
        assert.match(s.views.facefront.url, /\/api\/desk\/picture\/job5\/3$/);
        // Her approval makes the picture a photo the sheet's references use; nothing else approves a view.
        assert.equal(S.resolve(s).photos.face.from, 'face pick', 'until she approves a view, her face pick stands for the face');
        await S.approveView(s, 'facefront', { fromJob });
        assert.deepEqual(S.resolve(s).photos.face, { file: 'desk/sheets/job5_3.png', from: 'view', job: 'job5' });
        // A second run keeps the first as a backup.
        await S.makeViews(s, s.facePick.photo, { address: desk.address, draw });
        assert.equal(s.views.facefront.backups.length, 1);
        assert.equal(s.views.facefront.approved, false);
        // Use a picture: the upload's name carries no story name, and the heads come back for the face crop.
        const up = await D.uploadDeskPhoto(desk.address, S.uploadName(s, 'image/png', 9), new Blob([new Uint8Array(64)], { type: 'image/png' }));
        assert.match(up.photo, /^desk\/sheet-.+-9\.png$/);
        assert.doesNotMatch(desk.uploads[0].name, /Bram/);
        assert.equal(desk.uploads[0].size, 64);
        assert.equal((await D.deskHeads(desk.address, up.photo)).boxes.length, 1);
        // Keep face: a scene picture starts a side character's sheet.
        const kept = await S.keepFace(st, { name: 'Orla', story: 'hale.png', job: 'job9', index: 0, fromJob });
        assert.deepEqual([kept.kind, kept.kept, kept.facePick.photo, kept.significance.path], ['side', true, 'desk/sheets/job9_0.png', 'kept']);
    } finally { desk.server.close(); }
});

test('with her testing setting on, a views job asks for the angle arms, and each arm lands in the high or low cell its receipt names', async () => {
    const st = S.sheetStore({});
    const s = S.linkSheet(st, { kind: 'character', avatar: 'a.png', name: 'Bram', letter: 'B' });
    assert.equal(S.viewsJob(s, 'desk/p.png', {}).variations, undefined, 'off: no arms asked for');
    assert.equal(S.viewsJob(s, 'desk/p.png', { everyVariation: true }).variations, 'all');
    const base = 'http://desk/api/desk/picture';
    const sent = [];
    const draw = async (address, body, { onNote } = {}) => {
        sent.push(body);
        onNote?.('Waiting for the graphics card.', { id: 'v1', extras: ['a1', 'a2', 'a3'] });
        return { job: { id: 'v1' }, receipt: { files: ['f0'], steps: [{ kind: 'draw', id: 'facefront', files: ['f0'] }] }, pictureUrl: `${base}/v1`, extras: ['a1', 'a2', 'a3'] };
    };
    const arms = { a1: { view: 'highup', model: 'fal' }, a2: { view: 'lowdown', model: 'fal' }, a3: { view: 'highup', model: 'anygles' } };
    const follow = async (address, id) => ({ job: { id }, receipt: { testArm: arms[id] }, pictureUrl: `${base}/${id}` });
    await S.makeViews(s, 'desk/p.png', { address: 'x', everyVariation: true, draw });
    assert.equal(sent[0].variations, 'all');
    assert.deepEqual(s.viewsJob.arms.map(a => a.job), ['a1', 'a2', 'a3'], 'the arm job ids from the desk are kept on the sheet');
    assert.equal(s.views.facefront.job, 'v1', 'the views land without waiting for the arms');
    assert.equal(s.views.highup, undefined);
    await S.landArms(s, { address: 'x', follow });
    assert.deepEqual([s.views.highup.job, s.views.highup.url, s.views.highup.arm, s.views.highup.approved], ['a1', `${base}/a1/0`, 'fal', false]);
    assert.equal(s.views.lowdown.job, 'a2');
    assert.deepEqual(s.views.highup.backups.map(b => [b.job, b.arm]), [['a3', 'anygles']], 'the second arm for a cell is its backup');
    assert.ok(s.viewsJob.arms.every(a => a.state === 'done'));
    // A reload does not land them twice.
    await S.landArms(s, { address: 'x', follow: () => { throw new Error('followed again'); } });
    assert.equal(s.views.highup.backups.length, 1);
    // A desk that is down leaves an arm waiting for the next open of the page.
    const t = S.linkSheet(st, { kind: 'character', avatar: 'b.png', name: 'Cass', letter: 'C' });
    await S.makeViews(t, 'desk/q.png', { address: 'x', everyVariation: true, draw });
    await S.landArms(t, { address: 'x', follow: async () => { throw Object.assign(new Error('The image desk did not answer.'), { unreachable: true }); } });
    assert.ok(t.viewsJob.arms.every(a => a.state === 'waiting'));
    assert.equal(await S.resumeSheet(t, { address: 'x', follow }), true, 'resume lands the waiting arms');
    assert.equal(t.views.lowdown.job, 'a2');
});

test('an unreachable desk leaves each candidate waiting with a plain message, and the resume sends it once the desk answers', async () => {
    const port = await freePort();
    const st = S.sheetStore({});
    const s = S.keepPerson(st, { name: 'Orla', story: 'hale.png' });
    S.editSheet(s, { look: 'a woman in her thirties with red hair', sex: 'female' });
    await S.createLook(s, { address: `127.0.0.1:${port}`, count: 2, start: 10 });
    assert.ok(s.candidates.every(c => c.state === 'waiting' && /did not answer/.test(c.error)), s.candidates[0].error);
    const desk = await fakeDesk();
    try {
        const D = await import('../src/image/desk-client.js');
        await S.resumeSheet(s, { address: desk.address, draw: (a, b, o) => D.drawOnDesk(a, b, { ...o, pollMs: 5 }), follow: (a, id, o) => D.followOnDesk(a, id, { ...o, pollMs: 5 }) });
        assert.equal(desk.bodies.length, 2, 'each waiting candidate goes once');
        assert.deepEqual(desk.bodies.map(b => b.seed), [10, 111]);
        assert.ok(s.candidates.every(c => c.state === 'done'));
    } finally { desk.server.close(); }
    const none = S.keepPerson(st, { name: 'Tam', story: 'hale.png' });
    assert.throws(() => S.portraitJob(none, { seed: 1, batch: 'b' }), /no look line yet/);
});

// Fix 13 of the 1 December audit: the look line is the new character workflow's description, and that workflow's note asks
// for age, hair, eyes and anything always worn, leaving out clothes, build and skin; her ruling of 29 November dropped build
// words where photos or a LoRA carry the body, and C and Persona A get her own body words in code (1 December).
test('capture asks for a look line the new character workflow can take: age, hair, eyes, height and face, with no build', () => {
    const traits = C.LOOK_RULE.match(/each trait stated once: (.*?), and nothing more\./)?.[1];
    assert.ok(traits, 'the rule lists the traits it asks for');
    assert.doesNotMatch(traits, /\bbuild\b|\bskin\b|\bclothes\b|\bbody\b/);
    for (const t of ['apparent age', 'hair', 'eye colour', 'a height word', 'face shape', 'anything they always wear']) assert.ok(traits.includes(t), t);
    assert.match(C.LOOK_RULE, /A height the story states in numbers goes in the line as written\./, 'heightFromText still has a height to read');
    const note = JSON.parse(readFileSync('C:/image-bench/tools/workflows/notes.json', 'utf8'))['New character from a description (Z-Image Base portrait, then Krea 2 sheet views)'];
    if (note) assert.match(note, /Leave out clothes, build and skin/, 'the workflow note the rule follows');
});
