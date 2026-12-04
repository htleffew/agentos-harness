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
