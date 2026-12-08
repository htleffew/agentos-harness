# Writing guidance

How replies in the open chat are written and what the extension screens them for. Use it to pick a portrayal profile, edit the standing writing guidance, choose which scene checks go with a reply, set a length for each reply, or list phrases and NPC names the replies should avoid. Every change here applies to the open chat only; the prompt folds apply across chats and are the same prompts [Setup, Prompts](page:prompts) lists.

## What it does

### Writing profile

**Portrayal intensity** starts on Follow live writing guidance. Grounded realism and Heightened drama add a shared profile to this chat, and its text shows below the picker; character material from the card still comes first. **Customize portrayal profiles** holds **Grounded portrayal** and **Heightened portrayal**.

### Live writing guidance

A fold with the standing guidance for how replies are written, marked Default or Customized, up to 12,000 characters:

- **Save guidance** keeps your edit for this chat.
- **Discard draft** drops an unsaved edit.
- **Restore default** puts the installed text back for this chat, and **Undo restore** reverses that.
- **Compare with installed default** shows your text beside the installed one.
- **Named variations** saves the draft under a name, loads a saved one into the draft, and applies, renames, copies, exports or removes it.
- **Import variation** reads a variation file.
- **Undo removal** brings back a variation you removed.

### Continuity guidance

A fold with the same buttons, for the continuity guidance that goes with a normal reply.

### Continuity guidance for this chat

Each scene check has a tick, and all of them start ticked. A check your preset already sends shows ticked and locked, marked Theirs with the preset block's name, and the extension leaves its own copy out. **Open feature settings** opens [Setup, Advanced](page:v10), where the Continuity guidance feature is switched for the chat.

**Customize individual scene checks** holds:

- **Physical realism check**
- **Social realism and character fidelity check**
- **Pacing and prose check**
- **Information and continuity check**
- **People keep their own goals check** asks the model to keep a character's aims, pride and limits that hold when someone is warm to you.
- **No soft landing check** asks the model to end a reply on something still in motion, with room for you to act, and to leave out reassurance, a lift or a tidy answer.
- **Solo scene**, **Ensemble scene** and **Uncertain cast**, one of which goes out depending on who is in the scene
- **Continuing a reply**, used for a Continue

### Turn length

**Set a word range for each reply** starts Off. When it is on, the extension sends a word range and a dialogue share with the reply request and the opening request. The extension counts the words inside quotation marks and works out their share of the reply. If the highest number is at or below the lowest, the extension raises the highest to 50 words above the lowest.

- **Lowest word count** takes a number from 100 to 2000 and starts at 400.
- **Highest word count** takes a number from 150 to 3000 and starts at 650.
- **Dialogue share, percent** takes a number from 0 to 100 and starts at 70.

Notes shows the reply's word count and dialogue share beside the target. When a reply falls outside the range, or more than ten points away from the target share, Notes shows whether it was over or under. The extension asks the model not to copy the length of earlier replies. The count and the target appear on one line, starting with your next reply.

### Reply screening

- **Stock phrases to avoid** and **New NPC names to avoid** are lists, one entry per line, with **Save list**, **Discard draft**, **Restore default** and **Add missing defaults to draft**. Matches appear in the reply's Notes.
- The **Vexa banned words** switch starts Off. When it is on, the extension screens each reply against a bundled copy of the Vexa reference preset's ban list as well as your **Stock phrases to avoid** list, and checks for a half smile or an almost laugh, a freeze used as the whole reaction, and a reassuring phrase. The copy is fixed, so edits to that preset do not change it. Matches appear in the reply's Notes.
- **Show the count and dialogue share** starts Off. When it is on, Notes shows the word count and dialogue share even when no Turn length target is set.
- **Review recent writing with the reply** starts Off. On adds a short review of recurring writing patterns once at least two earlier story replies exist; the Notes show which revisions support each finding. **Customize the writing review prompt** holds **Same-reply writing review**.
- **◇ How it ran · multiple stages** shows how the two stages run; screening when the reply is accepted, and the review with the reply request.

### Writing discipline

Three screens add to the stock phrase check. Each one shows its matches in the reply's Notes.

- **Extra stock phrase checks** starts On and also screens definitive verdicts, summarized thinking, labeled feelings and frozen moments.
- **Show, don't know** starts Off and screens narration that states what nobody on screen could know yet.
- **End on tension** starts Off and screens replies that close the scene with a neat wrap-up, then asks for the moment to stand.

The screens point at wording only, so the voice stays yours.

## Model calls and cost

Nothing here adds a model call. The portrayal profile, the live writing guidance, the turn length target, the continuity guidance and the writing review ride SillyTavern's reply request on the Main API. Reply screening and the turn length line [run in code](help:model-calls) after the reply arrives.

## Why it works this way

- Guidance lives per chat, so one story can run grounded while another runs heightened, with the shared prompts kept once in Setup, Prompts.
- Your preset and the extension can both supply checks; one your preset already sends is marked Theirs, so the reply gets one copy.
- Screening runs in code, so it costs nothing and adds no wait.
