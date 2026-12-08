// The Generate sheet (DESIGN.md 4.4): one small bottom sheet with an optional text box and one
// Generate button, for Options, Swipe, Continue and Impersonate. Opening it makes no request.
import { h, holdOpenDrawer } from './dom.js';
import { costWords, kindOf, QUICK_ACTION_KINDS } from '../quick-actions.js';

const truncate = (text, length = 70) => {
    const plain = String(text || '').replace(/\s+/g, ' ').trim();
    return plain.length > length ? plain.slice(0, length - 1).trimEnd() + '…' : plain;
};
const icon = name => h('i', { class: `fa-solid ${name}`, 'aria-hidden': 'true' });
const dot = () => h('span', { class: 'ri-bar-dot', 'aria-hidden': 'true' });

// 14.8: the canned Reply Suggestions categories generate at once in the background. Director and
// Custom pins open the clean pre-flight sheet first, with the "Where should the scene go?" box.
export const OPTION_CATEGORIES = Object.freeze(['Context-Aware', 'Plot Twist', 'New Character', 'Spicy', 'Genre']);

/** How a Reply Suggestions pin opens: 'category' (background at once), 'director', 'custom', or '' when it is not an Options pin. */
export function optionsPinMode(action) {
    if (kindOf(action) !== 'options') return '';
    if (action.requiresDirection || /director/i.test(`${action.id || ''} ${action.title || ''}`)) return 'director';
    if (action.origin === 'built-in'
        || OPTION_CATEGORIES.some(name => name.toLowerCase() === String(action.title || '').trim().toLowerCase())) return 'category';
    return 'custom';
}

/** 14.8 bug 1: one short route badge for the sheet header; the full fallback chain moves behind the header's tap-to-toggle detail. */
export function routeBadge(detail) {
    const text = String(detail || '').trim();
    if (!text) return '';
    const first = text.split('. ')[0].trim();
    if (/^Automatic: /.test(first)) {
        const today = text.match(/Runs first today: (.+)$/);
        if (!today) return 'Automatic';
        return today[1].replace(/\s*\([^)]*\)/g, '').replace(/^[A-Za-z ]+: /, '').trim();
    }
    return first.replace(/^Fixed: /, '').replace(/\s*\([^)]*\)/g, '').trim() || text;
}

/** Everything the sheet says for an action of a kind, kept pure so it can be tested without a page. */
export function sheetText(kind, action, connection = '') {
    const def = QUICK_ACTION_KINDS[kind];
    if (!def?.sheet) throw new Error(`The ${kind || 'unknown'} kind has no Generate sheet.`);
    const count = Math.min(12, Math.max(1, Math.round(Number(action.count)) || 4));
    const generate = kind === 'options' ? `Generate ${count} ${count === 1 ? 'option' : 'options'}` : def.generate;
    const text = String(action.text || '').trim();
    let saved;
    if (kind === 'options') saved = `Prompt: ${truncate(action.prompt || action.title)}`;
    else if (!text) saved = kind === 'impersonate' && action.prompt ? `Prompt: ${truncate(action.prompt)}` : 'No saved direction';
    else saved = `Next-reply guidance: ${action.title && action.title !== def.name ? action.title : truncate(text)}`;
    return {
        title: action.title || def.name,
        cost: costWords(kind, connection),
        call: def.call,
        dot: def.call === 'extra',
        // 14.8 bug 3: the Options pre-flight asks where the scene goes on a Director pin; the standing
        // prompt tucks behind the fold for every Options sheet, so category pins keep the plain labels.
        boxLabel: kind === 'options' && optionsPinMode(action) === 'director' ? 'Where should the scene go?' : def.boxLabel,
        generate,
        saved,
    };
}

/**
 * Pin a fixed surface's bottom edge to a viewport y. Its containing block can differ from the
 * viewport (B16 found a test host where it sat above the screen), so the edge is measured and
 * corrected after it is placed.
 */
export function fitBottom(element, bottomY) {
    element.style.bottom = '0px';
    const offset = element.getBoundingClientRect().bottom - bottomY;
    element.style.bottom = `${Math.round(offset * 100) / 100}px`;
}

/** B79: the help line under the standing prompt, by its state. Pure, so it can be tested without a page. */
export function promptNote({ kind, saved = '', edited = false, follows = false, original = null, justSaved = false } = {}) {
    if (justSaved) return 'Saved as this action’s prompt. The Library shows the same text.';
    if (edited) return 'Edited. Generate uses your edit for this run only, unless you save it.';
    if (follows) return 'Empty, so it follows its World Info book entry.';
    if (!String(saved).trim()) {
        if (kind === 'impersonate') return 'Empty, so Impersonate uses its prompt in Prompts and presets › Prompts.';
        return `Empty, so this is a plain ${kind === 'continue' ? 'continue' : 'swipe'}. Write a standing direction to keep with it.`;
    }
    if (original !== null && saved === original) return 'The built-in prompt.';
    if (original !== null) return 'Your saved prompt. Restore the original puts the built-in text back.';
    return 'Your saved prompt.';
}

/**
 * B79: the action's standing prompt, folded to three lines, editable for this run or saved as the action's
 * prompt through the Library's own store. `prompt` is { field, text, original, follows, kind, draft,
 * save(text) -> saved text, restore() -> saved text }.
 */
function promptBlock(prompt, id) {
    let saved = prompt.text;
    let justSaved = false;
    const boxId = `${id}-prompt`;
    const box = h('textarea', { class: 'ri-gsheet-prompt-box', id: boxId, rows: 3, 'data-folded': 'true', enterkeyhint: 'done',
        'aria-label': 'The prompt this action sends', value: prompt.draft ?? saved,
        placeholder: prompt.kind === 'impersonate' ? 'Uses the Impersonate prompt in Prompts and presets › Prompts.' : 'Nothing added to this run.' });
    const fold = h('button', { type: 'button', class: 'ri-bar-btn ri-bar-btn-text ri-gsheet-fold', 'data-ri-prompt-fold': '', 'aria-expanded': 'false', 'aria-controls': boxId,
        onclick: () => setFolded(box.dataset.folded !== 'true') }, 'Show all');
    const note = h('p', { class: 'ri-gsheet-prompt-note', 'data-ri-prompt-note': '', role: 'status' });
    const problem = h('p', { class: 'ri-gsheet-error', role: 'alert', hidden: true });
    const runOnly = h('button', { type: 'button', class: 'ri-bar-btn', 'data-ri-prompt-run-only': '', 'aria-pressed': 'true',
        onclick: () => { runOnly.setAttribute('aria-pressed', 'true'); setFolded(true); } }, 'Use for this run only');
    const save = h('button', { type: 'button', class: 'ri-bar-btn', 'data-ri-prompt-save': '', onclick: () => {
        try {
            saved = prompt.save(box.value);
            box.value = saved;
            justSaved = true;
            problem.hidden = true;
        } catch (error) {
            problem.textContent = error?.message || String(error);
            problem.hidden = false;
        }
        refresh();
    } }, 'Save as this action’s prompt');
    const undo = h('button', { type: 'button', class: 'ri-bar-btn', 'data-ri-prompt-undo': '', onclick: () => { box.value = saved; justSaved = false; refresh(); grow(); } }, 'Undo my edit');
    const restore = h('button', { type: 'button', class: 'ri-bar-btn', 'data-ri-prompt-restore': '', onclick: () => {
        try {
            saved = prompt.restore();
            box.value = saved;
            justSaved = false;
            problem.hidden = true;
        } catch (error) {
            problem.textContent = error?.message || String(error);
            problem.hidden = false;
        }
        refresh();
        grow();
    } }, 'Restore the original');
    const choices = h('div', { class: 'ri-gsheet-prompt-actions', role: 'group', 'aria-label': 'What to do with this edit' }, runOnly, save, undo);
    const restoreRow = h('div', { class: 'ri-gsheet-prompt-actions' }, restore);
    function grow() {
        if (box.dataset.folded === 'true') { box.style.height = ''; return; }
        box.style.height = 'auto';
        box.style.height = `${box.scrollHeight + 2}px`;
    }
    function setFolded(folded) {
        box.dataset.folded = String(folded);
        fold.setAttribute('aria-expanded', String(!folded));
        fold.textContent = folded ? 'Show all' : 'Fold';
        grow();
    }
    function refresh() {
        const edited = box.value !== saved;
        if (edited) justSaved = false;
        choices.hidden = !edited;
        restoreRow.hidden = edited || prompt.original === null || saved === prompt.original;
        note.textContent = promptNote({ kind: prompt.kind, saved, edited, follows: prompt.follows && !box.value.trim(), original: prompt.original, justSaved });
    }
    box.addEventListener('input', () => { refresh(); grow(); });
    refresh();
    const element = h('div', { class: 'ri-gsheet-prompt', 'data-ri-prompt': '' },
        h('div', { class: 'ri-gsheet-prompt-head' }, h('label', { class: 'ri-gsheet-label', for: boxId }, 'The prompt this action sends'), fold),
        box, note, problem, choices, restoreRow);
    return {
        element, box,
        get edited() { return box.value !== saved; },
        get text() { return box.value; },
        setDisabled(off) { for (const node of [box, runOnly, save, undo, restore]) node.disabled = !!off; },
    };
}

let current = null;
// Our own history.back() after a Close lands as a popstate later; it must not close the next sheet.
let ownBacks = 0;

export const generateSheetOpen = () => current;

/**
 * Open the sheet.
 * @param {object} options
 * @param {string} options.kind
 * @param {object} options.action
 * @param {string} [options.connection]
 * @param {string} [options.draft] text kept from an earlier close of this action's sheet
 * @param {(text:string, sheet:object)=>void} options.onGenerate
 * @param {(text:string)=>void} [options.onClose] receives the box text, which the caller keeps as the draft
 * @param {()=>void} [options.onEdit] opens the quick action's settings
 * @param {HTMLElement} [options.returnFocus]
 * @param {object} [options.prompt] B79: the action's standing prompt (see promptBlock); the sheet shows it above the box
 */
export function openGenerateSheet({ kind, action, connection = '', routeDetail = '', draft = '', onGenerate, onClose, onEdit, returnFocus, prompt }) {
    current?.close({ reason: 'replaced' });
    const text = sheetText(kind, action, connection);
    const doc = globalThis.document;
    const titleId = `ri-gsheet-title-${Date.now().toString(36)}`;
    const box = h('textarea', { class: 'ri-gsheet-box', rows: 1, 'aria-label': text.boxLabel, value: draft, enterkeyhint: 'done' });
    const grow = () => {
        box.style.height = 'auto';
        box.style.height = `${box.scrollHeight + 2}px`;
    };
    box.addEventListener('input', grow);
    const generate = h('button', { type: 'button', class: 'ri-bar-btn ri-bar-btn-primary', 'data-ri-generate': '',
        'aria-label': text.dot ? `${text.generate}, 1 model call, extra request` : text.generate,
        onclick: () => sheet.generate() }, text.generate, text.dot && dot());
    const error = h('p', { class: 'ri-gsheet-error', role: 'alert', hidden: true });
    const results = h('div', { class: 'ri-gsheet-results', 'data-ri-results-mount': '', hidden: true, 'aria-live': 'polite' });
    const title = h('h2', { class: 'ri-gsheet-title', id: titleId, tabIndex: -1 }, text.title);
    // 14.8 bug 1: the header shows the short route badge; the full fallback chain sits behind a tap-to-toggle detail.
    const detail = routeDetail && routeDetail !== text.cost
        ? h('p', { class: 'ri-gsheet-route-detail', hidden: true }, routeDetail) : null;
    const costNodes = [text.dot && dot(), icon(text.call === 'extra' ? 'fa-microchip' : 'fa-comment'), text.cost];
    const cost = detail
        ? h('button', { type: 'button', class: 'ri-gsheet-cost ri-gsheet-cost-toggle', 'data-call': text.call, 'aria-expanded': 'false',
            onclick: () => { const open = detail.hidden; detail.hidden = !open; cost.setAttribute('aria-expanded', String(open)); } },
            ...costNodes)
        : h('p', { class: 'ri-gsheet-cost', 'data-call': text.call }, ...costNodes);
    const standing = prompt ? promptBlock(prompt, titleId) : null;
    // 14.8 bug 3: the Options pre-flight tucks the standing prompt behind a fold; a kept edit opens it.
    const standingWrap = standing && kind === 'options'
        ? h('details', { class: 'ri-gsheet-prompt-fold', open: !!prompt.draft }, h('summary', {}, 'Standing prompt'), standing.element)
        : null;
    const close = h('button', { type: 'button', class: 'ri-bar-btn ri-bar-btn-text', 'data-ri-close': '', onclick: () => sheet.close({ reason: 'close' }) }, 'Close');
    // 14.8: the results sheet expands to 85% of the screen; Minimize collapses it into the composer bar's
    // status slot without cancelling a run or discarding results.
    const expand = h('button', { type: 'button', class: 'ri-bar-btn ri-bar-btn-text', 'data-ri-expand': '', hidden: true, 'aria-pressed': 'false',
        onclick: () => {
            const open = element.dataset.expanded !== 'true';
            if (open) element.dataset.expanded = 'true'; else delete element.dataset.expanded;
            expand.setAttribute('aria-pressed', String(open));
            expand.textContent = open ? 'Fold' : 'Expand';
        } }, 'Expand');
    const minimize = h('button', { type: 'button', class: 'ri-bar-btn ri-bar-btn-text', 'data-ri-minimize': '', onclick: () => sheet.minimize() }, 'Minimize');
    const element = h('section', { class: 'ri-gsheet', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': titleId, 'data-kind': kind },
        h('div', { class: 'ri-gsheet-grab', 'aria-hidden': 'true' }),
        h('header', { class: 'ri-gsheet-head' },
            h('div', { class: 'ri-gsheet-titles' }, title,
                cost, detail),
            kind === 'options' && h('div', { class: 'ri-gsheet-tools' }, expand, minimize),
            close),
        h('div', { class: 'ri-gsheet-body' },
            h('p', { class: 'ri-gsheet-saved' }, h('span', {}, text.saved),
                onEdit && h('button', { type: 'button', class: 'ri-bar-icon', 'aria-label': `Edit ${text.title}`, onclick: () => { sheet.close({ reason: 'edit' }); onEdit(); } }, icon('fa-pencil'))),
            standingWrap || standing?.element,
            h('label', { class: 'ri-gsheet-label', for: `${titleId}-box` }, text.boxLabel),
            box,
            error,
            h('div', { class: 'ri-gsheet-actions' }, generate),
            results));
    box.id = `${titleId}-box`;

    // Expand means something while the sheet carries results or a running request; otherwise the height
    // follows the content, so the toggle hides and a stale expanded state clears.
    const updateTools = () => {
        if (kind !== 'options') return;
        const active = element.dataset.results === 'true' || element.dataset.running === 'true';
        expand.hidden = !active;
        if (!active && element.dataset.expanded) {
            delete element.dataset.expanded;
            expand.setAttribute('aria-pressed', 'false');
            expand.textContent = 'Expand';
        }
    };

    const viewport = globalThis.visualViewport;
    // Safety net for a keyboard that overlays the page: keep the sheet's bottom on the visible viewport.
    // The sheet stands on the composer bar, so the bar's status slot (Stop, View) stays in reach;
    // with no bar showing it stands on the bottom of the visible viewport.
    const place = () => {
        const visibleBottom = viewport ? viewport.offsetTop + viewport.height : globalThis.innerHeight;
        const bar = doc.querySelector('#ri_composer_bar');
        const barTop = bar?.getClientRects().length ? bar.getBoundingClientRect().top : visibleBottom;
        const bottom = Math.min(visibleBottom, barTop);
        element.style.setProperty('--ri-vv-height', `${viewport ? viewport.height : globalThis.innerHeight}px`);
        element.style.setProperty('--ri-room', `${Math.max(120, bottom - (viewport?.offsetTop || 0))}px`);
        fitBottom(element, bottom);
    };
    const outside = event => {
        if (!element.isConnected || element.contains(event.target)) return;
        if (event.target.closest?.('.ri-bar, .ri-bar-pop')) return;
        sheet.close({ reason: 'outside' });
    };
    const keys = event => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        sheet.close({ reason: 'escape' });
    };
    const back = () => {
        if (ownBacks > 0) { ownBacks--; return; }
        if (current === sheet) sheet.close({ reason: 'back', fromHistory: true });
    };

    const sheet = {
        kind, action, element, box, results, generateButton: generate,
        closed: false,
        get text() { return box.value; },
        /** B79: the edited standing prompt for this run, or null when it is unchanged. */
        get promptEdit() { return standing?.edited ? standing.text : null; },
        generate() {
            if (generate.disabled) return;
            const typed = box.value;
            error.hidden = true;
            onGenerate?.(typed, sheet);
        },
        setBusy(busy, label) {
            generate.disabled = !!busy;
            box.disabled = !!busy;
            standing?.setDisabled(busy);
            if (label) generate.firstChild.textContent = label;
            else generate.firstChild.textContent = text.generate;
            updateTools();
        },
        /** 14.8: collapse into the composer bar's status slot; a running request keeps going and results stay cached. */
        minimize() { sheet.close({ reason: 'minimize' }); },
        /** An inline error with its recovery controls (Retry, Connection settings). */
        showError(message, ...controls) {
            error.replaceChildren(icon('fa-triangle-exclamation'), h('span', {}, h('strong', {}, 'Failed. '), message),
                controls.length ? h('span', { class: 'ri-gsheet-actions' }, controls) : null);
            error.hidden = false;
        },
        /** Mount point for the Options results list (B2 renders into it). */
        showResults(...nodes) {
            results.replaceChildren(...nodes);
            results.hidden = !nodes.length;
            element.dataset.results = String(!!nodes.length);
            updateTools();
        },
        clearBox() { box.value = ''; grow(); },
        close({ reason = 'close', fromHistory = false } = {}) {
            if (sheet.closed) return;
            sheet.closed = true;
            if (current === sheet) current = null;
            doc.removeEventListener('pointerdown', outside, true);
            doc.removeEventListener('keydown', keys, true);
            globalThis.removeEventListener('popstate', back);
            viewport?.removeEventListener('resize', place);
            viewport?.removeEventListener('scroll', place);
            element.remove();
            if (!fromHistory && globalThis.history?.state?.riGenerateSheet) {
                ownBacks++;
                globalThis.history.back();
            }
            if (reason !== 'replaced' && returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
            onClose?.(box.value, reason, standing?.edited ? standing.text : null);
        },
    };
    // The sheet is drawn on the body so it can sit above the Extensions drawer; a tap on its own controls
    // must not count as an outside tap and close that drawer (B88).
    holdOpenDrawer(element);
    doc.body.append(element);
    grow();
    place();
    viewport?.addEventListener('resize', place);
    viewport?.addEventListener('scroll', place);
    // The back gesture closes the sheet with no call.
    try { globalThis.history?.pushState({ ...(globalThis.history.state || {}), riGenerateSheet: true }, ''); } catch { /* history is optional */ }
    globalThis.addEventListener('popstate', back);
    setTimeout(() => {
        if (sheet.closed) return;
        doc.addEventListener('pointerdown', outside, true);
    }, 0);
    doc.addEventListener('keydown', keys, true);
    // The box takes no focus, so the keyboard stays down; the title takes it for screen readers.
    title.focus({ preventScroll: true });
    current = sheet;
    return sheet;
}
