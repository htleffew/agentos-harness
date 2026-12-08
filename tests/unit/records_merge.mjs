// Merging records by hand: the same first name offers the one record as a merge target, a merged record keeps both
// names so recall still reaches it, and a person record can carry the other names the story uses.
import assert from 'node:assert/strict';

globalThis.SillyTavern = { getContext: () => ({ extensionSettings: { roleplay_instructions: { sets: {} } }, getCurrentChatId: () => 'chat', chatMetadata: {}, chat: [] }) };
const { mergeCandidates, mergedText, mergeInput, aliasesInput } = await import('../../src/memory/merge.js');

const records = [
    { id: 'rowan-vale', kind: 'person', subject: 'Rowan Vale', text: 'Rowan Vale keeps the ledger.', aliases: ['Captain Vale'] },
    { id: 'rowan', kind: 'person', subject: 'Rowan', text: 'Rowan drinks tea.' },
    { id: 'mira', kind: 'person', subject: 'Mira Holt', text: 'Mira keeps the gate.' },
    { id: 'rowan-old', kind: 'person', subject: 'Rowan Ash', text: 'Already gone.', status: 'merged' },
    { id: 'inn', kind: 'place', subject: 'Rowan Inn', text: 'An inn by the gate.' },
    { id: 'chapter-1', kind: 'chapter', subject: 'Chapter 1', text: 'The opening.' },
];

// The record with the same first name comes first, the longer name leads among them, and a merged or other-kind record stays out.
const candidates = mergeCandidates(records[1], records);
assert.deepEqual(candidates.map(c => c.id), ['rowan-vale', 'mira']);
assert.ok(!candidates.some(c => c.id === 'inn'), 'a place is not offered to a person');
assert.deepEqual(mergeCandidates(records[4], records), [], 'the only place has nothing to merge into');
assert.deepEqual(mergeCandidates(records[5], records), [], 'a chapter is never a merge target');

// The merge starts with both lines, once each, and keeps both names on the record that stays.
assert.equal(mergedText(records[0], records[1]), 'Rowan Vale keeps the ledger. Rowan drinks tea.');
const input = mergeInput(records[0], records[1]);
assert.equal(input.op, 'merge');
assert.deepEqual(input.target, ['rowan-vale', 'rowan']);
assert.equal(input.record.id, 'rowan-vale');
assert.deepEqual(input.record.aliases, ['Captain Vale', 'Rowan Vale', 'Rowan']);
assert.equal(input.record.text, 'Rowan Vale keeps the ledger.');

// Setting the other names keeps the record's text and changes nothing but its aliases.
const names = aliasesInput(records[0], ['Rowan', ' Captain Vale ', 'Rowan', '']);
assert.equal(names.op, 'revise');
assert.deepEqual(names.target, ['rowan-vale']);
assert.deepEqual(names.record, { id: 'rowan-vale', aliases: ['Rowan', 'Captain Vale'] });

console.log('records_merge: pass');
