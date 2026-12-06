// B66 part 2: the reply marker. At her Small marker and Fully visible levels (Connections and models › Spend, Fallback
// notices), a reply whose background jobs ran on a route other than the job's first available one carries a small route
// mark under its text with the answering route's short name; a tap opens that reply's attempts (route, outcome, reason,
// time). A reply whose jobs answered on their first route has no mark. It reads src/route-log.js and sends nothing.
import { h } from './dom.js';
import { ctx, isReply, on, replyLabels } from '../st.js';
import { onRouteLog, passedOver, replyFallback } from '../route-log.js';
import { noticeLevel } from '../job-activity.js';
import { attemptWords, clockText, onNoticeLevel, routeName, routeShort, statJobName } from './connections-spend.js';

const MARK = 'ri-route-mark';
const ROW = 'ri-route-mark-row';
let popover = null;

const currentChat = () => { try { return String(ctx().getCurrentChatId?.() || ''); } catch { return ''; } };

/** The marker's words for one reply: { short, name } or null when it carries none. */
export function markerFor(chatId, index, message) {
    if (noticeLevel() === 'invisible' || !isReply(message)) return null;
    const record = replyFallback(chatId, index, String(message?.send_date ?? ''));
    if (!record) return null;
    const newest = record.jobs[0];
    const failed = (newest.lines || []).find(passedOver);
    const short = routeShort(newest.route, newest.profileId);
    const jobs = record.jobs.map(job => statJobName(job.job)).join(', ');
    const after = failed ? ` after ${routeName(failed.route, failed.profileId)} ${attemptWords({ ...failed, reason: '', ms: undefined }).replace(/\.$/, '')}` : '';
    return { short, name: `${jobs} on this reply ran on ${routeName(newest.route, newest.profileId)}${after}. Show the attempts`, record };
}

function closePopover({ focus = true } = {}) {
    if (!popover) return;
    const anchor = popover.riAnchor;
    popover.remove();
    popover = null;
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', keys, true);
    if (focus && anchor?.isConnected) anchor.focus({ preventScroll: true });
}
function outside(event) { if (popover && !popover.contains(event.target) && !popover.riAnchor?.contains(event.target)) closePopover({ focus: false }); }
function keys(event) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    closePopover();
}

/** The attempts of one reply, each job with its lines: route, outcome, reason and time. */
function attemptsView(record) {
    return record.jobs.map(job => h('section', { class: 'ri-route-pop-job', 'data-job': job.job },
        h('p', { class: 'ri-bar-pop-group' }, `${statJobName(job.job)}, ${clockText(job.at)}`),
        h('p', { class: 'ri-route-pop-answer' }, `Answered on ${routeName(job.route, job.profileId)}${job.model ? ` (${job.model})` : ''}.`),
        h('ol', { class: 'ri-route-pop-lines' }, (job.lines || []).map(line => h('li', { class: 'ri-route-pop-line', 'data-outcome': line.outcome },
            h('span', { class: 'ri-route-pop-route' }, `${clockText(line.t)} ${routeName(line.route, line.profileId)}${line.model ? ` (${line.model})` : ''}`),
            h('span', { class: 'ri-route-pop-words' }, attemptWords(line)))))));
}

function openAttempts(anchor, index) {
    closePopover({ focus: false });
    const message = ctx().chat?.[index];
    const marker = markerFor(currentChat(), index, message);
    if (!marker) return;
    const reply = replyLabels(ctx().chat || [])[index] || 'This reply';
    const title = `Routes for ${reply.toLowerCase().startsWith('reply') ? reply : 'this reply'}`;
    const close = h('button', { type: 'button', class: 'ri-bar-btn ri-route-pop-close', onclick: () => closePopover() }, 'Close');
    const pop = h('div', { class: 'ri-bar-pop ri-route-pop', role: 'dialog', 'aria-label': title, 'data-mesid': String(index) },
        h('p', { class: 'ri-bar-pop-title' }, title),
        h('p', { class: 'ri-bar-pop-meta' }, 'A background job of this reply fell back. Every attempt, oldest first.'),
        ...attemptsView(marker.record),
        h('div', { class: 'ri-bar-pop-actions' }, close));
    pop.riAnchor = anchor;
    document.body.append(pop);
    // Below the mark when it fits in the visible viewport, else above it; never past either side.
    const rect = anchor.getBoundingClientRect();
    const room = globalThis.visualViewport?.height || innerHeight;
    const height = pop.offsetHeight;
    const below = rect.bottom + 4;
    pop.style.top = `${Math.max(8, below + height <= room - 8 ? below : rect.top - height - 4)}px`;
    pop.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - pop.offsetWidth - 8))}px`;
    popover = pop;
    setTimeout(() => {
        document.addEventListener('pointerdown', outside, true);
        document.addEventListener('keydown', keys, true);
    }, 0);
    close.focus({ preventScroll: true });
}

function markNode(index, marker) {
    const button = h('button', { type: 'button', class: MARK, 'aria-label': marker.name, title: marker.name, 'aria-haspopup': 'dialog', 'data-mesid': String(index),
        onclick: event => { event.preventDefault(); event.stopPropagation(); openAttempts(button, index); } },
    h('span', { class: 'ri-route-mark-face' }, h('i', { class: 'fa-solid fa-route', 'aria-hidden': 'true' }), h('span', { class: 'ri-route-mark-label' }, marker.short)));
    return h('div', { class: ROW, 'data-mesid': String(index) }, button);
}

/** Put a mark on every reply on screen whose jobs fell back, and take it off every other. */
export function refreshRouteMarkers(doc = globalThis.document) {
    if (typeof doc?.querySelectorAll !== 'function') return;
    let chat = [];
    try { chat = ctx().chat || []; } catch { return; }
    const chatId = currentChat();
    for (const node of doc.querySelectorAll('#chat .mes[mesid]')) {
        const index = Number(node.getAttribute('mesid'));
        const block = node.querySelector('.mes_block');
        const old = block?.querySelector(`:scope > .${ROW}`);
        const marker = block && Number.isInteger(index) ? markerFor(chatId, index, chat[index]) : null;
        if (!marker) { old?.remove(); continue; }
        const stamp = `${marker.short}|${marker.name}|${marker.record.at}`;
        if (old?.dataset.stamp === stamp) continue;
        const fresh = markNode(index, marker);
        fresh.dataset.stamp = stamp;
        if (old) old.replaceWith(fresh);
        else {
            const text = block.querySelector(':scope > .mes_text');
            if (text) text.after(fresh); else block.append(fresh);
        }
    }
}

let started = false;
/** Draw the marks and keep them current. Called once when the extension loads. */
export function startRouteMarkers() {
    if (started || typeof globalThis.document?.querySelectorAll !== 'function') return;
    started = true;
    let armed = null;
    const later = () => {
        clearTimeout(armed);
        armed = setTimeout(() => { armed = null; try { refreshRouteMarkers(); } catch (error) { console.warn('Roleplay Instructions reply route marker', error); } }, 60);
    };
    for (const name of ['CHARACTER_MESSAGE_RENDERED', 'MORE_MESSAGES_LOADED', 'CHAT_CHANGED', 'MESSAGE_SWIPED', 'MESSAGE_DELETED', 'MESSAGE_EDITED', 'MESSAGE_UPDATED']) on(name, later);
    on('CHAT_CHANGED', () => closePopover({ focus: false }));
    onRouteLog(later);
    onNoticeLevel(later);
    later();
}
