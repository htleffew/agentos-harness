import { DEFAULT_NPC_AVOID } from '../npc-names.js';
import { DEFAULT_STORY_AVOID, DEFAULT_TURN_LENGTH } from '../defaults.js';
import { executionAction, executionDetails, functionExecution } from './execution.js';
import { executionPreview, executionReceipt, executionScope } from '../execution.js';
import { presetWorkbench } from './preset-workbench.js';
import { copyGuidelinesToInstructions } from '../books.js';
import { bookEntryEditor, receiptEntryEditor } from './book-entry-editor.js';
import { roastVoiceEditor } from './prompts.js';
import { slot, home, homeLink } from './homes.js';
import { listRecords, writeRecord, baseEntries, kindsFor, canAddRecord } from '../records.js';
import { impersonationInspector } from './impersonation.js';
import { axisCell, meterLabel } from '../memory/meters.js';
import { promptComparison, variationEditor } from './prompt-variations.js';
import { promptOwner } from '../prompt-variations.js';
import { renderChatBooks, storyWorldSection } from './chat-books.js';
import { renderReplyDisplayOptions, pronounsSection, versionLine } from './settings.js';
import { dialogueAttributions, thoughtAttributions } from '../dialogue.js';
import { cardMode, setMode, CARDS } from '../cards/catalog.js';
import { trayCardConfig, saveCardConfig } from './tray-settings.js';
import { h, button, select, section, field, textArea, textInput, toggle } from './dom.js';
import { ctx, KEY, isChatOpen, toast, isGenerating, confirmBox } from '../st.js';
import { settings, chatState, saveSettings, saveChatState } from '../store.js';
import { acceptV10Opening } from '../engine.js';
import {
    MODULES, KIND_MODULE, PLOT_KINDS, AXES, defaultWritingGuidance, OPENING, PREFLIGHT, WRITING_PROFILES, writingProfileText, SCENE_CHECKS, sceneCheckId, hostSceneChecks, avoidPhrases,
    isCompanionPreset, activePreset, activeHostPrompts, moduleOwnership, prefs, enabledV10, effectiveModules, reusableAssignments, reusableBookRoles, assignReusableBook, unassignReusableBook, reusableBookNames,
    greetings, draftOpening, setSpeakerColor, chooseAutomaticSpeakerColor, displayColor, backgroundLuminance, readableColor, baseWorld,
} from '../v10.js';

const options = names => names.map(name => ({ value:name, label:name }));
const choices = [{value:'inherit',label:'Inherit preset'}, {value:'on',label:'On'}, {value:'off',label:'Off'}];
const problem = error => toast('error', error.message || String(error));
const entryLabel = kind => ({fact:'Fact',profile:'Portrayal',knowledge:'Knowledge',emotion:'Emotion',relationship:'Relationship',arc:'Arc milestone',seed:'Seed',agenda:'Agenda',event:'Event'})[kind];
const scoped = (label, control) => h('label',{class:'ri-field'},h('span',{class:'ri-label'},label),control);

function profileEditor(local, key, label, fallback, standalone=true, list=false) {
    const chatId=ctx().getCurrentChatId?.();
    const box = textArea(local[key] ?? fallback, () => {}, {rows:5,id:standalone ? `ri-profile-${key}` : undefined,'aria-label':label});
    const badge = h('span',{class:'ri-prompt-badge'});
    const status = h('p',{class:'ri-help',role:'status'});
    const discard = button('Discard draft',()=>{
        box.value=local[key] ?? fallback;
        update('Draft discarded.');
        box.focus();
    },{kind:'ghost'});
    const addDefaults = list ? button('Add missing defaults to draft', () => {
        box.value = avoidPhrases([box.value, fallback].join('\n')).join('\n');
        update('Defaults added to the draft. Save list to apply.');
    }, {kind:'ghost'}) : null;
    const validate = value=> typeof value==='string' && value.length<=12000 ? '' : 'Keep the guidance within 12,000 characters.';
    function assertScope() { if (ctx().getCurrentChatId?.()!==chatId) throw new Error('Open the originating chat to save its guidance.'); }
    function commit() {
        assertScope();
        const problem=validate(box.value);
        if (problem) throw new Error(problem);
        local[key]=box.value.trim();
        box.value=local[key];
        saveChatState();
        update('Saved for this chat.');
    }
    let restoreValue;
    const undo=button('Undo restore',()=>{
        try {
            assertScope();
            if (local[key]!==undefined) throw new Error('The active guidance changed after the restore.');
            local[key]=restoreValue;
            box.value=restoreValue;
            saveChatState();
            restoreValue=undefined; undo.hidden=true;
            update('Previous guidance restored.');
        } catch (error) { update(error.message); }
    },{kind:'ghost'});
    undo.hidden=true;
    const variations = !list && variationEditor({owner:promptOwner('chat',chatId,key),readDraft:()=>box.value,
        readActive:()=>local[key] ?? fallback,loadDraft:value=>{box.value=value;update('');},applyDraft:commit,validate});
    const compare = h('details',{},h('summary',{},'Compare with installed default'));
    const differences=h('div'); compare.append(differences);
    function refreshCompare() {
        if (compare.open) differences.replaceChildren(promptComparison({before:fallback,after:box.value,beforeLabel:'Installed default'}));
    }
    compare.ontoggle=refreshCompare;
    const form = h('details',{class:'ri-card ri-tight'},h('summary',{},label,' ',badge),
        h('p',{class:'ri-help'},list ? 'One entry per line, and matches appear in reply Notes. Changes apply to this chat.' : 'Changes apply to this chat.'),box,
        h('div',{class:'ri-row'},button(list ? 'Save list' : 'Save guidance',()=>{
            try { commit(); } catch (error) { update(error.message); }
        },{kind:'primary'}),discard,button('Restore default',()=>{
            try {
                assertScope();
                restoreValue=local[key]; undo.hidden=restoreValue===undefined;
                delete local[key];
                box.value=fallback;
                saveChatState();
                update('Restored the default for this chat.');
            } catch (error) { update(error.message); }
        },{kind:'ghost'}),undo,addDefaults),compare,variations && variations.root,status);
    function update(message) {
        badge.textContent = Object.hasOwn(local,key) ? 'Customized' : 'Default';
        const dirty = box.value!==(local[key] ?? fallback);
        form.toggleAttribute('data-ri-dirty',dirty);
        discard.hidden=!dirty;
        status.textContent=message;
        variations && variations.updateDraftStatus();
        refreshCompare();
    }
    box.addEventListener('input',()=>update(''));
    update('');
    return form;
}

function renderOpening(local, redraw) {
    const list = greetings();
    const state = h('div',{class:'ri-note',id:'ri-opening-feedback',role:'status',hidden:true});
    const notice = text=>{state.textContent=text;state.hidden=false;};
    const execution=h('div');
    const scope=executionScope(), preset=activePreset();
    const form=h('div');
    let draft, controller;
    const area = textArea('',()=>{}, {rows:8, 'aria-label':'Opening preview'});
    const initialGreeting=list.length ? '0' : 'new';
    const markDraft=()=>{area.dataset.v10Draft='';form.dataset.riDirty='';};
    area.addEventListener('input',()=>{markDraft();refreshExecution();});
    const direction = textArea('',markDraft, {placeholder:'Optional direction for a new opening', 'aria-label':'Opening direction'});
    const card = select([{value:'new',label:'Start a blank opening'},...list.map((_,i)=>({value:String(i),label:i ? `Alternate greeting ${i}` : 'First message'}))], initialGreeting,value=>{
        draft = null; area.value = value === 'new' ? '' : list[Number(value)]; markDraft(); refreshExecution();
    },{'aria-label':'Opening source'});
    area.value = list[0] || '';
    const cancel=button('Cancel opening request',()=>controller?.abort(new Error('Opening request cancelled. Your draft is still available.')));
    cancel.hidden=true;
    async function requestOpening(options) {
        area.dataset.v10Draft='';
        controller=new AbortController();
        cancel.hidden=false;
        try { return await draftOpening({...options,signal:controller.signal}); }
        finally { controller=null;cancel.hidden=true; }
    }
    const run = async (event, stateOnly) => {
        if (card.disabled) return;
        const trigger = event.currentTarget;
        trigger.disabled = card.disabled = accept.disabled = area.disabled = direction.disabled = true;
        notice('Preparing opening…');
        try {
            if (stateOnly && !area.value.trim()) throw new Error('Choose or enter a greeting first.');
            draft = await requestOpening(stateOnly ? {text:area.value} : {direction:direction.value});
            if (!stateOnly) card.value='new';
            area.value = draft.prose;
            markDraft();
            notice('Review the draft before using it. Edits are checked against the proposed story facts.');
        } catch (error) { notice(error.message); }
        finally {trigger.disabled=card.disabled=accept.disabled=area.disabled=direction.disabled=false;refreshExecution();}
    };
    const needsRead=()=>!!area.value.trim() && !draft && !/<story_update[ >]/i.test(area.value);
    const accept = button('Use this opening',async () => {
        accept.disabled = card.disabled = area.disabled = direction.disabled = true;
        try {
            if (executionScope() !== scope || activePreset() !== preset) throw new Error('The chat or preset changed.');
            const text = area.value;
            if (!text.trim()) throw new Error('Choose, generate, or enter an opening first.');
            if (needsRead()) {
                notice('Reading opening state…');
                draft = await requestOpening({text});
            }
            if (executionScope() !== scope || activePreset() !== preset) throw new Error('The chat or preset changed.');
            await acceptV10Opening(draft,text); redraw();
        } catch(error) {
            notice(error.message);
            state.scrollIntoView({block:'nearest'});
            accept.disabled=card.disabled=area.disabled=direction.disabled=false;
            refreshExecution();
        }
    }, {kind:'primary'});
    function refreshExecution() {
        accept.textContent=needsRead() ? 'Read state and use this opening' : 'Use this opening';
        if (needsRead()) executionAction(accept);
        else { delete accept.dataset.riModelCost; accept.removeAttribute('aria-description'); }
        execution.replaceChildren(functionExecution('storyOpening',{receipt:executionReceipt('storyOpening')}));
    }
    refreshExecution();
    const available = (ctx().chat || []).length <= 1 && !ctx().chat?.[0]?.extra?.[KEY]?.v10;
    form.append(scoped('Choose a greeting',card),scoped('Opening direction',direction),
            h('label',{class:'ri-row'},h('input',{type:'checkbox',checked:local.openingPlayerThoughts===true,onchange:event=>{
                local.openingPlayerThoughts=event.currentTarget.checked;saveChatState();
            }}),'Allow the generated opening to write my character’s internal thoughts'),
            h('div',{class:'ri-row'},executionAction(button('Generate opening',event=>run(event,false))),executionAction(button('Read state from selected greeting',event=>run(event,true))),cancel),state,execution,
            scoped('Review or edit opening',area),h('p',{class:'ri-help'},'Using this opening sets the first reply and files its story facts in this chat.'),accept);
    return section('Opening setup',available ? form : h('p',{class:'ri-help'},'Opening setup is available at the start of a chat.'),
        profileEditor(local,'opening','Opening message guidance',OPENING),
        slot(['systemOpening','readGreeting','openingPlayerThoughts','sceneOpening'],'Customize opening and greeting prompts'));
}

function guidelineScope(local, book, entry) {
    const old = local.guidelineScopes;
    const scope = { ...(old && Object.hasOwn(old, book) ? old[book][entry.uid] : null) };
    const save = (key, value) => {
        if (prefs() !== local) return;
        const scopes = local.guidelineScopes ||= {};
        const entries = Object.hasOwn(scopes, book) ? scopes[book] : {};
        if (value === '' || value === true) delete scope[key];
        else scope[key] = value;
        entries[entry.uid] = scope;
        Object.defineProperty(scopes, book, { value:entries, writable:true, configurable:true, enumerable:true });
        saveChatState();
    };
    return h('details', { class:'ri-book-scope' },
        h('summary', {}, 'Chat-specific conditions'),
        scoped('Use this entry in this chat', h('input', { type:'checkbox', checked:scope.enabled!==false, onchange:event=>save('enabled',event.currentTarget.checked) })),
        scoped('Required extension feature', select([{value:'',label:'Any'}, ...Object.entries(MODULES).map(([value,label])=>({value,label}))],scope.module || '',value=>save('module',value))),
        scoped('Character in scene', textInput(scope.character || '',value=>save('character',value.trim()),{placeholder:'Any character'})),
        scoped('Scene location', textInput(scope.location || '',value=>save('location',value.trim()),{placeholder:'Any location'})));
}

function reusableBookControls(local, redraw, app) {
    const assigned = reusableAssignments(local);
    const available = reusableBookNames().filter(name => !baseWorld(local).some(book => book.name === name) && !assigned.some(book => book.name === name));
    const roles = Object.entries(reusableBookRoles);
    const role = select(roles.map(([value,label]) => ({value,label})), 'guidelines', () => {}, {'aria-label':'Reusable book role'});
    const picker = select([{value:'',label:'Choose an existing book'}, ...options(available)], '', () => {}, {'aria-label':'Existing reusable book'});
    return section('Lore books for guidance and reference',
        h('p', { class: 'ri-help' }, 'Import Lore books through SillyTavern World Info, then choose them here.'),
        field('Role for books you add', 'Guidelines supply writing directions. Use a Lore book as a reference for facts about people, places, or anything else.', role),
        assigned.length ? h('p', {class:'ri-help'}, 'Pausing a book stops its use here. Unassigning leaves any World Info selection in effect.') : null,
        h('div', {class:'ri-row'}, picker, button('Assign book', () => {
            if (!picker.value) return;
            try { assignReusableBook(picker.value, role.value); redraw(); } catch (error) { problem(error); }
        })),
        assigned.map(book => h('div', {class:'ri-card ri-tight ri-assigned-book', 'data-book-name':book.name},
            h('strong', {}, book.name),
            h('p', {class:'ri-help'}, reusableBookRoles[book.role]),
            h('div', {class:'ri-row'},
                button(book.on === false ? 'Enable in this chat' : 'Pause in this chat', () => { assignReusableBook(book.name, book.role, book.on === false); redraw(); }),
                button('Unassign', () => { unassignReusableBook(book.name); redraw(); }, {kind:'ghost'}),
                book.role === 'guidelines' ? button('Copy to Random instructions', async event => {
                    const control = event.currentTarget;
                    control.disabled = true;
                    try {
                        const name = await copyGuidelinesToInstructions(book.name);
                        toast('success','Created an instruction list. Review it before turning it on.');
                        if (prefs() === local) {
                            await app.openPage('instructions',{editor:{view:'set',name},focusPage:true});
                        }
                    } catch (error) { problem(error); }
                    finally { control.disabled = false; }
                }, {kind:'ghost', title:'Review the copied guidance before turning it on'}) : null),
            bookEntryEditor(book.name, { reusable:true,
                entryOptions: book.role === 'guidelines' ? entry => guidelineScope(local, book.name, entry) : null,
            }))));
}

function renderBooks(local, redraw, app) {
    return section('World Info books',
        button('Choose Base books', () => app.openPage('books-memory'), { kind: 'ghost' }),
        reusableBookControls(local, redraw, app),
        h('div',{class:'ri-row'},
            button('Review World Info selections',()=>app.openPage('sent'),{kind:'ghost'}),
            button('World Info display settings',()=>app.openPage('display'),{kind:'ghost'})));
}

function editRecord(original, save, cancel, kinds) {
    const modules = effectiveModules();
    const type = select(options(kinds.filter(k=>k===original?.kind || modules[KIND_MODULE[k]])),original?.kind || kinds.find(k=>modules[KIND_MODULE[k]]),render,{'aria-label':'Record type'});
    type.disabled = !!original;
    const root = h('div',{class:'ri-state-editor'});
    const id = textInput(original?.id || '',()=>{}, {'aria-label':'Record ID',disabled:!!original,maxLength:64});
    const subject = textInput(original?.subject || '',()=>{}, {'aria-label':'Subject or speaker'});
    const text = textArea(original?.text || '',()=>{}, {'aria-label':'Record text'});
    const lock = h('input',{type:'checkbox',checked:original?.protected ?? !original});
    const chosenLocks = new Set();
    const dirty = () => {root.dataset.riDirty='';};
    root.addEventListener('input',dirty);
    root.addEventListener('change',dirty);
    function render() {
        const k = type.value;
        const inputs = {};
        const string = (key,label) => {
            const value = Array.isArray(original?.[key]) ? original[key].join(', ') : original?.[key] ?? '';
            inputs[key] = textInput(value,()=>{}, {'aria-label':label});
            return scoped(label,inputs[key]);
        };
        const choice = (key,label,values,fallback) => {
            inputs[key] = select(options(values),original?.[key] ?? fallback,()=>{}, {'aria-label':label});
            return scoped(label,inputs[key]);
        };
        const flag = (key,label,initial) => {
            inputs[key] = h('input',{type:'checkbox',checked:original?.[key] ?? initial});
            return h('label',{},inputs[key], ' ',label);
        };
        const axes = {};
        const profileLocks = {};
        root.replaceChildren(h('p',{class:'ri-help'},'This chat · Saves to the current Memory book entries.'),
            scoped('Record type',type),scoped(original ? 'Record ID' : 'Record ID (optional)',id),scoped('Subject',subject),scoped('Record',text),
            h('label',{},lock,' Protect this record from automatic changes'));
        if (k === 'knowledge') root.append(choice('basis','Source type',['observed','reported','rumor','belief'],'observed'),flag('private','Limit to relevant character',true));
        if (k === 'fact') {
            const picker = inputs.baseEntry = select([{ value: '', label: 'None' }], '', () => {}, { 'aria-label': 'Base book entry', disabled: true });
            baseEntries().then(entries => {
                for (const entry of entries) picker.append(h('option', { value: JSON.stringify([entry.book, String(entry.uid)]) },
                    `${entry.book}: ${entry.comment || entry.key?.[0] || `Entry ${entry.uid}`}`));
                if (original?.baseEntry) {
                    const match = entries.find(entry => String(entry.uid) === original.baseEntry && (!original.baseBook || original.baseBook === entry.book));
                    if (match) picker.value = JSON.stringify([match.book, String(match.uid)]);
                }
                picker.disabled = false;
            }).catch(problem);
            root.append(string('aliases','Relevance aliases'),string('link','Related plot record ID'),
                scoped('Base book entry', picker),choice('baseRelation','Relationship to Base book',['extends','updates-present','contradicts'],'extends'));
        }
        if (k === 'relationship') root.append(string('other','Other character'),string('perspective','One-sided perspective'));
        if (k === 'profile') {
            root.append(string('voice','Voice'),string('facet','Current facet or mask'),string('aliases','Aliases'));
            for (const [key,label] of [['text','Portrayal'],['voice','Voice'],['aliases','Aliases'],['facet','Facet']]) {
                const info = original?.profileFields?.[key];
                profileLocks[key] = h('input',{type:'checkbox',checked:info?.locked ?? false,onchange:()=>chosenLocks.add(key)});
                const target = key === 'text' ? text : inputs[key];
                target.addEventListener('input',()=>{
                    if (!chosenLocks.has(key)) profileLocks[key].checked = true;
                });
                const reset = original?.baseline?.[key] !== undefined ? button('Restore source',()=>{
                    const source = original.baseline[key];
                    target.value = Array.isArray(source) ? source.join(', ') : source;
                    profileLocks[key].checked = false;
                    chosenLocks.add(key);
                    dirty();
                },{kind:'ghost'}) : null;
                root.append(h('div',{class:'ri-row'},h('label',{},profileLocks[key],` Protect ${label.toLowerCase()}`),
                    info ? h('span',{class:'ri-help'},`Revision ${info.revision} · ${info.source}`) : null,reset));
            }
        }
        if (k === 'emotion') {
            root.append(string('target','Feeling toward'),string('counterweight','Coexisting feeling'));
            const scores = h('div',{class:'ri-grid2'});
            for (const axis of AXES) {
                axes[axis] = h('input',{type:'number',min:0,max:10,value:axisCell(original?.axes,axis) ?? '', 'aria-label':meterLabel(axis)});
                scores.append(scoped(meterLabel(axis),axes[axis]));
            }
            root.append(scores,string('outward','Outward behavior'));
        }
        if (k === 'agenda') root.append(string('whereabouts','Established whereabouts'));
        if (k === 'agenda') for (const [key,label] of [['from','Starting place'],['to','Destination'],['departed','Departure story minute'],['minutes','Minimum travel minutes']]) {
            const input = textInput(original?.travel?.[key] ?? '',()=>{}, {'aria-label':label});
            inputs[`travel.${key}`] = input;
            root.append(scoped(label,input));
        }
        if (PLOT_KINDS.includes(k)) root.append(choice('status','Status',['open','done','retired'],'open'),
            string('parent','Parent arc ID'),string('requires','Required record IDs (comma separated)'),string('location','Required location'),string('due','Due story minute'),
            string('payoff','Optional payoff guidance'),string('outcome','Established outcome'),flag('schedule','Allow automatic scheduling',false),string('weight','Selection weight'),string('spacing','Minimum spacing in replies'));
        const failure = h('p',{role:'status',class:'ri-help'});
        const submit = button('Save record',async()=>{
            submit.disabled=true;
            try {
                const value = {kind:k,id:id.value.trim(),subject:subject.value,text:text.value,protected:lock.checked};
                if (!value.text.trim()) {text.focus();throw new Error('Enter the record text.');}
                if (value.id && !/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(value.id)) {id.focus();throw new Error('Use a letter or number to start the record ID. Use letters, numbers, hyphens, or underscores.');}
                if (['profile','knowledge','emotion','relationship','agenda'].includes(k) && !value.subject.trim()) {
                    subject.focus();throw new Error('Enter the character’s name in Subject.');
                }
                for (const [key,input] of Object.entries(inputs)) {
                    if (key.startsWith('travel.')) {
                        if (!input.value.trim()) continue;
                        const field = key.slice(7);
                        (value.travel||={})[field]=['departed','minutes'].includes(field) ? Number(input.value) : input.value.trim();
                    } else if (key === 'baseEntry') {
                        if (input.disabled) continue;
                        if (input.value) [value.baseBook, value.baseEntry] = JSON.parse(input.value);
                        else value.baseEntry = '';
                    } else if (input.type === 'checkbox') value[key]=input.checked;
                    else if (['requires','aliases'].includes(key)) value[key]=input.value.split(',').map(x=>x.trim()).filter(Boolean);
                    else if (['due','weight','spacing'].includes(key)) { if (input.value.trim()) value[key]=Number(input.value); }
                    else value[key]=input.value;
                }
                if (Object.keys(axes).length) value.axes=Object.fromEntries(Object.entries(axes).filter(([,input])=>input.value!=='').map(([key,input])=>[key,Number(input.value)]));
                if (k === 'profile') {
                    value.lockFields=Object.keys(profileLocks).filter(key=>profileLocks[key].checked);
                    if (original?.source) value.changedFields=Object.keys(profileLocks).filter(key=>{
                        const fallback = key==='aliases' ? [] : '';
                        return chosenLocks.has(key) || JSON.stringify(value[key] ?? fallback) !== JSON.stringify(original[key] ?? fallback);
                    });
                    value.baseline=original?.baseline;
                }
                await save(value,{create:!original});
            } catch(error) {failure.textContent=error.message;submit.disabled=false;}
        },{kind:'primary'});
        root.append(h('div',{class:'ri-row'},submit,button('Cancel',cancel)),failure);
    }
    render();
    return root;
}

/**
 * The record editor in a holder: record null adds one of kinds, a record edits it. Saving writes through writeRecord (a
 * memory chat files it as your record in chat data) and calls redraw. Used by the record pages and by Story World.
 */
export function recordEditorOpener(editor, kinds, redraw) {
    const scope=executionScope();
    const save = async (value,options)=>{
        if (scope!==executionScope()) throw new Error('The chat changed. Open this record in its own chat.');
        await writeRecord(value,options);
        if (scope===executionScope()) redraw();
    };
    return async record=>{
        if (editor.querySelector('[data-ri-dirty]') && !await confirmBox('Discard your unsaved record edits?')) return;
        if (scope!==executionScope()) return;
        const form=editRecord(record,save,()=>editor.replaceChildren(),kinds);
        editor.replaceChildren(form);
        editor.scrollIntoView({block:'nearest'});
        editor.querySelector('input,select,textarea')?.focus({preventScroll:true});
    };
}

function renderRecords(redraw, title, kinds, app) {
    const list = h('div');
    const editor = h('div');
    const scope=executionScope();
    const key=JSON.stringify([scope,title]);
    const filters=app.recordFilters ||= new Map();
    const status=h('p',{role:'status',class:'ri-help'},'Loading records…');
    const search=textInput(filters.get(key) || '',value=>{
        filters.set(key,value);
        filter();
    },{type:'search','aria-label':`Search ${title.toLowerCase()}`,placeholder:'Search by name, wording or status'});
    let records=[];
    const open = recordEditorOpener(editor,kinds,redraw);
    listRecords(kinds).then(rows=>{
        records=rows;
        filter();
    }).catch(error=>{status.textContent=error.message;});
    function filter() {
        const words=search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
        const shown=records.filter(record=>words.every(word=>[record.id,record.subject,record.other,record.text,record.status,
            record.protected ? 'Protected' : '',entryLabel(record.kind)].join(' ').toLowerCase().includes(word)));
        status.textContent=records.length ? `Showing ${shown.length} of ${records.length} records.` : 'No records yet.';
        list.replaceChildren(...(shown.length ? shown.map(record=>h('details',{class:'ri-card ri-tight'},
            h('summary',{},[entryLabel(record.kind),record.subject || record.id,record.other,record.status,record.protected && 'Protected'].filter(Boolean).join(' · ')),
            h('p',{},record.text),record.voice && h('p',{class:'ri-help'},`Voice · ${record.voice}`),
            record.baseline?.sources?.length && h('p',{class:'ri-help'},`Sources · ${record.baseline.sources.join(' · ')}`),
            record.baseEntry && record.baseRelation==='contradicts' && h('p',{class:'ri-note'},'Base book conflict. This correction applies in this chat.'),
            h('p',{class:'ri-help'},['This chat',record.id,record.basis,record.source==='user'?'Edited by you':record.quote].filter(Boolean).join(' · ')),
            button('Edit',()=>open(record))))
            : records.length ? [h('p',{class:'ri-help'},'No records match the search.')] : []));
    }
    return section(title,h('div',{class:'ri-row'},search,canAddRecord(kinds) ? button('Add record',()=>open(null),{kind:'primary'}) : null),status,editor,list);

}

function renderSpeakers(local) {
    const target = document.querySelector('#chat .last_mes .mes_text');
    return section('Dialogue colors',
        Object.entries(local.speakers || {}).map(([key,speaker])=>{
            const picker=h('input',{type:'color',value:speaker.color,'aria-label':`Color for ${speaker.name}`});
            const status=h('span',{class:'ri-help'});
            const sample=h('q',{class:'ri-speaker-sample'},'I’m ready when you are.');
            const update=()=>{
                const theme = target && displayColor(speaker.color,target);
                const rendered = theme || displayColor(speaker.color,null);
                status.textContent=`Saved ${speaker.color}${rendered && rendered!==speaker.color ? ` · Displayed ${rendered}` : ''}${theme || !target ? '' : ' · Contrast background applied'}`;
                sample.style.color=displayColor(speaker.color,null) || 'inherit';
            };
            update();
            picker.addEventListener('input',()=>{try {setSpeakerColor(key,picker.value);update();refreshDialogue();}catch(error){problem(error);}});
            return h('div',{class:'ri-card ri-tight'},h('div',{class:'ri-row'},h('label',{},picker,speaker.name),sample),status,
                h('div',{class:'ri-row'},button('Use automatic color',()=>{
                    try {picker.value=chooseAutomaticSpeakerColor(key);update();refreshDialogue();} catch(error) {problem(error);}
                },{kind:'ghost'})));
        }), !Object.keys(local.speakers || {}).length ? h('p',{class:'ri-help'},'Characters appear here as dialogue or thoughts identify them.') : null);
}

function advancedPrompts(preset, app) {
    return section('Advanced prompts',
        activeHostPrompts() ? presetWorkbench(preset,app) : h('p',{class:'ri-help'},'SillyTavern does not expose preset prompt blocks.'),
        h('div',{id:'ri-planning-prompts'},slot(['planGuidance','proseFirst'],'Customize planning and prose prompts')),home('impersonation-prompts',impersonationInspector()));
}

function presetLinks(app) {
    return h('div',{class:'ri-note ri-home-link','data-home-link':'preset'},
        h('span',{},'Open Preset prompts to see the active preset, block bank, stack, feature suppliers and saved loadouts.'),
        button('Open Prompts and presets, Preset prompts',()=>app.openPage('presets'),{kind:'ghost'}));
}

function composerLinks(app) {
    return h('section',{id:'ri-composer-settings',class:'ri-section'},
        h('h3',{class:'ri-section-title'},'Quick action bar'),
        h('p',{class:'ri-help'},'The bar above the message box, its pins and the library of saved quick actions are set in Quick actions.'),
        h('div',{class:'ri-row'},button('Open Quick actions, Bar',()=>app.openPage('quick-bar',{focusPage:true}),{kind:'ghost'}),
            button('Open Quick actions, Library',()=>app.openPage('quick-library',{focusPage:true}),{kind:'ghost'})));
}


/** The tray cards of one feature (module ids), so a feature's own page sets how they show under replies. */
const featureCards = moduleIds => CARDS.filter(card => moduleIds.includes(card.module));

/** How the feature's cards show under replies: Off, Strip only or In the tray, applied to every card of the feature. */
function showInTrayControl(moduleIds) {
    const cards = featureCards(moduleIds);
    if (!cards.length) return null;
    const config = trayCardConfig();
    const modes = new Set(cards.map(card => cardMode(config, card.id)));
    const mode = modes.size === 1 ? [...modes][0] : 'tray';
    const apply = value => {
        let next = trayCardConfig();
        for (const card of cards) next = setMode(next, card.id, value);
        saveCardConfig(next);
    };
    return field('Show under replies', 'How these cards appear beneath each reply. What each card shows is set beside it under its own page.',
        select([{ value: 'off', label: 'Off' }, { value: 'strip', label: 'Strip only' }, { value: 'tray', label: 'In the tray' }], mode, value => apply(value), { 'aria-label': 'Show under replies' }));
}

/** The on/off switch and the Show under replies control for a feature, at the top of the feature's own page. */
function featureControls(moduleIds, modules, local, redraw, app, preset) {
    const ownership = moduleOwnership(preset);
    return h('section', { class: 'ri-section ri-feature-controls' },
        moduleIds.map(id => {
            const owner = ownership[id];
            if (owner && !owner.usesExtension) {
                return field(MODULES[id], 'The preset supplies this feature.',
                    button('Open Preset prompts', () => app.openPage('presets'), { kind: 'ghost' }));
            }
            return field(MODULES[id], null,
                toggle(!!modules[id], value => { (local.modules ||= {})[id] = value; saveChatState(); redraw(); }, MODULES[id]));
        }),
        showInTrayControl(moduleIds));
}

const roastVoice = () => {
    const editor = roastVoiceEditor(['structuredRoast','roastFeedback'],'Roast commentator voice and feedback');
    editor.dataset.promptSlot = '';
    editor.dataset.promptIds = 'structuredRoast roastFeedback';
    return home('roast-voice',editor);
};

export function renderV10(body, app, page) {
    if (!isChatOpen()) {
        if (page==='v10') body.append(presetLinks(app),composerLinks(app),roastVoice(),advancedPrompts(activePreset(),app),versionLine());
        if (page==='display') {
            body.append(homeLink(app,'roast-voice','The Roast commentator voice is edited in {page}.'));
            renderReplyDisplayOptions(body,app);
        }
        return;
    }
    const local = prefs();
    const redraw = () => {
        app.render();
        import('./sent.js').then(module=>module.refreshUnderRepliesSoon(0));
    };
    const preset = activePreset();
    const modules = effectiveModules();
    const chatFlag = (key, label, hint, defaultOn = false) => field(label,hint,
        select(choices.slice(1),(local[key] ?? defaultOn) ? 'on':'off',value=>{local[key]=value==='on';saveChatState();redraw();},
            {id:`ri-${key}`,'aria-label':label}));
    const replyScreening = () => section('Reply screening',
        profileEditor(local,'avoidPhrases','Stock phrases to avoid',DEFAULT_STORY_AVOID,true,true),
        home('npc-avoid',profileEditor(local,'avoidNpcNames','New NPC names to avoid',DEFAULT_NPC_AVOID,true,true)),
        chatFlag('vexaVocab','Vexa banned words','When it is on, the extension screens each reply against a bundled copy of the Vexa reference preset\'s ban list as well as your Stock phrases to avoid list, and checks for a half smile or an almost laugh, a freeze used as the whole reaction, and a reassuring phrase. Matches appear in Notes.'),
        chatFlag('proseMetrics','Show the count and dialogue share','When it is on, Notes shows the word count and dialogue share even when no Turn length target is set. When a target is set, Notes shows them anyway.'),
        chatFlag('proseAudit','Review recent writing with the reply','Add a short review of recurring writing patterns when at least two earlier story replies are available. Notes show which revisions support each finding.'),
        slot(['proseReview'],'Customize the writing review prompt'),
        executionDetails([
            executionPreview('prose-screen',{stage:'code',label:'Reply screening',trigger:'When the reply is accepted.'}),
            executionPreview('prose-audit',{stage:'reply',label:'Review and next-turn guidance',trigger:'On an ordinary story reply when enabled or supported guidance is ready.'}),
        ]));
    const discipline = () => {
        const saved = local.proseDiscipline ||= { resolution: false, omniscience: false, slop: true };
        const flag = (key, label, hint) => field(label, hint,
            select(choices.slice(1), saved[key] ? 'on' : 'off', value => { saved[key] = value === 'on'; saveChatState(); redraw(); },
                { id: `ri-discipline-${key}`, 'aria-label': label }));
        return section('Writing discipline',
            h('p', { class: 'ri-help' }, 'The reply check screens each reply for these writing habits and shows matches in the Notes card. They only point at wording, so the voice stays yours.'),
            flag('slop', 'Extra stock phrase checks', 'Also screens definitive verdicts, summarized thinking, labeled feelings and frozen moments.'),
            flag('omniscience', 'Show, don\'t know', 'Screens narration that states what nobody on screen could know yet.'),
            flag('resolution', 'End on tension', 'Screens replies that close the scene with a neat wrap-up and asks for the moment to stand.'));
    };
    const turnLength = () => {
        const target = { ...DEFAULT_TURN_LENGTH, ...(local.turnLength || {}) };
        const update = patch => {
            local.turnLength = { ...target, ...patch };
            saveChatState();
            redraw();
        };
        const set = (key, low, high) => event => {
            const raw = event.currentTarget.value;
            const value = String(raw).trim() === '' ? DEFAULT_TURN_LENGTH[key] : Number(raw);
            const next = { ...target, [key]: Number.isFinite(value) ? Math.max(low, Math.min(high, Math.round(value))) : DEFAULT_TURN_LENGTH[key] };
            if (next.min >= next.max) next.max = Math.min(3000, next.min + 50);
            local.turnLength = next;
            saveChatState();
            redraw();
        };
        return section('Turn length',
            h('label',{class:'ri-row'},
                h('input',{type:'checkbox',checked:target.on===true,onchange:event=>update({ on:event.currentTarget.checked })}),
                'Set a word range for each reply'),
            target.on ? h('div',{class:'ri-grid2'},
                scoped('Lowest word count',h('input',{type:'number',min:100,max:2000,value:target.min,'aria-label':'Lowest word count',onchange:set('min',100,2000)})),
                scoped('Highest word count',h('input',{type:'number',min:150,max:3000,value:target.max,'aria-label':'Highest word count',onchange:set('max',150,3000)})),
                scoped('Dialogue share, percent',h('input',{type:'number',min:0,max:100,value:target.dialogue,'aria-label':'Dialogue share, percent',onchange:set('dialogue',0,100)}))) : null,
            h('p',{class:'ri-help'},target.on
                ? 'The extension sends the range and the dialogue share with the reply request and the opening request, and Notes shows the reply\'s count and dialogue share beside the target. If the highest number is at or below the lowest, the extension raises the highest to 50 words above the lowest.'
                : 'This switch is off. When it is on, the extension sends a word range and a dialogue share with the reply request and the opening request, and Notes shows the reply\'s count and dialogue share beside the target.'));
    };
    if (page === 'books') {
        if (app.loreTarget) {
            const target=app.loreTarget;
            const back = () => app.back();
            body.append(section('World Info entry',receiptEntryEditor(target,back,(name,entry)=>
                reusableAssignments(local).some(book=>book.name===name && book.role==='guidelines')
                    ? guidelineScope(local,name,entry) : null),
                target.fromReview && button('View all World Info books',()=>app.openPage('books'),{kind:'ghost'})));
            return;
        }
        const manage = enabledV10();
        body.append(storyWorldSection(app));
        if (manage) body.append(renderBooks(local,redraw,app));
        body.append(renderChatBooks(app, { assignedEditors:manage }));
        return;
    }
    if (page === 'v10') {
        body.append(presetLinks(app),composerLinks(app),
            isCompanionPreset(preset)
                ? chatFlag('generatePlan','Request a reply plan','The extension asks for a brief outline before the prose. Show Reply planning in Reply Display controls its card.')
                : h('p',{class:'ri-help'},'To request a reply plan from the extension, select the Roleplay Instructions V10 companion preset in AI Response Configuration.'));
        body.append(roastVoice(),homeLink(app,'world-budget','Memory, budgets and catch-up are in {page}.'),advancedPrompts(preset,app),versionLine());
        return;
    }
    if (!enabledV10()) {
        body.append(h('div',{class:'ri-note'},h('p',{},'Turn on Roleplay Instructions to use this page.')));
        return;
    }
    // Each feature's own page carries its on/off switch and Show under replies; the content below collapses when off.
    switch (page) {
        case 'display':
            body.append(featureControls(['roast', 'roastFeedback'], modules, local, redraw, app, preset),
                section('Reply Display',
                chatFlag('showStreamSections','Show arriving story sections','Preview the reply cards as their fields arrive. Turn off for a single progress line.',true),
                chatFlag('showPlanning','Show Reply planning','Show any emitted outline in a collapsed disclosure.',true),
                chatFlag('showLore','World Info under replies','Show a collapsed card with the selected entries and their source books. This controls visibility only.',true),
                button('Review World Info selections',()=>app.openPage('sent'),{kind:'ghost'}),
                chatFlag('showRoast','Show Roast cards','Show the saved Roast beneath its reply. Choose the commentator voice below.',true),
                chatFlag('keepTurnGuidance','Keep exact story guidance','Save confirmed extension guidance for inspection in Reply guidance history.'),
                homeLink(app,'roast-voice','The Roast commentator voice is edited in {page}.')));
            renderReplyDisplayOptions(body,app);
            break;
        case 'opening': body.append(renderOpening(local,redraw)); break;
        case 'facts':
            body.append(featureControls(['state'], modules, local, redraw, app, preset));
            if (modules.state) body.append(renderRecords(redraw,'Chat Facts',kindsFor('facts'),app),
                slot(['structuredFacts','structuredRepair'],'Customize fact and repair prompts'));
            break;
        case 'plots':
            body.append(featureControls(['plots', 'worldEvents'], modules, local, redraw, app, preset));
            if (modules.plots) body.append(renderRecords(redraw,'Plot Records',kindsFor('plots'),app),
                slot(['autonomousEvent','optionalOpportunity','structuredSchedule','structuredOutcomes','lockedPayoff','checkPlot'],'Customize plot and event prompts'));
            break;
        case 'portrayal':
            body.append(featureControls(['knowledge'], modules, local, redraw, app, preset), pronounsSection(app));
            if (modules.knowledge) body.append(renderRecords(redraw,'Portrayal & Knowledge',kindsFor('portrayal'),app),
                homeLink(app,'npc-avoid','New NPC names to avoid are set in {page}, Reply screening.'),slot(['structuredPortrayal','structuredKnowledge','checkKnowledge'],'Customize portrayal and knowledge prompts'));
            break;
        case 'emotion': {
            body.append(featureControls(['emotions', 'relationships'], modules, local, redraw, app, preset));
            if (modules.emotions) {
                const tuning=local.emotion ||= {};
                const dial=(key,label,min,max,fallback)=>scoped(label,h('input',{type:'number',min,max,value:tuning[key]??fallback,'aria-label':label,onchange:e=>{
                    tuning[key]=Math.max(min,Math.min(max,Number(e.currentTarget.value)||0));saveChatState();
                }}));
                body.append(section('Emotion tuning',h('div',{class:'ri-grid2'},dial('baseline','Baseline',0,10,3),dial('persistence','Persistence in replies',0,40,3),dial('recovery','Recovery per reply',0,10,1),
                    scoped('Sensitivity',select(options(['flexible','subtle','responsive']),tuning.sensitivity || 'flexible',value=>{tuning.sensitivity=value;saveChatState();})))));
            }
            if (modules.emotions || modules.relationships) body.append(renderRecords(redraw,'Emotions & Relationships',kindsFor('emotion'),app),
                slot(['emotionSensitivity','checkEmotion','structuredEmotions','structuredRelationships'],'Customize emotion and relationship prompts'));
            break;
        }
        case 'speakers':
            body.append(featureControls(['colors'], modules, local, redraw, app, preset));
            if (modules.colors) body.append(renderSpeakers(local),slot(['speakerGuidance'],'Customize speaker attribution prompt'));
            break;
        case 'writing': {
            const hostChecks = hostSceneChecks();
            body.append(featureControls(['style', 'preflight'], modules, local, redraw, app, preset),
                section('Writing profile',
                field('Portrayal intensity','Choose the shared guidance used in this chat. Existing character material still has priority.',
                    select([{value:'default',label:'Follow live writing guidance'},...Object.keys(WRITING_PROFILES).map(key=>
                        ({value:key,label:key==='grounded' ? 'Grounded realism' : 'Heightened drama'}))],local.writingProfile || 'default',
                    value=>{local.writingProfile=value;saveChatState();redraw();},{'aria-label':'Portrayal intensity'})),
                local.writingProfile && writingProfileText(local.writingProfile) ? h('p',{class:'ri-help'},writingProfileText(local.writingProfile)) : null,
                slot(Object.values(WRITING_PROFILES),'Customize portrayal profiles')),
                home('live-guidance',profileEditor(local,'style','Live writing guidance',defaultWritingGuidance())),
                home('scene-checks',profileEditor(local,'preflight','Continuity guidance',PREFLIGHT)),
                section('Continuity guidance for this chat',
                    h('p',{class:'ri-help'},modules.preflight ? 'The extension sends these enabled checks with a normal reply. Any checks marked Theirs are sent by the preset.'
                        : 'The extension’s checks are off for this chat. Any checks marked Theirs are sent by the preset.'),
                    ...Object.entries(SCENE_CHECKS).map(([key,label])=>h('label',{class:'ri-row'},
                        h('input',{type:'checkbox',disabled:!!hostChecks[key],checked:!!hostChecks[key] || local.sceneChecks?.[key]!==false,onchange:event=>{
                            (local.sceneChecks ||= {})[key]=event.currentTarget.checked;saveChatState();
                        }}),label,hostChecks[key] && h('span',{class:'ri-help'},`Theirs · ${hostChecks[key]}`))),
                    slot([...Object.keys(SCENE_CHECKS).map(sceneCheckId),'sceneSolo','sceneEnsemble','sceneUnknown','sceneContinue'],'Customize individual scene checks')),
                turnLength(),
                replyScreening(),
                discipline());
            break;
        }
    }
}

export function refreshDialogue() {
    const active = enabledV10();
    const on = active && effectiveModules().colors;
    const local = ctx().chatMetadata?.[KEY]?.v10;
    const speakers = new Map(Object.values(local?.speakers || {}).flatMap(person=>person.aliases.map(alias=>[alias,person])));
    const owner = active ? moduleOwnership().colors : null;
    const hideLabels = active && (!owner || owner.usesExtension);
    const mark = `${on?1:0}${hideLabels?1:0}`;
    // Read each message's surface once, before any span is written, so a write does not make the browser lay out per span.
    const shown = [];
    const colored = on && speakers.size;
    for (const mes of document.querySelectorAll('#chat .mes')) {
        const area = mes.querySelector('.mes_text');
        const message = ctx().chat?.[Number(mes.getAttribute('mesid'))];
        if (!area || message?.is_user || message?.is_system) continue;
        shown.push({ area, background: colored ? backgroundLuminance(area) : null });
    }
    for (const { area, background } of shown) {
        for (const span of area.querySelectorAll('.ri-speaker-label')) if (!hideLabels) span.replaceWith(...span.childNodes);
        for (const span of area.querySelectorAll('.ri-speaker-text')) {
            const speaker = speakers.get(span.dataset.speaker);
            if (on && speaker) colorDialogue(span,speaker.color,background);
            else span.replaceWith(...span.childNodes);
        }
        if (!hideLabels && (!on || !speakers.size)) continue;
        for (const paragraph of area.querySelectorAll('p, li')) {
            if (paragraph.querySelector('.ri-speaker-text') || paragraph.closest('blockquote, pre')) continue;
            // Narration an earlier pass found no dialogue in stays as it is until the reply or these switches change.
            if (paragraph.dataset.riNarr === mark) continue;
            const labels = paragraph.querySelectorAll('.ri-speaker-label');
            if (!on && labels.length) continue;
            for (const label of labels) label.replaceWith(...label.childNodes);
            const nodes = [];
            const emphasis = new Map();
            let source = '';
            const walker = document.createTreeWalker(paragraph,NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
            while (walker.nextNode()) {
                const node = walker.currentNode;
                if (node.nodeName === 'BR') source += '\n';
                if (node.nodeType !== Node.TEXT_NODE) continue;
                const start = source.length;
                source += node.textContent;
                const end = source.length;
                nodes.push({node,start,end});
                const italic = node.parentElement?.closest('em, i');
                if (italic) emphasis.set(italic,{start:emphasis.get(italic)?.start ?? start,end,thought:true});
            }
            const thoughts = thoughtAttributions(source,[...emphasis.values()]);
            const matches = [...dialogueAttributions(source),...thoughts].sort((a,b)=>b.start-a.start || Number(b.thought)-Number(a.thought));
            for (const match of matches) {
                const key = match.name.toLowerCase().replace(/\s+/g,' ');
                const speaker = speakers.get(key);
                if (on && speaker) {
                    const span = h('span',{class:`ri-speaker-text${match.thought ? ' ri-speaker-thought' : ''}`,'data-speaker':key,title:speaker.name});
                    if (wrapTextRange(nodes,match.start,match.end,span,match.thought)) colorDialogue(span,speaker.color,background);
                }
                if (hideLabels && match.labelStart !== undefined) {
                    wrapTextRange(nodes,match.labelStart,match.start,h('span',{class:'ri-speaker-label',hidden:true}));
                }
            }
            paragraph.dataset.riNarr = mark;
        }
    }
}

function wrapTextRange(nodes, start, end, span, thought = false) {
    const first = nodes.find(item=>item.start <= start && start < item.end);
    const last = nodes.find(item=>item.start < end && end <= item.end);
    const excluded = thought ? 'code, a, q' : 'code, a, em, i';
    if (!first || !last || first.node.parentElement?.closest(excluded) || last.node.parentElement?.closest(excluded)) return false;
    const range = document.createRange();
    range.setStart(first.node,start-first.start);
    range.setEnd(last.node,end-last.start);
    span.append(range.extractContents());
    range.insertNode(span);
    return true;
}

function colorDialogue(span,saved,background) {
    // The surface was read once for the whole message; only the colour is worked out here.
    const theme = background === null ? null : readableColor(saved,background);
    span.classList.toggle('ri-speaker-panel',!theme);
    span.style.color = theme || displayColor(saved,null) || '';
}

let refreshTimer;
const themeSignature = () => {
    const html = typeof document === 'undefined' ? null : document.documentElement;
    const body = typeof document === 'undefined' ? null : document.body;
    const cs = body ? getComputedStyle(body) : null;
    return [
        html?.dataset?.theme || '',
        body?.dataset?.theme || '',
        cs?.backgroundColor || '',
        cs?.color || '',
        cs?.getPropertyValue('--SmartThemeBodyColor') || '',
        cs?.getPropertyValue('--SmartThemeEmColor') || '',
        cs?.getPropertyValue('--SmartThemeQuoteColor') || '',
    ].join('|');
};
let lastThemeSig = typeof document !== 'undefined' ? themeSignature() : '';
let themeCheck = 0;
const themeObserver = typeof MutationObserver === 'function' && typeof document !== 'undefined' ? new MutationObserver(()=>{
    // A burst of class and style changes makes one read, after the browser has applied them.
    if (themeCheck) return;
    const check = () => {
        themeCheck = 0;
        if (!enabledV10() || !effectiveModules().colors) return;
        const sig = themeSignature();
        if (sig === lastThemeSig) return;
        lastThemeSig = sig;
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(refreshDialogue,100);
    };
    themeCheck = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(check) : setTimeout(check,16);
}) : null;
if (themeObserver) for (const root of [document.documentElement,document.body]) if (root) themeObserver.observe(root,{attributes:true,attributeFilter:['class','style','data-theme']});
