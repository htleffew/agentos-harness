# The picture test tools

The scripts that draw and check the test arms, moved here on 7 December 2026 with the record in `docs/image/`. They run from `C:\image-bench\bench` because they name the models, the outputs and the ComfyUI server by absolute path. This folder is the source copy; the bench copy is what the current queue runs.

## What each file is

- `lora_suite.py`: the 14 Krea arms. Krea 2 Turbo at 8 steps and CFG 1, the character LoRAs at 1.0, the pair on `021595`'s saved recipe.
- `lora_suite_moss.py`: the 22 MOSS arms. MOSS SNOFS at 50 steps and CFG 3, the character LoRAs, the anatomy, penetration, POV and finish adapters, and the two regional pair arms.
- `suite_rows.py`: writes every arm's prompt and settings to `C:\image-bench\results\bakeoff\suite_rows\krea.json` and `moss.json`, so the check runs on the exact prompts that draw.
- `check-suite.mjs`: the gate. It reads the arch from the training config and refuses an arm on the wrong base, a missing trigger, a wrong strength, or an arm with no question, plan, prior or read. Run it from `C:\image-bench\desk` because it imports `lib/visual-check.mjs` there.
- `graphs.py` and `run.py`: the graph builder and the ComfyUI client the suites use.
- `make_configs_moss.py`: writes the MOSS training configs from the trainer's own preset.
- `moss-chain.ps1`: finishes the Krea run, then trains A, B and C on MOSS.
- `suite-chain.ps1`: waits for the training, re-checks both suites, then draws the MOSS arms and the Krea arms.
- `test_regional_graph.py`: a one-step probe for the regional pair graph. It proves the community node loads and saves before the real LoRAs exist.
- `configs/`: the three MOSS configs and the three Krea configs, exactly as the runs used them.
- `workflows/021595-pair.json`: the saved job for the pair she called the best picture, with its graph and settings.

## The check, by hand

```
cd C:\image-bench\desk
$env:SUITE_JSON='C:/image-bench/results/bakeoff/suite_rows/moss.json'
$env:TRAIN_CONFIG='C:/image-bench/results/bakeoff/moss_train_20261207/A/moss_snofs_A_20261207.yaml'
node tools/check-suite.mjs
```

The Krea check uses `suite_rows/krea.json` and `krea_train_20261203/A/config-v5.yaml`. Each prints a count and exits non-zero when an arm fails.

## Before changing a script here

The copy in `C:\image-bench\bench` is what runs. Change this copy, copy it over, and say so in the commit, so the two never drift.

## The comparison rounds

`suite_rounds.py` writes four rounds into `C:\image-bench\results\desk\pair-rounds`: the MOSS suite against its controls, the Krea suite against its controls, and Krea against MOSS twice, once for likeness and once for the photograph. The portal opens one job per round and shows a pair once both pictures exist.
