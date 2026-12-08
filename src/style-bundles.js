// Curated Style Bundles (W3-1B, design 12.3 and 13.5). One bundle switches on a coherent combination of writing
// style banks at once, so a casual player gets a working voice in one click instead of ticking six banks by hand.
// A bundle names items by id across tone, tonal volatility, narrative distance, dialogue dynamics, environment
// stance and consequence persistence. Narrator stance is never mapped: the entries that write for {{user}} carry
// userAgencyOverride and stay opt-in only.

/** The one-line conflict rule to send when several style banks or bundles are active together (design 12.3). */
export const PRECEDENCE_RULE = 'explicit/violence > narrative distance > narrator tone > prose mechanics';

export const STYLE_BUNDLES = [
    {
        id: 'gritty-realism',
        name: 'Gritty Realism',
        description: 'Close, unsentimental grit: bodies tire, wounds last, and the world gives nothing back.',
        settings: {
            tone: 'tone.hw.gritty',
            tonal_volatility: 'tonal-volatility.wbu.stable',
            distance: 'distance.wb.close',
            dialogue_dynamics: 'dialogue-dynamics.wbu.stonewalling',
            environment_stance: 'environment-stance.wbu.indifferent',
            persistence: 'persistence.wb.realistic',
        },
    },
    {
        id: 'grimdark-comedy',
        name: 'Grimdark Comedy',
        description: 'A rotten world played for satire: everyone schemes, the setting fights back, and consequences stick around.',
        settings: {
            tone: 'tone.wb.satirical',
            tonal_volatility: 'tonal-volatility.wbu.shifting',
            distance: 'distance.wb.free-indirect-discourse',
            dialogue_dynamics: 'dialogue-dynamics.wbu.predatory',
            environment_stance: 'environment-stance.wbu.hostile',
            persistence: 'persistence.wb.persistent',
        },
    },
    {
        id: 'cosmic-dread',
        name: 'Cosmic Dread',
        description: 'Something vast and wrong beneath the ordinary: distant narration, unanswered questions, and a world that does not care.',
        settings: {
            tone: 'tone.wbu.eerie',
            tonal_volatility: 'tonal-volatility.wbu.whiplash',
            distance: 'distance.wb.remote',
            dialogue_dynamics: 'dialogue-dynamics.wbu.mismatched',
            environment_stance: 'environment-stance.wbu.indifferent',
            persistence: 'persistence.wb.persistent',
        },
    },
    {
        id: 'deadpan-absurdist',
        name: 'Deadpan Absurdist',
        description: 'The absurd played absolutely straight: flat delivery, mismatched conversations, and a world indifferent to all of it.',
        settings: {
            tone: 'tone.wb.deadpan',
            tonal_volatility: 'tonal-volatility.wbu.stable',
            distance: 'distance.wb.standard',
            dialogue_dynamics: 'dialogue-dynamics.wbu.mismatched',
            environment_stance: 'environment-stance.wbu.indifferent',
            persistence: 'persistence.wb.soft',
        },
    },
    {
        id: 'cozy-slice-of-life',
        name: 'Cozy Slice-of-Life',
        description: 'Low stakes and warm light: the weather follows the mood, talk wanders past the point, and nothing bad lasts.',
        settings: {
            tone: 'tone.hw.cozy',
            tonal_volatility: 'tonal-volatility.wbu.stable',
            distance: 'distance.wb.close',
            dialogue_dynamics: 'dialogue-dynamics.wbu.mismatched',
            environment_stance: 'environment-stance.wbu.mirroring',
            persistence: 'persistence.wb.soft',
        },
    },
    {
        id: 'slow-burn-noir',
        name: 'Slow-Burn Noir',
        description: 'A long case in a tired voice: subtext under every answer, rooms that resist, and damage that stays.',
        settings: {
            tone: 'tone.wbu.noir',
            tonal_volatility: 'tonal-volatility.wbu.shifting',
            distance: 'distance.wb.close',
            dialogue_dynamics: 'dialogue-dynamics.wbu.subtext-war',
            environment_stance: 'environment-stance.wbu.hostile',
            persistence: 'persistence.wb.realistic',
        },
    },
    {
        id: 'heroic-fantasy',
        name: 'Heroic Fantasy',
        description: 'Deeds told as legend: mythic cadence, courtly verbal fencing, and a world that answers the storm.',
        settings: {
            tone: 'tone.wbu.mythic',
            tonal_volatility: 'tonal-volatility.wbu.stable',
            distance: 'distance.wb.standard',
            dialogue_dynamics: 'dialogue-dynamics.wbu.subtext-war',
            environment_stance: 'environment-stance.wbu.mirroring',
            persistence: 'persistence.wb.persistent',
        },
    },
];

/**
 * Merge one bundle over the caller's current writing style settings and return the merged object. The input is
 * left as it is; an unknown id throws, so a caller never applies a silent empty selection.
 */
export function applyStyleBundle(bundleId, currentSettings = {}) {
    const bundle = STYLE_BUNDLES.find(b => b.id === bundleId);
    if (!bundle) throw new Error(`Unknown style bundle: ${bundleId}`);
    return { ...currentSettings, ...bundle.settings, styleBundle: bundleId };
}

const VIBE_AXES = ['tone', 'tonal_volatility', 'distance', 'dialogue_dynamics', 'environment_stance', 'persistence'];

/**
 * Resolve active style-bundle selections on settings().writingVibe into concise prose guidance for the reply request,
 * prefixed with PRECEDENCE_RULE when multiple axes are active. Returns '' when no bundle/axes are active.
 */
export function writingVibePrompt(vibe, getItems) {
    if (!vibe || typeof vibe !== 'object' || typeof getItems !== 'function') return '';
    const lines = [];
    for (const axis of VIBE_AXES) {
        const itemId = String(vibe[axis] || '').trim();
        if (!itemId) continue;
        const found = (getItems(axis) || []).find(it => it.id === itemId);
        if (found?.text) lines.push(found.text.trim());
    }
    if (!lines.length) return '';
    const head = lines.length > 1 ? `Writing style priority: ${PRECEDENCE_RULE}.` : '';
    return [head, ...lines].filter(Boolean).join('\n');
}
