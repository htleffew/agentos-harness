import assert from 'node:assert/strict';
import { test } from 'node:test';
import { importPrivatePictureProfile, privatePictureProfile, withPrivatePictureProfile } from '../src/image/private-profile.js';
import { renderDeskSetup } from '../src/image/desk-client.js';
import { newSheet, resolve, sheetPeople } from '../src/image/sheets.js';
import { buildImagePrompt } from '../src/image/prompt-builder.js';
import { SHIPPED, privatePictureFixture, FIXTURE_CAST } from './image_fixtures.js';

test('the public profile has generic defaults and the local import restores the chosen pictures and wording', t => {
    const settings = {};
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: { roleplay_instructions: settings } }) };
    t.after(() => { delete globalThis.SillyTavern; });
    const sheet = letter => newSheet({ kind: 'character', name: `Subject ${letter}`, letter });

    assert.deepEqual(resolve(sheet('C')).photos, {});
    assert.equal(resolve(sheet('C')).lora, null);
    assert.deepEqual(SHIPPED.practice.herBody, {});
    for (const model of Object.values(SHIPPED.models)) {
        assert.ok(!Object.keys(model.loras || {}).some(key => /^character-[abc]$/.test(key)));
    }

    const imported = privatePictureFixture();
    importPrivatePictureProfile(settings, JSON.stringify(imported));
    assert.equal(resolve(sheet('C')).look, FIXTURE_CAST.C.look);
    assert.equal(resolve(sheet('C')).heightCm, FIXTURE_CAST.C.heightCm);
    assert.equal(resolve(sheet('C')).photos.body.file, FIXTURE_CAST.C.photos.body);

    const people = sheetPeople([sheet('B'), sheet('C')], {
        'Subject B': { outfit: 'a dark coat' },
        'Subject C': { outfit: 'a green cardigan' },
    });
    const request = buildImagePrompt({
        profiles: withPrivatePictureProfile(SHIPPED), model: 'krea2_turbo', job: 'interaction', people,
        scene: { place: 'a station platform' }, shot: { framing: 'medium', action: 'hugging each other' }, seed: 7,
    });
    assert.match(request.prompt, /rounded figure with a prominent bust and narrow shoulders/);
    assert.deepEqual(request.refs, [FIXTURE_CAST.B.photos.face, FIXTURE_CAST.C.photos.face]);

    const privateModel = withPrivatePictureProfile(SHIPPED).models.zimage_base;
    assert.equal(privateModel.loras['character-c'].file, imported.adapters.zimage_base['character-c'].file);
    assert.equal(SHIPPED.models.zimage_base.loras['character-c'], undefined);
});

test('an invalid local import leaves the previous profile in place', () => {
    const settings = {};
    const imported = privatePictureFixture();
    const before = importPrivatePictureProfile(settings, JSON.stringify(imported));
    imported.held.C.photos.face = '../outside.png';
    assert.throws(() => importPrivatePictureProfile(settings, JSON.stringify(imported)), /reference filename/);
    assert.equal(privatePictureProfile(settings), before);
    assert.throws(() => importPrivatePictureProfile(settings, '{"version":2}'), /Unsupported/);
});

test('the Image desk file control saves a valid profile and reports an invalid replacement', async () => {
    const settings = {};
    const doc = { createElement };
    function createElement(tag) {
        return {
            tag, ownerDocument: doc, children: [], attributes: {}, events: {},
            append(...children) { this.children.push(...children); },
            setAttribute(key, value) { this.attributes[key] = value; },
            addEventListener(type, listener) { this.events[type] = listener; },
        };
    }
    const body = doc.createElement('section');
    renderDeskSetup(body, { get: () => '', set: () => {} }, { privateConfig: {
        loaded: () => false,
        import: contents => importPrivatePictureProfile(settings, contents),
    } });
    const file = body.children.find(node => node.attributes.type === 'file');
    const choose = body.children.find(node => node.children.includes('Import a private picture profile'));
    const note = body.children.at(-1);
    let opened = false;
    file.click = () => { opened = true; };
    choose.events.click();
    assert.equal(opened, true);
    file.files = [{ text: async () => JSON.stringify(privatePictureFixture()) }];
    await file.events.change();
    assert.match(note.textContent, /Private picture profile saved/);
    assert.equal(file.value, '');
    const saved = privatePictureProfile(settings);
    file.files = [{ text: async () => '{"version":2}' }];
    await file.events.change();
    assert.match(note.textContent, /Unsupported private picture profile version/);
    assert.equal(privatePictureProfile(settings), saved);
});
