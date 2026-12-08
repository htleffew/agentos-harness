# Playstyle presets

One tap sets the four parts of a story together: how fast new things start, how lively the world is, whether dice settle risky actions, and the voice the replies use. Five presets cover the common ways to play, and every setting a preset touches keeps its own page for fine-tuning.

## What it does

### The five presets

- **Everyday Drama** is the default, with a grounded story, people who move on their own, natural pacing and dice off.
- **Adventure / RPG** turns dice and stat sheets on, keeps the world lively, and lets more complications start in each reply.
- **Slow-Burn Tension** applies the slow-burn-noir style bundle, holds scenes open on purpose, and slows story events.
- **Wild & Unpredictable** sets liveliness to Wild, adds more sparks and scene pulls, and allows up to three new things in a reply.
- **Minimalist** turns the living world, story events and dice off, and keeps memory and the stock phrase screen.

Each card carries **Choose this** until you apply it, then reads **Applied**. Applying a preset writes the pace, the per-reply cap, the living world mode, the dice switch and the writing voice for the open chat, and a line under the cards names what changed.

**Run the setup wizard again** reopens the five-step sheet. It offers catch-up when replies are not saved yet, asks you to pick a preset, asks about dice, asks whether to keep the writing voice, and offers a goal or a starter tracker. The wizard runs in code.

### Changing the details

Anything a preset sets stays editable on its own page. [Story controls, Story pacing](page:set-rules) holds the pace and the per-reply cap. [Living World](page:living-world) holds liveliness and the mode. [Dice & Stats](page:dice-stats) holds the dice switch. [Story controls, Style & Rules](page:style) holds the style bundles and the writing voice.

## Model calls and cost

Applying a preset and running the wizard make no model call. The catch-up step in the wizard starts the same background job as [Setup, Memory](page:memory), and that job can cost money on a paid route. Dice and the living world add one check before the reply when they are on; with both on, they share that check.

## Why it works this way

- A preset gives a working combination in one tap, so someone new to the extension does not have to learn six settings first.
- A preset writes only its own layer values, so a style bundle you picked elsewhere stays where you put it.
- No preset turns on narrator stance or writes your persona's words, so your choices stay yours.
