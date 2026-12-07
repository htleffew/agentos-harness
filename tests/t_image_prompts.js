// IG8: image prompt builder and per-model templates. Run with: node --test tests/t_image_prompts.js
// Twenty fixture scenes with invented people only, each assembled for every model that has the job, pinned in
// tests/fixtures/image-prompts.pinned.json. Rewrite the pins after a deliberate wording change with RI_IG8_PIN=1.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import test from 'node:test';
import {
    ImagePromptError, buildImagePrompt, cleanLook, deriveLight, framing, heightBand, heightPhrase, lookPractice, namesIn, pictureToken,
    plainWords, profileHash, promptWarnings, reviseImagePrompt, toAscii, wordsIn,
} from '../src/image/prompt-builder.js';
import { bodyWords as P_bodyWords } from '../src/image/prompt-builder.js';
import { profileFor } from '../src/image/template-resolve.js';
import { profileMismatches } from '../src/image/desk-client.js';

import { ALL, DAGNY, FIXTURES, LYSA, MIRA, NAMES, OREN, PIN, SHIPPED, TEST_LORA, TOBIAS, at, pinnedView, profiles, ref } from './image_fixtures.js';

test('a tracked gaze action appears once for its actor, while the held object and other actor survive', () => {
    const gaze = 'looking up at the lighthouse lamp';
    const woman = { ...MIRA, doing: gaze, gaze, holding: 'a chart' };
    const man = { ...OREN, doing: 'steering the ferry', gaze };
    const built = buildImagePrompt({ profiles: SHIPPED, model: 'krea2_turbo', job: 'interaction', people: [woman, man], shot: { framing: 'medium' } });
    assert.equal(built.prompt.split('The woman is ' + gaze).length - 1, 1);
    assert.doesNotMatch(built.prompt, /The woman on the left is looking up at the lighthouse lamp/);
    assert.match(built.prompt, /The woman on the left is holding a chart/);
    assert.equal(built.loraScene.people[0].holding, 'a chart');
    assert.match(built.prompt, /The man on the right is steering the ferry/);
    assert.match(built.prompt, /The man is looking up at the lighthouse lamp/);
    const manual = 'The woman looks at the lamp. The woman looks at the lamp.';
    assert.equal(reviseImagePrompt(built, manual).prompt, manual);
});

test('a joint hug keeps asymmetric actions, props and explicit hand placement', () => {
    const people = [{ ...MIRA, doing: 'hugging the man from behind', holding: 'a chart' }, { ...OREN, doing: 'holding her left elbow' }];
    const args = { profiles: SHIPPED, model: 'krea2_turbo', job: 'interaction', people, shot: { framing: 'medium', action: 'hugging each other' } };
    const built = buildImagePrompt(args);
    for (const words of ['hugging each other', 'hugging the man from behind', 'holding a chart', 'holding her left elbow']) assert.ok(built.prompt.includes(words), words);
    assert.deepEqual(built.loraScene.people.map(p => p.doing), people.map(p => p.doing));
    const individual = buildImagePrompt({ ...args, people: [{ ...MIRA, doing: 'hugging the man' }, OREN], shot: { ...args.shot, showJointAction: false } });
    assert.match(individual.prompt, /hugging the man/);
});

test('the visible cast, light, gaze and camera survive the scene sent to comparison workflows', () => {
    const woman = { ...MIRA, lora: 'character-c', outfit: 'a fitted green dress', expression: 'smiling', gaze: 'looking at the man' };
    const man = { ...OREN, lora: 'character-b', expression: 'eyes open', gaze: 'looking toward her' };
    const scene = { place: 'a café', light: 'amber lamplight' };
    const args = { profiles: SHIPPED, job: 'interaction', people: [woman, man], scene, shot: { framing: 'medium', action: 'kissing each other', camera: 'shot from the side' } };
    for (const model of ['krea2_turbo', 'flux3', 'qwenedit', 'hidream', 'zimage_turbo_bf16']) {
        const built = buildImagePrompt({ ...args, model });
        assert.equal(built.loraScene.camera, 'shot from the side', model);
        assert.equal(built.loraScene.light, 'amber lamplight', model);
        assert.deepEqual(built.loraScene.people.map(p => [p.expression, p.gaze]), [['smiling', 'looking at the man'], ['eyes open', 'looking toward the woman']], model);
        assert.match(built.prompt, /The woman is looking at the man\b/);
        assert.match(built.prompt, /The man is looking toward the woman\b/);
        assert.match(built.prompt, /amber lamplight/i);
        assert.doesNotMatch(built.prompt, /eyes closed/i, model);
        assert.match(built.prompt, /soft hourglass figure with large breasts/i, model);
        const behind = buildImagePrompt({ ...args, model, shot: { framing: 'full_body', action: 'hugging', camera: 'from behind' } });
        assert.doesNotMatch(behind.prompt, /both faces (?:are )?visible|large breasts|smiling|eyes open|looking at the man/i, model);
        assert.ok(behind.loraScene.people.every(person => !person.gaze && !person.expression));
        const glance = buildImagePrompt({ ...args, model, people: [{ ...woman, gaze: 'looking back over her shoulder' }, man], shot: { framing: 'medium', camera: 'from behind' } });
        assert.match(glance.prompt, /looking back over her shoulder/i, model);
        const close = buildImagePrompt({ ...args, model, shot: { framing: 'close', action: 'talking' } });
        assert.doesNotMatch(close.prompt, /hourglass figure|large breasts/i, model);
        const covered = buildImagePrompt({ ...args, model, people: [{ ...woman, outfit: 'an oversized winter parka' }, man] });
        assert.doesNotMatch(covered.prompt, /hourglass figure|large breasts/i, model);
    }
    const night = buildImagePrompt({ profiles: SHIPPED, model: 'zimage_base', job: 'one_known', people: [{ ...man, gaze: 'toward the lamp' }], scene, shot: { framing: 'medium' } });
    assert.doesNotMatch(night.prompt, /natural light/);
    assert.match(night.prompt, /amber lamplight/);
    assert.throws(() => buildImagePrompt({ profiles: SHIPPED, model: 'krea2_turbo', job: 'interaction',
        people: [man, { ...woman, expression: 'eyes closed' }], shot: { framing: 'medium', action: 'hugging' } }), /closed eyes and a gaze direction/);
    const buried = buildImagePrompt({ profiles: SHIPPED, model: 'krea2_turbo', job: 'interaction',
        people: [man, { ...woman, doing: 'burying her face in his shoulder' }], shot: { framing: 'medium', action: 'hugging' } });
    assert.equal(buried.loraScene.faceVisibility, undefined);
    assert.equal(buried.loraScene.people.find(p => p.character === 'character-c').gaze, undefined);
    assert.doesNotMatch(buried.prompt, /Both faces are visible|The woman is looking/);
    const revised = reviseImagePrompt(night, 'The man opens his shirt under a flash of natural light. His skin is wet.');
    assert.equal(revised.prompt, 'The man opens his shirt under a flash of natural light. His skin is wet.');
    const templateText = 'By her chosen natural light. {block}. {scene} {background}';
    const custom = { templates: { 'zimage_base|one_known': { main: templateText } } };
    const chosen = buildImagePrompt({ profiles: SHIPPED, model: 'zimage_base', job: 'one_known', people: [{ ...man, gaze: 'toward the lamp' }], scene, shot: { framing: 'medium' }, custom });
    assert.match(chosen.prompt, /By her chosen natural light/);
});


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
    // Her word ban of 1 December takes the colour off a body part on every model, and says so; clothes keep their colours.
    assert.deepEqual(f.notes, ['Left out of the woman\'s words under her ban on skin and body words: "ruddy".']);
    assert.match(f.prompt, /a weathered face, cheeks, brown eyes/);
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
    for (const [job, c] of Object.entries(profiles.choice)) assert.ok(profileFor(profiles, c.model).jobs.includes(job) && c.source, job);
    assert.deepEqual(Object.keys(profiles.models).sort(), ['flux3', 'flux3_distilled', 'hidream', 'juggernaut_z', 'krea2_turbo', 'qwenedit', 'zimage_base', 'zimage_turbo']);
    // Z-Image Base draws one known person from their own LoRA (her O5 ruling of 28 November, O1 of 29 November); Juggernaut Z
    // carries the adult workflow for two, and Krea 2 Turbo the two-face contact workflow and character sheet views.
    assert.deepEqual([profiles.models.zimage_base.jobs, profiles.models.juggernaut_z.jobs, profiles.models.krea2_turbo.jobs], [['one_known'], ['interaction'], ['interaction']]);
});

// The all-functions audit of 1 December, fix 1: each extension job's model is the one the desk's workflow for it draws with.
test('each job draws on the model of the desk workflow it routes to: one person from a LoRA, two from Regional QKV on bf16 Turbo, touching from FLUX 3 full', () => {
    assert.deepEqual(Object.fromEntries(['one_known', 'group', 'interaction'].map(j => [j, SHIPPED.choice[j].model])),
        { one_known: 'zimage_base', group: 'zimage_turbo_bf16', interaction: 'flux3' });
    const regional = SHIPPED.workflows.list.two_people_regional;
    const g = profileFor(SHIPPED, SHIPPED.choice.group.model);
    assert.equal(g.settings.unet, profileFor(SHIPPED, regional.model).settings.unet);
    assert.equal(g.settings.unet, 'z_image_turbo_bf16.safetensors', 'Regional QKV matches no layers on the nvfp4 file (LESSON-813)');
    assert.deepEqual(g.loras, SHIPPED.models[regional.loraModel].loras, 'the Base LoRAs the Regional workflow loads');
    const A = { name: 'Arlen', noun: 'the man', sex: 'male', lora: 'character-a', look: 'a man in his thirties, blue-grey eyes', outfit: 'a charcoal henley shirt' };
    const C = { name: 'Cass', noun: 'the woman', sex: 'female', lora: 'character-c', look: 'brown eyes and long thick wavy dark burgundy hair', outfit: 'a dark green wrap dress' };
    const one = buildImagePrompt({ profiles: SHIPPED, job: 'one_known', scene: { place: 'a quiet library', time: 'afternoon', indoors: true }, people: [A], shot: { framing: 'close' } });
    assert.equal(one.model, 'zimage_base');
    assert.deepEqual([one.refs, one.loras.map(l => [l.id, l.file, l.trigger])], [[], [['character-a', 'bakeoff_A2_zbase_prodigy.safetensors', 'zka7']]]);
    assert.match(one.prompt, /^Photograph, natural light, realistic proportions\. A photograph of zka7 man, a man in his thirties/);
    assert.deepEqual(profileMismatches(one, SHIPPED), []);
    const two = buildImagePrompt({ profiles: SHIPPED, job: 'group', scene: { place: 'a city street', time: 'evening' }, people: [at(C, { position: 'left' }), at(A, { position: 'right' })], shot: { framing: 'medium' } });
    assert.deepEqual([two.model, two.settings.unet, two.loras.map(l => l.id)], ['zimage_turbo_bf16', 'z_image_turbo_bf16.safetensors', ['character-c', 'character-a']]);
    // DECISIONS 1 December: C carries her body in every picture, here in Z-Image's clause form, and no prompt names freckles.
    assert.match(two.prompt, /On the left, the woman: zkc7 woman, brown eyes and long thick wavy dark burgundy hair, with a soft hourglass figure with large breasts, of about average height/);
    assert.ok(!/freckle/i.test(two.prompt));
    assert.doesNotMatch(two.prompt, /zka7 man[^.]*delicate build/, 'A carries no body words of hers');
    assert.equal(P_bodyWords(SHIPPED, { lora: 'character-c' }, 'krea2'), '', 'Krea words it as a sentence of its own, recorded for its template');
    assert.match(SHIPPED.practice.herBody['character-c'].byFamily.krea2.text, /^The woman has a soft hourglass figure/);
    assert.deepEqual(SHIPPED.practice.herBody['character-c'].nudeOnly, ['small nipples', 'trimmed pubic hair'], 'DECISIONS 1 December: colour words leave body parts');
    assert.match(two.prompt, /On the right, the man: zka7 man, a man in his thirties/);
    assert.deepEqual(profileMismatches(two, SHIPPED), []);
    assert.throws(() => buildImagePrompt({ profiles: SHIPPED, job: 'one_known', people: [{ ...A, lora: null }], shot: {} }), /draws that person from their own LoRA/);
});

// Fix 8: the caption rules follow her rulings: the hairstyle and part in every caption (30 November), the camera angle
// (30 November), and C's freckles and copper hair named where they show (29 November).
test('the training caption rules ask for the hairstyle and part and the camera angle, and name freckles and copper hair', () => {
    const rules = SHIPPED.workflows.list.training_caption.rules;
    assert.match(rules, /the camera angle \(eye level, from a high angle looking down, or from a low angle looking up\)/);
    assert.match(rules, /the hairstyle and where the hair is parted/);
    assert.ok(!/You may name a hairstyle/.test(rules), 'the hairstyle is no longer optional');
    assert.match(rules, /If the person has freckles, name them, and if their hair is copper, name the copper hair\./);
    assert.ok(!/freckle, mole/.test(rules), 'freckles are no longer on the never-name list');
    assert.match(rules, /^You write one training caption/);
    assert.match(rules, /Start with the trigger word you are given, exactly as given\./);
    assert.ok(/^[\x20-\x7e]+$/.test(rules), 'plain ASCII for the caption model');
});

// Fix 10: the profile names the files the workflows draw with (her rulings of 28 and 29 November), and the Krea full-body
// sizes stay at 2 MP or less (fix 11).
test('the profile names the int8 FLUX files and the nvfp4 Turbo file, bf16 Turbo only for Regional QKV, and Krea full bodies at 2 MP or less', () => {
    const m = SHIPPED.models;
    assert.deepEqual([m.flux3.settings.unet, m.flux3.settings.te], ['flux3-image-klein-base-int8-convrot.safetensors', 'qwen3vl_4b_int8_convrot.safetensors']);
    assert.deepEqual([m.flux3_distilled.settings.unet, m.flux3_distilled.settings.te], ['flux3-image-klein-int8-convrot.safetensors', 'qwen3vl_4b_int8_convrot.safetensors']);
    assert.equal(m.zimage_turbo.settings.unet, 'z_image_turbo_nvfp4.safetensors');
    const bf16 = Object.entries(SHIPPED.workflows.list).filter(([, r]) => profileFor(SHIPPED, r.model)?.settings.unet === 'z_image_turbo_bf16.safetensors').map(([id]) => id);
    assert.deepEqual(bf16, ['two_people_regional']);
    assert.ok(SHIPPED.workflows.list.two_people_regional.regional, 'the bf16 workflow is the Regional QKV one');
    for (const [shape, [w, h]] of Object.entries(m.krea2_turbo.fullBodySizes)) {
        assert.ok(w * h <= 2e6 && w % 16 === 0 && h % 16 === 0, `${shape} ${w}x${h}`);
        const [ow, oh] = m.zimage_turbo.fullBodySizes[shape];
        assert.ok(Math.abs(w / h - ow / oh) < 0.01, `${shape} keeps its shape`);
    }
});

test('every model and LoRA has its creator practice, each line with a source, its quotes and where to look them up (IG8 item 10, IG10b)', () => {
    const P = profiles.practice;
    for (const id of [...Object.keys(profiles.models), 'moss_image', 'krea2_raw', 'krea2_turbo']) {
        const m = P.models[id];
        assert.ok(m && m.label && m.lines.length && typeof m.templates === 'string' && Array.isArray(m.workflows) && Array.isArray(m.disagrees), id);
    }
    for (const id of ['snofs_krea_v1_6', 'snofs_photo_slider', 'krea2_turbo_lora']) assert.ok(P.loras[id]?.lines.length, id);
    let verified = 0;
    for (const entry of [...Object.values(P.models), ...Object.values(P.loras)]) {
        for (const line of entry.lines) {
            const at = `${entry.label}: ${line.topic}`;
            assert.ok(line.topic && line.says && line.source, at);
            assert.equal(typeof line.verified, 'boolean', at);
            // Our own words are plain ASCII. A quote stays in its source's script (the Chinese on HiDream's and Qwen's pages,
            // a dash a card prints between two numbers), so the quotes are left out of this check.
            assert.ok(/^[\x20-\x7e]*$/.test(JSON.stringify({ ...line, quotes: [] })), `${entry.label}: ASCII`);
            // IG10b (the check of 1 December): quotes are the exact strings tools/workflows/check_practice.py on the image PC
            // looks for, and sourceRef is the one place it looks, a local file or a raw text URL.
            assert.ok(Array.isArray(line.quotes) && line.quotes.every(q => typeof q === 'string' && q.trim()), `${at}: quotes`);
            // absent: strings the source must not contain, for a line that says its source is silent on something.
            if ('absent' in line) assert.ok(Array.isArray(line.absent) && line.absent.length && line.absent.every(a => typeof a === 'string' && a.trim()) && line.quotes.length, `${at}: absent`);
            const ref = line.sourceRef;
            assert.ok(ref && typeof ref === 'object' && !Array.isArray(ref), `${at}: sourceRef`);
            const hasFile = typeof ref.file === 'string' && ref.file.length > 0, hasUrl = typeof ref.url === 'string' && /^https:\/\//.test(ref.url);
            assert.ok(hasFile !== hasUrl, `${at}: sourceRef has a file or a url, one of the two`);
            if ('within' in ref) assert.ok(typeof ref.file === 'string' && Array.isArray(ref.within) && ref.within.length, `${at}: within narrows a file`);
            // A line with nothing to look up is never marked verified.
            assert.ok(!(line.verified && line.quotes.length === 0), `${at}: verified with no quote`);
            assert.equal(line.verified, line.quotes.length > 0, `${at}: verified exactly when it carries quotes`);
            if (line.verified) verified++;
        }
    }
    assert.ok(verified > 100, 'the lines the checkers examined carry quotes');
    // The lines nobody had examined were read at their sources in the second pass of 1 December, so they carry quotes too.
    for (const id of ['hidream', 'moss_image']) assert.ok(P.models[id].lines.every(l => l.verified && l.quotes.length), id);
    // A quote from a Chinese source is kept in Chinese (the file holds it as escapes), with our reading in says.
    const cjk = /[一-鿿]/;
    assert.ok(P.models.hidream.lines.find(l => l.topic === 'prompt style').quotes.some(q => cjk.test(q)));
    const negations = P.models.qwenedit.lines.find(l => l.topic === 'negations');
    assert.ok(negations.verified && negations.quotes.some(q => cjk.test(q)) && /By our reading/.test(negations.says));
    // A line that says its source is silent names what must not be there.
    assert.deepEqual(P.models.krea2_raw.lines.find(l => l.topic === 'negative').absent, ['negative']);
    // Practice sits outside each model block, so a model's profileHash names its settings only.
    for (const m of Object.values(profiles.models)) assert.ok(!('practice' in m));
});

// IG10b: the places where our settings or prompt form differ from a creator's, for her decision table, and beside them
// the settings we chose where no creator says anything. The settings themselves stay as she rated them.
test('practice.differences sets ours beside the creator, and practice.ourChoices lists what no creator states', () => {
    const D = profiles.practice.differences, C = profiles.practice.ourChoices;
    assert.ok(Array.isArray(D) && D.length > 0 && Array.isArray(C) && C.length > 0);
    const known = new Set([...Object.keys(profiles.practice.models), ...Object.keys(profiles.practice.loras), 'regional_lora_qkv']);
    const shared = (d, at) => {
        for (const k of ['topic', 'ours', 'source', 'effect']) assert.ok(typeof d[k] === 'string' && d[k].trim(), `${at}: ${k}`);
        assert.ok(d.appliesTo && typeof d.appliesTo.id === 'string' && d.appliesTo.id && Array.isArray(d.appliesTo.workflows) && d.appliesTo.workflows.length, `${at}: appliesTo names a model or LoRA and its workflows`);
        // Every model or LoRA id a row names is one the practice block or the regional node knows.
        for (const id of d.appliesTo.id.split(', ')) assert.ok(known.has(id), `${at}: ${id}`);
        assert.ok(/^[\x20-\x7e]*$/.test(JSON.stringify({ ...d, quotes: [] })), `${at}: ASCII`);
        assert.ok(Array.isArray(d.quotes), `${at}: quotes`);
        if (d.quotes.length) assert.ok(d.sourceRef && (d.sourceRef.file || d.sourceRef.url), `${at}: sourceRef`);
        // effect says "untested" when nothing is known, and otherwise says what was seen.
        assert.ok(d.effect === 'untested' || /^Seen/.test(d.effect), `${at}: effect`);
        // A page address a person opens goes in source; the address a script reads stays in sourceRef.
        assert.ok(!/civitai\.com\/api|raw\.githubusercontent|\/raw\/main|\/resolve\/main/.test(d.source), `${at}: source`);
    };
    for (const [i, d] of D.entries()) {
        const at = `differences[${i}] ${d.topic}`;
        shared(d, at);
        // The other side is a creator, or for her own LoRAs their training captions, and the row says which.
        const other = d.comparedWith === 'her LoRAs\' training captions' ? d.captions : d.creator;
        assert.ok(typeof other === 'string' && other.trim() && ('creator' in d) !== ('captions' in d), `${at}: one other side`);
        assert.ok(!/not stated in any source we opened/.test(other), `${at}: a row with no creator statement belongs in ourChoices`);
        // A row with no quote to check says who read what.
        assert.ok(d.quotes.length > 0 || /We read|By our reading/.test(other), `${at}: a row with no quote says who read it`);
    }
    for (const [i, c] of C.entries()) {
        shared(c, `ourChoices[${i}] ${c.topic}`);
        assert.ok(!('creator' in c) && !('captions' in c), `ourChoices[${i}]: no creator side`);
    }
    assert.ok(D.filter(d => d.captions).every(d => d.appliesTo.id === 'character_loras'));
    assert.ok(D.some(d => /^Seen/.test(d.effect)) && C.some(c => /^Seen/.test(c.effect)));
    // The Base shift is the first Z-Image row.
    assert.ok(D.some(d => d.topic === 'shift' && d.appliesTo.id === 'zimage_base' && d.quotes.includes('"shift": 6.0')));
});

// IG10b, the wording pass: in every text of ours in the practice block a creator's words stand in double quotes, a number
// from the desk's stored copy of a page is said to come from there, and nothing answers an older text she cannot see.
test('the practice block says who found what, in plain words', () => {
    const P = profiles.practice;
    const texts = [];
    for (const entry of [...Object.values(P.models), ...Object.values(P.loras)]) for (const l of entry.lines) texts.push([`${entry.label}: ${l.topic}`, l.says, l.source]);
    for (const d of [...P.differences, ...P.ourChoices]) texts.push([`row ${d.topic}`, [d.ours, d.creator || '', d.captions || '', d.effect].join(' '), d.source]);
    texts.push(['about', P.about, ''], ['herBody', [P.herBody.about, P.herBody['character-c'].source, ...Object.values(P.herBody['character-c'].byFamily).map(f => f.source)].join(' '), '']);
    for (const [at, text, source] of texts) {
        // Outside quotation marks the words are ours.
        const ours = text.replace(/"[^"]*"/g, 'Q').replace(/[A-Z]:\\\S+/g, 'PATH');
        assert.ok(!/the checker|the lead\b|the script can|this line used|Until 1 December|does address|does document/i.test(ours), `${at}: names people plainly and answers no older text`);
        assert.ok(!/, not |rather than|instead of|\bnever\b(?!`)/.test(ours), `${at}: her constructions`);
        assert.ok(!/(^|[.!?] )(And|But) /.test(ours) && !/[A-Za-z)`]: /.test(ours), `${at}: no And or But opener, no colon in running prose`);
        assert.ok(!/stored card|desk card|this card\b/i.test(ours), `${at}: card means the creator's page`);
        // A field of the desk's stored copy is no creator quote.
        assert.ok(!/"[a-z_]+": ?[\[\d"n]/.test(text), `${at}: no JSON field in quotation marks`);
        assert.ok(!/civitai\.com\/api|raw\.githubusercontent|\/raw\/main|\/resolve\/main/.test(source), `${at}: source is an address a person opens`);
        assert.ok(!source || /read 1 December 2026$/.test(source), `${at}: source says when it was read`);
    }
    assert.ok(!/worded the way each model's creator words a build/.test(P.herBody['character-c'].source));
    assert.match(P.herBody['character-c'].source, /"a soft, delicate build, large breasts, a narrow waist and a full backside"/);
});

// Fixes 4 and 12 of the 1 December audit: the practice block carries the caption form of her LoRAs, the identity LoRA and every
// anatomy LoRA on the desk, as data: which words go at the front, which are optional, and any companion LoRA a card requires.
test('the LoRA practice cards name the front triggers, the optional words and the companions each creator gives', () => {
    const L = profiles.practice.loras;
    assert.match(L.character_loras.lines.find(l => l.topic === 'caption form').says, /opens with the trigger and its noun/);
    assert.deepEqual(L.character_loras.front, ['zka7', 'zkb7', 'zkc7']);
    // The creator's own V2 examples open "This person"; "Show the person from the photo" is the bench's wording and is
    // recorded as ours, never under the prompt form topic (the lead's check of 1 December).
    const identity = L.krea2_identity_edit_v2.lines;
    assert.match(identity.find(l => l.topic === 'prompt form').says, /open "This person \.\.\."/);
    assert.ok(!/Show the person from the photo/.test(identity.find(l => l.topic === 'prompt form').says));
    assert.match(identity.find(l => l.topic === 'our wording').says, /Show the person from the photo/);
    // The check of 1 December: four of SNOFS's ten example pictures ran Turbo at 8 steps and six ran the two-stage sampler on
    // Raw, so no line says all ten ran 8 steps; the user comment nobody could open is gone from both SNOFS cards.
    const snofs = L.snofs_krea_v1_6.lines.map(l => l.says).join(' ');
    assert.match(snofs, /By our count all ten load SNOFS at 1\.0\. Six ran the two-stage sampler on Krea 2 Raw/);
    assert.ok(!/All 10 of the creator's example pictures ran it at 1\.0, 8 steps/.test(snofs));
    assert.ok(![...L.snofs_krea_v1_6.lines, ...L.snofs_photo_slider.lines].some(l => /One user runs it/.test(l.says)));
    assert.ok(!L.snofs_krea_v1_6.lines.some(l => /no creator strength reached us/.test(l.says)));
    // Other lines the checkers failed no longer carry the claim their source did not hold.
    const says = (entry, topic) => entry.lines.find(l => l.topic === topic).says;
    const M = profiles.practice.models;
    assert.ok(!/Turn this cat into a dog/.test(says(M.qwenedit, 'prompt style')));
    assert.ok(!/sampler not documented by BFL/.test(M.flux3.lines.map(l => l.says).join(' ')));
    assert.ok(!/community guide says/.test(says(M.krea2_turbo, 'settings')));
    assert.ok(!/so a negative has no effect/.test(says(M.zimage_turbo, 'negative and CFG')));
    assert.ok(!/No trigger at the front/.test(says(L.flux3_body01, 'trigger and place')) && L.flux3_body01.lines[0].quotes.includes('put it at the start of your prompt'));
    assert.ok(!/No trigger at the front/.test(says(L.qwen_innie_pussy, 'trigger and place')));
    assert.match(says(L.krea2_thec0ck_v2, 'strength'), /0\.5 up to 1\.10/);
    assert.match(says(L.krea2_penis_length_slider, 'strength'), /Recommended range: -2\.0 to 10\.0\*/);
    assert.ok(!/no shift node in the creator's workflow/.test(says(L.krea2_identity_edit_v2, 'strength and settings')));
    // Lines of the second pass: a strength the card does give is no longer "Not given", and a quoted remark keeps its subject.
    assert.match(says(L['zit-CyberRealisticPenis-k3nk'], 'strength'), /"lora str 0\.8"/);
    assert.match(says(L.zit_zpenis_v2, 'strength'), /strengths from 0\.4 to 1/);
    assert.match(says(L.zbase_general_penis_v1, 'strength'), /Not recommended with Z-Image Turbo/);
    assert.match(says(L.moss_thec0ck, 'strength'), /0\.5 up to 1\.10/);
    assert.match(says(L.zit_pussy_check_up_v2, 'strength'), /"recommend strength:1"/);
    // The word lists follow each card (the coordinator's follow-up of 1 December): Body01's trained word goes first, prvpns
    // is a trigger for every prompt, and a card that gives words with no position has them as optional words.
    assert.deepEqual([L.flux3_body01.front, L.flux3_body01.optional], [['b0d!'], []]);
    assert.deepEqual([L.krea2_prvpns_v4real.front, L.krea2_prvpns_v4real.optional], [['prvpns'], []]);
    assert.deepEqual([L.qwen_innie_pussy.front, L.qwen_innie_pussy.optional], [[], ['Innie pussy', 'Clean shaven', 'Vertical slit', 'A realistic photo of a perfect flawless innie pussy']]);
    assert.deepEqual([L.krea2_nsfw_unlocked_v3.front, L.krea2_nsfw_unlocked_v3.optional], [[], ['nude', 'big round boobs', 'topless']]);
    // Where a value came from is said truthfully; the settings themselves are as she rated them.
    const jz = profiles.models.juggernaut_z, kt = profiles.models.krea2_turbo;
    assert.equal(jz.settings.cfg, 5);
    assert.match(jz.settingsSource, /CFG 5 is ours and differs from the creator/);
    assert.ok(!/the author workflow's 22 steps res_2s beta CFG 5/.test(jz.settingsSource));
    assert.deepEqual([kt.sizes.portrait, kt.sizes.cinema], [[768, 1344], [1344, 768]]);
    assert.ok(!/inside the 1k to 2k Krea gives for Turbo/.test(kt.sizeSource) && /ComfyUI's docs read it per side/.test(kt.sizeSource));
    const body = profiles.practice.herBody['character-c'];
    assert.equal(body.words, 'a soft hourglass figure with large breasts', 'her words of 1 December');
    assert.match(body.byFamily.krea2.source, /one SNOFS example of ten/);
    assert.match(body.byFamily.zimage.source, /^We chose/);
    for (const form of Object.values(body.byFamily)) assert.match(form.source, /^We chose/);
    // Her character LoRAs: B's and C's captions do carry a look phrase, and strength 1.0 is recorded as our setting.
    assert.match(says(L.character_loras, 'caption form, B'), /hazel eyes/);
    assert.match(says(L.character_loras, 'caption form, C'), /copper-red hair/);
    assert.match(says(L.character_loras, 'trigger and strength'), /Strength 1\.0 is our own setting/);
    for (const [id, e] of Object.entries(L).filter(([, e]) => e.file)) {
        assert.ok(Array.isArray(e.front) && Array.isArray(e.optional) && Array.isArray(e.companions), id);
        assert.ok(!e.front.some(w => e.optional.includes(w)), `${id}: a word is front or optional, not both`);
    }
    // The audit's examples: Diverse Penis's list is a vocabulary, pussy check up's one trigger is zitpuss.
    assert.deepEqual(L.krea2_diverse_penis_6960.front, []);
    assert.ok(L.krea2_diverse_penis_6960.optional.includes('circumcised') && L.krea2_diverse_penis_6960.optional.includes('uncut'));
    for (const id of ['krea2_pussy_check_up', 'zit_pussy_check_up_v2']) {
        assert.deepEqual(L[id].front, ['zitpuss'], id);
        assert.ok(L[id].optional.includes('medium breasts') && L[id].optional.includes('blonde hair'), id);
    }
    assert.ok(L.krea2_pussy_check_up.optional.includes('small breasts'), 'the Krea release trained "small breasts" as a word, not a trigger');
    assert.deepEqual(L.krea2_plora_2000.companions.map(c => c.file), ['krea2_nsfw_unlocked_v3.safetensors']);
    assert.deepEqual(L.qwenedit_sexgod_female_nudity_v2.companions, [{ file: 'qwenedit_unblur_upscale_20.safetensors', strength: 1.0, words: 'unblur and upscale' }]);
    // Her own phrases the rewriter check looks for (fix 7), from her rulings of 30 November.
    assert.ok(profiles.practice.herWords.phrases.includes('soft hourglass figure') && profiles.practice.herWords.phrases.includes('a man with a large penis'));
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
    // Fix 2 of the 1 December audit: the trigger goes with its noun, as every training caption opens ("zkc7 woman,").
    assert.match(solo.prompt, /the person shown in the first, second and third images: ohwxw woman, a woman in her late twenties/);
    assert.deepEqual(solo.loras, [{ person: 'the woman', trigger: 'ohwxw', file: TEST_LORA.file, strength: 0.9, id: 'invented-mira' }]);
    assert.deepEqual(solo.notes, []);
    const pair = ALL['F21_lora_trigger|interaction|flux3'];
    assert.match(pair.prompt, /<person_1>, from <ref_image_1>, with the face from <ref_image_0>: ohwxw woman, a woman/);
    assert.match(pair.prompt, /<person_2>, from <ref_image_3>, with the face from <ref_image_2>: ohwxo man, a man/);
    assert.ok(pair.boxes.rows[0].desc.startsWith('ohwxw woman, ') && pair.boxes.rows[1].desc.startsWith('ohwxo man, '));
    const zb = ALL['F21_lora_trigger|one_known|zimage_base'];
    assert.match(zb.prompt, /A photograph of ohwxw woman, a woman in her late twenties/);
    assert.deepEqual([zb.refs, zb.loras.map(l => l.file)], [[], ['invented_ohwxw_zbase.safetensors']]);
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
    assert.match(ALL['F06_hug|interaction|zimage_turbo'].prompt, /Both faces are visible\./);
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
    assert.equal(r.summary, 'medium shot of the woman and the man, in a close warm hug, arms wrapped around each other, a train platform, evening');
    assert.equal(pictureToken({ id: 7, summary: r.summary }), `[Picture 7: ${r.summary}]`);
    const fromPrompt = pictureToken({ id: 'p3', prompt: ALL['F07_kiss|interaction|qwenedit'].prompt });
    assert.ok(fromPrompt.startsWith('[Picture p3: Photograph of exactly two people.'), fromPrompt);
    assert.ok(!/Picture 1:/.test(fromPrompt));
    const long = pictureToken({ summary: 'word '.repeat(80) });
    assert.ok(long.length <= 175 && long.endsWith('...]'), long);
    assert.equal(pictureToken({}), '[Picture: a picture]');
    for (const x of Object.values(ALL)) assert.ok(x.summary.length <= 160);
});
