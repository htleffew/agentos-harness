// B41: story rules on tracker values, records and story time. Node suite, no host.
//   node --test tests/t_story_rules.js
import assert from 'node:assert/strict';
import test from 'node:test';

const host = { chat: [], chatMetadata: {}, extensionSettings: {}, name1: 'Heather', name2: 'Hale', characters: [], characterId: 0, getCurrentChatId: () => 'b41', eventSource: { on() {} }, eventTypes: {}, saveSettingsDebounced() {}, saveMetadataDebounced() {}, setExtensionPrompt() {} };
globalThis.SillyTavern = { getContext: () => host };
globalThis.toastr = { warning() {}, info() {}, error() {}, success() {} };

const R = await import('../src/story-rules.js');
const P = await import('../src/pacing.js');

const KEY = 'roleplay_instructions';
const user = (mes = 'hi') => ({ is_user: true, mes, name: 'Heather' });
const reply = (tracker = null, extra = {}) => ({ is_user: false, name: 'Hale', mes: 'x', swipe_id: 0, swipes: ['x'], swipe_info: [{ extra: {} }], extra: { [KEY]: { ...(tracker ? { tracker } : {}), ...extra } } });
const angry = (value, step = 0) => ({ emotions: [{ name: 'Marla', axes: { happy: 5, angry: value, sad: 5, scared: 5 }, axes_steps: { angry: { step, reason: 'r' } } }] });
// a reply captured before B76: the four old axes
const oldFury = (value, step = 0) => ({ emotions: [{ name: 'Marla', axes: { tenderness: 9, fury: value, dread: 5, yearning: 9 }, axes_steps: { fury: { step, reason: 'r' } } }] });

/** Run a chat forward: at each reply, decide with the chat before it and store the firing, as the host side does. */
function play(rules, trackers) {
    const chat = [reply()];
    const out = [];
    for (const t of trackers) {
        chat.push(user());
        const end = chat.length;
        const d = R.decide(rules, R.ruleView(chat, {}, end), chat, end);
        const message = reply(t);
        R.storeRules(message, d);
        chat.push(message);
        out.push(d.fired.map(f => f.id));
    }
    return { chat, out };
}

test('a rule is only pickers and the effect wording, and normalRule reads every value through its picker range', () => {
    const r = R.normalRule({ when: { kind: 'field', number: 'emotions.axes.angry', subject: 'Marla', op: 'atLeast', value: 99, formula: 'x>1' }, then: { kind: 'direction', text: 'Marla snaps.' }, repeat: { kind: 'every', every: 0 } });
    assert.equal(r.when.value, 10);
    assert.equal(r.when.formula, undefined);
    assert.equal(r.repeat.every, 1);
    assert.deepEqual(Object.keys(R.EFFECTS), ['direction', 'add', 'available']);
    assert.equal(R.ruleSentence(r), 'When Marla\'s Angry meter is at least 10, send the private direction "Marla snaps.", at most every 1 reply.');
    const step = R.normalRule({ when: { kind: 'step', number: 'no.such.value', value: 0 } });
    assert.equal(step.when.number, 'emotions.axes.happy', 'an unknown value reads the first meter');
    assert.equal(step.when.value, 1);
});

test('conditions: a card field against a number, a B40 step, a Pending thread due, the reply count', () => {
    const field = { when: { kind: 'field', number: 'emotions.axes.angry', op: 'atLeast', value: 7 } };
    assert.equal(R.checkCondition(field, { tracker: angry(8) }).met, true);
    assert.equal(R.checkCondition(field, { tracker: angry(6) }).met, false);
    assert.equal(R.checkCondition({ when: { ...field.when, op: 'atMost', value: 6 } }, { tracker: angry(6) }).met, true);
    assert.match(R.checkCondition(field, { tracker: angry(8) }).why, /Marla's Angry meter is 8/);
    const up = { when: { kind: 'step', number: 'emotions.axes.angry', subject: 'Marla', value: 3 } };
    assert.equal(R.checkCondition(up, { tracker: angry(8, 3) }).met, true);
    assert.equal(R.checkCondition(up, { tracker: angry(8, 2) }).met, false);
    assert.equal(R.checkCondition({ when: { ...up.when, value: -2 } }, { tracker: angry(3, -4) }).met, true);
    assert.equal(R.checkCondition({ when: { ...up.when, subject: 'Hale' } }, { tracker: angry(8, 5) }).met, false, 'another subject does not count');
    const due = { when: { kind: 'due', amount: 2, unit: 'hours' } };
    assert.equal(R.checkCondition(due, { minute: 600, threads: [{ text: 'The ransom', due: 700 }] }).met, true);
    assert.equal(R.checkCondition(due, { minute: 600, threads: [{ text: 'The ransom', due: 800 }] }).met, false);
    assert.equal(R.checkCondition(due, { minute: null, threads: [{ text: 'The ransom', due: 610 }] }).met, false);
    const count = { when: { kind: 'replies', value: 3 } };
    assert.equal(R.checkCondition(count, { reply: 2 }).met, false);
    assert.equal(R.checkCondition(count, { reply: 3 }).met, true);
});

test('a due time is read against the minute it was filed and that reply\'s clock', () => {
    assert.equal(R.dueMinute('in two hours', { filed: 100 }), 220);
    assert.equal(R.dueMinute('3 days from now', { filed: 0 }), 3 * 1440);
    assert.equal(R.dueMinute('tomorrow', { filed: 50 }), 1490);
    assert.equal(R.dueMinute('at dawn', { filed: 1000, clock: 22 * 60 }), 1000 + 8 * 60);
    assert.equal(R.dueMinute('tomorrow at 9 PM', { filed: 0, clock: 20 * 60 }), 60 + 1440);
    assert.equal(R.dueMinute('when the moon is right', { filed: 0 }), null);
    assert.equal(R.clockOf('21:40'), 21 * 60 + 40);
});

test('Pending threads come from the fold with their due minute', () => {
    const filedAt = reply({ scene: { time: '20:00' } }, { v10Minutes: 300 });
    filedAt.extra.ri_memory = { mark: 'm1', entries: [{ id: 'e1', op: 'add', record: { id: 'ransom', kind: 'thread', threadType: 'Pending', subject: 'The ransom drop', text: 'The ransom is due.', story_time: 'in one hour', status: 'current' }, anchor: { mark: 'm1', swipe: 0 }, origin: { type: 'capture' }, at: 1, seq: 1 }] };
    const chat = [reply(), user(), filedAt];
    const threads = R.pendingThreads(chat, {}, chat.length);
    assert.equal(threads.length, 1);
    assert.equal(threads[0].due, 360);
});

test('repeat: once, each time it becomes true (false to true only), at most every N replies', () => {
    const levels = [8, 8, 6, 8, 8, 6, 8].map(l => angry(l));
    const base = { when: { kind: 'field', number: 'emotions.axes.angry', subject: 'Marla', op: 'atLeast', value: 7 }, then: { kind: 'direction', text: 'd' } };
    // the condition at reply n reads the values captured on the reply before it, so the first reply reads nothing
    const once = R.normalRule({ ...base, id: 'once', repeat: { kind: 'once' } });
    assert.deepEqual(play([once], levels).out.map(x => x.length), [0, 1, 0, 0, 0, 0, 0]);
    const rises = R.normalRule({ ...base, id: 'rises', repeat: { kind: 'rises' } });
    // reply 1 has no values (false), reply 2 reads 8: false to true fires; 3 reads 8: stays true; 4 reads 6: false;
    // 5 reads 8: fires; 6 reads 8; 7 reads 6
    assert.deepEqual(play([rises], [...levels, angry(8)]).out.map(x => x.length), [0, 1, 0, 0, 1, 0, 0, 1]);
    const strict = R.normalRule({ ...base, id: 'strict', repeat: { kind: 'rises' } });
    const chat = [reply(), user(), reply(angry(9)), user()];
    assert.equal(R.decide([strict], R.ruleView(chat, {}, 4), chat, 4).fired.length, 0, 'no stored state: it waits for a false');
    const every = R.normalRule({ ...base, id: 'every', repeat: { kind: 'every', every: 2 } });
    assert.deepEqual(play([every], [8, 8, 8, 8, 8].map(l => angry(l))).out.map(x => x.length), [0, 1, 0, 1, 0]);
    const off = R.normalRule({ ...base, id: 'off', on: false });
    assert.deepEqual(play([off], levels).out.flat(), []);
});

test('a firing is stored per swipe; a swipe away, a delete or a branch cut before it lets a once-only rule fire again', () => {
    const rule = R.normalRule({ id: 'o', when: { kind: 'replies', value: 2 }, then: { kind: 'direction', text: 'd' } });
    const { chat } = play([rule], [null, null, null]);
    assert.equal(R.rulesOf(chat[4]).fired[0].id, 'o');
    assert.equal(chat[4].swipe_info[0].extra[R.RULES].fired[0].id, 'o', 'the swipe slot keeps its own copy');
    // a new swipe of reply 2: SillyTavern copies extra, the copy names swipe 0 and does not count for swipe 1
    chat[4].swipe_id = 1; chat[4].swipes.push('y'); chat[4].swipe_info.push({ extra: structuredClone(chat[4].extra) });
    assert.equal(R.rulesOf(chat[4]), null);
    let end = R.endFor(chat.slice(0, 5), 'swipe');
    assert.equal(end, 4);
    assert.equal(R.decide([rule], R.ruleView(chat, {}, end), chat, end).fired.length, 1, 'the swipe being written fires it again');
    chat[4].swipe_id = 0;
    assert.equal(R.decide([rule], R.ruleView(chat, {}, chat.length), chat, chat.length).fired.length, 0, 'swiped back: it already fired');
    const cut = chat.slice(0, 3);   // a delete of reply 2, or a branch from reply 1
    assert.equal(R.decide([rule], R.ruleView(cut, {}, cut.length), cut, cut.length).fired.length, 1);
});

test('available and add: held out of rolls until fired, add lasts until the set rolls', () => {
    const avail = R.normalRule({ id: 'a', when: { kind: 'replies', value: 2 }, then: { kind: 'available', set: 'S', cat: 'c1', item: 'i1', label: 'A storm' } });
    const add = R.normalRule({ id: 'b', when: { kind: 'replies', value: 2 }, then: { kind: 'add', set: 'S', cat: 'c2', item: 'i2', label: 'A letter' } });
    assert.deepEqual([...R.heldIds([avail, add])].sort(), ['i1', 'i2']);
    assert.deepEqual([...R.grantsFrom([reply()], 1)], []);
    const { chat } = play([avail, add], [null, null]);
    assert.deepEqual([...R.grantsFrom(chat, chat.length)].sort(), ['i1', 'i2']);
    // reply 3 rolled the set's category c2: the added item is spent, the available one stays
    chat.push(user(), reply(null, { items: [{ roll: { cats: [{ id: 'c2' }] } }] }));
    assert.deepEqual([...R.grantsFrom(chat, chat.length)], ['i1']);
    assert.deepEqual([...R.grantsFrom(chat.slice(0, 3), 3)], [], 'deleting the reply it fired on takes it back');
});

test('itemFits holds an item a rule names until the rule fires', () => {
    host.chatMetadata = { [KEY]: { storyRules: [{ id: 'a', when: { kind: 'replies', value: 2 }, then: { kind: 'available', set: 'S', cat: 'c', item: 'held' } }] } };
    host.chat = [reply(), user(), reply(), user()];
    R.refresh();
    assert.equal(P.itemFits({ id: 'held', text: 't' }, null), false);
    assert.equal(P.itemFits({ id: 'other', text: 't' }, null), true);
    R.beforeReply('normal');
    assert.equal(P.itemFits({ id: 'held', text: 't' }, { count: 1 }), true, 'the reply that fires it can roll it');
    host.chatMetadata = {};
    R.refresh();
});

test('the direction goes out as one private block; firings read in words for the Sent card', () => {
    const fired = R.decide([R.normalRule({ id: 'x', when: { kind: 'field', number: 'emotions.axes.angry', subject: 'Marla', op: 'atLeast', value: 7 }, then: { kind: 'direction', text: 'Marla throws the cup.' } })],
        { reply: 4, tracker: angry(8) }, [reply()], 1).fired;
    assert.match(R.directionText(fired), /Marla throws the cup\./);
    assert.deepEqual(R.firedLines(fired), ['When Marla\'s Angry meter is at least 7 (Marla\'s Angry meter is 8): send the private direction "Marla throws the cup.", once in this chat.']);
    assert.equal(R.directionText([]), '');
    assert.doesNotMatch(R.firedLines(fired).join(' ') + R.directionText(fired), /[–—]/);
});

test('B76: the value list is the eight meters in two groups, each 0 to 10 with its meaning', () => {
    assert.deepEqual(R.NUMBERS.map(n => n.label), ['Happy', 'Angry', 'Sad', 'Scared', 'Energy', 'Pain', 'Arousal', 'Intoxication']);
    assert.deepEqual(R.NUMBERS.map(n => n.group), ['Feelings', 'Feelings', 'Feelings', 'Feelings', 'Body', 'Body', 'Body', 'Body']);
    assert.ok(R.NUMBERS.every(n => n.max === 10 && n.steps && n.meaning));
    assert.ok(!R.NUMBERS.some(n => /level|ego|nerve|faculty/.test(n.id)), 'no relationship level or faculty');
});

test('B76: old rules carry over; fury and dread are rewritten on load, retired values never fire', () => {
    const saved = [
        { id: 'f', when: { kind: 'field', number: 'emotions.axes.fury', subject: 'Marla', op: 'atLeast', value: 7 }, then: { kind: 'direction', text: 'Marla snaps.' } },
        { id: 'd', when: { kind: 'step', number: 'emotions.axes.dread', subject: 'Marla', value: 2 }, then: { kind: 'direction', text: 'd' } },
        { id: 't', when: { kind: 'field', number: 'emotions.axes.tenderness', subject: 'Marla', op: 'atLeast', value: 1 }, then: { kind: 'available', set: 'S', cat: 'c', item: 'held' } },
        { id: 'y', when: { kind: 'field', number: 'emotions.axes.yearning', op: 'atLeast', value: 1 }, then: { kind: 'direction', text: 'y' } },
        { id: 'l', when: { kind: 'field', number: 'relationships.level', op: 'atLeast', value: 1 }, then: { kind: 'direction', text: 'l' } },
        { id: 'e', when: { kind: 'field', number: 'characters.ego', op: 'atLeast', value: 15 }, then: { kind: 'direction', text: 'e' } },
        { id: 'p', when: { kind: 'step', number: 'characters.faculty_psyche', value: 2 }, then: { kind: 'direction', text: 'p' } },
    ];
    assert.equal(R.migrateRules(saved), true);
    assert.equal(saved[0].when.number, 'emotions.axes.angry');
    assert.equal(saved[1].when.number, 'emotions.axes.scared');
    assert.equal(R.migrateRules(saved), false, 'a second load changes nothing');
    const rules = saved.map(R.normalRule);
    assert.deepEqual(rules.map(r => !!r.when.stale), [false, false, true, true, true, true, true]);
    assert.equal(rules[2].when.number, 'emotions.axes.tenderness', 'a stale rule keeps what it read until Edit or Delete');
    assert.equal(rules[5].when.value, 15, 'a stale faculty rule keeps its number');
    assert.match(R.ruleSentence(rules[2]), /^When a value the extension no longer tracks is at least 1,/);
    assert.equal(R.checkCondition(rules[2], { tracker: oldFury(9) }).met, false);
    assert.deepEqual([...R.heldIds(rules)], [], 'a stale rule holds no item out of rolls');
    // an old chat's reply: fury reads as Angry; tenderness and yearning feed nothing
    const view = { reply: 3, tracker: { ...oldFury(8, 3), relationships: [{ name: 'Hale and Heather', level: 9 }], characters: [{ name: 'Marla', ego: 20 }] } };
    const { fired, states } = R.decide(rules, view, [reply()], 1);
    assert.deepEqual(fired.map(f => f.id), ['f']);
    assert.match(fired[0].why, /Marla's Angry meter is 8/);
    assert.deepEqual(Object.keys(states), ['f', 'd'], 'stale rules are not checked');
    assert.equal(R.checkCondition({ when: { kind: 'step', number: 'emotions.axes.angry', subject: 'Marla', value: 3 } }, { tracker: oldFury(8, 3) }).met, true, 'an old fury step reads as an Angry step');
    // Edit starts the condition again on the first meter
    const edited = R.normalRule({ ...rules[2], when: { kind: 'field' } });
    assert.equal(edited.when.stale, undefined);
    assert.equal(edited.when.number, 'emotions.axes.happy');
    assert.doesNotMatch(rules.map(R.ruleSentence).join(' '), /tenderness|fury|dread|yearning|ego|psyche/i);
});
