// B69: keeping a guided replacement (Guide a swipe, a correction swipe, Swipe an earlier reply) or an automatic
// replacement of a missed reply removes the version it replaced from the message, so the faulty version is neither
// stored in the chat file nor reachable by swiping back. A bar note offers Undo for about a minute; Undo puts the
// version back at its place with its records. The removal runs in code and makes no request.
import { ctx, eventTypes, KEY, LOG, on, isGenerating, toast } from './st.js';
import { entrySum, storedMark } from './memory/fold.js';

const SLOT = 'replaced-version';
let undoMs = 60000;
let pending = null;
let wired = false;

// B70: the removal splices the swipe itself and never calls the host's deleteSwipe. TauriTavern 2.4.0's deleteSwipe
// awaits hydrateChatMessageSwipes before it splices, so the host splice landed after the extension's own fallback splice
// and removed a second swipe: a reply of two versions read "1/0" and Undo found a swipe count it did not expect.
/** Close the Undo when the chat changes. */
export function installReplacedVersion() {
    if (wired) return;
    wired = true;
    on('CHAT_CHANGED', () => endUndo());
}

/** Tests shorten the Undo window. */
export function setReplacedUndoWindow(ms) { undoMs = Math.max(0, Number(ms) || 0); }

/** The open Undo, or null: { chatId, index, swipe, at }. */
export function replacedVersionUndo() {
    return pending && { chatId: pending.chatId, index: pending.index, swipe: pending.swipe, at: pending.at };
}

const timeWords = at => new Date(at).toLocaleString(undefined, { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'long' });
const removedText = at => `The earlier version of this reply was removed at ${timeWords(at)}.`;

/** The receipt line for a reply whose earlier version was removed, or ''. */
export function removedNote(rec) {
    return rec?.replacedVersion?.removedAt ? removedText(rec.replacedVersion.removedAt) : '';
}

/** A receipt result with the removal line added when the reply carries one. */
export function withRemovedNote(result, rec) {
    const note = removedNote(rec);
    return note && !String(result || '').includes(note) ? [result, note].filter(Boolean).join(' ') : result;
}

// Every extension-owned field that names a swipe of this message: the reply record, dice, fired entries, the diagnostics
// log and memory entries in each swipe slot, and chat-level memory sources that carry this message's mark.
const ownKey = key => key === KEY || key.startsWith('ri_');

// A reference is its root (a swipe slot's extra or the chat metadata) and the keys down to the object that names a swipe,
// so a later change that copies a frozen container on the way still finds it. `place` names the root by its position
// (the message's extra, a swipe slot's extra or the chat metadata), so Undo finds it again in a chat the host reloaded.
function visitRefs(value, mark, found, seen, holder, root, place, keys) {
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    if (Number.isInteger(value.swipe) && (holder ? value.mark === undefined || String(value.mark) === mark : mark && String(value.mark) === mark)) {
        found.push({ root, place, keys, swipe: value.swipe });
    }
    for (const [name, child] of Object.entries(value)) visitRefs(child, mark, found, seen, holder, root, place, [...keys, name]);
}

/** Every reference, collected before any change, so a failure leaves nothing half renumbered. */
function refsOf(message, mark, skip) {
    const seen = new Set(skip ? [skip] : []), found = [];
    const holders = [[message.extra, 'extra'], ...(Array.isArray(message.swipe_info) ? message.swipe_info.map((info, slot) => [info?.extra, slot]) : [])];
    for (const [extra, place] of holders) {
        if (!extra || typeof extra !== 'object' || seen.has(extra)) continue;
        for (const [key, value] of Object.entries(extra)) if (ownKey(key)) visitRefs(value, mark, found, seen, true, extra, place, [key]);
    }
    const meta = ctx().chatMetadata;
    if (mark && meta && typeof meta === 'object') {
        for (const [key, value] of Object.entries(meta)) if (ownKey(key)) visitRefs(value, mark, found, seen, false, meta, 'meta', [key]);
    }
    return found;
}

/** The same reference in a message the host loaded again from the file (a new object with the same content). */
function rebased(ref, message) {
    const root = ref.place === 'meta' ? ctx().chatMetadata : ref.place === 'extra' ? message.extra : message.swipe_info?.[ref.place]?.extra;
    return root && typeof root === 'object' ? { ...ref, root } : null;
}

// A changed copy of a container. A memory entry carries a checksum of its content (DESIGN 3.2): a container whose
// checksum was valid gets a new one, so the renumbered entry still counts. A frozen container stays frozen.
function changedCopy(container, key, value) {
    const copy = Array.isArray(container) ? [...container] : { ...container };
    copy[key] = value;
    if (!Array.isArray(container) && typeof container.sum === 'string' && entrySum(container) === container.sum) copy.sum = entrySum(copy);
    return Object.isFrozen(container) ? Object.freeze(copy) : copy;
}

// Memory entries are frozen with a checksum; such a record is renumbered by copying it and each frozen container above
// it, up to the first one that can take the change.
function setSwipe(ref, swipe) {
    const chain = [ref.root];
    for (const key of ref.keys) chain.push(chain.at(-1)?.[key]);
    const target = chain.at(-1);
    if (!target || typeof target !== 'object' || !Number.isInteger(target.swipe)) return;
    const summed = typeof target.sum === 'string' && entrySum(target) === target.sum;
    if (!Object.isFrozen(target) && Object.getOwnPropertyDescriptor(target, 'swipe')?.writable !== false && !summed) { target.swipe = swipe; return; }
    let value = changedCopy(target, 'swipe', swipe);
    for (let i = ref.keys.length - 1; i >= 0; i--) {
        const container = chain[i], key = ref.keys[i];
        const summedContainer = !Array.isArray(container) && typeof container.sum === 'string' && entrySum(container) === container.sum;
        if (!Object.isFrozen(container) && !summedContainer) { container[key] = value; return; }
        value = changedCopy(container, key, value);
    }
}

function refresh(index, message) {
    const host = ctx();
    try { host.updateMessageBlock?.(index, message); } catch { /* drawn on the next redraw */ }
    try { host.swipe?.refresh?.(true, false); } catch { /* the counter updates on the next swipe */ }
}

function setNote(notice) {
    import('./ui/composer-bar.js').then(({ setBarNotice }) => setBarNotice(notice, SLOT)).catch(() => { /* no bar in this host */ });
}

function endUndo() {
    if (!pending) return;
    clearTimeout(pending.timer);
    pending = null;
    setNote(null);
}

/**
 * Remove the swipe a kept replacement replaced. Runs synchronously, so a caller inside the reply event leaves every
 * later step (capture, the world update, the chat save) reading the final swipe numbers.
 *   index: the message; swipe: the replaced swipe; texts: its prose as it stood when the replacement started (a guard
 *   against a swipe that changed meanwhile); rec: the new reply's record; receipt: the run's receipt, which gets the removal line.
 * Returns the removal ({ at }) or null when nothing was removed.
 */
export function removeReplacedVersion({ index, swipe, texts, rec = null, receipt = null, kind = 'guided', save = false }) {
    try {
        const host = ctx(), chat = host.chat, message = chat?.[index];
        if (!message || !Array.isArray(message.swipes) || message.swipes.length < 2) return null;
        // TauriTavern keeps the swipes of an older message on disk until they are read (tt_swipe_cold); a splice before
        // they load would shorten the array its save checks against. A kept swipe has just loaded them, so this is rare.
        if (message.tt_swipe_cold) { console.info(LOG, 'replaced version left in place: the swipes of this message are not loaded'); return null; }
        const current = Number(message.swipe_id ?? 0);
        if (!Number.isInteger(swipe) || swipe < 0 || swipe >= message.swipes.length || swipe === current) return null;
        if (Array.isArray(texts) && !texts.includes(message.swipes[swipe])) return null;
        endUndo();
        const mark = storedMark(message);
        const info = Array.isArray(message.swipe_info) ? message.swipe_info[swipe] : undefined;
        const refs = refsOf(message, mark, info?.extra);
        const removedRefs = refs.filter(ref => ref.swipe === swipe);
        for (const ref of refs) if (ref.swipe > swipe) setSwipe(ref, ref.swipe - 1);
        for (const ref of removedRefs) setSwipe(ref, -1);
        const removed = message.swipes[swipe];
        message.swipes.splice(swipe, 1);
        if (Array.isArray(message.swipe_info) && message.swipe_info.length > swipe) message.swipe_info.splice(swipe, 1);
        message.swipe_id = current - 1;
        if (host.chatMetadata && typeof host.chatMetadata === 'object') host.chatMetadata.tainted = true;
        // The same announcement the host's own deletion makes, so other extensions see the swipe go.
        const deleted = eventTypes().MESSAGE_SWIPE_DELETED;
        if (deleted) Promise.resolve(host.eventSource?.emit(deleted, { messageId: Number(index), swipeId: swipe, newSwipeId: current - 1 }))
            .catch(error => console.warn(LOG, 'swipe deleted event', error));
        const at = Date.now();
        if (rec && typeof rec === 'object') rec.replacedVersion = { removedAt: at, kind };
        const receiptBefore = receipt ? receipt.result : undefined;
        if (receipt) receipt.result = withRemovedNote(receipt.result, rec || { replacedVersion: { removedAt: at } });
        refresh(index, message);
        const chatId = String(host.getCurrentChatId?.() ?? '');
        // Undo removedRefs by their place after the splice: a swipe slot after the removed one moved down one.
        const places = removedRefs.map(ref => ({ ...ref, place: Number.isInteger(ref.place) && ref.place > swipe ? ref.place - 1 : ref.place }));
        pending = { chatId, chat, message, index, sendDate: message.send_date, swipe, text: removed, length: message.swipes.length,
            info, keptInfo: message.swipe_info?.[current - 1], removedRefs: places, mark, rec, receipt, receiptBefore, at };
        pending.timer = setTimeout(endUndo, undoMs);
        setNote({ id: 'replaced-version', label: 'Old version removed', tone: 'info', count: 1,
            text: 'Old version removed. Undo puts it back as an earlier swipe for about a minute.',
            actions: [{ label: 'Undo', run: () => { undoReplacedVersion().catch(error => toast('warning', error.message)); } }],
            onDismiss: () => setNote(null) });
        // A reply event saves the chat after its handlers run; a removal outside one asks for the save here.
        if (save) Promise.resolve(host.saveChat?.()).catch(() => { /* saved with the next change */ });
        return { at };
    } catch (error) {
        console.warn(LOG, 'remove replaced version', error);
        return null;
    }
}

/** The message the Undo belongs to in the open chat: the same object, or the same message after the host loaded the chat again. */
function undoTarget(undo) {
    const host = ctx();
    if (String(host.getCurrentChatId?.() ?? '') !== undo.chatId || !Array.isArray(host.chat)) return null;
    const message = host.chat[undo.index];
    if (!message || !Array.isArray(message.swipes)) return null;
    if (message === undo.message) return message;
    return message.send_date === undo.sendDate ? message : null;
}

/**
 * Put the removed version back at its place with its records. The new version stays selected. The swipe count may read
 * anything by now (a host that removed a swipe too, a swipe added since): the version goes back at its old place or at the
 * end, as long as the reply is still in this chat, and a kept version the host lost comes back after it.
 */
export async function undoReplacedVersion() {
    const undo = pending;
    if (!undo) throw new Error('The time to undo has passed.');
    const host = ctx(), message = undoTarget(undo);
    if (!message || isGenerating()) {
        endUndo();
        throw new Error(isGenerating() ? 'Wait for the reply to finish, then undo.' : 'The reply is no longer in this chat, so its old version cannot come back.');
    }
    endUndo();
    // A host that removed a second swipe took the kept version with it (the "1/0" count); its text is still the shown one.
    const lost = message.swipes.length < undo.length && typeof message.mes === 'string' && !message.swipes.includes(message.mes);
    const place = Math.min(undo.swipe, message.swipes.length);
    const current = Number(message.swipe_id ?? 0);
    const reloaded = message !== undo.message;
    const removedRefs = reloaded ? undo.removedRefs.map(ref => rebased(ref, message)).filter(Boolean) : undo.removedRefs;
    for (const ref of refsOf(message, undo.mark)) if (ref.swipe >= place) setSwipe(ref, ref.swipe + 1);
    for (const ref of removedRefs) setSwipe(ref, place);
    message.swipes.splice(place, 0, undo.text);
    if (!Array.isArray(message.swipe_info)) message.swipe_info = [];
    while (message.swipe_info.length < place) message.swipe_info.push(undefined);
    message.swipe_info.splice(place, 0, reloaded ? structuredClone(undo.info) : undo.info);
    message.swipe_id = current >= place ? current + 1 : current;
    if (lost) {
        // The kept version goes back after the restored one and stays selected.
        message.swipes.splice(place + 1, 0, message.mes);
        while (message.swipe_info.length < place + 1) message.swipe_info.push(undefined);
        message.swipe_info.splice(place + 1, 0, reloaded ? structuredClone(undo.keptInfo) : undo.keptInfo);
        message.swipe_id = place + 1;
    }
    const rec = reloaded ? message.extra?.[KEY] : undo.rec;
    if (rec?.replacedVersion?.removedAt === undo.at) delete rec.replacedVersion;
    if (undo.receipt && undo.receiptBefore !== undefined) undo.receipt.result = undo.receiptBefore;
    refresh(undo.index, message);
    await host.saveChat?.();
    const event = eventTypes().MESSAGE_UPDATED;
    if (event) await host.eventSource?.emit(event, undo.index);
    return true;
}
