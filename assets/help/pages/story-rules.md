# Story rules

Rules that act when the story reaches a point you name. Each rule is one sentence built from pickers; when a card value, a [Pending thread](help:glossary) or the reply count meets its condition, the next reply carries private next-reply guidance or an event item joins a roll. Use it to make the story answer to numbers the extension already tracks, such as a character's Angry meter or the story clock.

[Story, Story rules](page:story-rules-link) has a link to this page, since many rules read character meters.

## What it does

### Story trackers

A tracker follows a number through the story, like Suspicion rising while someone hides something. Rules and the reply check read it, and nothing here calls a model.

**Add Suspicion**, **Add Exhaustion** and **Add Tension** start a tracker with a range of 0 to 10 and Capture updates. Each tracker card shows its value and range and has **Remove**. Under the card:

- **How it updates** picks Capture, which reads each reply and moves the number, JS drift, which moves a fixed step each reply, or Rules or manual.
- **Step per reply** appears under JS drift and gives the size of the step.

**Add your own tracker** opens a fold with **Name**, **From**, **To**, **How it updates** and **Step per reply**, then **Add this tracker**. Two trackers cannot share a name.

### Story rules

**Kept with** starts on This chat, which keeps the listed rules in the open chat. Picking an event list keeps them with that list, so they work in every chat where the list is on; a list that is off in this chat is marked so. With This chat picked and no chat open, there is nothing to show until you open one.

When some rule would fire with the next reply, a note headed With the next reply lists it. **Add rule** adds a blank rule. Each rule card has an on switch beside its sentence, the pickers below, and **Remove rule**.

**When** picks the condition:

- A card value vs a number. Pick the **Value**, one of a character's eight meters, each 0 to 10, grouped under Feelings (Happy, Angry, Sad, Scared) and Body (Energy, Pain, Arousal, Intoxication); the help under it gives the meter's meaning. Then pick **Whose** (names from this chat's cards, or Anyone), **Compared** (is at least, is at most) and **Number**.
- A card value moves. The same meter and whose, and a **Step**, a rise or fall in one reply of a chosen size (1 to 5) or more.
- A story tracker vs a number. Pick the **Tracker**, then **Compared** (is at least, is at most) and **Number**.
- A Pending thread falls due. **Due within** an amount of story time in minutes, hours or days, read from the thread's due time against the story clock.
- The reply count. A **Reply number**; the rule holds from that reply on.

**Then** picks the effect:

- Private direction, with its wording in **Next-reply guidance**, up to 600 characters.
- Item in the next event roll, which lets a picked item join that list's next roll once.
- Event item available, which puts a picked item in the list's pool from then on.
- Set a story tracker, Add to a story tracker, or Reset a story tracker, each with its **Tracker** and, for set and add, a **Number**.
- Run the surprise next reply, which rolls the surprise with the reply after the one the rule fired on.

For the two item effects you also pick a **Event list** and an **Event item**; the item stays out of rolls until the rule fires.

A rule saved before the eight meters that read an older meter with the same meaning now reads Angry or Scared. A rule that read an older meter with no match, the relationship level or a Heart Engine faculty shows "This rule reads a value the extension no longer tracks" and never fires; **Edit** starts its condition again and **Delete** removes it.

**How often** offers Once in this chat, Each time it becomes true (it waits until the condition has been false once), and At most every N replies, with **Replies between**.

### How it works

Rules are checked after each reply is read into memory and again before each reply. A rule that fired is stored with its reply, per swipe, so a Swipe or a delete takes the firing back and a once-only rule can fire again. The receipt of each reply in [Review, Reply guidance history](page:sent) lists the rules that fired with it.

### Random instructions

Rules leave instruction lists alone; a rule's Next-reply guidance goes out on its own with the reply it fires on.

### Random story events

The two item effects use choices from [Random story events](page:events). A rule saved with an event list travels with that list.

### Random writing style

Rules leave style lists alone.

## Model calls and cost

Nothing on this page calls a model. Rules [run in code](help:model-calls); guidance from a fired rule rides SillyTavern's reply request, and a fired item joins a roll that also runs in code.

## Why it works this way

- Rules are built from pickers, plus one text box for the wording for next-reply guidance, so every rule is one code can read and check.
- Card values move in steps of -5 to +5 and stay between 0 and 10, which is what the Step condition reads.
- No rule switches a preset block or a World Info entry; rules add to a reply and leave the rest of your setup as it is.
- A firing stored with its reply follows the chat's history, the same way fired World Info entries do.
