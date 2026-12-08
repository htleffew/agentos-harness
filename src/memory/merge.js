// Merging one record into another by hand (Memory, a record card). The same merge op Tidy uses keeps the target's id
// and text, marks the other record merged with a pointer back, and adds both names to the target's aliases, so a short
// name and a full name still reach the one record. Code alone never merges two different subjects: Heather picks the
// record that keeps the name, and the merged text is hers to edit first.
import { canonicalSubject } from './similarity.js';

const OUT = new Set(['retired', 'replaced', 'merged', 'suspect']);
// Chapters, condensed accounts and scene records describe the shape of the story, so they never merge by hand.
const NO_MERGE = new Set(['chapter', 'condensed', 'arc', 'scene']);

/** Live records of the same kind a record can merge into, the ones that share its first name first, then the longer name. */
export function mergeCandidates(record, records = []) {
    if (!record?.id || NO_MERGE.has(record.kind)) return [];
    const head = canonicalSubject(record.subject);
    return records
        .filter(other => other && other.id !== record.id && other.kind === record.kind && !OUT.has(other.status))
        .sort((a, b) => (Number(canonicalSubject(b.subject) === head) - Number(canonicalSubject(a.subject) === head))
            || (String(b.subject || '').length - String(a.subject || '').length)
            || String(a.subject || a.id).localeCompare(String(b.subject || b.id)));
}

/** The text a merge starts with: the target's line, then the other line when it says something different. */
export function mergedText(target, other) {
    const lines = [target?.text, other?.text].map(text => String(text || '').trim()).filter(Boolean);
    return lines.filter((line, i) => lines.indexOf(line) === i).join(' ').slice(0, 900);
}

/** A store input setting the other names a record goes by, keeping its text and the rest of it as they are. */
export function aliasesInput(record, names = []) {
    const aliases = [...new Set([].concat(names).map(name => String(name || '').trim()).filter(Boolean))].slice(0, 8);
    return { op: 'revise', target: [record.id], record: { id: record.id, aliases }, origin: { type: 'you' }, reason: 'Other names set by you.' };
}

/** A store input merging one record into another. The target keeps its id and name; both names become aliases. */
export function mergeInput(target, other, { text = '', reason = 'Merged by you.' } = {}) {
    const aliases = [...new Set([...(target.aliases || []), ...(other.aliases || []), target.subject, other.subject]
        .map(name => String(name || '').trim()).filter(Boolean))];
    return {
        op: 'merge',
        target: [target.id, other.id],
        record: { id: target.id, text: String(text || target.text || ''), aliases },
        origin: { type: 'you' },
        reason: String(reason).slice(0, 160),
    };
}
