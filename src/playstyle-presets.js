// Playstyle Presets (W3-2B, design 14.2). One preset is a whole-chat recipe: five plain-English cards that set the
// four engine layers at once (plot and pacing, characters and living world, dice, prose), so a casual player gets a
// working chat in one click. Everything here is pure: applyPlaystyle mutates the settings object and the per-chat
// state object the caller passes (settings() and chatState()), and returns the one-line summary the card shows.
// Narrator stance is never set: the items that write for {{user}} carry userAgencyOverride and stay opt-in only.

import { STYLE_BUNDLES, applyStyleBundle } from './style-bundles.js';

/**
 * The World liveliness selector (design 14.3): one plain control that scales Living World sparks and how much of
 * what is ready gets ordered into the scene together. head is settings().world.head, the chance a ready detail is
 * ordered into the scene; perReply is settings().perReply, how many new things may start in one reply.
 */
export const LIVELINESS_LEVELS = Object.freeze({
    low: { livingWorld: 'off', perReply: 1, head: 10 },
    natural: { livingWorld: 'light', perReply: 1, head: 20 },
    lively: { livingWorld: 'light', perReply: 2, head: 30 },
    wild: { livingWorld: 'light', perReply: 3, head: 40 },
});

const BUNDLE_IDS = new Set(STYLE_BUNDLES.map(bundle => bundle.id));

const cleanBundle = id => (BUNDLE_IDS.has(id) ? id : '');
const percent = n => Math.max(0, Math.min(100, Math.round(Number(n)) || 0));
const count = n => Math.max(1, Math.min(12, Math.round(Number(n)) || 4));
const livelinessOf = value => (LIVELINESS_LEVELS[value] ? value : 'natural');

/**
 * The five presets. plot.quiet is settings().pace.quiet (calm after a big event), plot.perReply is the cap of new
 * starts per reply. world carries the per-chat living world mode and liveliness. dice.on is the per-chat Dice
 * module (livingWorldMode upgrades to merged Full Mode on its own while dice is on). prose carries the Writing
 * Vibe bundle and the discipline screens (resolution, omniscience, slop) as the per-chat proseDiscipline.
 */
export const PLAYSTYLE_PRESETS = Object.freeze([
    {
        id: 'everyday-drama',
        name: 'Everyday Drama',
        description: 'The default: grounded story, people who move on their own, and no dice. Nothing to learn first.',
        summary: 'Living World Light, grounded prose, natural pacing, dice off.',
        plot: { quiet: 2, perReply: 1 },
        world: { livingWorld: 'light', liveliness: 'natural' },
        dice: { on: false },
        autoEvents: true,
        prose: { styleBundle: '', discipline: { resolution: false, omniscience: true, slop: true } },
    },
    {
        id: 'adventure-rpg',
        name: 'Adventure / RPG',
        description: 'Dice decide risky actions, stat sheets track the numbers, and complications keep rising.',
        summary: 'Dice and stat sheets on, Living World merged with them, lively world, rising complications.',
        plot: { quiet: 1, perReply: 2 },
        world: { livingWorld: 'light', liveliness: 'lively' },
        dice: { on: true },
        autoEvents: true,
        prose: { styleBundle: '', discipline: { resolution: false, omniscience: true, slop: true } },
    },
    {
        id: 'slow-burn',
        name: 'Slow-Burn Tension',
        description: 'Subtext under every answer, scenes left unresolved on purpose, and room to breathe between beats.',
        summary: 'Slow-burn-noir voice, anti-resolution on, slower events, restrained characters.',
        plot: { quiet: 4, perReply: 1 },
        world: { livingWorld: 'light', liveliness: 'natural' },
        dice: { on: false },
        autoEvents: true,
        prose: { styleBundle: 'slow-burn-noir', discipline: { resolution: true, omniscience: false, slop: true } },
    },
    {
        id: 'wild',
        name: 'Wild & Unpredictable',
        description: 'A world that keeps surprising you: more sparks, shifting tones, and faster story events.',
        summary: 'Wild liveliness, more sparks and scene pulls, faster events, up to three new things per reply.',
        plot: { quiet: 0, perReply: 3 },
        world: { livingWorld: 'light', liveliness: 'wild' },
        dice: { on: false },
        autoEvents: true,
        prose: { styleBundle: '', discipline: { resolution: false, omniscience: false, slop: true } },
    },
    {
        id: 'minimalist',
        name: 'Minimalist',
        description: 'Memory and the stock phrase screen only. No living world, no events, no numbers.',
        summary: 'Living World, story events and dice off; the slop screen stays.',
        plot: { quiet: 2, perReply: 1 },
        world: { livingWorld: 'off', liveliness: 'low' },
        dice: { on: false },
        autoEvents: false,
        prose: { styleBundle: '', discipline: { resolution: false, omniscience: false, slop: true } },
    },
]);

/** The preset by id, or the default (Everyday Drama) for an unknown id, so a caller never applies silence. */
export const playstylePreset = id => PLAYSTYLE_PRESETS.find(preset => preset.id === id) || PLAYSTYLE_PRESETS[0];

/**
 * Apply one preset: write the plot flags into settingsState (settings()), the world, dice and prose flags into
 * chat (chatState()), and return the preset's one-line summary. A preset never removes a style bundle the caller
 * keeps beyond its own writingVibe object, and never touches narrator stance.
 */
export function applyPlaystyle(presetId, settingsState = {}, chat = {}) {
    const preset = playstylePreset(presetId);
    const plot = settingsState.pace ||= {};
    plot.quiet = percent(preset.plot.quiet);
    settingsState.perReply = count(preset.plot.perReply);
    settingsState.autoEvents = preset.autoEvents !== false;
    const bundleId = cleanBundle(preset.prose.styleBundle);
    if (bundleId) {
        settingsState.writingVibe = applyStyleBundle(bundleId, settingsState.writingVibe || {});
    } else {
        const nextVibe = { ...(settingsState.writingVibe || {}), styleBundle: '' };
        for (const key of ['tone', 'tonal_volatility', 'distance', 'dialogue_dynamics', 'environment_stance', 'persistence']) delete nextVibe[key];
        settingsState.writingVibe = nextVibe;
    }
    const v10 = chat.v10 ||= {};
    v10.modules = { ...(v10.modules || {}), dice: preset.dice.on === true };
    v10.proseDiscipline = { ...(v10.proseDiscipline || {}), ...preset.prose.discipline };
    applyLiveliness(preset.world.liveliness, settingsState, chat, preset.world.livingWorld);
    return preset.summary;
}

/**
 * Apply one World liveliness level: the per-chat living world mode (unless the caller passes an explicit one, as
 * a preset does), the per-reply cap of new starts and the chance a ready detail is ordered into the scene. Living
 * World sparks scale through the mode, story events through the per-reply cap.
 */
export function applyLiveliness(level, settingsState = {}, chat = {}, livingWorld = null) {
    const scale = LIVELINESS_LEVELS[livelinessOf(level)];
    chat.liveliness = livelinessOf(level);
    chat.livingWorld = livingWorld ?? scale.livingWorld;
    settingsState.perReply = count(scale.perReply);
    (settingsState.world ||= {}).head = percent(scale.head);
    return chat.liveliness;
}
