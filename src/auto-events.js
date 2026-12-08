// Automatic story events (Living World). One switch turns on a ready-made story events set, so a user who wants
// something to keep happening does not have to build a list from the option banks by hand. The set is an ordinary
// story events set: it draws from the built-in banks, it appears under Random story events, and its chance, wait and
// categories stay hers to change. Turning the switch off keeps the set, so her edits survive a later turn back on.
import { createSet, knownSets } from './books.js';
import { ensureBankBook } from './banks.js';
import { newEvent, writeEvent } from './events.js';
import { chatState, saveChatState, saveSettings, settings } from './store.js';

export const AUTO_EVENTS_NAME = 'Automatic story events';

/** The event behind the switch: every default category, firing on every reply that has room for a new thing. */
export function autoEventRecipe() {
    return { ...newEvent(AUTO_EVENTS_NAME), chance: 100, wait: 0, keep: 0, notBefore: 0 };
}

/** The id of her automatic set, when the set still exists. */
export function autoEventSetId() {
    const id = String(settings().autoEventSet || '');
    return id && knownSets('events').includes(id) ? id : '';
}

/** Is automatic events on for this chat? */
export function autoEventsOn() {
    const id = autoEventSetId();
    return !!id && (chatState()?.activeSets || []).includes(id);
}

/** Make the set when it is missing: the first turn of the switch, or after she deleted its book. */
export async function ensureAutoEventSet() {
    const existing = autoEventSetId();
    if (existing) return existing;
    // The set's saved text is built from the banks, so read them before the set is written.
    await ensureBankBook();
    const data = { entries: {} };
    writeEvent(data, autoEventRecipe());
    const id = await createSet(AUTO_EVENTS_NAME, 'events', data);
    settings().autoEventSet = id;
    saveSettings();
    return id;
}

/** Turn automatic events on or off for this chat. Off keeps the set, so her edits survive a later turn back on. */
export async function setAutoEvents(on) {
    const id = on ? await ensureAutoEventSet() : autoEventSetId();
    if (!id) return false;
    const cs = chatState();
    if (!cs) throw new Error('Open a chat first.');
    const others = on ? (cs.activeSets || []) : (cs.activeSets || []).filter(name => name !== id);
    cs.activeSets = [...new Set([...others, ...(on ? [id] : [])])];
    saveChatState();
    return !!on;
}
