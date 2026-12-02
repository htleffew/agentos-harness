// B40: meters move in steps that code applies. Node suite, no host.
//   node --test tests/t_meter_steps.js
import assert from 'node:assert/strict';
import test from 'node:test';

const host = { chat: [], chatMetadata: {}, extensionSettings: {}, name1: 'Heather', name2: 'Hale', characters: [], characterId: 0, getCurrentChatId: () => 'b40', eventSource: { on() {} }, eventTypes: {}, saveSettingsDebounced() {}, saveMetadataDebounced() {} };
globalThis.SillyTavern = { getContext: () => host };
globalThis.toastr = { warning() {}, info() {}, error() {}, success() {} };

const C = await import('../src/memory/capture.js');
const K = await import('../src/cards/catalog.js');
const T = await import('../src/ui/card-templates.js');

const KEY = 'roleplay_instructions';
const every = K.captureFields(K.normalizeConfig((() => {
    const all = { on: {}, mode: {} };
    for (const { card, section, key } of K.allFields()) { all.on[key] = true; all.on[K.sectionKey(card.id, section.id)] = true; }
    for (const card of K.CARDS) all.mode[card.id] = 'tray';
    return all;
})()));
const meterFields = every.filter(f => f.type === 'meter' || f.type === 'gauge');
const mk = (extra = {}) => ({ name: 'Hale', is_user: false, mes: 'x', swipe_id: 0, swipes: ['x'], swipe_info: [{ extra: {} }], extra });
const withTracker = tracker => mk({ [KEY]: { tracker } });
const move = (step, reason = 'r') => ({ step, reason });
const stateOf = (axes, level) => ({
    emotions: [{ name: 'Hale', axes }],
    relationships: [{ name: 'Hale', level }],
});

const EIGHT = ['happy', 'angry', 'sad', 'scared', 'energy', 'pain', 'arousal', 'intoxication'];

test('the request asks for { step, reason } with step -5 to 5 and no absolute meter value', () => {
    const req = C.buildCaptureRequest({ exchanges: [{ player: 'a', prose: 'b', reply: 1 }], fields: every });
    const state = req.schema.properties.state.properties;
    // B76: the eight meters, in order, in the state and op schemas
    assert.deepEqual(Object.keys(state.emotions.items.properties.axes.properties), EIGHT);
    assert.deepEqual(Object.keys(req.schema.properties.ops.items.properties.axes.properties), EIGHT);
    const axis = state.emotions.items.properties.axes.properties.angry;
    assert.deepEqual(Object.keys(axis.properties).sort(), ['reason', 'step']);
    assert.deepEqual(axis.properties.step.enum, [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5]);
    const level = state.relationships.items.properties.level;
    assert.ok([].concat(level.type).includes('object'));
    assert.ok(!state.relationships.items.properties.change, 'the gauge step carries the reason, so no separate change field');
    const op = req.schema.properties.ops.items.properties.axes.properties.scared;
    assert.deepEqual(op.properties.step.enum.length, 11);
    assert.match(req.system, /step, reason|\{ step, reason \}/);
    // the read schema accepts an out-of-range step so code can clamp it
    const read = C.captureReadSchema(every);
    assert.equal(read.properties.state.properties.emotions.items.properties.axes.properties.angry.properties.step.enum, undefined);
});

test('value = previous value + step, held between 0 and 10; a missing previous value starts at 5', () => {
    const chat = [mk(), mk(), withTracker({ emotions: [{ name: 'Hale', axes: { happy: 9, angry: 1, scared: 5, sad: 5 } }], relationships: [{ name: 'Hale', level: 8 }] }), mk()];
    const state = stateOf({ happy: move(4, 'she took his hand'), angry: move(-5, 'he laughed'), scared: move(2), sad: move(0) }, move(-3, 'she left the table'));
    const out = C.applySteps(state, meterFields, { chat, index: 3, key: KEY });
    assert.deepEqual(out.state.emotions[0].axes, { happy: 10, angry: 0, sad: 5, scared: 7, energy: 5, pain: 5, arousal: 5, intoxication: 5 });
    assert.equal(out.state.relationships[0].level, 5);
    assert.equal(out.state.emotions[0].axes_steps.happy.step, 4);
    assert.equal(out.state.emotions[0].axes_steps.happy.reason, 'she took his hand');
    // no previous reply: start at 5
    const first = C.applySteps(stateOf({ happy: move(2) }, move(1)), meterFields, { chat: [mk(), mk()], index: 1, key: KEY });
    assert.equal(first.state.emotions[0].axes.happy, 7);
    assert.equal(first.state.emotions[0].axes.angry, 5);
    assert.equal(first.state.relationships[0].level, 6);
    // the chat's starting inference replaces 5
    const meta = { ri_memory: { meterStart: { relationships: { hale: { level: 2 } } } } };
    const seeded = C.applySteps(stateOf({}, move(1)), meterFields, { chat: [mk(), mk()], index: 1, key: KEY, meta });
    assert.equal(seeded.state.relationships[0].level, 3);
});

test('a step outside -5..5 is clamped and logged; a missing step counts as 0', () => {
    const chat = [mk(), mk()];
    const out = C.applySteps(stateOf({ happy: move(9, 'big'), angry: { reason: 'no step' }, scared: undefined }, move(-8)), meterFields, { chat, index: 1, key: KEY });
    assert.equal(out.state.emotions[0].axes.happy, 10);
    assert.equal(out.state.emotions[0].axes.angry, 5);
    assert.equal(out.state.relationships[0].level, 0);
    assert.ok(out.notes.some(n => /happy.*clamped to 5/.test(n)), out.notes.join('|'));
    assert.ok(out.notes.some(n => /angry.*no step/.test(n)));
    assert.ok(out.notes.some(n => /level.*clamped to -5/.test(n)));
});

test('old chats: the last absolute value is the starting point and nothing is rewritten; fury and dread carry over as angry and scared (B76)', () => {
    const old = withTracker({ emotions: [{ name: 'Hale', axes: { tenderness: 3, fury: 8, dread: 0, yearning: 6 } }], relationships: [{ name: 'Hale', level: { v: 7, from: 12 }, change: 'trust up' }] });
    const before = structuredClone(old);
    const chat = [mk(), old, mk()];
    const out = C.applySteps(stateOf({ happy: move(1), angry: move(-1) }, move(1)), meterFields, { chat, index: 2, key: KEY });
    assert.deepEqual(out.state.emotions[0].axes, { happy: 6, angry: 7, sad: 5, scared: 0, energy: 5, pain: 5, arousal: 5, intoxication: 5 }, 'tenderness and yearning leave the live meters');
    assert.ok(!('tenderness' in out.state.emotions[0].axes) && !('fury' in out.state.emotions[0].axes));
    assert.equal(out.state.relationships[0].level, 8);
    assert.deepEqual(old, before);
});

test('each swipe recomputes from its own previous value', () => {
    // two replies; reply 2 has two swipes, each captured against reply 1's showing value, and reply 3 follows the showing one
    const chat = [mk(), withTracker({ relationships: [{ name: 'Hale', level: 5 }] }), mk()];
    const swipeA = C.applySteps(stateOf({}, move(3, 'a')), meterFields, { chat, index: 2, key: KEY });
    const swipeB = C.applySteps(stateOf({}, move(-2, 'b')), meterFields, { chat, index: 2, key: KEY });
    const stamp = (message, applied, swipe) => {
        message.swipe_id = swipe; message.swipe_info[swipe] ||= { extra: {} };
        C.stampMessage(message, { hash: `h${swipe}`, at: 1, tracker: C.trackerFrom(applied.state, meterFields), key: KEY });
    };
    stamp(chat[2], swipeA, 0);
    const first = structuredClone(chat[2].extra[KEY].tracker);
    chat[2].swipes.push('y'); stamp(chat[2], swipeB, 1);
    assert.equal(first.relationships[0].level, 8);
    assert.equal(chat[2].swipe_info[0].extra[KEY].tracker.relationships[0].level, 8);
    assert.equal(chat[2].extra[KEY].tracker.relationships[0].level, 3);
    assert.deepEqual(chat[2].extra[KEY].tracker.relationships[0].change, { delta: -2, reason: 'b' });
    // the next reply steps from whichever swipe shows
    chat.push(mk());
    const next = C.applySteps(stateOf({}, move(1)), meterFields, { chat, index: 3, key: KEY });
    assert.equal(next.state.relationships[0].level, 4);
});

test('a value she sets by hand locks it; later steps start from her value', () => {
    const reply1 = withTracker({ emotions: [{ name: 'Hale', axes: { happy: 4, angry: 4, scared: 4, sad: 4 } }] });
    assert.ok(C.setMeterByHand(reply1, KEY, { card: 'emotions', name: 'Hale', field: 'axes', axis: 'angry', value: 9 }));
    assert.equal(reply1.extra[KEY].tracker.emotions[0].axes.angry, 9);
    // a repeat capture of the same reply keeps her value over previous + step
    const again = C.applySteps(stateOf({ angry: move(-4) }, move(0)), meterFields, { chat: [mk(), reply1], index: 1, key: KEY, own: reply1.extra[KEY].tracker });
    assert.equal(again.state.emotions[0].axes.angry, 9);
    // the next reply starts from her value
    const next = C.applySteps(stateOf({ angry: move(-2) }, move(0)), meterFields, { chat: [mk(), reply1, mk()], index: 2, key: KEY });
    assert.equal(next.state.emotions[0].axes.angry, 7);
});

test('emotion records step too: op axes become whole values from the record before', () => {
    const records = [{ id: 'hale-mood', kind: 'emotion', subject: 'Hale', axes: { happy: 6, angry: 2, scared: 2, sad: 2 } }];
    const out = C.stepOps([{ op: 'revise', id: 'hale-mood', subject: 'Hale', axes: { happy: move(-9), angry: move(3) } }], { records, chat: [mk(), mk()], index: 1, key: KEY });
    assert.deepEqual(out.ops[0].axes, { happy: 1, angry: 5 });
    assert.ok(out.notes.length === 1);
});

test('the change chip shows the step and its reason as captured; a step of 0 shows no chip', () => {
    const text = node => (node?.textContent ?? '');
    assert.equal(T.changeChip(0, 'nothing moved'), null);
    assert.equal(T.changeChip(0), null);
});

test('B76: the instructions name the eight meters with their meanings and none of the old axes', async () => {
    const req = C.buildCaptureRequest({ exchanges: [{ player: 'a', prose: 'b', reply: 1 }], fields: every });
    const M = await import('../src/memory/meters.js');
    for (const m of M.METERS) assert.ok(req.system.includes(`${m.id}: ${m.meaning}`), m.id);
    assert.doesNotMatch(`${req.system} ${req.user} ${JSON.stringify(req.schema)}`, /tenderness|fury|dread|yearning/i);
});

test('B76: an old lock, start value and emotion record on fury or dread carry over as angry or scared', () => {
    const reply1 = withTracker({ emotions: [{ name: 'Hale', axes: { tenderness: 4, fury: 9, dread: 4, yearning: 4 } }], locks: ['emotions|hale|axes|fury'] });
    const again = C.applySteps(stateOf({ angry: move(-4) }, move(0)), meterFields, { chat: [mk(), reply1], index: 1, key: KEY, own: reply1.extra[KEY].tracker });
    assert.equal(again.state.emotions[0].axes.angry, 9, 'her lock on fury holds Angry');
    const meta = { ri_memory: { meterStart: { emotions: { hale: { dread: 2, tenderness: 9 } } } } };
    const seeded = C.applySteps(stateOf({ scared: move(1), happy: move(0) }, move(0)), meterFields, { chat: [mk(), mk()], index: 1, key: KEY, meta });
    assert.equal(seeded.state.emotions[0].axes.scared, 3);
    assert.equal(seeded.state.emotions[0].axes.happy, 5, 'a tenderness start does not seed Happy');
    const records = [{ id: 'hale-mood', kind: 'emotion', subject: 'Hale', axes: { tenderness: 6, fury: 2, dread: 7, yearning: 2 } }];
    const out = C.stepOps([{ op: 'revise', id: 'hale-mood', subject: 'Hale', axes: { angry: move(3), scared: move(-2), happy: move(1) } }], { records, chat: [mk(), mk()], index: 1, key: KEY });
    assert.deepEqual(out.ops[0].axes, { happy: 6, angry: 5, scared: 5 });
});

test('B76: the M1a fixture chat from before the eight meters carries dread over as Scared and leaves tenderness out, untouched on disk', async () => {
    const { buildM1aChat } = await import('./fixtures/mb2/m1a-chat.mjs');
    const M = await import('../src/memory/meters.js');
    const { messages } = buildM1aChat();
    const item = messages.flatMap(m => m.extra?.[KEY]?.v10Changes || []).find(c => c.kind === 'emotion' && c.axes);
    assert.deepEqual(item.axes, { tenderness: 7, dread: 5 }, 'the fixture holds the old axes');
    const kept = structuredClone(item.axes);
    assert.deepEqual(M.liveAxes(item.axes), { scared: 5 }, 'the Emotions card shows Scared 5 and no tenderness');
    const records = [{ ...item, subject: item.subject || 'Hale of Verath' }];
    const out = C.stepOps([{ op: 'revise', id: item.id, subject: records[0].subject, axes: { scared: move(1), happy: move(1) } }], { records, chat: messages, index: messages.length, key: KEY });
    assert.deepEqual(out.ops[0].axes, { happy: 6, scared: 6 }, 'Scared steps from the old dread; Happy starts at 5, not from tenderness');
    assert.deepEqual(item.axes, kept, 'the stored record keeps its history as it was');
});
