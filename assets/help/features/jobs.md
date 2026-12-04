# Background jobs

Background jobs are the model calls the extension starts around a reply with no tap, plus a few tapped jobs that use the same route chains. [Setup, Background jobs](page:background-jobs) lists each one with the routes it tries in order.

## What it does

Each job belongs to a tier that sets how hard the cloud routes think when you tap it: Quick (no reasoning), Writer (low) and Cleanup (high). A job that runs in the background, and the desktop, ask for reasoning off, and each step leaves room for reasoning beside the answer, so a model that reasons anyway still answers. When reasoning takes the whole room, the log says the model spent its budget reasoning.

- **Judgment call**: short yes or no items, tried on the desktop and then the on-phone model.
- **Capture**: keeps the story's records after each reply. Stat sheets and Choices use the routes of Capture.
- **Chapter close**: writes a chapter when one closes. Story so far and Story outline use its routes; Story outline drops every paid step, so it never spends.
- **Tidy**: merges records that describe one thing and cleans up entries, on the Cleanup tier.
- **Catch-up map**: reads an older chat in the background so memory can catch up; **Catch-up map, run now** is the same work when you start it.
- **Continue in a new chat**: writes the carry-over for a new chat. Instruction book drafts use its routes.
- **Picture shot**: the one short call a Picture tap makes for the framing ([Scene pictures](page:scene-pictures)). It runs on your desktop alone and waits for it, with no cloud route unless you add one.

A job that shares another job's routes says so on its card, and its order is changed on the job it follows.

### In the Quick action bar

While a longer job runs, a small chip beside the pins shows a gear and the job's short name: Chapter, So far, Catch-up, Rebuild, Tidy, Carry-over or Drafts. It appears once the job has run for a second. When the job finishes, the chip turns green with a check and says what is ready, such as "Chapter filed: The Docks at Night" or "Tidied: 3 merged, 1 flagged"; tap it and **Open** takes you to the page that holds the result. The done mark clears once you have seen it, or after a minute. A failed job turns the chip to a warning sign with its reason, **Retry** and **Open the page**, and stays until you choose one or Dismiss. The chip never takes the place of a request you tapped and are waiting on.

A tap on the chip lists the jobs running now and the ones that finished recently, each with its route and time. Capture and judgment calls run after every reply and stay off this list; [Connections and models › Spend](page:spend) counts each of them under Requests by day, and its route log lists every attempt. When the capture or the Choices request for a reply fell back to a later route, that reply carries a small route mark with the answering route's name; tap it for the attempts. Fallback notices on the Spend page turns the mark off or adds a pop-up per outage. Nothing about a job is added to the chat, so no note reaches a prompt.

Each page that holds a result shows its last successful run in this chat: "Last chapter filed yesterday 22:10" under The story so far in [Memory book](page:world), the last catch-up or rebuild at the top of the Memory book, and "Last tidied 14:02 today, 3 merged" under Upkeep in [Setup, Memory](page:memory).

## Model calls and cost

Each run of a job is one model call on the first route that answers ([how model calls work](help:model-calls)). Paid steps count toward the monthly ceiling in [Connections and models › Spend](page:spend) and are skipped once it is reached; the job then waits for a free or local route. Test on a route asks it for its list of models, which costs nothing.

## Why it works this way

- Jobs pick their route by themselves with no approval step; the jobs page shows the order and lets you change it.
- The desktop comes first because it is free and keeps your story on your own machines; the NanoGPT plan and free tiers come next, and paid routes last.
- Each connection sends one request at a time, with your chat reply first in line, then tapped actions, judgment calls, capture, then the longer jobs. A busy connection makes a job wait its turn, or use its next route when it is set to ([Background jobs](page:background-jobs)).
- A rate limit rests its connection for the wait the provider states, else 30 seconds, then 60; a third in a row rests the route for 10 minutes. A rate limit that names a usage limit, such as a weekly plan quota, rests the route for 10 minutes at once, and the job goes on to its next route.
- A route that fails is rested for 10 minutes, so a desktop that is off costs at most one short probe. The Main API, your own chat connection, is never rested for one failure: the next job tries it again, and after three failures in a row it rests for 60 seconds.
- A job that fails on every route tries again after 30 seconds, 1 minute, 2 minutes and 5 minutes, then waits for your next reply or Retry, so nothing is sent while the chat stands still. The log keeps one entry for those tries, with the number of retries.
