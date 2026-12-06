// Each random choice tab owns its list, create form and shared wording controls.
import { h, button, field, select, textInput, section } from './dom.js';
import { slot, home } from './homes.js';
import { knownSets, createSet, adoptSet, setInfo } from '../books.js';
import { toast, isChatOpen } from '../st.js';
import { enabledV10, effectiveModules } from '../v10.js';
import { instructionSetCard, openSet, openable } from './sets.js';
import { EVENT_KINDS, eventSetCard, createEventSet } from './events.js';

const pages = {
    instructions: { title:'Your instruction lists', add:'Add instruction list', empty:'No instruction lists yet.' },
    events: { title:'Event lists', add:'Add event list' },
    style: { title:'Style lists', add:'Add style list' },
};

// Keep each form's draft when the menu redraws or another tab opens.
const forms = new Map();

async function addSet(app, kind, form) {
    if (form.pending || (form.existing && !form.book)) return;
    const name = form.name.trim();
    const book = form.book;
    if (!form.existing && !name) { form.error = 'Give the list a name.'; app.render(); return; }
    form.pending = true;
    try {
        if (form.existing) {
            const added = await adoptSet(book);
            app.cache = {};
            forms.delete(kind);
            if (added.length === 1 && setInfo(added[0]).kind === 'instructions') { await openSet(app, added[0]); return; }
            toast(added.length ? 'success' : 'info', added.length ? `Added lists from "${book}".` : `The lists from "${book}" are already available.`);
        } else if (kind === 'instructions') {
            const made = await createSet(name);
            app.cache = {};
            forms.delete(kind);
            await openSet(app, made);
        } else {
            await createEventSet(app, EVENT_KINDS[kind], name);
            forms.delete(kind);
        }
        app.render();
    } catch (error) { toast('error', error.message); }
    finally { form.pending = false; }
}

function addForm(app, kind, form, books) {
    if (form.existing && !books.includes(form.book)) form.book = books[0] || '';
    const entry = form.existing
        ? field('Book to open', 'Open an Instruction book to edit its list. For a Lore book, open it and use Convert to an Instruction book to make an editable copy.',
            select(books.map(name => ({ value:name, label:name })), form.book, value => { form.book = value; }))
        : field('Name', '', textInput(form.name, value => { form.name = value; }, { 'aria-label':'Name for the new list', maxLength:120 }));
    return h('div', { class:'ri-card ri-pick', 'data-add-set':'' }, entry,
        form.error && h('p', { class:'ri-note ri-note-warn', role:'status' }, form.error),
        h('div', { class:'ri-row' },
            button(form.existing ? 'Open' : 'Create', () => addSet(app, kind, form), { kind:'primary', disabled:form.existing && !form.book }),
            button('Cancel', () => { if (!form.pending) { forms.delete(kind); app.render(); } }, { kind:'ghost' })));
}

export function renderSetList(body, app, kind) {
    const config = pages[kind];
    const instruction = kind === 'instructions';
    const event = EVENT_KINDS[kind];
    const notice = event && app[event.route]?.notice;
    if (notice) body.append(h('p', { class:'ri-note', role:'status' }, notice));
    const names = knownSets(kind);
    const books = instruction ? openable() : [];
    const showForm = existing => {
        if (forms.get(kind)?.pending) return;
        forms.delete(kind);
        forms.set(kind, { existing, name:'', book:'', error:'' });
        if (forms.size > 10) {
            for (const key of forms.keys()) {
                if (forms.size <= 10) break;
                if (!forms.get(key)?.pending) forms.delete(key);
            }
        }
        app.render();
    };
    const actions = h('div', { class:'ri-row' },
        button(config.add, () => showForm(false), { kind:'primary' }),
        books.length > 0 && button('Use an existing book', () => showForm(true), { kind:'ghost' }));
    const form = forms.get(kind);
    const editor = form && addForm(app, kind, form, books);
    if (!instruction) {
        body.append(actions);
        if (editor) body.append(editor);
    }

    const cards = names.length
        ? names.map(name => instruction ? instructionSetCard(app, name) : eventSetCard(app, name, event))
        : h('div', { class:'ri-empty' }, config.empty || `No ${config.title.toLowerCase()} yet.`);
    if (instruction) {
        const setup = !names.length && !knownSets('events').length && !knownSets('style').length && isChatOpen()
            && h('div', { class:'ri-note' },
                button('Set up this chat', () => app.openPage('v10'), { kind:'ghost' }));
        body.append(
            h('section', { class:'ri-section' },
                h('h3', { class:'ri-section-title' }, config.title),
                actions, editor, setup, cards),
            h('section', { class:'ri-section' },
                h('h3', { class:'ri-section-title' }, 'Wording sent to the model'),
                h('p', { class:'ri-help' }, 'Edit how the extension phrases instructions in reply requests, or edit the prompts for Write with AI.'),
                home('instruction-wording', slot(['instructionOrder', 'overdueOrder', 'finalOrder', 'instructionAgency'], 'Customize in-chat instruction wording', { contextual:true })),
                slot(['versionRules', 'modelVersionRules', 'systemVersions'], 'Customize Write with AI prompts')));
    } else if (kind === 'events') {
        body.append(section(config.title,
            enabledV10() && h('div', { class:'ri-note' },
                h('p', {}, `Plot offers are ${effectiveModules().worldEvents ? 'on' : 'off'} for this chat. They can suggest developments of their own.`),
                button('Change plot offers', () => app.openPage('plots'), { kind:'ghost' })),
            home('event-wording', slot(['event'], 'Customize in-chat story event wording', { contextual:true })),
            slot(['eventWriterRules', 'anywhere', 'situationRules', 'complicationRules', 'driverRules', 'toneRules', 'stakeRules', 'rewriteRules', 'systemItems', 'systemRewrite'], 'Customize Write with AI prompts'),
            cards));
    } else {
        body.append(section(config.title,
            home('style-wording', slot(['style'], 'Customize in-chat writing style wording', { contextual:true })),
            slot(['styleWriterRules', 'systemStyleItems'], 'Customize Write with AI prompts'),
            cards));
    }
}
