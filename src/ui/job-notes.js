// What each job on Background jobs does, when it runs and the kind of model that suits it. One entry per job in
// src/routing.js JOBS; tests/unit/job_notes.mjs checks that none is missing.
export const JOB_NOTES = Object.freeze({
    judgment: 'Answers one short question about the story, such as whether an attempt needs a dice roll. It has 1 second to answer.',
    capture: 'Reads each new reply and files what changed into this chat\'s memory: people, places, facts, threads and meters.',
    statSheets: 'Fills in each character\'s stats.',
    choices: 'Writes the moves on the Choices card in the reply tray after each reply.',
    chapter: 'Writes the chapter summary when a chapter closes.',
    storySoFar: 'Condenses older chapters into one account of the story so far.',
    tidy: 'Checks memory for records that describe the same thing and merges them.',
    catchUp: 'Files older replies that are not in memory yet, when catch-up starts by itself.',
    catchUpNow: 'Files older replies that are not in memory yet, when you tap Run now.',
    carryOver: 'Writes the synopsis that opens a new chat continuing this story.',
    behaviorDrafts: 'Drafts World Info book entries and the other writing helpers.',
    outline: 'Writes a long-range outline of possible next chapters. It uses free, plan and local routes only.',
    shot: 'Picks the framing, shape, camera angle and each person\'s action when you ask for a picture.',
});

/** The kind of model each tier suits, shown on the card in place of the tier's name. */
export const TIER_NOTES = Object.freeze({
    quick: 'Suits a small, fast model',
    writer: 'Suits a model that writes well at length',
    cleanup: 'Suits a stronger, careful model',
});
