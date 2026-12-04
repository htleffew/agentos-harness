// B65: structured calls to Google AI Studio and Vertex AI send a schema Gemini accepts. Run with: node --test tests/t_gemini_schema.js
//   1. The converter: refused keys dropped, a null type made nullable, several types made anyOf, const made a one-item
//      enum, local $ref and $defs inlined, numbers kept as a range, recursion through properties, items and anyOf, and the
//      original left as it was.
//   2. Every schema the extension sends today converts with no refused key, no list-valued type, and every object keeping
//      its properties and required fields. A file that starts defining schemas without joining this list fails the test.
//   3. overridePayloadFor: a Gemini source (google, makersuite, vertexai) carries responseSchema beside json_schema, and a
//      forced tool's parameters converted; every other source sends what it sent before.
//   4. askFull: a Gemini profile with each api spelling sends the converted responseSchema through the profile request
//      service, as SillyTavern's makersuite step would read it; the direct path does the same; the Main API sends no schema.
//   5. A failed request throws the provider's own words (the cause SillyTavern's profile service wraps, an HTTP status
//      text read back to its code), so the route receipt reads "failed: 400 Bad Request" or Google's message.
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, '..', 'src');

// ---------------------------------------------------------------- a fake host following SillyTavern 1.19

const sent = [];        // the payload each request reached SillyTavern's server with
const rawCalls = [];    // the arguments of each Main API generateRaw call
const profiles = [
    { id: 'g-google', name: 'Gemini (google)', api: 'google', model: 'gemini-3-flash' },
    { id: 'g-makersuite', name: 'Gemini (makersuite)', api: 'makersuite', model: 'gemini-3-flash' },
    { id: 'g-vertexai', name: 'Gemini (vertexai)', api: 'vertexai', model: 'gemini-3-flash' },
    { id: 'g-upper', name: 'Gemini (Google)', api: 'Google', model: 'gemini-3-flash' },
    { id: 'or', name: 'OpenRouter', api: 'openrouter', model: 'z-ai/glm-5.3-flash' },
    { id: 'c-gemini', name: 'Relay Gemini', api: 'custom', model: 'google/gemini-3-flash' },
    { id: 'c-mystery', name: 'Relay unknown', api: 'custom', model: 'relay/mystery-model' },
    { id: 'c-gpt', name: 'Relay OpenAI', api: 'custom', model: 'gpt-5-mini' },
];
// SillyTavern's CONNECT_API_MAP (public/scripts/slash-commands.js): google is an alias of the makersuite source.
const CONNECT_API_MAP = { google: { selected: 'openai', source: 'makersuite' }, makersuite: { selected: 'openai', source: 'makersuite' },
    vertexai: { selected: 'openai', source: 'vertexai' }, openrouter: { selected: 'openai', source: 'openrouter' }, custom: { selected: 'openai', source: 'custom' } };
let apiMap = CONNECT_API_MAP;
const answer = { choices: [{ index: 0, message: { role: 'assistant', content: '{"ok":true}' }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 2 } };
// ChatCompletionService.createRequestData keeps every extra field, presetToGeneratePayload spreads the override last,
// and sendRequest posts the result as the body (public/scripts/custom-request.js).
const processRequest = async data => { sent.push(structuredClone({ use_sysprompt: true, ...data })); return structuredClone(answer); };
const host = {
    extensionSettings: { roleplay_instructions: {}, connectionManager: { profiles }, disabledExtensions: [] },
    get CONNECT_API_MAP() { return apiMap; },
    saveSettingsDebounced() {}, getCurrentChatId: () => 'chat-1', chat: [], characters: [],
    getPresetManager: () => ({ getCompletionPresetByName: () => null }),
    generateRaw: async args => { rawCalls.push(structuredClone(args)); return '{"facts":["The gate is open."],"note":null}'; },
    ChatCompletionService: { processRequest },
    ConnectionManagerRequestService: {
        getSupportedProfiles: () => profiles,
        // public/scripts/extensions/shared.js sendRequest: the profile's own fields, then the override over them.
        async sendRequest(profileId, prompt, maxTokens, custom = {}, overridePayload = {}) {
            const profile = profiles.find(p => p.id === profileId);
            const map = CONNECT_API_MAP[String(profile.api).toLowerCase()];
            return processRequest({ stream: false, messages: prompt, max_tokens: maxTokens, model: profile.model, chat_completion_source: map.source, ...overridePayload });
        },
    },
};
globalThis.SillyTavern = { getContext: () => host };
globalThis.toastr = { warning() {}, info() {}, error() {} };

/** SillyTavern's makersuite step (src/endpoints/backends/chat-completions.js sendMakerSuiteRequest, near line 500). */
function geminiGenerationConfig(body) {
    return {
        responseMimeType: body.responseMimeType ?? (body.json_schema ? 'application/json' : undefined),
        responseSchema: body.responseSchema ?? (body.json_schema ? body.json_schema.value : undefined),
    };
}

const { geminiSchema, geminiSource, GEMINI_KEYS } = await import('../src/gemini-schema.js');
const { overridePayloadFor, askFull } = await import('../src/st.js');

test('TauriTavern provider errors keep the upstream status on direct and Main API requests', async t => {
    const detail = 'OpenRouter endpoint failed with status 404: no provider serves this model.';
    const content = '[API Error]\n' + detail;
    const direct = t.mock.method(host.ChatCompletionService, 'processRequest', async () => ({
        id: 'tauritavern-error-123', choices: [{ message: { content } }],
    }));
    t.mock.method(host, 'generateRaw', async () => content);
    await assert.rejects(askFull({ source: 'openrouter', model: 'retired', user: 'Fixture' }), { message: detail });
    assert.equal(direct.mock.callCount(), 1);
    await assert.rejects(askFull({ user: 'Fixture' }), { message: detail });
});

// ---------------------------------------------------------------- what Gemini refuses

const KEEP = new Set(GEMINI_KEYS);
/** Every problem Gemini would raise: a key it does not read, a list-valued type, required naming a missing property. */
function refusals(schema, where = 'schema') {
    if (!schema || typeof schema !== 'object') return [];
    const out = [];
    for (const key of Object.keys(schema)) if (!KEEP.has(key)) out.push(`${where}.${key}`);
    if (Array.isArray(schema.type)) out.push(`${where}.type is a list`);
    if (schema.type === 'null') out.push(`${where}.type is null`);
    if (Array.isArray(schema.enum) && schema.enum.some(v => typeof v !== 'string')) out.push(`${where}.enum holds a value that is not a string`);
    if (schema.required) for (const key of schema.required) if (!schema.properties || !Object.hasOwn(schema.properties, key)) out.push(`${where}.required names ${key}`);
    if (schema.properties) for (const [key, sub] of Object.entries(schema.properties)) out.push(...refusals(sub, `${where}.properties.${key}`));
    if (schema.type === 'object' && schema.properties && !Object.keys(schema.properties).length) out.push(`${where}.properties is empty`);
    if (schema.items) out.push(...refusals(schema.items, `${where}.items`));
    if (schema.anyOf) schema.anyOf.forEach((sub, i) => out.push(...refusals(sub, `${where}.anyOf[${i}]`)));
    return out;
}

/** Each object in a schema by its path: its property names and its required names. Follows object branches of anyOf. */
function objects(schema, where = '', out = new Map()) {
    if (!schema || typeof schema !== 'object') return out;
    const types = [].concat(schema.type ?? []);
    if (schema.properties) out.set(where || '.', { keys: Object.keys(schema.properties).sort(), required: [...(schema.required || [])].sort() });
    if (schema.properties) for (const [key, sub] of Object.entries(schema.properties)) objects(sub, `${where}.${key}`, out);
    if (schema.items && (types.includes('array') || !types.length || schema.anyOf === undefined)) objects(schema.items, `${where}[]`, out);
    for (const branch of schema.anyOf || schema.oneOf || []) objects(branch, where, out);
    return out;
}

const deepFreeze = value => { if (value && typeof value === 'object') { Object.values(value).forEach(deepFreeze); Object.freeze(value); } return value; };

// ---------------------------------------------------------------- 1. the converter

test('the converter drops the keys Gemini refuses and keeps the ones it reads', () => {
    const schema = deepFreeze({
        $schema: 'https://json-schema.org/draft/2020-12/schema', $id: 'x', title: 'Answer', strict: true, default: {}, examples: [{}],
        type: 'object', additionalProperties: false, required: ['facts', 'count'], description: 'The answer.',
        properties: {
            facts: { type: 'array', items: { type: 'string', format: 'date-time', pattern: '^x', minLength: 1 }, minItems: 1, maxItems: 4, uniqueItems: true },
            count: { type: 'integer', minimum: 0, maximum: 9, exclusiveMinimum: 0, multipleOf: 1 },
            mood: { type: 'string', enum: ['calm', 'tense'], description: 'How the scene feels.' },
        },
    });
    const out = geminiSchema(schema);
    assert.deepEqual(out, {
        type: 'object', description: 'The answer.', required: ['facts', 'count'], propertyOrdering: ['facts', 'count', 'mood'],
        properties: {
            facts: { type: 'array', items: { type: 'string', format: 'date-time' }, minItems: 1, maxItems: 4 },
            count: { type: 'integer', minimum: 0, maximum: 9 },
            mood: { type: 'string', enum: ['calm', 'tense'], description: 'How the scene feels.' },
        },
    });
    assert.deepEqual(refusals(out), []);
});

test('a [X, "null"] type becomes X with nullable, and several types become anyOf', () => {
    assert.deepEqual(geminiSchema({ type: ['string', 'null'] }), { type: 'string', nullable: true });
    assert.deepEqual(geminiSchema({ type: ['null', 'integer'], minimum: 1 }), { type: 'integer', minimum: 1, nullable: true });
    // capture.js stepSchema(loose): an object, a bare number or null.
    const loose = { type: ['object', 'integer', 'null'], description: 'One step.', properties: { step: { type: ['integer', 'number', 'null'] }, reason: { type: ['string', 'null'] } } };
    const out = geminiSchema(loose);
    assert.equal(out.description, 'One step.');
    assert.deepEqual(out.anyOf.map(b => b.type), ['object', 'integer']);
    assert.ok(out.anyOf.every(b => b.nullable === true));
    assert.deepEqual(out.anyOf[0].properties.step, { anyOf: [{ type: 'integer', nullable: true }, { type: 'number', nullable: true }] });
    assert.deepEqual(out.anyOf[0].properties.reason, { type: 'string', nullable: true });
    assert.equal(out.anyOf[1].properties, undefined, 'only the object branch carries properties');
    assert.deepEqual(refusals(out), []);
    // An enum that allows null (capture.js nullable) keeps its strings and turns null into nullable.
    assert.deepEqual(geminiSchema({ type: ['string', 'null'], enum: ['open', 'paused', null] }), { type: 'string', enum: ['open', 'paused'], nullable: true });
});

test('const becomes a one-item enum, and allowed numbers keep their range', () => {
    assert.deepEqual(geminiSchema({ type: 'string', const: 'add' }), { type: 'string', enum: ['add'] });
    assert.deepEqual(geminiSchema({ const: 'add' }), { type: 'string', enum: ['add'] });
    // Gemini's enum holds strings only: capture's steps -5..5 send as a range.
    assert.deepEqual(geminiSchema({ type: 'integer', enum: [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5] }), { type: 'integer', minimum: -5, maximum: 5 });
    assert.deepEqual(geminiSchema({ type: ['integer', 'null'], enum: [1, 2, null] }), { type: 'integer', minimum: 1, maximum: 2, nullable: true });
    assert.deepEqual(geminiSchema({ type: 'boolean', const: true }), { type: 'boolean' });
});

test('local $ref and $defs are inlined; an external or recursive reference is refused', () => {
    const schema = deepFreeze({
        type: 'object', required: ['a', 'b'],
        $defs: { step: { type: 'object', additionalProperties: false, required: ['n'], properties: { n: { type: 'integer' } } } },
        definitions: { name: { type: ['string', 'null'] } },
        properties: { a: { $ref: '#/$defs/step' }, b: { type: 'array', items: { $ref: '#/$defs/step', description: 'One step.' } }, c: { $ref: '#/definitions/name' } },
    });
    const out = geminiSchema(schema);
    const step = { type: 'object', required: ['n'], properties: { n: { type: 'integer' } }, propertyOrdering: ['n'] };
    assert.deepEqual(out.properties.a, step);
    assert.deepEqual(out.properties.b.items, { ...step, description: 'One step.' });
    assert.deepEqual(out.properties.c, { type: 'string', nullable: true });
    assert.equal(out.$defs, undefined);
    assert.equal(out.definitions, undefined);
    assert.deepEqual(refusals(out), []);
    assert.throws(() => geminiSchema({ type: 'object', properties: { a: { $ref: 'https://example.com/s.json' } } }), /external/);
    assert.throws(() => geminiSchema({ $defs: { n: { type: 'object', properties: { next: { $ref: '#/$defs/n' } } } }, $ref: '#/$defs/n' }), /recursive/);
});

test('anyOf and oneOf recurse; a null branch becomes nullable', () => {
    const out = geminiSchema({ anyOf: [{ type: 'object', additionalProperties: false, properties: { x: { type: ['string', 'null'] } } }, { type: 'array', items: { const: 'y' } }, { type: 'null' }] });
    assert.deepEqual(out, { anyOf: [
        { type: 'object', properties: { x: { type: 'string', nullable: true } }, propertyOrdering: ['x'], nullable: true },
        { type: 'array', items: { type: 'string', enum: ['y'] }, nullable: true },
    ] });
    assert.deepEqual(geminiSchema({ oneOf: [{ type: 'string' }, { type: 'null' }], description: 'd' }), { description: 'd', type: 'string', nullable: true });
});

test('the original schema is never changed', () => {
    const schema = { type: 'object', additionalProperties: false, required: ['a'], properties: { a: { type: ['string', 'null'] }, b: { type: 'array', items: { const: 1 } } } };
    const before = structuredClone(schema);
    const out = geminiSchema(schema);
    assert.deepEqual(schema, before);
    out.properties.a.nullable = false;
    assert.deepEqual(schema, before, 'the copy shares no object with the original');
});

// ---------------------------------------------------------------- 2. every schema the extension sends

// The files that define the JSON schemas sent to a model. A new file with schema literals must join this list and the
// schemas below, so its schema is checked for Gemini too.
const SCHEMA_FILES = ['dice-judge.js', 'image/scene-picture.js', 'memory/behavior-books.js', 'memory/capture.js', 'memory/carry-over.js', 'memory/catchup.js',
    'memory/decide.js', 'memory/story-so-far.js', 'memory/upkeep.js', 'stat-sheets.js', 'story-outline.js'];

async function liveSchemas() {
    const SF = await import('../src/memory/story-so-far.js');
    const capture = await import('../src/memory/capture.js');
    const { SYNOPSIS_SCHEMA } = await import('../src/memory/carry-over.js');
    const { MAP_SCHEMA } = await import('../src/memory/catchup.js');
    const { DICE, ASIDE } = await import('../src/memory/decide.js');
    const { DRAFT_SCHEMA } = await import('../src/memory/behavior-books.js');
    const { TIDY_SCHEMA } = await import('../src/memory/upkeep.js');
    const { sheetSchema } = await import('../src/stat-sheets.js');
    const { judgeSchema, DICE_TURN } = await import('../src/dice-judge.js');
    const { OUTLINE_SCHEMA } = await import('../src/story-outline.js');
    const { shotSchema, peopleCodes } = await import('../src/image/scene-picture.js');
    const { allFields } = await import('../src/cards/catalog.js');
    // Every field of every card, so each field type (chips, meter, gauge, faculty, change, text) reaches the schema.
    const fields = allFields().map(({ card, section, field, key }) => ({ key, card: card.id, section: section.id, field: field.id, label: field.label, type: field.type }));
    const remainder = { request: { system: 'You keep the records of a roleplay story.\n', user: '', schema: capture.captureSchema(fields, { batch: true, suspects: true }), read: capture.captureReadSchema(fields, { batch: true }) } };
    const list = {
        'capture (one reply, no fields)': capture.captureSchema([], {}),
        'capture (one reply, every field)': capture.captureSchema(fields, {}),
        'capture (batch with suspects, every field)': capture.captureSchema(fields, { batch: true, suspects: true }),
        'chapter record': SF.CHAPTER_SCHEMA.value,
        'chapter record with capture': capture.chapterWithCapture(remainder).schema(SF.CHAPTER_SCHEMA).value,
        'story so far (condensed)': SF.CONDENSED_SCHEMA.value,
        'arc record': SF.ARC_SCHEMA.value,
        'carry over synopsis': SYNOPSIS_SCHEMA.value,
        'catch-up map': MAP_SCHEMA.value,
        'catch-up probe': capture.strictSchema({ type: 'object', required: ['ok'], properties: { ok: { type: 'boolean' } } }),
        'dice judgment (decide)': DICE.schema.value,
        'aside judgment': ASIDE.schema.value,
        'dice attempts': judgeSchema().value,
        'dice turn': DICE_TURN.schema.value,
        'behavior entries': DRAFT_SCHEMA.value,
        'tidy': TIDY_SCHEMA,
        'stat sheets': sheetSchema().value,
        'story outline': OUTLINE_SCHEMA.value,
        'picture shot': shotSchema(peopleCodes([{ sex: 'female' }, { sex: 'male' }])).value,
    };
    return list;
}

test('the list of files that define schemas is complete', () => {
    const found = [];
    const walk = dir => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (entry.name.endsWith('.js') && /type:\s*['"]object['"]/.test(fs.readFileSync(full, 'utf8'))) found.push(path.relative(SRC, full).split(path.sep).join('/'));
        }
    };
    walk(SRC);
    assert.deepEqual(found.sort(), [...SCHEMA_FILES].sort(), 'a file that defines a model schema joins SCHEMA_FILES and liveSchemas()');
});

test('every schema the extension sends converts with no refused key and every required field kept', async () => {
    const list = await liveSchemas();
    assert.ok(Object.keys(list).length >= 18);
    // The check bites: most of these, as written for strict providers, carry keys or types Gemini refuses.
    const refusedBefore = Object.values(list).filter(schema => refusals(schema).length).length;
    assert.ok(refusedBefore >= 10, `only ${refusedBefore} schemas carried a refused key before conversion`);
    for (const [name, schema] of Object.entries(list)) {
        const before = JSON.stringify(schema);
        const out = geminiSchema(schema);
        assert.equal(JSON.stringify(schema), before, `${name}: the original is unchanged`);
        assert.deepEqual(refusals(out), [], `${name}: Gemini refuses nothing`);
        const was = objects(schema), now = objects(out);
        assert.deepEqual([...now.keys()].sort(), [...was.keys()].sort(), `${name}: every object is still there`);
        for (const [where, shape] of was) assert.deepEqual(now.get(where), shape, `${name} at ${where}: the same properties and required fields`);
    }
});

// ---------------------------------------------------------------- 3. the override payload

const schema = { name: 'capture', value: { type: 'object', additionalProperties: false, required: ['facts', 'note'],
    properties: { facts: { type: 'array', items: { type: 'string' } }, note: { type: ['string', 'null'] } } } };
const converted = { type: 'object', required: ['facts', 'note'], propertyOrdering: ['facts', 'note'],
    properties: { facts: { type: 'array', items: { type: 'string' } }, note: { type: 'string', nullable: true } } };

test('the Gemini source spellings', () => {
    assert.equal(geminiSource('google'), 'makersuite');
    assert.equal(geminiSource('Google'), 'makersuite');
    assert.equal(geminiSource('makersuite'), 'makersuite');
    assert.equal(geminiSource('vertexai'), 'vertexai');
    for (const other of ['openrouter', 'nanogpt', 'custom', 'openai', 'claude', '', undefined]) assert.equal(geminiSource(other), '');
});

test('a Gemini source carries responseSchema beside json_schema; other sources are unchanged', () => {
    for (const source of ['google', 'makersuite', 'vertexai', 'GOOGLE']) {
        const payload = overridePayloadFor(source, { schema });
        assert.deepEqual(payload.responseSchema, converted, source);
        assert.equal(payload.json_schema.value, schema.value, `${source}: json_schema stays, so SillyTavern sets the JSON mime type`);
        const config = geminiGenerationConfig(payload);
        assert.equal(config.responseMimeType, 'application/json');
        assert.deepEqual(refusals(config.responseSchema), [], source);
    }
    for (const source of ['openrouter', 'nanogpt', 'custom', 'openai', 'claude']) {
        const payload = overridePayloadFor(source, { schema });
        assert.equal(payload.responseSchema, undefined, source);
        assert.deepEqual(payload.json_schema, { name: 'capture', strict: true, value: schema.value }, source);
        assert.equal(payload.json_schema.value, schema.value, `${source}: the schema object itself, as before`);
    }
    assert.equal(schema.value.additionalProperties, false, 'the caller keeps its schema');
});

test('a forced tool sends converted parameters on a Gemini source and the schema itself elsewhere', () => {
    for (const source of ['google', 'makersuite', 'vertexai']) {
        const payload = overridePayloadFor(source, { schema, mode: 'tool' });
        assert.deepEqual(payload.tools[0].function.parameters, converted, source);
        assert.deepEqual(payload.tool_choice, { type: 'function', function: { name: 'capture' } });
        assert.equal(payload.json_schema, undefined);
        assert.equal(payload.responseSchema, undefined);
    }
    const other = overridePayloadFor('openrouter', { schema, mode: 'tool' });
    assert.equal(other.tools[0].function.parameters, schema.value);
});

test('the reasoning effort on Gemini spellings is as before', () => {
    assert.equal(overridePayloadFor('makersuite', { effort: 'low' }).reasoning_effort, undefined);
    assert.equal(overridePayloadFor('google', { effort: 'low' }).reasoning_effort, undefined, 'google is the makersuite source');
    assert.equal(overridePayloadFor('vertexai', { effort: 'low' }).reasoning_effort, 'low');
    assert.equal(overridePayloadFor('openrouter', { effort: 'low' }).reasoning_effort, 'low');
});

// ---------------------------------------------------------------- 4. askFull end to end on the fake host

test('a Gemini profile with each api spelling sends the converted responseSchema through the profile request service', async () => {
    for (const map of [CONNECT_API_MAP, {}]) {
        // With SillyTavern's map and without it (profileDetails then maps google itself).
        apiMap = map;
        for (const id of ['g-google', 'g-makersuite', 'g-vertexai', 'g-upper']) {
            sent.length = 0;
            const res = await askFull({ system: 'File it.', user: 'The gate opens.', tokens: 100, profileId: id, schema });
            assert.equal(sent.length, 1, id);
            const body = sent[0];
            assert.ok(['makersuite', 'vertexai'].includes(body.chat_completion_source), id);
            assert.deepEqual(body.responseSchema, converted, `${id}: responseSchema reaches the server body`);
            const config = geminiGenerationConfig(body);
            assert.deepEqual(config.responseSchema, converted, `${id}: Gemini receives the converted schema`);
            assert.equal(config.responseMimeType, 'application/json');
            assert.deepEqual(JSON.parse(res.text), { ok: true });
        }
    }
    apiMap = CONNECT_API_MAP;
    sent.length = 0;
    await askFull({ system: 'File it.', user: 'The gate opens.', tokens: 100, profileId: 'or', schema });
    assert.equal(sent[0].responseSchema, undefined, 'an OpenRouter profile sends no responseSchema');
    assert.equal(sent[0].json_schema.value.additionalProperties, false);
});

test('the direct path to a Gemini source sends the converted responseSchema', async () => {
    for (const source of ['makersuite', 'google', 'vertexai']) {
        sent.length = 0;
        await askFull({ system: 'File it.', user: 'The gate opens.', tokens: 100, source, schema });
        assert.equal(sent.length, 1);
        assert.deepEqual(sent[0].responseSchema, converted, source);
    }
    sent.length = 0;
    await askFull({ system: 'File it.', user: 'The gate opens.', tokens: 100, source: 'nanogpt', schema });
    assert.equal(sent[0].responseSchema, undefined);
});

// ---------------------------------------------------------------- 5. the provider's own error words

const GEMINI_ERROR = 'Invalid JSON payload received. Unknown name "additionalProperties" at \'generation_config.response_schema.properties[0].value\': Cannot find field.';

test('providerError reads the cause SillyTavern wraps and the status text it passes on', async () => {
    const { providerError } = await import('../src/st.js');
    // ConnectionManagerRequestService: new Error('API request failed', { cause }) around ChatCompletionService's Error.
    assert.equal(providerError(new Error('API request failed', { cause: new Error(GEMINI_ERROR) })), GEMINI_ERROR);
    assert.equal(providerError(new Error('API request failed', { cause: new Error('Bad Request') })), '400 Bad Request');
    assert.equal(providerError(new Error('Unauthorized')), '401 Unauthorized');
    assert.equal(providerError(new Error('Not Found')), '404 Not Found');
    assert.equal(providerError(Object.assign(new Error('model not found'), { status: 404 })), '404 model not found');
    // B71: the provider's words stay whole up to 600 characters; a longer text ends at a sentence end or a word.
    assert.equal(providerError(new Error('API request failed', { cause: new Error('x'.repeat(500)) })).length, 500);
    assert.ok(providerError(new Error('API request failed', { cause: new Error('x'.repeat(900)) })).length <= 601);
    assert.equal(providerError(new Error('API request failed')), 'API request failed', 'with no cause the message stays');
});

test('a failed profile or direct request logs the provider error in the route receipt', async () => {
    const { runChain, resetRouteHealth } = await import('../src/routing.js');
    const service = host.ConnectionManagerRequestService;
    const keep = { send: service.sendRequest, direct: host.ChatCompletionService.processRequest };
    let thrown = null;
    // SillyTavern 1.19: ChatCompletionService.sendRequest throws json.error.message, and the profile service wraps it.
    service.sendRequest = async () => { throw new Error('API request failed', { cause: thrown }); };
    host.ChatCompletionService.processRequest = async () => { throw thrown; };
    try {
        // A schema refusal on a Google route (which starts on the Gemini-safe form) is sent once more with the schema in the
        // prompt, and the failure names both steps; any other error is not retried.
        for (const [error, want, refusal] of [[new Error(GEMINI_ERROR), GEMINI_ERROR, true], [new Error('Bad Request'), '400 Bad Request', true], [new Error('Unauthorized'), '401 Unauthorized', false]]) {
            thrown = error;
            resetRouteHealth();
            const schemaWant = refusal ? `${want}; retried with the schema in the prompt: ${want}` : want;
            const run = await runChain([{ route: 'googleFree', model: 'gemma-4-31b-it', profileId: 'g-google' }], { job: 'capture', system: 'File it.', user: 'x', schema, tokens: 40 });
            assert.equal(run.ok, false);
            assert.equal(run.attempts[0].reason, schemaWant, 'the whole provider sentence (B71)');
            assert.match(run.attempts[0].receipt, new RegExp(`failed: ${want.slice(0, 40).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
            assert.doesNotMatch(run.attempts[0].receipt, /API request failed/);
            await assert.rejects(askFull({ user: 'x', tokens: 40, source: 'makersuite', schema }), { message: schemaWant });
            await assert.rejects(askFull({ user: 'x', tokens: 40, profileId: 'g-google' }), { message: want }, 'the plain profile path too');
        }
        // A stop keeps its own error, so a time limit still reads as one.
        const controller = new AbortController();
        controller.abort();
        thrown = Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' });
        await assert.rejects(askFull({ user: 'x', tokens: 40, profileId: 'g-google', schema, signal: controller.signal }), { message: 'API request failed' });
    } finally {
        service.sendRequest = keep.send;
        host.ChatCompletionService.processRequest = keep.direct;
    }
});

// ---------------------------------------------------------------- 6. by model, and the refusal ladder

test('a Gemini model on an OpenAI-shaped source gets the Gemini-safe schema with strict off; OpenAI models are unchanged', async () => {
    const { geminiModel } = await import('../src/gemini-schema.js');
    assert.equal(geminiModel('google/gemini-3-flash', 'custom'), true);
    assert.equal(geminiModel('gemini-2.5-pro', 'nanogpt'), true);
    assert.equal(geminiModel('google/gemma-4-31b-it', 'openrouter'), true, 'a google/ prefix');
    assert.equal(geminiModel('gemma-4-31b-it', 'makersuite'), true, 'gemma on a Google source');
    assert.equal(geminiModel('gemma4:12b', 'custom'), false, 'gemma on the desktop is not served by Google');
    assert.equal(geminiModel('gpt-5-mini', 'custom'), false);
    for (const [source, model] of [['custom', 'google/gemini-3-flash'], ['nanogpt', 'gemini-2.5-flash'], ['openrouter', 'google/gemini-3-pro']]) {
        const payload = overridePayloadFor(source, { schema, model });
        assert.deepEqual(payload.json_schema, { name: 'capture', strict: false, value: converted }, `${source} ${model}`);
        assert.equal(payload.responseSchema, undefined);
        assert.deepEqual(overridePayloadFor(source, { schema, model, mode: 'tool' }).tools[0].function.parameters, converted);
    }
    for (const [source, model] of [['custom', 'gpt-5-mini'], ['openrouter', 'z-ai/glm-5.3-flash'], ['nanogpt', 'deepseek/deepseek-v4.1-flash']]) {
        const payload = overridePayloadFor(source, { schema, model });
        assert.deepEqual(payload.json_schema, { name: 'capture', strict: true, value: schema.value }, `${source} ${model}`);
        assert.equal(payload.json_schema.value, schema.value);
    }
    // The profile's own model decides when the route sets none.
    sent.length = 0;
    await askFull({ user: 'x', tokens: 40, profileId: 'c-gemini', schema });
    assert.deepEqual(sent[0].json_schema, { name: 'capture', strict: false, value: converted });
    sent.length = 0;
    await askFull({ user: 'x', tokens: 40, profileId: 'c-gpt', schema });
    assert.deepEqual(sent[0].json_schema, { name: 'capture', strict: true, value: schema.value });
});

test('a refused schema steps to the Gemini-safe schema, then to the schema in the prompt, and the form that worked is kept', async () => {
    const { schemaFormFor } = await import('../src/st.js');
    const service = host.ConnectionManagerRequestService;
    const keep = service.sendRequest;
    const bodies = [];
    let refuse = () => false;
    // A relay that refuses some schema forms with an OpenAI-compatible 400: SillyTavern passes on "Bad Request" only.
    service.sendRequest = async (profileId, prompt, maxTokens, custom, overridePayload = {}) => {
        const body = { messages: prompt, ...structuredClone(overridePayload) };
        bodies.push(body);
        if (refuse(body)) throw new Error('API request failed', { cause: new Error('Bad Request') });
        return structuredClone(answer);
    };
    host.extensionSettings.roleplay_instructions = {};
    try {
        // 1. It refuses additionalProperties: the schema as written fails, the Gemini-safe one answers.
        refuse = body => JSON.stringify(body.json_schema || {}).includes('additionalProperties');
        const first = await askFull({ user: 'x', tokens: 40, profileId: 'c-mystery', schema });
        assert.equal(bodies.length, 2);
        assert.equal(bodies[0].json_schema.strict, true);
        assert.deepEqual(bodies[1].json_schema, { name: 'capture', strict: false, value: converted });
        assert.equal(first.schemaForm, 'gemini');
        assert.deepEqual(first.retries, [{ form: 'native', reason: '400 Bad Request' }]);
        assert.equal(schemaFormFor('c-mystery|relay/mystery-model'), 'gemini');
        // The next request starts on the form that worked: one request.
        bodies.length = 0;
        await askFull({ user: 'x', tokens: 40, profileId: 'c-mystery', schema });
        assert.equal(bodies.length, 1);
        assert.equal(bodies[0].json_schema.strict, false);
        // 2. It refuses any response_format: the schema goes in the prompt and that form is kept.
        refuse = body => !!body.json_schema;
        bodies.length = 0;
        const second = await askFull({ system: 'File it.', user: 'x', tokens: 40, profileId: 'c-mystery', schema });
        assert.equal(bodies.length, 2, 'the remembered Gemini-safe form, then the prompt');
        assert.equal(bodies[1].json_schema, undefined);
        assert.equal(bodies[1].responseSchema, undefined);
        assert.equal(bodies[1].messages[0].role, 'system');
        assert.match(bodies[1].messages[0].content, /^File it\.\n\nAnswer with one JSON value and nothing else\. It matches this JSON schema:\n\{"type":"object"/);
        assert.equal(second.schemaForm, 'prompt');
        assert.equal(schemaFormFor('c-mystery|relay/mystery-model'), 'prompt');
        bodies.length = 0;
        await askFull({ user: 'x', tokens: 40, profileId: 'c-mystery', schema });
        assert.equal(bodies.length, 1, 'next time the prompt form goes first');
        // 3. Through runChain the prompt-form answer is read against the schema as any answer is.
        const { runChain, resetRouteHealth } = await import('../src/routing.js');
        resetRouteHealth();
        const ok = await runChain([{ route: 'nanogpt', model: 'relay/mystery-model', profileId: 'c-mystery' }], { job: 'capture', system: 'File it.', user: 'x', schema, tokens: 40 });
        assert.equal(ok.ok, false, 'the fake answer {"ok":true} lacks facts');
        // 4. An OpenAI model on the same relay is untouched by another model's memory, and a non-schema error is not retried.
        refuse = () => false;
        bodies.length = 0;
        await askFull({ user: 'x', tokens: 40, profileId: 'c-gpt', schema });
        assert.equal(bodies.length, 1);
        assert.equal(bodies[0].json_schema.strict, true);
        service.sendRequest = async () => { bodies.push({}); throw new Error('API request failed', { cause: new Error('Unauthorized') }); };
        bodies.length = 0;
        await assert.rejects(askFull({ user: 'x', tokens: 40, profileId: 'c-gpt', schema }), { message: '401 Unauthorized' });
        assert.equal(bodies.length, 1);
        // 5. Each refused request is counted in the request stats.
        const entries = host.extensionSettings.roleplay_instructions.requestStats?.entries || [];
        assert.equal(entries.filter(e => e.j === 'schemaRetry').length, 2, JSON.stringify(entries));
        // 6. The kept forms stay small.
        assert.ok(Object.keys(host.extensionSettings.roleplay_instructions.schemaForms).length <= 40);
    } finally {
        service.sendRequest = keep;
    }
});

test('a Main API request carries no json_schema or responseSchema', async () => {
    rawCalls.length = 0;
    sent.length = 0;
    await askFull({ system: 'File it.', user: 'The gate opens.', tokens: 100, schema });
    const { runChain } = await import('../src/routing.js');
    const run = await runChain([{ route: 'main' }], { job: 'capture', system: 'File it.', user: 'The gate opens.', schema });
    assert.equal(run.ok, true, JSON.stringify(run));
    assert.equal(sent.length, 0, 'nothing went through the request services');
    assert.equal(rawCalls.length, 2);
    for (const args of rawCalls) {
        const keys = Object.keys(args);
        for (const key of ['json_schema', 'jsonSchema', 'responseSchema', 'tools']) assert.ok(!keys.includes(key), `generateRaw got ${key}`);
    }
    assert.match(String(rawCalls[1].systemPrompt), /It matches this JSON schema/, 'the Main API states the schema in the prompt (routing.js)');
});
