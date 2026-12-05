import { setInfo } from './books.js';
import { chatState, settings, saveSettings, saveChatState } from './store.js';
import { ctx, KEY, worldNames, deleteBook, isGenerating, loadBook, ownedBook, setChatBook } from './st.js';
import { recallOffered, isRecallManaged } from './book-triggers.js';
import { chatWorld, setChatWorld } from './world.js';
import { memoryComponents } from './components.js';
import { enabledV10, reusableAssignments, reusableBookRoles, baseWorld, removeBaseBook, unassignReusableBook } from './v10.js';
import { restoreChapterHistory } from './hide.js';
import { enqueue } from './worldflow.js';

export function filterExcludedBooks(arrays) {
    const names = new Set(chatState()?.excludedHostBooks || []);
    if (!names.size) return;
    for (const entries of arrays) for (let index=entries.length-1;index>=0;index--) {
        if (names.has(entries[index].world)) entries.splice(index,1);
    }
}

export function showBookInChat(name) {
    const root = chatState();
    if (!root) return;
    root.excludedHostBooks = (root.excludedHostBooks || []).filter(book=>book!==name);
    saveChatState();
}

export function hideBookCard(name, hidden) {
    const root = chatState();
    if (!root) return;
    root.hiddenBookCards = [...new Set([...(root.hiddenBookCards || []).filter(book=>book!==name),...(hidden ? [name] : [])])];
    saveChatState();
}

async function detachBook(name, root, host) {
    if (chatState()!==root) throw new Error('The open chat changed.');
    if (chatWorld() && setInfo(chatWorld()).book===name) {
        restoreChapterHistory();
        setChatWorld('');
    }
    if (baseWorld(root.v10).some(book => book.name === name)) removeBaseBook(name);
    if (chatState()!==root) throw new Error('The open chat changed.');
    if (reusableAssignments().some(book=>book.name===name)) unassignReusableBook(name);
    root.activeSets = root.activeSets.filter(id=>setInfo(id).book!==name);
    root.excludedHostBooks = [...new Set([...(root.excludedHostBooks || []),name])];
    saveChatState();
    await host.saveChat?.();
}

/** After a conversion: the new set takes the old one's place in this chat, and the original book leaves this chat. */
export async function replaceBookInChat(original, oldSet, newSet) {
    const root = chatState();
    if (!root) return;
    const wasOn = root.activeSets.includes(oldSet);
    await removeChatBook(original);
    if (wasOn && chatState() === root && !root.activeSets.includes(newSet)) {
        root.activeSets.push(newSet);
        saveChatState();
    }
}

export function removeChatBook(name, { everywhere = false } = {}) {
    if (isGenerating()) throw new Error('Wait for the current reply to finish.');
    const host = ctx(), root = chatState();
    return enqueue(async()=>{
        if (isGenerating()) throw new Error('Wait for the current reply to finish.');
        if (everywhere && !root && !chatState()) {
            // Books and memory with no chat open: delete the book and its sets; there is no chat to detach it from.
            await deleteBook(name);
            for (const id of Object.keys(settings().sets)) if (setInfo(id).book===name) delete settings().sets[id];
            saveSettings();
            return;
        }
        if (!root || chatState()!==root) throw new Error('The open chat changed.');
        if (everywhere) await deleteBook(name);
        // A book the extension did not make keeps SillyTavern's own attachment; leaving this chat's list keeps its entries out.
        else if (await ownedBook(name)) await setChatBook('', { metadata: host.chatMetadata, removing: name });
        await detachBook(name,root,host);
        if (everywhere) {
            for (const id of Object.keys(settings().sets)) if (setInfo(id).book===name) delete settings().sets[id];
            saveSettings();
            hideBookCard(name,true);
        }
    },{propagate:true});
}

let observed;
const hostSources = {
    globalLore:'Host global selection', chatLore:'Host chat attachment',
    characterLore:'Host character attachment', personaLore:'Host persona attachment',
};

export function observeHostBooks(lore) {
    observed = {
        chat:ctx().getCurrentChatId?.(),
        entries:Object.entries(hostSources).flatMap(([key,role])=>
            [...new Set(Array.isArray(lore[key]) ? lore[key].map(entry=>entry?.world).filter(Boolean) : [])]
                .map(name=>({name,role}))),
    };
}

export function chatBooks() {
    const c = ctx(), local = chatState();
    if (!local) return [];
    const available = new Set(worldNames());
    const books = new Map();
    const add = (name,role) => {
        if (typeof name!=='string' || !name) return;
        if (!books.has(name)) books.set(name,{name,exists:available.has(name),roles:new Set()});
        books.get(name).roles.add(role);
    };
    const components = memoryComponents();
    const world = chatWorld();
    if (world) {
        const info = setInfo(world);
        add(info.book,info.shared ? `Story World · ${info.name}` : 'Story World');
        if (components.chapters) add(info.book,'Chapter summaries');
        if (components.world) add(info.book,'Chat facts and plot records');
    }
    for (const id of new Set([local.worldFrom,local.branchPendingWorld,...(local.previousStoryWorlds || [])])) {
        if (id && id!==world) add(setInfo(id).book,'Earlier or source Story World');
    }
    const bases = baseWorld(local.v10);
    for (const book of bases) add(book.name, components.world && enabledV10() ? 'Base book' : 'Base book paused');
    const assignments = reusableAssignments(local.v10);
    for (const book of assignments) {
        const active = book.on !== false && (book.role === 'guidelines'
            ? enabledV10() : components.world && enabledV10());
        add(book.name, reusableBookRoles[book.role] + (active ? '' : ' · paused'));
    }
    for (const name of local.reusableBookHistory || []) {
        if (!bases.some(book => book.name === name) && !assignments.some(book => book.name === name)) add(name, 'Previously assigned reusable book');
    }
    const labels = {instructions:'Random Instructions',events:'Random Story Events',style:'Random Writing Style',world:'Story World'};
    for (const id of local.activeSets) {
        if (!Object.hasOwn(settings().sets,id)) continue;
        const {book,kind,group} = setInfo(id);
        if (kind==='world') continue;
        add(book,[labels[kind],group,!settings().enabled ? 'paused' : 'enabled for this chat'].filter(Boolean).join(' · '));
    }
    add(c.chatMetadata?.world_info,'Host chat attachment');
    add(c.characters?.[c.characterId]?.data?.extensions?.world,'Host character attachment');
    add(c.powerUserSettings?.persona_description_lorebook,'Host persona attachment');
    if (typeof document!=='undefined') for (const option of document.querySelectorAll('#world_info option:checked')) {
        const name = option.textContent.trim();
        if (available.has(name)) add(name,'Host global selection');
    }
    if (observed?.chat===c.getCurrentChatId?.()) for (const {name,role} of observed.entries) {
        if (available.has(name) && !books.get(name)?.roles.has(role)) add(name,`${role} · last scan`);
    }
    for (const message of c.chat || []) {
        const rec = message.extra?.[KEY];
        for (const entry of rec?.v10Lore || []) if (available.has(entry.book)) add(entry.book,'Appears in reply receipts');
        const storedWorld = rec?.update?.world;
        if (storedWorld && storedWorld!==world && Object.hasOwn(settings().sets,storedWorld)) {
            add(setInfo(storedWorld).book,'Stores earlier reply changes');
        }
        for (const item of rec?.items || []) {
            const key = String(item.key || '');
            const name = key.slice(0,key.lastIndexOf('.'));
            if (available.has(name) && !books.has(name)) add(name,'Used on an earlier reply');
        }
    }
    for (const name of local.excludedHostBooks || []) add(name,'Removed from this chat');
    const configured = new Set([
        world ? setInfo(world).book : '',
        ...bases.map(book => book.name),
        ...assignments.map(book=>book.name),
        ...local.activeSets.filter(id=>Object.hasOwn(settings().sets,id)).map(id=>setInfo(id).book),
    ]);
    return [...books.values()].map(book=>{
        const excluded = local.excludedHostBooks?.includes(book.name) || false;
        const roles = [...book.roles];
        const active = !excluded && (configured.has(book.name) || roles.some(role=>role.startsWith('Host ')));
        return {...book,roles,excluded,active,hidden:local.hiddenBookCards?.includes(book.name) || false};
    });
}

// ---------------------------------------------------------------- "Recall manages this book" (memory DESIGN 4.1, 12.2)
//
// One switch per book, kept with the extension's settings: true means Recall indexes the book's keyword entries and moves
// the entries SillyTavern's scan fires into the recall block; false (or no setting) leaves the book wholly with the host.
// The switch is offered by default for a book with no Optional Filters, groups, chance or timing fields; the carry-over
// book has it on from the start (8.3).

export { isRecallManaged, setRecallManages, markCarryOverBook } from './book-triggers.js';

/** What the book list shows for one book: its kind, whether the switch is offered by default, and its state. */
export async function bookRecallState(name) {
    const data = await loadBook(name).catch(() => null);
    const offer = recallOffered(Object.values(data?.entries || {}));
    return { name, kind: offer.kind, offered: offer.offered, managed: isRecallManaged(name), traits: offer.traits };
}

export function openHostBook(name) {
    const c = ctx();
    if (typeof c.openWorldInfoEditor==='function') { c.openWorldInfoEditor(name); return true; }
    const select = document.querySelector('#world_editor_select');
    const option = Array.from(select?.options || []).find(item=>item.textContent.trim()===name);
    if (!option) return false;
    const drawer = document.querySelector('#WorldInfo');
    if (drawer && !drawer.getClientRects().length) document.querySelector('#WIDrawerIcon')?.click();
    select.value = option.value;
    select.dispatchEvent(new Event('change',{bubbles:true}));
    return true;
}
