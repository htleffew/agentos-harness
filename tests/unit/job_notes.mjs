import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JOB_NOTES, TIER_NOTES } from '../../src/ui/job-notes.js';

const routing = readFileSync(new URL('../../src/routing.js', import.meta.url), 'utf8');
const block = routing.slice(routing.indexOf('export const JOBS = Object.freeze({'), routing.indexOf('});', routing.indexOf('export const JOBS = Object.freeze({')));
const jobs = [...block.matchAll(/^\s{4}(\w+): \{ label: '[^']+', tier: '(\w+)'/gm)].map(m => ({ id: m[1], tier: m[2] }));

test('every background job says what it does, and every tier says the model it suits', () => {
    assert.ok(jobs.length >= 13);
    assert.deepEqual(Object.keys(JOB_NOTES).sort(), jobs.map(job => job.id).sort());
    for (const job of jobs) {
        assert.ok(JOB_NOTES[job.id].length > 20, job.id);
        assert.ok(TIER_NOTES[job.tier], job.tier);
    }
});

test('the job card shows the note under the job name', () => {
    const page = readFileSync(new URL('../../src/ui/background-jobs.js', import.meta.url), 'utf8');
    assert.match(page, /ri-job-what' \}, JOB_NOTES\[jobId\]/);
    assert.doesNotMatch(page, /\} tier`/);
});
