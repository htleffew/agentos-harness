# Changelog

## 10.0.128
- **Image pipeline:** Unified scene facts through promptScene with a regression check (`tests/t_scene_fields.js`), synced act vocabulary across the extension and Image Desk, and cleaned shot-call glossary formatting.

## 10.0.127
- **Living World banks:** The six pools now carry the full V7.132 reference corpus, 3,195 new entries for 3,403 in all, the controller-vocabulary lines included. The spark wording replaces those terms at send time, and the spark header says to use what fits the scene and ignore the rest.

## 10.0.126
- **Living World banks:** The six pools now carry the full V7.132 reference corpus, 3,155 new entries for about 3,360 in all, each sourced and tagged.

## 10.0.125
- **Living World banks:** The six pools now carry 720 more moments from the V7.132 controller, at least 100 per pool, each sourced and tagged.
- **Standard book:** The standard Instruction book shows in World Info permissions, and the page says the books are copies while prompts come from settings.
- **Writing style:** The guide says where the Writing Vibe bundle lives, and the random style lists stay off until you turn one on.
- **Full Mode choice:** The action chosen by the pre-turn draw now happens in the reply, and the draw sees emotion meters, holding back and active subgoals.
- **Automatic events:** They follow World liveliness, pause in a calm window, and take one of the reply's new-thing slots. The Minimalist preset turns the switch off.
- **Goals and rules:** A subgoal carries Now, Pressure or Background and an ends when line. A rule can send a direction and reset a tracker in the same firing, and a goal or rule can start a calm window.

## 10.0.124
- **Automatic story events:** The switch applies to every chat. It rolls one story event from the built-in banks before each reply, and the event wording fits the parts to the people and place already in the scene. There is no set to make and no book to keep.

## 10.0.123
- **Automatic story events:** Living World has a new switch that turns on a ready-made story events set. Something keeps happening without you building a list, and the set appears in Random story events, where you can change its chance, wait or categories.

## 10.0.122
- **Banks:** The World Info books page now says to edit the option lists on Random story events, and the Living World book now says it is there for reading. The rolls read the banks from inside the extension.

## 10.0.121
- **Reply suggestions:** Every option is written as your own words or actions in the first person, whatever the action's prompt asks for. An option that gives the action to someone else is dropped before it reaches the sheet.
- **World Info books:** The page now says where each book comes from and what Remove does. A book you remove leaves the main list and waits under Books the extension ignores, with a line saying SillyTavern still sends it. The option bank book is labelled Option banks.

## 10.0.120
- **Memory records:** The page now says what Lock and Pin do. Lock keeps a record as you wrote it and stops the background jobs from changing it. Pin keeps a record near the front of what recall considers for each reply.
- **Names and merging:** A person or place can carry other names, so a first name and a full name reach the one record. Open Other names on its card to add them. Merge into another record combines two records by hand, keeps both names, and lets you edit the merged text first. Capture now reads a short name as the same person and files the other form as an alias.

## 10.0.119
- **Setup wizard:** The Yes button on the catch-up step now shows its label.

## 10.0.118
- **Setup and the writing voice:** The Playstyle presets, Living World and Dice & Stats pages show in the menu as soon as the extension loads. The setup wizard opens above the menu, holds the Extensions drawer open, keeps the goal you type, and applies the style bundle you pick. Your chosen bundle reaches the reply, and a playstyle preset applies its bundle settings.
- **Story controls:** The page draws its tracker form, keeps what you type while it redraws, and shows each tracker's live value from the newest swipe. The effect picker lists every effect, including the story tracker and surprise ones. A loaded goal library starts with its first subgoal active, and an active subgoal fires through the pressure roll.
- **Story rules and saved values:** A rule's next-reply trigger goes out with its direction, the upcoming rules read the tracker values from the newest swipe, and a pre-turn capture saves the chat so the values stay.
- **Cards:** The optional Recovery time, Hunger / Thirst / Fatigue and Currency / Wealth fields draw on the Characters and Inventory cards, with hints that tell the reply what to put in them.
- **Covered messages:** Switching from Stored hiding to Assembly or Mark only brings the hidden messages back, and the Show pill opens the message it belongs to.
- **Dice and Living World:** The conduct licence names the character who acts, the contingency request works on providers that demand every schema key, and the spark roll reads your live tracker values. The sparks follow the pacing gate, the per-chat Living World choice is read from the chat's own state, and the fold arrows on the Living World and Dice pages show as arrows.
- **Prose, prompt editor and help:** The anti-slop screen starts on in chats that never set the discipline switches. The one-shot request editor keeps the text you typed when you switch between JSON and YAML, draws as a sheet, and holds the drawer open. The help sheet holds the drawer open, and a page that fails to draw shows a message naming the page.

## 10.0.117
- **Living World & Causal Engine (Wave 3):** Adds **Living World** (zero-call Light Mode sparks by default, auto-merged Full Mode when Dice Judge is active, plus a manual Full Mode toggle), 5 one-click **Playstyle Presets**, 7 **Curated Style Bundles** with conflict precedence, **Story Trackers** (custom variables updated via Capture, drift, or rules), **Subgoals**, **Causal Pressure** rolls, the **Setup Wizard**, and the **Help Assistant** with casual search aliases and live state awareness.
- **Writer's Block Unlimited Parity & Prose Discipline (Wave 3 & 4):** Adds `dialogue_dynamics`, `environment_stance`, `temporal_perception`, `sensory_dominance`, `tonal_volatility`, the `Deep` narrative distance tier, 9 new tones, forward prompt steering for **Anti-Slop**, **Anti-Omniscience**, and **Anti-Resolution**, sanitized WBU banks so `{{user}}` agency stays protected, and optional `recovery`, `needs`, and `currency` card fields.
- **Memory Visibility, Prompt Waterfall & Cache Inspector (Wave 4):** Adds the **Prompt Waterfall** and Previous/Current **Cache Break** diff on **Review -> Request memory**, an off-by-default single-shot **Edit next send (1x)** JSON/YAML request editor, inline **Excluded from prompts** / **Covered by summary** badges in chat, a third silent **Assembly** hiding mode with orphan hide repair, **Pause memory updates** and per-chunk **Regenerate** / inline editing in **Story -> World**, the **Layer stats** strip on **Review -> Context**, `/ri-memory` and `/ri-prompt` slash commands, `Test connection` buttons on **Setup -> Connections**, and broader `stripThinking` tag cleanup.

## 10.0.116
- **Turn length** on **Writing guidance** starts off. Turn on **Set a word range for each reply** to set a word range and a dialogue share. To see a count without a target, turn on **Show the count and dialogue share** under **Reply screening**. When Turn length is on, the extension sends the range and the dialogue share with the reply request and the opening request, and **Notes** shows the reply's count and dialogue share beside the target, starting with your next reply.
- The **Vexa banned words** switch under **Reply screening** starts off too. When it is on, the extension screens each reply against a bundled copy of the Vexa reference preset's ban list as well as your **Stock phrases to avoid** list, and checks for a half smile or an almost laugh, a freeze used as the whole reaction, and a reassuring phrase.
- The extension adds two scene checks, **People keep their own goals** and **No soft landing**, both on from the start. You don't need to do anything after updating.

## 10.0.115
- The memory notes now reach the model on presets that replace the main prompt with their own prompts. SillyTavern dropped them on those presets, so the model missed the rules for reading the story so far and the recalled records. You don't need to do anything after updating.

## 10.0.114
- Tapping Catch up this chat, Rebuild from all chat history or Run now keeps the Extensions drawer open. The Generate sheet those buttons open first was drawn on the page body, outside the drawer, so SillyTavern's own tap handler read the Generate tap as an outside tap and closed the drawer under it. The sheet now keeps those taps to itself, so the status line and its Cancel and Resume stay in view while the job runs (B88, her words of 4 December: "if you select something in the extension like 'Catch up now,' that shouldn't just close the extension"). `tests/unit/drawer_hold.mjs` covers it.
- The quick action bar and the composer bar do less work on each reply. The bar redraws once per frame, the fold handle measures one candidate spot, and log entries write to storage in one burst, flushed when the page hides. Touch stylesheets that carry no change are skipped.

## 10.0.113

- The Spend page's desktop setup guide link opens the guide that ships with the extension. The README no longer links to internal developer documents.

## 10.0.112

- Each picture request carries the POV fields the viewer reads (`pose`, `touches` and `viewerParts`), and the picture viewer retries cleanly after a failed load (B84).
- Dialogue colouring reads each message surface once, redraw timers coalesce, and a closed Extensions drawer holds its page update until it opens (B85).
- The instruction editor draws its breadcrumbs when it adds its own back button. The Music guide page and card are in the help guide, and the labels match the pages (B86).
- A saved connection profile that points at this device, the home network or the tailnet reads Local on Spend, in the fallback notes and on the meter, so it stays off the ceiling (B88, B64). The on-phone model runtime ships in `vendor/litert-lm/`, so no library comes from a CDN. Each meter records its starting value the first time it is used (B89).
- The unused on-device WASM search model and its vendored transformers.js runtime are gone. Search runs on the keyword index and the optional desktop booster (B89).

## 10.0.111

- Fixed memory leaks, freezes, and crashes on mobile and desktop:
  - Removed the on-device WASM embedding model (`all-MiniLM-L6-v2`). Device search uses instant keyword matching with zero WASM memory, and desktop Ollama embeddings assist when your PC is reachable. Legacy cached model storage is removed on startup.
  - Batched IndexedDB reads and writes into single transactions, memoized unchanged message hashes, replaced full-chat scene and tray redraw loops with single-pass snapshots and compact 16-character stamps, and deferred chat redraws while menu drawers are open.
  - Bounded picture Blob URLs (revoking evicted, deleted, and previous-chat URLs), voice audio cache (`20 MB` cap with source node disconnect), lyrics, composer options, drafts, and UI caches, and added change guards on theme and fold-handle observers.
- Updated the extension menu with rounded dark-neon cards, pill switches with circular knobs, sans-serif headings, a single scrollable row of sub-page pills, and a collapsible "How it works" diagram toggle so page controls stay visible at the top.
- Updated the in-chat reply tray cards with distinct cool-neon accent colors per card, word-boundary title clipping, wrapped multi-line notes, single-column layout on narrow phones, and GPU-composited loading bars.
- Updated the composer bar and quick-action sheets with rounded fold handles, pill status and cost chips, elevated sheets, and rounded option cards.

## 10.0.110

- Fixed Music losing the song before the reply arrived. The extension's own background calls run during a reply, and each one cleared the song, so the Music card stayed empty and the model sometimes never got the song. Now the song stays until the reply is done.
- The guidance on how the model engages with the song is now a prompt you can read and edit. It's on the Music page and in Setup, Prompts.
- The Sent card has a Music section showing the song, whether its lyrics went, and the guidance sent with that reply.
- A swipe keeps its own song when you swipe back to it.
- Replies written before this update have no song saved, so the Music card shows from your next reply on.

## 10.0.109

- New Music page under Setup, Connections. When you turn it on, the extension checks what you're playing on Spotify before each reply. It tells the model the song, the artist, the line playing now and the lyrics, and asks the model to treat the song as part of the scene. The song shapes the reply's mood and pacing, and the characters react to its lyrics, sound and rhythm in their own taste, including whether they like it and how it fits the moment. When no character could hear it, the model treats it as the scene's soundtrack and adds a few sentences about it at the end.
- Lyrics come from LRCLIB, which is free and needs no key. You can turn lyrics off and send only the song's name and artist.
- To use it, you create your own app on the Spotify developer dashboard, and the account that owns it needs Spotify Premium. The page walks you through the login once.
- Turning Music on also puts a Music card in the tray. It shows the song, the artist, the album and the line that was playing when each reply was written.
- Nothing changes until you turn Music on.

## 10.0.108

- In an adult picture, the shot call now names the sex act, the position and where the bodies touch in plain words, which is how the image model was trained to read them. That action now leads over the Characters card's wording, which is written for the tray.
- You don't need to do anything after updating.

## 10.0.107

- The meters and gauges in the reply cards fill again. The fill colour was written in a form the browser threw away, so every bar showed an empty track except the Energy and body meters.
- The reply tray and its cards share one drawn look: line corner brackets on each panel, a double rule with a diamond under the scene, each card's icon in a lit ring, a bright cap on each meter's fill with a tick scale under it, and soft glowing panel surfaces.
- The voice defaults are named for what they are, and the Delivery buttons read A: Default delivery and Reset to default delivery.
- You don't need to do anything after updating.

## 10.0.106

- The Emotions and Relationships cards under a reply now show the records capture filed for them. They were reading from a field the new capture never wrote, so they stayed empty. The meters and gauges are also taller now, so they read as drawn bars.
- You don't need to do anything after updating.

## 10.0.105

- The scene header under each reply now ends in a soft gradient accent line.
- You don't need to do anything after updating.

## 10.0.104

- The initials beside each reply now show in each character's own color, and the cards under a person's name carry a faint tint of that same color.
- You don't need to do anything after updating.

## 10.0.103

- The meters and gauges in the cards now draw as segmented neon bars with a glow, in the character's own color. The bars under each person in the cast match.
- You don't need to do anything after updating.

## 10.0.102

- The cards under a reply are now drawn panels in their own color. Each card has a tinted background, a colored border and rounded corners, and the meters and gauges are taller with a gradient fill.
- You don't need to do anything after updating.

## 10.0.101

- Fixed a few stray characters in the menu. Some middle dots, apostrophes and ellipsis marks were showing as odd two-character sequences, and they now show as the single characters they should be.
- You don't need to do anything after updating.

## 10.0.100

- The cards under a reply are drawn cards. Each character keeps their own neon color in the cast and in their name chips, and each card shows in its own color.
- The cards for Reply plan, Roast, Sent and Notes now show their icon beside the text, like the other cards.
- Every character in the cast opens the same way.
- Each feature's switch and its Show under replies choice now live on that feature's own page, and the page collapses to just the switch when the feature is off. There is no separate Features page anymore. Dice is on Stats, and Plot offers is with Plot.
- The old Features page is now called Advanced. It holds the advanced prompts, the Roast voice and the version.
- You don't need to do anything after updating. These changes have passed their tests, and nobody has yet seen them in the app.

## 10.0.99

- With **See prompt first** on, **Draw** works while the shot is still being worked out. If you tap it before the prompt shows, the panel closes and the picture starts as soon as the shot is ready. The dot on the **Picture** button blinks until it's drawn.
- If the desktop doesn't answer the shot call, tapping **Draw** leaves the picture waiting on the reply, and it starts when the desktop answers.
- You don't need to do anything after updating. These changes have passed their tests, and nobody has yet seen them in the app.

## 10.0.98

- A picture on its way no longer puts a big card under the reply. The orange dot on the **Picture** button in the composer bar blinks while a picture draws, and it turns red if one fails.
- While the dot blinks or is red, tapping **Picture** opens a short list. Each picture on its way shows where it stands, such as its place in the image desk's queue, with **Cancel** to stop it. A failed picture shows why, with **Try again** and **Dismiss**. **Draw another** starts a new picture.
- **Cancel** takes the picture off the reply and asks the image desk to drop the job.
- Picture jobs no longer show in the background jobs chip, since the **Picture** button shows them. They're still in its job list.
- That card also had a button to draw the picture in the other view while it was on its way, and it went with the card. To draw in the other view, use the view switch in **See prompt first**, or in **See the prompt** on a drawn picture.
- You don't need to do anything after updating. These changes have passed their tests, and nobody has yet seen them in the app.

## 10.0.97

- A reply can now hold more than one picture. Tapping **Picture** again on a reply that already has one draws another picture in its own card under the first, and never replaces it. Each picture has its own **Hide**, **Delete**, full-screen view and redraws, so hiding or deleting one leaves the others as they were. Two pictures can be drawing on the same reply at once.
- A picture that is still working out its shot no longer shows the word "null" on its card.
- I rewrote the entries for 10.0.94, 10.0.95 and 10.0.96 below so they name the right buttons and say what changed more exactly.
- You don't need to do anything after updating. These changes have passed their tests, and nobody has yet seen them in the app.

## 10.0.96

- Tapping **Picture** on an adult scene now draws it. Before, it stopped with "The shot calls for nudity, but the reply records clothes" whenever the Characters card listed an outfit. The shot call is the model call that works out the picture from the reply, and it is what marks a scene as adult. Now the extension leaves the outfit out, and the receipt under **Receipt** in the full-screen picture says "[name] wears: nothing", with the outfit it left out.
- If you want the clothes kept, choose **No** under **Adult scene** in the Picture panel before you draw. The chat's own adult setting still decides ahead of the shot call when you've set it to never or always an adult scene.
- When someone is wearing clothes the Characters card carried over from an earlier reply, the receipt now says they were carried from an earlier reply. The picture shows what each person is doing in this reply. Before, it could show what they were doing a reply or more ago.
- In **See prompt first**, when the panel says "The image desk did not answer, so this is the extension's own prompt", your edit now still reaches the image desk. Before, a picture of a character with their own LoRA was drawn without your edit.
- On a drawn picture, **See the prompt** now opens the words the image desk drew from. Before, it opened the extension's own prompt, so tapping **Draw** with no changes drew those words in place of the desk's.
- **Fix a face** and **Backdrop** now draw something new each time you try again. Before, trying again drew the same picture.
- A variation you saved under "Variations saved on this phone" on the **Image desk** page can change a setting, such as the number of steps. Before, every picture drawn with such a variation failed with "The picture request does not match its model profile".
- You don't need to do anything after updating unless you want clothes kept on adult scenes, as above. These changes have passed their tests, and nobody has yet seen them in the app.

## 10.0.95

- When the extension closes a chapter, the model quotes lines from its messages as evidence. Before, the chapter failed if one quote differed from its message in a dash, an ellipsis or italics marks, or named the wrong message, and you saw **Chapter not filed · Repair**. Now a quote counts when its words are in any message of the chapter. A quote that isn't in any of them is left out of the evidence, and **Review**, **Request log** says so. The quotes fail a chapter only when none of them are there. A chapter can still fail for other reasons, such as a name that isn't in the story.
- **Repair** on the divider now files the chapter if it passes the new check. Otherwise it asks whether to write the chapter again from its messages, and **No** opens the model's answer to fix by hand. Before, a long answer was cut off after 12,000 characters, so saving it failed with "The text is not a JSON object". Answers are now kept whole.
- If a chapter failed before this update with a long answer, tap **Repair**, then **Yes** to write it again. These changes have passed their tests, and nobody has yet seen them in the app.

## 10.0.94

- A drawn picture in the chat now has **Hide** and **Delete** under it. **Hide** folds the picture to one line that says it's hidden, with **Show** to open it again and **Delete**. The picture stays folded when you leave the chat and come back. **Delete** asks first, then takes the picture and any redraws and edits of it off that reply. The image desk keeps its copy.
- You don't need to do anything after updating. These changes have passed their tests, and we tried **Hide**, **Show** and **Delete** in the desktop app.

## 10.0.93

- **See prompt first** now shows the workflow the Image Desk will actually draw on, and the prompt it will use. Before, the box showed the extension's own prompt, but for one of your characters with their own LoRA the desk writes its own words and drew those instead, so your edits in the box never reached the picture. Now the box shows the desk's words for those pictures, and when you edit them and tap **Draw**, the desk draws your edited words. **Reset** goes back to the desk's words. If the desk doesn't answer, the box shows the extension's own prompt and says so.
- You don't need to do anything after updating. These changes have passed their tests, and nobody has yet seen them in the app.

## 10.0.92

- Your phone now reads your characters' looks and LoRAs from the Image Desk on its own. Before, it only had them if you imported a private picture profile file on the **Image desk** page, so a sheet linked to a character letter, such as Character B, showed empty fields and pictures of that character were drawn from words alone. The extension reads them when it starts with a desk address saved, when you tap **Test** on the **Image desk** page, and before each picture, and it keeps a copy on the device for ten minutes at a time. If the desk can't be reached, the extension uses the copy it already has. You can still import a file by hand.
- When a memory block the extension added, such as the recall block, isn't in the request SillyTavern sends, the warning now says how big the request was and how much room your context size leaves for it. It says SillyTavern cut the block only when the request was close to that limit. Otherwise it says the block went missing for another reason, which **Review**, **Context** helps track down.
- You don't need to do anything after updating, apart from keeping your Image Desk address saved. These changes have passed their tests, and nobody has yet seen them in the app.

## 10.0.91

- On the composer bar, the red and coloured warnings (a note such as the spend warning, a background job that failed, and **Failed** after a quick action fails) used to show as wide chips with a coloured outline and an uppercase label. Each now shows as a square icon the same size as the other buttons, with a plain grey edge. The icon keeps the colour of its state, so you still see red when something's wrong.
- When you tap a note, you see its message, its actions and **Dismiss**, as before. When you tap a failed job, you see the job list with **Retry**, **Open the page** and **Dismiss**, as before. When you tap the **Failed** icon, you now see a small popup with the message, **Open the error** and **Dismiss**. Before, a tap went straight to the error, and you couldn't clear the marker; now **Dismiss** takes it off the bar.
- When you tap the new button with two chevrons, just before **More**, you see all your pinned actions, on a second row if they don't fit on one; the bar's other controls then sit at the end of that second line. The button appears when some pinned actions don't fit on one row, and it stays there while you're using two rows, so you can switch back to one. The extension remembers your choice and uses it in every chat. You can still open the full list with **More**.
- You don't need to do anything after updating. These changes have passed their tests, and nobody has yet seen them in the app.

## 10.0.90

- Every book that's on in a chat now has **Remove from this chat** in the **World Info books for this chat** list, including Lore books you use as a base book or guidelines book. Before, only books the extension made had it. The book itself doesn't change in World Info. In that chat, while the extension is on, the extension leaves the book's entries out of every request, stops using it as a base book or assigned book, and turns off its instruction lists. If you attached the book in SillyTavern itself, it stays attached there; the extension still leaves it out of that chat while it's on, and if you want it gone even with the extension off, remove it in SillyTavern too. **Delete book everywhere** still appears only on books the extension made.
- When you tap **Convert to an Instruction book** on a Lore book in the instruction lists, the extension makes a copy named after the original with "(Instruction book)" at the end, so "Weather events" becomes "Weather events (Instruction book)". If that name is taken, a number goes on the end, such as "Weather events (Instruction book) (2)". With a chat open, the extension then removes the original book from that chat, the same as **Remove from this chat**, so you don't need to remove it yourself. If the original's list was on in that chat, the extension turns the copy on in its place. The original stays in World Info as it was, and any other chat that uses it keeps it.
- When you use **Convert to an Instruction book** in quick actions on a lorebook file, the extension names the new book after the file with "(Instruction book)" at the end. When you tap **Copy to Random instructions** on a guidelines book, the extension now names the list after the book the same way; it used to end in "(instructions)". That list still starts off so you can review it, and the guidelines book stays in the chat.
- You don't need to do anything after updating. These changes have passed their tests, and nobody has yet seen them in the app.

## 10.0.89

- The reply tray no longer shows the red **Reply problem** marker with the warning "Story guidance was missing from the request for this reply. Check the active preset in SillyTavern before trying another reply." That goes for new replies and for the ones you already have. You can still see **Reply problem** for other problems, such as a reply planning or Roast problem. The extension adds its own story guidance (scene state, records, story corrections and directions) only for the features you turn on, and with none of them on it adds nothing, so you can leave all of them off. It used to look for that guidance word for word in each request and flagged the reply when it couldn't find it. It never stopped or changed those replies; either way, your replies go out as usual.
- On a reply's **What was sent** page, you no longer see a line when the extension couldn't confirm its guidance. When the extension confirmed it, you see "The extension confirmed story guidance was sent. Exact text was not saved for this reply.", or the exact guidance if you've turned on **Keep exact story guidance**.
- You don't need to do anything after updating, and you can leave your preset as it is. These changes have passed their tests, and nobody has yet seen them in the app.

## 10.0.88

- Scene pictures set indoors now get indoor light. The extension never worked out whether a scene was inside, so it described the light as if every scene were outdoors; a kitchen at night was "lit by street lamps and windows", and rainy weather added "overcast light, rain falling" even indoors. Now, when the scene's place or environment mentions a kitchen, bedroom, room, inn or the like, the extension treats the scene as indoors. An indoor scene at night is lamplit, and indoors the weather no longer changes the light.
- When the scene tracker records a person's outfit as "none", "nothing", "naked" or "nude", the picture prompt now has no clothing words for that person. Before, it read "wearing none" or the like. Whether that person is drawn nude is decided as before, first by your choice for that picture, then by the chat's adult setting, and then by the model, which judges it from the moment.
- When a picture shows one character who has their own LoRA on the Image Desk, the Desk writes its own prompt from the scene. Until now the **Redraw** box showed the extension's prompt instead, so an edit there changed nothing. The box now shows the prompt the Desk drew the picture from, and when you edit it, the extension sends your version to the Desk, which draws from it. On a nude picture of one character, the Desk still writes its own prompt, and an edit in the box there changes nothing.
- Tapping **Picture** sometimes stopped with "The gaze for ... needs a clear direction or target" even when the reply said where the person was looking. It happened when the model described a look with words such as "glaring at him" or "eyes locked on her". Those pictures now draw. If a reply never says where a person looks, **Picture** still stops and asks.
- You don't need to do anything after updating. These changes have passed their tests, and nobody has yet seen them in the app.

## 10.0.87

- On the **Google AI Studio free tier** route in TauriTavern, the extension's requests could still fail with `Invalid JSON payload received. Unknown name "reasoning_effort": Cannot find field.` The likely cause is a `reasoning_effort` line in the **Additional Parameters** of the preset that the route's connection profile uses. Version 10.0.83 was meant to leave that line out of the extension's requests to Google, but the extension looked for Additional Parameters only where SillyTavern keeps them. TauriTavern keeps a separate set for each Chat Completion source, such as Google AI Studio, so in TauriTavern nothing was removed.
- The extension now reads the Additional Parameters TauriTavern puts on the request, and leaves the line out when a background job runs or you tap **Test**, and the request goes to Google through a connection profile with a preset. With no preset on the profile, the extension sends no Additional Parameters. Your saved preset stays as it is, and in SillyTavern the extension works as before. To see whether it's fixed for you, tap **Test** on that route. If **Test** still shows the error, remove the `reasoning_effort` line from the preset's Additional Parameters for Google AI Studio. If the preset has no such line, something else in the request is the cause.
- TauriTavern builds and sends your ordinary story replies itself, with the Additional Parameters of the preset you have selected, and the extension does not touch those replies. If you get the same error on a story reply, remove the line from that preset in the same way.
- The **Goal** page no longer has **Move up** and **Move down**. When the extension adds a goal task to a reply's instructions, it picks one at random from the ticked tasks, so moving a task up or down never changed what the extension sent.
- These changes have passed their tests, and nobody has yet seen them in the app.

## 10.0.86

- Stat modifiers on the character sheets now run from -10 to +10. They ran from -20 to +20. From +13 up, a character could not fail a Hard task, because even a 1 on the die plus the modifier reached the difficulty, and from +19 up the same held for an Extreme task. The number box on each sheet now stops at -10 and +10. At +10 a roll of 1 meets a Fair task's 11, so a character can no longer fail a Fair task, and the range stops there.
- A value you set outside the new range now counts as -10 or +10, whichever is nearer, and its box shows that number. Values inside the range stay as you set them.
- When a model fills in a sheet, the extension still keeps the numbers it writes between -3 and +5, where 0 is an ordinary person.
- On the **Goal** page, **Remove** on a repeatable action or a one-time step did nothing. It now removes the task. **Edit** and the tick beside a task could also fail to save, for example after a reply came in while the page was open, and both now save.
- These changes have passed their tests, and nobody has yet seen them in the app.

## 10.0.85

- **Next-reply guidance** from a quick action now reaches the model as a bracketed note, so a preset that tells the model to obey bracketed notes can recognise it. Private guidance goes out as `[System note: your text]` in the system role, just before your message. Until now it went out as "Directions for the current reply." followed by "Direction: your text". Visible guidance is added to your own message as `[OOC: your text]`, in square brackets where it used round ones. The extension does not change your wording, apart from filling in variables such as {{user}} as it did before.
- A note you type in a message as `[[OOC: ...]]` now goes out as `[OOC: your words]`, still in the system role.
- For guidance marked **Required**, the extension puts its label, such as Q1, inside the bracket, for example `[System note: Required direction Q1. your text]`. The request that asks the model to quote the passage showing it followed a Required direction is a system note too.
- A quick action with **Roll a d20 with it** has a new box, **What the roll decides**. Tap Success, Drama, Danger or Shock, or type your own words, such as "how urgent", in up to 60 characters. Left empty, it is Success. Words you type join the choices when you save the action, and the extension keeps the 20 newest on this device. To take one out, open **Remove one of your choices** and tap its button.
- The extension now tells the model what the roll decides. For Success the line reads, for example, `[System note: The d20 rolled 14 of 20 for success: the attempt succeeds.]` The outcomes are fails badly for 1 to 2, fails for 3 to 7, partly succeeds for 8 to 11, succeeds for 12 to 16 and succeeds well for 17 to 20. For anything else the line gives one of five levels on the same bands, from very low to very high, for example `[System note: The d20 rolled 18 of 20 for danger: very high.]` Before, the line read "The d20 rolled 14 with modifier 0, for a total of 14. The attempt succeeds." whatever the guidance was about.
- These changes have passed their tests, and nobody has yet seen them in the app.

## 10.0.84

- With the menu open inside SillyTavern's Extensions panel, picking from a dropdown could throw the panel back to its top. It happened, for example, while editing a set on the **Random writing style** page. The extension now tries to put the panel back where you were after the page redraws. This fix has passed its tests, and nobody has yet seen it work in the app.
- When you tap **Catch up this chat**, **Rebuild from all chat history** or **Run now**, a message now appears at once, such as "Checking which route can catch up." The extension checks your routes before it starts, and that can take several seconds.
- The catch-up status line used the word "override" for one of your saved connection profiles. It now reads "a saved connection profile".
- On the **Background jobs** page, each job's name is now larger, in the group's color and on a line of its own. The line about the model it suits sits under the name in ordinary sentence case. In 10.0.83 that line showed in capitals beside the name. Each job also has a thicker line above it in the group's color.

## 10.0.83

- The row of groups you use to move around the menu is now at the top, under the menu's header. It was the bottom row of the menu. The list that **More** opens now drops down from the row.
- On the **Connections** page, the **Settings that moved** section is gone. It listed six settings that are on other pages. The first line under **Settings backup** is reworded. It reads "An automatic backup of your settings from" a date "is in SillyTavern's user files, as" a file name, or "No automatic backup has been saved."
- On the **Background jobs** page, each job now has one sentence about what it does. Beside the job's name, a line such as "Suits a small, fast model" replaces "Quick tier", "Writer tier" and "Cleanup tier".
- A job that shares another job's routes used to offer a button named **Use its own routes**. The button is now **Edit routes**, and it does what it did before. It gives the job a separate copy of those routes that you can add to, remove from and reorder.
- The app now reloads by itself after you update the extension in **Manage extensions**, a second after the update finishes. It also reloads when you turn the extension on or off there, as soon as that change is saved. Both start working once the app has loaded 10.0.83. The app does not reload by itself after the update that brings 10.0.83, because it is still running the earlier version, so reload once by hand after this update.
- The **Google AI Studio free tier** route could fail with `Invalid JSON payload received. Unknown name "reasoning_effort": Cannot find field.` The likely cause is a `reasoning_effort` line in your preset's **Additional Parameters**. This cause was worked out from the code and has not been confirmed on a phone. TauriTavern, an app that runs SillyTavern on a phone or desktop, adds a preset's Additional Parameters to requests for every provider, and Google refuses a field it does not know. For a Google connection the extension now leaves that line out of what it sends, and your saved preset stays as it is.
- The extension asks for some answers in a fixed format (a structured answer, which code can read without guessing). Google does not let some models give a structured answer and sends back a reply such as "JSON mode is not enabled". When the extension sees a reply like that, it now sends the request again with the format described in the prompt, and it remembers to do so for that connection and model on this device.

## 10.0.82

- You can now search a chat. Open **Find in chat** from **More quick actions** or from a message's menu. A bar opens above the message box with a search box, a count such as "3 of 17", **Previous**, **Next** and **Match case**. You see the count change as you type. **Previous** and **Next** move through the matches and wrap around, and Enter goes to the next one. The chat scrolls to each match and highlights it where your app supports that. **Done** closes the bar and clears the highlight.
- Find searches every message, hidden ones included. Where a reply has several versions, it searches the version you have selected. If a match is in an older message that is not on screen yet, the extension asks SillyTavern to load the older messages. If it cannot, you see "This match is in an earlier message. Tap Show more messages to see it."
- You can replace what you find. Tap **Replace** on the bar to open a **Replace with** box and two buttons. The **Replace** button beside the box changes the current match at once, with no confirmation. **Replace all** changes every match after you confirm, and the confirmation gives the number of matches and messages. Either way you change the saved text of the messages, in the version you have selected. Matching follows **Match case** and uses plain text, with no patterns. **Undo** puts back your most recent replacement while the bar is still open.
- Finding and replacing make no model call. In a chat that uses chat memory, a replacement can have two later effects. The extension can stop sending saved story details that were tied to the old text, and it can use a model later to rebuild the chapter summaries that cover the edited messages. In such a chat the **Replace all** confirmation warns you of this. A single **Replace** has the same effects and shows no warning.
- Some models refuse a request because of its reasoning setting (reasoning is the model's thinking before it answers). The usual case is a model that will not answer with reasoning off. Until now the extension's own requests to such a model failed. Those are its background jobs, the functions you tap and its quick judgment calls, on any route including your Main API. When a model refuses the setting, the extension now tries the same request again one setting higher. The order is off, minimal, low, medium and high, and after high it leaves the setting out so the model uses its own. If the model refuses all of those, the request fails as before. Your ordinary story reply is not changed.
- The extension remembers, on this device, the lowest reasoning setting each connection and model accepted, and starts there next time. It keeps the 40 newest of these. When a job calls for more reasoning than the remembered setting, the extension sends the higher one. You can see each refused attempt in the route log.
- Under **More**, **Connections and models**, **Background jobs**, a route whose model needed more than off shows "This model needs reasoning at low or higher." with its own level, or "This model uses its own reasoning setting." **Test** on that route forgets the remembered setting and learns it again with short requests, starting from off. On a paid route those requests can count toward your monthly ceiling.
- Each tab in the menu now has an icon before its name. It is the icon of the first step in that page's explanation, and a page with no explanation has no icon.
- In the reply tray's **Expanded** view, the card names wrap onto as many rows as they need. The sideways scrolling and its scroll bar are gone.
- The **Reply panel theme** button and its picker are gone from the reply tray. You choose a theme under **More**, **Appearance**, **Reply panel theme**. **Suggest with a model** and **Use Setup default** are on that page too.
- When a scene has a nude person, the extension now sends that fact to Image Desk in a field of its own, beside the prompt. The field stays when you edit the prompt and when the extension redraws a picture to recover it. Any note Image Desk sends back about a picture now shows on that picture's receipt under the reply.

## 10.0.81

- After you update, the extension stops saving to any Memory book or Instruction book that an earlier version made for you. It keeps reading those books. You turn saving back on one book at a time, under **More**, **Memory and World Info**, **World Info permissions**, with the button named **This book was made by the extension**.
- The extension now saves only to World Info books it has on record as its own, and a book from an earlier version joins that record when you tap the button. Until then the extension treats it like a Base book. A Base book is any World Info book attached to a chat that the extension did not make. The extension reads a Base book and leaves it as it is, and no setting lets the extension save to one.
- **Direction**, on the bottom row of the menu, is now **Story controls**.
- **Sets and pacing** is now **Story pacing**, under **Story controls**.
- The **Options** quick action is now **Reply suggestions**, in the **Quick actions** library.
- **Story World** is now **Memory book**, under **More**, **Memory and World Info**.
- **Books and memory** is now **World Info permissions**, under **More**, **Memory and World Info**.
- **Presets** is now **Preset prompts**, under **More**, **Prompts and presets**.
- **Story style** is now **Reply panel theme**, under **More**, **Appearance**.
- The **All sets** page is now three pages under **Story controls**. They are **Random instructions**, **Random story events** and **Random writing style**. If you open a saved link to All sets, you land on Random instructions.
- The **What was sent** page under **More**, **Review** is now two pages there. **Reply guidance history** lists your replies with the guidance and checks for each one. On **Request memory** you pick a past reply or the next request and see the chapter summaries, recalled records and tracker entries that go with it.
- The **Tracker book** page is now two pages. **Tracker World Info book** is under **More**, **Memory and World Info**, and **Tracker token use** is under **More**, **Review**.
- Each of the twelve menu groups has its own color. At the top of every page you now see a band in the group's color with the page's name and one sentence about what you do there. Under the page's tabs you now find one sentence about what the feature is and three or four steps, each with an icon. Sentences, labels and buttons now use your device's plain typeface. Headings, code and prompt text keep the typewriter typeface.
- **Read aloud** changes only if your voice server uses the VoxCPM2 engine. After you tap **Test the connection** on the **Voices** page, you see "Connected to VoxCPM2." when it does. With that engine the extension sends the reply text unchanged, and the server reads it in one voice. Playback begins when two seconds of audio have arrived. A reply longer than 1,500 characters is read in passages that play one after another without another tap, and each passage begins the same way, when two seconds of its audio have arrived. With any other engine you hear replies line by line as before. Whichever engine you use, no text model is called to get a reply ready for reading.
- Image Desk, the program on your PC that draws for the extension, can now draw one known character alone with Krea 2 Turbo. You choose this in the PC program, on its **Functions** page, where you pick how each kind of picture is drawn. Image Desk then draws that character from a photo of their face and their LoRA. A LoRA is a small add-on model that teaches the picture model one character or style.
- In a chat where you have not chosen a theme, the reply tray is dark. A theme you chose for a chat still applies in that chat. The extension no longer suggests a theme by itself. You can still ask for a suggestion with **Suggest with a model** under **More**, **Appearance**, **Reply panel theme**, and tapping that button is the only thing that sends a theme request to a model.
- While a reply is being written, the extension used to send Image Desk a request to keep the graphics card free. It no longer sends that request.
- Some text that was too dim is now bright enough to meet the contrast minimum. This covers the job numbers and the small label for each route's kind on **Spend** and **Background jobs** (both under **More**, **Connections and models**), the landmark names and code on **Preset prompts**, and the **Off** labels on **Features** (under **More**, **Settings**).
- Under **Not requested** in the reply tray, a line no longer starts with a comma.
- On a narrow phone, you no longer have to scroll the bottom row of the menu sideways.
- When the reply tray is narrow, its top line now shows the whole change count.

## 10.0.80

- With Roleplay Instructions switched off, jobs saved in its background queue, such as a memory capture left over from earlier, no longer start. Your desktop is also no longer asked to load its text model when you return to the app.
- **Also draw every variation, for testing** now starts off. If you turned it on yourself, it stays on.
- **Picture** on a reply with no scene saved yet can now take longer to start drawing. The extension works out that reply's scene before it frames a new shot, which can add model requests.
- Added **Edit an area** to the picture viewer. Tap two opposite corners of the area you want changed, type the change and tap **Draw area edit**. The edit appears beside the original, and you choose which one shows under the reply.
- Grouped the menu's pages by feature. A new **Pictures** group holds **Scene pictures**, **Character sheets** and **Image desk**.
- Added **Import a private picture profile** to the Image desk page. A profile lets you reuse your own character references and descriptions across chats. The [Image desk guide](assets/help/pages/image-desk.md) shows an example.
- In the reply tray's **Compact** view, a Characters card set to **In the tray** now gives each character a section you can tap to open.
- Freeze reports now also record a slow extension event handler when the promise it returns is rejected. For a slow chat-switch handler with no name, they record where it was registered when that can be found. An upload of a freeze report that gets no answer within a minute now stops, and its measurements are kept for a later upload while there is room for them.

## 10.0.32

- Added nine individually editable commentator voices, including the original v9 Gremlin. Each keeps its own default and saved wording.
- Added native preset block editing, placement, ordering, per-block restoration and a four-way source selector beside matched extension modules.
- Added optional single-request comparison, manual pairings and configurable structured module instruction order. [Interactive audit](docs/ui-audit-10.0.32.md)

## 10.0.31

- Restored the complete v9 Gremlin voice and both original samples as the shared default for Structured and Legacy Roasts. The editor is labeled **Roast voice**. Existing custom voices keep their wording, including older edits that retained the original first line.

## 10.0.30

- Clarified which extension default a chat follows and which setting a reset restores in **Setup → Preset & Extension**.
- Setup refreshes when the host changes presets, including while a module selector has focus. The reply-plan control appears with the companion preset.
- Show the source selector before the extension module switch. A module managed by host prompt blocks shows their status and text. The extension switch appears when the extension can run the module. The source description now accounts for a module switched off in the chat.
- [Setup audit and phone screenshots](docs/ui-audit-10.0.30.md).

## 10.0.29

- The generating reply uses the saved cards’ layout. Character fields, scene details, emotion meters and story changes fill in as their sections arrive. Roast, planning and World Info keep their own positions. Once filing completes, the cards open into their saved details.
- On narrow screens the handoff keeps the end of the prose in view when the host has followed the reply to the bottom.
- [Phone-width verification and screenshots](docs/ui-audit-10.0.29.md).

## 10.0.28

- Added mobile section navigation to Story World and directions for selecting the companion in a fresh host. Clarified the instruction-set chooser, actor/target choices and book origins.
- Fixed accessible field names, mobile disclosure sizes, caption contrast, stray null text in the entry editor and stale minimum/maximum duration values in event and style editors.
- Fixed branch book creation with a previously reserved book name. Restored character cards from legacy profile fields and honored the separate scene and character tracking settings in the legacy display.
- [Interactive verification and evidence](docs/ui-audit-10.0.27.md).

## 10.0.27

- Advance weekdays and numbered month and day fields together, including at month and year boundaries. Recover the full date from saved rollover offsets so older replies and new requests use the same calendar date.

## 10.0.26

- Show the known weekday after a fictional midnight rollover and keep the last full date in the header tooltip and the next request.

## 10.0.25

- Recover established dates and weather through partial scene updates and placeholders. Read Sola chronology, Vexa headers, and Deus trackers. Carry supported dates through midnight and retain a last known date with the established day offset when a fictional calendar is unresolved.
- Give the scene header more room for dates and locations. Restyle the cast and story cards, and show emotion meters when that reply records actual scores.
- Show waiting sections in the streaming card and light each section as its data arrives. Keep the reduced-motion setting and the existing display controls.

## 10.0.24

- Show scene, cast and story-change previews beneath the newest reply. Each preview opens the matching section of Story State in one tap.
- Give Roast a standalone quotation layout with paragraphs and emphasis. Structured and Legacy replies now use the same editable commentator voice. Saved custom voices carry over, and the default reacts as an invested reader.
- Bring newly opened cards into view if they would fall behind the composer on a phone.

## 10.0.23

- Manage keyword source, chance, sticky duration and cooldown on Story World entries. An optional AI helper suggests trigger phrases for an entry and leaves the final selection in its editor.
- Set the protected conversation window and chapter threshold in estimated tokens. Reapply the window to saved chapters without a model request. Review confirmed World Info and structured record estimates in Context & Memory.
- Carry emotional recovery time and relationship notes into a new chapter. A chapter save checks that the accepted source history is still current before hiding covered messages.
- Edit and restore feature guidance for openings, story checks, record updates, corrections, opportunity rolls and catch-up. The companion preset offers optional physical, social, prose and continuity checks. The extension yields the matching check when the preset provides it.
- Link directly to the current chat’s editable book inventory and clarify where the extension module defaults come from.

## 10.0.22

- Advance the scene header and relative story clock from the same accepted timing. ISO dates and numbered days roll over automatically. A fictional date that cannot be calculated is marked unconfirmed until the story establishes it.
- Include the accepted clock and date in subsequent reply requests. New chapters and history rebuilds carry the clock through established intervals, and swipes use the timeline of the selected reply.
- Time and date edits can advance with the story by default. The scene editor still lets you protect a value from automatic changes.

## 10.0.21

- Apply a correction from one button. AI source tracing is optional, and the form counts the requests needed for the selected options. A successful streamed correction stays selected as the new swipe.
- Open the exact World Info entry and edit its settings from a reply receipt. What Was Sent shows whether story guidance was confirmed when exact text retention is off and links to the writing guidance.
- Find chat workflow setup from the empty Random Instructions page and jump from Random Story Events to the chat’s autonomous events setting.
- Preserve drafts when switching between inline and full-screen views. Warn before leaving changed forms and let users discard unsaved prompt text independently.

## 10.0.20

- Saving a story correction can immediately generate a guided swipe. The original swipe remains available. Failed generations preserve the correction and offer a retry.
- Correct sources with AI applies supported edits in one optional tracing request. Manual searching shows matching source passages and keeps edit controls inside the source card.
- Give unavailable Structured pages a direct path to workflow settings and give empty-chat pages instructions specific to their controls.
- Fix fullscreen keyboard navigation, the World Info handoff, narrow-phone swipe layout, misleading activation labels and Review reply numbers. Keep unsaved record edits until the player chooses to discard them.
- Make record IDs optional for new records, keep opening source labels in sync, and identify legacy controls and completed log entries accurately.

## 10.0.19

- Open Story State under a reply to inspect saved portrayals, emotion scores, relationships, character knowledge, facts and plot records. The viewer reads the book on demand and uses the saved history for earlier replies. Disabled modules stay out of the tab list.
- Report unavailable Roast or planning output in the reply console’s Notes tab as well as What Was Sent.

## 10.0.18

- Trace story corrections from the transcript and saved records through chapter summaries, character cards, and lorebooks. Review exact source edits, apply them, and save the accepted fact for future turns.
- Refresh managed story state and affected chapters after editing a reply or deleting from the middle of a chat. Branches and tail deletions reuse saved state when possible and rebuild missing state from the retained history.
- Remove an assigned World Info book from the current chat, hide a historical book card, or permanently delete the underlying book using the host.
- Keep imported odds and timing when bulk editing unrelated fields. Use readable number fields in World Info and Emotion tuning.

## 10.0.17

- Catch up unprocessed chat history or rebuild the full chat into a new Story World. Both use batches to write chapters and file supported story records. Rebuild keeps the previous book available and can carry authored entries and corrections into the replacement.
- Recognize versioned V10 companion preset names such as V10.3. Request the Roast in each structured story reply when enabled and report missing planning and commentary in What Was Sent.
- Recover time, date and weather from explicit legacy headers and combined fields. Carry the last established weather across location changes until the story supplies new conditions.

## 10.0.16

- Story notes prioritize the scene and recall a few relevant threads, off-screen activities and named details within the notes budget. Chapter text has its own limit, and a rollup suppresses the chapters it already covers.
- World Info receipts show native activation settings, distinguish Random Instructions from guidelines and identify entries delivered together in the Story notes block.
- A managed instruction set's per-chat switch also applies when its book is attached in World Info or assigned as a reusable book.

## 10.0.15

- Manage entries directly on guideline and reference book cards. Inspect full entry text, edit activation, chance, stickiness and cooldown, and delete one entry or a selection.
- Guideline chat-specific conditions appear on the corresponding entry alongside its shared World Info settings.
- Copy a guidelines book to an inactive Random Instructions set. Instructions can match text in the latest user message or previous model reply.
- Reusable book entries can opt into the host’s World Info vector search.

## 10.0.14

- Assign, batch-import, or create multiple Behavior & Guidelines and Knowledge & Reference books per chat. Manage each assignment under Story → Reusable Lorebooks.
- Add and edit entries in the extension. Use native chance, stickiness, and cooldown for random reminders, or choose keywords in recent chat, the latest user message, or the previous model reply.

## 10.0.13

- Delete an instruction and its versions directly from its list card. Story-event and writing-style sets can be deleted from their list cards or editors, including sets with a dedicated World Info book.
- Deleting a set removes its entries and keeps its World Info book. New instructions receive fresh IDs after a deletion so earlier replies cannot replay a deleted instruction by mistake.

## 10.0.12

- Pick several allowed actors or targets when writing random instruction versions with AI. The extension draws from the selected pairs and shows each assignment in the writer review.
- The story event writer can also draw from several allowed origins and save each item's origin for later event rolls.

## 10.0.11

- Edit shared writer prompts from inside individual instruction and category editors and in the corresponding AI writing dialogs. Each prompt shows its Default or Customized status and has its own restore control.
- In-chat instruction framing is editable beside its live preview. Event and style set editors also expose their in-chat templates beside the example.
- Random Instructions can address the model writing the reply or leave either participant unspecified. Model-directed guidance uses the regular reply request and skips story-action verification. The AI writer preserves character card macros in generated versions.

## 10.0.10

- Streamed replies preview complete scene, character, change, repair, and commentary sections as they arrive. Validation and saving still occur after the reply completes.
- The planning reader recovers the cases where an emitted wrapper leaked tags or an unfinished page absorbed adjacent prose. It still preserves well-formed plans as a separate disclosure.
- Structured play adds editable scene and character checks, grounded and heightened writing profiles, optional phrase and prose diagnostics, and targeted emotion notes. Known Vexa writing and Antithesis blocks yield to host ownership.

## 10.0.9

- Reusable Lorebooks lists physical books associated with the current chat, their roles, and earlier Story Worlds. Open a book in the host or edit, export and delete selected entries inside the extension.
- New chapter creates a separate native Story World, including when the source chat had none. The source book keeps its own summary. The continuation summary starts with a six-reply recall window and can be recalled by trigger or refreshed by chapter rollups.
- The chapter-opening draft has editable time, date, location and weather. The scene header separates recognized legacy fields packed into one timestamp.
- World Info recall can be set per entry or in batches. Native entries keep host trigger and timing semantics. Managed entries use reply-based activation, chance, and stickiness.

## 10.0.8

- Memory only lets the host preset control writing, mechanics, and rendering. Choose World Info recall, chapter summaries, and auto-hide independently for each chat. Turning off auto-hide or chapter summaries restores history hidden by the extension.
- Structured modules are grouped by writing and reply display, story and character continuity, and plot and mechanics.
- The companion preset adds editable prompts for decisive NPCs, recurring NPC creation, voice continuity, turn length and dialogue balance, and prose quality checks. Slow-burn pacing and player-limited viewpoint are optional host prompts.

## 10.0.7

- Replies show a responsive HTML scene header with the accepted time, date, location and weather above the prose. The story console stays collapsed by default. Progress lights follow the context, prose, update and saved stages and respect reduced-motion settings.
- Setup distinguishes the active host preset, its prompt blocks, the Roleplay Instructions extension and its modules. Module controls show On or Off for their scope and give changed settings a reset button with the resulting value.
- The companion preset restores five editable writing prompts covering viewpoint, cast and voice, scene pacing, prose and dialogue, and consequences. Reimport the updated companion preset to use them.
- Reusable guideline entries can be scoped by character, location or extension module. Chat facts can reference pinned Base World entries. Portrayals honor editable source baselines and scene-only facets. Temporary physical conditions expire unless established as durable.
- Plot history distinguishes recalled, eligible, offered and established developments. Agenda completion respects minimum travel time, and the reply update can preserve valid fields while reporting a rejected field.

## 10.0.6

- Replies use natural dialogue attribution. The extension colors identified quotations and asterisk-wrapped character thoughts, including multiple speakers in one paragraph. Earlier bracket labels are hidden in the chat display.

## 10.0.5

- Module rows show the preset default alongside the chat override. Known overlapping Chat Completion blocks have an instruction source selector with on/off status. V10 yields while related host blocks are enabled or their status is unavailable.
- Reply cards use distinct cool accents, readable scene and World Info chips, and clearer tabs. The loading card connects stages and checks each one off as it completes.

## 10.0.4

- Preset & Modules uses separate This chat and Preset defaults views. Each module explains its behavior and shows which setting controls it in the current chat.
- Reusable Lorebooks, Reply Display, and What Was Sent link directly to World Info visibility and review. Multiple prompt assembly passes retain the entry text needed for delivery confirmation.

## 10.0.3

- Upload and assign a native World Info JSON file directly from Story → Reusable Lorebooks. Duplicate filenames get a new name.
- Legacy story updates ignore CLEAR and RESOLVED as entry names while preserving field clearing.

## 10.0.2

- Grouped navigation gives opening setup, records, character tools, reply display, and prompt controls their own pages.
- The companion preset keeps a model-emitted planning prelude in a collapsed Reply planning disclosure. The extension separates it from editable prose, story state, and later prompts even if it arrives with incomplete wrappers.

## 10.0.1

- The story console lights up as context is prepared, the reply streams, and story state is updated. The temporary progress card clears on cancellation and honors reduced-motion settings.

## 10.0.0

- The companion preset enables V10 modules with preset defaults and chat overrides. Existing chats can opt in under V10 Story.
- Opening setup previews card greetings and drafts new ones with optional direction. Accepting an opener commits its validated state to the branch book.
- A pinned Base World and separately selected Behavior & Guidelines books feed World Info. The branch Story World stores editable Chat Facts and Plot Records, with protected corrections and validated history rollback.
- The ordinary reply carries a versioned state update, including scene time, character portrayal, knowledge, emotions, relationships and plot changes. Eligible repairs ride with the next ordinary reply. Optional plot opportunities share the existing pacing chance. Explicit action checks roll locally with no automatic per-turn dice.
- A collapsed scene and character console, a separate compact World Info receipt, and a separate opt-in Roast. The dialogue palette is editable per speaker and rendered with local contrast checks.

## 9.0.1

- Reply cards use independent, collapsed Scene, character and Roast drawers with clear headings, a responsive field layout and the extension's cool palette. Snapshot editing remains available inside each card; open cards stay open across refreshes and editing can be cancelled or saved without getting stuck.

## 9.0.0

- Context & Memory brings together chapter timing, covered-message hiding, protected recent messages and the story budgets. A slider previews the selected recent text and an estimate of the recent chapter interval.
- The last observed chat-completion request shows approximate recognized text for conversation, chapters, story notes, events and other instructions. Unmatched passages and non-text inputs are disclosed; only counts are retained in memory. No new model requests are made by the dashboard.

## 8.0.0

- Feature-local editors expose the extension's behavioral instructions and system messages, with individual save, restore and undo-restore controls. Required placeholders are validated; live data and output contracts remain managed by the extension.
- Customized wording stays separate from built-in defaults, and editors indicate when a newer installed default differs from the one originally customized. Editing and restoring make no AI request.

## 7.0.0

- Guide a swipe from the newest character reply with a one-time direction. Previous turn orders are optional; existing swipes remain available. Recorded world changes are rolled back with conflict checks before generation and restored on cancellation when safe.
- Thread clock and status timing now carry enough history to be reversed safely. Older records without that history require review.

## 6.0.0

- Deep branches mint a separate lorebook, rewind recorded future world changes and protected corrections, and leave the parent world alone. Extension world-editor changes are recorded for future branches. Existing or external world edits may lack history and should be reviewed.
- Bulk deletion defers rollback until later replies have been removed, then applies changes newest first. Editing a model reply withdraws dependent automatic state and world changes and offers a one-request, review-before-apply rebuild.

- A collapsed Story state view and editable Mind, Heart, Body, Psyche and scene fields. Protected edits are stored in chat metadata; historical snapshot edits can be kept separate from current state.
- The existing update block carries changes without an additional model call. Relevant current state is sent with the next reply under a configurable approximate budget. The previous roast is optional.
- Enduring character boundaries can be edited in Story World, and a current-state card can explicitly save a lasting fact to a character entry. Random story events can be filtered using explicit item tags.
- Existing v5 card data stays intact; compatible fields are read as v6 state. No post-hoc Will not judgment is promoted to a boundary.

## 5.11.1 (2026-11-16)

- The commentator's starting voice is Gremlin, from Sola V6: its own description, how it types, and its sample. A
  voice still at the 5.11.0 start is moved to it; a voice you edited is left alone.

## 5.11.0 (2026-11-16)

- Character profile cards and the roast, from the extension under any preset. Profiles are asked for in the same
  block as the scene lines: what is going on in each person now with every reply, and who they are once per person,
  filed in the story world (or carried from earlier cards in a chat with no world). The roast is written by a
  commentator voice set in Settings > Character cards, and the previous roast is sent with the next request. Both are
  drawn as cards under the reply and can be switched off. No extra AI request.
- Character entries have a new line, Orientation.

## 5.10.0 (2026-11-16)

- Scene lines: every reply is asked for who is present, where and when, with or without a story world, in the same
  block the extension already asks for. They are kept on the reply and read first for who is present, so the story
  notes, event conditions, the silent-character order and the dice work the same under any preset, and presets can
  be switched in the middle of a chat.
- A scene card under each reply (When, Where, Present), shown only under replies that have no tracker of their own
  unless set to always. Settings > Scene.

## 5.9.0 (2026-11-16)

- A branch gets its own copy of the story world the first time it is opened, named "(branch)" and kept where the
  original is. Its records are pointed at the copy, so what the branch files, and what swipes and deletes in the
  branch undo, changes only the copy. The chat it came from keeps the original. A setting turns this off. A new
  chapter in a new chat still shares the world on purpose.

## 5.8.0 (2026-11-16)

- Story events that work wherever the scene is: the AI writer gets rules and examples for each kind of list
  (Situation, Complication, Who drives it, Tone, What it puts at stake); the current scene is left out when items are
  written, unless you turn it on; the AI marks items that need a particular setting, and those start unticked; every
  event order says to keep what a part does to the people and change how it happens when the part does not fit.
- A new list "What it puts at stake" in new story event sets, with ten items that work anywhere, and a button that
  adds it to an older set.
- "Make these work anywhere": one AI request rewrites a list's items, and you choose which rewrites to keep.
- Dice: a stat can be any whole number from -20 to +20, and the total alone decides the outcome (six tiers, from
  "fails badly" at 2 or less to "succeeds brilliantly" at 22 or more). A natural 1 or 20 no longer decides by itself.
- A chapter is tied to the reply it ends on, so a branch keeps the chapters written before it branched and does not
  write them again.

## 5.7.0 (2026-11-16)

- Dice rolled in code: one d20 per reply for {{user}}, {{char}} and other characters (each can be switched off),
  with stat modifiers for {{char}} (kept with the character card) and {{user}} (kept with the persona). The total
  and the outcome of every stat are worked out in code; the AI uses a result only for an attempt with real stakes.
- Where an event comes from: items can be marked {{char}}, another character or the surroundings. The driver is
  rolled first and only fitting items are picked with it. "Write items with AI" can write items for one origin.
- When lists that retire their items run out at different times, a used-up side list is left out of later events,
  and the set stops when its main list is used up. You are told once per chat, the set card shows what is left of
  each list, and "Bring the used items back" starts the set again in that chat.
- Hide what a chapter covers: after a chapter, the messages it covers are hidden from the AI except the newest 30.
  Deleting or swiping away the chapter's reply shows them again. No extra AI request.
- "What the AI is sent from this chat" now counts the messages in the finished prompt, after every other extension,
  so a limiter such as Message Limit shows up there.
- "Start a new chapter in a new chat" is also at the top of What Was Sent.

## 5.6.0 (2026-11-16)

Version 5, last step: the close-out.

- Replies are counted from the chat itself, hidden messages included. Timing, story phases, thread clocks and
  chapters keep counting when older messages are hidden from the AI.
- Settings > What the AI is sent from this chat: how many messages the chat has, how many are hidden from the AI,
  how many were handed on with the last reply, and a note when another extension left messages out.
- The source of the 40-message window seen on a TauriTavern tablet: World Info counts the messages it is handed,
  after hidden messages are taken out and after other extensions have changed the outgoing chat. TauriTavern 2.4.0
  itself hands on the whole chat (its own windowed loading was removed before that version).
- A note on pairings of "who does it" and "who it happens to" that leave the AI little to work with, and one line
  of advice on a version that disagrees with "who does it". Both are notes, and saving stays allowed.
- The AI writer's "story so far" choice uses the extension's own chapters when the chat has them, and a summary
  kept by SillyTavern when it has none.
- README rewritten as one guide to Version 5, with a table of everything that makes an AI request.

## 5.5.0 (2026-11-16)

Version 5, sixth step: pacing and style.

- Story event items can wait: for an open thread, a kept secret or a plan in the story world, or for a number of
  characters in the scene. What the item waited for is written into it (`[thread]`, `[secret]`, `[plan]`). An item
  that waits for a thread gets the one that has gone longest without moving.
- A story event set can be marked big. After a big event has happened, nothing new starts for a set number of
  replies. An open thread coming to a head counts as big.
- With a story world, a character who has been in the scene for a set number of replies and is named in the story
  text of none of them is ordered to speak or act.
- Story phases by reply number (off to start with): each phase scales the chance that something new starts and can
  send one line of its own.
- A writing style item can add three things while it is the pick: a sentence for story events, a question about the
  reply that rides along with the check, and a note for the reply after it.
- Settings > What the AI writes for you: rules given to the AI writer in plain words, and a word list that flags
  unwanted words where you review text. Both are yours to change.
- The lists a new writing style set starts with were reworded in plain language.
- What Was Sent shows the story phase, why a reply was kept silent, and the answers to the style's questions.

## 5.4.0 (2026-11-16)

Version 5, fifth step: the story so far, a new chapter, and a starter world.

- The story so far is kept in chapters inside the story world. A chapter is written with one AI request when a scene
  ends, after a set number of replies, or when you press "Write a chapter now". The request is made after the reply
  has arrived and is listed in the Log tab.
- The story notes start with "The story so far": the newest chapters in full, older ones in short when someone or
  somewhere in them comes up, within room of its own. When chapters pile up, the older ones are combined into one
  account with one AI request.
- What is finished moves into the chapter: settled threads, secrets that came out, planted details that paid off and
  finished things elsewhere are written into it in one line each and turned off. This can be turned off.
- A chapter belongs to the last reply it covers. Deleting or swiping away that reply removes the chapter and turns
  back on what it had taken in.
- "Start a new chapter in a new chat": one AI request writes a very detailed summary and a first message, both shown
  for you to change. A new chat then opens that brings along the story world, the sets that are on, the goal with its
  finished steps, the pronouns, locked picks, what has already happened for good, the summary and the first message.
  The chat you were in is left as it was.
- "Fill this world from the character card": one AI request reads the card, your persona, the card's own lorebook and
  the opening message, and proposes entries. Nothing is added until you say so.
- A warning in the Story World tab when SillyTavern's own Summarize is also putting a summary into the prompt.
- In the Story World tab the chapters are listed last, right above their settings.

## 5.3.0 (2026-11-16)

Version 5, fourth step: the story world keeps itself up to date.

- With each reply the extension asks for one short block that records what the reply made true. The block is taken
  out of the reply and filed in the world: new people, places, groups, threads, secrets and planted details, what
  people now want, plan and know, threads that moved, secrets that came out. No extra AI request is made.
- The request lists the names on file, and a name that matches an entry is never added twice. In entries you wrote,
  only the lines that change with the story are kept current. Any entry can be set to stay as written.
- Everything filed is marked "Added automatically", listed in What Was Sent under the reply that caused it (with
  "Undo these changes"), and written to the Log tab. Swiping a reply away or deleting it undoes what it filed;
  swiping back files it again. A continued reply keeps what its first part filed. Out-of-character turns file
  nothing.
- Open threads build by themselves after a set number of replies with no movement.
- Now and then one ready thing is ordered into the scene: a thread about to come to a head, a planted detail,
  something going on elsewhere, or (off to start with) a kept secret. It counts as the one new thing per reply and is
  checked like any instruction. When it happens the entry moves on.
- Open threads have a new line, "What happened last".

## 5.2.0 (2026-11-16)

Version 5, third step: a story world, sent for who is present.

- Story World tab. A chat can have a story world with seven kinds of entry: characters, places, groups, open threads,
  secrets, planted details and things going on elsewhere. Entries are written by hand or with one AI request each.
- Story notes. Before each reply the extension reads who is in the scene from the newest reply (a scene header, a
  HUD, or a "Present:" line; with none of these, names in the last messages) and sends the entries that matter as
  one block. No AI request is made for this.
- Open threads and what is going on elsewhere are always sent. People in the scene are sent in full, then the place,
  their secrets, planted details and anything else the last messages name. A setting gives the notes a number of
  tokens; people are shortened and extras left out when room runs out.
- A kept secret is sent as one line, or in full with an order to keep it. A secret that is out is sent in full.
- The tab shows who was read as present and exactly what would be sent. What Was Sent shows it for every reply and
  lists people the scene named who have no entry yet.
- A world is a set like the others: it can live in the shared lorebook or in one of its own, and it can be moved.
  With the extension on, a world's entries go out only inside the notes block and only in the chat that uses it.
- Design note: TunnelVision's source code was read before this step. What it does with extra AI requests (retrieval,
  writing, maintenance) is done here in code or left for the model's own reply.

## 5.1.0 (2026-11-15)

Version 5, second step: one lorebook or many.

- Where your sets are kept. A new section in Settings. Every set can be kept inside one shared lorebook, or each in
  a lorebook of its own, and you choose set by set which ones share. Instruction sets, story event sets and writing
  style sets can all live in the same lorebook.
- A new install keeps everything in one lorebook named "Roleplay Instructions". An install that already has sets
  stays as it is until you change it.
- Move a set with one choice. Every entry is copied whole (versions, timing, notes), and each copy remembers the key
  it had before. Waits carry on, "only once" stays retired, used story event items stay used, versions keep taking
  turns, and a chat that had the set on still has it on. A lorebook the set leaves is left exactly as it was.
- Inside a shared lorebook each set is still turned on or off per chat, keeps its own per-reply limit, and counts
  toward "One thing per reply". Entries in that lorebook that belong to no set are left to World Info.
- Each set card says where the set is kept. Export gives one set as a lorebook file of its own. "Open a lorebook" on
  a shared lorebook adds every set kept inside it.
- With the extension off, a shared lorebook turned on in World Info works as an ordinary lorebook.

## 5.0.0 (2026-11-15)

Version 5, first step: one thing per reply, and burn after it happens.

- One thing per reply. A new setting, "How many new things can start in one reply", counts across every
  instruction set, every story event set and the goal task together. The default is 1. When more are ready, one is
  picked at random and the others wait for a later reply. Something already under way (kept for more replies, or
  sent again because it did not happen) uses up the room first. Writing style and the goal line are always sent,
  because they are how the reply is written. 0 turns the cap off.
- Only once per chat. A new choice on every instruction. Once it has happened in a chat it is retired and never sent
  again in that chat. With checking on, it retires when the check finds it happened; with checking off, when it is
  sent.
- Retire an item once it has happened. A new choice on every list in a story event set. A used item never comes back
  in that chat, and when a list is used up the event stops. New story event sets have it on for Situation and
  Complication.
- Both are worked out from the records on the replies that still exist, so deleting or branching away from the reply
  where something happened makes it available again.

## 4.1.2 (2026-11-15)

- Fixed: SillyTavern sometimes scans World Info a second time while a reply is being written, to count tokens for
  its prompt list. With a large preset (found with Sola V6) that second scan could arrive first or replace the
  state of the real reply. For that reply the extension stepped aside: lorebook entries went out as stored, with no
  limits, no picked version, no record in What Was Sent, and the line about {{user}}'s words on every note.
  Now only real generations are tracked, the first scan of a reply decides what is sent, and any later scan of the
  same reply gets exactly the same notes.

## 4.1.1 (2026-11-15)

- The line "{{user}}'s words, choices and thoughts are theirs to write." was added to every note, so a reply with
  several notes repeated it each time. It is now said once per reply, on the last note. What Was Sent shows the
  text exactly as it went out. Stored lorebook entries still each end with the line, so a set keeps working with
  the extension off.

## 4.1.0 (2026-11-15)

Flags instead of hard stops, a Log tab, and real reasons when AI writing fails. From tablet feedback.

- "Must fix" is gone for {{user}}. A version, item or task where {{user}} may be acting is marked "Check". It starts
  unticked in the AI review, you can tick it, and it saves. Only an empty version still stops a save.
- The check itself is much narrower. {{user}} is flagged only as the subject of the order (at the start of a
  sentence, or joined to the subject with "and"), when made to speak or decide, or when the order asks for
  {{user}}'s reply or thoughts to be written. "The bridge under {{user}} must crack", "{{char}} must ask what
  {{user}} wants" and "before {{user}} can react" are clean. Before, almost any {{user}} followed by a verb was
  flagged.
- In Random Story Events, a list that drives the event flagged every item that named {{user}}. Now only an item
  that is {{user}} themself is flagged; "{{user}}'s landlord" is clean.
- New Log tab: every request to the AI (versions, items, goals, the reply check) with the connection used, the room
  for the answer, how long it took, what was sent and what came back. Copy, save as a file, clear. Kept on the
  device, last 120 requests.
- Failure messages say what happened: an empty answer, a model that used its whole room on thinking, an answer that
  could not be read (with how it began), every version matching one you already have, or the connection's own error.
- SillyTavern reports an answer with no text as "No message generated". That is now treated as an empty answer and
  tried once more with more room. When the second try works, "Give the AI more room to answer" turns itself on in
  Settings, so later requests work the first time. The setting can also be turned on by hand for models that think
  before they answer.
- Thinking that was cut off before its closing tag is removed from answers.

## 4.0.0 (2026-11-15)

Version 4: Character Goals.

- New tab: one goal for the character per chat, one-time steps and repeatable actions.
- The goal goes with every reply. At most one task at a time, with the chance you set.
- One-time steps finish in any order and are ticked off when the check finds the words that show it. A step that
  was sent is sent again with every reply, as Overdue and then Final, until it happens.
- Repeatable actions are sent for one reply and then wait a number of replies. They are not checked.
- Write a goal with AI (goal, 5 steps, 5 actions), shown in full for review.
- Warnings keep tasks short and loose (8 words, no place, time or object).
- A list of saved goals to reuse in other chats; "start the next goal from my list" when a goal is done.
- What is done is read from the replies, so deletes and branches rewind it.

## 3.2.0 (2026-11-15)

- "What to show the AI" when it writes versions or items: character card, scenario, your persona, chat summary,
  the most recent chat messages (you choose how many). Tick any of them; the choice is remembered. Before, one
  switch sent the card, scenario and persona together and nothing from the chat.
- Who does it / Who it happens to: three new choices that leave "already in the story or new" open: any
  character, any female character, any male character (other than you). New story event sets offer the same
  three under "Who drives it".

## 3.1.0 (2026-11-15)

Everything that was left out of 2.0.0 and 3.0.0, for story events and writing style alike.

- "Never together": pairs of tags that are never picked in the same roll.
- Saved category settings under a name, with a per-chat choice of which one to use.
- "Chance to change once that time is over" for categories that keep a pick for a random time.
- What Was Sent: Pick again, Lock for this chat and Keep until I turn it off on every picked item.
- Rules checked without AI from `rule:` tags (no dialogue, mostly dialogue, sentences per paragraph, word count).
- Warning on writing style items that read like story happenings.

## 3.0.0 (2026-11-15)

Version 3: Random Writing Style.

- New tab with writing style sets. One style order is sent with every reply while a set is on for the chat.
- Eight starting categories: {{char}}'s mood, Prose style, In the manner of this author, Writing habits, Sense to
  lead with, Pacing, Rule for this reply, Point of view and tense (locked).
- Each category has its own timing in replies: keep one item, keep for a random number of replies, or new every
  time; plus a chance to sit out and a rest after each pick.
- "Words added after the pick" per category, used by mood to say how the mood applies.
- The style order carries a scope line (story prose only; formatted blocks keep their format) and "a required
  instruction wins over any style choice".
- Style is recorded in What Was Sent, is not checked by AI, keeps going while an instruction is overdue, and
  stays outside per-reply limits.
- Write items with AI for style categories, with a description of each starting category for the AI.

## 2.0.0 (2026-11-15)

Version 2: Random Story Events.

- New tab with story event sets: categories of short items, saved as a lorebook.
- Dice pick from every category that is on. Per category: new pick every time, keep for a random number of events,
  or keep one chosen item; items per pick; use every item before repeating; wait before an item returns; never
  use tagged items; always-include items; weights.
- Write items with AI for one category from a few words about the story.
- "Roll an example event" shows the exact text the AI would receive.
- Events use everything from Version 1: timing in replies, per-chat on and off, the check with re-sends, What Was
  Sent (now with what the dice picked), swipes repeat, deletes and branches rewind the rotation.
- The lorebook entry holds a `{{random}}` list per category, so a set still gives plain random events with the
  extension off.

## 1.1.0 (2026-11-15)

- Timing ("keep sending", "wait", "do not send before reply") is now done by the extension from the records on the
  replies. Found on a TauriTavern tablet: World Info was handed a fixed window of 40 messages, so its own sticky
  and cooldown counters never advanced. Timing now works in chats of any length and with any summarizer or
  context limit, and follows swipes, deletes and branches exactly.
- A reply that carried no instruction is recorded too, so swiping it sends nothing again.
- Tests run with and without a message window.

## 1.0.1 (2026-11-15)

- Deleting messages or opening a branch now brings the waiting list and the timers in line with the chat as it
  stands: re-sends that belonged to deleted replies are dropped, timers started by deleted replies are cleared,
  and the state of the newest remaining reply is restored.
- Editing the newest reply checks it again. New button: "Check this reply again".
- Swiping a reply after deleting later messages repeats that reply's own instructions.
- New button on the waiting note: "Do not send these again".

## 1.0.0 (2026-11-15)

First release. Version 1: Random Instructions.

- Instruction sets saved as ordinary lorebooks; open any existing lorebook as a set.
- Instruction editor: name, when it can be sent, chance, keep sending, wait, start reply, Only-one group,
  Send-together group, sent as, placement, who does it, who it happens to, versions, notes.
- Write versions with AI from one sentence, with review, name swapping and checks.
- Checks on every version: {{user}} acting (blocks saving), optional wording, figurative or vague wording, real
  names, matches for your regex scripts.
- Names and pronouns as placeholders, set per chat and remembered per character and persona.
- How many instructions can be sent per reply: no limit, one per reply, one Send-together group per reply, at
  most N per reply.
- Versions cycle without repeats. Swipes, regenerate and continue repeat the same instructions.
- Check that it happened, with the words from the reply that show it. Missed instructions are sent again with
  Overdue and then Final wording.
- What Was Sent tab, and an optional section under each reply (display only, or saved in the message).
- Blue and green colour scheme in the Neon Sola card style, with an accent colour setting.
