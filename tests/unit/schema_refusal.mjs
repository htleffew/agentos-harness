import test from 'node:test';
import assert from 'node:assert/strict';
import { schemaRejected } from '../../src/gemini-schema.js';

test('Google refusing JSON mode or function calling for a model reads as a schema refusal, so the request steps down to the schema in the prompt', () => {
    for (const message of [
        '400 JSON mode is not enabled for models/gemma-4-31b-it',
        '400 Function calling is not enabled for models/gemma-4-31b-it',
        'Json mode is not supported for this model.',
    ]) assert.equal(schemaRejected(message), true, message);
});

test('a failure that is not about the answer form is left alone', () => {
    for (const message of [
        '429 Quota exceeded for metric: generate_content_free_tier_requests',
        '400 Developer instruction is not enabled for models/gemma-4-31b-it',
        '503 The model is overloaded. Please try again later.',
    ]) assert.equal(schemaRejected(message), false, message);
});

test('a Gemini source is sent the Additional Parameters without a reasoning_effort line, and other sources keep theirs', async () => {
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: {} }) };
    const { overridePayloadFor } = await import('../../src/st.js');
    const lines = 'top_k: 40\nreasoning_effort: low';
    assert.equal(overridePayloadFor('makersuite', { effort: 'none', includeBody: lines }).custom_include_body, 'top_k: 40');
    assert.equal(overridePayloadFor('google', { includeBody: '{"reasoning_effort":"low","top_k":40}' }).custom_include_body, '{"top_k":40}');
    assert.equal(overridePayloadFor('makersuite', { effort: 'none', includeBody: 'top_k: 40' }).custom_include_body, undefined);
    assert.equal(overridePayloadFor('openrouter', { effort: 'none', includeBody: lines }).custom_include_body, undefined);
    assert.equal(overridePayloadFor('custom', { effort: 'low', includeBody: lines }).custom_include_body, 'top_k: 40\nreasoning_effort: low');
});

test('a preset\'s Additional Parameters are read from TauriTavern\'s per-source store for the preset\'s own source', async () => {
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: {} }) };
    const { presetIncludeBody } = await import('../../src/st.js');
    const store = { makersuite: { include_body: 'reasoning_effort: low' }, custom: { include_body: 'top_k: 5' },
        custom_gemini_generate_content: { include_body: 'top_p: 0.9' } };
    assert.equal(presetIncludeBody({ chat_completion_source: 'makersuite', additional_parameters_by_source: store }), 'reasoning_effort: low');
    assert.equal(presetIncludeBody({ chat_completion_source: 'custom', additional_parameters_by_source: store }), 'top_k: 5');
    assert.equal(presetIncludeBody({ chat_completion_source: 'custom', custom_api_format: 'gemini_generate_content', additional_parameters_by_source: store }), 'top_p: 0.9');
    assert.equal(presetIncludeBody({ chat_completion_source: 'openrouter', additional_parameters_by_source: store }), '');
    // A preset with no store of its own takes the app's, under the app's source unless the preset names one.
    assert.equal(presetIncludeBody({}, { chat_completion_source: 'makersuite', additional_parameters_by_source: store }), 'reasoning_effort: low');
    assert.equal(presetIncludeBody({ chat_completion_source: 'custom' }, { chat_completion_source: 'makersuite', additional_parameters_by_source: store }), 'top_k: 5');
    // SillyTavern keeps one field.
    assert.equal(presetIncludeBody({ custom_include_body: 'top_k: 40' }, { custom_include_body: 'top_k: 1' }), 'top_k: 40');
    assert.equal(presetIncludeBody({}, { custom_include_body: 'top_k: 1' }), 'top_k: 1');
    assert.equal(presetIncludeBody(null, null), '');
});

test('a Google profile whose TauriTavern preset holds reasoning_effort is sent its Additional Parameters without it', async () => {
    const sent = [];
    const host = {
        extensionSettings: { roleplay_instructions: {}, connectionManager: { profiles: [{ id: 'g', api: 'makersuite', model: 'gemini-3-flash', name: 'Free', preset: 'Phone' }] } },
        chatCompletionSettings: { chat_completion_source: 'openrouter', additional_parameters_by_source: {} },
        getPresetManager: () => ({ getCompletionPresetByName: () => ({ chat_completion_source: 'makersuite',
            additional_parameters_by_source: { makersuite: { include_body: 'top_k: 40\nreasoning_effort: high' } } }) }),
        ConnectionManagerRequestService: { async sendRequest(_id, _messages, _tokens, _options, override) {
            sent.push(override);
            return { choices: [{ finish_reason: 'stop', message: { content: 'OK' } }] };
        } },
        saveSettingsDebounced() {},
    };
    globalThis.SillyTavern = { getContext: () => host };
    const { askFull } = await import('../../src/st.js');
    const answer = await askFull({ user: 'Reply with OK.', tokens: 1, profileId: 'g', effort: 'none' });
    assert.equal(answer.text, 'OK');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].custom_include_body, 'top_k: 40');
    assert.equal('reasoning_effort' in sent[0], false);
});
