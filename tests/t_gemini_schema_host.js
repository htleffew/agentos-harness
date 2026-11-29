// B65 browser suite: a structured call on a Google AI Studio connection profile, through a real SillyTavern 1.19 host.
//   1. A saved profile with api 'google' and one with api 'makersuite', each pointed at the mock through a reverse proxy,
//      send the capture schema: the body SillyTavern posts to Gemini carries generationConfig.responseSchema with no
//      additionalProperties, no list-valued type and every required field, and the JSON mime type.
//   2. A forced tool on the same profile reaches Gemini as a function declaration whose parameters are converted.
//   3. A Custom (OpenAI-compatible) profile on the mock still sends its schema unchanged in response_format.
//   4. With the mock answering an error (mode.error), the route log carries the provider's words: Google's own message on
//      the Gemini profile, "400 Bad Request" and "401 Unauthorized" on the Custom profile (SillyTavern keeps only the
//      status text of an OpenAI-compatible error), and never the bare "API request failed".
//   5. A Custom relay profile with model google/gemini-3-flash sends the Gemini-safe schema with strict off.
//   6. A relay that refuses additionalProperties (mode.rejectSchema) on an unknown model gets the schema as written, then
//      the Gemini-safe schema, and the form that worked is kept and goes first next time.
//   7. A relay that refuses every response_format gets the schema in the prompt; refused requests count in the stats.
// Vertex AI needs a key or a service account before SillyTavern sends anything, so it is covered by tests/t_gemini_schema.js.
// Run with the host variables of tests/README.md. No real model: every profile here points at the mock.
const assert = require('node:assert/strict');
const L = require('./lib.js');

const B = L.BASE;
const MOCK = `http://127.0.0.1:${Number(process.env.RI_MOCK_PORT || 8124)}`;
const KEEP = new Set(['type', 'format', 'description', 'nullable', 'enum', 'properties', 'required', 'items', 'minItems', 'maxItems', 'minimum', 'maximum', 'propertyOrdering', 'anyOf']);

/** Every problem Gemini would raise: a key it does not read, a list-valued type, required naming a missing property. */
function refusals(schema, where = 'schema') {
    if (!schema || typeof schema !== 'object') return [];
    const out = [];
    for (const key of Object.keys(schema)) if (!KEEP.has(key)) out.push(`${where}.${key}`);
    if (Array.isArray(schema.type)) out.push(`${where}.type is a list`);
    if (Array.isArray(schema.enum) && schema.enum.some(v => typeof v !== 'string')) out.push(`${where}.enum holds a value that is not a string`);
    for (const key of schema.required || []) if (!schema.properties || !Object.hasOwn(schema.properties, key)) out.push(`${where}.required names ${key}`);
    for (const [key, sub] of Object.entries(schema.properties || {})) out.push(...refusals(sub, `${where}.properties.${key}`));
    if (schema.items) out.push(...refusals(schema.items, `${where}.items`));
    (schema.anyOf || []).forEach((sub, i) => out.push(...refusals(sub, `${where}.anyOf[${i}]`)));
    return out;
}

/** Add the mock as a reverse proxy and three profiles, in memory only (nothing is saved to the host's settings). */
const addProfiles = page => page.evaluate(async MOCK => {
    const O = await import('/scripts/openai.js');
    if (!O.proxies.some(p => p.name === 'ri-b65-mock')) O.proxies.push({ name: 'ri-b65-mock', url: MOCK, password: 'mock-key' });
    const cm = SillyTavern.getContext().extensionSettings.connectionManager;
    cm.profiles = cm.profiles.filter(p => !String(p.id).startsWith('ri-b65-'));
    cm.profiles.push(
        { id: 'ri-b65-google', name: 'B65 Gemini (google)', mode: 'cc', api: 'google', model: 'gemini-mock', proxy: 'ri-b65-mock' },
        { id: 'ri-b65-makersuite', name: 'B65 Gemini (makersuite)', mode: 'cc', api: 'makersuite', model: 'gemini-mock', proxy: 'ri-b65-mock' },
        { id: 'ri-b65-custom', name: 'B65 Custom', mode: 'cc', api: 'custom', model: 'mock-model', 'api-url': `${MOCK}/v1` },
    );
}, MOCK);

const removeProfiles = page => page.evaluate(async () => {
    const O = await import('/scripts/openai.js');
    const at = O.proxies.findIndex(p => p.name === 'ri-b65-mock');
    if (at >= 0) O.proxies.splice(at, 1);
    const cm = SillyTavern.getContext().extensionSettings.connectionManager;
    cm.profiles = cm.profiles.filter(p => !String(p.id).startsWith('ri-b65-'));
}).catch(() => {});

/** One structured askFull on a profile with the batch capture schema of every card field. */
const ask = (page, profileId, mode = 'schema') => page.evaluate(async ({ B, profileId, mode }) => {
    const S = await import(`${B}/src/st.js`);
    const C = await import(`${B}/src/memory/capture.js`);
    const { allFields } = await import(`${B}/src/cards/catalog.js`);
    const fields = allFields().map(({ card, section, field, key }) => ({ key, card: card.id, section: section.id, field: field.id, label: field.label, type: field.type }));
    const value = C.captureSchema(fields, { batch: true, suspects: true });
    try {
        const res = await S.askFull({ system: 'Answer with JSON.', user: 'B65 probe.', tokens: 200, profileId, schema: { name: 'capture', value }, mode });
        return { ok: true, text: res.text, source: res.source, value };
    } catch (error) { return { ok: false, error: String(error?.cause?.message || error?.message || error), value }; }
}, { B, profileId, mode });

(async () => {
    L.sync(); L.mode({ gemini: '{"decisions":{"durable_change":false,"scene_ended":false,"out_of_character":false},"time":[],"ops":[]}' }); L.resetLog();
    const { browser, page, errors } = await L.open({ width: 523, height: 900 });
    try {
        await L.setupApi(page);
        const usable = await page.evaluate(async B => (await import(`${B}/src/st.js`)).canUseProfiles(), B);
        assert.ok(usable, 'the host has Connection Manager on');
        await addProfiles(page);

        // 1. Each api spelling of Google AI Studio sends a schema Gemini accepts.
        for (const id of ['ri-b65-google', 'ri-b65-makersuite']) {
            L.resetLog();
            const res = await ask(page, id);
            assert.ok(res.ok, `${id}: ${res.error}`);
            assert.equal(res.source, 'makersuite', `${id}: the profile reads as the makersuite source`);
            assert.deepEqual(JSON.parse(res.text).ops, [], `${id}: the mock's answer came back`);
            const rows = L.requests('all').filter(row => row.gemini);
            assert.equal(rows.length, 1, `${id}: one Gemini request reached the mock`);
            assert.match(rows[0].url, /\/v1beta\/models\/gemini-mock:generateContent/);
            const body = JSON.parse(rows[0].body);
            const config = body.generationConfig;
            assert.equal(config.responseMimeType, 'application/json', `${id}: SillyTavern still sets the JSON mime type`);
            assert.deepEqual(refusals(config.responseSchema), [], `${id}: Gemini refuses nothing in responseSchema`);
            assert.deepEqual([...config.responseSchema.required].sort(), [...res.value.required].sort(), `${id}: the required fields stay`);
            assert.ok(JSON.stringify(res.value).includes('additionalProperties'), 'the schema as written carries additionalProperties');
            console.log(`ok 1 ${id}: responseSchema clean, ${JSON.stringify(config.responseSchema).length} chars`);
        }

        // 2. A forced tool reaches Gemini with converted parameters.
        L.resetLog();
        const tool = await ask(page, 'ri-b65-google', 'tool');
        const toolRow = L.requests('all').find(row => row.gemini);
        assert.ok(toolRow, `the tool request reached the mock (${tool.error || 'answered'})`);
        const toolBody = JSON.parse(toolRow.body);
        const declaration = toolBody.tools?.[0]?.function_declarations?.[0];
        assert.ok(declaration, 'the forced tool is a function declaration');
        assert.equal(declaration.name, 'capture');
        assert.deepEqual(refusals(declaration.parameters), [], 'Gemini refuses nothing in the tool parameters');
        assert.equal(toolBody.generationConfig.responseSchema, undefined, 'a tool call sends no responseSchema');
        console.log('ok 2 forced tool parameters clean');

        // 3. A Custom profile sends the schema as written.
        L.resetLog();
        const custom = await ask(page, 'ri-b65-custom');
        assert.ok(custom.ok, custom.error);
        const customRow = L.requests('all').find(row => !row.gemini);
        const customBody = JSON.parse(customRow.body);
        assert.equal(customBody.responseSchema, undefined);
        assert.deepEqual(customBody.response_format?.json_schema?.schema, custom.value, 'the Custom route sends the schema unchanged');
        console.log('ok 3 Custom profile unchanged');

        // 4. A provider error reaches the route log in the provider's own words, not "API request failed".
        const GEMINI_ERROR = 'Invalid JSON payload received. Unknown name "additionalProperties" at \'generation_config.response_schema.properties[0].value\': Cannot find field.';
        const failed = chain => page.evaluate(async ({ B, chain }) => {
            const R = await import(`${B}/src/routing.js`);
            R.resetRouteHealth();
            const res = await R.runChain(chain, { job: 'capture', system: 'Answer with JSON.', user: 'B65 error probe.', schema: { name: 'probe', value: { type: 'object', required: ['ok'], properties: { ok: { type: 'boolean' } } } }, tokens: 40, background: true, label: 'B65 error probe' });
            return { ok: res.ok, attempts: res.attempts.map(a => ({ outcome: a.outcome, reason: a.reason, receipt: a.receipt })) };
        }, { B, chain });
        L.mode({ error: { status: 400, message: GEMINI_ERROR } });
        const gem = await failed([{ route: 'googleFree', model: 'gemini-mock', profileId: 'ri-b65-google' }]);
        assert.equal(gem.ok, false);
        assert.equal(gem.attempts[0].outcome, 'error');
        assert.ok(gem.attempts[0].reason.startsWith('Invalid JSON payload received. Unknown name "additionalProperties"'), `Gemini reason: ${gem.attempts[0].reason}`);
        assert.ok(!/API request failed/.test(gem.attempts[0].receipt), gem.attempts[0].receipt);
        console.log(`ok 4 ${gem.attempts[0].receipt}`);
        L.mode({ error: { status: 400, message: 'Unknown parameter: responseSchema' } });
        const oai = await failed([{ route: 'nanogpt', model: 'mock-model', profileId: 'ri-b65-custom' }]);
        assert.equal(oai.ok, false);
        // A 400 on a structured request may be a refused schema, so it steps through the forms before it fails.
        assert.equal(oai.attempts[0].reason, '400 Bad Request; retried with the Gemini-safe schema: 400 Bad Request; retried with the schema in the prompt: 400 Bad Request',
            `an OpenAI-compatible error keeps its status: ${oai.attempts[0].reason}`);
        console.log(`ok 4 ${oai.attempts[0].receipt}`);
        L.mode({ error: { status: 401, message: 'Invalid API key' } });
        const auth = await failed([{ route: 'nanogpt', model: 'mock-model', profileId: 'ri-b65-custom' }]);
        assert.equal(auth.attempts[0].reason, '401 Unauthorized');
        L.mode({});

        // 5. By model: a Custom relay serving google/gemini-3-flash gets the Gemini-safe schema with strict off.
        await page.evaluate(MOCK => {
            const cm = SillyTavern.getContext().extensionSettings.connectionManager;
            cm.profiles.push(
                { id: 'ri-b65-relay-gemini', name: 'B65 relay Gemini', mode: 'cc', api: 'custom', model: 'google/gemini-3-flash', 'api-url': `${MOCK}/v1` },
                { id: 'ri-b65-relay-unknown', name: 'B65 relay unknown', mode: 'cc', api: 'custom', model: 'relay/mystery-model', 'api-url': `${MOCK}/v1` },
            );
            delete SillyTavern.getContext().extensionSettings.roleplay_instructions.schemaForms;
        }, MOCK);
        const bodies = () => L.requests('all').filter(row => !row.gemini).map(row => JSON.parse(row.body));
        L.resetLog();
        const relay = await ask(page, 'ri-b65-relay-gemini');
        assert.ok(relay.ok, relay.error);
        const relayFormat = bodies()[0].response_format.json_schema;
        assert.equal(relayFormat.strict, false);
        assert.deepEqual(refusals(relayFormat.schema), [], 'the relay receives the Gemini-safe schema');
        console.log('ok 5 google/gemini-3-flash on a Custom relay: Gemini-safe schema, strict off');

        // 6. A relay that refuses additionalProperties on an unknown model: the schema as written, then the Gemini-safe
        //    one, and the form that worked goes first next time.
        L.mode({ rejectSchema: 'additionalProperties' });
        L.resetLog();
        const ladder = await ask(page, 'ri-b65-relay-unknown');
        assert.ok(ladder.ok, ladder.error);
        let rows = bodies();
        assert.equal(rows.length, 2, 'one refused request and one answered');
        assert.equal(rows[0].response_format.json_schema.strict, true);
        assert.ok(JSON.stringify(rows[0].response_format).includes('additionalProperties'));
        assert.ok(!JSON.stringify(rows[1].response_format).includes('additionalProperties'));
        const kept = await page.evaluate(() => SillyTavern.getContext().extensionSettings.roleplay_instructions.schemaForms);
        assert.equal(kept['ri-b65-relay-unknown|relay/mystery-model'].form, 'gemini');
        L.resetLog();
        await ask(page, 'ri-b65-relay-unknown');
        assert.equal(bodies().length, 1, 'the remembered form goes first');
        console.log('ok 6 refused schema: retried with the Gemini-safe schema and remembered');

        // 7. A relay that refuses every response_format: the schema goes in the prompt.
        L.mode({ rejectSchema: 'any' });
        L.resetLog();
        const prompt = await ask(page, 'ri-b65-relay-unknown');
        assert.ok(prompt.ok, prompt.error);
        rows = bodies();
        assert.equal(rows.length, 2);
        assert.equal(rows[1].response_format, undefined);
        assert.ok(rows[1].messages.some(m => /It matches this JSON schema/.test(String(m.content))), 'the schema is stated in the prompt');
        const stats = await page.evaluate(async B => (await import(`${B}/src/request-stats.js`)).requestEntries().filter(e => e.j === 'schemaRetry').length, B);
        assert.ok(stats >= 2, `refused requests are counted: ${stats}`);
        L.mode({});
        console.log('ok 7 refused response_format: schema in the prompt');

        // SillyTavern logs each error as a console error; those are the expected ones here.
        const bad = errors.filter(e => !/favicon|net::ERR|Invalid JSON payload|Bad Request|Unauthorized|API request failed|status of (400|401|500)/i.test(e));
        assert.deepEqual(bad, [], 'no page errors');
        console.log('PASS t_gemini_schema_host');
    } finally {
        await removeProfiles(page);
        L.mode({});
        await browser.close();
    }
})().catch(error => { console.error(error); process.exit(1); });
