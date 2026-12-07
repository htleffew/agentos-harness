// Small helpers for building the panel with plain DOM.
import { names } from '../st.js';
import { pronounForms, FORMS } from '../store.js';

export function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k in el && k !== 'list') { try { el[k] = v; } catch { el.setAttribute(k, v); } }
        else el.setAttribute(k, v === true ? '' : v);
    }
    add(el, kids);
    return el;
}

export function add(el, kids) {
    for (const kid of [kids].flat(4)) {
        if (kid === null || kid === undefined || kid === false) continue;
        el.appendChild(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
}

export function clear(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
    return el;
}

const focusable = 'button, a[href], input, select, textarea, summary, [tabindex]';
const controlName = node => node.getAttribute('aria-label') || node.getAttribute('title') ||
    node.labels?.[0]?.textContent.trim() || node.textContent.trim();
const disclosureKey = node => node.id || node.dataset.riViewKey || node.querySelector(':scope > summary')?.textContent.trim();

export function captureView(root) {
    if (!root) return null;
    const active = root.contains(document.activeElement) && document.activeElement;
    const focus = active && {
        id:active.id, tag:active.tagName, name:controlName(active), start:active.selectionStart,
        end:active.selectionEnd, direction:active.selectionDirection,
    };
    if (focus) focus.index=[...root.querySelectorAll(focusable)]
        .filter(node=>node.tagName===focus.tag && controlName(node)===focus.name).indexOf(active);
    return {scroll:root.scrollTop,focus,folds:[...root.querySelectorAll('details')].map(node=>
        [disclosureKey(node),node.open])};
}

/**
 * The nearest ancestor that scrolls up and down, such as SillyTavern's Extensions drawer while the menu sits inside it.
 * The menu's own page body scrolls only in full screen, so a redraw in the drawer has to keep this one in place too.
 */
export function scrollParent(node) {
    for (let at = node?.parentElement; at; at = at.parentElement) {
        const flow = globalThis.getComputedStyle?.(at)?.overflowY;
        if ((flow === 'auto' || flow === 'scroll') && at.scrollHeight > at.clientHeight) return at;
    }
    return null;
}

/**
 * Keep SillyTavern's Extensions drawer open while a popup the extension draws on the body is used.
 * SillyTavern and TauriTavern close every open drawer on a `touchstart` or `mousedown` whose target has no
 * `.openDrawer` ancestor (`script.js`, `$('html').on('touchstart mousedown')`). A bottom sheet appended to the
 * body sits outside the drawer, so a tap on its own Generate button reads as an outside tap and closes the
 * drawer under the sheet. Holding those events at the popup stops them reaching the host; the popup's own
 * document listeners run in the capture phase, before this, so they still see every tap.
 */
export function holdOpenDrawer(element, types = ['pointerdown', 'touchstart', 'mousedown']) {
    const hold = event => event.stopPropagation();
    for (const type of types) element.addEventListener(type, hold);
    return element;
}

/** Remember where the outer scroller is. The returned function puts it back; with onlyFromTop it acts only on a jump to the top. */
export function keepOuterScroll(node) {
    const scroller = scrollParent(node), top = scroller?.scrollTop || 0;
    return ({ onlyFromTop = false } = {}) => {
        if (!scroller?.isConnected || !top) return;
        if (onlyFromTop ? scroller.scrollTop === 0 : Math.abs(scroller.scrollTop - top) > 4) scroller.scrollTop = top;
    };
}

export function restoreView(root, view, fallback) {
    if (!root || !view) return;
    const folds=new Map();
    for (const [name,open] of view.folds) {
        if (!folds.has(name)) folds.set(name,[]);
        folds.get(name).push(open);
    }
    for (const node of root.querySelectorAll('details')) {
        const states=folds.get(disclosureKey(node));
        if (states?.length) node.open=states.shift();
    }
    root.scrollTop=view.scroll;
    const focus=view.focus;
    if (!focus) {
        fallback?.focus({preventScroll:true});
        return;
    }
    const controls=[...root.querySelectorAll(focusable)];
    const control=(focus.id && controls.find(node=>node.id===focus.id)) ||
        controls.filter(node=>node.tagName===focus.tag && controlName(node)===focus.name)[focus.index];
    if (control?.getClientRects().length && !control.disabled) {
        control.focus({preventScroll:true});
        if (focus.start!=null) control.setSelectionRange?.(focus.start,focus.end,focus.direction);
    } else fallback?.focus({preventScroll:true});
}

export function button(label, onClick, { kind = '', title = '', disabled = false } = {}) {
    return h('button', { type: 'button', class: `ri-btn ${kind ? 'ri-btn-' + kind : ''}`, title, disabled, onclick: onClick }, label);
}

/** An on/off switch. */
export function toggle(checked, onChange, label = '') {
    const btn = h('button', { type: 'button', class: 'ri-switch', role: 'switch', 'aria-checked': String(!!checked), 'aria-label': label || 'On or off' }, h('span', { class: 'ri-switch-knob' }));
    btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const next = btn.getAttribute('aria-checked') !== 'true';
        btn.setAttribute('aria-checked', String(next));
        onChange(next);
    });
    return btn;
}

/** A compact multi-select for allowed choices. At least one choice stays selected. */
export function choiceList(label, options, selected, onChange, exclusive = null) {
    const group = h('details', { class: 'ri-choice-list' });
    const selection = values => values.map(value => options[value].label).join(' · ');
    const summary = h('summary', { 'aria-label': label + ': ' + selection(selected) }, selection(selected));
    const list = h('div', { class: 'ri-choice-options', role: 'group', 'aria-label': label });
    for (const [value, option] of Object.entries(options)) {
        const input = h('input', { type: 'checkbox', class: 'ri-check', value, checked: selected.includes(value) });
        input.addEventListener('change', () => {
            const next = input.checked && value === exclusive ? [value]
                : input.checked ? [...selected.filter(v => v !== exclusive), value]
                    : selected.filter(v => v !== value);
            if (!next.length) { input.checked = true; return; }
            selected = next;
            summary.textContent = selection(next);
            summary.setAttribute('aria-label', label + ': ' + summary.textContent);
            for (const box of list.querySelectorAll('input')) box.checked = next.includes(box.value);
            onChange(next, value);
        });
        list.appendChild(h('label', { class: 'ri-vpick' }, input, h('span', {}, option.label)));
    }
    group.append(summary, list);
    return group;
}

export function select(options, value, onChange, attrs = {}) {
    const el = h('select', { class: 'ri-input', ...attrs, onchange: () => onChange(el.value) },
        options.map(o => h('option', { value: o.value, selected: String(o.value) === String(value) }, o.label)));
    el.value = String(value);
    return el;
}

export function numberInput(value, { min = 0, max = 9999, unit = '', label } = {}, onChange) {
    const input = h('input', { type: 'number', class: 'ri-input ri-input-num', inputMode: 'numeric', min, max, 'aria-label':label, value: String(value), oninput: () => {
        let n = Math.round(Number(input.value));
        if (!Number.isFinite(n)) n = min;
        onChange(Math.max(min, Math.min(max, n)));
    } });
    return h('span', { class: 'ri-num' }, input, unit ? h('span', { class: 'ri-unit' }, unit) : null);
}

export function textInput(value, onChange, attrs = {}) {
    const input = h('input', { type: 'text', class: 'ri-input', value: String(value ?? ''), ...attrs, oninput: () => onChange(input.value) });
    return input;
}

export function textArea(value, onChange, attrs = {}) {
    const el = h('textarea', { class: 'ri-input ri-textarea', rows: 3, ...attrs, oninput: () => onChange(el.value) });
    el.value = String(value ?? '');
    return el;
}

let fieldSequence = 0;

/** Associate the visible caption and help with the main control of a setting. */
export function field(label, help, ...control) {
    const controls = h('div', { class: 'ri-control' }, control);
    const primary = controls.querySelector('input:not([type="hidden"]), select, textarea');
    const canLabel = primary && !primary.closest('label, .ri-field');
    const caption = h(canLabel ? 'label' : 'div', { class: 'ri-label' }, label);
    const description = help ? h('div', { class: 'ri-help' }, help) : null;
    if (canLabel) {
        const id = 'ri-field-' + (++fieldSequence);
        primary.id ||= id;
        caption.htmlFor = primary.id;
        if (description) {
            description.id = id + '-help';
            const previous = primary.getAttribute('aria-describedby');
            primary.setAttribute('aria-describedby', [previous, description.id].filter(Boolean).join(' '));
        }
    }
    return h('div', { class: 'ri-field' }, caption, controls, description);
}

export function section(title, ...kids) {
    return h('div', { class: 'ri-section' }, h('div', { class: 'ri-section-title' }, title), kids);
}

/** A card that opens and closes; the shared disclosure chevron comes from components.css. */
export function foldCard(summaryKids, bodyKids, { open = false, cls = '' } = {}) {
    return h('details', { class: `ri-card ri-fold ${cls}`, open },
        h('summary', { class: 'ri-fold-head' }, h('span', { class: 'ri-fold-title' }, summaryKids)),
        h('div', { class: 'ri-fold-body' }, bodyKids));
}

/** A "How it works" disclosure under a help line: the outcome stays in the line, the mechanism sits here (DESIGN.md 2.3 item 3). */
export function howItWorks(...kids) {
    return h('details', { class: 'ri-how' }, h('summary', {}, 'How it works'), h('div', { class: 'ri-help' }, kids));
}

export function chip(text, cls = '') {
    return h('span', { class: `ri-chip ${cls}` }, text);
}

const TOKEN = /\{\{(char|user)(?:\.([A-Za-z]+))?\}\}|\{\{[^{}]*\}\}/g;

/** Show a version with its placeholders as small labelled chips, filled in for this chat. */
export function versionText(text) {
    const out = h('span', { class: 'ri-vtext' });
    const s = String(text ?? '');
    const n = names();
    let last = 0;
    for (const m of s.matchAll(TOKEN)) {
        if (m.index > last) out.appendChild(document.createTextNode(s.slice(last, m.index)));
        last = m.index + m[0].length;
        if (m[1]) {
            const role = m[1];
            let shown = role === 'char' ? n.char : n.user;
            if (m[2]) {
                const i = FORMS.indexOf(m[2].toLowerCase());
                if (i >= 0) {
                    shown = pronounForms(role)[i];
                    if (/^[A-Z]/.test(m[2])) shown = shown.charAt(0).toUpperCase() + shown.slice(1);
                }
            }
            out.appendChild(h('span', { class: `ri-token ri-token-${role}`, title: `${m[0]} : ${role === 'char' ? 'the character' : 'you'} in this chat` }, shown));
        } else {
            out.appendChild(h('span', { class: 'ri-token ri-token-raw', title: 'A SillyTavern macro' }, m[0]));
        }
    }
    if (last < s.length) out.appendChild(document.createTextNode(s.slice(last)));
    return out;
}

export function insertAtCursor(textarea, text) {
    const start = textarea.selectionStart ?? textarea.value.length;
    const end = textarea.selectionEnd ?? textarea.value.length;
    textarea.value = textarea.value.slice(0, start) + text + textarea.value.slice(end);
    textarea.selectionStart = textarea.selectionEnd = start + text.length;
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    textarea.focus();
}

export function download(filename, text) {
    try {
        const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        const a = h('a', { href: url, download: filename, style: { display: 'none' } });
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 2000);
        return true;
    } catch { return false; }
}
