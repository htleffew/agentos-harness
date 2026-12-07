// B4 (DESIGN.md section 5): the two entries this extension adds to SillyTavern's own message menu, the row of
// small buttons that already holds Exclude, Branch, Checkpoint and Copy. They replace the card that used to sit
// under every reply. "What was sent" opens Review, Replies on that reply; "Correct a story fact" opens Story,
// Scene with that reply selected. B16 confirmed on the phone that the menu opens by touch and takes extension entries.
import { ctx, isReply } from '../st.js';
import { chatState, settings } from '../store.js';
import { promptFirstOn } from '../image/scene-picture.js';
import { isNotice } from './message-select.js';

// IG6: a scene picture on her tap. Picture draws at once; See prompt first opens the prompt panel before it draws, and
// leaves the menu while her "Show the prompt before drawing" setting is on, since Picture then opens the panel itself
// (her words of 1 December: one click, with a fast way to see the prompt first). Both add a call, so both carry the amber mark.
const picture = (id, panel) => import('../image/scene-picture-page.js').then(m => (panel ? m.openPicturePanel(id) : m.tapPicture(id)));

export const MENU_ENTRIES = Object.freeze([
    Object.freeze({ id: 'sent', label: 'Reply guidance history', icon: 'fa-receipt', page: 'sent', anchor: id => `#ri-review-reply-${id}` }),
    Object.freeze({ id: 'correct', label: 'Correct a story fact', icon: 'fa-pen-to-square', page: 'corrections', anchor: () => '#ri-correction-target' }),
    // memory DESIGN 12.2: two entries for a chat whose memory lives in chat data
    Object.freeze({ id: 'close-chapter', label: 'Close the chapter here', icon: 'fa-flag-checkered', needsChatMemory: true, run: closeChapterAt }),
    Object.freeze({ id: 'memory-reply', label: 'Memory from this reply', icon: 'fa-database', page: 'world', anchor: () => '#ri-world-records', needsChatMemory: true,
        prepare: (app, id) => { app.worldFilter = { filter: 'all', query: '', reply: id }; } }),
    Object.freeze({ id: 'picture', label: 'Picture', icon: 'fa-image', call: 'extra', run: id => picture(id, false) }),
    Object.freeze({ id: 'picture-prompt', label: 'See prompt first', icon: 'fa-file-pen', call: 'extra', hideWhenPromptFirst: true, run: id => picture(id, true) }),
]);

// B75: Select messages starts hiding and showing several messages at once, with this one ticked. It runs in code, and
// every message gets it (the player's, hidden ones), except SillyTavern's own notices, which Hide and Show skip.
export const SELECT_ENTRY = Object.freeze({ id: 'select', label: 'Select messages', icon: 'fa-list-check',
    run: id => import('./message-select.js').then(m => m.startSelection(id)) });

const findEntry = Object.freeze({ id: 'find', label: 'Find in chat', icon: 'fa-magnifying-glass',
    run: (id, trigger) => import('./chat-find.js').then(m => m.startChatFind(id, trigger)) });

/** The Select messages entry for a message: every message but SillyTavern's own notices, while the extension is on. */
export function selectEntryFor(message, { enabled = true } = {}) {
    return enabled && message && !isNotice(message) ? [SELECT_ENTRY] : [];
}

/** Close the chapter at this reply: one Writer call, as Write a chapter now makes. */
async function closeChapterAt(id) {
    const { closeChapterHere } = await import('../chapters.js');
    const { toast } = await import('../st.js');
    try {
        toast('info', 'Writing the chapter...');
        const title = await closeChapterHere(id);
        toast('success', title ? `Saved "${title}".` : 'The chapter was written.');
    } catch (error) { toast('error', error.message); }
}

/**
 * The entries a message gets: every AI reply while the extension is on; the chapter and memory entries need a chat whose
 * memory lives in chat data.
 */
export function entriesFor(message, { enabled = true, chatMemory = false, promptFirst = false } = {}) {
    if (!enabled || !isReply(message) || message.is_system) return [];
    return MENU_ENTRIES.filter(entry => !(entry.needsChatMemory && !chatMemory) && !(entry.hideWhenPromptFirst && promptFirst));
}

function entryNode(entry) {
    const node = document.createElement('div');
    node.className = `mes_button ri-mes-button fa-solid ${entry.icon}`;
    node.dataset.riEntry = entry.id;
    if (entry.call) node.dataset.riCall = entry.call;
    node.title = entry.label;
    node.setAttribute('role', 'button');
    node.setAttribute('tabindex', '0');
    node.setAttribute('aria-label', entry.label);
    return node;
}

async function open(control) {
    const entry = [...MENU_ENTRIES, SELECT_ENTRY, findEntry].find(item => item.id === control.dataset.riEntry);
    const id = Number(control.closest('.mes')?.getAttribute('mesid'));
    if (!entry || !Number.isInteger(id)) return;
    if (entry.run) return entry.run(id, control);
    const { app } = await import('./panel.js');
    entry.prepare?.(app, id);
    await app.openReplyTask(entry.page, id, control, entry.anchor(id));
}

let listening = false;
function listen(doc = document) {
    if (listening) return;
    listening = true;
    doc.addEventListener('click', event => {
        const control = event.target.closest?.('.ri-mes-button');
        if (!control) return;
        event.preventDefault();
        event.stopPropagation();
        open(control).catch(error => console.warn('[Roleplay Instructions] message menu', error));
    }, true);
    doc.addEventListener('keydown', event => {
        const control = event.target.closest?.('.ri-mes-button');
        if (!control || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        open(control).catch(error => console.warn('[Roleplay Instructions] message menu', error));
    }, true);
}

/** Bring every rendered message's menu in line with `entriesFor`; a menu that is already right is left alone. */
export function refreshMessageMenu() {
    listen();
    const chat = ctx().chat || [];
    const state = { enabled: settings().enabled, chatMemory: !!ctx().chatMetadata?.ri_memory?.imported, promptFirst: promptFirstOn(settings(), chatState()) };
    for (const node of document.querySelectorAll('#chat .mes[mesid]')) {
        const holder = node.querySelector('.extraMesButtons');
        if (!holder) continue;
        const message = chat[Number(node.getAttribute('mesid'))];
        const select = selectEntryFor(message, state);
        const want = [...entriesFor(message, state), ...select, ...(select.length ? [findEntry] : [])];
        const have = [...holder.querySelectorAll(':scope > .ri-mes-button')];
        if (have.map(item => item.dataset.riEntry).join() === want.map(entry => entry.id).join()) continue;
        for (const item of have) item.remove();
        holder.append(...want.map(entryNode));
    }
}
