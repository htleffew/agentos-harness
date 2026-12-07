// IG9: the scene backdrop on tap. The prompt from the scene fields with nobody in it, the record on the reply's showing
// swipe, the lookup behind the chat, the wait when the desk is off, and the scrim's contrast.
// Run with: node --test tests/t_backdrop.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
    BACKDROP_KEY, EMPTY, BackdropError, backdropModel, backdropOf, buildBackdrop, contrast, currentBackdrop, indoorsOf, pictureExtremes, scrimFor,
    sendBackdrop, shapeFor, storeBackdrop, waitNote, waitingBackdrops,
} from '../src/image/backdrop.js';
import { deskJob, profileMismatches } from '../src/image/desk-client.js';

const profiles = JSON.parse(readFileSync(new URL('../src/image/model-profiles.json', import.meta.url), 'utf8'));
const SCENE = { where: 'The Gilded Hound, taproom', time: 'evening, day 3', weather: 'rain, cold', present: ['Hale', 'Marten'], environment: 'low beams, a fire in the hearth' };

test('the backdrop draws on the model her ratings chose for places, with that profile\'s settings and size', () => {
    assert.equal(backdropModel(profiles), 'zimage_turbo');
    const b = buildBackdrop({ profiles, scene: SCENE, names: ['The Gilded Hound'], shape: 'portrait' });
    assert.equal(b.model, 'zimage_turbo');
    assert.deepEqual([b.width, b.height], profiles.models.zimage_turbo.sizes.portrait);
    assert.deepEqual(b.settings, profiles.models.zimage_turbo.settings);
    assert.equal(b.negative, null, 'Turbo runs at CFG 1, so it sends no negative prompt');
    assert.deepEqual(b.refs, []);
    assert.deepEqual(profileMismatches(b, profiles), [], 'the request is what the profile says');
});

test('the prompt holds the place, its surroundings, time and light, and no person and no story name', () => {
    const b = buildBackdrop({ profiles, scene: SCENE, names: ['The Gilded Hound'], shape: 'portrait' });
    for (const name of ['Hale', 'Marten', 'Gilded', 'Hound']) assert.ok(!b.prompt.includes(name), `${name} stays out: ${b.prompt}`);
    assert.match(b.prompt, /Interior view inside taproom, low beams/);
    assert.match(b.prompt, /low beams, a fire in the hearth/);
    assert.match(b.prompt, /in the evening/);
    assert.match(b.prompt, /lamplight|evening light/);
    assert.ok(!/day 3/.test(b.prompt), 'the story day is no picture fact');
    assert.ok(b.prompt.includes(EMPTY));
    assert.match(b.prompt, /rain, cold outside the windows/, 'a taproom is indoors, so the rain is what the windows show');
    assert.ok(!/\b(man|woman|person|people|girl|boy)\b/i.test(b.prompt.replace(EMPTY, '')), b.prompt);
    assert.deepEqual(b.names.sort(), ['Hale', 'Marten', 'The Gilded Hound'].sort());
});

test('outdoors, the weather and the sky come in', () => {
    const b = buildBackdrop({ profiles, scene: { where: 'the harbour wall', time: 'dusk', weather: 'fog' }, shape: 'landscape' });
    assert.match(b.prompt, /harbour wall/);
    assert.match(b.prompt, /at dusk/);
    assert.match(b.prompt, /fog/);
    assert.deepEqual([b.width, b.height], profiles.models.zimage_turbo.sizes.landscape);
    assert.equal(indoorsOf('the harbour wall'), false);
    assert.equal(indoorsOf('a back room of the inn'), true);
});

test('a scene with no place says so plainly and sends nothing', () => {
    assert.throws(() => buildBackdrop({ profiles, scene: { time: 'night' } }), err => err instanceof BackdropError && /no place/.test(err.message));
});

test('the shape follows the screen she tapped on: 523 px cover screen portrait, 1006 by 909 inner screen square', () => {
    assert.equal(shapeFor(523, 1021), 'portrait');
    assert.equal(shapeFor(1006, 909), 'square');
    assert.equal(shapeFor(1600, 900), 'landscape');
});

test('one tap is one desk job for the desk\'s Backdrop function, with the story names for its final check', () => {
    const b = buildBackdrop({ profiles, scene: SCENE, names: ['The Gilded Hound'] });
    const body = deskJob(b, { fn: 'backdrop', profiles });
    assert.equal(body.function, 'backdrop');
    assert.equal(body.request.prompt, b.prompt);
    assert.deepEqual(body.request.refs, []);
    assert.ok(body.request.names.includes('Hale'));
    assert.ok(!JSON.stringify(body.request).includes('present'), 'who is present never travels as a scene field');
});

// A reply with two swipes, the way SillyTavern keeps them.
const reply = (swipe = 0) => ({ is_user: false, mes: 'x', swipe_id: swipe, swipes: ['a', 'b'], swipe_info: [{ extra: {} }, { extra: {} }], extra: {} });
const user = () => ({ is_user: true, mes: 'y', extra: {} });

test('the record lives on the showing swipe, so a swipe or a delete takes it away and a new scene keeps the old one', () => {
    const first = reply(), second = reply();
    const chat = [first, user(), second];
    storeBackdrop(first, { state: 'done', pictureUrl: 'http://desk/a' });
    assert.equal(currentBackdrop(chat).record.pictureUrl, 'http://desk/a', 'a later reply with no backdrop keeps the old one');
    storeBackdrop(second, { state: 'done', pictureUrl: 'http://desk/b' });
    assert.equal(currentBackdrop(chat).record.pictureUrl, 'http://desk/b');
    assert.equal(second.swipe_info[0].extra[BACKDROP_KEY].pictureUrl, 'http://desk/b', 'the swipe slot holds a copy');
    // She swipes the second reply: the other swipe has no backdrop, so the first reply's shows again.
    second.swipe_id = 1;
    second.extra = structuredClone(second.swipe_info[1].extra);
    assert.equal(backdropOf(second), null);
    assert.equal(currentBackdrop(chat).record.pictureUrl, 'http://desk/a');
    // She deletes the first reply: no backdrop is left.
    chat.splice(0, 1);
    assert.equal(currentBackdrop(chat), null);
});

test('a copy carried over from another swipe does not count', () => {
    const m = reply();
    m.extra[BACKDROP_KEY] = { swipe: 1, state: 'done', pictureUrl: 'http://desk/x' };
    assert.equal(backdropOf(m), null);
});

test('desk off: the request waits with its job kept, the note says so, and it draws when the desk answers', async () => {
    const m = reply();
    const chat = [m];
    const body = { source: 'ri', function: 'backdrop', request: { prompt: 'p' } };
    const sent = [];
    const off = async (address, b) => { sent.push(b); throw Object.assign(new Error('The image desk at 100.97.15.107:8295 did not answer.'), { unreachable: true }); };
    const r1 = await sendBackdrop({ address: 'http://100.97.15.107:8295', message: m, body, draw: off, now: 1 });
    assert.equal(r1.state, 'waiting');
    assert.deepEqual(waitingBackdrops(chat).map(w => w.record.body), [body]);
    assert.equal(currentBackdrop(chat), null);
    assert.match(waitNote('http://100.97.15.107:8295'), /Waiting for the image desk at 100\.97\.15\.107:8295\. It draws when the desk answers/);
    const on = async (address, b) => { sent.push(b); return { job: { id: 'j1' }, receipt: { model: 'zimage_turbo' }, pictureUrl: `${address}/api/desk/picture/j1` }; };
    const r2 = await sendBackdrop({ address: 'http://100.97.15.107:8295', message: m, body: r1.body, draw: on, now: 2 });
    assert.equal(r2.state, 'done');
    assert.equal(r2.askedAt, 1, 'the retry keeps when she tapped');
    assert.deepEqual(sent, [body, body], 'the retry sends the same request');
    assert.equal(waitingBackdrops(chat).length, 0);
    assert.equal(currentBackdrop(chat).record.pictureUrl, 'http://100.97.15.107:8295/api/desk/picture/j1');
});

test('a chat that reloads mid-draw: the job id is kept, the result lands on the live reply, and the desk draws once', async () => {
    const body = { source: 'ri', function: 'backdrop', request: { prompt: 'p' } };
    const old = { ...reply(), send_date: 'd1', mes: 'x' };
    let posts = 0;
    // The first send: the desk names the job, then the page reloads before the picture is done (the draw never returns).
    const stuck = async (address, b, { onNote }) => { posts++; onNote('Image desk: drawing now.', { id: 'j7', state: 'running' }); return new Promise(() => {}); };
    sendBackdrop({ address: 'http://desk', message: old, body, draw: stuck });
    await new Promise(r => setImmediate(r));
    assert.equal(backdropOf(old).jobId, 'j7');
    assert.equal(backdropOf(old).state, 'sent');
    // After the reload: new message objects with the saved record; the page resumes and follows j7.
    const fresh = structuredClone(old);
    const chat = [fresh];
    const followed = [];
    const follow = async (address, id) => { followed.push(id); return { job: { id }, pictureUrl: `${address}/api/desk/picture/${id}` }; };
    const r = await sendBackdrop({ address: 'http://desk', message: fresh, body: backdropOf(fresh).body, follow, draw: async () => { posts++; throw new Error('posted twice'); } });
    assert.deepEqual(followed, ['j7']);
    assert.equal(posts, 1, 'the desk got the job once');
    assert.equal(r.state, 'done');
    assert.equal(currentBackdrop(chat).record.pictureUrl, 'http://desk/api/desk/picture/j7');
});

test('the result goes to the reply as the chat holds it now, not to a stale copy', async () => {
    const stale = { ...reply(), send_date: 'd2' };
    const now = structuredClone(stale);
    const r = await sendBackdrop({ address: 'http://desk', message: stale, body: {}, live: () => now, draw: async () => ({ job: { id: 'j8' }, pictureUrl: 'http://desk/p/j8' }) });
    assert.equal(r.state, 'done');
    assert.equal(currentBackdrop([now]).record.pictureUrl, 'http://desk/p/j8');
});

test('a desk that restarted and lost the job: the request waits to be sent again', async () => {
    const m = reply();
    storeBackdrop(m, { state: 'sent', jobId: 'gone', body: { request: {} } });
    const r = await sendBackdrop({ address: 'http://desk', message: m, body: { request: {} }, follow: async () => { throw Object.assign(new Error('No such job.'), { status: 404 }); } });
    assert.equal(r.state, 'waiting');
    assert.equal(r.jobId, null);
});

test('a desk that answers with a refusal fails once, plainly, and does not retry', async () => {
    const m = reply();
    const r = await sendBackdrop({ address: 'http://desk', message: m, body: {}, draw: async () => { throw Object.assign(new Error('The job names no workflow.'), { status: 422 }); } });
    assert.equal(r.state, 'failed');
    assert.equal(waitingBackdrops([m]).length, 0);
});

test('the scrim keeps WCAG 2.2 AA for light and dark text over the worst pixel', () => {
    for (const text of [[220, 220, 210], [255, 255, 255], [20, 20, 20], [60, 60, 70]]) {
        const s = scrimFor(text);
        assert.ok(s.ratio >= 4.5, `${text} on ${s.colour} at ${s.alpha}: ${s.ratio.toFixed(2)}`);
    }
    assert.ok(contrast([255, 255, 255], [0, 0, 0]) > 20);
    // The test host's own colours on 30 November: body text, grey narration, orange quotes. Every one keeps 4.5:1.
    const host = [[220, 220, 210], [145, 145, 145], [225, 138, 36]];
    const s = scrimFor(host);
    assert.ok(s.ratio >= 4.5, `lowest ${s.ratio.toFixed(2)} at ${s.alpha}`);
    assert.ok(s.alpha > scrimFor([[220, 220, 210]]).alpha, 'the dimmer narration needs a darker scrim than the body text alone');
    // A dark picture: its lightest area sets the scrim, which can then be lighter and still keep 4.5:1.
    const pixels = new Uint8ClampedArray([30, 30, 40, 255, 180, 170, 150, 255, 10, 10, 10, 255]);
    const { lightest, darkest } = pictureExtremes(pixels);
    assert.deepEqual([lightest, darkest], [[180, 170, 150], [10, 10, 10]]);
    const fit = scrimFor(host, { lightest });
    assert.ok(fit.ratio >= 4.5 && fit.alpha < s.alpha, `picture-fit ${fit.alpha} (${fit.ratio.toFixed(2)}) against worst-case ${s.alpha}`);
});
