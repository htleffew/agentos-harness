# TLDR

<!-- Canonical copy in the extension repo. The live pictures, the rating rows and the run logs stay in C:\image-bench; see docs/image/ASSETS.md. -->

## The through line

Each step of the pipeline is judged on one axis. The words are built for the act. The face repair is built for the face. Nothing judges the finished picture across both, so a fix at one step undoes the other. That is the loop she described, and it shows up in every set we opened.

## What is wrong

1. **The act is lost in the words, before the draw.** When each person's doing names a hand or a wrist, the picture draws a hand or a wrist, whatever the shared action says. FM-1.
2. **The repair buys likeness with expression.** The identity edit rebuilds a face from the reference photo, and the face comes back calmer. FM-10. On a base that already holds both faces, the trade is a loss. FM-14.
3. **When the head finder falls back, the repair misses the face or copies the reference.** The fallback boxes assume a portrait. Two of fourteen Krea pair jobs fell back. FM-3, FM-4, FM-5.
4. **The chat shows the final file.** `/api/desk/picture/<job>` serves `files[0]`, which is the last repair. The file she rates best is the third. FM-14.
5. **A comparison set is not grouped in the portal.** The page shows a job's three chain files and leaves its nine or ten arms elsewhere. FM-7, FM-13.
6. **The best-looking process has no identity.** The MOSS and SNOFS look is the most photoreal in the record, and that arm carries no LoRA, so C has no likeness there. The arm is a measurement, and the process behind it is a candidate whose identity is missing.

## The POV target

A point of view picture is what her persona sees, with her own body still in the frame: her chest, belly and thighs at the bottom, the other person above her, her face out of frame. Her example is `20261206-a12284`, which is the man's view. A picture that removes the persona is not the target.

## What to fix, in order

1. **Shot call.** In an adult scene, each person's doing names the act, the point of contact and the geometry that shows it. This is the largest lever we have found.
2. **Face repair.** Make it earn its place, and keep the expression the scene had. A repair that raises likeness and lowers the scene is a regression.
3. **Her pick.** Keep all three files, let her mark the one she prefers, and show that file in the chat.
4. **Identity on the best-looking process.** Give MOSS and SNOFS a face route, by edit with her photos or by a MOSS LoRA per character.
5. **Code.** The fallback boxes in `lib/krea-people.mjs:233`. The persona match by name (fixed at `f319a033`). The set grouping in the portal.

## What is clear

- The three adult sets order exactly by their doing words. `021595` names the contact and holds it. `772169` names "an inch" and stops at the vulva. `a12e38` names a hand and a wrist and draws a hand and a wrist.
- The repair calms the faces in every set where it landed. `021595` is the clearest: she picked the base over the final, and the final has the better likeness.
- The frame is not the cause. `021595` is head to knees on a landscape frame and holds the act.
- She weighs expression above the last measure of likeness.

## What is still open

1. **No model has held all three twice.** The Krea pair held the act, both likenesses and both expressions once, on `021595`. Juggernaut lost the act on one set with the words and framing held still, and held it on another. The model is a real variable and one good result is not a rule.
2. **No way to judge a base face without a vision check.** Skipping the repair when the base already holds needs a reader for the base, which does not exist yet.
3. **Whether the repair can keep the expression.** The candidates are the reference strength, the denoise and the patch words. None has been tried.
4. **First person from C is untested live.** The persona match is fixed. No first person picture with C present has been drawn since.

## What the corpus already settled

The doing words have their control. `772169` and `df135b` hold the same words across two seeds and give the same weak act. `021595` and `0ed94f` both name the contact and both hold it. That question is answered, and it needs no new draws.

## The count

17 rows across 5 comparison sets and 7 jobs, out of 40 sets in the desk. Most sets are unlabeled, so the ranking of levers rests on the sets she has looked at closely.
