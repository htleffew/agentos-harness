// Writes tests/fixtures/image-requests-third.pinned.json: an FNV-1a hash of every fixture's whole built request and of its
// desk job, as JSON, taken from the builder before IG11 (commit "test(ig11): pin every fixture request"). The point of view
// IG11 adds is left out of the hash, so tests/t_image_pov.js can check that a third-person request is still byte-for-byte
// the request it was. Run with: node tests/fixtures/pin_pov_baseline.mjs
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { deskJob } from '../../src/image/desk-client.js';
import { ALL } from '../image_fixtures.js';

export const fnv = text => {
    let h = 0x811c9dc5;
    for (const ch of text) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, '0');
};

const withoutPov = ({ pov, ...rest }) => rest;

/** The two hashes of one built request: the request itself and the desk job made from it, each without `pov`. */
export function thirdHashes(built) {
    const job = deskJob(built, { seed: 7 });
    return { request: fnv(JSON.stringify(withoutPov(built))), deskJob: fnv(JSON.stringify({ ...job, request: withoutPov(job.request) })) };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
    const out = {};
    for (const [k, r] of Object.entries(ALL)) out[k] = thirdHashes(r);
    writeFileSync(new URL('./image-requests-third.pinned.json', import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
    console.log(`pinned ${Object.keys(out).length} requests`);
}
