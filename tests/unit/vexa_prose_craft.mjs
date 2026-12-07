import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.SillyTavern = { getContext: () => ({ extensionSettings:{}, chatMetadata:{}, getCurrentChatId:()=> 'vexa fixture', name1:'Player', name2:'Mira' }) };
const { acceptProseDiagnostics } = await import('../../src/prose-diagnostics.js');
const { DEFAULT_STORY_AVOID, DEFAULT_VEXA_AVOID, DEFAULT_TURN_LENGTH } = await import('../../src/defaults.js');
const { DEFAULT_MODULES:modules, effectiveAvoid, sceneCheckPrompt, turnLengthGuidance, turnLengthSettings } = await import('../../src/v10.js');

let id = 0;
const message = (mes, is_user=false) => ({ mes, is_user, send_date:`vexa ${++id}`, name:is_user?'Player':'Mira', extra:{} });

test('turn length starts off and reads its numbers when on', () => {
    assert.equal(turnLengthGuidance({}), '');
    assert.equal(turnLengthGuidance({ turnLength:{ ...DEFAULT_TURN_LENGTH } }), '');
    assert.equal(turnLengthSettings({ turnLength:{ on:false } }), null);
    const text = turnLengthGuidance({ turnLength:{ on:true, min:300, max:500, dialogue:60 } });
    assert.match(text, /about 300 to 500 words/);
    assert.match(text, /about 60 percent/);
    assert.match(text, /Do not copy the length of earlier replies/);
    assert.doesNotMatch(text, /part of a scene|end while something is still in motion/);
});

test('turn length clamps a range that crosses or leaves the bounds', () => {
    assert.deepEqual(turnLengthSettings({ turnLength:{ on:true, min:50, max:20, dialogue:170 } }), { min:100, max:150, dialogue:100 });
    assert.deepEqual(turnLengthSettings({ turnLength:{ on:true, min:'400', max:'650', dialogue:'70' } }), { min:400, max:650, dialogue:70 });
});

test('the two new scene checks ride a reply and drop when cleared', () => {
    const on = sceneCheckPrompt({ present:'Mira' }, { modules });
    assert.match(on, /aims, pride and limits/);
    assert.match(on, /Do not close a scene with reassurance/);
    const off = sceneCheckPrompt({ present:'Mira' }, { modules, checks:{ agency:false, earned:false } });
    assert.doesNotMatch(off, /aims, pride and limits/);
    assert.doesNotMatch(off, /Do not close a scene with reassurance/);
});

test('Vexa terms and beats are reported only while the switch is on', () => {
    const prose = 'Mira gave a half smile. She froze. It was enough.';
    const chat = [message('I wait by the door.', true), message(prose)];
    const on = acceptProseDiagnostics(chat, 1, { craft:true });
    const notes = on.notes.join('\n');
    assert.match(notes, /Half smile or almost laugh/);
    assert.match(notes, /Freeze used as the whole reaction/);
    assert.match(notes, /Reassuring phrase/);
    const off = acceptProseDiagnostics(chat, 1, {});
    assert.doesNotMatch(off.notes.join('\n'), /Half smile or almost laugh|Freeze used|Reassuring phrase/);
});

test('Vexa additions join her list without replacing it', () => {
    const base = effectiveAvoid({});
    assert.equal(base, DEFAULT_STORY_AVOID);
    const added = effectiveAvoid({ vexaVocab:true });
    assert.match(added, /husky/);
    assert.match(added, /mask cracked/);
    assert.equal(added, `${DEFAULT_STORY_AVOID}\n${DEFAULT_VEXA_AVOID}`);
});

test('a reply outside the target carries one note for each miss', () => {
    const prose = 'Mira sets the cup down. "Tell me what happened at the gate."';
    const chat = [message('I wait.', true), message(prose)];
    const target = { min:400, max:650, dialogue:70 };
    const result = acceptProseDiagnostics(chat, 1, { metrics:true, target });
    const notes = result.notes.join('\n');
    assert.match(notes, /This reply is \d+ words, under your 400-word minimum/);
    assert.match(notes, /The dialogue share is \d+ percent, under your 70 percent target/);
    assert.deepEqual(result.metrics.target, target);
    const inside = acceptProseDiagnostics(chat, 1, { target:{ min:5, max:40, dialogue:67 } });
    assert.doesNotMatch(inside.notes.join('\n'), /Turn length/);
    assert.doesNotMatch(inside.notes.join('\n'), /Dialogue share/);
});
