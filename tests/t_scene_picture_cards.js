// Several pictures on one reply, on the page (her words of 5 December: drawing an image on a response must not replace an
// existing image): one card per picture under the reply in number order, and Hide and Delete act on their own picture.
// A small stand-in for the page's DOM runs renderCards in node. Made-up chat only.
// Run with: node --test tests/t_scene_picture_cards.js
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderCards } from '../src/image/scene-picture-page.js';
import { pictureOf, picturesOf, storePicture, targetOf } from '../src/image/scene-picture.js';

class FakeNode {
    constructor() { this.parent = null; }
    remove() { if (this.parent) { this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; } }
    after(node) { const p = this.parent; node.remove(); p.children.splice(p.children.indexOf(this) + 1, 0, node); node.parent = p; }
    replaceWith(node) { if (this.parent) { this.after(node); this.remove(); } }
}
class FakeText extends FakeNode {
    constructor(text) { super(); this.text = String(text); }
    get innerText() { return this.text; }
}
class FakeElement extends FakeNode {
    constructor(tag) { super(); this.tagName = tag.toUpperCase(); this.children = []; this.attrs = {}; this.dataset = {}; this.style = {}; this.className = ''; this.listeners = {}; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    appendChild(kid) { kid.remove(); this.children.push(kid); kid.parent = this; return kid; }
    // As the DOM does, anything that is not a node goes in as text.
    append(...kids) { for (const kid of kids) this.appendChild(kid instanceof FakeNode ? kid : new FakeText(kid)); }
    get innerText() { return this.children.map(c => c.innerText).join(' '); }
    descendants() { return this.children.flatMap(c => (c instanceof FakeElement ? [c, ...c.descendants()] : [])); }
    querySelectorAll(sel) { const cls = sel.replace(/^:scope\s+/, '').replace(/^\./, ''); return this.descendants().filter(e => e.className.split(/\s+/).includes(cls)); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    click() { for (const fn of this.listeners.click || []) fn({ target: this }); }
}

const cardsOf = node => node.querySelectorAll(':scope .ri-picture-card');
const button = (card, label) => card.descendants().find(e => e.tagName === 'BUTTON' && e.innerText === label);
const settle = () => new Promise(resolve => setImmediate(resolve));

test('a reply with two pictures shows two cards in number order, and Hide and Delete act on their own picture', async t => {
    const text = 'They met at the docks.';
    const message = { mes: text, send_date: 'cards-fixture', swipes: [text], swipe_id: 0, swipe_info: [{ extra: {} }], extra: {} };
    const host = { chat: [{ is_user: true, mes: 'Hello.' }, message], chatMetadata: {}, extensionSettings: {}, getCurrentChatId: () => 'throwaway-cards',
        saveChat: async () => {}, callGenericPopup: async () => 1, POPUP_TYPE: { CONFIRM: 2 }, POPUP_RESULT: { AFFIRMATIVE: 1 } };
    const node = new FakeElement('div');
    node.setAttribute('mesid', '1');
    const mesText = new FakeElement('div');
    mesText.className = 'mes_text';
    node.append(mesText);
    globalThis.Node = FakeNode;
    globalThis.SillyTavern = { getContext: () => host };
    globalThis.document = { getElementById: () => ({}), createElement: tag => new FakeElement(tag), createTextNode: s => new FakeText(s),
        querySelectorAll: sel => (sel === '#chat .mes[mesid]' ? [node] : []), querySelector: () => null };
    t.mock.method(globalThis, 'fetch', async () => { throw new Error('no desk in this test'); });
    t.after(() => { delete globalThis.document; delete globalThis.SillyTavern; delete globalThis.Node; });

    storePicture(message, { target: targetOf(message), number: 1, state: 'done', pictureUrl: 'http://desk/1', pov: 'third' });
    renderCards();
    const [first] = cardsOf(node);
    assert.equal(cardsOf(node).length, 1);
    assert.equal(first.getAttribute('data-ri-picture-number'), '1');

    // A second picture drawing while the first is shown (her ask of 5 December): no card for it under the reply; the
    // Picture pin lists it with its note and Cancel.
    storePicture(message, { target: targetOf(message), number: 2, state: 'framing', pov: 'third' });
    renderCards();
    await settle();
    let cards = cardsOf(node);
    assert.deepEqual(cards.map(c => c.getAttribute('data-ri-picture-number')), ['1'], 'a picture on its way has no card');
    assert.equal(cards[0], first, 'the first card is not rebuilt');
    const { barPicture } = await import('../src/ui/composer-bar.js');
    assert.deepEqual(barPicture().drawing.map(x => [x.label, x.note]), [['Picture 2', 'Working out the shot.']]);

    storePicture(message, { ...pictureOf(message, 2), state: 'done', pictureUrl: 'http://desk/2' });
    renderCards();
    await settle();
    cards = cardsOf(node);
    assert.deepEqual(node.children.map(c => c === mesText ? 'text' : c.getAttribute('data-ri-picture-number')), ['text', '1', '2'], 'under the reply text, in number order');
    assert.equal(barPicture(), null, 'the pin has nothing to list once it is drawn');


    button(cards[0], 'Hide').click();
    await settle();
    assert.deepEqual(picturesOf(message).map(r => !!r.collapsed), [true, false], 'Hide folds picture 1 only');
    cards = cardsOf(node);
    assert.match(cards[0].innerText, /Picture 1 is hidden/);
    assert.doesNotMatch(cards[1].innerText, /hidden/);

    button(cards[1], 'Delete').click();
    await settle();
    assert.deepEqual(picturesOf(message).map(r => r.number), [1], 'Delete takes picture 2 only');
    assert.deepEqual(message.swipe_info[0].extra.ri_picture.map(r => r.number), [1]);
    cards = cardsOf(node);
    assert.deepEqual(cards.map(c => c.getAttribute('data-ri-picture-number')), ['1']);

    // Cancel on the pin's list takes the picture off the reply; a late answer for it would be newer-dated out.
    storePicture(message, { target: targetOf(message), number: 3, state: 'sent', pov: 'third', askedAt: 1 });
    renderCards();
    await settle();
    await barPicture().drawing[0].cancel();
    await settle();
    assert.equal(pictureOf(message, 3).state, 'dismissed');
    assert.ok(pictureOf(message, 3).askedAt > 1, 'the cancel is newer than the job it stops');
    assert.equal(barPicture(), null);
    assert.deepEqual(cardsOf(node).map(c => c.getAttribute('data-ri-picture-number')), ['1']);
});
