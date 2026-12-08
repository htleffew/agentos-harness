// The /ri-memory and /ri-prompt slash commands: a quick read of what memory filed, what a chapter covers or hides,
// whether automatic updates are paused, and how large each memory block of the next request is against its cap.
// The two formatters are pure, so the tests read them without a host.
import { ctx } from '../st.js';
import { settings } from '../store.js';
import { filingStatus } from '../records.js';
import { chapterState } from '../chapters.js';
import { historyPreview, lastLayout, memorySize } from '../context-budget.js';
import { SIZE_CAPS } from '../memory/inject.js';
import { MEMORY } from '../memory/fold.js';
import { hidingMode } from '../hide.js';

export const MEMORY_COMMAND = 'ri-memory';
export const PROMPT_COMMAND = 'ri-prompt';

/** The words the Layer stats strip and /ri-memory use for the three hiding modes. */
export const HIDING_WORDS = Object.freeze({ assembly: 'Assembly', stored: 'Stored', mark: 'Mark only' });

const count = value => Number(value || 0).toLocaleString('en-US');
const blockWords = (name, used, cap) => `${name} ${used === null || used === undefined ? 'not in the last request' : `${count(used)} of ${count(cap)} tokens`}`;

/**
 * The readout of /ri-memory: filed replies, covered and hidden messages, the pause state, the hiding mode, and where
 * the request cache breaks. Every field comes from what the host exposed; the command never sends a request.
 */
export function formatMemoryStatus({ filed = 0, covered = 0, hidden = 0, verbatim = 0, paused = false, mode = 'assembly', cache = null } = {}) {
    const lines = [
        `Memory: ${count(filed)} ${Number(filed) === 1 ? 'reply' : 'replies'} filed. ${count(covered)} covered, ${count(hidden)} hidden, ${count(verbatim)} verbatim.`,
        `Updates: ${paused ? 'paused' : 'running'}. Hiding: ${HIDING_WORDS[mode] || mode}.`,
    ];
    if (cache && Number(cache.messages) > 0) {
        const at = Number(cache.firstChanged) + 1;
        const lost = Number(cache.lostTokens) > 0 ? `, about ${count(cache.lostTokens)} tokens sent again` : '';
        lines.push(`Cache: the first change is at message ${count(at)} of ${count(cache.messages)}${lost}.`);
    } else {
        lines.push('Cache: the first request of this chat, so there is nothing to compare yet.');
    }
    return lines.join('\n');
}

/**
 * The readout of /ri-prompt: the chapter view, recall block and Tracker book of the last assembled request, each
 * against its cap, then the whole request against the ceiling. A block the request did not carry reads so.
 */
export function formatPromptSizes({ view = null, recall = null, tracker = null, caps = {}, total = null, ceiling = 0 } = {}) {
    if (view === null && recall === null && tracker === null) {
        return 'No assembled request has been seen in this chat yet, so the memory block sizes are not known. Send a reply, then ask again.';
    }
    const lines = [`Memory blocks in the last assembled request: ${[
        blockWords('view', view, caps.view),
        blockWords('recall', recall, caps.recall),
        blockWords('tracker', tracker, caps.tracker),
    ].join(' · ')}.`];
    if (total !== null && Number(ceiling) > 0) lines.push(`The whole request is about ${count(total)} of ${count(ceiling)} tokens.`);
    else if (total !== null) lines.push(`The whole request is about ${count(total)} tokens; this chat has no context size to compare it with.`);
    return lines.join('\n');
}

/** The live numbers behind /ri-memory, from this chat. */
export function memoryStatusData() {
    const summary = settings().summary || {};
    let preview = { hidden: 0, open: 0, total: 0 };
    try {
        const unit = summary.historyUnit === 'tokens' ? 'tokens' : 'messages';
        const limit = Number(unit === 'tokens' ? summary.keepTokens : summary.keepShown) || (unit === 'tokens' ? 8000 : 30);
        preview = historyPreview(limit, unit);
    } catch { /* no chat open */ }
    let covered = 0;
    try { covered = chapterState().covered.size; } catch { covered = Number(preview.hidden) || 0; }
    let filed = 0;
    try { filed = Number(filingStatus().filed) || 0; } catch { /* no chat open */ }
    const layout = lastLayout();
    return {
        filed,
        covered,
        hidden: Number(preview.hidden) || 0,
        verbatim: Math.max(0, (Number(preview.total) || 0) - covered),
        paused: summary.pauseUpdates === true,
        mode: hidingMode(),
        cache: layout?.cache || null,
    };
}

/** The live numbers behind /ri-prompt, from the last assembled request and the Tracker book. */
export function promptSizesData() {
    const size = memorySize();
    const caps = SIZE_CAPS[size.key] || SIZE_CAPS.mid;
    const layout = lastLayout();
    let tracker = null;
    let trackerCap = caps.tracker;
    try {
        const book = ctx().chatMetadata?.[MEMORY]?.trackerBook;
        if (book && !book.refused) {
            tracker = Number(book.tokens) || 0;
            trackerCap = Number(book.cap) || caps.tracker;
        }
    } catch { /* no chat open */ }
    return {
        view: layout ? Number(layout.layout?.tokens?.view) || 0 : null,
        recall: layout ? Number(layout.layout?.tokens?.recall) || 0 : null,
        tracker,
        caps: { view: caps.view, recall: caps.recall, tracker: trackerCap },
        total: layout ? Number(layout.request?.tokens) || 0 : null,
        ceiling: Number(size.context) || 0,
    };
}

export const memoryStatusText = () => formatMemoryStatus(memoryStatusData());
export const promptSizesText = () => formatPromptSizes(promptSizesData());

// One set per host, so a test host and the real one do not hide each other's commands.
const registeredHosts = new WeakMap();
const registeredFor = host => {
    if (!host || (typeof host !== 'object' && typeof host !== 'function')) return new Set();
    if (!registeredHosts.has(host)) registeredHosts.set(host, new Set());
    return registeredHosts.get(host);
};

/**
 * Register /ri-memory and /ri-prompt with SillyTavern: a SlashCommand object when the host offers one, otherwise the
 * older registerSlashCommand. Returns the names it registered this call; a repeated call adds nothing.
 */
export function registerMemorySlashCommands(host = null) {
    let h = host;
    if (h === null) { try { h = ctx(); } catch { h = null; } }
    if (!h) return [];
    const added = [];
    const registered = registeredFor(h);
    const add = (name, callback, help) => {
        if (registered.has(name)) return;
        try {
            if (h.SlashCommandParser?.addCommandObject && h.SlashCommand?.fromProps) {
                h.SlashCommandParser.addCommandObject(h.SlashCommand.fromProps({ name, callback, helpString: help }));
            } else if (typeof h.registerSlashCommand === 'function') {
                h.registerSlashCommand(name, callback, [], help);
            } else return;
            registered.add(name);
            added.push(name);
        } catch (error) { console.warn(`Roleplay Instructions could not register /${name}.`, error); }
    };
    add(MEMORY_COMMAND, () => memoryStatusText(), 'Show what memory filed for this chat, what a chapter covers or hides, whether automatic updates are paused, and where the request cache breaks.');
    add(PROMPT_COMMAND, () => promptSizesText(), 'Show the token size of the chapter view, recall block and Tracker book in the next request, against their caps.');
    return added;
}
