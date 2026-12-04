// IG11: point of view, third person or the persona's own eyes. Run with: node --test tests/t_image_pov.js
// The story's reading on made-up replies, the per-chat setting, first person in the prompt builder and the desk job, and
// third person byte-for-byte the request it was before IG11 (tests/fixtures/image-requests-third.pinned.json). Invented
// people and chats only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ImagePromptError, VIEWER_PARTS, buildImagePrompt, viewerParts } from '../src/image/prompt-builder.js';
import { deskJob } from '../src/image/desk-client.js';
import { POV_KEY, chatPovSetting, choosePov, narration, readPov, setChatPov } from '../src/image/pov.js';
import { sheetPeople, newSheet, editSheet } from '../src/image/sheets.js';
import { fixtureProfiles, FIXTURES, MIRA, OREN, ALL, at, profiles as BASE } from './image_fixtures.js';
import { thirdHashes } from './fixtures/pin_pov_baseline.mjs';

// ---------- made-up chats ----------

const WREN = { name: 'Wren Ashby', aliases: ['Wren'] };
const ai = mes => ({ mes, is_user: false });
const me = mes => ({ mes, is_user: true });

test('a story told to the persona in the second person reads as first person', () => {
    const r = readPov([
        ai('You step off the night bus into the rain, and the driver nods to you as the doors fold shut.'),
        ai('Your boots splash through the gutter. The lights of the diner are warm, and you push the door open.'),
    ], WREN);
    assert.equal(r.pov, 'first');
    assert.equal(r.counts.name, 0);
    assert.equal(r.counts.you, 4, JSON.stringify(r.counts));
    assert.match(r.reason, /seen through her eyes/);
});

test('her own messages in the first person read as first person; a character speaking as "I" counts for nothing', () => {
    const mine = readPov([me('I sit at the counter and wrap my hands around the mug.'), ai('The cook slides a plate across the counter.'), me('I thank him and keep my eyes on the door.')], WREN);
    assert.equal(mine.pov, 'first');
    assert.equal(mine.counts.i, 4);
    const theirs = readPov([ai('I watch Wren cross the room. I have known her for years, and my hands still shake.'), ai('Wren sits down beside me.')], WREN);
    assert.equal(theirs.pov, 'third', theirs.reason);
    assert.equal(theirs.counts.i, 0);
    assert.equal(theirs.counts.name, 2);
});

test('a story told about the persona in the third person reads as third person', () => {
    const r = readPov([
        ai('Wren Ashby pulls her coat tighter and steps off the bus. The rain has not let up.'),
        ai('Wren pushes the diner door open. The cook glances up from the grill.'),
    ], WREN);
    assert.equal(r.pov, 'third');
    assert.equal(r.counts.name, 2, 'the full name counts once, not again as Wren');
    assert.match(r.reason, /named 2 times/);
});

test('words inside quoted speech do not count', () => {
    assert.equal(narration('He says, "you should go," and turns. “Your coat is wet,” she adds. «You again.»'), 'He says,   and turns.   she adds.  ');
    const r = readPov([
        ai('Wren waits by the window. "You came back," the cook says. "Did you bring your keys? You always forget them."'),
        me('"I did," Wren says, and holds them up. "I never forget my keys."'),
    ], WREN);
    assert.equal(r.counts.you, 0);
    assert.equal(r.counts.i, 0);
    assert.equal(r.pov, 'third', r.reason);
});

test('with no messages, or a story that only lightly uses "you", the answer is third person', () => {
    assert.equal(readPov([], WREN).pov, 'third');
    assert.match(readPov([], WREN).reason, /no messages/);
    const light = readPov([ai('Wren sets the cup down. Wren looks at the cook. You can hear the rain.')], WREN);
    assert.equal(light.pov, 'third', light.reason);
    const sys = readPov([{ mes: 'You you you you', is_system: true }], WREN);
    assert.equal(sys.pov, 'third', 'system messages are not the story');
});

test('only the newest messages are read', () => {
    const old = Array.from({ length: 10 }, () => ai('You walk on. You look back. You keep going.'));
    const recent = Array.from({ length: 6 }, () => ai('Wren walks on.'));
    assert.equal(readPov([...old, ...recent], WREN).pov, 'third');
});

// ---------- the per-chat setting ----------

function chat() {
    const saves = [];
    return { chatMetadata: {}, saves, saveMetadata: async () => { saves.push(1); } };
}

test('the point-of-view setting is saved with each chat, auto until she sets it', async () => {
    const a = chat(), b = chat();
    assert.equal(chatPovSetting(a.chatMetadata), 'auto');
    assert.equal(await setChatPov(a, 'first'), 'first');
    assert.deepEqual(a.chatMetadata[POV_KEY], { pov: 'first' });
    assert.equal(a.saves.length, 1, 'saved with the chat');
    assert.equal(chatPovSetting(b.chatMetadata), 'auto', 'another chat keeps its own');
    await setChatPov(b, 'third');
    assert.equal(chatPovSetting(a.chatMetadata), 'first');
    assert.equal(chatPovSetting(b.chatMetadata), 'third');
    await setChatPov(a, 'auto');
    assert.equal(chatPovSetting(a.chatMetadata), 'auto');
    await assert.rejects(setChatPov(a, 'second'), /auto, third or first/);
    await assert.rejects(setChatPov({}, 'first'), /Open a chat/);
    assert.equal(chatPovSetting({ [POV_KEY]: { pov: 'sideways' } }), 'auto', 'an unknown saved value reads as auto');
});

test('one picture: her choice for it, then the chat setting, then the story', () => {
    const story = [ai('You open the door. You see the cook. You sit down.')];
    assert.deepEqual(choosePov({ override: 'third', setting: 'first', messages: story, persona: WREN }).pov, 'third');
    assert.equal(choosePov({ override: 'third', setting: 'first', messages: story, persona: WREN }).source, 'picture');
    assert.equal(choosePov({ setting: 'third', messages: story, persona: WREN }).source, 'chat');
    const read = choosePov({ setting: 'auto', messages: story, persona: WREN });
    assert.equal(read.pov, 'first');
    assert.equal(read.source, 'story');
    assert.match(read.reason, /"you" 3 times/);
});

// ---------- first person in the prompt builder ----------

const BODY = 'a wiry build and long arms';
const profiles = fixtureProfiles(BASE);
profiles.practice.herBody = { ...profiles.practice.herBody,
    'invented-mira': { byFamily: Object.fromEntries(['flux3', 'qwen', 'hidream', 'zimage', 'krea2'].map(f => [f, { form: 'clause', text: BODY }])) } };
const VIEWER = at(MIRA, { persona: true, lora: 'invented-mira', doing: 'sitting at the table' });
const PERSONA_WORDS = ['ohwxw', 'Mira', 'black hair', 'dark brown eyes', 'oval face', 'dark green wool coat', BODY];
const NOT_ALLOWED = ['breasts', 'waist', 'backside', 'legs', 'feet', 'thighs', 'chest', 'arms', 'face', 'body'];
const SCENE = { place: 'a diner booth by the window', time: 'night', indoors: true };

function firstFor(model, job, shot) {
    return buildImagePrompt({ profiles, model, job, scene: SCENE, people: [VIEWER, at(OREN, { doing: 'leaning across the table' })], shot, pov: 'first' });
}

test('with first person, the persona\'s LoRA, photos and body words never reach the request', () => {
    let built = 0;
    for (const [model, p] of Object.entries(profiles.models)) {
        for (const job of ['group', 'interaction']) {
            if (!p.jobs.includes(job)) continue;
            let r;
            try {
                r = firstFor(model, job, { framing: 'pov', action: 'her hands around a mug, his hand on her knee' });
            } catch (error) {
                assert.ok(error instanceof ImagePromptError, `${model} ${job}: ${error.message}`);
                assert.match(error.message, /has no template for the/, `${model} ${job}`);
                continue;
            }
            built += 1;
            const where = `${model} ${job}`;
            const json = JSON.stringify(deskJob(r, { seed: 3 }).request).replace(/"names":\[[^\]]*\]/, '');
            for (const w of PERSONA_WORDS) assert.ok(!json.includes(w), `${where}: ${w}`);
            assert.ok(!r.refs.some(f => /mira/.test(f)), `${where}: no photo of the viewer`);
            assert.ok(!r.loras.some(l => l.id === 'invented-mira'), `${where}: no LoRA of the viewer`);
            assert.ok(!r.loraScene.people.some(p => p.character === 'invented-mira'), `${where}: LoRA routing never sees her`);
            assert.equal(r.pov, 'first');
            assert.equal(r.view.eyes.who, 'persona');
            assert.equal(r.view.eyes.sex, 'female');
            assert.deepEqual(r.view.parts, ['hands', 'knees']);
            assert.match(r.prompt, /The viewer's hands and knees are in view\. The viewer is wearing black trousers, sitting at the table\./, where);
            for (const w of PERSONA_WORDS) assert.ok(!r.prompt.includes(w), `${where}: ${w} in the prompt`);
            const line = viewLine(r);
            for (const w of NOT_ALLOWED) assert.ok(!new RegExp(`\\b${w}\\b`).test(line), `${where}: ${w}`);
            const job_ = deskJob(r, { seed: 3 }).request;
            assert.equal(job_.pov, 'first');
            assert.deepEqual(job_.view, r.view, 'the desk gets the view, whose eyes and the parts that may show');
            assert.ok(r.names.includes('Mira Vance'), 'her name is still kept out of the prompt');
        }
    }
    assert.ok(built >= 4, `built ${built}`);
});

test('only hands, forearms, knees or lap may show, and only when the shot asks for them', () => {
    assert.deepEqual(VIEWER_PARTS, ['hands', 'forearms', 'knees', 'lap']);
    assert.deepEqual(viewerParts({}), []);
    assert.deepEqual(viewerParts({ action: 'her legs crossed, her feet on the rail, her breasts against the table' }), []);
    assert.deepEqual(viewerParts({ action: 'a napkin in her lap', camera: 'looking down past a forearm', viewerParts: ['hand', 'thighs'] }), ['hands', 'forearms', 'lap']);
    const none = firstFor('flux3', 'group', { framing: 'wide' });
    assert.deepEqual(none.view.parts, []);
    assert.match(none.prompt, /Seen from her own eyes, sitting at the table\./);
    assert.ok(!/own (hands|forearms|knees|lap)/.test(none.prompt));
});

// ---------- her own doing, holding and outfit in first person ----------

function viewWith(extra, shot = { framing: 'pov' }) {
    return buildImagePrompt({ profiles, model: 'flux3', job: 'group', scene: SCENE, people: [at(VIEWER, extra), OREN], shot, pov: 'first' });
}
function viewLine(r) {
    assert.ok(r.prompt.includes(r.view.wording), 'the receipt records the words used for the view');
    return r.view.wording + '.';
}

test('a phrase of hers about her hands or knees stays; one naming another part is dropped with a note', () => {
    const r = viewWith({ doing: 'resting her hands on her knees, her legs crossed, tucking her hair behind an ear', holding: '' });
    assert.deepEqual(r.view.doing, ['resting her hands on her knees']);
    assert.match(viewLine(r), /resting her hands on her knees/);
    assert.deepEqual(r.view.parts, ['hands', 'knees'], 'a part her kept phrase names may show');
    for (const [phrase, part] of [['her legs crossed', 'legs'], ['tucking her hair behind an ear', 'hair']]) {
        assert.ok(!r.prompt.includes(phrase), phrase);
        assert.ok(r.notes.includes(`Left out "${phrase}" from the persona's doing: through her own eyes only her hands, forearms, knees or lap may show, and it names her ${part}.`), r.notes.join(' | '));
    }
});

test('each other part, and her nude-only words, are caught in doing and holding', () => {
    for (const phrase of ['arching her back', 'her breasts against the table', 'one hand on her chest', 'swaying her hips', 'her face in the window glass',
        'crossing her ankles', 'a shoulder scar', 'pressing her thighs together', 'shrugging her shoulders']) {
        const r = viewWith({ doing: phrase, holding: '' });
        assert.deepEqual(r.view.doing, [], phrase);
        assert.ok(!viewLine(r).includes(phrase.split(' ').pop()), `${phrase}: ${viewLine(r)}`);
        assert.ok(r.notes.some(n => n.startsWith('Left out "') && n.includes('persona\'s doing')), phrase);
    }
    const h = viewWith({ holding: 'a towel to her chest', doing: '' });
    assert.deepEqual(h.view.holding, []);
    assert.ok(h.notes.some(n => /from the persona's holding/.test(n) && /her chest/.test(n)));
    assert.deepEqual(h.view.parts, [], 'a dropped holding phrase asks for no hands');
});

test('a thing she holds shows in her hands', () => {
    const r = viewWith({ doing: '', holding: 'a chipped mug of tea' });
    assert.deepEqual(r.view.holding, ['a chipped mug of tea']);
    assert.deepEqual(r.view.parts, ['hands']);
    assert.match(viewLine(r), /The viewer's hands are in view\. The viewer is holding a chipped mug of tea\./);
});

test('her clothes go in only where a part that shows wears them, and the rest of her outfit is left out with a note', () => {
    const outfit = 'a dark green wool coat over a cream sweater and black trousers, a silver ring, a low-cut top that shows her breasts';
    const hands = viewWith({ doing: '', holding: 'a mug', outfit });
    assert.deepEqual(hands.view.outfit, ['a silver ring'], 'a ring on her hands');
    for (const item of ['a dark green wool coat', 'a cream sweater', 'black trousers']) {
        assert.ok(!hands.prompt.includes(item), item);
        assert.ok(hands.notes.includes(`Left out "${item}" from the persona's outfit: through her own eyes her clothes show only on her hands, forearms, knees or lap in view, and nothing in view wears it.`), item);
    }
    assert.ok(hands.notes.some(n => n.includes('"a low-cut top that shows her breasts"') && /names her breasts/.test(n)));
    const sleeve = viewWith({ doing: '', holding: '', outfit }, { framing: 'pov', viewerParts: ['forearms'] });
    assert.deepEqual(sleeve.view.outfit, ['a dark green wool coat', 'a cream sweater'], 'a sleeve on a forearm');
    assert.match(viewLine(sleeve), /The viewer's forearms are in view\. The viewer is wearing a dark green wool coat and a cream sweater\./);
    const lap = viewWith({ doing: 'a napkin across her lap', holding: '', outfit });
    assert.deepEqual(lap.view.outfit, ['black trousers'], 'trousers on her lap');
    const none = viewWith({ doing: '', holding: '', outfit }, { framing: 'wide' });
    assert.deepEqual(none.view.outfit, []);
    assert.equal(viewLine(none), 'Seen from her own eyes.');
    const list = viewWith({ doing: '', holding: 'a mug', outfit: [{ item: 'leather gloves' }, { item: 'a silk scarf' }, { item: 'a hidden locket', hidden: true }] });
    assert.deepEqual(list.view.outfit, ['leather gloves']);
    assert.ok(!list.notes.some(n => /locket/.test(n)), 'an item she does not wear now is no part of the picture');
});

test('her story name stays out of her kept phrases', () => {
    const r = viewWith({ doing: 'turning Mira’s ring on her hand', holding: '' });
    assert.ok(!/Mira/.test(r.prompt), r.prompt);
    assert.match(viewLine(r), /turning the ring on her hand/);
});

test('with first person a pair leaves one person to draw, on a job that model has; the persona alone is refused', () => {
    const r = firstFor('flux3', 'interaction', { framing: 'medium', action: 'reaching across the table' });
    assert.equal(r.job, 'one_known', 'the other person has photos');
    assert.equal(r.shot, 'medium', 'her framing is kept');
    assert.ok(r.notes.some(n => /one known person job/.test(n)), r.notes.join(' | '));
    const def = firstFor('flux3', 'group', {});
    assert.equal(def.shot, 'pov', 'with no framing set, a first-person picture is a point of view shot');
    assert.throws(() => buildImagePrompt({ profiles, model: 'flux3', job: 'one_known', people: [VIEWER], scene: SCENE, shot: {}, pov: 'first' }), /nobody else to draw/);
    assert.throws(() => buildImagePrompt({ profiles, model: 'flux3', job: 'group', people: [VIEWER, OREN], shot: {}, pov: 'second' }), /third or first/);
});

test('with first person and no one marked as the persona, everyone is drawn, with a note', () => {
    const r = buildImagePrompt({ profiles, model: 'flux3', job: 'group', people: [MIRA, OREN], scene: SCENE, shot: {}, pov: 'first' });
    assert.equal(r.pov, 'first');
    assert.equal(r.view.eyes, null);
    assert.match(r.prompt, /First-person point of view shot, seen through the viewer's eyes\./);
    assert.doesNotMatch(r.prompt, /Seen from their own eyes/i);
    assert.ok(r.notes.some(n => /No one in the scene is marked as the persona/.test(n)));
});

test('face on body and an edit stay in third person', () => {
    const f = FIXTURES.find(x => x.id === 'F17_face_on_body');
    const r = buildImagePrompt({ profiles, model: 'flux3', job: 'face_on_body', scene: f.scene, people: f.people.map(p => ({ ...p, persona: true })), shot: f.shot, pov: 'first' });
    assert.equal(r.pov, 'third');
    assert.ok(r.notes.some(n => /stays in third person/.test(n)));
});

test('a persona sheet marks its person as the persona', () => {
    const s = newSheet({ kind: 'persona', name: 'Wren Ashby', avatar: 'wren.png' });
    editSheet(s, { look: 'a woman in her thirties, short red hair', sex: 'female' });
    const side = newSheet({ kind: 'side', name: 'Tam Holt', story: 'diner.png' });
    const [p, q] = sheetPeople([s, side]);
    assert.equal(p.persona, true);
    assert.ok(!('persona' in q));
});

// ---------- third person is the request it was ----------

// The desk's two IG6 workflows (one person from photos, the face fix) joined the profile after the pin, so a request on
// their model and job now names its workflow; that one field is set back to what the pin saw, and the rest must match.
const IG6_WORKFLOWS = new Set(['one_person_photos', 'face_fix']);
// B77 added place, time and each person's action to the scene sent with these fixtures.
// Compare the pre-IG11 fields, retaining the nonenumerable names used by deskJob.
// The old pin included the model's bundled provenance in this checksum. Retain that historical
// checksum for the comparison while all request fields, settings and prompt text remain pinned.
const LEGACY_PROFILE_HASH = Object.freeze({
    flux3: '86cda58e', flux3_distilled: '1716b62d', qwenedit: '58610691', hidream: 'a65c3ccc',
    zimage_turbo: 'f451aad5', zimage_base: '5ad6dc47', juggernaut_z: '390c1db4', krea2_turbo: '7c2279ff',
});
function asPinned(request) {
    const copy = Object.create(Object.getPrototypeOf(request), Object.getOwnPropertyDescriptors(request));
    copy.profileHash = LEGACY_PROFILE_HASH[copy.model] ?? copy.profileHash;
    if (IG6_WORKFLOWS.has(copy.workflow?.id)) copy.workflow = null;
    if (copy.loraScene) {
        const { place, time, camera, light, faceVisibility, ...scene } = copy.loraScene;
        // The historical hug fixture placed camera visibility inside the action.
        if (faceVisibility) {
            const previousAction = scene.action + ', both faces visible to the camera';
            copy.prompt = copy.prompt.replace(' ' + faceVisibility, '').replace(scene.action, previousAction);
            copy.summary = copy.summary.replace(scene.action, previousAction);
            scene.action = previousAction;
        }
        // Before the photo-route fix, the scene carried a character ID only when there was a trigger.
        scene.people = scene.people.map(({ doing, holding, expression, gaze, ...person }) => ({ ...person, character: person.loraTrigger ? person.character : null }));
        copy.loraScene = scene;
    }
    return copy;
}

test('with third person, or none set, every fixture is byte-for-byte the request it was before IG11', () => {
    const pinned = JSON.parse(readFileSync(new URL('./fixtures/image-requests-third.pinned.json', import.meta.url), 'utf8'));
    // IG6 added Juggernaut Z and Krea interaction workflows after this historical snapshot.
    const added = Object.keys(ALL).filter(k => !(k in pinned));
    assert.deepEqual(added.filter(k => !/\|interaction\|(juggernaut_z|krea2_turbo)$/.test(k)), [], 'only the newer interaction workflows add fixtures');
    assert.deepEqual(Object.keys(pinned).filter(k => !(k in ALL)), [], 'no pinned fixture is gone');
    for (const f of FIXTURES) {
        for (const job of f.jobs) {
            for (const [model, p] of Object.entries(BASE.models)) {
                const k = `${f.id}|${job}|${model}`;
                if (!pinned[k]) continue;
                const people = job === 'one_known' ? f.people.slice(0, 1) : f.people;
                const third = buildImagePrompt({ profiles: BASE, model, job, scene: f.scene, people, shot: f.shot, edit: f.edit, pov: 'third' });
                assert.deepEqual(third, ALL[k], `${k}: explicit and default third person include the same scene facts`);
                assert.deepEqual(thirdHashes(asPinned(third)), pinned[k], `${k} with pov third`);
                assert.deepEqual(thirdHashes(asPinned(ALL[k])), pinned[k], `${k} with none set`);
                assert.equal(third.pov, 'third');
                assert.equal(ALL[k].pov, 'third');
                assert.ok(!('view' in third), k);
                const sent = deskJob(ALL[k]).request;
                assert.equal(sent.pov, 'third', `${k}: the desk job carries the point of view`);
                assert.ok(!('view' in sent));
                assert.ok(p.jobs.includes(job));
            }
        }
    }
});
