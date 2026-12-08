// Characters, Conditions (DESIGN 6.2, from Pura's Status and Conditions Tracker): each character's conditions with a
// severity mark, a Font Awesome icon and the word (mild, moderate, severe), so colour is never the only signal.
// Capture writes "sprained ankle (moderate); fever (mild)" per character.
import { h } from '../dom.js';
import { row, rows, severityMark, unwrap } from '../card-templates.js';
import { itemsOf, pick, present, replyNumberAt, section, trackerOf } from './shared.js';

export const id = 'characters';

const LEVELS = [[/sever|critical|grave|serious|heavy/i, 'severe'], [/moderate|medium|significant/i, 'moderate'], [/mild|minor|slight|light/i, 'mild']];
const levelOf = text => LEVELS.find(([pattern]) => pattern.test(text || ''))?.[1] || '';

/** One condition: { text, level }. */
export function readCondition(item) {
    if (typeof item === 'object') return { text: pick(item, 'condition', 'text', 'name'), level: levelOf(pick(item, 'severity', 'level')) };
    const bracket = /^(.*?)\s*[([]\s*([^)\]]{3,20})\s*[)\]]\s*$/.exec(item);
    if (bracket && levelOf(bracket[2])) return { text: bracket[1].trim(), level: levelOf(bracket[2]) };
    const lead = /^(mild|moderate|severe)\s*[:,-]\s*(.+)$/i.exec(item);
    if (lead) return { text: lead[2].trim(), level: lead[1].toLowerCase() };
    return { text: String(item).trim(), level: '' };
}

export function extend(env) {
    const showConditions = env.on('conditions');
    const showRecovery = env.on('recovery');
    const showNeeds = env.on('needs');
    if (!showConditions && !showRecovery && !showNeeds) return null;
    const current = replyNumberAt(env.id);
    const raw = Array.isArray(trackerOf(env.view.rec, 'characters')) ? trackerOf(env.view.rec, 'characters') : [];
    const people = raw
        .filter(item => item && typeof item === 'object' && String(item.name ?? '').trim())
        .map(item => {
            const cond = showConditions ? unwrap(item.conditions) : { value: '', from: null };
            const rec = showRecovery ? unwrap(item.recovery) : { value: '', from: null };
            const needs = showNeeds ? unwrap(item.needs) : { value: '', from: null };
            const list = present(cond.value) ? itemsOf(cond.value, { semi: true }).map(readCondition).filter(entry => entry.text) : [];
            return {
                name: String(item.name).trim(),
                from: cond.from || rec.from || needs.from,
                list,
                recovery: present(rec.value) ? String(rec.value).trim() : '',
                needs: present(needs.value) ? String(needs.value).trim() : '',
            };
        }).filter(person => person.list.length || person.recovery || person.needs);
    if (!people.length) return null;
    const allConditions = people.flatMap(person => person.list.map(entry => ({ ...entry, name: person.name })));
    const worst = allConditions.sort((a, b) => ['severe', 'moderate', 'mild', ''].indexOf(a.level) - ['severe', 'moderate', 'mild', ''].indexOf(b.level))[0];
    const first = worst
        ? `${worst.name}: ${worst.text}${worst.level ? ` (${worst.level})` : ''}`
        : `${people[0].name}: ${people[0].recovery || people[0].needs}`;
    const lineFor = person => {
        const parts = [...person.list.map(entry => severityMark(entry.level, entry.text))];
        if (person.recovery) parts.push(h('span', { class: 'ri-c-note' }, `Recovery: ${person.recovery}`));
        if (person.needs) parts.push(h('span', { class: 'ri-c-note' }, `Needs: ${person.needs}`));
        return h('span', { class: 'ri-c-conditions' }, parts);
    };
    const count = people.reduce((sum, p) => sum + p.list.length + (p.recovery ? 1 : 0) + (p.needs ? 1 : 0), 0);
    return { first, nodes: () => [
        section('Conditions', rows(people.map(person => row(person.name, lineFor(person), { from: person.from, current }))),
            { iconName: 'fa-kit-medical', count, id: 'conditions' })] };
}
