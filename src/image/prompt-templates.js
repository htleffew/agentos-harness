// IG8: the code half of each template set. The wording is plain text in model-profiles.json (templates.families), one
// set of named parts per model family and job, which she can override or vary (template-store.js). This file fills
// those parts: it orders the references, numbers the slots, writes the layout rows and picks which part a request uses.
// The builder (prompt-builder.js) has already taken story names out, applied the model's look practice, named each
// person by a handle, written each person's block (look line, height band, current outfit), the scene line and the
// background line. Every template keeps that order: one block per person, then the scene, then the background.
// Sources are docs/ux-overhaul/audit/IG2-prompting.md (cited per job in the profile) and the Desk workflow templates.

const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
const COUNT = ['', 'one person', 'exactly two people', 'exactly three people', 'exactly four people'];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const VIEW_ORDER = ['face', 'three_quarter', 'body'];

/** Slot names in a template part: "{handle}" and "{Handle}" both name the slot "handle". */
export const SLOT_RE = /\{([A-Za-z][A-Za-z0-9_]*)\}/g;
export const slotKey = name => name.charAt(0).toLowerCase() + name.slice(1);
export function slotsOf(text) {
    return [...String(text ?? '').matchAll(SLOT_RE)].map(m => slotKey(m[1]));
}

/**
 * Fill a template part. "{slot}" takes the value as it is, "{Slot}" with its first letter capitalised. A slot with no
 * value throws, so a template never drops a person unseen. Whitespace is collapsed, as a missing optional part leaves a gap.
 */
export function render(text, values) {
    const out = String(text).replace(SLOT_RE, (_, name) => {
        const key = slotKey(name);
        if (!Object.hasOwn(values, key)) throw new Error(`The template uses {${name}}, which this request does not fill.`);
        const v = String(values[key] ?? '');
        return name === key ? v : cap(v);
    });
    return out.replace(/\s+/g, ' ').trim();
}

/** "the first image" or "the first, second and third images" for 1-based slot numbers (v2.py ords). */
export function ords(slots) {
    const w = slots.map(n => ORD[n - 1]);
    return w.length === 1 ? `the ${w[0]} image` : `the ${w.slice(0, -1).join(', ')} and ${w[w.length - 1]} images`;
}

/** Reference pictures for one person, face first, then three-quarter, then body, at most `max`. */
function viewsOf(p, max, views = VIEW_ORDER) {
    return views.flatMap(v => p.refs.filter(r => r.view === v)).slice(0, max);
}

function needPeople(ctx, n, what) {
    if (ctx.people.length > 4) throw new Error(`An image prompt draws at most four people; this scene has ${ctx.people.length}.`);
    if (n && ctx.people.length !== n) throw new Error(`The ${what} job draws ${n === 1 ? 'one person' : `${n} people`}; this scene has ${ctx.people.length}.`);
}

/** Layout boxes on FLUX's 0 to 1000 grid, [y_min, x_min, y_max, x_max], left to right (v2.py BOX_L, BOX_R, height_boxes). */
export function layoutBoxes(people, touching) {
    const n = people.length, left = 60, right = 940, top = 60, bottom = 1000, span = right - left;
    const tallest = Math.max(...people.map(p => p.height.cm));
    const width = touching ? (n === 1 ? span : Math.round(span / n + 60)) : Math.round(span / n - 20);
    const step = n === 1 ? 0 : touching ? (span - width) / (n - 1) : span / n;
    return people.map((p, i) => {
        const x0 = Math.round(left + i * step + (touching ? 0 : 10));
        const y0 = Math.round(bottom - (bottom - top) * p.height.cm / tallest);
        return [y0, x0, bottom, Math.min(right, x0 + width)];
    });
}

const base = ctx => ({ scene: ctx.scene, background: ctx.background, count: COUNT[ctx.people.length] });
const personValues = p => ({
    where: p.where,
    handle: p.where && p.handle.endsWith(` ${p.where}`) ? p.handle.slice(0, -(p.where.length + 1)) : p.handle,
    block: p.block,
    body: p.bodySentence,
});
/** One line per person: `person` when several are drawn, `personAlone` when one is. */
const peopleLines = (ctx, T) => ctx.people.map(p => render(ctx.people.length > 1 ? T.person : T.personAlone, personValues(p))).join(' ');

// ---------- FLUX 3 Image Klein, base and distilled (audit section 1: F1 upsampler, F2 ordinal form, F3 box form, F4 edit) ----------

function fluxText(ctx) {
    const T = ctx.parts;
    return { prompt: render(T.main, { ...base(ctx), people: peopleLines(ctx, T) }), refs: [], upsample: 't2i' };
}

function fluxBoxes(ctx, touching) {
    // audit 1 F3: i2i_bbox form, refs per person [face, body]; every box id cited once; rows written as text.
    const T = ctx.parts;
    const refs = [];
    const boxes = layoutBoxes(ctx.people, touching);
    const rows = [];
    const lines = ctx.people.map((p, i) => {
        const id = `person_${i + 1}`;
        const mine = viewsOf(p, 2, ['face', 'body']);
        const slot = {};
        for (const r of mine) { slot[r.view] = refs.length; refs.push({ file: r.file, person: p.handle, view: r.view }); }
        const main = slot.body ?? slot.face;
        if (main === undefined) {
            rows.push({ id, bbox: boxes[i], desc: p.block });
            return render(T.boxPerson, { ...personValues(p), id });
        }
        rows.push({ id, from: `ref_image_${main}`, src_bbox: [0, 0, 1000, 1000], tgt_bbox: boxes[i], desc: p.block });
        const face = slot.face !== undefined && slot.body !== undefined ? render(T.boxFace, { faceRef: slot.face }) : '';
        return render(T.boxPersonRef, { ...personValues(p), id, ref: main, face });
    });
    const anyRef = refs.length > 0;
    const prompt = render(T.boxMain, { ...base(ctx), people: lines.join(' '), identity: anyRef ? render(T.boxIdentity, {}) : '',
        // v2.py: the official upsampler first read the face pick as a canvas to keep (test of 26 November)
        newScene: anyRef ? render(T.boxNewScene, {}) : '' });
    return { prompt: `${prompt} ${JSON.stringify(rows)}`, refs, upsample: 'i2i_bbox', boxes: { form: 'flux_bbox', rows } };
}

function editTargets(ctx) {
    const { edit } = ctx;
    if (!edit?.source?.file) throw new Error('An edit needs the source picture.');
    const targets = (edit.targets || []).map(t => ({ ...t, p: ctx.people.find(p => p.index === t.person) }));
    if (!targets.length || targets.some(t => !t.p)) throw new Error('An edit names the person it changes.');
    return { edit, targets, refs: [{ file: edit.source.file, person: null, view: 'source' }] };
}

const flux3 = {
    new_person(ctx) {
        needPeople(ctx, 0, 'new person');
        return fluxText(ctx);
    },
    one_known(ctx) {
        needPeople(ctx, 1, 'one known person');
        const p = ctx.people[0];
        const refs = viewsOf(p, 3).map(r => ({ file: r.file, person: p.handle, view: r.view }));
        return { prompt: render(ctx.parts.main, { ...base(ctx), ...personValues(p), refs: ords(refs.map((_, i) => i + 1)) }), refs, upsample: 'i2i' };
    },
    group(ctx) {
        needPeople(ctx, 0, 'group');
        return ctx.people.some(p => p.known) ? fluxBoxes(ctx, false) : fluxText(ctx);
    },
    interaction(ctx) {
        needPeople(ctx, 0, 'interaction');
        if (ctx.people.length < 2) throw new Error('The interaction job draws two or more people.');
        return ctx.people.some(p => p.known) ? fluxBoxes(ctx, true) : fluxText(ctx);
    },
    face_on_body(ctx) {
        needPeople(ctx, 1, 'face on body');
        const p = ctx.people[0];
        const refs = viewsOf(p, 2, ['face', 'body']).map(r => ({ file: r.file, person: p.handle, view: r.view }));
        return { prompt: render(ctx.parts.main, { ...base(ctx), background: ctx.background || render(ctx.parts.backdrop, {}), ...personValues(p) }), refs, upsample: 'i2i' };
    },
    edit(ctx) {
        const T = ctx.parts;
        const { edit, targets, refs } = editTargets(ctx);
        const rows = [];
        let text;
        if (edit.kind === 'change') {
            const t = targets[0];
            rows.push({ id: 'obj_1', from: 'ref_image_0', src_bbox: t.box, tgt_bbox: t.box, desc: t.p.block });
            text = render(T.change, { what: edit.what, handle: t.p.handle, to: edit.to });
        } else {
            const parts = targets.map((t, i) => {
                const faces = viewsOf(t.p, 2, ['face', 'three_quarter']);
                const slots = faces.map(r => { refs.push({ file: r.file, person: t.p.handle, view: r.view }); return `<ref_image_${refs.length - 1}>`; });
                rows.push({ id: `head_${i + 1}`, from: 'ref_image_0', src_bbox: t.box, tgt_bbox: t.box, desc: t.p.block });
                return render(T.faceTarget, { handle: t.p.handle, n: i + 1, slots: slots.join(' and ') });
            });
            text = render(T.face, { targets: parts.join(', and ') });
        }
        return { prompt: `${text} ${JSON.stringify(rows)}`, refs, upsample: 'i2i_bbox', boxes: { form: 'flux_bbox', rows } };
    },
};

// ---------- Qwen-Image-Edit-2511 (audit section 2: Q1 lead lines plus appearance, Q4 rewriter edit form) ----------

function qwenLead(T, refs, people) {
    const first = new Set();
    return refs.map((r, i) => {
        const p = people.find(x => x.handle === r.person);
        const seen = first.has(r.person);
        first.add(r.person);
        const view = render(r.view === 'body' ? T.viewBody : r.view === 'three_quarter' ? T.viewThreeQuarter : T.viewFace, {});
        return seen ? render(T.leadSame, { n: i + 1, view }) : render(T.leadFirst, { n: i + 1, view, lookShort: p.lookShort });
    }).join(' ');
}

const span = (a, b) => (a === b ? `Picture ${a}` : b === a + 1 ? `Picture ${a} and Picture ${b}` : `Picture ${a} to Picture ${b}`);

function qwenPeople(ctx) {
    // Three picture slots: one per known person, face first; anyone past three is drawn from the look line.
    const T = ctx.parts;
    const refs = [];
    const lines = ctx.people.map(p => {
        const r = refs.length < 3 ? viewsOf(p, 1)[0] : null;
        if (!r && p.known) ctx.notes.push(`Qwen-Image-Edit takes three pictures; ${p.handle} is drawn from the look line only.`);
        if (!r) return render(T.person, personValues(p));
        refs.push({ file: r.file, person: p.handle, view: r.view });
        return render(T.personRef, { ...personValues(p), n: refs.length });
    });
    return {
        prompt: render(T.main, { ...base(ctx), lead: qwenLead(T, refs, ctx.people), people: lines.join(' '), keep: refs.length ? render(T.keep, {}) : '' }),
        refs,
    };
}

const qwen = {
    one_known(ctx) {
        needPeople(ctx, 1, 'one known person');
        const p = ctx.people[0];
        const refs = viewsOf(p, 3).map(r => ({ file: r.file, person: p.handle, view: r.view }));
        return { prompt: render(ctx.parts.main, { ...base(ctx), ...personValues(p), lead: qwenLead(ctx.parts, refs, ctx.people), span: span(1, refs.length) }), refs };
    },
    group(ctx) { needPeople(ctx, 0, 'group'); return qwenPeople(ctx); },
    interaction(ctx) {
        needPeople(ctx, 0, 'interaction');
        if (ctx.people.length < 2) throw new Error('The interaction job draws two or more people.');
        return qwenPeople(ctx);
    },
    face_on_body(ctx) {
        needPeople(ctx, 1, 'face on body');
        const p = ctx.people[0];
        const refs = viewsOf(p, 2, ['face', 'body']).map(r => ({ file: r.file, person: p.handle, view: r.view }));
        return {
            prompt: render(ctx.parts.main, { ...base(ctx), background: ctx.background || render(ctx.parts.backdrop, {}), ...personValues(p), lead: qwenLead(ctx.parts, refs, ctx.people) }),
            refs,
        };
    },
    edit(ctx) {
        const T = ctx.parts;
        const { edit, targets, refs } = editTargets(ctx);
        if (edit.kind === 'change') return { prompt: render(T.change, { what: edit.what, handle: targets[0].p.handle, to: edit.to }), refs };
        const per = targets.length > 1 ? 1 : 2;
        const parts = targets.map(t => {
            const slots = viewsOf(t.p, per, ['face', 'three_quarter']).map(r => { refs.push({ file: r.file, person: t.p.handle, view: r.view }); return `Picture ${refs.length}`; });
            return render(T.faceTarget, { handle: t.p.handle, slots: slots.join(' and '), lookShort: t.p.lookShort });
        });
        return { prompt: render(T.face, { targets: parts.join('; and ') }), refs };
    },
};

// ---------- HiDream-O1-Image (audit section 4: H3 plain prose with no labels, H4 layout boxes) ----------

function hidreamPeople(ctx, touching, maxEach) {
    const refs = [];
    for (const p of ctx.people) for (const r of viewsOf(p, maxEach)) refs.push({ file: r.file, person: p.handle, view: r.view });
    let layout = null;
    if (ctx.people.length > 1 && refs.length) {
        // One relative box per reference picture, in reference order, the maker's [x1, x2, y1, y2] form; the desktop draws the
        // bordered references and the layout picture with the maker's create_layout_reference_images (v2.py hidream_layout).
        const boxes = layoutBoxes(ctx.people, touching);
        layout = { form: 'hidream_xxyy', boxes: refs.map(r => { const b = boxes[ctx.people.findIndex(p => p.handle === r.person)]; return [b[1] / 1000, b[3] / 1000, b[0] / 1000, b[2] / 1000]; }) };
    }
    return { refs, prompt: render(ctx.parts.main, { ...base(ctx), people: peopleLines(ctx, ctx.parts) }), layout };
}

const hidream = {
    new_person(ctx) {
        needPeople(ctx, 0, 'new person');
        return { prompt: hidreamPeople(ctx, false, 0).prompt, refs: [] };
    },
    one_known(ctx) {
        needPeople(ctx, 1, 'one known person');
        const { refs, prompt } = hidreamPeople(ctx, false, 3);
        return { prompt, refs };
    },
    group(ctx) {
        needPeople(ctx, 0, 'group');
        return hidreamPeople(ctx, false, 1);
    },
    interaction(ctx) {
        needPeople(ctx, 0, 'interaction');
        if (ctx.people.length < 2) throw new Error('The interaction job draws two or more people.');
        return hidreamPeople(ctx, true, 1);
    },
    face_on_body(ctx) {
        needPeople(ctx, 1, 'face on body');
        const p = ctx.people[0];
        const refs = viewsOf(p, 2, ['face', 'body']).map(r => ({ file: r.file, person: p.handle, view: r.view }));
        return { prompt: render(ctx.parts.main, { ...base(ctx), background: ctx.background || render(ctx.parts.backdrop, {}), ...personValues(p) }), refs };
    },
};

// ---------- Z-Image (audit section 3: no references, each person described by side, then shared light and setting) ----------

const zimage = {};
for (const job of ['new_person', 'group', 'interaction']) {
    zimage[job] = ctx => {
        needPeople(ctx, 0, job.replace(/_/g, ' '));
        if (job === 'interaction' && ctx.people.length < 2) throw new Error('The interaction job draws two or more people.');
        const T = ctx.parts;
        return { prompt: render(T.main, { ...base(ctx), people: peopleLines(ctx, T) }), refs: [] };
    };
}
// One known person from their own LoRA (the profile's choice since her O5 and O1 rulings): no references, the person's block
// opens with their trigger and noun, as the desk's Character A, B or C alone workflow writes it.
zimage.one_known = ctx => {
    needPeople(ctx, 1, 'one known person');
    const original = 'Photograph, natural light, realistic proportions. A photograph of {block}. {scene} {background}';
    const conflictingLight = /\b(lamp\w*|lantern\w*|torch\w*|candle\w*|firelight|neon|fluorescent|LED|electric\w*|artificial|street lamps?|headlights?|flash)\b/i.test(ctx.light);
    const main = ctx.parts.main === original && conflictingLight ? original.replace('natural light, ', '') : ctx.parts.main;
    return { prompt: render(main, { ...base(ctx), ...personValues(ctx.people[0]) }), refs: [] };
};

const krea2 = {
    interaction(ctx) {
        needPeople(ctx, 2, 'two-face contact');
        const refs = ctx.people.map(p => {
            const photo = p.refs.find(r => r.view === 'face' && r.file);
            if (!photo) throw new Error('The Krea contact recipe needs one approved face photo for each person.');
            return { file: photo.file, person: p.handle, view: 'face' };
        });
        return { refs, prompt: render(ctx.parts.main, { ...base(ctx), people: peopleLines(ctx, ctx.parts) }) };
    },
};

export const TEMPLATES = { flux3, qwen, hidream, zimage, krea2 };
