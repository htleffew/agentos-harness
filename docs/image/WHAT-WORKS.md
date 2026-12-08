# What the best picture shows

<!-- Canonical copy in the extension repo. The live pictures, the rating rows and the run logs stay in C:\image-bench; see docs/image/ASSETS.md. -->

`20261206-021595_scene.png` is the best picture so far on all three axes she named: realistic adult physical activity, likeness for both characters, and good expressions for both. It is the base draw of the Krea pair, before either face step.

Its facts: Krea 2 Turbo, 7 LoRAs, 1344 x 1024, seed 1645728472, 8 steps at CFG 1. Both character LoRAs and both anatomy adapters sit in their own zones. Insightface found both heads, so both face patches landed on a face. The doing words read "kneeling between the woman's legs, cock notched against her entrance" and "lying on the rug, legs pinned wide".

Six things it shows.

## 1. The doing words carry the act

Three adult sets, three different results, and the difference sits in each person's doing words.

| Set | Each person's doing words | What the act looks like |
| --- | --- | --- |
| `021595` | cock notched against her entrance; legs pinned wide | contact at the entrance, held for the whole picture |
| `772169` | pushing in an inch; taking the head of his cock | the head at the vulva |
| `a12e38` | one hand over the mouth, the other cupping her breast; wrists held above her head | hands and thighs, no penetration |

When the doing words name the act and the point of contact, the picture holds them. When they name a hand and a wrist, the picture draws a hand and a wrist, whatever the shared action says.

The control already exists in the corpus. `772169` and `df135b` use the same doing words on two seeds, 335934454 and 1092422428, and both stop at her thigh. `021595` and `0ed94f` both name the contact and both hold it, with `0ed94f` breaking at the anatomy when his hand takes the shaft. The words decide it, and the seed does not.

## 2. The base draw can be the best file

She picked the scene over the final, and the final has the better likeness. The repair buys likeness and pays for it with expression, and here the base was already good enough that the trade was a loss.

## 3. The frame is not the cause

The picture is head to knees on a landscape frame, and it holds the act. The knee-up rule and the landscape size change the composition. They do not remove the act. My earlier reading put too much weight on them.

## 4. The model decides how much of the words render

The same words, the same seed and the same "Close-up portrait" framing, drawn by two models at 768 x 1344: MOSS (`8ddfec`) shows him kneeling between her legs with the contact visible, and Juggernaut (`aaae91`) shows him upright beside her with no contact at all. The words were identical.

So the doing words are necessary and the model decides how much of them lands. The Krea pair is the one workflow that held the act, both likenesses and both expressions together, and it has done that once.

## 5. The MOSS look is the best we have, and it has no identity

`20261206-a12284` is the baseline arm of an adult set: MOSS-Image with SNOFS, drawn from the words alone, with no LoRA and no photo. She called it the most photorealistic picture in every respect, with the best framing, and named two faults: the point of view, and no likeness for C.

That is a different finding from a failed arm. The arm is a measurement, and the measurement says the SNOFS process is the look she wants. The missing identity is the gap to close, not a property to keep.

## 6. The chat shows the final file, and the best file is third

`/api/desk/picture/<job>` serves `files[0]`. A Krea pair lists `face2` first and `scene` third. So the picture in the chat is the most repaired one, and the file she rates best is the third tile on the page.

## What to change, in order

1. In an adult scene, have the shot call write each person's doing as the act and the point of contact, in the same words the picture should show. This is the largest lever we have found.
2. Test the SNOFS process for identity, because its look is the best we have. Keep the Krea pair as the adult workflow until MOSS takes a face and a body, then switch if it holds.
3. Keep the base file as the reference for the scene in every judgement, and let her mark the file she prefers. The record already holds all three.
4. Show the file she prefers in the chat. Until a check can read the base, the simplest rule is to keep all three and let her pick, then have the chat show the pick.
5. Treat a face step as a repair that has to earn its place. When the base faces already match, the step can only calm them.
