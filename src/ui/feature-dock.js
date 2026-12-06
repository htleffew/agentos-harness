import { destinationId } from './destinations.js';

// A feature owns its pages while the page registry keeps the IDs that deep links already use.
const groups = [
    ['story','Story now','fa-book-open','story',['state','opening','corrections','portrayal','emotion','speakers']],
    ['pictures','Pictures','fa-image','story',['scene-pictures','person','image-desk']],
    ['direction','Story controls','fa-compass','direction',['instructions','events','style','set-rules','story-rules','stat-sheets','goals','story-outline','writing','inline-notes','story-rules-link']],
    ['quick','Quick actions','fa-bolt','reply',['quick-bar','quick-library','bridge-bar','bridge-library']],
    ['memory','Memory and World Info','fa-book-atlas','story',['world','memory','books','tracker-book','books-memory','facts','plots','bridge-memory']],
    ['voice','Voice','fa-volume-high','story',['voices']],
    ['music','Music','fa-music','story',['music']],
    ['review','Review','fa-magnifying-glass','review',['sent','context','what-was-sent','diagnostics-log','log','tracker-book-size']],
    ['connections','Connections and models','fa-plug','setup',['settings','background-jobs','spend']],
    ['presets','Prompts and presets','fa-layer-group','setup',['presets','prompts','preset-cleanup','bridge-presets','bridge-prompts']],
    ['appearance','Appearance','fa-palette','setup',['look','look-theme','look-story-style','reply-tray','display']],
    ['settings','Settings','fa-sliders','setup',['v10']],
    ['help','Help','fa-circle-question','setup',['help']],
];

export function buildDock(tree) {
    const available = new Map(tree.flatMap(top => top.nested.flatMap(tab => tab.pages.map(page => [page.id,page]))));
    // The old Characters tab linked to Story rules. Its existing deep links still work.
    if (available.has('story-rules') && available.has('story-rules-link')) {
        available.set('story-rules-link',{...available.get('story-rules-link'),sub:true});
    }
    const result = groups.map(([id,label,icon,family,ids]) => {
        const pages = [];
        for (const pageId of ids) {
            const page = available.get(pageId);
            if (page) { pages.push(page); available.delete(pageId); }
        }
        return {id,label,icon,family,pages};
    });
    // Pages registered after startup are still reachable, including ones an integration adds.
    result.find(group=>group.id==='settings').pages.push(...available.values());
    return result.filter(group=>group.pages.length);
}

export function groupOf(dock,pageId) {
    return dock.find(group=>group.pages.some(page=>page.id===destinationId(pageId)));
}

export const featureLabel=id=>groups.find(group=>group[4].includes(destinationId(id)))?.[1] || 'Settings';

export function knownFeaturePath(pageId,label,separator=', ') {
    const feature=featureLabel(pageId);
    return feature===label ? label : feature+separator+label;
}

export function featurePath(dock,id,separator=', ') {
    const group=groupOf(dock,id);
    if (!group) return '';
    const label=group.pages.find(page=>page.id===destinationId(id)).label;
    return group.label===label ? label : group.label+separator+label;
}
