# Random writing style

List choices for mood, pacing, or prose that the extension can give to the model when it writes replies.

## What it does

**Add style list** opens the name form. **Create** makes the list and opens its editor. Tap a list's name or **Open** to revisit it. Turn a list on for this chat or use **Export** to download it. **Remove from this list** keeps its entries in the book. **Delete style list** deletes its entries from the Instruction book for every chat using the list.

While a style list is on for a chat, one style order built from its categories that are on goes with every reply. **Customize in-chat writing style wording** holds **Writing style wording**. **Customize Write with AI prompts** holds **Writing style items** and **Style item writer: system message**.

### Edit writing choices

Opens when you tap a style list's name or **Open**. The editor matches the [event editor](page:events), with these differences:

- **When it is sent** holds only **Sent as**, since a style list sends with every reply while it is on.
- Each category adds one line to the style order and keeps its pick for as long as you set.
- **Chance to be used when a new pick is due (%)** starts at 100.
- **Rest after each pick ends (replies)** starts at 0.
- **Words added after the pick** is sent in brackets after the picked item.

A style item can carry three optional lines that apply while it is the pick:

- **Added to every story event**
- **Question asked about the reply**
- **Note sent with the reply after it**

## Model calls and cost

Style choices are picked in code and sent with SillyTavern's reply request. **Write items with AI** starts [1 model call](help:model-calls) when you tap it. Edit the prompts under **Customize Write with AI prompts**.

## Why it works this way

A style list can send a pick from each active category. Set how long a pick lasts so mood can stay steady while reply length or pacing changes more often. Style and event lists are kept in Instruction books, with separate controls for what each sends.
