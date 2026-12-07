// The reply tray (DESIGN.md 6.1, 6.4 to 6.6): one container per reply with Strip, Compact and Expanded views,
// the loading Strip while a reply is written and captured, and the tray's settings in Setup, Look.
// Card content comes from the caller (sent.js today, B11's catalog later); this file draws the container.
import { chatState, saveChatState, saveSettings, settings } from '../store.js';
import { isChatOpen } from '../st.js';
import { speakerColorFor } from '../v10.js';
import { h } from './dom.js';
import { registerPage } from './page-registry.js';
import { renderCardSettings } from './tray-settings.js';
import { effectiveStoryStyle, onStoryStyleChange } from '../story-style.js';
import { loadThemeSheets, mountThemes } from './themes.js';
import { fallbackNote, headerMode, headerSetting, headerState, HEADER_MODES, setHeaderSetting, tryHeaderInReplyAgain } from '../scene-header.js';

export const TRAY_VIEWS = Object.freeze({ strip: 'Strip', compact: 'Compact', expanded: 'Expanded' });
export const TRAY_PLACES = Object.freeze({ latest: 'Latest reply only', every: 'Every reply', none: 'None' });
export const CARD_TEXT = Object.freeze({ compact: 'Compact', comfortable: 'Comfortable' });
export const CARD_TEXT_RANGE = Object.freeze([100, 130]);
export const TRAY_DEFAULTS = Object.freeze({ latest: 'compact', earlier: 'strip', where: 'every', sceneHeader: 'reply', cardText: 'compact', cardTextScale: 100 });
const VIEW_ICONS = { strip: 'fa-minus', compact: 'fa-list', expanded: 'fa-square' };

// ---------- settings ----------

const pick = (value, choices, fallback) => Object.hasOwn(choices, value) ? value : fallback;

/** A clean copy of the saved tray settings; unknown values fall back to the defaults. */
export function normalizeTray(saved) {
    const tray = saved && typeof saved === 'object' ? saved : {};
    const scale = Math.round(Number(tray.cardTextScale) / 5) * 5;
    return {
        latest: pick(tray.latest, TRAY_VIEWS, TRAY_DEFAULTS.latest),
        earlier: pick(tray.earlier, TRAY_VIEWS, TRAY_DEFAULTS.earlier),
        where: pick(tray.where, TRAY_PLACES, TRAY_DEFAULTS.where),
        sceneHeader: pick(tray.sceneHeader, HEADER_MODES, TRAY_DEFAULTS.sceneHeader),
        cardText: pick(tray.cardText, CARD_TEXT, TRAY_DEFAULTS.cardText),
        cardTextScale: Number.isFinite(scale) ? Math.min(CARD_TEXT_RANGE[1], Math.max(CARD_TEXT_RANGE[0], scale)) : TRAY_DEFAULTS.cardTextScale,
    };
}

export function traySettings(st = settings()) {
    st.tray = normalizeTray(st.tray);
    return st.tray;
}

function saveTray(change) {
    const st = settings();
    st.tray = normalizeTray({ ...traySettings(st), ...change });
    saveSettings();
    redraw();
}

/** This chat's own choices (view for the latest and earlier replies, where the tray shows). */
export function chatTray(cs = chatState()) {
    if (!cs) return {};
    const saved = cs.replyTray && typeof cs.replyTray === 'object' ? cs.replyTray : {};
    const out = {};
    for (const key of ['latest', 'earlier']) if (Object.hasOwn(TRAY_VIEWS, saved[key])) out[key] = saved[key];
    if (Object.hasOwn(TRAY_PLACES, saved.where)) out.where = saved.where;
    return out;
}

function saveChatTray(change) {
    const cs = chatState();
    if (!cs) return;
    const next = { ...chatTray(cs), ...change };
    for (const key of Object.keys(next)) if (next[key] === undefined) delete next[key];
    cs.replyTray = next;
    saveChatState();
    redraw();
}

/** The view a reply opens in: the chat's choice, else the default (latest Compact, earlier Strip). */
export function trayView(latest, local = chatTray(), global = traySettings()) {
    const key = latest ? 'latest' : 'earlier';
    return local[key] || global[key];
}

/** Whether reply `latest` gets a tray under the chat's choice of where the tray shows. */
export function trayShows(latest, local = chatTray(), global = traySettings()) {
    const where = local.where || global.where;
    return where === 'every' || (where === 'latest' && latest);
}

// ---------- names ----------

const fold = value => String(value ?? '').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The names in a scene's "present" value, a list or a comma-separated string. */
export function presentNames(present) {
    const list = Array.isArray(present) ? present : String(present ?? '').split(/\s*[,;]\s*|\s+and\s+/i);
    return list.map(name => String(name).trim()).filter(Boolean);
}

/** Two names match when equal or when one is the other's leading words ("Hale" and "Hale of Verath"). */
export function namesMatch(a, b) {
    const x = fold(a), y = fold(b);
    return !!x && !!y && (x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `));
}

/** Whether a character is in the scene by full name or any saved short name. An empty list counts everyone. */
export function inScene(present, name, aliases = []) {
    const list = presentNames(present);
    if (!list.length) return true;
    const known = [name, ...(Array.isArray(aliases) ? aliases : [])].filter(Boolean);
    return list.some(item => known.some(candidate => namesMatch(item, candidate)));
}

// ---------- which cards show ----------

/**
 * Cards whose feature is set to Theirs, or switched off, are left out entirely (6.6).
 * A card names its feature as `module`; cards the extension alone draws (Sent, Notes, World Info) have none.
 */
export function visibleCards(cards, modules = {}) {
    return cards.filter(card => card && (!card.module || modules[card.module] !== false));
}

/** The Strip's marks, built only from cards that survived `visibleCards`. */
export function stripMarks(cards) {
    const byId = new Map(cards.map(card => [card.id, card]));
    const scene = byId.get('scene');
    const people = byId.get('characters');
    const changes = byId.get('changes');
    // A card set to Strip only has its mark on the Strip and no card. Scene, Characters, Story changes and Sent (calls)
    // have their own marks; every other Strip-only card gets one chip of its own, tappable to open it.
    const only = cards.filter(card => card.stripOnly && !['scene', 'characters', 'changes', 'sent'].includes(card.id))
        .map(card => ({ id: card.id, label: card.label, icon: card.icon || 'fa-circle', first: card.first || '', card }));
    return {
        scene: scene?.strip || null,
        people: people?.names || [],
        changes: changes?.count || 0,
        only,
        warnings: cards.flatMap(card => card.warnings || []),
        calls: cards.flatMap(card => card.calls || []),
    };
}

// Replies saved before her ruling of 4 December carry this check as a problem; the guidance line on What was sent keeps its result.
const GUIDANCE_CHECK = 'The extension could not find its story guidance in the assembled request.';

/** The problems a saved reply shows on its tray. */
export const replyIssues = rec => (rec?.cardIssues || []).filter(issue => issue !== GUIDANCE_CHECK);

// ---------- loading (6.4) ----------

export const LOADING_TEXT = Object.freeze({
    waiting: 'Waiting for the reply',
    writing: 'Writing the reply',
    capturing: 'Capturing',
    resolved: 'Reply captured',
    failed: 'The reply did not arrive',
    stopped: 'Stopped; partial content kept',
});

const LOADING_CARDS = [
    ['scene', 'Scene', 'state'],
    ['characters', 'Characters', 'state'],
    ['changes', 'Story changes', null],
    ['plan', "Director's desk", null],
    ['roast', 'Roast', 'roast'],
    ['lore', 'World Info', null],
];

/** The cards the reply request can fill, from the features on Ours (sections the contract makes optional). */
export function loadingExpected({ modules = {}, display = {}, prefs = {} } = {}) {
    const on = id => ({
        scene: modules.state, characters: modules.state,
        changes: modules.state || modules.worldEvents,
        plan: display.expectsPlan && prefs.showPlanning !== false,
        roast: modules.roast && prefs.showRoast !== false,
        lore: display.entries > 0 && prefs.showLore !== false,
    })[id];
    return LOADING_CARDS.filter(([id]) => on(id)).map(([id, label]) => ({ id, label }));
}

/** Which of those cards have their values: sections parsed from the stream, a plan, selected World Info. */
export function loadingArrived(progress = {}) {
    const ids = new Set();
    for (const section of progress.sections || []) {
        if (section.id === 'cast' && section.value?.length) ids.add('characters');
        else if (section.id === 'scene' && section.value && Object.keys(section.value).length) ids.add('scene');
        else if (section.id === 'changes' && section.value?.length) ids.add('changes');
        else if (section.id === 'roast' && section.value) ids.add('roast');
    }
    if (progress.hasPlan) ids.add('plan');
    if (progress.display?.entries > 0) ids.add('lore');
    return ids;
}

/** The phase words while the reply is in flight. Before any text arrives, streaming says Writing and a held reply says Waiting. */
export function loadingPhase(phase, streaming) {
    if (phase === 'writing') return 'writing';
    if (['receiving', 'filing', 'ready'].includes(phase)) return 'capturing';
    return streaming ? 'writing' : 'waiting';
}

/**
 * How a loading Strip ends, on every exit path: a reply that was filed or arrived is resolved,
 * Stop and a chat change are stopped, and anything else (an error, an empty reply) failed.
 */
export function loadingExit({ lastPhase, stopped = false, chatChanged = false, replyArrived = false } = {}) {
    if (stopped || chatChanged) return 'stopped';
    if (['filing', 'ready'].includes(lastPhase) || replyArrived) return 'resolved';
    return 'failed';
}

/**
 * The Strip while loading: one phase line and a chip per card whose values arrived. No chip appears ahead
 * of time; at the end, a card that never arrived shows dim as "not in this reply" (resolved or stopped only).
 */
export function loadingModel({ progress = {}, streaming = false, modules = {}, prefs = {}, end = null, chips = true } = {}) {
    const expected = loadingExpected({ modules, display: progress.display || {}, prefs });
    const arrived = loadingArrived(progress);
    const shown = chips ? expected.filter(card => arrived.has(card.id)).map(card => ({ ...card, state: 'arrived' })) : [];
    if (end && end !== 'failed' && chips) {
        for (const card of expected) if (!arrived.has(card.id)) shown.push({ ...card, state: 'missing' });
    }
    const phase = end || loadingPhase(progress.phase, streaming);
    return { phase, text: LOADING_TEXT[phase], end, chips: shown };
}

// ---------- drawing ----------

const icon = (name, extra = '') => h('i', { class: `fa-solid ${name} ${extra}`.trim(), 'aria-hidden': 'true' });
let stylesheet = false;

function loadTrayStyles(doc = globalThis.document) {
    if (stylesheet || !doc?.head) return;
    stylesheet = true;
    if (doc.getElementById('ri-reply-tray')) return;
    const link = doc.createElement('link');
    link.id = 'ri-reply-tray';
    link.rel = 'stylesheet';
    link.href = new URL('../../src/ui/reply-tray.css', import.meta.url).href;
    doc.head.append(link);
}

function applyCardText(node, tray = traySettings()) {
    node.dataset.cardText = tray.cardText;
    node.style.setProperty('--ri-card-text-scale', String(tray.cardTextScale / 100));
}

function sceneLine(scene) {
    if (!scene) return null;
    const parts = [scene.place, scene.time, scene.weather].filter(Boolean);
    if (!parts.length) return null;
    return h('span', { class: 'ri-tray-scene', title: scene.source === 'header' ? 'From the reply\'s scene header' : 'From capture' },
        icon('fa-location-dot', 'ri-tray-mark'), h('span', { class: 'ri-tray-scene-text' }, parts.join(' · ')));
}

function peopleMarks(names) {
    if (!names.length) return null;
    return h('span', { class: 'ri-tray-people', 'aria-label': `Present: ${names.join(', ')}` },
        names.slice(0, 4).map(name => {
            const color = speakerColorFor(name);
            return h('span', { class: 'ri-tray-person', title: name, 'aria-hidden': 'true', style: color ? { '--ri-person': color } : null }, Array.from(name.trim())[0] || '?');
        }),
        names.length > 4 ? h('span', { class: 'ri-tray-more', 'aria-hidden': 'true' }, `+${names.length - 4}`) : null);
}

function viewSwitch(current, choose) {
    return h('span', { class: 'ri-tray-views', role: 'group', 'aria-label': 'Tray view' },
        Object.entries(TRAY_VIEWS).map(([value, label]) => h('button', { type: 'button', class: 'ri-tray-view',
            'aria-pressed': String(value === current), 'aria-label': label, title: label,
            onclick: event => { event.stopPropagation(); choose(value, event.currentTarget === document.activeElement); } }, icon(VIEW_ICONS[value]))));
}

function stripRow(marks, { view, choose, open, select, banner, problemsId, problemsOpen, toggleProblems }) {
    // B80: in Compact the scene banner below carries place, time and people, so the Strip keeps only its marks.
    const summary = [
        banner ? null : sceneLine(marks.scene),
        banner ? null : peopleMarks(marks.people),
        marks.changes ? h('span', { class: 'ri-tray-count' }, `${marks.changes} ${marks.changes === 1 ? 'change' : 'changes'}`) : null,
        marks.calls.length ? h('span', { class: 'ri-tray-call', title: marks.calls.join('; '), 'aria-label': marks.calls.join('; ') }) : null,
        ...marks.only.map(item => h('button', { type: 'button', class: 'ri-tray-only', 'data-card': item.id,
            title: item.first ? `${item.label}: ${item.first}` : item.label, 'aria-label': item.label,
            onclick: event => { event.stopPropagation(); select(item.card); } }, icon(item.icon))),
    ].filter(Boolean);
    return h('div', { class: 'ri-tray-strip' },
        h('button', { type: 'button', class: 'ri-tray-summary', 'aria-label': view === 'strip' ? 'Open the reply tray' : 'Reply tray',
            onclick: open }, summary.length ? summary : h('span', { class: 'ri-tray-empty' }, 'Reply tray')),
        marks.warnings.length ? h('button', { type: 'button', class: 'ri-tray-warn', 'aria-expanded': String(problemsOpen),
            'aria-controls': problemsId, onclick: toggleProblems }, icon('fa-triangle-exclamation'),
            // On a narrow tray the words give way and the warning sign stays; a screen reader still hears them.
            h('span', { class: 'ri-tray-warn-text' }, marks.warnings.length === 1 ? 'Reply problem' : 'Reply problems')) : null,
        viewSwitch(view, choose));
}

/**
 * The scene banner (B80) at the top of Compact, in the chat's story style: the place large, then the story time and
 * weather, the environment in a line of its own, and, while capture of this reply is pending, which reply the cards
 * describe. Tapping it opens the Scene card. The layout follows the presets' scene trackers (Deus Ex Machina's clock,
 * date and place grid; Pura's Director's place and time summary), drawn with the story style's face and colors.
 */
function sceneBanner(scene, card, asOf, select) {
    const info = { ...(scene || {}), ...Object.fromEntries(Object.entries(card?.banner || {}).filter(([, value]) => value)) };
    if (!info.place && !info.time) return null;
    const when = [info.time && h('span', { class: 'ri-tray-banner-time' }, icon('fa-clock'), h('span', {}, info.time)),
        info.weather && h('span', { class: 'ri-tray-banner-weather' }, icon('fa-cloud-sun-rain'), h('span', {}, info.weather))].filter(Boolean);
    const body = [
        h('span', { class: 'ri-tray-scene-text' },
            h('span', { class: 'ri-tray-banner-place' }, icon('fa-location-dot', 'ri-tray-banner-mark'), h('span', {}, info.place || info.time)),
            when.length ? h('span', { class: 'ri-tray-banner-when' }, when) : null),
        info.environment ? h('span', { class: 'ri-tray-banner-env' }, info.environment) : null,
        asOf ? h('span', { class: 'ri-tray-banner-asof' }, /^As of /.test(asOf) ? `Cards show the story ${asOf.replace(/^As/, 'as')} until this reply is captured.` : asOf) : null,
    ];
    if (!card || card.stripOnly) return h('div', { class: 'ri-tray-banner', 'data-source': info.source || undefined }, body);
    return h('button', { type: 'button', class: 'ri-tray-banner', 'data-source': info.source || undefined, 'aria-label': `Scene: ${[info.place, info.time, info.weather].filter(Boolean).join(', ')}. Open the Scene card.`,
        onclick: () => select(card.id) }, body);
}

function headerNote() {
    const text = fallbackNote(headerState());
    if (!text) return null;
    return h('div', { class: 'ri-tray-note', role: 'status' }, h('span', {}, text),
        h('button', { type: 'button', class: 'ri-tray-link', onclick: () => tryHeaderInReplyAgain() }, 'Try in the reply again'));
}

/** A closed row's value: the card's own headline nodes (B80), else its first line as text. */
function lineValue(card) {
    let nodes = null;
    if (typeof card.headline === 'function') {
        try { nodes = [card.headline()].flat(4).filter(Boolean); } catch (error) { console.warn('[Roleplay Instructions] tray headline', error); }
    }
    return h('span', { class: 'ri-tray-line-value', 'data-rich': nodes?.length ? 'true' : undefined }, nodes?.length ? nodes : h('span', { class: 'ri-tray-line-text' }, card.first));
}

// Keep the open cast tiles when a tray redraws or the reader returns from an expanded card.
const rememberedCast = new WeakMap();
const extraCast = Symbol('additional cast');

function castFolds(root) {
    const cast = root?.querySelector('.ri-blend-cast');
    if (!cast) return root ? rememberedCast.get(root) : undefined;
    return new Set([...cast.querySelectorAll('details[open]')].map(item => item.dataset.castName ?? extraCast));
}

function castMeter({ id, label, value, delta }) {
    const change = delta > 0 ? `+${delta}` : String(delta);
    return h('div', { 'data-meter': id },
        h('dt', {}, label),
        h('dd', {},
            h('span', { class: 'ri-blend-track', 'aria-hidden': 'true' }, h('i', { style: { width: `${value * 10}%` } })),
            h('span', { class: 'ri-blend-score' }, String(value)),
            delta ? h('span', { class: 'ri-blend-delta', 'aria-label': `Change ${change}` }, change) : null));
}

function castOverview(card, people, select, folds) {
    if (!people.length) return null;
    const initial = folds || new Set(people.map(person => person.name));
    const openCharacters = () => select('characters');
    const personTile = person => {
        const glance = ['energy', 'scared'].map(id => person.meters.find(meter => meter.id === id)).filter(Boolean)
            .map(meter => `${meter.label} ${meter.value}`).join(' · ');
        const empty = !person.outfit && !person.meters.length;
        const color = speakerColorFor(person.name);
        return h('details', { class: 'ri-blend-person', 'data-cast-name': person.name, open: initial.has(person.name),
            style: color ? { '--ri-person': color } : null },
            h('summary', {}, h('span', { class: 'ri-blend-name' }, person.name),
                person.absent && h('span', { class: 'ri-blend-mood' }, 'Not in this reply'),
                person.mood && h('span', { class: 'ri-blend-mood' }, person.mood),
                glance && h('span', { class: 'ri-blend-glance' }, glance)),
            person.outfit && h('p', { class: 'ri-blend-outfit' }, person.outfit),
            person.meters.length ? h('dl', { class: 'ri-blend-meters' }, person.meters.map(castMeter)) : null,
            empty ? h('p', { class: 'ri-blend-outfit' }, 'This space is empty until the extension records an outfit or scores for this character in this reply.') : null,
            empty ? h('button', { type: 'button', class: 'ri-tray-link', onclick: openCharacters }, 'Open character details') : null);
    };
    const additional = people.filter(person => person.extra);
    return h('section', { class: 'ri-blend-cast', 'data-card': 'characters', 'data-family': card.family },
        h('button', { type: 'button', class: 'ri-tray-line ri-blend-cast-head', onclick: openCharacters, 'aria-label': 'Open the Characters card' },
            icon(card.icon, 'ri-tray-line-icon'), h('span', { class: 'ri-tray-line-label' }, card.label),
            h('span', { class: 'ri-tray-line-value' }, String(people.length)), icon('fa-chevron-right', 'ri-tray-line-go')),
        people.some(person => person.meters.length) && h('p', { class: 'ri-blend-key' }, 'Meters show a score out of 10 and any change since the last reply.'),
        h('div', { class: 'ri-blend-people' }, people.filter(person => !person.extra).map(personTile)),
        additional.length ? h('details', { class: 'ri-blend-more', open: initial.has(extraCast) },
            h('summary', {}, `${additional.length} more ${additional.length === 1 ? 'character' : 'characters'}`),
            h('div', { class: 'ri-blend-people' }, additional.map(personTile))) : null);
}

/** Compact puts the cast below the scene banner and keeps the enabled story panels within reach. */
function compactLines(cards, select, { scene, asOf, folds } = {}) {
    const sceneCard = cards.find(card => card.id === 'scene');
    const banner = sceneBanner(scene, sceneCard, asOf, select);
    const personCard = cards.find(card => card.id === 'characters');
    const cast = personCard?.cast && castOverview(personCard, personCard.cast(), select, folds);
    const lines = cards.filter(card => (card.first || card.headline) && !(banner && card.id === 'scene') && !(cast && card.id === 'characters'));
    lines.sort((a, b) => (a.compactRank ?? Infinity) - (b.compactRank ?? Infinity));
    if (!lines.length && !banner && !cast) return null;
    return h('div', { class: 'ri-tray-sheet ri-blend-sheet' }, banner, cast,
        lines.length ? h('ul', { class: 'ri-tray-lines ri-blend-panels' }, lines.map(card => h('li', { 'data-family': card.family || 'story', 'data-card': card.id },
            h('button', { type: 'button', class: 'ri-tray-line', onclick: () => select(card.id), 'aria-label': `${card.label}: ${card.first || ''}`.trim() },
                icon(card.icon || 'fa-circle', 'ri-tray-line-icon'),
                h('span', { class: 'ri-tray-line-label' }, card.label),
                lineValue(card),
                icon('fa-chevron-right', 'ri-tray-line-go'))))) : null);
}

function expandedPanel(cards, selectedId, select) {
    const selected = cards.find(card => card.id === selectedId) || cards.find(card => card.first) || cards[0];
    if (!selected) return null;
    const panel = h('div', { class: 'ri-root ri-tray-panel', role: 'tabpanel', 'data-family': selected.family || 'story', 'aria-label': selected.label });
    const chips = h('div', { class: 'ri-tray-chips', role: 'tablist', 'aria-label': 'Cards', onkeydown: moveCardFocus }, cards.map(card => h('button', {
        type: 'button', role: 'tab', class: 'ri-tray-chip', 'data-card': card.id, 'data-family': card.family || 'story', 'aria-selected': String(card === selected),
        'data-empty': card.first ? undefined : 'true', onclick: event => select(card.id, event.currentTarget === document.activeElement) },
        icon(card.icon || 'fa-circle'), h('span', {}, card.label))));
    const fill = async () => {
        try {
            if (typeof selected.load === 'function') await selected.load(panel);
            else panel.replaceChildren(...[selected.body?.()].flat(3).filter(Boolean));
            if (!panel.childNodes.length) panel.append(h('p', { class: 'ri-tray-help' }, 'Not in this reply.'));
        } catch (error) {
            panel.replaceChildren(h('p', { class: 'ri-tray-help', role: 'status' }, error.message),
                h('button', { type: 'button', class: 'ri-tray-link', onclick: fill }, 'Read again'));
        }
    };
    fill();
    // B80: the open card's title in the story style, above its body.
    const title = h('div', { class: 'ri-tray-card-title', 'data-family': selected.family || 'story' }, icon(selected.icon || 'fa-circle'), h('span', {}, selected.label));
    return [chips, title, panel];
}

function moveCardFocus(event) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const tabs = [...event.currentTarget.children];
    const at = tabs.indexOf(event.target);
    if (at < 0) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
        : (at + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    tabs[next].focus();
}

/**
 * Draw one reply's tray. `cards` are descriptors { id, label, icon, family, module, first, body?, load?,
 * strip?, names?, count?, warnings?, calls? }; `modules` decides Theirs and off features.
 */
export function replyTray({ id, latest, cards, modules, previous, warnings = [] }) {
    loadTrayStyles();
    loadThemeSheets();
    const shown = visibleCards(cards, modules);
    const marks = stripMarks(shown);
    marks.warnings.push(...warnings);
    const drawn = shown.filter(card => !card.stripOnly);
    const asOf = shown.find(card => card.asOf)?.asOf || '';
    const root = h('div', { class: 'ri-tray', 'data-reply': String(id), 'data-latest': latest ? 'true' : undefined,
        role: 'group', 'aria-label': 'Reply tray' });
    applyCardText(root);
    const position = latest ? 'latest' : 'earlier';
    const state = {
        view: previous?.dataset.view && previous.dataset.position === position ? previous.dataset.view : trayView(latest),
        selected: previous?.dataset.selected || '',
        problemsOpen: previous?.dataset.problemsOpen === undefined ? undefined : previous.dataset.problemsOpen === 'true',
    };
    const draw = () => {
        const folds = castFolds(root);
        if (folds) rememberedCast.set(root, folds);
        root.dataset.riStoryStyle = effectiveStoryStyle();
        root.dataset.view = state.view;
        root.dataset.position = position;
        root.dataset.selected = state.selected;
        const choose = (view, focus) => {
            state.view = view;
            saveChatTray({ [position]: view });
            draw();
            if (focus) root.querySelector('.ri-tray-view[aria-pressed="true"]')?.focus();
        };
        const select = (card, focus) => {
            state.selected = card;
            state.view = 'expanded';
            draw();
            if (focus) root.querySelector('.ri-tray-chip[aria-selected="true"]')?.focus();
        };
        const open = () => { if (state.view === 'strip') { state.view = 'compact'; draw(); } };
        const compact = state.view === 'compact' ? compactLines(drawn, select, { scene: marks.scene, asOf, folds }) : null;
        const problemsId = `ri-tray-problems-${id}`;
        const problemsOpen = state.problemsOpen ?? (state.view !== 'strip');
        const problems = marks.warnings.length ? h('ul', { class: 'ri-tray-problems', id: problemsId, hidden: !problemsOpen, 'aria-label': 'Reply problems' },
            marks.warnings.map(message => h('li', {}, message))) : null;
        const toggleProblems = event => {
            state.problemsOpen = problems.hidden;
            root.dataset.problemsOpen = String(state.problemsOpen);
            problems.hidden = !state.problemsOpen;
            event.currentTarget.setAttribute('aria-expanded', String(state.problemsOpen));
        };
        const openable = state.selected && drawn.every(card => card.id !== state.selected.id)
            ? [...drawn, state.selected] : drawn;
        root.replaceChildren(...[
            stripRow(marks, { view: state.view, choose, open, select, banner: !!compact?.querySelector?.('.ri-tray-banner'), problemsId, problemsOpen, toggleProblems }),
            problems,
            latest && headerMode() === 'tray' ? headerNote() : null,
            compact,
            state.view === 'expanded' ? expandedPanel(openable, state.selected, select) : null,
        ].flat().filter(Boolean));
    };
    if (previous) {
        rememberedCast.set(root, castFolds(previous));
        if (state.problemsOpen !== undefined) root.dataset.problemsOpen = String(state.problemsOpen);
    }
    draw();
    return shown.length || marks.scene || marks.warnings.length ? root : null;
}

/** The loading Strip, drawn once per turn and updated in place so nothing jumps. */
export function loadingStrip() {
    loadTrayStyles();
    const node = h('div', { class: 'ri-tray ri-tray-loading', role: 'status', 'aria-live': 'polite' },
        h('div', { class: 'ri-tray-strip' },
            h('span', { class: 'ri-tray-summary' },
                h('span', { class: 'ri-tray-signal', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
                h('span', { class: 'ri-tray-phase' }),
                h('span', { class: 'ri-tray-arrivals' })),
            h('span', { class: 'ri-tray-end' })));
    applyCardText(node);
    return node;
}

/** Bring a loading Strip in line with `model`; only changed chips are touched. */
export function paintLoadingStrip(node, model, { readAgain } = {}) {
    node.dataset.phase = model.phase;
    node.dataset.end = model.end || '';
    const phase = node.querySelector('.ri-tray-phase');
    if (phase.textContent !== model.text) phase.textContent = model.text;
    const rail = node.querySelector('.ri-tray-arrivals');
    const want = model.chips.map(chip => `${chip.id}:${chip.state}`).join('|');
    if (rail.dataset.chips !== want) {
        rail.dataset.chips = want;
        const old = new Map([...rail.children].map(child => [child.dataset.card, child]));
        rail.replaceChildren(...model.chips.map(chip => {
            const keep = old.get(chip.id);
            if (keep && keep.dataset.state === chip.state) return keep;
            return h('span', { class: 'ri-tray-arrival', 'data-card': chip.id, 'data-state': chip.state },
                chip.state === 'missing' ? `${chip.label}: not in this reply` : chip.label);
        }));
    }
    const end = node.querySelector('.ri-tray-end');
    if (model.end === 'failed' && readAgain && !end.firstChild) {
        end.append(h('button', { type: 'button', class: 'ri-tray-link', onclick: readAgain }, 'Read again'));
    } else if (model.end !== 'failed') end.replaceChildren();
}

// ---------- Setup, Look, Reply tray ----------

let redrawHook = () => {};
/** sent.js passes its redraw, so a settings change redraws every tray at once. */
export function onTrayChange(fn) { if (typeof fn === 'function') redrawHook = fn; }
function redraw() { try { redrawHook(); } catch (error) { console.warn('[Roleplay Instructions] reply tray', error); } }

function choiceRow(legend, choices, current, choose, help) {
    return h('fieldset', { class: 'ri-tray-setting' }, h('legend', {}, legend),
        h('div', { class: 'ri-look-choices' }, Object.entries(choices).map(([value, label]) => h('button', {
            type: 'button', class: 'ri-bar-btn', 'aria-pressed': String(current === value), onclick: () => choose(value) }, label))),
        help ? h('p', { class: 'ri-help' }, help) : null);
}

export function renderTraySettings(body) {
    loadTrayStyles();
    const tray = traySettings();
    const local = chatTray();
    const host = h('div', { class: 'ri-look ri-tray-settings', id: 'ri-reply-tray-settings' });
    const rerender = () => { const fresh = h('div'); renderTraySettings(fresh); host.replaceWith(fresh.firstChild); };
    const set = change => { saveTray(change); rerender(); };
    const range = h('input', { type: 'range', min: CARD_TEXT_RANGE[0], max: CARD_TEXT_RANGE[1], step: 5, value: tray.cardTextScale,
        'aria-label': 'Card text scale', oninput: event => { output.textContent = `${event.target.value}%`; saveTray({ cardTextScale: Number(event.target.value) }); } });
    const output = h('output', {}, `${tray.cardTextScale}%`);
    host.append(
        choiceRow('Scene header', HEADER_MODES, headerSetting(), value => { setHeaderSetting(value); rerender(); },
            'In the reply, the model writes place, time, weather and who is present as the reply\'s first line. After 3 misses in the last 10 replies the chat moves it into the tray.'),
        choiceRow('Latest reply opens in', TRAY_VIEWS, tray.latest, value => set({ latest: value })),
        choiceRow('Earlier replies open in', TRAY_VIEWS, tray.earlier, value => set({ earlier: value })),
        choiceRow('Tray shows under', TRAY_PLACES, tray.where, value => set({ where: value })),
        h('fieldset', { class: 'ri-tray-setting' }, h('legend', {}, 'Card text'),
            h('div', { class: 'ri-look-choices' }, Object.entries(CARD_TEXT).map(([value, label]) => h('button', {
                type: 'button', class: 'ri-bar-btn', 'aria-pressed': String(tray.cardText === value), onclick: () => set({ cardText: value }) }, label))),
            h('label', {}, 'Scale', range, output),
            h('p', { class: 'ri-help' }, 'Labels 12 px and values 13 px in Compact, 13 and 14 px in Comfortable; the scale multiplies both.')));
    if (isChatOpen()) {
        const chatChoice = (legend, key, choices) => {
            const options = { '': 'Default', ...choices };
            return choiceRow(legend, options, local[key] || '', value => { saveChatTray({ [key]: value || undefined }); rerender(); });
        };
        host.append(h('h3', { class: 'ri-tray-subhead' }, 'This chat'),
            chatChoice('Latest reply', 'latest', TRAY_VIEWS),
            chatChoice('Earlier replies', 'earlier', TRAY_VIEWS),
            chatChoice('Tray shows under', 'where', TRAY_PLACES));
    }
    renderCardSettings(host, rerender);
    host.append(h('button', { type: 'button', class: 'ri-bar-btn', onclick: () => { settings().tray = { ...TRAY_DEFAULTS }; saveSettings(); redraw(); rerender(); } },
        'Restore tray defaults'));
    body.append(host);
}

export function mountReplyTray() {
    loadTrayStyles();
    mountThemes();
    onStoryStyleChange(redraw);
    registerPage({ id: 'reply-tray', group: 'setup', subgroup: 'Look', label: 'Reply tray',
        help: 'Choose where the Reply panel appears, how it opens, and which reply details it shows.',
        aliases: 'strip compact expanded scene header card text tray cards under reply', withoutChat: true, render: body => renderTraySettings(body) });
}
