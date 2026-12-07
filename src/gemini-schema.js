// B65: the schema Google AI Studio and Vertex AI accept. Gemini's generationConfig.responseSchema and a function
// declaration's parameters take the OpenAPI subset of JSON Schema: one type per schema, nullable in place of a null type,
// enum values as strings, and none of additionalProperties, $schema, $id, title, default, examples, strict, const or $ref.
// SillyTavern's makersuite path (src/endpoints/backends/chat-completions.js sendMakerSuiteRequest) passes json_schema.value
// through unchanged unless the request carries responseSchema, so the extension sends this converted copy beside it.

/** The chat completion sources that send to Gemini, by every spelling a saved profile or a route may carry. */
const GEMINI_SOURCES = Object.freeze({ google: 'makersuite', makersuite: 'makersuite', vertexai: 'vertexai' });

/** The SillyTavern source for a Gemini route ('makersuite' or 'vertexai'), or '' for any other source. */
export function geminiSource(source) {
    return GEMINI_SOURCES[String(source ?? '').trim().toLowerCase()] || '';
}

/**
 * Whether a model id names a Gemini or Gemma model that Google serves, whatever source carries it: an id with "gemini"
 * or a "google/" prefix (NanoGPT, OpenRouter, a Custom relay), or "gemma" on a Google source.
 */
export function geminiModel(model, source = '') {
    const id = String(model ?? '').trim().toLowerCase();
    if (!id) return false;
    if (id.includes('gemini') || id.startsWith('google/')) return true;
    return id.includes('gemma') && !!geminiSource(source);
}

/**
 * Whether a failed structured request reads as the provider refusing the schema: a Gemini or OpenAI validation message
 * naming the schema, Google's refusal of JSON mode or function calling for a model that has neither (Gemma on Google AI
 * Studio), or a bare 400 (SillyTavern passes only the status text of an OpenAI-compatible error on).
 */
export function schemaRejected(message) {
    const text = String(message ?? '');
    if (/response_schema|responseSchema|additionalProperties|Unknown name|Invalid JSON payload|json_schema|response_format/i.test(text)) return true;
    if (/\b(?:JSON mode|function calling|tool use|controlled generation) is not (?:enabled|supported)\b/i.test(text)) return true;
    return /^400 Bad Request$/i.test(text.trim());
}

// The keys Gemini's Schema reads. Every other key is left out of the copy.
export const GEMINI_KEYS = Object.freeze(['type', 'format', 'description', 'nullable', 'enum', 'properties', 'required', 'items',
    'minItems', 'maxItems', 'minimum', 'maximum', 'propertyOrdering', 'anyOf']);
const SCALAR_FORMAT = new Set(['string', 'number', 'integer']);

/** Read a local reference such as #/$defs/step or #/definitions/step from the root schema. */
function resolveRef(ref, root) {
    if (!ref.startsWith('#')) throw new Error(`Gemini cannot follow the external schema reference ${ref}.`);
    let node = root;
    for (const part of ref.slice(1).split('/').filter(Boolean)) {
        const key = decodeURIComponent(part).replace(/~1/g, '/').replace(/~0/g, '~');
        node = node && typeof node === 'object' ? node[key] : undefined;
    }
    if (!node || typeof node !== 'object') throw new Error(`The schema reference ${ref} points at nothing.`);
    return node;
}

/** One schema node with its local reference inlined: the referenced schema, then the node's own keys over it. */
function inline(node, root, trail) {
    if (typeof node?.$ref !== 'string') return { node, trail };
    if (trail.includes(node.$ref)) throw new Error(`Gemini cannot express the recursive schema reference ${node.$ref}.`);
    const { $ref, ...own } = node;
    const target = inline(resolveRef($ref, root), root, [...trail, $ref]);
    return { node: { ...target.node, ...own }, trail: target.trail };
}

const kindOf = node => node.properties ? 'object' : node.items ? 'array' : Array.isArray(node.enum) || 'const' in node ? 'string' : '';

/** The schema for one of the node's types, with only the keys that type uses. */
function oneType(type, node, values, nullable, root, trail, described = true) {
    const out = type ? { type } : {};
    if (node.description !== undefined && described) out.description = String(node.description);
    if (node.format !== undefined && SCALAR_FORMAT.has(type)) out.format = String(node.format);
    if (type === 'object') {
        const properties = node.properties && typeof node.properties === 'object' ? node.properties : {};
        const keys = Object.keys(properties);
        if (keys.length) {
            out.properties = Object.fromEntries(keys.map(key => [key, convert(properties[key], root, trail)]));
            // Gemini answers in alphabetical order unless told otherwise; the order the schema was written in is kept.
            const order = Array.isArray(node.propertyOrdering) ? node.propertyOrdering.filter(key => keys.includes(key)) : [];
            out.propertyOrdering = order.length ? [...order, ...keys.filter(key => !order.includes(key))] : keys;
        }
        const required = (Array.isArray(node.required) ? node.required : []).filter(key => keys.includes(key));
        if (required.length) out.required = [...new Set(required)];
    }
    if (type === 'array') {
        const items = Array.isArray(node.items) ? node.items[0] : node.items;
        out.items = items && typeof items === 'object' ? convert(items, root, trail) : { type: 'string' };
        for (const key of ['minItems', 'maxItems']) if (Number.isFinite(Number(node[key])) && node[key] !== null) out[key] = Number(node[key]);
    }
    if (type === 'number' || type === 'integer') {
        for (const key of ['minimum', 'maximum']) if (Number.isFinite(Number(node[key])) && node[key] !== null) out[key] = Number(node[key]);
        // Gemini's enum holds strings only, so a list of allowed numbers keeps its range; the code that reads the answer
        // already clamps or rejects a number outside the list.
        const numbers = (values || []).map(Number).filter(Number.isFinite);
        if (numbers.length) {
            if (out.minimum === undefined) out.minimum = Math.min(...numbers);
            if (out.maximum === undefined) out.maximum = Math.max(...numbers);
        }
    }
    if ((type === 'string' || !type) && values?.length) out.enum = values.map(String);
    if (nullable) out.nullable = true;
    return out;
}

function convert(input, root, trail = []) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return { type: 'string' };
    const { node, trail: path } = inline(input, root, trail);
    const listed = [].concat(node.type ?? []).map(String);
    let nullable = node.nullable === true || listed.includes('null');
    let values = Array.isArray(node.enum) ? node.enum : 'const' in node ? [node.const] : null;
    if (values) {
        if (values.includes(null)) nullable = true;
        values = values.filter(value => value !== null);
    }
    const branches = node.anyOf || node.oneOf;
    if (Array.isArray(branches) && branches.length) {
        const kept = [];
        for (const branch of branches) {
            const resolved = inline(branch, root, path).node;
            if ([].concat(resolved?.type ?? []).every(type => type === 'null') && resolved?.type !== undefined) { nullable = true; continue; }
            kept.push(convert(resolved, root, path));
        }
        const out = {};
        if (node.description !== undefined) out.description = String(node.description);
        out.anyOf = nullable ? kept.map(branch => ({ ...branch, nullable: true })) : kept;
        return kept.length === 1 ? { ...(out.description ? { description: out.description } : {}), ...out.anyOf[0] } : out;
    }
    const types = listed.filter(type => type !== 'null');
    if (types.length > 1) {
        const out = {};
        if (node.description !== undefined) out.description = String(node.description);
        out.anyOf = types.map(type => oneType(type, node, values, nullable, root, path, false));
        return out;
    }
    return oneType(types[0] || kindOf(node), node, values, nullable, root, path);
}

/**
 * A copy of a JSON schema in the form Gemini accepts. Keeps type, format, description, nullable, enum, properties,
 * required, items, minItems, maxItems, minimum, maximum, propertyOrdering and anyOf; a [X, "null"] type becomes X with
 * nullable, several types become anyOf, const becomes a one-item enum, local $ref and $defs are inlined. The original
 * is never changed.
 */
export function geminiSchema(schema) {
    if (!schema || typeof schema !== 'object') return schema;
    return convert(schema, schema);
}
