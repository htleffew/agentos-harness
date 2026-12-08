// Every name a file uses from a module it imports has to be in that import. A whole import line was once dropped from
// src/ui/v10.js while its names were still in use, and the menu went blank the moment a chat was open: a page that is
// only drawn with a chat was the first to touch one. node --check cannot see this, so this file reads the sources.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const SRC = path.resolve(import.meta.dirname, '../../src');
const files = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(path.join(dir, entry.name))
    : entry.name.endsWith('.js') ? [path.join(dir, entry.name)] : []);
const exportsOf = source => new Set([...source.matchAll(/export\s+(?:async\s+)?(?:const|let|function\*?|class)\s+([A-Za-z_$][\w$]*)/g)].map(m => m[1]));
const IMPORT = /import\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/gs;
const declared = (source, name) => new RegExp(`(?:const|let|var|function\\*?|class)\\s+${name.replace(/\$/g, '\\$')}\\b|[,{(]\\s*${name.replace(/\$/g, '\\$')}\\s*[,})=]`).test(source);

test('a name used from an imported module is in its import list', () => {
    const missing = [];
    for (const file of files(SRC)) {
        const source = fs.readFileSync(file, 'utf8');
        const imported = new Set();
        const modules = [];
        for (const [, list, from] of source.matchAll(IMPORT)) {
            for (const part of list.split(',')) { const name = part.trim().split(/\s+as\s+/).pop(); if (name) imported.add(name); }
            if (from.startsWith('.')) modules.push(path.resolve(path.dirname(file), from));
        }
        const body = source.replace(IMPORT, '').replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(['"`])(?:\\.|(?!\1)[^\\])*\1/g, "''");
        for (const module of modules) {
            if (!fs.existsSync(module)) continue;
            for (const name of exportsOf(fs.readFileSync(module, 'utf8'))) {
                // Constants in capitals are the names nothing else in a file is likely to share.
                if (!/^[A-Z][A-Z0-9_]{2,}$/.test(name) || imported.has(name) || declared(source, name)) continue;
                if (new RegExp(`(?<![\\w$.])${name}(?![\\w$])`).test(body)) missing.push(`${path.relative(SRC, file)} uses ${name} from ${path.relative(SRC, module)}`);
            }
        }
    }
    assert.deepEqual(missing, []);
});

// The same change left startEventSeeds reading `upkeep` from a helper that no longer returned it.
test('a name taken from a file\'s own host() helper is one the helper returns', () => {
    const missing = [];
    for (const file of files(SRC)) {
        const source = fs.readFileSync(file, 'utf8');
        const made = source.match(/\bH\s*=\s*\{([^}]*)\}/);
        if (!made || !/async function host\(\)/.test(source)) continue;
        const given = new Set(made[1].split(',').map(part => part.trim().split(':')[0].trim()).filter(Boolean));
        for (const [, list] of source.matchAll(/const\s*\{([^}]*)\}\s*=\s*await host\(\)/g)) {
            for (const part of list.split(',')) { const name = part.trim().split(':')[0].trim(); if (name && !given.has(name)) missing.push(`${path.relative(SRC, file)} takes ${name} from host()`); }
        }
    }
    assert.deepEqual(missing, []);
});

// W4-Wrap: the excluded badges and the memory slash commands are started from index.js, so a lane that lands their
// module without the startup call leaves the feature dark. Each import and its one startup call are read here.
test('index.js starts the excluded badges and the memory slash commands', () => {
    const index = fs.readFileSync(path.resolve(SRC, '../index.js'), 'utf8');
    for (const [name, file, call] of [
        ['startExcludedBadges', './src/ui/chat-excluded.js', /try \{ startExcludedBadges\(\); \} catch/],
        ['registerMemorySlashCommands', './src/ui/slash-commands.js', /try \{ registerMemorySlashCommands\(\); \} catch/],
    ]) {
        assert.match(index, new RegExp(`import \\{[^}]*\\b${name}\\b[^}]*\\} from '${file.replace('.', '\\.')}'`), `${name} is imported from ${file}`);
        assert.match(index, call, `${name} is called once at startup inside try/catch`);
        const module = fs.readFileSync(path.resolve(SRC, file.replace('./src/', '')), 'utf8');
        assert.match(module, new RegExp(`export\\s+(?:async\\s+)?function\\s+${name}\\b`), `${file} exports ${name}`);
    }
    assert.equal([...index.matchAll(/startExcludedBadges\(\)/g)].length, 1, 'the badges start once');
    assert.equal([...index.matchAll(/registerMemorySlashCommands\(\)/g)].length, 1, 'the commands register once');
});
