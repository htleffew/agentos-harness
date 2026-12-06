# Random instructions

Give the model occasional instructions for its next reply.

## What it does

**Add instruction list** opens a form. Enter a **Name** and tap **Create** to open it. **Cancel** closes the form. **Use an existing book** opens the book picker. Choose a book and tap **Open**. If you picked a Lore book, **Convert to an Instruction book** makes an editable copy named after it with "(Instruction book)" at the end. With a chat open, the copy takes the Lore book's place in that chat, and the Lore book is turned off for that chat only; it stays unchanged in World Info. **Set up this chat** opens [Setup, Advanced](page:v10) when the three lists are empty and a chat is open.

Each card in **Your instruction lists** shows its name and book. Under **When this list is used**, see its size and timing, turn it on for this chat, or change its per-reply limit. Tap the name or **Open** to see the entries. **Export** downloads a World Info file. **Remove from this list** keeps the entries in their book. **Delete this list** removes the entries from an Instruction book for every chat using them.

**How many instructions can be sent per reply** starts at No limit. Choose One per reply, One Send-together group per reply, or At most this many per reply (1 to 20).

Under **Wording sent to the model**, open **Customize in-chat instruction wording** to edit the four prompts used around an instruction:

- **Instruction framing** puts "In this reply," in front of the instruction.
- **First reminder framing** is used the first time a missed instruction is sent again.
- **Final reminder framing** is used the last time it is sent again.
- **Player agency in instruction notes** is the line added to each note that leaves your Persona's words, choices and thoughts to you.

**Customize Write with AI prompts** holds **Writing instruction versions**, **Writing model-directed versions** and **Instruction writer: system message**, the prompts that **Write versions with AI** sends. Every prompt fold here is the same prompt [Setup, Prompts](page:prompts) lists, and an edit applies across chats.

### Edit instructions

Opens when you tap an instruction list's name or **Open**. The top card repeats the on switch and the per-reply limit. **Add instruction** opens a new instruction; each instruction card has an On switch, chips that sum up its timing, and **Edit**, **Move up**, **Move down**, **Copy** and delete.

The instruction editor:

- **Name of this instruction**, seen only by you.
- **When it is allowed** starts on Always allowed; Only when these words appear adds **Words**, Only when this pattern matches adds **Pattern**, and both add **Where to look**.
- **Chance to send each reply (%)** starts at 10.
- **Keep sending for (replies)** starts at 0, which sends it once.
- **Wait before sending again (replies)** starts at 5.
- **Do not send before reply number** starts at 0.
- **Only-one group** starts empty; instructions with the same group name compete, and only one of them goes out per reply.
- **Weight in its Only-one group** starts at 100; a higher number wins more often.
- **Only once per chat** starts Off.
- **Send-together group** starts empty; with the list limited to One Send-together group per reply, instructions sharing this name can go out together.
- **Sent as** starts on System note; the others are Out-of-character note, Line spoken by the character, and Exactly as written.
- **Where it is placed** starts in the chat, counted from the newest message, with **Messages from the newest message** at 1.
- **Actor** and **Target or subject** pick who acts and who is affected in versions the AI writes.
- **Versions** holds the wordings; one is picked at random each time, and every version is used once before any repeats. **Write versions with AI** and **Add a version yourself** add more.
- **Notes for yourself** is never sent.
- **Save instruction** keeps the change.

## Model calls and cost

The extension picks instructions in code and sends them with SillyTavern's reply request. **Write versions with AI** and **Rewrite with AI** on a version each start [1 model call](help:model-calls). Choose their routes in [Setup, Connections](page:settings).

## Why it works this way

A list can have its own Instruction book or share one with other lists. Switch each list on or off per chat. To choose book storage, open [Story controls, Story pacing](page:set-rules).
