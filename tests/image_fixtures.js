// The IG8 fixture scenes and test profiles, shared by tests/t_image_prompts.js and tests/t_image_pov.js. Invented people only.
import { readFileSync } from 'node:fs';
import { buildImagePrompt } from '../src/image/prompt-builder.js';
import { importPrivatePictureProfile, withPrivatePictureProfile } from '../src/image/private-profile.js';

const held = (letter, sex, look, toneTag, heightCm) => ({
    lora: `character-${letter.toLowerCase()}`, sex, noun: sex === 'female' ? 'woman' : 'man',
    look, toneTag, ...(heightCm === undefined ? {} : { heightCm }),
    photos: { face: `fixtures/${letter.toLowerCase()}-portrait.png`, body: `fixtures/${letter.toLowerCase()}-standing.png` },
});

const adapter = letter => ({ file: `fictional_${letter}_portrait.safetensors`, strength: 1, trigger: `fixture_${letter}` });

const PRIVATE_FIXTURE = {
    version: 1,
    held: {
        A: held('A', 'male', 'grey eyes, short curly hair, a broad build and softly defined abs', 'Northern European', 186),
        B: held('B', 'male', 'dark eyes, cropped black hair and a stocky build', 'West African'),
        C: { ...held('C', 'female', 'grey eyes and shoulder-length straight hair', 'Central European', 162), hairAndEyesOnly: true },
    },
    body: {
        'character-c': {
            words: 'a rounded figure and narrow shoulders',
            nudeOnly: ['small nipples', 'a shoulder scar'],
            never: ['an exaggerated chest'],
            byFamily: {
                zimage: { form: 'clause', text: 'a rounded figure with a prominent bust and narrow shoulders' },
                flux3: { form: 'clause', text: 'a rounded figure with a prominent bust and narrow shoulders' },
                qwen: { form: 'clause', text: 'a rounded figure with a prominent bust and narrow shoulders' },
                hidream: { form: 'clause', text: 'a rounded figure with a prominent bust and narrow shoulders' },
                krea2: { form: 'sentence', text: 'The woman has a rounded figure with a prominent bust and narrow shoulders.' },
            },
        },
    },
    adapters: {
        zimage_base: { 'character-a': adapter('a'), 'character-b': adapter('b'), 'character-c': adapter('c') },
        zimage_turbo: { 'character-c': adapter('c') },
        juggernaut_z: { 'character-c': adapter('c') },
        krea2_turbo: { 'character-a': adapter('a'), 'character-b': adapter('b'), 'character-c': adapter('c') },
    },
};

export const FIXTURE_CAST = PRIVATE_FIXTURE.held;
export const privatePictureFixture = () => structuredClone(PRIVATE_FIXTURE);
export function seedPictureFixture(settings = {}) {
    importPrivatePictureProfile(settings, JSON.stringify(PRIVATE_FIXTURE));
    return settings;
}
export const fixtureProfiles = base => withPrivatePictureProfile(base, seedPictureFixture());

export const SHIPPED = JSON.parse(readFileSync(new URL('../src/image/model-profiles.json', import.meta.url), 'utf8'));
// The shipped file has no LoRAs yet (her characters' LoRAs are not trained); the suite adds one for an invented
// character on the two FLUX models, as an entry will look once a LoRA exists.
export const TEST_LORA = { file: 'invented_ohwxw_flux3.safetensors', strength: 0.9, trigger: 'ohwxw', source: 'test fixture, invented person' };
export const profiles = structuredClone(SHIPPED);
for (const m of ['flux3', 'flux3_distilled']) profiles.models[m].loras = { 'invented-mira': TEST_LORA };
// Z-Image Base draws one known person from their own LoRA (choice.one_known), so the invented person gets one there too.
profiles.models.zimage_base.loras = { ...profiles.models.zimage_base.loras, 'invented-mira': { ...TEST_LORA, file: 'invented_ohwxw_zbase.safetensors', strength: 1.0 } };
export const PIN = new URL('./fixtures/image-prompts.pinned.json', import.meta.url);

// ---------- invented people ----------
export const ref = (who, ...views) => views.map(view => ({ view, file: `invented/${who}_${view}.png` }));
export const MIRA = { name: 'Mira Vance', aliases: ['Mira'], noun: 'the woman', sex: 'female', heightCm: 165, refs: ref('mira', 'face', 'three_quarter', 'body'),
    look: 'a woman in her late twenties with an oval face, dark brown eyes, straight black hair to the shoulders, a slim build', outfit: 'a dark green wool coat over a cream sweater and black trousers' };
export const OREN = { name: 'Oren Vesk', aliases: ['Captain Vesk', 'Oren'], noun: 'the man', sex: 'male', heightCm: 188, refs: ref('oren', 'face', 'body'),
    look: 'a man in his early forties with a square jaw, grey-blue eyes, short dark brown hair, a close-trimmed beard, a broad build', outfit: 'a navy canvas work jacket over a grey t-shirt and dark jeans' };
export const TOBIAS = { name: 'Tobias Wren', aliases: ['Tobias'], noun: 'the older man', sex: 'male',
    look: 'a thin man in his late sixties, light grey eyes, a bald head, round wire-rimmed glasses', outfit: 'a brown cardigan over a white collared shirt' };
export const LYSA = { name: 'Lysa Marrow', aliases: ['Lysa'], noun: 'the woman', sex: 'female', heightCm: 155, refs: ref('lysa', 'face', 'body'),
    look: 'a woman in her mid thirties, green eyes, curly auburn hair pinned up, a sturdy build', outfit: 'a mustard yellow raincoat over a white shirt' };
export const DAGNY = { name: 'Dagny Holt', aliases: ['Dagny'], noun: 'the woman', sex: 'female', heightBand: 'tall',
    look: 'a woman around fifty, hazel eyes, silver hair cut in a short bob, a lean build', outfit: 'a long charcoal overcoat and a red scarf' };
export const PELL = { name: 'Pell Arden', aliases: ['Pell'], noun: 'the young man', sex: 'male',
    look: 'a tall young man in his early twenties, brown eyes, messy blond hair, a lanky build', outfit: 'a faded denim jacket and a black hoodie' };
export const NAMES = [MIRA, OREN, TOBIAS, LYSA, DAGNY, PELL].flatMap(p => [p.name, ...p.aliases]).concat(['Valmora', 'Copper Kettle', 'Harrowgate']);
export const at = (p, extra) => ({ ...p, ...extra });

// ---------- twenty scenes, written as capture fills them (place, time, weather, present, outfit, doing, holding) plus the shot ----------
export const FIXTURES = [
    { id: 'F01_persona_window', jobs: ['one_known'], scene: { place: 'a small apartment by a tall window', time: 'morning', weather: 'clear', indoors: true },
        people: [at(MIRA, { doing: 'reading a letter' })], shot: { framing: 'medium', camera: 'seen from eye level' } },
    { id: 'F02_close_night_kitchen', jobs: ['one_known'], scene: { place: 'a kitchen', time: 'late night', indoors: true },
        people: [at(OREN, { holding: 'a mug of coffee', outfit: 'a grey t-shirt' })], shot: { framing: 'close', action: 'looking slightly off camera, calm expression' } },
    { id: 'F03_new_npc_bookshop', jobs: ['new_person'], scene: { place: 'a cramped old bookshop', time: 'afternoon', indoors: true },
        people: [at(TOBIAS, { doing: 'shelving books' })], shot: { framing: 'medium' } },
    { id: 'F04_new_npc_rain_street', jobs: ['new_person'], scene: { place: 'a city street with wet pavement', time: 'dusk', weather: 'light rain' },
        people: [at(DAGNY, { doing: 'walking with an umbrella' })], shot: { framing: 'full_body' } },
    { id: 'F05_two_known_walking', jobs: ['group'], scene: { place: 'a park path lined with trees', time: 'afternoon', weather: 'overcast' },
        people: [MIRA, OREN], shot: { framing: 'wide', action: 'walking side by side' } },
    { id: 'F06_hug', jobs: ['interaction'], scene: { place: 'a train platform', time: 'evening' },
        people: [MIRA, OREN], shot: { framing: 'medium', action: 'in a close warm hug, arms wrapped around each other' } },
    { id: 'F07_kiss', jobs: ['interaction'], scene: { place: 'a rooftop garden', time: 'sunset' },
        people: [LYSA, OREN], shot: { framing: 'close', shape: 'landscape', action: 'kissing gently, faces in profile, one hand on the other\'s cheek' } },
    { id: 'F08_character_with_new_npc', jobs: ['group'], scene: { place: 'a harbour office with a wide desk', time: 'midday', indoors: true },
        people: [at(OREN, { doing: 'signing a ledger' }), at(TOBIAS, { doing: 'pointing at a map' })], shot: { framing: 'medium' } },
    { id: 'F09_handshake_new_npc', jobs: ['interaction'], scene: { place: 'a hotel lobby', time: 'morning', indoors: true },
        people: [MIRA, DAGNY], shot: { framing: 'medium', action: 'shaking hands across a low table' } },
    { id: 'F10_three_at_table', jobs: ['group'], scene: { place: 'a crowded tavern', time: 'night', indoors: true },
        people: [MIRA, OREN, LYSA], shot: { framing: 'wide', shape: 'cinema', action: 'sitting around a round wooden table with cards' } },
    { id: 'F11_outfit_changes', jobs: ['one_known'], scene: { place: 'a hallway with coat hooks', time: 'evening', indoors: true },
        people: [at(MIRA, { outfit: [{ item: 'a dark green wool coat', worn: false }, { item: 'a cream sweater' }, { item: 'black trousers' }, { item: 'a silver locket', hidden: true }], doing: 'hanging up her coat' })],
        shot: { framing: 'full_body' } },
    { id: 'F12_dawn_fog_beach', jobs: ['one_known'], scene: { place: 'an empty beach', time: 'dawn', weather: 'fog' },
        people: [at(LYSA, { doing: 'standing at the water line' })], shot: { framing: 'wide' } },
    { id: 'F13_full_body_cinema', jobs: ['one_known'], scene: { place: 'a gravel road through open fields', time: 'afternoon' },
        people: [at(OREN, { doing: 'leaning on a fence post' })], shot: { framing: 'full_body', shape: 'cinema' } },
    { id: 'F14_pov', jobs: ['one_known'], scene: { place: 'a cafe table by the window', time: 'midday', indoors: true },
        people: [at(MIRA, { doing: 'smiling across the table', holding: 'a cup of tea' })], shot: { framing: 'pov' } },
    { id: 'F15_two_new_npcs', jobs: ['group'], scene: { place: 'a village market', time: 'morning', weather: 'cloudy' },
        people: [at(TOBIAS, { doing: 'weighing apples' }), at(PELL, { doing: 'carrying a crate' })], shot: { framing: 'medium', shape: 'landscape' } },
    { id: 'F16_two_women_dancing', jobs: ['interaction'], scene: { place: 'a softly lit living room', time: 'night', indoors: true },
        people: [MIRA, LYSA], shot: { framing: 'medium', action: 'slow dancing close together, one hand on the other\'s waist' } },
    { id: 'F17_face_on_body', jobs: ['face_on_body'], scene: {},
        people: [at(MIRA, { outfit: 'a plain fitted grey t-shirt and fitted dark trousers' })], shot: { framing: 'full_body', camera: 'standing, facing the camera, arms relaxed at the sides' } },
    { id: 'F18_edit_face', jobs: ['edit'], scene: { place: 'a living room' },
        people: [OREN], shot: {}, edit: { kind: 'face', source: { file: 'scene/f18_source.png', width: 1344, height: 1024 }, targets: [{ person: 0, box: [80, 300, 520, 700] }] } },
    { id: 'F19_edit_outfit', jobs: ['edit'], scene: { place: 'a street' },
        people: [LYSA], shot: {}, edit: { kind: 'change', what: 'the raincoat', to: 'a long red wool coat', source: { file: 'scene/f19_source.png', width: 768, height: 1344 }, targets: [{ person: 0, box: [100, 200, 1000, 800] }] } },
    { id: 'F20_messy_capture_text', jobs: ['group'], scene: { place: 'the Copper Kettle tavern in Valmora', time: 'evening, day 3', weather: 'rain', indoors: true, properNouns: ['Valmora', 'Copper Kettle', 'Harrowgate'] },
        people: [at(MIRA, { doing: 'leaning on the bar, thinking about Harrowgate', holding: 'Oren\u2019s letter' }), at(OREN, { doing: 'laughing at Mira\u2019s joke, \u201ccome here,\u201d he says' })],
        shot: { framing: 'medium', action: 'sitting close at the bar while rain sounds on the roof', camera: 'seen from a low angle' } },
    // A LoRA trigger opens the person?s block. The FLUX models carry the test LoRA entry; the
    // others send the trigger with a note that they have no LoRA file for her.
    { id: 'F21_lora_trigger', jobs: ['one_known', 'interaction'], scene: { place: 'a Victorian conservatory full of ferns', time: 'afternoon', indoors: true },
        people: [at(MIRA, { lora: 'invented-mira', doing: 'watering a fern' }), at(OREN, { loraTrigger: 'ohwxo' })],
        shot: { framing: 'medium', action: 'standing close together, looking at each other' } },
];

export function assemble() {
    const out = {};
    for (const f of FIXTURES) {
        for (const job of f.jobs) {
            for (const [model, p] of Object.entries(profiles.models)) {
                if (!p.jobs.includes(job)) continue;
                const people = job === 'one_known' ? f.people.slice(0, 1) : f.people;
                // A model with no reference input draws one known person only from their own LoRA on it.
                if (job === 'one_known' && !(p.references?.max > 0) && !p.loras?.[people[0].lora]) continue;
                if (model === 'krea2_turbo' && (people.length !== 2 || people.some(s => !s.refs?.some(r => r.view === 'face')))) continue;
                const r = buildImagePrompt({ profiles, model, job, scene: f.scene, people, shot: f.shot, edit: f.edit });
                out[`${f.id}|${job}|${model}`] = r;
            }
        }
    }
    return out;
}
export const ALL = assemble();
export const pinnedView = r => ({ prompt: r.prompt, negative: r.negative, refs: r.refs, width: r.width, height: r.height, upsample: r.upsample, boxes: r.boxes, layout: r.layout, loras: r.loras, summary: r.summary, notes: r.notes });
