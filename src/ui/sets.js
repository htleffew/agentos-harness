// Open a list in Random instructions to review or edit its entries.
import { h, button, toggle, select, numberInput, chip, field, download } from './dom.js';
import { setOptions, setInfo, setName, patchSet, loadSet, editSet, forgetSet, exportSet, deleteSet, createSet, instructionBookName, listInstructions, estimateTokens, newInstruction, writeInstruction, frequencyText, LIMITS } from '../books.js';
import { replaceBookInChat } from '../chat-books.js';
import { settings, chatState, saveChatState } from '../store.js';
import { worldNames, toast, confirmBox, isChatOpen, ownedBook, bookIdentity } from '../st.js';
import { bookEntryEditor } from './book-entry-editor.js';
import { renderEditor, deleteInstructionButton } from './editor.js';

// The tab draws its list at the root and this editor when a list is open.
export function renderInstructions(body, app) {
    if (app.route.view === 'edit') {
        const id = app.route.name;
        showSetAccess(body, app, id, () => renderEditor(body, app), name => app.go({ view: 'set', name }));
        return;
    }
    return renderSet(body, app);
}

export function showSetAccess(body, app, id, edit, open) {
    const info = setInfo(id);
    ownedBook(info.book, 'instruction').then(identity => {
        if (identity) { edit(); return; }
        const viewer = bookEntryEditor(info.book);
        viewer.open = true;
        body.append(h('h3', {}, setName(id)), viewer,
            button('Convert to an Instruction book', async () => {
                try {
                    const copy = await exportSet(id);
                    const made = await createSet(instructionBookName(setName(id)), info.kind, { entries: copy.entries }, '');
                    // Her ruling of 4 December: the original Lore book is turned off for this chat, and stays unchanged in World Info.
                    if (isChatOpen()) await replaceBookInChat(info.book, id, made);
                    await open(made);
                } catch (error) { toast('error', error.message); }
            }));
    }).catch(error => body.append(h('p', { role: 'alert' }, error.message)));
}

async function cached(app, name) {
    if (!app.cache[name]) app.cache[name] = await loadSet(name);
    return app.cache[name];
}

function limitControl(name, onDone) {
    const o = setOptions(name);
    return field('How many instructions can be sent per reply', LIMITS[o.limit].help,
        select(Object.entries(LIMITS).map(([value, v]) => ({ value, label: v.label })), o.limit, (v) => { patchSet(name, { limit: v }); onDone(); }),
        o.limit === 'max' ? numberInput(o.max, { min: 1, max: 20, unit: 'per reply', label: 'Maximum instructions per reply' }, (n) => { patchSet(name, { max: n }); }) : null);
}

/** One line that says which lorebook a set is kept in. */
export function keptIn(id) {
    const i = setInfo(id);
    return h('div', { class: 'ri-kept' }, i.shared ? `Kept in the shared World Info book "${i.book}"` : 'Kept in a World Info book of its own');
}

export function onForChat(name) {
    const cs = chatState();
    if (!cs) return h('span', { class: 'ri-muted' }, 'Open a chat to turn this on');
    const active = cs.activeSets.includes(name);
    const status = h('span',{},active ? 'On for this chat' : 'Off for this chat');
    return h('label', { class: 'ri-switch-row' },
        status,
        toggle(active, (v) => {
            cs.activeSets = cs.activeSets.filter(n => n !== name);
            if (v) cs.activeSets.push(name);
            status.textContent=v ? 'On for this chat' : 'Off for this chat';
            saveChatState();
        }, `Turn ${setName(name)} on or off for this chat`));
}

// ---------- one set in the list of sets ----------

/** Open one instruction set in its own page; Back returns to the list. */
export const openSet = (app, name) => app.openPage('instructions', { editor: { view: 'set', name } });

/** The card of one instruction set in the list of sets. */
export function instructionSetCard(app, name) {
    const counts = h('div', { class: 'ri-grid' }, h('div', { class: 'ri-kv' }, h('span', { class: 'ri-k' }, 'Instructions'), h('span', { class: 'ri-v' }, '...')));
    cached(app, name).then((data) => {
        if (!data) return;
        const list = listInstructions(data, name);
        const withText = list.filter(i => i.versions.length);
        const avg = withText.length ? Math.round(withText.reduce((n, i) => n + estimateTokens(i), 0) / withText.length) : 0;
        counts.replaceChildren(
            h('div', { class: 'ri-kv' }, h('span', { class: 'ri-k' }, 'Instructions'), h('span', { class: 'ri-v' }, `${list.length} (${list.filter(i => i.on).length} turned on)`)),
            h('div', { class: 'ri-kv' }, h('span', { class: 'ri-k' }, 'Size when one is sent'), h('span', { class: 'ri-v' }, avg ? `about ${avg} tokens` : 'nothing to send yet')),
            h('div', { class: 'ri-kv' }, h('span', { class: 'ri-k' }, 'How often'), h('span', { class: 'ri-v' }, frequencyText(list))));
    }).catch(() => counts.replaceChildren(h('span', { class: 'ri-muted' }, 'This World Info book could not be read.')));

    return h('div', { class: 'ri-card ri-setcard' },
        h('div', { class: 'ri-card-top' },
            h('button', { type: 'button', class: 'ri-card-name', onclick: () => openSet(app, name) }, setName(name))),
        keptIn(name),
        h('div', { class: 'ri-row' },
            button('Open', () => openSet(app, name), { kind: 'ghost', title: 'See and edit the instructions in this list' }),
            button('Export', async () => {
                const data = await exportSet(name);
                if (!data || !download(`${setName(name)}.json`, JSON.stringify(data, null, 4))) toast('info', 'Export did not start here. You can also export this World Info book from the World Info screen.');
            }, { kind: 'ghost', title: 'Download this list as a World Info book file' }),
            button('Remove from this list', async () => {
                if (!await confirmBox(removeText(name))) return;
                forgetSet(name);
                const cs = chatState();
                if (cs) { cs.activeSets = cs.activeSets.filter(n => n !== name); saveChatState(); }
                app.render();
            }, { kind: 'ghost' }),
            deleteButton(app, name)),
        h('div', { class: 'ri-set-use' },
            h('h4', {}, 'When this list is used'),
            onForChat(name),
            counts,
            limitControl(name, app.render),
            h('p', { class: 'ri-help' }, 'Open the list and edit an instruction to set its chance and timing.')));
}

/** Lorebooks that "Open a lorebook" can add: every lorebook that is not already a set of its own. */
export function openable() {
    const sets = settings().sets;
    return worldNames().filter(n => !(sets[n] && !sets[n].book)).sort((a, b) => a.localeCompare(b));
}

/** The extension deletes the set's entries and leaves the physical book available in World Info. */
export function deleteButton(app, id, label = 'Delete this list', onDone = app.render) {
    const i = setInfo(id);
    if (i.kind === 'world' && !i.shared) return null;
    let busy = false;
    const control = button(label, async () => {
        if (busy) return;
        busy = true;
        try {
            if (!await confirmBox(`Delete "${i.name}" and its entries from "${i.book}"? This applies to every chat using the list; the World Info book is kept.`)) return;
            await deleteSet(id);
            const cs = chatState();
            if (cs) { cs.activeSets = cs.activeSets.filter(n => n !== id); saveChatState(); }
            app.cache = {};
            toast('success', `"${i.name}" was deleted.`);
            onDone();
        } catch (e) { toast('error', `Could not delete: ${e.message}`); }
        finally { busy = false; }
    }, { kind: 'danger', disabled: true });
    ownedBook(i.book, i.kind === 'world' ? 'memory' : 'instruction').then(identity => { control.hidden = !identity; control.disabled = !identity; }).catch(() => {});
    return control;
}

export function removeText(id) {
    const i = setInfo(id);
    return i.shared
        ? `Remove "${i.name}" from this list? Its entries stay in the shared World Info book "${i.book}", and opening that World Info book brings it back.`
        : `Remove "${i.name}" from this list? The World Info book itself is kept and can be opened again.`;
}

// ---------- one instruction set ----------

function summaryChips(ins) {
    const out = [];
    out.push(chip(ins.when === 'always' ? `${ins.chance}% chance each reply` : `${ins.chance}% chance when its ${ins.when === 'words' ? 'words appear' : 'pattern matches'}`));
    if (ins.keep) out.push(chip(`Keeps sending for ${ins.keep} more ${ins.keep === 1 ? 'reply' : 'replies'}`));
    if (ins.wait) out.push(chip(`Waits ${ins.wait} ${ins.wait === 1 ? 'reply' : 'replies'} before sending again`));
    if (ins.notBefore > 1) out.push(chip(`Starts at reply ${ins.notBefore}`));
    if (ins.group) out.push(chip(`Only-one group: ${ins.group}`, 'ri-chip-group'));
    if (ins.sendTogether) out.push(chip(`Send-together group: ${ins.sendTogether}`, 'ri-chip-group'));
    out.push(ins.versions.length ? chip(`${ins.versions.length} ${ins.versions.length === 1 ? 'version' : 'versions'}`) : chip('No versions yet: nothing to send', 'ri-chip-warn'));
    return out;
}

function renderSet(body, app) {
    const name = app.route.name;
    body.appendChild(h('div', { class: 'ri-row' }, button('‹ Back to instruction lists', () => app.go({ view: 'sets' }), { kind: 'ghost' })));
    if (app.route.notice) body.appendChild(h('p',{class:'ri-note',role:'status'},app.route.notice));
    body.appendChild(h('div', { class: 'ri-card ri-setcard' },
        h('div', { class: 'ri-card-top' }, h('div', { class: 'ri-h2' }, setName(name)), onForChat(name)),
        keptIn(name),
        limitControl(name, app.render)));

    const listBox = h('div', { class: 'ri-list' }, h('div', { class: 'ri-muted' }, 'Loading...'));
    const add = button('Add instruction', async () => {
        const data = await cached(app, name);
        if (!data) return;
        app.go({ view: 'edit', name, draft: newInstruction(data, name) });
    }, { kind: 'primary', disabled: true });
    body.appendChild(h('div', { class: 'ri-row' }, add));
    const howOften = h('div', { class: 'ri-note' }, '');
    body.appendChild(howOften);
    body.appendChild(listBox);

    cached(app, name).then((data) => {
        if (!data) { listBox.replaceChildren(h('div', { class: 'ri-empty' }, 'This World Info book could not be read. It may have been renamed or deleted.')); return; }
        if (bookIdentity(setInfo(name).book, data)?.purpose !== 'instruction') {
            add.remove();
            showSetAccess(listBox, app, name, () => app.render(), next => app.go({ view: 'set', name: next }));
            return;
        }
        add.disabled = false;
        const list = listInstructions(data, name);
        howOften.textContent = `How often: ${frequencyText(list)}`;
        if (!list.length) { listBox.replaceChildren(h('div', { class: 'ri-empty' }, 'No instructions in this list yet. Press "Add instruction" to make the first one.')); return; }
        const change = async edit => {
            try {
                app.cache[name] = await editSet(name, edit);
                app.render();
            } catch (e) { toast('error', `Could not update: ${e.message}`); }
        };
        const move = (uid, by) => change(fresh => {
            const rows = listInstructions(fresh, name);
            const index = rows.findIndex(row => row.uid === uid);
            const other = index + by;
            if (index < 0 || other < 0 || other >= rows.length) return;
            [rows[index], rows[other]] = [rows[other], rows[index]];
            rows.forEach((ins, i) => { fresh.entries[ins.uid].order = 100 + i; fresh.entries[ins.uid].displayIndex = i; });
        });
        listBox.replaceChildren(...list.map((ins, index) => h('div', { class: `ri-card ri-inscard ${ins.on ? '' : 'ri-off'}` },
            h('div', { class: 'ri-card-top' },
                h('button', { type: 'button', class: 'ri-card-name', onclick: () => app.go({ view: 'edit', name, draft: structuredClone(ins) }) }, ins.name),
                h('label', { class: 'ri-switch-row' }, h('span', {}, ins.on ? 'On' : 'Off'),
                    toggle(ins.on, v => change(fresh => { if (fresh.entries[ins.uid]) fresh.entries[ins.uid].disable = !v; }), `Turn ${ins.name} on or off`))),
            h('div', { class: 'ri-chips' }, summaryChips(ins)),
            h('div', { class: 'ri-row' },
                button('Edit', () => app.go({ view: 'edit', name, draft: structuredClone(ins) }), { kind: 'primary' }),
                button('Move up', () => move(ins.uid, -1), { kind: 'ghost', disabled: index === 0 }),
                button('Move down', () => move(ins.uid, 1), { kind: 'ghost', disabled: index === list.length - 1 }),
                button('Copy', () => change(fresh => {
                    const source = listInstructions(fresh, name).find(row => row.uid === ins.uid);
                    if (!source) throw new Error('This instruction has been deleted.');
                    const copy = { ...source, uid: newInstruction(fresh, name).uid, name: `${source.name} (copy)`, isNew: true };
                    writeInstruction(fresh, copy, name);
                }), { kind: 'ghost', title: 'Make a second instruction with the same settings and versions' }),
                deleteInstructionButton(app, name, ins, app.render)))));
    }).catch((e) => listBox.replaceChildren(h('div', { class: 'ri-empty' }, `This World Info book could not be read: ${e.message}`)));

    if (!isChatOpen()) body.appendChild(h('div', { class: 'ri-help' }, 'Names and pronouns in versions are shown for the chat that is open. Open a chat to see them filled in.'));
}
