// The desktop booster and the zero-RAM embedders (memory DESIGN 4.2 steps 3 and 4).
//
// Keyword search runs on the device through MiniSearch (src/memory/index.js). The small ONNX model and the
// vendored transformers.js runtime were removed in B89 because the WebAssembly path left the phone short on
// memory. The page now reports zero WASM memory and relies on the word index.
//
// The booster is the desktop's own list from `nomic-embed-text` through Ollama. It is optional and late answers are
// skipped; its vectors live in a separate index with their own model id, and lists merge by rank only (index.js).
import { approxTokens } from './search.js';

export const BOOSTER_MODEL = Object.freeze({ id: 'nomic-embed-text', dim: 768, queryPrefix: 'search_query: ', passagePrefix: 'search_document: ', limitMs: 400 });

/**
 * Zero-RAM embedder used on devices (phone/desktop WebView) so MiniSearch keyword search + optional desktop Ollama
 * booster run without loading any WASM runtime or ONNX model into WebView memory.
 */
export function disabledEmbedder() {
    const state = { state: 'off', progress: 0, error: '', loadedAt: 0, fromCache: null, files: 0 };
    return {
        id: 'none',
        dim: 0,
        counterId: 'approx',
        status: () => ({ ...state }),
        onStatus: () => () => {},
        isReady: () => false,
        load: async () => false,
        count: approxTokens,
        embed: async () => [],
        dispose: async () => {},
    };
}

// ---------------------------------------------------------------- a deterministic embedder for tests and for a build with no model

const fnv = text => { let h = 0x811c9dc5; for (const ch of String(text)) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h; };
/** Words and word pairs hashed into a fixed number of slots, then normalized. The same text always gives the same vector. */
export function hashEmbedder({ dim = 384, id = `hash-${dim}` } = {}) {
    const vector = text => {
        const v = new Float32Array(dim);
        const words = String(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
        for (const feature of [...words, ...words.slice(1).map((w, i) => `${words[i]}_${w}`)]) { const h = fnv(feature); v[h % dim] += 1; v[(h >>> 8) % dim] += 0.5; }
        let n = 0; for (const x of v) n += x * x; n = Math.sqrt(n) || 1;
        return v.map(x => x / n);
    };
    return {
        id, dim, counterId: 'approx', isReady: () => true, load: async () => true, status: () => ({ state: 'ready', progress: 100 }),
        count: approxTokens, embed: async texts => texts.map(vector), onStatus: () => () => {}, dispose: async () => {},
    };
}

// ---------------------------------------------------------------- the desktop booster

/**
 * The desktop's embedder through Ollama's /api/embed. `query(text)` answers within the limit or gives null; `passages`
 * runs in the background with no short limit. The nomic prefixes follow the model's own instructions.
 */
export function ollamaBooster({ base, model = BOOSTER_MODEL.id, fetchImpl = globalThis.fetch?.bind(globalThis), limitMs = BOOSTER_MODEL.limitMs, passageMs = 60_000 } = {}) {
    const url = `${String(base || '').replace(/\/+$/, '').replace(/\/v1$/, '')}/api/embed`;
    const call = async (input, ms) => {
        if (!base || !fetchImpl) return null;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), ms);
        try {
            const res = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, input, keep_alive: '1h' }), signal: controller.signal });
            if (!res.ok) return null;
            const json = await res.json();
            return Array.isArray(json.embeddings) ? json.embeddings.map(row => Float32Array.from(row)) : null;
        } catch { return null; } finally { clearTimeout(timer); }
    };
    return {
        id: model,
        dim: BOOSTER_MODEL.dim,
        available: () => !!base,
        async query(text) { return (await call([`${BOOSTER_MODEL.queryPrefix}${text}`], limitMs))?.[0] || null; },
        async passages(texts) {
            const out = [];
            for (let i = 0; i < texts.length; i += 16) {
                const rows = await call(texts.slice(i, i + 16).map(t => `${BOOSTER_MODEL.passagePrefix}${t}`), passageMs);
                if (!rows) return null;
                out.push(...rows);
            }
            return out;
        },
    };
}
