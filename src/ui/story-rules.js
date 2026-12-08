// Story rules, the parts she sees (B41): one home on Direction, Random sets, beside the sets, with a link row from Story,
// Characters. A rule is built only from pickers, plus one text box for a direction's wording. The Sent card's lines come
// from firedRuleLines below.
import { h, button, field, section, select, textInput, textArea, numberInput, toggle, howItWorks, chip } from './dom.js';
import { registerPage } from './page-registry.js';
import { ctx, isChatOpen, toast } from '../st.js';
import { chatState, saveChatState } from '../store.js';
import { knownSets, setName, loadSet, entriesOf } from '../books.js';
import { isEvent, readEvent } from '../events.js';
import {
    CONDITIONS, EFFECTS, REPEATS, NUMBERS, STEP_MIN, STEP_MAX, STALE_NOTE, numberById, normalRule, blankRule, ruleSentence,
    chatRules, setRules, saveRules, subjectsSeen, upcoming, firedLines, rulesOf, onRulesChange,
    customVars, currentVars, normalVar, STARTER_TRACKERS, VAR_MODES,
} from '../story-rules.js';
import { METER_GROUPS } from '../memory/meters.js';

export const PAGE_ID = 'story-rules';
export const LINK_PAGE_ID = 'story-rules-link';

const opts = map => Object.entries(map).map(([value, label]) => ({ value, label }));
const range = (from, to, label = n => String(n)) => Array.from({ length: to - from + 1 }, (_, i) => ({ value: String(from + i), label: label(from + i) }));

// ---------------------------------------------------------------- the Sent card

/** The lines the Sent card lists for a reply: each rule that fired with it, its condition in words. */
export function firedRuleLines(message) {
    return firedLines(rulesOf(message)?.fired || []);
}

/** The Sent card's section for a reply, or null when no rule fired with it. index: the reply's place in the chat. */
export function firedRulesSection(index) {
    const lines = firedRuleLines(ctx().chat?.[index]);
    if (!lines.length) return null;
    return h('div', { class: 'ri-sentitem', 'data-story-rules-fired': '' },
        h('div', { class: 'ri-sent-top' }, h('span', { class: 'ri-sent-name' }, 'Story rules that fired')),
        h('ul', { class: 'ri-changes' }, lines.map(line => h('li', {}, line))),
        h('p', { class: 'ri-help' }, 'Checked in code from the stored values. A swipe or delete of this reply takes these back.'));
}

// ---------------------------------------------------------------- event items for the item picker

const itemCache = new Map();
const MAX_ITEM_CACHE = 30;
/** The items of a story event set as [{ value: "cat|item", label, cat, item, text }], loaded once per page draw. */
async function setItems(id) {
    if (itemCache.has(id)) return itemCache.get(id);
    const out = [];
    try {
        const data = await loadSet(id);
        for (const entry of entriesOf(data, id).filter(isEvent)) {
            for (const cat of readEvent(entry, setName(id)).categories) for (const it of cat.items) {
                const text = String(it.label || it.text).replace(/\s+/g, ' ').trim();
                out.push({ value: `${cat.id}|${it.id}`, label: `${cat.name}: ${text.length > 70 ? `${text.slice(0, 70)}...` : text}`, cat: cat.id, item: it.id, text: text.slice(0, 160) });
            }
        }
    } catch (error) { console.warn('[Roleplay Instructions] story rules items', error); }
    if (itemCache.has(id)) itemCache.delete(id);
    itemCache.set(id, out);
    while (itemCache.size > MAX_ITEM_CACHE) itemCache.delete(itemCache.keys().next().value);
    return out;
}

// ---------------------------------------------------------------- one rule's pickers

/** The value list: the eight meters as "Happy (0 to 10)", grouped under Feelings and Body (B76). */
function meterSelect(value, onChange) {
    const el = h('select', { class: 'ri-input', 'aria-label': 'Card value', onchange: () => onChange(el.value) },
        METER_GROUPS.map(group => h('optgroup', { label: group }, NUMBERS.filter(n => n.group === group)
            .map(n => h('option', { value: n.id, selected: n.id === value }, `${n.label} (0 to 10)`)))));
    el.value = String(value);
    return el;
}

/** A rule that reads a value the extension no longer tracks: the note, Edit (start the condition again) and Delete. */
function staleFields(rule, change, remove) {
    return h('div', { class: 'ri-note', 'data-rule-stale': '' },
        h('p', {}, `${STALE_NOTE}. It never fires.`),
        h('div', { class: 'ri-row ri-row-tight' },
            button('Edit', () => change(r => { r.when = { kind: 'field' }; }), { kind: 'primary' }),
            button('Delete', remove, { kind: 'ghost' })));
}

function conditionFields(rule, change) {
    const w = rule.when;
    const out = [field('When', '', select(opts(CONDITIONS), w.kind, v => change(r => { r.when = { kind: v }; }), { 'aria-label': 'Condition' }))];
    if (w.kind === 'field' || w.kind === 'step') {
        const number = numberById(w.number);
        const names = isChatOpen() ? subjectsSeen(ctx().chat, number.card) : [];
        if (w.subject && !names.includes(w.subject)) names.unshift(w.subject);
        out.push(field('Value', `${number.label}: ${number.meaning}. Capture keeps each meter from 0 to 10.`,
            meterSelect(w.number, v => change(r => { r.when.number = v; r.when.subject = ''; }))));
        out.push(field('Whose', 'Names come from this chat\'s cards.',
            select([{ value: '', label: 'Anyone' }, ...names.map(n => ({ value: n, label: n }))], w.subject, v => change(r => { r.when.subject = v; }), { 'aria-label': 'Whose value' })));
        if (w.kind === 'field') {
            out.push(field('Compared', '', select([{ value: 'atLeast', label: 'is at least' }, { value: 'atMost', label: 'is at most' }], w.op, v => change(r => { r.when.op = v; }), { 'aria-label': 'Comparison' })),
                field('Number', '', select(range(0, number.max), w.value, v => change(r => { r.when.value = Number(v); }), { 'aria-label': 'Number' })));
        } else {
            const steps = [...range(1, STEP_MAX, n => `rises by ${n} or more`), ...range(STEP_MIN, -1, n => `falls by ${-n} or more`).reverse()];
            out.push(field('Step', 'Meters move in steps of -5 to +5 in one reply.', select(steps, w.value, v => change(r => { r.when.value = Number(v); }), { 'aria-label': 'Step' })));
        }
    }
    if (w.kind === 'varCompare') {
        const vars = customVars();
        out.push(field('Tracker', 'The story trackers of this chat, set at the top of this page.',
            select([{ value: '', label: 'Pick a tracker' }, ...vars.map(v => ({ value: v.id, label: v.label || v.id }))], w.varId,
                v => change(r => { const match = vars.find(x => x.id === v); r.when.varId = v; r.when.varLabel = match?.label || ''; }), { 'aria-label': 'Tracker' })));
        out.push(field('Compared', '', select([{ value: 'atLeast', label: 'is at least' }, { value: 'atMost', label: 'is at most' }], w.op, v => change(r => { r.when.op = v; }), { 'aria-label': 'Comparison' })),
            field('Number', '', numberInput(w.value, { min: -99, max: 99, label: 'Tracker number' }, n => change(r => { r.when.value = n; }, false))));
    }
    if (w.kind === 'due') {
        out.push(field('Due within', 'Story time, read from the thread\'s due time and the story clock. A thread whose due time names no time code can place is left out.',
            numberInput(w.amount, { min: 1, max: 999, label: 'Amount of story time' }, v => change(r => { r.when.amount = v; }, false)),
            select(opts({ minutes: 'minutes', hours: 'hours', days: 'days' }), w.unit, v => change(r => { r.when.unit = v; }), { 'aria-label': 'Unit of story time' })));
    }
    if (w.kind === 'replies') out.push(field('Reply number', '', numberInput(w.value, { min: 1, max: 9999, label: 'Reply number' }, v => change(r => { r.when.value = v; }, false))));
    return out;
}

function bigField(rule, change) {
    return field('This rule can start a calm spell', 'When it fires, new things pause for the calm replies set in Story pacing.',
        toggle(rule.big, v => change(r => { r.big = v; }, false), 'Calm spell after this rule'));
}

function effectFields(rule, change) {
    const t = rule.then;
    const effectOpts = Object.getOwnPropertyNames(EFFECTS).map(value => ({ value, label: EFFECTS[value] }));
    const out = [field('Then', 'No rule switches a preset block or a World Info entry.', select(effectOpts, t.kind, v => change(r => { r.then = { kind: v }; }), { 'aria-label': 'Effect' }))];
    if (t.kind === 'direction') {
        out.push(field('Next-reply guidance', 'Sent privately with the reply the rule fires on.',
            textArea(t.text, v => change(r => { r.then.text = v; }, false), { 'aria-label': 'Next-reply guidance wording', maxLength: 600, rows: 2 })));
        const vars = customVars();
        out.push(field('Also reset a tracker', 'The tracker returns to its lowest value when the rule fires.',
            select([{ value: '', label: 'None' }, ...vars.map(v => ({ value: v.id, label: v.label || v.id }))], t.alsoReset?.varId || '',
                v => change(r => {
                    if (!v) delete r.then.alsoReset;
                    else { const hit = vars.find(x => x.id === v); r.then.alsoReset = { varId: v, label: hit?.label || '' }; }
                }),
                { 'aria-label': 'Also reset a tracker' })));
        return out;
    }
    if (t.kind === 'setVar' || t.kind === 'addVar' || t.kind === 'resetVar') {
        const vars = customVars();
        out.push(field('Tracker', 'The story trackers of this chat, set at the top of this page.',
            select([{ value: '', label: 'Pick a tracker' }, ...vars.map(v => ({ value: v.id, label: v.label || v.id }))], t.varId,
                v => change(r => { const match = vars.find(x => x.id === v); r.then.varId = v; r.then.label = match?.label || ''; }), { 'aria-label': 'Tracker' })));
        if (t.kind === 'setVar' || t.kind === 'addVar') out.push(field('Number', t.kind === 'setVar' ? 'The tracker is set to this number when the rule fires.' : 'This is added to the tracker when the rule fires.',
            numberInput(t.value, { min: -99, max: 99, label: 'Tracker number' }, n => change(r => { r.then.value = n; }, false))));
        return out;
    }
    if (t.kind === 'triggerNext') {
        out.push(field('Next-reply guidance', 'Sent privately with the reply after the one the rule fires on.',
            textArea(t.text, v => change(r => { r.then.text = v; }, false), { 'aria-label': 'Surprise wording', maxLength: 600, rows: 2 })));
        return out;
    }
    const sets = knownSets('events');
    if (!sets.length) { out.push(h('p', { class: 'ri-help' }, 'Add an event list first; its items are listed here.')); return out; }
    out.push(field('Event list', '', select([{ value: '', label: 'Pick a list' }, ...sets.map(id => ({ value: id, label: setName(id) }))], t.set,
        v => change(r => { r.then = { kind: r.then.kind, set: v }; }), { 'aria-label': 'Event list' })));
    if (t.set) {
        const holder = h('div', { class: 'ri-control' }, h('p', { class: 'ri-help' }, 'Reading the list...'));
        setItems(t.set).then(items => {
            holder.replaceChildren(items.length ? select([{ value: '', label: 'Pick an item' }, ...items], t.item ? `${t.cat}|${t.item}` : '', v => {
                const it = items.find(x => x.value === v);
                change(r => { Object.assign(r.then, it ? { cat: it.cat, item: it.item, label: it.text } : { cat: '', item: '', label: '' }); });
            }, { 'aria-label': 'Event item' }) : h('p', { class: 'ri-help' }, 'This list has no items yet.'));
        });
        out.push(field('Event item', t.kind === 'add' ? 'The item stays out of rolls until the rule fires; then it joins the pool of the list\'s next roll.' : 'The item stays out of rolls until the rule fires; from then on it is in the pool.', holder));
    }
    return out;
}

function repeatFields(rule, change) {
    const p = rule.repeat;
    return [field('How often', '"Each time it becomes true" waits until the condition has been false once, then fires each time it turns true.',
        select(opts(REPEATS), p.kind, v => change(r => { r.repeat = { kind: v }; }), { 'aria-label': 'How often' })),
    p.kind === 'every' ? field('Replies between', '', numberInput(p.every, { min: 1, max: 999, label: 'Replies between firings' }, v => change(r => { r.repeat.every = v; }, false))) : null];
}

// ---------------------------------------------------------------- the page

const view = { scope: '', newTracker: null };

function listFor(scope) { return (scope ? setRules()[scope] || [] : chatRules()).map(normalRule); }

/** One tracker's card: its value now, and its update mode tucked away (W3-2B progressive disclosure). */
function trackerCard(v, liveValue, redraw) {
    const remove = () => {
        const cs = chatState();
        cs.customVars = cs.customVars.filter(x => x !== v);
        saveChatState();
        redraw();
    };
    return h('div', { class: 'ri-card ri-tight', 'data-story-tracker': v.id },
        h('div', { class: 'ri-row' }, h('strong', {}, v.label || v.id), chip(`${liveValue}, from ${v.min} to ${v.max}`),
            h('div', { class: 'ri-row ri-row-tight' }, button('Remove', remove, { kind: 'danger' }))),
        h('details', { class: 'ri-fold' }, h('summary', { class: 'ri-fold-head' },
            h('span', { class: 'ri-chevron', 'aria-hidden': 'true' }, '›'), h('span', { class: 'ri-fold-title' }, 'How it updates')),
            h('div', { class: 'ri-fold-body' },
                field('How it updates', 'Capture reads each reply and moves it, JS drift moves it a fixed step each reply, and Rules or manual leaves it to rules or you.',
                    select(Object.entries(VAR_MODES).map(([value, label]) => ({ value, label })), v.updateMode,
                        value => { v.updateMode = value; saveChatState(); redraw(); }, { 'aria-label': `How ${v.label || v.id} updates` })),
                v.updateMode === 'drift' ? field('Step per reply', 'Added to the tracker each reply, between its low and high values.',
                    numberInput(v.driftStep, { min: -20, max: 20, label: `Drift step for ${v.label || v.id}` }, n => { v.driftStep = n; saveChatState(); })) : null)));
}

/** The Story trackers section at the top of the page: three one-click starters, and each tracker's mode folded away. */
function trackerSection(redraw) {
    const vars = customVars();
    const liveValues = new Map(currentVars().map(v => [v.id, v.value]));
    const add = tracker => {
        const list = customVars();
        if (!list.some(v => v.id === tracker.id)) { list.push(normalVar({ ...tracker })); saveChatState(); }
        redraw();
    };
    return section('Story trackers',
        h('p', { class: 'ri-help' }, 'A tracker follows a number through the story, like Suspicion rising while someone hides something. Rules and the reply check read it; nothing here calls a model.'),
        h('div', { class: 'ri-row' }, STARTER_TRACKERS.map(t => button(`Add ${t.label}`, () => add(t), { kind: 'ghost' }))),
        vars.length ? vars.map(v => trackerCard(v, liveValues.get(v.id) ?? v.value, redraw)) : h('p', { class: 'ri-help' }, 'No trackers yet. Start with one of the three above.'),
        h('details', { class: 'ri-fold', open: !!view.newTracker?.open, ontoggle: e => { (view.newTracker ||= { label: '', min: 0, max: 10, mode: 'capture', step: 1, open: false }).open = !!e.currentTarget.open; } }, h('summary', { class: 'ri-fold-head' },
            h('span', { class: 'ri-chevron', 'aria-hidden': 'true' }, '›'), h('span', { class: 'ri-fold-title' }, 'Add your own tracker')),
            h('div', { class: 'ri-fold-body' }, customTrackerForm(redraw))));
}

/** A small form for a tracker of her own: label, range and update mode. */
function customTrackerForm(redraw) {
    const draft = view.newTracker ||= { label: '', min: 0, max: 10, mode: 'capture', step: 1, open: false };
    const save = () => {
        const id = draft.label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || `tracker-${Date.now().toString(36)}`;
        const list = customVars();
        if (list.some(v => v.id === id)) { toast('info', 'A tracker with that name is already on this chat.'); return; }
        list.push(normalVar({ id, label: draft.label.trim(), value: draft.min, min: draft.min, max: draft.max, updateMode: draft.mode, driftStep: draft.step }));
        saveChatState();
        view.newTracker = null;
        redraw();
    };
    return h('div', {},
        field('Name', 'One or two words, for example Nausea or Heat.', textInput(draft.label, v => { draft.label = v; }, { placeholder: 'Example: Nausea', 'aria-label': 'Tracker name' })),
        h('div', { class: 'ri-grid2' },
            field('From', '', numberInput(draft.min, { min: -99, max: 99, label: 'Lowest value' }, n => { draft.min = n; })),
            field('To', '', numberInput(draft.max, { min: -99, max: 99, label: 'Highest value' }, n => { draft.max = Math.max(draft.min, n); }))),
        field('How it updates', 'Capture reads each reply and moves it, JS drift moves it a fixed step each reply, and Rules or manual leaves it to rules or you.',
            select(Object.entries(VAR_MODES).map(([value, label]) => ({ value, label })), draft.mode, value => { draft.mode = value; draft.open = true; redraw(); }, { 'aria-label': 'How your tracker updates' })),
        draft.mode === 'drift' ? field('Step per reply', 'Added each reply between the low and high values.', numberInput(draft.step, { min: -20, max: 20, label: 'Drift step' }, n => { draft.step = n; })) : null,
        h('div', { class: 'ri-row' }, button('Add this tracker', save, { kind: 'primary' })));
}

export function renderStoryRulesPage(body, app) {
    const redraw = () => { if (app?.render) app.render(); else { body.replaceChildren(); renderStoryRulesPage(body, app); } };
    itemCache.clear();
    const sets = knownSets('events');
    if (view.scope && !sets.includes(view.scope)) view.scope = '';
    const scope = view.scope;
    if (!scope && !isChatOpen()) { body.append(section('Story rules', h('p', { class: 'ri-help' }, 'Open a chat to see its story rules.'))); return; }
    const list = listFor(scope);
    const save = next => saveRules(scope, next);
    const active = new Set(chatState()?.activeSets || []);
    const cards = list.map((rule, index) => {
        // change(edit, draw): edit a copy of the rule and save; pickers redraw, typed values keep the cursor
        const change = (edit, draw = true) => {
            const next = listFor(scope);
            const r = structuredClone(next[index]);
            edit(r);
            next[index] = normalRule(r);
            save(next);
            if (draw) redraw();
            else sentence.textContent = ruleSentence(next[index]);
        };
        const sentence = h('p', { class: 'ri-rule-sentence', 'data-rule-sentence': '' }, ruleSentence(rule));
        const remove = () => { const next = listFor(scope); next.splice(index, 1); save(next); redraw(); };
        if (rule.when.stale) return h('div', { class: 'ri-card', 'data-story-rule': rule.id }, sentence, staleFields(rule, change, remove));
        return h('div', { class: 'ri-card', 'data-story-rule': rule.id },
            h('div', { class: 'ri-row' }, toggle(rule.on, v => change(r => { r.on = v; }, false), 'Rule on'), sentence),
            conditionFields(rule, change), effectFields(rule, change), bigField(rule, change), repeatFields(rule, change),
            h('div', { class: 'ri-row ri-row-tight' }, button('Remove rule', remove, { kind: 'ghost' })));
    });
    const next = isChatOpen() ? upcoming() : null;
    const ready = next?.fired?.length ? h('div', { class: 'ri-note', 'data-story-rules-next': '' }, h('strong', {}, 'With the next reply'),
        h('ul', { class: 'ri-changes' }, firedLines(next.fired).map(line => h('li', {}, line)))) : null;
    if (isChatOpen()) body.append(trackerSection(redraw));
    body.append(section('Story rules',
        h('p', { class: 'ri-help' }, ['Each rule is one sentence: when a card value, a Pending thread or the reply count meets a condition, the next reply carries private next-reply guidance or an event item. No rule asks the model anything.', howItWorks('Code checks the rules after each capture and before each reply. A rule that fired is stored with its reply, so a swipe or delete takes it back.')]),
        field('Kept with', 'Rules saved with an event list work in every chat where that list is on.',
            select([{ value: '', label: 'This chat' }, ...sets.map(id => ({ value: id, label: `Set: ${setName(id)}${active.has(id) ? '' : ' (off in this chat)'}` }))], scope,
                v => { view.scope = v; redraw(); }, { 'aria-label': 'Rules kept with' })),
        ready,
        cards.length ? cards : h('p', { class: 'ri-help' }, scope ? 'This list has no story rules.' : 'This chat has no story rules.'),
        h('div', { class: 'ri-row' }, button('Add rule', () => { save([...listFor(scope), blankRule()]); redraw(); }, { kind: 'primary' }))));
}

/** The link row on Story, Characters. */
export function renderStoryRulesLink(body, app) {
    body.append(h('div', { class: 'ri-note ri-home-link', 'data-home-link': PAGE_ID },
        h('span', {}, 'Use Story rules to send guidance or allow an event based on character values.'),
        button('Open Story rules', async () => {
            try {
                const panel = app || (await import('./panel.js')).app;
                await panel.openPage(PAGE_ID, { focusPage: true });
            } catch (error) { toast('error', error.message); }
        }, { kind: 'ghost' })));
}

let installed = false;
export function installStoryRulesUi() {
    if (installed || !globalThis.SillyTavern?.getContext) return;
    installed = true;
    registerPage({ id: PAGE_ID, group: 'direction', tab: 'plot-goals', label: 'Story rules', order: 2,
        help: 'Send Next-reply guidance or make an event eligible when a tracker value, due time, or reply count meets your rule.',
        aliases: 'story rules tracker values meter step emotion feelings body happy angry sad scared energy pain arousal intoxication pending thread due reply count condition trigger story trackers starter suspicion exhaustion tension', render: renderStoryRulesPage });
    registerPage({ id: LINK_PAGE_ID, group: 'story', tab: 'characters', label: 'Story rules', order: 99,
        help: 'Open the rule editor to use a character’s tracked values as conditions for guidance or events.', aliases: 'story rules', render: renderStoryRulesLink });
    let timer = null;
    onRulesChange(() => {
        clearTimeout(timer);
        timer = setTimeout(async () => {
            const { app } = await import('./panel.js').catch(() => ({}));
            if (app?.tab === PAGE_ID && !app.root?.querySelector('textarea:focus, input:focus')) app.render?.();
        }, 120);
    });
}
try { installStoryRulesUi(); } catch (error) { console.warn('Roleplay Instructions could not add the Story rules page.', error); }
