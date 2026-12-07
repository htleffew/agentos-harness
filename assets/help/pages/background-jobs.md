# Background jobs

Background jobs lists each job the extension runs without a tap, with the routes it tries in order. A route is one place a model call can go, such as your desktop over Tailscale, the on-phone model, a free tier or a paid provider ([how model calls work](help:model-calls)). You can add, remove and reorder a job's routes, put them back in the recommended order and test a route. The page also holds the OpenRouter key for judgment calls, the on-phone model and a link to the desktop setup guide.

Open it when a job keeps falling back, when a paid route sits ahead of a free one, or to check that the desktop answers.

## What it does

### How it works

Each job tries free and local routes first, then paid routes within your monthly ceiling. When a route does not answer, the job moves to the next one and a note shows in the Quick action bar above the message box. The ceiling is US$5 unless you changed it in [Connections and models › Spend](page:spend).

### Jobs and their routes

Each card says what its job does and the kind of model that suits it: a small, fast model for a Quick job that needs a short answer, a model that writes well at length for a Writer job, and a stronger, careful model for a Cleanup job. The recommended routes, tried in order:

- **Judgment call** (Quick), short judgment questions such as whether an attempt needs a dice roll: the desktop, then the on-phone model.
- **Capture** (Quick), filing each reply's changes into memory: the desktop, the NanoGPT plan, an OpenRouter free model, OpenRouter (paid), then the Main API.
- **Stat sheets** (Quick), filling each character's stats, and **Choices** (Quick), the moves that fill the Choices card in the reply tray after each reply: both use Capture's routes.
- **Chapter close** (Writer), writing a chapter: the desktop, the NanoGPT plan, the Google AI Studio free tier, OpenRouter (paid), then the Main API.
- **Story so far** (Writer), the condensed account of older chapters: Chapter close's routes.
- **Tidy** (Cleanup), checking for near-duplicate records: the desktop, the NanoGPT plan, then OpenRouter (paid).
- **Catch-up map** (Writer), filing older replies that are not in memory yet when catch-up starts by itself: the desktop, the NanoGPT plan, then the on-phone model, which it uses only while the phone is charging.
- **Catch-up map, run now** (Writer), the same work when you tap Run now: the desktop, the NanoGPT plan, the Google AI Studio free tier, then OpenRouter (paid).
- **Continue in a new chat** (Writer), the synopsis for a new chat: the desktop when it has answered recently, the NanoGPT plan, OpenRouter (paid), then the Main API.
- **Instruction book drafts** (Writer), drafting World Info book entries and other writing helpers: Continue in a new chat's routes.
- **Story outline** (Writer), a long-range outline of possible next chapters: Chapter close's routes with every paid route dropped.

Under its name each card shows the job's last successful run on this device, for example "Last answered 14:02 today on NanoGPT plan (deepseek/deepseek-v4.1-flash), chat Seraphina - 2026-11-28@14h02m", or "No successful run on this device yet." The line updates while the page is open. Every attempt, failures included, is in the route log on [Connections and models › Spend](page:spend), where Fallback notices also sets how a fallback reaches you.

Each card lists its routes numbered in the order they are tried. Each route shows its kind (Local, Plan, Free or Paid), the model it asks for, and Skipped until a time while it rests, with the likely reason when the desktop did not answer. When a model needs a higher reasoning setting, its row shows the setting that worked.

- **Up** and **Down** move a route one place; your order is saved for that job.
- **Test** on a paid route, or on the Main API when your chat runs on a paid source, usually asks the route to list its models, which costs nothing, and shows "Answered in ... Healthy" or "No answer in ... Unhealthy". A route with no connection on this device says so.
- **Test on a plan or free route** (NanoGPT plan, an OpenRouter free model, the Google AI Studio free tier, or a saved profile on one of them) sends a request of one output token to check quota and reasoning. The Main API does the same when your chat runs on NanoGPT, an OpenRouter model whose name ends in ":free", or Google AI Studio, so a used-up quota shows there too. An account out of quota or rate limited shows the provider's own words, such as "A one-token request failed after 410 ms: Insufficient balance. Unhealthy." The request costs nothing on a plan or free tier and counts under Route test in the request stats on [Spend](page:spend).
- **Test** starts at reasoning off when it makes a model call. If the provider refuses that setting, Test tries higher settings. The last try lets the model choose. Test saves the setting that works. On a paid or desktop route with a saved setting, Test sends a one-token request to check it again. A paid test may count toward your monthly ceiling.
- **Test on the on-phone model** on a device that has none says the model runs only inside the app on your phone, after Gemma 4 E2B downloads there.
- A card warns when a paid route comes before a free, local or plan route. The Main API, always the last resort, is left out of that check, and the recommended order never warns; the warning follows every Add, Remove, move and Reset.
- **Test on the desktop route** also checks that the job's model is on the desktop and says whether it is loaded now. When the model is missing, **Download** (for example Download gemma4:12b) asks the desktop's Ollama to fetch it through SillyTavern, shows how long it has waited, and tests again when it finishes. A SillyTavern with no download route says so and gives the command to run on the desktop.
- **In the desktop app with no saved desktop connection**, the desktop route uses the Ollama on that computer (127.0.0.1:11434) when it answers there. Each desktop route names the address it found as the page opens, or says why the look failed, and Test looks again. The extension looks only at that computer's own address, at most every 10 minutes, and never on the phone.
- **The first time in the desktop app**, TauriTavern sends nothing to a local address until you trust it once in its own Allow custom endpoint window. The desktop route says so: tap **Test**, then choose **Trust & Connect** in that window. Test waits up to 2 minutes for your answer. After one look has answered, the extension looks on its own again; if the window was cancelled or never seen, the route says so (the window may sit behind the app, on the taskbar).
- When the desktop does not answer, the line says why as far as the extension can tell: Tailscale may be off on this phone or the desktop asleep, the phone is offline, or the desktop answered and its server is down. The same line shows on the route, in the fallback note in the bar and in the job's receipt.
- **Remove** takes a route out of the job. A job keeps at least one route, so removing the last one is refused.
- **Add a route** lists every route not already in the job: Desktop over Tailscale, NanoGPT plan, OpenRouter free model, Google AI Studio free tier, OpenRouter (paid), Main API, each saved connection profile by name, and the on-phone model for the judgment call. A route that needs a model shows the recommended model filled in, and the models the route lists to pick from; a saved profile uses its own model. **Add** puts it last.
- **Reset to recommended** appears while a job's routes differ from the recommended ones and puts the recommended routes back.

- **When the connection is busy** on each card sets what the job does while its connection is sending another request: **Wait in its queue** (recommended for every job but the judgment call) or **Use the next route**. The judgment call uses the next route by default, since it has a 1 s limit. A job with only one route left always waits. Time in line never counts toward a request's time limit.

A job that uses another job's routes says so and has no Up, Down, Remove or Add; change the routes on that job, or tap **Edit routes** to give it a separate list you can change. Reset goes back to the other job's routes. A note warns when your order puts a paid route ahead of a free one, and another when every route left is paid, since jobs then wait at the ceiling.

### Connections and their queues

Each connection the jobs use is listed: the Main API, each saved profile, each model on a plan or free tier, and a model server by its address, such as your desktop. A connection sends one request at a time and keeps the rest in line, in this order: your chat reply (nothing else goes to its connection while it is written), then tapped actions, judgment calls, capture and stat sheets, then the longer jobs. **Requests at once** raises how many go together, up to 4; 1 is recommended, since a desktop answers one at a time and a free tier can refuse a burst. While a job in the Quick action bar waits, its row in the job list says so, for example "Waiting for the model server at 100.97.15.107:11434, 2nd in line", and its log entry says how long it waited.

A rate limit rests its connection. When the provider says how long to wait, the connection rests that long and sends again; with no wait stated it rests 30 seconds, then 60, and a third rate limit in a row skips the route for 10 minutes. A job set to use the next route moves on while the connection rests.

A rate limit whose words name a usage limit, such as NanoGPT's "Weekly included input token limit exceeded" or a free tier's daily allowance, skips the route for 10 minutes at once (the Main API for 60 seconds), and the job goes on to its next route in the same run. Its receipt and log say the route "hit its usage limit". A limit per minute is an ordinary rate limit and rests as above.

### Decision model

The OpenRouter key for judgment calls is a hidden field, labeled with the model it calls, with **Save key** and **Remove key**. Judgment calls use the key on OpenRouter when the desktop and the on-phone model give no answer. It stays on this device, goes only to OpenRouter and is never shown again. With no key, those judgment calls go through your saved OpenRouter connection.

### On-phone model

A row shows whether the on-phone model (Gemma 4 E2B, a 2.0 GB download) is on the phone, downloading (with a percentage) or missing, with Download, Cancel or Delete. It answers judgment calls when the desktop does not. It downloads by itself the first time the phone is on Wi-Fi; Delete frees the space and keeps the download off until you tap Download.

### Desktop

**Desktop setup guide for background memory jobs** opens the guide for setting up your desktop route.

## Model calls and cost

Test on a paid route, the Main API on a paid source or the desktop usually asks for the route's model list without calling a model. A paid route with a saved reasoning setting sends a one-token request. A paid test may count toward your monthly ceiling. On the desktop route, Test may also check which models are loaded. Test on a plan or free route sends a one-token request at no cost. Test can send again if the model refuses the reasoning setting. Download asks Ollama for the model file.

A job can send again when a route fails or a provider refuses the reasoning setting. The route log and receipt show each reasoning retry. Paid answers count toward the monthly ceiling in Connections and models › Spend, including judgment calls that use the OpenRouter key. Story outline uses free, plan and local routes.

## Why it works this way

- The recommended order applies from the start, and this page shows and adjusts it.
- Paid routes run only when no free route answers, within the ceiling.
- One request at a time on each connection keeps a judgment call or capture from running past its limit while the desktop serves something else, and keeps a burst from tripping a free tier's rate limit.
- A route is checked only when a job needs it, and one that does not answer rests for 10 minutes. The Main API, your own chat connection, is never rested for one failure: the next job tries it again, and after three failures in a row it rests for 60 seconds. A Test that answers brings the route back at once.
- The on-phone model stays on the phone once downloaded, so judgment calls still answer when the desktop is off.
