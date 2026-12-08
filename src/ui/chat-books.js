import { bookEntryEditor } from './book-entry-editor.js';
import { h, button, section, download, howItWorks } from './dom.js';
import { chatBooks, openHostBook, hideBookCard, removeChatBook, showBookInChat } from '../chat-books.js';
import { loadBook, toast, confirmBox, inputBox, names, ownedBook } from '../st.js';
import { memoryComponents } from '../components.js';
import { chatWorld, filingStatus } from '../records.js';
import { setChatWorld } from '../world.js';
import { createSet, exportSet, setName, setInfo } from '../books.js';
import { ensureWorld, reusableAssignments } from '../v10.js';
import { deleteButton } from './sets.js';
import { home, homeLink } from './homes.js';

/**
 * The one Story World section: create, export and delete the book that holds this chat's records. The
 * Story World page and the book list below link here. The entries are edited on Story, Story World.
 */
export function storyWorldSection(app) {
    const id = chatWorld();
    const components = memoryComponents();
    const create = home('world-create', h('div', { class: 'ri-row', id: 'ri-world-create' },
        button(id ? 'Make a new World Info book for this chat' : 'Create this chat’s World Info book', async () => {
            try {
                if (!id) { await ensureWorld(); app.render(); return; }
                const name = await inputBox('Name for the new World Info book:', `${names().char}'s story`);
                if (!name) return;
                const made = await createSet(name, 'world');
                setChatWorld(made);
                toast('success', `"${setName(made)}" was made and is now this chat’s World Info book.`);
                app.render();
            } catch (error) { toast('error', error.message); }
        }, { kind: id ? '' : 'primary' })));
    const exporter = id && home('world-export', h('div', { class: 'ri-row', id: 'ri-world-export' },
        button('Export the chat’s World Info book', async () => {
            const data = structuredClone(await exportSet(id));
            if (data?.extensions) delete data.extensions.riPendingWrites;
            if (!data || !download(`${setName(id)}.json`, JSON.stringify(data, null, 4))) toast('info', 'Export did not start here. You can also export the book from the World Info screen.');
        }, { kind: 'ghost', title: `Download the book, filed through reply ${filingStatus().filed}` })));
    const remover = id && (setInfo(id).shared ? deleteButton(app, id, 'Delete the chat’s World Info book')
        : button('Delete the chat’s World Info book', async () => {
            if (!await confirmBox(`Delete “${setName(id)}” everywhere? Every chat that uses it loses the book; export it first for a copy.`)) return;
            try { await removeChatBook(id, { everywhere:true }); app.render(); } catch (error) { toast('error', error.message); }
        }, { kind: 'danger' }));
    const deleting = remover && home('world-delete', h('div', { class: 'ri-row', id: 'ri-world-delete' }, remover));
    return section('Memory book for this chat',
        h('p', { class: 'ri-help' }, id ? `This chat’s World Info book is “${setName(id)}”. Export holds filed facts through reply ${filingStatus().filed}; SillyTavern’s chat export keeps recent edits with their replies.`
            : components.world || components.chapters ? 'This chat has no World Info book yet.' : 'Story memory is off for this chat. Turn it on in Setup, Memory.'),
        create, exporter || null, deleting || null,
        id && homeLink(app, 'world-entries', 'Entries are edited in {page}.'));
}

export function renderChatBooks(app, { assignedEditors = false } = {}) {
    const catalog = chatBooks();
    // Deleting a book is for books the extension made; any book can leave this chat (her ruling of 4 December).
    const deleteControl = book => {
        const control = button('Delete book everywhere', () => change(book, true), { kind: 'danger' });
        control.hidden = true;
        control.disabled = true;
        ownedBook(book.name).then(identity => { control.hidden = !identity; control.disabled = !identity; }).catch(() => {});
        return control;
    };
    const books = catalog.filter(book=>app.showHiddenBooks || !book.hidden);
    // A book she removed stays out of the main list; its own fold says why it is still here.
    const listed = books.filter(book=>!book.excluded);
    const ignored = books.filter(book=>book.excluded);
    const reusable = new Set(reusableAssignments().map(book => book.name));
    const world = chatWorld(), info = world ? setInfo(world) : null;
    const storyBook = book => !!info && !info.shared && book.name === info.book;
    const change = async (book, everywhere) => {
        try {
            if (everywhere && !await confirmBox(`Delete “${book.name}” everywhere? Every chat that uses it loses the book; export it first for a copy.`)) return;
            await removeChatBook(book.name,{everywhere});
            app.render();
        } catch (error) { toast('error',error.message); }
    };
    const roleWord = book => book.roles.map(role => role.replace(/^Host /, 'SillyTavern ')
        .replace(/^Story World(?=$| ·)/, 'Memory book for this chat')
        .replace(/^Earlier or source Story World$/, 'Earlier or source Memory book')).join(' · ');
    const inventory = section('World Info books for this chat',
        h('p',{class:'ri-help'},'Every book this chat uses, and where it comes from. Remove from this chat stops the extension using a book and leaves SillyTavern’s own attachment alone.'),
        howItWorks(h('p',{},'A book appears here when this chat keeps its memory in it, when you add it as a Base book, when you assign it as a reusable book, or when SillyTavern itself has it attached for the chat, the character, your persona or the global selection. The extension sends its prompts from its own settings, and a book here is a copy you can read and edit. Delete book everywhere removes the file, and only books the extension made offer it.')),
        catalog.some(book=>book.hidden) && button(app.showHiddenBooks ? 'Hide books again' : 'Show hidden books',()=>{
            app.showHiddenBooks=!app.showHiddenBooks;app.render();
        },{kind:'ghost'}),
        listed.length ? h('ul',{class:'ri-chat-books ri-book-catalog'},listed.map(book=>h('li',{class:'ri-card ri-tight','data-book-name':assignedEditors && reusable.has(book.name) ? null : book.name},
            h('strong',{},book.name),
            h('p',{class:'ri-help'},roleWord(book)),
            h('div',{class:'ri-row'},
                book.active && book.exists && button('Remove from this chat', () => change(book, false), { kind: 'ghost' }),
                (!book.active || book.hidden) && button(book.hidden ? 'Show in list' : 'Hide from list',()=>{
                    hideBookCard(book.name,!book.hidden);app.render();
                },{kind:'ghost'}),
                book.exists && !storyBook(book) && deleteControl(book)),
            book.exists ? h('div',{class:'ri-row'},
                button('Open in World Info',async()=>{
                    if (app.root.classList.contains('ri-expanded') && !await app.setExpanded(false)) return;
                    if (!openHostBook(book.name)) toast('info',`Select “${book.name}” in the World Info editor.`);
                },{kind:'ghost'}),
                button('Export JSON',async()=>{
                    try {
                        const data = structuredClone(await loadBook(book.name));
                        if (data?.extensions) delete data.extensions.ri_owned_book;
                        if (!data || !download(`${book.name}.json`,JSON.stringify(data,null,2))) throw new Error('The export did not start.');
                    } catch(error) {toast('error',error.message);}
                },{kind:'ghost'}),
                assignedEditors && reusable.has(book.name)
                    ? button('Manage entries above', () => {
                        const card = [...app.root.querySelectorAll('.ri-assigned-book')].find(row => row.dataset.bookName === book.name);
                        const editor = card?.querySelector('.ri-book-entry-editor');
                        if (editor) { editor.open = true; editor.scrollIntoView({block:'start'}); editor.querySelector('summary')?.focus({preventScroll:true}); }
                    }, {kind:'ghost'})
                    : bookEntryEditor(book.name,{reusable:reusable.has(book.name)})) : h('p',{class:'ri-note'},'Referenced by this chat. SillyTavern no longer lists this book.'))))
            : h('p',{class:'ri-help'},'The extension uses no books in this chat.'),
        ignored.length ? h('details',{class:'ri-card ri-tight','data-ri-ignored-books':''},
            h('summary',{},`Books the extension ignores (${ignored.length})`),
            h('p',{class:'ri-help'},'SillyTavern still sends these to the model. Turn one off in SillyTavern’s own World Info selector to take it out of the chat.'),
            h('ul',{class:'ri-chat-books'},ignored.map(book=>h('li',{class:'ri-card ri-tight','data-book-name':book.name},
                h('strong',{},book.name),
                h('p',{class:'ri-help'},roleWord(book)),
                h('div',{class:'ri-row'},
                    button('Allow World Info recall again',()=>{showBookInChat(book.name);app.render();},{kind:'ghost'}),
                    book.exists && button('Open in World Info',async()=>{
                        if (app.root.classList.contains('ri-expanded') && !await app.setExpanded(false)) return;
                        if (!openHostBook(book.name)) toast('info',`Select “${book.name}” in the World Info editor.`);
                    },{kind:'ghost'})))))) : null,
        null);
    inventory.id = 'ri-chat-book-inventory';
    inventory.tabIndex = -1;
    return inventory;
}
