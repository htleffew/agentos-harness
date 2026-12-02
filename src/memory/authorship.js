// Whose World Info entry is this (B78). Only an entry Heather wrote counts as "your entry" for the review list: the
// clash and duplicate pairs Tidy rules on (flags.js entryPairs) leave out every entry the extension wrote, and an entry
// of hers that the extension appended lines to is compared on her own text only.
//
// Her words, 1 December: "And now I'm getting all of these clashes with your entry, but I didn't write any personal
// entries. These are entries that the extension wrote."
//
// How each writer marks what it wrote (B78 ticket Notes list every path):
//   - the shared book writer (Story World, Tracker, carry-over books): the book's extensions.ri_generated with its kind,
//     and on each entry extensions.ri_generated with a checksum of the text it wrote (book-writer.js);
//   - Export as World Info book: the book's extensions.ri_export with a checksum per entry (story-world-book.js); an
//     export saved before B78 has no marker and is known by its name, "Story World export, <chat>";
//   - additions to her books ("Story may add to this book") and story events from chapters: rows of the additions log in
//     chat metadata, ri_memory.additions (additions.js, event-seeds.js);
//   - the older Story World sets: extensions.ri.type "world" with auto or rollup on entries code filed (world.js).
// An entry the extension wrote that she changed since is hers: its text no longer matches the checksum, or no longer
// matches the logged addition. That is the same test the writer (readEdits) and the take-back (takeBack) already use.
import { bookMarkerOf, entrySig, markerOf, STAMP_ID } from './book-writer.js';

export const EXPORT_MARK = 'ri_export';
export const EXPORT_PREFIX = 'Story World export, ';
export const BY = Object.freeze({ you: 'you', extension: 'extension' });

/** True for the name Export as World Info book gives a copy ("Story World export, <chat>", maybe " (2)"). */
export const isExportName = name => String(name ?? '').startsWith(EXPORT_PREFIX);

/** The marker of an exported copy, or null. */
export const exportMarkerOf = data => {
    const marker = data?.extensions?.[EXPORT_MARK];
    return marker && typeof marker === 'object' ? marker : null;
};

/** The book-level marker an export carries: the chat it came from and the checksum of each entry as exported. */
export function exportMarker(entries, { chat = '' } = {}) {
    const sigs = {};
    for (const [uid, entry] of Object.entries(entries || {})) sigs[uid] = entrySig(entry);
    return { v: 1, chat: String(chat || ''), sigs };
}

const keyList = entry => [].concat(entry?.key || []).map(String);
const sameKeys = (entry, keys = []) => { const k = keyList(entry); return k.length === keys.length && k.every((key, i) => key === String(keys[i])); };

/** The text of an entry with the extension's live appended lines taken out (the newest first, as takeBack does). */
export function withoutLines(content, rows = []) {
    let text = String(content ?? '');
    for (const row of [...rows].reverse()) {
        const at = text.lastIndexOf(row.value);
        if (at >= 0) text = text.slice(0, at) + text.slice(at + row.value.length);
    }
    return text;
}

/**
 * Who wrote one entry, and the part of its text that is hers.
 *   name: the book; data: the book as loaded; entry: one of its entries; additions: the chat's additions log.
 * Returns { by: 'you' | 'extension', why, text }. text is her own text ('' when nothing of it is hers).
 */
export function entryAuthor({ name, data, entry, additions = [] }) {
    const ext = why => ({ by: BY.extension, why, text: '' });
    const mine = (text, why = '') => ({ by: BY.you, why, text: String(text ?? '') });
    const book = bookMarkerOf(data);
    if (book && book.kind !== 'carry-over') return ext(`The extension writes the ${book.kind === 'tracker' ? 'Tracker' : 'Story World'} book.`);
    const marker = markerOf(entry);
    if (book) {
        // The carry-over book is written once; an entry she added or changed there since is hers.
        if (!marker) return mine(entry?.content, 'you added it to the carry-over book');
        if (marker.id === STAMP_ID || marker.sig === entrySig(entry)) return ext('The extension wrote it in the carry-over book.');
        return mine(entry?.content, 'you changed it in the carry-over book');
    }
    const exported = exportMarkerOf(data);
    if (exported) {
        const sig = exported.sigs?.[String(entry?.uid)];
        if (sig && sig === entrySig(entry)) return ext('It is in a Story World export the extension saved.');
        return mine(entry?.content, sig ? 'you changed it in the export' : 'you added it to the export');
    }
    if (isExportName(name)) return ext('It is in a Story World export the extension saved.');
    if (marker) {
        if (marker.sig === entrySig(entry)) return ext("It carries the extension's mark and you have not changed it.");
        return mine(entry?.content, 'you changed an entry the extension wrote');
    }
    const ri = entry?.extensions?.ri;
    if (ri?.type === 'world' && (ri.auto || ri.rollup)) return ext('The older Story World filed it.');
    const rows = additions.filter(row => row?.book === name && String(row.uid) === String(entry?.uid) && row.state === 'live');
    const lines = rows.filter(row => row.kind === 'line');
    const own = withoutLines(entry?.content, lines);
    const added = rows.find(row => row.kind === 'entry');
    if (added) {
        if (own === added.value && sameKeys(entry, added.keys)) return ext(added.event ? 'The extension added this story event from a chapter.' : 'The extension added this entry under Story may add to this book.');
        return mine(own, 'you edited an entry the extension added');
    }
    if (!own.trim()) return ext('Only lines the extension added are in it.');
    return mine(own, lines.length ? 'your text, without the lines the extension added' : '');
}

/** Whether a book is the extension's own: 'generated', 'export' or '' for a book of hers. */
export function bookAuthor(name, data) {
    const book = bookMarkerOf(data);
    if (book) return 'generated';
    if (exportMarkerOf(data) || isExportName(name)) return 'export';
    return '';
}

/**
 * Her entries of one book, each with her own text: [{ entry, text }]. Entries the extension wrote are left out, and
 * disabled or empty entries as entryPairs always left them out.
 */
export function yourEntries(book, additions = []) {
    return Object.values(book?.data?.entries || {})
        .filter(entry => entry && !entry.disable && String(entry.content || '').trim())
        .map(entry => ({ entry, author: entryAuthor({ name: book.name, data: book.data, entry, additions }) }))
        .filter(({ author }) => author.by === BY.you && author.text.trim())
        .map(({ entry, author }) => ({ entry, text: author.text }));
}
