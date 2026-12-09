// A5, nothing dropped in translation. Every scene fact the page hands the prompt builder reaches the words, or is left out
// on purpose with a reason. A key added to promptScene() fails this test until it is drawn or given a reason here.
// Run with: node --test tests/t_scene_fields.js
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildImagePrompt, plainWords } from '../src/image/prompt-builder.js';
import { promptScene } from '../src/image/scene-picture.js';
import { MIRA, OREN, at, profiles } from './image_fixtures.js';

const MODEL = 'flux3', JOB = 'group';
const people = [at(MIRA, { doing: 'leaning on the bar' }), at(OREN, { doing: 'laughing beside her' })];

// The scene facts as the page makes them: a story place name with a real room inside it, an evening with rain, indoors, and
// two story names that must stay out of the words.
const OWN = { place: 'the Copper Kettle in Valmora', time: 'evening, day 3' };
const ENVIRONMENT = 'a low room with a stone fireplace';
const OTHER = ['Valmora', 'Copper Kettle'];
const sceneFor = () => promptScene({ scene: { where: OWN.place, time: OWN.time, weather: 'rain' }, own: OWN, shot: {}, environment: ENVIRONMENT, otherNames: OTHER });

const build = scene => buildImagePrompt({ profiles, model: MODEL, job: JOB, scene, people, shot: { framing: 'medium' } });

test('a story place name is replaced by the room inside it, and the name stays out of the words', () => {
    const scene = sceneFor();
    assert.equal(scene.place, OWN.place);
    assert.equal(scene.background, ENVIRONMENT, 'the room is written when the story place has no picture-able words');
    const { prompt } = build(scene);
    assert.match(prompt, /stone fireplace/);
    assert.ok(!/Valmora|Copper Kettle/.test(prompt), prompt);
});

test('the time, the weather and indoors all reach the light words', () => {
    const evening = build(sceneFor()).prompt;
    assert.match(evening, /in the evening/, evening);
    assert.ok(!/day 3/.test(evening), 'the story day count is not a picture fact');
    // Indoor rain does not put a wet sky in the room: the lamp light stands and the sky stays out.
    assert.match(evening, /low golden evening light|lamplight/, evening);
    assert.ok(!/rain falling|overcast/.test(evening), evening);
    // The same evening outdoors keeps the rain in the light.
    const outdoors = build(promptScene({ scene: { where: 'a wide pier', time: 'evening', weather: 'rain' }, own: {}, shot: {}, environment: '', otherNames: [] })).prompt;
    assert.match(outdoors, /rain falling/, outdoors);
});

test('every scene fact promptScene sends is drawn or named out, and a new one fails here', () => {
    // What each fact becomes in the words. A fact with no reason here is a fact the builder would drop.
    const drawn = {
        place: 'the setting sentence',
        background: 'the setting sentence',
        time: 'the time phrase and the light',
        weather: 'the light',
        indoors: 'the light',
        properNouns: 'kept out of the words, since a story name paints nothing',
    };
    const scene = sceneFor();
    const keys = Object.keys(scene);
    assert.deepEqual(keys.slice().sort(), Object.keys(drawn).sort(),
        `promptScene gained or lost a fact: ${keys.join(', ')}. Draw it in promptScene and add it here, or say why it is left out.`);
    const { prompt } = build(scene);
    // Each fact has to show in the one prompt, not only in a scene of its own.
    assert.match(prompt, /stone fireplace/);
    assert.match(prompt, /in the evening/);
    assert.match(prompt, /low golden evening light|lamplight/);
    assert.ok(!/Valmora|Copper Kettle|day 3/.test(prompt));
    // The story names are what the builder reads from properNouns: they come out of any words it is given.
    assert.equal(plainWords('Mira waits in Valmora for Oren', OTHER).includes('Valmora'), false);
});
