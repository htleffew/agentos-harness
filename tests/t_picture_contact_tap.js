import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { tapPicture } from '../src/image/scene-picture-page.js';
import { pictureOf, picturesOf } from '../src/image/scene-picture.js';
import { linkSheet, sheetStore } from '../src/image/sheets.js';
import { REPLY_SCENE_SCHEMA, sceneTracker, storeReplyTracker } from '../src/memory/capture.js';
import { setJobChain } from '../src/routing.js';
import { settings } from '../src/store.js';

// The published checkout ships no private character adapters. This suite picks a LoRA recipe for each tap, so it runs
// in the working checkout that holds the adapters.
const shippedProfiles = JSON.parse(readFileSync(new URL('../src/image/model-profiles.json', import.meta.url), 'utf8'));
if (!Object.values(shippedProfiles.models || {}).some(model => Object.keys(model.loras || {}).length)) { console.log('SKIP t_picture_contact_tap: this checkout ships no private character adapters.'); process.exit(0); }

test('Picture on a tracked reply posts the chosen hug workflow and saves the result to its swipe', async t => {
    const text = 'The man in the green coat and the woman in the linen jacket embrace on the station platform.';
    const message = { mes: text, send_date: 'tap-fixture', swipes: [text], swipe_id: 0, swipe_info: [{}], extra: {} };
    const shot = { shot: 'medium', camera: 'eye level', adult: false, action: 'hugging each other', contactAction: 'hug', viewerParts: ['hands', 'arms'],
        people: [{ code: 'P1', pose: 'standing on the platform facing P2, both arms around her back', action: 'holding her close', touches: 'his chest against her chest, his arms around her back', expression: 'smiling', gaze: 'toward her', place: 'left' },
            { code: 'P2', pose: 'standing on the platform facing P1, both arms around his back', action: 'holding him close', touches: 'her chest against his chest, her arms around his back', expression: 'smiling', gaze: 'toward him', place: 'right' }] };
    const posts = [], shots = [], saves = [];
    const host = {
        name1: 'Rowan', name2: 'Mira', characterId: 0, characters: [{ name: 'Mira', avatar: 'mira.png' }], userAvatar: 'rowan.png',
        chat: [message], chatMetadata: {}, extensionSettings: {}, getCurrentChatId: () => 'throwaway-picture',
        saveChat: async () => saves.push(pictureOf(message)?.jobId), saveSettingsDebounced: () => {},
        mainApi: 'openai', chatCompletionSettings: { chat_completion_source: 'custom', custom_url: 'http://127.0.0.1:11434/v1' },
        generateRaw: async args => { shots.push(args); return JSON.stringify(shot); },
    };
    globalThis.SillyTavern = { getContext: () => host };
    globalThis.document = { getElementById: () => ({}), querySelector: () => null, querySelectorAll: () => [] };
    t.after(() => { delete globalThis.document; delete globalThis.SillyTavern; });
    const st = settings();
    st.imageDesk = { address: '127.0.0.1:8295' };
    st.imagePicture = {};
    setJobChain('shot', [{ route: 'main' }]);
    const sheets = sheetStore(st);
    linkSheet(sheets, { kind: 'character', avatar: 'mira.png', name: 'Mira', letter: 'C' });
    const key = 'roleplay_instructions';
    assert.equal(REPLY_SCENE_SCHEMA.properties.characters.items.properties.holding?.type, 'string');
    const tracker = sceneTracker(host.chat, 0, key, {
        scene: { present: ['Rowan', 'Mira'], place: 'a station platform', time: 'evening' },
        characters: [{ name: 'Rowan', outfit: 'a green coat' }, { name: 'Mira', outfit: 'a linen jacket', holding: 'a paper ticket' }],
    });
    assert.equal(tracker.characters[1].holding, 'a paper ticket');
    storeReplyTracker(message, key, tracker);
    const profile = JSON.parse(readFileSync(new URL('../src/image/model-profiles.json', import.meta.url)));
    t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
        if (String(url).endsWith('model-profiles.json')) return Response.json(profile);
        assert.ok(String(url).endsWith('/api/desk/jobs'));
        assert.equal(options.method, 'POST');
        const body = JSON.parse(options.body);
        posts.push(body);
        return Response.json({ state: 'done', id: 'job-' + posts.length, receipt: { graphHash: 'fixture', promptAsSent: body.request.prompt } });
    });
    for (const [letter, pov, model, comparisons] of [['B', 'third', 'krea2_turbo', false], ['A', 'third', 'flux3', true], ['B', 'first', 'zimage_base', false]]) {
        st.imagePicture.everyVariation = comparisons;
        linkSheet(sheets, { kind: 'persona', avatar: 'rowan.png', name: 'Rowan', letter });
        const record = await tapPicture(0, { pov, panel: false });
        assert.equal(record?.state, 'done', pictureOf(message)?.error);
        const { request, recipe, variations, comparisonRequested } = posts.at(-1);
        assert.match(shots.at(-1).prompt[0].content, /P2,[^\n]*Holding: a paper ticket/);
        assert.equal(request.scene.people.at(-1).holding, 'a paper ticket');
        assert.match(request.prompt, /holding a paper ticket/i);
        if (pov === 'first') {
            assert.ok(!request.scene.camera, 'the camera is blank through her eyes');
            assert.doesNotMatch(request.prompt, /shot at eye level/i);
        } else {
            assert.equal(request.scene.camera, 'shot at eye level');
            assert.equal(request.prompt.match(/shot at eye level/gi)?.length, 1, request.prompt);
        }
        assert.equal(variations, comparisons ? 'all' : undefined);
        assert.equal(comparisonRequested, comparisons ? true : undefined);
        assert.equal(request.model, model);
        if (pov === 'third') {
            assert.deepEqual(request.scene.people.map(p => [p.expression, p.gaze]), [['smiling', 'looking toward the woman'], ['smiling', 'looking toward the man']]);
            assert.match(request.prompt, /The man is looking toward the woman\b/);
            assert.match(request.prompt, /The woman is looking toward the man\b/);
            assert.equal(request.scene.action, 'hugging each other');
            assert.equal((request.prompt.match(/\bhugging\b/gi) || []).length, 1, request.prompt);
            assert.ok(request.scene.people.every(person => /standing on the platform/.test(person.doing || '')), 'each person carries the shot call\'s pose');
            assert.equal(request.scene.faceVisibility, 'Both faces are visible.');
            assert.match(request.prompt, /Both faces are visible\./);
            assert.doesNotMatch(request.prompt, /smiling, toward|looking (?:at|into) the camera/i);
        } else {
            assert.equal(request.scene.people[0].gaze, 'looking toward the camera');
            assert.equal(request.scene.faceVisibility, undefined);
            assert.doesNotMatch(request.prompt, /both faces (?:are )?visible|looking toward him/i);
        }
        assert.equal(recipe, model === 'krea2_turbo' ? 'krea-two-face-contact' : undefined);
        assert.deepEqual(request.scene.people.map(p => p.character), pov === 'first' ? ['character-c'] : ['character-' + letter.toLowerCase(), 'character-c']);
        assert.equal(message.swipe_info[0].extra.ri_picture.find(r => r.number === record.number).jobId, record.jobId);
        assert.equal(record.receipt.promptAsSent, request.prompt);
    }
    assert.deepEqual([shots.length, posts.length, saves.length], [3, 3, 3]);
    // Each tap added a picture (her words of 5 December: a new picture never replaces one).
    assert.deepEqual(picturesOf(message).map(r => [r.number, r.state]), [[1, 'done'], [2, 'done'], [3, 'done']]);
    // Two taps while neither has finished: two pictures draw at once and both land.
    const both = await Promise.all([tapPicture(0, { pov: 'third', panel: false }), tapPicture(0, { pov: 'third', panel: false })]);
    assert.deepEqual(both.map(r => [r?.number, r?.state]), [[4, 'done'], [5, 'done']]);
    assert.deepEqual(picturesOf(message).map(r => r.jobId), ['job-1', 'job-2', 'job-3', both[0].jobId, both[1].jobId]);
    assert.notEqual(both[0].jobId, both[1].jobId);
    assert.equal(posts.length, 5);
    const previous = structuredClone(picturesOf(message));
    shot.people[1].gaze = 'toward P9';
    assert.equal(await tapPicture(0, { pov: 'third', panel: false }), null);
    assert.equal(posts.length, 5);
    assert.deepEqual(picturesOf(message).slice(0, 5), previous, 'a failed new shot keeps the finished pictures and their receipts');
    assert.deepEqual([pictureOf(message, 6)?.state, picturesOf(message).length], ['failed', 6], 'the failed one is its own picture');
    // Try again on that card draws picture 6 in its place.
    shot.people[1].gaze = 'toward him';
    assert.equal((await tapPicture(0, { pov: 'third', panel: false, number: 6 }))?.state, 'done', JSON.stringify(pictureOf(message, 6)?.error));
    assert.deepEqual(picturesOf(message).map(r => r.number), [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(picturesOf(message).slice(0, 5), previous);
    shot.people[1].gaze = 'toward P9';
    const fresh = { ...message, mes: text, swipe_id: 1, swipes: [text, text], swipe_info: [{}, {}], extra: {} };
    host.chat[0] = fresh;
    storeReplyTracker(fresh, 'roleplay_instructions', { sceneTracked: true, scene: { present: ['Rowan', 'Mira'], place: 'a station platform' } });
    assert.equal(await tapPicture(0, { pov: 'third', panel: false }), null);
    assert.equal(posts.length, 6, 'no generation was submitted for an unknown gaze target');
    assert.equal(pictureOf(fresh).state, 'failed');
    assert.equal(pictureOf(fresh).shotAnswer.people[1].gaze, 'toward P9');
});
