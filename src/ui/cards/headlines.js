// The closed rows of the reply tray (B80). Heather, 1 December, looking at a tray whose rows read "As of reply 2" and
// nothing else: "How did we come to decide that this was really cool and beautiful considering all the example presets
// I've shown you?" Each card now gives its closed row its own most useful headline, read in code from what the chat
// already saved (no model call): the strongest feelings with their meters, the closest relationship shift, the newest
// secret, the active plot thread, the latest story change, who is here with their mood. The layout takes its cue from
// the presets' own trackers: Pura's Director puts the values in each tracker's closed summary, and Deus Ex Machina
// draws bond meters with the change since the last turn.
import { h } from '../dom.js';
import { changeChip, chipList, gauge, meterChip, personChip, unwrap } from '../card-templates.js';
import { KIND_MODULE, speakerColorFor } from '../../v10.js';
import { METERS, liveAxes } from '../../memory/meters.js';
import { ctx, KEY, isReply } from '../../st.js';

const icon = (name, extra = '') => h('i', { class: `fa-solid ${name} ${extra}`.trim(), 'aria-hidden': 'true' });
const words = value => String(value || '').replace(/[-_]+/g, ' ').trim();
const fold = value => String(value ?? '').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const clip = (text, at = 64) => {
    const value = String(text ?? '').replace(/\s+/g, ' ').trim();
    if (value.length <= at) return value;
    const slice = value.slice(0, Math.max(1, at - 1));
    const cut = slice.lastIndexOf(' ');
    const head = (cut >= Math.floor(at * 0.55) ? slice.slice(0, cut) : slice).replace(/[\s,.;:!?-]+$/, '');
    return `${head || slice.trimEnd()}…`;
};
const safeChat = () => { try { return ctx().chat || []; } catch { return []; } };
const BODY = new Set(METERS.filter(m => m.group === 'Body').map(m => m.id));
const meterOf = id => METERS.find(m => m.id === id);

function replyNumber(index, chat) {
    let number = 0;
    for (let at = 1; at <= index && at < chat.length; at++) if (isReply(chat[at])) number++;
    return number;
}

/**
 * The newest saved record of each id among `kinds`, as of chat index `index`: [{ record, at, here }], newest first.
 * Records of a feature that is off or on Theirs are left out, as the cards leave them out.
 */
export function recentRecords(index, kinds, { chat = safeChat(), modules, limit = 24 } = {}) {
    const seen = new Map();
    for (let at = Math.min(index, chat.length - 1); at >= 0 && seen.size < limit; at--) {
        const rec = chat[at]?.extra?.[KEY];
        if (!rec || chat[at].is_user || rec.stateStale) continue;
        for (const record of rec.v10Changes || []) {
            if (!record || !kinds.includes(record.kind) || seen.has(record.id)) continue;
            if (modules && KIND_MODULE[record.kind] && modules[KIND_MODULE[record.kind]] === false) continue;
            seen.set(record.id, { record, at, here: at === index });
        }
    }
    return [...seen.values()];
}

/** The axes of the closest earlier record of the same id, for the change since then. */
function earlierAxes(record, at, chat) {
    for (let i = at - 1; i >= 0; i--) {
        const rec = chat[i]?.extra?.[KEY];
        if (!rec || chat[i].is_user || rec.stateStale) continue;
        const match = (rec.v10Changes || []).find(item => item?.id === record.id && item.kind === record.kind && item.axes);
        if (match) return liveAxes(match.axes);
    }
    return null;
}

const from = (item, chat, index) => item.here ? null : h('span', { class: 'ri-c-source' }, `reply ${replyNumber(item.at, chat)}`);
const name = record => record.subject || words(record.id);

/** The strongest meters of one emotion record: [{ id, label, value, delta }], highest first. */
export function strongest(record, { at, chat = safeChat(), count = 3 } = {}) {
    const live = liveAxes(record.axes) || {};
    const before = earlierAxes(record, at ?? chat.length, chat) || {};
    const list = Object.entries(live).filter(([id, value]) => meterOf(id) && Number.isInteger(value) && value > 0)
        .map(([id, value]) => ({ id, label: meterOf(id).label, value, delta: Number.isInteger(before[id]) ? value - before[id] : 0 }))
        .sort((a, b) => b.value - a.value || Math.abs(b.delta) - Math.abs(a.delta));
    return list.slice(0, count);
}

/** The cast shows recorded scores, including zero. Only a change on this reply earns a delta. */
export function castMeters(index, { chat = safeChat(), modules, people }) {
    const values = new Map();
    const wanted = new Set(people.map(person => fold(person.name)));
    if (modules?.emotions === false) return values;
    for (let at = Math.min(index, chat.length - 1); at >= 0 && wanted.size; at--) {
        const rec = chat[at]?.extra?.[KEY];
        if (!rec || chat[at].is_user || rec.stateStale) continue;
        for (const record of rec.v10Changes || []) {
            if (record?.kind !== 'emotion' || !record.axes) continue;
            const key = fold(name(record));
            if (!wanted.delete(key)) continue;
            const axes = liveAxes(record.axes);
            const before = at === index ? earlierAxes(record, at, chat) : null;
            const meters = METERS.filter(meter => Number.isInteger(axes[meter.id])).map(({ id, label }) => ({
                id, label, value: axes[id], delta: Number.isInteger(before?.[id]) ? axes[id] - before[id] : null,
            }));
            values.set(key, meters);
        }
    }
    return values;
}

// ---------- each card's headline ----------

/** Emotions: up to two people with their strongest feelings as meters. */
export function emotionsHeadline(index, { modules, chat = safeChat() } = {}) {
    const items = recentRecords(index, ['emotion'], { chat, modules }).sort((a, b) => Number(b.here) - Number(a.here));
    const people = items.map(item => ({ item, top: strongest(item.record, { at: item.at, chat, count: 3 }) })).filter(p => p.top.length).slice(0, 2);
    if (!people.length) return null;
    const text = people.map(p => `${name(p.item.record)}: ${p.top.map(m => `${m.label} ${m.value}`).join(', ')}`).join('; ');
    const nodes = () => people.map(p => h('span', { class: 'ri-h-group' }, h('span', { class: 'ri-h-who' }, h('strong', { class: 'ri-h-name' }, name(p.item.record)), from(p.item, chat, index)),
        h('span', { class: 'ri-h-meters' }, p.top.map(m => meterChip(m.label, m.value, { delta: m.delta, tone: BODY.has(m.id) ? 2 : undefined })))));
    return { text, nodes };
}

/** Relationships: the pair whose closeness moved most this reply, else the newest pair, with its gauge and reason. */
export function relationshipsHeadline(index, { modules, tracker, on = () => true, chat = safeChat() } = {}) {
    const items = recentRecords(index, ['relationship'], { chat, modules });
    const pairs = items.map(item => {
        const record = item.record;
        const pair = [name(record), record.other || record.target].filter(Boolean).join(' → ');
        const tracked = (Array.isArray(tracker) ? tracker : []).find(entry => fold(entry.pair || entry.name) === fold(pair)) || {};
        // A field switched off in the card's settings stays out of the row as it stays out of the card.
        const level = on('level') ? Number(unwrap(tracked.level ?? record.level).value) : NaN;
        const delta = on('change') ? Number(tracked.change?.delta ?? tracked.delta ?? record.change?.delta) || 0 : 0;
        const reason = on('change') ? tracked.change?.reason ?? tracked.reason ?? record.change?.reason ?? '' : '';
        return { item, pair, level, delta: item.here ? delta : 0, reason: item.here ? reason : '', text: record.text };
    });
    const lead = [...pairs].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || Number(b.item.here) - Number(a.item.here))[0];
    if (!lead) return null;
    const text = [lead.pair, Number.isFinite(lead.level) ? `closeness ${lead.level}` : '', lead.delta ? `${lead.delta > 0 ? '+' : '−'}${Math.abs(lead.delta)}` : '', lead.reason].filter(Boolean).join(' · ');
    const nodes = () => [h('strong', { class: 'ri-h-name' }, lead.pair),
        Number.isFinite(lead.level) ? gauge(lead.level, { label: 'Closeness' }) : null,
        lead.delta ? changeChip(lead.delta) : null,
        lead.reason ? h('span', { class: 'ri-h-note' }, clip(lead.reason, 60)) : (!Number.isFinite(lead.level) && lead.text ? h('span', { class: 'ri-h-note' }, clip(lead.text, 70)) : null),
        from(lead.item, chat, index)];
    return { text, nodes };
}

/** Knowledge and secrets: the newest secret learned this reply, else the newest thing someone came to know. */
export function knowledgeHeadline(index, { modules, secrets = [], chat = safeChat() } = {}) {
    const secret = secrets.find(item => item?.text);
    if (secret) {
        return { text: `Secret: ${secret.text}`, nodes: () => [icon('fa-user-secret', 'ri-h-icon'), h('span', { class: 'ri-h-text' }, clip(secret.text, 90)),
            secret.owner ? chipList([{ text: `kept by ${secret.owner}` }]) : null] };
    }
    const item = recentRecords(index, ['knowledge'], { chat, modules })[0];
    if (!item) return null;
    const record = item.record;
    return { text: `${name(record)}: ${record.text || ''}`.trim(), nodes: () => [icon('fa-eye', 'ri-h-icon'), h('strong', { class: 'ri-h-name' }, name(record)),
        h('span', { class: 'ri-h-text' }, clip(record.text || words(record.id), 80)), from(item, chat, index)] };
}

const OPEN = record => !['done', 'resolved', 'failed', 'retired'].includes(record?.status);

/** Plot: the active thread, newest first: a thread record of the memory fold, else an older plot record still open. */
export function plotHeadline(index, { modules, threads = [], chat = safeChat() } = {}) {
    const thread = [...threads].reverse().find(OPEN);
    if (thread) {
        const text = String(thread.text || thread.subject || '').split('|')[0].trim();
        return { text, nodes: () => [icon('fa-circle-dot', 'ri-h-icon'), h('span', { class: 'ri-h-text' }, clip(text, 90)),
            thread.threadType && thread.threadType !== 'Open' ? chipList([{ text: thread.threadType }]) : null] };
    }
    const item = recentRecords(index, ['arc', 'event', 'agenda', 'seed'], { chat, modules }).find(entry => OPEN(entry.record));
    if (!item) return null;
    const record = item.record;
    const text = record.text || words(record.id);
    return { text, nodes: () => [icon(record.kind === 'arc' ? 'fa-scroll' : 'fa-circle-dot', 'ri-h-icon'), h('span', { class: 'ri-h-text' }, clip(text, 90)),
        record.subject ? h('span', { class: 'ri-h-note' }, record.subject) : null, from(item, chat, index)] };
}

/** Story changes: what this reply filed, else the newest fact on record and the reply it came from. */
export function changesHeadline(index, { modules, filed = [], memory = [], chat = safeChat() } = {}) {
    // The newest change to the story itself (a fact, an event, a thread), else the newest record of any kind.
    const STORY = ['fact', 'event', 'arc', 'agenda', 'seed', 'knowledge', 'relationship'];
    const rank = record => { const at = STORY.indexOf(record.kind); return at < 0 ? STORY.length : at; };
    const mine = [...filed].reverse().sort((a, b) => rank(a) - rank(b))[0];
    if (mine) {
        const text = mine.text || mine.subject || words(mine.id);
        return { text, nodes: () => [icon('fa-pen-to-square', 'ri-h-icon'), h('span', { class: 'ri-h-text' }, clip(text, 90)),
            filed.length > 1 ? chipList([{ text: `+${filed.length - 1} more` }]) : null] };
    }
    if (memory[0]) return { text: memory[0].label, nodes: () => [icon('fa-pen-to-square', 'ri-h-icon'), h('span', { class: 'ri-h-text' }, clip(memory[0].label, 90))] };
    const item = recentRecords(index, ['fact'], { chat, modules })[0];
    if (!item) return null;
    const text = item.record.text || words(item.record.id);
    return { text, nodes: () => [icon('fa-thumbtack', 'ri-h-icon'), h('span', { class: 'ri-h-text' }, clip(text, 90)), from(item, chat, index)] };
}

/** Characters: who is here, each with a short mood (heart, else what they are doing, else their strongest feeling). */
export function charactersHeadline(index, { people = [], avatarOf = () => '', modules, chat = safeChat() } = {}) {
    if (!people.length) return null;
    const feelings = new Map(recentRecords(index, ['emotion'], { chat, modules }).map(item => [fold(name(item.record)), strongest(item.record, { at: item.at, chat, count: 1 })[0]]));
    const shown = people.slice(0, 3).map(person => {
        const field = value => unwrap(value).value;
        const top = feelings.get(fold(person.name));
        const mood = clip(field(person.fields?.heart) || field(person.tracked?.heart) || field(person.tracked?.doing) || (top ? `${top.label.toLowerCase()} ${top.value}` : ''), 32);
        return { name: person.name, mood };
    });
    const more = people.length - shown.length;
    const text = shown.map(p => p.mood ? `${p.name} (${p.mood})` : p.name).join(', ') + (more > 0 ? ` +${more}` : '');
    return { text, nodes: () => [...shown.map(p => personChip(p.name, p.mood, avatarOf(p.name), speakerColorFor(p.name))), more > 0 ? h('span', { class: 'ri-h-note' }, `+${more}`) : null] };
}

/** World Info: the count and the first entries as chips. */
export function loreHeadline(titles = []) {
    if (!titles.length) return null;
    const text = `${titles.length} ${titles.length === 1 ? 'entry' : 'entries'}: ${titles.join(', ')}`;
    return { text, nodes: () => [chipList([{ text: `${titles.length} ${titles.length === 1 ? 'entry' : 'entries'}`, tone: 'mint' },
        ...titles.slice(0, 3).map(title => clip(title, 28)), titles.length > 3 ? `+${titles.length - 3}` : ''].filter(Boolean))] };
}
