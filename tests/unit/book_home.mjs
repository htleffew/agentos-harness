// The standard Instruction book is the home for new lists on a new install, and World Info permissions shows it.
import assert from 'node:assert/strict';

const host = { extensionSettings: { roleplay_instructions: {} }, chatMetadata: {}, chat: [], getCurrentChatId: () => 'home' };
globalThis.SillyTavern = { getContext: () => host };
const store = await import('../../src/store.js');

assert.equal(store.settings().home, store.HOME_BOOK, 'a new install keeps lists in the standard book');
host.extensionSettings.roleplay_instructions = { sets: { existing: { kind: 'instructions' } } };
const existing = await import(`../../src/store.js?with-set=${Date.now()}`);
assert.equal(existing.settings().home, '', 'an install with sets keeps one list per book');

console.log('book_home: pass');
