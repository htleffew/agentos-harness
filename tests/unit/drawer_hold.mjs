// B88: a tap on Catch up this chat or Rebuild from all chat history must not close the Extensions drawer.
//
// The menu lives in the Extensions drawer. SillyTavern and TauriTavern close every open drawer on a
// `touchstart` or `mousedown` whose target has no `.openDrawer` ancestor (script.js,
// `$('html').on('touchstart mousedown')`). Both buttons open a memory Generate sheet first, and that sheet is
// appended to document.body, outside the drawer. So the tap that actually starts Catch up or Rebuild is a tap on
// the sheet's Generate button: the host read it as an outside tap and closed the drawer under the sheet. No
// feedback reached her, because the status line was drawn on a page that had just been closed.
//
// The fix is holdOpenDrawer in src/ui/dom.js: the body-level sheet stops the drawer-closing events at itself, so
// the host never sees them. The host's capture handlers and the sheet's own listeners still run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

class Element {
    constructor(tag, classes = []) {
        this.tagName = tag.toUpperCase();
        this.classes = new Set(classes);
        this.children = [];
        this.parentElement = null;
        this.listeners = [];
    }
    get classList() {
        const classes = this.classes;
        return {
            contains: name => classes.has(name),
            add: name => classes.add(name),
            remove: name => classes.delete(name),
            toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
        };
    }
    appendChild(node) { node.parentElement = this; this.children.push(node); return node; }
    removeChild(node) {
        const at = this.children.indexOf(node);
        if (at >= 0) this.children.splice(at, 1);
        node.parentElement = null;
        return node;
    }
    addEventListener(type, fn, capture = false) { this.listeners.push({ type, fn, capture }); }
    matches(selector) {
        if (selector.startsWith('.')) return this.classes.has(selector.slice(1));
        return this.tagName === selector.toUpperCase();
    }
    closest(selector) {
        for (let node = this; node; node = node.parentElement) if (node.matches(selector)) return node;
        return null;
    }
    contains(node) {
        for (let at = node; at; at = at.parentElement) if (at === this) return true;
        return false;
    }
    get isConnected() {
        let node = this;
        while (node.parentElement) node = node.parentElement;
        return node === document;
    }
}

/** Dispatch a bubbling event the way the browser does: document capture down, then target up. */
function dispatch(target, type) {
    const event = { type, target, stopped: false, stopPropagation() { this.stopped = true; } };
    const path = [];
    for (let node = target; node; node = node.parentElement) path.push(node);
    for (const node of [...path].reverse()) {
        for (const listener of node.listeners) {
            if (listener.type === type && listener.capture) listener.fn.call(node, event);
        }
    }
    for (const node of path) {
        for (const listener of node.listeners) {
            if (listener.type === type && !listener.capture) listener.fn.call(node, event);
        }
        if (event.stopped) break;
    }
    return event;
}

const document = new Element('document');
const html = document.appendChild(new Element('html'));
const body = html.appendChild(new Element('body'));
document.documentElement = html;
globalThis.document ??= document;

const { holdOpenDrawer } = await import('../../src/ui/dom.js');

/** The extension menu inside the open Extensions drawer, with a Generate sheet drawn on the body. */
function scene() {
    document.children = [html];
    html.children = [body];
    body.children = [];
    const drawer = body.appendChild(new Element('div', ['drawer-content', 'openDrawer']));
    const root = drawer.appendChild(new Element('div', ['ri-root']));
    const catchUp = root.appendChild(new Element('button'));
    catchUp.textContent = 'Catch up this chat';
    const rebuild = root.appendChild(new Element('button'));
    rebuild.textContent = 'Rebuild from all chat history';
    const sheet = body.appendChild(new Element('section', ['ri-gsheet']));
    const generate = sheet.appendChild(new Element('button'));
    generate.textContent = 'Generate';
    const state = { drawerOpen: true, outsideCaptured: 0, generateClicks: 0 };

    // What the host does: a tap with no .openDrawer ancestor closes the open drawer.
    const hostTap = event => {
        if (!event.target.closest('.openDrawer')) state.drawerOpen = false;
    };
    html.addEventListener('touchstart', hostTap);
    html.addEventListener('mousedown', hostTap);
    // The sheet's own outside listener is a document capture listener; holding the event must not stop it.
    document.addEventListener('pointerdown', event => {
        if (!sheet.contains(event.target)) return;
        state.outsideCaptured++;
    }, true);
    generate.addEventListener('click', () => { state.generateClicks++; });
    return { drawer, root, catchUp, rebuild, sheet, generate, state };
}

test('the harness reproduces the host: a tap on a body-level sheet closes the drawer', () => {
    const { generate, state } = scene();
    dispatch(generate, 'touchstart');
    assert.equal(state.drawerOpen, false, 'without the fix the host sees an outside tap and closes the drawer');
});

test('holding the sheet keeps the Extensions drawer open for Catch up and Rebuild', () => {
    for (const type of ['touchstart', 'mousedown']) {
        const { catchUp, rebuild, sheet, generate, state } = scene();
        holdOpenDrawer(sheet);
        dispatch(generate, type);
        assert.equal(state.drawerOpen, true, `a ${type} on Generate must not close the drawer`);
        assert.equal(catchUp.isConnected && rebuild.isConnected, true, 'both buttons stay in the page');
    }
});

test('holding the sheet still runs its own capture listener and the control it holds', () => {
    const { sheet, generate, state } = scene();
    holdOpenDrawer(sheet);
    dispatch(generate, 'pointerdown');
    dispatch(generate, 'click');
    assert.equal(state.outsideCaptured, 1, 'the sheet sees its own pointerdown');
    assert.equal(state.generateClicks, 1, 'the Generate control still runs its click');
    assert.equal(state.drawerOpen, true);
});

test('a tap that opens the sheet on Catch up, then Generate, leaves both buttons connected', () => {
    const { catchUp, rebuild, sheet, generate, state } = scene();
    holdOpenDrawer(sheet);
    dispatch(catchUp, 'touchstart');            // the gate opens the sheet from the drawer
    dispatch(generate, 'touchstart');           // Generate is the tap that runs the job
    dispatch(generate, 'mousedown');
    dispatch(catchUp, 'click');                 // the gate calls the button again after the sheet closes
    assert.equal(state.drawerOpen, true, 'the drawer stays open through the whole activation');
    assert.equal(catchUp.isConnected && rebuild.isConnected, true, 'the clicked button stays connected');
});

test('the Generate sheet uses the guard', () => {
    const sheet = readFileSync(new URL('../../src/ui/generate-sheet.js', import.meta.url), 'utf8');
    const dom = readFileSync(new URL('../../src/ui/dom.js', import.meta.url), 'utf8');
    assert.match(dom, /export function holdOpenDrawer\(/);
    assert.match(sheet, /import \{[^}]*holdOpenDrawer[^}]*\} from '\.\/dom\.js'/);
    assert.match(sheet, /holdOpenDrawer\(element\);\s*doc\.body\.append\(element\)/);
});
