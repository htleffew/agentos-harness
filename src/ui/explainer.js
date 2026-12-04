import { h } from './dom.js';

// Each step shows an icon, a short label and one sentence. A screen reader hears the sentences once, as one description.
export function explainer({ steps, caption }) {
    const description = [...steps.map(step => step.description), caption].join(' ');
    return h('figure', { class: 'ri-explainer', role: 'img', 'aria-label': description },
        h('ol', { class: 'ri-explainer-steps', 'aria-hidden': 'true' },
            steps.map(({ icon, label, description }, index) => h('li', { class: 'ri-explainer-step' },
                h('i', { class: 'fa-solid ' + icon }),
                h('div', { class: 'ri-explainer-words' }, h('strong', {}, label), h('span', {}, description)),
                index < steps.length - 1 && h('i', { class: 'fa-solid fa-arrow-right ri-explainer-arrow' })))),
        h('figcaption', { 'aria-hidden': 'true' }, caption));
}
