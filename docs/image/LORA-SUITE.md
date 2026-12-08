# The round-5 LoRA suite, and the documents behind it

<!-- Canonical copy in the extension repo. The live pictures, the rating rows and the run logs stay in C:\image-bench; see docs/image/ASSETS.md. -->

Written 7 December before the first arm was drawn. It exists because I built a suite earlier today without reading the test plan, the archive or the training notes, and her question caught it. Reading them caught a worse fault: the suite was going to run the LoRAs on MOSS SNOFS, and the LoRAs are Krea LoRAs.

## The correction first

All three round-5 configs train on Krea 2 Raw: `arch: krea2`, `krea2_raw_int8_convrot.safetensors`, and the trainer log says "Loading Krea 2 model". A LoRA is tied to the base it was trained on, so the test runs on Krea 2 Turbo at 8 steps, CFG 1, euler, simple, which is the pair D37 names: train on Raw, run on Turbo.

That contradicts one line in `PLAN.md`, "the base stays MOSS", written on 6 December when MOSS SNOFS was the look she rated best. The training runs that followed used Krea Raw, and the sets were drawn on the Krea solo workflows. Her call of 7 December settles it: the Krea LoRAs finish as the fallback, and the MOSS LoRAs she asked for are trained next on `moss_snofs_v1_sft_bf16` from the trainer's own MOSS preset. The Krea LoRAs can also supply pictures for a later MOSS set.

## What I read before writing this

- `TEST-PLAN.md`: the order of tests, the one-change rule, and the standard to beat.
- `MOSS-QUESTIONS.md`: no new arm without a plan item and a line saying what the archive already answers.
- `WHAT-WORKS.md`: the doing words carry the act, and the base draw can be the best file.
- `PROMPTING-NOTES.md`: P-1 to P-9, with P-3 (length is a choice), P-4 (the negative), P-8 (nothing that does not show), P-9 (the whole body).
- `KREA-CONTROLS.md`: the reference lock and the pose route, which bear on the comparison with the Krea pair.
- `PLAN.md`: the LoRA route, the reference ladder, the one-LoRA arms, the training sections, and the MOSS LoRA toolkit with each file's starting weight.
- `practice_check/lora_training.md`: how the LoRAs are used against how they were trained, including the caption form, the trigger's position, strength 1.0, and the step chosen by face match.
- `practice_check/training_gaps.md`: what the sets cover and what they miss.
- `audit_20261203/image-decisions-ledger-20261205.md`: D37 (Raw to Turbo, 1.0), D38 (the step per character), D56, D57, D60 and D63 (the anatomy and body words), D66 (a part's words only when the view shows it), D67 (the knees-up frame), D90 (the two-person nude method), `snofstwo` and `snofscore`.
- `bench/krea_lora_pairs.py`: the graph and the caption form already used to score these LoRAs, which the solo arms reuse.
- `practice_check/pov_design_notes.md`: the first-person wording and the creator note for Diverse Penis. The note's "viewer's LoRA stays out" belongs to the face-only version she rejected; D106 keeps her LoRA on the parts the view shows.
- `practice_check/findings_2026-12-01.md`: the creator departures that were ours to fix, including the trigger's position and the prompt describing the person again.
- `practice_check/krea2_family.md`: the Krea character, SNOFS, identity and slider card rows. The FLUX 3, Qwen and Z-Image family cards govern routes this suite does not run, so they are out of scope here.

## The arms

| Arm | Plan item | Model and setting | What the archive says | What this arm answers |
| --- | --- | --- | --- | --- |
| `anchor-A` | The LoRA route | Krea Turbo, A's final at 1.0 | The Krea LoRAs hold their person 4 of 4 and 8 of 8. The new set is the first with expressions, poses, places and nudes. | Is this A, from his LoRA and the words only. |
| `anchor-B` | The LoRA route | Krea Turbo, B's final at 1.0 | The same, on the corrected captions. | Is this B. |
| `anchor-C` | The LoRA route | Krea Turbo, C's final at 1.0 | Her Krea LoRA at 1.0 holds her (D70). The dapple was the nude adapters (FM-19), and this graph has none. | Is this C, and is the skin clean. |
| `control-anchor` | The control | Krea Turbo, no LoRA | a12284 drew her from words on MOSS with no likeness. | What the base gives from the same words. |
| `anchor-C-style` | Prompt form | Krea Turbo, C at 1.0 | Trigger-first captions, scene-sentence prompts. Position never tested. | Does the trigger's position change the picture. |
| `anchor-C-strength` | Strength, D38 | Krea Turbo, C at 0.8 | Every character LoRA runs at 1.0. The regional card's 1.5 is for a masked region. | Does 1.0 over-bake her. |
| `anchor-C-step1500` | The step, D38 | Krea Turbo, C at step 1,500 | D38 chose the step by face match: C 2,000, B 1,500, A 1,750. | Does the final step beat 1,500. |
| `anchor-A-step1750` | The step, D38 | Krea Turbo, A at step 1,750 | D38 chose 1,750 for A. Both his checkpoints read the seven captions that said beside her (FM-20). | Does 1,750 hold, against his final. |
| `anchor-B-step1500` | The step, D38 | Krea Turbo, B at step 1,500 | D38 chose 1,500 for B, on the corrected set. | Does 1,500 hold, against his final. |
| `expression-A` | The expression hole | Krea Turbo, A at 1.0 | Strong expressions landed when three or four cues were named at full strength. | Does a strong face arrive and stay A. |
| `expression-C` | The expression hole | Krea Turbo, C at 1.0 | The same for her. | Does a strong face arrive and stay C. |
| `pair-scene` | The LoRA route, B4 | Krea Turbo, 021595's recipe with the new B and C LoRAs | 021595 held the act, both likenesses and both expressions once. MOSS SNOFS lost pairs 13 of 16 (snofstwo). | Do both new LoRAs hold two people with no references. |
| `control-pair` | The control | The same recipe without its two character LoRAs | The same prior, and a12284's stranger for her. | Does the pair beat the same recipe with no character LoRA. |
| `pair-act` | A3, B4 | Krea Turbo, 021595's recipe, the act words | 021595 held the contact with "cock notched against her entrance". | Does the contact land from the LoRAs alone. |

## The settings, and the source for each

- **Model:** Krea 2 Turbo, the model D37 runs, paired with the Raw base the configs train on.
- **Steps and CFG:** 8 steps, CFG 1, euler, simple, which is 021595's and `krea_lora_pairs.py`'s setting.
- **Strength:** 1.0, D38. The exception is `anchor-C-strength` at 0.8, the arm that tests it.
- **Prompt form:** the caption form the sets were trained on, trigger first, for the solo arms. `anchor-C-style` opens with a scene sentence to test the position.
- **Act and contact:** `021595`'s words, with "7:31 PM" removed (P-8) and "flushed skin" removed (P-5, P-8).
- **Pair recipe:** 021595's saved graph, read from the picture's own metadata: the regional LoRA stack with the anatomy adapters, the SNOFS pair slider at 2.0, SNOFS on the whole picture, 1344 by 1024, head to knees (D67). Only the two character LoRA files change.
- **Seed:** 1645728472, the seed that drew `a12284` and `021595`.
- **Negative:** empty at CFG 1, which is the Krea pair's setting. Nothing carries `nsfw` (P-4).

## The rule the suite keeps

One change per arm against its control, and every arm names the plan item and the archive line it adds to. Each function LoRA is tested once against its own control, on the picture its function belongs to: the anatomy adapters on a nude solo, Penetration Control on the act, the POV LoRA on the POV. No arm stacks two function LoRAs before each has been read on its own, which is what `MOSS-QUESTIONS.md` calls premature.

## What it does not answer

- **The Krea point of view.** No Krea POV arm is planned, and none is needed while MOSS is the POV route. The MOSS suite draws the POV twice, with the two character LoRAs and with the POV LoRA added. A Krea POV route would come back only if Krea becomes the two-person route and she wants the POV drawn on a Krea pair.
- **The MOSS look.** This section describes the Krea suite. The MOSS suite is built and queued behind the MOSS training, with 22 arms on `moss_snofs_v1_sft_bf16`, so the base comparison happens when both suites have drawn.
- **The desk route.** These are bench graphs. The desk's pair recipe is the same recipe, and its own draw is separate.
- **The long prompt against the short caption.** FM-17 settled it for references. With a LoRA it is a separate arm.

## How to answer a pair

Each picture goes to her with its question on the row, and she answers that question. A row is kept only if its axis improves and no other axis gets worse (the stopping rule in `TEST-PLAN.md`). The strength answer decides whether A and B get the 0.8 arm. The step arms cover all three, because D38 chose a different step for each.

## The MOSS suite, 20 arms

Same gate, same seed and same words as the Krea suite wherever the two are compared, so the base is the only difference.

| Arm | Plan item | What the archive says | What this arm answers |
| --- | --- | --- | --- |
| `anchor-A`, `anchor-B`, `anchor-C` | The LoRA route on MOSS | A MOSS character LoRA has never existed. MOSS holds the look she rates best. | Is this the person, from the LoRA and the words. |
| `control-anchor` | The control | a12284 used different words, size and frame, so it cannot stand as this control. | What the base gives from the same words. |
| `anchor-C-long` | P-3 | The short caption drew her best picture; the enhancer asks 220 words. Never compared on a LoRA with no reference. | Does the long scene beat the caption. |
| `anchor-C-strength`, `anchor-C-step1500` | D38 | 1.0 and the step by face match. A new base can move both. | Does 1.0 over-bake her, and does the final beat 1,500. |
| `expression-A`, `expression-C` | The expression hole | Strong cues landed on Krea. | Does a strong face arrive on MOSS and stay the person. |
| `anatomy-b-bwc`, `anatomy-b-diverse` | B2b | Better Circumcised is untested on a character LoRA; Diverse Penis's MOSS weight is untested. | Does the adapter fix the anatomy without costing the face. |
| `anatomy-c-pussy` | B2b | Better Pussy is untested on a character LoRA. | The same for her. |
| `pair-scene`, `control-pair` | B4 | MOSS SNOFS lost pairs 13 of 16 to Z-Image with no character LoRA. | Do both LoRAs hold two people, against the same recipe with none. |
| `pair-act-base`, `pair-act-penetration` | A3, B1 | 021595 held the contact on Krea; 8ddfec held it on MOSS. | Does the contact land, and does Penetration Control add to it. |
| `pair-scene-regional`, `pair-act-regional` | B4, the community's MOSS route | MOSS users report concept bleed from global stacking and built regional nodes for it. | Does keeping each LoRA in its own box hold two people where the global load bleeds. |
| `pov-base`, `pov-lora` | D2 | The SNOFS edit route drew the POV with a stranger above her. | Does the POV hold, and does the POV adapter improve it. |
| `finish-famegrid`, `finish-wanderer` | B7 | Famegrid moved the room on the reference route; Wanderer over-defined the body. | Does either remove the airbrushed look. |

Creator keywords and settings in the MOSS suite:

- **Famegrid:** its trigger `famegrid` opens the arm (`TEST-PLAN.md`, `MOSS-PROFILE-PATCH.md`).
- **Diverse Penis, MOSS build:** its triggers are `p3n15`, `large`, `small`, `flaccid`, `erect`, `stiff`, `circumcised`, `uncut`, `retracted` (the toolkit table). The arm carries `p3n15` at the genital clause, with `erect` in the words.
- **Strengths:** every MOSS adapter starts at 1.0 from the toolkit table, except her body words, which carry no adapter strength. The character LoRAs run at 1.0 (D38).
- **Order:** the global adapters load before the character LoRAs, which is the order in 021595's saved graph. LoRA deltas add, so order does not change the arithmetic, and matching the proven graph keeps one variable.
- **Routing:** a solo picture loads its character LoRA globally. A two-person picture is drawn twice, once with both character LoRAs global and once with each in its own box through the community regional node, so the routing is the only change between them.
- **What the cards do not say:** the MOSS downloads carry no card text beyond the trigger table, and the Diverse Penis advice we hold ("POV view" first) belongs to the Krea build. The MOSS arm uses the MOSS build's own trigger list.

## What the MOSS community does with two character LoRAs

Searched 7 December after her question. The answer corrects my assumption that a MOSS pair has to stack the LoRAs globally.

- **Global stacking bleeds.** MOSS users report the same fault we feared: traits, clothing and eye colour cross between people, called concept bleed or attribute leaking, when two character LoRAs load globally.
- **Three regional routes exist for MOSS.** Generation3dX's Multi-LoRA Regional Node applies each LoRA at forward time inside its own box, with weights never patched (`github.com/Generation3dX/Multi-LoRA-Regional-Node`, MIT, installed here at `d704794`). The Layout Studio's adapter draws the scene, segments each person with SAM 3 and redraws each box with its own LoRA. The RS MultiCharacter Sampler takes a character pipe and a LoRA, and its MOSS notes prefer CFG 3 for clearer attributes.
- **The creator's settings:** strength 1.0 on both families, `lora_on_text` off, seam feather 0.05, one box per person. The guide puts each person's appearance in the box caption and the scene in the global prompt.

The suite now draws both: the two global arms stay as the naive baseline, and `pair-scene-regional` and `pair-act-regional` use the node with a left box and a right box at 1.0. In the API graph the elements ride as `{"__value__": [...]}`, the regions are `regions.region0` and `regions.region1`, and the boxes are 0 to 500 and 500 to 1000 on the width. A one-step probe ran and saved, so the wiring is proven before the real LoRAs exist.

The node is experimental, so it is confined to those two arms. If it fails, the other twenty draw and the global pair still reports the bleed.

## The read, 8 December, 48 pairs

Her answers, with the notes she wrote on the pairs that needed them.

**Krea against MOSS, the same eight pictures.**
- **The photograph:** MOSS 6, tie 2. It holds the finish she rated best.
- **Likeness:** Krea for A and B, C a tie, MOSS for the pair scene, and both bad on the act and on the pair with no LoRA.
- **The body:** Krea for A, B, the pair scene and the act; MOSS for C and the no-LoRA pair; the two expressions tied.
- **Anatomy:** Krea for B, ties for C and the act.

**The MOSS arms.**
- The character LoRA beats the words alone, and the pair needs its LoRAs.
- The short caption beats the long scene.
- Strength 1.0 against 0.8 and the final step against 1,500 made no difference.
- Better Circumcised did not fix B's anatomy, and Diverse Penis beat it. Better Pussy tied with the words alone.
- Global and regional pair routing tied on distinctness. Her note on the regional act calls it fantastic on contact, bodies, faces, genitals and photo realism, and names one fault: the view is from B when it should be C's.
- Penetration Control did not help.
- The point of view came out third person in both arms.
- Famegrid and Wanderer both lost to the anchor.

**The Krea arms.**
- The character LoRA beats the words alone, and the pair needs its LoRAs.
- Prompt form, strength and step made no difference for any of the three.

**What the read decides.**
- **Finish goes to MOSS, likeness to Krea for A and B, and C is even.** Her note on the act says the trade plainly: the most photographic side carries the weaker likeness.
- **Stop the strength, step, prompt-form and finish-adapter arms.** They cost card time and showed nothing.
- **B's anatomy is not an adapter problem.** Diverse Penis is the better of the two, and the regional act drew the right genitals, so the act route is the place to fix it.
- **The point of view needs a wording fix.** Both arms drew third person, so the prompt, not the adapter, is the fault.
- **The act is close.** The regional act is her strongest note; the only named fault is the viewing character.

**What is still open, and it is not more labels on these pictures.** Whether MOSS can raise A's and B's likeness at a different strength or step, since only C had those arms, and whether the point of view draws first person once the words change.

## The second read, 8 December, the portraits and the capability set

**A's and B's facial likeness, portrait against portrait.**
- A at 1.2 tied 1.0; A at 1.4 beat 1.0; the final step beat 1,500 and 1,750.
- B at 1.2 and at 1.4 both beat 1.0; the final step beat 1,500.
- So the likeness rises with strength for both men, and the final checkpoint is the one to keep.

**The capability levers.**
- CFG 4 and CFG 5 tied 3. The enhancer tied her caption, and its 193 words carried a banned body word (FM-26).
- Better Nudes v3 and Mystic XXX both lost to the base.
- A's anatomy with Diverse Penis tied the base, so either is acceptable.
- **The first-person wording fixed the POV.** `pov-fix` beat the old passage, and the POV adapter added nothing on top of the new words.
- **The edit route with her references beat the LoRAs alone** on the pair scene, so references have a place again beside the LoRAs.
- The camera clause on the act failed: both sides were bad.

**What this decides.**
- Keep the final step and CFG 3. Drop the enhancer as a default, Better Nudes, Mystic, and the POV adapter.
- Raise the character strength: A at 1.4, B at 1.4, and the next question is whether 1.6 keeps helping.
- The POV route is the first-person wording, not the adapter.
- The pair can use the edit route with references on top of the LoRAs.
- The act needs a decision: draw it as a first-person picture, which the POV wording now handles, or keep the third person and find another way to set the camera.

## The diversity batch, 8 December

Her ask: more scenes, more casts, every method at its creator settings. Six cells, one prompt each, identical across that cell's methods so the method is the only change.

| Cell | Cast | Scene and act |
| --- | --- | --- |
| `chamber` | B, C | Missionary on a bed, stone bedchamber, firelight. |
| `library` | B, C | Lying on their sides from behind, dark wood library, lamplight. |
| `study` | A, C | She straddles him on a chair, small study, candlelight. |
| `bath` | A, B | Two men kneeling facing, tiled bath, window daylight. |
| `three` | A, B, C | She on hands and knees, B behind her, A at her head, firelight. |
| `pov` | B, C | Her own eyes, him above her, forest at night, close frame. |

The methods, at the settings the record gives:

- **lora:** MOSS SNOFS, 50 steps, CFG 3, euler, simple; A and B at 1.4, C at 1.0; three characters through the community regional node.
- **refs:** the same words and LoRAs on the MOSS edit route, one face photo each at 1 MP for two and 0.7 MP for three.
- **anatomy:** the same plus Diverse Penis 1.0 with its trigger `p3n15`, Better Pussy 1.0, Penetration Control v4 1.0, the global adapters before the character LoRAs.
- **krea** and **krea-0:** the proved 021595 pair graph with the new LoRAs in its zones, and the PhotoDetail slider at 2.0 against 0. Krea is left out of the two-men and three-person cells because its second zone is a female unlock.

The six prompts passed the desk's visual, pose and limb gates with 0 findings, and the male-only bath cell carries no female word. Twenty-one arms; the round `heavyMethods` has 15 pairs against the LoRA-only draw of each cell.

**Version two, after her audit.** The first run carried the 1.4 strength from the portrait read into the acts, loaded the regional LoRAs at 1.4 against the node's 1.0, placed the three-person boxes in cast order while the prompt put C in the centre, put almost nothing in the box captions, and loaded Penetration Control on the bath cell whose act has no penetration. Recorded as FM-27. Version two runs every act at 1.0, matches the box order to the prompt, puts each person's appearance in their box caption, and loads the penetration adapter only on the cells that penetrate. Its rounds are `heavyMethods2` and `heavyContact2`; the first run's answers are retired with its rounds in `pair-rounds/archive`.

Her second catch, on version two: the bath cell said "two men having sex" and then described only a handjob, so the summary and the doing words named different acts, and the adapter list followed the details. Recorded as FM-28. The cell now draws anal sex, both doings name the geometry, and Penetration Control is loaded. The batch was restarted before the bath drew, so no answer was spent on the old version.

## The comparison, in one place

`pair-scene`, `control-pair` and the act prompts are identical words on the same seed and size in both suites, and the solo anchors share their words. Her read of the two suites on the same arm is the B4 comparison, with the base as the only variable.

## What was removed, and why

Her rule of 7 December: a test carries the conditioning its question needs, and no arm draws to fill a queue. On that rule I removed `bench/lora_test.py` and the four old chain scripts that ran it (`day-chain.ps1`, `night-chain.ps1`, `resume-all.ps1`, `run-v5.ps1`). Their only draw was one character's LoRA in the pair scene, with the other person unconditioned and no control, and the archive already answers it with `a12284`'s stranger. The suite's `pair-scene` and `control-pair` answer the same question with both LoRAs against a drawn control. The gate is written in `TEST-PLAN.md`.

## Faults found before the first draw

- **The suite ran the LoRAs on the wrong base.** It was written for MOSS SNOFS, and the configs train Krea 2 Raw. The suite now reads the arch from `config-v5.yaml` in its check and refuses an arm whose base differs (FM-23).
- **A's no-reference test named B's trigger.** A's run would have loaded A's LoRA and asked for B's name. It follows the letter now (FM-21).
- **The LoRA path was outside ComfyUI's folder.** The suite named the checkpoint by its path under `results`, which ComfyUI cannot load. It now copies each file into `models/loras/krea_char` once (FM-22).
- **The suite had no control and no plan item per arm.** Both are in this file and in each row of `runs.jsonl`.


