// The composer bar (DESIGN.md 4.1, 4.6, 4.8, 4.9, 4.10): one row above SillyTavern's send form,
// in a container the extension owns. The jobs a tap runs live in quick-actions.js (the runner).
import { h } from './dom.js';
import { accessibleName, barPins, composerBar, costWords, kindOf, listQuickActions, moveBarPin, pinToBar,
    QUICK_ACTION_KINDS, setBarFolded, setBarTwoRows } from '../quick-actions.js';
import { LOOK_DEFAULTS, lookSettings, SCALE_RANGE, saveLook } from './theme/styles.js';
import { fitBottom } from './generate-sheet.js';
import { applyWrap, saveInlineSettings, shownWraps } from '../inline-direction.js';
import { installInlineUi } from './inline-direction.js';
import { touchLayoutRow } from './touch-layout.js';

export const HOLD_MS = 450;
export const SLOP_PX = 10;

/**
 * Pointer cancellation (WCAG 2.5.2): a tap acts on release inside the control; moving off,
 * a scroll (pointercancel) or a hold of HOLD_MS cancels it, and the hold opens the popover.
 */
export function createPressTracker({ onTap, onHold, holdMs = HOLD_MS, slop = SLOP_PX, setTimer = setTimeout, clearTimer = clearTimeout }) {
    let press = null;
    const reset = () => {
        if (press?.timer) clearTimer(press.timer);
        press = null;
    };
    return {
        get active() { return !!press; },
        down({ x, y, id = 0 }) {
            reset();
            press = { x, y, id, held: false };
            const mine = press;
            press.timer = setTimer(() => {
                if (press !== mine) return;
                mine.held = true;
                mine.timer = null;
                onHold?.();
            }, holdMs);
        },
        move({ x, y, id = 0 }) {
            if (!press || press.id !== id) return;
            if (Math.hypot(x - press.x, y - press.y) > slop) reset();
        },
        up({ inside, id = 0 }) {
            if (!press || press.id !== id) return false;
            const tap = !press.held && inside;
            reset();
            if (tap) onTap?.();
            return tap;
        },
        cancel: reset,
    };
}

/** How many pins fit beside the status slot and More (DESIGN.md 4.1, 4.10). */
export function fitPins({ width, hit, gap, status, more, queue = 0, count }) {
    // Row children are the pins, the status slot and More (and the queue chip while something waits),
    // with one gap between neighbors; n pins take n * hit + (n - 1) * gap.
    const room = width - status - more - 2 * gap - (queue ? queue + gap : 0);
    const fits = Math.max(0, Math.floor((room + gap) / (hit + gap)));
    const shown = Math.min(count, fits);
    return { shown, overflow: count - shown, fits };
}

const icon = name => h('i', { class: `fa-solid ${name}`, 'aria-hidden': 'true' });
const dot = () => h('span', { class: 'ri-bar-dot', 'aria-hidden': 'true' });
const iconOf = action => action.icon || QUICK_ACTION_KINDS[kindOf(action)]?.icon || 'fa-star';
const inkOf = action => QUICK_ACTION_KINDS[kindOf(action)]?.ink || 'setup';
const calls = action => QUICK_ACTION_KINDS[kindOf(action)]?.call !== 'code';

const state = {
    root: null, runner: null, popover: null, hostGenerating: false, live: null, timer: null,
    status: { state: 'idle' }, notice: null,
};

export const barElement = () => state.root;

function announce(text) {
    if (!state.live || !text) return;
    // Clearing first makes a repeated message speak again.
    state.live.textContent = '';
    setTimeout(() => { if (state.live) state.live.textContent = text; }, 30);
}

/** 4.6 status: idle, running, ready, failed or cancelled. */
export function setBarStatus(next) {
    const previous = state.status;
    state.status = { ...next, at: Date.now() };
    clearTimeout(state.cancelTimer);
    if (next.state === 'cancelled') state.cancelTimer = setTimeout(() => {
        if (state.status.state === 'cancelled') setBarStatus({ state: 'idle' });
    }, 3000);
    const words = {
        running: `${next.title || 'Request'} running.`,
        ready: `${next.count} ${next.count === 1 ? 'option' : 'options'} ready.`,
        failed: `${next.title || 'Request'} failed. ${next.error || ''}`.trim(),
        cancelled: `${next.title || 'Request'} cancelled.`,
        done: next.message,
    }[next.state];
    if (words && (previous.state !== next.state || next.message)) announce(words);
    if (next.state === 'done') state.status = { state: 'idle' };
    renderBar();
}

export const barStatus = () => state.status;

/**
 * A note in the status slot while the bar is idle (B19: a route fallback, a route back, the spend warning).
 * notice: null, or { id, label, text, tone, count, actions: [{ label, run }], onDismiss }. The slot shows the short label;
 * a tap opens a popover with the full text, the actions and Dismiss. Running, ready and failed states take the slot first.
 */
export function setBarNotice(notice, slot = 'main') {
    // Each caller owns one slot (the spend notes 'main', the trim guard 'memory'), so clearing one never clears another.
    state.notices ||= new Map();
    if (notice) state.notices.set(slot, notice); else state.notices.delete(slot);
    state.notice = state.notices.get('memory') || state.notices.get('main') || [...state.notices.values()][0] || null;
    // Only the notice's own popover closes with it. A background job that clears a notice nobody saw must not shut the
    // More menu or a pin's options under her finger.
    if (!state.notice && state.popover?.riAnchor?.classList?.contains('ri-bar-notice')) closePopover();
    renderBar();
}

function closePopover() {
    const onClose = state.popover?.riOnClose;
    state.popover?.remove();
    state.popover = null;
    if (onClose) setTimeout(onClose, 0);
    document.removeEventListener('pointerdown', outsidePopover, true);
    document.removeEventListener('keydown', popoverKeys, true);
}
function outsidePopover(event) {
    if (state.popover && !state.popover.contains(event.target)) closePopover();
}
function popoverKeys(event) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    const anchor = state.popover?.riAnchor;
    closePopover();
    anchor?.focus?.({ preventScroll: true });
}

/** A popover anchored from the bottom, above its control and inside the visible viewport. */
function openPopover(anchor, content, label) {
    closePopover();
    const pop = h('div', { class: 'ri-bar-pop', role: 'dialog', 'aria-label': label }, content);
    pop.riAnchor = anchor;
    document.body.append(pop);
    const rect = anchor.getBoundingClientRect();
    fitBottom(pop, Math.max(pop.offsetHeight + 4, rect.top - 6));
    const width = pop.offsetWidth;
    pop.style.left = `${Math.max(8, Math.min(rect.left + rect.width / 2 - width / 2, innerWidth - width - 8))}px`;
    state.popover = pop;
    setTimeout(() => {
        document.addEventListener('pointerdown', outsidePopover, true);
        document.addEventListener('keydown', popoverKeys, true);
    }, 0);
    pop.querySelector('button')?.focus({ preventScroll: true });
    return pop;
}

function popButton(label, action, extra = {}) {
    return h('button', { type: 'button', class: 'ri-bar-btn', ...extra, onclick: action }, label);
}

function holdPopover(action, anchor) {
    const kind = kindOf(action);
    const connection = state.runner?.connection?.(action) || '';
    const pins = composerBar().pins;
    const at = pins.indexOf(action.id);
    const content = [
        h('p', { class: 'ri-bar-pop-title' }, action.title),
        h('p', { class: 'ri-bar-pop-meta' }, QUICK_ACTION_KINDS[kind]?.name || 'Quick action'),
        h('p', { class: 'ri-bar-pop-cost', 'data-call': QUICK_ACTION_KINDS[kind]?.call },
            QUICK_ACTION_KINDS[kind]?.call === 'extra' && dot(), costWords(kind, connection)),
        h('div', { class: 'ri-bar-pop-actions' },
            popButton('Edit', () => { closePopover(); state.runner?.edit?.(action); }),
            popButton('Move left', () => { moveBarPin(action.id, -1); closePopover(); renderBar(); }, { disabled: at <= 0 }),
            popButton('Move right', () => { moveBarPin(action.id, 1); closePopover(); renderBar(); }, { disabled: at < 0 || at >= pins.length - 1 }),
            popButton('Unpin', () => { pinToBar(action.id, false); closePopover(); renderBar(); announce(`${action.title} unpinned.`); })),
    ];
    openPopover(anchor, content, `${action.title} options`);
}

function moreMenu(anchor, overflow) {
    const pinned = new Set(composerBar().pins);
    const rows = [];
    if (overflow.length) {
        rows.push(h('p', { class: 'ri-bar-pop-group' }, 'Pinned'));
        for (const action of overflow) rows.push(moreRow(action, true));
    }
    const others = listQuickActions('', { allKinds: true }).filter(action => !pinned.has(action.id));
    for (const [kind, def] of Object.entries(QUICK_ACTION_KINDS)) {
        const group = others.filter(action => kindOf(action) === kind);
        if (!group.length) continue;
        rows.push(h('p', { class: 'ri-bar-pop-group' }, def.name));
        for (const action of group) rows.push(moreRow(action, false));
    }
    rows.push(h('p', { class: 'ri-bar-pop-group' }, 'More'),
        popButton('All quick actions', () => { closePopover(); state.runner?.openAll?.(anchor); }),
        state.runner?.openSettings && popButton('Bar settings', () => { closePopover(); state.runner.openSettings(); }));
    openPopover(anchor, rows, 'More quick actions');
}

function moreRow(action, pinned) {
    const disabled = calls(action) && busy();
    const run = h('button', { type: 'button', class: 'ri-bar-btn', 'data-ink': inkOf(action), disabled,
        'aria-label': accessibleName(action),
        onclick: event => { closePopover(); state.runner?.run(action, state.root?.querySelector('.ri-bar-more') || event.currentTarget); } },
    icon(iconOf(action)), action.title, QUICK_ACTION_KINDS[kindOf(action)]?.call === 'extra' && dot());
    const pin = popButton(pinned ? 'Unpin' : 'Pin', () => {
        pinToBar(action.id, !pinned);
        closePopover();
        renderBar();
        announce(`${action.title} ${pinned ? 'unpinned' : 'pinned'}.`);
    }, { 'aria-label': `${pinned ? 'Unpin' : 'Pin'} ${action.title}` });
    return h('div', { class: 'ri-bar-pop-row' }, run, pin);
}

// Model-calling icons wait while a bar request runs or SillyTavern generates its own reply.
const busy = () => state.status.state === 'running' || state.hostGenerating || globalThis.document?.body?.dataset?.generating === 'true';

function pinButton(action) {
    const control = h('button', { type: 'button', class: 'ri-bar-icon ri-bar-pin', 'data-ink': inkOf(action),
        'data-kind': kindOf(action), 'data-action-id': action.id, 'aria-label': accessibleName(action), title: action.title,
        'aria-haspopup': QUICK_ACTION_KINDS[kindOf(action)]?.sheet ? 'dialog' : null },
    icon(iconOf(action)), QUICK_ACTION_KINDS[kindOf(action)]?.call === 'extra' && dot());
    // While a picture is on its way or one failed, a tap on Picture opens their list (her ask of 5 December).
    const picture = kindOf(action) === 'picture' && pictureState(state.picture);
    if (picture) {
        control.dataset.picture = picture;
        control.setAttribute('aria-label', `${accessibleName(action)}, ${pictureWords(state.picture)}. Open the list`);
        control.setAttribute('aria-haspopup', 'dialog');
    }
    wirePress(control, () => (picture ? picturePopover(action, control) : state.runner?.run(action, control)), () => holdPopover(action, control));
    return control;
}

// ---------- The Picture pin's own state (her ask of 5 December) ----------

/**
 * Pictures on their way or failed, as scene-picture-page.js reports them. view: null, or { drawing: [{ key, label, note,
 * cancel }], failed: [{ key, label, error, retry, dismiss }] }. The Picture pin's dot blinks while a picture draws and turns
 * red when one failed; a tap then opens the list, with Cancel, Try again, Dismiss and Draw another.
 */
export function setBarPicture(view) {
    const before = pictureState(state.picture);
    state.picture = view && (view.drawing?.length || view.failed?.length) ? view : null;
    const now = pictureState(state.picture);
    if (now !== before && now) announce(now === 'failed' ? 'A picture failed. Tap Picture to see why.' : 'Picture drawing.');
    if (state.popover?.riPicture) {
        if (state.picture) state.popover.replaceChildren(...pictureRows(state.popover.riPicture));
        else closePopover();
    }
    renderBar();
}

export const barPicture = () => state.picture;

function pictureState(view) {
    if (view?.failed?.length) return 'failed';
    return view?.drawing?.length ? 'drawing' : '';
}

function pictureWords(view) {
    const drawing = view.drawing.length, failed = view.failed.length;
    return [drawing ? `${drawing} ${drawing === 1 ? 'picture' : 'pictures'} drawing` : '', failed ? `${failed} failed` : ''].filter(Boolean).join(', ');
}

function pictureRows(action) {
    const view = state.picture;
    if (!view) return [];
    const row = (item, note, buttons) => h('li', { class: 'ri-bar-job', 'data-state': buttons.length > 1 ? 'failed' : 'running' },
        h('span', { class: 'ri-bar-job-name' }, item.label), h('span', { class: 'ri-bar-job-meta' }, note),
        h('span', { class: 'ri-bar-pop-actions' }, buttons));
    const drawing = view.drawing.map(item => row(item, item.note, [popButton('Cancel', () => item.cancel())]));
    const failed = view.failed.map(item => row(item, item.error, [popButton('Try again', () => { closePopover(); item.retry(); }), popButton('Dismiss', () => item.dismiss())]));
    return [
        h('p', { class: 'ri-bar-pop-title' }, 'Pictures'),
        drawing.length ? [h('p', { class: 'ri-bar-pop-group' }, 'On the way'), h('ul', { class: 'ri-bar-jobs' }, drawing)] : null,
        failed.length ? [h('p', { class: 'ri-bar-pop-group' }, 'Failed'), h('ul', { class: 'ri-bar-jobs' }, failed)] : null,
        h('div', { class: 'ri-bar-pop-actions' }, popButton('Draw another', () => { closePopover(); state.runner?.run(action); }, { disabled: busy() })),
    ];
}

function picturePopover(action, anchor) {
    if (state.popover?.riPicture) { closePopover(); return; }
    const pop = openPopover(anchor, pictureRows(action), 'Pictures');
    pop.riPicture = action;
}

/**
 * Tap on release, cancel on move-off, scroll or hold; keyboard activation uses click.
 * `keepFocus` never lets the control take focus from the message box (the wrap buttons, B42).
 */
function wirePress(control, onTap, onHold, { keepFocus = false } = {}) {
    const tracker = createPressTracker({ onTap: () => { if (!control.disabled) onTap(); }, onHold });
    if (keepFocus) control.addEventListener('mousedown', event => event.preventDefault());
    control.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        // Keep the message box focused so the keyboard and cursor stay as they were.
        if (keepFocus || document.activeElement?.id === 'send_textarea') event.preventDefault();
        tracker.down({ x: event.clientX, y: event.clientY, id: event.pointerId });
    });
    control.addEventListener('pointermove', event => {
        tracker.move({ x: event.clientX, y: event.clientY, id: event.pointerId });
        if (!tracker.active) return;
        const rect = control.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) tracker.cancel();
    });
    control.addEventListener('pointerup', event => {
        const rect = control.getBoundingClientRect();
        const inside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
        tracker.up({ inside, id: event.pointerId });
    });
    // The tap already acted on release. Without this, the browser's follow-up mouse events and click
    // land on whatever now sits under the finger (the Generate sheet's text box) and focus it.
    control.addEventListener('touchend', event => { if (event.cancelable) event.preventDefault(); });
    control.addEventListener('pointercancel', () => tracker.cancel());
    control.addEventListener('pointerleave', () => tracker.cancel());
    control.addEventListener('contextmenu', event => event.preventDefault());
    control.addEventListener('click', event => {
        // Pointer taps were handled on release; a click with no pointer detail is the keyboard.
        if (event.detail === 0) onTap();
    });
    control.addEventListener('keydown', event => {
        if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) { event.preventDefault(); onHold(); }
    });
}

// ---------- The wrap buttons (B42) ----------

function wrapPopover(wrap, anchor) {
    openPopover(anchor, [
        h('p', { class: 'ri-bar-pop-title' }, wrap.label),
        h('p', { class: 'ri-bar-pop-meta' }, wrap.help),
        h('div', { class: 'ri-bar-pop-actions' },
            popButton('Hide', () => {
                saveInlineSettings({ [wrap.id]: false });
                closePopover();
                renderBar();
                announce(`${wrap.label} button hidden. Turn it back on in Story controls, Notes inside your message.`);
            })),
    ], `${wrap.label} button`);
}

function wrapButton(wrap) {
    const control = h('button', { type: 'button', class: 'ri-bar-icon ri-bar-wrap', 'data-ink': wrap.ink, 'data-wrap': wrap.id,
        'aria-label': `${wrap.name}, ${wrap.label}`, title: wrap.label }, icon(wrap.icon));
    wirePress(control, () => applyWrap(wrap), () => wrapPopover(wrap, control), { keepFocus: true });
    return control;
}

function noticeButton(notice) {
    const full = notice.count > 1 ? `${notice.text} (${notice.count} notes)` : notice.text;
    // B66: the label sits in its own span so a long one ends in an ellipsis inside the chip's padding, never cut at its edge.
    // Her ask of 4 December: a note is one small icon, the size of the other buttons; its words and Dismiss open on a tap.
    const control = h('button', { type: 'button', class: 'ri-bar-status-button ri-bar-notice ri-bar-alert', 'data-tone': notice.tone || 'problem',
        'aria-label': full, 'aria-haspopup': 'dialog', title: full }, icon(notice.icon || 'fa-circle-info'));
    control.addEventListener('click', () => {
        if (state.popover?.riAnchor === control) { closePopover(); return; }
        const done = () => closePopover();
        const actions = (notice.actions || []).map(action => h('button', { type: 'button', class: 'ri-bar-btn',
            onclick: () => { done(); action.run?.(); } }, action.label));
        const dismiss = h('button', { type: 'button', class: 'ri-bar-btn', onclick: () => { done(); notice.onDismiss?.(); } }, 'Dismiss');
        openPopover(control, [h('p', { class: 'ri-bar-notice-text' }, full), h('div', { class: 'ri-bar-notice-actions' }, actions, dismiss)], notice.label);
    });
    return control;
}

// ---------- Background job activity (B66) ----------

/**
 * The longer background jobs, as src/job-activity.js reports them. activity: null, or { running: [...], recent: [...],
 * notice, level, onOpen(job), onSeen(), onRetry(item) }. It draws as its own small chip beside the pins, so it never takes
 * the status slot from a tapped request she is waiting on.
 */
export function setBarActivity(activity) {
    const before = state.activity;
    state.activity = activity;
    const said = activityWords(activity);
    if (said && said !== activityWords(before)) announce(said);
    if (!activity && state.popover?.riAnchor?.classList?.contains('ri-bar-activity')) closePopover();
    renderBar();
}

export const barActivity = () => state.activity;

function activityState(activity) {
    if (activity?.notice) return activity.notice.ok ? 'done' : 'failed';
    return activity?.running?.length ? 'running' : '';
}

/** What a screen reader hears once when the activity changes. */
function activityWords(activity) {
    const kind = activityState(activity);
    if (kind === 'running') return `${activity.running[0].name} running in the background.`;
    if (kind) return `${activity.notice.text.replace(/\.$/, '')}.`;
    return '';
}

const ACTIVITY_ICONS = { running: 'fa-gear', done: 'fa-check', failed: 'fa-triangle-exclamation' };
const timeOf = time => new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });

function activityList(activity) {
    const row = (item, words) => h('li', { class: 'ri-bar-job', 'data-job': item.job, 'data-state': words.state },
        h('span', { class: 'ri-bar-job-name' }, icon(ACTIVITY_ICONS[words.state]), item.name),
        h('span', { class: 'ri-bar-job-meta' }, words.meta));
    const running = activity.running.map(item => row(item, { state: 'running',
        meta: `Running since ${timeOf(item.startedAt)}${item.waiting ? `. ${item.waiting}` : item.route ? `, on ${activity.routeName?.(item.route) || item.route}` : ''}` }));
    const recent = activity.recent.slice(0, 6).map(item => row(item, { state: item.ok ? 'done' : 'failed',
        meta: `${item.ok ? 'Done' : 'Failed'} ${timeOf(item.at)}${item.route ? `, on ${activity.routeName?.(item.route) || item.route}` : ''}. ${item.text}` }));
    return [
        running.length ? [h('p', { class: 'ri-bar-pop-group' }, 'Running'), h('ul', { class: 'ri-bar-jobs' }, running)] : null,
        recent.length ? [h('p', { class: 'ri-bar-pop-group' }, 'Finished'), h('ul', { class: 'ri-bar-jobs' }, recent)] : null,
        h('p', { class: 'ri-bar-pop-meta' }, 'Capture and judgment calls run after every reply and stay off this list. Connections and models › Spend counts each of them under Requests by day.'),
    ];
}

function activityButton(activity) {
    const kind = activityState(activity);
    const first = kind === 'running' ? activity.running[0] : activity.notice;
    const more = kind === 'running' && activity.running.length > 1 ? ` +${activity.running.length - 1}` : '';
    const label = (kind === 'running' ? `${first.name} ${first.waiting ? first.waiting.charAt(0).toLowerCase() + first.waiting.slice(1) : 'running in the background'}${more ? `, and ${activity.running.length - 1} more` : ''}` : first.text).replace(/\.$/, '');
    const control = h('button', { type: 'button', class: `ri-bar-status-button ri-bar-activity${kind === 'failed' ? ' ri-bar-alert' : ''}`, 'data-state': kind, 'data-job': first.job,
        'aria-label': `${label}. Open the job list`, 'aria-haspopup': 'dialog', title: label },
    icon(ACTIVITY_ICONS[kind]), h('span', { class: 'ri-bar-chip-label' }, `${first.short}${more}`));
    control.addEventListener('click', () => {
        if (state.popover?.riAnchor === control) { closePopover(); return; }
        const notice = activity.notice;
        const seen = () => { if (notice) activity.onSeen?.(); };
        const act = (text, run) => h('button', { type: 'button', class: 'ri-bar-btn', onclick: () => { closePopover(); run(); } }, text);
        const head = notice ? [h('p', { class: 'ri-bar-notice-text', role: notice.ok ? 'status' : 'alert' }, `${notice.text.replace(/\.$/, '')}.`),
            h('div', { class: 'ri-bar-notice-actions' },
                !notice.ok && notice.retry ? act('Retry', () => activity.onRetry?.(notice)) : null,
                act(notice.ok ? 'Open' : 'Open the page', () => { seen(); activity.onOpen?.(notice.job); }),
                act('Dismiss', seen))] : [];
        const pop = openPopover(control, [h('p', { class: 'ri-bar-pop-title' }, 'Background jobs'), head, activityList(activity)], 'Background jobs');
        // A done note clears once she has seen it; a failed one waits for Retry or Dismiss.
        if (notice?.ok) pop.riOnClose = seen;
    });
    return control;
}

/** The words of a status button (W3-2B): an options run says what it is doing, and a ready one says what waits. */
export function statusWords(status) {
    if (status.state === 'ready' && status.kind === 'options') return `${status.count} ${status.count === 1 ? 'option' : 'options'} ready`;
    if (status.state === 'running' && status.kind === 'options') {
        const count = Math.round(Number(status.count));
        return Number.isFinite(count) && count > 0 ? `Generating ${count} options...` : 'Generating options...';
    }
    return 'Stop';
}

/** The status slot. While it has nothing to say, the wrap buttons (B42) take its reserved width, clear of the middle of the bar. */
function statusSlot(wraps) {
    const { status } = state;
    const slot = h('div', { class: 'ri-bar-status' });
    if (status.state === 'idle' || status.state === 'done') {
        if (state.notice) slot.append(noticeButton(state.notice));
        else if (wraps) slot.append(wraps);
        return slot;
    }
    const runner = state.runner;
    let control;
    if (status.state === 'running') {
        const elapsed = Math.floor((Date.now() - status.startedAt) / 1000);
        control = h('button', { type: 'button', class: 'ri-bar-status-button', 'data-tone': status.kind === 'options' ? 'call' : 'reply',
            'aria-label': `Stop ${status.title || 'request'}`, onclick: () => runner?.stop?.() },
        icon('fa-stop'), statusWords(status), elapsed >= 10 && h('span', { class: 'ri-bar-elapsed' }, `${elapsed}s`));
        // Redraw only when the elapsed counter changes, from 10 s on, so a press on Stop is not
        // interrupted by a redraw that replaces the button under the finger.
        clearTimeout(state.timer);
        const tick = () => {
            if (state.status !== status) return;
            const seconds = Math.floor((Date.now() - status.startedAt) / 1000);
            const counter = state.root?.querySelector('.ri-bar-status-button .ri-bar-elapsed');
            if (counter) counter.textContent = `${seconds}s`;
            else if (seconds >= 10) { renderBar(); return; }
            state.timer = setTimeout(tick, seconds >= 9 ? 1000 : (10 - seconds) * 1000);
        };
        state.timer = setTimeout(tick, elapsed >= 9 ? 1000 : (10 - elapsed) * 1000);
    } else if (status.state === 'ready') {
        control = h('button', { type: 'button', class: 'ri-bar-status-button', 'data-tone': 'ready',
            'aria-label': `View ${status.count} ${status.count === 1 ? 'option' : 'options'}`, onclick: () => runner?.view?.() },
        icon('fa-circle-check'), statusWords(status));
    } else if (status.state === 'failed') {
        const said = `${status.title || 'Request'} failed.${status.error ? ` ${status.error}` : ''}`;
        control = h('button', { type: 'button', class: 'ri-bar-status-button ri-bar-alert', 'data-tone': 'problem',
            'aria-label': `${status.title || 'Request'} failed. Open the error or dismiss it`, 'aria-haspopup': 'dialog', title: said },
        icon('fa-triangle-exclamation'));
        control.addEventListener('click', () => {
            if (state.popover?.riAnchor === control) { closePopover(); return; }
            const act = (text, run) => h('button', { type: 'button', class: 'ri-bar-btn', onclick: () => { closePopover(); run(); } }, text);
            openPopover(control, [h('p', { class: 'ri-bar-notice-text', role: 'alert' }, said),
                h('div', { class: 'ri-bar-notice-actions' }, act('Open the error', () => runner?.showFailure?.()),
                    act('Dismiss', () => { if (state.status === status) setBarStatus({ state: 'idle' }); }))], `${status.title || 'Request'} failed`);
        });
    } else if (status.state === 'cancelled') {
        control = h('span', { class: 'ri-bar-status-button', role: 'note' }, icon('fa-ban'), 'Cancelled');
    }
    if (control) slot.append(control);
    return slot;
}

function layoutPins(row, pins, more) {
    const controls = [...row.querySelectorAll('.ri-bar-pin')];
    controls.forEach(control => { control.hidden = false; });
    if (!controls.length || !row.clientWidth || composerBar().twoRows) return [];
    const styles = getComputedStyle(row);
    const gap = parseFloat(styles.columnGap) || 0;
    const padding = parseFloat(styles.paddingLeft) + parseFloat(styles.paddingRight);
    // The queue chip and the job activity chip (B66) each take their width and one gap before the pins get theirs.
    const activity = row.querySelector(':scope > .ri-bar-activity');
    const wraps = row.querySelector(':scope > .ri-bar-wraps');
    const fitted = () => {
        const queue = (row.querySelector('.ri-bar-queue:not([hidden])')?.offsetWidth || 0) + (activity ? activity.offsetWidth + gap : 0);
        const { shown } = fitPins({ width: row.clientWidth - padding, hit: controls[0].offsetWidth, gap,
            status: row.querySelector('.ri-bar-status').offsetWidth, more: more.offsetWidth + (wraps ? wraps.offsetWidth + gap : 0), queue, count: controls.length });
        controls.forEach((control, index) => { control.hidden = index >= shown; });
        return shown;
    };
    if (activity) delete activity.dataset.compact;
    let shown = fitted();
    // With a request running and the wrap buttons beside the pins, a narrow bar has no room for the job's name: the chip
    // keeps its icon, its state and its accessible name, and the row never scrolls sideways.
    if (activity && row.scrollWidth > row.clientWidth + 1) {
        activity.dataset.compact = 'true';
        shown = fitted();
    }
    return pins.slice(shown);
}

/**
 * SillyTavern saves its settings a second after the last change, so a page closed or reloaded inside that second
 * loses it. Folding the bar and restoring a quick action write at once.
 */
export async function saveSettingsNow() {
    try { await (await import('/script.js')).saveSettings(); } catch { /* the delayed save still runs */ }
}

// ---------- The fold handle and other fixed controls (B25) ----------

const HANDLE_EDGE_PX = 4;
const HANDLE_STEP_PX = 8;
const CLICKABLE = 'button, a, input, select, textarea, summary, label, [role="button"], [tabindex], [onclick]';
const clickable = node => node.matches?.(CLICKABLE) || getComputedStyle(node).cursor === 'pointer';

/**
 * The elements that sit above the fold's own layer at five by three points of a spot. `probe` stands in for the
 * fold at a spot it has not moved to yet, so the whole test is reads.
 */
function handleBlockers(probe, rect) {
    const found = new Set();
    for (const fx of [0.1, 0.3, 0.5, 0.7, 0.9]) {
        for (const fy of [0.15, 0.5, 0.85]) {
            const stack = document.elementsFromPoint(rect.x + rect.width * fx, rect.y + rect.height * fy);
            const mine = stack.indexOf(probe);
            for (const node of mine < 0 ? stack : stack.slice(0, mine)) if (!state.root.contains(node)) found.add(node);
        }
    }
    return [...found];
}

/** One more than the highest z-index in the blockers' ancestry, so the handle takes the tap they would have taken. */
function zAbove(blockers) {
    let top = 2;
    for (const node of blockers) {
        for (let at = node; at && at !== document.body; at = at.parentElement) {
            const z = Number.parseInt(getComputedStyle(at).zIndex, 10);
            if (Number.isFinite(z)) top = Math.max(top, z);
        }
    }
    return top + 1;
}

/**
 * Keep the fold handle tappable. Another extension's fixed bar can sit on the handle's box (Pathweaver's bar
 * does when ours is folded). With nothing above the handle it stays where the stylesheet puts it. Otherwise it
 * moves sideways, in 8 px steps, to the nearest spot with no control from another extension under it, and
 * takes a z-index above whatever plain surface still covers that spot. With no free spot it stays put.
 */
let lastFoldCheck = { sig: '', at: 0 };

/** Keep the folded bar handle clear of host buttons without hiding clickable controls. */
export function clearFoldHandle() {
    const root = state.root;
    const fold = root?.querySelector('.ri-bar-fold');
    if (!fold || root.hidden || !fold.getClientRects().length) {
        lastFoldCheck.sig = '';
        return;
    }
    const sheld = document.getElementById('sheld');
    const blockers = document.querySelectorAll('.drawer-content:not([style*="display: none"]), .popup').length;
    const sig = [
        Math.round(root.offsetWidth),
        Math.round(fold.offsetWidth),
        root.className,
        root.childElementCount,
        sheld ? `${Math.round(sheld.offsetLeft)}:${Math.round(sheld.offsetWidth)}:${Math.round(sheld.offsetHeight)}` : '',
        document.documentElement?.clientWidth || 0,
        document.documentElement?.clientHeight || 0,
        blockers,
        fold.style.getPropertyValue('--ri-fold-shift') || '0',
    ].join('|');
    const now = Date.now();
    if (sig === lastFoldCheck.sig && now - lastFoldCheck.at < 250) return;
    lastFoldCheck = { sig, at: now };

    // One read of the fold, then hit-test every candidate spot against a probe at the fold's own layer, so the page
    // lays out once instead of once per step. Writing the shift between tests was the O(N) freeze.
    const current = Math.abs(parseFloat(fold.style.getPropertyValue('--ri-fold-shift'))) || 0;
    const box = fold.getBoundingClientRect();
    const bar = root.getBoundingClientRect();
    const height = box.height, width = box.width;
    const x0 = box.x - current; // the fold's spot with no shift
    const limit = Math.floor((bar.width - width) / 2) - HANDLE_EDGE_PX;
    const holder = fold.parentElement;
    let probe = null;
    if (holder && document.createElement) {
        const top = box.top - holder.getBoundingClientRect().top;
        probe = document.createElement('div');
        probe.setAttribute('aria-hidden', 'true');
        probe.style.cssText = `position:absolute;left:0;right:0;pointer-events:auto;background:transparent;top:${top}px;height:${height}px;z-index:2;`;
        holder.append(probe);
    }
    let chosen = null;
    if (probe) {
        for (let step = 0; step <= limit && !chosen; step += HANDLE_STEP_PX) {
            for (const shift of step ? [-step, step] : [0]) {
                const covering = handleBlockers(probe, { x: x0 + shift, y: box.y, width, height });
                if (covering.some(clickable)) continue;
                chosen = { shift, covering };
                break;
            }
        }
        probe.remove();
    } else {
        chosen = { shift: 0, covering: handleBlockers(fold, box) };
    }
    const shift = chosen ? chosen.shift : 0;
    const z = chosen && chosen.covering.length ? zAbove(chosen.covering) : 0;
    fold.style.setProperty('--ri-fold-shift', `${shift}px`);
    if (z) fold.style.setProperty('--ri-fold-z', String(z)); else fold.style.removeProperty('--ri-fold-z');
    lastFoldCheck.sig = sig.replace(/[^|]+$/, `${shift}px`);
}

/** Re-check the handle when the page resizes or another extension changes the send area. */
function watchFoldHandle() {
    let queued = 0;
    const later = () => { cancelAnimationFrame(queued); queued = requestAnimationFrame(() => clearFoldHandle()); };
    addEventListener('resize', later);
    const sheld = document.querySelector('#form_sheld');
    if (sheld && globalThis.MutationObserver) {
        new MutationObserver(records => { if (records.some(record => !state.root.contains(record.target))) later(); })
            .observe(sheld, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    }
}

/** Draw or redraw the bar into its container. */
export function renderBar() {
    const root = state.root;
    if (!root || !state.runner) return;
    const context = state.runner.context();
    root.hidden = !context.chatOpen;
    root.dataset.off = String(!context.enabled);
    const folded = composerBar().folded;
    root.dataset.folded = String(folded && context.enabled);
    if (!context.chatOpen) return;
    const pins = barPins();
    const disabled = busy();
    const active = root.contains(document.activeElement) ? document.activeElement : null;
    const focused = active && (active.dataset.actionId ? `[data-action-id="${CSS.escape(active.dataset.actionId)}"]`
        : ['.ri-bar-fold', '.ri-bar-rows', '.ri-bar-more', '.ri-bar-queue', '.ri-bar-activity', '.ri-bar-status .ri-bar-status-button'].find(name => active.matches(name)));
    const fold = h('button', { type: 'button', class: 'ri-bar-fold', 'aria-expanded': String(!folded),
        'aria-controls': 'ri_composer_bar_row', 'aria-label': folded ? 'Open quick actions' : 'Fold quick actions',
        onclick: () => { setBarFolded(!composerBar().folded); saveSettingsNow(); renderBar(); root.querySelector('.ri-bar-fold')?.focus({ preventScroll: true }); } },
    h('span', { class: 'ri-bar-fold-face' }, icon('fa-chevron-down')));
    const queued = context.queued || 0;
    const queue = h('button', { type: 'button', class: 'ri-bar-icon ri-bar-queue', hidden: !queued,
        'aria-label': `${queued} queued for your next message`, onclick: event => state.runner.openQueue?.(event.currentTarget) },
    icon('fa-signs-post'), h('span', {}, String(queued)));
    const controls = pins.map(action => {
        const control = pinButton(action);
        const running = state.status.state === 'running' && state.status.actionId === action.id;
        control.dataset.running = String(running);
        control.dataset.failed = String(state.status.state === 'failed' && state.status.actionId === action.id);
        // The Picture pin stays open while its list has something in it, so Cancel is reachable during a reply.
        if (calls(action) && disabled && !control.dataset.picture) control.disabled = true;
        return control;
    });
    const wraps = shownWraps();
    const wrapGroup = wraps.length ? h('div', { class: 'ri-bar-wraps', role: 'group', 'aria-label': 'Wrap text' }, wraps.map(wrapButton)) : null;
    const status = statusSlot(wrapGroup);
    const more = h('button', { type: 'button', class: 'ri-bar-icon ri-bar-more', 'aria-label': 'More quick actions',
        'aria-haspopup': 'dialog', title: 'More quick actions' }, icon('fa-ellipsis'));
    const twoRows = composerBar().twoRows;
    const rows = h('button', { type: 'button', class: 'ri-bar-icon ri-bar-rows', 'aria-pressed': String(twoRows),
        'aria-label': twoRows ? 'Back to one row' : 'Show every pin in two rows', title: twoRows ? 'Back to one row' : 'Show every pin in two rows',
        onclick: () => { setBarTwoRows(!composerBar().twoRows); saveSettingsNow(); renderBar(); root.querySelector('.ri-bar-rows')?.focus({ preventScroll: true }); } },
    icon(twoRows ? 'fa-angles-down' : 'fa-angles-up'));
    const activity = activityState(state.activity) ? activityButton(state.activity) : null;
    const row = h('div', { class: 'ri-bar-row', id: 'ri_composer_bar_row', role: 'toolbar', 'aria-label': 'Quick actions', 'data-rows': twoRows ? 'two' : 'one' },
        queue, h('div', { class: 'ri-bar-pins' }, controls), wrapGroup && !status.contains(wrapGroup) ? wrapGroup : null,
        activity, status, rows, more);
    root.replaceChildren(h('div', { class: 'ri-bar-handle-row' }, context.enabled && fold), row,
        h('div', { class: 'ri-bar-strip', 'aria-hidden': 'true' }), state.live);
    let overflow = [];
    // The two-row button shows when pins are hidden for lack of room, and while two rows are on. When nothing
    // overflows every pin already fits, so hiding the button needs no second fit.
    const relayout = () => { rows.hidden = false; overflow = layoutPins(row, pins, more); rows.hidden = !twoRows && !overflow.length; };
    relayout();
    state.relayout = relayout;
    wirePress(more, () => moreMenu(more, overflow), () => moreMenu(more, overflow));
    if (focused) root.querySelector(focused)?.focus({ preventScroll: true });
    clearFoldHandle();
}

/**
 * Mount the bar above the send form. When an extension that rebuilds the layout hides the
 * send form's row, the bar mounts above the chat form instead.
 */
export function placeBar() {
    const input = document.querySelector('#send_textarea');
    if (!input || !state.root) return;
    const form = input.closest('#send_form');
    const shown = node => node && getComputedStyle(node).display !== 'none' && node.getClientRects().length > 0;
    const sheld = document.querySelector('#form_sheld');
    const anchor = shown(form) ? form : sheld && shown(sheld) ? sheld : input.parentElement;
    if (state.root.nextElementSibling !== anchor) anchor.before(state.root);
    state.root.dataset.placement = anchor === form ? 'send-form' : 'chat-form';
}

/**
 * @param {object} runner the jobs: context(), run(action, trigger), stop(), view(), showFailure(),
 *   openQueue(trigger), openAll(trigger), edit(action), openSettings(), connection(action)
 */
export function mountComposerBar(runner) {
    state.runner = runner;
    if (!state.root) {
        state.live = h('span', { class: 'ri-visually-hidden', 'aria-live': 'polite', role: 'status' });
        state.root = h('div', { id: 'ri_composer_bar', class: 'ri-bar' });
        if (globalThis.ResizeObserver) new ResizeObserver(() => state.relayout?.()).observe(state.root);
        document.addEventListener('ri-look-change', () => renderBar());
        watchFoldHandle();
    }
    installInlineUi();
    placeBar();
    renderBar();
    return state.root;
}

export function setHostGenerating(on) {
    if (state.hostGenerating === !!on) return;
    state.hostGenerating = !!on;
    renderBar();
}

export function toggleBarHidden(force) {
    if (!state.root) return false;
    const hide = typeof force === 'boolean' ? force : !state.root.classList.contains('ri-bar-user-hidden');
    state.root.classList.toggle('ri-bar-user-hidden', hide);
    state.root.style.display = hide ? 'none' : '';
    return !hide;
}

/** Setup, Look (DESIGN.md 1.10): text, icon and touch-target size, each Compact or Comfortable plus a scale. */
export function renderLookPage(body) {
    const look = lookSettings();
    const section = (legend, choiceKey, scaleKey, help) => {
        const [low, high] = SCALE_RANGE[scaleKey];
        const output = h('output', {}, `${look[scaleKey]}%`);
        const choices = ['compact', 'comfortable'].map(value => h('button', { type: 'button', class: 'ri-bar-btn',
            'aria-pressed': String(look[choiceKey] === value), onclick: () => { saveLook({ [choiceKey]: value }); rerender(); } },
        value === 'compact' ? 'Compact' : 'Comfortable'));
        const range = h('input', { type: 'range', min: low, max: high, step: 5, value: look[scaleKey], 'aria-label': `${legend} scale`,
            oninput: event => { output.textContent = `${event.target.value}%`; saveLook({ [scaleKey]: Number(event.target.value) }); } });
        return h('fieldset', {}, h('legend', {}, legend), h('div', { class: 'ri-look-choices' }, choices),
            h('label', {}, 'Scale', range, output), h('p', { class: 'ri-help' }, help));
    };
    const height = h('output', {}, `${look.sheetHeight}%`);
    const host = h('div', { class: 'ri-look', id: 'ri-look' },
        section('Text size', 'text', 'textScale', 'Compact uses 12 to 14 px type; Comfortable 13 to 16 px. The scale multiplies both.'),
        section('Icon size', 'icons', 'iconScale', 'Glyphs on the bar, tabs and tray: 16 px Compact, 20 px Comfortable.'),
        section('Touch targets', 'targets', 'targetScale', 'Bar and sheet targets: 32 px Compact, 44 px Comfortable. Nothing goes below 24 px.'),
        h('fieldset', {}, h('legend', {}, 'Results sheet height'),
            h('label', {}, 'Height', h('input', { type: 'range', min: SCALE_RANGE.sheetHeight[0], max: SCALE_RANGE.sheetHeight[1], step: 5,
                value: look.sheetHeight, 'aria-label': 'Results sheet height',
                oninput: event => { height.textContent = `${event.target.value}%`; saveLook({ sheetHeight: Number(event.target.value) }); } }), height)),
        touchLayoutRow(rerender),
        h('button', { type: 'button', class: 'ri-bar-btn', onclick: () => { saveLook({ ...LOOK_DEFAULTS }); rerender(); } }, 'Restore Compact defaults'));
    function rerender() {
        const fresh = h('div');
        renderLookPage(fresh);
        host.replaceWith(fresh.firstChild);
    }
    body.append(host);
}
