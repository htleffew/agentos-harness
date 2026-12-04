import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const flows = new Map();
globalThis.getComputedStyle = node => ({ overflowY: flows.get(node) || 'visible' });
const { scrollParent, keepOuterScroll } = await import('../../src/ui/dom.js');

function tree() {
    const drawer = { scrollHeight: 2000, clientHeight: 600, scrollTop: 900, isConnected: true, parentElement: null };
    const column = { scrollHeight: 2000, clientHeight: 2000, scrollTop: 0, isConnected: true, parentElement: drawer };
    const root = { parentElement: column };
    flows.set(drawer, 'auto');
    flows.set(column, 'auto');
    return { drawer, root };
}

test('the outer scroller is the nearest ancestor that really scrolls', () => {
    const { drawer, root } = tree();
    assert.equal(scrollParent(root), drawer);
    assert.equal(scrollParent({ parentElement: null }), null);
});

test('a redraw that throws the drawer to the top is put back, and her own scrolling afterward is left alone', () => {
    const { drawer, root } = tree();
    const restore = keepOuterScroll(root);
    drawer.scrollTop = 0;
    restore();
    assert.equal(drawer.scrollTop, 900);
    drawer.scrollTop = 1200;
    restore({ onlyFromTop: true });
    assert.equal(drawer.scrollTop, 1200);
    drawer.scrollTop = 0;
    restore({ onlyFromTop: true });
    assert.equal(drawer.scrollTop, 900);
});

test('render keeps the outer scroll when the same page is redrawn', () => {
    const panel = readFileSync(new URL('../../src/ui/panel.js', import.meta.url), 'utf8');
    assert.match(panel, /const outer=unchanged && keepOuterScroll\(app\.root\);/);
    assert.match(panel, /outer\(\{ onlyFromTop: true \}\)/);
});
