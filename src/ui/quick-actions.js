import { ctx, heldGroupContinuationComposer, isChatOpen, isGenerating, KEY, on, readComposer, toast, triggerContinuation, triggerSwipe, writeComposer } from '../st.js';
import { canonSet, knownSets } from '../books.js';
import { chatState, saveChatState, saveSettings, settings } from '../store.js';
import { app } from './panel.js';
import { taskLabels } from './destinations.js';
import { button, field, h, select, textArea, textInput, captureView, restoreView } from './dom.js';
import { executionDetails } from './execution.js';
import { executionPreview } from '../execution.js';
import { impersonationInspector } from './impersonation.js';
import { kindOf, listQuickActions, loadQuickActionSources, optionsRequest, QUICK_ACTION_KINDS,
    quickActionOwner, readQuickAction, resolveQuickAction, rollQuickAction, rollQuickActionDie, standingPrompt, withStandingPrompt } from '../quick-actions.js';
import { restoreStandingPrompt, saveStandingPrompt } from './quick-action-fields.js';
import { mountComposerBar, placeBar, renderBar, renderLookPage, setBarStatus, setHostGenerating, toggleBarHidden } from './composer-bar.js';
import { openGenerateSheet } from './generate-sheet.js';
import { cachedOptions, clearOptionsRunning, currentOptionsKey, rememberOptions, showOptions, showOptionsRunning } from './results-sheet.js';
import { openQueueSheet } from './queue-sheet.js';
import { queueRoll } from '../dice.js';
import { loadStyles } from './theme/styles.js';
import { registerPage } from './page-registry.js';
import { renderQuickActionLibrary, requestQuickActionEdit } from './quick-action-library.js';
import { cancelGuidedTurn, guidedPreview, guidedTarget, guidedVersions, runGuidedTurn, selectGuidedVersion, undoGuidedContinuation } from '../guided-turns.js';
import { freshHistoryCapability } from '../guided-context.js';
import { armFreshStart, cancelQueued, freshRemaining, moveQuickPin, pinQuickAction, queueCapability,
    queueDirections, queuedRetry, quickChat, quickChatIdentity, rememberQuickActions, restoreHeldRetryDraft, retryQueuedReply, stopFreshStart } from '../quick-action-chat.js';

const families = {
    steer: { title:'Next-reply guidance', primary:'Queue with my next message' },
    swipe: { title:taskLabels.alternate, primary:taskLabels.generateAlternate },
    continue: { title:taskLabels.continue, primary:taskLabels.continue },
    draft: { title:'Impersonate', primary:'Write my next message' },
};
const sessions = new Map();
let session;
let overlay;
let opener;
let composerAtOpen;
let focusComposer;
let returnToPanel;
let knownChat;
let composer;
const composerDrafts = new Map();
const isolated = new Set();
const actionRow = (...children) => h('div', {class:'ri-quick-row'}, children);
const info = value => h('p', {class:'ri-help'}, value);
const status = value => h('p', {class:'ri-quick-status', role:'status'}, value);
const unit = family => ({family, cues:[], direction:'', mode:'', freshStart:'', visibility:'default', required:false, twist:'',
    repeatOrders:false, keepManualEdits:false, rerollDice:false});
const editorFor = family => session.editors[family] ||= unit(family);
const openComposer = () => document.querySelector('#send_textarea');

function snapshot(input) {
    return input && {value:input.value, start:input.selectionStart, end:input.selectionEnd, direction:input.selectionDirection};
}

function restoreComposer(value) {
    const input = openComposer();
    if (!input || !value) return;
    if (input.value !== value.value) {
        input.value = value.value;
        input.dispatchEvent(new Event('input', {bubbles:true}));
    }
    input.setSelectionRange(value.start ?? input.value.length, value.end ?? input.value.length, value.direction || 'none');
}

function resizeSheet() {
    const viewport = globalThis.visualViewport;
    if (!overlay || !viewport) return;
    overlay.style.setProperty('--ri-quick-height', `${viewport.height}px`);
    overlay.style.setProperty('--ri-quick-top', `${viewport.offsetTop}px`);
    overlay.style.setProperty('--ri-quick-left', `${viewport.offsetLeft}px`);
    overlay.style.setProperty('--ri-quick-width', `${viewport.width}px`);
    requestAnimationFrame(()=>{
        const active=document.activeElement;
        if (overlay?.contains(active) && active.matches('input,textarea,select')) active.scrollIntoView({block:'nearest'});
    });
}

function releaseBackground() {
    for (const node of isolated) node.inert=false;
    isolated.clear();
}

function isolateBackground() {
    releaseBackground();
    for (const node of document.body.children) {
        if (node===overlay || node.inert) continue;
        node.inert=true;
        isolated.add(node);
    }
}

function enterSheet() {
    isolateBackground();
}

function closeSheet({restore = true} = {}) {
    if (!overlay) return;
    const resume=returnToPanel;
    returnToPanel=null;
    overlay.removeEventListener('focusin',enterSheet);
    overlay.remove();
    releaseBackground();
    overlay = null;
    document.removeEventListener('keydown',tabInSheet,true);
    globalThis.visualViewport?.removeEventListener('resize', resizeSheet);
    globalThis.visualViewport?.removeEventListener('scroll', resizeSheet);
    if (restore && knownChat === quickChatIdentity()) {
        if (focusComposer && composerAtOpen) {
            openComposer()?.focus({preventScroll:true});
            openComposer()?.setSelectionRange(composerAtOpen.start, composerAtOpen.end, composerAtOpen.direction);
        } else opener?.focus({preventScroll:true});
    }
    opener = composerAtOpen = null;
    if (restore) resume?.();
}

function tabInSheet(event) {
    if (event.key==='Enter' && event.target===openComposer()) {
        event.preventDefault();
        event.stopPropagation();
    }
    if (event.key === 'Escape') {
        if (event.target.closest('select')) return;
        event.preventDefault();
        closeSheet();
        return;
    }
    if (event.key !== 'Tab') return;
    const focusable = [...overlay.querySelectorAll('button, a[href], summary, input, select, textarea, [tabindex="0"]')]
        .filter(node => !node.disabled && node.getClientRects().length > 0 && node.tabIndex >= 0);
    const edges = event.shiftKey ? [focusable[0], focusable.at(-1)] : [focusable.at(-1), focusable[0]];
    if (document.activeElement === edges[0] || !overlay.contains(document.activeElement)) {
        event.preventDefault();
        edges[1]?.focus();
    }
}

export function openQuickActions(family, index, trigger = document.activeElement, returning, resumePanel, action) {
    if (!isChatOpen() || !settings().enabled) return;
    knownChat = quickChatIdentity();
    session = sessions.get(knownChat);
    if (!session) {
        session = {chat:knownChat, view:'root', editors:{}};
    } else {
        sessions.delete(knownChat);
    }
    sessions.set(knownChat, session);
    while (sessions.size > 20) sessions.delete(sessions.keys().next().value);
    const drafts = session.editors.draft;
    if (drafts) saveDraftBatches(drafts,session);
    opener = trigger;
    const input = openComposer();
    composerAtOpen = snapshot(input);
    focusComposer = document.activeElement === input;
    returnToPanel=returning?.resumePanel || resumePanel;
    if (!overlay) {
        overlay = h('div',{class:'ri-quick-overlay',onclick:event=>{ if (event.target === overlay) closeSheet(); }});
        document.body.append(overlay);
        overlay.addEventListener('focusin',enterSheet,{once:true});
        document.addEventListener('keydown',tabInSheet,true);
        globalThis.visualViewport?.addEventListener('resize', resizeSheet);
        globalThis.visualViewport?.addEventListener('scroll', resizeSheet);
        resizeSheet();
    }
    session.history=[];
    session.view='root';
    session.family='';
    if (returning) {
        composerAtOpen=returning.composer;
        focusComposer=returning.focusComposer;
        session.history=returning.history;
        session.view=returning.view;
        session.family=returning.family;
        renderSheet();
        restoreView(overlay.querySelector('.ri-quick-scroll'),returning.snapshot,overlay.querySelector('#ri-quick-heading'));
        return;
    }
    if (family) chooseFamily(family, index);
    else renderSheet();
    if (action) selectFavorite(editorFor(family), {reference:action.id,title:action.title}, true);
    // Move from a focused composer into an editor when the shortcut has one.
    // The original focus and selection are restored when the sheet closes.
    const direction=focusComposer && (family==='steer' || family==='draft') &&
        overlay.querySelector('textarea[aria-label="Your direction"]');
    (direction || overlay.querySelector('[data-quick-close]'))?.focus({preventScroll:true});
}

function sheetLocation() {
    return {view:session.view,family:session.family,
        snapshot:captureView(overlay.querySelector('.ri-quick-scroll'))};
}

function show(view, family = session.family, replace = false) {
    if (!replace && (session.view!==view || session.family!==family)) session.history.push(sheetLocation());
    if (view==='browse' && session.view!==view && session.library) session.library.reenter=true;
    session.view=view;
    session.family=family;
    renderSheet();
}

function backInSheet() {
    const previous=session.history.pop();
    if (!previous) return closeSheet();
    session.view=previous.view;
    session.family=previous.family;
    renderSheet();
    restoreView(overlay.querySelector('.ri-quick-scroll'),previous.snapshot,overlay.querySelector('#ri-quick-heading'));
}

function chooseFamily(family, index) {
    const edit = editorFor(family);
    if (family === 'swipe' || family === 'continue') {
        // Reopening an unfinished action keeps the exact target until the user selects another.
        if (index !== undefined || !edit.target || (!edit.direction && !edit.cues.length && !edit.lastAttempt)) edit.target = guidedTarget(index);
    }
    show('family',family);
}

function joinGuidance(edit) {
    return [...(edit.cues || []).map(cue => cue.text), edit.direction].filter(Boolean).join('\n\n');
}


async function resolveForSheet(edit, reference) {
    const action = typeof reference === 'string' ? readQuickAction(reference) : reference;
    if (!action) throw new Error('This quick action was removed. Open Manage to recover it.');
    const sources = action.source ? await loadQuickActionSources({family:edit.family}) : [];
    return {...resolveQuickAction(action, {sources, twist:edit.twist, variables:{direction:edit.direction}}),
        reference, usesDirection:action.text?.includes('{{direction}}')};
}

function addResolved(edit, cue) {
    const existing = edit.cues.findIndex(picked => picked.id === cue.id);
    if (existing >= 0) edit.cues[existing] = cue;
    else edit.cues.push(cue);
}

async function selectFavorite(edit, shortcut, customize = false) {
    const owner = session;
    try {
        if (edit.running) return;
        const selected=edit.cues.findIndex(cue=>cue.reference===shortcut.reference);
        if (selected>=0 && !customize) {
            edit.cues.splice(selected,1);
            renderSheet();
            return;
        }
        // A translated menu command opens the extension's own pending review.
        const action = readQuickAction(shortcut.reference);
        if (action?.operation === 'queue') { show('pending'); return; }
        if (customize || action?.twistTypes?.length || action?.requiresDirection || action?.operation === 'repair' || edit.family === 'draft' && !shortcut.pinned) {
            edit.mode = 'select';
            if (action?.requiresDirection && !edit.direction.trim()) {
                edit.awaiting = shortcut;
                renderSheet();
                return;
            }
        }
        const cue = await resolveForSheet(edit, shortcut.reference);
        if (session !== owner || owner.chat !== quickChatIdentity()) return;
        const hasInput = edit.mode === 'select' || edit.direction.trim() || edit.cues.length;
        addResolved(edit, cue);
        edit.error = '';
        if (!hasInput && shortcut.pinned) await submit(edit);
        else renderSheet();
    } catch (error) {
        edit.error = `${shortcut.title || 'This action'}: ${error.message}`;
        if (session === owner) renderSheet();
    }
}

function immediateLabel(entry, stage) {
    const title = entry.title;
    const prefix = {steer:'Queue',swipe:'Swipe with',continue:'Continue with',draft:'Draft with'}[entry.family];
    return `${prefix} ${title}${stage==='additional' ? ' · 1 model call' : ''}`;
}

function shelf(entries, edit) {
    return h('div',{class:'ri-quick-shelf'}, entries.map(entry => {
        const chosen = edit.cues.some(cue=>cue.reference === entry.reference);
        const preview = previewFor(edit);
        const definition=readQuickAction(entry.reference);
        const canRun = entry.pinned && !edit.mode && !edit.direction && !edit.cues.length &&
            !definition?.operation && !definition?.requiresDirection && !definition?.twistTypes?.length;
        const label = canRun ? immediateLabel({...entry,family:edit.family},preview.stages.at(-1)?.stage) : entry.title;
        const pick = button(label, () => selectFavorite(edit, entry));
        if (entry.pinned && !definition?.operation && !definition?.requiresDirection && !definition?.twistTypes?.length) {
            pick.dataset.favoriteLabel=entry.title;
            pick.dataset.favoriteRun=immediateLabel({...entry,family:edit.family},preview.stages.at(-1)?.stage);
        }
        if (!canRun) {
            pick.setAttribute('aria-label',label);
            pick.setAttribute('aria-pressed',String(chosen));
        }
        return h('div',{class:'ri-quick-shelf-option'},actionRow(pick, entry.pinned && button('Adjust for this turn', () => selectFavorite(edit, entry, true))),
            definition && info(quickActionOwner(definition)));

    }));
}

function pendingView() {
    const state = quickChat();
    const entries = state?.pending || [];
    const remaining = freshRemaining();
    return h('div',{}, !entries.length && info('No directions are waiting for your next message.'),
        remaining > 0 && actionRow(info(`Fresh start · ${remaining} story replies remaining`), button('Stop Fresh start', () => { stopFreshStart(); renderSheet(); })),
        ...entries.map((entry, index) => h('article',{class:'ri-quick-card'},
            h('strong',{},entry.rows.map(row=>row.title).filter(Boolean).join(' · ') || `Guidance ${index + 1}`),
            entry.rows.map(row=>h('p',{},`${row.visibility === 'visible' ? 'Visible OOC' : 'Private'} · ${row.required ? 'Required direction' : 'Optional'}`, h('br'),row.text)),
            entry.freshStart && info(entry.freshStart === 'five' ? 'Fresh start for five story replies' : 'Fresh start for this action'),
            entry.roll && info(entry.roll.text),
            session.pendingEdit === entry.id && h('div',{},entry.rows.map((row, i) => field(row.title || `Guidance ${i + 1}`, '',
                textArea(row.text,text=>{session.queueEdits[i] = text;},{'aria-label':row.title || `Guidance ${i + 1}`})))),
            actionRow(session.pendingEdit === entry.id ? button('Save wording', () => {
                if (state.bindings?.some(binding=>binding.entries.some(row=>row.id===entry.id))) {
                    session.notice = 'This direction is attached to a sent message. Retry or cancel it to start over.';
                } else if (session.queueEdits.some(text=>!text.trim())) session.notice = 'Enter wording for each direction.';
                else {
                    entry.rows.forEach((row,i)=>{ row.text = session.queueEdits[i]; });
                    saveChatState();
                    session.pendingEdit = null;
                }
                renderSheet();
            }) : button('Edit wording', () => { session.pendingEdit = entry.id; session.queueEdits = entry.rows.map(row=>row.text); renderSheet(); }),
            button('Cancel direction', () => { cancelQueued(entry.id); renderSheet(); })))),
        queuedRetry() && button(session.retrying ? 'Retrying…' : 'Retry reply to this message', async () => {
            session.retrying = true;
            renderSheet();
            try { await retryQueuedReply(); } catch (error) { session.notice = error.message; }
            session.retrying = false;
            renderSheet();
        },{disabled:session.retrying}),
        state?.lastReceipt && executionDetails(state.lastReceipt));
}

function catalogView() {
    const owner = session;
    const host = h('div');
    const library = owner.library ||= {};
    renderQuickActionLibrary(host,{
        family:owner.family || '', mode:'browse',
        initialDirection:owner.family ? editorFor(owner.family).direction : '',
        getPins:()=>quickChat()?.pins || [],
        state:library,
        onNavigate:()=>openLibrarySettings(),
        selectionOnly:true,
        onSelect:(resolved, action) => {
            if (session !== owner || owner.chat !== quickChatIdentity()) return;
            if (resolved.operation === 'queue') { show('pending'); return; }
            const family = resolved.family || session.family || 'steer';
            const edit = editorFor(family);
            if ((family === 'swipe' || family === 'continue') && !edit.target) edit.target = guidedTarget();
            edit.mode = 'select';
            addResolved(edit, {...resolved, reference:action?.origin==='source' ? undefined : action?.id || resolved.id, usesDirection:resolved.embedsDirection});
            show('family',family,true);
        },
        onOpenTool:tool=>openPanel(tool==='Notes'?'sent':'context'),
        onClose:backInSheet,
        onCancelPending:()=>show('pending'),
    });
    return host;
}

function rootView() {
    const state = quickChat();
    const remaining = freshRemaining();
    const pinned = state?.pins || [];
    const visibleFamilies = composerMenuFamilies();
    const query = textInput(session.query || '', value => {
        session.query = value;
        renderResults();
    },{type:'search','aria-label':'Search quick actions',placeholder:'Search quick actions'});
    const hits = h('div',{class:'ri-quick-shelf'});
    function renderResults() {
        const words = String(session.query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
        hits.replaceChildren();
        if (!words.length) return;
        const found = listQuickActions().filter(action=>words.every(word=>`${action.title} ${action.category} ${action.text}`.toLowerCase().includes(word))).slice(0, 30);
        if (!found.length) hits.append(info('No quick actions match. Browse directions to search source books.'));
        else {
            hits.append(info('Choose a result to preview its direction. Manage saved buttons in Preset & Extension.'));
            for (const action of found) hits.append(button(`${action.title} · ${families[action.family].title}`, () => {
                chooseFamily(action.family);
                selectFavorite(editorFor(action.family), {reference:action.id,title:action.title}, true);
            }));
        }
    }
    renderResults();
    return h('div',{},h('div',{class:'ri-quick-families'},visibleFamilies.map(id=>
        button([composerIcon(familyButtons[id][1]),h('span',{},families[id].title)],()=>chooseFamily(id)))),
        actionRow(button(taskLabels.browse,()=>show('browse','')),button('Configure quick actions',()=>openLibrarySettings(false))),
        button(`Pending directions · ${state?.pending?.length || 0}`,()=>show('pending')),
        remaining > 0 && actionRow(info(`Fresh start · ${remaining} story replies remaining`),button('Stop',()=>{stopFreshStart();renderSheet();})),
        h('div',{class:'ri-quick-shelf'}, [...pinned, ...(state?.recent || []).filter(row=>!pinned.some(pin=>pin.key===row.key)).slice(0,4)].map(row=>{
            const field=editorFor(row.family);
            const definition=readQuickAction(row.reference);
            const canRun=pinned.includes(row) && !field.mode && !field.direction && !field.cues.length &&
                !definition?.requiresDirection && !definition?.twistTypes?.length && !definition?.operation;
            const target=['swipe','continue'].includes(row.family) ? field.target || guidedTarget() : undefined;
            const stage=previewFor({...field,target}).stages.at(-1)?.stage;
            return h('div',{},button(canRun ? immediateLabel(row,stage) : `${row.title} · ${families[row.family].title}`,()=>{
                chooseFamily(row.family);
                selectFavorite(field, {...row,pinned:pinned.includes(row)});
            }),definition && info(quickActionOwner(definition)));
        })),
        h('details',{},h('summary',{},'Search quick actions'), query, hits),
        h('details',{},h('summary',{},'Review and settings'),
            actionRow(button('Context & Memory',()=>openPanel('context',null,'#ri-memory-status')),button('Reply guidance history',()=>openPanel('sent')))));
}

function openLibrarySettings(showLibrary = true) {
    const library = composerLibrarySettings(quickChatIdentity());
    library.family = session.family;
    library.mode = 'manage';
    const view = library.views.get(`${library.family}:manage`);
    if (view) view.reenter = true;
    return openPanel('v10',null,showLibrary ? '#ri-composer-library' : '#ri-composer-settings');
}

async function openPanel(page, reply = null, anchor = '') {
    const scope=quickChatIdentity(), origin=opener;
    const returning={...sheetLocation(),history:[...session.history],composer:composerAtOpen,focusComposer,resumePanel:returnToPanel};
    const external={label:'Back to Quick actions',returnFocus:origin,resume:()=>{
        if (quickChatIdentity()===scope) openQuickActions(undefined,undefined,origin,returning);
    }};
    if (!await app.openPage(page,{reply,anchor,external,focusPage:true}) || quickChatIdentity()!==scope) return;
    closeSheet({restore:false});
    await app.setExpanded(true);
    app.focusTarget(anchor);
}

function previewFor(edit, mode = 'draft') {
    if (edit.family === 'steer') {
        const reason = queueCapability();
        return {available:!reason, reason, history:freshHistoryCapability(),
            stages:[executionPreview('steer',{stage:'reply',label:'Queued directions',trigger:'The reply to your next message.'})]};
    }
    const fixFacts = edit.cues.some(cue=>cue.operation==='repair');
    const preview = guidedPreview(edit.family,{target:edit.target,freshStart:!!edit.freshStart,mode,fixFacts});
    const repairOnly = fixFacts && edit.cues.every(cue=>cue.operation==='repair') && !edit.direction.trim();
    const stage = preview.stage;
    const stages = [executionPreview(preview.operation,{stage,label:mode==='choices'?'Give me choices':undefined,target:edit.target && `${edit.target.name} · version ${edit.target.swipe + 1}`})];
    if (repairOnly) stages.length=0;
    if (fixFacts) stages.unshift(executionPreview('factRepair',{stage:'code',label:'Audit world facts'}));
    return {...preview,available:repairOnly ? !!edit.target : preview.available,repairOnly,stages};
}

function useDraftWording(text) {
    if (!text.trim()) return;
    const state=quickChat();
    state.draftRecovery=snapshot(openComposer());
    saveChatState();
    restoreComposer({value:text});
    composerAtOpen=snapshot(openComposer());
    focusComposer=true;
    closeSheet();
}

function partialResult(edit) {
    const canUse=edit.family==='draft';
    const original=edit.partial;
    const use=canUse && button('Use edited wording',()=>useDraftWording(edit.partialEdit),{disabled:true});
    return h('details',{},h('summary',{},'Raw output and recovery'),
        info(canUse ? 'Edit the output into the wording you want in the composer.' : 'Copy or edit this output for use in another attempt.'),
        field('Partial result','',textArea(edit.partialEdit ?? original,value=>{
            edit.partialEdit=value;
            if (use) use.disabled=!value.trim() || value.trim()===original.trim();
        })),
        use);
}

function renderCandidate(edit, candidate, index) {
    const textarea = textArea(candidate.text,value=>{
        candidate.text=value;
        const saved=edit.batch.history?.candidates[candidate.historyIndex];
        if (saved) { saved.text=value; saveChatState(); }
    },{'aria-label':candidate.title || `Choice ${index + 1}`,disabled:edit.running});
    textarea.rows = 4;
    return h('article',{class:'ri-quick-card'},h('strong',{},candidate.title || (edit.batch.mode==='choices' ? `Choice ${index + 1}` : 'Your draft')),
        textarea,actionRow(button('Use this wording',()=>{
            if (!candidate.text.trim()) { edit.error='Enter wording to use first.'; renderSheet(); return; }
            useDraftWording(candidate.text);
        },{kind:'primary',disabled:edit.running}),
        edit.batch.mode==='choices' && button('Draft from this choice · 1 model call',()=>submit(edit,'expand',candidate.text,edit.batch.input),{disabled:edit.running}),
        button('Dismiss',()=>{edit.batch.candidates.splice(index,1);renderSheet();},{disabled:edit.running})));
}

function saveDraftBatches(edit, owner) {
    if (!edit.newDraftBatches?.length || owner.chat!==quickChatIdentity()) return;
    const state = quickChat();
    if (!state) return;
    state.draftBatches = [...edit.newDraftBatches,...(state.draftBatches || [])].slice(0,6);
    edit.newDraftBatches = [];
    saveChatState();
}

function rememberDraftBatch(edit, owner, batch) {
    const {mode,candidates,input:{cues,direction,freshStart}} = batch;
    const saved = structuredClone({mode,candidates,input:{cues,direction,freshStart}});
    batch.history = saved;
    candidates.forEach((candidate,index)=>{ candidate.historyIndex=index; });
    (edit.newDraftBatches ||= []).unshift(saved);
    saveDraftBatches(edit,owner);
}

function draftHistory(edit, state) {
    if (!state?.draftBatches?.length) return null;
    return h('details',{},h('summary',{},'Recent drafts and choices'),state.draftBatches.map((batch,index)=>{
        const label=batch.mode==='choices' ? 'Reply suggestions' : batch.mode==='expand' ? 'Expanded choice' : 'Impersonate';
        return h('details',{class:'ri-quick-card'},h('summary',{},label+' · '+batch.candidates[0]?.text.slice(0,65)),
            batch.candidates.map(candidate=>info(candidate.text)),
            actionRow(button('Restore for editing',()=>{
                edit.batch=structuredClone(batch);
                edit.batch.history=batch;
                edit.batch.candidates.forEach((candidate,index)=>{ candidate.historyIndex=index; });
                edit.message=batch.mode==='choices' ? 'Choices restored for editing.' : 'Draft restored for editing.';
                edit.showResults=true;
                renderSheet();
            },{disabled:edit.running}),button('Remove from history',()=>{
                state.draftBatches.splice(index,1);
                saveChatState();
                renderSheet();
            })));
    }));
}

function optionEditor(edit, chosen, index) {
    return h('details',{class:'ri-quick-card'},h('summary',{},chosen.title || 'Resolved direction'),
        field('Exact wording','', textArea(chosen.text,value=>{chosen.text=value;})),
        chosen.sources?.map(source=>info([source.book,source.set,source.title].filter(Boolean).join(' · '))),
        chosen.draw && info(`Draw ${chosen.draw.id}`),
        actionRow(button('Move up',()=>{[edit.cues[index-1],edit.cues[index]]=[edit.cues[index],edit.cues[index-1]];renderSheet();},{disabled:index===0}),
            button('Move down',()=>{[edit.cues[index+1],edit.cues[index]]=[edit.cues[index],edit.cues[index+1]];renderSheet();},{disabled:index===edit.cues.length-1}),
            button('Remove',()=>{edit.cues.splice(index,1);renderSheet();})));
}

async function submit(edit, mode = 'draft', choice = '', replay = null) {
    if (edit.running || edit.switching || activeOperation(session)?.running || isGenerating()) return;
    const owner = session;
    const origin = owner.chat;
    const currentPreview = previewFor(edit,mode);
    if (!currentPreview.available) return;
    const input = replay || {target:edit.target, cues:structuredClone(edit.cues), direction:edit.cues.some(cue=>cue.usesDirection)?'':edit.direction,
        freshStart:edit.freshStart, composer:openComposer()?.value || '', fixFacts:edit.cues.some(cue=>cue.operation==='repair'),
        roll:edit.die ? structuredClone(edit.die) : null, repairOnly:currentPreview.repairOnly, repeatOrders:edit.repeatOrders, keepManualEdits:edit.keepManualEdits, rerollDice:edit.rerollDice};
    edit.running = true;
    edit.cancelled=false;
    edit.dismissed=false;
    if (edit.family!=='steer') owner.operation=edit;
    updateComposerOperation();
    edit.partial = '';
    edit.partialEdit = null;
    edit.repair = input.repair || null;
    edit.message = '';
    edit.error = '';
    edit.lastAttempt = {input,mode,choice};
    renderSheet();
    try {
        if (edit.family === 'steer') {
            const entry = queueDirections(input.cues,input.direction,{visibility:edit.visibility,required:edit.required,freshStart:input.freshStart,roll:input.roll});
            edit.message = 'Queued with your next message.';
            edit.lastQueued = entry.id;
        } else {
            const outcome = await runGuidedTurn(edit.family,{...input,freshStart:!!input.freshStart,mode,choice,
                onReceipt:receipt=>{edit.receipt=receipt;if(origin===quickChatIdentity()) updateComposerOperation();}});
            edit.repair = outcome.repair;
            if (outcome.raw && (outcome.partial || !outcome.ok)) edit.partial=outcome.raw;
            edit.receipt = outcome.receipt;
            edit.undo = outcome.undo;
            const candidates = (outcome.choices || (outcome.text ? [outcome.text] : [])).map(candidate=>typeof candidate==='string'?{text:candidate}:{...candidate});
            if (edit.family === 'draft' && !candidates.length) throw Object.assign(new Error('No playable wording was returned. Write your own or retry.'),{receipt:outcome.receipt});
            if (edit.family === 'draft') {
                const batch = {candidates,input,mode};
                if (mode === 'expand') edit.batch.expanded = batch;
                else edit.batch = batch;
                rememberDraftBatch(edit,owner,batch);
                edit.showResults=true;
                edit.message = mode === 'choices' ? `${candidates.length} of 3 choices received.` : 'Draft ready to edit.';
            } else edit.message = input.repairOnly ? 'Source repair reviewed.' : 'Reply updated.';
            if (!outcome.ok && outcome.ok !== undefined) throw Object.assign(new Error(outcome.reason || 'The action did not finish.'),{receipt:outcome.receipt});
            if (origin === quickChatIdentity() && input.freshStart === 'five') armFreshStart();
        }
        if (origin === quickChatIdentity()) rememberQuickActions(input.cues);
        edit.cues = [];
        edit.direction = '';
        edit.mode = '';
        edit.freshStart = '';
        edit.die = null;
        edit.lastAttempt = null;
        // A successful replacement changes the selected revision for the next invocation.
        if (origin === quickChatIdentity() && edit.target) edit.target = guidedTarget(edit.target.index);
    } catch (error) {
        edit.error = error?.message || String(error);
        edit.nativeFallback=error?.code==='native-impersonation-unverified';
        edit.showResults=true;
        if (error.receipt) edit.receipt = error.receipt;
        if (error.repair) { edit.repair=error.repair; edit.lastAttempt.input={...input,repair:error.repair}; }
        if (error.receipt?.partialText) edit.partial = error.receipt.partialText;
    } finally {
        edit.running = false;
        updateComposerOperation();
        if (session === owner && overlay && session.view==='family' && session.family===edit.family) renderSheet();
    }
}

function unavailableAction(preview, label = '') {
    if (!preview || preview.available) return null;
    const rejected=preview.stages.find(stage=>stage.problem || stage.profileId);
    const reason=preview.reason || rejected?.problem || 'This route is unavailable.';
    return h('div',{},status(label ? `${label} · ${reason}` : reason),
        rejected?.profileId && button('Connection settings',()=>openConnection(rejected.operation)));
}

function openConnection(operation) {
    return openPanel('settings',null,`#ri-model-request-settings [data-ri-operation="${CSS.escape(operation)}"]`);
}

function familyView(edit) {
    const config = families[edit.family];
    const group = quickChat();
    const pinned = (group?.pins || []).filter(pin=>pin.family===edit.family).map(pin=>({...pin,pinned:true}));
    const recent = (group?.recent || []).filter(row=>row.family===edit.family && !pinned.some(pin=>pin.key===row.key));
    const available = listQuickActions(edit.family).filter(action=>action.operation!=='repair' && ![...pinned,...recent].some(row=>row.reference===action.id));
    const preview = previewFor(edit);
    const reference = edit.target;
    const versions = guidedVersions(reference);
    const previous = reference && ctx().chat?.[reference.index]?.extra?.[KEY];
    const previousRoll = previous?.guided?.roll || previous?.quickActions?.rolls?.at(-1);
    const primary = button(config.primary,()=>submit(edit),{kind:'primary'});
    const choices = edit.family==='draft' && button('Give me choices · 1 model call',()=>submit(edit,'choices'));
    function updateControls() {
        const fresh = previewFor(edit);
        const noInput = edit.family === 'steer' && !edit.direction.trim() && !edit.cues.length && !edit.freshStart && !edit.die;
        primary.disabled = !!edit.running || !!edit.switching || !fresh.available || noInput;
        primary.textContent = edit.running ? 'Running…' : fresh.repairOnly ? 'Audit world facts' : config.primary + (fresh.stages.at(-1).stage==='additional'?' · 1 model call':'');
        if (choices) choices.disabled = !!edit.running || !previewFor(edit,'choices').available;
    }
    const direction = textArea(edit.direction,value=>{
        edit.direction=value;
        edit.lastAttempt=null;
        updateControls();
        for (const favorite of detailNodes.querySelectorAll('[data-favorite-run]')) {
            const selects=edit.mode==='select' || !!edit.direction.trim() || !!edit.cues.length;
            favorite.textContent=selects ? favorite.dataset.favoriteLabel : favorite.dataset.favoriteRun;
            if (selects) {
                favorite.setAttribute('aria-pressed',String(edit.cues.some(cue=>cue.title===favorite.dataset.favoriteLabel)));
                favorite.setAttribute('aria-label',favorite.dataset.favoriteLabel);
            } else {
                favorite.removeAttribute('aria-pressed');
                favorite.removeAttribute('aria-label');
            }
        }
    },{'aria-label':'Your direction',placeholder:'Write a direction or choose a saved one below.'});
    const choicesPreview = edit.family==='draft' ? previewFor(edit,'choices') : null;
    const repairStage = edit.repair && edit.receipt?.operation!=='factRepair' && {
        ...executionPreview('factRepair',{stage:'code',label:'Audit world facts'}),
        attempts:0,outcome:'completed',
        result:edit.repair.repaired?.length ? `${edit.repair.repaired.length} updated sources`
            : edit.repair.unresolved?.[0] || 'Reviewed available evidence',
    };
    const stage = edit.receipt ? [repairStage,edit.receipt].filter(Boolean)
        : choicesPreview ? [...preview.stages,...choicesPreview.stages] : preview.stages;
    const draftPreview = choicesPreview && !edit.receipt;
    const execution = executionDetails(stage,{onSettings:openConnection,summary:draftPreview ? 'Draft and choice costs' : undefined});
    if (draftPreview) execution.firstElementChild.after(info(
        'Get up to three editable options. Using the wording in the composer takes no model call; expanding one into a draft takes one.'));
    const twistCue = edit.cues.find(cue=>readQuickAction(cue.reference)?.twistTypes?.length);
    const detailNodes = h('div',{class:'ri-quick-content'},
        reference && info(`${reference.name} · swipe ${reference.swipe + 1} · revision ${String(reference.fingerprint).slice(-8)}`),
        reference && h('details',{},h('summary',{},'Selected reply'),h('p',{},reference.text)),
        reference && versions.length>1 && field('Selected version','A version is called a swipe in SillyTavern.',
            select(versions.map(({swipe})=>({value:String(swipe),label:`Version ${swipe + 1}`})),String(reference.swipe),async value=>{
                if (edit.switching || edit.running) return;
                const owner=session;
                edit.switching=true;
                renderSheet();
                try { edit.target=await selectGuidedVersion(reference,Number(value));edit.error='';edit.lastAttempt=null; }
                catch(error) { edit.error=error.message; }
                finally {
                    edit.switching=false;
                    if (session===owner) renderSheet();
                }
            },{'aria-label':'Selected version',disabled:edit.running || edit.switching})),
        edit.switching && status('Switching to the selected swipe…'),
        reference && !reference.latest && button('Use latest reply',()=>{edit.target=guidedTarget();edit.lastAttempt=null;renderSheet();},
            {disabled:edit.running || edit.switching}),
        preview.dependent?.replies > 0 && info(`${preview.dependent.replies} later replies and ${preview.dependent.cards} dependent cards. Later prose stays saved, and affected facts are reconciled from surviving evidence.`),
        preview.fallback && info(preview.fallback),
        unavailableAction(preview),
        unavailableAction(choicesPreview,'Give me choices'),
        field('Your direction','',direction),
        draftPreview && execution,
        edit.family==='steer' && button(`Pending directions · ${group.pending.length}`,()=>show('pending')),
        (pinned.length || recent.length) ? shelf([...pinned,...recent],edit) : null,
        actionRow(button(taskLabels.browse,()=>show('browse')),
            button(taskLabels.manage,()=>openLibrarySettings())),
        edit.family==='swipe' && actionRow(button('Fix world facts',()=>selectFavorite(edit,{reference:'builtin:swipe:fix-facts',title:'Fix world facts'},true))),
        h('details',{open:!pinned.length},h('summary',{},'Available directions'),
            shelf(available.map(action=>({reference:action.id,title:action.title,operation:action.operation})),edit)),
        edit.cues.length > 0 && h('div',{},h('h3',{},'Selected directions in send order'),edit.cues.map((cue,i)=>optionEditor(edit,cue,i))),
        twistCue && field('Twist type','',select([{value:'',label:'Choose for me'},...readQuickAction(twistCue.reference).twistTypes.map(value=>({value,label:value}))],edit.twist,async value=>{
            edit.twist=value;
            try { addResolved(edit, await resolveForSheet(edit,twistCue.reference)); } catch (error) { edit.error=error.message; }
            renderSheet();
        })),
        edit.awaiting && button(`Select ${edit.awaiting.title}`,()=>{ const next=edit.awaiting; edit.awaiting=null; selectFavorite(edit,next,true); }),
        edit.family==='steer' && actionRow(
            field('Delivery','',select([{value:'default',label:'Use direction defaults'},{value:'private',label:'Private guidance'},{value:'visible',label:'Visible OOC'}],edit.visibility,value=>{edit.visibility=value;})),
            h('label',{},h('input',{type:'checkbox',checked:edit.required,onchange:event=>{edit.required=event.target.checked;}}),'Required direction')),
        (edit.family==='steer' || edit.family==='swipe') && h('details',{},h('summary',{},'Action roll'),
            info(edit.die?.text || 'Roll in code and keep the result with this action.'),
            executionDetails({...executionPreview('actionRoll',{stage:'code',label:'Roll d20'}),attempts:0,
                outcome:edit.die ? 'completed' : undefined}),
            actionRow(button(edit.die || previousRoll ? 'Reroll d20' : 'Roll d20',()=>{
                edit.die=rollQuickActionDie(previousRoll || {});renderSheet();
            }), previousRoll && edit.die?.id!==previousRoll.id && button('Keep original roll',()=>{edit.die=structuredClone(previousRoll);renderSheet();}),
                edit.die && button('Remove roll',()=>{edit.die=null;renderSheet();}),
                edit.family==='swipe' && h('label',{},h('input',{type:'checkbox',checked:edit.rerollDice,onchange:event=>{edit.rerollDice=event.target.checked;}}),'Reroll the original story check'))),
        h('details',{open:!!edit.freshStart},h('summary',{},'Fresh start'),
            field('Duration','',select([{value:'',label:'Off'},{value:'one',label:'This action'},{value:'five',label:'Next 5 story replies'}],edit.freshStart,value=>{
                edit.freshStart=value;
                renderSheet();
            })),
            info((preview.history?.mode || preview.history)==='retained'?'This route keeps SillyTavern prose history and adds the Fresh start direction.':'This route can replace earlier prose with established facts.'),
            freshRemaining() > 0 && button(`Stop · ${freshRemaining()} story replies remaining`,()=>{stopFreshStart();renderSheet();})),
        edit.family==='swipe' && h('details',{},h('summary',{},'Prior orders and edits'),
            h('label',{},h('input',{type:'checkbox',checked:edit.repeatOrders,onchange:event=>{edit.repeatOrders=event.target.checked;}}),'Repeat prior orders'),
            h('label',{},h('input',{type:'checkbox',checked:edit.keepManualEdits,onchange:event=>{edit.keepManualEdits=event.target.checked;}}),'Keep manual edits')),
        edit.family==='draft' && impersonationInspector({operation:'playerDraft',guidance:()=>joinGuidance(edit),mode:preview.nativeDraft?'native':'helper',onChange:renderSheet,editable:false}),
        edit.family==='draft' && h('details',{},h('summary',{},'Choice and expansion prompts'),
            impersonationInspector({operation:'playerChoices',guidance:()=>joinGuidance(edit),mode:'helper',editable:false,link:false}),
            impersonationInspector({operation:'playerExpansion',guidance:()=>joinGuidance(edit),mode:'helper',editable:false,link:false})),
        !draftPreview && execution,
        edit.error && h('div',{'data-quick-error':true},status(edit.error),
            edit.lastAttempt && edit.nativeFallback && button('Draft through direct helper · 1 model call',()=>{
                const attempt=edit.lastAttempt;
                submit(edit,attempt.mode,attempt.choice,{...attempt.input,forceHelper:true});
            },{kind:'primary'}),
            edit.lastAttempt && !edit.nativeFallback && button(
                'Retry with the same directions'+(previewFor(edit,edit.lastAttempt.mode).stages.at(-1).stage==='additional'?' · 1 model call':''),
                ()=>submit(edit,edit.lastAttempt.mode,edit.lastAttempt.choice,edit.lastAttempt.input))),
        edit.family!=='steer' && edit.message && status(edit.message),
        edit.repair && h('details',{open:true},h('summary',{},'Fact repair result'),
            edit.repair.repaired?.length ? info('Updated sources · '+edit.repair.repaired.join(', ')) : null,
            edit.repair.unresolved?.map(issue=>status(issue)),
            button('Correct story facts',()=>openPanel('corrections',edit.target))),
        edit.partial && partialResult(edit),
        edit.undo && button('Undo continuation',async()=>{
            const owner=session;
            const undo=edit.undo;
            try {
                await undoGuidedContinuation(undo);
                if (session===owner && owner.chat===quickChatIdentity()) edit.target=guidedTarget(undo.target.index);
                edit.undo=null;
                edit.message='Continuation undone.';
            }
            catch(error) { edit.error=error.message; }
            if (session===owner) renderSheet();
        },{disabled:edit.running || edit.switching}),
        edit.batch && h('div',{class:'ri-quick-shelf','data-quick-results':true},
            h('h3',{},edit.batch.expanded ? 'Expanded draft and choices' : edit.batch.mode==='choices' ? 'Your choices' : 'Your draft'),
            edit.batch.expanded?.candidates.map((candidate,index)=>renderCandidate({...edit,batch:edit.batch.expanded},candidate,index)),
            edit.batch.candidates.map((candidate,index)=>renderCandidate(edit,candidate,index)),
            h('details',{},h('summary',{},'Directions used'),info(joinGuidance(edit.batch.input))),
            button('Use these directions again',()=>{edit.cues=structuredClone(edit.batch.input.cues);edit.direction=edit.batch.input.direction;edit.mode='select';renderSheet();})),
        edit.family==='draft' && draftHistory(edit,group),
        group?.draftRecovery && edit.family==='draft' && button('Recover previous composer draft',()=>{
            restoreComposer(group.draftRecovery);group.draftRecovery=null;saveChatState(); composerAtOpen=snapshot(openComposer());focusComposer=true;closeSheet();
        }));
    updateControls();
    const waiting=edit.lastQueued && group.pending.some(entry=>entry.id===edit.lastQueued);
    const undoQueue=waiting && button('Undo queue',()=>{
        cancelQueued(edit.lastQueued);edit.lastQueued=null;edit.message='Guidance removed.';renderSheet();
    });
    const queueNotice=edit.family==='steer' && (!edit.lastQueued || waiting) && edit.message;
    const footer = actionRow(queueNotice && status(queueNotice),undoQueue,
        primary, choices,edit.running && edit.family!=='steer' && button('Cancel request',()=>{
            cancelOperation(edit);renderSheet();
        },{disabled:edit.cancelled}));
    footer.classList.add('ri-quick-footer');
    return {content:detailNodes,footer};
}

function renderSheet() {
    if (!overlay || !session || session.chat !== quickChatIdentity()) return;
    const view = session.view;
    const family = session.family;
    let content, footer;
    if (view==='root') content=rootView();
    else if (view==='family') ({content,footer}=familyView(editorFor(family)));
    else if (view==='pending') content=pendingView();
    else content=catalogView();
    const header = h('header',{class:'ri-quick-header'},
        session.history.length>0 && button('Back',backInSheet),
        h('h2',{id:'ri-quick-heading',tabIndex:-1},({root:'Quick actions',pending:'Pending directions',browse:taskLabels.browse})[view] || families[family].title),
        h('button',{type:'button',class:'ri-btn','data-quick-close':'',onclick:()=>closeSheet()},'Close'));
    const old = overlay.querySelector('.ri-quick-scroll');
    const continuing = old?.dataset.view===view;
    const scroll = continuing ? old.scrollTop : 0;
    const active = document.activeElement;
    const restore = continuing && overlay.contains(active) && active?.getAttribute('aria-label')
        ? {label:active.getAttribute('aria-label'), tag:active.tagName, input:snapshot(active)} : null;
    const openFolds = new Set(continuing ? [...old.querySelectorAll('details[open] > summary')].map(summary=>summary.textContent) : []);
    const body = h('div',{class:'ri-quick-scroll','data-view':view},session.notice && status(session.notice),content);
    const sheet = h('section',{class:'ri-root ri-quick-sheet',role:'dialog','aria-modal':'true','aria-labelledby':'ri-quick-heading','data-accent':'sky'},header,body,footer);
    overlay.replaceChildren(sheet);
    for (const summary of body.querySelectorAll('details > summary')) {
        if (openFolds.has(summary.textContent)) summary.parentElement.open=true;
    }
    body.scrollTop=scroll;
    if (old) {
        const field=restore && [...body.querySelectorAll('[aria-label]')]
            .find(node=>node.tagName===restore.tag && node.getAttribute('aria-label')===restore.label);
        if (field) {
            field.focus({preventScroll:true});
            if (restore.input?.start!=null) field.setSelectionRange?.(restore.input.start,restore.input.end,restore.input.direction);
        } else if (!overlay.contains(active) || !active.isConnected) {
            const title=sheet.querySelector('#ri-quick-heading');
            title.tabIndex=-1;
            title.focus({preventScroll:true});
        }
    }
    if (view==='family' && editorFor(family).showResults) {
        editorFor(family).showResults=false;
        const results=body.querySelector(editorFor(family).error?'[data-quick-error]':'[data-quick-results]');
        if (results) body.scrollTop+=results.getBoundingClientRect().top-body.getBoundingClientRect().top;
    }
}

function activeInstructionSets() {
    const active = new Set((chatState()?.activeSets || []).map(canonSet));
    return knownSets('instructions').filter(set=>active.has(set));
}

const familyButtons = {
    steer: ['Next-reply guidance','fa-signs-post'],
    swipe: ['Swipe','fa-rotate'],
    continue: ['Continue','fa-forward-step'],
    draft: ['Draft','fa-pen'],
};
const composerIcon = name => h('span',{class:`fa-solid ${name}`,'aria-hidden':'true'});

function composerMenuFamilies() {
    const hidden = settings().quickToolbarHiddenFamilies;
    return Object.keys(families).filter(id=>!Array.isArray(hidden) || !hidden.includes(id));
}

function activeOperation(owner) {
    return owner?.operation;
}

function cancelOperation(operation) {
    if (!operation?.running || operation.cancelled) return;
    operation.cancelled=true;
    operation.message=cancelGuidedTurn();
    updateComposerOperation();
}

// The sheet's own requests keep the bar's model icons current.
function updateComposerOperation() {
    renderBar();
}

/** Redraw the composer bar (the panel calls this after the extension is switched on or off). */
export function refreshComposerToolbar() {
    renderBar();
}

// The composer bar's jobs (DESIGN.md 4.2, 4.4 and 4.6).
const bar = { drafts:new Map(), promptDrafts:new Map(), job:null };

const barOperation = {options:'playerChoices', impersonate:'playerDraft', swipe:'swipe', continue:'continue'};

function barConnection(action) {
    const kind = kindOf(action);
    const operation = barOperation[kind];
    if (!operation) return '';
    const preview = executionPreview(operation,{stage:kind==='options' ? 'additional' : 'reply'});
    return String(preview.connection || '').replace(/^Connection profile:\s*/,'');
}

async function barCue(action, family) {
    if (!String(action.text || '').trim() && !action.source) return null;
    const sources = action.source ? await loadQuickActionSources({family}) : [];
    return {...resolveQuickAction(action,{sources,variables:{direction:''}}), reference:action.id};
}

// Edit opens that quick action in Quick actions, Library; Bar settings opens Quick actions, Bar.
async function openBarSettings(action) {
    if (action?.id) requestQuickActionEdit(action.id);
    const external = {label:'Back to chat',returnFocus:document.activeElement};
    if (await app.openPage(action?.id ? 'quick-library' : 'quick-bar',{external,focusPage:true})) await app.setExpanded(true);
}

function insertDraft(text, mode, before) {
    const input = openComposer();
    if (!input) return;
    const current = readComposer() || before || {text:'',start:0,end:0};
    if (mode === 'replace') {
        writeComposer({text, start:text.length, end:text.length});
        return;
    }
    const start = current.start ?? current.text.length, end = current.end ?? start;
    const value = current.text.slice(0,start) + text + current.text.slice(end);
    writeComposer({text:value, start:start + text.length, end:start + text.length});
}

// Show titled option cards (results-sheet.js); Generate again reruns with the sheet's typed text.
function showOptionResults(sheet, action, choices) {
    showOptions(sheet,choices,{insert:text=>insertDraft(text,action.insertMode),onGenerateAgain:()=>sheet.generate()});
}

async function runBarOptions(action, typed, job) {
    const config = optionsRequest(action);
    const preview = guidedPreview('draft',{mode:'choices',suggestions:config});
    if (!preview.available) throw Object.assign(new Error(preview.reason),{connection:!!preview.profileId});
    const cues = [];
    if (config.set) {
        const set = canonSet(config.set);
        if (!activeInstructionSets().includes(set)) throw new Error('Turn on this action\'s instruction list for this chat.');
        cues.push(rollQuickAction(await loadQuickActionSources({family:'draft',sets:[set]}),{scope:{set}}));
    }
    if (job.cancelled) throw new DOMException('Cancelled before the model call.','AbortError');
    const response = await runGuidedTurn('draft',{mode:'choices',composer:openComposer()?.value || '',target:guidedTarget(),
        cues,direction:typed.trim(),suggestions:config});
    if (!response.ok) throw new Error('The model returned no usable options.');
    return response.choices;
}

async function runBarStory(action, typed, job) {
    const kind = kindOf(action);
    const target = guidedTarget();
    if (!target) throw new Error('Select a visible character reply first.');
    const cue = await barCue(action,kind);
    if (!cue && !typed.trim()) {
        // Both empty: SillyTavern's own swipe or continue, with nothing added.
        job.plain = true;
        const done = kind === 'swipe' ? await triggerSwipe() : await triggerContinuation();
        if (!done) throw new Error(`SillyTavern cannot ${kind} the last reply.`);
        return;
    }
    const outcome = await runGuidedTurn(kind,{target,cues:cue ? [cue] : [],direction:typed.trim(),freshStart:!!action.freshStart,
        roll:action.rollD20 ? rollQuickActionDie({decides:action.rollFor || ''}) : undefined});
    if (outcome?.ok === false) throw new Error(outcome.reason || 'The action did not finish.');
    if (action.freshStart === 'five') armFreshStart();
}

async function runBarImpersonate(action, typed) {
    const cue = await barCue(action,'draft');
    const cues = [cue, String(action.prompt || '').trim() && {text:action.prompt,title:'Prompt'}].filter(Boolean);
    const before = readComposer();
    const outcome = await runGuidedTurn('draft',{mode:'draft',cues,direction:typed.trim(),composer:before?.text || ''});
    if (!outcome?.text) throw new Error(outcome?.reason || 'No playable wording was returned.');
    insertDraft(outcome.text,action.insertMode,before);
}

async function generateFromBar(action, typed, sheet) {
    if (bar.job?.running || isGenerating()) return;
    const kind = kindOf(action);
    const job = {action,kind,sheet,typed,running:true,cancelled:false,plain:false,startedAt:Date.now(),chat:quickChatIdentity()};
    bar.job = job;
    sheet.consumed = typed;
    bar.drafts.delete(action.id);
    setBarStatus({state:'running',actionId:action.id,kind,title:action.title,startedAt:job.startedAt});
    const keepOpen = kind === 'options' && action.autoOpen !== false;
    // The results cache key is taken as the request starts, against the reply it reads.
    const cacheKey = kind === 'options' ? currentOptionsKey(action) : '';
    if (keepOpen) {
        sheet.setBusy(true,'Generating');
        showOptionsRunning(sheet,{count:optionsRequest(action).count,onCancel:()=>barRunner.stop()});
    } else sheet.close({reason:'generate'});
    try {
        if (kind === 'options') {
            const choices = await runBarOptions(action,typed,job);
            // Main API can finish a request after Stop; its result is discarded.
            if (job.cancelled) throw new DOMException('Stopped.','AbortError');
            job.choices = choices;
            rememberOptions(action,choices,cacheKey);
            if (!sheet.closed) {
                showOptionResults(sheet,action,choices);
                setBarStatus({state:'done',message:`${choices.length} ${choices.length===1?'option':'options'} ready.`});
            } else setBarStatus({state:'ready',actionId:action.id,kind,title:action.title,count:choices.length});
        } else {
            if (kind === 'impersonate') await runBarImpersonate(action,typed);
            else await runBarStory(action,typed,job);
            setBarStatus({state:'done',message:`${action.title} finished.`});
        }
    } catch (error) {
        if (job.cancelled || error?.name === 'AbortError') setBarStatus({state:'cancelled',actionId:action.id,kind,title:action.title});
        else {
            job.error = error?.message || String(error);
            job.connection = !!error?.connection;
            setBarStatus({state:'failed',actionId:action.id,kind,title:action.title,error:job.error});
            if (!sheet.closed) showBarFailure(sheet);
        }
    } finally {
        job.running = false;
        if (!sheet.closed) sheet.setBusy(false);
        if (kind === 'options' && !sheet.closed && sheet.element.dataset.running) clearOptionsRunning(sheet,{onGenerateAgain:()=>sheet.generate()});
    }
}

function showBarFailure(sheet) {
    const job = bar.job;
    if (!job?.error) return;
    const retry = h('button',{type:'button',class:'ri-bar-btn','data-ri-retry':'',
        'aria-label':job.kind==='options' ? 'Retry, 1 model call' : 'Retry',onclick:()=>generateFromBar(job.action,job.typed,sheet)},
    'Retry', job.kind==='options' && h('span',{class:'ri-bar-dot','aria-hidden':'true'}));
    const operation = barOperation[job.kind];
    const connection = operation && h('button',{type:'button',class:'ri-bar-btn',onclick:()=>{sheet.close({reason:'settings'});openConnection(operation);}},'Connection settings');
    sheet.showError(job.error,retry,connection);
}

// The action's standing prompt on its sheet, saved through the Library editor's own path.
function barPrompt(action) {
    const saved = readQuickAction(action.id) || action;
    const prompt = standingPrompt(saved);
    if (!prompt) return null;
    return {...prompt, draft:bar.promptDrafts.get(action.id),
        save:text=>{ const next=saveStandingPrompt(action.id,text); renderBar(); return standingPrompt(next).text; },
        restore:()=>{ const next=restoreStandingPrompt(action.id); renderBar(); return standingPrompt(next).text; }};
}

function openBarSheet(action, trigger, saved = kindOf(action) === 'options' ? cachedOptions(action) : null) {
    const kind = kindOf(action);
    const input = openComposer();
    const sheet = openGenerateSheet({kind,action,connection:barConnection(action),draft:bar.drafts.get(action.id) || '',
        prompt:barPrompt(action),
        returnFocus:document.activeElement===input ? input : trigger,
        // A run uses the saved action with any edit to its standing prompt in its place; nothing is saved.
        onGenerate:(typed,current)=>{
            const edit=current.promptEdit;
            current.promptConsumed=edit;
            const latest=readQuickAction(action.id) || action;
            const run=generateFromBar(edit===null ? latest : withStandingPrompt(latest,edit),typed,current);
            // A failed run keeps its edit, so the sheet that Retry opens shows the prompt the run used.
            if (edit!==null) run.then(()=>{ if (bar.job?.error && bar.job.action.id===action.id) bar.promptDrafts.set(action.id,edit); });
        },
        onEdit:()=>openBarSettings(action),
        onClose:(text,reason,promptEdit)=>{
            if (text && text!==sheet.consumed) bar.drafts.set(action.id,text);
            else if (!text) bar.drafts.delete(action.id);
            // An edit for this run only stays as a draft after Close, until a run uses it.
            if (promptEdit!==null && promptEdit!==undefined && promptEdit!==sheet.promptConsumed) bar.promptDrafts.set(action.id,promptEdit);
            else bar.promptDrafts.delete(action.id);
        }});
    // A matching results cache opens on the saved options with no request (4.4).
    if (saved?.length) showOptionResults(sheet,action,saved);
    return sheet;
}

const barRunner = {
    context:()=>({chatOpen:isChatOpen(),enabled:!!settings().enabled,queued:quickChat()?.pending?.length || 0}),
    connection:barConnection,
    async run(action, trigger) {
        if (!isChatOpen() || !settings().enabled) return;
        const kind = kindOf(action);
        if (QUICK_ACTION_KINDS[kind]?.sheet) { openBarSheet(action,trigger); return; }
        try {
            if (kind === 'review') {
                const target = guidedTarget();
                if (target) await app.openReplyTask(action.opens==='context' ? 'context' : 'sent',target.index,trigger);
                else if (await app.openPage(action.opens==='context' ? 'context' : 'sent',{focusPage:true})) await app.setExpanded(true);
                return;
            }
            if (kind === 'picture') {
                // IG6: the newest reply's scene picture; it follows her "Show the prompt before drawing" setting.
                const { barPicture } = await import('../image/scene-picture-page.js');
                await barPicture(trigger);
                return;
            }
            if (kind === 'find') {
                const { startChatFind } = await import('./chat-find.js');
                startChatFind(0, trigger);
                return;
            }
            if (kind === 'select') {
                // B75: tick messages to hide or show them together; nothing is ticked until she taps.
                const { startSelection } = await import('./message-select.js');
                startSelection();
                return;
            }
            if (kind === 'check') {
                // A named roll for the next message; for that attempt it replaces what detection sets (src/dice.js).
                const dc = Number(action.difficulty);
                const named = queueRoll({actor:action.who || 'user',attempt:action.text || '',stat:action.stat || '',dc:Number.isInteger(dc) && dc > 0 ? dc : undefined});
                setBarStatus({state:'done',message:`${action.title} queued: ${[named.stat,named.step].filter(Boolean).join(', ')}. It rolls with your next message.`});
                return;
            }
            if (kind === 'direction') {
                const cue = await barCue(action,'steer');
                if (!cue) throw new Error('This direction has no wording. Edit it first.');
                queueDirections([cue],'',{visibility:'default',freshStart:action.freshStart || '',roll:action.rollD20 ? rollQuickActionDie({decides:action.rollFor || ''}) : null});
                rememberQuickActions([cue]);
                setBarStatus({state:'done',message:`${action.title} queued with your next message.`});
            }
        } catch (error) {
            bar.job = {action,kind,error:error.message};
            setBarStatus({state:'failed',actionId:action.id,kind,title:action.title,error:error.message});
        }
    },
    stop() {
        const job = bar.job;
        if (!job?.running || job.cancelled) return;
        job.cancelled = true;
        if (job.plain) ctx().stopGeneration?.();
        else cancelGuidedTurn();
        // Stop takes effect for the bar at once; a late reply from the request is discarded.
        if (!job.sheet.closed) {
            job.sheet.setBusy(false);
            // Options already on the sheet stay; Cancel only ends the new request.
            if (job.kind === 'options') clearOptionsRunning(job.sheet,{onGenerateAgain:()=>job.sheet.generate()});
        }
        setBarStatus({state:'cancelled',actionId:job.action.id,kind:job.kind,title:job.action.title});
    },
    view() {
        const job = bar.job;
        if (!job?.choices || job.chat!==quickChatIdentity()) { setBarStatus({state:'idle'}); return; }
        openBarSheet(job.action,document.querySelector('.ri-bar-status-button'),job.choices);
        setBarStatus({state:'idle'});
    },
    showFailure() {
        const job = bar.job;
        if (!job) return;
        if (QUICK_ACTION_KINDS[job.kind]?.sheet) {
            const sheet = openBarSheet(job.action,document.querySelector('.ri-bar-status-button'));
            showBarFailure(sheet);
        } else toast('error',`${job.action.title}: ${job.error}`);
        setBarStatus({state:'idle'});
    },
    openQueue:trigger=>openQueueSheet(trigger),
    openAll:trigger=>openQuickActions(undefined,undefined,trigger),
    edit:action=>openBarSettings(action),
    openSettings:()=>openBarSettings(),
};

function composerLibrarySettings(scope) {
    const saved = app.composerLibrary ||= new Map();
    if (!saved.has(scope)) saved.set(scope,{family:'',mode:'manage',views:new Map(),drafts:new Map()});
    return saved.get(scope);
}

export function renderComposerSettings() {
    const scope = quickChatIdentity();
    const libraryHost = h('div');
    const library = h('details',{id:'ri-composer-library'},h('summary',{},taskLabels.manage),libraryHost);
    const chat = quickChat();
    const pins = h('div');
    function renderPins(focusKey, direction) {
        const list = quickChat()?.pins || [];
        pins.replaceChildren(...list.map((pin,index)=>actionRow(h('span',{},pin.title),
            ...[-1,1].map((step,control)=>button(control===0?'Move up':'Move down',()=>{
                if (scope===quickChatIdentity() && moveQuickPin(index,step)) renderPins(pin.key,control);
            },{disabled:!list[index+step]})),
            button('Unpin',()=>{
                if (scope!==quickChatIdentity()) return;
                pinQuickAction(pin.reference,pin.title,pin.family);
                renderPins();
                mountLibrary();
                pins.parentElement.querySelector('summary')?.focus({preventScroll:true});
            }))));
        if (!list.length) pins.append(info('Pin a saved direction to show it in More actions for this chat.'));
        const row = pins.children[list.findIndex(pin=>pin.key===focusKey)];
        const controls = row?.querySelectorAll('button');
        (controls?.[direction]?.disabled ? controls[1-direction] : controls?.[direction])?.focus({preventScroll:true});
    }
    if (chat) renderPins();
    const management = composerLibrarySettings(scope);
    function mountLibrary() {
        const {family,mode,views,drafts} = management;
        const key = `${family}:${mode}`;
        if (!views.has(key)) views.set(key,{drafts});
        libraryHost.replaceChildren(field('Action family','',select([{value:'',label:'All actions'},
            ...Object.entries(families).map(([value,{title:label}])=>({value,label}))],family,next=>{
            management.family = next;
            mountLibrary();
            libraryHost.querySelector('select')?.focus({preventScroll:true});
        },{'aria-label':'Action family'})));
        renderQuickActionLibrary(libraryHost,{
            family, mode, state:views.get(key),
            onNavigate:next=>{ management.mode=next; mountLibrary(); },
            onOpenTool:tool=>app.openPage(tool==='Notes'?'sent':'context',{focusPage:true}),
            getPins:()=>scope===quickChatIdentity() ? quickChat()?.pins || [] : [],
            onChange:()=>{renderBar(); if (chat && scope===quickChatIdentity()) renderPins();},
            onPin:chat && ((...args)=>{if (scope===quickChatIdentity()) pinQuickAction(...args);}),
            onRestore:({family,undoId})=>{
                if (!chat || scope!==quickChatIdentity()) return;
                const current = quickChat();
                current.pinUndo={id:undoId,pins:structuredClone(current.pins)};
                current.pins=current.pins.filter(pin=>family && pin.family!==family);
                saveChatState();
            },
            onUndo:undoId=>{
                if (scope!==quickChatIdentity()) return;
                const current = quickChat();
                if (!current?.pinUndo || current.pinUndo.id!==undoId) return;
                current.pins=current.pinUndo.pins;
                delete current.pinUndo;
                saveChatState();
            },
        });
    }
    library.addEventListener('toggle',()=>{if (library.open && !libraryHost.firstChild) mountLibrary();});
    return h('section',{id:'ri-composer-settings',class:'ri-section'},
        h('h3',{class:'ri-section-title'},'Quick action bar'),
        info('Pinned quick actions sit on the bar above the message box, in this order. Hold an icon on the bar for the same choices.'),
        actionRow(button('Open Quick actions, Bar',()=>app.openPage('quick-bar',{focusPage:true})),button('Open Quick actions, Library',()=>app.openPage('quick-library',{focusPage:true}))),
        h('details',{id:'ri-composer-families'},h('summary',{},'Actions shown in All quick actions'),Object.entries(families).map(([id,{title}])=>
            h('label',{class:'ri-qa-library-check'},h('input',{type:'checkbox',checked:composerMenuFamilies().includes(id),onchange:event=>{
                const visible = new Set(composerMenuFamilies());
                if (event.target.checked) visible.add(id);
                else visible.delete(id);
                settings().quickToolbarHiddenFamilies = Object.keys(families).filter(key=>!visible.has(key));
                saveSettings();
            }}),title))),
        chat && h('details',{id:'ri-composer-pins'},h('summary',{},'Pins for this chat'),pins),library);
}

function attachToHost() {
    const input = openComposer();
    if (!input) return;
    // The older bolt button and toolbar row are gone; nothing of the extension stays in #leftSendForm.
    document.querySelectorAll('#leftSendForm .ri-quick-entry, #ri_quick_toolbar_actions, .ri-composer-operation').forEach(node=>node.remove());
    mountComposerBar(barRunner);
    placeBar();
    if (composer!==input) {
        composer=input;
        const capture = () => {
            if (!knownChat || knownChat !== quickChatIdentity()) return;
            const held = !input.value && heldGroupContinuationComposer();
            if (composerDrafts.has(knownChat)) composerDrafts.delete(knownChat);
            composerDrafts.set(knownChat, held ? { value: held.text, start: held.start, end: held.end, direction: held.direction } : snapshot(input));
            while (composerDrafts.size > 20) composerDrafts.delete(composerDrafts.keys().next().value);
        };
        input.addEventListener('input',capture);
        input.addEventListener('select',capture);
    }
}

function registerBarCommand() {
    const host = ctx();
    const callback = () => { toggleBarHidden(); return ''; };
    const help = 'Show or hide the Roleplay Instructions quick action bar above the message box.';
    try {
        if (host.SlashCommandParser?.addCommandObject && host.SlashCommand?.fromProps) {
            host.SlashCommandParser.addCommandObject(host.SlashCommand.fromProps({name:'ri-bar',callback,helpString:help}));
        } else host.registerSlashCommand?.('ri-bar',callback,[],help);
    } catch (error) { console.warn('Roleplay Instructions could not register /ri-bar.', error); }
}

export function mountQuickActions() {
    loadStyles();
    registerPage({id:'look',group:'setup',label:'Look',help:'Adjust menu text, icons, buttons, and results panel height, or use Phone layout on wide touchscreens.',
        aliases:'size compact comfortable scale text icons touch targets sheet height phone layout drawers fold tablet wide screen',withoutChat:true,render:body=>renderLookPage(body)});
    registerBarCommand();
    knownChat=quickChatIdentity();
    attachToHost();
    restoreHeldRetryDraft();
    for (const name of ['CHARACTER_MESSAGE_RENDERED','USER_MESSAGE_RENDERED','MORE_MESSAGES_LOADED','GENERATION_ENDED','MESSAGE_SENT']) on(name,attachToHost);
    on('GENERATION_STARTED',(type,options,dryRun)=>{ if (!dryRun) setHostGenerating(true); });
    for (const name of ['GENERATION_ENDED','GENERATION_STOPPED']) on(name,()=>setHostGenerating(false));
    on('CHAT_CHANGED',()=>{
        const next=quickChatIdentity();
        if (next!==knownChat) {
            closeSheet({restore:false});
            const old=knownChat;
            const previous=composerDrafts.get(old);
            knownChat=next;
            const returning=sessions.get(next);
            if (returning?.editors.draft) saveDraftBatches(returning.editors.draft,returning);
            const saved=composerDrafts.get(next);
            const current=openComposer();
            if (saved) restoreComposer(saved);
            else if (previous?.value && current?.value===previous.value) restoreComposer({value:''});
            restoreHeldRetryDraft();
            if (bar.job?.running && bar.job.chat!==next) barRunner.stop();
            setBarStatus({state:'idle'});
            while (bar.drafts.size > 15) bar.drafts.delete(bar.drafts.keys().next().value);
            while (bar.promptDrafts.size > 15) bar.promptDrafts.delete(bar.promptDrafts.keys().next().value);
        }
        attachToHost();
    });
    return attachToHost;
}
