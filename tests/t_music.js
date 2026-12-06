// Music (src/music.js): the Spotify login, the song, LRCLIB's lyrics and the text sent with the reply. A fake fetch stands
// in for Spotify and LRCLIB. Run with: node --test tests/t_music.js
import assert from 'node:assert/strict';
import { test } from 'node:test';

const extensionSettings = {};
const prompts = {};
const handlers = {};
const chat = [];
const event_types = { GENERATION_STARTED: 'gs', MESSAGE_RECEIVED: 'mr', GENERATION_ENDED: 'ge', GENERATION_STOPPED: 'gx' };
globalThis.SillyTavern = { getContext: () => ({ extensionSettings, name1: 'Rowan', name2: 'Hale', chat, saveSettingsDebounced() {}, event_types,
    eventSource: { on(type, fn) { (handlers[type] ||= []).push(fn); } },
    setExtensionPrompt(key, text) { prompts[key] = text; } }) };
const emit = async (type, ...args) => { for (const fn of handlers[type] || []) await fn(...args); };

const M = await import('../src/music.js');
const { settings } = await import('../src/store.js');

const json = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
const PLAYING = { is_playing: true, progress_ms: 65000, item: { type: 'track', id: 't1', name: 'Dreams', duration_ms: 257000,
    artists: [{ name: 'Fleetwood Mac' }], album: { name: 'Rumours', release_date: '1977-02-04' } } };
const LYRICS = { plainLyrics: 'Now here you go again\nYou say you want your freedom', syncedLyrics: '[00:10.00] Now here you go again\n[01:02.50] You say you want your freedom\n[01:30.00] Later line', instrumental: false };

function fakeFetch(log, { player = PLAYING, lyrics = LYRICS, tokenStatus = 200, playerStatus = 200 } = {}) {
    return async (url, init = {}) => {
        log.push(String(url));
        if (String(url).startsWith('https://accounts.spotify.com/api/token')) {
            const body = new URLSearchParams(init.body);
            log.push(`grant:${body.get('grant_type')}`);
            return tokenStatus === 200 ? json(200, { access_token: `a-${log.length}`, refresh_token: body.get('grant_type') === 'authorization_code' ? 'r1' : undefined, expires_in: 3600 }) : json(tokenStatus, { error: 'invalid_grant' });
        }
        if (String(url).includes('/me/player/currently-playing')) return player ? json(playerStatus, player) : json(204, null);
        if (String(url).startsWith('https://lrclib.net/api/get')) return lyrics ? json(200, lyrics) : json(404, {});
        if (String(url).startsWith('https://lrclib.net/api/search')) return json(200, []);
        throw new Error(`unexpected ${url}`);
    };
}

test('the login address asks for the two playback scopes with PKCE and the loopback redirect', async () => {
    settings().music.clientId = 'abc123';
    const url = new URL(await M.loginUrl());
    assert.equal(url.origin + url.pathname, 'https://accounts.spotify.com/authorize');
    assert.equal(url.searchParams.get('redirect_uri'), 'http://127.0.0.1:8765/callback');
    assert.equal(url.searchParams.get('scope'), 'user-read-currently-playing user-read-playback-state');
    assert.equal(url.searchParams.get('code_challenge'), await M.challengeOf(settings().music.login.verifier));
    assert.equal(url.searchParams.get('state'), settings().music.login.state);
});

test('the pasted address gives the code, and a refusal or a missing code says what went wrong', () => {
    assert.deepEqual(M.readPasted('http://127.0.0.1:8765/callback?code=XYZ&state=s1'), { code: 'XYZ', state: 's1' });
    assert.match(M.readPasted('http://127.0.0.1:8765/callback?error=access_denied').error, /not approved/);
    assert.match(M.readPasted('hello').error, /could not find a code/);
});

test('finishing the login saves the token, and an address from an older login is refused', async () => {
    const log = [];
    const state = settings().music.login.state;
    await assert.rejects(M.finishLogin('http://127.0.0.1:8765/callback?code=X&state=old', { fetchImpl: fakeFetch(log) }), /older login/);
    await M.finishLogin(`http://127.0.0.1:8765/callback?code=X&state=${state}`, { fetchImpl: fakeFetch(log) });
    assert.equal(settings().music.token.refresh, 'r1');
    assert.equal(settings().music.login, null);
    assert.ok(M.loggedIn());
});

test('the song and the line playing now come from the timed lyrics', () => {
    const song = M.songOf(PLAYING);
    assert.deepEqual([song.song, song.artist, song.album, song.year], ['Dreams', 'Fleetwood Mac', 'Rumours', '1977']);
    assert.equal(M.lineAt(LYRICS.syncedLyrics, 65000), 'You say you want your freedom');
    assert.equal(M.lineAt(LYRICS.syncedLyrics, 5000), '');
    assert.equal(M.songOf({ ...PLAYING, is_playing: false }), null, 'a paused song is not sent');
});

test('with music on, the reply gets the song, the line playing now, the lyrics and the rule; with it off, nothing', async () => {
    const log = [];
    settings().music.on = true;
    await M.refreshMusic({ fetchImpl: fakeFetch(log) });
    const text = prompts[M.MUSIC_PROMPT_KEY];
    assert.match(text, /Rowan is listening to "Dreams" by Fleetwood Mac, from the album Rumours \(1977\)\. The song started since the last reply\./);
    assert.match(text, /The line playing right now: "You say you want your freedom"/);
    assert.match(text, /Lyrics:\nNow here you go again/);
    assert.ok(text.endsWith(M.musicRule()));
    assert.match(M.musicRule(), /part of the scene.*shape the reply's mood/s);
    assert.match(M.musicRule(), /lyrics.*rhythm.*whether they like it.*fits the scene|lyrics.*rhythm.*fits the scene.*whether they like it/s);
    await M.refreshMusic({ fetchImpl: fakeFetch(log) });
    assert.match(prompts[M.MUSIC_PROMPT_KEY], /already playing at the last reply/);
    assert.equal(log.filter(u => u.startsWith('https://lrclib.net')).length, 1, 'lyrics are looked up once per song');
    settings().music.on = false;
    await M.refreshMusic({ fetchImpl: fakeFetch(log) });
    assert.equal(prompts[M.MUSIC_PROMPT_KEY], '');
});

test('lyrics off sends the song alone, nothing playing sends nothing, and a refused request leaves the prompt empty', async () => {
    settings().music.on = true;
    settings().music.lyrics = false;
    await M.refreshMusic({ fetchImpl: fakeFetch([]) });
    assert.doesNotMatch(prompts[M.MUSIC_PROMPT_KEY], /Lyrics:/);
    settings().music.lyrics = true;
    await M.refreshMusic({ fetchImpl: fakeFetch([], { player: null }) });
    assert.equal(prompts[M.MUSIC_PROMPT_KEY], '');
    await M.refreshMusic({ fetchImpl: fakeFetch([], { playerStatus: 403 }) });
    assert.equal(prompts[M.MUSIC_PROMPT_KEY], '');
    assert.match(M.lastMusic().error, /Premium/);
});

test('the reply written after a check keeps its song and the line playing then, and a user message keeps nothing', async () => {
    settings().music.on = true;
    settings().music.lyrics = true;
    await M.refreshMusic({ fetchImpl: fakeFetch([]) });
    const user = { is_user: true, mes: 'hi' }, reply = { is_user: false, mes: 'hello' };
    assert.equal(M.keepOnReply(user), false);
    assert.equal(M.keepOnReply(reply), true);
    assert.deepEqual(M.songOfReply(reply), { song: 'Dreams', artist: 'Fleetwood Mac', album: 'Rumours', year: '1977', line: 'You say you want your freedom', lyrics: true });
    assert.equal(M.keepOnReply({ is_user: false }), false, 'one check, one reply');
});

test('a quiet background call during the reply keeps the song, and the reply and its swipe both keep it', async () => {
    settings().music.on = true;
    M.startMusic();
    const realFetch = globalThis.fetch;
    globalThis.fetch = fakeFetch([]);
    try {
        await emit('gs', 'normal', {}, false);
        await emit('gs', 'quiet', { quiet_prompt: 'check' }, false);
        assert.match(prompts[M.MUSIC_PROMPT_KEY], /Dreams/, 'a quiet call leaves the prompt in place');
        const reply = { is_user: false, mes: 'hello', swipe_id: 0, swipe_info: [{ extra: {} }] };
        chat.push(reply);
        await emit('mr', 0, 'normal');
        assert.equal(M.songOfReply(reply)?.song, 'Dreams');
        assert.equal(reply.swipe_info[0].extra.ri_music.song, 'Dreams');
        await emit('ge');
        assert.equal(prompts[M.MUSIC_PROMPT_KEY], '');
    } finally { globalThis.fetch = realFetch; }
});

test('long lyrics are cut at a word near the cap', () => {
    const long = Array.from({ length: 800 }, (_, i) => `word${i}`).join(' ');
    const text = M.musicText(M.songOf(PLAYING), { plain: long, synced: '', instrumental: false }, { user: 'Rowan' });
    const lyrics = text.slice(text.indexOf('Lyrics:\n') + 8, text.indexOf('\n[lyrics cut here]'));
    assert.ok(lyrics.length <= M.LYRICS_CAP && /word\d+$/.test(lyrics));
});
