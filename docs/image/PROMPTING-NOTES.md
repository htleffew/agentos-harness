# Prompting notes

<!-- Canonical copy in the extension repo. The live pictures, the rating rows and the run logs stay in C:\image-bench; see docs/image/ASSETS.md. -->

Lessons about how a prompt is worded. Each one names the place that enforces it, because a note nobody enforces is a note that gets lost.

## The rules

| Id | Rule | Enforced in | Status |
| --- | --- | --- | --- |
| P-1 | One geometry per person, in the order the body holds it. No three demands on one joint. | The shot call's `pose` description, and a preflight check on stacked joint words | Open |
| P-2 | Each person's doing names the act, the point of contact and the geometry that shows it. | The shot call's adult instruction, and the contact guard (A4) | Open |
| P-3 | MOSS's enhancer template aims for 220 to 320 words. The model itself takes a short caption. Length is a choice, not a requirement. | The desk's MOSS profile and the enhancer as a separate arm | Open |
| P-4 | MOSS's recommended negative drops `nsfw`, since her pictures are nude by design. | The desk's MOSS profile | Open |
| P-5 | Few colour words on MOSS, because it exaggerates them. | The shot call and the desk's MOSS profile | Open |
| P-6 | The PhotoDetail slider is a Krea 2 LoRA and cannot load on MOSS. | The recipe and model profile | Done, documented |
| P-7 | Length did not cause the leg tangle. The pose stack did. | The review checklist for a new set | Done |
| P-8 | Every phrase changes the picture. No clock times, no sensations, no smells or tastes. | The desk visual check, and the shot call's field descriptions | Desk done, extension open |
| P-9 | Every picture of a person shows the arms, hands, legs and feet. Name where the hands are and what they hold, and frame head to feet whenever the pose allows. A hidden hand or a cut-off foot teaches the model a body without them. | The shot call's `pose` and `doing` descriptions, the pose cells of a training set, and a preflight warning on a prompt that names no hands | Open. Evidence: her ruling of 6 December on the kneeling pose pilot, whose hands are behind her back |

## How a note becomes enforced

A note is only real when it sits in one of four places, and each place has its own check.

1. **Model settings and model-specific wording** go in `src/image/model-profiles.json` under `practice.models.<model>`. The prompt builder reads that file, so a rule there changes what is sent. P-3, P-4 and P-5 live there.
2. **The words the shot call writes** go in the shot call's system prompt and schema descriptions. P-1, P-2 and P-5 live there. This is extension work and lands with the IG12 bundle.
3. **A deterministic refusal** goes in the desk's preflight, which runs before the card. P-1 and P-2 get a check: a pose with stacked joint demands, or an adult doing with no contact, comes back to the shot call instead of drawing. A4 is the contact guard; P-1 needs its own check.
4. **A judgement call** stays with her and lives in the review record as a checklist item for each new set. P-7 is one.

Every rule in the first three places needs a test that fails when the rule is removed. That is F1 in `PLAN.md`.

## What is still a note and not a rule

P-1, P-2, P-3, P-4 and P-5 are open. Today the words are written by the shot call with no rule behind them, and the desk applies no MOSS profile because it has no MOSS recipe. Until those land, this file records what we learned and nothing enforces it.

## Length and redundancy

With a reference image or a LoRA, the model already has the person. Words that describe the person's eyes, hair, height and build are doing work the conditioning already does, and they can pull against it, because the words are not the trained person's exact description. Keep the text to what the conditioning does not carry: the act, the pose, the contact, the light, the lens and the frame.

The same goes for the room. "Dark wood shelves, leather club chairs and rain on the tall windows" is atmosphere. One or two anchors are enough, and a long list competes with the act for the model's attention.

Length belongs to the model, not to the habit. MOSS's own template asks for 220 words or more, and that length should be visual specifics, not a detail dump. The short caption is what drew `a12284`, her most photorealistic picture: "zkc7 woman and zkb7 man fucking in missionary position in a dark wood library in front of a fireplace. a 35mm photograph with shallow depth of field."

The test is queued: the long scene and the short caption, same seed and same references, one change.

## The lessons in full

### The leg tangle, 6 December

The MOSS baseline asked for "her legs pinned wide and her hips tilted up to meet him" while he was "kneeling between the woman's legs". The picture came back with one leg folded through the other, in a pose a body cannot hold.

- One geometry per person, in the order the body holds it. If his knees are between her legs, say where her knees and feet are, and stop.
- Keep the act to one clause and the pose to another. "He kneels between her legs with the head of his cock at her entrance" and "her knees are up and open" is clearer than "pinned wide and hips tilted up".
- Length is not the fault. The act landed at 250 words. The tangle came from the stack of pose words, not the word count.

### MOSS, from its own guidance and her read

- The 220 to 320 words belongs to ComfyUI's prompt enhancer, which the template asks to expand a short prompt into that length. It is not a requirement of the model. `a12284`, the two-line caption and her most photorealistic picture, is the proof.
- Describe the finished image, not the request.
- CFG 3 for long prompts, raised for short ones.
- Its recommended negative includes `nsfw`. We drop that, because her pictures are nude by design, and keep quality and anatomy tags.
- She finds it exaggerates colour words. Keep colour words few and plain.
- **"Flushed" is one of them.** On 6 December the scene said "her skin flushed" and MOSS painted a red mask across both cheeks, in every arm, references included. The word, not the reference, did it.
- **Drop the clause, do not trade it for a sensation.** "Warm skin" describes a feeling, not anything a picture can show, and the model gets nothing from it. Name a visible fact, such as "a sheen of sweat", or leave the clause out.
- Its detail control is not portable. The PhotoDetail slider is a Krea 2 LoRA and cannot load on MOSS. The MOSS detail candidates are Famegrid Realism (`famegrid`), Better Nudes v3.0 (faces masked out of its training) and Wanderer's Sharp Details.

### The act words

- Each person's doing names the act, the point of contact and the geometry that shows it.
- "Notched against her entrance" and "burying himself inside her" hold. "Pushing in an inch" stops at the thigh. "One hand over the mouth" draws a hand.
- The same words on two seeds gave the same result, so the words carry it and the seed does not.

### Nothing that does not show

Her ruling of 6 December: "There is zero reason to ever describe anything that doesn't actually impact the visual thing." Her example: "It is 8:53 p.m. at night." A clock paints nothing. If the light matters, say the light: "lamplight", "the last of the daylight", "firelight from the left".

The same goes for sensations. "Her skin warm" is a feeling and paints nothing, and it was a lazy replacement for "flushed". Name a visible fact, "a sheen of sweat", or drop the clause.

The desk now checks the final prompt for clock times, sensations on skin and smells or tastes, and puts each finding on the receipt (`lib/visual-check.mjs`). The shot call's field descriptions carry the same rule when IG12 lands.
