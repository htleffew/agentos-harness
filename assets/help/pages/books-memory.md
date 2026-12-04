# World Info permissions

Choose the Base books this chat reads and see the Memory books and Instruction books the extension made. A Base book is a Lore book attached to this chat.

## What it does

### Base books

Choose a book and tap **Add Base book** to use its starting facts. To assign guidance or reference material, open [World Info books](page:books). Add as many as this chat needs. **Remove from Base books** takes a book off this chat's list. **Facts for the opening** lets you pick entries to include in the [First message](page:opening). A Lore book stays read-only in the extension.

**Recall manages this book** is available when SillyTavern's entry settings allow Recall to handle the book. **Review older books** lists books the extension may have made before it recorded ownership. Use **This book was made by the extension** only for an older book you recognize as its own.

### Books the extension made

**Open in World Info** opens a book in SillyTavern. **Memory books from deleted chats** lists books you can delete when you no longer need them.

**New Instruction book** makes a book for directions and events. **Receive story events** chooses which Instruction book gets the events from chapter review. Events wait in [Memory](page:memory) until you review them and an Instruction book is available.

### Draft entries from a description

Choose an **Instruction book**, the **Kind** of entries, and **What the entries should do**. Tap **Draft entries** to review the result, then **Add the ticked entries** to save your choices or **Drop the draft** to close it.

## Model calls and cost

**Draft entries** starts [1 model call](help:model-calls) using the route for Instruction book drafts in [Setup, Background jobs](page:background-jobs). If a draft fails its checks, the extension asks once more. The book picker and save controls run in code.

## Why it works this way

The extension reads Base books for your story's facts and guidance. It writes saved story records to Memory books and random instructions, events, and style choices to Instruction books it made.
