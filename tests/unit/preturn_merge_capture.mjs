// W3-2A: the merged pre-turn call (Stage 1 Contingency Judge + Stage 2 Dice Judge) and the Capture piggyback.
// Node suite, no host.
//   node --test tests/unit/preturn_merge_capture.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

const KEY = 'roleplay_instructions';

const listeners = new Map();
const prompts = new Map();
const promptArgs = [];
const host = {
    extensionSettings: { [KEY]: {} },
    saveSettingsDebounced() {}, saveMetadataDebounced() {}, saveMetadata() {}, saveChat: async () => {},
    getCurrentChatId: () => 'w3-2a', chat: [], chatMetadata: {}, name1: 'Mira', name2: 'Captain Hale', characterId: 0,
    characters: [{ avatar: 'hale.png', description: 'A scarred harbor captain.', personality: '', scenario: '', first_mes: '', mes_example: '' }],
    powerUserSettings: { persona_description: 'Mira is a quick-witted smuggler.' },
    mainApi: 'openai', chatCompletionSettings: { chat_completion_source: 'openrouter', custom_include_body: '' },
    getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
    getPresetManager: () => ({ getCompletionPresetByName: () => undefined }),
    ConnectionManagerRequestService: { getSupportedProfiles: () => [] },
    substituteParams: text => String(text).replaceAll('{{user}}', host.name1).replaceAll('{{char}}', host.name2),
    setExtensionPrompt: (key, value, ...rest) => { prompts.set(key, value); promptArgs.push([key, value, ...rest]); },
    eventTypes: Object.fromEntries(['GENERATION_AFTER_COMMANDS', 'MESSAGE_RECEIVED', 'GENERATION_ENDED', 'GENERATION_STOPPED', 'CHAT_CHANGED', 'CHAT_CREATED'].map(n => [n, n])),
    eventSource: { on: (type, fn) => { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); } },
    getWorldInfoNames: () => [], loadWorldInfo: async () => null, saveWorldInfo: async () => {},
};
globalThis.SillyTavern = { getContext: () => host };
globalThis.toastr = { warning() {}, info() {}, error() {}, success() {} };
globalThis.document ??= { createElement: () => ({ getContext: () => ({}) }), documentElement: {}, body: {} };
globalThis.MutationObserver ??= class { observe() {} };

const emit = async (name, ...args) => { for (const fn of listeners.get(name) || []) await fn(...args); };

// The living world pools, set directly so no bank file is fetched in the test.
const lw = await import('../../src/living-world.js');
lw.setLivingWorldPools({
    mind: { items: [{ id: 'm1', text: 'Her attention drifts to the sound of the harbor.', tags: ['off-agenda'] }] },
    conduct: { items: [{ id: 'c1', text: 'He answers a question with a question.', tags: ['guarded'] }] },
    world: { items: [{ id: 'w1', text: 'A kettle goes on in the back room.', tags: [] }] },
});

const dice = await import('../../src/dice.js');
const judgeMod = await import('../../src/dice-judge.js');
const decide = await import('../../src/memory/decide.js');
const store = await import('../../src/store.js');
const R = await import('../../src/story-rules.js');
const G = await import('../../src/goals.js');
const capture = await import('../../src/memory/capture.js');
await judgeMod.startDice();
dice.setDiceFeatureReader(null);

// The judgment routes, recorded: the tests count every call these make.
let desktopCalls = [];
let jevCalls = [];
let desktopAnswer = () => ({ value: {}, model: 'fake' });
judgeMod.setJudgeDeps({
    clock: () => Date.now(),
    lane: fn => fn(),
    desktop: async request => { desktopCalls.push(request); return desktopAnswer(); },
    phoneReady: async () => false,
    jev: async request => { jevCalls.push(request); return { skipped: 'off in this test' }; },
});

const CLIMB = { actor: 'user', attempt: 'climb the rigging', stat: 'Agility', difficulty: 'Hard', stance: 'neutral' };
const CANDIDATES = [
    { actor: 'Hale', experience: 'the rigging groans under her weight', attempt: 'calls up a warning about the loose line', speech: 'Mind the third rung.', weight: 3 },
    { actor: 'Hale', experience: 'a gull startles off the mast', attempt: 'watches her climb without looking up from his ledger', speech: '', weight: 8 },
];
const setChat = () => {
    host.chat = [
        { is_user: false, name: 'Hale', mes: 'The harbor wakes around the ship.', swipe_id: 0, swipes: ['The harbor wakes around the ship.'], swipe_info: [{ extra: {} }] },
        { is_user: true, name: 'Mira', mes: "I climb the rigging to reach the crow's nest." },
    ];
};

test('the living world block goes out in the volatile section', () => {
    promptArgs.length = 0;
    judgeMod.publishSparks('inspiration');
    assert.deepEqual(promptArgs.at(-1), ['RI_LIVING_WORLD', 'inspiration', 1, 1, false, 0]);
});

test('Light Mode rolls the sparks and the state cue in JS with zero decide-route calls', async () => {
    const st = store.settings();
    st.enabled = true;
    st.dice = { on: false };
    setChat();
    desktopCalls = []; jevCalls = [];
    prompts.clear();
    await emit('GENERATION_AFTER_COMMANDS', 'normal', {}, false);
    assert.equal(desktopCalls.length + jevCalls.length, 0, 'Light Mode makes no model calls');
    const sparks = prompts.get('RI_LIVING_WORLD') || '';
    assert.match(sparks, /Living world inspiration/, 'the spark block goes out under its own prompt');
    assert.match(sparks, /harbor|kettle|question/, 'a rolled spark from the pools reaches the block');
    assert.match(sparks, /never write for the player/, 'the block keeps the agency boundary in the open');
    assert.equal(prompts.get('RI_DICE') || '', '', 'no verdict while dice are off');
});

test('the pre-turn state carries emotions, holding back and subgoals', async () => {
    const st = store.settings();
    st.dice = { on: false };
    host.chatMetadata.livingWorld = 'full-manual';
    setChat();
    host.chat[0].extra = { [KEY]: { tracker: {
        emotions: [{ name: 'Hale', axes: { angry: 7, scared: 2, energy: 4 } }],
        holding_back: { dam: ['Hale to Mira | steady voice | the fear under it | high'] },
    } } };
    const cs = store.chatState();
    cs.goals = { subgoals: [{ id: 's1', text: 'win the key from the ferryman', on: true, status: 'active' }] };
    desktopCalls = [];
    prompts.clear();
    desktopAnswer = () => ({ value: { candidates: CANDIDATES }, model: 'fake' });
    await emit('GENERATION_AFTER_COMMANDS', 'normal', {}, false);
    const sent = String(desktopCalls[0]?.user || '');
    assert.match(sent, /Character state: (?:Hale, )?anger 7\/10, fear 2\/10, exhausted 6\/10/, 'the meters travel');
    assert.match(sent, /Holding back: Hale to Mira/, 'the holding-back line travels');
    assert.match(sent, /Active subgoals: win the key from the ferryman/, 'the subgoal travels');
    delete host.chatMetadata.livingWorld;
    delete host.chat[0].extra;
});

test('livingWorldMode off publishes nothing and calls nothing', async () => {
    const st = store.settings();
    st.dice = { on: false };
    host.chatMetadata.livingWorld = 'off';
    desktopCalls = []; jevCalls = [];
    prompts.clear();
    await emit('GENERATION_AFTER_COMMANDS', 'normal', {}, false);
    assert.equal(desktopCalls.length + jevCalls.length, 0);
    assert.equal(prompts.get('RI_LIVING_WORLD') || '', '', 'an off chat carries no living world prompt');
    delete host.chatMetadata.livingWorld;
});

test('the merged pre-turn call is one model call and answers with attempts and one conduct licence', async () => {
    const st = store.settings();
    st.dice = { on: true };
    setChat();
    desktopCalls = []; jevCalls = [];
    prompts.clear();
    desktopAnswer = () => ({ value: { attempts: [CLIMB], candidates: CANDIDATES }, model: 'fake' });
    await emit('GENERATION_AFTER_COMMANDS', 'normal', {}, false);
    assert.equal(desktopCalls.length, 1, 'Contingency Judge and Dice Judge ride one call');
    assert.equal(jevCalls.length, 0);
    assert.equal(desktopCalls[0].schema?.name, 'dice_contingency');
    assert.match(String(desktopCalls[0].system), /Contingency Judge/, 'the merged system prompt carries the Stage 1 role');
    assert.match(String(desktopCalls[0].user), /Candidate behaviours|candidate behaviours/, 'the JS-drawn sparks ride the merged call');
    const verdict = prompts.get('RI_DICE') || '';
    assert.match(verdict, /climb the rigging/i, 'the dice attempts survive the merged call');
    const licence = prompts.get('RI_LIVING_WORLD') || '';
    assert.match(licence, /Conduct licence for Hale/, 'the weighted draw names the winning candidate');
    assert.match(licence, /This happens in the reply/, 'the winning choice is binding');
    assert.match(licence, /Never write for the player/);
    assert.ok(!/Living world inspiration/.test(licence), 'a licence wins over the light sparks');
    assert.ok(licence.length / 4 <= 120, `the licence stays small (${Math.ceil(licence.length / 4)} tokens)`);
    assert.equal(judgeMod.pendingTurn()?.receipt?.livingWorld, 'full-merged', 'the receipt names the living world mode');
});

test('the conduct licence draw runs in code and honours the weights', () => {
    const { drawConductLicence } = judgeMod;
    const list = [
        { actor: 'Hale', experience: 'a', attempt: 'a small move', speech: '', weight: 1 },
        { actor: 'Hale', experience: 'b', attempt: 'a bold move', speech: '', weight: 9 },
    ];
    assert.match(drawConductLicence(list, { rng: () => 0.99 }), /a bold move/);
    assert.match(drawConductLicence(list, { rng: () => 0.001 }), /a small move/);
    assert.equal(drawConductLicence([], { rng: () => 0.5 }), '');
    assert.equal(drawConductLicence(null), '');
    assert.equal(drawConductLicence([{ actor: 'user', experience: 'x', attempt: 'y', speech: '', weight: 5 }]), '', 'a candidate for the player is never a licence');
    assert.equal(drawConductLicence([{ actor: 'Hale', experience: '', attempt: '', speech: '', weight: 5 }]), '');
});

test('turning Dice off mid-chat stops the merged calls at once', async () => {
    const st = store.settings();
    st.dice = { on: false };
    desktopCalls = []; jevCalls = [];
    prompts.clear();
    await emit('GENERATION_AFTER_COMMANDS', 'normal', {}, false);
    assert.equal(desktopCalls.length, 0, 'no merged call while dice are off');
    assert.match(prompts.get('RI_LIVING_WORLD') || '', /Living world inspiration/, 'the chat falls back to the light sparks');
});

test('malformed contingency candidates degrade to the light sparks while the dice attempts stay', async () => {
    const st = store.settings();
    st.dice = { on: true };
    desktopCalls = [];
    prompts.clear();
    desktopAnswer = () => ({ value: { attempts: [CLIMB], candidates: { oops: true } }, model: 'fake' });
    await emit('GENERATION_AFTER_COMMANDS', 'normal', {}, false);
    assert.equal(desktopCalls.length, 1);
    assert.match(prompts.get('RI_DICE') || '', /climb the rigging/i, 'the valid dice attempts keep their roll');
    const shown = prompts.get('RI_LIVING_WORLD') || '';
    assert.match(shown, /Living world inspiration/, 'the fallback is the light spark roll');
    assert.ok(!/Conduct licence/.test(shown), 'no licence without valid candidates');
});

test('full-manual runs one small standalone contingency call and falls back cleanly', async () => {
    const st = store.settings();
    st.dice = { on: false };
    host.chatMetadata.livingWorld = 'full-manual';
    desktopCalls = [];
    prompts.clear();
    desktopAnswer = () => ({ value: { candidates: CANDIDATES }, model: 'fake' });
    await emit('GENERATION_AFTER_COMMANDS', 'normal', {}, false);
    assert.equal(desktopCalls.length, 1, 'one standalone contingency call');
    assert.equal(desktopCalls[0].schema?.name, 'contingency_candidates');
    assert.ok(desktopCalls[0].tokens <= 400, 'the standalone call keeps its small token budget');
    assert.match(prompts.get('RI_LIVING_WORLD') || '', /Conduct licence for Hale/);
    desktopCalls = [];
    desktopAnswer = () => ({ value: { candidates: null }, model: 'fake' });
    await emit('GENERATION_AFTER_COMMANDS', 'normal', {}, false);
    assert.equal(desktopCalls.length, 1);
    assert.match(prompts.get('RI_LIVING_WORLD') || '', /Living world inspiration/, 'an unusable answer degrades to the sparks');
    delete host.chatMetadata.livingWorld;
});

test('the merged definition keeps the dice schema intact and reads candidates through decide.js', () => {
    const diceSchema = decide.DICE ? null : null;
    const merged = judgeMod.DICE_CONTINGENCY;
    assert.deepEqual(Object.keys(merged.schema.value.properties), ['attempts', 'candidates']);
    const read = merged.normalize({ attempts: [CLIMB, { actor: 'x', stat: 'Nonsense', difficulty: 'Hard', stance: 'neutral', attempt: 'y' }], candidates: [CANDIDATES[0], { actor: 'Hale', experience: 'e', attempt: 'a', speech: '', weight: 99 }] });
    assert.equal(read.attempts.length, 1, 'an out-of-range attempt drops, the rest stays');
    assert.equal(read.candidates.length, 2, 'an incomplete candidate drops');
    assert.equal(read.candidates[1].weight, 10, 'weights clamp into 1 to 10');
    assert.equal(merged.normalize({ candidates: CANDIDATES }), null, 'an answer without attempts is no answer');
    const standalone = decide.CONTINGENCY.normalize({ candidates: CANDIDATES });
    assert.equal(standalone.candidates.length, 2);
    assert.equal(decide.CONTINGENCY.normalize({ candidates: [] }), null);
});

test('zero capture trackers and zero active subgoals keep the Capture schema and prompt at the baseline', () => {
    const base = capture.captureSchema(capture.SCENE_FIELDS, {});
    assert.equal(base.properties.varDeltas, undefined);
    assert.equal(base.properties.completedGoals, undefined);
    const withEmpty = capture.captureSchema(capture.SCENE_FIELDS, { batch: false, suspects: false, looks: false, trackers: [], goals: [] });
    assert.deepEqual(JSON.parse(JSON.stringify(withEmpty)), JSON.parse(JSON.stringify(base)), 'empty piggyback options change nothing');
    const request = capture.buildCaptureRequest({
        exchanges: [{ prose: 'Hale nods.', player: 'I climb down.', reply: 1 }],
        fields: capture.SCENE_FIELDS,
    });
    assert.ok(!String(request.system).includes('varDeltas'));
    assert.ok(!String(request.system).includes('completedGoals'));
    assert.ok(!request.user.includes('Story trackers'));
    assert.ok(!request.user.includes('Open goal steps'));
});

test('one capture-mode tracker adds varDeltas and one active subgoal adds completedGoals', () => {
    const trackers = [{ id: 'nausea', label: 'Nausea', min: 0, max: 10 }];
    const goalSteps = [{ id: 's1', text: 'Steal the manifest' }];
    const schema = capture.captureSchema([], { trackers, goals: goalSteps });
    const deltas = schema.properties.varDeltas;
    assert.ok(deltas, 'the schema grows varDeltas');
    assert.deepEqual(deltas.properties.nausea.enum, [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, null], 'capture steps stay in the -5 to 5 band, null for no movement');
    const completed = schema.properties.completedGoals;
    assert.deepEqual(completed.items.required, ['id', 'quote'], 'a completion names its step; the strict form carries the quote as nullable');
    const request = capture.buildCaptureRequest({
        exchanges: [{ prose: 'Hale nods.', player: 'I climb down.', reply: 1 }],
        fields: [],
        trackers,
        goals: goalSteps,
    });
    assert.match(request.system, /varDeltas: for each story tracker/);
    assert.match(request.system, /completedGoals: one entry per open goal step/);
    assert.match(request.user, /Story trackers/);
    assert.match(request.user, /nausea \| Nausea \| 0 to 10/);
    assert.match(request.user, /Open goal steps/);
    assert.match(request.user, /s1 \| Steal the manifest/);
    assert.ok(request.schema.properties.varDeltas && request.schema.properties.completedGoals);
    assert.ok(request.read.properties.varDeltas, 'the loose read schema carries the piggyback fields too');
});

test('readVarDeltas and readCompletedGoals keep only what the request listed and can defend', () => {
    const trackers = [{ id: 'nausea', label: 'Nausea', min: 0, max: 10 }, { id: 'rest', label: 'Rest', min: 0, max: 10 }];
    assert.deepEqual(capture.readVarDeltas({ nausea: 3 }, trackers), { nausea: 3 });
    assert.deepEqual(capture.readVarDeltas({ nausea: 9, rest: 'x', unknown: 4 }, trackers), { nausea: 5 }, 'steps clamp to -5..5 and junk drops');
    assert.deepEqual(capture.readVarDeltas({ nausea: null }, trackers), { nausea: 0 }, 'an explicit null counts as no movement');
    assert.deepEqual(capture.readVarDeltas(null, trackers), {});
    assert.deepEqual(capture.readVarDeltas({ nausea: 3 }, []), {});
    const prose = 'Hale does not see you pocket the manifest. "Ready to sail?"\nI lift the manifest from the desk.';
    const steps = [{ id: 's1', text: 'Steal the manifest' }, { id: 's2', text: 'Reach the docks' }];
    assert.deepEqual(capture.readCompletedGoals([{ id: 's1', quote: 'pocket the manifest' }, { id: 'nope', quote: 'anything' }, { id: 's2', quote: 'words that appear nowhere' }], steps, prose),
        [{ id: 's1', quote: 'pocket the manifest' }], 'a completion needs a listed id and a quote from the exchange');
    assert.deepEqual(capture.readCompletedGoals([{ id: 's1' }], steps, prose), [], 'a completion without a quote drops');
    assert.deepEqual(capture.readCompletedGoals('junk', steps, prose), []);
});

test('captureGoalSteps lists the active tiered subgoals only', () => {
    assert.deepEqual(capture.captureGoalSteps(null), []);
    assert.deepEqual(capture.captureGoalSteps({ on: true, goal: 'Escape', subgoals: [] }), []);
    const g = { on: true, goal: 'Escape the city', subgoals: [
        { id: 's1', text: 'Steal the manifest', status: 'active' },
        { id: 's2', text: 'Reach the docks', status: 'pending' },
        { id: 's3', text: 'Done already', status: 'done' },
    ] };
    assert.deepEqual(capture.captureGoalSteps(g), [{ id: 's1', text: 'Steal the manifest' }]);
});

test('the piggyback commit moves the tracker through resolveTurnVars and advances the subgoals, keeping the pre-turn firings', async () => {
    host.chatMetadata = { [KEY]: {
        customVars: [{ id: 'nausea', label: 'Nausea', value: 2, min: 0, max: 10, updateMode: 'capture' }],
        goals: { on: true, goal: 'Escape the city', subgoals: [
            { id: 's1', text: 'Steal the manifest', status: 'active', priority: 0, turnsWaiting: 1, maxWait: 8 },
            { id: 's2', text: 'Reach the docks', status: 'pending', priority: 1, turnsWaiting: 0, maxWait: 8 },
        ] },
    } };
    host.chat = [
        { is_user: true, name: 'Mira', mes: 'I lift the manifest from the desk.' },
        { is_user: false, name: 'Hale', mes: 'Hale does not see you pocket the manifest. "Ready to sail?"', swipe_id: 0, swipes: ['Hale does not see you pocket the manifest. "Ready to sail?"'], swipe_info: [{ extra: {} }] },
    ];
    // The pre-turn decision stored its firings before the reply landed (story-rules.js afterReply).
    R.storeRules(host.chat[1], { fired: [{ id: 'r1', when: 'when x', why: '', then: { kind: 'direction', text: 'watch the deck' }, repeat: 'once in this chat', at: 1 }], states: { r1: true }, vars: [] });
    const runCalls = [];
    const committed = [];
    const fakeStore = { marks() {}, commit: async (job, inputs, hooks) => { committed.push(job); hooks.onMessage(host.chat[job.index]); return { committed: true }; } };
    const answer = {
        decisions: { durable_change: false, scene_ended: false, out_of_character: false },
        time: { elapsed: 5 },
        ops: [],
        varDeltas: { nausea: 3 },
        completedGoals: [{ id: 's1', quote: 'pocket the manifest' }],
    };
    const out = await capture.runCapture([1], {
        runChainFn: async options => { runCalls.push(options); return { ok: true, value: answer, route: 'test', model: 'test-model', usage: {} }; },
        context: host,
        store: fakeStore,
        settingsValue: { enabled: true, memory: { capture: 'reply' }, trayCards: {} },
        modules: {},
        now: () => 1700000000000,
    });
    assert.equal(out.ok, true);
    assert.equal(runCalls.length, 1);
    assert.ok(runCalls[0].schema.value.properties.varDeltas, 'the run asked for varDeltas');
    assert.ok(runCalls[0].schema.value.properties.completedGoals, 'the run asked for completedGoals');
    assert.match(runCalls[0].user, /Story trackers/);
    assert.match(runCalls[0].user, /Open goal steps/);
    const stored = R.rulesOf(host.chat[1]);
    assert.ok(stored, 'the piggyback snapshot is on the showing swipe');
    assert.deepEqual(stored.fired.map(f => f.id), ['r1'], 'the pre-turn decided firings survive the piggyback');
    const nausea = stored.vars.find(v => v.id === 'nausea');
    assert.equal(nausea?.value, 5, '2 plus the captured 3, read through resolveTurnVars');
    const g = host.chatMetadata[KEY].goals;
    assert.equal(g.subgoals[0].status, 'done');
    assert.equal(g.subgoals[1].status, 'active', 'the next sequential subgoal unlocked');
});

test('a capture with no trackers and no active subgoals sends the baseline schema untouched', async () => {
    host.chatMetadata = {};
    host.chat = [
        { is_user: true, name: 'Mira', mes: 'I lift the manifest from the desk.' },
        { is_user: false, name: 'Hale', mes: 'Hale checks the tide tables.', swipe_id: 0, swipes: ['Hale checks the tide tables.'], swipe_info: [{ extra: {} }] },
    ];
    const runCalls = [];
    const fakeStore = { marks() {}, commit: async (job, inputs, hooks) => { hooks.onMessage(host.chat[job.index]); return { committed: true }; } };
    const answer = { decisions: { durable_change: false, scene_ended: false, out_of_character: false }, time: { elapsed: 5 }, ops: [] };
    await capture.runCapture([1], {
        runChainFn: async options => { runCalls.push(options); return { ok: true, value: answer, route: 'test', model: 'test-model', usage: {} }; },
        context: host,
        store: fakeStore,
        settingsValue: { enabled: true, memory: { capture: 'reply' }, trayCards: {} },
        modules: {},
        now: () => 1700000000000,
    });
    assert.equal(runCalls.length, 1);
    const fields = capture.enabledFields({ enabled: true, memory: { capture: 'reply' }, trayCards: {} }, {});
    const asked = [...fields, ...capture.SCENE_FIELDS.filter(core => !fields.some(f => f.card === core.card && f.field === core.field))];
    const baseline = capture.captureSchema(asked, {});
    assert.deepEqual(JSON.parse(JSON.stringify(runCalls[0].schema.value)), JSON.parse(JSON.stringify(baseline)), 'the schema matches the baseline exactly');
    assert.ok(!runCalls[0].user.includes('Story trackers'));
    assert.ok(!runCalls[0].user.includes('Open goal steps'));
});
