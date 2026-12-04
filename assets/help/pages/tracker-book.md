# Tracker World Info book

The [Tracker World Info book](help:glossary) holds the current tracker values of the open chat (the scene, the characters, emotions, relationships and the other reply cards you have on) as Constant entries SillyTavern includes in reply requests. The extension writes one per chat. Open it in SillyTavern to read its entries.

## What it does

### Book in World Info

- The book name and the newest reply whose shown swipe has tracker values.
- **Open in World Info** opens the book in SillyTavern's editor.
- **Refresh from saved replies** writes the book again from the replies on screen.

Before any reply has tracker values, the page says the book is written once one does. When a write was refused, the page gives the reason. To export the book, use Export on SillyTavern's World Info screen.

### How it works

The book is rewritten after each reply is read and after a swipe, an edit or a delete, so an edit made in the World Info editor is replaced at the next rewrite. To correct a value, use [Story, Scene, Correct story facts](page:corrections).

Each write also sets the same values as chat variables, so a preset block or a World Info entry can read them, for example {{getvar::ri_scene_place}} for the scene's place.

## Model calls and cost

Nothing on this page makes a model call; writing the book [runs in code](help:model-calls). The values come from the background call after each reply that records what changed, on the routes in [Setup, Background jobs](page:background-jobs). The book reaches the model as World Info inside SillyTavern's reply request, right after Recall; its size also shows in [Review, Tracker token use](page:tracker-book-size).

## Why it works this way

- Tracker values are kept with each reply, so a swipe or a branch shows the values of the swipe on screen, and the book always copies them.
- A Constant book gives the model the live values with every reply through SillyTavern's own World Info, leaving the chat's own World Info slot free.
- The chat variables let presets and your own entries use the same values.
