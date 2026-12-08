# Random story events

Combine options such as a complication and stakes into a possible event for the model to write.

## What it does

**Add event list** opens the name form. **Create** makes the list and opens its editor. Tap a list's name or **Open** to come back to it. Turn a list on for this chat or use **Export** to download it. **Remove from this list** keeps its entries in the book. **Delete event list** deletes its entries from the Instruction book for every chat using the list. **Bring the used items back** lets this chat roll items from a list it has used up.

If you use [Plot offers](help:glossary) (optional developments the extension offers apart from these lists), a note says whether they are on for this chat, with **Change plot offers**. **Customize in-chat story event wording** holds **Story event wording**, the sentence that turns the rolled parts into an order. **Customize Write with AI prompts** holds the prompts the item writer uses:

- **Writing story event items**
- **Working in different settings**
- **Situation item guidance**
- **Complication item guidance**
- **Event driver guidance**
- **Event tone guidance**
- **Event stakes guidance**
- **Rewriting events to work anywhere**
- **Story event item writer: system message**
- **Event rewrite: system message**

### Edit events

Opens when you tap an event list's name or **Open**. **When an event happens**:

- **Chance of an event each reply (%)** starts at 10.
- **Wait after an event (replies)** starts at 5.
- **Keep sending the event for (replies)** starts at 0.
- **No events before reply number** starts at 0.
- **Count these as big events** starts Off; on, nothing new starts for a while after one of its events.
- **Sent as** starts on System note.

Each category card, for a new category:

- **Name of this category** is shown to the model in front of the picked item.
- **Use this category** starts On.
- **Shared list** starts on Its own list; choose a shared list to draw options from it.
- **Pool** starts with nothing ticked, which uses every value that is on; a shared value can carry a weight from -10 to +10.
- **How it changes** starts on New pick every time; the others are Keep for a random number of events and Keep until I turn it off.
- **Pick count** starts at 1, up to 5.
- **How the picks share the reply** appears for a count of 2 or more and starts on All together; the others are One per beat and One per paragraph.
- **Retire an item once it has happened** starts Off.
- **Use every item before repeating** starts On.
- **Wait before an item can return (picks)** starts at 0.
- **Never use items tagged** starts empty.

Each item of a category's own list can wait for something with **Use this item only when** and **Characters in the scene, at least** (0).

Below the categories sits a fold headed **Advanced roll settings**. It holds **How a roll is built** with every option listed here, the tag pairs and the saved category settings.

- **Add category** asks for a name; a second button adds the stakes list when the list has none.
- **Import options from a preset or plugin file** reads value lists from a file on this device into shared lists.
- **Most categories in one roll** starts at 6.
- **Smooth the rolled parts into prose** starts Off.
- **Show adult lists** starts Off and applies to every list.
- **Pairs of tags that are never picked together** starts empty, written as tag+tag.
- **Save the current settings under a name** keeps a named setup of the categories, and **Settings used in this chat** picks one for the open chat only.
- **Roll an example event** shows exactly what the model would receive; nothing is sent or saved.
- **Save event list** keeps your edits.

## Model calls and cost

Rolling runs in code. **Write items with AI** and **Make these work anywhere** each start [1 model call](help:model-calls). **Smooth the rolled parts into prose** adds one call when an event fires. If the call fails or times out, the rolled parts go out as they are.

## Why it works this way

Keep items in categories so the extension can draw a complication, a place and stakes separately. An event list lives in an Instruction book and can use shared lists for some or all of its categories.
