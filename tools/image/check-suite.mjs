// Checks an arm of either LoRA suite against the desk's gates, the training config, and the suite's own rules.
// The rows come from bench/lora_suite.py and bench/lora_suite_moss.py, dumped to JSON, so the checked prompts are drawn.
import fs from 'node:fs';
import { limbWarnings, poseWarnings, visualWarnings } from '../lib/visual-check.mjs';

const file = process.env.SUITE_JSON || 'C:/Users/drhea/AppData/Local/Temp/opencode/suite_moss.json';
const config = process.env.TRAIN_CONFIG || 'C:/image-bench/results/bakeoff/moss_train_20261207/A/moss_snofs_A_20261207.yaml';
const rows = JSON.parse(fs.readFileSync(file, 'utf8'));
const FEMALE = /\b(?:her|she|hers|breasts|gown|bodice|laced|velvet)\b/i;
const GARMENT = /\b(?:dress|gown|bodice|velvet)\b/i;
const TRIGGER = { A: 'zka7', B: 'zkb7', C: 'zkc7' };

// The model the LoRA was trained on decides the model it is tested on (a LoRA is tied to its base).
const arch = (fs.readFileSync(config, 'utf8').match(/^\s*arch:\s*(\S+)/m) || [])[1];
const TEST_MODEL = { krea2: 'krea2_turbo', moss_image: 'moss_snofs' }[arch];
if (!TEST_MODEL) {
    console.log(JSON.stringify({ error: `no test model known for arch ${arch}` }));
    process.exit(1);
}

let bad = 0;
for (const row of rows) {
    const { id, kind, prompt, loras = [], letters = [], question, plan, prior, read, model } = row;
    const f = [...visualWarnings(prompt), ...poseWarnings(prompt), ...limbWarnings(prompt)];

    for (const [field, value] of Object.entries({ question, plan, prior, read }))
        if (!value || !String(value).trim()) f.push({ check: 'record', text: `the arm names no ${field}` });

    if (model !== TEST_MODEL)
        f.push({ check: 'base', text: `the config trains arch ${arch} and the arm runs ${model}, and it should run ${TEST_MODEL}` });

    for (const letter of letters)
        if (!prompt.includes(TRIGGER[letter]))
            f.push({ check: 'trigger', text: `the ${letter} LoRA is loaded and its trigger ${TRIGGER[letter]} is absent` });

    if (kind === 'solo' && letters.length === 1)
        for (const [other, word] of Object.entries(TRIGGER))
            if (other !== letters[0] && prompt.includes(word))
                f.push({ check: 'trigger', text: `a solo ${letters[0]} arm carries ${other}'s trigger ${word}` });

    const maleOnly = letters.length > 0 && letters.every(l => l === 'A' || l === 'B');
    if (maleOnly && FEMALE.test(prompt))
        f.push({ check: 'sex-words', text: 'a male-only arm carries a female word; the shared string needs his own possessive' });

    if (kind === 'pair' || kind === 'regional') {
        const manBlock = prompt.includes('On the right') ? prompt.slice(0, prompt.indexOf('On the right')) : prompt;
        if (GARMENT.test(manBlock)) f.push({ check: 'sex-words', text: 'a female garment sits in the man\'s block of a pair prompt' });
        for (const letter of ['B', 'C'])
            if (letters.includes(letter) && !prompt.includes(TRIGGER[letter]))
                f.push({ check: 'trigger', text: `the pair is missing ${TRIGGER[letter]}` });
    }

    for (const l of loras) {
        const expected = id.includes('strength') ? 0.8 : 1.0;
        if (l.strength !== expected)
            f.push({ check: 'strength', text: `${id} runs ${l.name} at ${l.strength}, and the suite says ${expected}` });
    }

    if (f.length) { bad++; for (const x of f) console.log(id, `[${x.check}]`, x.text); }
}
console.log(JSON.stringify({ arms: rows.length, flagged: bad, arch, testModel: TEST_MODEL }));
process.exitCode = bad ? 1 : 0;

