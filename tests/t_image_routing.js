// IG8 item 11: LoRA routing from the scene. Run with: node --test tests/t_image_routing.js
// Her 29 November example with invented cards and made-up file names (tests/ ships with the code): A, a woman, and B,
// a man, each with a character LoRA; cinematic and photoreal LoRAs on the whole picture; hair-texture LoRAs by sex; a
// makeup LoRA only when a look says makeup. Then one person, a missing card, a family mismatch, a person LoRA asked for
// the whole picture, and a variation override.
import assert from 'node:assert/strict';
import test from 'node:test';
import { applyVariation, cardStrength, checkRules, describeRule, mentions, routeLoras } from '../src/image/lora-routing.js';

const FAM = 'zimage_base';
const MODEL = { id: 'zimage_base', family: FAM, label: 'Z-Image Base' };
const CARDS = [
    { id: 'char-a', file: 'test_char_a_zbase.safetensors', family: FAM, kind: 'lora', triggers: ['tstca1'], strength: 1.0, scope: 'person', label: 'A character LoRA' },
    { id: 'char-b', file: 'test_char_b_zbase.safetensors', family: FAM, kind: 'lora', triggers: ['tstcb1'], strength: 1.0, scope: 'person', label: 'B character LoRA' },
    { id: 'cine', file: 'test_cinematic_look.safetensors', family: FAM, kind: 'lora', triggers: ['cinematic still'], strength: { min: 0.2, max: 1.0, default: 0.6 }, scope: 'global', label: 'Cinematic' },
    { id: 'photo', file: 'test_photoreal_slider.safetensors', family: FAM, kind: 'slider', triggers: [], strength: { min: -3, max: 3, default: 1.5 }, scope: 'global', label: 'Photoreal' },
    { id: 'hair-w', file: 'test_hair_women.safetensors', family: FAM, kind: 'lora', triggers: ['detailed hair'], strength: 0.7, scope: 'person', label: "Women's hair texture" },
    { id: 'hair-m', file: 'test_hair_men.safetensors', family: FAM, kind: 'lora', triggers: ['natural hair'], strength: 0.65, scope: 'person', label: "Men's hair texture" },
    { id: 'makeup', file: 'test_makeup.safetensors', family: FAM, kind: 'lora', triggers: ['soft makeup'], strength: 0.5, scope: 'person', label: 'Makeup' },
];
const RULES = [
    { id: 'cinematic', label: 'Cinematic look', if: { style: 'cinematic' }, then: { add: 'cine', to: 'picture' } },
    { id: 'photoreal', label: 'Photoreal', if: { style: 'photoreal' }, then: { add: 'photo', to: 'picture', strength: 'card' } },
    { id: 'hair-women', label: "Women's hair", if: { sex: 'female' }, then: { add: 'hair-w', to: 'person' } },
    { id: 'hair-men', label: "Men's hair", if: { sex: 'male' }, then: { add: 'hair-m', to: 'person' } },
    { id: 'makeup', label: 'Makeup when the look says so', if: { look: 'makeup' }, then: { add: 'makeup', to: 'person' } },
];
const A = { id: 'A', sex: 'female', lora: 'char-a', look: 'a woman in her thirties, green eyes, long dark hair, no makeup', outfit: 'a grey wool coat over a black dress' };
const B = { id: 'B', sex: 'male', lora: 'char-b', look: 'a man in his thirties, brown eyes, short dark hair, a close beard', outfit: [{ item: 'a navy jacket' }, { item: 'a scarf', worn: false }] };
const HUG = { people: [A, B], shot: 'full_body', action: 'hugging', style: { cinematic: true, photoreal: true } };

const cardsOn = (plan, id) => plan.people.find(p => p.id === id).loras.map(l => l.card);

test('her 29 November example: style on the whole picture, character and hair LoRAs per person, makeup left out', () => {
    const plan = routeLoras({ scene: HUG, cards: CARDS, rules: RULES, model: MODEL });
    assert.equal(plan.ok, true);
    assert.deepEqual(plan.global.map(g => [g.card, g.strength]), [['cine', 0.6], ['photo', 1.5]]);
    assert.deepEqual(cardsOn(plan, 'A'), ['char-a', 'hair-w']);
    assert.deepEqual(cardsOn(plan, 'B'), ['char-b', 'hair-m']);
    assert.deepEqual(plan.people.find(p => p.id === 'A').triggers, ['tstca1', 'detailed hair']);
    assert.deepEqual(plan.people.find(p => p.id === 'B').triggers, ['tstcb1', 'natural hair']);
    assert.deepEqual(plan.globalTriggers, ['cinematic still']);
    assert.equal(plan.people.find(p => p.id === 'A').loras[0].file, 'test_char_a_zbase.safetensors');
    // The makeup LoRA is out of the graph, with its reason on the receipt.
    const all = [...plan.global, ...plan.people.flatMap(p => p.loras)].map(e => e.card);
    assert.ok(!all.includes('makeup'));
    assert.deepEqual(plan.left.map(l => l.card), ['makeup']);
    assert.match(plan.left[0].reason, /no one present has "makeup" in their look/);
    // A reason line for every choice.
    assert.equal(plan.reasons.length, 2 + 4 + 1);
    assert.ok(plan.reasons.some(r => /^A character LoRA on A at 1, its card strength: A's own character LoRA\.$/.test(r)), plan.reasons.join('\n'));
    assert.ok(plan.reasons.some(r => r.startsWith('Cinematic on the whole picture at 0.6, its card strength: rule Cinematic look: When the scene is "cinematic"')));
    assert.ok(plan.reasons.some(r => r.startsWith('Left out Makeup: rule Makeup when the look says so does not apply')));
    assert.equal(plan.refused.length, 0);
    assert.equal(plan.warnings.length, 0);
});

test('a look that says makeup takes the makeup LoRA on that person only', () => {
    const made = { ...A, look: 'a woman in her thirties, green eyes, long dark hair, soft evening makeup' };
    const plan = routeLoras({ scene: { ...HUG, people: [made, B] }, cards: CARDS, rules: RULES, model: MODEL });
    assert.deepEqual(cardsOn(plan, 'A'), ['char-a', 'hair-w', 'makeup']);
    assert.deepEqual(cardsOn(plan, 'B'), ['char-b', 'hair-m']);
    assert.equal(plan.left.length, 0);
    // The makeup field reads the same way: 'none' is no makeup, words are makeup.
    assert.ok(!cardsOn(routeLoras({ scene: { ...HUG, people: [{ ...A, look: 'green eyes', makeup: 'none' }] }, cards: CARDS, rules: RULES, model: MODEL }), 'A').includes('makeup'));
    assert.ok(cardsOn(routeLoras({ scene: { ...HUG, people: [{ ...A, look: 'green eyes', makeup: 'red lipstick and light makeup' }] }, cards: CARDS, rules: RULES, model: MODEL }), 'A').includes('makeup'));
});

test('one person: her own LoRAs, nothing for the other sex, style unchanged', () => {
    const plan = routeLoras({ scene: { people: [B], shot: 'medium', action: 'reading', style: ['photoreal'] }, cards: CARDS, rules: RULES, model: MODEL });
    assert.equal(plan.ok, true);
    assert.deepEqual(plan.global.map(g => g.card), ['photo']);
    assert.deepEqual(cardsOn(plan, 'B'), ['char-b', 'hair-m']);
    assert.deepEqual(plan.left.map(l => l.card).sort(), ['cine', 'hair-w', 'makeup']);
    assert.match(plan.left.find(l => l.card === 'cine').reason, /the scene is not marked "cinematic"/);
    assert.match(plan.left.find(l => l.card === 'hair-w').reason, /no one present is female/);
    // With one person, a one-person LoRA on the whole picture is allowed: no faces to blend.
    const solo = routeLoras({ scene: { people: [B] }, cards: CARDS, rules: [{ id: 'm', if: {}, then: { add: 'makeup', to: 'picture' } }], model: MODEL });
    assert.equal(solo.ok, true);
    assert.deepEqual(solo.global.map(g => g.card), ['makeup']);
});

test('a missing card is left out with a warning, and the plan still stands', () => {
    const cards = CARDS.filter(c => c.id !== 'hair-m' && c.id !== 'char-b');
    const plan = routeLoras({ scene: HUG, cards, rules: RULES, model: MODEL });
    assert.equal(plan.ok, true);
    assert.deepEqual(cardsOn(plan, 'B'), []);
    assert.deepEqual(plan.people.find(p => p.id === 'B').triggers, []);
    assert.deepEqual(plan.warnings, ['There is no card "char-b" on the desk for B.', 'There is no card "hair-m" on the desk for B.']);
    assert.ok(plan.reasons.includes("Left out char-b: there is no card for it on the desk (B's own character LoRA)."), plan.reasons.join('\n'));
    assert.deepEqual(checkRules(RULES, cards), [{ rule: 'hair-men', message: 'There is no card "hair-m" on the desk.' }]);
});

test('a LoRA of another model family is refused, with the reason', () => {
    const cards = CARDS.map(c => (c.id === 'char-a' ? { ...c, family: 'flux3' } : c));
    const plan = routeLoras({ scene: HUG, cards, rules: RULES, model: MODEL });
    assert.equal(plan.ok, false);
    assert.deepEqual(plan.refused.map(r => [r.card, r.person]), [['char-a', 'A']]);
    assert.match(plan.refused[0].reason, /trained for flux3, and Z-Image Base is zimage_base; a LoRA only works on the model family it was trained on/);
    assert.ok(!cardsOn(plan, 'A').includes('char-a'));
    assert.ok(plan.reasons.some(r => r.startsWith('Refused A character LoRA on A: it was trained for flux3')));
    // A card for several families, or one naming the model itself, fits.
    const multi = CARDS.map(c => (c.id === 'char-a' ? { ...c, family: ['flux3', 'zimage_base'] } : c));
    assert.equal(routeLoras({ scene: HUG, cards: multi, rules: RULES, model: MODEL }).ok, true);
    const byModel = routeLoras({ scene: HUG, cards: CARDS.map(c => ({ ...c, family: 'juggernaut_z' })), rules: RULES, model: { id: 'juggernaut_z', family: 'zimage' } });
    assert.equal(byModel.ok, true);
});

test('a person LoRA asked for the whole picture with two people is refused, since faces blend', () => {
    const rules = [...RULES, { id: 'face-all', label: 'Character A everywhere', if: {}, then: { add: 'char-a', to: 'picture' } }];
    const plan = routeLoras({ scene: HUG, cards: CARDS, rules, model: MODEL });
    assert.equal(plan.ok, false);
    assert.deepEqual(plan.refused.map(r => [r.card, r.person]), [['char-a', null]]);
    assert.match(plan.refused[0].reason, /one-person LoRA asked for the whole picture while 2 people are present, which makes their faces blend/);
    // It stays on A, where it belongs, and never reaches the whole picture.
    assert.deepEqual(cardsOn(plan, 'A'), ['char-a', 'hair-w']);
    assert.ok(!plan.global.some(g => g.card === 'char-a'));
});

test('a variation overrides any rule: strength, switched off, a new rule, a leave-out', () => {
    const variation = {
        id: 'v1', name: 'Softer, no hair',
        loraRules: [
            { id: 'cinematic', then: { add: 'cine', to: 'picture', strength: 0.3 } },
            { id: 'hair-women', off: true },
            { id: 'no-hair-men', label: 'No hair LoRA on men', if: { sex: 'male' }, then: { leave: 'hair-m' } },
            { id: 'makeup-all', label: 'Makeup on everyone', if: {}, then: { add: 'makeup', to: 'person', strength: 0.4 } },
        ],
    };
    const plan = routeLoras({ scene: HUG, cards: CARDS, rules: RULES, model: MODEL, variation });
    assert.equal(plan.ok, true);
    assert.deepEqual(plan.global.map(g => [g.card, g.strength]), [['cine', 0.3], ['photo', 1.5]]);
    assert.match(plan.global[0].reason, /at 0\.3, set by the rule: rule Cinematic look \(variation "Softer, no hair"\)/);
    assert.deepEqual(cardsOn(plan, 'A'), ['char-a', 'makeup']);
    assert.deepEqual(cardsOn(plan, 'B'), ['char-b', 'makeup']);
    assert.equal(plan.people.find(p => p.id === 'A').loras[1].strength, 0.4);
    assert.ok(plan.left.some(l => l.card === 'hair-m' && l.person === 'B' && /No hair LoRA on men \(variation "Softer, no hair"\) leaves it out for B/.test(l.reason)));
    // Her saved rules are unchanged.
    assert.equal(RULES[0].then.strength, undefined);
    assert.equal(applyVariation(RULES, variation).length, RULES.length + 2);
    assert.equal(applyVariation(RULES, null).length, RULES.length);
});

test('a leave rule wins over an add whichever comes first, and leaves a character LoRA out too', () => {
    const rules = [{ id: 'skip-cine', label: 'No cinematic on wide shots', if: { shot: 'wide' }, then: { leave: 'cine' } }, ...RULES, { id: 'skip-b', label: 'B drawn from text', if: { sex: 'male' }, then: { leave: 'char-b' } }];
    const plan = routeLoras({ scene: { ...HUG, shot: 'wide' }, cards: CARDS, rules, model: MODEL });
    assert.deepEqual(plan.global.map(g => g.card), ['photo']);
    assert.deepEqual(cardsOn(plan, 'B'), ['hair-m']);
    assert.ok(plan.reasons.includes('Left out Cinematic: rule No cinematic on wide shots leaves it out.'), plan.reasons.join('\n'));
});

test('conditions on outfit, shot and action, and strength outside the card range warns', () => {
    const cards = [...CARDS, { id: 'leather', file: 'test_leather.safetensors', family: FAM, triggers: ['leather sheen'], strength: { min: 0, max: 1 }, scope: 'person' }];
    const rules = [{ id: 'lea', if: { outfit: 'leather', shot: ['full_body', 'wide'], action: 'hug' }, then: { add: 'leather', to: 'person', strength: 1.4 } }];
    const people = [{ ...A, outfit: 'a black leather jacket' }, { ...B, outfit: [{ item: 'leather boots', hidden: true }, { item: 'a navy jacket' }] }];
    const plan = routeLoras({ scene: { ...HUG, people, action: 'hugging tightly' }, cards, rules, model: MODEL });
    assert.deepEqual(cardsOn(plan, 'A'), ['char-a', 'leather']);
    assert.deepEqual(cardsOn(plan, 'B'), ['char-b']);
    assert.deepEqual(plan.warnings, ['leather at 1.4 is outside its card\'s range 0 to 1.']);
    const off = routeLoras({ scene: { ...HUG, people, shot: 'close' }, cards, rules, model: MODEL });
    assert.match(off.left[0].reason, /the shot is "close", not "full_body" or "wide"/);
});

test('mentions reads negation inside a clause only', () => {
    assert.equal(mentions('green eyes, no makeup', 'makeup'), false);
    assert.equal(mentions('without makeup', 'makeup'), false);
    assert.equal(mentions('not wearing any makeup', 'makeup'), false);
    assert.equal(mentions('no jewellery, light makeup', 'makeup'), true);
    assert.equal(mentions('green eyes, no makeup', 'no makeup'), true);
    assert.equal(mentions('makeupless', 'makeup'), false);
    assert.equal(mentions('hugging tightly', 'hug'), true);
    assert.equal(mentions('a man hugs her', 'hug'), true);
});

test('rules are plain data the desk can show and check', () => {
    assert.equal(describeRule(RULES[2]), 'When a female person is present, put hair-w on that person at its card strength.');
    assert.equal(describeRule({ id: 'x', if: { style: ['cinematic'] }, then: { leave: 'cine' } }), 'When the scene is "cinematic", leave cine out.');
    assert.deepEqual(checkRules(RULES, CARDS), []);
    const bad = checkRules([{ id: 'a', if: { mood: 'sad' }, then: { add: 'cine', to: 'region' } }, { id: 'a', if: {}, then: { strength: 'high' } }], CARDS);
    assert.deepEqual(bad.map(p => p.message), [
        'Unknown condition "mood". Conditions: sex, look, outfit, style, shot, action.',
        '"to" is picture or person, not "region".',
        'Two rules have the id "a".',
        'The action needs add or leave.',
        'Strength is a number or "card", not "high".',
    ]);
    assert.deepEqual(JSON.parse(JSON.stringify(RULES)), RULES);
});

test('card strength: a number, a default in a range, the middle of a range, else 1 with a warning', () => {
    assert.deepEqual(cardStrength({ strength: 0.8 }), { value: 0.8, from: 'card' });
    assert.deepEqual(cardStrength({ strength: { min: -3, max: 3, default: 1 } }), { value: 1, from: 'card' });
    assert.deepEqual(cardStrength({ strength: { min: 0.4, max: 1 } }), { value: 0.7, from: 'range' });
    assert.deepEqual(cardStrength({}), { value: 1, from: 'none' });
    const plan = routeLoras({ scene: { people: [{ ...B, lora: null }] }, cards: [{ id: 'x', file: 'test_x.safetensors', family: FAM, scope: 'global' }], rules: [{ id: 'r', if: {}, then: { add: 'x' } }], model: MODEL });
    assert.deepEqual(plan.warnings, ['x has no recommended strength on its card; 1 is used.']);
    assert.equal(plan.global[0].strength, 1);
});

test('the plan is plain JSON for the receipt, with no input changed', () => {
    const before = JSON.stringify({ HUG, CARDS, RULES });
    const plan = routeLoras({ scene: HUG, cards: CARDS, rules: RULES, model: MODEL });
    assert.equal(JSON.stringify({ HUG, CARDS, RULES }), before);
    assert.deepEqual(JSON.parse(JSON.stringify(plan)), plan);
    assert.ok(plan.reasons.every(r => !/[–—]/.test(r)));
});
