// Music: the song playing on her Spotify account, with its lyrics, sent with each reply so the model can remark on it.
// Spotify's Web API gives the song (her own app's client ID; since February 2026 the app's owner needs Premium) and
// LRCLIB gives the lyrics (free, no key, open to calls from the page). The login is Spotify's PKCE flow with a loopback
// redirect: after she approves, the browser lands on an address that does not load, and she pastes that address back
// here. No server takes part, so the same steps work on the phone and on the desktop.
import { ctx, LOG, names, on } from './st.js';
import { settings, saveSettings } from './store.js';
import { promptText } from './prompts.js';

export const MUSIC_PROMPT_KEY = 'RI_MUSIC';
export const REDIRECT_URI = 'http://127.0.0.1:8765/callback';
export const SCOPES = ['user-read-currently-playing', 'user-read-playback-state'];
export const LYRICS_CAP = 2500;
const TIMEOUT_MS = 3000;
const AUTH = 'https://accounts.spotify.com/authorize';
const TOKEN = 'https://accounts.spotify.com/api/token';
const API = 'https://api.spotify.com/v1';
const LRCLIB = 'https://lrclib.net/api';

const music = () => settings().music;

// ---------------------------------------------------------------- login (PKCE)

const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function randomText(length = 64) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const bytes = crypto.getRandomValues(new Uint8Array(length));
    return [...bytes].map(b => chars[b % chars.length]).join('');
}

export async function challengeOf(verifier) {
    return b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
}

/** The Spotify address that asks her to approve the app. Saves the verifier and state for finishLogin. */
export async function loginUrl(clientId = music().clientId) {
    const id = String(clientId || '').trim();
    if (!id) throw new Error('Paste your Spotify app\'s client ID first.');
    const verifier = randomText(64), state = randomText(16);
    music().login = { verifier, state, at: Date.now() };
    saveSettings({ quiet: true });
    const url = new URL(AUTH);
    url.search = new URLSearchParams({ response_type: 'code', client_id: id, scope: SCOPES.join(' '), redirect_uri: REDIRECT_URI,
        code_challenge_method: 'S256', code_challenge: await challengeOf(verifier), state }).toString();
    return url.toString();
}

/** The code and state from the address she pasted, or the reason Spotify gave for refusing. */
export function readPasted(text) {
    const raw = String(text || '').trim();
    let params;
    try { params = new URL(raw).searchParams; } catch { params = new URLSearchParams(raw.includes('?') ? raw.slice(raw.indexOf('?') + 1) : raw); }
    const error = params.get('error');
    if (error) return { error: error === 'access_denied' ? 'Spotify says the app was not approved.' : `Spotify refused the login (${error}).` };
    const code = params.get('code');
    if (!code) return { error: 'I could not find a code in that address. Copy the whole address of the page Spotify sent you to.' };
    return { code, state: params.get('state') || '' };
}

const tokenOf = (json, previous = null) => ({
    access: json.access_token, refresh: json.refresh_token || previous?.refresh || '', expires: Date.now() + (Number(json.expires_in) || 3600) * 1000,
});

async function tokenCall(body, fetchImpl) {
    const res = await fetchImpl(TOKEN, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.access_token) throw new Error(json.error_description || json.error || `Spotify answered ${res.status}.`);
    return json;
}

/** Trade the pasted address for a token and save it. */
export async function finishLogin(pasted, { fetchImpl = globalThis.fetch } = {}) {
    const m = music();
    const read = readPasted(pasted);
    if (read.error) throw new Error(read.error);
    if (!m.login?.verifier) throw new Error('Tap Log in first, then paste the address Spotify sends you to.');
    if (m.login.state && read.state !== m.login.state) throw new Error('That address belongs to an older login. Tap Log in again and paste the new address.');
    const json = await tokenCall({ grant_type: 'authorization_code', code: read.code, redirect_uri: REDIRECT_URI, client_id: m.clientId.trim(), code_verifier: m.login.verifier }, fetchImpl);
    m.token = tokenOf(json);
    m.login = null;
    saveSettings();
    return m.token;
}

export function logOut() {
    Object.assign(music(), { token: null, login: null });
    saveSettings();
    publish('');
}

export const loggedIn = () => !!music().token?.refresh;

async function freshToken(fetchImpl, force = false) {
    const m = music();
    if (!m.token?.refresh) return '';
    if (!force && m.token.access && m.token.expires - Date.now() > 60000) return m.token.access;
    const json = await tokenCall({ grant_type: 'refresh_token', refresh_token: m.token.refresh, client_id: m.clientId.trim() }, fetchImpl);
    m.token = tokenOf(json, m.token);
    saveSettings({ quiet: true });
    return m.token.access;
}

// ---------------------------------------------------------------- the song and its lyrics

/** The song from Spotify's currently-playing answer, or null when nothing plays or it is not a song. */
export function songOf(json) {
    const item = json?.item;
    if (!json?.is_playing || !item || item.type !== 'track') return null;
    return { id: item.id || `${item.name}|${item.artists?.[0]?.name}`, song: item.name, artist: (item.artists || []).map(a => a.name).join(', '),
        album: item.album?.name || '', year: String(item.album?.release_date || '').slice(0, 4), durationMs: item.duration_ms || 0, progressMs: json.progress_ms || 0 };
}

/** What she is playing now, or null. A 401 refreshes the token once. */
export async function playingNow({ fetchImpl = globalThis.fetch } = {}) {
    for (const force of [false, true]) {
        const access = await freshToken(fetchImpl, force);
        if (!access) return null;
        const res = await fetchImpl(`${API}/me/player/currently-playing`, { headers: { authorization: `Bearer ${access}` } });
        if (res.status === 401 && !force) continue;
        if (res.status === 204) return null;
        if (!res.ok) throw new Error(res.status === 403 ? 'Spotify refused the request. The app\'s owner needs Spotify Premium.' : `Spotify answered ${res.status}.`);
        return songOf(await res.json());
    }
    return null;
}

/** The line being sung at this moment, from LRCLIB's timed lyrics ("[01:02.30] words"). */
export function lineAt(synced, progressMs) {
    let line = '';
    for (const row of String(synced || '').split('\n')) {
        const m = /^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/.exec(row.trim());
        if (!m) continue;
        if ((Number(m[1]) * 60 + Number(m[2])) * 1000 > progressMs) break;
        line = m[3].trim();
    }
    return line;
}

const MAX_LYRICS_CACHE = 40;
const lyricsCache = new Map();
/** { plain, synced, instrumental } for a song, or null when LRCLIB has none. Kept per song for the session. */
export async function lyricsOf(song, { fetchImpl = globalThis.fetch } = {}) {
    if (lyricsCache.has(song.id)) {
        const hit = lyricsCache.get(song.id);
        lyricsCache.delete(song.id);
        lyricsCache.set(song.id, hit);
        return hit;
    }
    const q = new URLSearchParams({ artist_name: song.artist.split(', ')[0], track_name: song.song, album_name: song.album, duration: String(Math.round(song.durationMs / 1000)) });
    let res = await fetchImpl(`${LRCLIB}/get?${q}`);
    let row = res.ok ? await res.json() : null;
    if (!row) {
        res = await fetchImpl(`${LRCLIB}/search?${new URLSearchParams({ track_name: song.song, artist_name: song.artist.split(', ')[0] })}`);
        row = res.ok ? (await res.json())?.[0] || null : null;
    }
    const value = row ? { plain: row.plainLyrics || '', synced: row.syncedLyrics || '', instrumental: !!row.instrumental } : null;
    if (lyricsCache.size >= MAX_LYRICS_CACHE) lyricsCache.delete(lyricsCache.keys().next().value);
    lyricsCache.set(song.id, value);
    return value;
}

// ---------------------------------------------------------------- what the reply is told

// The guidance after the song is the editable prompt musicEngagement (src/prompts.js; Setup, Prompts and the Music page).
export const musicRule = () => promptText('musicEngagement');

/** The text sent with the reply, or '' when nothing plays. */
export function musicText(song, lyrics, { user = 'The user', changed = false } = {}) {
    if (!song) return '';
    const from = song.album ? `, from the album ${song.album}${song.year ? ` (${song.year})` : ''}` : '';
    const out = [`[Music playing for ${user} right now, outside the story]`, `${user} is listening to "${song.song}" by ${song.artist}${from}. ${changed ? 'The song started since the last reply.' : 'It was already playing at the last reply.'}`];
    if (lyrics?.instrumental) out.push('The song is instrumental.');
    else if (lyrics) {
        const now = lineAt(lyrics.synced, song.progressMs);
        if (now) out.push(`The line playing right now: "${now}"`);
        const plain = lyrics.plain.trim();
        if (plain) out.push(`Lyrics:\n${plain.length > LYRICS_CAP ? `${plain.slice(0, LYRICS_CAP).replace(/\s+\S*$/, '')}\n[lyrics cut here]` : plain}`);
    }
    out.push(musicRule());
    return out.join('\n');
}

export function publish(text) {
    try { ctx().setExtensionPrompt?.(MUSIC_PROMPT_KEY, text || '', 1, 1, false, 0); } catch { /* the host has no extension prompts */ }
}

const withTimeout = (promise, ms) => Promise.race([promise, new Promise(resolve => setTimeout(() => resolve(undefined), ms))]);

let lastId = '';
let last = null;
// The song of the reply being written, kept on that reply when it arrives (MESSAGE_RECEIVED) for the Music card.
let pending = null;
export const REPLY_KEY = 'ri_music';

/** The song kept on a reply: { song, artist, album, year, line }, or null. */
export const songOfReply = message => (message?.extra?.[REPLY_KEY]?.song ? message.extra[REPLY_KEY] : null);

/** Keep the song of the reply just written on that reply. Returns true when one was kept. */
export function keepOnReply(message) {
    if (!pending || !message || message.is_user) return false;
    message.extra = message.extra && typeof message.extra === 'object' ? message.extra : {};
    message.extra[REPLY_KEY] = pending;
    // ST restores a swipe's extra from swipe_info when she swipes back, so the swipe keeps its own song there too.
    const swipe = message.swipe_info?.[Number(message.swipe_id) || 0];
    if (swipe && typeof swipe === 'object') { swipe.extra = swipe.extra && typeof swipe.extra === 'object' ? swipe.extra : {}; swipe.extra[REPLY_KEY] = pending; }
    pending = null;
    return true;
}
/** The last check, for the Music page: { at, song, text, error }. */
export const lastMusic = () => last;

/** Look up the song (and its lyrics when on) and set the prompt. Returns the song or null. */
export async function refreshMusic({ fetchImpl = globalThis.fetch, timeoutMs = TIMEOUT_MS } = {}) {
    const m = music();
    if (settings().enabled === false || !m.on || !loggedIn()) { pending = null; publish(''); return null; }
    try {
        const song = await withTimeout(playingNow({ fetchImpl }), timeoutMs);
        if (song === undefined) throw new Error('Spotify took too long to answer.');
        const lyrics = song && m.lyrics !== false ? await withTimeout(lyricsOf(song, { fetchImpl }).catch(() => null), timeoutMs) : null;
        const text = musicText(song, lyrics || null, { user: names().user || 'The user', changed: !!song && song.id !== lastId });
        if (song) lastId = song.id;
        pending = song ? { song: song.song, artist: song.artist, album: song.album, year: song.year, line: lyrics ? lineAt(lyrics.synced, song.progressMs) : '', lyrics: text.includes('\nLyrics:\n') } : null;
        publish(text);
        last = { at: Date.now(), song, text, error: '' };
        return song;
    } catch (error) {
        pending = null;
        publish('');
        last = { at: Date.now(), song: null, text: '', error: String(error?.message || error) };
        console.warn(LOG, 'music', error);
        return null;
    }
}

let started = false;
/** Check the song before each reply the model writes. ST awaits GENERATION_STARTED, so the prompt is set in time. */
export function startMusic() {
    if (started) return;
    started = true;
    on('GENERATION_STARTED', async (type, options, dryRun) => {
        if (dryRun) return;
        // Quiet calls (the extension's background jobs) run inside a reply's generation and leave the song alone; clearing it
        // there lost the song before the reply arrived (her report of 6 December). ST fires GENERATION_ENDED only when the
        // stop button hides, so it ends the reply's own generation.
        if (type === 'quiet' || options?.quiet_prompt) return;
        await refreshMusic();
    });
    on('MESSAGE_RECEIVED', (id, type) => { if (type !== 'quiet' && type !== 'impersonate') keepOnReply(ctx().chat?.[Number(id)]); });
    on('GENERATION_ENDED', () => publish(''));
    on('GENERATION_STOPPED', () => publish(''));
}
