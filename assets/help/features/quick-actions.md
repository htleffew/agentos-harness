# Quick actions

A quick action is a saved tap. The quick action bar above the message box holds the ones you pin, and [Quick actions, Library](page:quick-library) holds every saved one by kind. Pins are edited in [Quick actions, Bar](page:quick-bar).

## What it does

### Kinds

- **Reply suggestions** writes a set of options for your next move and shows them in a sheet; it is 1 model call, extra request, and its icon carries the amber dot ([how model calls work](help:model-calls)).
- **Swipe**, **Continue** and **Impersonate** run SillyTavern's reply request with the saved next-reply guidance inside it. A tap opens the Generate sheet first, where you can add words for this one run.
- When a **Swipe** run from the Generate sheet saves its new version, the version it replaced is removed from the reply, so it stays out of the chat file and cannot be swiped back to by accident. **Old version removed** shows in the bar for about a minute; its **Undo** puts the old version back as an earlier swipe. The reply's receipt in [Review, Reply guidance history](page:sent) says when the old version was removed. **Continue** adds to the reply and removes nothing.
- **Next-reply guidance** adds its saved words to the next reply and runs in code.
- **Action check** rolls a die for an attempt and runs in code. It leaves the bar while the Dice feature is off in [Setup, Features](page:v10).
- **Review** opens what was sent with the newest reply and runs in code.
- **Picture** draws the newest reply's moment on your image desk ([Scene pictures](page:scene-pictures)); it is 1 model call, extra request (the Picture shot), and its icon carries the amber dot.
- **Select messages** puts a tick box on every message so you can hide or show several at once, and runs in code. Each message's menu has Select messages too, which starts with that message ticked.
- [**Find in chat**](help:find-in-chat) searches the conversation and can replace text.

### The bar to start with

The bar starts with NPC options, Swipe, Continue, Review and Bring in conflict. Impersonate, Action check, Picture and Select messages are also built in for the bar.

### Hiding and showing messages

A hidden message stays in the chat, greyed with SillyTavern's hidden mark, and SillyTavern leaves it out of what it sends to the model.

1. Tap **Select messages** in a message's menu, or in the bar's More list.
2. Tap a message or its box to tick it; tap again to untick. **All** ticks every message in the chat and **None** clears the ticks. The bar above the message box shows how many are ticked.
3. Tap **Hide** or **Show**. A note under the bar says what changed, for example "Hid 12 messages. 3 were already hidden." SillyTavern's own notices, such as narrator lines, stay as they are, and the note counts them.
4. Tap **Done** or press Escape to put the boxes away. Opening another chat puts them away too.

A message you hide stays hidden when a chapter is undone. While a chapter covers a message, the chapter can still go to the model in that message's place after you show it.

### Built-in quick actions

- Dress me, saved guidance that describes the outfit you wear for the scene.
- For Swipe and for Continue: More emotional, More romantic, Bring in conflict, Add a plot twist, Back to character and Fix world facts. Fix world facts also repairs the facts a reply got wrong.
- For Impersonate: Respond naturally as me, Do something bold, Introduce an NPC, Initiate an intimate moment, Continue an intimate moment, Introduce a plot twist and Make it more dramatic.
- NPC options, a Reply suggestions quick action that offers four new people who could enter the scene.

A built-in can be edited; Restore default prompt puts its shipped wording back, and hiding one keeps it out of the lists until you show it again.

### Editing a prompt from the bar

The Generate sheet that opens from a bar icon shows the prompt that action sends, under **The prompt this action sends**, above the box for this run's words. It starts folded to three lines; **Show all** opens the whole prompt and **Fold** closes it again. For Reply suggestions it is the action's Prompt; for Swipe and Continue it is the Next-reply guidance; for Impersonate it is the Prompt, or the Next-reply guidance when only that holds wording. A plain Swipe or Continue has an empty prompt, so it runs SillyTavern's own swipe or continue until you write one.

1. Tap the icon on the bar, then tap into the prompt and change it.
2. **Use for this run only** keeps your edit for the next Generate and saves nothing; the action keeps its saved prompt. Closing the sheet keeps the edit as a draft until a run uses it.
3. **Save as this action's prompt** saves it as the action's prompt, the same as saving it in [Quick actions, Library](page:quick-library), so the Library shows the same text and its **Undo** takes it back.
4. **Undo my edit** puts the saved prompt back in the box.
5. On a built-in action whose saved prompt you changed, **Restore the original** puts the shipped prompt back and keeps your other settings.

Generate sends the prompt in the box with your words for this run in the same request, in the order a saved prompt goes: the prompt first and your words after it.

### Press and hold

Press and hold on a bar icon shows what it runs, its cost words and its connection, with Edit. A tap opens the Generate sheet ([Words this guide uses](help:glossary)) for Reply suggestions, Swipe, Continue and Impersonate, and runs Action check, Review and Next-reply guidance at once.

## Model calls and cost

Only Reply suggestions makes an extra request. Swipe, Continue and Impersonate ride SillyTavern's reply request. The Action check, Review and Next-reply guidance kinds run in code. When a Reply suggestions sheet already holds results for the same reply and settings, it reopens them and makes no call.

## Why it works this way

- A tap on an icon that can call a model opens a sheet first, so a stray tap never spends a request.
- The amber dot marks only the kinds that can start an extra call.
- The bar holds a few pins and More holds the rest, so the bar stays one row on the phone.
