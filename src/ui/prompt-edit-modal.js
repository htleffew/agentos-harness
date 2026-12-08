// Edit the next request once (W4-1A): an opt-in, single-shot look at the assembled Chat Completion messages before they
// leave. Request memory arms it from the "Edit next send (1x)" button; the next CHAT_COMPLETION_PROMPT_READY opens this
// modal instead of sending straight away. Save writes the edited list back into `data.chat` in place, Discard keeps the
// request as assembled, and Cancel generation stops it. The arm clears after that one request, whatever the choice.
//
// The editor shows JSON by default. When SillyTavern exposes its YAML library (SillyTavern.libs.yaml) the view can switch
// to YAML; without it, the JSON view stays and the YAML choice is not offered.
import { h, button, howItWorks, holdOpenDrawer } from './dom.js';

let armed = false;
let modal = null;

/** Whether the next send will open the editor. */
export function editNextSendArmed() {
    return armed;
}

/** Arm the one-shot editor. Returns the new state. */
export function armEditNextSend() {
    armed = true;
    return armed;
}

/** Disarm the editor without waiting for a send. Returns the new state. */
export function disarmEditNextSend() {
    armed = false;
    return armed;
}

/** Arm the editor if it is off, disarm it if it is on. Returns the new state. */
export function toggleEditNextSend() {
    armed = !armed;
    return armed;
}

/** SillyTavern's YAML helpers, when this host has them. */
export function yamlLib(host = globalThis.SillyTavern) {
    const lib = host?.libs?.yaml;
    return lib && typeof lib.parse === 'function' && typeof lib.stringify === 'function' ? lib : null;
}

/** The formats the editor can show on this host: YAML first when the library is present, then JSON. */
export function promptFormats(host = globalThis.SillyTavern) {
    return yamlLib(host) ? ['yaml', 'json'] : ['json'];
}

/** A chat list as text in the chosen format. YAML falls back to JSON when the host has no library. */
export function formatPrompt(chat, format = 'json', host = globalThis.SillyTavern) {
    if (format === 'yaml') {
        const yaml = yamlLib(host);
        if (yaml) return yaml.stringify(chat);
    }
    return JSON.stringify(chat, null, 2);
}

/** The text as a chat list, or a thrown Error a person can read. */
export function parsePrompt(text, format = 'json', host = globalThis.SillyTavern) {
    let value;
    if (format === 'yaml') {
        const yaml = yamlLib(host);
        if (yaml) value = yaml.parse(String(text ?? ''));
    }
    if (value === undefined) value = JSON.parse(String(text ?? ''));
    if (!Array.isArray(value)) throw new Error('The request must be a list of messages.');
    if (!value.every(message => message && typeof message === 'object' && !Array.isArray(message))) {
        throw new Error('Every item in the list must be a message object.');
    }
    return value;
}

/** Replace the live messages with the edited list, in place, as the host expects. */
export function applyEditedChat(target, parsed) {
    if (!Array.isArray(target)) throw new Error('There is no request to edit.');
    if (!Array.isArray(parsed)) throw new Error('The request must be a list of messages.');
    target.splice(0, target.length, ...parsed);
    return target;
}

function closeModal(choice) {
    const current = modal;
    if (!current) return;
    modal = null;
    if (typeof current.element.remove === 'function') current.element.remove();
    else current.element.parentNode?.removeChild?.(current.element);
    globalThis.document?.removeEventListener?.('keydown', current.onKey, true);
    current.resolve(choice);
}

/**
 * Open the editor over the page and resolve with 'save', 'discard' or 'cancel' once the person chooses. The caller owns
 * the arm flag; this only draws and resolves.
 */
export function openPromptEditor(chat, { host = globalThis.SillyTavern } = {}) {
    if (modal) return Promise.resolve('busy');
    const doc = globalThis.document;
    if (!doc?.body) return Promise.resolve('discard');
    const formats = promptFormats(host);
    const state = { format: formats[0], error: '' };
    const titleId = `ri-prompt-edit-title-${Date.now().toString(36)}`;
    const area = h('textarea', { class: 'ri-input ri-textarea ri-prompt-edit-text', rows: 18, spellcheck: false,
        'aria-label': 'The request as it will be sent', 'data-ri-prompt-edit-text': '' });
    const error = h('p', { class: 'ri-note ri-note-warn', role: 'alert', 'data-ri-prompt-edit-error': '' });
    const formatPick = h('select', { class: 'ri-input', 'aria-label': 'View format', 'data-ri-prompt-edit-format': '' },
        formats.map(format => h('option', { value: format, selected: format === state.format }, format.toUpperCase())));
    const syncError = () => { error.textContent = state.error; };
    area.value = formatPrompt(chat, state.format, host);
    formatPick.addEventListener('change', () => {
        const next = formatPick.value;
        try {
            const parsed = parsePrompt(area.value, state.format, host);
            state.format = next;
            state.error = '';
            area.value = formatPrompt(parsed, state.format, host);
        } catch {
            // Keep the typed text; the person can fix it in either view.
            state.format = next;
        }
        syncError();
    });
    const save = () => {
        try {
            const parsed = parsePrompt(area.value, state.format, host);
            applyEditedChat(chat, parsed);
            closeModal('save');
        } catch (cause) {
            state.error = cause instanceof Error ? cause.message : String(cause);
            syncError();
            area.focus();
        }
    };
    const onKey = event => {
        if (event.key === 'Escape') { event.stopPropagation(); closeModal('discard'); }
    };
    const element = h('section', { class: 'ri-sheet ri-prompt-edit', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, 'data-ri-prompt-edit': '' },
        h('div', { class: 'ri-sheet-box' },
            h('div', { class: 'ri-row' }, h('h2', { class: 'ri-h2', id: titleId }, 'Edit the next request'),
                h('div', { class: 'ri-spacer' }), formatPick),
            h('p', { class: 'ri-help' }, ['This is the request SillyTavern built for the next send. Change the messages, then Save, Discard, or Cancel generation; the editor turns off after this one request.',
                howItWorks('Discard keeps the request as assembled. Cancel generation stops the reply before it goes out. Saving sends your edited list once, and the editor disarms.')]),
            area, error,
            h('div', { class: 'ri-row ri-actions' },
                button('Save changes', save, { kind: 'primary' }),
                button('Discard changes', () => closeModal('discard'), { kind: 'ghost' }),
                button('Cancel generation', () => closeModal('cancel'), { kind: 'ghost', title: 'Stop this reply before it starts' }))));
    syncError();
    holdOpenDrawer(element);
    return new Promise(resolve => {
        modal = { element, resolve, onKey };
        doc.body.appendChild(element);
        doc.addEventListener?.('keydown', onKey, true);
        area.focus?.();
    });
}

/**
 * The CHAT_COMPLETION_PROMPT_READY intercept. When armed and this is a real request, open the editor and wait for a
 * choice. The arm clears after this request. A dry run or an unarmed editor returns null and changes nothing.
 * Returns { action } after an armed request, or null.
 */
export async function interceptEditNextSend(data, { host = globalThis.SillyTavern } = {}) {
    if (!armed || data?.dryRun || !Array.isArray(data?.chat)) return null;
    const action = await openPromptEditor(data.chat, { host });
    if (action === 'busy') return null;
    armed = false;
    if (action === 'cancel') {
        try { host?.getContext?.().stopGeneration?.(); } catch { /* no host to stop */ }
    }
    return { action };
}
