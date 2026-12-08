// Automatic story events: the built-in banks roll one event for every reply, in every chat, with no set to make. The
// same seed gives the same event, and the switch is one setting for the whole extension.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const prompts = [];
const host = {
    extensionSettings: { roleplay_instructions: {} }, getCurrentChatId: () => 'auto-events-chat',
    chatMetadata: {}, chat: [{ name: 'Mira', is_user: false, mes: 'The gate stands open.', extra: {} }],
    setExtensionPrompt: (...args) => prompts.push(args),
};
globalThis.SillyTavern = { getContext: () => host };

const banks = await import('../../src/banks.js');
const events = await import('../../src/events.js');
const auto = await import('../../src/auto-events.js');

const read = file => JSON.parse(readFileSync(new URL(`../../src/banks/${file}`, import.meta.url), 'utf8'));
await banks.loadShipped(file => read(file));

const recipe = auto.autoEventRecipe();
assert.equal(recipe.cap, 5, 'five parts keep the block small');
const linked = recipe.categories.map(category => category.bank).filter(Boolean);
for (const id of ['situation', 'complication', 'stake', 'tone', 'genre']) assert.ok(linked.includes(id), `${id} is in the set`);

// A roll reads the banks and returns the event wording that tells the writer to fit it to the scene.
const options = { scene: { count: 2 }, reply: 3, seed: 7 };
const roll = events.rollEvent(recipe, null, options);
assert.ok(roll?.text.includes('an event must happen'), 'the event wording is sent');
assert.ok(roll.text.includes('Fit it to the people, place and facts already established'));
assert.ok(roll.parts.length >= 1 && roll.parts.length <= 5);
assert.equal(events.rollEvent(recipe, null, options).text, roll.text, 'the same seed gives the same event');

// The switch is global and on unless she turns it off.
assert.equal(auto.autoEventsOn(), true);
auto.setAutoEvents(false);
assert.equal(auto.autoEventsOn(), false);
auto.setAutoEvents(true);
assert.equal(auto.autoEventsOn(), true);

auto.publishAutoEvent(roll.text);
assert.deepEqual(prompts.at(-1).slice(0, 2), [auto.AUTO_EVENTS_KEY, roll.text]);
assert.deepEqual(prompts.at(-1), [auto.AUTO_EVENTS_KEY, roll.text, 1, 1, false, 0], 'the event sits in the volatile block');
auto.publishAutoEvent('');
assert.deepEqual(prompts.at(-1).slice(0, 2), [auto.AUTO_EVENTS_KEY, '']);

// World liveliness sets the chance, the roll takes the slot, and a missed roll leaves the slot free.
const store = await import('../../src/store.js');
const cs = store.chatState();
cs.liveliness = 'wild';
assert.equal(auto.autoEventBaseChance(), 90);
assert.equal(auto.autoEventChance(), 90, 'phases are off in the test');
const fired = auto.rollAutoEvent({ rng: () => 0 });
assert.ok(fired.includes('an event must happen'), 'a roll under the chance fires');
assert.equal(auto.autoEventClaimed(), true, 'the event claims the reply slot');
auto.clearAutoEventClaim();
assert.equal(auto.autoEventClaimed(), false);
assert.equal(auto.rollAutoEvent({ rng: () => 0.999 }), '', 'a roll over the chance sends nothing');
cs.liveliness = 'natural';
assert.equal(auto.autoEventBaseChance(), 55);

console.log('auto_events: pass');
