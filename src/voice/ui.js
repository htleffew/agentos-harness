// V1, the parts she touches: a Read aloud entry in SillyTavern's message menu on every AI reply (beside What was sent),
// and the Voices page under Story, Characters, where each character and her persona get a cloned voice. The page records
// a clip with the phone's microphone or takes an uploaded one, checks it in code (length, level, clipping, noise and
// silence), trims it, sends it to the desktop as that character's reference and plays a short test line so her ear
// decides; Record again redoes it. V2: Delivery folds open for Expressiveness, Steadiness and Pace (delivery.js), each
// with a test line, an A/B against her default settings and saved presets; Read aloud also opens the Play sheet.
import { h, button, field, section, toggle } from '../ui/dom.js';
import { registerPage } from '../ui/page-registry.js';
import { ctx, isReply, on, toast } from '../st.js';
import { voiceUrlProblem } from '../routing.js';
import { RATE, checkClip, mixDown, resample, wavBytes } from './audio.js';
import { addVoice, forgetReach, probe, readingMode, removeVoice, saveVoiceSettings, voiceSettings } from './client.js';
import { audioContext, castFor, dropReply, onVoiceState, playSample, readReply } from './player.js';
import { seedFor } from './text.js';
import { DELIVERY_DEFAULT, SLIDERS, TEST_LINES, deliveryOf, deliveryWords, isDefault, knobsFor, listPresets, removePreset, savePreset } from './delivery.js';
import { openPlaySheet } from './play-sheet.js';

export const PAGE_ID = 'voices';
export const TEST_LINE = 'The rain had stopped by the time we reached the gate, and nobody said a word for a long while.';
export const RECORD_LIMIT_S = 16;
const BUTTON = 'ri-voice-button';
const ICON = { idle: 'fa-volume-high', busy: 'fa-stop', failed: 'fa-volume-xmark' };

/** The server's name for a cast member's voice: kind, name and a short mark of the key, so two Mira cards differ. */
export function serverVoiceName(member) {
    const slug = String(member.name || 'voice').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'voice';
    return `ri-${member.kind === 'persona' ? 'persona' : 'char'}-${slug}-${seedFor(member.key).toString(36).slice(0, 5)}`;
}

// The Read aloud entry. Its own class keeps it out of message-menu.js, which redraws only its own entries.
function entryNode() {
    const node = document.createElement('div');
    node.className = `mes_button fa-solid ${ICON.idle} ${BUTTON}`;
    node.title = 'Read aloud';
    node.setAttribute('role', 'button');
    node.setAttribute('tabindex', '0');
    node.setAttribute('aria-label', 'Read aloud');
    return node;
}

/** Every AI reply gets Read aloud once a desktop voice address is saved. */
export function refreshVoiceButtons(doc = document) {
    const chat = ctx().chat || [];
    const ready = !!voiceSettings().url;
    for (const node of doc.querySelectorAll('#chat .mes[mesid]')) {
        const holder = node.querySelector('.extraMesButtons');
        if (!holder) continue;
        const message = chat[Number(node.getAttribute('mesid'))];
        const want = ready && isReply(message) && !message.is_system;
        const have = holder.querySelector(`:scope > .${BUTTON}`);
        if (want && !have) holder.append(entryNode());
        if (!want && have) have.remove();
    }
}

const elapsed = new Map();
const notes = new Map();
function showState({ mesId, status, reason }) {
    const control = document.querySelector(`#chat .mes[mesid="${mesId}"] .${BUTTON}`);
    clearInterval(elapsed.get(mesId));
    elapsed.delete(mesId);
    if (!control) return;
    const busy = status === 'rendering' || status === 'playing';
    control.classList.remove(ICON.idle, ICON.busy, ICON.failed);
    control.classList.add(busy ? ICON.busy : status === 'failed' ? ICON.failed : ICON.idle);
    const label = busy ? 'Stop reading' : status === 'failed' ? `Read aloud. The last try failed: ${reason}` : 'Read aloud';
    control.setAttribute('aria-label', label);
    control.title = label;
    control.dataset.riVoice = status;
    control.removeAttribute('data-ri-elapsed');
    // Past ten seconds without sound the entry shows how long it has waited (mobile standard, loading lifecycle).
    if (status === 'rendering') {
        const started = Date.now();
        const tick = setInterval(() => {
            // The entry left the chat (another chat, or its reply deleted): stop ticking and forget it.
            if (!control.isConnected) { clearInterval(tick); if (elapsed.get(mesId) === tick) elapsed.delete(mesId); return; }
            const seconds = Math.round((Date.now() - started) / 1000);
            if (seconds >= 10) { control.dataset.riElapsed = `${seconds} s`; control.title = `Stop reading (${seconds} s)`; }
        }, 1000);
        elapsed.set(mesId, tick);
    }
    live(status === 'failed' ? reason : status === 'playing' ? 'Reading aloud.' : status === 'done' ? 'Finished reading.' : '');
}

function live(text) {
    let region = document.getElementById('ri-voice-live');
    if (!region) {
        region = h('div', { id: 'ri-voice-live', class: 'ri-visually-hidden', role: 'status', 'aria-live': 'polite' });
        document.body.append(region);
    }
    if (text) region.textContent = text;
}

function tapped(event) {
    const control = event.target.closest?.(`.${BUTTON}`);
    if (!control) return;
    if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    event.stopPropagation();
    const id = Number(control.closest('.mes')?.getAttribute('mesid'));
    if (!Number.isInteger(id)) return;
    openPlaySheet(id, { returnFocus: control });
    readReply(id).catch(error => toast('error', String(error?.message || error)));
}

// The Voices page.

async function decodeRecording(blob) {
    const context = audioContext();
    if (!context) throw new Error('This browser cannot decode audio.');
    const decoded = await context.decodeAudioData(await blob.arrayBuffer());
    const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i));
    return resample(mixDown(channels), decoded.sampleRate, RATE);
}

/** Check a recording, send it to the desktop as this member's voice, save it and play the test line. */
export async function acceptRecording(member, samples, { fetcher, play = true } = {}) {
    const result = checkClip(samples, RATE);
    if (!result.ok) return { ok: false, result };
    const saved = await addVoice(serverVoiceName(member), wavBytes(result.clip, RATE), { fetcher });
    const voices = voiceSettings().voices;
    const before = voices[member.key];
    voices[member.key] = { id: saved.voice_id, name: member.name, kind: member.kind, seconds: result.kept, speech: result.speechSeconds,
        at: new Date().toISOString(), delivery: deliveryOf(before) };
    saveVoiceSettings();
    let sample = null;
    if (play) sample = await playSample({ text: TEST_LINE, voice: saved.voice_id, delivery: voices[member.key].delivery, fetcher }).catch(error => ({ error }));
    return { ok: true, result, voice: voices[member.key], sample };
}

const day = iso => { try { return new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; } };

function memberCard(member, main, redraw) {
    const voices = voiceSettings().voices;
    const saved = voices[member.key];
    const message = h('div', { class: 'ri-help ri-voice-result', role: 'status', 'aria-live': 'polite' });
    // The last message on a card outlives the redraw that follows a saved or removed voice.
    const say = (text, problems = [], alert = false) => {
        notes.set(member.key, { text, problems, alert });
        message.setAttribute('role', alert ? 'alert' : 'status');
        message.replaceChildren(h('p', {}, text), problems.length ? h('ul', {}, problems.map(p => h('li', {}, p))) : '');
    };
    if (notes.has(member.key)) { const note = notes.get(member.key); say(note.text, note.problems, note.alert); }
    const fallback = member.key === main?.key || !voices[main?.key]?.id ? 'the built-in voice' : `${main.name}'s voice`;
    const status = saved?.id ? `Voice from a ${saved.seconds} s clip, saved ${day(saved.at)}.` :
        ['No voice yet.', h('span', { 'data-ri-voice-lines-only': '' }, ` Their lines are read in ${fallback}.`)];
    const handle = async (samples, label) => {
        say(`Checking the ${label}...`);
        try {
            const out = await acceptRecording(member, samples);
            if (!out.ok) { say('Not used. Fix this and record again:', out.result.problems, true); return; }
            const cut = out.result.cutTo ? ` Kept the first ${out.result.cutTo} s.` : '';
            say(`Saved: a ${out.result.kept} s clip, the speech ${out.result.snrDb} dB above the background.${cut} ${out.sample?.error ? `The test line did not play: ${out.sample.error.message}` : 'The test line played; record again if it does not sound right.'}`);
            redraw();
        } catch (error) { say(String(error?.message || error), [], true); }
    };
    // Recording: the phone's microphone with its processing off, stopped by a second tap or after 16 s.
    let recorder = null, timer = null;
    const record = button('Record', async () => {
        if (recorder) { recorder.stop(); return; }
        let stream;
        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
        } catch (error) { say(`The microphone did not open: ${error?.message || error}. Upload a clip instead.`, [], true); return; }
        const chunks = [];
        recorder = new MediaRecorder(stream);
        recorder.ondataavailable = event => event.data?.size && chunks.push(event.data);
        recorder.onstop = async () => {
            clearInterval(timer);
            for (const track of stream.getTracks()) track.stop();
            recorder = null;
            record.textContent = 'Record again';
            record.setAttribute('aria-pressed', 'false');
            try { await handle(await decodeRecording(new Blob(chunks, { type: chunks[0]?.type || 'audio/webm' })), 'recording'); }
            catch (error) { say(`The recording could not be read: ${error?.message || error}`, [], true); }
        };
        const started = Date.now();
        recorder.start();
        record.setAttribute('aria-pressed', 'true');
        record.textContent = 'Stop recording, 0 s';
        say('Recording. Read in the character\'s own register for 10 to 15 seconds, then tap Stop.');
        timer = setInterval(() => {
            const seconds = Math.floor((Date.now() - started) / 1000);
            record.textContent = `Stop recording, ${seconds} s`;
            if (seconds >= RECORD_LIMIT_S && recorder?.state === 'recording') recorder.stop();
        }, 250);
    });
    record.classList.add('ri-voice-record');
    if (saved?.id) record.textContent = 'Record again';
    const file = h('input', { type: 'file', accept: 'audio/*', class: 'ri-voice-file', 'aria-label': `Upload a clip for ${member.name}`,
        onchange: async () => {
            const chosen = file.files?.[0];
            file.value = '';
            if (!chosen) return;
            try { await handle(await decodeRecording(chosen), 'clip'); }
            catch (error) { say(`That file could not be read as audio: ${error?.message || error}`, [], true); }
        } });
    const upload = h('label', { class: 'ri-btn ri-voice-upload' }, 'Upload a clip', file);
    const row = h('div', { class: 'ri-voice-actions' }, record, upload);
    let delivery = null;
    if (saved?.id) {
        row.append(button('Play test line', async () => {
            say('Rendering the test line on the desktop...');
            try { const out = await playSample({ text: TEST_LINE, voice: saved.id, delivery: deliveryOf(saved) }); say(`Played ${out.seconds.toFixed(1)} s, seed ${out.info.seed}.`); }
            catch (error) { say(String(error?.message || error)); }
        }), button('Remove', async () => {
            try { await removeVoice(saved.id); } catch (error) { toast('warning', `The desktop kept the clip: ${error?.message || error}`); }
            delete voiceSettings().voices[member.key];
            saveVoiceSettings();
            redraw();
        }, { kind: 'danger' }));
        delivery = deliveryFold(member, saved, say);
    }
    return h('div', { class: 'ri-card ri-voice-card', 'data-ri-voice-member': member.key },
        h('div', { class: 'ri-section-title' }, member.name, ' ', h('span', { class: 'ri-chip' }, member.kind === 'persona' ? 'Your persona' : 'Character')),
        h('p', { class: 'ri-help ri-voice-status' }, status), row, message, delivery);
}

const sendsWords = knobs => `Sends exaggeration ${knobs.exaggeration}, cfg_weight ${knobs.cfg_weight}, temperature ${knobs.temperature}; never a speed value.`;

/**
 * Delivery (V2): Expressiveness, Steadiness and Pace over her default settings, each with its own test line, an A/B
 * of the card's test line, and presets she saves and reuses. Every change saves at once; no speed control exists.
 */
function deliveryFold(member, saved, say) {
    const delivery = deliveryOf(saved);
    const save = () => { voiceSettings().voices[member.key].delivery = { ...delivery }; saveVoiceSettings(); };
    const body = h('div', { class: 'ri-fold-body' });
    const play = async (label, text, use) => {
        say(`Rendering ${label} on the desktop...`);
        try {
            const out = await playSample({ text, voice: saved.id, delivery: use });
            say(`${label}: played ${out.seconds.toFixed(1)} s, seed ${out.info?.seed}. ${sendsWords(out.knobs)}`);
        } catch (error) { say(String(error?.message || error)); }
    };
    const draw = () => {
        const sends = h('p', { class: 'ri-help ri-voice-sends' }, sendsWords(knobsFor(delivery)));
        const rows = Object.entries(SLIDERS).map(([name, spec]) => {
            const value = h('span', { class: 'ri-voice-value', 'data-ri-value': name }, spec.words(delivery[name]));
            const range = h('input', { type: 'range', class: 'ri-voice-range', min: spec.min, max: spec.max, step: spec.step, value: delivery[name],
                'aria-label': spec.label, 'data-ri-slider': name, 'aria-valuetext': spec.words(delivery[name]),
                oninput: () => {
                    delivery[name] = Math.round(Number(range.value) * 100) / 100;
                    value.textContent = spec.words(delivery[name]);
                    range.setAttribute('aria-valuetext', value.textContent);
                    sends.textContent = sendsWords(knobsFor(delivery));
                    save();
                } });
            const hear = button('Hear it', () => play(`${spec.label}, ${spec.words(delivery[name]).toLowerCase()}`, TEST_LINES[name], { ...delivery }));
            hear.setAttribute('aria-label', `Hear ${spec.label.toLowerCase()} on its test line`);
            hear.dataset.riHear = name;
            return field(spec.label, spec.help, range, value, hear);
        });
        const config = voiceSettings();
        const presets = listPresets(config);
        const choice = h('select', { class: 'ri-input ri-voice-preset', 'aria-label': 'Saved presets' },
            presets.length ? presets.map(preset => h('option', { value: preset.name }, `${preset.name}: ${deliveryWords(preset)}`)) : h('option', { value: '' }, 'No presets saved yet'));
        const name = h('input', { type: 'text', class: 'ri-input ri-voice-preset-name', placeholder: 'Hale, angry', maxLength: 60, 'aria-label': 'Preset name', autocomplete: 'off' });
        const use = button('Use preset', () => {
            const preset = presets.find(item => item.name === choice.value);
            if (!preset) return;
            for (const key of Object.keys(DELIVERY_DEFAULT)) delivery[key] = preset[key];
            save();
            say(`${member.name} now speaks with ${preset.name}: ${deliveryWords(delivery)}.`);
            draw();
        });
        const remove = button('Delete preset', () => {
            if (!choice.value) return;
            removePreset(config, choice.value);
            saveVoiceSettings();
            say(`Deleted the preset ${choice.value}.`);
            draw();
        }, { kind: 'danger' });
        use.disabled = remove.disabled = !presets.length;
        const store = button('Save as preset', () => {
            const problem = savePreset(config, name.value, delivery);
            if (problem) { say(problem, [], true); return; }
            saveVoiceSettings();
            say(`Saved the preset ${name.value.replace(/\s+/g, ' ').trim()}. Any card can use it.`);
            draw();
        });
        body.replaceChildren(
            h('p', { class: 'ri-help' }, 'Each slider has a test line; Hear it plays it in this voice with the sliders as they stand. Speed is not offered: it distorted the voice, so Pace moves the voice model\'s pacing and the pauses between lines instead.'),
            ...rows, sends,
            h('p', { class: 'ri-help' }, 'A plays the card\'s test line with the default delivery, B with these. Both use 24 vocoder steps, the tone-match EQ and the same seed, so only the sliders differ.'),
            h('div', { class: 'ri-voice-actions' },
                button('A: Default delivery', () => play('A, default delivery', TEST_LINE, null)),
                button('B: these settings', () => play('B, these settings', TEST_LINE, { ...delivery })),
                button('Reset to default delivery', () => { Object.assign(delivery, DELIVERY_DEFAULT); save(); say('Reset to the default delivery.'); draw(); })),
            field('Presets', 'Save these settings under a name and use them on any card.', choice),
            h('div', { class: 'ri-voice-actions' }, use, remove),
            field('Preset name', '', name),
            h('div', { class: 'ri-voice-actions' }, store));
    };
    draw();
    const summary = isDefault(delivery) ? 'Delivery: Default' : `Delivery: ${deliveryWords(delivery)}`;
    // Presets saved on another card appear when this fold opens.
    return h('details', { class: 'ri-fold ri-voice-delivery', 'data-ri-voice-lines-only': '', ontoggle: event => { if (event.target.open) draw(); } },
        h('summary', { class: 'ri-fold-head' }, summary), body);
}

export function renderVoicesPage(body) {
    const draw = () => {
        const config = voiceSettings();
        const host = ctx();
        const choices = [
            ['whole', 'Read the whole reply in the voice of the character who replied'],
            ['lines', "Read line by line in each speaker's voice"],
        ].map(([value, label]) => {
            const choice = h('input', { type: 'radio', name: 'ri-voice-reading', value, onclick: () => {
                if (config.readingMode !== value) saveVoiceSettings({ readingMode: value });
                syncMode();
            } });
            return { choice, label: h('label', { class: 'ri-vpick ri-voice-reading-choice' }, choice, h('span', {}, label)) };
        });
        const wholeNote = h('p', { class: 'ri-help' }, 'Whole replies use one voice, so delivery sliders, line checks and other speakers\' voices apply only when reading line by line.');
        const syncMode = () => {
            const mode = readingMode();
            for (const { choice } of choices) choice.checked = choice.value === mode;
            for (const control of page.querySelectorAll('[data-ri-voice-lines-only]')) control.hidden = mode === 'whole';
            wholeNote.hidden = mode !== 'whole';
        };
        const urlProblem = h('p', { class: 'ri-help ri-voice-url-problem', role: 'alert' }, config.url ? voiceUrlProblem(config.url) : '');
        const url = h('input', { type: 'url', class: 'ri-input', value: config.url || '', placeholder: 'http://100.x.y.z:8125', autocomplete: 'off', inputMode: 'url',
            onchange: () => {
                const value = url.value.trim();
                const problem = value ? voiceUrlProblem(value) : '';
                urlProblem.textContent = problem;
                if (problem) return;
                saveVoiceSettings({ url: value });
                forgetReach();
                syncMode();
                refreshVoiceButtons();
            } });
        const key = h('input', { type: 'password', class: 'ri-input', value: config.key || '', autocomplete: 'off',
            onchange: () => { saveVoiceSettings({ key: key.value.trim() }); forgetReach(); syncMode(); } });
        const status = h('p', { class: 'ri-help ri-voice-probe', role: 'status', 'aria-live': 'polite' });
        const test = button('Test the connection', async () => {
            status.textContent = 'Checking the desktop voice...';
            const out = await probe().catch(error => ({ ok: false, reason: String(error?.message || error) }));
            syncMode();
            if (!out.ok) { status.textContent = out.reason; return; }
            if (out.status?.engine === 'voxcpm2' || out.status?.engine === 'higgs') {
                status.textContent = `Connected to ${out.status.engine === 'voxcpm2' ? 'VoxCPM2' : 'Higgs'}${out.mode === 'proxy' ? ' through SillyTavern\'s proxy' : ''}.`;
                return;
            }
            const d = out.status?.defaults || {};
            status.textContent = `Connected ${out.mode === 'proxy' ? 'through SillyTavern\'s proxy' : 'directly'}. Defaults: expressiveness ${d.exaggeration}, closeness ${d.cfg_weight}, variety ${d.temperature}, ${d.steps} vocoder steps${out.status?.eq ? ', tone-match EQ' : ''}. Line check ${out.status?.check ? 'available' : 'not installed on the desktop'}.`;
        });
        const desktop = section('Desktop voice',
            h('p', { class: 'ri-help' }, 'Your desktop makes the audio and sends it to this device over Tailscale. Enter your desktop\'s Tailscale address (100.x.x.x), the voice server\'s port and the key from the .key file beside the server.'),
            field('Address', '', url), urlProblem, field('Key', '', key),
            h('div', { role: 'radiogroup', 'aria-label': 'How to read replies' },
                h('div', { class: 'ri-label' }, 'How to read replies'), choices.map(({ label }) => label)), wholeNote,
            h('div', { 'data-ri-voice-lines-only': '' },
                field('Check each line by transcription', 'The desktop transcribes each line and renders it again with a new seed when the words differ. Names are listed in the receipt for your ear.',
                    toggle(config.verify !== false, value => saveVoiceSettings({ verify: !!value }), 'Check each line by transcription')),
                field('More feeling on exclaimed and shouted lines', 'Off by default. A line with an exclamation or a word in capitals, or a quote the narration says was shouted, yelled or snapped, gets a little more expressiveness for that line only. Decided here in code; the receipt names each lift.',
                    toggle(config.lift === true, value => saveVoiceSettings({ lift: !!value }), 'More feeling on exclaimed and shouted lines'))),
            h('div', { class: 'ri-voice-actions' }, test), status);
        const chatOpen = host.characterId !== undefined && host.characterId !== null || host.groupId;
        const { cast, main } = castFor({ name: host.name2 }, host);
        const members = chatOpen ? cast : cast.filter(member => member.kind === 'persona');
        const cards = section('Voices in this chat',
            h('p', { class: 'ri-help' }, 'Record or upload 10 to 15 seconds of clean speech for each voice. You can find Read aloud in each reply\'s message menu.',
                h('span', { 'data-ri-voice-lines-only': '' }, ' Reading line by line plays the words in double quotes in each speaker\'s voice.')),
            config.url ? null : h('p', { class: 'ri-help' }, 'Save the desktop voice address first; recordings are checked here and kept on the desktop.'),
            members.length ? members.map(member => memberCard(member, main, () => page.replaceWith(draw()))) : h('p', { class: 'ri-help' }, 'Open a chat to give its characters a voice.'));
        const page = h('div', { class: 'ri-voice-page', id: 'ri-voice-page' }, desktop, cards);
        syncMode();
        return page;
    };
    body.append(draw());
}

let mounted = false;
/** Register the page, the message menu entry and the cache drops. Called once when the extension loads. */
export function mountVoice() {
    if (mounted || !globalThis.SillyTavern?.getContext) return;
    mounted = true;
    if (!document.getElementById('ri-voice-css')) document.head.append(h('link', { rel: 'stylesheet', id: 'ri-voice-css', href: new URL('./voice.css', import.meta.url).href }));
    registerPage({ id: PAGE_ID, group: 'story', tab: 'characters', label: 'Voices', withoutChat: true,
        help: 'Connect a desktop speech service, choose how it reads replies, and record a voice for each character or persona.',
        aliases: 'voice voices read aloud speech speak tts clone cloned record microphone clip chatterbox audio listen desktop tailscale', render: renderVoicesPage });
    document.addEventListener('click', tapped, true);
    document.addEventListener('keydown', tapped, true);
    onVoiceState(showState);
    let buttonsTimer = 0;
    const refreshButtonsSoon = () => { clearTimeout(buttonsTimer); buttonsTimer = setTimeout(() => refreshVoiceButtons(), 60); };
    for (const name of ['CHARACTER_MESSAGE_RENDERED', 'MORE_MESSAGES_LOADED', 'CHAT_CHANGED']) on(name, refreshButtonsSoon);
    for (const name of ['MESSAGE_SWIPED', 'MESSAGE_EDITED', 'MESSAGE_UPDATED']) on(name, id => dropReply(Number.isInteger(Number(id)) ? Number(id) : undefined));
    on('MESSAGE_DELETED', () => dropReply());
    // A chat change ends every wait and drops the notes left by the chat that closed.
    on('CHAT_CHANGED', () => { for (const tick of elapsed.values()) clearInterval(tick); elapsed.clear(); notes.clear(); dropReply(); });
    setTimeout(() => refreshVoiceButtons(), 300);
}
try { mountVoice(); } catch (error) { console.warn('Roleplay Instructions could not add Voices.', error); }
