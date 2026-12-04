// The control homes of DESIGN.md 3.4 as data: the page that holds each control and the pages that link to it.
// homes.js builds the links from it; tests read it without a browser.
export const HOMES = {
    'world-budget':      { page:'memory',  label:'Room for Recall',                links:['world'] },
    'state-budget':      { page:'memory',  label:'Current state prompt budget',         links:['settings'] },
    'write-chapter':     { page:'world',   label:'Write a chapter now',                 links:['context'] },
    'new-chapter':       { page:'world',   label:'Start a new chapter in a new chat',   links:['sent'] },
    'world-create':      { page:'books',   label:'Create a World Info book for this chat',                links:['world'] },
    'world-export':      { page:'books',   label:'Export the chat’s World Info book',              links:['world'] },
    'world-delete':      { page:'books',   label:'Delete the chat’s World Info book',              links:['world'] },
    'world-entries':     { page:'world',   label:'Memory book',                 links:['books'] },
    'live-guidance':     { page:'writing', label:'Live writing guidance',               links:[] },
    'scene-checks':      { page:'writing', label:'Continuity guidance',          links:[] },
    'npc-avoid':         { page:'writing', label:'New NPC names to avoid',              links:['portrayal'] },
    'roast-voice':       { page:'v10',     label:'Roast commentator voice',             links:['display'] },
    'roast-switches':    { page:'v10',     label:'Roast on or off',                     links:['display'] },
    'module-switches':   { page:'v10',     label:'Extension features',                  links:[] },
    'dice-stats':        { page:'stat-sheets', label:'Stats in use',                    links:['settings'] },
    'pronouns':          { page:'portrayal', label:'Pronouns',                          links:['settings'] },
    'set-storage':       { page:'set-rules', label:'Where your lists are kept',          links:['settings'] },
    'pacing':            { page:'set-rules', label:'Pacing',                            links:['settings'] },
    'per-reply':         { page:'set-rules', label:'New things in one reply',           links:['settings'] },
    'follow-through':    { page:'set-rules', label:'Follow-through checks',             links:['settings'] },
    'world-orders':      { page:'set-rules', label:'World orders',                      links:['world'] },
    'event-tags':        { page:'set-rules', label:'Tags to skip',                      links:['state'] },
    'world-update':      { page:'memory',  label:'Keeping the world up to date',        links:['world'] },
    'catch-up':          { page:'memory',  label:'Catch up or rebuild this chat',       links:['context'] },
    'next-preview':      { page:'context', label:'Next reply preview',                  links:['world'] },
    // The wording editors for what a set sends into the chat; the set editors show a link row to each.
    'instruction-wording': { page:'instructions',  label:'In-chat instruction wording',         links:[] },
    'event-wording':     { page:'events',    label:'In-chat story event wording',         links:[] },
    'style-wording':     { page:'style',    label:'In-chat writing style wording',       links:[] },
    // The three player prompts; the quick action editor shows a link row beside its preview.
    'impersonation-prompts': { page:'v10', label:'Impersonation prompts',               links:[] },
    // Who supplies each feature, read from the stack; the bank section of Setup, Presets holds it and every feature's supplier chip lands on its lane.
    'feature-owner':     { page:'presets', label:'Who supplies each feature',           links:[] },
};
