// B70: a model that sends null for an empty optional field no longer loses the whole answer. Run with: node --test tests/t_schema_nulls.js
//   1. emptyNulls reads null in an optional string as '', in an optional array as [], and leaves an optional number, enum
//      or object out; a null in a required field stays, so the check names it.
//   2. Every schema in src, in the form code reads it with (capture's read schema, every other job's schema), accepts an
//      answer whose optional fields are all null, and still refuses one with a null in a required field.
//   3. The answer that failed in the live pass ("answer.state.characters[0].mind should be string") now reads.
import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.SillyTavern = { getContext: () => ({ extensionSettings: {}, chat: [], chatMetadata: {}, eventSource: { on() {}, emit() {} }, eventTypes: {} }) };
const { emptyNulls, readSchemaAnswer, schemaAnswerProblem } = await import('../src/routing.js');

const types = schema => [].concat(schema?.type || []);
const takesNull = schema => types(schema).includes('null') || (Array.isArray(schema?.enum) && schema.enum.includes(null));

// A value for a schema: required properties filled, optional ones null unless null is allowed there (then null as well).
function sample(schema) {
    if (Array.isArray(schema?.enum)) return schema.enum.find(value => value !== null);
    const type = types(schema).find(t => t !== 'null');
    if (type === 'object' || schema?.properties) {
        const required = new Set(schema.required || []);
        return Object.fromEntries(Object.entries(schema.properties || {}).map(([key, sub]) => [key, required.has(key) ? sample(sub) : null]));
    }
    if (type === 'array') return schema.items ? [sample(schema.items)] : [];
    if (type === 'string') return 'x';
    if (type === 'integer' || type === 'number') return Number.isFinite(schema.minimum) ? schema.minimum : 0;
    if (type === 'boolean') return false;
    return null;
}

// Every path where a required string sits under required properties only, so a null there must fail.
function requiredString(schema, at = []) {
    if (types(schema).includes('array') && schema.items) return requiredString(schema.items, [...at, 0]);
    for (const key of schema?.required || []) {
        const sub = schema.properties?.[key];
        if (!sub || takesNull(sub)) continue;
        if (types(sub).includes('string') && !Array.isArray(sub.enum)) return [...at, key];
        const deeper = requiredString(sub, [...at, key]);
        if (deeper) return deeper;
    }
    return null;
}

// Each optional property that does not take null must hold no null after the read.
function nullsLeft(value, schema, path = 'answer') {
    if (!value || typeof value !== 'object') return [];
    if (Array.isArray(value)) return schema?.items ? value.flatMap((item, i) => nullsLeft(item, schema.items, `${path}[${i}]`)) : [];
    return Object.entries(schema?.properties || {}).flatMap(([key, sub]) =>
        !Object.hasOwn(value, key) ? [] : value[key] === null ? (takesNull(sub) ? [] : [`${path}.${key}`]) : nullsLeft(value[key], sub, `${path}.${key}`));
}

async function readForms() {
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
    const { allFields } = await import('../src/cards/catalog.js');
    const fields = allFields().map(({ card, section, field, key }) => ({ key, card: card.id, section: section.id, field: field.id, label: field.label, type: field.type }));
    const read = schema => schema?.read || schema?.value || schema;
    return {
        'capture read (one reply, every field)': capture.captureReadSchema(fields, {}),
        'capture read (batch, every field)': capture.captureReadSchema(fields, { batch: true }),
        'capture sent (strict)': capture.captureSchema(fields, {}),
        'chapter record': read(SF.CHAPTER_SCHEMA),
        'story so far (condensed)': read(SF.CONDENSED_SCHEMA),
        'arc record': read(SF.ARC_SCHEMA),
        'carry over synopsis': read(SYNOPSIS_SCHEMA),
        'catch-up map': read(MAP_SCHEMA),
        'dice judgment (decide)': read(DICE.schema),
        'aside judgment': read(ASIDE.schema),
        'dice attempts': read(judgeSchema()),
        'dice turn': read(DICE_TURN.schema),
        'behavior entries': read(DRAFT_SCHEMA),
        'tidy': read(TIDY_SCHEMA),
        'stat sheets': read(sheetSchema()),
        'story outline': read(OUTLINE_SCHEMA),
    };
}

test('null in an optional field reads as empty; null in a required field is still an error', () => {
    const schema = { type: 'object', required: ['name'], properties: {
        name: { type: 'string' }, mind: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } },
        level: { type: 'integer' }, mood: { type: 'string', enum: ['calm', 'tense'] }, where: { type: 'object', properties: {} },
        note: { type: ['string', 'null'] } } };
    const value = emptyNulls({ name: 'Ada', mind: null, tags: null, level: null, mood: null, where: null, note: null }, schema);
    assert.deepEqual(value, { name: 'Ada', mind: '', tags: [], note: null });
    assert.equal(schemaAnswerProblem(value, schema), '');
    assert.equal(schemaAnswerProblem({ name: null }, schema), 'answer.name should be string');
});

test('every schema in src takes nulls in its optional fields and still refuses a null in a required one', async () => {
    const forms = await readForms();
    assert.ok(Object.keys(forms).length >= 16);
    let strictChecked = 0;
    for (const [name, schema] of Object.entries(forms)) {
        const answer = sample(schema);
        const { value, problem } = readSchemaAnswer(JSON.stringify(answer), { value: schema });
        assert.equal(problem, '', `${name}: an answer with every optional field null reads`);
        assert.deepEqual(nullsLeft(value, schema), [], `${name}: no null left where the schema takes none`);
        const at = requiredString(schema);
        if (!at) continue;
        const broken = structuredClone(answer);
        let holder = broken;
        for (const key of at.slice(0, -1)) holder = holder[key];
        holder[at.at(-1)] = null;
        assert.match(readSchemaAnswer(JSON.stringify(broken), { value: schema }).problem, /should be string/, `${name}: a null in required ${at.join('.')} fails`);
        strictChecked++;
    }
    assert.ok(strictChecked >= 8, `a required string was found in only ${strictChecked} schemas`);
});

test('B71: a null time cue inside the batch time list files, in the capture call and inside a chapter close', async () => {
    const capture = await import('../src/memory/capture.js');
    const SF = await import('../src/memory/story-so-far.js');
    const fields = [];
    const sent = capture.captureSchema(fields, { batch: true });
    const item = sent.properties.time.items;
    assert.deepEqual(item.properties.cue.type, ['string', 'null'], 'the providers are told the cue takes null');
    assert.deepEqual(item.properties.elapsed.type, 'integer', 'elapsed stays required and takes no null');
    assert.deepEqual(capture.captureSchema(fields, {}).properties.time.properties.cue.type, ['string', 'null']);
    const answer = { decisions: { durable_change: false, scene_ended: false, out_of_character: false },
        time: [{ exchange: 1, elapsed: 5, cue: null }, { exchange: 2, elapsed: 30, cue: 'half an hour later' }], ops: [] };
    const schema = { value: sent, read: capture.captureReadSchema(fields, { batch: true }) };
    const read = readSchemaAnswer(JSON.stringify(answer), schema);
    assert.equal(read.problem, '', 'the live-pass answer.time[0].cue: null reads');
    assert.equal(capture.elapsedOf(read.value.time[0], 'prose').source, 'default', 'a reply with no stated time keeps the default minutes');
    // A null elapsed (required) is still an error, at the same depth.
    const broken = structuredClone(answer);
    broken.time[0].elapsed = null;
    assert.match(readSchemaAnswer(JSON.stringify(broken), schema).problem, /answer\.time\[0\]\.elapsed should be integer/);
    // The chapter close carries the same capture part; its time cue reads the same way.
    const remainder = capture.chapterWithCapture({ request: { system: 'You keep the records of a roleplay story. x\nrules', user: 'u', schema: sent, read: schema.read } });
    const chapterSchema = remainder.schema(SF.CHAPTER_SCHEMA);
    const read2 = schemaAnswerProblem({ ...sampleChapter(SF.CHAPTER_SCHEMA), capture: structuredClone(answer) }, chapterSchema.read);
    assert.equal(read2, '');
});

function sampleChapter(schema) { return sample(schema?.read || schema?.value || schema); }

test('the live-pass answer with mind: null files', async () => {
    const capture = await import('../src/memory/capture.js');
    const fields = [{ key: 'characters.mind', card: 'characters', section: 'inner', field: 'mind', label: 'Mind', type: 'text' }];
    assert.equal(capture.captureReadSchema(fields, {}).properties.state.properties.characters.items.properties.mind.type, 'string');
    const schema = { value: capture.captureSchema(fields, {}), read: capture.captureReadSchema(fields, {}) };
    const text = JSON.stringify({ decisions: { durable_change: false, scene_ended: false, out_of_character: false }, time: { elapsed: 5, cue: '' }, ops: [],
        state: { characters: [{ name: 'Maeve', mind: null }] } });
    const { problem, value } = readSchemaAnswer(text, schema);
    assert.equal(problem, '');
    assert.equal(value.state.characters[0].mind, '', 'stored as empty');
    const required = text.replace('"name":"Maeve"', '"name":null');
    assert.match(readSchemaAnswer(required, schema).problem, /answer\.state\.characters\[0\]\.name should be string/);
});
