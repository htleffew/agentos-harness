import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// goals() runs on every draw of the Goal page and before each request. When it copied the tasks, the page's Remove,
// Edit and tick held copies that were no longer in the saved list, and nothing they did was kept.
test('goals() tidies the tasks in place, so the page acts on the saved list', () => {
    const source = readFileSync(new URL('../../src/goals.js', import.meta.url), 'utf8');
    const body = source.slice(source.indexOf('export function goals()'), source.indexOf('export function saveGoals()'));
    assert.doesNotMatch(body, /\.map\(\s*t\s*=>\s*\(\{\s*\.\.\.t/, 'goals() must not copy the tasks');
    assert.match(body, /for \(const t of g\[list\]\) \{ t\.id = /);
});

test('Remove on the Goal page finds the task in the saved list', () => {
    const page = readFileSync(new URL('../../src/ui/goals.js', import.meta.url), 'utf8');
    assert.match(page, /const index=g\[key\]\.indexOf\(t\);/);
});

test('the Goal page offers no Move up or Move down, since a task is picked at random', () => {
    const page = readFileSync(new URL('../../src/ui/goals.js', import.meta.url), 'utf8');
    assert.doesNotMatch(page, /Move up|Move down/);
});
