// IG8 item 8, wildcards (her ruling of 29 November): a template or a prompt may name a wildcard as __name__. The builder
// fills it from wildcard lists, one option per line, picking by seed so the same seed gives the same pick, and returns
// each pick for the receipt. The filled prompt then gets the same warnings as any prompt (promptWarnings in prompt-builder.js).
// Lists come in as an argument: { name: [option, ...] }, from parseWildcards() over a file's text, or from
// loadWildcardFolder(folder) on the desktop (the desk keeps its .txt files in its own folder; no path is fixed here).

export const WILDCARD_RE = /__([A-Za-z0-9][A-Za-z0-9_-]*?)__/g;
const MAX_DEPTH = 4;

/** Options from a wildcard file's text: one per line, blank lines and lines starting with # left out. */
export function parseWildcards(text) {
    return String(text ?? '').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
}

/** Lists from { name: fileText }. A name is the file name without .txt. */
export function wildcardsFromTexts(texts) {
    return Object.fromEntries(Object.entries(texts || {}).map(([name, text]) => [name.replace(/\.txt$/i, ''), parseWildcards(text)]));
}

/** Every .txt file in a folder as a list (Node only, for the desk and the desktop scripts). */
export async function loadWildcardFolder(folder) {
    const { readdir, readFile } = await import('node:fs/promises');
    const { join } = await import('node:path');
    const out = {};
    for (const f of await readdir(folder)) {
        if (/\.txt$/i.test(f)) out[f.replace(/\.txt$/i, '')] = parseWildcards(await readFile(join(folder, f), 'utf8'));
    }
    return out;
}

/** The wildcard names a text uses, in order of first use. */
export function wildcardNames(text) {
    return [...new Set([...String(text ?? '').matchAll(WILDCARD_RE)].map(m => m[1]))];
}

// FNV-1a over the seed, the wildcard name and its place in the prompt, so the pick follows the seed alone.
function hash(s) {
    let h = 0x811c9dc5;
    for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
    return h;
}

/**
 * Fill every __name__ in a text. The nth use of a name picks lists[name][hash(seed, name, n) % length]; an option may
 * name another wildcard (up to four deep). Throws on an unknown or empty list, a missing seed, or a loop.
 * Returns { text, picks: [{ name, index, pick }] } in the order the picks were made.
 */
export function fillWildcards(text, lists = {}, seed = null) {
    const picks = [];
    const used = {};
    const fill = (s, depth, chain) => s.replace(WILDCARD_RE, (_, name) => {
        if (chain.includes(name)) throw new Error(`Wildcard __${name}__ names itself through ${chain.join(', ')}.`);
        if (depth >= MAX_DEPTH) throw new Error(`Wildcards nest more than ${MAX_DEPTH} deep at __${name}__.`);
        const list = lists?.[name];
        if (!Array.isArray(list)) throw new Error(`There is no wildcard list "${name}".`);
        if (!list.length) throw new Error(`The wildcard list "${name}" has no options.`);
        if (seed === null || seed === undefined || !Number.isFinite(Number(seed))) throw new Error(`The prompt uses __${name}__, so it needs a seed to pick by.`);
        const n = used[name] = (used[name] ?? -1) + 1;
        const index = hash(`${Number(seed)}:${name}:${n}`) % list.length;
        picks.push({ name, index, pick: list[index] });
        return fill(String(list[index]), depth + 1, [...chain, name]);
    });
    return { text: fill(String(text ?? ''), 0, []), picks };
}
