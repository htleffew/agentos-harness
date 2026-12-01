// IG11: the point of view of a picture. `third` draws everyone present; `first` draws what the persona sees, so she is
// left out of the picture apart from the parts of herself she could see (her words and the design: docs/ux-overhaul/
// tickets/IG11.md and DECISIONS 1 December, "you wouldn't necessarily see any or all of Persona A").
//
// Pure code, no model call (AGENTS.md: prefer code paths). Three pieces live here:
// - readPov(): the default read from the story's wording;
// - the per-chat setting (auto, third or first), saved in the chat's metadata the way the extension saves other per-chat
//   choices (memory/behavior-books.js setReceiveBook: chatMetadata, then saveMetadata);
// - choosePov(): the one picture's choice, her setting and the story's reading put together.
// The prompt builder (prompt-builder.js buildImagePrompt, `pov`) applies the choice.

export const POV_SETTINGS = Object.freeze(['auto', 'third', 'first']);
export const POVS = Object.freeze(['third', 'first']);
export const POV_KEY = 'ri_image';
// The replies read for the default: the newest few, so a story that changes its telling is followed soon.
export const POV_RECENT = 6;

const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const count = (text, re) => (String(text).match(re) || []).length;

/** A reply's narration: the text with quoted speech taken out ("...", curly double quotes, and guillemets). */
export function narration(text) {
    return String(text ?? '').replace(/"[^"]*"/g, ' ').replace(/“[^”]*”/g, ' ').replace(/«[^»]*»/g, ' ');
}

const SECOND = /\b(you|your|yours|yourself)\b/gi;
// "I" only as a capital word, so a stray lower-case "i" in a list or an abbreviation never counts.
const FIRST_I = /\bI\b/g;
const FIRST_OTHER = /\b(me|my|mine|myself)\b/gi;

/**
 * The default point of view read from the story. The rule, kept simple so it can be told in one sentence:
 *
 * In the newest POV_RECENT messages, with quoted speech taken out, count
 *   - "you", "your", "yours" and "yourself" in the story's replies (the story told to the persona), and
 *   - "I", "me", "my", "mine" and "myself" in her own messages (the story told from the persona; in the replies those
 *     words are the character speaking for themself, so they count for nothing),
 * against the times the persona's name or one of her aliases appears in the narration of any message (the story told
 * about her in the third person). When the first two together come to at least 3 and to more than twice the third,
 * the story is seen through her eyes and the answer is `first`; otherwise it is `third`.
 *
 * @param {Array<string|{mes: string, is_user?: boolean, is_system?: boolean}>} messages the chat, oldest first; a plain
 *   string is a reply from the story
 * @param {{name?: string, aliases?: string[]}} persona
 * @returns {{pov: 'first'|'third', reason: string, counts: {you: number, i: number, name: number}}}
 */
export function readPov(messages = [], persona = {}) {
    const recent = (messages || []).map(m => (typeof m === 'string' ? { mes: m, is_user: false } : m))
        .filter(m => m && !m.is_system && String(m.mes ?? '').trim()).slice(-POV_RECENT);
    const names = [persona?.name, ...(persona?.aliases || [])].map(n => String(n ?? '').trim()).filter(Boolean);
    // Longest first, so "Mira Vance" is counted once and not again as "Mira".
    const nameRes = [...names].sort((a, b) => b.length - a.length).map(n => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(n)}(?![\\p{L}\\p{N}])`, 'giu'));
    const counts = { you: 0, i: 0, name: 0 };
    for (const m of recent) {
        const text = narration(m.mes);
        if (m.is_user) counts.i += count(text, FIRST_I) + count(text, FIRST_OTHER);
        else counts.you += count(text, SECOND);
        let rest = text;
        for (const re of nameRes) {
            counts.name += count(rest, re);
            rest = rest.replace(re, ' ');
        }
    }
    const personal = counts.you + counts.i;
    if (!recent.length) return { pov: 'third', reason: 'There are no messages to read yet, so pictures show everyone in the scene.', counts };
    const said = [counts.you ? `the replies say "you" ${times(counts.you)}` : '', counts.i ? `your messages say "I" or "my" ${times(counts.i)}` : ''].filter(Boolean);
    const named = `your persona is named ${times(counts.name)}`;
    if (personal >= 3 && personal > 2 * counts.name) {
        return { pov: 'first', reason: `Outside quoted speech ${said.join(' and ')}, and ${named}, so the story is seen through her eyes.`, counts };
    }
    if (!personal) return { pov: 'third', reason: `Outside quoted speech the story never says "you" to your persona or "I" for her, and ${named}, so pictures show everyone in the scene.`, counts };
    return { pov: 'third', reason: `Outside quoted speech ${said.join(' and ')}, and ${named}, so the story reads as told about her and pictures show everyone in the scene.`, counts };
}

const times = n => (n === 1 ? 'once' : `${n} times`);

// ---------- the per-chat setting ----------

/** The open chat's point-of-view setting: auto, third or first (auto when nothing is saved). */
export function chatPovSetting(meta) {
    const v = meta?.[POV_KEY]?.pov;
    return POV_SETTINGS.includes(v) ? v : 'auto';
}

/** Save the open chat's point-of-view setting with the chat's metadata. */
export async function setChatPov(context, value) {
    if (!POV_SETTINGS.includes(value)) throw new Error(`The point of view is auto, third or first; "${value}" is none of them.`);
    if (!context?.chatMetadata) throw new Error('Open a chat to set its point of view.');
    const block = context.chatMetadata[POV_KEY] && typeof context.chatMetadata[POV_KEY] === 'object' ? context.chatMetadata[POV_KEY] : (context.chatMetadata[POV_KEY] = {});
    block.pov = value;
    await (context.saveMetadata?.() ?? context.saveChat?.());
    return chatPovSetting(context.chatMetadata);
}

/**
 * One picture's point of view: her choice for this picture when she makes one, else the chat's setting, else the
 * story's reading (readPov). `source` says which: picture, chat or story.
 */
export function choosePov({ override = null, setting = 'auto', messages = [], persona = {} } = {}) {
    if (POVS.includes(override)) return { pov: override, source: 'picture', reason: override === 'first' ? 'You chose your persona\'s eyes for this picture.' : 'You chose third person for this picture.' };
    if (setting === 'first' || setting === 'third') return { pov: setting, source: 'chat', reason: setting === 'first' ? 'This chat is set to your persona\'s eyes.' : 'This chat is set to third person.' };
    const read = readPov(messages, persona);
    return { pov: read.pov, source: 'story', reason: read.reason, counts: read.counts };
}
