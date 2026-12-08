"""Write the MOSS-Image SNOFS training config for each character, from Ostris's own preset.

The preset is `extensions_built_in/diffusion_models/ui.tsx`, the block named "moss_image" (MOSS-Image SFT): quantize
convrot8, quantize_te convrot8, low_vram, flowmatch, guidance 3, timestep_type shift, and the vendor's CFG negative branch
with block 22 skipped, which the LoRA must not touch. Everything a preset does not set comes from the ai-toolkit default
job, the same values the Krea config used.

Smoke first: steps 20, one character, a new run name so a finished name can never make it save without training.

usage: make_configs_moss.py [--smoke] [--steps N]
"""
import sys
from pathlib import Path

HERE = Path(__file__).parent
SETS = HERE.parent / "krea_train_20261203"
TRAIN_OUT = HERE.parent / "moss_train_20261207"
TRIGGER = {"A": "zka7", "B": "zkb7", "C": "zkc7"}
MODEL = "C:/image-bench/ComfyUI/models/diffusion_models/moss_snofs_v1_sft_bf16.safetensors"
VAE = "C:/image-bench/ComfyUI/models/vae/flux2-vae.safetensors"

HEAD = """job: extension
config:
  name: {name}
  process:
  - type: diffusion_trainer
    training_folder: {train_out}/checkpoints
    device: cuda:0
    trigger_word: {trigger}
    network:
      type: lora
      linear: 32
      linear_alpha: 32
      network_kwargs:
        ignore_if_contains:
        - layers.22.
    save:
      dtype: float16
      save_every: {save_every}
      max_step_saves_to_keep: 8
      push_to_hub: false
    datasets:
"""

DATASET = """    - folder_path: {folder}
      caption_ext: txt
      cache_latents_to_disk: true
      resolution:
      - 512
      - 1024
      flip_x: false
      flip_y: false
"""

TAIL = """    train:
      batch_size: 1
      steps: {steps}
      gradient_accumulation: 1
      train_unet: true
      train_text_encoder: false
      gradient_checkpointing: true
      noise_scheduler: flowmatch
      optimizer: adamw8bit
      lr: 0.0001
      optimizer_params:
        weight_decay: 0.0001
      dtype: bf16
      timestep_type: shift
      cache_text_embeddings: true
      disable_sampling: true
    model:
      arch: moss_image
      name_or_path: {model}
      dtype: bf16
      te_dtype: bf16
      vae_dtype: bf16
      quantize: true
      qtype: convrot8
      quantize_te: true
      qtype_te: convrot8
      low_vram: true
      layer_offloading: true
      layer_offloading_transformer_percent: 0.75
      layer_offloading_text_encoder_percent: 1.0
      model_kwargs:
        vae_path: {vae}
        uncond_skip_layers:
        - 22
        edit: false
meta:
  name: {name}
  version: '1.0'
"""


def write_config(char, name, steps, save_every):
    entries = ""
    for sub in ("face", "body", "fresh", "round2", "round4"):
        folder = SETS / char / sub
        if not folder.exists():
            continue
        entries += DATASET.format(folder=folder.as_posix())
        if sub == "fresh":
            entries += "      num_repeats: 3\n"
    text = (HEAD.format(name=name, train_out=TRAIN_OUT.as_posix(), trigger=TRIGGER[char], save_every=save_every)
            + entries + TAIL.format(name=name, steps=steps, model=MODEL, vae=VAE))
    path = TRAIN_OUT / char / f"{name}.yaml"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return path


def main():
    smoke = "--smoke" in sys.argv
    steps = 20
    if "--steps" in sys.argv:
        steps = int(sys.argv[sys.argv.index("--steps") + 1])
    chars = "C" if smoke else "ABC"
    for char in chars:
        name = f"moss_snofs_{char}_20261207_smoke" if smoke else f"moss_snofs_{char}_20261207"
        path = write_config(char, name, steps if smoke else 2000, 20 if smoke else 250)
        print(path)


if __name__ == "__main__":
    main()
