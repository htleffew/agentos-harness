# The picture pipeline

The record for how the extension's pictures are worded, which model and adapter draws them, and what has been tested. It is the same record that lived in `C:\image-bench\results\desk\review`, moved here on 7 December 2026 so it sits with the shot call and the model profiles that use it.

The pictures, the models and the run logs stay on the machine at `C:\image-bench`. Nothing binary goes in this repo. `ASSETS.md` lists every path.

## Read in this order

1. `PLAN.md`, top block: where the work stands, what is queued, and the next five items.
2. `LORA-SUITE.md`: both test suites, every arm with its question, plan item, prior and read, the Krea and MOSS settings, and the community MOSS regional route.
3. `TEST-PLAN.md`: the order the tests run in and the gate every new arm passes.
4. `PROMPTING-NOTES.md`: how the words behave, P-1 to P-9, with where each rule is enforced.
5. `FAILURE-MODES.md`: every named way a picture or a test goes wrong, FM-1 to FM-23.
6. `MOSS-QUESTIONS.md` and `MOSS-PROFILE-PATCH.md`: what the MOSS draws answered, and the profile lines for its prompting rules.
7. `KREA-CONTROLS.md`: the Krea reference lock, the pose LoRA and the two-character composer.
8. `TLDR.md` and `WHAT-WORKS.md`: the one page of what is wrong, and the positive findings from the best picture.

## What each surface owns

- **The extension** (`src/image/`, this repo) writes the words: the shot call, the scene fields, the model profiles and the recipes.
- **The desk** (`C:\image-bench\desk`) draws them and runs the preflight gates. It is its own repo.
- **The bench** (`C:\image-bench\bench`, mirrored in `tools/image/`) tests models, LoRAs and adapters on fixed arms.
- **The pictures** (`C:\image-bench\results`) are evidence. `records.jsonl` holds the rating rows and stays beside them.

## The LePaire adaptation

Her call of 7 December: the extension holds this as it is, and a modified, adaptive version is built for Le Paire after this. That version would take the same practice and fit it to Le Paire's own app and data rules. Nothing has been built for it yet, and no Le Paire file has been changed.
