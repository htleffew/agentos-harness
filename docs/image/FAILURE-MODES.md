# Failure modes in the picture pipeline

<!-- Canonical copy in the extension repo. The live pictures, the rating rows and the run logs stay in C:\image-bench; see docs/image/ASSETS.md. -->

Every row in `records.jsonl` carries a `failure_modes` list. Each id below names one way a picture can go wrong: what she sees, where the pipeline causes it, and how to spot it in a record. A picture can carry several.

The ids are stable. Add new ones at the end and never renumber. A mode that causes another is written with `->` so the chain is visible.

## By stage

| Stage | Modes |
| --- | --- |
| The base draw | FM-1, FM-2, FM-9, FM-15, FM-16 |
| The skin | FM-19 |
| The words | FM-20, FM-26, FM-28 |
| The reference draw | FM-17, FM-18 |
| The head finder | FM-3 |
| The face repair | FM-4, FM-5, FM-6, FM-10, FM-14 |
| The frame and the size | FM-11, FM-12 |
| How the set is read | FM-7, FM-8, FM-13 |
| The test itself | FM-21, FM-22, FM-23, FM-24 |
| The card | FM-25 |
| The batch | FM-27 |

## FM-1 The base draw drops the act

**What she sees.** The scene words ask for one act. The picture shows a milder contact.

**Cause.** The draw model renders the pose it can. Nothing reads the result back against the words before the picture reaches her.

A second cause gives the same result: the shot call writes a smaller act than the scene holds. Its own words go into the prompt, and the draw follows them.

**How to spot it.** Compare `prompt_full` with the picture. Read the doing words for the same scene and ask whether they name the act at full strength.

**Evidence.** `20261206-a12e38` scene. The words are "pushing the head of his cock into her" and "being penetrated by the head of his cock". The picture shows his penis resting against her outer thigh. There is contact and no penetration. The MOSS arm `20261206-f9d5c4` took the same request on the same seed (232304924) and drew his penis against her vulva, with her legs open and her face working. The drop belongs to the workflow, not the seed.

A second evidence row: `20261206-772169` says "pinning the woman to the bed and pushing in an inch". The picture shows the head at the vulva, which is what the words ask. The arm `20261206-a12284` on the same seed used the caption "as he fucks the woman's innie pussy" and drew penetration.

**What would prevent it.** A read of the finished base draw against the act in the prompt, before the face steps spend their turns.

## FM-2 The base draw ignores the framing

**What she sees.** A tighter picture than she asked for.

**Cause.** The framing words are one input among many, and no check reads the finished picture's framing.

**How to spot it.** Compare the framing words with the picture. A full length request that comes back at the waist is this mode.

**Evidence.** `20261206-a12e38` scene asks for "full length, head to feet in frame". The picture runs from the top of the heads to the upper thighs. Both heads sit on the top edge, and the frame cuts the man above the eyes.

**Why it matters.** FM-2 causes FM-3. The face repair needs both faces inside the frame, and this framing put them on the edge.

## FM-3 The head finder falls back to portrait boxes

**What she sees.** Nothing yet. The picture looks like an unretouched base draw.

**Cause.** Insightface returns fewer heads than people, so `chooseHeads` uses the fallback. The fallback splits the width in half and places every head between 4% and 52% of the height. That fits a head and shoulders portrait. In a full length shot the heads touch the top edge and the boxes land below them.

**How to spot it.** `steps[heads].note` says the fallback ran, and `crop.box` sits low in the frame.

**Evidence.** Twelve of fourteen Krea pair jobs found both heads. `20261206-9ec44c` found none. `20261206-a12e38` found one of two.

**What would prevent it.** Read the head positions from the top strip when the detector returns none, or refuse the face step and keep the base picture.

## FM-4 A repair step that misses its target

**What she sees.** The face step ran and the face is unchanged.

**Cause.** FM-3 supplies a box over the chest or the background. The repaint redraws that area. The face keeps the base draw's likeness.

**How to spot it.** The change inside the patch is small, and the patch holds no face.

**Evidence.** `20261206-a12e38` face1 moved 5.5 levels on average, against 15 to 30 for a face step that lands. The patch covers B's chest and shoulder. His face sits above it and to the right.

## FM-5 The repaint returns the reference

**What she sees.** A studio portrait of her character inside the frame, carrying the reference's clothes, pose, gaze and light. The bodies stay as they were and the moment stops reading as an intimate act, because her character is now posing for a headshot.

**Cause.** The identity edit runs at denoise 1 with the reference as the second image. When the crop holds no usable face, the edit has little to anchor to and reproduces the reference.

**How to spot it.** The change inside the patch is far larger than every other step, and the patch carries clothes the prompt says are gone.

**Evidence.** `20261206-a12e38` face2 moved 89.3 levels on average. The next largest face step in the corpus is 55.8. The patch shows C in a grey tank top, facing the camera. The step's own words say "Keep the head angle, gaze, expression and light from the first photograph" and "the clothes from the second photograph are gone".

## FM-6 The patch edge shows

**What she sees.** A square seam around the face.

**Cause.** The composite feathers 16 px and the patch carries different light, background and clothing. A feather softens the edge. It cannot hide a change of content.

**How to spot it.** The seam is visible at normal viewing size.

**Evidence.** `20261206-a12e38` face2.

## FM-7 A chain reads as a comparison

**What she sees.** Three pictures that look like three workflows. One holds the interaction, another holds a face.

**Cause.** The Pictures page lists every file of a job as a separate picture with no step name. A Krea pair is one job with three files: `scene`, `face1`, `face2`.

**How to spot it.** `group` repeats across rows and `chain_step` is set.

**Evidence.** The three a12e38 files are steps 1, 2 and 3 of one draw.

## FM-8 The repair swaps the axis

**What she sees.** The fix raises likeness and lowers the scene. The next fix raises the scene and lowers likeness. The loop does not settle.

**Cause.** Each repair is judged on the axis it was sent to fix. Nothing records what moved the other way.

**How to spot it.** `trade.gained` and `trade.lost` on the row.

**Evidence.** a12e38 step 1 holds the interaction and loses likeness. Step 3 holds a face and loses the moment.

## FM-9 The camera takes someone's eyes

**What she sees.** A first person view from one person's body, when she wanted the view from her persona.

**Cause.** The camera words say the angle and nothing about whose eyes. "Shot from above" on a missionary scene puts the camera at the man's eyes, so his chest and legs frame the bottom of the picture and his face is absent. The record can say third person at the same time, because the POV setting and the camera are decided separately.

**How to spot it.** One person's body sits at the edge of the frame as the viewer, and `pov` says third.

**Evidence.** `20261206-a12284` is a close portrait at 768 x 1344. The request carries `pov: third`, and the picture is the man's view of the woman beneath him. The desk writes `persona: null` on every third person receipt, so that field says nothing about whether the extension knew her persona.

**What would prevent it.** Camera words that name the viewer, or a check that a third person picture shows both faces. A first person picture also needs the persona found among the people, and she is now found by the letter she linked as well as by name.

## FM-10 The face repair keeps the likeness and flattens the expression

**What she sees.** The face now matches her character and looks calm, asleep, or dead.

**Cause.** The identity edit rebuilds the patch from the reference photo at denoise 1. The reference carries a neutral expression, and a neutral face wins over the expression the scene had.

**How to spot it.** The patch matches the reference well, and the mouth and brows in the patch are calmer than in the picture before it.

**Evidence.** `20261206-772169`. The scene has C with "eyes squeezed shut and lips parted in a soft gasp" and B with "brows furrowed and jaw set". After B's repaint his brow eases and his mouth closes. After C's repaint her mouth is closed and her face is calm. The step's words ask to "Keep the head angle, gaze, expression and light from the first photograph".

## FM-11 The knee-up rule widens the close shot

**What she sees.** A close, intimate picture came back as a two shot from the knees up.

**Cause.** Her rule of 4 December requires knees up or wider for every nude picture. `widensNudeFraming` applies it to any shot that is not already wide. A close nude request is rewritten to "from head to knees".

**How to spot it.** The prompt carries "from head to knees" where the request said close.

**Evidence.** `20261206-772169` asks for a close shot and draws "from head to knees". The arm `20261206-a12284` took the same request through a test variation with its own short caption and kept the close frame.

**What would prevent it.** Treat the rule as a frame around the shot rather than a replacement, or let her mark a picture as a close shot for the act.

**Counterexample.** `20261206-021595` is head to knees on a landscape frame and holds the act well enough to be her best picture so far. The widening and the landscape cost composition. They do not remove the act. See `WHAT-WORKS.md`.

## FM-12 The pair replaces a portrait frame with a landscape one

**What she sees.** A tall, intimate composition becomes a wide two shot.

**Cause.** `castKreaPeople` keeps the phone's size only when it is landscape. A portrait request is replaced with the design's 1344 x 1024 for two people, because each person needs a strip.

**How to spot it.** The request is taller than it is wide and the stack size is landscape.

**Evidence.** `20261206-a12284` is 768 x 1344. `20261206-772169`, same request and same seed, is 1344 x 1024.

## FM-13 The comparison is not controlled

**What she sees.** Two pictures that differ in every way at once, so she cannot tell what caused the difference.

**Cause.** An arm and its main can differ in the model, the LoRA set, the prompt, the framing rule and the size together. That is what an arm is for, and it means a difference cannot be attributed to one of them.

**How to spot it.** Compare the two rows on model, LoRAs, `prompt_full`, size and framing. Count the differences.

**Evidence.** `20261206-a12284` against `20261206-772169`: MOSS against Krea 2 Turbo, no LoRAs against seven, a one line caption against a full scene prompt, a close frame against head to knees, 768 x 1344 against 1344 x 1024.

**What would prevent it.** When a difference matters, change one thing. The desk's variation system can already hold the rest still.

## FM-14 The repair runs when the base already holds

**What she sees.** The picture in the chat is calmer and less alive than the base file beside it.

**Cause.** A Krea pair runs one face step for every person with a photo, every time. The step buys likeness with expression, and on a base that already has both the trade is a loss. The chat then shows `files[0]`, which is the last step.

**How to spot it.** She rates a `scene` file above the `final` file of the same job.

**Evidence.** `20261206-021595` scene is her best picture so far. The final has the better likeness and the calmer faces, and she picked the scene.

**What would prevent it.** Keep all the files, let her mark the one she prefers, and show that one in the chat.

## FM-15 A body part is drawn twice

**What she sees.** Two penises, or a hand that holds one while another sits where it should be.

**Cause.** The draw renders the act and the hand as separate subjects, or an anatomy adapter adds a part the pose already has.

**How to spot it.** Count the parts against the people in the frame.

**Evidence.** `20261206-0ed94f` scene. His hand holds a penis away from her while a second sits at her entrance. She called the contact and the likeness good and the doubled anatomy the only flaw.

**What would prevent it.** A read of the finished picture for the count of parts, or the contact words written so the hand is not free to hold the shaft.

## FM-16 The reference count goes past the card

**What she sees.** Nothing. The draw stops, and ComfyUI is gone until it is started again.

**Cause.** Every reference is encoded at one megapixel and kept as its own latent set. Four references at 1344 x 1024 asked for 17457 MiB on a 16303 MiB card. The out-of-memory error left the CUDA context stuck, and the next request aborted the whole server.

**How to spot it.** `comfy.log` carries `torch.AcceleratorError: CUDA error: out of memory`, then `Sticky error detected`, then `Fatal Python error: Aborted` inside `get_object_info`. The bench row for the job is missing and its picture was never written.

**Evidence.** `refs4_short` in `bench/moss_matrix.py` on 6 December, 4 references at 1344 x 1024. Three references drew in 140 seconds; four went out of memory before the sampler's first step, inside `preprocess_refs`.

**What would prevent it.** Scale the references down when there are more than three: `refs4_short` now sends 0.6 megapixels per reference, which is 2.4 megapixels of references against three at 1.0. The frame stays 1344 x 1024 so the ladder stays comparable, and the receipt records `ref_mp=0.6`.

## FM-17 The references replace the scene when the words are short

**What she sees.** One person from her photos, close up, and none of the room, the other person or the act. A speckle of white dots across the skin.

**Cause.** MOSS's edit encoder rebuilds the picture from the references at full denoise. With a two-line caption it has almost nothing but the references to draw, so it draws them. The same references with the 250-word scene draw the room and both people.

**How to spot it.** The prompt is short, the references are in, and the picture is a portrait of the reference.

**Evidence.** 6 December, `bench/moss_matrix.py`: `refs2_short` (two references, the two-line caption) is C's face at full frame; `refs3_short` (three references) is her standing alone with the speckles; `refs4_short` (four references) is B alone. `refs2_long` on the same two references and the same seed draws the library, the fire and both people in the act.

**What would prevent it.** Send the scene, not the caption, whenever references are in. The short caption stays as the measurement of what the words alone do on a model with no references.

## FM-18 The edit route draws neither of the two faces

**What she sees.** A scene that holds the room, the act and both bodies, with two faces that are not B and C.

**Cause.** The MOSS edit encoder uses the references as picture context. It copies their hair and build into the scene and blends the faces toward them, and the blend lands on a third face.

**How to spot it.** Compare each face with that person's face photo at the same size.

**Evidence.** 6 December, `refs2_long`: the woman's hair is C's colour and length, the man's is long and wavy, and neither face matches the photos. `pov_refs2`, `pov_refs3` and `pov_refs2_povlora` all show the same stranger's face above her body.

**What would prevent it.** The face route the Krea pair uses: draw the scene, crop the head, redraw the crop from that person's photo, paste only the crop back (B7).

## FM-20 A shared phrase carries the wrong character's sex into a cell

**What she sees.** Nothing in the picture. The fault is in the words: a male cell's prompt or caption describes him with a female word.

**Cause.** A shared string written once and used for every character. On 6 December the light phrase said "warm lamplight from a lamp beside her", and the `{pos}` swap was never applied to it, so every male cell in the rebuilt batch carried "beside her" in its prompt and its caption. The same class of fault put A and B into C's blue velvet dress in the earlier batch, because that cell named her garment for every letter.

**How to spot it.** Scan the cell text and the caption files for female words on A and B: `her`, `she`, `hers`, `breasts`, `gown`, `bodice`, `laced`, `velvet`. "Dress slacks" is a man's garment and is the one deliberate exception.

**Evidence.** 7 December: the rebuilt batch's 40 male cells an expression, pose or point of view cell drew with "beside her" in the lamp-light phrase, and A's round-5 run cached seven captions with it out of his 130. The caption and the prompt still opened "zka7 man", so the exposure is small.

**What would prevent it.** No shared string in a cell may hard-code a possessive: every one goes through the per-character swap. Both gates now enforce it: `desk/tools/check-cells.mjs` refuses a male prompt carrying a female word before a picture is drawn, and `bench/promote_cells.py` refuses to write a male caption that carries one, listing the cell under `sex-words`.

**If it reaches a run.** Continue-train from the last checkpoint on the corrected captions: copy the config, raise `steps` to last plus 250, keep the same run name so the trainer resumes from its saved optimizer state. About fifteen minutes, no full retrain.

## FM-19 The nude adapters blotch the skin at full-body scale


**What she sees.** Skin covered in a mottled, sandpapery texture across the whole body, with soft detail, so the picture reads low resolution even at 1024 by 1344.

**Cause.** Her nude rule puts SNOFS Krea at 1.0 on the whole picture and her unlock adapter after the character LoRA. On a solo full-body nude at this scale those two push the skin into blotches. At two-person scale the same adapters come out clean.

**How to spot it.** Compare the same pose, seed and words clothed and nude. The clothed picture is clean and the nude one is dappled.

**Evidence.** 6 December, `Character C - one person (Krea 2 Turbo + LoRA + face photo)`: `20261206-49b8fd` (kneeling, nude) is dappled, and `20261206-221a23` (the same pose, seed and words, wearing a grey knit dress) is clean. Ruled out on the way: the step count (`20261206-0a7166`, twelve steps, still dappled), her face photo's pull (`20261206-70871e`, pull 1.0, still dappled), and the detail slider (`20261206-9e8b9c`, slider 1.0, still dappled).

**What would prevent it.** A lower SNOFS strength on a solo nude, or SNOFS off it. That is her call: SNOFS is the skin detail she rated, and at this scale it is the fault.

# The loop, named

The loop she described is FM-7 plus FM-8. The base picture fails on likeness. The repair is judged on likeness alone and passes. The next look judges it on the scene and fails. Nothing in the record says the second judgement is about the same picture one step later, so the two read as rival workflows.

The way out is to judge every step on every axis and to keep the base file as the reference for the scene. A repair that raises likeness and lowers the scene is a regression, whatever it fixed.

# The chain that produced a12e38

| Step | What ran | What came back | Mode |
| --- | --- | --- | --- |
| scene | Both people from their own Krea LoRA, in their own half of the picture. 8 steps, CFG 1, euler. | Two nude people on a bed, contact without penetration, both heads on the top edge. The MOSS arm on the same seed drew the penetration. | FM-1, FM-2 |
| heads | Insightface, expecting two heads. | One head. The fallback boxes were used. | FM-3 |
| face1 | B's face redrawn from his photo, patch 412 x 421 at (130, 112). | B's chest, redrawn. His face did not move. | FM-4 |
| face2 | C's face redrawn from her photo, patch 412 x 421 at (802, 112). | C's reference portrait in a grey tank top, facing the camera, inside a square seam. | FM-5, FM-6 |

The three files are one draw. Reading them as three workflows is FM-7.

# The chain that produced 772169

| Step | What ran | What came back | Mode |
| --- | --- | --- | --- |
| scene | Both people from their own Krea LoRA in a 1344 x 1024 landscape frame, widened from close to head to knees. | Both bodies and C's gasp. B's face is another man. The act stops at the vulva. | FM-1, FM-11, FM-12 |
| heads | Insightface, expecting two heads. | Two heads, so the boxes landed. | |
| face1 | B's face from his photo, patch 266 x 341 at (754, 0). | B's reference face, with a smooth brow and a closed mouth. | FM-10 |
| face2 | C's face from her photo, patch 208 x 338 at (954, 0). | C's reference face, calm, with her mouth closed. The gasp is gone. | FM-10 |

The three files are one draw. The arm `20261206-a12284` is the same request on the same seed through the MOSS baseline, at 768 x 1344 in a close frame.

## FM-21 A test names a character with another character's trigger

**What she sees.** A test picture that does not look like the person the LoRA carries, and a LoRA that seems not to work.

**Cause.** The test prompt was written once for all three characters. `bench/lora_test.py` built every scene as "zkb7 man and zkc7 woman", so A's run would have loaded A's LoRA and asked the model for B's name. The LoRA only fires on its own trigger, and the wrong name pulls the base's own man instead.

**How to spot it.** Read the trigger in the prompt against the LoRA that is loaded. If they differ, the test says nothing about the LoRA.

**Evidence.** 7 December, caught before the first draw: the no-reference test's prompt table mapped A to `zkb7`. The suite had the same risk, since its anchors are generated from one word list.

**What would prevent it.** The trigger is a property of the LoRA, not of the prompt. `bench/lora_test.py` now reads the letter and names the man from it, and `desk/tools/check-suite.mjs` refuses an arm whose loaded LoRA has no matching trigger, or a solo arm carrying another character's trigger.

## FM-22 A run names a LoRA the loader cannot see

**What she sees.** An arm that fails at the first node, or a test that draws with no LoRA at all while the receipt says one is loaded.

**Cause.** The trainer writes its checkpoints under `results/bakeoff/krea_train_20261203/checkpoints`, and ComfyUI loads LoRAs only from `ComfyUI/models/loras`. A path from the first folder handed to `LoraLoaderModelOnly` is outside the folder the loader reads.

**How to spot it.** Check that the `lora_name` on every arm is a relative path inside `ComfyUI/models/loras`, and that the file it names exists there.

**Evidence.** 7 December, caught in the suite before the first draw: the suite named the checkpoint by its full path, and none of the round-5 files had been copied into `models/loras/krea_char`.

**What would prevent it.** Both bench scripts stage each checkpoint into `models/loras/krea_char` once and pass the relative name, and they stop with a named error when the file is missing.

## FM-23 A test runs the LoRA on a base it was not trained on

**What she sees.** Pictures that miss the person in a way the LoRA should prevent, and a test that says the LoRA is weak when it was never loaded against its own base.

**Cause.** The training config and the test were written at different times from different plans. On 7 December the round-5 configs trained Krea 2 Raw (`arch: krea2`), while the queued test suite drew on MOSS SNOFS. A LoRA is tied to the base it was trained on, so that suite could not have measured the LoRAs at all.

**How to spot it.** Read `arch` and `name_or_path` in the training config, then read the checkpoint the test graph loads. `krea2` trains on Raw and runs on Krea 2 Turbo. `moss_image` trains and runs on MOSS SNOFS.

**Evidence.** 7 December, caught before the first draw: `config-v5.yaml` for A, B and C all name `krea2_raw_int8_convrot.safetensors`, and the trainer log says "Loading Krea 2 model". The bench suite named `moss_snofs` in every arm.

**What would prevent it.** The check reads the arch from the config and refuses an arm whose model differs. `desk/tools/check-suite.mjs` does this now, and the suite's settings line names the base it ran.

## FM-24 A suite fails on its own bookkeeping before it draws

**What she sees.** A suite that exits in under a minute with no pictures.

**Cause.** Two faults of mine in the runner. The MOSS loop read `arm["kind"]` on arms that carry no kind, so it stopped on the first arm. The Krea pair graph kept its SaveImage under the saved graph's node id `scene_save`, while the runner copies `outputs["save"]`, so it stopped on the first pair after eleven good arms.

**How to spot it.** Read the suite log. A traceback on the first arm, or a run that ends in a minute with no PNGs.

**Evidence.** 7 December 23:55, the MOSS suite exited 1 after 27 seconds with `KeyError: 'kind'`; the Krea suite exited 1 after 11 arms with `KeyError: 'save'` on `pair-scene`.

**What would prevent it.** Both suites now take `--dry`, which builds every arm with a placeholder LoRA and asserts a SaveImage before any draw. Run the dry pass after any edit to an arm or a graph, and read it the same way as the gate.

## FM-25 A killed draw leaves the card held for every later job

**What she sees.** The status tab shows a job stuck at "checking the card is free" with a reason that a picture stopped answering, and nothing new starts.

**Cause.** When a draw client dies, the GPU manager sets `recovering` and clears it only when the card is free. ComfyUI keeps its model resident after a draw, so the used memory never falls to the threshold, the flag never clears, and every later ticket waits behind it.

**How to spot it.** The manager status shows `recovering` with the old job's name and a queued ticket whose `waiting_for` repeats it. The card sits at more than ten gigabytes with no client running.

**Evidence.** 8 December, the A/B likeness draw was killed at 09:00. Its ticket sat queued with "Bench picture moss_snofs stopped answering". Cancelling that ticket stopped the live draw that waited behind it. Freeing ComfyUI with `POST /free` cleared `recovering` and the queued capability draw started.

**What would prevent it.** The manager now unloads ComfyUI 45 seconds into a recovery hold, once a minute, so the card returns and the queued job starts on its own (`gpu_manager_server.py`, `_clear_recovery_hold`). The bench names the arm in its ticket, `Bench <job> (<arm>)`, so the status tab says which draw is stuck. Until the manager restarts with that change, free ComfyUI and cancel only the dead ticket.

## FM-26 MOSS's enhancer writes banned body words into the prompt

**What she sees.** A picture whose prompt she never wrote, carrying wording her notes rule out.

**Cause.** The enhancer expands a short caption into a full description on the model's own encoder. On 8 December it turned her caption into 193 words and wrote "thick thighs" and "curvy silhouette", and `thick` leaves every prompt when it describes the body (D59).

**How to spot it.** Read the `upsampled` field on the run row, then run the same word gates over it as over a hand-written prompt.

**Evidence.** `moss_capability_20261208/enhancer-c`, 193 words, recorded with its text in `runs.jsonl`.

**What would prevent it.** Run the word and visual gates on the upsampled text before it is sent, and either rewrite the banned words or drop the arm. The enhancer stays a tested lever, not a default.

## FM-27 A batch changes a settled setting and breaks the regional practice

**What she sees.** A batch meant to compare methods whose identity zones sit on the wrong person, or whose bodies look over-baked, so no method can be judged.

**Cause.** Five faults in the diversity batch of 8 December. The character strength of 1.4 came from a portrait read and was carried into acts and pairs that were tested at 1.0. The three-person regional boxes went left to right in cast order (A, B, C), while the prompt put C in the centre, B behind her and A at her head. The box captions held only the trigger, where the node's guide puts the person's appearance, and the prompt carried the appearance instead. Penetration Control was loaded on the bath cell, whose act has no penetration. Each fault alone would blur the comparison.

**How to spot it.** Read every arm's strength against the strength the record tested for that picture. Lay the box order beside the prompt's positions. Read each box caption for appearance. Check that each adapter belongs to that arm's act.

**Evidence.** `heavy_20261208` version one, 21 arms, answered by her on 8 December.

**What would prevent it.** Per-cell settings taken from the record, not carried from another picture's finding. A regional box caption carries the person's appearance and the box order follows the prompt. An adapter goes only on an arm whose act uses it. These now live in one file, `bench/settings_registry.json`, and `bench/preflight_batch.py` builds every arm and refuses it when a strength, an adapter, a sampler setting or the regional practice differs. The batch reads its values from the registry; it cannot hardcode one.

## FM-28 A cell's summary names an act its doing words never show

**What she sees.** A cell whose first sentence promises one act and whose body describes another, so the adapter list and the picture disagree.

**Cause.** The bath cell opened "two men having sex" and then described only a hand on a cock. I read the details as a handjob and left Penetration Control off, while the words told the model something else.

**How to spot it.** Read the first sentence against every person's doing clause. If the summary names an act, each doing clause names the geometry that shows it, and the adapters follow the act the words describe.

**Evidence.** The diversity batch of 8 December, bath cell, caught by her before it drew.

**What would prevent it.** Write the summary and the doing clauses together, one act, and choose the adapters from that act. The gate checks the words' imagery, so this one needs a human read of the cell as a whole.

# The axes

Every row is judged on the same list, so a trade is visible:

1. Character likeness.
2. Face, expression and eyes.
3. Body, hands and anatomy.
4. Adult physical interaction and contact.
5. View, position and point of view.
6. Prompt adherence and scene.

Write the trade as `gained` and `lost` in those words.







