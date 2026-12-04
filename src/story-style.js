// The chat choice and Setup default control the tray. The model can suggest a style when asked.
import { chatState, saveChatState, saveSettings, settings } from './store.js';
import { ctx, isChatOpen, loadBook, LOG } from './st.js';

const DEFAULT_STORY_STYLE = 'modern';

/** The four starting styles, in the order the pickers list them. Colors live in src/ui/theme/story-styles/*.css. */
export const STORY_STYLES = Object.freeze([
    { id: 'parchment', label: 'Parchment', face: 'a serif page in umber and cream' },
    { id: 'noir', label: 'Noir', face: 'a typewriter on smoke black' },
    { id: 'scifi', label: 'Sci-fi readout', face: 'a console in cyan and green' },
    { id: 'modern', label: 'Modern minimal', face: 'plain sans on graphite' },
]);
export const STYLE_FILES = Object.freeze({ parchment: 'parchment', noir: 'noir', scifi: 'sci-fi', modern: 'modern-minimal' });

export const styleLabel = id => STORY_STYLES.find(style => style.id === id)?.label || '';
const validStyle = id => STORY_STYLES.some(style => style.id === id);

// ---------- choice ----------

export function defaultStoryStyle(st = settings()) {
    return validStyle(st.storyStyle?.default) ? st.storyStyle.default : DEFAULT_STORY_STYLE;
}

export function setDefaultStoryStyle(id) {
    const st = settings();
    st.storyStyle = { ...(st.storyStyle && typeof st.storyStyle === 'object' ? st.storyStyle : {}), default: validStyle(id) ? id : DEFAULT_STORY_STYLE };
    saveSettings();
    changed();
}

/** This chat's own choice, or '' when it has made none. */
export function chatStoryStyle(cs = chatState()) {
    return cs && validStyle(cs.storyStyle) ? cs.storyStyle : '';
}

export function setChatStoryStyle(id) {
    const cs = chatState();
    if (!cs) return false;
    if (validStyle(id)) cs.storyStyle = id; else delete cs.storyStyle;
    saveChatState();
    changed();
    return true;
}

export function effectiveStoryStyle(cs = chatState(), st = settings()) {
    return chatStoryStyle(cs) || defaultStoryStyle(st);
}

const listeners = new Set();
export function onStoryStyleChange(fn) { if (typeof fn === 'function') listeners.add(fn); return () => listeners.delete(fn); }
function changed() { for (const fn of listeners) { try { fn(); } catch (error) { console.warn(LOG, 'story style', error); } } }

/** Setting text from the character card. */
function cardText(host = ctx()) {
    const card = host.characters?.[host.characterId];
    const data = card?.data || {};
    return [card?.name, card?.description, card?.personality, card?.scenario, card?.first_mes, data.description, data.personality,
        data.scenario, data.system_prompt, ...(Array.isArray(data.tags) ? data.tags : []), ...(Array.isArray(card?.tags) ? card.tags : [])]
        .filter(value => typeof value === 'string' && value).join('\n');
}

/** Books the extension writes from the story itself say what happened, not the setting, so they are left out. */
const STORY_BOOK_ROLE = /^(Story World|Chapter summaries|Chat facts|Earlier or source|Stores earlier|Appears in reply|Used on an earlier|Previously assigned)/;

/** Text of the chat's active World Info books (names, keys, comments and content). Reads books; asks no model. */
async function bookText() {
    const { chatBooks } = await import('./chat-books.js');
    const out = [];
    let books = [];
    try { books = chatBooks().filter(item => item.exists && item.active && !item.excluded && !item.roles.every(role => STORY_BOOK_ROLE.test(role))).slice(0, 12); } catch (error) { console.warn(LOG, 'story style could not list books', error); }
    for (const book of books) {
        out.push(book.name);
        try {
            const data = await loadBook(book.name);
            for (const entry of Object.values(data?.entries || {}).slice(0, 400)) {
                if (entry?.disable) continue;
                out.push(String(entry?.comment || ''), [].concat(entry?.key || []).join(' '), String(entry?.content || ''));
            }
        } catch (error) { console.warn(LOG, 'story style could not read a book', book.name, error); }
    }
    return out.join('\n');
}

// ---------- the suggestion she asks a model for (B61) ----------

export const MODEL_CARD_CAP = 2500;
export const MODEL_BOOK_CAP = 3500;
const MODEL_JOB = 'styleSuggest';

const STYLE_SYSTEM = [
    'You choose how the story cards of a roleplay look. Read the setting text and pick the one style that fits it best.',
    'The styles, each as id: face.',
    ...STORY_STYLES.map(style => `${style.id}: ${style.face}`),
    `Answer with exactly one id from this list and nothing else: ${STORY_STYLES.map(style => style.id).join(', ')}.`,
].join('\n');

/** The request for the tapped suggestion: the card text and the World Info book text, each capped. */
export function buildStyleRequest({ card = '', books = '' } = {}) {
    const clip = (text, cap) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, cap);
    return { system: STYLE_SYSTEM, user: `Character card:\n${clip(card, MODEL_CARD_CAP) || '(none)'}\n\nWorld Info books:\n${clip(books, MODEL_BOOK_CAP) || '(none)'}\n\nThe style id:` };
}

/** The id a reply names, or '' when the reply is anything but one of the four ids (quotes, backticks and an end mark allowed). */
export function readStyleAnswer(text) {
    const word = String(text ?? '').trim().replace(/^[\s"'`*]+|[\s"'`*.!]+$/g, '').toLowerCase();
    return STORY_STYLES.find(style => style.id === word)?.id || '';
}

let asked = { key: '', state: 'idle', style: '', note: '' };
const chatKey = () => ctx().getCurrentChatId?.() || '';

/** What the picker shows for the model suggestion in this chat: state is idle, asking, done, unusable, ceiling or failed. */
export function modelSuggestion() {
    return asked.key === chatKey() ? { ...asked } : { key: chatKey(), state: 'idle', style: '', note: '' };
}

export function clearModelSuggestion() {
    asked = { key: '', state: 'idle', style: '', note: '' };
    changed();
}

/**
 * She tapped Suggest with a model. One request goes through the route chain (routing.runChain, free and local routes
 * first; a paid step counts toward the monthly ceiling). The answer is kept as a suggestion; nothing is applied.
 * run and chain: test hooks for runChain and the chain it runs on.
 */
export async function askModelStyle({ run, chain } = {}) {
    if (!isChatOpen() || asked.state === 'asking' && asked.key === chatKey()) return modelSuggestion();
    const key = chatKey();
    asked = { key, state: 'asking', style: '', note: 'Asking a model...' };
    changed();
    let outcome;
    try {
        const request = buildStyleRequest({ card: cardText(), books: await bookText() });
        const routing = await import('./routing.js');
        const send = run || ((steps, options) => routing.runChain(steps, options));
        const result = await send(chain || routing.chainFor('capture'), { job: MODEL_JOB, label: 'Reply panel theme suggestion',
            ...request, tokens: 20, background: false });
        const style = result.ok ? readStyleAnswer(result.text) : '';
        if (style) outcome = { state: 'done', style, note: '' };
        else if (result.ok) outcome = { state: 'unusable', style: '', note: 'The model gave no usable answer. The style stays as it is.' };
        else if (result.waiting) outcome = { state: 'ceiling', style: '', note: result.reason };
        else outcome = { state: 'failed', style: '', note: `${result.reason || 'No route answered.'} The style stays as it is.` };
    } catch (error) {
        console.warn(LOG, 'story style model suggestion', error);
        outcome = { state: 'failed', style: '', note: 'The request could not be sent. The style stays as it is.' };
    }
    if (chatKey() === key) asked = { key, ...outcome };
    changed();
    return modelSuggestion();
}
