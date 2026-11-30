// IG8: image prompt builder and per-model templates. Run with: node --test tests/t_image_prompts.js
// Twenty fixture scenes with invented people only, each assembled for every model that has the job, pinned in
// tests/fixtures/image-prompts.pinned.json. Rewrite the pins after a deliberate wording change with RI_IG8_PIN=1.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import test from 'node:test';
import {
    ImagePromptError, buildImagePrompt, cleanLook, deriveLight, framing, heightBand, heightPhrase, lookPractice, namesIn, pictureToken,
    plainWords, profileHash, promptWarnings, toAscii, wordsIn,
} from '../src/image/prompt-builder.js';

const SHIPPED = JSON.parse(readFileSync(new URL('../src/image/model-profiles.json', import.meta.url), 'utf8'));
// The shipped file has no LoRAs yet (her characters' LoRAs are not trained); the suite adds one for an invented
// character on the two FLUX models, as an entry will look once a LoRA exists.
const TEST_LORA = { file: 'invented_ohwxw_flux3.safetensors', strength: 0.9, trigger: 'ohwxw', source: 'test fixture, invented person' };
const profiles = structuredClone(SHIPPED);
for (const m of ['flux3', 'flux3_distilled']) profiles.models[m].loras = { 'invented-mira': TEST_LORA };
const PIN = new URL('./fixtures/image-prompts.pinned.json', import.meta.url);

// ---------- invented people ----------
const ref = (who, ...views) => views.map(view => ({ view, file: `invented/${who}_${view}.png` }));
const MIRA = { name: 'Mira Vance', aliases: ['Mira'], noun: 'the woman', sex: 'female', heightCm: 165, refs: ref('mira', 'face', 'three_quarter', 'body'),
    look: 'a woman in her late twenties with an oval face, dark brown eyes, straight black hair to the shoulders, a slim build', outfit: 'a dark green wool coat over a cream sweater and black trousers' };
const OREN = { name: 'Oren Hale', aliases: ['Captain Hale', 'Oren'], noun: 'the man', sex: 'male', heightCm: 188, refs: ref('oren', 'face', 'body'),
    look: 'a man in his early forties with a square jaw, grey-blue eyes, short dark brown hair, a close-trimmed beard, a broad build', outfit: 'a navy canvas work jacket over a grey t-shirt and dark jeans' };
const TOBIAS = { name: 'Tobias Wren', aliases: ['Tobias'], noun: 'the older man', sex: 'male',
    look: 'a thin man in his late sixties, light grey eyes, a bald head, round wire-rimmed glasses', outfit: 'a brown cardigan over a white collared shirt' };
const LYSA = { name: 'Lysa Marrow', aliases: ['Lysa'], noun: 'the woman', sex: 'female', heightCm: 155, refs: ref('lysa', 'face', 'body'),
    look: 'a woman in her mid thirties, green eyes, curly auburn hair pinned up, a sturdy build', outfit: 'a mustard yellow raincoat over a white shirt' };
const DAGNY = { name: 'Dagny Holt', aliases: ['Dagny'], noun: 'the woman', sex: 'female', heightBand: 'tall',
    look: 'a woman around fifty, hazel eyes, silver hair cut in a short bob, a lean build', outfit: 'a long charcoal overcoat and a red scarf' };
const PELL = { name: 'Pell Arden', aliases: ['Pell'], noun: 'the young man', sex: 'male',
    look: 'a tall young man in his early twenties, brown eyes, messy blond hair, a lanky build', outfit: 'a faded denim jacket and a black hoodie' };
const NAMES = [MIRA, OREN, TOBIAS, LYSA, DAGNY, PELL].flatMap(p => [p.name, ...p.aliases]).concat(['Valmora', 'Copper Kettle', 'Harrowgate']);
const at = (p, extra) => ({ ...p, ...extra });

// ---------- twenty scenes, written as capture fills them (place, time, weather, present, outfit, doing, holding) plus the shot ----------
export const FIXTURES = [
    { id: 'F01_persona_window', jobs: ['one_known'], scene: { place: 'a small apartment by a tall window', time: 'morning', weather: 'clear', indoors: true },
        people: [at(MIRA, { doing: 'reading a letter' })], shot: { framing: 'medium', camera: 'seen from eye level' } },
    { id: 'F02_close_night_kitchen', jobs: ['one_known'], scene: { place: 'a kitchen', time: 'late night', indoors: true },
        people: [at(OREN, { holding: 'a mug of coffee', outfit: 'a grey t-shirt' })], shot: { framing: 'close', action: 'looking slightly off camera, calm expression' } },
    { id: 'F03_new_npc_bookshop', jobs: ['new_person'], scene: { place: 'a cramped old bookshop', time: 'afternoon', indoors: true },
        people: [at(TOBIAS, { doing: 'shelving books' })], shot: { framing: 'medium' } },
    { id: 'F04_new_npc_rain_street', jobs: ['new_person'], scene: { place: 'a city street with wet pavement', time: 'dusk', weather: 'light rain' },
        people: [at(DAGNY, { doing: 'walking with an umbrella' })], shot: { framing: 'full_body' } },
    { id: 'F05_two_known_walking', jobs: ['group'], scene: { place: 'a park path lined with trees', time: 'afternoon', weather: 'overcast' },
        people: [MIRA, OREN], shot: { framing: 'wide', action: 'walking side by side' } },
    { id: 'F06_hug', jobs: ['interaction'], scene: { place: 'a train platform', time: 'evening' },
        people: [MIRA, OREN], shot: { framing: 'medium', action: 'in a close warm hug, arms wrapped around each other' } },
    { id: 'F07_kiss', jobs: ['interaction'], scene: { place: 'a rooftop garden', time: 'sunset' },
        people: [LYSA, OREN], shot: { framing: 'close', shape: 'landscape', action: 'kissing gently, faces in profile, one hand on the other\'s cheek' } },
    { id: 'F08_character_with_new_npc', jobs: ['group'], scene: { place: 'a harbour office with a wide desk', time: 'midday', indoors: true },
        people: [at(OREN, { doing: 'signing a ledger' }), at(TOBIAS, { doing: 'pointing at a map' })], shot: { framing: 'medium' } },
    { id: 'F09_handshake_new_npc', jobs: ['interaction'], scene: { place: 'a hotel lobby', time: 'morning', indoors: true },
        people: [MIRA, DAGNY], shot: { framing: 'medium', action: 'shaking hands across a low table' } },
    { id: 'F10_three_at_table', jobs: ['group'], scene: { place: 'a crowded tavern', time: 'night', indoors: true },
        people: [MIRA, OREN, LYSA], shot: { framing: 'wide', shape: 'cinema', action: 'sitting around a round wooden table with cards' } },
    { id: 'F11_outfit_changes', jobs: ['one_known'], scene: { place: 'a hallway with coat hooks', time: 'evening', indoors: true },
        people: [at(MIRA, { outfit: [{ item: 'a dark green wool coat', worn: false }, { item: 'a cream sweater' }, { item: 'black trousers' }, { item: 'a silver locket', hidden: true }], doing: 'hanging up her coat' })],
        shot: { framing: 'full_body' } },
    { id: 'F12_dawn_fog_beach', jobs: ['one_known'], scene: { place: 'an empty beach', time: 'dawn', weather: 'fog' },
        people: [at(LYSA, { doing: 'standing at the water line' })], shot: { framing: 'wide' } },
    { id: 'F13_full_body_cinema', jobs: ['one_known'], scene: { place: 'a gravel road through open fields', time: 'afternoon' },
        people: [at(OREN, { doing: 'leaning on a fence post' })], shot: { framing: 'full_body', shape: 'cinema' } },
    { id: 'F14_pov', jobs: ['one_known'], scene: { place: 'a cafe table by the window', time: 'midday', indoors: true },
        people: [at(MIRA, { doing: 'smiling across the table', holding: 'a cup of tea' })], shot: { framing: 'pov' } },
    { id: 'F15_two_new_npcs', jobs: ['group'], scene: { place: 'a village market', time: 'morning', weather: 'cloudy' },
        people: [at(TOBIAS, { doing: 'weighing apples' }), at(PELL, { doing: 'carrying a crate' })], shot: { framing: 'medium', shape: 'landscape' } },
    { id: 'F16_two_women_dancing', jobs: ['interaction'], scene: { place: 'a softly lit living room', time: 'night', indoors: true },
        people: [MIRA, LYSA], shot: { framing: 'medium', action: 'slow dancing close together, one hand on the other\'s waist' } },
    { id: 'F17_face_on_body', jobs: ['face_on_body'], scene: {},
        people: [at(MIRA, { outfit: 'a plain fitted grey t-shirt and fitted dark trousers' })], shot: { framing: 'full_body', camera: 'standing, facing the camera, arms relaxed at the sides' } },
    { id: 'F18_edit_face', jobs: ['edit'], scene: { place: 'a living room' },
        people: [OREN], shot: {}, edit: { kind: 'face', source: { file: 'scene/f18_source.png', width: 1344, height: 1024 }, targets: [{ person: 0, box: [80, 300, 520, 700] }] } },
    { id: 'F19_edit_outfit', jobs: ['edit'], scene: { place: 'a street' },
        people: [LYSA], shot: {}, edit: { kind: 'change', what: 'the raincoat', to: 'a long red wool coat', source: { file: 'scene/f19_source.png', width: 768, height: 1344 }, targets: [{ person: 0, box: [100, 200, 1000, 800] }] } },
    { id: 'F20_messy_capture_text', jobs: ['group'], scene: { place: 'the Copper Kettle tavern in Valmora', time: 'evening, day 3', weather: 'rain', indoors: true, properNouns: ['Valmora', 'Copper Kettle', 'Harrowgate'] },
        people: [at(MIRA, { doing: 'leaning on the bar, thinking about Harrowgate', holding: 'Oren\u2019s letter' }), at(OREN, { doing: 'laughing at Mira\u2019s joke, \u201ccome here,\u201d he says' })],
        shot: { framing: 'medium', action: 'sitting close at the bar while rain sounds on the roof', camera: 'seen from a low angle' } },
    // Her ruling of 27 November: a LoRA trigger opens the person's block. The FLUX models carry the test LoRA entry; the
    // others send the trigger with a note that they have no LoRA file for her.
    { id: 'F21_lora_trigger', jobs: ['one_known', 'interaction'], scene: { place: 'a Victorian conservatory full of ferns', time: 'afternoon', indoors: true },
        people: [at(MIRA, { lora: 'invented-mira', doing: 'watering a fern' }), at(OREN, { loraTrigger: 'ohwxo' })],
        shot: { framing: 'medium', action: 'standing close together, looking at each other' } },
];

function assemble() {
    const out = {};
    for (const f of FIXTURES) {
        for (const job of f.jobs) {
            for (const [model, p] of Object.entries(profiles.models)) {
                if (!p.jobs.includes(job)) continue;
                const people = job === 'one_known' ? f.people.slice(0, 1) : f.people;
                const r = buildImagePrompt({ profiles, model, job, scene: f.scene, people, shot: f.shot, edit: f.edit });
                out[`${f.id}|${job}|${model}`] = r;
            }
        }
    }
    return out;
}
const ALL = assemble();
const pinnedView = r => ({ prompt: r.prompt, negative: r.negative, refs: r.refs, width: r.width, height: r.height, upsample: r.upsample, boxes: r.boxes, layout: r.layout, loras: r.loras, summary: r.summary, notes: r.notes });

test('every fixture is assembled for every model that has its job, and matches the pinned prompts', () => {
    assert.equal(FIXTURES.length, 21, 'the twenty scenes of scope item 2 plus the LoRA trigger scene');
    const ids = new Set(Object.keys(ALL).map(k => k.split('|')[0]));
    assert.equal(ids.size, 21, 'every fixture produced at least one prompt');
    const now = Object.fromEntries(Object.entries(ALL).map(([k, r]) => [k, pinnedView(r)]));
    if (process.env.RI_IG8_PIN === '1' || !existsSync(PIN)) {
        writeFileSync(PIN, `${JSON.stringify(now, null, 1)}\n`);
        console.log(`wrote ${Object.keys(now).length} pinned prompts to ${PIN.pathname}`);
    }
    const pinned = JSON.parse(readFileSync(PIN, 'utf8'));
    assert.deepEqual(Object.keys(now).sort(), Object.keys(pinned).sort());
    for (const k of Object.keys(now)) assert.deepEqual(now[k], pinned[k], k);
});

test('no story name or proper noun reaches any prompt (her rule), and a built prompt carries no warning', () => {
    for (const [k, r] of Object.entries(ALL)) {
        for (const n of NAMES) assert.ok(!new RegExp(`\\b${n}\\b`, 'i').test(r.prompt), `${k}: ${n}`);
        assert.deepEqual(r.warnings, [], k);
    }
    const messy = ALL['F20_messy_capture_text|group|flux3'].prompt;
    assert.match(messy, /the tavern/);
    // 29 November, her ruling: speech, sounds and thoughts are no longer dropped in code, and quotes stay.
    assert.match(messy, /leaning on the bar, thinking, holding the letter/);
    assert.match(messy, /laughing at the joke, “come here,” he says/);
    assert.match(messy, /while rain sounds on the roof/);
});

test('her exaggeration list is a practice of Qwen-Image-Edit and HiDream only (IG8 item 5); every other model follows its creator', () => {
    const ex = profiles.practice.exaggeration;
    assert.deepEqual(ex.models, ['qwenedit', 'hidream']);
    assert.match(ex.source, /IG8 item 5/);
    for (const word of ['skin', 'pores', 'texture', 'smooth', 'scar', 'weathered', 'tan', 'flushed', 'rosy', 'ruddy', 'pale', 'freckle', 'mole', 'asymmetry', 'tired', 'wrinkle']) {
        assert.ok(ex.words.includes(word), word);
    }
    for (const model of Object.keys(profiles.models)) assert.equal(lookPractice(profiles, model) !== null, ex.models.includes(model), model);
    for (const [k, r] of Object.entries(ALL)) {
        if (!ex.models.includes(r.model)) continue;
        assert.deepEqual(wordsIn(r.prompt.replace(/\s*\[\{.*\}\]\s*$/s, ''), ex.words), [], k);
    }
});

test('on Qwen and HiDream a look line loses its exaggerated clauses with a note, or is refused in strict mode; FLUX keeps it as written', () => {
    const dirty = 'a woman in her thirties with pale skin, light freckles across the nose, a thin scar on her chin, rosy cheeks, sun-weathered hands, tired eyes, wrinkles at the eyes, no makeup, green eyes, dark burgundy hair';
    const practice = lookPractice(profiles, 'qwenedit');
    const { text, dropped } = cleanLook(dirty, { practice });
    assert.equal(text, 'a woman in her thirties, no makeup, green eyes, dark burgundy hair');
    assert.equal(dropped.length, 7);
    assert.throws(() => cleanLook(dirty, { strict: true, who: 'the woman', practice }), err => err instanceof ImagePromptError
        && /look line of the woman uses "skin"/.test(err.message) && /draws exaggerated \(her ratings, IG8 item 5\)/.test(err.message));
    assert.equal(cleanLook('a man with pale blue eyes, short black hair', { practice }).text, 'a man with light blue eyes, short black hair');
    assert.equal(cleanLook(dirty).text, dirty, 'with no practice the look line stays as written');
    const woman = { noun: 'the woman', sex: 'female', look: 'a woman in her forties, a weathered face, ruddy cheeks, brown eyes, grey hair', outfit: 'a tan coat' };
    const h = buildImagePrompt({ profiles, model: 'hidream', job: 'new_person', scene: { place: 'a garden' }, shot: {}, people: [woman] });
    assert.equal(h.notes.length, 2);
    assert.match(h.notes[0], /Dropped "a weathered face" from the look line of the woman: HiDream-O1-Image \(full\) draws weathered exaggerated/);
    assert.doesNotMatch(h.prompt, /weathered|ruddy/);
    const f = buildImagePrompt({ profiles, model: 'flux3', job: 'new_person', scene: { place: 'a garden' }, shot: {}, people: [woman] });
    assert.deepEqual(f.notes, []);
    assert.match(f.prompt, /a weathered face, ruddy cheeks/);
    assert.match(f.prompt, /wearing a tan coat/);
    assert.throws(() => buildImagePrompt({ profiles, model: 'hidream', job: 'new_person', scene: {}, shot: {}, options: { strict: true },
        people: [{ noun: 'the woman', look: 'a woman with freckles' }] }), /"freckles"/);
    assert.equal(buildImagePrompt({ profiles, model: 'flux3', job: 'new_person', scene: {}, shot: {}, options: { strict: true },
        people: [{ noun: 'the woman', look: 'a woman with freckles' }] }).prompt.includes('freckles'), true, 'strict mode refuses only on a model with the practice');
});

test('a finished prompt is never refused for its words: names and exaggerated words come back as warnings', () => {
    assert.deepEqual(promptWarnings('A photograph, no blur, not posed, without a hat.'), []);
    assert.deepEqual(promptWarnings('Zoë by the window.', ['Zoë']), ['The prompt names "Zoë", a story name; image prompts leave story names out.']);
    assert.equal(promptWarnings('Zoe by the window.', ['Zoë']).length, 1, 'a name matches with its accents folded');
    const practice = lookPractice(profiles, 'qwenedit');
    assert.match(promptWarnings('A woman with smooth skin.', [], practice)[0], /"skin", "smooth", which her ratings found this model draws exaggerated/);
    assert.deepEqual(promptWarnings('A woman with smooth skin.', [], null), []);
    // Plain ASCII is no longer forced: the models' text encoders take Unicode, and the FLUX rows stay valid JSON either way.
    const r = buildImagePrompt({ profiles, model: 'flux3', job: 'new_person', scene: { place: 'a café — by the window' }, shot: {}, people: [{ noun: 'the woman', look: 'a woman' }] });
    assert.match(r.prompt, /a café — by the window/);
    assert.equal(namesIn('Mira’s coat', ['Mira'])[0], 'Mira');
    assert.equal(plainWords('Mira’s coat by the door', ['Mira']), 'the coat by the door');
});

test('settings, negative and size come from the profile; a negative is sent only where CFG uses it', () => {
    for (const [k, r] of Object.entries(ALL)) {
        const p = profiles.models[r.model];
        const want = { ...p.settings, ...(r.refs.length && p.withReferences ? p.withReferences : {}) };
        assert.deepEqual(r.settings, want, k);
        if (p.settings.cfg > 1) assert.equal(r.negative, p.negative, k);
        else assert.equal(r.negative, null, `${k}: CFG ${p.settings.cfg} sends no negative`);
        assert.equal(r.profileHash, profileHash(p));
        if (r.job !== 'edit') {
            const f = framing(p, r.shot, r.shape);
            assert.deepEqual([r.width, r.height], [f.width, f.height], k);
        }
    }
    assert.equal(ALL['F01_persona_window|one_known|hidream'].settings.shift, 1.0, 'HiDream shift 1 with references');
    assert.equal(ALL['F03_new_npc_bookshop|new_person|hidream'].settings.shift, 3.0, 'HiDream default shift without');
    assert.deepEqual([ALL['F18_edit_face|edit|flux3'].width, ALL['F18_edit_face|edit|flux3'].height], [1344, 1024], 'an edit keeps the source size');
});

test('every model and job has a profile with sources, and each chosen model has that job', () => {
    for (const [model, p] of Object.entries(profiles.models)) {
        for (const key of ['label', 'family', 'settings', 'settingsSource', 'negativeSource', 'references', 'sizes', 'fullBodySizes', 'sizeSource', 'shotWords', 'jobs']) assert.ok(key in p, `${model}.${key}`);
        for (const key of ['steps', 'cfg', 'sampler', 'scheduler']) assert.ok(key in p.settings, `${model}.settings.${key}`);
        for (const shape of profiles.shapes) for (const t of [p.sizes, p.fullBodySizes]) assert.ok(t[shape][0] % 16 === 0 && t[shape][1] % 16 === 0, `${model} ${shape}`);
        for (const shot of profiles.shots) assert.ok(p.shotWords[shot], `${model} ${shot}`);
        for (const job of p.jobs) assert.ok(profiles.jobs.includes(job));
    }
    for (const [job, c] of Object.entries(profiles.choice)) assert.ok(profiles.models[c.model].jobs.includes(job) && c.source, job);
    assert.deepEqual(Object.keys(profiles.models).sort(), ['flux3', 'flux3_distilled', 'hidream', 'juggernaut_z', 'krea2_turbo', 'qwenedit', 'zimage_base', 'zimage_turbo']);
    // Z-Image Base and Juggernaut Z carry the workflows' settings and her characters' LoRAs (O1, 29 November), and Krea 2 Turbo the
    // new character's sheet views (her ruling of 30 November); no extension job uses them yet.
    assert.deepEqual([profiles.models.zimage_base.jobs, profiles.models.juggernaut_z.jobs, profiles.models.krea2_turbo.jobs], [[], [], []]);
});

test('every model and LoRA has its creator practice, each line with a source and whether it was read (IG8 item 10)', () => {
    const P = profiles.practice;
    for (const id of [...Object.keys(profiles.models), 'moss_image', 'krea2_raw', 'krea2_turbo']) {
        const m = P.models[id];
        assert.ok(m && m.label && m.lines.length && typeof m.templates === 'string' && Array.isArray(m.workflows) && Array.isArray(m.disagrees), id);
    }
    for (const id of ['snofs_krea_v1_6', 'snofs_photo_slider', 'krea2_turbo_lora']) assert.ok(P.loras[id]?.lines.length, id);
    for (const entry of [...Object.values(P.models), ...Object.values(P.loras)]) {
        for (const line of entry.lines) {
            assert.ok(line.topic && line.says && line.source, `${entry.label}: ${line.topic}`);
            assert.equal(typeof line.verified, 'boolean', `${entry.label}: ${line.topic}`);
            assert.ok(/^[\x20-\x7e]*$/.test(JSON.stringify(line)), `${entry.label}: ASCII`);
        }
    }
    // Practice sits outside each model block, so a model's profileHash names its settings only.
    for (const m of Object.values(profiles.models)) assert.ok(!('practice' in m));
});

test('reference slot tokens match the references sent, in each model\'s own form', () => {
    const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
    for (const [k, r] of Object.entries(ALL)) {
        const fam = profiles.models[r.model].family;
        const text = r.prompt.replace(/\s*\[\{.*\}\]\s*$/s, '');
        const tokens = [...text.matchAll(/<ref_image_(\d+)>/g)].map(m => Number(m[1]));
        const pictures = [...text.matchAll(/\bPicture (\d+)\b/g)].map(m => Number(m[1]));
        const ordinals = ORD.map((w, i) => new RegExp(`\\b${w}\\b`).test(text) ? i + 1 : 0).filter(Boolean);
        if (fam === 'flux3') {
            if (r.upsample === 'i2i_bbox') {
                assert.deepEqual([...new Set(tokens)].sort((a, b) => a - b), r.refs.map((_, i) => i), `${k}: every ref cited`);
                const ids = r.boxes.rows.map(x => x.id);
                for (const id of ids) assert.equal(text.split(`<${id}>`).length - 1, 1, `${k}: ${id} cited once`);
                for (const row of r.boxes.rows) if (row.from) assert.ok(Number(row.from.split('_').pop()) < r.refs.length, k);
            } else {
                assert.deepEqual(tokens, [], k);
                assert.deepEqual(ordinals, r.refs.map((_, i) => i + 1), `${k}: ordinals`);
            }
            assert.deepEqual(pictures, [], k);
        } else if (fam === 'qwen') {
            assert.deepEqual([...new Set(pictures)].sort((a, b) => a - b), r.refs.map((_, i) => i + 1), `${k}: every picture cited`);
            assert.ok(r.refs.length <= 3, k);
            assert.deepEqual(tokens, [], k);
        } else {
            assert.deepEqual([tokens, pictures], [[], []], `${k}: no labels`);
            if (fam === 'zimage') assert.deepEqual(r.refs, [], k);
        }
    }
    const hd = ALL['F06_hug|interaction|hidream'];
    assert.equal(hd.layout.form, 'hidream_xxyy');
    assert.equal(hd.layout.boxes.length, hd.refs.length);
});

// The request check the acceptance criterion names: a name, a wrong slot token or an unused negative fails it.
function problems(r) {
    const out = [];
    const p = profiles.models[r.model];
    for (const n of NAMES) if (new RegExp(`\\b${n}\\b`, 'i').test(r.prompt)) out.push(`name ${n}`);
    const text = r.prompt.replace(/\s*\[\{.*\}\]\s*$/s, '');
    const cited = new Set([...text.matchAll(/<ref_image_(\d+)>/g)].map(m => Number(m[1]))
        .concat([...text.matchAll(/\bPicture (\d+)\b/g)].map(m => Number(m[1]) - 1)));
    for (const i of cited) if (i >= r.refs.length) out.push(`slot ${i} has no reference`);
    if (p.family === 'qwen' || r.upsample === 'i2i_bbox') for (let i = 0; i < r.refs.length; i += 1) if (!cited.has(i)) out.push(`reference ${i} never cited`);
    if (['hidream', 'zimage'].includes(p.family) && cited.size) out.push('labels in a label-free model');
    if (p.settings.cfg <= 1 && r.negative !== null) out.push('negative sent where CFG does not use it');
    if (p.settings.cfg > 1 && r.negative !== p.negative) out.push('negative differs from the profile');
    return out;
}

test('the request check passes every fixture and fails a name, a wrong slot token or an unused negative', () => {
    for (const [k, r] of Object.entries(ALL)) assert.deepEqual(problems(r), [], k);
    const base = ALL['F06_hug|interaction|flux3'];
    assert.deepEqual(problems({ ...base, prompt: base.prompt.replace('On the left is the woman', 'On the left is Mira') }), ['name Mira']);
    assert.deepEqual(problems({ ...base, prompt: base.prompt.replace('<ref_image_3>', '<ref_image_7>') }), ['slot 7 has no reference', 'reference 3 never cited']);
    const q = ALL['F05_two_known_walking|group|qwenedit'];
    assert.deepEqual(problems({ ...q, prompt: q.prompt.replace('the man from Picture 2', 'the man from Picture 3') }), ['slot 2 has no reference']);
    const d = ALL['F06_hug|interaction|flux3_distilled'];
    assert.deepEqual(problems({ ...d, negative: 'blurry, extra fingers' }), ['negative sent where CFG does not use it']);
});

test('a LoRA trigger opens that person\'s block and is the one name-like token; the LoRA file comes from the profile', () => {
    assert.ok(Object.values(SHIPPED.models).every(m => m.loras && typeof m.loras === 'object'), 'the shipped file has a loras entry per model');
    for (const [model, m] of Object.entries(SHIPPED.models)) {
        for (const [id, l] of Object.entries(m.loras)) {
            assert.match(id, /^character-[a-c]$/, `${model}: only her characters A, B and C have LoRAs (29 November)`);
            assert.ok(l.file && l.strength > 0 && /^[a-z][a-z0-9_]+$/.test(l.trigger) && l.source, `${model} ${id}`);
        }
    }
    assert.ok(!Object.keys(SHIPPED.models.flux3.loras).length && !Object.keys(SHIPPED.models.flux3_distilled.loras).length, 'no FLUX LoRA is trained yet');
    const solo = ALL['F21_lora_trigger|one_known|flux3'];
    assert.match(solo.prompt, /the person shown in the first, second and third images: ohwxw, a woman in her late twenties/);
    assert.deepEqual(solo.loras, [{ person: 'the woman', trigger: 'ohwxw', file: TEST_LORA.file, strength: 0.9, id: 'invented-mira' }]);
    assert.deepEqual(solo.notes, []);
    const pair = ALL['F21_lora_trigger|interaction|flux3'];
    assert.match(pair.prompt, /<person_1>, from <ref_image_1>, with the face from <ref_image_0>: ohwxw, a woman/);
    assert.match(pair.prompt, /<person_2>, from <ref_image_3>, with the face from <ref_image_2>: ohwxo, a man/);
    assert.ok(pair.boxes.rows[0].desc.startsWith('ohwxw, ') && pair.boxes.rows[1].desc.startsWith('ohwxo, '));
    assert.equal(pair.loras.length, 2);
    assert.equal(pair.loras[1].file, null, 'a trigger from the person record with no profile entry sends no file');
    assert.match(pair.notes.join(' '), /FLUX 3 Image Klein base has no LoRA entry for the man; the trigger word is sent without a LoRA file/);
    const qwen = ALL['F21_lora_trigger|one_known|qwenedit'];
    assert.match(qwen.prompt, /The woman from Picture 1 to Picture 3, a woman/, 'Qwen has no LoRA entry and no trigger from the record');
    assert.deepEqual(qwen.loras, []);
    for (const r of Object.values(ALL)) {
        const nameLike = r.prompt.replace(/\s*\[\{.*\}\]\s*$/s, '').match(/(?<![.:] |^)\b[A-Z][a-z]+\b|\bohwx\w*\b/g) || [];
        assert.ok(nameLike.every(w => /^ohwx|^(Picture|Victorian)$/.test(w)), `only triggers are name-like: ${nameLike.join(', ')}`);
    }
    assert.throws(() => buildImagePrompt({ profiles, model: 'flux3', job: 'one_known', people: [at(MIRA, { loraTrigger: 'two words' })] }), /one word of letters, digits or underscores/);
    assert.throws(() => buildImagePrompt({ profiles, model: 'flux3', job: 'one_known', people: [at(MIRA, { loraTrigger: 'Mira' })] }), /is a story name/);
});

test('a capitalised ordinary word survives; only listed names and proper nouns go', () => {
    assert.equal(plainWords('a Victorian parlour with a Persian rug', []), 'a Victorian parlour with a Persian rug');
    assert.equal(plainWords('The Copper Kettle tavern by the harbour', ['Copper Kettle']), 'the tavern by the harbour');
    assert.match(ALL['F21_lora_trigger|one_known|flux3'].prompt, /The setting is a Victorian conservatory full of ferns/);
});

test('one block per person, then the scene line, then the background line', () => {
    const r = ALL['F08_character_with_new_npc|group|zimage_turbo'].prompt;
    const a = r.indexOf('On the left'), b = r.indexOf('On the right'), s = r.indexOf('Half-body shot'), bg = r.indexOf('The setting is');
    assert.ok(a > -1 && a < b && b < s && s < bg, r);
    const f = ALL['F06_hug|interaction|flux3'].prompt;
    assert.ok(f.indexOf('<person_2>') < f.indexOf('Half-body shot') && f.indexOf('Half-body shot') < f.indexOf('The setting is'), f);
});

test('current clothing only: items taken off or hidden are left out', () => {
    const r = ALL['F11_outfit_changes|one_known|flux3'].prompt;
    assert.match(r, /wearing a cream sweater, black trousers/);
    assert.ok(!/coat hooks.*coat,|wool coat|locket/.test(r.replace('a hallway with coat hooks', '')), r);
});

test('height: an absolute band for each person, relative wording with no figures for two or more', () => {
    assert.equal(heightBand(165, 'female'), 'about average');
    assert.equal(heightBand(188, 'male'), 'tall');
    assert.equal(heightBand(150, 'female'), 'short');
    assert.equal(heightBand(196, 'male'), 'very tall');
    assert.equal(heightBand(146, 'female'), 'very short');
    assert.equal(heightPhrase({ handle: 'the woman', cm: 165 }, { handle: 'the man', cm: 170 }), 'the woman and the man are about the same height');
    assert.equal(heightPhrase({ handle: 'the woman', cm: 155 }, { handle: 'the man', cm: 188 }), 'the top of the woman\'s head reaches the man\'s chin');
    const solo = ALL['F12_dawn_fog_beach|one_known|flux3'].prompt;
    assert.match(solo, /short for a woman/);
    const tob = ALL['F03_new_npc_bookshop|new_person|zimage_turbo'].prompt;
    assert.match(tob, /of about average height/, 'an NPC with no recorded height is about average');
    const pell = ALL['F15_two_new_npcs|group|zimage_turbo'].prompt;
    assert.ok(!/tall for a man/.test(pell), 'a look line that already states height is not given a second band');
    const kiss = ALL['F07_kiss|interaction|flux3'];
    assert.match(kiss.prompt, /The top of the woman's head reaches the man's chin/);
    const rows = kiss.boxes.rows;
    assert.ok(rows[0].tgt_bbox[0] > rows[1].tgt_bbox[0], 'the shorter person\'s box starts lower');
    for (const r of Object.values(ALL)) {
        const words = r.prompt.replace(/\s*\[\{.*\}\]\s*$/s, '').replace(/<[a-z_]+\d*>/g, '').replace(/\bPicture \d+\b/g, '');
        assert.ok(!/\d/.test(words), `no figures: ${r.prompt}`);
    }
});

test('actions name what the model would otherwise skip', () => {
    assert.match(ALL['F07_kiss|interaction|qwenedit'].prompt, /kissing gently[^.]*eyes closed/);
    assert.match(ALL['F06_hug|interaction|zimage_turbo'].prompt, /both faces visible to the camera/);
});

test('framing: a fixed shot and shape vocabulary mapped to each model\'s wording and size', () => {
    for (const [model, p] of Object.entries(profiles.models)) {
        for (const shot of profiles.shots) {
            for (const shape of profiles.shapes) {
                const f = framing(p, shot, shape);
                const table = shot === 'full_body' ? p.fullBodySizes : p.sizes;
                assert.deepEqual([f.width, f.height], table[shape], `${model} ${shot} ${shape}`);
                assert.equal(f.words, p.shotWords[shot]);
            }
            assert.equal(framing(p, shot).shape, profiles.shotShape[shot]);
        }
    }
    assert.deepEqual([framing(profiles.models.hidream, 'medium', 'portrait').width, framing(profiles.models.hidream, 'medium', 'portrait').height], [1440, 2560]);
    assert.deepEqual([framing(profiles.models.flux3, 'full_body', 'portrait').width, framing(profiles.models.flux3, 'full_body', 'portrait').height], [1152, 2048]);
    assert.throws(() => framing(profiles.models.flux3, 'extreme_close'), /Unknown shot/);
    assert.throws(() => framing(profiles.models.flux3, 'close', 'banner'), /Unknown shape/);
});

test('jobs a model does not have, and requests it cannot take, are refused with a clear message', () => {
    assert.throws(() => buildImagePrompt({ profiles, model: 'zimage_turbo', job: 'one_known', people: [MIRA] }), /Z-Image Turbo has no template for the one known person job/);
    assert.throws(() => buildImagePrompt({ profiles, model: 'flux3', job: 'one_known', people: [TOBIAS] }), /reference pictures/);
    assert.throws(() => buildImagePrompt({ profiles, model: 'flux3', job: 'face_on_body', people: [at(MIRA, { refs: ref('mira', 'face') })] }), /one face picture and one body picture/);
    assert.throws(() => buildImagePrompt({ profiles, model: 'flux3', job: 'interaction', people: [MIRA] }), /two or more people/);
    const four = buildImagePrompt({ profiles, model: 'qwenedit', job: 'group', scene: {}, shot: {}, people: [MIRA, OREN, LYSA, at(DAGNY, { refs: ref('dagny', 'face') })] });
    assert.equal(four.refs.length, 3);
    assert.match(four.notes.join(' '), /takes three pictures; the silver-haired woman is drawn from the look line only/);
});

test('distinct handles when two people share a noun, drawn from the look line', () => {
    const r = ALL['F16_two_women_dancing|interaction|flux3'].prompt;
    assert.match(r, /the black-haired woman/);
    assert.match(r, /the auburn-haired woman/);
});

test('light is derived from capture\'s time and weather when the scene has no light field', () => {
    assert.equal(deriveLight('dawn', 'fog'), 'soft early morning light, soft diffuse light in fog');
    assert.equal(deriveLight('late night', '', true), 'lamplight');
    assert.equal(deriveLight('evening', 'rain'), 'low golden evening light, overcast light, rain falling');
    assert.match(ALL['F04_new_npc_rain_street|new_person|flux3'].prompt, /The setting is a city street with wet pavement, at dusk, low golden evening light, overcast light, rain falling\./);
});

test('plain words: names and listed proper nouns go; speech, sounds, quotes and accents stay as written', () => {
    assert.equal(plainWords('the Copper Kettle tavern in Valmora', ['Valmora', 'Copper Kettle']), 'the tavern');
    assert.equal(plainWords('the Copper Kettle tavern in Valmora', ['Valmora']), 'the Copper Kettle tavern', 'an unlisted proper noun stays');
    assert.equal(plainWords("laughing at Mira's joke while rain sounds on the roof", ['Mira']), 'laughing at the joke while rain sounds on the roof');
    assert.equal(plainWords('pouring tea, "sit down," she says, the kettle hisses', []), 'pouring tea, "sit down," she says, the kettle hisses');
    assert.equal(plainWords('Ren\u00e9e\u2019s caf\u00e9', ['Ren\u00e9e']), 'the caf\u00e9');
    // toAscii stays for variation names and the picture token only.
    assert.equal(toAscii('Ren\u00e9e\u2019s caf\u00e9 \u2014 open'), "Renee's cafe, open");
});

test('picture token: a shown picture becomes a short text token carrying its prompt summary', () => {
    const r = ALL['F06_hug|interaction|flux3'];
    assert.equal(r.summary, 'medium shot of the woman and the man, in a close warm hug, arms wrapped around each other, both faces visible to the camera, a train platform, evening');
    assert.equal(pictureToken({ id: 7, summary: r.summary }), `[Picture 7: ${r.summary}]`);
    const fromPrompt = pictureToken({ id: 'p3', prompt: ALL['F07_kiss|interaction|qwenedit'].prompt });
    assert.ok(fromPrompt.startsWith('[Picture p3: Photograph of exactly two people.'), fromPrompt);
    assert.ok(!/Picture 1:/.test(fromPrompt));
    const long = pictureToken({ summary: 'word '.repeat(80) });
    assert.ok(long.length <= 175 && long.endsWith('...]'), long);
    assert.equal(pictureToken({}), '[Picture: a picture]');
    for (const x of Object.values(ALL)) assert.ok(x.summary.length <= 160);
});
