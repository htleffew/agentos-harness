const hiddenBlocks = /<(sent_instructions|story_update|direction_evidence|roast|tracker|sola_hud|scene_cast|profile|heart|story_notes|state:[\w-]+|reply_plan|page:[\w-]+|internal_states)(?=[\s>])[^>]*>[\s\S]*?(?:<\/\1\s*>|$)|<!--\s*GFX_START\s*-->[\s\S]*?(?:<!--\s*GFX_END\s*-->|$)/giu;

function literalPattern(query, matchCase) {
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(escaped, matchCase ? 'gu' : 'giu');
}

const offsets = (text, pattern) => Array.from(text.matchAll(pattern),
    match => ({ start: match.index, end: match.index + match[0].length }));

/** Find non-overlapping literal matches at the original UTF-16 offsets. */
export function textMatches(text, query, matchCase = false) {
    return query ? offsets(text, literalPattern(query, matchCase)) : [];
}

/** Search the stored text of the showing swipe, including hidden messages. */
export function findChatMatches(chat, query, matchCase = false) {
    if (!query) return [];
    const pattern = literalPattern(query, matchCase);
    return chat.flatMap((message, index) => {
        if (typeof message?.mes !== 'string') return [];
        const blocks = [...message.mes.matchAll(hiddenBlocks)];
        return offsets(message.mes, pattern)
            .filter(({ start, end }) => !blocks.some(block => start < block.index + block[0].length && end > block.index))
            .map(match => ({ index, ...match }));
    });
}

const swipeOf = message => {
    const swipe = Number(message.swipe_id ?? 0);
    return Array.isArray(message.swipes) && Number.isInteger(swipe) && swipe >= 0 && swipe < message.swipes.length ? swipe : null;
};

/** Collect one edit per changed message, with both original text values. */
export function planChatReplacement(chat, matches, replacement) {
    const edits = new Map();
    for (const { index, start, end } of matches) {
        const message = chat[index];
        const before = message.mes;
        if (before.slice(start, end) === replacement) continue;
        let edit = edits.get(index);
        if (!edit) {
            const swipe = swipeOf(message);
            edit = { index, message, swipe, before, swipeBefore: message.swipes?.[swipe], hadSwipe: swipe !== null && Object.hasOwn(message.swipes, swipe),
                after: '', count: 0, end: 0 };
            edits.set(index, edit);
        }
        edit.after += before.slice(edit.end, start) + replacement;
        edit.end = end;
        edit.count++;
    }
    return Array.from(edits.values(), ({ end, ...edit }) => ({ ...edit, after: edit.after + edit.before.slice(end) }));
}

/** Apply a plan or restore its exact text without overwriting an intervening edit or swipe. */
export function applyChatReplacement(chat, edits, undo = false) {
    const current = edits.every(({ index, message, swipe, before, after, swipeBefore, hadSwipe }) =>
        chat[index] === message && message.mes === (undo ? after : before) && swipeOf(message) === swipe &&
        (swipe === null || (Object.hasOwn(message.swipes, swipe) === (undo || hadSwipe) &&
            message.swipes[swipe] === (undo ? after : swipeBefore))));
    if (!current) return false;
    for (const { message, swipe, before, after, swipeBefore, hadSwipe } of edits) {
        message.mes = undo ? before : after;
        if (swipe === null) continue;
        if (undo && !hadSwipe) delete message.swipes[swipe];
        else message.swipes[swipe] = undo ? swipeBefore : after;
    }
    return true;
}
