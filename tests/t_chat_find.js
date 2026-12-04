import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyChatReplacement, findChatMatches, planChatReplacement } from '../src/chat-find.js';
import { fold, makeEntry, revisionOf } from '../src/memory/fold.js';

test('find returns literal matches in chat order, including hidden and undrawn messages', () => {
    const chat = [{ mes: 'Rain rain RAIN' }, { is_system: true, mes: 'rain' }, { mes: 'Dry' }, { mes: 'rain' }];
    assert.deepEqual(findChatMatches(chat, 'rain'), [
        { index: 0, start: 0, end: 4 }, { index: 0, start: 5, end: 9 },
        { index: 0, start: 10, end: 14 }, { index: 1, start: 0, end: 4 }, { index: 3, start: 0, end: 4 },
    ]);
    assert.deepEqual(findChatMatches(chat, 'Rain', true), [{ index: 0, start: 0, end: 4 }]);
    assert.deepEqual(findChatMatches(chat, 'snow'), []);
    assert.deepEqual(findChatMatches(chat, ''), []);
    assert.deepEqual(planChatReplacement(chat, findChatMatches(chat, ''), 'snow'), []);
});

test('literal replacements preserve Unicode offsets and treat regex syntax and replacement markers as text', () => {
    const query = 'a.*[b](c)?+$^\\';
    const chat = [{ mes: `Aİ ${query} ${query}` }];
    const matches = findChatMatches(chat, query);
    assert.equal(matches.length, 2);
    assert.equal(matches[0].start, 3);
    const edits = planChatReplacement(chat, matches, `$& ${query}`);
    assert.equal(edits[0].count, 2);
    assert.equal(applyChatReplacement(chat, edits), true);
    assert.equal(chat[0].mes, `Aİ $& ${query} $& ${query}`);
});

test('replace changes only the showing swipe and Undo restores both original byte sequences', () => {
    const extra = Object.freeze({ display_text: 'Rain in the doorway' });
    const swipes = ['an earlier Rain', 'Rain in the wrong slot', 'a later rain'];
    const chat = [{ mes: 'Rain\r\n\t🌧 rain  ', swipe_id: 1, swipes, extra }, { mes: 'RAIN' }];
    const before = structuredClone(chat);
    const edits = planChatReplacement(chat, findChatMatches(chat, 'rain'), '');
    assert.deepEqual(chat, before);
    assert.equal(applyChatReplacement(chat, edits), true);
    assert.equal(chat[0].mes, '\r\n\t🌧   ');
    assert.deepEqual(chat[0].swipes, ['an earlier Rain', chat[0].mes, 'a later rain']);
    assert.equal(chat[0].extra, extra);
    assert.equal(chat[1].mes, '');
    assert.equal(applyChatReplacement(chat, edits, true), true);
    assert.deepEqual(chat, before);
    assert.equal(chat[0].swipes, swipes);
});

test('replacement keeps extension blocks byte for byte and ignores matches that cross a block', () => {
    const block = '<sent_instructions>Rain</sent_instructions>';
    const before = `Rain${block}Rain\n<story_update>Rain</story_update><tracker>Rain</tracker><roast>Rain</roast>`;
    const chat = [{ mes: before }];
    const matches = findChatMatches(chat, 'Rain');
    assert.deepEqual(matches.map(match => match.start), [0, 4 + block.length]);
    assert.deepEqual(findChatMatches(chat, 'Rain<sent_instructions>'), []);
    const edits = planChatReplacement(chat, matches, 'Sun');
    applyChatReplacement(chat, edits);
    assert.equal(chat[0].mes, before.replace(/^Rain/, 'Sun').replace(/>Rain\n/, '>Sun\n'));
    assert.equal(findChatMatches([{ mes: '<direction_evidence>rain' }], 'rain').length, 0);
    assert.equal(findChatMatches([{ mes: '<reply_plan>rain</reply_plan><!-- GFX_START -->rain<!-- GFX_END -->rain' }], 'rain').length, 1);
});

test('Undo leaves a later edit intact and refuses to restore a different swipe', () => {
    const chat = [{ mes: 'rain' }, { mes: 'rain', swipe_id: 0, swipes: ['rain', 'other'] }];
    const edits = planChatReplacement(chat, findChatMatches(chat, 'rain'), 'sun');
    applyChatReplacement(chat, edits);
    chat[1].swipe_id = 1;
    assert.equal(applyChatReplacement(chat, edits, true), false);
    chat[1].swipe_id = 0;
    chat[1].mes = 'My newer edit';
    assert.equal(applyChatReplacement(chat, edits, true), false);
    assert.equal(chat[0].mes, 'sun');
    assert.equal(chat[1].mes, 'My newer edit');
});

test('story memory holds out a saved fact when its source changes and reads it again after Undo', () => {
    const message = { mes: 'Rain falls.', extra: { ri_memory: { mark: 'first' } } };
    const entry = makeEntry({ op: 'add', origin: 'capture', record: { id: 'rain', kind: 'fact', text: 'Rain falls.' },
        anchor: revisionOf(message) }, { seq: 1, at: 1 });
    message.extra.ri_memory.entries = [entry];
    const chat = [message];
    const meta = { ri_memory: { imported: true, log: [] } };
    const edits = planChatReplacement(chat, findChatMatches(chat, 'rain'), 'Snow');
    assert.equal(fold(chat, meta).current.length, 1);
    assert.equal(applyChatReplacement(chat, edits), true);
    assert.equal(fold(chat, meta).current.length, 0);
    assert.equal(message.extra.ri_memory.entries[0], entry);
    assert.equal(applyChatReplacement(chat, edits, true), true);
    assert.equal(fold(chat, meta).current.length, 1);
});
