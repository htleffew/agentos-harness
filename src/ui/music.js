// The Music page (Setup, Connections): the Spotify login, the switches, and the song the last check found.
import { h, field, textInput, toggle } from './dom.js';
import { registerPage } from './page-registry.js';
import { mirroredPrompt } from './prompt-mirror.js';
import { settings, saveSettings } from '../store.js';
import { REDIRECT_URI, finishLogin, lastMusic, loggedIn, loginUrl, logOut, publish, refreshMusic } from '../music.js';

const icon = name => h('i', { class: `fa-solid ${name}`, 'aria-hidden': 'true' });
const button = (label, iconName, onclick, attrs = {}) => h('button', { type: 'button', class: 'ri-bar-btn', onclick, ...attrs }, icon(iconName), h('span', {}, label));

async function copy(text, node) {
    try { await navigator.clipboard.writeText(text); node.textContent = 'Copied'; } catch { node.textContent = 'Copy it by hand'; }
}

/** Turning Music on puts the Music card in the tray, the way Dice display does for the Roll card. */
async function showMusicCard() {
    const { trayCardConfig, saveCardConfig } = await import('./tray-settings.js');
    const { cardMode, setMode } = await import('../cards/catalog.js');
    const config = trayCardConfig();
    if (cardMode(config, 'music') === 'off') saveCardConfig(setMode(config, 'music', 'tray'));
}

function statusLine() {
    const last = lastMusic();
    if (!last) return 'Nothing checked yet. Tap Check now, or send a message.';
    if (last.error) return last.error;
    if (!last.song) return 'Nothing is playing on Spotify right now.';
    const s = last.song;
    return `Playing now: "${s.song}" by ${s.artist}${s.album ? `, from ${s.album}` : ''}.${last.text.includes('Lyrics:') ? ' Lyrics found.' : last.text.includes('instrumental') ? ' Instrumental.' : ' No lyrics found.'}`;
}

function loginSteps(m, redraw) {
    const note = h('p', { class: 'ri-help', role: 'status' });
    const copied = h('span', { class: 'ri-c-note' });
    let pasted = '';
    let link = null;
    const steps = h('ol', { class: 'ri-help', style: { overflowWrap: 'anywhere', wordBreak: 'break-word' } },
        h('li', {}, 'Open the Spotify developer dashboard at developer.spotify.com/dashboard, create an app, and tick Web API. The account that owns the app needs Spotify Premium.'),
        h('li', {}, 'Add this redirect address to the app and save it. ', h('code', { style: { overflowWrap: 'anywhere', wordBreak: 'break-all' } }, REDIRECT_URI), ' ',
            h('button', { type: 'button', class: 'ri-tray-link', onclick: () => copy(REDIRECT_URI, copied) }, 'Copy'), ' ', copied),
        h('li', {}, 'Paste the app\'s client ID below and tap Log in.'),
        h('li', {}, 'After you approve, the browser opens a page that won\'t load. That\'s expected, so copy that page\'s full address and paste it below.'));
    const linkHolder = h('div', {});
    return h('div', { class: 'ri-section' }, steps,
        field('Client ID', null, textInput(m.clientId, value => { m.clientId = value.trim(); saveSettings({ quiet: true }); }, { 'aria-label': 'Spotify client ID', autocomplete: 'off' })),
        h('div', { class: 'ri-look-choices' }, button('Log in', 'fa-right-to-bracket', async () => {
            try {
                const url = await loginUrl();
                link = h('a', { href: url, target: '_blank', rel: 'noopener' }, 'Open the Spotify login');
                linkHolder.replaceChildren(h('p', { class: 'ri-help' }, 'If the login didn\'t open, tap here. ', link));
                globalThis.open?.(url, '_blank');
            } catch (error) { note.textContent = String(error?.message || error); }
        })), linkHolder,
        field('Address of the page that didn\'t load', null, textInput('', value => { pasted = value; }, { 'aria-label': 'Address after approving', placeholder: `${REDIRECT_URI}?code=...`, autocomplete: 'off' })),
        h('div', { class: 'ri-look-choices' }, button('Finish', 'fa-check', async () => {
            note.textContent = 'Logging in...';
            try { await finishLogin(pasted); await refreshMusic(); redraw(); } catch (error) { note.textContent = String(error?.message || error); }
        })), note);
}

registerPage({ id: 'music', group: 'setup', tab: 'connections', subgroup: 'Connections', label: 'Music', withoutChat: true, order: 4,
    help: 'Send the song you\'re playing on Spotify, with its lyrics, so the model can remark on it.',
    aliases: 'music spotify song songs lyrics playing listening',
    render(body, app) {
        const m = settings().music;
        const redraw = () => app?.render?.();
        const status = h('p', { class: 'ri-help', role: 'status' }, statusLine());
        body.append(h('div', { class: 'ri-music-page' },
            h('div', { class: 'ri-section ri-feature-controls' },
                field('Music', 'Before each reply, the extension checks what you\'re playing on Spotify and tells the model the song, the artist and the line playing now. The Music card under the reply shows the song too.',
                    toggle(m.on, value => { m.on = value; saveSettings(); if (value) showMusicCard().catch(error => console.warn('[Roleplay Instructions] Music card', error)); }, 'Music')),
                field('Lyrics', 'Adds the song\'s lyrics from LRCLIB, up to about 700 tokens per reply. Without them, the model gets the song\'s name and artist only.',
                    toggle(m.lyrics !== false, value => { m.lyrics = value; saveSettings(); }, 'Lyrics')),
                field('How the model engages with the song', 'Sent after the song and its lyrics with each reply. You can change the wording here or in Setup, Prompts.',
                    mirroredPrompt('musicEngagement', { open: true }))),
            loggedIn()
                ? h('div', { class: 'ri-section' }, h('p', { class: 'ri-help' }, 'Logged in to Spotify.'), status,
                    h('div', { class: 'ri-look-choices' },
                        button('Check now', 'fa-rotate', async () => {
                            status.textContent = 'Checking...';
                            const was = m.on; m.on = true;
                            try { await refreshMusic(); } finally { m.on = was; if (!was) publish(''); }
                            status.textContent = statusLine();
                        }),
                        button('Log out', 'fa-right-from-bracket', () => { logOut(); redraw(); })))
                : loginSteps(m, redraw)));
    } });
