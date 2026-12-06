// B89: the on-phone model runtime ships in vendor/litert-lm/ with pinned hashes, and its gzipped wasm expands to the
// pinned bytes. Keeps the runtime inside the extension (no CDN at run time) and catches a corrupted copy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const vendor = join(root, 'vendor', 'litert-lm');
const manifest = JSON.parse(readFileSync(join(vendor, 'MANIFEST.json'), 'utf8'));
const sha = buf => createHash('sha256').update(buf).digest('hex');

test('the litert runtime is Apache-2.0 and pinned to 0.19.0', () => {
    assert.equal(manifest.library.name, '@litert-lm/core');
    assert.equal(manifest.library.version, '0.19.0');
    assert.equal(manifest.library.license, 'Apache-2.0');
    assert.ok(manifest.files.some(file => /licen[cs]e/i.test(file.path)), 'the licence ships with the runtime');
});

test('every litert file matches its pinned size and hash, and stays under 10 MB', () => {
    for (const file of manifest.files) {
        const path = join(root, 'vendor', file.path);
        const bytes = readFileSync(path);
        assert.equal(bytes.length, file.bytes, `${file.path} size`);
        assert.equal(sha(bytes), file.sha256, `${file.path} hash`);
        assert.ok(statSync(path).size < 10 * 1024 * 1024, `${file.path} is under the repository 10 MB file limit`);
    }
});

test('the gzipped wasm expands to a WebAssembly module at the pinned bytes', () => {
    const wasm = manifest.files.filter(file => file.path.endsWith('.wasm.gz'));
    assert.ok(wasm.length >= 1, 'the vendored wasm is present');
    for (const file of wasm) {
        const bytes = gunzipSync(readFileSync(join(root, 'vendor', file.path)));
        assert.equal(bytes.length, file.uncompressedBytes, `${file.path} expands to its size`);
        assert.equal(sha(bytes), file.uncompressedSha256, `${file.path} expands to its hash`);
        assert.deepEqual([...bytes.slice(0, 4)], [0x00, 0x61, 0x73, 0x6d], `${file.path} is a WebAssembly module`);
    }
});

test('the core ESM loads wasm-utils locally and names no CDN', () => {
    const core = readFileSync(join(vendor, 'core.js'), 'utf8');
    assert.ok(core.includes('./wasm-utils.js'), 'the wasm-utils import points at the local copy');
    assert.ok(!/cdn\.jsdelivr|unpkg|cdnjs/i.test(core), 'no library comes from a CDN at run time');
});
