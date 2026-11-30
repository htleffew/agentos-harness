# Tests

These scripts drive a local SillyTavern with headless Chrome and a mock model, or run in node alone. They are development tools and are not loaded by the extension.

## Host setup

1. Install SillyTavern 1.19.0 and start it on a port of your choice (`node server.js --port 8123`). Give it a user with one character.
2. Start the mock model: `node tests/mock.js`. It is the one mock every suite uses. `RI_MOCK_PORT` sets the port (default 8124), `RI_MOCK_LOG` the request log, `RI_MOCK_MODE` the JSON file that steers its answers, and `RI_MOCK_DIR` the folder that holds `mode.txt` ("leaks") and `delay.txt` (milliseconds). `RI_MOCK_MODEL` sets the model id it lists and logs. Every logged row carries a `kind` read from the prompt's task line: `reply`, `capture`, `chapter`, `condensed`, `options`, `draft`, `check`, `writer`, `behavior` (Draft entries for a behavior book, MB12), `dice` (the dice judgment, answered from `mode.dice`, B22) or `sheets` (the stat sheet call, answered from `mode.sheets`, B22). With `mode.ollama` (`{ models, loaded, pullMs, pullFails }`, B64) it also acts as an Ollama desktop: `/v1/models` and `/api/tags` list those models plus any pulled, `/api/ps` the loaded ones, and `/api/pull` logs a row of kind `pull` and adds the model. Restart the mock after you pull changes to `tests/mock.js`: `run_browser.sh` asks the mock for the hash of the file it loaded (`GET /mock/source`) and stops before any suite when it differs from the file on disk. It also answers a Google AI Studio request that SillyTavern sends to it as a reverse proxy (`:generateContent`, logged with `gemini: true` and answered from `mode.gemini`, B65). `mode.error` (`{ status, message }`) makes it answer every chat request with that status and an error body, Google's shape on the Gemini path. `mode.rejectSchema` answers 400 to a request whose response_format holds that text (`'additionalProperties'`), or to any response_format (`'any'`). `mode.failModels` (`{ [model]: { status, message } }`, B66) fails only the requests for those models, so one chain holds routes that fail and one that answers. `mode.reasoning` (`{ [kind or '*']: tokens }`, B71) acts as a reasoning model: unless the request asks for `reasoning_effort` "none", it spends that many output tokens reasoning, and when `max_tokens` leaves no room the answer comes back empty with finish reason `length`. `mode.rateLimit` (`{ times, retryAfter, message, model }`, B67) answers the first `times` chat requests (for that model only, when given) with 429 and the message, with a Retry-After header when `retryAfter` is given; the count starts again whenever the mode changes. Restart the mock after you pull changes to `tests/mock.js`: `run_browser.sh` asks the mock for the hash of the file it loaded (`GET /mock/source`) and stops before any suite when it differs from the file on disk.
3. Playwright with Chrome. Set `RI_PLAYWRIGHT` to the path of `playwright-core` (every driver, `h.js` and the two unit drivers `unit/prompts_ui_v8.cjs` and `unit/state_ui.cjs` read it) and `RI_CHROME` to the browser executable. Set `RI_PROFILE` to a Chrome profile folder for the drivers that use a persistent profile.
4. `lib.js` copies the extension into SillyTavern before a suite runs. Set `RI_ST_DIR` to the SillyTavern directory, `RI_EXTENSION_SOURCE` to this checkout and `RI_ST_DATA` to the data root when it is not `RI_ST_DIR/data`. The copy holds `index.js`, `manifest.json`, `style.css`, `src`, `assets`, `presets` and `vendor` (the folder of vendored libraries that MB4 adds).
5. `RI_HOST_URL` points the drivers at the host. The host needs SillyTavern's Summarize extension off or empty.

## Running the suites

- Browser suites: `bash tests/run_browser.sh` runs every suite listed in `tests/browser-suites.txt` in order against one host and prints one line per suite (`PASS name (seconds)` or `FAIL name exit code (seconds) log`). Name suites on the command line to run only those. Before each suite the script restores the host's user folder as it was when the sweep started (`tests/host_reset.cjs`: presets, World Info books, chats and stacks a suite created are deleted) and the saved settings with the extension's own settings removed, so one suite's stored state never reaches the next. Start a sweep from a clean host: SillyTavern's default content plus `presets/Roleplay Instructions V10.json` in `OpenAI Settings`. `RI_SUITE_LOGS` is the folder for the per-suite logs, `RI_SUITE_TIMEOUT` the limit in seconds. The script sets `delay.txt` to 900 for the suites that need a slow answer. Run browser suites one at a time against one mock.
- Node suites: `node --test tests/unit/*.mjs` and `node --test tests/t_routing.js tests/t_reply_tray.js tests/t_scene_header.js tests/t_message_menu.js` and the other node rows below. They need no host.
- A suite counts the requests it made itself. `L.requests()` in `lib.js` leaves out the background memory calls that follow each reply (`capture`, `chapter`, `condensed`); pass a kind, a list of kinds or `'all'` to read others.
- `t_memory_store.js`, `t_memory_import.js` and `t_generated_books.js` write their evidence JSON only when `RI_WRITE_EVIDENCE` is set.
- Suites that read fixtures from `docs/ux-overhaul` (`t_generated_books.js`, `t_memory_store.js`, `t_memory_scenarios.js`, `t_preset_switch.js`, `t_reply_cards.js`) print one SKIP line and pass when `docs/` is missing, because a release ships `tests/` without `docs/`. Browser suites write screenshots into `docs/ux-overhaul` only when `RI_EVIDENCE` is unset, so set `RI_EVIDENCE` on a machine without `docs/`.

## Every suite

| Script | Runner | Ticket |
| --- | --- | --- |
| `t_50.js` | browser | legacy |
| `t_anywhere.js` | browser | legacy 5.8 |
| `t_bank_import.js` | node | B37 |
| `t_bank_ui.js` | browser | B37 |
| `t_bank_page.js` | browser (`RI_WIDTH`, default 523) | B32 |
| `t_bank_sources.js` | node: every shipped option bank item against its source block in the authors' files, word for word after whitespace is normalised; prints the pass count and every mismatch. `RI_BANK_SOURCES` names the folder of the five source files (default `C:\ri-references\banks`); without it the suite prints one SKIP line and passes | B74 |
| `t_banks.js` | node | B37 |
| `t_behavior_books.js` | node (the section 13 row skips without docs/) | MB12 |
| `t_behavior_books_host.js` | browser (`RI_MB12_TURNS` sets the seeded generations, default 200) | MB12 |
| `t_broken_reply.js` | browser | B53 |
| `t_book_management.js` | browser | legacy |
| `t_capture.js` | node | MB3 |
| `t_carry_over.js` | node | MB9 |
| `t_catchup_host.js` | browser (`RI_WIDTH` and `RI_HEIGHT`, default 390 x 780; sets the mock's `delay.txt` while it runs) | MB9, B68, B71 (Resume sits in its own row, at least 8 px above Catch up this chat) |
| `t_desk_client.js` | node (`node --test`; a fake desk on a free port and an invented profile): the address field's normalising, RI's request against its model profile (settings, size, negative, references, profile hash), the waiting note while another session holds the card, the receipt and picture address, an unreachable desk's plain message, a refused prompt's own words; the story names each job sends (an edited prompt keeps them) and the structured scene it sends, which LoRA routing's `routeLoras` reads as it is | IG3, IG3d |
| `t_dialogue_claims.js` | node | MB18 |
| `t_diagnostics_log.js` | browser | B47 |
| `t_chapter.js` | browser | MB6 |
| `t_components.js` | browser | B8 |
| `t_composer_bar.js` | browser | B1 |
| `t_composer_suggestions.js` | browser | B1 |
| `t_connection_queue.js` | node (`node --test`; starts its own `tests/mock.js` on a free port with its own log and mode file): the connection of each route (one address for the desktop and a local Main API, a cloud profile with its model); everything on one connection (the chat reply, a tap, a judgment call, capture, tidy) reaching the mock one at a time in that order with no timeout and no route set aside, and the log's waiting lines; two in flight with Requests at once 2; Use the next route moving on, Wait waiting, the defaults, a job with one route always waiting; a tapped function's 5 s wait and its own setting; a rate limit with a stated wait resent after it and one with none backed off twice then set aside, with the mock's count of each try; the stated wait read from Retry-After and from the provider's words; a Fixed call waiting for the chat reply; a judgment call on a busy desktop moving on at once or waiting to its deadline; the bar's waiting words with the place in line | B67, B72 (a 429 naming a usage limit sets the route aside at once and the job answers on the next route in the same run, one request to the used-up route, the Main API paused 60 s; a plain 429 rests 30 s, then 60 s, then sets the route aside; the receipt words for each) |
| `t_connection_queue_host.js` | browser (375 and 1006 px with touch, then 390): When the connection is busy on every job card (the judgment call on Use the next route) and on a tapped function's fold, Requests at once per connection, each saving, 44 px controls and no sideways scroll, screenshots to `RI_EVIDENCE`; a job started during her chat reply reaches the mock only after the reply answers and its limit is not spent in line; a tap, a judgment call, capture and tidy on one connection in that order; a rate limit through SillyTavern (`mode.rateLimit`) rests the connection and sends again, two rows in the mock log | B67 |
| `t_context.js` | browser | legacy |
| `t_contextual_writer.js` | browser | legacy |
| `t_delete_direction.js` | browser | legacy |
| `t_decide_bands.js` | node | MB15 |
| `t_dice.js` | browser (`RI_WIDTH` and `RI_HEIGHT`, default 390 x 780 with touch; 523 and 1006 x 909 for the phone screens) | B22, legacy 5.7 |
| `t_edit.js` | browser | legacy |
| `t_engine1.js` | browser | legacy |
| `t_engine2.js` | browser | legacy |
| `t_events.js` | browser | legacy |
| `t_execution_defaults.js` | node | B38 |
| `t_execution_run.js` | node | B38 |
| `t_extension_ui_audit.js` | browser | legacy |
| `t_extension_ux.js` | browser | B1 |
| `t_extension_ux_editors.js` | browser | legacy |
| `t_extension_ux_performance.js` | browser | legacy |
| `t_extras.js` | browser | legacy |
| `t_f.js` | browser | legacy |
| `t_followups_b26.js` | node | B26 |
| `t_generated_books.js` | node (skips without docs/) | MB13 |
| `t_goals.js` | browser | legacy |
| `t_history_catchup.js` | node | MB9, B68, B71 (a route this device lacks is skipped in the queued line and in sizing the part, which falls back in the same run) |
| `t_guided_chat_ownership.js` | browser | legacy |
| `t_guided_quick_acceptance.js` | browser | legacy |
| `t_guided_quick_turns.js` | browser | legacy |
| `t_home_links.js` | browser | B28 |
| `t_image_routing.js` | node (`src/image/lora-routing.js` with invented LoRA cards and made-up file names: her 29 November example of two people hugging, cinematic and photoreal on the whole picture, each person's character and hair LoRA, the makeup LoRA left out for a look with no makeup; one person, a missing card, a LoRA of another family refused, a one-person LoRA refused on the whole picture with two people, a variation override, leave rules, outfit, shot and action conditions, the rule check and plain sentences for the desk) | IG8 |
| `t_image_prompts.js` | node (twenty fixture scenes pinned in `tests/fixtures/image-prompts.pinned.json`; `RI_IG8_PIN=1` rewrites the pins after a deliberate wording change; every model and LoRA has its creator practice with a source per line; story names stay out of built prompts; the exaggeration list acts on Qwen-Image-Edit and HiDream only; a finished prompt gets warnings and is never refused for its words) | IG8, IG8 item 10 |
| `t_image_templates.js` | node (editable template defaults and named variations in `src/image/template-store.js` (refused only when a template would not work, warnings for her own wording), the edited-prompt check, the workflows block of `model-profiles.json` (and that the file says workflow, keeping only ComfyUI's own output\recipes folder name); reads nothing under `C:\image-bench`, whose `tools\workflows\check_profiles.py` checks the saved recipe workflows on the desktop) | IG8 |
| `t_image_wildcards.js` | node (`__name__` wildcards in a template or an edited prompt, filled by seed from lists written in the test, the picks returned, warnings on the filled prompt, a wildcard file saved with a warning for a story name, and the folder loader on a temporary folder) | IG8, IG8 item 10 |
| `t_import.js` | browser | legacy |
| `t_inline_direction.js` | node | B42 |
| `t_labels.js` | node | B7 |
| `t_help.js` | node | B58 |
| `t_help_host.js` | browser (523 and 1006 px with touch; `RI_HELP_WRITE=1` writes `assets/help/generated/app.json` from the run) | B58 |
| `t_inline_direction_host.js` | browser | B42 |
| `t_scene_markers.js` | node | B50 |
| `t_inject.js` | node (the converter row needs RI_ST_DIR) | MB5 |
| `t_inject_host.js` | browser | MB5 |
| `t_integration.js` | browser | legacy |
| `t_loadouts.js` | node | B12, B57 |
| `t_loadout_gates.js` | browser (`RI_WIDTH`, default 390 x 780, touch): a loadout saved from a stack keeps each card role, position, depth and first reply and sends the stack request at replies 1 to 4; the diagnostics log lists the gated cards with the reply they open at; a pre-B57 loadout sends as saved (request recorder) | B57 |
| `t_legacy_parity.js` | browser (`RI_WIDTH` and `RI_HEIGHT`, default 523 x 1021 with touch; 1006 x 909 for the inner screen) | B13 |
| `t_log.js` | browser | legacy 4.1.0 |
| `t_memory_import.js` | node | MB2 |
| `t_memory_scenarios.js` | node (skips without docs/) | MB11 |
| `t_memory_ui.js` | browser (`RI_WIDTH` and `RI_HEIGHT`, default 390 x 780) | MB10 |
| `t_memory_followups.js` | browser (`RI_WIDTH` and `RI_HEIGHT`, default 390 x 780) | MB19 |
| `t_memory_store.js` | node (skips without docs/) | MB2 |
| `t_menu_shell.js` | browser | B5 |
| `t_memory_offers.js` | node | FIXOFFERS |
| `t_memory_offers_host.js` | browser | FIXOFFERS |
| `t_meter_steps.js` | node | B40 |
| `t_message_menu.js` | node | B4 |
| `t_message_menu_touch.js` | browser | B4 |
| `t_misc.js` | browser | legacy |
| `t_module_ownership.js` | browser | B39 |
| `t_native.js` | browser | legacy |
| `t_parity_cards.js` | node | B20 |
| `t_pace.js` | browser | legacy 5.5 |
| `t_page_moves.js` | browser | B6 |
| `t_preset_bank.js` | node | B29 |
| `t_preset_bank_ri.js` | node | B31 |
| `t_preset_both.js` | node | B24, B36b |
| `t_preset_checks.js` | node | B33 |
| `t_preset_cleanup.js` | node | B18 |
| `t_preset_conflicts.js` | node | B34 |
| `t_preset_profiles.js` | node | B23 |
| `t_preset_switch.js` | node (skips without docs/) | B12 |
| `t_preset_workspace.js` | browser | B12, B36 |
| `t_prompts_home.js` | browser | B9 |
| `t_queue.js` | node | MB8, B71 (with no desktop route here a job naming another model runs at once; a catch-up part names a model only on the desktop; a Running log entry closes after a reload, after 30 minutes with no word, and when its chain stops on an error) |
| `t_quick_action_setup.js` | browser | B3 |
| `t_quick_queue_failures.js` | browser | legacy |
| `t_recording_prompts.js` | node | B60 |
| `t_recording_prompts_host.js` | browser (`RI_WIDTH`, default 390 x 780, touch): an edit to a Recording prompt on the Prompts page reaches the next capture request in the mock log, and a module turned off sends none of its Recording prompts | B60 |
| `t_reply_cards.js` | node (skips without docs/) | B11 |
| `t_reply_tray.js` | node | B10 |
| `t_results_sheet.js` | browser | B2 |
| `t_reusable_books.js` | browser | legacy |
| `t_ri_cards.js` | browser | B31 |
| `t_routing.js` | node | MB1, B70 (the Main API after one failure and three in a row, one down-until time, reasoning off with room for reasoning, the desktop app's own Ollama), B71 (TauriTavern's platform word, each look for Ollama kept for the page, a Writer job on the Main API with reasoning off on its own request), B67 (one rate limit with no stated wait rests the connection and leaves the route up; the ceiling and paid-entry rows set to use the next route), B72 (a look at this computer's Ollama ends at its limit when the host call never returns, no look on its own before one has answered, Test waits for the trust window, the answered look saved for the device, a hung probe never holds a job) |
| `t_schema_nulls.js` | node (`node --test`): null in an optional string, array, number, enum or object reads as empty, a null in a required field is still an error, for every schema in src in the form code reads it | B70, B71 (a null time cue inside the batch time list, in the capture call and inside a chapter close) |
| `t_gemini_schema.js` | node (`node --test`): the Gemini schema converter (refused keys dropped, a null type made nullable, several types made anyOf, const made an enum, $ref and $defs inlined, numbers kept as a range, the original unchanged), every schema in src converted with no refused key and every required field kept (a new file defining schemas fails it), responseSchema and converted tool parameters on google, makersuite and vertexai and nothing new on other sources, a Gemini profile with each api spelling and the direct path through askFull, a Main API request with no json_schema or responseSchema, and a failed request's provider words (the wrapped cause, a status text read back to its code) in askFull's error and the route receipt, the Gemini-safe schema with strict off for a Gemini model on custom, nanogpt and openrouter (OpenAI models unchanged), and the refusal ladder (as written, Gemini-safe, schema in the prompt) with the remembered form | B65 |
| `t_gemini_schema_host.js` | browser: Connection Profiles with api google and makersuite pointed at the mock as a reverse proxy; the body SillyTavern posts to Gemini (`/v1beta/models/<model>:generateContent`, answered by the mock from `mode.gemini`) carries a clean responseSchema and the JSON mime type, a forced tool sends clean function parameters, a Custom profile still sends the schema unchanged, and with `mode.error` (400, 401) the route receipt carries Google's message or the 400 with each retried form; a Custom relay on google/gemini-3-flash gets the Gemini-safe schema, and with `mode.rejectSchema` an unknown model steps to the Gemini-safe schema and then the prompt, with the form kept for next time | B65 |
| `t_main_reasoning_host.js` | browser (`RI_WIDTH` and `RI_HEIGHT`, default 390 x 780; sets `mode.reasoning` on the mock): a background Writer job on the Main API asks for reasoning_effort none on its own request and answers a reasoning model that spends 6,000 tokens otherwise; a tapped call keeps her preset and its empty answer says why; her next reply carries no effort of the extension's | B71 |
| `t_scene_header.js` | node | B10 |
| `t_search.js` | node (real-model rows need RI_TRANSFORMERS_NODE) | MB4 |
| `t_search_host.js` | browser | MB4 |
| `t_shared.js` | browser | legacy 5.1 |
| `t_shell_followups.js` | browser | B25 |
| `t_shots.js` | browser | legacy |
| `t_spend_ceiling.js` | node | B19, B71 (bar note words by failure kind: usage limit, busy, did not answer; a route resting after a quota keeps those words), B72 (the bar note and the chain share one test of the usage-limit words; a limit per minute reads as busy) |
| `t_paid_calls.js` | node: the inventory of every call site that can reach a paid route with how each meets the ceiling (a new site fails it); a tapped paid step metered like a background one; at the ceiling a tap reads the ceiling line and sends nothing while a free route left still answers; the four tapped buttons and a Fixed Main API or Connection Profile refused and metered | B59 |
| `t_spend_taps_host.js` | browser (523 x 1021 with touch; the paid route is a Connection Profile at the mock's IPv4-mapped IPv6 address, which the extension bills as paid): the four tapped buttons refused at the ceiling with no request, a free route left still answers, each tapped paid call on the meter below it | B59 |
| `t_request_stats.js` | node (`node --test`): one entry per request on a local, a plan, a free, a paid and the Main API route, reported usage over the estimate, a failed request and a repair counted, a skipped route counted as nothing, the function name a tap goes under, meterCall, the judgment call's desktop, on-phone items and jev-1.13, the desktop warm-up, 31 days kept, the entry cap, the 7-day per-job summary, Clear | B62 |
| `t_request_stats_host.js` | browser (`RI_WIDTH`, default 360 x 780 with touch): after a reply with its capture and one tapped Draft entries, today's row counts every extension request the mock logged and leaves the reply out, a tapped day lists one row per job that adds up to the day, the 7-day table, no sideways scroll, Clear stats with Cancel and OK. Set `RI_EVIDENCE` for screenshots | B62 |
| `t_stat_sheets.js` | node | B22 |
| `t_rolls.js` | node (`node --test`): the request log over the 54-turn M1g story plus fixtures (no judgment call on a turn of talk alone, every action and every plain attempt reaches it), the six degrees at each band edge and the roll record's fields, each swipe's own roll with switching, delete, edit and branch, capture told the turn's rolls, the phone route with the desktop down or late (route and timing kept with the reply), and judgment and stat sheet spend in the month's total | MB14 |
| `t_stat_sheet_store.js` | node (`node --test`): Stat sheet records in the memory log, the persona's and the character's sheets anchored to the first message with quoted reasons, a locked stat through inference, a level-up capture, a rebuild and a catch-up, a World Info NPC's one added disabled entry with the other entries byte-identical (and none at Off), a play NPC's sheet leaving with its reply on delete or swipe and inferred again, the plain sheet, the move of 10.0.48's per-chat sheets, capture's new Person records | MB14 |
| `t_background_jobs_ui.js` | browser (`RI_WIDTH` and `RI_HEIGHT`, default 390 x 780; set `RI_EVIDENCE` for screenshots) | B55, B71 (no Reset while a saved chain matches the recommended order; the desktop row names the Ollama found on this computer as the page opens), B72 (the desktop row names Test, then Trust & Connect, with no look before her Test; the answered look remembered across a reload) |
| `t_route_edit.js` | node (`node --test`): the Add menu per job (every route kind and saved profile not in the chain, the on-phone model for the judgment call only), added entries with the recommended model or hers and a profile with its own, duplicates and a follower refused, Remove and the last route refused, Use its own routes and Reset, a chain saved by an earlier version, the Tailscale, offline, refused and other-address lines, the receipt and route health after a failed probe, probeStatus, one held host error toast per failed probe, a 12 s desktop answering a background job under the 60 s limit and staying up, a timeout after a good probe not marking the desktop down, the judgment call's short limit, and each unusable answer (first and repair) in the log entry | B64 |
| `t_route_edit_ui.js` | browser at 360 x 780 with touch (`RI_WIDTH`, `RI_HEIGHT`, `RI_EVIDENCE`): add each route kind and a run tries them in order (generate requests and the mock log), Remove, the last route refused, Reset, a follower's Use its own routes, an old saved chain, desktop Test with the model present, missing (Download once through SillyTavern to the mock's `/api/pull`, Test again) and a tailnet address silent, refused and offline, no host error toast (TauriTavern's event emulated), the Tailscale line in the receipt, the bar note, the route health line and the voice route, 44 px controls. Uses `mode.ollama` of `tests/mock.js` | B64 | `t_job_activity.js` | node (`node --test`): a queued chapter shows while it runs (after one second) and leaves one note and a last run; a job that sent no request, a job waiting for its chat and capture leave none; a failed job's reason and Retry; the parts of one catch-up as one entry that ends with its plan; a tapped job with the route a chain names; a chain result alone adds nothing; Invisible keeps the note off the bar; last runs per chat with the day; a cloud route's note once per outage with its reason in plain words, cleared when it answers; the Local chip's word, tone and icon for down, up and a paid fallback | B66 |
| `t_job_activity_host.js` | browser (`RI_WIDTH`, default 360 x 780, touch; sets the mock's `delay.txt` while the chapter closes): the Local chip down, up and on a paid fallback with the label unclipped, even padding and the state in its accessible name and popover; a real Close the chapter here through the mock with the running chip, the done mark, Open to Story World and its last-run line, nothing added to the chat; a failed job with Retry; the job chip beside a running bar request with no sideways scroll. Screenshots in a dark and a light host theme go to `RI_EVIDENCE` | B66 |
| `t_route_log.js` | node (`node --test`): three routes fail before the fourth answers and no host Backend Error toast reaches TauriTavern's listener at Invisible, Small marker or Fully visible (the bridge emulated), with the bar notes, the reply marker and one RI pop-up per outage at each level; a host error that is not RI's is held for a moment, then shown; a toast raised after the error is caught; a failed tap raises none; a cut-off answer carries finish 'length' and reads "cut off at the token limit" in the receipt, the log and catch-up; refused schema forms as their own lines; the route log's last answer per job, newest first, failures filter and cap; Background jobs' last run; the marker only on replies whose jobs fell back; Background jobs: the paid-ahead warning follows the chain (the recommended order and the Main API never warn), Test on the on-phone model without it says where it runs, Test on a plan route sends one one-token request and shows the provider error while a paid route stays a status request | B66, B71 (Test keeps the provider's whole sentence; a desktop row names the Ollama found or why the look failed), B72 (the desktop row's trust step, the wait line during Test, a cancelled or unanswered window; Main API Test on NanoGPT, an OpenRouter free model and Google AI Studio sends one token and shows the quota, a paid source keeps the status check) |
| `t_route_marker_host.js` | browser (`RI_WIDTH`, default 360 x 780, touch): capture on four saved profiles where the mock fails three (`mode.failModels`, `mode.ollama`), TauriTavern's bridge emulated, no host toast then or four seconds later; the reply marker's name, 44 px tap area and attempts with refused schema forms as their own lines; Fallback notices on the Spend page (Invisible takes the marker and the bar note away, Fully visible adds one RI pop-up); the route log and Failures only; the last run on Background jobs. Screenshots dark and light go to `RI_EVIDENCE` | B66 |
| `t_story_rules.js` | node | B41 |
| `t_import_report.js` | node | B46 |
| `t_import_report_host.js` | browser (390 x 780) | B46 |
| `t_block_gates.js` | browser (`RI_WIDTH`, default 390 x 780, touch): import keeps gate, depth, reply types and role with no report rows; a notBefore 5 block out of replies 1 to 4 (and a swipe of 4) and in from 5; a depth 2 block two chat messages from the end with its role; the card chips; the Placement editor's change reaching the next request; a pre-B56 record and stack sent as before (request recorder) | B56 |
| `t_replaced_version.js` | browser (390 x 780, touch): Guide a swipe kept removes the replaced swipe through SillyTavern's swipe deletion, selects the new one and keeps the other swipe's roll at its place; Undo in the bar's "Old version removed" note restores it with its roll; after a shortened window the removal stands in memory and in the saved chat; the next reply request holds neither guided direction nor removed text; the automatic replacement of a missed reply removes that reply, with Undo | B69 |
| `t_redraw_tap.js` | browser (`RI_WIDTH`, default 412 x 915, touch; `RI_TRIES`, default 20; `RI_CARDS`, default 10): on Setup, Presets a 200 ms touch on the Stack and Bank switch as a mock reply lands, and a 200 ms mouse press as a background update lands, take effect every try with the pressed element still in the page; the page redraws after release with its scroll kept; the Sent card tapped as a reply lands stays open and filled | B63 |
| `t_item_weights.js` | node for the odds; also a browser check at 390 x 780 when `RI_HOST_URL` is set | B51 |
| `t_story_rules_host.js` | browser | B41 |
| `t_story_outline.js` | node (`node --test`), and browser when run with plain `node` and `RI_HOST_URL` set (`RI_WIDTH`, default 390) | B52 |
| `t_story_so_far.js` | node | MB6 |
| `t_story_style_model.js` | node (`node --test`): the tapped request carries the four ids with their faces and the card and World Info book text under their caps, a reply that is not one of the four ids is rejected, a tap sends one non-background request on the chain and applies nothing, an unknown id leaves the choice and says so, the ceiling line with the word-matching suggestion kept, no request from `ensureSuggestion`, choosing or dismissing, a second tap while asking sends nothing and another chat does not see the answer | B61 |
| `t_story_style_model_host.js` | browser (360 px default, `RI_WIDTH`; the paid route is a Connection Profile at the mock's IPv4-mapped IPv6 address): no request on chat load, page open or picker open, the button fits under the style list with no sideways scroll, one tap sends one request, the suggestion applies only on Use, an unknown id changes nothing, the tray picker carries the same button, and at the ceiling with only a paid route nothing is sent and the ceiling line shows. Set `RI_EVIDENCE` for screenshots | B61 |
| `t_story_styles.js` | node (`node --test`): the four styles carry the colors and ratios of DESIGN 1.12 and no amber or red accent, the bundled faces and licences ship with no network address, a noir, a sci-fi, a fantasy and a plain fixture each get their style (card text and active World Info books, no model or network call), the chat choice, the Setup default and the chip settling | B17 |
| `t_themes.js` | node (`node --test`): Emerald, Sapphire and Violet pass the contrast pairs on each theme's surfaces, an ink too dim is fitted, Save as, Delete, Export, Import (tokens only, CSS and extra keys refused), Bind to this chat, and the matching SillyTavern theme body and save | B17 |
| `t_themes_host.js` | browser (`RI_WIDTH`, default 390 x 780, touch; `RI_ST_DATA` for the theme file check): the four fixture cards draw the suggestion chip with the request recorder showing no extra call, the chip, the Expanded header and Setup, Look, Story style change the style, four style screenshots of one reply, Setup, Look, Theme (pick, Save as, Export, Import, Bind), the matching SillyTavern theme saves and the current one stays, no font or style from outside the host | B17 |
| `t_tracker_book.js` | node | B21 |
| `t_tracker_book_host.js` | browser | B21 |
| `t_temperament.js` | node | B48 |
| `t_thread_ends.js` | node | B49 |
| `t_tracker_vars.js` | browser | B44 |
| `t_touch_layout.js` | browser | B45 |
| `t_upkeep.js` | node (fixture tests skip without docs/) | MB7 |
| `t_upkeep_browser.js` | browser | MB7 |
| `t_labels.js` | B7: reads every string literal of src/ui and the user-text files of src and fails on a retired name from DESIGN.md 2.1 and 2.2 (lorebook, host, Always eligible, Steer, model request and the rest), help text of more than two sentences outside a How it works disclosure, a Shift-click or hover hint, a screen reference the navigation (destinations.js and registered pages) does not list, an emoji or a dash. `LABELS_DUMP=<file>` collects every finding; `LABELS_FULL=1` prints whole strings. |
| `t_help.js` | B58: every menu page, card, quick action, background job and setting has a guide entry in `assets/help/`, and the test lists each one with none; `assets/help/generated/app.json` agrees with the pages, cards, quick actions, jobs and prompts in the code; each entry has its title and three hand-written sections; every guide link opens something real; `index.md` is current (`RI_HELP_WRITE=1` writes it); search finds a control by its label; the help request keeps its fixed part first and the question last. `HELP_DUMP=<file>` lists the settings the prose does not name. |
| `t_help_host.js` | B58: every control the running extension draws is in app.json; Setup, Help at 523 and 1006 px with search, Show and every page header Help link; one question is one request on the chosen route with the amber mark, a paid route on the spend meter and the sources listed; the covered and uncovered fixture (`tests/fixtures/help-questions.json`) with its pass rate in results.json; a route switch changes only the route; live state off and on; the fallback note. |
| `t_voice.js` | browser, with a node half (`node tests/t_voice.js --unit` runs it alone, no host) | V1 |
| `t_voice_delivery.js` | browser, with a node half (`node tests/t_voice_delivery.js --unit` runs it alone, no host) | V2 |
| `t_style.js` | browser | legacy |
| `t_ui2.js` | browser | legacy |
| `t_v10.js` | browser | legacy |
| `t_v5.js` | browser | legacy 5.0 |
| `t_world_notes.js` | browser | B39 |
| `unit\branch_failure.mjs` | node | legacy |
| `unit\companion_preset.mjs` | node | B15 |
| `unit\components_css.mjs` | node | B8 |
| `unit\composer_bar.mjs` | node | legacy |
| `unit\context_v9.mjs` | node | legacy |
| `unit\dialogue.mjs` | node | legacy |
| `unit\event_limits.mjs` | node | legacy |
| `unit\fa_icons.mjs` | node | legacy 5.2 |
| `unit\guided_turns.mjs` | node | legacy |
| `unit\guided_v7.mjs` | node | legacy |
| `unit\menu_shell.mjs` | node | B5 |
| `unit\no_emoji.mjs` | node | legacy |
| `unit\preset_workbench.mjs` | node | legacy |
| `unit\prompts_v8.mjs` | node | legacy |
| `unit\prose_diagnostics.mjs` | node | legacy |
| `unit\quick_action_chat.mjs` | node | legacy |
| `unit\quick_action_execution.mjs` | node | legacy |
| `unit\quick_action_library.mjs` | node | legacy |
| `unit\quick_action_setup.mjs` | node | legacy |
| `unit\recall.mjs` | node | legacy |
| `unit\replaced_version.mjs` | node | B69 |
| `unit\records_adapter.mjs` | node | B6 |
| `unit\reply_format.mjs` | node | legacy |
| `unit\results_sheet.mjs` | node | B2 |
| `unit\staged_memory.mjs` | node | legacy |
| `unit\state.mjs` | node | legacy |
| `unit\state_history.mjs` | node | legacy |
| `unit\state_parse.mjs` | node | legacy |
| `unit\story-clock.mjs` | node | legacy |
| `unit\story_recall_budget.mjs` | node | legacy |
| `unit\stream_update.mjs` | node | legacy |
| `unit\tokens_contrast.mjs` | node | legacy |
| `unit\ux_destinations.mjs` | node | legacy |
| `unit\v10_continuity.mjs` | node | legacy |
| `unit\world_rollback.mjs` | node | legacy |
| `unit\prompts_ui_v8.cjs` | browser | legacy |
| `unit\state_ui.cjs` | browser | legacy |

## What each older suite covers

The rows below describe the suites by behavior. Navigation in the older browser suites goes through `L.openPanel(page, id)` and `L.goTab(page, top, nested)` (the shell routes), `L.openMenuEntry` and `L.openReplyAction` (the message menu and the reply sheet), `L.openQuickActions` (the bar's More menu), `L.addSet` (the one Add set form) and `L.createSavedAction`.

| Script | Covers |
| --- | --- |
| `t_integration.js` | A player's pass at 523 × 1021 and 1006 × 909 with touch: NPC options from the bar, Insert, send, the reply tray, menu search, Only RI and All on the Dice lane of Setup, Presets with the supplier read from the stack, folding the bar and a reload. Fails on any page error. |
| `t_message_menu.js`, `t_message_menu_touch.js` | B4: which messages get the two message menu entries (node test), then a 200-message chat at 523 × 1021 and 1006 × 909 with touch: no card under any reply, both entries opened through SillyTavern's menu with the reply selected, and the Sent card with execution details and directions. Set `RI_EVIDENCE` for screenshots. |
| `t_extension_ux.js` | Touch at 390 × 475: older reply actions, exact historical receipts and corrections, and per-chat draft recovery. Set `RI_UX_PRESET` to activate the companion and `RI_UX_CAPTURE` to save observations. |
| `t_extension_ux_editors.js` | Touch at 320 × 475, no-chat defaults, failed and cancelled openings, goal reordering, structured fact search, speaker colors, and count-confirmed log clearing. Includes grayscale, reduced motion and keyboard disclosure. Set `RI_UX_CAPTURE` to save observations. |
| `t_extension_ux_performance.js` | Seven warmed samples and actual request count for the local sheet, page navigation, task finder and 160-action library filter. |
| `t_quick_queue_failures.js` | Disconnected local authoring and touch-safe draft preservation for disabled and lost sources, malformed macros and missing host hooks. Set `RI_QUEUE_CAPTURE` to save the trace. |
| `t_guided_quick_turns.js` | Request captures for native and direct player drafting, swipe, continuation, historical versions and retained Text Completion history. Set `RI_GUIDED_PRESET` to select a preset installed on the isolated host and `RI_GUIDED_CAPTURE` to save the request bodies and receipts. |
| `t_guided_quick_acceptance.js` | Historical scope and explicit lore sources, the six player templates, damaged choice recovery, CYOA editing and expansion, and the four Fresh start paths after switching presets. Install Default and the companion preset in the isolated host first. `RI_GUIDED_PRESET` selects the destination preset and `RI_GUIDED_CAPTURE` saves the requests and observed state. |
| `t_guided_chat_ownership.js` | Delayed drafts and native cancellation across chat switches, exact native Undo, stale historical edit protection, and five-reply countdown isolation and Stop. It uses the same `RI_GUIDED_PRESET` and `RI_GUIDED_CAPTURE` settings. |
| `t_extension_ui_audit.js` | Every page of every nested tab, sideways overflow and reachable disclosures at each width, the power switch and Escape. Use `RI_PANEL_WIDTHS=320,390 RI_PANEL_HEIGHT=475` for the reduced phone areas and `RI_PANEL_TEXT_SCALE=2` for the enlarged-text pass. |
| `unit/prompts_v8.mjs` and `unit/prompts_ui_v8.cjs` | Prompt validation, protected placeholders, save, restore, persistence and feature-local editor behavior |
| `t_preset_bank_ri.js` | B31: one RI card per feature with the shipped default, her saved wording as a version equal to the stored prompt text, the stack reading (clean, wording, both, neither), the order of the RI group and the one-time read of the old module order, the owners, and the companion as a source and as a base. Runs with `node --test`, no host needed |
| `t_ri_cards.js` | B31 on a host: the order of the RI cards in the stack is the order of the guidance in the request the mock logged, the old module order is read once with every card still on, and the request carries the clean wording, her saved wording, both (clean first) or neither as the stack says |
| `t_tracker_book.js` | B21, the Tracker World Info book: entries per enabled card and per present character, Constant at depth 1, size in chat data, swipe, edit, delete and branch rewrites, Theirs and switched-off fields, the disabled first entry and an editor edit replaced, the request guard, no emoji. Runs with `node --test`, no host needed |
| `t_tracker_book_host.js` | B21 at 390 and 1006 with touch (`RI_WIDTH`): capture fills the book, the Story, World Info and Review, Context sections, the host World Info editor and export, the book entries found once in the mock's final request after the recall block, a swipe, an edit, a delete, an editor edit replaced, Theirs, and a branch with its own book. Set `RI_EVIDENCE` for screenshots |
| `t_tracker_vars.js` | B44 at 390 and 1006 (`RI_WIDTH`): the Tracker book's values set as chat variables. Names: `ri_scene_<field>` (place, time, weather, present), `ri_character_<name>_<field>`, `ri_emo_<name>_<field>`, `ri_rel_<pair>_<field>` (for example `ri_rel_aria_and_you_level`), `ri_plan`; name and pair are lower case with `_` between words. A preset block with `{{getvar::ri_scene_place}}` sends the place in the real request; swipe, delete and edit reset the values before the next generation; a field or card that is off clears what it set; no model call (request recorder). Set `RI_EVIDENCE` for tracker-vars-<width>.json |
| `t_story_outline.js` | B52, the long-range story outline. Node rows: the outline job is free-only and every paid step, the phone and a paid Main API drop out of its chain; the run is due every 40 replies and holds back over an edit she keeps or while it waits for a free route; the request carries open threads with their "ends when" lines and leaves paused and closed ones out; the answer makes one line per chapter; the outline sits only in the Director's desk entry, publishes no chat variable and leaves with Theirs. Browser rows (request recorder): Write the outline now opens the Generate sheet and Close makes no call; Generate makes one call on the free Main API with no spend row; the reply request carries the outline once, inside the Director's desk entry, and no background call carries it; her edit reaches the next request; a due run over a kept edit makes no call and with "Rewrites it" reads her text; a failed answer keeps the old outline; a chain of paid routes only waits with no request; Clear takes it out of the book. Set `RI_EVIDENCE` for screenshots and story-outline-<width>.json |
| `t_dialogue_claims.js` | MB18: a spoken claim files as a plain trait or fact with the speaker as source and the line as evidence, about the speaker or anyone else; no "said that" rule in the request; a later contradiction, spoken or narrated, supersedes and Undo restores; lies and secrets use the secret and false-belief records; a feeling stated aloud files no trait; one request per reply. Runs with `node --test`, no host needed |
| `t_memory_offers.js` | FIXOFFERS: in a chat whose memory lives in chat data, capture records offered to story event items (`memoryOffers`): open threads with their ends-when line, paused and done threads left out, secrets kept by someone present, plans (agenda records) of people present, an item that needs a thread filled with its text, a story rule's held item still held, imported entries of today's kinds offered as `worldOffers` reads them, and legacy `worldOffers` unchanged. Runs with `node --test`, no host needed |
| `t_memory_offers_host.js` | FIXOFFERS at 390 and 1006 (`RI_WIDTH`): a memory chat with no Story World book, an open, a paused and a done thread and a kept secret; the item that needs a thread rolls with the open thread text in the request, the secret item waits until the scene lists its holder and then carries the secret, the thread item waits once the thread is done, and each reply makes only the reply and its capture. Set `RI_EVIDENCE` for memory-offers-<width>.json |
| `t_memory_followups.js` | MB19 at 390 with touch: Tidy now, Catch up, Rebuild, Close the chapter here and Write a chapter now open the Generate sheet and Close or Generate behaves as stated (request recorder); "Memory on for this chat" off stops capture and the memory note and keeps the records, on resumes; Clear removes the records and the generated book entries and Undo restores every entry exactly; an Open threads row shows the last quote; no sideways scroll |
| `t_thread_ends.js` | B49: the ends-when line written when a thread opens, asked for by the request and shown beside stored threads, completion with the reply as evidence, pause and resume (a repeated text still files), paused threads left out of the pacing pool (`worldOffers`, `itemFits`), her edit setters, one request per reply. Runs with `node --test`, no host needed |
| `t_temperament.js` | B48: temperament read only on a person's first filing and held between 0.5 and 1.5, steps scaled and clamped for 0.5, 1 and 1.5, per axis and level, no temperament moves at 1, the Emotion record scaled the same, her edit through `setTemperament` sticking through later captures, one request per reply. Runs with `node --test`, no host needed |
| `t_inline_direction_host.js` | B42 at 390 x 780 (send is a tap) and 1006 x 909 (Enter sends), read from the mock log: a `[[OOC: ]]` note is cut from the saved and shown message and rides the request once as a private direction that keeps OOC:, it shows in the Sent card, a swipe sends it again, an edit of the message cannot bring the marker back, a note alone is refused with no request, several notes keep their order, and Off sends the message as typed. Set `RI_EVIDENCE` for screenshots. |
| `t_voice.js` | V1, cloned voices read on the desktop. Node half: quotes to speakers (a speech verb, the nearest cast name in the line, else the main character), numbers and abbreviations spelled out, one sentence or clause under 230 characters per line, her pauses, a fixed seed per line and voice; the clip check on synthetic clips (a good one passes; short, clipped, noisy and too-soft ones are refused with the reason; a long one is cut at a pause under 15 s); trim, 5 ms fades, RMS levelling, WAV; the voice address rule (Funnel ports, LAN and public hosts refused); the request carries the seed and only the changed knobs, with no speed field; a reading's receipt, cache, swipe, edit drop and failure path against a stub fetch. Browser half at 523 x 1021 and 1006 x 909 with touch against a mock voice server the script starts on an ephemeral 127.0.0.1 port: the Voices page, uploads refused and accepted, a recording through Chrome's fake microphone fed a synthetic clip, Read aloud in the message menu with each line in its speaker's voice, a replay with no call, an edit dropping the cache, the desktop off. No real voice is used. Set `RI_EVIDENCE` for screenshots |
| `t_voice_delivery.js` | V2, delivery controls for character speech. Node half with a request recorder: Expressiveness sends exaggeration alone, Steadiness moves temperature and cfg_weight together, Pace moves cfg_weight and the pauses, each knob stops at its limit and no request carries a speed value; the Pace test line plays two sentences with the paced pause; More feeling, Calmer, Faster and Slower read one reply with the change and leave the characters' settings and the next reply as they were; a line is replayed from the cache only when its words, voice, seed, knobs and line check all match (a change to one speaker renders that speaker's lines alone); the line lift is off by default and lifts an exclamation, capitals and a shout verb beside the quote when on; V1's raw knobs read back into the three settings; presets save, replace and delete. Browser half at 523 x 1021 and 1006 x 909 with touch against a mock voice server on an ephemeral 127.0.0.1 port: each slider and its Hear it, the A/B, a preset saved on one card and used on another, Read aloud opening the Play sheet, More feeling and Faster on top of each speaker's settings, back to no change with no call, Escape closing the sheet. No real voice is used. Set `RI_EVIDENCE` for screenshots |
| `t_touch_layout.js` | B45 at 820 x 880, 1040 x 1080 and 1280 x 1200 with touch: the rewritten media lists, every top-bar drawer and the character panel full width with a tap reaching a control in each, one drawer at a time, the composer bar, fold handle, reply tray and menu at the wide sizes, the switch on Look (Off restores the desktop layout at once), resizing and rotating across 1000 px with no reload, and a mouse at 1040 x 1080 matching the switch off. Set `RI_EVIDENCE` for screenshots. |
| `t_wrap_buttons.js` | B42 at 390 x 780 and 1006 x 909 with touch: the three wrap buttons (size, names, icons), the pair at the cursor, a selection wrapped, the cursor after each, no blur on the message box and an input event for SillyTavern, each switch, and press and hold to hide. Set `RI_EVIDENCE` for screenshots. |
| `t_inject_host.js` | MB5 at 523 x 1021 and 1006 x 909 with touch: the request layout in the payload the mock logged (memory notes in the prefix, the chapter view above the history, the recall block at depth 1, the reminder at depth 0, no story notes), two consecutive requests compared, Story state and Dice on Theirs, a Tracker book card, the three upkeep exclusions, and a 4,095-token context with the red mark and Review, Context. Set `RI_EVIDENCE` for screenshots. |
| `t_reply_cards.js` | The card catalog against the DESIGN.md 6.2 and 6.3 tables, defaults, switches and the capture field list, the shared templates, carried values and the card builder. Runs with `node --test`, no host needed |
| `unit/context_v9.mjs` | Text estimates, partial matching, non-text handling and chat isolation |
| `t_engine1.js` | Sending, version cycling, the record, check done, overdue, final, stop |
| `t_engine2.js` | Swipe and regenerate repeat, Pick again, all per-reply limits, background and impersonate generations, keep and wait |
| `t_f.js` | Keep and wait timing for six combinations |
| `t_misc.js` | Extension off, automatic new reply, Send again, Undo done, Continue, hold-back while overdue |
| `t_ui2.js` | AI writer, checks, saving, pronouns, What Was Sent, both "under each reply" modes |
| `t_50.js` | 50 replies with a limit of 2: prompt and record match on every reply |
| `t_shots.js` | Screenshots at tablet and phone size |
| `t_import.js` | A lorebook the extension did not write: one note per reply, file left unchanged |
| `t_edit.js` | Deleting messages, branching, editing the newest reply, swiping after a delete |
| `t_events.js` | Story events: every dice rule, swipe repeat, delete rewind, saved text, AI items, example roll |
| `t_style.js` | Writing style: per-category timing, rest, scope line, swipe, delete, overdue instruction, the panel |
| `t_extras.js` | Never together, linger chance, saved settings per chat, Pick again / Lock / Keep on one item, rule checks |
| `t_context.js` | What the AI writer is shown (card, scenario, persona, summary, recent messages); who-does-it choices |
| `t_goals.js` | Character goals: steps in any order, action waits, re-sends that never give up, swipe, delete, the panel |
| `t_anywhere.js` | 5.8: the AI writer's rules for each kind of story event list; the current scene left out; the line in the event order; the stakes list; the works-anywhere mark; the rewrite; the panel |
| `t_dice.js` | B22 on a real host with the mock: stat sheets inferred at chat start, the judgment call before the reply (request recorder, kind `dice`), the verdict with no raw roll, the roll stored with its swipe, the Roll card starting Off, the Roll card line, a swipe that judges and rolls again with its own roll, swiping back, a continue that keeps the roll, the Stats card under the latest reply only, Hidden with the Sent card receipt, an NPC roll, a Stats card edit kept through inference, Story, Characters, Stats, the Dice display row, the die button, Dice off; then 5.7: lists that retire their items running out at different times; the used-up notice and bringing items back; where an event comes from; hiding what a chapter covers and showing it again; counting the messages in the finished prompt; the new chapter button in What Was Sent |
| `t_parity_cards.js` | B20: the parity cards drawn from a fixture chat of Vexa, Sola, Deus and Pura shaped replies; catalog switches and capture's field list; merged overlaps; the Choices Options call, its moves and its Sent receipt; New faces, stars and severity marks; no emoji or dashes |
| `t_history_catchup.js` | MB9 (memory DESIGN 8.1, 8.2): a 300-exchange chat caught up on a fake queue with a scripted model: call counts per route class (14 to 17 local, 9 mid, 4 or 5 frontier, plus one Cleanup stage), chunks cut at scene boundaries, the exclusion list and state digest in every call after the first, a restart after any part and a save that fails mid-part (no duplicate record), a repeat that files nothing, the five tests of 8.1 for scripted route states (desktop up or down, allowance near 5 percent, a slow route, phone charging or not, the Setup switch off), Cancel and Resume, Rebuild keeping locked and own records and Undo in one tap, the report register. B68: a part whose first route returns unusable answers files on the next route of the chain; a part re-sized for a smaller route is picked again from the cursor and files once; a part every route fails pauses with each route's reason and Resume starts on the first route; a plan paused after three parts resumes at its cursor with its counts kept; the time-on-part line and the plain-words reasons |
| `t_carry_over.js` | MB9 (memory DESIGN 8.3): the eight-word run check, the carry-over book (Constant synopsis, one entry per main character, keyword entries, secrets with the fixed holder line, stat sheets with locks, the stamp that names the parent), the parent left byte for byte as it was, one Writer call, no new chat when no route answers |
| `t_catchup_host.js` | MB9 on a real host with the mock: asks first and names the failed test, the Generate sheet before Catch up, the status line with exchanges filed and the time-on-part line (B68), Cancel with the message Resume restarts at, Resume, Rebuild and Undo, Continue in a new chat binds a carry-over book that names the parent and shares no eight-word run with it |
| `t_pace.js` | 5.5: story event items that wait for a thread, a secret, a plan or people in the scene; big events and the calm after them; story phases; a character who has gone silent; what a writing style item adds while it is the pick; the word list; the rules given to the AI writer; the plainer starting lists; the panel |
| `t_chapter.js` | 5.4: a chapter when a scene ends, after a set number of replies and by hand; finished entries moved into the chapter and back on delete; what the request holds; the Log; what is sent; a scene that ends too soon; delete; older chapters combined; older chapters sent when relevant; a new chapter in a new chat (what is carried, the first message, the old chat unchanged, going back, no story world); a starter world from the card; the panel |
| `t_shell_followups.js` | B25 at 523 × 1021 and 1006 × 909 with touch: the fold handle takes its own tap open and folded, moving clear of SillyTavern's own controls where they cover it, the menu stays on a cross-linked page across a chat change, and a restored built-in quick action survives a reload straight after it. |
| `t_shared.js` | 5.1: sets kept inside one shared lorebook: per-chat on and off, limits, the cap, events and style, the lorebook attached in World Info, the extension off, moving a set in and out with its timing and records, edits, export, the Settings section |
| `t_v5.js` | 5.0: the cap on new things per reply across sets and the goal, only once per chat, story event items that retire |
| `t_legacy_parity.js` | B13, one block per row of DESIGN.md section 8: the settings backup (written before retirement, with custom Legacy prompts, read back in), a saved Legacy reply converted once into the records the tray reads, a new reply's header line on the Scene card, Legacy and Memory only chats sending the Structured request, writing features off for memory only, story state on Theirs and Ours, the state budget, the Roast and its feedback, saved stats in Stats, New NPC names to avoid, the plot offer, dialogue colors, and no Legacy wording on any menu page; evidence in `docs/ux-overhaul/audit/evidence/build/B13/` |
| `t_log.js` | 4.1: {{user}} flags that never block, the narrowed check, failure reasons, the retry with more room, the Log tab, the line about {{user}} said once per reply |
| `t_native.js` | Shows World Info's own timers freezing when it is handed a window of messages (extension off) |
| `t_module_ownership.js` | B39, reworked in B36b: the relationships module with a stored Theirs, Ours or Both (no effect since the switch retired), read from the reply and capture requests in the mock log. The preset's block stays in the reply; the reply carries no filing rule or update block (MB3); capture asks the Relationships fields; the module switched off removes the fields and leaves the preset's block. Each reply has its own wording, because two identical replies in the same minute share a capture mark. |
| `t_world_notes.js` | B39: the story notes block in the reply request under the smallest room (100 tokens: the person in the scene in short form, the entries within about 400 characters) and under each placement (depth 4, after the card with the lorebook entries, before the card). It finds the block by its opening text and position, named once at the top; MB5 retires the depth-4 block, and the ticket that follows updates those names. |

Set `RI_WINDOW=6` to run any script with World Info handed only the last 6 messages. This needs the small test
extension in `tests/ri-window/` copied into SillyTavern's extensions folder.
