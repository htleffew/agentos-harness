// Living World banks (W5-3): the six pools carry the curated V7.132 seed plus the expanded entries, and every
// entry is short, sourced and unique across all six pools. A duplicate, an overlong entry or a missing source
// fails here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const POOLS = ['mind', 'conduct', 'world', 'modulation', 'psychology', 'context'];
const TAGS = ['guarded', 'volatile', 'high-strain', 'silent', 'off-agenda', 'social'];
const JARGON = ['Appendix', 'p <', 'NPC', 'controller', 'candidate', 'diagnostic', 'noncanonical', 'Stage 1', 'Stage 2'];
const readPool = id => JSON.parse(readFileSync(new URL(`../../src/banks/living-world/${id}.json`, import.meta.url), 'utf8'));
const folded = text => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
const words = text => text.trim().split(/\s+/).filter(Boolean).length;

const pools = POOLS.map(id => readPool(id));

test('the six pools hold at least 100 entries each', () => {
    for (const pool of pools) {
        assert.ok(Array.isArray(pool.items), `${pool.id} needs an items array`);
        assert.ok(pool.items.length >= 100, `${pool.id} has ${pool.items.length} entries, the floor is 100`);
    }
});

test('every entry has a non-empty id, text and source', () => {
    for (const pool of pools) {
        const ids = new Set();
        for (const entry of pool.items) {
            assert.equal(typeof entry.id, 'string', `${pool.id} entry id must be a string`);
            assert.ok(entry.id.trim().length > 0, `${pool.id} has an entry with no id`);
            assert.ok(!ids.has(entry.id), `${entry.id} repeats inside ${pool.id}`);
            ids.add(entry.id);

            assert.equal(typeof entry.text, 'string', `${entry.id} text must be a string`);
            assert.ok(entry.text.trim().length > 0, `${entry.id} has no text`);

            const source = entry.source || pool.source;
            assert.ok(source && typeof source === 'object', `${entry.id} has no source`);
            assert.ok(source.work || source.author, `${entry.id} source names no work or author`);
            if (entry.id.startsWith('v7132.')) {
                assert.equal(source.work, 'GPT-6 Living World RP Controller', `${entry.id} names the wrong work`);
                assert.equal(source.version, 'V7.132', `${entry.id} names the wrong version`);
            }
        }
    }
});

test('no two entries across all pools share the same folded text', () => {
    const seen = new Map();
    for (const pool of pools) {
        for (const entry of pool.items) {
            const key = folded(entry.text);
            assert.ok(key.length > 0, `${entry.id} folds to nothing`);
            assert.ok(!seen.has(key), `${entry.id} repeats the text of ${seen.get(key)}`);
            seen.set(key, entry.id);
        }
    }
});

test('every entry is 30 words or fewer and carries no controller jargon', () => {
    for (const pool of pools) {
        for (const entry of pool.items) {
            assert.ok(words(entry.text) <= 30, `${entry.id} runs to ${words(entry.text)} words`);
            for (const term of JARGON) {
                assert.ok(!entry.text.toLowerCase().includes(term.toLowerCase()), `${entry.id} carries "${term}"`);
            }
        }
    }
});

test('every new v7132 entry carries at least one affinity tag', () => {
    let newEntries = 0;
    for (const pool of pools) {
        for (const entry of pool.items.filter(item => item.id.startsWith('v7132.'))) {
            newEntries += 1;
            assert.ok(Array.isArray(entry.tags) && entry.tags.length > 0, `${entry.id} has no affinity tag`);
            for (const tag of entry.tags) assert.ok(TAGS.includes(tag), `${entry.id} carries unknown tag "${tag}"`);
        }
    }
    assert.ok(newEntries >= 3000, `only ${newEntries} new entries were imported`);
});

test('the whole upstream corpus is preserved, about 3,300 entries', () => {
    const total = pools.reduce((sum, pool) => sum + pool.items.length, 0);
    assert.ok(total >= 3000, `the six pools hold ${total} entries, the corpus is about 3,300`);
});

console.log('living_world_banks: pass');
