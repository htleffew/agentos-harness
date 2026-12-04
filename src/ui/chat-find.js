import { applyChatReplacement, findChatMatches, planChatReplacement, textMatches } from '../chat-find.js';
import { ctx, eventTypes, isGenerating, LOG, on } from '../st.js';
import { h } from './dom.js';
import { endSelection } from './message-select.js';

const highlightName = 'ri-chat-find';
const earlierMessage = 'This match is in an earlier message. Tap Show more messages to see it.';
let session;
let wired = false;
let saving;

const messageNode = index => document.querySelector(`#chat .mes[mesid="${index}"]`);
const sameChat = s => s.chat === ctx().chat && s.chatId === ctx().getCurrentChatId?.();
const open = s => session === s && sameChat(s);

function clearMark(s) {
    s.observer?.disconnect();
    globalThis.CSS?.highlights?.delete(highlightName);
}

function markText(s, area, match) {
    const registry = globalThis.CSS?.highlights;
    if (!registry || !globalThis.Highlight || !area) return null;
    const nodes = [];
    let text = '';
    const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node.parentElement?.closest('script, style, button, [hidden], [aria-hidden="true"], sent_instructions')) continue;
        nodes.push({ node, start: text.length });
        text += node.data;
    }
    const visible = textMatches(text, s.query, s.matchCase);
    const inMessage = s.matches.filter(item => item.index === match.index);
    // Formatting can remove source text or add display text. Mark a range when the occurrences still line up.
    if (visible.length !== inMessage.length) return null;
    const found = visible[inMessage.indexOf(match)];
    const start = nodes.findLast(item => item.start <= found.start);
    const end = nodes.findLast(item => item.start < found.end);
    const range = document.createRange();
    range.setStart(start.node, found.start - start.start);
    range.setEnd(end.node, found.end - end.start);
    registry.set(highlightName, new Highlight(range));
    return range;
}

function showMatch(s, node, match, scroll) {
    clearMark(s);
    const area = node.querySelector('.mes_text');
    const mark = () => markText(s, node.querySelector('.mes_text'), match);
    const range = mark();
    if (scroll) {
        const chat = document.querySelector('#chat');
        const bounds = chat.getBoundingClientRect();
        const viewport = globalThis.visualViewport;
        const top = Math.max(bounds.top, viewport?.offsetTop ?? 0);
        const bottom = Math.min(bounds.bottom, s.bar.getBoundingClientRect().top);
        const target = range?.getBoundingClientRect() || node.getBoundingClientRect();
        chat.scrollTop += target.top + Math.min(target.height, Math.max(0, bottom - top)) / 2 - (top + bottom) / 2;
    }
    if (area && globalThis.MutationObserver && globalThis.CSS?.highlights && globalThis.Highlight) {
        s.observer ??= new MutationObserver(() => {
            if (!open(s) || s.matches[s.selected] !== match) return;
            CSS.highlights.delete(highlightName);
            mark();
        });
        s.observer.observe(node, { childList: true, subtree: true, characterData: true });
    }
}

async function hostLoader() {
    const host = ctx();
    if (typeof host.showMoreMessages === 'function') return host.showMoreMessages.bind(host);
    try { return (await import('/script.js')).showMoreMessages; }
    catch { return undefined; }
}

async function loadEarlier(s, index) {
    const load = await hostLoader();
    if (!load) return;
    let first = Infinity;
    while (open(s) && !messageNode(index)) {
        const node = document.querySelector('#chat .mes[mesid]');
        const next = node ? Number(node.getAttribute('mesid')) : s.chat.length;
        if (next <= index || next >= first) return;
        first = next;
        await load(first - index);
    }
}

async function navigate(s, scroll = true) {
    clearMark(s);
    const match = s.matches[s.selected];
    if (!match) return;
    let node = messageNode(match.index);
    if (!node && scroll) {
        try {
            if (s.loading) await s.loading;
            if (!open(s) || s.matches[s.selected] !== match) return;
            if (!messageNode(match.index)) {
                const loading = loadEarlier(s, match.index);
                s.loading = loading;
                try { await loading; }
                finally { if (s.loading === loading) s.loading = null; }
            }
        } catch (error) { console.warn(LOG, 'loading earlier messages', error); }
        if (!open(s) || s.matches[s.selected] !== match) return;
        node = messageNode(match.index);
    }
    if (node) {
        if (s.note.textContent === earlierMessage) s.note.textContent = '';
        placeBar(s);
        showMatch(s, node, match, scroll);
    } else if (scroll) {
        s.note.textContent = earlierMessage;
    }
}

function updateControls(s) {
    const total = s.matches.length;
    const count = total ? `${s.selected + 1} of ${total}` : s.query ? 'No matches' : '';
    if (s.count.textContent !== count) s.count.textContent = count;
    s.previous.disabled = s.next.disabled = !total;
    s.replace.disabled = s.replaceAll.disabled = s.busy || !total;
    s.undo.hidden = !s.lastEdit;
    s.undo.disabled = s.busy;
}

function search(s, { scroll = true, after } = {}) {
    clearTimeout(s.timer);
    s.timer = null;
    if (!open(s)) return;
    const previous = s.matches[s.selected];
    const query = s.input.value;
    const matchCase = s.caseButton.getAttribute('aria-pressed') === 'true';
    const changed = query !== s.query || matchCase !== s.matchCase;
    s.query = query;
    s.matchCase = matchCase;
    s.matches = findChatMatches(s.chat, query, matchCase);
    const from = after || (changed ? undefined : previous);
    const index = from ? s.matches.findIndex(hit => hit.index > from.index || hit.index === from.index && hit.start >= from.start)
        : s.matches.findIndex(hit => hit.index >= s.from);
    s.selected = Math.max(0, index);
    updateControls(s);
    return navigate(s, scroll);
}

function step(s, direction) {
    s.note.textContent = '';
    if (s.timer) return search(s);
    const total = s.matches.length;
    if (!total) return;
    s.selected = (s.selected + direction + total) % total;
    updateControls(s);
    return navigate(s);
}

const quantity = (count, one, many) => `${count} ${count === 1 ? one : many}`;

function renderEdit(host, { index, message }) {
    // The renderer can normalize media. Give it a copy of the metadata so the saved record stays intact.
    host.updateMessageBlock(index, { ...message, extra: structuredClone(message.extra) });
}

async function commit(s, edits, undo = false) {
    const host = ctx();
    if (!open(s) || s.busy) return;
    if (saving) {
        s.note.textContent = 'Wait for the chat to finish saving.';
        return;
    }
    if (isGenerating()) {
        s.note.textContent = 'Wait for the reply to finish.';
        return;
    }
    if (document.querySelector('#chat .edit_textarea')) {
        s.note.textContent = 'Close the message editor first.';
        return;
    }
    const event = eventTypes().MESSAGE_UPDATED;
    if (!host.updateMessageBlock || !host.saveChat || !event || !host.eventSource?.emit) {
        s.note.textContent = 'This app cannot save replacements in the chat.';
        return;
    }
    if (!applyChatReplacement(s.chat, edits, undo)) {
        s.note.textContent = undo ? 'You can undo while the edited versions are selected and their text has stayed the same since the replacement.'
            : 'The chat changed. Search again before replacing text.';
        return;
    }
    s.busy = true;
    saving = s;
    updateControls(s);
    clearMark(s);
    let saved = false;
    try {
        for (const edit of edits) renderEdit(host, edit);
        await host.saveChat();
        saved = true;
        s.lastEdit = undo ? null : edits;
        // The host's update event refreshes the reply. Its manual edit event can start model work.
        for (const { index } of edits) {
            if (!sameChat(s)) break;
            await host.eventSource.emit(event, index);
        }
        s.note.textContent = undo ? 'Restored the previous text.' : `Replaced ${quantity(edits.reduce((sum, edit) => sum + edit.count, 0), 'match', 'matches')}.`;
    } catch (error) {
        console.warn(LOG, 'saving chat replacement', error);
        if (!saved) {
            if (applyChatReplacement(s.chat, edits, !undo) && sameChat(s)) {
                for (const edit of edits) {
                    try { renderEdit(host, edit); }
                    catch (renderError) { console.warn(LOG, 'restoring message on screen', renderError); }
                }
            }
            s.note.textContent = "Couldn't save your changes. Try again.";
        } else {
            s.note.textContent = 'Your changes are saved. Reopen the chat if you still see the old text.';
        }
    } finally {
        saving = null;
        s.busy = false;
        if (open(s)) {
            const previous = s.matches[s.selected];
            await search(s, { after: saved && !undo && edits.length === 1 && previous && edits[0].count === 1
                ? { index: previous.index, start: previous.start + s.replacement.value.length } : undefined });
        }
    }
}

async function replaceMatches(s, all) {
    if (!open(s) || s.busy) return;
    if (s.timer) await search(s, { scroll: false });
    if (!open(s) || s.busy) return;
    const current = s.matches[s.selected];
    if (!current) return;
    const matches = findChatMatches(s.chat, s.query, s.matchCase);
    const targets = all ? matches : matches.filter(hit => hit.index === current.index && hit.start === current.start && hit.end === current.end);
    const edits = planChatReplacement(s.chat, targets, s.replacement.value);
    if (!edits.length) {
        s.note.textContent = targets.length ? 'The replacement is already there.' : 'The chat changed. Choose a match again.';
        if (!targets.length) await search(s);
        return;
    }
    if (all) {
        const count = edits.reduce((sum, edit) => sum + edit.count, 0);
        const story = ctx().chatMetadata?.ri_memory?.imported
            ? ' Roleplay Instructions may leave out saved story details tied to the old text. It may use a model later to rebuild chapter summaries that cover the edited messages.'
            : ' Check saved story details if they mention the old text.';
        if (!globalThis.confirm(`Replace ${quantity(count, 'match', 'matches')} in ${quantity(edits.length, 'message', 'messages')}? You will change the saved text of those messages.${story}`)) return;
    }
    await commit(s, edits);
}

function placeBar(s) {
    if (s.bar.nextElementSibling !== s.anchor) s.anchor.before(s.bar);
    const viewport = globalThis.visualViewport;
    if (!viewport) return;
    s.bar.classList.remove('ri-find-keyboard');
    const bottom = viewport.offsetTop + viewport.height;
    const bounds = s.bar.getBoundingClientRect();
    if (bounds.bottom <= bottom) return;
    const left = Math.max(bounds.left, viewport.offsetLeft);
    const right = Math.min(bounds.right, viewport.offsetLeft + viewport.width);
    s.bar.style.setProperty('--ri-find-left', `${left}px`);
    s.bar.style.setProperty('--ri-find-width', `${Math.max(0, right - left)}px`);
    s.bar.style.setProperty('--ri-find-bottom', `${Math.max(0, document.documentElement.clientHeight - bottom)}px`);
    s.bar.style.setProperty('--ri-find-room', `${Math.floor(viewport.height * 0.6)}px`);
    s.bar.classList.add('ri-find-keyboard');
}

function buildBar(s) {
    const button = (label, onclick, attrs) => h('button', { type: 'button', onclick, ...attrs }, label);
    const row = (...items) => h('div', { class: 'ri-find-row' }, items);
    const schedule = () => {
        s.note.textContent = '';
        clearTimeout(s.timer);
        s.timer = setTimeout(() => search(s), 150);
    };
    s.input = h('input', { type: 'text', 'aria-label': 'Find in chat', placeholder: 'Find in chat',
        autocomplete: 'off', autocapitalize: 'off', enterkeyhint: 'next',
        oninput: event => { if (!event.isComposing) schedule(); }, oncompositionend: schedule,
        onkeydown: event => {
            if (event.key !== 'Enter' || event.isComposing) return;
            event.preventDefault();
            event.stopPropagation();
            step(s, 1);
        } });
    s.count = h('span', { role: 'status', 'aria-live': 'polite', class: 'ri-find-count' });
    s.note = h('p', { role: 'status', class: 'ri-find-note' });
    s.previous = button('Previous', () => step(s, -1));
    s.next = button('Next', () => step(s, 1));
    s.caseButton = button('Match case', () => {
        const pressed = s.caseButton.getAttribute('aria-pressed') === 'true';
        s.caseButton.setAttribute('aria-pressed', String(!pressed));
        s.note.textContent = '';
        search(s);
    }, { 'aria-pressed': 'false' });
    s.replacement = h('input', { type: 'text', 'aria-label': 'Replace with', placeholder: 'Replace with',
        onkeydown: event => {
            if (event.key !== 'Enter' || event.isComposing) return;
            event.preventDefault();
            event.stopPropagation();
            replaceMatches(s, false);
        } });
    s.replace = button('Replace', () => replaceMatches(s, false));
    s.replaceAll = button('Replace all', () => replaceMatches(s, true));
    s.undo = button('Undo', () => { if (s.lastEdit) return commit(s, s.lastEdit, true); });
    const replacement = h('div', { id: 'ri-find-replacement', hidden: true },
        row(s.replacement, s.replace, s.replaceAll),
        h('p', { class: 'ri-find-help' }, 'If a message has other versions, you change the one you have selected.'));
    const disclosure = button('Replace', () => {
        replacement.hidden = !replacement.hidden;
        disclosure.setAttribute('aria-expanded', String(!replacement.hidden));
        disclosure.textContent = replacement.hidden ? 'Replace' : 'Hide replacement';
        placeBar(s);
    }, { 'aria-controls': replacement.id, 'aria-expanded': 'false' });
    return h('section', { id: 'ri_find_bar', 'aria-label': 'Find in chat' },
        row(s.input, s.count, s.previous, s.next), row(s.caseButton, disclosure, s.undo, button('Done', endChatFind)),
        replacement, s.note);
}

function onKey(event) {
    if (event.key !== 'Escape' || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    endChatFind();
}

function wire() {
    if (wired) return;
    wired = true;
    for (const name of ['CHAT_CHANGED', 'MESSAGE_DELETED']) on(name, endChatFind);
    for (const name of ['MESSAGE_UPDATED', 'MESSAGE_SWIPED', 'CHARACTER_MESSAGE_RENDERED', 'USER_MESSAGE_RENDERED']) {
        on(name, () => {
            const s = session;
            if (s && !s.busy && !s.timer) search(s, { scroll: false });
        });
    }
    on('MORE_MESSAGES_LOADED', () => {
        const s = session;
        if (s && !s.loading && !s.busy) navigate(s, s.note.textContent === earlierMessage && !!messageNode(s.matches[s.selected]?.index));
    });
}

export function startChatFind(from = 0, trigger = document.activeElement) {
    if (session && !open(session)) endChatFind();
    if (session) {
        session.input.focus({ preventScroll: true });
        return;
    }
    const anchor = document.getElementById('ri_composer_bar') || document.querySelector('#send_form') || document.querySelector('#form_sheld');
    const host = ctx();
    if (!anchor || !Array.isArray(host.chat)) return;
    endSelection();
    wire();
    if (!document.getElementById('ri-find-css')) document.head.append(h('link', {
        id: 'ri-find-css', rel: 'stylesheet', href: new URL('./chat-find.css', import.meta.url).href,
    }));
    const s = { anchor, chat: host.chat, chatId: host.getCurrentChatId?.(), from, trigger, matches: [], selected: 0, query: '' };
    s.bar = buildBar(s);
    session = s;
    s.place = () => placeBar(s);
    placeBar(s);
    updateControls(s);
    document.addEventListener('keydown', onKey, true);
    globalThis.visualViewport?.addEventListener('resize', s.place);
    globalThis.visualViewport?.addEventListener('scroll', s.place);
    s.input.focus({ preventScroll: true });
}

export function endChatFind() {
    const s = session;
    if (!s) return;
    session = null;
    clearTimeout(s.timer);
    clearMark(s);
    document.removeEventListener('keydown', onKey, true);
    globalThis.visualViewport?.removeEventListener('resize', s.place);
    globalThis.visualViewport?.removeEventListener('scroll', s.place);
    const restoreFocus = s.bar.contains(document.activeElement);
    s.bar.remove();
    if (restoreFocus) s.trigger?.focus({ preventScroll: true });
}
