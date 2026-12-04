# Library

Every Quick action you have, grouped by kind. A Quick action holds its name, icon, prompt or next-reply guidance once, so using it in play takes one tap ([Words this guide uses](help:glossary)). Use the Library to add, edit, copy, delete, import or export Quick actions, or to pin one to the Quick action bar.

## What it does

### The list

- The kind picker and **Add** start a new Quick action of that kind.
- **Import** opens the import view.
- **Export** downloads the whole library as a JSON file.
- **Undo** (shown with what it undoes) restores the library as it was before your last change.
- **Search quick actions** filters the list as you type.

Each kind is a fold with its count, its cost, and its actions. Each action has **Pin** or **Unpin**, **Edit**, **Duplicate** and **Delete**. A deleted action moves to a **Deleted** fold, where **Restore** brings it back.

The kinds, in the order the page lists them:

- **Reply suggestions** writes a list of choices for what could happen next, such as a new NPC who could enter. It makes its own model call.
- **Swipe** writes a new version of the last reply, with optional next-reply guidance.
- **Continue** extends the last reply, with optional next-reply guidance.
- **Impersonate** writes your Persona's next message into the message box.
- **Next-reply guidance** queues its saved text for the next reply.
- **Action check** rolls a d20 for an attempt, with a stat and a difficulty, and sends the result.
- **Review** opens [Review, Reply guidance history](page:sent), or [Review, Context & memory](page:context) when its Opens setting says Context, for the reply it is used on; with no reply, it opens that page.

### The editor

Every kind:

- **Name**, up to 20 characters.
- **Icon**.
- **Show on the bar**; turning it off keeps the action in More (the More menu at the end of the Quick action bar) and the Library.
- **Order the bar** opens [Quick actions, Bar](page:quick-bar).

Reply suggestions, Swipe, Continue and Impersonate also show **Connection**, the route the action uses, with **Open Connections**.

Reply suggestions:

- **Count** starts at 4, from 1 to 12.
- **Length** starts on Medium; Short is the other choice.
- **Random instruction list** starts on None. Choose a list to draw an instruction from for this request.
- **Open results automatically** starts On; off keeps the sheet closed and shows the count on the bar.
- **Prompt**, with **Restore default prompt**.
- **Insert mode** starts on Insert at cursor; Replace the message box is the other choice.

Impersonate has **Prompt** (empty uses the default), **Insert mode** and **Next-reply guidance**.

Swipe, Continue and Next-reply guidance:

- **Next-reply guidance**, with **Insert a variable** to add {{user}}, {{char}} and the like.
- **Private or Visible**. Private guidance goes to the model as `[System note: your text]` in the system role, just before your message. Visible guidance is added to your own message as `[OOC: your text]`. Your wording is sent as you wrote it inside the brackets.
- **Required or Optional**; required guidance gets a Follow-through check, which reads the reply and looks for evidence that it happened.
- **Roll a d20 with it**, rolled in code and kept with the action. **What the roll decides** says what the number settles: Success, Drama, Danger, Shock, or your own words such as how urgent. The model gets one line, for example `[System note: The d20 rolled 18 of 20 for danger: very high.]`. Success uses five outcomes from fails badly to succeeds well, and anything else uses five levels from very low to very high. Words you type join the choices when you save, and **Remove one of your choices** takes one out.
- **Fresh start**: Off, This action, or Next five replies. Starts Off. Either of the last two asks the model for new phrasing that stops echoing earlier prose.

Action check has **Stat**, **Difficulty** and **Who rolls** (Me or The character). Review has **Opens** (Reply guidance history or Context).

### Import

**Choose a JSON file** or **Paste JSON instead** reads a Roleplay Instructions library, a World Info book or a Quick Reply export. You review what the file holds before **Import reviewed file** adds anything.

## Model calls and cost

Editing the library [runs in code](help:model-calls). When used, Reply suggestions is 1 model call with the amber dot, on the connection chosen for Give me choices in [Connections](page:settings) (the Main API until you choose a Connection Profile or Automatic). It is metered: when a paid route answers, including a Main API on a paid provider, the cost counts toward the monthly ceiling in [Connections and models › Spend](page:spend). The Choices card in the reply tray is separate; it fills itself after each reply on the Capture list in [Background jobs](page:background-jobs). Swipe, Continue and Impersonate ride SillyTavern's reply request. Action check, Review and Next-reply guidance run in code.

## Why it works this way

- Each kind shows its cost before you tap, so you know whether an action spends.
- Delete moves an action to the Deleted fold, so a stray tap loses nothing.
- Import shows what a file holds first, so nothing lands in your library unseen.
