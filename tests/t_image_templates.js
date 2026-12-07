// IG8 items 8 and 9: editable prompt defaults (one override per template, named variations chosen per function), the
// edited-prompt check, and the workflows block make_api.py reads. Run with: node --test tests/t_image_templates.js
// Invented people only; nothing here reads C:\image-bench (the desktop check is tools\workflows\check_profiles.py there).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ImagePromptError, buildImagePrompt, reviseImagePrompt } from '../src/image/prompt-builder.js';
import { render, slotsOf } from '../src/image/prompt-templates.js';
import { resolveTemplate, workflowFor } from '../src/image/template-resolve.js';
import { profileMismatches } from '../src/image/desk-client.js';
import {
    checkTemplate, chooseVariation, createVariation, customState, deleteVariation, functionsOf, getTemplate, getVariation, listTemplates,
    listVariations, memoryStore, renameVariation, resetTemplate, saveTemplate, unchooseVariation, updateVariation,
} from '../src/image/template-store.js';

const profiles = JSON.parse(readFileSync(new URL('../src/image/model-profiles.json', import.meta.url), 'utf8'));
const ref = (who, ...views) => views.map(view => ({ view, file: `invented/${who}_${view}.png` }));
const MIRA = { name: 'Mira Vance', aliases: ['Mira'], noun: 'the woman', sex: 'female', heightCm: 165, refs: ref('mira', 'face', 'three_quarter', 'body'),
    look: 'a woman in her late twenties, dark brown eyes, straight black hair to the shoulders', outfit: 'a dark green wool coat' };
const OREN = { name: 'Oren Hale', aliases: ['Oren'], noun: 'the man', sex: 'male', heightCm: 188, refs: ref('oren', 'face', 'body'),
    look: 'a man in his early forties, grey-blue eyes, short dark brown hair', outfit: 'a navy work jacket' };
const NAMES = ['Mira Vance', 'Mira', 'Oren Hale', 'Oren', 'Valmora'];
const SCENE = { place: 'a train platform', time: 'evening' };
const one = (extra = {}) => buildImagePrompt({ profiles, model: 'flux3', job: 'one_known', scene: SCENE, people: [MIRA], shot: { framing: 'medium' }, ...extra });
const pair = (extra = {}) => buildImagePrompt({ profiles, model: 'flux3', job: 'interaction', scene: SCENE, people: [MIRA, OREN], shot: { action: 'in a close warm hug' }, ...extra });

// ---------- the shipped defaults ----------

test('every model and job has its default template as plain text parts with no problem and no warning', () => {
    for (const [model, p] of Object.entries(profiles.models)) {
        for (const job of p.jobs) {
            const entry = profiles.templates.families[p.family]?.[job];
            assert.ok(entry?.source && (entry.parts?.main || entry.parts?.change), `${model} ${job}`);
            const check = checkTemplate(profiles, model, job, entry.parts, { names: NAMES });
            assert.deepEqual([check.problems, check.warnings], [[], []], `${model} ${job}`);
            for (const text of Object.values(entry.parts)) assert.equal(typeof text, 'string');
        }
    }
});

test('render fills slots, capitalises {Slot}, and refuses a slot it has no value for', () => {
    assert.equal(render('{Handle} is {where}.', { handle: 'the woman', where: 'on the left' }), 'The woman is on the left.');
    assert.equal(render('a {gap} b', { gap: '' }), 'a b');
    assert.throws(() => render('{missing}', {}), /does not fill/);
    assert.deepEqual(slotsOf('Picture {n}: {view} of {LookShort}.'), ['n', 'view', 'lookShort']);
});

// ---------- one override per template ----------

test('an override is saved in the store, used by the builder, and reset to the default', () => {
    const store = memoryStore();
    const before = one();
    assert.equal(before.template.source, 'default');
    const main = profiles.templates.families.flux3.one_known.parts.main.replace('Create a full-color photograph of one person.', 'Create a full-color candid photograph of one person.');
    const saved = saveTemplate(profiles, 'flux3', 'one_known', { main }, { store, names: NAMES });
    assert.deepEqual(saved.overridden, ['main']);
    assert.equal(store.saves, 1);
    assert.deepEqual(Object.keys(store.state.templates), ['flux3|one_known']);
    const after = one({ custom: customState({ store }) });
    assert.match(after.prompt, /^Create a full-color candid photograph of one person\./);
    assert.equal(after.template.source, 'override');
    assert.equal(one({ custom: customState({ store }), model: 'flux3_distilled' }).template.source, 'default', 'an override is per model');
    assert.equal(getTemplate(profiles, 'flux3', 'one_known', { store }).parts.main, main);
    assert.ok(listTemplates(profiles, { store }).some(t => t.model === 'flux3' && t.job === 'one_known' && t.source === 'override'));
    resetTemplate(profiles, 'flux3', 'one_known', null, { store });
    assert.deepEqual(store.state.templates, {});
    assert.equal(one({ custom: customState({ store }) }).prompt, before.prompt);
    // Saving the default text back stores nothing.
    saveTemplate(profiles, 'flux3', 'one_known', { main: profiles.templates.families.flux3.one_known.parts.main }, { store });
    assert.deepEqual(store.state.templates, {});
});

test('saving a template that would not work is refused with the reason, and nothing is saved', () => {
    const store = memoryStore();
    const main = profiles.templates.families.flux3.one_known.parts.main;
    const cases = [
        [main.replace('{block}', 'a person'), /Keep \{block\}/],
        [main.replace('{scene}', '{scene} {mood}'), /\{mood\} is not filled here/],
        [main.replace('one person.', 'one person {.'), /brace is only used around a slot name/],
    ];
    for (const [text, why] of cases) {
        assert.throws(() => saveTemplate(profiles, 'flux3', 'one_known', { main: text }, { store, names: NAMES }), err => err instanceof ImagePromptError && why.test(err.message), String(why));
    }
    assert.throws(() => saveTemplate(profiles, 'flux3', 'one_known', { nope: 'x' }, { store }), /no part "nope"/);
    assert.throws(() => saveTemplate(profiles, 'zimage_turbo', 'one_known', { main }, { store }), /has no template for the one known person job/);
    assert.deepEqual(store.state.templates || {}, {});
    assert.equal(store.saves, 0);
});

test('her own wording saves: a negation, skin words, a dash or accents; a story name or a word the model exaggerates is a warning', () => {
    const store = memoryStore();
    const main = profiles.templates.families.flux3.one_known.parts.main;
    for (const text of [main.replace('one person.', 'one person, not posed.'), main.replace('one person.', 'one person with smooth skin — café light.')]) {
        const saved = saveTemplate(profiles, 'flux3', 'one_known', { main: text }, { store, names: NAMES });
        assert.deepEqual(saved.warnings, []);
        assert.equal(store.state.templates['flux3|one_known'].main, text);
    }
    const named = saveTemplate(profiles, 'flux3', 'one_known', { main: main.replace('one person.', 'one person in Valmora.') }, { store, names: NAMES });
    assert.deepEqual(named.warnings, [{ part: 'main', message: 'It names "Valmora", a story name; image prompts leave story names out.' }]);
    assert.match(store.state.templates['flux3|one_known'].main, /in Valmora\./, 'saved with the warning');
    const q = profiles.templates.families.qwen.one_known.parts.main;
    const pale = saveTemplate(profiles, 'qwenedit', 'one_known', { main: q.replace('Photograph of one person.', 'Photograph of one person with pale skin.') }, { store, names: NAMES });
    assert.match(pale.warnings[0].message, /"skin", "pale", which her ratings found this model draws exaggerated/);
});

test('the default store keeps overrides in the extension settings (settings().imagePrompts) and saves through SillyTavern', () => {
    let saved = 0;
    const extensionSettings = {};
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings, saveSettingsDebounced: () => { saved += 1; } }) };
    try {
        const main = profiles.templates.families.hidream.group.parts.main.replace('Photograph of', 'Color photograph of');
        saveTemplate(profiles, 'hidream', 'group', { main });
        assert.equal(extensionSettings.roleplay_instructions.imagePrompts.templates['hidream|group'].main, main);
        assert.equal(saved, 1);
        assert.equal(getTemplate(profiles, 'hidream', 'group').source, 'override');
        resetTemplate(profiles, 'hidream', 'group');
        assert.deepEqual(extensionSettings.roleplay_instructions.imagePrompts.templates, {});
    } finally {
        delete globalThis.SillyTavern;
    }
});

// ---------- the assembled prompt, editable before it draws ----------

test('the builder returns the prompt with its model, job and workflow, for a screen to show in an editable box', () => {
    const r = pair();
    assert.equal(r.modelLabel, 'FLUX 3 Image Klein base');
    assert.equal(r.jobLabel, 'people interacting');
    assert.deepEqual(r.workflow, { id: 'two_people_touching', label: 'Two people touching, both from photos (FLUX 3 full, then face repaint)', model: 'flux3' });
    assert.deepEqual(r.template, { source: 'default', variation: null, overridden: [] });
    assert.equal(one().workflow, null, 'no workflow is built for FLUX 3 full and one known person');
    assert.ok(!JSON.stringify(r).includes('Mira'), 'the story names stay out of the JSON form');
    const sheet = buildImagePrompt({ profiles, model: 'flux3_distilled', job: 'face_on_body', people: [MIRA], scene: {}, shot: { framing: 'full_body' } });
    assert.equal(sheet.workflow.id, 'character_sheet');
});

test('an edited prompt is hers: kept as typed with warnings, refused only when the request would not work', () => {
    const r = one();
    const edited = reviseImagePrompt(r, `${r.prompt} She is laughing.`);
    assert.equal(edited.edited, true);
    assert.equal(edited.builtPrompt, r.prompt);
    assert.ok(edited.prompt.endsWith('She is laughing.'));
    assert.deepEqual(edited.warnings, []);
    assert.equal(reviseImagePrompt(r, r.prompt.replace('person.', 'person\u2019s.')).prompt.includes('person\u2019s.'), true, 'curly quotes stay');
    const named = reviseImagePrompt(r, `${r.prompt} Mira smiles.`);
    assert.ok(named.prompt.endsWith('Mira smiles.'));
    assert.deepEqual(named.warnings, ['The prompt names "Mira", a story name; image prompts leave story names out.']);
    assert.deepEqual(reviseImagePrompt(r, `${r.prompt} Freckles on her nose.`).warnings, [], 'FLUX has no exaggeration practice');
    assert.ok(reviseImagePrompt(r, `${r.prompt} Not blurry.`).prompt.endsWith('Not blurry.'), 'a negation in her edit is kept');
    assert.throws(() => reviseImagePrompt(r, '  '), /empty/);
    const b = pair();
    assert.throws(() => reviseImagePrompt(b, b.prompt.replace(/\s*\[\{.*\}\]\s*$/s, '')), /Keep the layout rows/);
    assert.throws(() => reviseImagePrompt(b, b.prompt.replace('<ref_image_3>', '<ref_image_9>')), /cites <ref_image_9>, and this request sends 4 reference pictures/);
    assert.throws(() => reviseImagePrompt(b, b.prompt.replace(' <person_2>', '')), /no longer names <person_2>/);
    assert.equal(reviseImagePrompt(b, b.prompt.replace('Half-body shot', 'Waist-up shot')).boxes.rows.length, 2);
    // Names can also be passed in, for a request rebuilt from its JSON form.
    const plain = JSON.parse(JSON.stringify(r));
    assert.match(reviseImagePrompt(plain, `${plain.prompt} Oren waits.`, { names: NAMES }).warnings[0], /"Oren"/);
    // On a model with the exaggeration practice, her edit is kept and its words are named.
    const q = buildImagePrompt({ profiles, model: 'qwenedit', job: 'one_known', people: [MIRA], scene: { place: 'a kitchen' }, shot: {} });
    assert.match(reviseImagePrompt(q, `${q.prompt} Freckles on her nose.`).warnings[0], /"freckles", which her ratings found this model draws exaggerated/);
});

// ---------- named variations ----------

test('variations: create from the default, duplicate, update, rename, delete, list', () => {
    const store = memoryStore();
    const opts = { store, names: NAMES };
    const shipped = profiles.templates.families.flux3.interaction.parts;
    const warm = createVariation(profiles, { name: 'Warm light', model: 'flux3', job: 'interaction',
        parts: { boxMain: shipped.boxMain.replace('{background} ', '{background} Warm golden light. ') }, settings: { steps: 40 } }, opts);
    assert.equal(warm.parent, 'default');
    assert.deepEqual(warm.own, { parts: { boxMain: shipped.boxMain.replace('{background} ', '{background} Warm golden light. ') }, settings: { steps: 40 } });
    assert.equal(warm.parts.boxPerson, shipped.boxPerson, 'unchanged parts come from the default');
    const dup = createVariation(profiles, { name: 'Warm light, close', from: warm.id }, opts);
    assert.equal(dup.parent, warm.id);
    assert.deepEqual(dup.own, { parts: {}, settings: {} }, 'a duplicate starts with no changes of its own');
    assert.equal(dup.parts.boxMain, warm.parts.boxMain);
    assert.equal(dup.settings.steps, 40);
    const upd = updateVariation(profiles, dup.id, { parts: { boxIdentity: 'Each referenced person keeps their own face and hair.' }, settings: { cfg: 4.0 } }, opts);
    assert.deepEqual(upd.own.settings, { cfg: 4.0 });
    assert.equal(updateVariation(profiles, dup.id, { settings: { steps: 40 } }, opts).own.settings.steps, undefined, 'a value equal to the parent\'s is no change');
    assert.throws(() => renameVariation(profiles, dup.id, 'warm LIGHT', opts), /already called "Warm light"/);
    assert.equal(renameVariation(profiles, dup.id, 'Close and warm', opts).name, 'Close and warm');
    assert.throws(() => createVariation(profiles, { name: ' ', model: 'flux3', job: 'interaction' }, opts), /Give the variation a name/);
    assert.throws(() => createVariation(profiles, { name: 'x', from: warm.id, model: 'hidream' }, opts), /keeps its model and job/);
    assert.throws(() => createVariation(profiles, { name: 'x' }, opts), /names its model and job/);
    assert.deepEqual(listVariations(profiles, { store }).map(v => v.name), ['Warm light', 'Close and warm']);
    assert.deepEqual(listVariations(profiles, { store, model: 'hidream' }), []);
    // Deleting the parent keeps the child's wording.
    const before = getVariation(profiles, dup.id, { store });
    deleteVariation(profiles, warm.id, { store });
    const after = getVariation(profiles, dup.id, { store });
    assert.equal(after.parent, 'default');
    assert.deepEqual([after.parts, after.settings], [before.parts, before.settings]);
    assert.throws(() => getVariation(profiles, warm.id, { store }), /no variation/);
});

test('a variation with a wrong setting is refused; her wording saves, with a warning for a story name', () => {
    const store = memoryStore();
    const opts = { store, names: NAMES };
    const main = profiles.templates.families.zimage.group.parts.main;
    const skin = createVariation(profiles, { name: 'a', model: 'zimage_turbo', job: 'group', parts: { main: `${main} Pale skin. Never blurry.` } }, opts);
    assert.deepEqual(skin.warnings, []);
    assert.match(skin.parts.main, /Pale skin\. Never blurry\.$/);
    const named = createVariation(profiles, { name: 'c', model: 'zimage_turbo', job: 'group', parts: { person: '{Where}, {handle}: {block}. Oren in the light.' } }, opts);
    assert.match(named.warnings[0].message, /names "Oren"/);
    assert.throws(() => createVariation(profiles, { name: 'd', model: 'zimage_turbo', job: 'group', settings: { steps: -1 } }, opts), /steps takes a number/);
    assert.throws(() => createVariation(profiles, { name: 'e', model: 'zimage_turbo', job: 'group', settings: { warp: 2 } }, opts), /has no setting "warp"/);
    const ok = createVariation(profiles, { name: 'f', model: 'zimage_turbo', job: 'group' }, opts);
    assert.deepEqual(updateVariation(profiles, ok.id, { parts: { person: '{Where}: {block}. Tan.' } }, opts).warnings, []);
    assert.throws(() => updateVariation(profiles, ok.id, { settings: { cfg: 'high' } }, opts), /cfg takes a number/);
    assert.deepEqual(Object.keys(store.state.variations).sort(), [skin.id, named.id, ok.id].sort());
});

test('a variation chosen for a function is what the builder uses, its model included; the default stays unchanged', () => {
    const store = memoryStore();
    const opts = { store, names: NAMES };
    assert.deepEqual(functionsOf(profiles).map(f => f.id), profiles.jobs);
    const shipped = profiles.templates.families.hidream.interaction.parts;
    const v = createVariation(profiles, { name: 'HiDream calm', model: 'hidream', job: 'interaction',
        parts: { main: shipped.main.replace('Photograph of', 'Calm photograph of') }, settings: { steps: 30 } }, opts);
    chooseVariation(profiles, v.id, 'interaction', opts);
    const custom = customState({ store });
    // No model named: the chosen variation's model draws, in place of her ratings' choice (FLUX 3 full).
    const r = buildImagePrompt({ profiles, functionId: 'interaction', custom, scene: SCENE, people: [MIRA, OREN], shot: { action: 'in a close warm hug' } });
    assert.equal(r.model, 'hidream');
    assert.match(r.prompt, /^Calm photograph of exactly two people\./);
    assert.equal(r.settings.steps, 30);
    assert.deepEqual(r.template, { source: 'variation', variation: { id: v.id, name: 'HiDream calm' }, overridden: ['main'], settings: { steps: 30 } });
    assert.deepEqual(profileMismatches(r, profiles), [], 'a variation\'s own settings pass the profile check');
    // The shipped default is untouched and still reachable.
    assert.equal(profiles.templates.families.hidream.interaction.parts.main, shipped.main);
    const d = buildImagePrompt({ profiles, model: 'hidream', job: 'interaction', variation: 'default', custom, scene: SCENE, people: [MIRA, OREN], shot: { action: 'in a close warm hug' } });
    assert.match(d.prompt, /^Photograph of exactly two people\./);
    assert.equal(d.settings.steps, profiles.models.hidream.settings.steps);
    // Another model for the same function keeps its own wording.
    assert.equal(pair({ custom }).template.source, 'default');
    // One variation per function: choosing another moves the function.
    const w = createVariation(profiles, { name: 'HiDream warm', from: v.id }, opts);
    chooseVariation(profiles, w.id, 'interaction', opts);
    assert.deepEqual([getVariation(profiles, v.id, { store }).functions, getVariation(profiles, w.id, { store }).functions], [[], ['interaction']]);
    assert.throws(() => chooseVariation(profiles, w.id, 'group', opts), /builds two or more people/);
    assert.throws(() => chooseVariation(profiles, w.id, 'picture_button', opts), /Unknown image function/);
    unchooseVariation(profiles, 'interaction', opts);
    assert.equal(buildImagePrompt({ profiles, functionId: 'interaction', custom: customState({ store }), scene: SCENE, people: [MIRA, OREN], shot: {} }).model, profiles.choice.interaction.model);
    // A variation picked by id must match the model and job.
    assert.throws(() => pair({ custom, variation: w.id }), /is for hidream and interaction, not flux3 and interaction/);
    assert.throws(() => resolveTemplate(profiles, 'flux3', 'interaction', custom, { variation: 'v99' }), /no variation v99/);
});

// ---------- workflows (item 9) ----------

test('every workflow names a model or variant, its characters\' LoRAs exist, and its sources are cited', () => {
    const R = profiles.workflows;
    const labels = new Set();
    const modelOf = key => (R.variants[key] ? R.variants[key].model : key);
    for (const [k, v] of Object.entries(R.variants)) {
        assert.ok(profiles.models[v.model] && v.source, k);
        for (const s of Object.keys(v.settings)) assert.ok(s in profiles.models[v.model].settings, `${k}.${s}`);
    }
    for (const [id, r] of Object.entries(R.list)) {
        assert.ok(r.label && r.job && r.source, id);
        assert.ok(!labels.has(r.label), `${id}: label unique`);
        labels.add(r.label);
        const models = r.branches ? r.branches.map(b => b.model) : [r.model];
        for (const m of models) assert.ok(profiles.models[modelOf(m)], `${id}: ${m}`);
        const people = r.people || (r.characters || [r.character]).map(c => ({ character: c, lora: /trigger/.test(r.prompt || r.request || '') }));
        for (const m of models) {
            for (const p of people.filter(x => x.lora)) {
                const lm = r.loraModel || modelOf(m);
                assert.ok(profiles.models[lm].loras[`character-${p.character.toLowerCase()}`], `${id}: ${lm} has a LoRA for ${p.character}`);
            }
        }
        const text = r.prompt || (r.promptFrom && R.list[r.promptFrom].prompt) || r.request;
        assert.ok(text, id);
        if (r.size) assert.ok(r.size[0] % 16 === 0 && r.size[1] % 16 === 0, `${id}: size`);
    }
    assert.equal(Object.keys(R.list).length, 16, 'the Krea 2 default for A, B and C alone and the Z-Image Base one it replaced (kept as its previous default) are one workflow each for three characters, then workflows 4 to 16 (13 and 14 are IG6\'s one person from photos and face fix, 15 the Krea 2 test arm and 16 the Qwen-Image-Edit test arm of 1 December), and the Krea 2 restore for A and B of 3 December');
    // Two restores: Krea 2 for A and B, Qwen-Image-Edit for C (her votes of 3 December). The extension asks for neither.
    assert.deepEqual([R.list.training_restore_krea.model, R.list.training_restore_krea.for, R.list.training_restore.model], ['krea2_turbo', ['A', 'B'], 'qwenedit']);
    // The Qwen test arm is drawn as one_known on the desk; its job is test_arm so the extension's own Qwen one_known requests name no workflow.
    assert.equal(R.list.qwen_photo.job, 'test_arm');
    assert.equal(workflowFor(profiles, 'qwenedit', 'one_known'), null);
    // Workflow 12, her ruling of 30 November ("Z-Image portrait, Krea sheet"): each sheet view names its own model, seed and size.
    const nc = R.list.new_character;
    assert.equal(nc.model, 'zimage_base');
    for (const st of nc.chain.slice(1)) {
        assert.ok(profiles.models[st.model]?.identityEdit && st.from === 'portrait' && st.seed === 901, st.id);
        assert.ok(st.size[0] % 16 === 0 && st.size[1] % 16 === 0, `${st.id}: size`);
    }
    assert.deepEqual(R.list.one_person.characters, ['C', 'A', 'B']);
    // Her untU14b ranking (30 November): both people from their own Base LoRAs by Regional QKV, on the bf16 Turbo file, since the
    // QKV node matches no layers on the nvfp4 file (LESSON-813).
    assert.deepEqual(workflowFor(profiles, 'zimage_turbo', 'interaction'), { id: 'two_people_regional', label: R.list.two_people_regional.label, model: 'zimage_turbo_bf16' });
    const two = R.list.two_people_regional;
    assert.deepEqual([two.loraModel, two.people.map(p => [p.character, p.lora])], ['zimage_base', [['C', true], ['A', true]]]);
});

test('the profile says workflow, in her words of 29 November ("Words: ComfyUI\'s"); only ComfyUI\'s own folder names keep "recipes"', () => {
    const raw = readFileSync(new URL('../src/image/model-profiles.json', import.meta.url), 'utf8');
    assert.ok(!('recipes' in profiles), 'the workflows block is named workflows');
    for (const [id, m] of Object.entries(profiles.practice.models)) assert.ok(!('recipes' in m), `practice.models.${id} lists workflows`);
    // Left as they are: the save prefixes into ComfyUI's output\recipes folder, and v2.py's qwenrecipe (a code name in another file).
    const left = [...raw.matchAll(/(\w*)(recipes?)(\/?)/gi)].filter(m => m[3] !== '/' && m[1].toLowerCase() !== 'qwen').map(m => m[0]);
    assert.deepEqual(left, []);
});

test('the workflow settings match what she rated: steps, CFG, sampler, LoRA and size, each from its cited source', () => {
    const m = profiles.models;
    assert.deepEqual([m.zimage_base.settings.steps, m.zimage_base.settings.cfg, m.zimage_base.settings.sampler, m.zimage_base.settings.shift, m.zimage_base.settings.cfgNorm], [50, 4.0, 'res_multistep', 3.0, 1.0]);
    assert.deepEqual([m.juggernaut_z.settings.steps, m.juggernaut_z.settings.cfg, m.juggernaut_z.settings.scheduler, m.juggernaut_z.settings.shift, m.juggernaut_z.settings.refine], [22, 5.0, 'beta', null, { steps: 3, denoise: 0.15, scheduler: 'normal' }]);
    assert.deepEqual(m.zimage_base.loras['character-c'], { file: 'bakeoff_C_zbase_prodigy.safetensors', strength: 1.0, trigger: 'zkc7', source: m.zimage_base.loras['character-c'].source });
    // Her ruling of 28 November: FLUX 3 runs on the int8 file for every picture job, so the model blocks name it themselves.
    assert.equal(m.flux3_distilled.settings.unet, 'flux3-image-klein-int8-convrot.safetensors');
    assert.equal(profiles.workflows.list.character_sheet.model, 'flux3_distilled');
    assert.equal(m.flux3_distilled.settings.steps, 16);
    assert.deepEqual(profiles.workflows.list.two_people_touching.boxes, [[60, 60, 1000, 560], [60, 440, 1000, 940]]);
});
