import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';

const refusalCases = [
    ['OpenAI', "Unsupported value: 'none' is not supported with the 'reasoning_effort' parameter.", true],
    ['OpenAI', "Unsupported parameter: 'reasoning_effort' is not supported with this model.", true],
    ['OpenAI', "Invalid value for 'reasoning_effort': 'minimal'.", true],
    ['OpenRouter', 'No endpoints found that support the requested parameters. Reasoning effort is required.', true],
    ['OpenRouter', 'This endpoint does not support disabling reasoning.', true],
    ['OpenRouter', 'This model requires enabled reasoning.', true],
    ['Anthropic proxy', "thinking.type: Input should be 'enabled' or 'adaptive'", true],
    ['Anthropic proxy', 'Thinking cannot be disabled for this model.', true],
    ['Gemini', 'Thinking level LOW is not supported for this model.', true],
    ['Gemini', 'Thinking budget must be greater than zero.', true],
    ['Gemini', 'Unknown name "thinkingConfig" at generation_config.', true],
    ['DeepSeek', "Invalid reasoning_effort: expected 'high' or 'max'.", true],
    ['DeepSeek', 'reasoning_effort must be high or max.', true],
    ['Local server', "Unsupported reasoning_effort 'none'.", true],
    ['Local server', 'This model only supports thinking mode.', true],
    ['Local server', 'effort none is invalid.', true],
    ['Schema', "400 Invalid 'response_format' for this reasoning model.", false],
    ['Schema', 'Invalid JSON payload received. Unknown name "additionalProperties" at response_schema.', false],
    ['Tool choice', 'tool_choice is not supported for reasoning models.', false],
    ['Rate limit', '429 Rate limit reached for reasoning models. Retry in 30 seconds.', false],
    ['Quota', '429 Reasoning effort is required for this plan.', false],
    ['Context length', 'The maximum context length for reasoning models is 128000 tokens. The input was too long.', false],
    ['Authentication', '401 Invalid API key. Reasoning models require authentication.', false],
    ['Missing model', '404 Model reasoning-preview was not found or you do not have access to it.', false],
    ['Content filter', 'The model withheld its reasoning due to the content filter.', false],
    ['Transport', '400 Bad Request', false],
    ['Empty answer', 'The model spent its budget reasoning and no answer came back.', false],
    ['Token limit', 'max_tokens must be greater than the thinking budget.', false],
    ['Unknown model', 'Invalid model: reasoning-preview.', false],
];

const KEY = 'roleplay_instructions';
const sent = [];
const host = {
    extensionSettings: { [KEY]: {}, connectionManager: { profiles: [
        { id: 'nano', api: 'nanogpt', model: 'relay/model', name: 'Relay' },
        { id: 'custom', api: 'custom', model: 'custom-model', name: 'Custom', preset: 'Extra' },
        { id: 'paid', api: 'openrouter', model: 'paid-model', name: 'Paid' },
    ] } },
    getPresetManager: () => ({ getCompletionPresetByName: () => ({ custom_include_body: 'temperature: 0.2\nreasoning_effort: high' }) }),
    mainApi: 'openai',
    chatCompletionSettings: { chat_completion_source: 'openrouter' },
    getChatCompletionModel: () => 'main-model',
    eventTypes: { CHAT_COMPLETION_SETTINGS_READY: 'ready' },
    eventSource: new EventEmitter(),
    saveSettingsDebounced() {},
    getCurrentChatId: () => 'chat',
};
globalThis.SillyTavern = { getContext: () => host };

const S = await import('../src/st.js');
const R = await import('../src/routing.js');
const RL = await import('../src/route-log.js');
const BJ = await import('../src/ui/background-jobs.js');
const view = await import('../src/ui/connections-spend.js');
const stats = await import('../src/request-stats.js');
const logs = await import('../src/log.js');
const spend = await import('../src/spend.js');
RL.startRouteLog();

const success = { choices: [{ finish_reason: 'stop', message: { content: 'OK' } }], usage: { prompt_tokens: 10, completion_tokens: 1, cost: 0.0001 } };
const refused = () => new Error('API request failed', { cause: new Error('400 reasoning_effort is not supported for this model.') });
const nanoMap = { min: 'none', low: 'minimal', medium: 'low', high: 'medium', max: 'high' };
const step = id => ({ route: 'override', profileId: id });
const floor = id => S.effortFloorFor(S.effortKey({ profileId: id }));
const captured = () => sent.map(row => row.effort);

function reset(answer = () => success) {
    host.extensionSettings[KEY] = {};
    sent.length = 0;
    R.resetRouteHealth();
    host.ConnectionManagerRequestService = {
        async sendRequest(id, messages, tokens, _options, override) {
            const customBody = id === 'custom' ? override.custom_include_body : '';
            const effort = id === 'nano' ? nanoMap[override.reasoning_effort]
                : id === 'custom' ? /^reasoning_effort: (.+)$/m.exec(customBody)?.[1] : override.reasoning_effort;
            const row = { id, messages, tokens, effort, override, customBody };
            sent.push(row);
            return answer(row);
        },
    };
}

test('provider wording identifies a refusal of the reasoning setting', () => {
    for (const [source, message, matches] of refusalCases) {
        assert.equal(S.effortRejected(message), matches, `${source}: ${message}`);
    }
});

test('reasoning off refused once costs two requests first and one afterward', async () => {
    reset(({ effort }) => { if (effort === 'none') throw refused(); return success; });
    const first = await R.runChain([step('nano')], { job: 'capture', user: 'File the reply.' });
    assert.equal(first.ok, true);
    assert.deepEqual(captured(), ['none', 'minimal']);
    assert.equal(floor('nano'), 'minimal');
    sent.length = 0;
    const later = await R.runChain([step('nano')], { job: 'capture', user: 'File a later reply.' });
    assert.equal(later.ok, true);
    assert.deepEqual(captured(), ['minimal']);
});

test('a low floor is saved per connection and model, with route lines and the effort that answered', async () => {
    reset(({ effort }) => { if (['none', 'minimal'].includes(effort)) throw refused(); return success; });
    const options = { job: 'capture', system: 'File the reply.', user: 'The gate opens.' };
    const run = await R.runChain([step('paid')], options);
    assert.equal(run.ok, true);
    assert.deepEqual(captured(), ['none', 'minimal', 'low']);
    assert.ok(sent.every(row => JSON.stringify(row.messages) === JSON.stringify(sent[0].messages)));
    assert.equal(floor('paid'), 'low');
    assert.equal(floor('nano'), '');
    assert.equal(S.effortFloorFor(S.effortKey({ profileId: 'paid', model: 'other-model' })), '');
    assert.deepEqual(RL.routeAttempts({ limit: 3 }).reverse().map(row => [row.outcome, row.effort]), [
        ['refusal', 'none'], ['refusal', 'minimal'], ['completed', 'low'],
    ]);
    assert.match(view.attemptWords(RL.routeAttempts({ limit: 3 })[2]), /refused: reasoning off\. Sent again at minimal\./);
    assert.match(view.attemptWords(RL.routeAttempts({ limit: 3 })[1]), /refused: reasoning at minimal\. Sent again at low\./);
    assert.match(run.attempts[0].receipt, /refused reasoning off\. Sent again at minimal\.[\s\S]*refused reasoning at minimal\. Sent again at low\.[\s\S]*answered with reasoning at low/);
    const details = logs.logEntries()[0].details;
    assert.equal(details.filter(line => /refused reasoning/.test(line)).length, 2);
    assert.deepEqual(stats.requestEntries().filter(e => e.j === 'capture').map(e => [!e.f, e.c || 0]), [[false, 0], [false, 0], [true, 0.0001]]);
    assert.equal(spend.spendState().total, 0.0001);
    sent.length = 0;
    assert.equal((await R.runChain([step('paid')], options)).ok, true);
    assert.deepEqual(captured(), ['low']);
    sent.length = 0;
    assert.equal((await R.runChain([step('paid')], { ...options, job: 'tidy', background: false })).ok, true);
    assert.deepEqual(captured(), ['high']);
    assert.equal(floor('paid'), 'low');
});

test('leaving out the field is the last effort and can be remembered', async () => {
    reset(({ effort }) => { if (effort !== undefined) throw refused(); return success; });
    const options = { profileId: 'custom', user: 'Check the gate.', effort: 'none' };
    const run = await S.askFull(options);
    assert.deepEqual(captured(), ['none', 'minimal', 'low', 'medium', 'high', undefined]);
    assert.equal(run.effort, 'default');
    assert.equal(floor('custom'), 'default');
    assert.ok(sent.every(row => row.customBody.includes('temperature: 0.2')));
    assert.equal(sent.at(-1).customBody, 'temperature: 0.2');
    assert.equal(JSON.stringify(sent.at(-1).override).includes('reasoning_effort'), false);
    sent.length = 0;
    await S.askFull(options);
    assert.deepEqual(captured(), [undefined]);
});

test('a full refusal stops after the default and keeps every rejected attempt', async () => {
    reset(() => { throw refused(); });
    const run = await R.runChain([step('paid')], { job: 'capture', user: 'File the reply.' });
    assert.equal(run.ok, false);
    assert.deepEqual(captured(), ['none', 'minimal', 'low', 'medium', 'high', undefined]);
    assert.equal(floor('paid'), '');
    assert.equal(RL.routeAttempts().length, 6);
});

test('off can pass in one request and an unrelated error cannot start the ladder', async () => {
    reset();
    await S.askFull({ profileId: 'nano', user: 'File the reply.', effort: 'none' });
    assert.deepEqual(captured(), ['none']);
    assert.equal(floor('nano'), '');
    reset(() => { throw new Error('401 Invalid API key.'); });
    await assert.rejects(S.askFull({ profileId: 'nano', user: 'File the reply.', effort: 'none' }), /401 Invalid API key/);
    assert.deepEqual(captured(), ['none']);
    assert.equal(floor('nano'), '');
});

test('the NanoGPT mapping applies at every rung and the schema form stays in place', async () => {
    reset(({ effort, override }) => {
        if (override.json_schema?.value?.additionalProperties === false) throw new Error("Invalid 'response_format'.");
        if (['none', 'minimal'].includes(effort)) throw refused();
        return success;
    });
    const schema = { name: 'data', value: { type: 'object', additionalProperties: false, properties: {} } };
    const result = await S.askFull({ profileId: 'nano', user: 'File the reply.', effort: 'none', schema });
    assert.deepEqual(sent.map(row => row.override.reasoning_effort), ['min', 'min', 'low', 'medium']);
    assert.deepEqual(result.retries.map(item => item.form || item.effort), ['native', 'none', 'minimal']);
    assert.equal(result.schemaForm, 'gemini');
    assert.equal(S.schemaFormFor('nano|relay/model'), 'gemini');
    assert.equal(floor('nano'), 'low');
});

test('the Main API hook retries its own quiet request and keeps ordinary reply settings', async () => {
    reset();
    const ordinary = { type: 'normal', messages: [{ role: 'user', content: 'File the reply.' }], reasoning_effort: 'high' };
    host.generateRaw = async ({ prompt, systemPrompt }) => {
        host.eventSource.emit('ready', ordinary);
        const data = { ...ordinary, type: 'quiet', messages: [{ role: 'system', content: systemPrompt }, ...prompt], chat_completion_source: 'openrouter' };
        host.eventSource.emit('ready', data);
        sent.push({ effort: data.reasoning_effort, messages: data.messages });
        if (data.reasoning_effort === 'none') throw refused();
        return 'OK';
    };
    const go = () => R.runChain([{ route: 'main' }], { job: 'capture', system: 'File it.', user: 'File the reply.' });
    assert.equal((await go()).ok, true);
    assert.deepEqual(captured(), ['none', 'minimal']);
    assert.deepEqual(sent[0].messages, sent[1].messages);
    assert.equal(ordinary.reasoning_effort, 'high');
    assert.equal(host.eventSource.listenerCount('ready'), 0);
    assert.equal(S.effortFloorFor(S.effortKey()), 'minimal');
    sent.length = 0;
    assert.equal((await go()).ok, true);
    assert.deepEqual(captured(), ['minimal']);
});

test('an empty answer with reasoning keeps the spent-budget path and makes no effort retry', async () => {
    reset(() => ({ choices: [{ finish_reason: 'length', message: { content: '', reasoning_content: 'Thinking' } }] }));
    const run = await R.runChain([step('nano')], { job: 'capture', user: 'File the reply.' });
    assert.equal(run.ok, false);
    assert.match(run.attempts[0].reason, /spent its budget reasoning/);
    assert.deepEqual(captured(), ['none']);
});

test('Background jobs shows a saved floor and its Test button relearns from off', async () => {
    let accept = 'low';
    reset(({ effort }) => {
        if (effort !== accept) throw refused();
        return success;
    });
    class Element {
        children = [];
        attrs = {};
        handlers = {};
        appendChild(child) { this.children.push(child); }
        replaceChildren(...children) { this.children = children; }
        setAttribute(name, value) { this.attrs[name] = value; }
        addEventListener(name, listener) { this.handlers[name] = listener; }
        querySelector() { return null; }
        get textContent() { return this.children.map(child => child.textContent).join(''); }
    }
    const before = globalThis.document;
    globalThis.Node = Element;
    globalThis.document = { createElement: () => new Element(), createTextNode: textContent => ({ textContent }) };
    const descendants = node => [node, ...(node.children || []).flatMap(descendants)];
    const find = (node, name) => descendants(node).find(el => el.className?.split(' ').includes(name));
    try {
        R.setJobChain('capture', [step('nano'), step('paid')]);
        await R.runChain([step('nano')], { job: 'capture', user: 'File the reply.' });
        const panel = BJ.jobsSection();
        const row = id => descendants(panel).find(el => el.attrs?.['data-profile'] === id);
        assert.equal(find(row('nano'), 'ri-job-effort')?.textContent, 'This model needs reasoning at low or higher.');
        assert.equal(find(row('paid'), 'ri-job-effort'), undefined);
        accept = 'minimal';
        sent.length = 0;
        await find(row('nano'), 'ri-job-test').handlers.click();
        assert.deepEqual(captured(), ['none', 'minimal']);
        assert.equal(floor('nano'), 'minimal');
        assert.equal(find(row('nano'), 'ri-job-effort')?.textContent, 'This model needs reasoning at minimal or higher.');
        assert.equal(find(row('nano'), 'ri-job-result')?.attrs['data-ok'], 'true');
    } finally {
        globalThis.document = before;
        delete globalThis.Node;
    }
});
