// Music: the song she was playing when this reply was written (src/music.js keeps it on the reply), with the artist,
// the album and the line playing then.
import { h } from '../dom.js';
import { ctx } from '../../st.js';
import { songOfReply } from '../../music.js';
import { markBuilt } from '../../cards/catalog.js';

export const id = 'music';

export function render(env) {
    if (!env.on('song')) return null;
    const song = songOfReply(ctx().chat?.[Number(env.view?.id)]);
    if (!song) return null;
    const from = [song.album, song.year].filter(Boolean).join(', ');
    return { first: `"${song.song}", ${song.artist}`, body: () => [
        h('section', { class: 'ri-c-person ri-c-music' },
            h('div', { class: 'ri-c-person-head' }, h('strong', {}, song.song)),
            h('p', { class: 'ri-c-text' }, from ? `${song.artist} · ${from}` : song.artist),
            song.line ? h('p', { class: 'ri-c-text' }, h('em', {}, `"${song.line}"`)) : null)] };
}

export function installMusicCard({ register }) {
    register(id, env => { try { return render(env); } catch (error) { console.warn('[Roleplay Instructions]', 'Music card', error); return null; } });
    markBuilt('music');
}
