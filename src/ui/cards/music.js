// Music: the song she was playing when this reply was written (src/music.js keeps it on the reply), with the artist,
// the album and the line playing then. The Sent card gets a Music section with what went to the model.
import { h } from '../dom.js';
import { ctx } from '../../st.js';
import { musicRule, songOfReply } from '../../music.js';
import { markBuilt } from '../../cards/catalog.js';
import { icon } from './shared.js';

export const id = 'music';

const messageOf = env => ctx().chat?.[Number(env.view?.id)] || null;
const byLine = song => [song.album, song.year].filter(Boolean).join(', ');

export function render(env) {
    if (!env.on('song')) return null;
    const song = songOfReply(messageOf(env));
    if (!song) return null;
    const from = byLine(song);
    return { first: `"${song.song}", ${song.artist}`, body: () => [
        h('section', { class: 'ri-c-person ri-c-music' },
            h('div', { class: 'ri-c-person-head' }, h('strong', {}, song.song)),
            h('p', { class: 'ri-c-text' }, from ? `${song.artist} · ${from}` : song.artist),
            song.line ? h('p', { class: 'ri-c-text' }, h('em', {}, `"${song.line}"`)) : null)] };
}

/** The Sent card's Music section: the song, whether its lyrics went, and the guidance sent after it. */
export function sentSection(message) {
    const song = songOfReply(message);
    if (!song) return null;
    return () => [h('section', { class: 'ri-c-section ri-c-sent-music' },
        h('h4', { class: 'ri-c-head' }, icon('fa-music'), h('span', {}, 'Music')),
        h('p', { class: 'ri-c-note' }, `"${song.song}" by ${song.artist}${song.album ? `, from ${byLine(song)}` : ''}. ${song.lyrics === false ? 'Sent without lyrics.' : 'Sent with its lyrics.'}${song.line ? ` The line playing then: "${song.line}"` : ''}`),
        h('p', { class: 'ri-c-text' }, musicRule()))];
}

/** The Sent card with the Music section after whatever it already holds. */
export function sentWithMusic(coreRender) {
    return env => {
        const part = coreRender ? coreRender(env) : null;
        const nodes = env.on('sent') ? sentSection(messageOf(env)) : null;
        if (!nodes) return part;
        if (!part) return { first: 'Music', body: nodes };
        return { ...part, body: () => [...[typeof part.body === 'function' ? part.body() : part.body].flat(8).filter(Boolean), ...nodes()] };
    };
}

export function installMusicCard({ register, core }) {
    register(id, env => { try { return render(env); } catch (error) { console.warn('[Roleplay Instructions]', 'Music card', error); return null; } });
    if (core) {
        const before = core('sent');
        const sent = sentWithMusic(before);
        register('sent', env => { try { return sent(env); } catch (error) { console.warn('[Roleplay Instructions]', 'Sent card music', error); return before?.(env) ?? null; } });
    }
    markBuilt('music');
}
