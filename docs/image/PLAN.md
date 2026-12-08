# The plan to wholly solved

<!-- Canonical copy in the extension repo. The live pictures, the rating rows and the run logs stay in C:\image-bench; see docs/image/ASSETS.md. -->

## Resume here, 8 December, 07:58

**The runs are done.** All six LoRAs exist: the three Krea round-5 files and the three MOSS files. Both suites drew: 22 of 22 MOSS arms and 14 of 14 Krea arms, every one `ok` in its log.

**Answered, 8 December:** the portal has six comparison rounds and 48 pairs, and she labeled all of them. The read is the "8 December, 48 pairs" section of `LORA-SUITE.md`: finish goes to MOSS, likeness to Krea for A and B with C even, the body to Krea, and the act close on the regional route with the view pointed at the wrong person.

**The night's fault:** both suites failed on my bookkeeping before drawing. The MOSS loop read a `kind` key twenty arms do not carry, and the Krea pair graph names its SaveImage `scene_save` while the runner copies `outputs["save"]`. Both are fixed, and each suite now has `--dry`, which builds every arm and asserts a SaveImage before any draw. Recorded as FM-24.

**Her decision of 7 December:** the Krea LoRAs finish and stay as the fallback and as a possible picture source for a later MOSS set. The MOSS LoRAs she asked for train next on the SNOFS checkpoint. The round-5 configs trained Krea 2 Raw (`arch: krea2`), so the Krea LoRAs run on Krea 2 Turbo at 8 steps and CFG 1, and a LoRA is only ever tested on the arch its config names (FM-23).

**The two suites:** `bench/lora_suite.py` (14 Krea arms) and `bench/lora_suite_moss.py` (22 MOSS arms). `bench/suite_rows.py` writes every arm's prompt and settings, `desk/tools/check-suite.mjs` gates them against the config's arch, the triggers, the strengths and each arm's own question, plan, prior and read, and both report 0 findings. `bench/suite_rounds.py` writes the four portal rounds. The gate every new arm passes is in `TEST-PLAN.md`; the arm tables and the sources are in `LORA-SUITE.md`.

**The pair question:** MOSS users report concept bleed from two globally loaded character LoRAs, so the MOSS pair is drawn both ways, global and with each LoRA in its own box through the community node `ComfyUI/custom_nodes/Multi-LoRA-Regional-Node` (`d704794`).

**Three faults of mine, caught before a draw:** the suite ran the LoRAs on MOSS when they are Krea, A's test named B's trigger, and the LoRA paths sat outside the folder ComfyUI loads from. Recorded as FM-21, FM-22 and FM-23.

**Cold resume:** read this block, then `LORA-SUITE.md`, then the gate in `TEST-PLAN.md`. Check `queue.log` for the last start and exit, and `moss_train_20261207/chain.log` and `suite-chain.log` for the chains. Nothing needs a hand-start.

**Next, in order:**
1. The focused likeness test on MOSS for A and B, since only C had strength and step arms: the anchor at 1.0, 1.2 and 1.4, and at steps 1,500, 1,750 and 2,000, with her pick of the best likeness for each. This is the one open question the 48 pairs left.
2. The point of view wording fix, then two draws, base and with the POV LoRA, and her read. Both arms drew third person, so the words are the fault.
3. The act on the regional route with the view from C, one draw and her read. Her note calls the regional act fantastic on everything except the viewing character.
4. If A's Krea picture shows the "beside her" damage, continue-train his LoRA 250 steps from his last checkpoint.
5. Extension, the IG12 bundle: A1 the replay, the `eyes` field and POV in the call; then A3, A4's DOM test, A7, the extension half of A10, and the B5 audit.
6. Desk: E1 the portal groups a set; A8 the MOSS recipe, now that MOSS is the route.

**Evidence lives in:** `records.jsonl`, `INDEX.md`, `TLDR.md`, `TEST-PLAN.md`, `WHAT-WORKS.md`, `PROMPTING-NOTES.md`, `FAILURE-MODES.md`, `KREA-CONTROLS.md`, `MOSS-QUESTIONS.md`, `MOSS-PROFILE-PATCH.md`, `LORA-SUITE.md`, and this file.

## Before 7 December

**Desk, 6 December:** `C:\image-bench\desk`, HEAD `aa572e4` at the time. Closed that day: the visual gate (`a7f6f35`), the pose-stack check (`c2d8d37`), the pick (`e3fb103`), the contact guard (`77b618d`), the fallback head boxes (`d738aa4`) and the found head kept on its own person (`88881b9`), the step and arm lines (`30d6d28`), the edited words on a Krea pair with A6's test (`17264f2`), the close frame for a point of view only with B5's test (`433968d`), the Krea face fix with the face index from the job (`e171ec2`), the phone's variation kept (`18116cf`), the face photo's pull as a setting (`3a41d37`), SNOFS pulled back on a solo full-body nude (`018081a`), and the limb warning (P-9, `5758154`). Suite 229 tests, 229 pass at that time.

**Extension:** `C:\Users\drhea\estate\apps\agentos-harness\.worktrees\roleplay-IG12`, branch `ux/IG12-image-bundle`, at `4af7ba99`. A5 landed there: `promptScene` holds the scene facts and `tests/t_scene_fields.js` guards them. `IG12-BUNDLE.json` is `in_progress` on the worker board.

**Bench, 6 December:** `bench/moss_matrix.py` finished: the reference ladder, the POV arms and the seven one-LoRA arms, all imported to the Pictures page as `bench-moss-forward-<arm>`. `refs4_short` runs at 0.6 reference megapixels because four at one megapixel went past the card (FM-16).

**The findings that decided the LoRA route:** the short caption and references pull against each other (FM-17); MOSS's edit route draws neither of the two faces (FM-18); the Krea face fix holds a head angle where the face photo already agrees with it and turns the head where it does not (R028, R029); the LoRA is the identity route and the sets come first.

**Agents, 6 December:** all three finished. The fallback-box fix is `d738aa4`, the step and arm lines are `30d6d28`, and the wiring report is `KREA-CONTROLS.md`.

## What this plan is

One list, written 6 December 2026 from the record in this folder. Each item names the surface it belongs to, what done means, and where it stands.

The order the tests run in is in `TEST-PLAN.md`, simplest first. This file is what has to be closed; that file is how each test earns its place.

Status words: **Done**, **In B84** (built, unmerged), **Open**, **Decision** (hers to make).

# Corrections to the list first

Three items in the short list are not fixes.

- **`a12284` carries no LoRAs by design, and that is a finding.** It is the variation "SNOFS from words (baseline, no likeness)", built to measure the words alone. It is also the best-looking picture in the record. The arm stays as a fixed baseline, and the process it represents is a candidate adult workflow whose missing identity is work to do, in D5. The portal label is separate and exists so nobody reads the arm as a product candidate.
- **The frame is not the cause of the act loss.** `021595` is head to knees on a landscape frame and holds the act. The knee-up rewrite and the landscape size change the composition, which is worth a choice, and they do not remove the act.
- **The act is lost at step one, which is a diagnosis, not a separate fix.** The fix is the doing words in the shot call.

# Lane to-do, current

The operational checklist for the image lane. `PLAN.md` says what has to be closed; `TEST-PLAN.md` says the order; this list is the working state and is updated as each line lands. A line leaves only with a validator or a read from her.

**Running now**
- [ ] `refs2_short`, `refs3_short`, `refs4_short`: the reference ladder, short caption. Read: are they B and C, and does the body hold.
- [ ] `refs2_long`: the long prompt against the short one, same references.
- [ ] `pov_refs2`, `pov_refs3`, `pov_refs2_povlora`: the POV with her body in the foreground.
- [ ] One LoRA per arm on the two-reference set: penetration, Diverse, Pussy, body, Better Nudes, Famegrid, Wanderer.

**Desk, closeable without a draw**
- [x] C6 the chat serves her pick, not `files[0]`. `e3fb103`, `tests/pick.test.mjs`, live route checked.
- [x] A9 the stacked-pose check warns on the receipt. `c2d8d37`, `tests/visual-check.test.mjs`.
- [x] A10 the visual gate warns on the receipt. `a7f6f35`.
- [x] C3 the fallback head boxes, top of frame, and the head the finder found kept on its own person. `d738aa4`, `88881b9`.
- [ ] A4 the contact guard. Desk warn done (`lib/contact-check.mjs`, `tests/contact-check.test.mjs`), shot call open with IG12.
- [x] A5 a test that no scene fact is dropped in translation. `4af7ba99` on `ux/IG12-image-bundle`: `promptScene` holds the facts and `tests/t_scene_fields.js` fails when one is added.
- [x] A6 the preview matches the send, and a change is named. `17264f2`. Her edited words now open a Krea pair; the receipt says the per-person blocks stayed.
- [ ] A8 a MOSS recipe. The profile entry is refused by the profile's own guard: every line there quotes a creator's page read that day, and her rulings of 6 December carry no creator quote. They already live in `PROMPTING-NOTES.md` and in the desk's visual check. The recipe is the open build, below.
- [x] B5 a close frame only for a point of view picture. `433968d`, `lib/nude-rule.mjs`, the preflight, `tests/krea-people.test.mjs`.
- [x] E2 the portal labels a baseline arm. `feat(desk): name the step and the comparison arm on a picture's page`.
- [x] E4 the receipt names each file's role. The same commit: the step line on the picture page.
- [ ] E1 the portal groups a comparison set.

**The MOSS recipe (A8, the open build).** `bench/graphs.py build('moss_snofs_edit', ...)` already writes a MOSS graph the desk can read: nodes `unet`, `clip`, `vae`, `elora`, `slg`, `ref0`, `ref1`, `rs0`, `rs1`, `pos`, `neg`, `lat`, `ks`, `dec`, `save`. To make it a desk recipe: dump that graph with the MOSS negative and a 1344 x 1024 frame into `tools/workflows/api/`, add `TextEncodeMOSSImageEdit` to `fieldsOf`'s prompt classes in `lib/recipes.mjs`, and add the function that names it so the phone can ask for it. Then the profile facts about length, the negative and colour words are enforced by the recipe's own settings.

**Extension, the IG12 worktree**
- [ ] A3 the doing words name the act, the contact and the geometry.
- [ ] A7 the prompting rules in the shot call's fields.
- [ ] A10 the visual gate in the shot call's fields.
- [ ] C1 and C2 the repair gated, and the expression kept.
- [ ] D2 and D3 the POV body, and the same for new characters and personas.
- [ ] F1 a test per guard.

**Investigation, no draw**
- [ ] `Krea2ReferenceLock`: read the Fedor node's wiring and one test at strength 0.3, end 0.6.
- [ ] `krea2_turbo_openpose_controlnet`: find the loader. `ControlNetLoader` and `DiffControlNetLoader` both list nothing, so a LoRA loader is the wrong one and likely the artefact source.
- [ ] `ZImageTwoCharacterComposer`: read the two-character wiring and the mask inputs.
- [ ] The labels: read the 4,204 votes and `results/prefs.jsonl` against the current open questions before any new draw.
- [ ] `kreaSetA`, `kreaSetB`, `kreaSetC`: the pictures the LoRAs were trained on are unrated. Rate them or record why not.

**Assets**
- [ ] Penis (MOSS-Image): the page gave no direct file link, so it needs a file id or a browser click.
- [ ] Every new LoRA loads: the names are in `object_info` under `moss\` and `anatomy\`, confirmed once.

**Blocked or waiting**
- The IG12 bundle from the lead, or open the `roleplay-IG12` worktree myself.
- One graphics card: one run at a time.
- Her read on the reference ladder.

# The IG12 bundle, from the lead's brief

The lane's extension work, on `ux/IG12-image-bundle` in `roleplay-IG12`, created 6 December from `roleplay-instructions-v10` at `88e3ec48`. Checked out on the worker board as `IG12-BUNDLE.json`, with the line in `LOG.jsonl`.

**Bundle A1. Shot-call root-cause replay.** Replay real replies through `src/image/scene-picture.js` and `src/image/prompt-builder.js`, comparing `gemma4:12b` against a larger model, and count each stop by type. Three code faults to settle on the way:
- the shot call gets no point of view, so "in first person the camera is the viewer" has nothing to act on;
- `gaze` and the closed eyes in `expression` are two free-text fields that can contradict;
- the adult-versus-clothes stop compares the tracker's outfit at the end of the reply with the shot call's reading, and the tracker can lag a reply.
Done means the replay numbers, the POV passed into the call, and a single `eyes` field across schema, prompt builder and tests. Source: HANDOFF 8c, BOARD IG12. Status: **Open**.

**Bundle A2. The Desk faults flagged by 1A.** `lib/krea-people.mjs:233`, which is C3 and is in hand, and the Krea pair graph. Done means both faults either fixed with a test or proven not to be faults. Status: **In progress** (C3 with a subagent).

**Bundle A3. Live verification and the IG9 Backdrop default.** Live draws for the Krea pair and group and a nude C, Krea 2 Turbo against Z-Image Turbo, side by side, for the Backdrop default recommendation. Done means the pictures and her ruling. Status: **Open**, needs the card and her read.

**Bundle A4. Desk reliability.**
- The `a draw timeout keeps the turn` test passes only sometimes under load. Done means 3 of 3 consecutive runs.
- The IG14 DOM test for the per-character chips and the side-by-side picture pane. Done means the test fails when the toggle breaks.
Status: **Open**.

**Bundle B5. Orphan image modules.** Audit `src/image/lora-routing.js` and `src/image/template-store.js`. `rg` already shows both referenced by `desk-client.js`, `prompt-builder.js` and `template-resolve.js`, so they are live; confirm and record, or remove if a deeper read says otherwise. Status: **Open**.

**Bundle C6. The backlog after A and B.** IG4, IG5, IG6, IG8, with her priority call before anything is built. Status: **Waiting on her**, after A and B.

**Bundle done means:** the extension suites pass (`t_image_pov`, `t_scene_picture`, `t_shot_call`, `t_picture_contact_tap`, `t_picture_scene_facts`, `tests/unit/*.mjs`), the desk `node --test` passes and the draw-timeout test passes 3 of 3, Conventional Commits with no AI trailers, and `IG12-BUNDLE.json` completed with the commits, the replay deltas, the rulings needed and the test outputs.

**What the bundle does not include, and this lane still owns:** A3 and A7 (the doing words and the prompting rules in the shot call), A10 (the visual gate in the shot call), C1 and C2 (the repair), D2 and D3 (the POV body), and the desk items C3, A5, A6, A8, B5, E1, E2, E4.

# The reference ladder, read 6 December

Seven arms on the SNOFS checkpoint, every one with references from her photos, all from `bench/moss_matrix.py` and in the Pictures page as `bench-moss-forward-<arm>`.

| Arm | References | Words | What the picture shows |
| --- | --- | --- | --- |
| `refs2_short` | B face, C face | two-line caption | C's face at full frame, hair and speckles. No room, no man, no act. |
| `refs3_short` | the two faces, C's body | two-line caption | C standing alone, nude, speckled. No room, no man, no act. |
| `refs4_short` | both faces, both bodies | two-line caption | B standing alone, speckled. No room, no woman, no act. |
| `refs2_long` | B face, C face | 250-word scene | The library, the fire, the rain, the rug, two nude people in the act, both faces in frame. Neither face is B or C. |
| `pov_refs2` | B face, C face | POV passage | Her breasts, belly and navel fill the lower half; his face above her; her face out of frame. The POV target. His face is a stranger. |
| `refs3_short` | the two faces, C's body | POV passage | The same framing with more of her body in view. His face is the same stranger. |
| `pov_refs2_povlora` | B face, C face, the POV LoRA | POV passage | The same framing; his eyes closed; a little softer. |

Two findings, and they decide the next tests:

- **The short caption and the references pull against each other.** Every short arm returned a reference portrait with a speckle of white dots, at two, three and four references (FM-17). The 250-word scene on the same references and seed drew the scene. So the long prompt is the base whenever references are in, and the short caption stays only as the measure of the words alone.
- **The edit route draws neither of the two faces.** The scene arms show a third woman and a third man, and every POV arm shows the same stranger above her body (FM-18). The references carry hair and build into the scene and stop short of the face.

What still holds: the POV framing she described is drawn, three times, from her own body. That is a first for the record.

# The one-LoRA arms on the long prompt, read 6 December

Seven arms, `refs2_long` as the base, one LoRA each, same seed, same two faces.

| Arm | The act | The room | The finish |
| --- | --- | --- | --- |
| `refs2_penetration` | His penis at her vulva, her legs raised and open. The strongest act in the set. | Holds, wood stove and rain. | Natural skin. |
| `refs2_diverse` | The act lands. One hand and the penis overlap oddly. | Holds. | Natural, a little glossier. |
| `refs2_pussy` | Falls back to his hand at his penis; her vulva is not engaged. | Holds. | Smooth, plastic; heavy blush on her cheeks. |
| `refs2_body` | The act lands. | Holds. | Hard, glossy bodies, ribs showing. |
| `refs2_better_nudes` | The act lands at her vulva. | Brick wall replaces the stone chimney. | Soft, rounder, a little digital. |
| `refs2_famegrid` | The act is almost gone; her arm crosses her chest. | Brick wall replaces the chimney. | Sharp skin. |
| `refs2_wanderer` | Weak; his penis small in his hand, she sits up. | Holds. | Dark and sharp, his body over-defined. |

None of the seven draws B or C's face, and five of the seven move the room. So the LoRAs buy anatomy and finish, and the people stay wrong.

# The one face patch, run 6 December

Her call: one patch on `refs2_long`, B's head, from his face photo.

- `20261206-8f1ffe` at the desk's own face fix, denoise 0.1: the crop came back as it went in. Mean change in the crop 2.78 levels, against 15 to 30 when a face step lands. The desk's face fix cannot replace a face at that denoise.
- `20261206-3e1a9c` at denoise 1.0, a variation named "Denoise 1.0 for a face that is another man": B's likeness lands (mean change 34.74 levels, max 221) and two faults come with it. His head turns to face the camera, away from her, and the crop's own hair and background show as a square seam around his head. FM-5, FM-6, FM-10.

So the patch mechanism carries likeness onto the MOSS base. The costs are the two the record already names: the reference's gaze, and the seam.

The next arm changed the crop and nothing else: margin 0.15 instead of 0.35, which is the Krea pair's margin, with the same words, seed and denoise. `20261206-589d5b`: the seam got worse. The patch reads as a rectangle with a lighter strip of background around his head, the edge cuts across his face, and he still faces the camera. The crop is not the cause, and the smaller crop puts the edge on the face itself. Recorded as R027, and the recipe's margin is back at 0.35.

What that settles: the FLUX 3 repaint returns the reference's frontal gaze and its background, at either crop. The Krea repaint is the patch route that holds a head angle (`untU13` 4 of 4, `untU12` 8 of 8), and the desk has no Krea face-fix recipe yet. Building that recipe is the next step for the patch.

**The Krea face fix, built and run.** `20261206-5da516`. The recipe is `Krea face fix, one face redrawn from the face pick (Krea 2 Turbo)`, made from the pair's own face step by `desk/tools/make-krea-face-fix.mjs`, with its per-step file from `desk/tools/make-krea-step.mjs`. `lib/chain.mjs` now takes a context crop's face index and count from the job, so one face out of a two-face picture is the one that is redrawn, with a test.

On `refs2_long` at face 0: B's likeness lands, his head stays down toward her, and the seam does not show at normal size. The crop changed 25.1 levels on average, and the whole picture changed 0.68, so only the patch moved. Recorded as R028. Her face in that base is still the MOSS stranger.

The same recipe on her face, `20261206-774f69`, says what decides whether a patch keeps its head angle: her likeness lands (26.25 levels) and her head turns to the camera, away from him, with her hair around the face reading as a patch. Her face photo is a straight-on portrait. B's photo is not. So the photo's own angle wins over the base's pose, and the repair keeps a head angle only where the photo already agrees with it. Recorded as R029.

That is C2's answer in one pair of draws: the repair buys likeness, and the expression and the gaze survive in proportion to how close the reference photo's angle is to the scene's.

The recipe and its step file live in `C:\image-bench\tools\workflows\api`, which is outside the desk repo, so they are in no commit.

# The desk fault under the patch

The face fix's saved denoise is 0.1, so a face fix as the desk ships today barely touches the crop (`20261206-8f1ffe`). Two things to decide when the route is built: the default denoise for a face fix, and whether the desk should say on the card that a face fix at this denoise changes almost nothing.

# The LoRA route, her call of 6 December

Her words: "Is it maybe that we just need to bite the bullet and train the character LoRA?" Yes, and the record already says why. The Krea pair holds B and C at any pose with their LoRAs, 4 of 4 and 8 of 8, and asks for no photo at the right angle. A photo at the scene's angle is a tax on every picture.

What it settles:

- **The patch stops being the identity route.** It stays as a repair on a base that misses. Its two costs are measured: it buys likeness and takes the photo's head angle (R028, R029).
- **The references stop being the identity route.** With B and C on LoRAs the draw needs no references, so the short caption no longer collapses into a portrait (FM-17).
- **The base stays MOSS.** `ai-toolkit` here has a `moss_image` arch next to `krea2`, so a MOSS LoRA trains on `moss_snofs_v1_sft_bf16`, the checkpoint that drew `a12284`. **Corrected 7 December:** the configs written after this call train Krea 2 Raw and the LoRAs run on Krea 2 Turbo, so the round-5 LoRAs are Krea. A MOSS character LoRA is a separate idea that needs its own training run (FM-23, `LORA-SUITE.md`).
- **The sets come first.** Her call: draw more angles, expressions, point of view, gaze, light, clothes and nudes before spending the training hours.

## What the sets hold today, counted

The round-two plans, 158 cells across A, B and C (`results/bakeoff/krea_lora_20261203/round-two-plan.json`):

| Axis | Kinds covered | Verdict |
| --- | --- | --- |
| Framing | 6 | good |
| View | 5 | good |
| Angle | 3 | thin |
| Pose | 6 | good |
| Place | 2 | thin |
| Clothes | 2 (nude, clothed) | thin |
| Light | 4 | thin |
| Gaze | 2 | thin |
| Expression | 0 | the hole |

The kept pictures per character: A 90, B 107, C 91, every one captioned.

## The batch, before the training

30 pictures each, drawn on the character's own Krea solo workflow so the likeness holds, one axis per cell:

- Ten expressions: calm, smiling, laughing, serious, angry, sad, surprised, aroused, tense, thoughtful.
- Six gazes: at the camera, at someone, down, up, away, eyes closed.
- Six lights: window daylight, lamp, fire, candle, moon, overcast.
- The fixed wardrobe from DECISIONS of 3 December, plus nudes at the plan's 75 percent.
- Point of view: four frames through C's own eyes, and two each for A and B.

90 draws at about two minutes each is roughly 3 hours of the card. Then the captions, which the pipeline already writes from the prompt.

Training after that: C took 2 hours 2 minutes for 2,000 steps on this card, so A, B and C is 6 to 9 hours, plus a smoke test per base.

## The poses the sets are missing, counted

Her ask of 6 December: the adult scenes use people lying back, kneeling, bent over and leaning over each other, so the sets have to hold those poses. The round-two plans hold six poses, and four of them are standing, sitting, walking and leaning against a wall.

| Pose | In the sets today | In the scenes she shoots |
| --- | --- | --- |
| Lying on her back, legs open | 4 x lying down, none framed for the act | yes |
| Kneeling upright | none | yes |
| Kneeling and leaning forward | none | yes |
| On all fours, bent over | none | yes |
| Leaning over another person | none | yes |
| Straddling | none | yes |
| Sitting and leaning back on the hands | 16 x sitting, none leaning back | yes |
| On the side | none | yes |
| Standing against a wall | 11 | yes |
| Kneeling between her legs, his view | none | yes, for B |

So the pose axis is the larger hole after expression. The batch adds a pose pass before the expression pass: each person in the nine solo poses at one light and one gaze, then the expressions on the pose that reads the body best. A two-person pose trains the pair, so one person per picture is right for a character LoRA.

## The pose pilot, run 6 December

Twelve pictures, four poses each for A, B and C, on each character's own Krea solo workflow. Every cell said "calm", which was a mistake: the pilot tested pose and held the face still.

What it showed:

- **The poses read.** Lying on the back with a knee open, kneeling upright, on all fours, and leaning over a chair all came out as asked, for all three people.
- **A's pictures are clean and sharp.** C's are dappled, with a sandpaper skin texture across the whole body, at three of her four poses. So it is her route and not the pose (her lying back, kneeling and on all fours).
- **Twelve steps instead of eight made C's body no cleaner** (`20261206-0a7166`), so the step count is not the cause.
- **Her face is flat.** It has the same calm, closed mouth in every cell, and her expression words do not move it.

The likely cause of both symptoms is the route itself: C's solo workflow draws from her face photo through the identity patch at denoise 1, which is the same mechanism that carried the reference's skin into the picture (`FM-5`) and flattened the expression (`FM-10`) on `a12e38`. Her photo's skin texture and her photo's neutral face are being drawn across the body.

That matters for the training batch: a picture made this way teaches the LoRA the photo's texture and a flat face. Two routes to test, one change each: the expression words on the same pose, and her solo picture drawn from the LoRA with no face photo.

## Her rule for every picture: a whole body

Her ruling of 6 December, on the kneeling pose pilot, where her hands were behind her back: every picture shows the arms, hands, legs and feet, at every pose. A hidden hand or a foot outside the frame teaches the model a body without them.

That is P-9, and it changes the pose cells:

- Each cell names where both hands are and what they do: on the thighs, flat on the floor, on the chair back, holding a cushion.
- The frame is full length, head to feet in frame, for every pose that fits on the picture. Kneeling, on all fours and leaning over a chair all fit.
- A pose that hides a hand, or cuts a foot off, is redrawn before it goes in a set.

The pilot fails this rule at three of its four poses: the kneeling one hides both hands behind her back, the lying-back one cuts her feet off, and the on-all-fours one cuts a hand and both feet off. The poses themselves read, so the words stay and the limb lines are added.

## The expression pass, run 6 December

Four expressions on C's kneeling pose, one change each from the pilot's frame: `20261206-e1a5b0` (furrowed brow), `20261206-d6077f` (eyes closed), `20261206-580a6c` (head tipped back, mouth open) and `20261206-92de35` (brows up, lips pressed). All four landed and read as the words say. So the flat face in the pilot was the word "calm", which I put in every cell. It is not the route.

Her read of the four: they are subtle, barely distinguishable from calm, so they are weak training cells. A strong expression names several cues at once and at full strength: the mouth open with the teeth showing, the brows drawn hard together, the head thrown back, the neck taut. `20261206-24d96a` (rage), `20261206-7a7368` (ecstasy) and `20261206-e5c1c8` (grief) test that on the same pose, with her hands on her thighs and her feet in frame so the cell also meets P-9.

They work. Rage came back with her mouth open and her teeth showing and her brows hard together; ecstasy with her head thrown back, her eyes shut and her mouth wide open; grief with her brows drawn up, her mouth sad and tears on her cheeks. All three with her hands flat on her thighs. So the expression strength lives in the words, and every cell in the batch names three or four cues. The feet are in on the ecstasy and grief cells and cut off on the rage one, so a full-body cell needs either a wider frame or a longer lens distance, and the batch checks the feet in each picture before it keeps it.

## The dapple, traced to the nude adapters

The skin stayed dappled through three levers, one change each on the same pose and seed:

| Arm | Change | Skin |
| --- | --- | --- |
| `20261206-49b8fd` | the pilot | dappled |
| `20261206-0a7166` | twelve steps instead of eight | dappled |
| `20261206-70871e` | her face photo's pull at 1.0 | dappled |
| `20261206-9e8b9c` | the detail slider at 1.0 | dappled |
| `20261206-221a23` | the same cell clothed, which takes the nude adapters out | clean |

So the cause is her nude rule's adapters at full-body scale: SNOFS Krea at 1.0 on the whole picture and the unlock adapter after the character LoRA. At two-person scale the same pair comes out clean (`021595`). Recorded as FM-19.

That is her call: SNOFS lower on a solo nude, or off it. The training batch needs an answer first, because a dappled picture teaches the LoRA dappled skin.

She took the test: `20261206-755f5a` at SNOFS Krea 0.5 on the same pose and seed is clean and keeps the detail. So the desk now pulls SNOFS back to 0.5 on a one-person Krea nude (`SOLO_SNOFS_STRENGTH` in `lib/nude-rule.mjs`, applied in `lib/recipes.mjs`) and keeps her rule's 1.0 on the pair and the two-person routes, where 1.0 comes out clean. The preflight accepts either strength on a solo path, so an older solo picture still passes. `018081a`, suite 229 tests with 0 failures. `20261206-097ad9` redraws the same cell through the desk's own route to confirm.

## The batch as it runs, 6 December

Her go: 36 cells each, all three characters now. `desk/tools/train-batch.mjs` holds the cells and posts them to the running desk on each character's own Krea solo workflow, and writes every cell's job to `results/bakeoff/train_batch_20261206.json`.

Thirty-six cells each, 27 nude and 9 clothed, which is her 75 percent:

| Axis | Cells | What each one is |
| --- | --- | --- |
| Pose | 9 | Lying back, kneeling, on all fours, leaning over a chair, straddling, sitting back on the hands, on the side, standing at a wall, crouching. Every one names both hands and keeps the feet in frame. |
| Expression | 10 | Calm, smiling, laughing, serious, rage, grief, surprise, aroused, tense, thoughtful. Three or four cues each, at full strength. |
| Light | 3 | Window daylight, lamp, fire, on the sitting-back pose. |
| Point of view and body | 5 | Two frames through the character's own eyes with the body in the foreground, and front, three-quarter and profile body views. |
| Wardrobe | 9 | Her three fixed outfits each in a waist-up, a head-to-feet and a seated frame. |

A frame that stops above the feet drops the feet clause, so a waist-up cell never asks for feet it cannot show. A point of view cell names its own view and its own body parts.

The cell ids carry the desk's own date, which crossed to 20261207 after midnight UTC while the batch was posting, so the later cells of A and all of B and C carry `20261207-`. The plan file keys every cell to its job, so the date in the id is the only thing that moved.

What follows the draws, in order: read the cells, one cleanup pass over the ones kept, then the caption and the copy into the character's set folder, then the training run.

## The batch, read and promoted, 6 December

Of the 132 cells posted (108 in the first pass, 24 in the second), 159 pictures finished across the two passes and the redraws. Sixteen failed: fifteen with "The graphics card manager did not answer" and one, `C-pose-all-fours`, with a pose-stack warning on a picture that drew.

What the sample read found:

- **P-9 holds on the upright poses.** `C-pose-kneeling` has both hands on her thighs and both feet behind her; `B-pose-leaning-chair` has both hands on the chair and both feet on the floor; `A-face-laughing` has both hands at his sides and both feet in frame.
- **The horizontal poses crop the limbs.** `C-pose-all-fours` loses one hand and both feet at 1344 by 1024, so the nine horizontal cells (all fours, side-lying, prone) are redrawn at 1536 by 1024, seen from further away.
- **The expressions read.** The laugh, the rage and the grief all arrive at strength, and the face stays the character's.
- **The point of view cell holds.** `C-pov-1` puts her breasts, belly and thighs in the lower half with her hands at her sides, and the top of her face out of frame.

`bench/promote_cells.py` then cleans each finished cell with SeedVR2, writes the caption in the set's own shape, and copies the pair into `results/bakeoff/krea_train_20261203/<letter>/round3/`. A cell the desk warned on is left out and listed.

**The fault that stopped the queue.** The graphics card manager came back from a restart with its recovery flag set and would not clear it, so every job after that waited for a card that was idle. Twenty-one cells timed out behind it and the desk marked them failed. Two causes, both fixed in `apps/ai-stack` at `6a273af`:

- The tick caught only `OSError` and `ValueError`, so a service that stopped answering during an unload killed the tick thread and left the flag set forever. The tick now catches any error, logs it and carries on, with a test that proves the loop survives one.
- The idle threshold was `--idle-mb 1500` plus its 600 MB margin, which is 2100 MB, and the desktop baseline with a browser and the terminal open sits at 2.4 to 2.7 GB. It is 3000 now.

A restart alone did not fix it, and the reason is worth keeping: `Stop-ScheduledTask` kills the PowerShell wrapper, and the Python manager it started kept the port, so every restart left the old process with the old threshold listening. The fix is to kill the `gpu_manager_server` processes before starting the task.

The 24 cells that never drew are re-queued (`train-batch-2.mjs` and `train-batch-3.mjs` again), and the promote pass picks them up when they finish.

## The pronouns fault, and the guard against it

Two of my own faults hit A and B on 6 and 7 December, and both are recorded as `FM-20`.

The first put A and B into C's blue velvet dress, because the hair-up cell named her garment for every character. The second is subtler: the light phrase said "warm lamplight from a lamp beside her" and the swap never reached it, so all 40 male cells of the rebuilt batch carried "beside her" in the prompt and in the caption. A's round-5 run cached seven of his 130 captions with it, which is where the fault stands today.

The guard is code, not a note. `desk/tools/check-cells.mjs` refuses any male cell whose words carry `her`, `she`, `hers`, `breasts`, `gown`, `bodice`, `laced` or `velvet` before a picture is drawn, and `bench/promote_cells.py` refuses to write such a male caption, listing the cell under `sex-words`. Both run clean on the rebuilt set now: 120 cells, no findings, and no male caption carries a female word.

If A's test picture shows the damage, the fix is a continuation, not a retrain: copy his config, raise `steps` from 2000 to 2250, keep the same run name so the trainer resumes from the saved optimizer state, about fifteen minutes.

## What the batch did not vary, her read of 6 December

She saw one room, one light and one angle repeated, and no point of view. The count agrees: across all 141 cells there was **one place**, **two gazes** ("at the camera" and "away"), and most of the cells used one light. The expressions were ten each for A, B and C, so that axis was there; the room, the gaze and the point of view were not.

The fourth pass answers it, `desk/tools/train-batch-4.mjs`, nine cells per character: six that change the place, the light and the gaze together, and three more through the character's own eyes:

| Cell | Place | Light | Gaze |
| --- | --- | --- | --- |
| chamber-fire-down | a stone-walled bedchamber | firelight | down at her hands |
| library-lamp-person | a library with shelves and a leather chair | lamplight | at someone off frame |
| bath-window-up | a tiled bath with a tall window | window daylight | up |
| garden-daylight-away | a walled garden with a stone bench | open daylight | away to one side |
| study-candle-closed | a small study with a desk | candlelight | eyes closed |
| forest-moon-still | a dark forest clearing | moonlight | away |
| pov-back, pov-stand, pov-kneel | three of the places | their light | through their own eyes |

It waits for the card: the round-3 training holds it for about nine hours, and a draw during training would run the card out of memory. The check set for ten hours from 6 December runs it, and the no-reference test, once the training is done.


Each character got 47 cells: 36 in the first pass, 8 in the second and 3 wide redraws of the horizontal poses. The promote kept 138 of the 141 promised cells, with A at 47, B at 46 and C at 45. Three were held back by the pose-stack check, which counts "back arched" and "hips raised" as two demands on one spine: `C-pose-all-fours`, `B-pose-all-fours-wide` and `C-pose-all-fours-wide`. The wording is now "hips raised and spine long", one demand, and those cells are redrawn.

Each kept cell is a cleaned picture of 1080 by 1416 in `results/bakeoff/krea_train_20261203/<letter>/round3/`, beside a caption in the set's own shape.

## The training, ready to run

`make_configs_v3.py` writes `config-v3.yaml` per character, with `round3` added to the datasets: C has five (face, body, fresh, round2, round3) and A and B four. The run name is `krea2raw_<letter>_20261207_v3`, 2000 steps at the set's 512 and 1024 sizes.

`results/bakeoff/krea_train_20261203/run-v3.ps1` trains C, then A, then B, each about two hours at six seconds a step, and writes start and exit lines to `queue.log` and each run to `train-<letter>-v3.log`.

The first test after training: the same scene with no references at all, on each character's new LoRA, judged on the six axes.

**It is running.** C started at 21:07 on 6 December, step 3 of 2000 at about 5.3 seconds a step, so roughly three hours a character and around nine for the three. The queue log names each start and exit, and each run writes `train-<letter>-v3.log`.

One fault on the way: the first attempt died silently. PowerShell's `$ErrorActionPreference = 'Stop'` turns a native command's stderr into a fatal error, and the trainer prints a torchao warning on stderr before it does anything. The runner hands the run to `cmd.exe` now, so warnings cannot end it.



A second pass of 8 cells per character answers her list of 6 December, which asked for the poses the first pass left out and for the light and hair to vary: lying on the stomach, lying on the back with both knees up, sitting on the floor with the legs crossed, sitting on a chair with one leg crossed over the other, plain standing, standing with the feet apart, hair tied up, and hair loose at a window. `desk/tools/train-batch-2.mjs`, 24 cells, jobs in `results/bakeoff/train_batch2_20261206.json`. The lights alternate window daylight, lamp, fire, overcast and the last of the evening, so the pose cells are not nine copies of one room.

The full cross of every pose with every light, hairstyle and expression is 9 by 5 by 2 by 10 cells per character, which is days of the card and more than a LoRA needs. The sets cover each axis and vary the pairings between them, and her sorting decides which pairings are worth more of.


## The cleanup pass, and her likeness call

Her read of the cells, 6 December: the body, the face, the hair and the likeness are good, and the strong expressions are good. What is left is the modelling, so a pass over the finished picture.

The pass exists and was tested on her crops on 27 November: SeedVR2, in `bench/upscale_test.py`. `bench/cleanup_pass.py` now points it at any finished desk picture, at the short edge 1080 and the long edge 1920, seed 42. On `20261206-097ad9` it took 15.3 seconds and gave a clean skin with a sharp face and hair, and the face stayed hers. So the batch draws the cells and one cleanup pass follows over the pictures that are kept.

The one thing the cleanup does not fix is the cell itself: that picture still has her hands behind her back, because the cell had no limb line. P-9 is on the cells, not on the pass.

# What kind of work each item is

## Build now

The prior is enough, and the only test is the regression test that comes with the build.

- **A1** merge B84 and make it live.
- **A2** one source of facts.
- **A3** the doing words name the act, the contact and the geometry.
- **A4** the contact guard.
- **A5** nothing dropped in translation.
- **A6** the preview matches the send.
- **B1** the wording rule that keeps a free hand off the shaft.
- **C1** the repair earns its place, and her pick is kept.
- **C3** the fallback boxes.
- **C4** no reference takeover.
- **C5** no visible patch edge.
- **C6** the chat shows her pick.
- **D1** the persona link, merged and shipped.
- **D2** the POV body.
- **D3** the POV body for new characters and personas.
- **E1** the portal groups the set.
- **E2** the portal labels an arm.
- **E4** the receipt names the file.

## Measure first

These three have a result nobody can predict from the notes we have.

- **B2** does the MOSS edit hold a face, and does it flatten the expression the way Krea's does.
- **B3** does MOSS hold a body and a POV from her photos.
- **C2** can the repair keep the expression, through the reference strength, the denoise or the patch words.

The vision check inside **B1** is a capability question of its own, not a one-off test, and it belongs with IG7.

## Hers to call

No test settles these.

- **B5** may a nude picture ask for a close frame, or does the knees-up rule hold for every nude picture and give way only for a POV.
- **D4** is the expression reference bank worth building, with its cost in generated or shot references per character.
- **B4** which adult model to keep, once B2 and B3 report.

# Prior evidence in the rating archive, read 6 December

| Set | What it tested | What she chose |
| --- | --- | --- |
| `untU13` | Adult scenes, each person's own identity | Krea 2 Turbo, identity LoRA from both face photos, 4 of 4 |
| `untU12` | Krea 2, two people touching | The same, 8 of 8 |
| `untU10` | Pose control, two people touching | Z-Image Turbo with a pose skeleton and C's LoRA, 6 of 8 |
| `untU3` | Qwen-Image-Edit, two people touching | FLUX 3 full with boxes and photos, 4 of 8 |
| `untU21` | Expressions and camera angles | 24 ranked, per expression and per angle |
| `untU22` | Build words, anatomy strength, smiles from photos | 66 compared |
| `untU1` | SNOFS and MOSS-Image, adult scenes | SNOFS from words only, 3 of 4 |
| `untU24` | Your eyes or third person, Persona A with Character A | Third person, 8 of 12 pairs |
| `ffFace` | Face fix, two methods | No fix at all, 4 of 7 |
| `untU17` | One person, LoRA or photos | Photos with SNOFS, 10 of 18 |
| `untU11` | Krea 2, one person from a face photo | Krea 2 two-stage identity from the photo, 10 of 18 |
| `snofstwo` | MOSS fine-tune, two people | Z-Image Base or Turbo won 13 of 16 |

Her notes from the same archive name the faults we rediscovered:

- The face paste: "copied and pasted with the wrong sizing and tone and lighting" and "looks copy and pasted on, made the neck too long, and the coloring is inconsistent between the face and the body".
- The duplicated anatomy: "noise and distortion and duplicative faces and hands".
- The likeness gap: "Excellent prompt adherence and photorealism, but these do not look much like our characters. Are you using our LoRAs?"
- The body fights: "far too fat" against "far too skinny" on the same character, which is the body-consistency problem in D4.

What this settles:

- **The Krea identity route is confirmed, not assumed.** Two sets, 12 comparisons, every one for Krea 2 Turbo with the identity LoRA from both face photos. D5's Krea side is done.
- **The pose skeleton is a proven mechanism we are not using.** She preferred it 6 of 8 for two people touching. It sets the contact geometry directly, which is what A3 is trying to do with words.
- **The repair was already judged against no repair.** In `ffFace` she chose no fix 4 of 7. C1 is not a hunch.
- **The MOSS photo route lost on four setup faults, so it does not settle faces.** In `untU1` the four photos drew a third person in the A and C row, the prompts ran 82 to 98 words against a template asking for 220 or more, no run used the model's prompt enhancer, and no anatomy LoRA was loaded. She chose SNOFS from words only 3 of 4, and that result says nothing about whether MOSS can hold a face.
- **The POV test used the rule she has now changed.** `untU24` first-person pictures showed only her hands, arms or knees, which is the version she rejected on 6 December. That result does not answer D2.

# Decisions from her

- **6 December, the frame.** A close frame is allowed only for a point of view picture. Every other nude picture stays at knees up or wider. B5.
- **6 December, the reference bank.** Held until the repair test reports. D4.
- **6 December, the POV target.** Her own body stays in the frame, her face out of it. D2.
- **6 December, Character C is Persona A.** One character, one LoRA, and a point of view shot is hers. D1.

## The MOSS LoRA toolkit, her list of 6 December

All seven are MOSS Image LoRAs. Two are downloaded, four need a Civitai key, one is already here.

| File | Size | What it is for | Status |
| --- | --- | --- | --- |
| `moss_first_person_pov_v1` | 56 MB | First Person POV, tested on SFT | Downloaded |
| `moss_mystic_xxx_v1` | 145 MB | Mystic XXX, strength 1, its own simple workflow | Downloaded |
| `moss_penetration_control_v4` | 73 MB | The act and the geometry | Downloaded |
| `moss_diverse_penis_v1` | 297 MB | Male anatomy, triggers `p3n15`, `large`, `small`, `flaccid`, `erect`, `stiff`, `circumcised`, `uncut`, `retracted` | Downloaded |
| `moss_better_pussy_v1` | 73 MB | Female anatomy | Downloaded |
| Penis (MOSS-Image) | 277 MB | A second male anatomy route, base and SFT | Needs a file id; the page gave no direct link |
| TheC0ck Krea2 and MOSS | here | Male anatomy, the MOSS build rated right genitals with a bad face in `untU18p` | Here |

The queued test changes one LoRA at a time on the same scene, seed and prompt, so a difference can be placed. It runs from `bench/moss_matrix.py` and writes to `results/bakeoff/moss_forward_20261206`. Seven draws: the SNOFS checkpoint alone, one per LoRA, one with the three act and anatomy LoRAs together, and one POV draw in a portrait frame.

# A. The interface between the shot call and the desk

**A1. Merge B84 and make it live.** The desk's `config.json` points `ig8Builder` at the main worktree, so the live desk builds prompts with the old schema. Merge `ux/B84` and point the config at the merged build. Done means a new picture's receipt carries `pose` and `touches`. Status: **In B84**. The merge and the config change belong to the lead, since only the lead ships `roleplay-instructions-v10`.

**A2. One source of facts.** The desk composes the prompt from the scene fields. The extension stops writing a competing prose prompt, or keeps it only as the preview she sees with Show the prompt on. Done means a test shows the final prompt is built from the fields alone. Status: **Open**.

**A3. The doing words name the act, the contact and the geometry.** Rewrite the shot call's adult instruction and the schema descriptions, with the good and bad examples from this record: "cock notched against her entrance" and "legs pinned wide" against "pushing in an inch" and "one hand over the mouth". Done means the instruction names the three parts and gives both kinds of example. Status: **Open**.

**A4. The contact guard.** An adult scene whose doing names no contact goes back to the shot call with the reason, before it reaches the card. Code, no model call. Done means a request with "pushing in an inch" is refused and one with "cock notched against her entrance" passes. Status: **Open**.

**A5. Nothing is dropped in translation.** A test that every scene field reaches the final prompt or is left out with a named reason. Done means a field added to the schema fails the test until the desk handles it. Status: **Open**.

**A6. The preview matches the send.** With Show the prompt on, the text she edits is the text the desk draws, or the desk says what it will change. Done means the edited preview and `promptAsSent` agree on every picture in a test. Status: **Open**.

**A7. The prompting rules in the shot call.** The rules P-1, P-2 and P-5 from `PROMPTING-NOTES.md` go into the shot call's system prompt and its `pose`, `doing` and `touches` descriptions. Done means the instruction carries each rule and a test fails if it is removed. Status: **Open**, extension side, lands with IG12.

**A8. A MOSS profile in the desk.** The rules P-3, P-4 and P-5 go into `practice.models.moss_image` and a MOSS recipe, so the builder sends 220 words or more, drops `nsfw` from the negative, and keeps colour words few. Done means a MOSS picture's receipt carries those settings. Status: **Open**, desk side.

**A9. The stacked-pose check.** P-1 gets a preflight check: a pose that stacks joint demands on one person is named before the card. The desk warns on the receipt (`lib/visual-check.mjs`, `poseWarnings`, with tests); the shot call side lands with IG12. Done means the `021595` wording passes, the leg-tangle wording is named, and the shot call rewrites it. Status: **Desk warn done, refusal and shot-call side open**.

**A10. The visual gate.** P-8: every phrase changes the picture. No clock times, no sensations, no smells. Done means the desk names each finding on the receipt and the shot call's field descriptions carry the rule. The desk side is built in `lib/visual-check.mjs`, with `tests/visual-check.test.mjs`, and warns on the receipt; the shot call side lands with IG12. Status: **Desk done, extension open**.

# B. The draw

**B1. A duplicated part is caught.** `0ed94f` drew two penises, one in his hand and one at her entrance. Add the check or the wording rule that makes a free hand hold something other than the shaft in a contact shot. Done means the rule is written and the case is named in the record. Status: **Open**.

**B2. MOSS face test, run clean.** The `untU1` test is not evidence about faces, and her read of 6 December names why. The runs used 82 to 98 words against the model's own template asking for 220 to 320 or more, no prompt enhancer (no run in the bench used one), and an empty negative where the guide recommends quality and anatomy tags. The four-photo setup also drew a third person in the A and C row. The clean test starts from the SNOFS checkpoint `moss_snofs_v1_sft_bf16`, which is what drew `a12284`, with one reference per person from a face crop, a prompt of at least 220 words or the enhancer, the recommended negative without `nsfw` (her pictures are nude by design), and a MOSS anatomy LoRA, Better Circumcised at 1.0 or TheC0ck at 0.75. Colour words kept few, since she finds MOSS exaggerates them. Done means one picture and her read on the face alone. Status: **Open**.

**B2a. SNOFS on MOSS has no adapter.** In our files SNOFS ships on MOSS as the full checkpoint `moss_snofs_v1_sft_bf16`, and on Krea as the LoRA `snofs_krea_v1_6` with the PhotoDetail slider. There is no MOSS SNOFS adapter to load, and none is needed, because the checkpoint is the adapter. The anatomy LoRA goes on top of the checkpoint.

**B2b. The anatomy LoRA on MOSS.** The dedicated Diverse Penis file is a Krea 2 LoRA and cannot load on MOSS. Her rating of the MOSS anatomy LoRAs in `untU18p` gave TheC0ck right genitals with a bad face and airbrushed skin. Start the clean test on Better Circumcised at 1.0. Status: **Open**.

**B3. MOSS body and POV test.** One MOSS draw from C's eyes, portrait, with her face and full-body photos. Done means one picture and her read on likeness, body and framing. Status: **Open**.

**B4. Choose the adult model on evidence.** Krea pair against MOSS on the same scene, each with the best words. Done means her verdict on which holds act, likeness and expression together. Status: **Decision**.

**B5. The frame is a choice.** Her answer of 6 December: a close frame is allowed only for a point of view picture. Every other nude picture stays at knees up or wider. Done means a POV request can ask for close and get close, and a non-POV nude request still widens. Status: **Decided**, build open.

**B7. The local patch, on a good base.** The MOSS edit arm redraws the whole picture from the references, so it is a regeneration and not an edit, and the pose drifts. The route that adds likeness without touching the pose is the one the Krea pair already uses: draw the scene from words, crop the head, redraw the crop from that person's photo, and paste only the crop back with a feathered edge. Done means one base picture plus one face patch, where the pose and the act are unchanged and the face improves. Status: **Open**. The queued regeneration arms stay as a ceiling test: if MOSS cannot hold a face even when it redraws everything, the patch cannot either.

**B8. References for everyone, then discriminate.** Every character in the scene gets a reference, and the test compares the base alone against the base plus one patch. A test with a reference for one person cannot say whether references are enough, and it cannot say whether a LoRA or an expression bank is needed. Status: **Open**.

**B9. The body is not a patch.** The face patch works because a face is a small, separable thing. A body is global: shape, hips, bust and the contact move together, so a crop large enough to hold the body also holds the act. The routes are a body LoRA, which carries the body on every picture, or her body words in the base, which are losing today ("too fat" and "too skinny" on the same character in her old notes). Her `untU18p` rating of the MOSS body LoRA gave "Body is right" with "Bad face or eyes" and "Airbrushed skin". That is the reason to pair them: the LoRA for the body, the patch for the face. Done means a base picture with the body LoRA and one face patch, where the body and the face both hold and the pose is unchanged. Status: **Open**.

# C. The repair

**C1. The repair earns its place.** Keep all three files, let her mark the one she prefers, and run the repair only when the base misses. Done means a preferred file is stored per picture and the chat shows it. Status: **Open**.

**C2. The repair keeps the expression.** Tune the reference strength, the denoise or the patch words against `021595`, whose base she picked over its final. Done means one repaired picture whose face is as alive as its base, and her read. Status: **Open**.

**C3. The fallback boxes.** `lib/krea-people.mjs:233` assumes a portrait. Read the top strip when the detector returns none, or refuse the face step and keep the base. Done means a full length shot with heads on the top edge either repairs correctly or is left alone with a note. Status: **Open**.

**C4. No reference takeover.** Refuse a patch that carries the reference's clothes, its pose or a face the crop did not hold. Done means the `a12e38` case is refused instead of pasted. Status: **Open**.

**C5. No visible patch edge.** Done means no square seam at normal size. Status: **Open**.

**C6. The chat shows her pick.** `/api/desk/picture/<job>` serves `files[0]`, which is the final. Serve the file she marked. Done means the chat and the library show the same file. Status: **Desk done** in `feat(desk): let her choose the file the chat shows`, with `tests/pick.test.mjs`; the extension still stores the URL at draw time, so a picture drawn before the pick keeps the old file until it is fetched again.

# D. Identity and point of view

**D1. The persona link.** The cast matches the persona by name, the persona sheet, the linked letter and the LoRA. Built at `f319a033`. Done means merged and shipped, with tests for a side-sheet persona, a new persona and a character that becomes a persona. Status: **In B84**, tests at 89 pass.

**D2. The POV body.** First person keeps her body in the frame and uses her LoRA or photos for that body, with her face out of frame. Done means a first person picture whose foreground is her chest, belly and thighs, with B above her, and her likeness in the body. Status: **Open**. The rule is stated in this record; the build is open.

**D3. Standardize the POV body.** The same mechanism for a new character, a new persona, and a character that becomes a persona. Done means one path, tested for all three cases. Status: **Open**.

**D4. The reference bank.** One face and one full body per character today. Her answer of 6 December: wait for the repair test. If C2 shows the neutral reference is what flattens the face, build the bank. If the denoise and the patch words fix it, skip the cost. Status: **Decided**, held until C2 reports.

**D5. MOSS identity.** Either the edit route with references, or a MOSS LoRA per character. Done means C's likeness holds on the adult model she picks. Status: **Open**, depends on B2 and B3.

# E. Surfaces

**E1. The portal groups the set.** The main, its three chain files and its nine or ten arms in one view. Done means one picture's page shows its whole set. Status: **Open**.

**E2. The portal labels an arm.** Baseline arms say what they are, so a "no likeness" arm is read as a measurement and not as a candidate. Status: **Open**.

The label is for reading the portal. It is not the answer to the arm's faults. `a12284` won on look and framing, so the SNOFS process is a candidate adult workflow and its missing identity is work to do, in D5.

**E3. The record stays current.** Every set she discusses is added with the chain, the modes, the trade and her verdict. Status: **Done** for five sets, **Open** for the rest of the 40.

**E4. The receipt names the file.** Each file's role (base, step, final) and the graph's samplers. Samplers done in `5af3080`. File role part of E1.

# F. Enforcement

**F1. A test per guard.** A4, A5, A9, C3, C4, D1, D3 and C6 each need a failing case and a passing case. Done means the suite fails when the guard is removed.

**F5. The prompting rules stay enforced.** Each of P-1 to P-5 names a place and a test in `PROMPTING-NOTES.md`. A rule with no place is either built or removed; it does not stay a note. Done means the table has no Open row. Status: **Open**.

**F2. A decision row per behavior.** Each settled rule goes into `docs/ux-overhaul/DECISIONS.md` with her words, so a later ticket has to meet the record before it changes it. Status: **Open**.

**F3. The worker board carries the open items.** B84's entry, plus the new tickets. Status: **Open**.

**F4. The desk README and the review folder stay true.** The record, the failure modes, the positive findings and this plan. Status: **Done**, keep current.

# G. Verification

**G1.** One adult set on the chosen model, same scene and seed, with her read. Depends on A, B, C.

**G2.** One POV body shot from C's eyes with her references. Depends on D2.

**G3.** One repair that keeps the expression. Depends on C2.

**G4.** A portal pass: set grouped, arm labeled, best file shown. Depends on E and C6.

# The order

1. Merge B84 and make it live (A1). Everything else reads the new fields.
2. The doing words and the contact guard (A3, A4). This is the largest lever we have found.
3. The best file and the chat (C1, C6). Her best picture is currently hidden.
4. The MOSS tests (B2, B3), the model decision (B4), and then the identity route for whichever model wins (D5). The arm's look makes this the leading candidate, so the identity route is part of the main line and not a fallback.
5. The repair tuning (C2) and the fallback (C3).
6. The POV body (D2, D3).
7. The reference bank (D4), only if C2 says the neutral reference is what flattens the repair.
8. The portal work (E1, E2) and the tests (F1).

# What is not required

- Adding LoRAs to the `a12284` arm. The arm stays a fixed baseline. Building a MOSS identity route for the process it represents is required, and that is D5.
- Treating the knee-up rule or the landscape size as the cause of a weak act.
- Chasing the act loss in the face repair.
- A controlled test for the doing words. `772169` and `df135b` already hold the words still across two seeds and give the same result.

