// The open and refresh controls share saved tracker data with the token use page.
import { h, button, section, howItWorks } from './dom.js';
import { registerPage } from './page-registry.js';
import { ctx, toast, isChatOpen } from '../st.js';
import { MEMORY } from '../memory/fold.js';

const STORY_PAGE = 'tracker-book';
const CONTEXT_PAGE = 'tracker-book-size';

const infoOf = () => { try { return ctx().chatMetadata?.[MEMORY]?.trackerBook || null; } catch { return null; } };
const tokens = n => `${Number(n || 0).toLocaleString('en-US')} ${Number(n) === 1 ? 'token' : 'tokens'}`;

/** The entries as a list: what each card or character holds and how large it is. */
function entryList(info) {
    const rows = (info.entries || []).map(entry => h('li', { class: 'ri-tracker-row', style: { display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '4px 0', borderBottom: '1px solid var(--ri-line, rgba(127,127,127,.25))' } },
        h('span', { class: 'ri-tracker-name' }, entry.comment), h('span', { class: 'ri-tracker-size', style: { whiteSpace: 'nowrap', opacity: '.75' } }, tokens(entry.tokens))));
    return rows.length ? h('ul', { class: 'ri-tracker-list', style: { listStyle: 'none', margin: '8px 0', padding: '0' } }, rows) : null;
}

const droppedNote = info => (info.dropped?.length
    ? h('p', { class: 'ri-note ri-note-warn' }, `Left out to stay inside the size limit: ${[...new Set(info.dropped.map(item => item.card))].join(', ')}. The recall block keeps sending those values.`)
    : null);

/** Story, World Info, Tracker book. */
export function renderTrackerBookPage(body, app) {
    const info = infoOf();
    const root = h('div', { class: 'ri-tracker', id: 'ri-tracker-book' });
    root.append(h('p', { class: 'ri-help' }, ['SillyTavern includes the saved tracker entries in reply requests. Change a value in Story now, Correct story facts.', howItWorks('Recall leaves these values to the book. The extension refreshes it after capture, swipe, edit, or delete. Presets can also read these values through variables such as {{getvar::ri_scene_place}}, {{getvar::ri_rel_<pair>_level}}, {{getvar::ri_character_<name>_doing}}, {{getvar::ri_emo_<name>_<field>}}, and {{getvar::ri_plan}}. A card that is off sets none.')]));
    if (!isChatOpen()) root.append(h('p', { class: 'ri-help' }, 'Open a chat to see its tracker values.'));
    else if (!info) root.append(h('p', { class: 'ri-help', id: 'ri-tracker-none' }, 'This chat has no Tracker World Info book yet. It is written once a reply has tracker values.'));
    else if (info.refused) root.append(h('p', { class: 'ri-note ri-note-warn' }, `${info.name} was not written. ${info.refused}`));
    else {
        root.append(
            h('p', { class: 'ri-tracker-head' }, h('strong', {}, info.name)),
            h('p', { class: 'ri-help', id: 'ri-tracker-state' }, `Reflects reply ${info.reply}.`),
                h('div', { class: 'ri-row' },
                button('Open in World Info', async () => {
                    const { openHostBook } = await import('../chat-books.js');
                    if (!openHostBook(info.name)) toast('info', 'Open the World Info screen and pick this book from its list.');
                }, { kind: 'ghost' }),
                button('Refresh from saved replies', async () => {
                    try {
                        const { trackerBook } = await import('../tracker-book.js');
                        const out = await trackerBook().write();
                        toast(out?.refused ? 'error' : 'success', out?.refused ? out.reason : 'The Tracker World Info book now matches the saved replies.');
                        app?.render?.();
                    } catch (error) { toast('error', error.message); }
                }, { kind: 'ghost' })),
            h('p', { class: 'ri-help' }, 'Export it from the World Info screen with SillyTavern’s Export.'));
    }
    body.append(section('Book in World Info', root));
}

/** Review, Context, Tracker book size. */
export function renderTrackerSizePage(body) {
    const info = infoOf();
    const text = !isChatOpen() ? 'Open a chat to see its tracker values.'
        : !info ? 'This chat has no Tracker World Info book yet.'
        : info.refused ? `${info.name} was not written. ${info.refused}`
        : `The tracker uses ${tokens(info.tokens)} of ${tokens(info.cap)}. SillyTavern sends the book at depth 1, after the recall block.`;
    body.append(section('Tokens by entry', h('p', { class: 'ri-help', id: 'ri-tracker-size' }, text), info && !info.refused && entryList(info), info && droppedNote(info)));
}

let mounted = false;
export function mountTrackerBook() {
    if (mounted || !globalThis.SillyTavern?.getContext) return;
    mounted = true;
    registerPage({ id: STORY_PAGE, group: 'story', label: 'Tracker World Info book', legacyLabel: 'Tracker book',
        help: 'Open the book that gives the model current tracker values, or refresh it from saved replies.',
        aliases: 'tracker values world info book constant scene characters emotions relationships export', render: renderTrackerBookPage });
    registerPage({ id: CONTEXT_PAGE, group: 'review', label: 'Tracker token use',
        help: 'See how much room the current tracker values take in each request and which entries use it.', aliases: 'tracker book size tokens request', render: renderTrackerSizePage });
}
try { mountTrackerBook(); } catch (error) { console.warn('Roleplay Instructions could not add the Tracker book section.', error); }
