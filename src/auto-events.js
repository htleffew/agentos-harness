// Automatic story events (Living World). The built-in option banks roll one story event before each reply, in every
// chat, with no set to make and no book to keep. The banks hold setting-agnostic parts, and the event wording tells the
// writer to fit them to the people and place already in the scene, so the same mechanism adapts to any story. The
// switch on Living World turns it off everywhere at once.
import { settings, saveSettings, chatState } from './store.js';
import { ctx } from './st.js';
import { newEvent, rollEvent } from './events.js';
import { countPresent, pacingGate, phaseFor } from './pacing.js';
import { readScene } from './world.js';
import { blockedEventTags } from './state.js';

/** The extension prompt key the non-binding automatic event goes out under, ahead of the reply. */
export const AUTO_EVENTS_KEY = 'RI_AUTO_EVENT';

/** The share of replies that carry an automatic event at each World liveliness level. */
export const AUTO_EVENT_CHANCE = Object.freeze({ low: 20, natural: 55, lively: 75, wild: 90 });

let recent = { chat: '', text: '' };
let claim = { chat: '', at: 0 };

/** On unless she turned it off. It is one setting for the whole extension, not a per-chat choice. */
export function autoEventsOn() {
    return settings().autoEvents !== false;
}

export function setAutoEvents(on) {
    settings().autoEvents = !!on;
    saveSettings();
    return !!on;
}

/** The event behind the switch: the default bank categories, five parts to a reply so the block stays small. */
export function autoEventRecipe() {
    return { ...newEvent('Automatic story events'), cap: 5 };
}

/** The base chance for this chat's World liveliness level. */
export function autoEventBaseChance() {
    const level = String(chatState()?.liveliness || 'natural');
    return AUTO_EVENT_CHANCE[level] ?? AUTO_EVENT_CHANCE.natural;
}

/** The chance after the story phase multiplier. */
export function autoEventChance() {
    const phase = phaseFor((ctx().chat || []).length);
    const scale = phase ? Math.max(0, Math.min(400, phase.chance)) / 100 : 1;
    return Math.max(0, Math.min(100, Math.round(autoEventBaseChance() * scale)));
}

/** True while the event just rolled for this chat still owns the reply's new-thing slot. */
export function autoEventClaimed(now = Date.now()) {
    return !!claim.at && now - claim.at < 60_000 && claim.chat === String(ctx().getCurrentChatId?.() || '');
}

export function clearAutoEventClaim() {
    claim = { chat: '', at: 0 };
}

/** The event text for this reply, fitted to the scene, or '' when the roll misses or the story is in a calm window. */
export function rollAutoEvent({ type = 'normal', rng = Math.random } = {}) {
    clearAutoEventClaim();
    const gate = pacingGate({ n: (ctx().chat || []).length, type });
    if (gate.quiet) return '';
    if (rng() * 100 >= autoEventChance()) return '';
    const chat = String(ctx().getCurrentChatId?.() || '');
    const reply = Math.max(1, (ctx().chat || []).filter(m => m && !m.is_user && !m.is_system).length +
        (['swipe', 'regenerate'].includes(type) ? 0 : 1));
    const scene = { count: countPresent(readScene(type).present) };
    const roll = seed => rollEvent(autoEventRecipe(), null, { scene, reply, blockedTags: blockedEventTags(), seed });
    let event = roll();
    // One reroll keeps the same event from arriving twice in a row.
    if (event?.text && recent.chat === chat && recent.text === event.text) event = roll();
    if (!event?.text) return '';
    recent = { chat, text: event.text };
    claim = { chat, at: Date.now() };
    return event.text;
}

/** Put the event into the next request, or take it out with an empty text. */
export function publishAutoEvent(text) {
    try { ctx().setExtensionPrompt?.(AUTO_EVENTS_KEY, text || '', 1, 1, false, 0); } catch { /* the host has no extension prompts */ }
}
