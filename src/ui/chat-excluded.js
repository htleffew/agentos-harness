// W4-1B: why a message will not reach the model, said on the message itself. A valid chapter covers it ("In Chapter 3 ·
// not sent"), someone excluded it from prompts by hand ("Excluded from prompts"), or mark-only hiding tagged it ("Marked covered"). The chat keeps
// the message; this only draws a quiet left edge and a small pill in the header, so a reader can tell at a glance why a
// reply is absent from the request. The one action is Show for a hand hide, because a chapter's coverage is not the
// reader's to undo from here.
//
// The pure part (exclusionStateFor) takes a message and the chapter coverage; the page part paints #chat .mes[mesid] and
// listens for the chat and message events. Runs in code; no model call.
import { ctx, on } from '../st.js';
import { chaptersOf } from '../memory/story-so-far.js';
import { fold, storedMark } from '../memory/fold.js';
import { h } from './dom.js';

/**
 * A message SillyTavern itself wrote as a notice: an extra.type notice (the narrator, a slash command's output, help)
 * or a tool call. Hide and Show leave these as they are, and they are never excluded.
 */
export const isNotice = m => !!m && (!!m.extra?.type || m.role === 'tool' || !!(m.extra && typeof m.extra === 'object' && 'tool_invocations' in m.extra));

/** The chat and message events a badge follows. */
export const EXCLUDED_EVENTS = Object.freeze(['CHAT_CHANGED', 'MESSAGE_RECEIVED', 'MESSAGE_SWIPED', 'MESSAGE_EDITED', 'MESSAGE_DELETED']);
// A message is drawn after these, so the badge is drawn then too.
const RENDER_EVENTS = Object.freeze(['CHARACTER_MESSAGE_RENDERED', 'USER_MESSAGE_RENDERED', 'MORE_MESSAGES_LOADED']);

const NONE = Object.freeze({ excluded: false, reason: '', label: '' });

/**
 * Why one message is left out of the request. chapterCoverageMap: chat index -> chapter number, from coverageMap below.
 * A chapter's coverage outranks a hand hide, because the chapter owns that message's place in the request. A hand hide
 * outranks a mark, so its Show action stays reachable.
 * @returns {{excluded: boolean, reason: 'chapter'|'manual'|'mark'|'', label: string}}
 */
export function exclusionStateFor(message, chapterCoverageMap, index) {
    if (!message || isNotice(message)) return NONE;
    const value = chapterCoverageMap?.get?.(index) ?? chapterCoverageMap?.[index];
    const chapter = Number(value);
    if (Number.isInteger(chapter) && chapter > 0) return { excluded: true, reason: 'chapter', label: `In Chapter ${chapter} · not sent` };
    if (message.is_system) return { excluded: true, reason: 'manual', label: 'Excluded from prompts' };
    if (message.extra?.ri_memory_hidden === true) return { excluded: true, reason: 'mark', label: 'Marked covered' };
    return NONE;
}

/** Chat index -> chapter number for the messages valid chapters cover now. */
function coverageMap(chat, meta) {
    const map = new Map();
    if (!chat.length) return map;
    const at = new Map();
    chat.forEach((message, index) => { const mark = storedMark(message); if (mark && !at.has(mark)) at.set(mark, index); });
    for (const chapter of chaptersOf(chat, fold(chat, meta))) {
        if (!chapter.valid) continue;
        for (const mark of chapter.marks) {
            const index = at.get(mark);
            if (index !== undefined) map.set(index, chapter.n);
        }
    }
    return map;
}

const STYLE_ID = 'ri-excluded-style';

function loadStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const css = `
#chat .mes[data-ri-excluded] { box-shadow: inset 3px 0 0 var(--ri-story-line, #2D986C); }
#chat .mes[data-ri-excluded="manual"] { box-shadow: inset 3px 0 0 var(--ri-line, #5A6680); }
#chat .mes[data-ri-excluded="mark"] { box-shadow: inset 3px 0 0 var(--ri-line-faint, #1C2433); }
.ri-excluded-pill { box-sizing: border-box; display: inline-flex; flex-wrap: wrap; align-items: center; gap: var(--ri-gap, 4px); max-width: 100%;
  margin: 0 0 0 var(--ri-gap, 4px); padding: 2px var(--ri-pad, 8px); border: 1px solid var(--ri-story-line, #2D986C);
  border-radius: var(--ri-pill, 999px); background: transparent; color: var(--ri-text-muted, #9AA4B5);
  font-family: var(--ri-font-heading, inherit); font-size: var(--ri-type-label, 12px); line-height: 1.2; overflow-wrap: anywhere; }
.ri-excluded-pill[data-ri-reason="mark"] { border-color: var(--ri-line-faint, #1C2433); }
.ri-excluded-pill[data-ri-reason="manual"] { min-height: 44px; min-width: 44px; padding: 6px 12px; border-color: var(--ri-line, #5A6680);
  color: var(--ri-text, #DDE3EE); font: inherit; cursor: pointer; touch-action: manipulation; }
.ri-excluded-pill[data-ri-reason="manual"]:focus-visible { outline: 2px solid var(--ri-focus, #B98CFF); outline-offset: 2px; }
.ri-excluded-pill .ri-excluded-show { color: var(--ri-review, #6AA8FF); }`;
    document.head.append(h('style', { id: STYLE_ID }, css));
}

const pillOf = node => node.querySelector?.('.ri-excluded-pill') || null;

function pillFor(state, index) {
    const word = h('span', { class: 'ri-excluded-word' }, state.label);
    if (state.reason !== 'manual') {
        return h('span', { class: 'ri-excluded-pill', 'data-ri-reason': state.reason, 'data-ri-for': String(index) }, word);
    }
    return h('button', { type: 'button', class: 'ri-excluded-pill', 'data-ri-reason': 'manual', 'data-ri-for': String(index),
        'aria-label': `${state.label}. Show this message to the AI`,
        onclick: event => {
            event.preventDefault();
            event.stopPropagation();
            const currentIndex = Number(event.currentTarget?.getAttribute?.('data-ri-for') ?? index);
            showMessage(Number.isInteger(currentIndex) ? currentIndex : index);
        } },
    word, h('span', { class: 'ri-excluded-show', 'aria-hidden': 'true' }, 'Show'));
}

/** Put the reason on the message node and one pill in its header, or take both away. */
function paint(node, index, state) {
    const current = pillOf(node);
    if (!state.excluded) {
        node.removeAttribute?.('data-ri-excluded');
        current?.remove();
        return;
    }
    node.setAttribute('data-ri-excluded', state.reason);
    const wanted = state.reason === 'manual' ? 'BUTTON' : 'SPAN';
    if (current && current.tagName === wanted) {
        current.setAttribute('data-ri-reason', state.reason);
        current.setAttribute('data-ri-for', String(index));
        const word = current.querySelector('.ri-excluded-word');
        if (word && word.textContent !== state.label) word.textContent = state.label;
        if (state.reason === 'manual') current.setAttribute('aria-label', `${state.label}. Show this message to the AI`);
        return;
    }
    current?.remove();
    const pill = pillFor(state, index);
    const name = node.querySelector?.(':scope > .mes_block > .ch_name');
    if (name) { name.append(pill); return; }
    const block = node.querySelector?.(':scope > .mes_block') || node;
    const text = block.querySelector?.(':scope > .mes_text');
    if (text) block.insertBefore(pill, text); else block.append(pill);
}

/** Show again a message someone hid by hand, and bring its badge, the swipe arrows and the menu in line. */
async function showMessage(index) {
    const c = ctx();
    const message = c.chat?.[index];
    if (!message) return;
    message.is_system = false;
    document.querySelector?.(`#chat .mes[mesid="${index}"]`)?.setAttribute('is_system', 'false');
    refreshExcludedBadges();
    try { (await import('/script.js')).refreshSwipeButtons?.(); } catch { /* the arrows catch up on the next render */ }
    try { await c.saveChat?.(); } catch { /* the chat catches up on the next save */ }
    import('./message-menu.js').then(menu => menu.refreshMessageMenu()).catch(() => {});
}

/**
 * Draw the badge on every rendered message. coverage: chat index -> chapter number when the caller already built it;
 * otherwise the valid chapters of the open chat are read.
 * Returns how many messages carry a badge.
 */
export function refreshExcludedBadges({ coverage = null } = {}) {
    const chat = document.getElementById?.('chat');
    if (!chat?.querySelectorAll) return 0;
    const c = ctx();
    const messages = c.chat || [];
    const map = coverage || coverageMap(messages, c.chatMetadata || {});
    let shown = 0;
    for (const node of chat.querySelectorAll('.mes[mesid]')) {
        const index = Number(node.getAttribute?.('mesid'));
        if (!Number.isInteger(index)) continue;
        const state = exclusionStateFor(messages[index], map, index);
        if (state.excluded) shown++;
        paint(node, index, state);
    }
    return shown;
}

let started = false;
let refreshTimer = 0;

/** Wire the badges to the host once. Returns whether this call started them. */
export function startExcludedBadges() {
    if (started) return false;
    started = true;
    loadStyle();
    const soon = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(() => refreshExcludedBadges(), 60); };
    for (const name of [...EXCLUDED_EVENTS, ...RENDER_EVENTS]) on(name, soon);
    if (ctx().getCurrentChatId?.()) soon();
    return true;
}
