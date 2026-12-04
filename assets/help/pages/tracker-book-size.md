# Tracker token use

How many tokens the [Tracker World Info book](help:glossary) adds to each request of the open chat, and which cards take the most room.

## What it does

### Tokens by entry

A line gives the book's size against its cap, for example "The tracker uses 420 tokens of 600". SillyTavern sends the book at depth 1, after the Recall block. Each entry is listed by card or character with its size.

- When cards were left out to stay inside the cap, a warning names them; the Recall block keeps sending those values.
- When the book could not be written, the reason shows in place of the size.
- The list appears once a reply has tracker values.

To open or refresh the book, go to [Tracker World Info book](page:tracker-book).

## Model calls and cost

Nothing on this page calls a model; the size is read from what the chat already records about the book ([how model calls work](help:model-calls)).

## Why it works this way

- The Tracker World Info book feeds the model the current tracker values, and Recall leaves those values to it.
- The total shows the book's contribution to each request. Use [Request memory](page:what-was-sent) to check other parts of one request.
