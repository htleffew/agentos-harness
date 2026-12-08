import { refreshReplyProgress } from './reply-progress.js';
import { refreshDialogue } from './v10.js';
import { proseDiagnosticsNotes } from '../prose-diagnostics.js';
import { historySourceMark } from '../history-source.js';
import { executionAction, executionDetails, functionExecution } from './execution.js';
import { enabledV10, effectiveModules, KIND_MODULE, checkText, effectiveAvoid, turnLengthSettings } from '../v10.js';
import { buildTrayCards, replyChip } from './reply-cards.js';
import { chatTray, inScene, presentNames, replyIssues, replyTray, trayShows, traySettings } from './reply-tray.js';
import { headerMode, headerState, parseSceneHeader } from '../scene-header.js';
import { replyWorld } from './reply-world.js';
import { trayCardConfig } from './tray-settings.js';
import { captureStatus } from '../memory/capture.js';
import { chatStoryStyle, effectiveStoryStyle } from '../story-style.js';
import { chatWorld } from '../world.js';
import { refreshMessageMenu } from './message-menu.js';
import { snapshotStates, snapshotScene, snapshotScenes, sceneDateLabel } from '../state.js';
import { messageProseHash } from '../memory/fold.js';
import { slicedPass } from './sliced-pass.js';
// What Was Sent tab, and the optional section under each reply.
import { h, button, foldCard, chip } from './dom.js';
import { homeLink } from './homes.js';
import { WHAT_WAS_SENT_PAGE } from './what-was-sent.js';
import { firedRulesSection } from './story-rules.js';
import { recentRecords, statusLabel, sendAgain, undoDone, cancelResend, pickAgainNow, overdueList, checkAgain, clearQueue, rerollPartNow, setLock, isLocked } from '../engine.js';
import { loadSet, editSet, entriesOf, canonSet, setName, setInfo, readInstruction, setOfEntry } from '../books.js';
import { BOOK_TRIGGER_SOURCES } from '../book-triggers.js';
import { shownChanges, describeChange, undoReplyChanges } from '../worldflow.js';
import { writeEvent, readEvent } from '../events.js';
import { toast } from '../st.js';
import { settings } from '../store.js';
import { ctx, KEY, isChatOpen, isReply, loadBook, replyLabels } from '../st.js';
import { guidedTarget } from '../guided-context.js';
import { executionScope } from '../execution.js';
import { rollRecordView, itemSetData } from './roll-record.js';
import { diagnosticsRow, diagnosticsStamp } from '../diagnostics-log.js';
import { removedNote } from '../replaced-version.js';

/** The directions that went with a reply (visible OOC or private), with the evidence for required ones. */
export function deliveredDirections(receipt) {
    if (!receipt?.directions?.length) return null;
    const names = {evidenced:'Evidence found in this reply',missed:'Checked and unfulfilled',unverified:'Evidence pending'};
    return h('details',{},h('summary',{},'Directions sent with this reply'),
        receipt.directions.map(cue=>h('div',{class:'ri-quick-card'},
            h('strong',{},cue.title || (cue.required ? 'Required direction':'Optional')),
            h('p',{},cue.text),
            h('p',{class:'ri-help'},[cue.visibility==='visible'?'Visible OOC':'Private guidance',
                cue.required && names[cue.verification || 'unverified']].filter(Boolean).join(' · ')),
            cue.evidence && h('blockquote',{},cue.evidence))));
}

const BOOK_ROLE_LABELS = new Map([['Story World','Memory book'], ['Base World','Base book']]);
const KIND = { new: 'New', continuing: 'Kept sending', resend: 'Sent again', repeat: 'New' };

function statusChip(it, checking) {
    if (checking && it.status === 'sent') return chip('Checking...', 'ri-chip-wait');
    const cls = { done: 'ri-chip-done', overdue: 'ri-chip-warn', pending: 'ri-chip-warn', missed: 'ri-chip-bad', continuing: 'ri-chip-wait', queued: 'ri-chip-warn' }[it.status] || '';
    return chip(statusLabel(it), cls);
}

/** "Keep until I turn it off": change the list itself so this category always uses this item. */
async function keepInSet(it, part) {
    try {
        // The set may have been moved since this reply, so it is found by its id now and by the category it holds.
        const id = canonSet(it.set || it.world);
        await editSet(id, data => {
            const entry = entriesOf(data, id).find(item => item.extensions?.ri?.categories?.some(category => category.id === part.catId));
            if (!entry) throw new Error('That category is no longer in the list.');
            const event = readEvent(entry, String(entry.comment || '').replace(/^(Story event|Writing style): /, ''));
            const category = event.categories.find(item => item.id === part.catId);
            if (!category) throw new Error('That category is no longer in the list.');
            category.mode = 'keepFixed';
            category.fixed = part.ids[0];
            writeEvent(data, event, id);
        });
        toast('success', `"${part.name}" now keeps "${part.items[0]}" until you turn it off in the list.`);
    } catch (e) { toast('error', `Could not change the list: ${e.message}`); }
}

function partRows(it, isLast, withButtons) {
    return h('div', { class: 'ri-parts' }, it.parts.map(part => {
        const locked = part.catId ? isLocked(it.key, part.catId) : false;
        const buttons = withButtons && part.catId ? h('div', { class: 'ri-row ri-row-tight' },
            isLast ? button('Pick again', () => rerollPartNow(it.key, part.catId), { kind: 'ghost', title: 'Pick a different item for this category only, and write a new reply' }) : null,
            button(locked ? 'Unlock for this chat' : 'Lock for this chat', () => setLock(it.key, part.catId, locked ? null : part.ids), { kind: 'ghost', title: locked ? 'Let the dice pick for this category again in this chat' : 'Use this pick for the rest of this chat. Other chats keep their own pick.' }),
            button('Keep until I turn it off', () => keepInSet(it, part), { kind: 'ghost', title: 'Use this item for this category in every chat' })) : null;
        return h('div', { class: 'ri-part' }, h('span', { class: 'ri-k' }, part.name), h('span', { class: 'ri-v' }, part.items.join(' and '), locked ? chip('Locked for this chat', 'ri-chip-keep') : null), buttons);
    }));
}

async function editDirectionEntry(set, uid, book, trigger) {
    try {
        const scope=executionScope();
        if (!set && book) {
            const entry = (await loadBook(book))?.entries?.[uid];
            if (entry) set = setOfEntry({...entry,world:book});
        }
        set = canonSet(set);
        if (!Object.hasOwn(settings().sets,set)) throw new Error('This entry’s set is no longer available.');
        const {kind} = setInfo(set);
        const data = await loadSet(set);
        const entry = data && entriesOf(data,set).find(item=>String(item.uid)===String(uid));
        if (executionScope()!==scope) return;
        if (!entry) throw new Error('This entry is no longer in its set.');
        const {app} = await import('./panel.js');
        const editor=kind==='instructions' ? {view:'edit',name:set,draft:readInstruction(entry)}
            : {view:'edit',name:set,draft:readEvent(entry,setName(set)),open:{}};
        const external=trigger && !app.root?.contains(trigger) && {label:'Back to chat',returnFocus:trigger};
        if (!await app.openPage(kind,{editor,external,focusPage:true}) || executionScope()!==scope) return;
        if (!app.root.classList.contains('ri-expanded')) await app.setExpanded(true);
    } catch(error) { toast('error',error.message); }
}

function itemRow(id, rec, it, index, withButtons) {
    const kv = (k, v) => h('div', { class: 'ri-kv' }, h('span', { class: 'ri-k' }, k), h('span', { class: 'ri-v' }, v));
    const buttons = [];
    const set = canonSet(it.set || it.world);
    const rule = it.recallRule;
    if (withButtons && Object.hasOwn(settings().sets,set) && setInfo(set).kind==='instructions' && it.uid!=null) {
        buttons.push(button('Edit this instruction',event=>editDirectionEntry(set,it.uid,undefined,event.currentTarget),{kind:'ghost'}));
    }
    if (withButtons && !it.noCheck && !('goalTask' in it)) {
        if (it.status === 'done') buttons.push(button('Undo done', () => undoDone(id, index), { kind: 'ghost', title: 'Mark it as not done, so it is sent again' }));
        if (it.status === 'overdue' || it.status === 'queued') buttons.push(button('Do not send again', () => cancelResend(id, index), { kind: 'ghost' }));
        else buttons.push(button('Send again', () => sendAgain(id, index), { kind: 'ghost', title: 'Send this instruction again with the next reply' }));
    }
    return h('div', { class: 'ri-sentitem' },
        h('div', { class: 'ri-sent-top' }, h('span', { class: 'ri-sent-name' }, it.name), statusChip(it, rec.checking)),
        h('div', { class: 'ri-grid' },
            it.notes ? [
                kv('Read as present', it.notes.present?.length ? `${it.notes.present.join(', ')} (read from ${it.notes.how || 'the reply'})` : 'Nobody who has an entry'),
                it.notes.place ? kv('Place', it.notes.place) : null,
                it.notes.missing?.length ? kv('Named in the scene, with no entry yet', it.notes.missing.join(', ')) : null,
                kv('Size', `about ${it.notes.tokens} tokens, ${it.notes.ids?.length || 0} ${it.notes.ids?.length === 1 ? 'entry' : 'entries'}`),
            ] : it.pace ? kv('Story phase', it.pace) : it.worldOrder ? kv('From the story world', it.worldOrder.label || it.name) : 'goalTask' in it ? (it.goalTask ? kv(it.goalTask.type === 'step' ? 'One-time step' : 'Repeatable action', it.goalTask.text) : null) : kv('From list', setName(set)),
            kv('Why it was sent', it.notes ? `This chat has a World Info book${it.repeat ? ', same as before the swipe' : ''}` : `${KIND[it.kind] || 'New'}${it.misses ? ` (reminder ${it.misses})` : ''}${it.repeat ? ', same as before the swipe' : ''}`),
            rule && kv('Instruction settings at selection',[
                rule.when==='always' ? 'Constant' : `${rule.when==='pattern' ? 'Pattern' : 'Keyword'} · ${BOOK_TRIGGER_SOURCES[rule.triggerSource] || 'Recent chat'}`,
                `${rule.chance}% configured chance`,
                rule.keep>0 && `keep for ${rule.keep} ${rule.keep===1 ? 'reply' : 'replies'}`,
                rule.wait>0 && `wait ${rule.wait} ${rule.wait===1 ? 'reply' : 'replies'}`,
            ].filter(Boolean).join(' · ')),
            kv('Exact text sent', it.text),
            Array.isArray(it.rules) && it.rules.length ? kv('Rules checked', it.rules.map(r => `${r.ok ? 'Followed' : 'Not followed'}: ${r.label}`).join('  |  ')) : null,
            it.quote ? kv('Shown by this part of the reply', `"${it.quote}"`) : null),
        Array.isArray(it.parts) && it.parts.length ? [h('div', { class: 'ri-label' }, 'What the dice picked'), partRows(it, rec === recentRecords(1)[0]?.rec, withButtons)] : null,
        it.roll ? rollRecordView(it.roll, itemSetData(it), { polished: it.polished }) : null,
        buttons.length ? h('div', { class: 'ri-row ri-row-tight' }, buttons) : null);
}

/** What this reply changed in the story world, with a way to undo it. */
function worldChanges(id, rec, withButtons) {
    const list = shownChanges(rec.update?.changes);
    if (!list.length) return null;
    return h('div', { class: 'ri-sentitem' },
        h('div', { class: 'ri-sent-top' }, h('span', { class: 'ri-sent-name' }, 'Memory book changed by this reply'), chip(rec.update.undone ? 'Undone' : 'Filed automatically', rec.update.undone ? 'ri-chip-wait' : 'ri-chip-done')),
        h('ul', { class: 'ri-changes' }, list.map(c => h('li', {}, describeChange(c)))),
        withButtons && !rec.update.undone ? h('div', { class: 'ri-row ri-row-tight' }, button('Undo these changes', () => undoReplyChanges(id), { kind: 'ghost', title: 'Take back what this reply added to or changed in the Memory book. Lines you changed since are left as they are.' })) : null);
}

/** Pacing: the story phase this reply was written in, and whether new things were held back. */
function paceNote(rec) {
    const p = rec.pace;
    if (!p) return null;
    const lines = [];
    if (p.phase) lines.push(`Story phase: ${p.phase.name}${p.phase.chance === 100 ? '' : ` (new things start at ${p.phase.chance}% of their usual chance)`}.`);
    if (p.quiet) lines.push(`Nothing new was started with this reply: it is quiet after "${p.quiet.name}" happened${p.quiet.left > 1 ? `, for ${p.quiet.left - 1} more ${p.quiet.left - 1 === 1 ? 'reply' : 'replies'}` : ''}.`);
    return lines.length ? h('div', { class: 'ri-note' }, lines.join(' ')) : null;
}

/** The questions the writing style asked about the reply, with the answers of the check. */
function askedRows(rec) {
    if (!Array.isArray(rec.asked) || !rec.asked.length) return null;
    return h('div', { class: 'ri-sentitem' },
        h('div', { class: 'ri-sent-top' }, h('span', { class: 'ri-sent-name' }, 'Questions about the reply')),
        h('ul', { class: 'ri-changes' }, rec.asked.map(a => h('li', {}, `${a.q} ${a.yes === null ? 'The check gave no answer.' : a.yes ? 'Yes.' : 'No.'}${a.quote ? ` Shown by: "${a.quote}"` : ''} (${a.pick === 'Dice' ? 'about the dice' : `asked while the writing style pick was "${a.pick}"`})`))));
}

function recordBody(id, rec, isLast, withButtons) {
    const open = async (page, control) => {
        const {app} = await import('./panel.js');
        await app.openSetting(page,control);
    };
    return [
        (rec.guided?.execution || rec.quickActions) && executionDetails(rec.guided?.execution || rec.quickActions),
        deliveredDirections(rec.quickActions),
        diagnosticsRow(ctx().chat[id],id),
        rec.v10Request ? h('details',{class:'ri-sentitem'},h('summary',{},'Story guidance sent'),
            h('pre',{class:'ri-v10-prompt-text'},rec.v10Request)) : null,
        withButtons && rec.v10 && h('div',{class:'ri-note'},
            // The extension's guidance is optional (her ruling of 4 December), so a reply without it gets no line here.
            rec.v10Request ? h('p',{},'Exact story guidance is available above.')
                : rec.v10Guidance === true ? h('p',{},'The extension confirmed story guidance was sent. Exact text was not saved for this reply.') : null,
            h('div',{class:'ri-row'},
                button('Edit writing guidance',()=>open('writing','ri-profile-style'),{kind:'ghost'}),
                button('Guidance receipt settings',()=>open('display','ri-keepTurnGuidance'),{kind:'ghost'}))),
        replyIssues(rec).length ? h('div',{class:'ri-note ri-note-warn'},replyIssues(rec).map(issue=>h('p',{},issue))) : null,
        rec.v10Check ? h('div',{class:'ri-note'},checkText(rec.v10Check)) : null,
        rec.v10Offer ? h('div',{class:'ri-note'},`Optional plot offer offered: ${rec.v10Offer}`) : null,
        rec.v10Lore?.length ? h('details',{class:'ri-sentitem'},h('summary',{},'World Info selections'),
            h('ul',{class:'ri-changes'},rec.v10Lore.map(entry=>h('li',{},[
                `${entry.title} · ${entry.book || 'Memory book'}${entry.role ? ` (${(BOOK_ROLE_LABELS.get(entry.role) || entry.role)})` : ''}`,
                entry.confirmed ? 'Confirmed in prompt' : 'Delivery unconfirmed', entry.delivery, entry.timing,
            ].filter(Boolean).join(' · '), ' ', loreEntryButton(entry,true))))) : null,
        rec.guided ? h('div', { class: 'ri-note' }, `Swipe: ${rec.guided.direction} (${rec.guided.repeatOrders ? 'previous orders repeated' : 'previous orders left out'})`) : null,
        // B70: the removal line shows on the card itself, since the receipt that also says it sits folded under How it ran.
        removedNote(rec) ? h('div', { class: 'ri-note', 'data-ri-removed-version': '' }, removedNote(rec)) : null,
        rec.agency ? h('div', { class: 'ri-note ri-note-warn' }, `The reply wrote for you: "${rec.agency.quote}"`) : null,
        rec.note ? h('div', { class: 'ri-note' }, rec.note) : null,
        paceNote(rec),
        rec.usedUp ? h('div', { class: 'ri-note ri-note-warn' }, `Used up in this chat with this reply: ${rec.usedUp.join(', ')}. "Bring the used items back" in Story controls, Random story events starts it again for this chat.`) : null,
        rec.items.map((it, i) => itemRow(id, rec, it, i, withButtons)),
        askedRows(rec),
        worldChanges(id, rec, withButtons),
        withButtons && isLast ? h('div', { class: 'ri-row' },
            button('Regenerate', () => pickAgainNow(), { title: 'Roll the instructions for this reply again and swipe to a new reply' }),
            settings().check.mode !== 'off' && rec.items.some(item=>!item.noCheck) && executionAction(
                button('Check this reply again', () => checkAgain(id), { kind:'ghost',disabled:rec.checking,title:'Use this after you edit the reply by hand' }))) : null,
        (rec.checkExecution || withButtons && isLast && settings().check.mode !== 'off' && rec.items.some(item=>!item.noCheck)) &&
            functionExecution('instructionCheck',{receipt:rec.checkExecution,target:`${ctx().chat[id]?.name || 'Reply'} · swipe ${Number(ctx().chat[id]?.swipe_id || 0)+1}`}),
        rec.automaticSwipeExecution && executionDetails(rec.automaticSwipeExecution),
        firedRulesSection(id),
    ];
}

function summaryLine(rec) {
    // Say what went with the reply by its right name: instructions are counted, the rest is named.
    const orders = rec.items.filter(i => !i.noCheck);
    const n = orders.length;
    const also = [];
    if (rec.items.some(i => i.notes)) also.push('Recall');
    if (rec.v10Request || rec.v10Guidance===true) also.push('story guidance');
    if (rec.v10Lore?.length) also.push('World Info');
    if (rec.v10Offer) also.push('plot offer');
    if (rec.v10Check) also.push('action check');
    if (rec.items.some(i => i.noCheck && !i.notes && !i.pace && !('goalTask' in i))) also.push('writing style');
    if (rec.items.some(i => i.noCheck && 'goalTask' in i)) also.push('goal');
    const changed = shownChanges(rec.update?.changes).length;
    const world = changed && !rec.update.undone ? [`${changed} ${changed === 1 ? 'change' : 'changes'} to the Memory book`] : [];
    if (rec.pace?.quiet) world.push('nothing new started (quiet after a big event)');
    if (!n) return [also.length ? `${also.join(', ')} sent` : '', ...world].filter(Boolean).join(' · ') || (rec.v10 ? 'No saved delivery details' : 'nothing sent');
    const done = rec.items.filter(i => i.status === 'done').length;
    const waiting = rec.items.filter(i => ['overdue', 'queued'].includes(i.status)).length;
    const parts = [`${n} ${n === 1 ? 'instruction' : 'instructions'}${also.length ? ` and ${also.join(', ')}` : ''} sent`, ...world];
    if (rec.checking) parts.push('checking');
    else { if (done) parts.push(`${done} done`); if (waiting) parts.push(`${waiting} will be sent again`); }
    return parts.join(' · ');
}

export function renderSent(body, app) {
    if (!isChatOpen()) return;
    const st = settings();
    if (enabledV10()) body.append(h('div',{class:'ri-note'},
        'Open World Info selections to see the source books and activation settings. Confirmed means the extension found the text in the assembled request.',
        h('div',{class:'ri-row'},button('World Info display settings',()=>app.openPage('display'),{kind:'ghost'}))));
    const waiting = overdueList();
    if (waiting.length) body.appendChild(h('div', { class: 'ri-note ri-note-warn' }, `Waiting to be sent again with the next reply: ${waiting.map(o => o.name).join(', ')}.`,
        h('div', { class: 'ri-row ri-row-tight' }, button('Do not send these again', () => clearQueue(), { kind: 'ghost' }))));
    if (st.check.mode === 'off') body.appendChild(h('div', { class: 'ri-note' }, 'Instruction follow-through checks are off. Turn on the follow-through check in Story controls, Story pacing to see Done and Overdue for required instructions here.'));
    // The way to carry the story into a new chat, kept where it is easy to find.
    body.appendChild(homeLink(app,'new-chapter','Carry the story into a new chat with a chapter summary and opening.'));
    const host=ctx(), requested=app.replyTarget;
    const selected=requested && guidedTarget(requested.index);
    const exact=selected && selected.chatId===requested.chatId && selected.fingerprint===requested.fingerprint && selected.swipe===requested.swipe;
    if (requested && !exact) body.append(h('p',{class:'ri-note ri-note-warn',role:'status'},
        'That reply or version changed. The receipts below reflect the current conversation.'));
    const records=recentRecords(30);
    if (exact && !records.some(row=>row.id===selected.index)) {
        const rec=host.chat[selected.index]?.extra?.[KEY];
        if (rec) records.unshift({id:selected.index,rec,isLast:selected.latest});
        else body.append(h('p',{class:'ri-note',role:'status',id:`ri-review-reply-${selected.index}`},
            'Nothing was recorded for this reply. The extension adds a receipt when it sends guidance, World Info or instructions with a reply.'));
    }
    if (!records.length) {
        body.appendChild(h('div', { class: 'ri-empty' }, 'No reply receipts yet. Receipts appear after the extension records a reply with story guidance, World Info, or other extension instructions.'));
        return;
    }
    const labels=replyLabels(host.chat);
    records.forEach((r, i) => {
        const version=Number(host.chat[r.id]?.swipe_id || 0)+1;
        const card=foldCard([
            h('span',{class:'ri-sent-title'},labels[r.id]+(r.isLast ? ' (newest)' : '')),
            h('span',{class:'ri-sent-sub'},`Version ${version} · ${summaryLine(r.rec)}`),
        ],recordBody(r.id,r.rec,r.isLast,true),{open:exact ? selected.index===r.id : i===0,cls:'ri-sentcard'});
        card.id=`ri-review-reply-${r.id}`;
        // What the model saw with this reply: the memory blocks saved at send time, in Review, Context (memory DESIGN 11)
        card.querySelector('.ri-fold-body')?.prepend(h('div',{class:'ri-row ri-row-tight'},button('View request memory',()=>{
            app.sentReply=r.id;
            app.openPage(WHAT_WAS_SENT_PAGE,{anchor:'#ri-what-was-sent'});
        },{kind:'ghost',title:'The chapter view, recall block, held-out list, sizes and cache line saved when this reply was requested.'})));
        body.append(card);
    });
}

// ---------- under each reply (display only) ----------

function underBlock(id, rec) {
    return h('div', { class: 'ri-root ri-under', 'data-accent': 'sky' },
        foldCard([h('span', { class: 'ri-sent-title' }, 'What was sent with this reply'), h('span', { class: 'ri-sent-sub' }, summaryLine(rec))], recordBody(id, rec, false, false), { cls: 'ri-sentcard' }));
}

function loreEntryButton(entry, fromReview) {
    if (!entry.book) return null;
    const managed = entry.managedSet || ['Random Instructions','Random Story Events','Random Writing Style'].includes(entry.role);
    const label = managed ? 'Open in Story controls' : 'View entry settings';
    const control = button(label,async event=>{
        if (managed) return editDirectionEntry(entry.managedSet,entry.uid,entry.book,event.currentTarget);
        const { app } = await import('./panel.js');
        await app.openLoreEntry({...entry,fromReview},event.currentTarget);
    },{kind:'ghost'});
    control.setAttribute('aria-label',`${label} for ${entry.title}`);
    return control;
}

function replyLoreRows(lore) {
    return h('ul',{class:'ri-lore-receipt'},lore.map(entry=>h('li',{},
        h('div',{class:'ri-lore-receipt-title'},h('strong',{},entry.title),h('span',{},entry.book || 'Memory book')),
        h('div',{class:'ri-reply-chip-rail'},entry.role && replyChip((BOOK_ROLE_LABELS.get(entry.role) || entry.role),'indigo'),
            replyChip(entry.confirmed ? 'Confirmed in prompt' : 'Delivery unconfirmed',entry.confirmed ? 'mint' : 'slate'),
            entry.delivery && replyChip(entry.delivery,'slate'),
            entry.timing && replyChip(entry.timing,'slate')),
        loreEntryButton(entry,false))));
}

const firstLine = text => String(text || '').split(/\r?\n/).map(line=>line.trim()).find(Boolean) || '';
const sceneTime = scene => [sceneDateLabel(scene),scene.time ?? scene.when].filter(Boolean).join(', ');

/** The scene for the Strip: the reply's own header while it lives in the reply, else the captured scene. */
function stripScene(msg, snapshot) {
    const header = headerMode()==='reply' ? parseSceneHeader(msg.mes) : null;
    if (header) return {...header,source:'header'};
    if (!snapshot || !Object.keys(snapshot).length) return null;
    return {place:snapshot.where || '',time:sceneTime(snapshot),weather:snapshot.weather || '',
        present:presentNames(snapshot.present),source:'capture'};
}

/** Card descriptors for one reply's tray: the catalog builds the cards; the receipts that only this file can draw ride along. */
function trayCardsFor(id, msg, rec, view) {
    const {modules,snapshot,showState,people,profiles,records,planning,roast,lore,notes,saved,latest,redraw} = view;
    const strip = showState ? stripScene(msg,snapshot) : null;
    const names = strip?.present?.length ? strip.present : people.map(person=>person.name);
    const sentShown = rec.quickActions || rec.guided?.execution || rec.replacedVersion || diagnosticsStamp(msg) > 0
        || settings().showUnder==='display' && (rec.items?.length || rec.v10Lore?.length || rec.v10Request || rec.v10Check || rec.v10Offer);
    const extras = {
        lore: lore.length ? {first:`${lore.length} ${lore.length===1 ? 'entry' : 'entries'}: ${lore.map(entry=>entry.title).join(', ')}`,titles:lore.map(entry=>entry.title),body:()=>replyLoreRows(lore)} : null,
        notes: notes.length ? {first:firstLine(notes[0].textContent),body:()=>notes} : null,
        sent: sentShown ? {first:summaryLine(rec),calls:[rec.checkExecution && 'Follow-through check',rec.automaticSwipeExecution && 'Automatic swipe'].filter(Boolean),
            body:()=>recordBody(id,rec,latest,false)} : null,
    };
    // MB3: while capture of this reply is pending, its story cards say which reply their state describes.
    const capture=captureStatus(ctx().chat || [],id);
    return buildTrayCards({id,rec,modules,snapshot,showState,people,profiles,records,planning,roast,strip,presentNames:names,saved,latest,redraw,extras,capture});
}

/** Compact 16-char hash so DOM `data-stamp` attributes stay tiny instead of pinning huge JSON strings. */
export function stampHash(text) {
    let h1 = 0x811c9dc5, h2 = 0x9e3779b9;
    const str = String(text ?? '');
    for (let i = 0; i < str.length; i++) {
        const c = str.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
        h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
    }
    return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

/** What every tray of one pass shares, read once. The function it returns draws or keeps the tray of one message. */
function trayPass(chat) {
    const enabled=settings().enabled;
    const native=enabledV10();
    const modules=effectiveModules();
    const root=ctx().chatMetadata?.[KEY];
    const local=root?.v10 || {};
    const world=chatWorld();
    const manualVersion=root?.manualWorldChanges?.at(-1)?.time;
    const memoryVersion=historySourceMark({mes:JSON.stringify(chat.map(message=>{
        const record=message.extra?.[KEY], update=record?.update;
        return [record?.time,message.swipe_id,record?.memoryRevision?.fingerprint,record?.memoryUncertain,
            update?.pending?.revision?.fingerprint,update?.pending?.changes?.length,update?.changes?.length];
    }))});
    const latestReply=chat.findLastIndex(isReply);
    // The picker also changes when a chat starts or stops following the Setup default.
    const look=[traySettings(),chatTray(),headerMode(),headerState()?.fallback || null,settings().showUnder,trayCardConfig(),effectiveStoryStyle(),chatStoryStyle()];
    const sharedStamp=stampHash(JSON.stringify([enabled,native,modules,world,manualVersion,memoryVersion,look]));
    return (mes,stateOf,sceneOf = snapshotScene) => {
        const id=Number(mes.getAttribute('mesid'));
        const msg=chat[id];
        const rec=msg?.extra?.[KEY] || (native && id===0 && root?.chapterOf && world ? {time:'chapter-opening'} : null);
        const block=mes.querySelector('.mes_block');
        if (!block) return;
        const old=block.querySelector(':scope > .ri-tray:not(.ri-tray-loading)');
        const latest=id===latestReply;
        // No tray is drawn without a record that shows here, so the prose review is not run for the rest of the chat.
        if (!rec || !trayShows(latest)) {old?.remove();return;}
        const showHeader = native && isReply(msg);
        const diagnostics = enabled && isReply(msg)
            ? proseDiagnosticsNotes(chat,id,{avoid:effectiveAvoid(local),craft:local.vexaVocab===true,target:turnLengthSettings(local),metrics:local.proseMetrics===true || !!turnLengthSettings(local),discipline:local.proseDiscipline}) : null;
        const hasDiagnostics = !!(diagnostics?.notes.length || diagnostics?.details.length || diagnostics?.metrics || diagnostics?.auditRequested);
        const show = showHeader || hasDiagnostics;
        if (!show) {old?.remove();return;}
        const showConsole=showHeader;
        // With the preset's tracker on Theirs, modules.state is off and the tray shows none of the state cards (DESIGN 6.6).
        const showState=showConsole && modules.state;
        const snapshot=showState ? sceneOf(id) : null;
        const profiles=showState ? rec.v10Profiles || [] : [];
        const aliases=name=>profiles.find(profile=>profile.subject===name)?.aliases || [];
        const header=showState && headerMode()==='reply' ? parseSceneHeader(msg.mes) : null;
        const present=header?.present.length ? header.present : snapshot?.present;
        const people=showState ? Object.values(stateOf(id)).filter(p=>inScene(present,p.name,aliases(p.name))) : [];
        const records=(rec.v10Changes || []).filter(record=>modules[KIND_MODULE[record.kind]]);
        const planning=showHeader && local.showPlanning !== false ? rec.v10Plan : '';
        const roast=showHeader && local.showRoast!==false ? rec.roast : '';
        const lore=showHeader && local.showLore!==false ? rec.v10Lore || [] : [];
        const responseKey=`${rec.time}:${msg.swipe_id ?? 0}`;
        const stamp=stampHash(JSON.stringify([sharedStamp,responseKey,showConsole,showState,latest,snapshot,people,profiles,records,planning,roast,lore,diagnostics,
            diagnosticsStamp(msg),rec.v10Check,rec.v10Offer,rec.v10Plot,rec.v10Invalid,rec.v10Issues,rec.v10Diagnostics,rec.cardIssues,rec.stateOutdated,rec.items?.map(item=>item.status),messageProseHash(msg)]));
        if (old?.dataset.responseKey===responseKey && (old.dataset.stamp===stamp || old.querySelector('.ri-state-editor'))) return;
        const redraw=()=>{const tray=block.querySelector(':scope > .ri-tray:not(.ri-tray-loading)');if(tray) tray.dataset.stamp='';refreshUnderRepliesSoon(0);};
        const notes = [
            rec.v10Check && h('p',{},checkText(rec.v10Check)),
            rec.v10Offer && h('p',{},`Offered plot development: ${rec.v10Offer}`),
            (rec.v10Issues || []).map(note=>h('p',{},note)),
            ...((diagnostics?.notes || rec.v10Diagnostics || []).map(note=>h('p',{},note))),
            ...(diagnostics?.details || []).map(({heading,items})=>
                h('div',{},h('p',{},heading),h('ul',{},items.map(text=>h('li',{},text))))),
            diagnostics?.metrics && h('p',{},`${diagnostics.metrics.words} words · about ${diagnostics.metrics.dialogue} percent dialogue.${diagnostics.metrics.target ? ` Your target: ${diagnostics.metrics.target.min} to ${diagnostics.metrics.target.max} words, about ${diagnostics.metrics.target.dialogue} percent dialogue.` : ''}`),
            diagnostics?.auditRequested && !diagnostics.details.length && h('p',{},diagnostics.auditConfirmed===false
                ? 'SillyTavern omitted the writing review prompt.' : 'The reply supplied no supported writing review findings.'),
            hasDiagnostics && executionDetails([
                {stage:'code',label:'Reply screening',trigger:'When the reply is accepted.',attempts:0,outcome:'Complete'},
                ...(diagnostics.usedReply ? [{stage:'reply',label:'Writing review and next-turn guidance',trigger:'On the ordinary story reply.',connection:diagnostics.connection,attempts:0,outcome:
                    diagnostics.auditConfirmed===false ? 'SillyTavern omitted part of the requested guidance' : diagnostics.auditConfirmed===true ? 'Confirmed in the assembled request' : 'Selected for the reply request'}] : []),
            ]),
        ].flat().filter(Boolean);
        const saved = showConsole && native ? replyWorld(id) : null;
        const cards = trayCardsFor(id,msg,rec,{modules,snapshot,showState,people,profiles,records,planning,roast,lore,notes,saved,latest,redraw});
        const warnings = [rec.v10Invalid && 'Some structured changes could not be applied.',
            rec.stateOutdated && 'This reply was edited. Its previous state is out of date.',...replyIssues(rec)].filter(Boolean);
        const previous = old?.dataset.responseKey===responseKey ? old : null;
        const tray = replyTray({id,latest,cards,modules,warnings,previous});
        if (!tray) {old?.remove();return;}
        tray.dataset.stamp=stamp;
        tray.dataset.responseKey=responseKey;
        if (old) {
            const focused = document.activeElement;
            const viewHadFocus = previous?.contains(focused) && focused.matches('.ri-tray-view[aria-pressed="true"]');
            old.replaceWith(tray);
            if (viewHadFocus) tray.querySelector('.ri-tray-view[aria-pressed="true"]')?.focus({preventScroll:true});
        } else block.append(tray);
        // A loading Strip that already ended under this reply gives way to its tray.
        for (const ended of block.querySelectorAll(':scope > .ri-tray-loading:is([data-end="resolved"],[data-end="stopped"],[data-end="failed"])')) ended.remove();
    };
}

function refreshV10Replies(chat) {
    const draw=trayPass(chat), stateOf=snapshotStates(), sceneOf=snapshotScenes();
    for (const mes of document.querySelectorAll('#chat .mes')) draw(mes,stateOf,sceneOf);
    refreshDialogue();
}

const TRAY_CHUNK = 2;       // replies drawn before the pass looks at the clock again
/**
 * The same work as refreshUnderReplies in pieces, newest replies first, so the cards she can see arrive at once and
 * a long chat's older cards follow without holding a frame. State and scene walks run once per chat revision.
 */
function* underRepliesInPieces() {
    try { refreshReplyProgress(); } catch (e) { console.warn('[Roleplay Instructions] reply progress',e); }
    try { refreshMessageMenu(); } catch (e) { console.warn('[Roleplay Instructions] message menu', e); }
    const all=[...document.querySelectorAll('#chat .mes')];
    let chat=ctx().chat || [], chatLen=chat.length;
    let draw=trayPass(chat), stateOf=snapshotStates(), sceneOf=snapshotScenes();
    // Replay the chat forward once, a short piece at a time: newest-first slices never re-walk it, and the frame is
    // not held for the whole chat before the first yield.
    const states=new Map();
    let built=0;
    const fillStates=function* () {
        for (; built<all.length; built++) {
            const id=Number(all[built].getAttribute('mesid'));
            if (Number.isInteger(id) && id>=0) states.set(id, stateOf(id));
            if (built % (TRAY_CHUNK * 4) === TRAY_CHUNK * 4 - 1 && built < all.length - 1) yield;
        }
    };
    yield* fillStates();
    const cachedState = id => states.get(id) || stateOf(id);
    for (let end=all.length; end>0; end-=TRAY_CHUNK) {
        try {
            const currentChat=ctx().chat || [];
            if (currentChat!==chat || currentChat.length!==chatLen) {
                chat=currentChat; chatLen=chat.length;
                draw=trayPass(chat); stateOf=snapshotStates(); sceneOf=snapshotScenes();
                states.clear(); built=0;
                yield* fillStates();
            }
            for (const mes of all.slice(Math.max(0,end-TRAY_CHUNK),end)) if (mes.isConnected) draw(mes,cachedState,sceneOf);
            if (end===all.length) refreshDialogue();
        } catch (e) { console.warn('[Roleplay Instructions] story state', e); }
        if (end>TRAY_CHUNK) yield;
    }
    if (all.length>TRAY_CHUNK) try { refreshDialogue(); } catch (e) { console.warn('[Roleplay Instructions] story state', e); }
    refreshUnderBlocks();
}
const pass = slicedPass({begin:underRepliesInPieces,fail:e=>console.warn('[Roleplay Instructions] under-replies', e)});
/** Ask for the cards under the replies to be brought up to date soon. Many requests make one pass. */
export function refreshUnderRepliesSoon(delay = 0) { pass.request(delay); }
/** A pass in pieces is waiting or under way, so another update can join it. */
export function underRepliesPending() { return pass.busy; }

export function refreshUnderReplies() {
    pass.settle();
    try { refreshReplyProgress(); } catch (e) { console.warn('[Roleplay Instructions] reply progress',e); }
    try { refreshMessageMenu(); } catch (e) { console.warn('[Roleplay Instructions] message menu', e); }
    try { refreshV10Replies(ctx().chat || []); } catch (e) { console.warn('[Roleplay Instructions] story state', e); }
    refreshUnderBlocks();
}

function refreshUnderBlocks() {
    try {
        const st = settings();
        const show = st.enabled && st.showUnder === 'display';
        const chat = ctx().chat || [];
        const seen = new Set();
        if (show) {
            for (const mes of document.querySelectorAll('#chat .mes')) {
                const id = Number(mes.getAttribute('mesid'));
                const rec = chat[id]?.extra?.[KEY];
                const block = mes.querySelector('.mes_block');
                if (!(rec?.items?.length || rec?.v10Lore?.length || rec?.v10Request || rec?.v10Check || rec?.v10Offer) || !block) continue;
                // Under a reply with a tray, What was sent is the tray's Sent card.
                if (block.querySelector(':scope > .ri-tray:not(.ri-tray-loading)')) continue;
                const stamp = stampHash(JSON.stringify([rec.time, rec.checking, rec.items.map(i => [i.status, i.quote]), rec.agency?.quote]));
                const old = block.querySelector(':scope > .ri-under');
                seen.add(mes);
                if (old && old.dataset.stamp === stamp) continue;
                const wasOpen = !!old?.querySelector('details')?.open;
                const fresh = underBlock(id, rec);
                fresh.dataset.stamp = stamp;
                if (wasOpen) fresh.querySelector('details').open = true;
                if (old) old.replaceWith(fresh); else block.appendChild(fresh);
            }
        }
        for (const el of document.querySelectorAll('#chat .mes .ri-under')) if (!seen.has(el.closest('.mes'))) el.remove();
    } catch (e) { console.warn('[Roleplay Instructions] under-replies', e); }
}
