import { memoryComponents } from './components.js';
import { historyWindowStart } from './context-budget.js';
// Hiding older messages from the AI once a chapter covers them, and showing them again when that chapter is undone.
// The messages stay in the chat; SillyTavern leaves hidden messages out of what it sends.
import { ctx, KEY } from './st.js';
import { settings, chatState, saveChatState, saveSettings } from './store.js';
import { chaptersOf, coverage } from './memory/story-so-far.js';
import { fold, storedMark } from './memory/fold.js';

/** A message's own mark, kept when other messages are deleted: its send date, or failing that its place. */
export const messageMark = (m, i) => String(m?.send_date || `#${i}`);

/**
 * Hide from the AI the messages up to chat index `upTo` (a covered reply), keeping the newest messages and the
 * opening message. Returns the marks of the messages this hid, so they can be shown again.
 */
export async function hideCovered(upTo, { persist = true, from = 1 } = {}) {
    const o = settings().summary;
    if (!memoryComponents().hide) return [];
    const chat = ctx().chat || [];
    const unit=o.historyUnit==='tokens' ? 'tokens' : 'messages';
    const limit=unit==='tokens' ? Math.max(250,Math.round(Number(o.keepTokens) || 8000)) : Math.max(4,Math.round(Number(o.keepShown) || 30));
    const end = Math.min(upTo,historyWindowStart(chat,{unit,limit})-1);
    const hid = [];
    for (let i = Math.max(1,from); i <= end; i++) {
        const m = chat[i];
        if (!m || m.is_system) continue;   // already hidden, or a notice of SillyTavern's own
        m.is_system = true;
        try { globalThis.$?.(`.mes[mesid="${i}"]`)?.attr('is_system', 'true'); } catch { /* the screen catches up on reload */ }
        hid.push(messageMark(m, i));
    }
    if (hid.length && persist) await ctx().saveChat?.();
    return hid;
}

/** Show again the messages a chapter hid. marks: what hideCovered returned. */
export function showAgain(marks, { persist = true } = {}) {
    const want = new Set(marks || []);
    const chat = ctx().chat || [];
    let n = 0;
    chat.forEach((m, i) => {
        if (!m || !m.is_system || !want.has(messageMark(m, i))) return;
        m.is_system = false;
        try { globalThis.$?.(`.mes[mesid="${i}"]`)?.attr('is_system', 'false'); } catch { /* the screen catches up on reload */ }
        n++;
    });
    if (n && persist) Promise.resolve(ctx().saveChat?.()).catch(() => {});
    return n;
}

/** Restore the exact hidden messages from a transaction that stopped. */
export function hideAgain(marks) {
    const wanted = new Set(marks || []);
    (ctx().chat || []).forEach((m,index)=>{
        if (!m || m.is_system || !wanted.has(messageMark(m,index))) return;
        m.is_system = true;
        try {globalThis.$?.(`.mes[mesid="${index}"]`)?.attr('is_system','true');}
        catch { /* the screen catches up on reload */ }
    });
}


/** Restore only messages previously hidden by this extension. */
export function restoreChapterHistory({ persist = true } = {}) {
    const updates = (ctx().chat || []).flatMap(message=>[
        message.extra?.[KEY]?.update,
        ...(message.swipe_info || []).map(swipe=>swipe.extra?.[KEY]?.update),
    ]).filter(Boolean);
    const logs = Object.values(chatState()?.worldLog?.items || {});
    const marks = new Set();
    for (const receipt of [...updates,...logs]) {
        for (const change of receipt.changes || []) if (change.type==='hide') {
            for (const mark of change.dates || []) marks.add(mark);
        }
        if (receipt.changes?.some(change=>change.type==='hide')) receipt.changes = receipt.changes.filter(change=>change.type!=='hide');
    }
    if (!marks.size) return 0;
    const restored = showAgain(marks,{persist});
    if (persist) {
        if (!restored) Promise.resolve(ctx().saveChat?.()).catch(()=>{});
        saveChatState();
    }
    return restored;
}

// ---------- hiding at request assembly (memory DESIGN 6.3) ----------
// For a chat whose memory lives in chat data, no hidden flag is stored on the messages. SillyTavern hands every
// generation's copy of the chat to the extension's generate interceptor (manifest `generate_interceptor`); there the
// messages a valid chapter covers are taken out and the chapter view goes in at their place, so coverage and the text
// that replaces it always reach the model together. A dry run (token counts, the prompt preview) does not run
// interceptors, so it shows the chat as it is. When the host cannot run the interceptor, stored hiding is the fallback:
// syncStoredHiding keeps is_system on exactly the covered messages and marks the ones it hid, so a stale chapter, an
// edit, a delete or a branch shows them again.

export const INTERCEPTOR = 'roleplayInstructionsInterceptor';
const HIDDEN = 'ri_memory_hidden';
const HIDDEN_SYSTEM = 'ri_memory_hidden_system';
let lastAssembly = null;

/**
 * How messages leave the request. 'assembly': the generation hook takes the covered messages out of the assembled
 * prompt and puts the chapter view in their place. 'stored': is_system is set on the covered messages, the fallback
 * when the host cannot run the interceptor. 'mark': the covered messages are only tagged, so another memory extension
 * can set is_system itself without the two fighting over the same flag.
 */
export const hidingMode = () => {
    const mode = settings().summary?.hiding;
    return mode === 'stored' || mode === 'mark' ? mode : 'assembly';
};

/** What the last generation left out and put in, for Review and the tests. */
export const lastChapterAssembly = () => (lastAssembly ? structuredClone(lastAssembly) : null);

/**
 * Install the generate interceptor. provider({ type, chat }) returns null when chapters do not apply to this chat, or
 * { covered: Set of marks, view: text, chapters: [ids], hide: boolean, apply(prompt, covered, view) }.
 */
export function installAssemblyHiding(provider) {
    globalThis[INTERCEPTOR] = async (prompt, contextSize, abort, type) => {
        try {
            const state = provider({ type, prompt });
            if (!state) return;
            const mode = hidingMode();
            const active = !!state.hide;
            // Mark mode only tags the messages: it leaves the request and its messages exactly as the host built them,
            // so the chapter view is not added twice when another memory extension puts its own account in.
            const covered = active && mode === 'assembly' ? state.covered : new Set();
            const view = mode === 'mark' ? '' : state.view;
            const marked = active && mode === 'mark' ? markCovered(state.covered) : 0;
            const result = state.apply(prompt, covered, view);
            lastAssembly = { chatId: String(ctx().getCurrentChatId?.() || ''), type: String(type || 'normal'), at: Date.now(), mode,
                removed: result.removed, inserted: result.inserted, position: result.at, marked, chapters: state.chapters,
                viewTokens: Math.ceil(String(view || '').length / 4), messages: prompt.length };
        } catch (error) { console.warn('[Roleplay Instructions] chapter assembly', error); }
    };
    return INTERCEPTOR;
}

/** Tag the covered messages for mark-only hiding, and clear the tag on ones no longer covered. Never sets is_system. */
export function markCovered(marked, chat = ctx().chat || []) {
    let changed = 0;
    chat.forEach((m, i) => {
        if (!m || i === 0) return;
        const want = marked.has(storedMark(m));
        const ours = m.extra?.[HIDDEN] === true;
        if (want === ours) return;
        m.extra = m.extra && typeof m.extra === 'object' ? m.extra : {};
        if (want) { m.extra[HIDDEN] = true; m.extra[HIDDEN_SYSTEM] = false; }
        else { delete m.extra[HIDDEN]; delete m.extra[HIDDEN_SYSTEM]; }
        changed++;
    });
    return changed;
}

/**
 * Stored hiding, the fallback: hide exactly the covered messages and show again the ones this hid that are no longer
 * covered. markOf: the message's memory mark. Returns the number of messages changed.
 */
export function syncStoredHiding(covered, markOf) {
    const chat = ctx().chat || [];
    let changed = 0;
    chat.forEach((m, i) => {
        if (!m || i === 0) return;
        const want = covered.has(markOf(m));
        const ours = m.extra?.[HIDDEN] === true;
        if (want && !m.is_system) {
            m.is_system = true;
            m.extra = m.extra && typeof m.extra === 'object' ? m.extra : {};
            m.extra[HIDDEN] = true;
            m.extra[HIDDEN_SYSTEM] = true;
        } else if (want && !ours) {
            // Hidden already, by hand or by another extension: tag it, but remember that is_system is not ours to undo.
            m.extra = m.extra && typeof m.extra === 'object' ? m.extra : {};
            m.extra[HIDDEN] = true;
            m.extra[HIDDEN_SYSTEM] = false;
        } else if (want) {
            return;
        } else if (ours) {
            if (m.extra[HIDDEN_SYSTEM] !== false) m.is_system = false;
            delete m.extra[HIDDEN];
            delete m.extra[HIDDEN_SYSTEM];
        } else return;
        changed++;
        try { globalThis.$?.(`.mes[mesid="${i}"]`)?.attr('is_system', String(!!m.is_system)); } catch { /* the screen catches up on reload */ }
    });
    return changed;
}

/** Show again every message stored hiding hid (when the host runs the interceptor again, or chapters turn off). */
export function clearStoredHiding() {
    return syncStoredHiding(new Set(), () => '');
}

/**
 * The messages whose ri_memory_hidden flag no longer matches a valid chapter, and whether this extension set their
 * is_system too. Pure: takes the chat and the covered marks. A hand hide (no flag) is never listed.
 */
export function planOrphanedHiding(chat, covered) {
    const plan = [];
    (chat || []).forEach((m, i) => {
        if (!m || i === 0 || m.extra?.[HIDDEN] !== true) return;
        if (covered?.has?.(storedMark(m))) return;
        const owner = m.extra[HIDDEN_SYSTEM];
        // Old records carried the flag and the hide together, so an unrecorded owner that is hidden was ours.
        plan.push({ index: i, restoreSystem: owner === true || (owner === undefined && m.is_system === true) });
    });
    return plan;
}

/**
 * Clear the flags a chapter no longer covers, restore the is_system this extension set, and leave every other hide as
 * it is. Returns { cleared }. Recomputes the coverage from the open chat when none is given.
 */
export function repairOrphanedHiding({ covered = null, persist = true } = {}) {
    const c = ctx();
    const chat = c.chat || [];
    const marks = covered || coverage(chaptersOf(chat, fold(chat, c.chatMetadata || {})));
    const plan = planOrphanedHiding(chat, marks);
    for (const { index, restoreSystem } of plan) {
        const m = chat[index];
        delete m.extra[HIDDEN];
        delete m.extra[HIDDEN_SYSTEM];
        if (restoreSystem) m.is_system = false;
        try { globalThis.$?.(`.mes[mesid="${index}"]`)?.attr('is_system', String(!!m.is_system)); } catch { /* the screen catches up on reload */ }
    }
    if (plan.length && persist) Promise.resolve(c.saveChat?.()).catch(() => {});
    return { cleared: plan.length };
}

export function setMemoryComponent(key, value) {
    const state = chatState();
    if (state) {
        (state.components ||= {})[key] = value;
        saveChatState();
        if (key !== 'world' && !value) { restoreChapterHistory(); if (clearStoredHiding()) Promise.resolve(ctx().saveChat?.()).catch(() => {}); }
    } else if (key !== 'world') {
        settings().summary[key==='chapters' ? 'on' : 'hide'] = value;
        saveSettings();
    }
}
