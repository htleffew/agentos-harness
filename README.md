# Roleplay Instructions for SillyTavern and TauriTavern

Roleplay Instructions is an extension for running a continuing story in character chat. It can schedule writing directions and story events, keep a chat’s world facts and character state, summarize older messages into chapters, and help carry the story across swipes, branches, and new chats. The optional **Roleplay Instructions V10 companion preset** supplies writing and formatting prompts through SillyTavern’s Prompt Manager. The extension and preset can be installed, configured, and updated independently.

**Preset** means the AI response preset selected in SillyTavern. **Feature** means one part of the extension, with its own switch and settings page. In **Memory book** you can see the facts, people and plot saved for this chat. In **World Info permissions** you can see which books the extension can write to and which Base books it reads. [Version history](CHANGELOG.md) · [Manifest](manifest.json)

## Contents

- [Install and configure](#install-and-configure)
- [Quick actions](#quick-actions)
- [Interface map](#interface-map)
- [Workflow and prompt ownership](#workflow-and-prompt-ownership)
- [Response length and writing guidance](#response-length-and-writing-guidance)
- [Openings, scene state, and story time](#openings-scene-state-and-story-time)
- [Character continuity](#character-continuity)
- [Reply display, streaming, and the Roast](#reply-display-streaming-and-the-roast)
- [World Info books and recall](#world-info-books-and-recall)
- [Chapters, context, and historical catch-up](#chapters-context-and-historical-catch-up)
- [Corrections, swipes, edits, and branches](#corrections-swipes-edits-and-branches)
- [Random instructions](#random-instructions)
- [Random story events](#random-story-events)
- [Random writing style](#random-writing-style)
- [Option banks and credits](#option-banks-and-credits)
- [Character goals](#character-goals)
- [Pacing and dice](#pacing-and-dice)
- [Prompt editing and Write with AI](#prompt-editing-and-write-with-ai)
- [Reply guidance history and the request log](#reply-guidance-history-and-the-request-log)
- [Runtime and persistence](#runtime-and-persistence)
- [Troubleshooting](#troubleshooting)
- [Source and verification](#source-and-verification)

## Install and configure

1. In SillyTavern, open **Extensions → Install extension**. Use repository URL `https://github.com/htleffew/agentos-harness` and branch `roleplay-instructions-v10`. Reload SillyTavern after installation. The manifest declares SillyTavern 1.19.0 as the minimum version and lists no dependencies. Extension updates are manual by manifest setting.
2. Open a character chat and go to **Extensions → Roleplay Instructions**. Switch the extension on. Select **Expand** for the full-screen panel. The open chat supplies the character, persona, and chat-specific settings.
3. To use the companion, import [`Roleplay Instructions V10.json`](presets/Roleplay%20Instructions%20V10.json) in SillyTavern’s **AI Response Configuration** preset menu and select it for the Chat Completion API. Open **Setup › Advanced** to check the extension features for the current preset.
4. To use your own preset, choose it in SillyTavern, then open **Setup › Advanced** to set what the extension does.
5. For a new story, open **More › Memory and World Info › World Info permissions** and choose **Add Base book** to use a Lore book for starting facts. You can assign books for writing guidance or reference in **World Info books**. In **Story now › First message**, you can choose a greeting or write one. To save story details from earlier replies, go to **More › Memory and World Info › Memory**. If memory is off, turn on **Memory on for this chat** before opening **This chat › Catch up and rebuild**. Under **Chapters**, **Chapter summaries for this chat** lets the extension write and recall chapter summaries. **Exclude summarized messages from prompts** is a separate switch.
6. After you send a chat message, you can see the guidance the extension sent and the checks it ran in **More › Review › Reply guidance history**. You can choose what appears beneath replies in **More › Appearance › Reply display**. To try a scheduled direction, open **Story controls › Random instructions** and use **Add instruction list**. Add an instruction with at least one version, save it, then turn the list on for this chat.

The extension requests and files generated story state only under the applicable workflow and features. Installing the extension alone leaves existing replies without generated receipts. [Extension entry point](index.js) · [Memory components](src/components.js) · [Panel navigation](src/ui/panel.js)

## Quick actions

Use the chevron above the message box to unfold the bar. Under **More quick actions › All quick actions**, you can find **Next-reply guidance**, **Swipe**, **Continue** and **Impersonate**. **Find in chat** is there too. With it you can search the chat and replace text. [Find in chat](assets/help/pages/find-in-chat.md)

In **Quick actions › Bar**, you can choose which shortcuts to pin and arrange them. In **Quick actions › Library**, you can create or edit a **Reply suggestions** action and set its name, icon, count and prompt. You can also choose a **Random instruction list** that is on for this chat. The extension rolls one eligible instruction from that list for the request. You can review the suggestions and tap **Insert** to put one in the composer.

| Action | What it does | Requests |
| --- | --- | --- |
| **Next-reply guidance** | Pick a saved direction, browse or roll from sources, or enter your own. Queue private guidance, visible OOC, or a required direction. Review exact wording in **Pending directions** before sending a player message. | Uses the next ordinary reply. |
| **Swipe** | You can choose a reply and add cues or wording for a new version. With **Fix world facts** as the only cue, **Audit world facts** checks the existing reply and keeps it in place. For manual edits and source history, use **Story now › Correct story facts**. You can use **Undo source repair** when the edited sources have stayed the same. | The extension uses a SillyTavern swipe for the latest supported reply and a separate model request for an older reply. The fact audit makes no model call. |
| **Continue** | You can append to the selected swipe and use **Undo continuation** to recover the earlier text and effects. | The extension uses a SillyTavern continuation for the latest supported reply and a separate model request for an older reply. |
| **Impersonate** | Inspect the impersonation prompt, draft your own contribution, or request three playable choices. Edit a result before placing it in the composer. **Recover previous composer draft** restores the prior text and selection. **Recent drafts and choices** reopens earlier results from this chat for editing. | One request per draft or choice batch. Expanding a choice is a separate request. Editing, restoring and using wording run in code. |

Use **Browse directions** for exact versions, scoped rolls, and source owners. Pin directions in a chat for quick access. **Customize** opens selection mode so a favorite can be combined with additional cues and free text. In **Quick actions › Library**, you can edit, import, export and restore saved actions. In **Quick actions › Bar**, you can change their order on the bar. A reviewed import can translate supported Keel definitions into extension actions. Other imported material remains available as data. Queue entries keep the wording chosen when queued.

An ordinary reply consumes its bound directions once. If it fails, open **Pending directions** and retry that reply. The original player message keeps one copy of any visible OOC and a new composer draft stays available. The reply receipt shows which required directions were sent and whether it found matching prose evidence. Changing the accepted swipe also changes the evidence and story effects that are active.

In **All quick actions › Next-reply guidance › Fresh start**, you can set **Duration** to **This action** or **Next 5 story replies**. The extension counts new story replies toward the five. Swipes of the same reply count once. Before you run the action, you can see whether SillyTavern can replace earlier prose with story facts for the request. The **Stop** button beside the remaining reply count ends the countdown. Under **How it ran**, you can see which connection the extension used, how many tries it took and what happened. In **Connections and models › Connections › Model call settings**, you can choose a connection for each job and allow background requests. Named profiles use SillyTavern’s Connection Manager service. If the service or profile is unavailable, the extension keeps your draft and links you to the connection setting.

In **Review › Request memory**, you can preview the saved details the extension would send with the next request. In **Memory and World Info › Memory book**, you can see the records kept for this chat. Under **Story controls › Writing guidance › Reply screening**, you can choose which writing checks the extension runs. In the **Notes** card under the reply, you can see what the extension found and any guidance prepared for the next reply. The local screening checks use no separate model request.

Chat Completion and Text Completion support queued delivery when SillyTavern exposes the outgoing player message and the assembled prompt. Text Completion reports retained prose where SillyTavern lacks request-local history replacement. Under **Quick actions › Library › Import**, you can use **Choose a JSON file** or **Paste JSON instead**. Native file picking and downloads depend on the browser or app. Preset restore identifies the stored source as an extension snapshot, a supplied original file, or a SillyTavern default when exposed.

## Interface map

When you first open the panel, you start on **Current scene** if a chat is open and on **Advanced** otherwise. The page heading shows where you are. With **Search the menu**, you can look up terms such as “fix a fact,” “swipe” and “connection.” You can use the back button to return to the previous task. If you open **Reply guidance history** from a reply’s menu, you land on that reply’s current version.

The bottom row has **Story now**, **Pictures**, **Story controls** and **Quick actions**. The other eight groups are under **More**.

| Group | Pages | Use them for |
| --- | --- | --- |
| Story now | **Current scene**, **First message**, **Correct story facts**, **Portrayal & knowledge**, **Emotions & relationships**, **Dialogue colors** | Open a story, edit its scene and characters, and trace facts. |
| Pictures | **Scene pictures**, **Character sheets**, **Image desk** | Make a picture of a scene from a reply, save character references and connect to Image Desk. |
| Story controls | **Random instructions**, **Random story events**, **Random writing style**, **Story pacing**, **Story rules**, **Stats**, **Character goals**, **Story outline**, **Writing guidance**, **Notes inside your message** | Set the story’s directions, pacing, rules and stats. |
| Quick actions | **Bar**, **Library** | Pin shortcuts and manage saved actions. |
| Memory and World Info | **Memory book**, **Memory**, **World Info books**, **Tracker World Info book**, **World Info permissions**, **Facts**, **Plot** | Find saved records, choose Base books, manage memory and open the Tracker World Info book. |
| Voice | **Voices** | Connect a voice server and choose how replies are read aloud. |
| Review | **Reply guidance history**, **Context & memory**, **Request memory**, **Diagnostics log**, **Request log**, **Tracker token use** | Inspect guidance, memory, request history and tracker size. |
| Connections and models | **Connections**, **Background jobs**, **Spend** | Choose model routes and review costs. |
| Prompts and presets | **Preset prompts**, **Prompts**, **Cleanup** | Edit the prompt stack, find saved wording and clean up presets. |
| Appearance | **Look**, **Theme**, **Reply panel theme**, **Reply tray**, **Reply display** | Set menu and reply styles and choose which details appear under replies. |
| Setup | **Advanced** | Turn features on or off and set their defaults. |
| Help | **Help** | Find the reference guide. |

You can use **Pictures › Image desk › Test** to check that the extension can reach Image Desk on your computer. In **Character sheets**, you can choose references or import a private profile with existing reference files and adapters. On the desktop app’s **Functions** page, you can choose the Krea 2 Turbo workflow for a picture of one known character with a matching LoRA and face photo. A LoRA is an add-on that teaches a picture model a character or style. [Image Desk setup and profile format](assets/help/pages/image-desk.md)

The reply tray uses a dark theme by default. If you chose a theme for a chat, the extension keeps that choice. With a chat open, you can use **More › Appearance › Reply panel theme › Suggest with a model** to ask for a theme. The extension sends a request when you tap it. You can apply the suggestion with the **Use** button named for that theme.

You can use **Read aloud** in a reply’s menu after you connect a voice server in **More › Voice › Voices**. The engine your server reports sets the default under **How to read replies**. VoxCPM2 reads the reply in one voice by default. Other engines read line by line. If you saved a reading mode, the extension keeps using it. In whole-reply mode, the extension prepares text for speech in code. With streaming, it splits replies over 1,500 characters into passages and plays them in order without another tap. Each passage starts when two seconds of audio are ready, or when all the audio arrives for a shorter passage. Without streaming, the extension requests shorter passages and plays each once it arrives. You can check the engine with **Test the connection**. The extension uses no text model to prepare the reply. [Voices](assets/help/pages/voices.md)

## Workflow and prompt ownership

Choose your preset in SillyTavern or TauriTavern. Use **Setup › Advanced** to turn individual extension features on or off for this chat or set their defaults for the selected preset. The companion preset supplies its own writing guidance.

You can set **World Info recall**, **Chapter summaries for this chat**, and **Exclude summarized messages from prompts** separately. The extension needs a saved chapter before it can exclude the messages that chapter covers. SillyTavern’s World Info activation, prompt settings, context limits and other installed extensions can still affect the request. [Memory settings](src/ui/memory-settings.js) · [Structured workflow](src/v10.js)

The switches in **Advanced** affect the structured workflow. A value saved in **This chat** takes precedence over an extension default under **Extension defaults for this preset**, which in turn takes precedence over the built-in extension default. Resetting a chat setting removes its override. The chat button **Use extension default for this preset** follows the extension settings for the active preset’s name. In the defaults view, **Use extension factory default** restores the value shipped with the extension. The preset text in SillyTavern has its own controls in Prompt Manager. [Feature settings](src/v10.js) · [Setup interface](src/ui/v10.js)

| Feature | Built-in structured default | What it changes |
| --- | --- | --- |
| Live writing guidance | On | Adds effective prose and pacing guidance. The companion has its own writing blocks, and paired defaults keep extension guidance shorter. |
| Continuity guidance | On | The extension adds scene, cast and continuity guidance to the reply request. |
| Story, scene and character state | On | The extension recalls saved scene and character details and can save new details after a reply. |
| Character knowledge | On | The extension saves and recalls what each character knows. |
| NPC emotion scales | On | The extension saves and recalls characters’ feelings and behavior. |
| Relationships | On | The extension saves and recalls changes in how characters relate to each other. |
| Arcs, seeds and off-screen agendas | On | The extension saves and recalls plot records, including timing, prerequisites and progress. |
| Plot offers | On | Can schedule an optional opportunity. The reply must establish what actually occurs. |
| Dice | On | Resolves a queued check in code and supplies its outcome to the model. |
| Dialogue colors | On | Assigns and renders persistent character colors when the prose identifies a speaker or thinker. |
| Roast generation | Off | The extension asks for a short Roast in the normal story response. |
| Roast feedback in future prompts | Off | Includes recent Roast excerpts as writing guidance in later turns. |

### Choose prompts for the active preset

In **More › Prompts and presets › Preset prompts**, use **Bank** to find prompt cards and choose which ones to send. In **Stack**, you can see the cards in the order the extension will send them and move them to change that order. The extension applies the stack to a working copy for reply requests. Where **Save as loadout** is available, you can save that stack as a new SillyTavern preset. SillyTavern selects the new preset when you save it.

| Task | Control and effect |
| --- | --- |
| Edit wording | Open a prompt card and use **Edit**, then **Save as my version** to keep your wording. For a card you already edited, use **Save**. |
| Move a prompt | In **Stack**, you can use **Move** to choose a new position. |
| Restore wording | Use **Reset to clean** on a saved version to restore the source wording. |
| Find prompts by feature | In **Bank**, choose **By feature** to see the preset and extension cards for a feature. |
| Choose who supplies a feature | In the feature’s row, use **Only RI** for the extension’s cards or **Only preset** for the preset’s cards. Use **All** to include cards from both sources. Review the change before you use **Apply**. |
| Edit extension prompts | In **More › Prompts and presets › Prompts**, use **Find a prompt** or browse by feature. You can use **Update** to save your wording or **Restore default prompt** to restore the extension’s wording. |
| Set message placement | Use **Placement** on a card that supports it, then **Save placement**. For **Messages from the end**, zero places the card after the last message. |
| Compare wording | Use **Add to Compare** on the cards you want to read side by side. |

If a preset such as Vexa has an active prompt the extension recognizes for a feature, the extension can skip its own copy of that feature. In **Setup › Advanced**, open **Instruction source & diagnostics** on the feature to see the matching prompts and which source is active. You can also check what the extension sent in **Review › Reply guidance history**. [Prompt bank and stack](src/ui/preset-bank.js) · [Preset loadouts](src/preset-loadouts.js) · [Feature ownership](src/v10.js)

The companion includes SillyTavern markers for World Info, persona, character description and personality, scenario, examples, and Chat History. Its enabled craft blocks cover viewpoint and player agency, cast and motivation, scene pacing, prose, consequences, decisive NPCs, recurring NPC creation, voice continuity, length, and a same-reply quality pass. Its slow-burn profile, player-limited viewpoint, and four specialized checks are optional and initially off. Importing the companion does not import Vexa’s complete set of prompts or its rendering scripts. [Companion prompt order and text](presets/Roleplay%20Instructions%20V10.json)

## Response length and writing guidance

The companion preset gives the model writing guidance about reply length and dialogue. You can set your own word range and dialogue share under **Turn length**, and the preset's wording is edited in SillyTavern's Prompt Manager. SillyTavern and the model provider control the output budget. You can leave room for both the reply and any extras you enabled, such as the Roast. [Companion preset](presets/Roleplay%20Instructions%20V10.json)

| If you want to change | Edit or inspect |
| --- | --- |
| Ordinary reply word target or dialogue share | Under **Story controls › Writing guidance › Turn length**, turn on **Set a word range for each reply**, then set the range and dialogue share. The companion preset's own wording is edited in SillyTavern's Prompt Manager. |
| Hard output-token limit on a normal reply | SillyTavern **AI Response Configuration → Max Response Length (tokens)**. The provider can impose a lower cap. |
| Extra guidance the extension adds about prose | **Story controls › Writing guidance**. Enable **Live writing guidance** to use it. |
| Visible word count and dialogue share of a reply | Under **Story controls › Writing guidance › Turn length**, turn on **Set a word range for each reply**, and **Notes** shows each reply's count and dialogue share beside the target from your next reply on. The extension counts the dialogue share as the percentage of the reply's words in quotation marks, with no extra model call. If you have no target, turn on **Show the count and dialogue share** under **Reply screening**. |
| Generated first greeting | **Story now › First message → Opening message guidance**. Default approximately 350 to 650 words. Imported greetings keep their original text when selected. |
| Opening for a new-chapter chat | The new-chapter opening prompt. By default it asks for 150 to 300 words and a separate 300 to 500-word handoff summary. |
| An ordinary chapter summary or combined older summary | Chapter-writing prompts. The usual default is 80 to 160 words for one chapter and 200 to 350 for a combined summary. |

**Writing guidance** is where you set shared style wording and a realism profile. The Grounded and heightened profiles change how the model weighs plausibility, consequences and scene intensity. You can switch six individual checks: physical realism; social realism and character fidelity; pacing and prose; information and continuity; people keep their own goals; and no soft landing. The scene router picks guidance for one identifiable NPC, an ensemble, an unknown cast or an opening. The extension asks the model for player agency, character-specific speech and choices, ordinary recovery from brief setbacks, scene-dependent pacing, and an ending that leaves the story in motion. Configure subject-specific defaults in the extension where they are used and edit the companion's craft blocks in SillyTavern. [Guidance and checks](src/v10.js) · [Editable prompt templates](src/prompts.js)

## Openings, scene state, and story time

### Choose or generate a greeting

In **Story now › First message**, you can pick a character-card greeting under **Choose a greeting** and see or change the text under **Review or edit opening**. With a plain greeting, tap **Read state and use this opening**. The extension asks the model to read the scene details, then saves them with the greeting. To make a new greeting, you can enter an optional direction and tap **Generate opening**. With the direction blank, the model chooses a situation from your character, persona and world. Once the extension has the scene details for the draft, you can review and save it with **Use this opening**. With **Memory on for this chat**, the extension can make a separate Capture request after either button saves the greeting. The default prompt leaves your character’s speech, decisions and thoughts to you. You can allow the model to write your character’s thoughts for the opening with **Allow the generated opening to write my character’s internal thoughts**. [Opening generation](src/v10.js) · [Opening controls](src/ui/v10.js)

### Track and edit a scene

In **Story now › Current scene**, you can see the location, time, date, weather, cast, environment and any known details about the characters in the scene. You can use **Protect from automatic changes** to keep your edit in later replies. With protection off, the extension saves the edit with the current reply. When editing a past reply’s scene, you can choose whether to change its snapshot alone or update the current scene too. To change story prose or durable facts, you can use SillyTavern’s editor or **Correct a story fact** from the reply menu. [Snapshot implementation](src/state.js) · [Current scene interface](src/ui/state.js)

### How time, date, and weather move

- The structured update can supply separate `where`, `when`, `time`, `date`, `weather`, `present`, and `environment` fields plus `elapsed` or `minutes`. The timeline keeps the story’s elapsed minutes separately from display text. Use a time skip in the prose or guided direction when time should move substantially. The prompt allows short advances for moment-by-moment scenes and longer advances for travel, sleep, or an uneventful period.
- When the previous scene provides a usable time or date anchor, the clock works from that anchor and the accepted update. In supported calendars it advances the numeric date and weekday together, including across midnight and month boundaries. For example, `Wednesday, Month 7, Day 14` rolls to `Thursday, Month 7, Day 15` after midnight. ISO/Gregorian and supported written date formats have their own parsing. Numbered yearless months use the standard month lengths with a 28-day February. With an unfamiliar fictional calendar, the extension retains the date anchor and records elapsed days so the model can continue that calendar. Set an explicit scene date if your world uses different calendar rules.
- To use the 30-day fantasy calendar, enter a named date such as `Frostfall 30, 310` under **Story now › Current scene → Edit scene** or supply it in the story tracker. The seasons run Winter (Deepwinter, Snowfall, Wolfsblood), Spring (Snowmelt, Seedmoon, Blossomtide), Summer (Highsun, Solstice, Reaping), and Autumn (Harvest, Leafturn, Frostfall). The clock advances `Frostfall 30, 310` to `Deepwinter 1, 311` at midnight. Dates in years 310 to 350 and subsequent rollover use the same 360-day year. The header and future reply requests use the established date.
- Structured scene context feeds known time, date, location, and weather into later requests. On older scenes the formatter can recover date or weather from recognized Vexa, Sola, or Deus Ex Machina trackers and supported combined date/time/weather lines. It also preserves established fields through partial updates. A blank or vague newly generated timestamp cannot supply a precise date that the story never established. Edit the snapshot once to establish the missing anchor.
- In **Appearance › Reply tray › Scene header**, you can choose **In the reply, with fallback** to let the model write the header. If the model repeatedly leaves it out, the extension switches to **In the tray**. You can also choose **In the tray** yourself to see the saved scene details there. If a new chapter starts from a dated prior scene, the handoff carries the known anchor, and any new explicit chapter date takes precedence when allowed. [Clock arithmetic](src/story-clock.js) · [Reply format](src/reply-format.js) · [Chapter handoff](src/chapters.js)

## Character continuity

### What the extension remembers

| Record | Scope and use |
| --- | --- |
| **Scene snapshot** | Current conditions and present cast. Per-reply snapshots let you see the state as it was then. |
| **Mind / Heart / Body / Psyche** | Immediate focus, felt emotion, physical condition, and salient inner tension. Omitted fields keep relevant prior state. In structured mode a `null` update can clear a transient condition, and `bodyLasting: true` marks a durable condition. |
| **Portrayal** | Durable aspects of a character such as voice, role, traits, motives, and established development. Structured character fields can retain their source baseline and offer **Restore source** where available. |
| **Knowledge** | Who knows or believes a particular thing. Structured basis values are `observed`, `reported`, `rumor`, and `belief`. Knowledge defaults to private. A character’s belief can differ from the story’s facts. |
| **Emotion** | Eight meters on a 0 to 10 scale: Happy, Angry, Sad, Scared, Energy, Pain, Arousal and Intoxication. A record can add the target, outward behavior, and a counterweight. Missing meters are allowed. |
| **Relationship** | A short description from one person’s perspective about another and changes that matter to a scene. The record is intentionally brief. |
| **Durable fact** | Something established in the story. A fact can link to a plot record and reference how it extends or updates the present application of a known Base book entry. |
| **Plot record** | An arc, seed, off-screen agenda, or event. Items can record status and when applicable prerequisites, parent arc, timing, location, payoff, or an established travel leg. |

Open **Story now › Portrayal & knowledge** or **Story now › Emotions & relationships** to inspect existing records and edit them. Under **Memory and World Info**, you can open **Facts** for saved details or **Plot** for story threads. Both open **Memory book** with the corresponding filter selected. The manual record editor lets you add supported records and attaches an authored override to saved edits. When an authored field and an automatic proposal disagree, protection and baseline handling keep the user’s edit in effect until the user changes it or restores the available source. Short-lived snapshot edits and lasting facts have different lifetimes. In Current scene, **Save a lasting fact to the Memory book** writes a chosen field of an existing character entry and asks before replacing existing text. [Record editor](src/ui/v10.js) · [Snapshots](src/state.js) · [Structured records](src/v10.js)

### Emotion tuning and recovery

**Story now › Emotions & relationships → Emotion tuning** exposes **Baseline** (0 to 10, default 3), **Persistence in replies** (0 to 40, default 3), **Recovery per reply** (0 to 10, default 1), and **Sensitivity** (`flexible`, `subtle`, or `responsive`). The extension computes the prompt’s aged emotion values in reply units. Persistence controls how long values are carried before moving toward baseline. Sensitivity provides wording about the scale of change. A scene can still establish a sharp emotional turn. Brief physical setbacks have separate recovery behavior, and durable physical conditions are explicitly marked. A chapter handoff carries emotion ages so the move to a new chat does not reset all the decay counters. [Emotion and body state](src/v10.js) · [Chapter carry-over](src/chapters.js)

### Character color and narrative attribution

In **Story now › Dialogue colors**, you can see or change a character’s color. The extension assigns colors from a fixed palette and applies them when it can identify who spoke or thought a line. Ordinary dialogue such as `“You’re late,” Mara said.` gives the extension a name to match. When it cannot identify the speaker, it can leave SillyTavern’s default styling. Under **Customize speaker attribution prompt**, you can read or edit the wording the extension sends to the model about identifying speakers in the prose. If the extension cannot tell who spoke, you can edit the reply to name the speaker. [Attribution](src/dialogue.js) · [Color settings and rendering](src/ui/v10.js)

### Plot and autonomous opportunities

Plot records can store scheduling weight, spacing in replies, dependencies, an absolute story minute, and circumstances that need to hold before a payoff. A travel leg can carry origin, destination, departure minute, and a minimum duration if the story established them. The selector uses current story state and eligible records before passing an optional opportunity to the model. That choice is a candidate. An accepted update needs exact prose evidence to file a real outcome. Explicitly configured **Random story events** and **Random instructions** can still issue a required direction under their own timing rules. [Structured scheduling and validation](src/v10.js) · [Random event engine](src/events.js)

## Reply display, streaming, and the Roast

**Appearance › Reply display** controls how extension data is shown. The extension renders each HTML card beside the editable message from a separate saved record. Use regular message edit for prose, the snapshot edit controls for scene fields, and the corresponding character or lore editors for lasting records.

| Surface | Content and controls |
| --- | --- |
| **Scene header** | In **Appearance › Reply tray**, you can choose **In the reply, with fallback** or **In the tray**. |
| **Reply tray** | In **Appearance › Reply tray**, you can choose where to show the tray and whether replies open in **Strip**, **Compact** or **Expanded** view. |
| **Cards** | In **Appearance › Reply tray**, you can set each card to **Off**, **Strip only** or **In the tray**, and choose which details appear. |
| **Show arriving story sections** | With supported streamed sections, the extension can preview them while the reply arrives. Story details saved by Capture become available after the reply. |
| **Show Reply planning** | Shows a collapsed disclosure for an emitted outline that the extension recognized. **Request a reply plan** under **Features** governs the optional plan request with the companion. |
| **Show Roast cards** | You can show the Roast card when the model returned a Roast. |
| **World Info under replies** | Shows the compact entry-selection receipt independently of prompt injection. |
| **Keep exact story guidance** | When you turn it on, the extension saves the exact guidance it can verify for future replies. You can read it in **Reply guidance history**. |

While a reply is being written, the extension shows progress in the strip beneath it when the tray is visible. If the extension captures new story details after the reply, you can see **Capturing** while the job runs. The cards show saved details as they become available. What you can see on an older reply depends on which details the extension saved with it. [Reply rendering](src/ui/reply-cards.js) · [Historical world view](src/reply-world.js) · [Progress UI](src/ui/reply-progress.js)

You can turn on **Roast generation** to ask the model for a short Roast in a separate `<roast>` block in the normal reply. **Show Roast cards** controls whether you see a saved Roast. **Roast feedback in future prompts** lets the extension include short excerpts from recent Roasts in later requests. In **Settings › Features › Roast commentator voice and feedback**, you can pick a **Commentator voice** and edit its wording. **Restore default prompt** restores the wording for the selected voice. If the model omits the Roast, the extension leaves the card empty and continues with the reply. [Roast prompt](src/v10.js) · [Roast templates](src/prompts.js)

**Plan handling.** The optional plan is a brief public outline emitted as part of the text response, separate from any provider reasoning channel. The extension recognizes its supported tags, removes the serialized outline and update data from ordinary prose, and handles recognized older tracker formats for import and presentation. There is no guarantee an arbitrary third-party tag or unclosed block can be separated without loss. [Reply extraction](src/reply-format.js) · [Generation integration](src/engine.js)

## World Info books and recall

Open **Memory and World Info › Memory book** to find saved records and chapters. Open **World Info permissions** in the same group to see what the extension reads and writes.

### Book roles

| Book | Purpose |
| --- | --- |
| **Lore book** | A World Info book you bring to the extension. In **World Info permissions**, you can attach it as a **Base book** to give the chat starting facts. In **World Info books**, you can assign a Lore book for writing guidance or reference. You can change its entries in SillyTavern’s World Info editor. |
| **Memory book** | The story records the extension saves with this chat. You can edit its facts, people, places, chapters and plot on the **Memory book** page. If you use **Open as World Info book** to edit a copy, you can choose which edits to keep in **Review list** on the **Memory** page. |
| **Instruction book** | A book the extension creates for random instructions, events and writing style. It can also receive events from chapter review. |
| **Tracker World Info book** | A book the extension creates from this chat's saved tracker values. Open it in SillyTavern to read its entries. |

[World Info permissions](assets/help/pages/books-memory.md) · [Book inventory](src/chat-books.js) · [Story book storage](src/world.js)

### Assign, edit, and remove books

1. Open **Memory and World Info › World Info permissions**, choose a Lore book and tap **Add Base book**. Add as many as this chat needs. **Remove from Base books** takes a book off this chat's list. Use **Facts for the opening** to pick the entries that go with the first message.
2. Open **World Info books** to assign and pause guidance or reference books for this chat. **Copy to Random instructions** adds editable copies to an Instruction book for review.
3. After you update, the extension keeps reading any Memory book or Instruction book it made in an earlier version. It treats each as a read-only Base book until you confirm it. To let the extension save to one again, open **More › Memory and World Info › World Info permissions › Review older books**, tap **This book was made by the extension** beside that book and confirm. You can repeat that for each older book you want it to update. The extension keeps a record of which books it owns and writes only to those books. You can use **Open in World Info** to inspect an owned book in SillyTavern.
4. In **World Info permissions**, you can use **New Instruction book** to make a book for scheduled directions. Under **Receive story events**, choose the Instruction book where the extension should save events from chapter review.

[Book actions](src/ui/chat-books.js) · [Entry controls](src/ui/book-entry-editor.js) · [World Info guide](assets/help/pages/books.md)

### Trigger sources, chance, and timing

**Base books and other Lore books** use the activation settings already in the book, including keys, chance, sticky and cooldown. Open the original book in SillyTavern’s World Info editor to change them. [Native matching](src/book-triggers.js)

**Managed Memory book entries** can use the built-in relevance rule, eligibility on every reply, keyword triggers, a limited opening window followed by keyword activation, or **Off**. Their explicit rules can set separate trigger terms, the source, chance, sticky duration, and cooldown. A plain phrase uses normalized word matching, and a `/pattern/flags` key uses a regular expression. Managed timing counts accepted model replies. A successful new send anchors subsequent sticky and cooldown checks. Saving an explicit rule overrides ordinary category relevance for that entry. An eligible record still competes for the applicable notes budget. The default initial window is six replies. The editor exposes 0 to 100% chance, 0 to 100 sticky replies, and 0 to 1,000 cooldown replies. Advanced record edits preserve the existing ID and kind. [Managed recall rules](src/recall.js) · [Story notes assembly](src/world.js)

For a style nudge against a repeated phrase, open **Story controls › Random instructions** and choose an instruction set with a phrase or pattern trigger, set **Where to look** to **Previous model reply**, and set chance to 100% if it should always fire when eligible. Example trigger `landed like`. Write a version that asks for plain, direct phrasing in the next turn. Use a cooldown if the same phrase could otherwise prompt repeated nudges. The extension checks the trigger locally and sends the instruction with the next reply request. [Instruction timing](src/engine.js) · [Instruction editor](src/ui/editor.js)

A book can use literal terms, patterns and activation rules without a separate search service. When you edit an entry in a book the extension made, **Suggest Primary Keywords with AI** sends one optional model request for terms based on the entry’s title and text. You can review and save the terms you want. The extension then matches those terms in code. If you use another extension for vector retrieval, you can configure it in SillyTavern. [Keyword assistance](src/book-keywords.js) · [Trigger sources](src/book-triggers.js)

### What is selected, observed, and sent

The extension can assemble compact story notes using the scene, cast, place, latest relevant mentions, chapter summaries, and eligible plot and fact records. It manages separate budgets for story notes, chapters, and structured state. Known people or places can be included by the extension’s story record relevance rules even when a native keyword would not fire. Entries that belong only in a narrow situation can use an explicit managed recall rule. Native selections and records included in the chat’s World Info book’s notes are reported as distinct sources. An entry selected by the SillyTavern scanner can still be omitted by its selected budget or by later SillyTavern configuration.

In **Review › Reply guidance history**, expand the reply and open **World Info selections**. You can see the source book, its role and the selection reason when available. With **Confirmed in prompt**, the extension found the entry’s wording in the assembled request, sometimes inside a combined story notes block. With **Delivery unconfirmed**, the extension recorded the selection and could not confirm the wording in the assembled request. For entry titles and sources, you can use the compact World Info card under the reply. For guidance wording, estimates or changes, you can open the full reply record. [Story bridge](src/engine.js) · [Receipt UI](src/ui/sent.js) · [Context dashboard](src/ui/context-dashboard.js)

## Chapters, context, and historical catch-up

### Ordinary summaries

In **Memory and World Info › Memory › Chapters**, you can turn on **Chapter summaries for this chat** and set the timing. With chapter summaries on, you can tap **Write a chapter now** in **Memory book** and then **Generate**, which sends one model request for a summary. The extension saves the range of messages covered by the chapter before it can exclude those messages from prompts. [Chapter settings](assets/help/pages/memory.md)

The extension makes a separate model request to write a chapter. In **Memory › Chapters**, **Newest chapters in full** defaults to two. The extension includes those summaries in full when they fit and uses a condensed account for older chapters. When the chapter view runs out of room, the extension can shorten even a recent summary. A separate call can combine older summaries once they reach the roll-up threshold. When you enable retirement, the extension moves finished threads, revealed secrets, paid-off details and finished off-screen activities into chapter history. It can undo those changes when the affected records are still safe to restore. [Chapter summaries](src/chapters.js) · [Chapter view](src/memory/story-so-far.js)

### Raw message window and SillyTavern Chat History block

Keep the SillyTavern preset’s **Chat History** block enabled when you want the model to receive the remaining visible conversation. The extension summarizes and hides covered messages through SillyTavern history semantics. SillyTavern assembles full-text chat history from eligible messages. Turning the block off can omit even the newest conversation, while extension summaries and lore continue via their injection paths.

| Control | What it changes |
| --- | --- |
| **Exclude summarized messages from prompts** | Marks covered messages hidden from model history after a successful save. They remain readable in the chat. The extension tracks what it hid and can restore those messages. |
| **Protect recent history by → Message count** | Retains the newest configured number of story messages in full. Default 30. |
| **Protect recent history by → Estimated tokens** | Retains whole messages within the estimated token budget, with the newest two story messages protected. Default token value 8,000 when switching to this unit. |
| **Apply to saved chapters now** | Reapplies the chosen window to already saved chapter coverage without a model request. |
| **Room for Recall (tokens)** and **Chapter notes budget** | Controls separate approximate budgets for selected story facts and summary recall. |
| **Last observed request** | Counts the history and available prompt categories observed at the SillyTavern assembly hook. It can show extension story notes, chapters, directions, state, and other prompt material that can be recognized. |

The window protects the greeting and uncovered recent history. The slider target applies to history with saved coverage. SillyTavern may still trim the request for its context limit. Token sizes are text estimates, approximately one token per four characters. Provider tokenization, request wrappers, and other extensions may change the final size. The dashboard identifies what it can observe. It cannot provide billing or cache-hit counts. If both SillyTavern’s summary extension and this extension are active, inspect both configurations and the receipt before assuming there is only one recap in context. [Coverage and hiding](src/chapters.js) · [Hide ownership](src/hide.js) · [Context estimates](src/context-budget.js) · [Dashboard](src/ui/context-dashboard.js)

### Catch up or rebuild any chat

In **More › Memory and World Info › Memory**, turn on **Memory on for this chat** if needed, then open **This chat › Catch up and rebuild**. Under **Chapters**, you can turn on **Chapter summaries for this chat** to write and recall summaries, and you can turn on **Exclude summarized messages from prompts** separately. Catch-up can still save records with chapter summaries off.

- With **Catch up this chat**, the extension reads replies that are missing from memory and saves their story details.
- With **Rebuild from all chat history**, the extension retires model-made records and starts again from the first message. It keeps records you wrote or edited, locked records and stat sheets.
- With **Cancel**, you can stop the run and keep what the extension has already saved. When **Undo rebuild** is available, you can restore the retired records and retire those the rebuild created.

[Catch-up and rebuild controls](src/ui/context-dashboard.js) · [Memory settings](assets/help/pages/memory.md)

### Start a new chapter in a new chat

In **Memory and World Info › Memory book**, you can choose **Start a new chapter in a new chat**. You can also reach the Memory book from **Review › Reply guidance history**. You can add a direction for the opening, for example a time skip or a change of place. The extension makes one model request for a handoff summary and a first message. You can review and edit both, then confirm to create a new chat for the same character with your approved opening as its greeting.

The extension prepares a copy of the records before opening the new chat, then creates and checks the new chat’s separate World Info book. It copies available story records, including those from an owned Memory book. It carries forward active lists, pronouns, locked picks, one-time events already used and completed goal steps. It seeds the new scene with known time, date and weather and applies any new values you approved for the opening. You can go back to the source chat.

**The story before this chat** is a real entry in the new book. By default it is eligible for the first six replies and then switches to trigger keys, initially drawn from the opening’s place and cast when known. Edit its activation, keyword source, chance, sticky duration, and cooldown the same way as other managed entries. Later chapters build the new chat’s recap. A change to the older handoff is an explicit entry edit or correction. [New-chapter UI](src/ui/world.js) · [Draft and handoff](src/chapters.js) · [Opening windows](src/recall.js)

## Corrections, swipes, edits, and branches

### Correct a fact and the reply it affected

Open **Story now › Correct story facts** or **Correct a story fact** in the menu of an eligible reply. Write the desired canon as a concrete statement. For example, `Mara never sold the observatory. Iven leased part of it for the winter.` The extension stores this as a chat-local correction. Recent corrections and older corrections whose terms match the current story context are eligible for future continuity guidance. Recording canon alone can be done without a separate tracing request.

- **Find and update sources with AI** asks one auxiliary request to trace likely origins and propose narrowly targeted changes, then applies supported proposals in the correction flow. The editor validates that proposals refer to supplied candidates and where possible to the original source text. Enter the incorrect wording if you know it. The current correction still saves when an optional trace cannot safely update a source.
- **Find and edit source records** expands manual controls. **Find source matches** searches locally. **Trace and draft with AI** lets you review AI proposals before applying selected source edits. Open relevant matches to see their text and provenance. One saved fact can have more than one origin, and a suggested source can be a character-card field, lore entry, prior message, or managed story record. Shared lore and character-card corrections can be represented as a local override. That keeps other chats from silently inheriting this chat’s correction.
- **Regenerate the latest reply** runs guided regeneration when a valid latest reply is available. It uses the correction for a replacement normal response. If tracing is selected, the trace and the replacement are separate requests. When the corrected canon is saved and its replacement fails, the editor can offer **Regenerate** in the correction results.

The audit trail records the accepted correction and its affected sources. A correction only changes prose that is regenerated or explicitly edited. Read a historical message separately if you want its text changed. [Correction matching and source updates](src/corrections.js) · [Correction UI](src/ui/corrections.js) · [Matching rules](src/correction-rules.js)

### Guide a swipe

You can open **Swipe** from the quick actions, select the latest eligible model reply and enter a direction. Tap **Swipe** to write the new version. The extension saves the direction in **Reply guidance history** for that version. You can still open earlier swipes.

Before generation, the extension reverses the outgoing reply’s tracked world changes when those changes can be safely undone. The replacement sees the earlier accepted story and supported protected corrections. If you want the same random instruction or event again, you can use **Repeat prior orders** in the **Swipe** editor under **All quick actions**. Next-reply guidance applies only to the requested replacement. The normal checker may still run if applicable. If generation is canceled or fails, the extension attempts to restore the outgoing state. A conflicting intervening edit can require review. When a manual change must be kept, use the offered review and preservation controls. Start the new swipe from the latest saved swipe if prompted. [Guided generation UI](src/ui/generate-sheet.js) · [Generation transactions](src/engine.js) · [World rollback](src/worldflow.js)

### What ordinary chat actions do

| Chat action | What the extension does |
| --- | --- |
| Edit the newest model reply | Invalidates generated state from that reply, reverses supported automatic world changes, and schedules story repair where enabled. The checker can also reassess eligible instruction compliance. |
| Edit an older model reply | Invalidates generated state from that point forward. Replayable derived world changes and overlapping summaries are marked or withdrawn. A repair reads the affected surviving story in batches when needed. Authored information and protected corrections keep their own provenance. |
| Delete the last few messages | Drops records tied to deleted messages, reconciles the world and timing, and repairs the surviving tail if its state needs reconstruction. |
| Delete a range in the middle | Coalesces SillyTavern deletion events and finds the earliest changed point. Subsequent derived state can be invalidated and rebuilt from the replies that remain. |
| Ordinary swipe or regenerate | Uses the previous turn’s planned instruction, style, or dice choices where applicable. Changing the accepted swipe reconciles stored snapshots and supported world side effects. **Pick again** explicitly asks for new random choices. |
| Branch at an earlier point | When SillyTavern identifies a new branch, the extension can copy the parent’s owned Memory book and rewind recorded changes made after the branch point. If the source book is unconfirmed, the extension can attach it as a Base book and set up a separate writable book for the branch. |
| Branch creation or rollback fails | The extension reports an error. If the branch cannot safely attach a copied world, it can detach the unsafe parent reference so the branch cannot file into the parent accidentally. Unsupported historical or manual changes can require review. |
| Start a new chapter chat | Creates a new continuation book and seeds the new timeline from the approved handoff, as described above. |

Automatic repair depends on the active story and memory components, SillyTavern’s edit and deletion events, and usable audit records. Simple rollback can complete without AI. Extracting revised historical state or rewriting an overlapping summary can require one request per affected batch. A legacy chat that predates recorded provenance can leave changes for **Current scene** review or a fresh historical rebuild. [Refresh coordinator](src/story-refresh.js) · [World synchronization](src/worldflow.js) · [Repair jobs](src/chapters.js)

## Random instructions

An instruction set holds instructions. Each instruction has several *versions* of the same order. During a chat an
instruction is sent with the chance and timing you set, one version at a time.

| Setting | What it does |
| --- | --- |
| When it is allowed | Always, only when certain words appear in the recent chat, or only when a pattern matches. |
| Chance to send each reply | 100 sends it every time it is allowed. 10 sends it about once in 10 replies. |
| Keep sending for | After it is sent, it is sent again with this many more replies. |
| Wait before sending again | After it is sent, it cannot be sent for this many replies. |
| Do not send before reply number | Holds it back at the start of a chat. |
| Only-one group and weight | Instructions with the same group name compete for one slot per reply. The weight changes the chance of winning that slot. |
| Send-together group | When the set limits a reply to one Send-together group, instructions with the same group name can go out together. |
| Only once per chat | The extension retires a story action when a follow-through check finds it happened, or when it is sent with checking off. A model direction is retired when it is sent. |
| Sent as | A system note, an out-of-character note, a line spoken by the character, or exactly as written. |
| Where it is placed | Send before or after the character’s description, or at a configured message depth. Depth 0 goes after the newest message, and depth 1 goes immediately before it. |
| Actor, Target or subject | Check one or more options to limit the draws for **Write with AI**. The model is its own actor mode. |

- **Versions do not repeat** until every version of that instruction has been used once. When writing new versions with AI, the extension assigns one checked actor and target pair to each version before sending the batch. Edits to the checklists apply to future writing batches. For story events, **Where these events come from** works the same way and saves the assigned origin on each item.
- **In-scene actors.** Besides the character, someone who is present, someone new, or the surroundings, you can pick
  "any character", "any female character" or "any male character", each "already in the story or new". The AI
  then uses someone who is there, or brings someone in, so the order can always be carried out.
- **Notes on your choices.** A pairing of actor and target that leaves the AI little to work
  with gets a note (for example the character acting on themself, or two new people at once). A version that
  disagrees with the chosen actor gets one line of advice. Both are notes: you can keep things as they are.
- **Names and pronouns** are placeholders. You can insert them with the name and pronoun buttons while editing.
  In **Story now › Portrayal & knowledge**, you can set pronouns for the character and your persona. The extension fills those in when it sends the instruction.
- **{{user}} never acts.** A version where {{user}} is the subject of the order, is made to speak or decide, or has
  their reply or thoughts written is marked "Check". It is a flag: in the AI review it starts unticked, you can
  tick it, and it saves. {{user}} as the place or the target ("the bridge under {{user}} must crack") is clean.
- **How often.** Each set shows how many replies will start a new instruction. The extension estimates that rate before applying waits and limits. Seven independent 5% chances give about a 30% chance of at least one eligible draw.

[Instruction timing and injection](src/engine.js) · [Instruction form](src/ui/editor.js) · [Set management](src/ui/sets.js)

## Random story events

A story event set holds ingredients sorted into categories such as Situation, Complication, Who drives it, and Tone. When an event fires, dice pick one item from each category that is on, and the AI gets one
order: an event must happen in this reply, built from those parts, fitted to what the story has established.

1. In **Story controls › Random story events**, you can start with **Add event list**.
2. Tap a category to open it. Type items, or press **Write items with AI** and give it a few words about the
   kind of story.
3. Press **Roll an example event** to see exactly what the AI would receive. Press it again to see items rotate.
4. After you set the chance and wait, use **Save event list** and turn the list on for this chat.

Set-level fields control chance per reply, an earliest reply number, keep and wait durations, big-event status, and delivery as a system or out-of-character note. Each category also has independent settings.

| Setting | What it does |
| --- | --- |
| How it changes | New pick every time, Keep for a random number of events, or Keep until I turn it off (you choose the item). |
| Items per pick | How many items from the category go into one event. |
| Keep range and chance to change | A random keep draws between the configured minimum and maximum events. A lower chance to change can keep the same pick after that range expires. |
| Retire an item once it has happened | The extension retires an item for this chat when a check finds it happened, or when it is sent with checking off. See "When lists run out" below. |
| Use every item before repeating | No item comes back until all the others have had a turn. |
| Wait before an item can return (picks) | A just-used item sits out this many events. |
| Never use items tagged | Leaves out items that carry any of these tags. |
| Always include (on an item) | The item is in every fresh pick. The dice fill the rest. |
| Weight (on an item) | A higher weight is picked more often. |
| Never together (on the set) | Pairs of tags, written `past+future, calm+frantic`. When one is picked, items with the other tag are left out of that roll. |
| Saved category settings (on the set) | Save how the categories are set up under a name, such as "Slow burn", and choose one per chat. |

**Events that work wherever the scene is.** An event can fire at any moment, so its items say what happens and
to whom, and leave out where and how. "A shocking event places {{user}} in immediate danger" works in a camp, a keep
or on a ship. A collapsing bridge requires an established or plausible bridge.

- **The AI writer is told this for every list**, with guidance for its kind. Situation says what happens and who it
  reaches, Complication how things get harder, Who drives it names a role rather than a person tied to one place,
  Tone names a feeling rather than a place or the weather, and What it puts at stake says what is at stake and for
  whom. A list's kind is read from its name.
- **The current scene is left out** when items are written for a story event list, so they do not lean toward where
  the story is right now. "Let the AI read where the story is now" in the AI box turns it back on.
- **The AI marks items that need a particular setting.** In the review, those start unticked with a note.
- **Every event order says** that when a part names something that is not in the scene, the AI keeps what the part
  does to the people and changes how it happens. So an older, specific item still fires sensibly.
- **What it puts at stake.** A new set has this list, linked to its option bank, which ships empty for your own items. An older set without it gets a
  button that adds the list empty, for you to fill.
- **Make these work anywhere.** A button on each list. One AI request rewrites the items so each works in any
  setting and keeps what it does to the people. You see each change, with what it was, and tick the ones to keep.

**When lists run out.** Lists that retire their items can be different lengths. The first list that retires its
items is the main list (Situation, to start with). When you’ve used all its items, the extension stops sending events from that list in
that chat. A message on screen, a line in Reply guidance history, and "Used up in this chat" on the set's
card report this. Any other list that is used up first is simply left out of the events that follow, so a set with 20 situations
and 8 complications gives 20 events, the last 12 with no complication. The set's card shows how many items of each
list are left in the open chat. **Bring the used items back** lets the set pick them again in that chat. Earlier replies keep their records.

**Where an event comes from.** Every item can be marked with where its event comes from: {{char}}, another
character, or the surroundings. The "Who drives it" items of a new set are marked already, and the drivers of an
older set are read from their words. When an event rolls, the dice pick who drives it first, and then only pick
items that fit that driver (an unmarked item fits every driver). A storm is then never driven by {{char}}, and a
driver is only offered when its lists have something that fits. In **Write items with AI**, choose "Where these
events come from" and every item is written to start there, and is marked with it. Press Edit on an item to change
its mark.

**Items that wait.** Press Edit on an item to choose when the dice may use it.

- *There is an open thread.* The item waits for an open thread in this chat's story world. The thread that has gone
  longest without moving is written into it. Write `[thread]` where it belongs, for example "`[thread]` comes up
  again". The extension fills in the thread when it sends the event.
- *Someone in the scene keeps a secret.* The item gets a kept secret of someone in the scene, and the AI is told
  what it is. Write `[secret]` where it belongs, for example "someone nearly finds out `[secret]`".
- *Someone in the scene has a plan.* The item gets that plan. Write `[plan]` where it belongs.
- *Characters in the scene, at least.* The item waits until the scene header, the HUD or a "Present:" line of the
  newest reply names that many people other than you.

While what an item waits for is missing, the dice leave it out. When every item of a category is waiting, the event
waits too. **Roll an example event** ignores the conditions.

**Big events.** A set can be marked **Count these as big events**. After a big event has happened, nothing new
starts for a number of replies (see **Story pacing**).

In **Reply guidance history**, you can use **Pick again** on an eligible category in the latest reply to choose a
different item and write a new reply. You can use **Lock for this chat** to keep the item here, or **Keep until I turn it off**
to keep it in every chat that uses the list. The extension keeps `{{user}}` out of the event’s driver choices.

[Event and style selection](src/events.js) · [Category editor](src/ui/events.js)

## Random writing style

A writing style set changes how replies are written and leaves the events of the story alone. While a set is on
for a chat, one style order goes out with every reply, built from the categories that are on.

1. In **Story controls › Random writing style**, you can start with **Add style list**.
   The extension turns on **{{char}}'s mood** and **Prose style** to start. **Point of view and tense** starts locked. You can turn on other categories, such as **Tone** and **Writing habits**, as you need them.
2. Open a category to set how long its pick lasts, counted in replies: keep one item until you turn it off, keep a
   pick for a random number of replies (for example 4 to 8), or pick new every time. A category can also sit out
   by chance, and rest after each pick.
3. Press **Roll the next reply's style** a few times to see what stays and what changes.
4. Use **Save style list**, then turn the list on for this chat.

The extension tells the model to apply the style to story prose and keep tagged or formatted blocks in place.
The model gets the same events, facts and choices, and follows any required instruction first.
You can see the style picks in **Reply guidance history**. The extension can check measurable rules in code.
It keeps sending the style while an instruction is overdue and leaves it out of the per-reply limit.

**What an item can add while it is the pick.** Press Edit on an item. Three optional lines:

- *Added to every story event.* One sentence that says how events are to go while this style is in use.
- *Question asked about the reply.* If an instruction check runs for that reply, the extension sends the question with it
  and saves the answer in **Reply guidance history**. The question uses no separate model call.
- *Note sent with the reply after it.* Sent once with the next reply.

**Rules that can be counted** are checked against each reply without AI and shown in Reply guidance history as "Followed" or
"Not followed". Give an item one of these tags: `rule:no-dialogue`, `rule:mostly-dialogue`, `rule:max-sentences-2`
(per paragraph), `rule:max-words-200` (any number works).

[Style categories and deterministic checks](src/events.js) · [Style editor](src/ui/events.js)

## Option banks and credits

**Random story events** and **Random writing style** draw their values from option banks. A bank is a value list for one dimension, such as genre, tone, situation, author's style or sentence rhythm. The first time an event or style editor opens, the extension copies its shipped banks into one World Info book named **RI Option banks**, with one disabled entry per dimension, so the book sends nothing on its own. Edits you make in that book stay. A later shipped update adds new items, tagged "new", and leaves your edits and removals as they are. When an update takes an item out of the shipped banks or changes its wording, your copy goes or takes the new wording only if you left it exactly as it shipped; an item you edited, turned off or weighted stays as you set it.

Each category in a set links to one bank under **Shared list** and keeps its own **Pool** and **Pick count**, so two sets can share the Tone bank with different pools. **Pool** opens a sheet over the lower part of the screen with a search box, **Clear**, and one tick per value. With no value ticked, a roll draws from every value that is on. With one ticked, every roll uses that value. With several ticked, rolls draw only among them. **Pick count** draws one to five different values, and **How the picks share the reply** sends them all together, one for each beat, or one for each paragraph. Saved category settings store every pool and pick count.

The extension rolls in code and saves the seed, bank version, category pools, counts and picks with the reply. In **Reply guidance history** or the editor’s **Try it** preview, you can use **Roll again with this seed**. **Most categories in one roll** defaults to six. Hidden subtext and ambient items can start after their earliest reply, run for their chosen duration and then rest, with at most two active. If you turn on **Smooth the rolled parts into prose**, the extension makes one extra model request each time a roll fires. It sends the original picks if the request fails or takes more than eight seconds.

**Import options from a preset or plugin file** reads a SillyTavern Chat Completion preset, a LoreBary plugin, a World Info book or a Writer's Workbench page from your device. Nothing in the file is run, logged or sent. Value lists go into **RI Option banks** with their source file and block, and every item of one import can be removed as a group. Instruction blocks go to the block bank. Adult lists and sub-lists start unticked, and the adult banks ship switched off until **Show adult lists** is on.

### Credits

The default banks ship option text as written by the authors below, used with their permission; Writer's Workbench is shared under its licence, which allows redistribution with credit. Every bank item is the author's own text, word for word, and names its author, work, file and block in its `source` field. No author wrote a list for Constraint, Twist focus, Pacing or {{char}}'s mood, so each starts with copies of the nearest authors' items: Constraint from Rule for this reply plus Pura's two constraint lines, Twist focus from the heavy tier of Hidden subtext plus Pura's two ruptures and two Writer's Block hooks, Pacing from Pace plus Writer's Block's three momentum levels, and Mood from Voice lens. What it puts at stake ships empty for your own items. An item that names an author lives in Author's style.

The Living World banks in `src/banks/living-world/` expand on tryhardapple's GPT-6 Living World RP Controller V7.132 at https://github.com/tryhardapple/GPT-6-Living-World-RP-Controller.

| Source | Author | Used for |
| --- | --- | --- |
| Pura's Director Preset 16.0 | Pura (platberlitz) | Genre lens, situation, complication, constraint, twist focus, consequence, scene engine, tension, social weather, pace, pacing, author's style, narrative focus, length, adult banks |
| Writer's Block Unlimited 2.1 | the Writer's Block Unlimited author | Tone, prose register, length, paragraph density, sentence rhythm, figurative language, tense, narrative distance, internal thoughts, show and tell, point of view, dialogue banks, writing habits, scene engine, complication, twist focus, pacing, narrator stance, adult tone |
| HawThorne V3, loadout General | the HawThorne author | Genre lens, tone, voice lens, mood, literary tradition, author's style, narrative distance, length, tense, prose register, writing habits, ambient pulse, hidden subtext, twist focus, rules for one reply, constraint, sense to lead with, adult genre |
| From AI anti-slop to a classic writer (LoreBary plugin) | bell333 | Writing habits, author's style |
| Writer's Workbench | Deiomo (template adapted from Character Foundry by u/Due_Opportunity8693) | Situation |

[Banks](src/banks.js) · [Shipped banks](src/banks/index.json) · [Import](src/bank-import.js)

## Character goals

A goal gives the character something to work toward in one chat. Goals are only ever for the character.

1. In **Story controls › Character goals**, turn on **Goal for this chat**. You can enter a goal or choose **Write a goal with AI**.
2. Add **one-time steps** (each happens once, in any order) and **repeatable actions** (sent again and again).
   A flexible task such as `compliment {{user}}` can fit different scenes.
3. You can change how often the extension suggests a step or an action under **How often**.

| Part | When it is sent | When it is done |
| --- | --- | --- |
| The goal | With every reply (you can change that) | When every one-time step is done, or when you press "Mark the goal done". |
| A one-time step | Picked at random when a task is due. With follow-through checks on, the extension resends it until the reply shows it happened. | You can use **Mark done** or **Undo done**. With checking on, the extension can also mark it done using evidence from the reply. |
| A repeatable action | Picked at random when a task is due, for one reply. Then it waits a number of replies. | Never. It is not checked. |

At most one task is sent at a time, and a task is due with the chance you set (35% of replies to start with).
What is done is read from the replies themselves, so deleting the reply that finished a step un-ticks it, and a
branch carries on from where it branched. **Save this goal to my list** keeps a goal for other chats, and "When
the goal is done" can start the next goal from that list.

[Goal progress and storage](src/goals.js) · [Goal controls](src/ui/goals.js)

## Pacing and dice

### Pacing settings

- Under **Story controls › Story pacing**, **How many new things can start in one reply** limits new instructions, events, goal tasks and eligible orders from the Memory book. The default is one. You can enter zero to remove the cap. The extension still applies list limits, weights and timing rules.
- **Calm after a big event (replies)** defaults to two replies. A qualifying big event holds back new developments for the configured interval. Work already under way can continue. **Reply guidance history** explains the hold when recorded.
- **Story phases** are off by default. Each phase starts at a reply number and can supply a chance multiplier and an optional prompt line. The initial examples are Opening 50% from reply 1, Rising 100% from reply 11, and Long run 125% from reply 41. A multiplier of zero prevents new starts during that phase.
- In **Story controls › Story pacing › Tags to skip**, you can enter exact event tags. The extension leaves matching items out of eligible event rolls. The model interprets any boundaries or style preferences you write in prose.

Reply timers are evaluated using the chat’s accepted replies, including replies hidden from model history. Native SillyTavern World Info timers use SillyTavern’s scanned message timing, so the same numerical settings can behave differently across those systems. [Settings defaults](src/store.js) · [Pacing](src/pacing.js) · [Selection engine](src/engine.js)

### Which system rolls what

| Mechanism | What triggers it | Result supplied to the model |
| --- | --- | --- |
| **Structured explicit action check** | A user queues a check from **Action check** on the Quick action bar. Ordinary replies need no manual roll. | One action, actor, relevant stat, d20 result, modifier, total, difficulty, and success or failure. |
| **Autonomous world event** | A code-side draw can run on an eligible normal structured turn with its feature enabled. | An optional narrative opportunity. An outcome exists only when the accepted story establishes it. |
| **Random story events** and **Random instructions** | The item or set’s timing, eligibility, chance, and weight controls. | Selected directions or parts of a required story event. These numbers select content. |

In the **Action check** editor, you can choose who rolls, describe the action, choose a stat and enter a difficulty. The extension queues the check for your next message. It rolls one d20, adds the saved stat modifier and compares the total with the difficulty. The model receives the result with the reply request. [Dice](src/dice.js) · [Action check editor](src/ui/quick-action-fields.js)

## Prompt editing and Write with AI

### Edit and restore a prompt

Look for a **Customize … prompts** disclosure where the action is used. You can open the named prompt, edit the wording and use **Update** to save it. **Restore default prompt** clears the override and loads the extension’s built-in wording. Some chat-local guidance fields label this action **Restore default** alongside **Discard draft**. Installed defaults can change while existing custom text stays in use. Extension template overrides are saved separately from individual event items and instructions.

Prompt editors expose the relevant prose, system message, and writer guidance by name when available. The application still assembles runtime data, role, placement, schema, and user input. For example, the chapter template supplies the wording for the summary and the code supplies the historical message range and expected JSON shape. Template overrides must be nonempty, can be up to 12,000 characters, and must retain required single-brace variables such as `{parts}`, `{direction}`, `{instruction}`, and `{order}`. Double braces preserve SillyTavern macros for later expansion. [Template registry](src/prompts.js) · [Editor and change status](src/ui/prompts.js)

| Feature | Where to look for its prompt editors |
| --- | --- |
| Instruction versions and system message | **Story controls › Random instructions**, in the instruction set list and beside **Write versions with AI** in the editor. The model-directed actor has its own version guidance. |
| Live framing of random instructions, player agency, overdue/final phrasing | **Story controls › Random instructions**, under **Customize in-chat instruction wording** on the page. |
| Story event wording, item writing, role-specific item guidance, rewriting to work anywhere | **Story controls › Random story events**, on the event set page and inside category writing or rewrite actions. |
| Writing style order and style item authoring | **Story controls › Random writing style**, on the style set page and inside writing actions. |
| Goal, goal tasks, and AI goal writer | **Story controls › Character goals**. |
| Entry writer, starter world, ordinary chapters, roll-ups and new-chapter handoffs | **Memory and World Info → Memory book**. |
| Keyword suggestions | Inside an editable entry in a book the extension created. |
| Historical and token-triggered chapter guidance | **Memory and World Info › Memory**. |
| Scene timing and repair | **Story now › Current scene → Customize the scene timing prompt**. |
| Opening prose, opening system message, reading a greeting, and player-thought guidance | **Story now › First message → Opening setup**. |
| Live style, realism, scene routing, individual checks, stock phrases | **Story controls › Writing guidance**. |
| Fact capture and repair | **Prompts and presets › Prompts**. |
| Plot outcomes, prerequisites, schedules, and optional opportunities | **Prompts and presets › Prompts**. |
| Portrayal and character knowledge | **Story now › Portrayal & knowledge**. |
| Emotions and relationships | **Story now › Emotions & relationships**. |
| Speaker attribution and action-check wording | **Story now › Dialogue colors** and **Action check** on the Quick action bar, respectively. |
| Planning, prose-first handling, commentary voice, Roast formatting and feedback | **Setup › Advanced**. |
| Correction tracing, stored correction canon, and regeneration | **Story now › Correct story facts**, or the correction disclosure on an eligible reply. |
| Guided swipe framing | Beneath an eligible reply in **Swipe**, or under **Connections and models › Connections**. |

### Macros, actor and target choices, and AI authoring

| Macro | Meaning |
| --- | --- |
| `{{char}}` / `{{user}}` | Active character and persona names. |
| `{{description}}` / `{{charDescription}}` | Character-card description, where supported by the SillyTavern macro system. |
| `{{personality}}` / `{{charPersonality}}` | Character-card personality. |
| `{{scenario}}` / `{{charScenario}}` | Character-card scenario. |
| `{{persona}}` | Active user persona description. |
| `{{mesExamples}}` / `{{mesExamplesRaw}}` | SillyTavern character-card dialogue example macros. |
| `{{char.they}}`, `{{char.them}}`, `{{char.their}}`, `{{char.theirs}}`, `{{char.themself}}` | Pronoun forms resolved from the extension’s chat settings. The five equivalent `{{user.…}}` forms are available. |

When you use AI to write instructions, the extension temporarily sends placeholders such as `[[personality]]` and `[[char]]`. It puts the double braces back in the draft so the placeholders work in other chats. In conditional story events, the extension fills in `[thread]`, `[secret]` and `[plan]` from eligible Memory book records. [Placeholder handling](src/writer.js) · [Pronoun storage](src/store.js)

The actor and target checkboxes constrain **Write with AI**. Choose one or several allowed values. **The model (writing the reply)** is an exclusive actor choice for instructions such as reviewing the last five replies and anchoring speech to `{{personality}}`. Model-directed instructions skip the separate story-action check. Use the unspecified actor and target choices for a draft with no fixed in-story participant. A selection can include the character, existing NPCs, new NPCs, or the surroundings according to the available field. The writer assigns allowed pairs to the requested variants and validates the returned batch length when the draw needs positional matching. Saved version text determines what the scheduled instruction actually says. [Actor and target definitions](src/books.js) · [Version writer](src/writer.js)

Each AI authoring dialog can reveal what contextual material the writer may read, including a character card, scenario, persona, chapter recap, recent messages, or the current event scene. Writer-wide rules and the flagged word list are under **Connections and models › Connections → What the AI writes for you**. The word list screens model-written drafts locally. A trailing `*` on a word stem matches longer endings. Review flags for duplicates, player agency, actor mismatch, context dependence, or unwanted words. Check the variants or items you want, add them, then save the containing instruction or set. Existing hand-written versions are editable through the same editor. [Writer context](src/writer.js) · [Validation](src/validate.js) · [Writer settings](src/ui/settings.js)

### Managing scheduled sets

The relevant Story controls page lets you edit, reorder, copy, and delete instructions or items and manage their sets. Use the item and set delete actions, review their confirmations, and keep an export if you want a backup. A disabled set remains available while inactive. A retired item has already been consumed by this chat’s timing. These states have different scopes.

Open **Story controls › Story pacing › Where your lists are kept** to choose whether lists share an Instruction book or use separate books. Moving a list transfers its items, versions, notes and timing, and updates the chat’s list records. You can export the book to keep a copy. Enable a list on its Story controls page. [Set storage and movement](src/books.js) · [Sets UI](src/ui/sets.js)

## Reply guidance history and the request log

### Reply guidance history

In **Review › Request memory**, you can preview the next request or pick an earlier reply to see which saved details the extension selected for that reply. To see why the extension left blocks out, turn on **Keep a log of what was not sent** in **Review › Diagnostics log** before you ask for the reply. You can then open **Diagnostics log: what was not sent** on the reply’s record in **Reply guidance history**. In **Review › Tracker token use**, you can check how much space the tracker entries take. [Request memory](assets/help/pages/what-was-sent.md) · [Diagnostics log](assets/help/pages/diagnostics-log.md) · [Tracker token use](assets/help/pages/tracker-book-size.md)

Open **Review › Reply guidance history** and expand a reply. Receipts are tied to the accepted reply or its swipe. What you can inspect depends on whether SillyTavern exposed the generation hooks and which data was captured when that reply was made.

| Receipt section or action | What it means |
| --- | --- |
| Selected instruction, event items or style | Shows the selected version, category items, placement and reason, phase, due state, or modifiers when available. |
| **World Info selections** | Titles, source books, roles, and observed delivery. An entry can appear here as part of a combined notes block. |
| **Story notes** | Text of the assembled facts, selected cast and place, and approximate prompt size. |
| **Exact story guidance** | The stored extension wording when **Keep exact story guidance** was enabled and assembly was observed. |
| **Memory book changed by this reply** | You can see what the extension saved or changed, and use **Undo these changes** when available. |
| **Send again / Do not send again** | Controls an outstanding order or retires a waiting reminder. |
| **Regenerate** | On the latest reply, the extension rolls the choices again and writes a replacement. To enter a direction for that reply or an older one, you can use **Swipe** from the quick actions. |
| **Check this reply again** | When checking is on and the latest reply has an eligible instruction, the extension makes a separate model request to check it again. |

In **Appearance › Reply display › Under each reply**, you can choose **Off**, **Show it (display only)** or **Show it and save it in the message**. With display only, you can read the sent directions under the reply while the extension is on. With the save option, the extension stores a marked block in the message and sets up a script to keep it out of model prompts. You can control the smaller World Info card separately with **World Info under replies** on the same page. [Receipt rendering and actions](src/ui/sent.js) · [Receipt generation](src/engine.js)

### Checking and reminders

In **Story controls › Story pacing › Follow-through checks**, turn on **Check each reply that was sent an instruction**. Use **Instruction check connection & permission** to open **Connections** for that job, then turn on **Automatic requests** under **Instruction check**. When an eligible reply arrives, the extension makes one extra model request for evidence that the reply followed the instruction. If the check finds no evidence, the extension can send the instruction again as **Overdue**, then **Final**, up to the limit you set. You can also allow one automatic swipe after a miss. In **Reply guidance history**, you can see the evidence, any player-agency flags and answers to style questions when the check included them. The extension checks measurable style rules locally. [Instruction checks](src/engine.js) · [Checker settings](src/ui/settings.js) · [Validation](src/validate.js)

### Log and AI connection

In **Review › Request log**, you can look up the extension’s separate model requests and actions such as a saved story correction. You can inspect the job, what the extension sent and received, and any errors or validation messages. You can use **Copy the log** or **Save the log as a file**. The extension keeps up to 120 entries on this device and clips each request to 6,000 characters and each answer to 16,000. Entries can include story text and prompts. To inspect the normal reply request, use **Reply guidance history** and **Last observed request** on **Context & memory**. [Log storage](src/log.js) · [Log UI](src/ui/log.js)

In **Connections and models › Connections › Model call settings**, you can choose which connection the extension uses for each separate model request. On **Connections**, **Give the AI more room to answer** raises the output budget to three times its usual size plus 1,500 tokens, up to 8,000 tokens. If the model returns an empty answer, you can try the action again. [AI requests](src/ai.js) · [SillyTavern bridge](src/st.js)

### Requests and token costs

| Operation | Typical separate model calls |
| --- | --- |
| Scheduled choices, pacing and dice, deterministic lookups, coloring, receipt display, streaming progress and auto-hide | 0 |
| Writing guidance, requested outline, plot offers or Roast in a normal reply | 0 beyond the normal reply request. |
| Capture of story facts and state after a reply | The extension can make a separate model call when chat memory is on. Capture can run after each eligible reply or batch five replies when the state cards are off and batching is available. |
| One-shot guided replacement or reroll of an eligible reply | A normal generation for the replacement. The eligible checker can run afterward. |
| Optional order compliance check | 1 per eligible check. |
| Ordinary chapter, manual chapter, combined older chapters | 1 per job. |
| Historical catch-up, rebuild, and repairs needing re-extraction | 1 per eligible batch. Deterministic rollbacks can avoid calls. |
| Draft a greeting, read an existing greeting into scene state, or draft a new chapter opening and handoff | 1 for each draft or greeting read you request. Saving a greeting can also queue Capture. |
| Write with AI, rewrite event items, fill a starter world, suggest keywords, or trace a correction using AI | 1 per requested job under normal conditions. |
| Record correction text, search locally for source matches, or edit a field by hand | 0. An optional guided regeneration or trace is separate. |

If an auxiliary request returns incomplete data, open **Review › Request log** to see the response and any errors.

## Runtime and persistence

### One turn from assembly to filing

1. **Initialize.** [`index.js`](index.js) waits for the SillyTavern context, mounts the panel, initializes the engine, and subscribes to available SillyTavern events. The extension uses SillyTavern’s JavaScript context, its current character and persona, native book APIs, and its generation and save services. Missing integration hooks can limit particular features. They do not install a separate server.
2. **Prepare.** Before the extension sends a reply request, it records any queued check, can finish processing deleted messages and makes sure the chat has a World Info book when it needs one. If a previous instruction check is still running and could affect what the extension sends next, it can wait up to 20 seconds for the result. You can preview token counts without advancing the turn.
3. **Gather.** `WORLDINFO_ENTRIES_LOADED` can add assigned books, apply scope and exclusions, and make relevant extension-managed material available to the scanner. `WORLDINFO_SCAN_DONE` handles the extension selection paths, deduplication, and scheduled injection. The selector reads accepted reply records when deciding what is new, sticky, overdue, already used, or due again. It treats swipes or continuations according to the turn being replaced or continued.
4. **Observe.** `CHAT_COMPLETION_PROMPT_READY` gives the extension an assembled request to inspect. It reconciles selections against observed text, records approximate size, and applies supported reply-artifact handling. The extension identifies its own background requests so these do not replace the last observed story request. Impersonation and background generations are excluded from ordinary direction selection and should not consume a story timer.
5. **Stream.** When SillyTavern exposes streamed text, the extension can show reply progress while the text arrives.
6. **Save.** After SillyTavern accepts a reply, the extension saves what was sent for that reply and any supported extras it returned. The extension can queue Capture or an instruction check after an eligible reply. Capture reads the reply and saves story details for the chat.
7. **Reconcile.** `MESSAGE_SWIPED`, `MESSAGE_EDITED`, `MESSAGE_DELETED`, and `CHAT_CHANGED` feed synchronization and rebuild paths. The extension replays or reverses attributable state using recorded changes. Shared or manually modified material that cannot be reverted exactly can trigger a review instead of a destructive overwrite.

[Lifecycle and injection](src/engine.js) · [SillyTavern bridge](src/st.js) · [World transactions](src/worldflow.js) · [Refresh coordinator](src/story-refresh.js)

### Older structured updates

Older replies can contain a `<story_update v="2">` block with JSON after the prose. The extension can read supported blocks from saved replies and separate them from the text you see. With current chat memory, the extension saves new story details through Capture after the reply.

An illustrative raw reply follows. The evidence repeats a sentence that appears in the accepted prose.

```text
Mara handed Iven the observatory key. “You have the west stair until dawn.”

<story_update v="2">
{"v":2,"scene":{"where":"Observatory","present":"Mara, Iven","elapsed":2,"ended":false},"changes":[{"kind":"fact","id":"iven-observatory-key","subject":"Iven","text":"Iven received the observatory key from Mara.","evidence":"Mara handed Iven the observatory key."}]}
</story_update>
```

| Field | Acceptance rules |
| --- | --- |
| `scene` | Object with supported bounded text fields. `elapsed` and `minutes` must be valid nonnegative integers in their accepted ranges. `ended` is boolean. |
| `characters` | Up to eight previewed snapshots per update in the parser. A named character needs a quote from the prose and a changed supported field. Player snapshot generation is restricted to permitted cases. |
| `changes` | Up to 12 proposals. A record uses a stable slug, a supported kind, text, and evidentiary quote. Relationship, knowledge, emotion, and plot records add kind-specific fields. Existing IDs should be reused. |
| `roast` | Optional text for the separate commentary card, clipped to 1,000 characters in structured extraction. |
| `repair` and `repairChanges` | Can refer to an eligible earlier accepted reply and supply up to four recovery proposals, with evidence from the earlier prose. |

The extension reads supported fields from older blocks and uses the quoted prose as evidence for proposed changes. When it saves story details, it checks the relevant settings and protects user edits according to the record’s saved state. [Parser and validation](src/v10.js) · [World filing](src/worldflow.js) · [Capture](src/memory/capture.js)

### Older saved replies

The extension takes a one-time backup of settings and custom prompts before converting any Legacy reply records. When you first open a chat with Legacy records, the extension converts its saved scene and character state after the backup is available. To restore settings and prompts from a backup file, go to **More › Connections and models › Connections › Settings backup** and choose **Restore from a backup file**. [Legacy conversion](src/legacy-retire.js)

### Storage and scope

| Scope | Storage | Examples |
| --- | --- | --- |
| App or installation | `extensionSettings.roleplay_instructions` via SillyTavern settings | Set catalog and physical book mapping, cross-chat defaults, prompt overrides, connection selection, writer rules, dice sheets, and display configuration. |
| Chat | `chatMetadata.roleplay_instructions` | Workflow and chat overrides, Base book and reusable Lore book assignments, active Memory book for this chat, timers and locks, pronouns, goals, scene seeds, protection, corrections, and story clock data. |
| Message and accepted swipe | `message.extra.roleplay_instructions` and the applicable `swipe_info` extra entry | Sent items, raw choices and checks, scene or character snapshot, World Info receipt, recorded file updates, and guided direction. |
| SillyTavern World Info file | Entry fields and `extensions.ri` metadata. Shared sets use the book’s `extensions.ri.groups` and each entry’s `extensions.ri.set`. | Reusable versions, timing, event items, story facts, chapters, record kinds and provenance. Managed entries use `extensions.ri.type: "world"`. Structured records are stored as JSON in `extensions.ri.fields.data`. |
| Browser or webview | `localStorage.roleplay_instructions_log` | Capped local log of requests and diagnostics. |

A native book contains data SillyTavern can export. The chat file contains the linkage to that book and the reply-level audit history. Back up both when you need to move an ongoing story. A standalone book export cannot recreate the exact accepted swipe, timers, or protected chat fields. Shared books can be written through SillyTavern’s normal APIs. Copies used for historical inspection and new chapters have separate ownership and lifetimes. [Settings and migrations](src/store.js) · [Book persistence](src/books.js) · [World records](src/world.js) · [SillyTavern file bridge](src/st.js)

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Companion selected and structured settings missing | Check the exact active SillyTavern preset name and API mode in **Setup › Advanced**. Check the installed branch and reload. |
| Instructions from both a preset and the extension | Inspect SillyTavern preset prompt blocks and extension feature ownership for this chat. Turn off individual story features in **Setup › Advanced** when your preset supplies them. |
| The model receives too much lore | Expand **World Info selections** and compare native selections with the separate story notes block. Inspect the entry’s native or managed activation, source and probability, any parallel role assignment, and the applicable note budget. |
| Imported entries seem to show 100% chance | Check the individual entry, including its enabled native probability field, rather than reading a new bulk edit form as existing entry settings. |
| Date or weather missing | Check the accepted **Current scene** and edit a known date or weather anchor. For a chapter opening inspect the approved scene fields and continuation record. A blank provider field on its own cannot establish new weather or chronology. |
| Wrong weekday after a fictional time skip | Verify the prior full date and elapsed time. Check whether your calendar is one supported by the clock’s rollover or needs an explicit date in the scene update. |
| Roast configured but missing | Check **Roast generation**, **Show Roast cards**, and whether the accepted reply returned a parseable Roast. Older turns need an existing commentary field. |
| Reply planner text visible in prose | Inspect SillyTavern prompt combination and emitted markup. Paired requests use a supported `<reply_plan>` outline format, and recognized Vexa page formats have fallback parsing. |
| Too many or too few words | Compare the active preset’s length block, the extension’s live writing guidance, and SillyTavern output token setting. The notes measurement applies to prose and estimates dialogue share from quotes. |
| Context stays high after lowering the history slider | Check whether the expected range is covered by saved chapters and whether **Apply to saved chapters now** is needed. The protected greeting and uncovered messages remain available. Compare the last request rather than the number of messages displayed in the chat. |
| A branch appears to be using the parent’s book | Check **World Info permissions** for the branch’s writable book and any Base books it reads. If the extension reported that the copy failed, you can reopen the branch to retry. |
| A source match or historical record cannot be repaired | In **Review › Request log**, check the validation result. You can also check the exact wording, the source quote and any lock you set. You can save a local correction or use **Catch up and rebuild** when available. |
| Write with AI returns an empty result | In **Review › Request log**, check the connection and response for a request error, a token limit, invalid JSON, duplicate items or the wrong number of versions. |

## Source and verification

- The extension-wide UX specification records the shared navigation, interaction and accessibility requirements. Its verification follows the corresponding tasks across chat and the panel.
- [`src/engine.js`](src/engine.js), [`src/st.js`](src/st.js), and [`src/components.js`](src/components.js) cover SillyTavern events, request assembly, and component selection.
- [`src/v10.js`](src/v10.js), [`src/state.js`](src/state.js), [`src/story-clock.js`](src/story-clock.js), and [`src/worldflow.js`](src/worldflow.js) cover story state, structured validation, time, and world transactions.
- [`src/chapters.js`](src/chapters.js), [`src/recall.js`](src/recall.js), [`src/book-triggers.js`](src/book-triggers.js), and [`src/context-budget.js`](src/context-budget.js) cover memory and recall.
- [`src/books.js`](src/books.js), [`src/events.js`](src/events.js), [`src/goals.js`](src/goals.js), and [`src/pacing.js`](src/pacing.js) cover scheduled choices and their state.
- [`src/prompts.js`](src/prompts.js), [`src/writer.js`](src/writer.js), and [`src/ui/prompts.js`](src/ui/prompts.js) cover editable prompt components and AI authoring.
- [`tests/README.md`](tests/README.md) explains the SillyTavern fixture, mock service, browser configuration, and coverage. The focused suite can run with `node --test tests/unit/*.mjs tests/unit/*.cjs`. Interaction tests exercise representative flows in SillyTavern using a mock model. Provider behavior and behavior in the native mobile app can differ.
- Prior verification, preset comparisons and design decisions for this branch are kept in the working repository.
