// B75: hide and show several messages at once, her ask of 1 December ("a multi-select hide and unhide for prior
// messages, including an all button"). Hiding is SillyTavern's own: the message keeps its place with is_system set,
// shows greyed with its eye icon, and SillyTavern leaves it out of what it sends. Selection starts from a message's
// menu (that message ticked) or from the Select messages quick action; a bar above the composer holds the count with
// All, None, Hide, Show and Done. All of it runs in code with no model call.
//
// The pure part (which messages change, the note, the count) takes a chat array and runs in node
// (tests/t_message_select.js); the page part draws the boxes and the bar.
import { ctx, LOG, on } from '../st.js';
import { h } from './dom.js';

// ---------- the pure part ----------

/**
 * A message SillyTavern itself wrote as a notice: an extra.type notice (the narrator, a slash command's output, help)
 * or a tool call. Hide and Show leave these as they are, as src/st.js isHidden tells them apart from hidden messages.
 */
export const isNotice = m => !!m && (!!m.extra?.type || m.role === 'tool' || !!(m.extra && typeof m.extra === 'object' && 'tool_invocations' in m.extra));

/** Every message index in the chat, for All. */
export const allIds = chat => (Array.isArray(chat) ? chat.map((_, i) => i) : []);

/**
 * What Hide or Show would do to the ticked messages, without changing anything.
 * @param {object[]} chat SillyTavern's chat array
 * @param {Iterable<number>} ids the ticked message indexes
 * @param {'hide'|'show'} action
 * @returns {{action:'hide'|'show', change:number[], already:number[], notices:number[], missing:number[]}}
 */
export function planChange(chat, ids, action) {
    const hide = action === 'hide';
    const plan = { action: hide ? 'hide' : 'show', change: [], already: [], notices: [], missing: [] };
    const list = Array.isArray(chat) ? chat : [];
    const wanted = [...new Set([...(ids || [])].map(Number).filter(Number.isInteger))].sort((a, b) => a - b);
    for (const id of wanted) {
        const m = list[id];
        if (!m) plan.missing.push(id);
        else if (isNotice(m)) plan.notices.push(id);
        else if (!!m.is_system === hide) plan.already.push(id);
        else plan.change.push(id);
    }
    return plan;
}

/** Set or clear is_system on the messages the plan changes. Returns how many changed. */
export function applyPlan(chat, plan) {
    const hide = plan.action === 'hide';
    for (const id of plan.change) chat[id].is_system = hide;
    return plan.change.length;
}

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** The plain note under the bar, such as "Hid 12 messages. 3 were already hidden." */
export function noteFor(plan) {
    const hide = plan.action === 'hide';
    const n = plan.change.length;
    const parts = [n ? `${hide ? 'Hid' : 'Showed'} ${count(n, 'message', 'messages')}.` : `No message was ${hide ? 'hidden' : 'shown'}.`];
    const already = plan.already.length;
    if (already) parts.push(`${already} ${already === 1 ? 'was' : 'were'} already ${hide ? 'hidden' : 'shown'}.`);
    const notices = plan.notices.length;
    if (notices) parts.push(`${count(notices, 'SillyTavern notice was', 'SillyTavern notices were')} left as ${notices === 1 ? 'it is' : 'they are'}.`);
    const missing = plan.missing.length;
    if (missing) parts.push(`${count(missing, 'ticked message is', 'ticked messages are')} no longer in the chat.`);
    return parts.join(' ');
}

/** The count on the bar. */
export const countText = n => `${n} selected`;

// ---------- the page part ----------

const BAR_ID = 'ri_select_bar';
const STYLE_ID = 'ri-select-style';
const BOX = 'ri-select-box';
// Taps on these stay with SillyTavern (its buttons, links, edits, swipes and images); a tap anywhere else on a message ticks it.
const KEEP = 'button, a, input, textarea, select, summary, img, [role="button"], .mes_buttons, .mes_edit_buttons, .swipe_left, .swipe_right, .swipeRightBlock, .mes_reasoning_header';

const sel = { on: false, ticked: new Set(), chat: '', bar: null, count: null, note: null, buttons: {} };

function loadStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const css = `
#chat .mes.ri-selecting { cursor: pointer; }
#chat .mes.ri-ticked { background: var(--ri-review-tint, rgba(106,168,255,.12)); }
.${BOX} { flex: 0 0 auto; align-self: flex-start; box-sizing: border-box; width: 44px; height: 44px; min-width: 44px; min-height: 44px; margin: 0 6px 0 0; padding: 0;
  display: flex; align-items: center; justify-content: center; border: 0; background: transparent; color: var(--ri-text, inherit); cursor: pointer; touch-action: manipulation; }
.${BOX} .ri-select-face { box-sizing: border-box; width: 24px; height: 24px; border: 2px solid var(--ri-line, #5A6680); border-radius: 4px; display: flex; align-items: center; justify-content: center;
  font-size: 14px; line-height: 1; color: var(--ri-on-ink, #000); background: var(--ri-bg, transparent); }
.${BOX}[aria-checked="true"] .ri-select-face { background: var(--ri-review, #6AA8FF); border-color: var(--ri-review, #6AA8FF); }
.${BOX}[aria-checked="false"] .ri-select-face i { visibility: hidden; }
.${BOX}:focus-visible { outline: 2px solid var(--ri-focus, #B98CFF); outline-offset: -2px; }
#${BAR_ID} { box-sizing: border-box; width: 100%; padding: 6px 8px; background: var(--ri-bg, #05070A); color: var(--ri-text, #DDE3EE); border-top: 1px solid var(--ri-line-faint, #1C2433);
  font-family: var(--ri-font-read); font-size: var(--ri-type-body, 14px); touch-action: manipulation; }
#${BAR_ID} * { box-sizing: border-box; }
#${BAR_ID} .ri-select-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; }
#${BAR_ID} .ri-select-count { flex: 1 1 auto; min-width: 6em; font-variant-numeric: tabular-nums; }
#${BAR_ID} .ri-select-btn { min-height: 44px; min-width: 44px; padding: 6px 10px; border-radius: 6px; border: 1px solid var(--ri-line, #5A6680); background: transparent; color: inherit; font: inherit; cursor: pointer; }
#${BAR_ID} .ri-select-btn:disabled { opacity: .5; cursor: default; }
#${BAR_ID} .ri-select-btn:focus-visible { outline: 2px solid var(--ri-focus, #B98CFF); outline-offset: 2px; }
#${BAR_ID} .ri-select-note { margin: 4px 0 0; font-size: var(--ri-type-help, 13px); color: var(--ri-text-muted, #9AA4B5); overflow-wrap: anywhere; }
#${BAR_ID} .ri-select-note:empty { display: none; }`;
    document.head.append(h('style', { id: STYLE_ID }, css));
}

const chatKey = () => String(ctx().getCurrentChatId?.() || '');
const messageNodes = () => [...document.querySelectorAll('#chat .mes[mesid]')];
const idOf = node => Number(node.getAttribute('mesid'));

function boxFor(node) {
    const id = idOf(node);
    return h('button', { type: 'button', class: BOX, role: 'checkbox', 'aria-checked': String(sel.ticked.has(id)), 'aria-label': `Select message ${id}`,
        onclick: event => { event.preventDefault(); event.stopPropagation(); toggle(id); } },
    h('span', { class: 'ri-select-face', 'aria-hidden': 'true' }, h('i', { class: 'fa-solid fa-check' })));
}

/** Give every rendered message its box, and bring each box and highlight in line with what is ticked. */
function decorate() {
    if (!sel.on) return;
    for (const node of messageNodes()) {
        const id = idOf(node);
        if (!Number.isInteger(id)) continue;
        let box = node.querySelector(`:scope > .${BOX}`);
        if (!box) { box = boxFor(node); node.prepend(box); }
        const ticked = sel.ticked.has(id);
        box.setAttribute('aria-checked', String(ticked));
        node.classList.add('ri-selecting');
        node.classList.toggle('ri-ticked', ticked);
    }
    renderCount();
}

function renderCount() {
    if (!sel.bar) return;
    const n = sel.ticked.size;
    sel.count.textContent = countText(n);
    for (const key of ['none', 'hide', 'show']) sel.buttons[key].disabled = n === 0;
}

function toggle(id) {
    if (sel.ticked.has(id)) sel.ticked.delete(id); else sel.ticked.add(id);
    decorate();
}

function placeBar() {
    const anchor = document.getElementById('ri_composer_bar') || document.querySelector('#send_form') || document.querySelector('#form_sheld');
    if (!anchor || !sel.bar) return;
    if (sel.bar.nextElementSibling !== anchor) anchor.before(sel.bar);
}

function buildBar() {
    const button = (key, label, onclick) => (sel.buttons[key] = h('button', { type: 'button', class: 'ri-select-btn', 'data-ri-select': key, onclick }, label));
    sel.count = h('span', { class: 'ri-select-count', 'aria-live': 'polite' });
    sel.note = h('p', { class: 'ri-select-note', role: 'status' });
    sel.bar = h('div', { id: BAR_ID, role: 'toolbar', 'aria-label': 'Select messages' },
        h('div', { class: 'ri-select-row' }, sel.count,
            button('all', 'All', () => { allIds(ctx().chat).forEach(id => sel.ticked.add(id)); setNote(''); decorate(); }),
            button('none', 'None', () => { sel.ticked.clear(); setNote(''); decorate(); }),
            button('hide', 'Hide', () => act('hide')),
            button('show', 'Show', () => act('show')),
            button('done', 'Done', () => endSelection())),
        sel.note);
}

function setNote(text) { if (sel.note) sel.note.textContent = text; }

/** Hide or Show the ticked messages: is_system on each, the screen as SillyTavern draws it, and one save of the chat. */
async function act(action) {
    const chat = ctx().chat || [];
    const plan = planChange(chat, sel.ticked, action);
    applyPlan(chat, plan);
    const hide = plan.action === 'hide';
    for (const id of plan.change) document.querySelector(`#chat .mes[mesid="${id}"]`)?.setAttribute('is_system', String(hide));
    setNote(noteFor(plan));
    if (!plan.change.length) return plan;
    // SillyTavern reloads the swipe arrows after a hide, since hiding the newest message moves them.
    try { (await import('/script.js')).refreshSwipeButtons?.(); } catch { /* the arrows catch up on the next render */ }
    try { await ctx().saveChat?.(); } catch (error) { setNote(`${noteFor(plan)} The chat did not save: ${error.message}`); }
    import('./message-menu.js').then(m => m.refreshMessageMenu()).catch(() => {});
    return plan;
}

function onKey(event) {
    if (sel.on && event.key === 'Escape') { event.preventDefault(); endSelection(); }
}

function onTap(event) {
    if (!sel.on) return;
    const node = event.target.closest?.('#chat .mes[mesid]');
    if (!node || event.target.closest(KEEP) || node.querySelector('.edit_textarea')) return;
    toggle(idOf(node));
}

let wired = false;
function wire() {
    if (wired) return;
    wired = true;
    let decorateTimer = 0;
    const decorateSoon = () => { clearTimeout(decorateTimer); decorateTimer = setTimeout(decorate, 60); };
    for (const name of ['CHARACTER_MESSAGE_RENDERED', 'USER_MESSAGE_RENDERED', 'MORE_MESSAGES_LOADED']) on(name, decorateSoon);
    // Indexes shift when a message is deleted and mean nothing in another chat, so either ends selection.
    for (const name of ['CHAT_CHANGED', 'MESSAGE_DELETED']) on(name, () => endSelection());
}

/** Start selection; `id` is the message ticked first (from its menu), none from the quick action. */
export function startSelection(id) {
    try {
        loadStyle();
        wire();
        if (!sel.on) {
            sel.on = true;
            sel.ticked.clear();
            sel.chat = chatKey();
            if (!sel.bar) buildBar();
            document.addEventListener('keydown', onKey, true);
            document.addEventListener('click', onTap, true);
        }
        if (Number.isInteger(id) && ctx().chat?.[id]) sel.ticked.add(id);
        setNote('');
        placeBar();
        decorate();
    } catch (error) { console.warn(LOG, 'message selection', error); }
    return selectionState();
}

/** Leave selection: the boxes and the bar go. */
export function endSelection() {
    if (!sel.on) return;
    sel.on = false;
    sel.ticked.clear();
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('click', onTap, true);
    for (const box of document.querySelectorAll(`#chat .${BOX}`)) box.remove();
    for (const node of document.querySelectorAll('#chat .mes.ri-selecting')) node.classList.remove('ri-selecting', 'ri-ticked');
    sel.bar?.remove();
    setNote('');
}

/** For the tests and the bar: whether selection is on, and what is ticked. */
export const selectionState = () => ({ on: sel.on, ticked: [...sel.ticked].sort((a, b) => a - b), chat: sel.chat });
