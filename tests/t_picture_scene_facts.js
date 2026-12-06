import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { tapPicture } from '../src/image/scene-picture-page.js';
import { pictureOf } from '../src/image/scene-picture.js';
import { linkSheet, sheetStore } from '../src/image/sheets.js';
import { sceneTracker, storeReplyTracker } from '../src/memory/capture.js';
import { setJobChain } from '../src/routing.js';
import { settings } from '../src/store.js';

// The published checkout ships no private character adapters. This suite picks a LoRA recipe for each tap, so it runs
// in the working checkout that holds the adapters.
const shippedProfiles = JSON.parse(readFileSync(new URL('../src/image/model-profiles.json', import.meta.url), 'utf8'));
if (!Object.values(shippedProfiles.models || {}).some(model => Object.keys(model.loras || {}).length)) { console.log('SKIP t_picture_scene_facts: this checkout ships no private character adapters.'); process.exit(0); }

const SHOT = { shot: 'medium', camera: 'eye level', adult: false, action: 'sitting close at the table', contactAction: 'other', viewerParts: [],
    people: [{ code: 'P1', pose: 'sitting at the kitchen table facing P2, forearms on the table', action: 'leaning on the table', touches: '', expression: 'calm', gaze: 'toward her', place: 'left' },
        { code: 'P2', pose: 'sitting across the kitchen table from P1, one hand around a mug', action: 'holding a mug', touches: '', expression: 'tired', gaze: 'toward him', place: 'right' }] };

async function tapWith(t, shot) {
    const text = 'Late at night the man and the woman talk across the kitchen table while rain beats on the window.';
    const message = { mes: text, send_date: 'facts-fixture', swipes: [text], swipe_id: 0, swipe_info: [{}], extra: {} };
    const posts = [];
    const host = {
        name1: 'Rowan', name2: 'Mira', characterId: 0, characters: [{ name: 'Mira', avatar: 'mira.png' }], userAvatar: 'rowan.png',
        chat: [message], chatMetadata: {}, extensionSettings: {}, getCurrentChatId: () => 'throwaway-facts',
        saveChat: async () => {}, saveSettingsDebounced: () => {},
        mainApi: 'openai', chatCompletionSettings: { chat_completion_source: 'custom', custom_url: 'http://127.0.0.1:11434/v1' },
        generateRaw: async () => JSON.stringify(shot),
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
    linkSheet(sheets, { kind: 'persona', avatar: 'rowan.png', name: 'Rowan', letter: 'B' });
    const key = 'roleplay_instructions';
    const tracker = sceneTracker(host.chat, 0, key, {
        scene: { present: ['Rowan', 'Mira'], place: 'a farmhouse kitchen', time: 'night', weather: 'heavy rain' },
        characters: [{ name: 'Rowan', outfit: 'none' }, { name: 'Mira', outfit: 'a wool sweater' }],
    });
    storeReplyTracker(message, key, tracker);
    const profile = JSON.parse(readFileSync(new URL('../src/image/model-profiles.json', import.meta.url)));
    t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
        if (String(url).endsWith('model-profiles.json')) return Response.json(profile);
        const body = JSON.parse(options.body);
        posts.push(body);
        return Response.json({ state: 'done', id: 'job-' + posts.length, receipt: { graphHash: 'fixture', promptAsSent: body.request.prompt } });
    });
    const record = await tapPicture(0, { pov: 'third', panel: false });
    assert.equal(record?.state, 'done', pictureOf(message)?.error);
    return posts.at(-1).request;
}

test('an indoor night picture is lamplit with no rain or street lamps, and an outfit of "none" adds no clothing words', async t => {
    const request = await tapWith(t, SHOT);
    assert.equal(request.scene.light, 'lamplight');
    assert.doesNotMatch(request.prompt, /street lamps|rain falling|stormy sky/i, request.prompt);
    assert.doesNotMatch(request.prompt, /wearing (?:none|nothing)\b/i, request.prompt);
    assert.match(request.prompt, /wool sweater/i);
    assert.equal(request.scene.people.find(p => p.sex === 'male')?.outfit || '', '');
});

test('a gaze the model words as "glaring at p2" or "eyes locked on P1" draws, with each code put back as the person', async t => {
    const shot = structuredClone(SHOT);
    shot.people[0].gaze = 'glaring at p2';
    shot.people[1].gaze = 'eyes locked on P1';
    const request = await tapWith(t, shot);
    assert.match(request.prompt, /glaring at the woman/i, request.prompt);
    assert.match(request.prompt, /looking at the man/i, request.prompt);
    assert.doesNotMatch(request.prompt, /\bp\d\b/i);
});
