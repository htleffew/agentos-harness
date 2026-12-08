// Automatic story events: the switch's set fires on the replies that have room for a new thing, draws on the built-in
// banks, and keeps one ready-made set rather than a fresh list in every chat.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.SillyTavern = { getContext: () => ({ extensionSettings: { roleplay_instructions: { sets: {} } }, getCurrentChatId: () => 'chat', chatMetadata: {}, chat: [] }) };

const banks = await import('../../src/banks.js');
const events = await import('../../src/events.js');
const auto = await import('../../src/auto-events.js');

const read = file => JSON.parse(readFileSync(new URL(`../../src/banks/${file}`, import.meta.url), 'utf8'));
await banks.loadShipped(file => read(file));

const recipe = auto.autoEventRecipe();
assert.equal(recipe.name, 'Automatic story events');
assert.equal(recipe.chance, 100);
assert.equal(recipe.wait, 0);
assert.equal(recipe.keep, 0);

// Every category that starts on draws from a built-in bank or the fixed driver list, so the set works with no list.
const linked = recipe.categories.map(category => category.bank).filter(Boolean);
for (const id of ['situation', 'complication', 'stake', 'tone', 'genre']) assert.ok(linked.includes(id), `${id} is in the set`);
assert.ok(recipe.categories.filter(category => category.on).every(category => category.driver || category.bank));

// The saved entry stays on for every reply, has no cooldown, and carries bank text for a host reading the book alone.
const entry = events.writeEvent({ entries: {} }, recipe);
assert.equal(entry.constant, true);
assert.equal(entry.probability, 100);
assert.equal(entry.cooldown, null);
assert.equal(entry.sticky, null);
assert.match(entry.content, /\{\{random::/);
assert.equal(entry.extensions.ri.type, 'event');
assert.equal(entry.extensions.ri.categories.filter(category => category.on).length, recipe.categories.filter(category => category.on).length);

console.log('auto_events: pass');
