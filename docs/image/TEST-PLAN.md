# The test plan, consistency first

<!-- Canonical copy in the extension repo. The live pictures, the rating rows and the run logs stay in C:\image-bench; see docs/image/ASSETS.md. -->

Her order of 6 December: character consistency first, then realistic interaction, then everything else. Nothing else counts if the people are not the right people and the bodies do not perform like bodies. So every draw carries references from the first one, and the text-only route is a measurement, not a route.

## The principle

1. **Consistency is the gate.** A picture that is not B and C fails before any other axis is read.
2. **References are in from the first draw.** There is no stage that waits until later to add them.
3. **Interaction comes next.** The act and the contact are judged only on a picture that already holds the people.
4. **Everything else last.** Anatomy, body, finish and pose control are added only after the first two hold.
5. **One change per stage.** A stage that does not improve its axis is dropped, and the next stage does not carry it.

The text-only base is kept for one purpose: to measure what the references add. It is not a candidate and it is not a stage.

The standard to beat has two halves, and no picture holds both yet. **Consistency:** the Krea pair, the proven identity route (`untU13` 4 of 4, `untU12` 8 of 8). **Finish:** `20261206-a12284`, the MOSS SNOFS picture she called the most photorealistic in every respect. `021595` is the best Krea picture so far and sits below the MOSS finish on realism.

The target is the MOSS look with the Krea pair's consistency. The two routes are MOSS with references, which is the leading one because it starts from the finish that wins, and Krea with a finish improvement, which is the fallback if the MOSS references cannot hold the people.

## The Krea controls we missed

Krea did the act once, on `021595`, and you called it the best picture so far on all three axes. The two Krea draws that failed named a hand and "an inch". So the model can do it, and the words were the variable.

Three controls exist in ComfyUI that we have never used:

- **`Krea2ReferenceLock`**, a Fedor node. It takes a reference image, a strength, a start and end percent, a feather and a box. Its own tooltip gives the working range: 0.2 to 0.4 is a strong anchor that still integrates, and 0.7 and up approaches a paste. Ending at 0.5 to 0.7 locks identity early and lets the model blend the seams. This is a reference identity control for Krea, which is the piece we assumed only MOSS had.
- **`krea2_turbo_openpose_controlnet.safetensors`**, 228 MB, in the loras folder, plus `ControlNetLoader` and `ControlNetApplyAdvanced`. A pose skeleton can drive Krea, and the file has never been loaded.
- **`ZImageTwoCharacterComposer`**, a two-character node with a per-character prompt, LoRA, trigger, boxes and masks, and a separation control. It is built for exactly the two-person picture, with regional masks, and we have never used it.

So the primary route is Krea, not MOSS: the Krea pair's identity, the contact words, the reference lock for a face that drifts, and the openpose ControlNet when the pose will not hold. MOSS becomes the fallback for the finish and for bodies that a reference can carry better than a LoRA. The MOSS route has to match it on consistency before it replaces anything.

## What we have

**Bases**
- `moss_snofs_v1_sft_bf16`, the SNOFS checkpoint. On MOSS, SNOFS is the checkpoint and has no adapter.
- `moss_image_sft_int8`, plain MOSS.
- The Krea pair, the proven identity route.
- Z-Image Turbo, which won the pose-control test with a skeleton (`untU10` 6 of 8).

**LoRAs, with the weight each starts at and where it came from**

| LoRA | Base | Start | Source |
| --- | --- | --- | --- |
| Penetration Control v4 | MOSS | 1.0 | No card value. The Krea build rated badly, the MOSS build untested |
| Diverse Penis | MOSS | 1.0 | Her Krea use is 1.1. The MOSS weight is untested |
| Better Circumcised | MOSS | 1.0 | The card's example settings |
| TheC0ck | MOSS | 0.75 | The card's range. `untU18p` gave right genitals, bad face, airbrushed |
| Better Pussy | MOSS | 1.0 | No card value |
| Better Nudes v3 | MOSS | 1.0 | No card value. Faces were masked out of its training |
| Female Body Retouched | MOSS | 1.0 | No card value |
| Famegrid Realism | MOSS | 1.0 | Trigger `famegrid`, no strength given |
| Wanderer Sharp Details | MOSS | 1.0 | No card value |
| First Person POV (IpsÃ©) | MOSS | 1.0 | Tested on SFT, no strength given |
| Mystic XXX | MOSS | 1.0 | The card says STR 1 |

**Helpers and where they work**
- The MOSS prompt enhancer, part of its ComfyUI template.
- References, up to four, on the MOSS edit encoder only.
- The PhotoDetail slider, Krea 2 only.
- The SDPose skeleton and the Z-Image ControlNet (`Z-Image-Fun-Controlnet-Union-2.1` in `model_patches`, plus `krea2_turbo_openpose_controlnet`). These work on Z-Image and Krea. There is no MOSS ControlNet in our files.
- Masking: the crop-and-paste face patch exists in the Krea pair's chain. A body mask does not exist yet.

**The prompting practice, applied at every stage**
- The act, the pose, the contact and the light, in natural language.
- One geometry per person, and the contact named where the bodies meet (P-1, P-2).
- Colour words kept few and plain (P-5).
- Nothing that does not show: no clock times, no sensations (P-8).
- Negative: worst quality, bad anatomy, bad hands, extra limbs, watermark, jpeg artifacts, blurry, low resolution. No `nsfw` (P-4).
- CFG 3.
- Length is a choice. MOSS's enhancer aims for 220 words; the model takes a short caption, and `a12284` proves it. The enhancer is stage 1.

## The stages

### Stage 0. The reference set, two faces
Two references, B's face and C's face, with the short caption, on the SNOFS edit path. One draw.
**Read:** are these B and C. Nothing else is judged. If the answer is no, the reference route fails at its first gate and everything after it is moot.
**Why two:** one reference each is the smallest set that can carry both people, and `untU1` showed two per person could draw a third person.
**Why the short caption:** `a12284`, her most photorealistic picture, came from a two-line caption with no reference. The 250-word scene is one comparison arm, not the default.

### Stage 1. Her body as a reference
One change: add C's full-body photograph, three references.
**Read:** is the body hers, her shape, bust, waist and hips. This is where the body consistency question is answered, before any body LoRA.

### Stage 2. His body as a reference
One change: add B's full-body photograph, four references.
**Read:** both bodies, and whether the count still holds two people.

### Stage 3. The interaction
One change on the winning reference set: Penetration Control v4 at 1.0.
**Read:** the act, the contact and the geometry, on a picture that already holds the people.

### Stage 4. The anatomy
Two draws, one at a time, on the winning set: Diverse Penis at 1.0, then Better Pussy at 1.0.
**Read:** the genitals, and whether the faces and the skin change for the worse.

### Stage 5. The body LoRA, only if the body references fail
Female Body Retouched at 1.0, then Better Nudes v3 at 1.0.
**Read:** whether a LoRA can carry a body that the references did not.
**Evidence:** `untU18p` rated the MOSS body file body-right and face-bad. A body is not a patch.

### Stage 6. The finish
Famegrid at 1.0, then Wanderer Sharp at 1.0, on the winning set.
**Read:** whether the airbrushed look goes.
**Evidence:** the Krea PhotoDetail slider fixed this and cannot load on MOSS.

### Stage 7. The local face patch, only if the reference draw drifts the pose
The winning reference draw, the head cropped, the crop redrawn from that person's photo, the crop pasted back with a feathered edge.
**Read:** the face holds and the pose is unchanged.
**Why here:** the patch is the reference work with masking added. It earns its place only if the whole-image reference draw cannot keep the pose.

### Stage 8. Pose control, only if the interaction still fails
Z-Image Turbo with the SDPose skeleton and the Z-Image ControlNet at 0.9.
**Read:** the contact and the body positions.
**Evidence:** `untU10` preferred this 6 of 8. It is another model, not an addition to MOSS.

### Stage 9. The combination
One draw with exactly the parts that survived their own stage, on the winning reference set.

### No arm without references
Her ruling of 6 December: a test that cannot use character references is not run. Every stage above carries references, and the text-only draws already on disk are historical evidence, not candidates. The 250-word scene runs only as the long-prompt comparison at stage 0.

## What changes in the Krea workflow now

These need no MOSS and no new model. They are the fixes inside the route that already holds the people.

1. **The doing words.** Each person's doing names the act, the contact and the geometry. `021595` proves Krea responds; `772169` and `a12e38` prove what happens without it. Extension side (A3), and the contact guard on the desk side (A4).
2. **The chat shows her pick.** Today it serves `files[0]`, the last repair. Her best file is the third. Desk side (C6), and it is the cheapest fix on the list.
3. **The repair earns its place.** Keep all three files, let her mark one, and run the face step only when the base misses. `ffFace` had no fix winning 4 of 7, and `021595` had the base beating the final. Desk side (C1).
4. **The repair keeps the expression.** Tune the reference strength, the denoise or the patch words against `021595`. Desk side (C2).
5. **The fallback head boxes.** `lib/krea-people.mjs:233` assumes a portrait. Two of fourteen pairs fell back and one repair landed on a chest. Desk side (C3).
6. **Close frames only for POV.** Her ruling of 6 December. Desk side (B5).
7. **The controls we own and have not used.** `Krea2ReferenceLock`, the `krea2_turbo_openpose_controlnet` file, and `ZImageTwoCharacterComposer`. Each needs its loader found before a draw: the controlnet is not visible to `ControlNetLoader`, so loading it as a LoRA would produce the artefacts a previous agent saw.

## The order of assembly inside one draw

1. The base checkpoint.
2. The LoRAs in this order: the act, then the male anatomy, then the female anatomy, then the body, then the finish.
3. The encoders and the negative.
4. The references, in person order, one named picture per person in the prompt.
5. Decode.
6. Masking and paste, only for the crop patch.

## What is not possible yet

- A MOSS ControlNet. Pose control means another model.
- A body mask or a body patch. The body route is a reference or a LoRA until a body mask exists.
- The reference ladder above two has never been read. Stages 1 and 2 are the first clean read.
- The expression question is answered at stage 0 and stage 1: the references are neutral, so a calm face means the reference flattened the scene's expression and a bank is needed.

## The gate every new test passes before it runs

Her rule of 7 December: every test carries the conditioning its question needs, a reference image, a LoRA, or both, and it never sends a bare prompt when the person is the question. A test that leaves out the conditioning cannot say anything about the person.

1. **The question:** one line, in her words, that the picture answers.
2. **The plan item and the archive line:** what the record already says, so the arm adds knowledge rather than repeating it (`MOSS-QUESTIONS.md`).
3. **The conditioning:** which references and which LoRAs, and why that is the right carrier. A likeness question needs a LoRA or a reference. A contact question needs the act words on a model that has held them. A scene question needs the words.
4. **The framing for a face:** both sides of a face question are portraits at the same size and framing. A full body beside a portrait cannot be judged for a face (her note of 8 December).
5. **One change against a drawn control:** the control is a picture, never an assumption.
6. **The model and the creator's settings:** Krea 2 Turbo at 8 steps and CFG 1, MOSS SNOFS at 50 steps and CFG 3, each from its own guidance. A LoRA runs on the base it was trained on.
7. **The words, built from what we know:** P-1 to P-9, each person's doing names the act and the contact, no clock times or sensations, few colour words, the negative without `nsfw`.
8. **The check:** the gates run on the exact prompt that draws, and the arm's row states its question, plan, prior and read.
9. **The registry:** strengths, adapters, sampler settings and the regional practice come from `bench/settings_registry.json`, and `bench/preflight_batch.py` passes every arm before a draw. A batch that hardcodes one of those values fails the preflight.

An arm that fails any of these does not draw.

## The stopping rule

A stage is kept only if its axis improves and no other axis gets worse. Consistency that costs the expression is a loss, as `021595` showed. The plan ends when a reference set plus the kept parts holds both people, her body, the act and both expressions.


