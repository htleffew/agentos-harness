# Request memory

Preview the memory for the next request or inspect the memory recorded for an earlier reply. The page shows chapter summaries, recalled records, what stayed out and why, and the sizes and cache details. The page needs an open chat whose story memory is on.

## What it does

**Request** starts on The next request; the other choices are the replies of this chat, newest first, the latest marked so. **View request memory** on a reply's receipt in [Review, Reply guidance history](page:sent) opens this page on that reply.

**Before the next send** holds **Edit next send (1x)**. Armed, the next request opens in an editor that shows its messages in JSON, or in YAML where SillyTavern provides it. Save sends your edited list once, Discard keeps the request as it was assembled, and Cancel generation stops the reply. The editor turns off after that one send.

For the next request, the view is built now from the chapter view, a [Recall](help:glossary) search on the text in your message box, and the [Tracker World Info book](help:glossary). For a past reply it shows the copy saved when that request went out, so a later edit, preset change or chapter rebuild leaves it unchanged. When the full record is unavailable on this device, the view can still show how many records it carried and its size.

### Chapter view

Which chapters went in full, which condensed account went with them and when it was rebuilt, and its size against its cap.

### Recall block

Each recalled record with its subject, kind, text, size and three scores (relevance, recency and importance). A line says why it was picked:

- pinned by you;
- its World Info entry fired;
- ranked by its scores;
- found by meaning search;
- a passage of an earlier reply.

A button opens [Memory book](page:world) on the reply that filed the record.

### Held out

Candidates that stayed out, each with its reason; Secret holder absent, Repeats your entry, Replaced, Below the cut, or Over the cap.

### Sizes

Tokens for the chapter view, the Recall block and the tracker entries against their caps, the memory notes above the chat history, and the whole request against its ceiling.

### Cache

The first message that changed since the previous request and roughly how many tokens after it were sent again, with whether the change came after the history or above it (a chapter closed, or something above the history changed).

### Prompt waterfall

Every message in the request in order, each with its role, its label, its own tokens and the running total. Where a previous request is known, the messages the provider keeps read **CACHED PREFIX**, a line marks the first message it sends again as **CACHE BREAK**, and the message that changed in each request shows under Previous and Current.

### Tracker World Info entries

The tracker entries that went out, the reply their values come from, and their size against the cap.

### World Info entries and roll

The World Info guidance entries that were sent with the reply, and an Action check roll as one line with its margin and degree.

### Trim warnings

Whether SillyTavern cut the chapter view or the Recall block from the request to fit.

A past reply can also list background receipts (its memory capture, memory jobs, a chapter that failed), and **The blocks as they went out** shows the saved text of each block. For the next request, **Previewed memory blocks** shows what the extension plans to send.

## Model calls and cost

Nothing on this page calls a model. The record is saved when a request goes out, and the next-request view is built when you open the page; both [run in code](help:model-calls).

## Why it works this way

- A past reply shows the saved copy, so the page answers what the model saw at that time even after memory has changed.
- The full record stays on this device, and the reply carries only the record ids and size, so the chat file stays small and the essentials travel with it.
- Every held-out candidate names its reason, so a missing fact can be traced to a cut, a cap or a newer record.
