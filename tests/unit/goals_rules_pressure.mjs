// W3-1D: tiered goals, the pressure curve, custom trackers and mutable story rules. Node suite, no host.
//   node --test tests/unit/goals_rules_pressure.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

const host = { chat: [], chatMetadata: {}, extensionSettings: {}, name1: 'Heather', name2: 'Hale', characters: [], characterId: 0, getCurrentChatId: () => 'w3-1d', eventSource: { on() {} }, eventTypes: {}, saveSettingsDebounced() {}, saveMetadataDebounced() {}, saveChat() {}, setExtensionPrompt() {} };
globalThis.SillyTavern = { getContext: () => host };
globalThis.toastr = { warning() {}, info() {}, error() {}, success() {} };

const G = await import('../../src/goals.js');
const R = await import('../../src/story-rules.js');
const P = await import('../../src/pacing.js');

const KEY = 'roleplay_instructions';
const reply = (extra = {}) => ({ is_user: false, name: 'Hale', mes: 'x', swipe_id: 0, swipes: ['x'], swipe_info: [{ extra: {} }], extra: { [KEY]: { ...extra } } });

/** Run one tracker turn of a chat: resolve, then store the snapshot on the reply, as the host side does. */
function turn(chat, defs, rules, { deltas = {}, fresh = true } = {}) {
    chat.push({ is_user: true, mes: 'hi', name: 'Heather' });
    const end = chat.length;
    const r = R.resolveTurnVars({ chat, vars: defs, rules, captureDeltas: deltas, isNewTurn: fresh, end });
    const message = reply();
    R.storeRules(message, r);
    chat.push(message);
    return r;
}

test('pressureRoll: a miss binds nothing, a hit binds, and the maxWait deadline always binds', () => {
    const miss = G.pressureRoll({ baseChance: 35, turnsWaiting: 0, maxWait: 8, rng: () => 0.99 });
    assert.deepEqual(miss, { hit: false, binding: false, chance: 35 });
    const hit = G.pressureRoll({ baseChance: 35, turnsWaiting: 0, maxWait: 8, rng: () => 0 });
    assert.deepEqual(hit, { hit: true, binding: true, chance: 35 });
    const rising = G.pressureRoll({ baseChance: 35, turnsWaiting: 4, maxWait: 8, rng: () => 0.6 });
    assert.equal(rising.chance, 53, 'the chance scales with turnsWaiting / maxWait');
    assert.equal(rising.hit, false);
    const deadline = G.pressureRoll({ turnsWaiting: 8, maxWait: 8, rng: () => 0.999999 });
    assert.deepEqual(deadline, { hit: true, binding: true, chance: 100 });
    const past = G.pressureRoll({ baseChance: 0, turnsWaiting: 12, maxWait: 8, rng: () => 0.99 });
    assert.equal(past.hit, true, 'the deadline binds even at zero base chance');
    const never = G.pressureRoll({ baseChance: 0, turnsWaiting: 0, rng: () => 0 });
    assert.deepEqual(never, { hit: false, binding: false, chance: 0 });
    const rolled = G.pressureRoll();
    assert.deepEqual(Object.keys(rolled).sort(), ['binding', 'chance', 'hit'], 'the default roll answers without arguments');
});

test('a subgoal carries an urgency and a plain-language end, and Now binds even at zero chance', () => {
    const blank = G.blankGoal();
    assert.deepEqual(blank.subgoals, []);
    const base = { on: true, goal: 'Escape the city', goalLine: true, chance: 0, steps: [], actions: [],
        subgoals: [{ id: 's1', text: 'Reach the docks', on: true, status: 'active', urgency: 'now', endsWhen: 'the docks are in sight', turnsWaiting: 0, maxWait: 8 }] };
    const progress = { next: 1, done: new Set(), lastSent: new Map(), pending: null };
    const now = G.buildGoalOrder(base, progress);
    assert.equal(now.task?.id, 's1', 'Now sends the subgoal without a roll');
    assert.equal(now.misses, 0);
    base.goalLine = true;
    base.subgoals[0].urgency = 'background';
    const back = G.buildGoalOrder(base, progress);
    assert.equal(back.task, null, 'Background never becomes an order');
    assert.equal(base.subgoals[0].turnsWaiting, 0, 'Background does not climb toward maxWait');
    base.subgoals[0].urgency = 'pressure';
    base.chance = 100;
    const press = G.buildGoalOrder(base, progress);
    assert.equal(press.task?.id, 's1', 'Pressure can still send it');
});

test('goals() tidies the urgency and the end text without losing old saves', () => {
    host.chatMetadata = { [KEY]: {} };
    const g = G.goals();
    g.subgoals = [{ text: 'Reach the docks', status: 'active' }];
    const back = G.goals();
    assert.equal(back.subgoals[0].urgency, 'pressure');
    assert.equal(back.subgoals[0].endsWhen, '');
    back.subgoals[0].urgency = 'now';
    back.subgoals[0].endsWhen = 'the docks are in sight';
    assert.equal(G.goals().subgoals[0].urgency, 'now');
    assert.equal(G.goals().subgoals[0].endsWhen, 'the docks are in sight');
});

test('a direction rule can reset a tracker in the same firing', () => {
    const defs = [R.normalVar({ id: 'nausea', label: 'Nausea', value: 8, min: 0, max: 10, updateMode: 'manual' })];
    const rules = [R.normalRule({ when: { kind: 'varCompare', varId: 'nausea', op: 'atLeast', value: 8 },
        then: { kind: 'direction', text: 'The nausea wins.', alsoReset: { varId: 'nausea', label: 'Nausea' } } })];
    const result = R.resolveTurnVars({ chat: [{ is_user: true, mes: 'x' }], vars: defs, rules, isNewTurn: false, end: 1 });
    assert.equal(result.vars[0].value, 0, 'the tracker resets on the same firing');
    assert.equal(result.fired[0].then.alsoReset.varId, 'nausea');
    assert.match(R.thenWords(rules[0]), /reset Nausea/);
});

test('a goal can carry the big flag that starts a calm spell', () => {
    assert.equal(G.blankGoal().big, false);
});

test('a big rule firing starts the calm window', () => {
    host.chatMetadata = { [KEY]: {} };
    const message = reply();
    message.extra[R.RULES] = { swipe: 0, fired: [{ id: 'r1', big: true, then: { kind: 'direction', text: 'The nausea wins.' } }], states: {}, vars: [] };
    host.chat = [{ is_user: true, mes: 'x', name: 'Heather' }, message];
    const quiet = P.quietNow('normal');
    assert.equal(quiet?.name, 'The nausea wins.');
});

test('blankGoal and goals carry tiered subgoals and the pressure fields without breaking old saves', () => {
    const blank = G.blankGoal();
    assert.deepEqual([blank.turnsWaiting, blank.maxWait, blank.subgoals], [0, 8, []]);
    host.chatMetadata = { [KEY]: {} };
    const g = G.goals();
    g.on = true;
    g.goal = 'Escape the city';
    g.subgoals = [{ text: 'Reach the docks', status: 'active', priority: 2, turnsWaiting: 3, maxWait: 5 }, { text: 'Bribe the harbormaster' }];
    const back = G.goals();
    assert.equal(back.subgoals[0].id, g.subgoals[0].id, 'tidying keeps the object the page holds');
    assert.equal(back.subgoals[0].status, 'active');
    assert.equal(back.subgoals[0].priority, 2);
    assert.equal(back.subgoals[0].turnsWaiting, 3);
    assert.equal(back.subgoals[0].maxWait, 5);
    assert.deepEqual([back.subgoals[1].status, back.subgoals[1].priority, back.subgoals[1].maxWait], ['pending', 0, 8], 'a bare subgoal reads the defaults');
    assert.deepEqual([back.turnsWaiting, back.maxWait], [0, 8]);
    host.chatMetadata = { [KEY]: { goals: { on: true, goal: 'Old flat goal', actions: [{ text: 'a' }], steps: [{ text: 's' }] } } };
    const old = G.goals();
    assert.equal(old.subgoals.length, 0, 'an old save reads as an empty tier list');
    assert.equal(old.maxWait, 8);
    assert.deepEqual(old.steps.map(s => s.text), ['s'], 'the old lists survive');
});

test('advanceGoalFromCapture marks Capture completions done and unlocks the next sequential subgoal', () => {
    const g = { subgoals: [
        { id: 's1', text: 'Reach the docks', status: 'active', priority: 0, turnsWaiting: 2, maxWait: 5 },
        { id: 's2', text: 'Bribe the harbormaster', status: 'pending', priority: 1, turnsWaiting: 0, maxWait: 8 },
        { id: 's3', text: 'Sail at dawn', status: 'pending', priority: 2, turnsWaiting: 0, maxWait: 8 },
    ] };
    assert.deepEqual(G.advanceGoalFromCapture(g, ['s1']), ['s2']);
    assert.equal(g.subgoals[0].status, 'done');
    assert.equal(g.subgoals[0].turnsWaiting, 0);
    assert.equal(g.subgoals[1].status, 'active');
    assert.deepEqual(G.advanceGoalFromCapture(g, ['s2']), ['s3']);
    assert.deepEqual(G.advanceGoalFromCapture(g, ['s3']), [], 'the last tier unlocks nothing');
    assert.deepEqual(G.advanceGoalFromCapture(g, ['missing', 's2']), [], 'unknown ids change nothing and a done goal stays done');
    assert.deepEqual(G.advanceGoalFromCapture(null, []), []);
    const p = { subgoals: [
        { id: 'a', text: 'A', status: 'done', priority: 0 },
        { id: 'b', text: 'B', status: 'pending', priority: 5 },
        { id: 'c', text: 'C', status: 'pending', priority: 1 },
    ] };
    assert.deepEqual(G.advanceGoalFromCapture(p, ['a']), ['c'], 'the lower priority number unlocks first');
});

test('STARTER_TRACKERS, trackerSchema and per-chat customVars', () => {
    assert.deepEqual(R.STARTER_TRACKERS.map(t => t.id), ['suspicion', 'exhaustion', 'tension']);
    assert.ok(R.STARTER_TRACKERS.every(t => t.min === 0 && t.max === 10 && t.value === 0 && t.updateMode === 'capture'));
    const defs = [
        { id: 'nausea', label: 'Nausea', value: 5, min: 0, max: 10, updateMode: 'capture' },
        { id: 'rest', label: 'Rest', updateMode: 'drift', driftStep: -1, max: 10 },
        42,
    ];
    assert.deepEqual(R.trackerSchema(defs), [{ id: 'nausea', label: 'Nausea', min: 0, max: 10 }], 'the Capture schema lists the capture-mode trackers compactly');
    host.chatMetadata = { [KEY]: {} };
    assert.deepEqual(R.customVars(), []);
    host.chatMetadata[KEY].customVars = [{ id: 'nausea', label: 'Nausea', value: 5, min: 0, max: 10, updateMode: 'capture' }, { id: 'rest', updateMode: 'drift', driftStep: -1 }, 42, null];
    const list = R.customVars();
    assert.equal(list.length, 2, 'junk entries drop out');
    assert.deepEqual([list[0].value, list[1].value, list[1].driftStep, list[1].updateMode], [5, 0, -1, 'drift'], 'a bare tracker reads its defaults');
    list[0].value = 99;
    assert.equal(R.customVars()[0].value, 10, 'values clamp into the range');
});

test('the rule pickers grow tracker conditions and effects, and the B41 effect list holds', () => {
    assert.ok(R.CONDITIONS.varCompare);
    assert.deepEqual(Object.keys(R.EFFECTS), ['direction', 'add', 'available'], 'the original effect list is untouched for saved rules');
    for (const kind of ['setVar', 'addVar', 'resetVar', 'triggerNext']) assert.ok(R.EFFECTS[kind], `${kind} reads as an effect`);
    const rule = R.normalRule({ id: 'v', when: { kind: 'varCompare', varId: 'nausea', varLabel: 'Nausea', op: 'atLeast', value: 8 }, then: { kind: 'setVar', varId: 'nausea', value: 0 } });
    assert.deepEqual([rule.when.kind, rule.when.value, rule.then.kind, rule.then.value], ['varCompare', 8, 'setVar', 0]);
    assert.equal(R.whenWords(rule), 'When the Nausea tracker is at least 8');
    assert.equal(R.thenWords(rule), 'set nausea to 0');
    assert.equal(R.ruleSentence(rule), 'When the Nausea tracker is at least 8, set nausea to 0, once in this chat.');
    const add = R.normalRule({ when: { kind: 'varCompare', varId: 'nausea', op: 'atMost', value: 2 }, then: { kind: 'addVar', varId: 'nausea', label: 'Nausea', value: 4 } });
    assert.equal(R.thenWords(add), 'add +4 to Nausea');
    assert.equal(R.thenWords(R.normalRule({ then: { kind: 'resetVar', varId: 'nausea', label: 'Nausea' } })), 'reset Nausea to its lowest value');
    assert.equal(R.thenWords(R.normalRule({ then: { kind: 'triggerNext', text: 'A storm rolls in' } })), 'run the surprise "A storm rolls in" with the next reply');
    assert.equal(R.checkCondition(rule, { vars: { nausea: 9 } }).met, true);
    assert.equal(R.checkCondition(rule, { vars: { nausea: 7 } }).met, false);
    assert.equal(R.checkCondition(add, { vars: {} }).met, false, 'a missing tracker never meets its condition');
});

test('same turn: Capture pushes nausea over the threshold, the rule fires and resets it, and the next turn does not re-fire', () => {
    const defs = [{ id: 'nausea', label: 'Nausea', value: 5, min: 0, max: 10, updateMode: 'capture' }];
    const rules = [
        { id: 'sick', when: { kind: 'varCompare', varId: 'nausea', varLabel: 'Nausea', op: 'atLeast', value: 8 }, then: { kind: 'direction', text: 'She looks green and sways.' }, repeat: { kind: 'once' } },
        { id: 'reset', when: { kind: 'varCompare', varId: 'nausea', varLabel: 'Nausea', op: 'atLeast', value: 8 }, then: { kind: 'setVar', varId: 'nausea', value: 0 }, repeat: { kind: 'once' } },
    ];
    const chat = [reply()];
    const first = turn(chat, defs, rules, { deltas: { nausea: 4 } });
    assert.deepEqual(first.fired.map(f => f.id), ['sick', 'reset'], 'the direction and the reset fire together');
    assert.deepEqual(first.vars.map(v => [v.id, v.value]), [['nausea', 0]], 'the reset lands in the same snapshot');
    assert.match(R.directionText(first.fired), /She looks green and sways\./);
    assert.deepEqual(R.rulesOf(chat[2]).vars.map(v => v.value), [0], 'the snapshot persists on that reply');
    assert.equal(chat[2].swipe_info[0].extra[R.RULES].vars[0].value, 0, 'the swipe slot keeps its own copy');
    const second = turn(chat, defs, rules, { deltas: { nausea: 9 } });
    assert.deepEqual(second.fired.map(f => f.id), [], 'a once rule stays spent when the value climbs again');
    assert.deepEqual(second.vars.map(v => v.value), [9]);
    chat[4].swipe_id = 1; chat[4].swipes.push('y'); chat[4].swipe_info.push({ extra: structuredClone(chat[4].extra) });
    const end = R.endFor(chat, 'swipe');
    assert.equal(end, 4);
    const swiped = R.resolveTurnVars({ chat, vars: defs, rules, captureDeltas: {}, isNewTurn: false, end });
    assert.deepEqual(swiped.fired.map(f => f.id), [], 'a swipe rewrites the reply from the values stored before it and re-fires nothing');
    assert.deepEqual(swiped.vars.map(v => v.value), [0], 'the prior turn\'s tracker values come back');
    const cut = chat.slice(0, 1);
    const rewound = R.resolveTurnVars({ chat: cut, vars: defs, rules, captureDeltas: { nausea: 4 }, end: 1 });
    assert.deepEqual(rewound.fired.map(f => f.id), ['sick', 'reset'], 'a delete or branch rewind re-arms the once rules');
    assert.deepEqual(rewound.vars.map(v => v.value), [0]);
});

test('drift moves a tracker one step per fresh turn and never on a swipe', () => {
    const defs = [{ id: 'rest', label: 'Rest', value: 5, min: 0, max: 10, updateMode: 'drift', driftStep: -2 }];
    const chat = [reply()];
    const fresh = turn(chat, defs, []);
    assert.deepEqual(fresh.vars.map(v => v.value), [3], 'a fresh turn drifts');
    const swiped = turn(chat, defs, [], { fresh: false });
    assert.deepEqual(swiped.vars.map(v => v.value), [3], 'a swipe reuses the stored values without drifting again');
    const next = turn(chat, defs, []);
    assert.deepEqual(next.vars.map(v => v.value), [1]);
});

test('triggerNext arms a surprise on the firing reply and delivers it with the next reply only', () => {
    const defs = [{ id: 'tension', label: 'Tension', value: 0, min: 0, max: 10, updateMode: 'capture' }];
    const rules = [{ id: 'storm', when: { kind: 'replies', value: 2 }, then: { kind: 'triggerNext', text: 'A storm cuts the lights.' }, repeat: { kind: 'once' } }];
    const chat = [reply()];
    const one = turn(chat, defs, rules);
    assert.deepEqual(one.fired.map(f => f.id), []);
    assert.deepEqual(one.triggers, []);
    const two = turn(chat, defs, rules);
    assert.deepEqual(two.fired.map(f => f.id), ['storm'], 'the rule arms on reply 2');
    assert.deepEqual(two.triggers, [], 'the surprise itself waits for the next reply');
    const three = turn(chat, defs, rules);
    assert.deepEqual(three.triggers, [{ id: 'storm', text: 'A storm cuts the lights.', at: 2 }], 'the surprise lands with the reply after the arming one');
    const four = turn(chat, defs, rules);
    assert.deepEqual(four.triggers, [], 'it delivers once');
});

test('the turn flow stores the tracker snapshot with the reply it belongs to', () => {
    host.chatMetadata = { [KEY]: { customVars: [{ id: 'heat', label: 'Heat', value: 2, min: 0, max: 10, updateMode: 'capture' }] } };
    host.chat = [reply(), { is_user: true, mes: 'hi', name: 'Heather' }];
    R.beforeReply('normal');
    const message = reply();
    host.chat.push(message);
    R.afterReply(2, 'normal');
    assert.deepEqual(R.rulesOf(message).vars.map(v => [v.id, v.value]), [['heat', 2]]);
    host.chat = [];
    host.chatMetadata = {};
    R.refresh();
});
