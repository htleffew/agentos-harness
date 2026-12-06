import { onPhone } from '../src/st.js';
// IG3: the extension's route to the image desk. Run with: node --test tests/t_desk_client.js
// A fake desk on 127.0.0.1 stands in for the desktop app, so no picture is drawn and nothing leaves this machine.
// The profile below is invented for the test, in the shape of src/image/model-profiles.json (IG8).
import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import net from 'node:net';
import { copyVariationsToDesk, deskAddress, deskJob, drawOnDesk, followOnDesk, phoneVariations, profileHash, profileMismatches, previewOnDesk, renderDeskSetup, syncDeskProfile, testDesk, unreachableWords, waitingNote } from '../src/image/desk-client.js';
import { readFileSync } from 'node:fs';
import { buildImagePrompt, reviseImagePrompt } from '../src/image/prompt-builder.js';
import { routeLoras } from '../src/image/lora-routing.js';
import { fixtureProfiles } from './image_fixtures.js';

const PROFILES = {
    models: {
        zimage_turbo: {
            label: 'Z-Image Turbo', family: 'zimage', jobs: ['new_person'],
            settings: { unet: 'z_image_turbo_bf16.safetensors', steps: 8, cfg: 1.0, sampler: 'res_multistep', scheduler: 'simple', shift: 3.0 },
            negative: '', references: { max: 0 },
            sizes: { square: [1024, 1024], portrait: [768, 1344], landscape: [1344, 1024], cinema: [1344, 768] }, fullBodySizes: { portrait: [1152, 2048] },
        },
        flux3: {
            label: 'FLUX 3 full', family: 'flux3', jobs: ['interaction'],
            settings: { unet: 'flux3-image-klein-base-int8-convrot.safetensors', steps: 50, cfg: 3.5, sampler: 'euler', scheduler: 'simple' },
            negative: 'blurry', references: { max: 4 }, sizes: { landscape: [1344, 1024] },
        },
    },
};
const built = (over = {}) => ({
    model: 'zimage_turbo', job: 'new_person', prompt: 'Photograph, natural light. A woman in her thirties with short dark hair, reading on a bench.', negative: null,
    settings: { ...PROFILES.models.zimage_turbo.settings }, width: 1344, height: 768, refs: [], slots: [], upsample: null, boxes: null, layout: null, loras: [],
    summary: 'medium shot of P1, reading', profileHash: profileHash(PROFILES.models.zimage_turbo), ...over,
});

const listen = handler => new Promise(resolve => { const s = http.createServer(handler).listen(0, '127.0.0.1', () => resolve(s)); });
const readBody = req => new Promise(r => { let b = ''; req.on('data', c => { b += c; }); req.on('end', () => r(JSON.parse(b || '{}'))); });
const freePort = () => new Promise(resolve => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });

/** A desk whose card another session holds for `waitPolls` polls, then draws. */
async function fakeDesk({ waitPolls = 2, held = true } = {}) {
    const seen = [];
    let polls = 0, job = null;
    const server = await listen(async (req, res) => {
        const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
        const url = new URL(req.url, 'http://x');
        if (url.pathname === '/api/desk/ping') return send(200, { desk: true });
        if (url.pathname === '/api/desk/card') return send(200, held ? { held: true, holders: [{ session: 'aitk', words: 'aitk (training), holding it for 12 min' }] } : { held: false, holders: [] });
        if (url.pathname === '/api/desk/jobs' && req.method === 'POST') {
            const body = await readBody(req);
            seen.push(body);
            job = { id: '20261129-abc123', state: held ? 'waiting' : 'queued', note: held ? 'Waiting for the graphics card. aitk (training), holding it for 12 min.' : 'Next on the card.' };
            return send(202, job);
        }
        if (url.pathname === `/api/desk/jobs/${job?.id}`) {
            polls++;
            if (polls < waitPolls) return send(200, job);
            if (polls === waitPolls) return send(200, { ...job, state: 'running', note: 'Drawing now.' });
            return send(200, { ...job, state: 'done', note: 'Done.', files: [{}], receipt: { recipe: { id: 'backdrop-zimage-turbo' }, promptAsSent: seen[0].request.prompt, seed: seen[0].seed } });
        }
        send(404, { error: 'no' });
    });
    return { server, seen, base: `http://127.0.0.1:${server.address().port}` };
}

test('the desk address is normalised and a bad one refused in plain words', () => {
    assert.equal(deskAddress('100.64.0.1'), 'http://100.64.0.1:8295');
    assert.equal(deskAddress(' http://100.64.0.1:8295/ '), 'http://100.64.0.1:8295');
    assert.equal(deskAddress('100.64.0.1:9000'), 'http://100.64.0.1:9000');
    assert.equal(deskAddress(''), null);
    assert.throws(() => deskAddress('ftp://100.64.0.1'), /starts with http/);
});

test("RI's request matches the profile, and a request that drifts from it is not sent", () => {
    assert.deepEqual(profileMismatches(built(), PROFILES), []);
    const body = deskJob(built(), { fn: 'new-character', seed: 7, profiles: PROFILES });
    assert.equal(body.source, 'ri');
    assert.equal(body.function, 'new-character');
    assert.equal(body.seed, 7);
    assert.deepEqual(body.request.settings, PROFILES.models.zimage_turbo.settings);
    assert.equal(body.request.prompt, built().prompt);
    assert.equal(body.request.profileHash, profileHash(PROFILES.models.zimage_turbo));
    assert.match(profileMismatches(built({ settings: { ...PROFILES.models.zimage_turbo.settings, steps: 20 } }), PROFILES)[0], /steps is 20; the profile says 8/);
    // A saved variation that changes a setting is the request it means to be (it was refused before, so every picture failed).
    assert.deepEqual(profileMismatches(built({ settings: { ...PROFILES.models.zimage_turbo.settings, steps: 20 }, template: { settings: { steps: 20 } } }), PROFILES), []);
    assert.match(profileMismatches(built({ width: 1000 }), PROFILES)[0], /Size 1000x768/);
    assert.match(profileMismatches(built({ negative: 'blurry' }), PROFILES)[0], /negative/);
    assert.match(profileMismatches(built({ profileHash: 'deadbeef' }), PROFILES)[0], /another version of the profile/);
    // CFG above 1 uses the profile's negative; at CFG 1 none is sent
    const flux = { model: 'flux3', job: 'interaction', settings: { ...PROFILES.models.flux3.settings }, width: 1344, height: 1024, negative: 'blurry', refs: ['a.png', 'b.png'], profileHash: profileHash(PROFILES.models.flux3) };
    assert.deepEqual(profileMismatches(flux, PROFILES), []);
    assert.match(profileMismatches({ ...flux, refs: ['1', '2', '3', '4', '5'] }, PROFILES)[0], /takes 4 reference pictures/);
    assert.throws(() => deskJob(built({ settings: {} }), { fn: 'backdrop', profiles: PROFILES }), /does not match its model profile/);
    assert.throws(() => deskJob(built()), /names the extension function/);
});

test("a request from IG8's builder on the shipped model-profiles.json matches its profile", async () => {
    const fs = await import('node:fs');
    const { buildImagePrompt } = await import('../src/image/prompt-builder.js');
    const profiles = JSON.parse(fs.readFileSync(new URL('../src/image/model-profiles.json', import.meta.url), 'utf8'));
    const person = { name: 'Mara Quill', noun: 'woman', sex: 'female', look: 'a woman in her thirties with short dark hair and brown eyes', heightCm: 165, outfit: 'a grey wool coat', doing: 'reading on a bench', refs: [] };
    const scene = { place: 'a city park', time: 'evening', weather: 'clear' };
    for (const model of Object.keys(profiles.models).filter(m => profiles.models[m].jobs.includes('new_person'))) {
        const built = buildImagePrompt({ profiles, model, job: 'new_person', scene, people: [person], shot: { framing: 'medium' } });
        assert.deepEqual(profileMismatches(built, profiles), [], model);
        const body = deskJob(built, { fn: 'new-character', seed: 3, profiles });
        assert.equal(body.request.prompt, built.prompt);
        assert.deepEqual(body.request.settings, built.settings);
    }
});

test('a busy desk produces the waiting note, then the picture arrives with its receipt', async () => {
    const d = await fakeDesk({ waitPolls: 3 });
    try {
        const notes = [];
        const r = await drawOnDesk(d.base, deskJob(built(), { fn: 'backdrop', seed: 9, profiles: PROFILES }), { pollMs: 10, onNote: w => notes.push(w) });
        assert.deepEqual(notes, ['Image desk: Waiting for the graphics card. aitk (training), holding it for 12 min.', 'Image desk: drawing now.', '']);
        assert.equal(d.seen.length, 1, 'one job sent');
        assert.equal(d.seen[0].function, 'backdrop');
        assert.equal(r.receipt.promptAsSent, built().prompt);
        assert.equal(r.receipt.seed, 9);
        assert.equal(r.pictureUrl, `${d.base}/api/desk/picture/20261129-abc123`);
        const t = await testDesk(d.base);
        assert.equal(t.ok, true);
        assert.equal(t.words, 'The image desk answered. The graphics card is busy: aitk (training), holding it for 12 min.');
        assert.equal(waitingNote({ state: 'queued', note: 'In the desk\'s queue, 2 jobs ahead.' }), 'Image desk: In the desk\'s queue, 2 jobs ahead.');
    } finally { d.server.close(); }
});

test('the first Desk response supplies its job id even when the picture is already finished', async () => {
    const view = { id: 'already-drawn', state: 'done', receipt: { graphHash: 'graph' } };
    const seen = [];
    const result = await followOnDesk('http://127.0.0.1:8295', view.id, {
        view, onNote: (words, status) => seen.push([words, status.id]),
        fetchImpl: () => assert.fail('a finished job needs no polling'),
    });
    assert.deepEqual(seen, [['', view.id]]);
    assert.equal(result.receipt.graphHash, 'graph');
});

test('an unreachable desk fails at once with a plain message', async () => {
    const port = await freePort();
    const base = `http://127.0.0.1:${port}`;
    const started = Date.now();
    await assert.rejects(drawOnDesk(base, deskJob(built(), { fn: 'backdrop' }), { pollMs: 10 }),
        err => err.unreachable === true && err.message === `The image desk at 127.0.0.1:${port} did not answer. Check that Tailscale is running on this phone and the desk is running on the PC.`);
    assert.ok(Date.now() - started < 5000);
    const t = await testDesk(base);
    assert.equal(t.ok, false);
    assert.match(t.words, /did not answer/);
    assert.equal((await testDesk('')).words, 'Type the desk\'s address first.');
    assert.match(unreachableWords('http://100.64.0.1:8295', { name: 'TimeoutError' }), /did not answer in time/);
    await assert.rejects(drawOnDesk('', {}), /Setup, Connections, Image desk/);
});

test('a refused prompt comes back with the desk\'s own words', async () => {
    const server = await listen((req, res) => { res.writeHead(422, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'The prompt uses "tattoos", outside the desk wording rules.' })); });
    try {
        await assert.rejects(drawOnDesk(`http://127.0.0.1:${server.address().port}`, deskJob(built(), { fn: 'backdrop' })), /uses "tattoos"/);
    } finally { server.close(); }
});

test('a job names the function the builder was asked for, so the desk can apply the variation chosen for it', () => {
    assert.equal(deskJob(built({ functionId: 'one_known' })).function, 'one_known');
    assert.equal(deskJob(built({ functionId: 'one_known' }), { fn: 'backdrop' }).function, 'backdrop', 'a caller may name another');
    const loras = [{ person: 'p1', id: 'character-a', trigger: 'fixture_a', file: 'fictional_a_portrait.safetensors', strength: 1 }];
    assert.deepEqual(deskJob(built({ functionId: 'one_known', loras })).request.loras, loras, 'the LoRA the desk maps by goes with it');
});

test("the phone's variations go to the desk once, folded with their ancestors, and the desk's answer comes back", async () => {
    const profiles = { models: { zimage_turbo: { family: 'zimage', jobs: ['new_person'] } }, templates: { families: { zimage: { new_person: { parts: { main: '{people} in {place}.', backdrop: 'a plain wall' } } } } } };
    const state = { templates: {}, variations: {
        v1: { id: 'v1', name: 'Warmer', parent: 'default', model: 'zimage_turbo', job: 'new_person', parts: { main: '{people} in {place}, warm light.' }, settings: { steps: 10 }, functions: ['new_person'] },
        v2: { id: 'v2', name: 'Warmer, closer', parent: 'v1', model: 'zimage_turbo', job: 'new_person', parts: { backdrop: 'a brick wall' }, settings: {}, functions: [] },
    } };
    const list = phoneVariations(state, profiles);
    assert.deepEqual(list.map(v => [v.id, v.family, v.functions]), [['v1', 'zimage', ['new_person']], ['v2', 'zimage', []]]);
    assert.deepEqual(list[1].parts, { main: '{people} in {place}, warm light.', backdrop: 'a brick wall' }, 'a child carries its parent\'s wording');
    assert.deepEqual(list[1].settings, { steps: 10 });
    assert.deepEqual(phoneVariations(state, profiles, { done: ['v1'] }).map(v => v.id), ['v2'], 'one already copied is left out');
    const seen = [];
    const server = await listen(async (req, res) => {
        seen.push({ url: req.url, method: req.method, body: await readBody(req) });
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ imported: [{ id: 'v1', name: 'Warmer', words: 'Copied.' }], skipped: [] }));
    });
    try {
        const r = await copyVariationsToDesk(`http://127.0.0.1:${server.address().port}`, list);
        assert.deepEqual([seen[0].method, seen[0].url, seen[0].body.variations.length], ['POST', '/api/desk/variations/import', 2]);
        assert.equal(r.imported[0].words, 'Copied.');
    } finally { server.close(); }
    await assert.rejects(copyVariationsToDesk('', list), /Setup, Connections, Image desk/);
});

test('no string the desk client shows carries a dash or an emoji', async () => {
    const src = (await import('node:fs')).readFileSync(new URL('../src/image/desk-client.js', import.meta.url), 'utf8');
    assert.equal(/[–—]/.test(src), false);
    assert.equal(/\p{Extended_Pictographic}/u.test(src), false);
});

// ---------- story names and the structured scene travel with each job (IG3d) ----------

test('Image desk labels and connection help fit the device', () => {
    const createElement = tag => ({ tag, attrs: {}, children: [], setAttribute(name, value) { this.attrs[name] = value; },
        append(...nodes) { this.children.push(...nodes); }, addEventListener() {} });
    for (const nav of [{ userAgent: 'Windows NT' }, { userAgent: 'Android' }, { userAgentData: { mobile: true } }]) {
        const body = createElement('div');
        body.ownerDocument = { createElement };
        const mobile = onPhone(nav);
        assert.equal(mobile, nav.userAgent !== 'Windows NT');
        const { input } = renderDeskSetup(body, { get: () => '' }, { mobile, phone: { list: () => [{ name: 'Saved look' }] } });
        const [label, help] = body.children;
        assert.equal(label.attrs.for, input.attrs.id);
        assert.equal(label.attrs.class, 'ri-label');
        assert.equal(input.attrs['aria-describedby'], help.attrs.id);
        assert.equal(help.attrs.class, 'ri-hint');
        assert.match(help.textContent, mobile ? /Tailscale address/ : /http:\/\/127\.0\.0\.1:8295/);
        assert.doesNotMatch(help.textContent, mobile ? /127\.0\.0\.1/ : /Tailscale|TauriTavern/);
        assert.equal(body.children[4].textContent, mobile ? 'Variations saved on this phone' : 'Variations saved on this computer');
    }
});

// ---------- story names and the structured scene travel with each job (IG3d) ----------

const REAL = fixtureProfiles(JSON.parse(readFileSync(new URL('../src/image/model-profiles.json', import.meta.url), 'utf8')));
const MIRA = { name: 'Mira Vance', aliases: ['Mira'], noun: 'the woman', sex: 'female', heightCm: 165, lora: 'character-c', makeup: 'none',
    look: 'a woman in her late twenties, dark brown eyes, straight black hair to the shoulders', outfit: 'a dark green wool coat', position: 'left' };
const OREN = { name: 'Oren Vesk', aliases: ['Oren'], noun: 'the man', sex: 'male', heightCm: 188,
    look: 'a man in his early forties, grey-blue eyes, short dark brown hair', outfit: 'a navy leather jacket' };
const hug = () => buildImagePrompt({ profiles: REAL, model: 'zimage_turbo', job: 'interaction', functionId: 'interaction', people: [MIRA, OREN],
    scene: { place: 'a train platform', time: 'evening', properNouns: ['Valmora'], style: ['cinematic'] }, shot: { action: 'in a close warm hug' } });

test('a phone job sends the story names, also after she edits the prompt, so the desk can warn on one', () => {
    const b = hug();
    assert.ok(!JSON.stringify(b).includes('Mira'), 'the names stay off the JSON form of the request');
    const names = ['Mira Vance', 'Mira', 'Oren Vesk', 'Oren', 'Valmora'];
    assert.deepEqual([...deskJob(b, { profiles: REAL }).request.names].sort(), [...names].sort());
    const edited = reviseImagePrompt(b, `${b.prompt} Mira smiles.`);
    assert.deepEqual([...deskJob(edited).request.names].sort(), [...names].sort(), 'an edited prompt keeps its story names');
    assert.equal(deskJob(edited).request.prompt.endsWith('Mira smiles.'), true);
    assert.deepEqual(deskJob(built({ functionId: 'backdrop' })).request.names, [], 'a request with no people sends an empty list');
    assert.deepEqual(deskJob(built({ functionId: 'backdrop' }), { names: ['Valmora', '', 'Valmora'] }).request.names, ['Valmora'], 'a caller may pass the names');
});

test('a phone job sends the structured scene in the shape LoRA routing reads, with no story name in it', () => {
    const { scene } = deskJob(hug()).request;
    assert.equal(JSON.stringify(scene).match(/Mira|Oren|Valmora/), null);
    assert.deepEqual(scene.people.map(p => [p.id, p.character, p.lora, p.sex, p.makeup, p.region.where]),
        [['the woman', 'character-c', 'fictional_c_portrait.safetensors', 'female', 'none', 'on the left'], ['the man', null, null, 'male', '', 'on the right']]);
    assert.match(scene.people[1].outfit, /leather/);
    assert.equal(scene.shot, 'medium');
    assert.match(scene.action, /hug/);
    assert.deepEqual(scene.style, ['cinematic']);
    // The scene goes straight into routeLoras: her character LoRA on her, a rule on the action, a rule on what he wears.
    const cards = [
        { id: 'fictional_c_portrait.safetensors', file: 'fictional_c_portrait.safetensors', family: 'zimage', scope: 'person', strength: 1, triggers: ['fixture_c'] },
        { id: 'film', file: 'film.safetensors', family: 'zimage', scope: 'global', strength: 0.6, triggers: [] },
        { id: 'leather', file: 'leather.safetensors', family: 'zimage', scope: 'person', strength: 0.8, triggers: [] },
    ];
    const rules = [{ id: 'cinematic-film', if: { style: 'cinematic', action: 'hug' }, then: { add: 'film', to: 'picture' } },
        { id: 'leather-detail', if: { outfit: 'leather' }, then: { add: 'leather', to: 'person' } }];
    const plan = routeLoras({ scene, cards, rules, model: { id: 'zimage_turbo', family: 'zimage' } });
    assert.equal(plan.ok, true);
    assert.deepEqual(plan.global.map(g => g.card), ['film']);
    assert.deepEqual(plan.people.map(p => [p.id, p.loras.map(l => l.card)]), [['the woman', ['fictional_c_portrait.safetensors']], ['the man', ['leather']]]);
    assert.equal(deskJob(built({ functionId: 'backdrop' })).request.scene, null, 'a request with no scene sends none');
});

test('the phone reads the picture profile from the desk, keeps it ten minutes, and keeps the saved one when the desk has none', async () => {
    const profile = { version: 1, held: { B: { noun: 'man', sex: 'male', look: 'a man in his thirties', lora: 'character-b' } }, body: {}, adultMale: [],
        adapters: { krea2_turbo: { 'character-b': { file: 'invented_b.safetensors', strength: 1, trigger: 'inventedb' } } } };
    const calls = [];
    let answer = () => new Response(JSON.stringify(profile), { status: 200, headers: { 'content-type': 'application/json' } });
    const fetchImpl = async url => { calls.push(String(url)); return answer(); };
    const settings = {};
    let saves = 0;
    const first = await syncDeskProfile('100.64.0.1', { settings, save: () => saves++, fetchImpl, now: 1000 });
    assert.equal(first.ok, true);
    assert.equal(first.fetched, true);
    assert.deepEqual(calls, ['http://100.64.0.1:8295/api/desk/picture-profile']);
    assert.equal(settings.imagePrivateProfile.held.B.look, 'a man in his thirties');
    assert.equal(settings.imagePrivateProfile.adapters.krea2_turbo['character-b'].trigger, 'inventedb');
    assert.equal(saves, 1);
    const again = await syncDeskProfile('100.64.0.1', { settings, fetchImpl, now: 1000 + 60000 });
    assert.equal(again.fetched, false);
    assert.equal(calls.length, 1);
    answer = () => new Response(JSON.stringify({ error: 'This desk has no picture profile.' }), { status: 404, headers: { 'content-type': 'application/json' } });
    const gone = await syncDeskProfile('100.64.0.1', { settings, fetchImpl, now: 1000 + 11 * 60000 });
    assert.equal(gone.ok, false);
    assert.match(gone.words, /no picture profile/);
    assert.equal(settings.imagePrivateProfile.held.B.look, 'a man in his thirties');
});

test('a preview asks the desk what it would draw and brings back its workflow and words', async () => {
    const seen = [];
    const server = await listen(async (req, res) => {
        seen.push({ url: req.url, method: req.method, body: await readBody(req) });
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ state: 'preview', recipeName: 'Character C - one person', prompt: 'This person, fixture_c woman, reading.' }));
    });
    try {
        const body = deskJob(built({ functionId: 'one_known' }), { seed: 4 });
        const r = await previewOnDesk(`http://127.0.0.1:${server.address().port}`, body);
        assert.deepEqual([seen[0].method, seen[0].url, seen[0].body.function], ['POST', '/api/desk/preview', 'one_known']);
        assert.equal(r.recipeName, 'Character C - one person');
        assert.equal(r.prompt, 'This person, fixture_c woman, reading.');
    } finally { server.close(); }
    await assert.rejects(previewOnDesk('', {}), /Setup, Connections, Image desk/);
});
