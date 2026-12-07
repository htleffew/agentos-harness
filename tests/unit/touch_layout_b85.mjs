// B85: the touch layout guard reads a page that has no stylesheet list (a node test), skips a sheet that has
// not changed since its last walk, and forgets the rules of a stylesheet that left the page.
import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.dispatchEvent = () => true;

const { applyTouchLayout, phoneBreakpoint, touchMedia } = await import('../../src/ui/touch-layout.js');

function mediaRule(text, kids = []) {
    let value = text;
    const rule = {
        cssRules: kids,
        writes: 0,
        parentStyleSheet: null,
        media: {
            get mediaText() { return value; },
            set mediaText(next) { value = next; rule.writes += 1; },
        },
    };
    return rule;
}

function sheet(rules, { text = 'x'.repeat(8), href = '' } = {}) {
    const owner = { textContent: text };
    const made = { cssRules: rules, ownerNode: owner, href };
    for (const rule of rules) rule.parentStyleSheet = made;
    return made;
}

const page = (...sheets) => ({ styleSheets: sheets, documentElement: { dataset: {} } });
// The module keeps one page's rules; each test starts from a page with nothing rewritten.
const reset = () => { applyTouchLayout(false, {}); };

test('a page without a stylesheet list does not throw', () => {
    reset();
    assert.equal(applyTouchLayout(true, {}), 0);
    assert.equal(applyTouchLayout(true, { styleSheets: undefined }), 0);
    assert.equal(applyTouchLayout(false, {}), 0);
    assert.equal(phoneBreakpoint({}), 1000);
});

test('a phone rule gains the touch copy, and an unchanged sheet is skipped', () => {
    reset();
    const rule = mediaRule('(max-width: 1000px)');
    const s = sheet([rule]);
    const doc = page(s);
    assert.equal(applyTouchLayout(true, doc), 1);
    assert.match(rule.media.mediaText, /\(pointer: coarse\)/);
    const writes = rule.writes;
    assert.equal(applyTouchLayout(true, doc), 0, 'the second pass walks nothing');
    assert.equal(rule.writes, writes, 'the rule was not written again');
});

test('a style whose text changed is walked again and only its new rule is written', () => {
    reset();
    const first = mediaRule('(max-width: 1000px)');
    const s = sheet([first]);
    const doc = page(s);
    applyTouchLayout(true, doc);
    const second = mediaRule('(min-width: 1001px)');
    s.ownerNode.textContent = 'x'.repeat(9);
    s.cssRules.push(second);
    second.parentStyleSheet = s;
    assert.equal(applyTouchLayout(true, doc), 1);
    assert.match(second.media.mediaText, /and \(not \(pointer: coarse\)\)/);
});

test('a stylesheet that left the page is dropped, and the rest restore in one pass', () => {
    reset();
    const kept = mediaRule('(max-width: 1000px)');
    const gone = mediaRule('(max-width: 1000px)');
    const s = sheet([kept]);
    const goneSheet = sheet([gone]);
    const doc = page(s, goneSheet);
    applyTouchLayout(true, doc);
    assert.match(gone.media.mediaText, /\(pointer: coarse\)/);

    doc.styleSheets = [s];
    applyTouchLayout(true, doc);
    assert.equal(gone.media.mediaText, '(max-width: 1000px)', 'the dead rule was put back with its sheet');

    assert.equal(applyTouchLayout(false, doc), 1, 'only the live sheet still holds a rewritten rule');
    assert.equal(kept.media.mediaText, '(max-width: 1000px)');
});

test('the breakpoint comes from SillyTavern mobile-styles when it is there', () => {
    reset();
    const rule = mediaRule('(max-width: 900px)');
    const mobile = sheet([rule], { href: 'http://localhost/css/mobile-styles.css?v=1' });
    assert.equal(phoneBreakpoint(page(mobile)), 900);
    assert.equal(touchMedia('(max-width: 900px)', 900), '(max-width: 900px), (pointer: coarse)');
});
