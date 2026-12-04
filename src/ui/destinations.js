// The menu tree of DESIGN.md 3.1: five top tabs, each with its nested tabs, and the pages that sit in them.
// The shell in panel.js and the search in menu-search.js read this one list.
export const taskLabels = {
    alternate:'Swipe',
    generateAlternate:'Swipe',
    continue:'Continue',
    corrections:'Correct story facts',
    review:'Review this reply',
    browse:'Browse directions',
    manage:'Manage quick actions',
};

// Top tabs with their family color (DESIGN.md 1.2) and nested tabs with their icons (1.7).
export const tabs = [
    { id:'story', label:'Story', short:'Story', family:'story', icon:'fa-book-open', nested:[
        { id:'scene', label:'Scene', icon:'fa-location-dot', help:'The scene of this chat, its opening and the facts you correct.' },
        { id:'characters', label:'Characters', icon:'fa-masks-theater', help:'How each character is portrayed, what they feel and how their dialogue looks.' },
        { id:'story-world', label:'Memory book', icon:'fa-globe', help:'Find saved facts, people, plot threads, and chapter summaries.' },
        { id:'world-info', label:'World Info', icon:'fa-book', help:'World Info books for this chat and the books every chat can use.' },
    ] },
    { id:'direction', label:'Story controls', short:'Story controls', family:'direction', icon:'fa-compass', nested:[
        { id:'random-sets', label:'Random instructions', icon:'fa-dice' },
        { id:'events', label:'Random story events', icon:'fa-dice' },
        { id:'style', label:'Random writing style', icon:'fa-pen-nib' },
        { id:'goal', label:'Goal', icon:'fa-bullseye', help:'A goal a character works toward, step by step.' },
        { id:'writing', label:'Writing', icon:'fa-pen-nib', help:'Guidance for how replies are written and what screening checks.' },
    ] },
    { id:'quick', label:'Quick actions', short:'Quick', family:'reply', icon:'fa-bolt', nested:[
        { id:'bar', label:'Bar', icon:'fa-bars-staggered', help:'The quick actions pinned on the bar above the message box.' },
        { id:'library', label:'Library', icon:'fa-layer-group', help:'Every saved quick action, by kind.' },
    ] },
    { id:'review', label:'Review', short:'Review', family:'review', icon:'fa-magnifying-glass', nested:[
        { id:'replies', label:'Reply guidance history', icon:'fa-receipt' },
        { id:'context', label:'Context', icon:'fa-brain', help:'What this chat sends now and how much room it takes.' },
        { id:'request-log', label:'Request log', icon:'fa-clock-rotate-left', help:'Every request the extension made and how it ended.' },
    ] },
    { id:'setup', label:'Setup', short:'Setup', family:'setup', icon:'fa-sliders', nested:[
        { id:'features', label:'Features', icon:'fa-toggle-on', help:'Turn each feature on or off for this chat or preset.' },
        { id:'presets', label:'Preset prompts', icon:'fa-puzzle-piece', help:'Choose and reorder prompts for the active Chat Completion preset.' },
        { id:'memory', label:'Memory', icon:'fa-database', help:'How story memory is kept, recalled and budgeted.' },
        { id:'connections', label:'Connections', icon:'fa-plug', help:'Which connection each job uses and what the extension may do on its own.' },
        { id:'look', label:'Look', icon:'fa-palette', help:'Sizes, reply tray display and the look of the menu.' },
        { id:'prompts', label:'Prompts', icon:'fa-terminal', help:'Every prompt the extension sends, in one list.' },
        { id:'help', label:'Help', icon:'fa-circle-question', help:'The reference guide, and a help assistant that answers from it.' },
    ] },
];

// Pages, in nested-tab order. A nested tab with several pages shows them as a row of sections until
// Merges them. A bridge stands in for a nested tab whose page another ticket builds, and links to
// where its settings live today; a registered page with the nested tab's name replaces it.
const PAGES = [
    { id:'state', tab:'scene', label:'Current scene', help:'Edit where the scene is, who’s there or how someone is doing.',
        explain: {
            caption: 'The current scene is the extension’s record of the story at this point in the chat.',
            steps: [
                { icon: 'fa-eye', label: 'People and place', description: 'Under Scene, you can tap Edit scene to change the place or time and use Present to list who’s there.' },
                { icon: 'fa-pen', label: 'A character’s condition', description: 'You can open a character and tap Edit state to change their thoughts, feelings or physical condition.' },
                { icon: 'fa-comment', label: 'Details for replies', description: 'With Story, scene and character state on in Features, your edits are available for the extension to include in later reply requests.' },
            ],
        } },
    { id:'opening', tab:'scene', label:'First message', help:'Set the greeting you want to start the chat with.', aliases:'first message greeting',
        explain: {
            caption: 'A greeting is the first reply in the chat, where the character sets up the scene for your persona.',
            steps: [
                { icon: 'fa-book-open', label: 'Choose or draft', description: 'You can pick a greeting in Choose a greeting, type in Review or edit opening, or tap Generate opening to ask a model for a draft.' },
                { icon: 'fa-pen', label: 'Save a prepared greeting', description: 'You can tap Use this opening when the extension already has the scene details, and it saves the greeting with those details.' },
                { icon: 'fa-comment', label: 'Read and save', description: 'When you tap Read state and use this opening, the extension asks a model for scene details from the greeting before saving both.' },
                { icon: 'fa-floppy-disk', label: 'After either save', description: 'After either button saves the greeting, the extension can make a separate call to record facts if you’ve enabled Memory on for this chat.' },
            ],
        } },
    { id:'corrections', tab:'scene', label:'Correct story facts', help:'Save a corrected fact and choose whether to change earlier wording or get a new reply.', aliases:'fix a fact correct source repair wrong facts',
        explain: {
            caption: 'A saved correction gives the model the fact to use in this chat, such as the front door being closed.',
            steps: [
                { icon: 'fa-pen', label: 'Find and check edits', description: 'You can enter the right fact, search with Find source matches and tick Apply this edit beside each replacement you write.' },
                { icon: 'fa-magnifying-glass', label: 'Save without a call', description: 'With Apply correction, you save the fact and checked edits, or let the extension fix a saved detail like a door marked open if you check none.' },
                { icon: 'fa-list-check', label: 'Get a new reply', description: 'With Regenerate the latest reply on, you can tap Repair facts and swipe to save the repair and ask a model for a new reply.' },
                { icon: 'fa-rotate', label: 'Undo the repair', description: 'You can undo the fact and every edit with Undo source repair if no edited source changed again, and the new swipe stays in the chat.' },
            ],
        } },
    { id:'portrayal', tab:'characters', label:'Portrayal & knowledge', help:'Set pronouns and fine-tune how people come across in this chat.', aliases:'persona character card npc pronouns',
        explain: {
            caption: 'Portrayal is how characters act or speak, and knowledge is what each character has learned or believes.',
            steps: [
                { icon: 'fa-sliders', label: 'Pronouns for both', description: 'You can set pronouns for the main character and the persona you play.' },
                { icon: 'fa-magnifying-glass', label: 'Find a person', description: 'You can search by name or a phrase, then open and edit a note about how someone speaks or what they know.' },
                { icon: 'fa-pen', label: 'Details for later', description: 'When you edit a saved detail, the extension can use it in later reply requests when it’s relevant.' },
            ],
        } },
    { id:'emotion', tab:'characters', label:'Emotions & relationships', help:'Set how feelings ease over time or edit a feeling or relationship yourself.',
        explain: {
            caption: 'The extension saves feelings for individual characters and a shared relationship record for each pair.',
            steps: [
                { icon: 'fa-sliders', label: 'How feelings ease', description: 'Under Emotion tuning, you can set a resting score, how many replies a feeling stays at its current score and how fast it moves back in points per reply.' },
                { icon: 'fa-eye', label: 'Find a record', description: 'You can search by name and open a feeling for that person or a relationship for the two people named on it.' },
                { icon: 'fa-pen', label: 'Make an edit', description: 'You can tap Edit and save a change for the extension to use in later reply requests.' },
            ],
        } },
    { id:'speakers', tab:'characters', label:'Dialogue colors', help:'Pick a color for each speaker you want to tell apart.',
        explain: {
            caption: "Dialogue colors mark who is speaking or thinking in a story reply.",
            steps: [
                { icon: 'fa-comment', label: "Find the speaker", description: 'Once the extension recognizes someone’s speech or italic thoughts, you can find them here by name.' },
                { icon: 'fa-palette', label: "Pick a color", description: 'You can set a color yourself or tap Use automatic color to let the extension assign one.' },
                { icon: 'fa-eye', label: 'See it in chat', description: "While Dialogue colors is on, the extension uses your choice on recognized speech and italic thoughts in the chat." },
            ],
        } },
    { id:'world', tab:'story-world', label:'Memory book', help:'Find a saved detail, keep it in play or write a chapter summary.', aliases:'Story World story record storage world info source book story so far chapter new chapter continue in a new chat',
        explain: {
            caption: 'The Memory book is the saved story record for this chat, with facts, people, open storylines and chapter summaries.',
            steps: [
                { icon: 'fa-magnifying-glass', label: 'Find the source', description: 'You can search for a detail and open History and sources to see earlier versions and any quotes from the chat.' },
                { icon: 'fa-book-open', label: 'Keep a detail', description: 'You can lock a detail against automatic edits or give it priority when the extension selects details for a reply.' },
                { icon: 'fa-pen', label: 'Edit a copy', description: 'With Open as World Info book, you can edit a Memory book copy the extension makes, then choose which changes to keep in Review list in Memory.' },
                { icon: 'fa-floppy-disk', label: 'Sum up a chapter', description: 'With Chapter summaries on in Memory, you can tap Write a chapter now, then Generate to call a model and save the summary in the Memory book.' },
            ],
        } },
    // Facts and Plot are filters of Story World (UI design 3.5); their ids open it with the filter set (src/ui/story-world.js).
    { id:'facts', tab:'story-world', sub:true, label:'Facts', help:'Look up who has the key, where the bridge is or another detail from the story.', aliases:'chat facts edit fact provenance source',
        explain: {
            caption: 'A fact is one detail the extension has saved about this chat.',
            steps: [
                { icon: 'fa-list-check', label: 'Find a detail', description: 'You can search the saved facts by name or wording.' },
                { icon: 'fa-magnifying-glass', label: 'Read the evidence', description: 'You can open a result to read the fact and any quote from the story.' },
                { icon: 'fa-pen', label: 'Make a correction', description: 'You can edit or lock a fact against automatic changes, or choose changes to earlier replies in Correct story facts.' },
            ],
        } },
    { id:'plots', tab:'story-world', sub:true, label:'Plot', help:'Check where a storyline stands and record how it ends.', aliases:'plot records arcs threads planted details agendas events',
        explain: {
            caption: 'A plot thread is a part of the story that develops over time, like a clue the characters are following.',
            steps: [
                { icon: 'fa-list-check', label: 'Find a thread', description: 'You can look for a name or phrase, or search for open threads still in progress.' },
                { icon: 'fa-magnifying-glass', label: 'Read its notes', description: 'You can open a result to see the details the extension has saved about that thread.' },
                { icon: 'fa-pen', label: 'Update the thread', description: 'You can change the details, record an outcome or mark the thread done.' },
            ],
        } },
    { id:'books', tab:'world-info', label:'World Info books', help:'Choose books to use for writing instructions or to look up story facts.', aliases:'lorebook world info import source',
        explain: {
            caption: 'A Lore book is a World Info book you bring, and it’s called a Base book when you attach it in World Info permissions.',
            steps: [
                { icon: 'fa-book-open', label: 'Assign a Lore book', description: 'Under Role for books you add, you can set a Lore book to Behavior & Guidelines or Knowledge & Reference, then tap Assign book.' },
                { icon: 'fa-list-check', label: 'Keep the originals', description: 'If you attach an assigned Lore book as a Base book in World Info permissions, the extension clears its assigned role and keeps the original book.' },
                { icon: 'fa-list-check', label: 'Look up story facts', description: 'With World Info recall on in Memory, the extension makes entries from books assigned as Knowledge & Reference available to SillyTavern’s World Info scan.' },
                { icon: 'fa-eye', label: 'Narrow an instruction', description: 'Under Chat-specific conditions, you can limit an entry to when a character is present or the scene is in a certain place.' },
            ],
        } },
    { id:'instructions', tab:'random-sets', label:'Random instructions', help:'Make a list of instructions for the model and choose when they can come up.', legacyLabel:'All sets', aliases:'Direction Random sets add set instruction list World Info book behavior book',
        explain: {
            caption: 'A random instruction is something you ask the model to do from time to time, like giving a character room to speak.',
            steps: [
                { icon: 'fa-book-open', label: 'Start a list', description: 'With Add instruction list, the extension saves your list in an Instruction book, a World Info book it makes for lists you edit here.' },
                { icon: 'fa-dice', label: 'Write an instruction', description: 'You can use Add instruction to write what you want and set its chance and timing.' },
                { icon: 'fa-paper-plane', label: 'Use it here', description: 'You can turn the list on for this chat and limit how many instructions the extension can send per reply.' },
                { icon: 'fa-comment', label: 'With a reply', description: 'For new replies, the extension picks instructions using those rules and adds them to SillyTavern’s reply request.' },
            ],
        } },
    { id:'events', tab:'events', label:'Random story events', help:'Set up surprises for this chat and choose how often one can come up.', aliases:'event list event ingredients roll dice plot offers',
        explain: {
            caption: 'A random story event is a surprise made from choices like a locked door and someone who needs to get through it.',
            steps: [
                { icon: 'fa-pen', label: 'Make a list', description: 'With Add event list, the extension saves your list in an Instruction book, a World Info book it makes for lists you edit here.' },
                { icon: 'fa-sliders', label: 'Build the possibilities', description: 'You can open categories like Complication to add options and choose which categories to use.' },
                { icon: 'fa-dice', label: 'Set the odds', description: 'You can turn the list on for this chat and set the chance of an event and the wait before another one.' },
                { icon: 'fa-paper-plane', label: 'A possible surprise', description: 'When the extension picks an event for a new reply, it combines choices from the categories you turned on and sends the result with the reply request.' },
            ],
        } },
    { id:'style', tab:'style', label:'Random writing style', help:'Choose which parts of the writing style can change as you play.', aliases:'style list mood tone prose categories',
        explain: {
            caption: 'A style list gives the model writing choices like dry humor, a tense mood or short paragraphs.',
            steps: [
                { icon: 'fa-pen', label: 'Start a style list', description: 'With Add style list, the extension saves your list in an Instruction book, a World Info book it makes for lists you edit here.' },
                { icon: 'fa-dice', label: 'Decide what changes', description: 'Under How it changes, you can use a fresh pick each time, keep a pick for a random number of uses or stick with one you choose.' },
                { icon: 'fa-paper-plane', label: 'Use it in chat', description: 'When you turn the list on for this chat, the extension sends its picks with the reply request.' },
            ],
        } },
    { id:'goals', tab:'goal', label:'Character goals', help:'Give a character a goal and choose when to suggest a move toward it.', aliases:'objective',
        explain: {
            caption: 'A character goal can take several replies to reach, like earning your persona’s trust.',
            steps: [
                { icon: 'fa-bullseye', label: 'Name the goal', description: 'You can turn on Goal for this chat and write what the character is working toward.' },
                { icon: 'fa-list-check', label: 'Give them options', description: 'You can add steps to complete once and actions the character can repeat after a wait.' },
                { icon: 'fa-dice', label: 'Suggest a move', description: 'Under How often, you can set the chance that the extension sends one step or action as an instruction in the reply request.' },
                { icon: 'fa-comment', label: 'Keep the goal visible', description: 'You can leave the goal itself in reply requests by turning on Send the goal with every reply, even when there’s no step or action to send.' },
            ],
        } },
    { id:'writing', tab:'writing', label:'Writing guidance', help:'Set the prose style, keep story details consistent and see which stock phrases turn up.', aliases:'writing review diagnostics prose npc names avoid stock phrases',
        explain: {
            caption: 'You can give the model a standing instruction such as keeping a character from acting on a secret they haven’t heard.',
            steps: [
                { icon: 'fa-sliders', label: 'Set the style', description: 'You can use Live writing guidance for your own wording and add instructions under Portrayal intensity with Grounded realism or Heightened drama.' },
                { icon: 'fa-pen', label: 'Keep details straight', description: 'Under Continuity guidance for this chat, you can ask the model to stick to details such as what a character has seen or learned.' },
                { icon: 'fa-list-check', label: 'Read the notes', description: 'The extension checks for stock phrases like “jaw clenched” on your device and can show matches in the Notes card under the reply.' },
            ],
        } },
    { id:'bridge-bar', tab:'bar', label:'Bar', help:'Find the bar settings and see when Reply suggestions calls a model.', withoutChat:true, aliases:'pins composer toolbar Options Reply suggestions',
        explain: {
            caption: 'The quick action bar is the row above the message box where you can keep quick actions such as Continue.',
            steps: [
                { icon: 'fa-bars-staggered', label: 'Find the settings', description: 'You can tap Open Setup, Features below and find Quick action bar.' },
                { icon: 'fa-thumbtack', label: 'Pin a quick action', description: 'Under Quick action bar, you can open Library and pin the quick actions you want to use in chat.' },
                { icon: 'fa-comment', label: 'Generate reply suggestions', description: 'You can open a pinned Reply suggestions quick action to see its prompt, then tap Generate to send a separate model call.' },
            ],
        },
        bridge:{ page:'v10', anchor:'#ri-composer-settings', text:'The bar’s pins are set in Setup, Features, Quick action bar until this page is built.' } },
    { id:'bridge-library', tab:'library', label:'Library', help:'Find a quick action you can copy, edit and pin above the message box.', withoutChat:true, aliases:'manage quick actions saved actions Options Reply suggestions',
        explain: {
            caption: 'A quick action is a saved way to do something like continuing a reply or sending an instruction with it.',
            steps: [
                { icon: 'fa-layer-group', label: 'Quick actions by task', description: 'You can tap Open Setup, Features below to find the Library link under Quick action bar.' },
                { icon: 'fa-pen', label: 'Your own wording', description: 'You can tap Duplicate to make a separate quick action, then change the instruction to send under Next-reply guidance.' },
                { icon: 'fa-thumbtack', label: 'Keep it nearby', description: 'You can pin the quick action to the bar above the message box.' },
            ],
        },
        bridge:{ page:'v10', anchor:'#ri-composer-library', text:'The library opens from Setup, Features, Quick action bar until this page is built.' } },
    { id:'sent', tab:'replies', label:'Reply guidance history', help:'Look up what you asked the model to do and queue an instruction to send again.', legacyLabel:'What was sent', aliases:'receipt review reply notes swipe alternate version',
        explain: {
            caption: 'A reply receipt is the saved record of the instructions sent with one reply and any checks that ran.',
            steps: [
                { icon: 'fa-clock', label: 'Find the receipt', description: 'You can open Reply guidance history from the reply menu or see its receipt in the Sent card under the reply when it appears.' },
                { icon: 'fa-eye', label: 'Save exact wording', description: 'With Keep exact story guidance on in Reply display, the extension saves the exact instructions it can verify for future replies.' },
                { icon: 'fa-list-check', label: 'Check what happened', description: 'With Follow-through checks and automatic calls for Instruction check on, the extension can ask a model for evidence that the reply followed an instruction.' },
                { icon: 'fa-paper-plane', label: 'Send it again', description: 'You can use Send again to queue an instruction for a new reply while the entry it came from is still enabled.' },
            ],
        } },
    { id:'context', tab:'context', label:'Context & memory', help:'See how far story saving got and how much text SillyTavern prepared for the last reply.', aliases:'summary recall history filing next reply preview token',
        explain: {
            caption: 'Context is the text a model can use to write a reply, including chat messages and details from the saved story record.',
            steps: [
                { icon: 'fa-eye', label: 'Check what’s saved', description: 'Under Memory status, you can see how far saving got and whether any replies need review after an edit.' },
                { icon: 'fa-list-check', label: 'Count chat messages', description: 'Under This chat now, Currently visible counts messages eligible for the request and Exclude from prompts counts the ones set aside.' },
                { icon: 'fa-magnifying-glass', label: 'Check request size', description: 'You can see the last measured request size in tokens, the units models use to count text.' },
            ],
        } },
    { id:'log', tab:'request-log', label:'Request log', help:'Look up a model call or check what happened when you corrected a story fact.', withoutChat:true,
        explain: {
            caption: 'The Request log is a list of up to 120 recent model calls and actions like story corrections, saved on this device.',
            steps: [
                { icon: 'fa-clock', label: 'Find the action', description: 'You can check the newest entries at the top or search by what the extension did or what happened.' },
                { icon: 'fa-magnifying-glass', label: 'Narrow your search', description: 'You can filter by Completed, Failed or Other.' },
                { icon: 'fa-eye', label: 'Read an entry', description: 'You can open an entry to see any saved prompt, answer or error.' },
            ],
        } },
    { id:'v10', tab:'features', label:'Features', help:'Turn features on or off for one chat or set defaults for chats using the same preset.', aliases:'preset prompt impersonation modules extensions workflow roast reply plan version', withoutChat:true,
        explain: {
            caption: 'Features are jobs the extension can do for you, like tracking the scene or coloring dialogue.',
            steps: [
                { icon: 'fa-sliders', label: 'Choose the scope', description: 'You can choose This chat or Extension defaults for this preset to see the switches for that choice.' },
                { icon: 'fa-list-check', label: 'Pick what runs', description: 'You can turn the jobs you want on or off.' },
                { icon: 'fa-comment', label: 'Use the chat settings', description: 'A chat’s own choice takes priority over the preset default.' },
            ],
        } },
    { id:'bridge-presets', tab:'presets', label:'Preset prompts', help:'Find the feature switches for your active Chat Completion preset.', withoutChat:true, aliases:'Presets',
        explain: {
            caption: 'You can set which extension features chats start with when they use the same preset.',
            steps: [
                { icon: 'fa-layer-group', label: 'Choose a preset', description: 'You can choose the active preset in SillyTavern’s Chat Completion settings.' },
                { icon: 'fa-sliders', label: 'Find its switches', description: 'You can open Features below and choose Extension defaults for this preset to change which jobs start on.' },
                { icon: 'fa-comment', label: 'Check this chat', description: 'Under This chat, you can see the chat’s own choices, which take priority over the preset defaults.' },
            ],
        },
        bridge:{ page:'v10', match:'Active preset', text:'The active preset is shown in Setup, Features until this page is built.' } },
    { id:'bridge-memory', tab:'memory', label:'Memory', help:'Find the settings for chapter summaries and looking up facts in World Info.', withoutChat:true, aliases:'budget recall',
        explain: {
            caption: 'The saved story record holds this chat’s details and the summaries you keep as you play.',
            steps: [
                { icon: 'fa-book-open', label: 'Find the controls', description: 'You can follow the link below to Setup, Memory.' },
                { icon: 'fa-list-check', label: 'Summarize a chapter', description: 'In Chapters, you can allow a model call when you close a chapter or when it reaches a limit on replies or length.' },
                { icon: 'fa-magnifying-glass', label: 'Look up book entries', description: 'Under Recall, you can turn on World Info recall and see which books you’ve switched on for recall in World Info permissions.' },
            ],
        },
        bridge:{ page:'memory', anchor:'#ri-memory-settings', text:'Memory settings sit in Setup, Memory.' } },
    { id:'settings', tab:'connections', label:'Connections', help:'Choose a model connection for each job and decide which jobs can run on their own.', aliases:'connection profile provider request automation more room writer rules word list', withoutChat:true,
        explain: {
            caption: 'A connection is how you reach a model, a Connection Profile is one saved in SillyTavern, and a route pairs a connection with a model.',
            steps: [
                { icon: 'fa-plug', label: 'Choose for one job', description: 'You can choose Fixed for one connection or Automatic to use the order you set in Background jobs for that job.' },
                { icon: 'fa-sliders', label: 'Choose when to switch', description: 'With Fixed and Fall back if this fails on, the extension can use your Automatic order, including paid routes within your spending limit.' },
                { icon: 'fa-paper-plane', label: 'Allow a check', description: 'If Follow-through checks is on, you can allow Instruction check to make a separate, potentially paid call after a reply that used an instruction.' },
            ],
        } },
    { id:'display', tab:'look', label:'Reply display', help:'Choose what to show under replies and whether to save instructions in the chat text.', aliases:'roast commentator notes card visual tray',
        explain: {
            caption: 'A reply receipt records what the extension sent with one reply and any checks it ran.',
            steps: [
                { icon: 'fa-eye', label: 'Pick the extras', description: 'You can show or hide extras that already exist, like the model’s writing plan, SillyTavern’s World Info picks and the Roast, a short reaction.' },
                { icon: 'fa-floppy-disk', label: 'Keep the exact words', description: 'You can turn on Keep exact story guidance to save the exact instructions sent with future replies and read them in Reply guidance history.' },
                { icon: 'fa-comment', label: 'See the receipt', description: 'In the Under each reply setting, you can choose Show it (display only) for all chats and see each receipt in the Sent card below its reply.' },
                { icon: 'fa-file-lines', label: 'Save in the message', description: 'With Show it and save it in the message in that setting, the extension adds the instruction list to chat text and omits it from later requests.' },
            ],
        } },
    // B58: src/ui/help.js draws this page through the registry; it is listed here so the tab has its page in every tree.
    { id:'help', tab:'help', label:'Help', help:'Look up a feature or ask a question about using the extension.', aliases:'help guide reference manual assistant question how where explain documentation', withoutChat:true,
        explain: {
            caption: 'The guide has instructions for each feature and links to the controls you use.',
            steps: [
                { icon: 'fa-magnifying-glass', label: 'Search by name', description: 'You can look up a page, feature or setting in Search the guide.' },
                { icon: 'fa-book-open', label: 'Links to settings', description: 'When you open a result, you can read about the feature or tap Show to go to a matching control.' },
                { icon: 'fa-circle-question', label: 'Ask a question', description: 'After opening Ask the help assistant, you can tap Ask to send an extra model call if the extension finds matching guide entries.' },
                { icon: 'fa-comment', label: 'Without a match', description: 'If the extension finds no match, you’ll see a message saying so and it sends no model call.' },
            ],
        } },
    { id:'bridge-prompts', tab:'prompts', label:'Prompts', help:'Find a prompt and open the editor where you can change its wording.', withoutChat:true, aliases:'prompt manager instructions',
        explain: {
            caption: 'An extension prompt is the wording for a model job such as planning the next scene.',
            steps: [
                { icon: 'fa-book-open', label: 'Find it by feature', description: 'You can find the prompt under its feature below and tap Edit to go to the editor.' },
                { icon: 'fa-list-check', label: 'Find writing prompts', description: 'You can find prompts for planning and writing replies under Advanced prompts in Features.' },
                { icon: 'fa-pen', label: 'Save the wording', description: 'You can tap Update to save the wording for every chat using that prompt, or every chat using the version you edited if it has several.' },
            ],
        },
        bridge:{ page:'v10', anchor:'#ri-planning-prompts', text:'Each page lists its own prompts at its foot. The advanced prompts sit in Setup, Features until this page is built.' } },
];

// Registered modules keep their renderers. Their menu explanations are keyed by the same page IDs.
const REGISTERED_PAGES = {
    help: { help: 'Look up a feature or ask a question about using the extension.' },
    'scene-pictures': {
        help: 'Choose a point of view and decide whether to see the drawing instructions first.',
        explain: {
            caption: 'A scene picture illustrates one reply, and the prompt is the wording the drawing program uses to make it.',
            steps: [
                { icon: 'fa-sliders', label: 'Pick the view', description: 'Under Point of view in this chat, you can choose to see through your persona’s eyes or see the scene from outside.' },
                { icon: 'fa-image', label: 'Set the Picture action', description: 'Under In this chat, you can make Picture in the reply menu open the prompt with Show the prompt first or start drawing with Draw at once.' },
                { icon: 'fa-pen', label: 'When models run', description: 'You start a model call with Picture in Draw at once, or on opening a prompt with no saved plan, even after closing a new preview before Draw.' },
                { icon: 'fa-paper-plane', label: 'See the picture', description: 'You can use See prompt first in the reply menu to edit the prompt before tapping Draw, and the finished picture appears under the reply.' },
            ],
        },
    },
    person: {
        help: 'Describe how someone looks and approve pictures to use in future scenes.',
        explain: {
            caption: 'A character sheet is where you keep one person’s description and reference pictures.',
            steps: [
                { icon: 'fa-user', label: 'Find your person', description: 'You can choose the main character, your persona or a side character by name.' },
                { icon: 'fa-pen', label: 'Describe their look', description: 'You can write a description in your own words in Look line and enter the person’s height below it.' },
                { icon: 'fa-image', label: 'Start with a face', description: 'You can add a photo with Use a picture or ask the image desk, the drawing program on your computer, for portraits with Generate in Create look.' },
                { icon: 'fa-eye', label: 'Approve each view', description: 'When you tap Use this face, the image desk draws other angles for you to approve one by one under Photos by view.' },
            ],
        },
    },
    'image-desk': {
        help: 'Connect this device to your computer and copy any drawing variations you saved on your phone.',
        explain: {
            caption: 'The image desk is the program on your computer that draws and saves pictures for the extension.',
            steps: [
                { icon: 'fa-plug', label: 'Enter the address', description: 'In Image desk address, you can paste your computer’s address starting with 100 from Tailscale, the app that connects your devices.' },
                { icon: 'fa-list-check', label: 'Check the connection', description: 'When you tap Test, the extension checks whether this device can reach the drawing program and shows the result below the address.' },
                { icon: 'fa-file-export', label: 'Copy drawing variations', description: 'Under Variations saved on this phone, you can copy each variation’s prompt wording and drawing settings to the image desk.' },
            ],
        },
    },
    'set-rules': {
        help: 'Give a scene time to play out and choose when to change the odds of a surprise.',
        explain: {
            caption: 'Story pacing sets how much new material you give the model at once, like a sudden obstacle or something for a character to do.',
            steps: [
                { icon: 'fa-sliders', label: 'Limit new instructions', description: 'You can set one limit per reply for new instructions, random events and tasks you set in Character goals, like finding a clue.' },
                { icon: 'fa-clock', label: 'Pause after an event', description: 'After an event from a list marked Count these as big events, the extension pauses new instructions, events and goal tasks for the wait you set in Pacing.' },
                { icon: 'fa-list-check', label: 'Change odds by phase', description: 'With Story phases on, you can set new odds from a reply number until the next phase, and the usual odds apply before the first phase.' },
            ],
        },
    },
    'story-rules': {
        help: 'Decide what you want to happen when a character or scene reaches a condition you choose.',
        explain: {
            caption: 'A story rule can turn a change in the story, like a rise in fear, into something for the model to use next.',
            steps: [
                { icon: 'fa-list-check', label: 'Pick a condition', description: 'You can tap Add rule and set it to use a change in a character, the reply number or a plot thread’s deadline in story time.' },
                { icon: 'fa-pen', label: 'Send an instruction', description: 'When the condition is met, the extension can add an instruction you wrote to SillyTavern’s reply request.' },
                { icon: 'fa-dice', label: 'Offer an event option', description: 'You can also make an option available for the next time the extension picks from that random event category.' },
            ],
        },
    },
    'stat-sheets': {
        help: 'Choose stats like Strength and set each character’s numbers.',
        explain: {
            caption: 'A stat sheet holds the numbers the extension adds to a character’s dice rolls to see how an uncertain action turns out.',
            steps: [
                { icon: 'fa-list-check', label: 'Name the stats', description: 'Under Stats in use, you can edit the shared list of names used on every stat sheet.' },
                { icon: 'fa-pen', label: 'Set their numbers', description: 'You can give a character +2 to raise their roll or enter a negative number to lower it.' },
                { icon: 'fa-dice', label: 'Use automatic rolls', description: 'With Dice on in Features, the extension can make a separate model call before the reply to spot actions that need a roll.' },
                { icon: 'fa-paper-plane', label: 'Queue your own roll', description: 'You can tap a pinned Action check quick action on the bar to queue a roll for the next reply and see it in the Roll card.' },
            ],
        },
    },
    'story-outline': {
        help: 'Write chapter ideas yourself or ask a model to draft them.',
        explain: {
            caption: 'A story outline lists possible chapters for the model to read in the Tracker World Info book the extension makes from this chat’s saved scene details.',
            steps: [
                { icon: 'fa-pen', label: 'Start with your ideas', description: 'In Memory, turn on Memory on for this chat so you can turn on Story outline here and enter your ideas in Possible next chapters.' },
                { icon: 'fa-comment', label: 'Ask for a draft', description: 'After Write the outline now, you can tap Generate to replace your text with a model draft on a route with no per-call fee.' },
                { icon: 'fa-sliders', label: 'Choose what stays', description: 'With Rewrites it from your text, the extension can call a model to replace your edit after saving a reply at least 40 replies past the last outline run.' },
                { icon: 'fa-paper-plane', label: 'Choose a connection', description: 'Under Story outline in Background jobs, you can order the connections and models the extension tries from Local, Plan or Free rows.' },
            ],
        },
    },
    'inline-notes': {
        help: 'Add a note for the model while you write your part of the story.',
        explain: {
            caption: 'An out-of-character note like [[OOC: keep the door closed]] is an instruction for the model’s next reply.',
            steps: [
                { icon: 'fa-toggle-on', label: 'Turn on notes', description: 'You can turn on Notes in [[OOC: ]] here.' },
                { icon: 'fa-pen', label: 'Write both parts', description: 'You can put a note beside the story text you want to send.' },
                { icon: 'fa-paper-plane', label: 'Send your message', description: 'When you send, the extension takes the note out of the visible message and adds it to SillyTavern’s reply request.' },
            ],
        },
    },
    'story-rules-link': {
        help: 'Open the Story rules editor from here.',
        explain: {
            caption: 'A story rule can turn a change, like fear rising two points, into an instruction or a new option for a random event.',
            steps: [
                { icon: 'fa-arrow-right', label: 'Find the editor', description: 'You can tap Open Story rules below to go to the editor in Story controls.' },
                { icon: 'fa-list-check', label: 'Pick a change', description: 'In the editor, you can choose whose mood, energy or pain to check and how much it must change.' },
                { icon: 'fa-comment', label: 'Choose the response', description: 'When that happens, the extension can add your instruction to the reply request or let an event use your option the next time it picks from that list.' },
            ],
        },
    },
    'quick-bar': {
        help: 'Arrange the quick actions above the message box for this chat or for all chats.',
        explain: {
            caption: 'A quick action is a saved way to do something while you write, such as continuing a reply.',
            steps: [
                { icon: 'fa-sliders', label: 'Choose a bar', description: 'You can edit the shared bar under Global or tap This chat to make an editable copy for this chat as soon as you switch.' },
                { icon: 'fa-thumbtack', label: 'Put actions in reach', description: 'You can pin the quick actions you want here and move them up or down.' },
                { icon: 'fa-eye', label: 'See what fits', description: 'You can check the preview to see which quick actions fit on the bar and which are under More.' },
                { icon: 'fa-rotate', label: 'Go back to Global', description: 'You can tap Use the global bar in this chat to remove its custom arrangement and return to the shared bar.' },
            ],
        },
    },
    'quick-library': {
        help: 'Browse quick actions, edit their settings or pin them above the message box.',
        explain: {
            caption: 'A quick action is a saved way to do something you do often, like continuing a reply.',
            steps: [
                { icon: 'fa-layer-group', label: 'Find a quick action', description: 'You can browse by task, such as Continue for more story text or Review to see what was sent with the latest reply.' },
                { icon: 'fa-pen', label: 'Make it yours', description: 'When you tap Edit on a Reply suggestions quick action, you can change what you ask the model for under Prompt.' },
                { icon: 'fa-thumbtack', label: 'Pin a quick action', description: 'You can pin a quick action from the list to use it while you write.' },
            ],
        },
    },
    memory: {
        help: 'Choose what to save as you play, set how much text to send and catch up on earlier replies.',
        explain: {
            caption: 'The saved story record holds this chat’s facts and chapter summaries, and you can turn on saving with Memory on for this chat.',
            steps: [
                { icon: 'fa-toggle-on', label: 'Choose chapter summaries', description: 'In Chapters, you can allow a model call when you close a chapter or when it reaches a limit on replies or length.' },
                { icon: 'fa-sliders', label: 'Choose what to send', description: 'Under Recall, you can see which books take part in World Info recall, and under Budgets you can choose how much room saved details have.' },
                { icon: 'fa-clock', label: 'Catch up on replies', description: 'You can open Catch up this chat to see how many exchanges still need saving, then tap Generate to send model calls that can cost money.' },
                { icon: 'fa-list-check', label: 'Review book edits', description: 'Under Review list, you can resolve conflicts and choose which edits to keep from the Memory book copy the extension makes in World Info.' },
            ],
        },
    },
    'tracker-book': {
        help: 'Read the scene entries in World Info or refresh them from saved replies.',
        explain: {
            caption: "The Tracker World Info book is a World Info book the extension makes from scene and character details saved with replies in this chat.",
            steps: [
                { icon: 'fa-list-check', label: 'Read the entries', description: "You can tap Open in World Info to see entries like the scene’s location or what a character is holding." },
                { icon: 'fa-book-open', label: 'Change a story fact', description: "You can make lasting corrections in Correct story facts in Story now." },
                { icon: 'fa-rotate', label: 'Replace the entries', description: 'When you tap Refresh from saved replies, the extension rebuilds the book right away and replaces any edits you made in World Info.' },
            ],
        },
    },
    'books-memory': {
        help: 'Attach a book for this chat and check which books the extension can change.',
        explain: {
            caption: 'A Lore book is a World Info book you bring, and it’s called a Base book when you attach it here.',
            steps: [
                { icon: 'fa-book-open', label: 'Attach for reading', description: 'You can attach a Lore book with Add Base book, and the extension leaves your original entries alone.' },
                { icon: 'fa-list-check', label: 'Check writing access', description: 'Under Books the extension made, you can see which World Info books it can update and overwrite.' },
                { icon: 'fa-eye', label: 'Check an older book', description: 'You can look up the name from Review older books in World Info before giving the extension permission to overwrite that book’s entries.' },
            ],
        },
    },
    voices: {
        help: 'Set up voices for the people in your story and listen to a reply.',
        explain: {
            caption: 'The extension reads replies aloud using your computer and Tailscale, the app that connects your devices.',
            steps: [
                { icon: 'fa-plug', label: 'Enter the address', description: 'In Desktop voice, you can enter an Address like http://100.x.x.x:8125 with your computer’s Tailscale address and the voice port from setup.' },
                { icon: 'fa-sliders', label: 'Test the setup', description: 'You can fill in Key from the .key file beside your desktop voice program, then tap Test the connection.' },
                { icon: 'fa-comment', label: 'Give someone a voice', description: 'You can add a sample on each speaker’s card, and anyone without one uses the main character’s sample or the built-in voice.' },
                { icon: 'fa-volume-high', label: 'Hear the reply', description: 'Under How to read replies, you can choose Read line by line, then tap Read aloud in the reply menu to use each speaker’s sample or a backup voice.' },
            ],
        },
    },
    'what-was-sent': {
        help: 'Preview what might be sent with the next reply or inspect what was sent with an earlier one.',
        explain: {
            caption: 'Request memory is the part of the saved story record the extension selects for one reply.',
            steps: [
                { icon: 'fa-clock', label: 'Preview the next request', description: 'You can choose The next request to see what the extension would select now before you send your message.' },
                { icon: 'fa-book-open', label: 'Check a past reply', description: 'You can choose a past reply to see which summaries and details were included or left out of its request.' },
                { icon: 'fa-magnifying-glass', label: 'Compare the wording', description: 'You can see where the request first changed, which affects how much text the model provider can reuse.' },
            ],
        },
    },
    'diagnostics-log': {
        help: 'Find out why a prompt or a World Info entry was left out of a reply request.',
        explain: {
            caption: 'You can turn on the diagnostics log to keep a record of what the extension checked when putting a reply request together.',
            steps: [
                { icon: 'fa-toggle-on', label: 'Start keeping a log', description: 'Before asking for a reply, you can turn on Keep a log of what was not sent.' },
                { icon: 'fa-list-check', label: 'Find a reply’s log', description: 'You can open a reply receipt from its Sent card under the reply or from Reply guidance history in the reply menu, then open Diagnostics log.' },
                { icon: 'fa-magnifying-glass', label: 'Save the logs', description: 'You can save one reply’s log from its Sent card or use Save this chat’s logs as a text file here.' },
            ],
        },
    },
    'tracker-book-size': {
        help: 'Find the biggest entries and see which details were left out of the Tracker World Info book.',
        explain: {
            caption: 'The token count tells you how much text the extension keeps in the book it makes from scene and character details saved with replies.',
            steps: [
                { icon: 'fa-list-check', label: 'Check the book limit', description: 'You can see the book’s own limit in tokens, the units models use to count text, and change it through Chat model size under Budgets in Memory.' },
                { icon: 'fa-book-open', label: 'Find the largest entries', description: 'You can compare the estimated sizes of entries such as the scene and a character’s feelings.' },
                { icon: 'fa-eye', label: 'See what was dropped', description: 'You can check which groups of details the extension left out of the book to stay within its limit.' },
            ],
        },
    },
    'background-jobs': {
        help: 'Set the route order for each job or test a connection before using it.',
        explain: {
            caption: 'A route pairs a connection with a model for a job the extension can run on its own, like saving facts from a reply.',
            steps: [
                { icon: 'fa-list-check', label: 'Set one job’s order', description: 'You can find a job by name and move its routes up or down to set the order the extension tries them in.' },
                { icon: 'fa-plug', label: 'Test with a prompt', description: 'You send a short prompt with Test on Plan or Free rows, or on your chat’s Main API with NanoGPT, Google AI Studio or a free OpenRouter model.' },
                { icon: 'fa-circle-check', label: 'Check for charges', description: 'Google can charge for that prompt on a paid Google AI Studio account, even when you see free tier on the row.' },
                { icon: 'fa-comment', label: 'Check other routes', description: 'On other rows, you can use Test to check the setup without sending a model prompt.' },
            ],
        },
    },
    spend: {
        help: 'Set a monthly warning and limit for the extension’s paid model calls.',
        explain: {
            caption: 'The monthly total combines charges the model providers report and estimates for calls when they report no cost.',
            steps: [
                { icon: 'fa-eye', label: 'Set the amounts', description: 'Under Limits, you can set a warning that gives you an on-screen notice and a limit that can stop further paid calls.' },
                { icon: 'fa-sliders', label: 'Know what stops', description: 'The extension skips a paid connection if it expects its own call to take you over the limit or if you’ve already reached it.' },
                { icon: 'fa-list-check', label: 'Review the costs', description: 'You can see totals by connection and the model and cost of each call under Paid calls this month.' },
            ],
        },
    },
    presets: {
        help: 'Put together the prompts you want to send and save them in a new preset.',
        explain: {
            caption: 'A prompt card contains wording you can give the model, such as a note about how to format dialogue.',
            steps: [
                { icon: 'fa-layer-group', label: 'Prompts to send', description: 'You can browse prompt cards in Bank and turn on the ones you want to send.' },
                { icon: 'fa-list-check', label: 'Order of prompts', description: 'In Stack, the list of chosen prompt cards, you can move a card up or down to change the order the prompts are sent.' },
                { icon: 'fa-floppy-disk', label: 'A new preset', description: 'You can name your selection and use Save as loadout to save it as a new SillyTavern preset.' },
            ],
        },
    },
    prompts: {
        help: 'Find the wording the extension sends to the model so you can change it or restore the default.',
        explain: {
            caption: 'An extension prompt is wording for a job such as asking the model to summarize a chapter.',
            steps: [
                { icon: 'fa-magnifying-glass', label: 'Find a prompt', description: 'You can use Find a prompt or browse by the feature that uses it.' },
                { icon: 'fa-pen', label: 'Check the version', description: 'For story prompts with versions, you can check the active preset’s Stack in Preset prompts to see which version it sends.' },
                { icon: 'fa-paper-plane', label: 'Save your change', description: 'You can use Update to change the wording for the chats that use it, or Restore default prompt to restore the extension’s starting wording.' },
            ],
        },
    },
    'preset-cleanup': {
        help: 'Back up your Chat Completion presets and choose whether to delete the copies marked in Review.',
        explain: {
            caption: 'Preset cleanup groups copies that differ only in context size, the amount of text a model can take at once.',
            steps: [
                { icon: 'fa-file-export', label: 'Save a backup', description: 'You can save a backup of your Chat Completion presets before making changes.' },
                { icon: 'fa-eye', label: 'See what goes', description: 'In Review, you can see which matching copies and extra Evening Truth presets are marked Retires.' },
                { icon: 'fa-list-check', label: 'Remove the copies', description: 'When you confirm, the extension deletes the presets marked Retires and keeps their context sizes under Model profiles in Preset prompts.' },
                { icon: 'fa-rotate', label: 'Restore your backup', description: 'You can restore the deleted presets and overwrite changed presets with the versions in your backup.' },
            ],
        },
    },
    look: {
        help: 'Resize text, controls and results sheets or keep the phone layout on a wide touchscreen.',
        explain: {
            caption: 'A results sheet is a small window over the chat where you can read things like Reply suggestions.',
            steps: [
                { icon: 'fa-sliders', label: 'Text and buttons', description: 'You can change the text and icon sizes and give your finger more room to tap a button.' },
                { icon: 'fa-eye', label: 'Results sheet height', description: 'You can choose how much of the screen a results sheet can take up.' },
                { icon: 'fa-gear', label: 'Wide touchscreens', description: 'You can turn on Phone layout on touch screens to keep SillyTavern’s phone layout on a wide touchscreen.' },
            ],
        },
    },
    'look-theme': {
        help: 'Pick a menu theme or save your own colors and spacing.',
        explain: {
            caption: 'A menu theme changes the look of the extension’s menus and buttons.',
            steps: [
                { icon: 'fa-palette', label: 'Choose a theme', description: 'You can start with a built-in theme or one you saved.' },
                { icon: 'fa-sliders', label: 'Make it yours', description: 'You can change the accent color, how thick the icon strokes are under Icon weight, and the spacing, then keep your changes with Save as.' },
                { icon: 'fa-link', label: 'Use it here', description: 'When you tap Bind to this chat, the extension uses your chosen theme in this chat, including later changes you save to it.' },
            ],
        },
    },
    'look-story-style': {
        help: 'Pick a default look for your chats and give this chat its own look if you like.',
        explain: {
            caption: 'A Reply panel theme changes the colors and lettering of the story cards under replies.',
            steps: [
                { icon: 'fa-palette', label: 'Set the shared look', description: 'Under Default for every chat, you can choose the theme for chats that follow your default.' },
                { icon: 'fa-comment', label: 'Choose for this chat', description: 'You can pick a theme under This chat, and the extension gives it priority over your default.' },
                { icon: 'fa-eye', label: 'Follow the default again', description: 'You can choose Use Setup default to return this chat to the shared look.' },
            ],
        },
    },
    'reply-tray': {
        help: 'Choose when you see the reply tray, how much it shows and which cards appear.',
        explain: {
            caption: 'The reply tray is the area below a reply where you can check story details such as where people are and how they feel.',
            steps: [
                { icon: 'fa-sliders', label: 'Choose when it shows', description: 'You can show the tray under every reply, only the latest or none, and a choice under This chat takes priority over the shared setting.' },
                { icon: 'fa-eye', label: 'Choose how it opens', description: 'You can use Strip for icons, Compact for a scene and cast summary or Expanded to open a card’s details.' },
                { icon: 'fa-comment', label: 'Choose where details go', description: 'Under Scene header, you can ask the model to write place, time and people into the reply or use In the tray to stop asking for a header.' },
                { icon: 'fa-list-check', label: 'Pick the cards', description: 'Under Cards, you can choose which cards appear and which details to show on them.' },
            ],
        },
    },
};

const nestedIndex = new Map(tabs.flatMap(top => top.nested.map(nested => [nested.id, { ...nested, top:top.id }])));
export const nestedTab = id => nestedIndex.get(id) || null;
export const topTab = id => tabs.find(top => top.id === id) || null;
const topOf = nestedId => nestedIndex.get(nestedId)?.top;

const decorate = page => {
    const top = topTab(topOf(page.tab));
    return { ...page, group:top.id, section:top.label, subgroup:nestedTab(page.tab).label };
};
export const pages = PAGES.map(decorate);

// Hints from the running app that the static list cannot know. panel code sets them once.
const hints = { openingFirst: () => false };
export const setTreeHints = next => Object.assign(hints, next);

// The registry wrapper in page-registry.js reads groups: one per top tab.
export const groups = tabs.map(top => ({ id:top.id, label:top.label, accent:top.family,
    pages:pages.filter(page => page.group === top.id) }));

// Names other tickets may use for a top tab when they register a page.
const GROUP_ALIASES = { characters:'story', quick:'quick', 'quick-actions':'quick', quickactions:'quick', quick_actions:'quick',
    reply:'quick', bar:'quick', settings:'setup' };
export const normalizeGroup = id => {
    const key = String(id ?? '').toLowerCase();
    return tabs.some(top => top.id === key) ? key : GROUP_ALIASES[key] || key || undefined;
};

const slug = value => String(value ?? '').toLowerCase().replace(/&/g,'and').replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'');

/**
 * Place a registered page (src/ui/page-registry.js) in the tree. A page names its nested tab with `tab`;
 * failing that, its id, subgroup or label is matched against the nested tabs of its top tab. A page that
 * matches none gets a nested tab of its own at the end of its top tab, so it is never lost.
 */
export function placeRegistered(entry) {
    const topId = normalizeGroup(entry.group);
    const top = topTab(topId) || topTab('setup');
    const wanted = [entry.tab, entry.id, entry.subgroup, entry.label].map(slug).filter(Boolean);
    const nested = top.nested.find(item => wanted.includes(item.id) || wanted.includes(slug(item.label)));
    const names = nested && [nested.id, slug(nested.label)];
    const leads = !!nested && [entry.id, entry.label].map(slug).some(name => names.includes(name));
    return { top:top.id, tab:nested?.id || `registered-${slug(entry.id)}`, leads,
        extraTab:nested ? null : { id:`registered-${slug(entry.id)}`, label:entry.label, icon:entry.icon || 'fa-file-lines', help:entry.help || '', top:top.id } };
}

/**
 * The tree with registered pages placed: each top tab's nested tabs, each nested tab's pages in order.
 * A registered page that leads a nested tab comes first there and replaces that tab's bridge.
 */
export function buildTree(registered = []) {
    const extra = new Map();
    const placed = registered.map(entry => {
        const place = placeRegistered(entry);
        if (place.extraTab && !extra.has(place.extraTab.id)) extra.set(place.extraTab.id, place.extraTab);
        const explain = REGISTERED_PAGES[entry.id]?.explain ?? destination(entry.id)?.explain ?? entry.explain;
        return { ...entry, help:REGISTERED_PAGES[entry.id]?.help ?? entry.help, explain, group:place.top, section:topTab(place.top).label, tab:place.tab, leads:place.leads, registered:true };
    });
    const registeredIds = new Set(placed.map(page => page.id));
    return tabs.map(top => {
        const nested = [...top.nested, ...[...extra.values()].filter(item => item.top === top.id)].map(item => {
            const own = placed.filter(page => page.tab === item.id);
            const base = pages.filter(page => page.tab === item.id && !registeredIds.has(page.id));
            const leading = own.filter(page => page.leads);
            const rest = own.filter(page => !page.leads).sort((a,b)=>(a.order ?? 999)-(b.order ?? 999));
            let list = [...leading, ...base, ...rest];
            if (own.length) list = list.filter(page => !page.bridge);
            if (item.id === 'scene' && hints.openingFirst()) list = [...list.filter(page => page.id === 'opening'), ...list.filter(page => page.id !== 'opening')];
            return { ...item, top:top.id, pages:list.map(page => ({ ...page, subgroup:item.label })) };
        });
        return { ...top, nested };
    });
}

// Links to the old combined list open the first of its three tabs.
export const destinationId = id => id === 'sets' ? 'instructions' : id;

/** Find a page in a built tree; returns {top, nested, page} or null. */
export function locate(tree, id) {
    id = destinationId(id);
    for (const top of tree) for (const nested of top.nested) {
        const page = nested.pages.find(item => item.id === id);
        if (page) return { top, nested, page };
    }
    return null;
}

export const destination = id => pages.find(page=>page.id===destinationId(id));
export const startingPage = hasChat => hasChat ? 'state' : 'v10';

/** How the navigation names a page ("Setup, Prompts"; a section of a shared nested tab adds its own name). */
export function pathName(tree, id) {
    const found = locate(tree, id);
    if (!found) return '';
    const { top, nested, page } = found;
    return nested.pages.length > 1 && nested.pages[0].id !== page.id && !page.sub
        ? `${nested.label}, ${page.label}` : `${top.label}, ${nested.label}`;
}

// groups, destination and findDestinations form the navigation interface page-registry.registryView wraps.
export function findDestinations(query) {
    const words = String(query).toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter(word=>!['a','an','the'].includes(word)) || [];
    if (!words.length) return [];
    return pages.filter(page=>!page.bridge).flatMap(page=>{
        const name = page.label.toLowerCase();
        const terms = [name,page.section,page.subgroup,page.help,page.legacyLabel,page.aliases].join(' ').toLowerCase();
        if (!words.every(word=>terms.includes(word))) return [];
        const score = words.filter(word=>name.includes(word)).length;
        return [{page,score}];
    }).sort((a,b)=>b.score-a.score).map(({page})=>page);
}
