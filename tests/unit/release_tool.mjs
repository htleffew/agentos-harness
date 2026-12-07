// B90: the release tool ships the tracked source tree to the public branch.
// Covers the dry-run include and exclude lists, the exact bytes of a binary
// asset, and the absence of docs/ and AGENTS.md from the publish commit.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const script = join(root, 'docs/ux-overhaul/tools/release.py');
const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const pythonReady = spawnSync(python, ['--version']).status === 0;
const skip = pythonReady ? false : 'python is not on PATH; set PYTHON to run the release tool tests';

const fixture = mkdtempSync(join(tmpdir(), 'ri-release-test-'));
const remote = join(fixture, 'remote.git');
const dev = join(fixture, 'dev');
const binary = Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x0d, 0x0a, 0x1a, 0x0a, 0xff, 0x00, 0x7f]);

function git(args, cwd = dev) {
    const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
    assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
    return result.stdout.trim();
}

function run(args) {
    const result = spawnSync(python, [join(dev, 'docs/ux-overhaul/tools/release.py'), ...args], {
        cwd: dev,
        encoding: 'utf8',
    });
    return { status: result.status, out: `${result.stdout}${result.stderr}` };
}

function write(relative, contents) {
    const path = join(dev, relative);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, contents);
}

// Fixture: a dev commit with text, a binary, and the internal files that never ship,
// and a public branch that carries one file the dev tree has since dropped.
function buildFixture() {
    mkdirSync(dev, { recursive: true });
    git(['init', '-q', '-b', 'main', dev], fixture);
    git(['config', 'user.email', 'release@example.com']);
    git(['config', 'user.name', 'Release Test']);
    git(['config', 'core.autocrlf', 'false']);
    git(['init', '-q', '--bare', remote], fixture);
    git(['remote', 'add', 'origin', remote]);

    write('src/app.js', 'export const one = 1;\r\nexport const two = 2;\r\n');
    write('vendor/litert-lm/model.wasm.gz', binary);
    write('AGENTS.md', '# Internal only\n');
    mkdirSync(join(dev, 'docs/ux-overhaul/tools'), { recursive: true });
    copyFileSync(script, join(dev, 'docs/ux-overhaul/tools/release.py'));
    write('docs/ux-overhaul/BOARD.md', '# Board\n');
    write('presets/Roleplay Instructions V10.json', '{"name":"companion"}\n');
    write('index.js', 'export {};\n');
    write('style.css', 'body { color: #111; }\n');
    write('README.md', '# Guide\n\nNo internal links.\n');
    write('manifest.json', '{\n    "display_name": "Roleplay Instructions",\n    "version": "1.0.0"\n}\n');
    write('assets/help/page.md', '# Help\n');
    write('CHANGELOG.md', '# Changelog\n\n## Unreleased\n- The next change.\n\n## 1.0.0\n- The first release.\n\n## Dev entries, filed without version headings\n- A note only the dev branch keeps.\n');
    write('src/stable.js', Array.from({ length: 20 }, (_, i) => `export const value${i} = ${i};`).join('\n') + '\n');

    git(['add', '-A']);
    git(['commit', '-q', '-m', 'feat: fixture source']);
    git(['push', '-q', 'origin', 'main']);

    git(['checkout', '-q', '-b', 'public']);
    write('tests/old.js', '// left behind on the public branch\n');
    write('src/removed.js', 'export const gone = true;\n');
    git(['add', '-A']);
    git(['mv', 'src/stable.js', 'src/renamed-public.js']);
    git(['commit', '-q', '-m', 'chore: public branch state']);
    git(['push', '-q', 'origin', 'public']);
    git(['checkout', '-q', 'main']);
    git(['fetch', '-q', 'origin']);
}

if (pythonReady) buildFixture();

after(() => rmSync(fixture, { recursive: true, force: true }));


test('dry run lists the shipped files, the internal files and the deletions', { skip }, () => {
    const { status, out } = run(['--dry-run', '--source-ref', 'main', '--target-branch', 'public']);
    assert.equal(status, 0, out);
    for (const path of ['src/app.js', 'vendor/litert-lm/model.wasm.gz', 'presets/Roleplay Instructions V10.json', 'assets/help/page.md', 'index.js', 'style.css', 'README.md', 'CHANGELOG.md', 'manifest.json']) {
        assert.match(out, new RegExp(`^include ${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'), `${path} is included`);
    }
    assert.match(out, /^exclude AGENTS\.md$/m);
    assert.match(out, /^excluded \d+ files under docs\/$/m);
    assert.doesNotMatch(out, /^include .*AGENTS\.md/m);
    assert.doesNotMatch(out, /^include docs\//m);
    assert.match(out, /^delete src\/removed\.js$/m);
    assert.match(out, /^delete tests\/old\.js$/m);
    assert.match(out, /^rename src\/renamed-public\.js -> src\/stable\.js$/m);
    assert.match(out, /^version 1\.0\.0$/m);
});

test('publish keeps binary bytes, normalizes text, sets the version and holds back docs', { skip }, () => {
    const { status, out } = run(['--version', '2.0.0', '--source-ref', 'main', '--target-branch', 'public']);
    assert.equal(status, 0, out);
    const commit = out.match(/^commit ([0-9a-f]{40})$/m)?.[1];
    assert.ok(commit, `the publish commit is reported: ${out}`);

    const publishFiles = git(['ls-tree', '-r', '--name-only', commit]).split('\n');
    assert.ok(!publishFiles.includes('AGENTS.md'), 'AGENTS.md stays out');
    assert.ok(!publishFiles.some(path => path.startsWith('docs/')), 'docs/ stays out');
    assert.ok(!publishFiles.includes('src/removed.js'), 'the dropped public file is deleted');
    assert.ok(!publishFiles.includes('tests/old.js'), 'the stale public test is deleted');

    const bytes = spawnSync('git', ['show', `${commit}:vendor/litert-lm/model.wasm.gz`], { cwd: dev });
    assert.equal(bytes.status, 0, 'the binary is readable in the publish commit');
    assert.deepEqual([...bytes.stdout], [...binary], 'the binary asset keeps its exact bytes');

    const text = git(['show', `${commit}:src/app.js`]);
    assert.ok(!text.includes('\r'), 'text files are stored with LF line endings');
    assert.equal(text, 'export const one = 1;\nexport const two = 2;');

    const manifest = JSON.parse(git(['show', `${commit}:manifest.json`]));
    assert.equal(manifest.version, '2.0.0');

    const changelog = git(['show', `${commit}:CHANGELOG.md`]);
    assert.match(changelog, /^## 2\.0\.0$/m, 'Unreleased becomes the release heading');
    assert.doesNotMatch(changelog, /^## Unreleased$/m);
    assert.doesNotMatch(changelog, /Dev entries, filed without version headings/, 'the dev-only block is not published');
    assert.match(changelog, /^## 1\.0\.0$/m, 'released history is kept');

    const worktrees = git(['worktree', 'list', '--porcelain']).split('\n').filter(line => line.startsWith('worktree '));
    assert.equal(worktrees.length, 1, 'the temporary publish worktree is removed');
});

test('a publish stops while the changelog still has an Unreleased heading', { skip }, () => {
    const { status, out } = run(['--source-ref', 'main', '--target-branch', 'public']);
    assert.notEqual(status, 0);
    assert.match(out, /Unreleased heading/);
    const worktrees = git(['worktree', 'list', '--porcelain']).split('\n').filter(line => line.startsWith('worktree '));
    assert.equal(worktrees.length, 1, 'the refused run removes its worktree too');
});

test('a dry run leaves the repository untouched', { skip }, () => {
    const before = git(['rev-parse', 'refs/remotes/origin/public']);
    const { status } = run(['--dry-run', '--source-ref', 'main', '--target-branch', 'public']);
    assert.equal(status, 0);
    assert.equal(git(['rev-parse', 'refs/remotes/origin/public']), before);
    assert.equal(git(['status', '--porcelain']), '', 'the working tree stays clean');
});

test('the tool refuses a version that is not X.Y.Z', { skip }, () => {
    const { status, out } = run(['--dry-run', '--version', 'v2']);
    assert.notEqual(status, 0);
    assert.match(out, /--version needs X\.Y\.Z/);
});
