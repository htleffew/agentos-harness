// Casual-user path (W3-2B): the Playstyle presets page, the Living World and Dice & Stats pages of the reorganized
// Story controls, and the 30-second yes/no setup wizard (design 14.1 to 14.6). The wizard is a bottom sheet in the
// help sheet's pattern and makes 0 model calls to run: it reads chat state in code (detectWizardState), applies a
// preset, and offers catch-up through the runner's own start and decline routes. It sets chatState().setupDone so a
// chat is only set up once, and stays re-openable from Playstyle presets.
import { h, button, toggle, select, textInput, field, section, chip, howItWorks, holdOpenDrawer } from './dom.js';
import { registerPage } from './page-registry.js';
import { settings, chatState, saveSettings, saveChatState } from '../store.js';
import { ctx, toast, names } from '../st.js';
import { exchangeList, catchUp } from '../memory/catchup.js';
import { MEMORY } from '../memory/fold.js';
import { PLAYSTYLE_PRESETS, playstylePreset, applyPlaystyle, applyLiveliness, LIVELINESS_LEVELS } from '../playstyle-presets.js';
import { STYLE_BUNDLES, applyStyleBundle } from '../style-bundles.js';
import { livingWorldMode, ensureLivingWorld, materializeLivingWorldBook, LIVING_WORLD_BOOK } from '../living-world.js';
import { autoEventsOn, setAutoEvents } from '../auto-events.js';
import { goals, saveGoals } from '../goals.js';
import { customVars, normalVar, STARTER_TRACKERS } from '../story-rules.js';
import { diceDisplayRow } from './stat-sheet.js';
import { effectiveModules } from '../v10.js';

const redraw = app => () => app.render();

// ---------------------------------------------------------------- chat state detection

const LIVELINESS_LABELS = { low: 'Low', natural: 'Natural', lively: 'Lively', wild: 'Wild' };

/**
 * The chat state the wizard opens on (design 14.6), read in code with no model call. states: 'new-chat' (no story
 * replies yet), 'untracked' (replies exist, none filed), 'intermittent' (some filed, gaps waiting), 'tracked'
 * (everything filed). options pass through to exchangeList, so tests shape the watermark with filedIndex.
 */
export function detectWizardState(chat, options = {}) {
    const list = exchangeList(chat || [], { key: MEMORY, ...options });
    const waiting = list.filter(ex => ex.status === 'new' && ex.fileRecords);
    const filed = list.filter(ex => ex.status === 'context');
    const state = list.length === 0 ? 'new-chat'
        : waiting.length === 0 ? 'tracked'
        : filed.length === 0 ? 'untracked' : 'intermittent';
    return {
        state,
        pendingCount: waiting.length,
        filedCount: filed.length,
        storyReplies: list.length,
        tokens: waiting.reduce((sum, ex) => sum + ex.tokens, 0),
    };
}

// ---------------------------------------------------------------- the setup wizard sheet

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** One yes/no choice row of the wizard. */
function choiceRow(label, help, yesLabel, noLabel, onYes, onNo) {
    return h('div', { class: 'ri-setup-step', 'data-setup-step': label },
        h('h3', { class: 'ri-h2' }, label),
        h('p', { class: 'ri-help' }, help),
        h('div', { class: 'ri-row' },
            button(yesLabel, onYes, { kind: 'primary' }),
            button(noLabel, onNo, { kind: 'ghost' })));
}

/** The five preset cards of the playstyle step; tapping one applies it at once. */
function presetCards(active, onPick) {
    return h('div', { class: 'ri-setup-presets', 'data-setup-presets': '' }, PLAYSTYLE_PRESETS.map(preset =>
        h('div', { class: `ri-card ri-tight ri-setup-preset${preset.id === active ? ' ri-setup-active' : ''}`, 'data-preset': preset.id },
            h('div', { class: 'ri-row' }, h('strong', {}, preset.name), preset.id === active ? chip('Applied', 'ri-chip-done') : null),
            h('p', { class: 'ri-help' }, preset.description),
            h('p', { class: 'ri-help' }, preset.summary),
            h('div', { class: 'ri-row' }, button(preset.id === active ? 'Applied' : 'Choose this', () => onPick(preset.id),
                { kind: preset.id === active ? 'ghost' : 'primary' })))));
}

/**
 * The 30-second setup wizard (design 14.6): a bottom sheet with 4 to 5 yes/no steps, 0 model calls to run. It
 * detects the chat state, offers catch-up on the runner's own routes when replies wait, applies a Playstyle
 * preset, and asks about dice, the writing vibe and a goal or starter tracker. reopens the same sheet any time.
 */
export function openSetupWizard(app) {
    const doc = globalThis.document;
    import('./help.js').then(module => module.loadHelpStyles()).catch(() => { });
    const titleId = `ri-setup-sheet-${Date.now().toString(36)}`;
    const chat = chatState();
    if (!chat) return null;
    const detected = detectWizardState(ctx().chat || []);
    const steps = [];
    const body = h('div', { class: 'ri-gsheet-body', 'data-setup-wizard': '' });
    const status = h('p', { class: 'ri-help', role: 'status' });
    let index = 0;

    // Step 1: conditional catch-up (design 14.6 step 1), on the runner's own start and decline routes.
    if (detected.state === 'untracked' || detected.state === 'intermittent') {
        steps.push(() => choiceRow('Catch up first?',
            `${plural(detected.pendingCount, 'exchange')} of the story still need saving here${detected.state === 'intermittent' ? ', with gaps between the saved ones' : ''}. Catching up runs model calls that can cost money; starting fresh files nothing and costs nothing.`,
            'Yes, catch up in the background', 'No, start fresh from here',
            async () => {
                status.textContent = 'Catch-up is starting in the background.';
                try { await (await catchUp()).startTapped(); } catch (error) { toast('error', error.message); }
                next();
            },
            async () => {
                try { await (await catchUp()).notNow(); } catch (error) { toast('error', error.message); }
                next();
            }));
    }

    // Step 2: playstyle (defaults to Everyday Drama).
    let picked = chat.playstylePreset || 'everyday-drama';
    steps.push(() => h('div', { class: 'ri-setup-step', 'data-setup-step': 'Playstyle' },
        h('h3', { class: 'ri-h2' }, 'How should this chat play?'),
        h('p', { class: 'ri-help' }, 'One tap sets pace, the living world, dice and the writing voice together. You can fine-tune anything later.'),
        presetCards(picked, id => {
            picked = id;
            const summary = applyPlaystyle(id, settings(), chatState());
            chat.playstylePreset = id;
            saveSettings(); saveChatState();
            status.textContent = `${playstylePreset(id).name}: ${summary}`;
            draw();
        }),
        h('div', { class: 'ri-row' }, button('Continue', next, { kind: 'primary' }))));

    // Step 3: dice and stats.
    steps.push(() => {
        const v10 = chat.v10 ||= {};
        return choiceRow('Roll dice for risky actions?',
            'Yes lets the extension roll a d20 against a difficulty for uncertain attempts, with stat sheets for the numbers. No keeps the story free of numbers.',
            'Yes, roll dice', 'No, keep it prose only',
            () => { (v10.modules ||= {}).dice = true; saveChatState(); next(); },
            () => { (v10.modules ||= {}).dice = false; saveChatState(); next(); });
    });

    // Step 4: writing vibe.
    let pickingVibe = false;
    let selectedBundle = String(settings().writingVibe?.styleBundle || '');
    steps.push(() => h('div', { class: 'ri-setup-step', 'data-setup-step': 'Writing vibe' },
        h('h3', { class: 'ri-h2' }, 'Keep the current writing voice?'),
        h('p', { class: 'ri-help' }, 'Yes keeps the voice your SillyTavern preset already has. No applies one of the curated style bundles instead.'),
        h('div', { class: 'ri-row' },
            button('Yes, keep it', () => { settings().writingVibe = { ...(settings().writingVibe || {}), styleBundle: '' }; saveSettings(); next(); }, { kind: 'primary' }),
            button('No, pick one', () => { pickingVibe = true; draw(); }, { kind: 'ghost' })),
        pickingVibe ? h('div', { class: 'ri-row' },
            field('Pick a style bundle', 'One bundle switches on a whole writing voice at once.', select(
                [{ value: '', label: 'Choose a bundle' }, ...STYLE_BUNDLES.map(bundle => ({ value: bundle.id, label: bundle.name }))],
                selectedBundle, value => { selectedBundle = value; })),
            button('Apply this voice', () => {
                if (!selectedBundle) return;
                settings().writingVibe = applyStyleBundle(selectedBundle, settings().writingVibe || {});
                saveSettings();
                next();
            }, { kind: 'primary' })) : null));

    // Step 5: goal or starter tracker.
    let goalText = '';
    steps.push(() => {
        return h('div', { class: 'ri-setup-step', 'data-setup-step': 'Goal or tracker' },
            h('h3', { class: 'ri-h2' }, 'Add a goal or a tracker?'),
            h('p', { class: 'ri-help' }, 'Optional: a goal gives someone something to work toward, a starter tracker follows a number like Suspicion through the story, and both stay editable later.'),
            h('div', { class: 'ri-chips' }, STARTER_TRACKERS.map(tracker => {
                const added = customVars().some(v => v.id === tracker.id);
                return button(added ? `${tracker.label} added` : `Add ${tracker.label}`, () => {
                    const vars = customVars();
                    if (!vars.some(v => v.id === tracker.id)) { vars.push(normalVar({ ...tracker })); saveChatState(); }
                    draw();
                }, { kind: 'ghost' });
            })),
            field('A character goal', `One plain sentence, for example: ${names().char} wants to earn back ${names().user}'s trust.`,
                textInput(goalText, v => { goalText = v; }, { placeholder: 'Leave empty to skip', 'aria-label': 'A character goal' })),
            h('div', { class: 'ri-row' }, button('Finish setup', () => {
                const text = String(goalText || '').trim();
                if (text) {
                    const g = goals();
                    g.on = true; g.goal = text;
                    saveGoals();
                }
                chat.setupDone = true;
                saveChatState();
                close();
                app?.render?.();
                toast('success', 'Setup saved. Everything stays editable in Story controls.');
            }, { kind: 'primary' })));
    });

    function draw() { body.replaceChildren(steps[index](), status); }
    function next() { index = Math.min(index + 1, steps.length - 1); draw(); }

    const close = () => {
        if (!element.isConnected) return;
        element.remove();
        doc.removeEventListener('keydown', keys, true);
    };
    const keys = event => { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); event.stopPropagation(); close(); } };
    const element = h('section', { class: 'ri-gsheet ri-setup-sheet', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': titleId, 'data-kind': 'setup' },
        h('div', { class: 'ri-gsheet-grab', 'aria-hidden': 'true' }),
        h('header', { class: 'ri-gsheet-head' },
            h('div', { class: 'ri-gsheet-titles' }, h('h2', { class: 'ri-gsheet-title', id: titleId, tabIndex: -1 }, 'Set up this chat'),
                h('p', { class: 'ri-gsheet-cost', 'data-setup-cost': '' }, 'Runs in code. No model calls until you choose catch-up.')),
            h('button', { type: 'button', class: 'ri-bar-btn ri-bar-btn-text', 'data-ri-close': '', onclick: close }, 'Close')),
        body);
    holdOpenDrawer(element);
    doc.body.append(element);
    doc.addEventListener('keydown', keys, true);
    draw();
    element.querySelector('.ri-gsheet-title').focus({ preventScroll: true });
    return { element, close };
}

// ---------------------------------------------------------------- the Playstyle presets page

function renderPlaystylePage(body, app) {
    const chat = chatState();
    if (!chat) { body.append(section('Playstyle presets', h('p', { class: 'ri-help' }, 'Open a chat to apply a playstyle to it.'))); return; }
    const refresh = redraw(app);
    const active = chat.playstylePreset || '';
    body.append(section('Playstyle presets',
        h('p', { class: 'ri-help' }, 'One click sets pace, the living world, dice and the writing voice together, across all four layers of the story. Anything a preset touches stays editable on its own page.'),
        presetCards(active, id => {
            const summary = applyPlaystyle(id, settings(), chatState());
            chat.playstylePreset = id;
            saveSettings(); saveChatState();
            toast('success', `${playstylePreset(id).name}: ${summary}`);
            refresh();
        }),
        h('div', { class: 'ri-row' }, button('Run the setup wizard again', () => openSetupWizard(app), { kind: 'ghost' }))));
}

// ---------------------------------------------------------------- the Living World page

function renderLivingWorldPage(body, app) {
    const chat = chatState();
    if (!chat) { body.append(section('Living World', h('p', { class: 'ri-help' }, 'Open a chat to set how lively its world is.'))); return; }
    ensureLivingWorld().catch(() => { });
    const refresh = redraw(app);
    const diceOn = effectiveModules().dice !== false;
    const mode = livingWorldMode(chat, { diceOn });
    body.append(section('Living World',
        h('p', { class: 'ri-help' }, 'The people and places around you move on their own: small surprising moments rolled in code, with no model call in Light mode.'),
        field('World liveliness', 'Scales the surprising moments together with how much of what is ready walks into the scene.',
            select([{ value: 'low', label: 'Low' }, { value: 'natural', label: 'Natural' }, { value: 'lively', label: 'Lively' }, { value: 'wild', label: 'Wild' }],
                LIVELINESS_LABELS[chat.liveliness] ? chat.liveliness : 'natural',
                value => { applyLiveliness(value, settings(), chatState()); saveSettings(); saveChatState(); refresh(); },
                { 'aria-label': 'World liveliness' })),
        field('Surprising character moments', 'Light rolls the moments in code and is free. Deep runs one extra check before the reply, even with dice off.',
            select([{ value: 'light', label: 'Light (free)' }, { value: 'full-manual', label: 'Deep (1 extra check)' }],
                mode === 'full-manual' ? 'full-manual' : 'light',
                value => { chat.livingWorld = value; saveChatState(); refresh(); },
                { 'aria-label': 'Surprising character moments' })),
        mode === 'full-merged' ? h('p', { class: 'ri-help' }, 'With dice on, the surprising moments ride the same pre-reply check as the dice, at no extra call.') : null,
        field('Automatic story events', 'Turns on a ready-made story events set, so something keeps happening without you building a list. Change its chance or categories in Random story events.',
            (() => {
                const control = toggle(autoEventsOn(), value => {
                    control.disabled = true;
                    setAutoEvents(value).then(refresh, error => { toast('error', error.message); refresh(); });
                }, 'Automatic story events in this chat');
                return control;
            })()),
        h('div', { class: 'ri-row' }, button('Open Story, Characters', () => app.openPage('emotion', { focusPage: true }), { kind: 'ghost' })),
        howItWorks('The moments are drawn from shipped banks in memory. Nothing reaches the chat until a roll fires, and nothing writes for your persona.')));
    const custom = h('details', { class: 'ri-card ri-fold' }, h('summary', { class: 'ri-fold-head' },
        h('span', { class: 'ri-chevron', 'aria-hidden': 'true' }, '›'), h('span', { class: 'ri-fold-title' }, 'Customize the banks')),
        h('div', { class: 'ri-fold-body' },
            h('p', { class: 'ri-help' }, `Creates the disabled "${LIVING_WORLD_BOOK}" World Info book, so you can read every entry. The shipped banks stay the default.`),
            h('div', { class: 'ri-row' }, button('Create the Living World book', async () => {
                try {
                    const name = await materializeLivingWorldBook();
                    toast('success', `Created "${name}" with every entry disabled.`);
                    refresh();
                } catch (error) { toast('error', error.message); }
            }))));
    body.append(custom);
}

// ---------------------------------------------------------------- the Dice & Stats page

function renderDiceStatsPage(body, app) {
    const chat = chatState();
    if (!chat) { body.append(section('Dice & Stats', h('p', { class: 'ri-help' }, 'Open a chat to turn its dice on.'))); return; }
    const refresh = redraw(app);
    const v10 = chat.v10 ||= {};
    body.append(section('Dice & Stats',
        h('p', { class: 'ri-help' }, 'When dice are on, the extension spots uncertain attempts before each reply, rolls a d20 plus the actor\'s stat, and settles the outcome. Your persona\'s words and choices stay yours.'),
        field('Roll dice for risky actions', 'Off keeps this chat free of numbers. Turning it on also lets the living world ride the same pre-reply check at no extra call.',
            toggle(effectiveModules().dice !== false, value => { (v10.modules ||= {}).dice = value; saveChatState(); refresh(); }, 'Roll dice for risky actions')),
        h('div', { class: 'ri-row' }, button('Open Stats', () => app.openPage('stat-sheets', { focusPage: true }), { kind: 'ghost' })),
        howItWorks('Each roll is stored with its reply, so a swipe takes the verdict back with the reply.')));
    const advanced = h('details', { class: 'ri-card ri-fold' }, h('summary', { class: 'ri-fold-head' },
        h('span', { class: 'ri-chevron', 'aria-hidden': 'true' }, '›'), h('span', { class: 'ri-fold-title' }, 'Advanced judge settings')),
        h('div', { class: 'ri-fold-body' },
            h('p', { class: 'ri-help' }, 'How rolls show under replies, from hidden to the full Roll card. Difficulty and stance are judged per attempt from the story.'),
            diceDisplayRow(refresh)));
    body.append(advanced);
}

// ---------------------------------------------------------------- registration

let installed = false;
export function installSetupWizardUi() {
    if (installed || !globalThis.SillyTavern?.getContext) return;
    installed = true;
    registerPage({
        id: 'plot-goals', group: 'direction', tab: 'plot-goals', label: 'Playstyle presets', order: 0,
        help: 'One-click recipes that set pace, the living world, dice and the writing voice together.',
        aliases: 'preset playstyle everyday drama adventure rpg slow burn wild minimalist vibe simple recipe',
        render: renderPlaystylePage,
        explain: {
            caption: 'A playstyle preset sets the four layers of the story at once: pace, the living world, dice and the writing voice.',
            steps: [
                { icon: 'fa-bullseye', label: 'Pick a preset', description: 'Tap a card to apply it to this chat. Everyday Drama is the default, and everything works without one.' },
                { icon: 'fa-eye', label: 'See what changes', description: 'Each card names what it sets, in one line, across pace, the living world, dice and the writing voice.' },
                { icon: 'fa-sliders', label: 'Change the details', description: 'Every setting a preset touches keeps its own page, so you can fine-tune anything after applying one.' },
            ],
        },
    });
    registerPage({
        id: 'living-world', group: 'direction', tab: 'living-world', label: 'Living World', order: 0,
        help: 'How much the people and places around you move on their own, with Light mode free, Deep as one extra check, and a switch for automatic story events.',
        aliases: 'liveliness sparks surprising moments contingency world moves on its own light deep',
        render: renderLivingWorldPage,
        explain: {
            caption: 'The living world lets the people and places around you act on their own, in small moments rolled in code.',
            steps: [
                { icon: 'fa-globe', label: 'Set liveliness', description: 'World liveliness scales the surprising moments together with how much of what is ready walks into the scene.' },
                { icon: 'fa-comment', label: 'Meet the people', description: 'Open Story, Characters to tune how each person feels, how volatile they are and what they hold back.' },
                { icon: 'fa-book-open', label: 'Read the banks', description: 'Customize creates the disabled RI Living World book, so you can read every entry yourself.' },
                { icon: 'fa-bolt', label: 'Let events run', description: 'Turn on Automatic story events to keep something happening without building a list.' },
            ],
        },
    });
    registerPage({
        id: 'dice-stats', group: 'direction', tab: 'dice-stats', label: 'Dice & Stats', order: 0,
        help: 'Dice rolls for risky actions and the stat sheets behind them, with the judge settings tucked away.',
        aliases: 'dice roll dnd rpg stats judge difficulty sheets numbers',
        render: renderDiceStatsPage,
        explain: {
            caption: 'Dice settle whether an uncertain action succeeds: a d20 plus the actor\'s stat against a difficulty.',
            steps: [
                { icon: 'fa-dice', label: 'Roll for risk', description: 'Turn on Roll dice for risky actions and the extension spots uncertain attempts before each reply.' },
                { icon: 'fa-list-check', label: 'Set the numbers', description: 'Stat sheets hold each person\'s stat modifiers. Open Stats to edit the shared list and each sheet.' },
                { icon: 'fa-eye', label: 'Choose the display', description: 'Advanced folds away how rolls show under replies, from hidden to the full Roll card.' },
            ],
        },
    });
}
try { installSetupWizardUi(); } catch (error) { console.warn('Roleplay Instructions could not add the casual UX pages.', error); }
