# What stays on the machine

No picture, LoRA, checkpoint or model file goes in this repo. These are the paths the docs and the scripts name.

| Kind | Path | Notes |
| --- | --- | --- |
| The desk | `C:\image-bench\desk` | Its own git repo. Draws pictures, runs the preflight gates. |
| The bench | `C:\image-bench\bench` | Mirrored in `tools/image/`. Runs the test arms. |
| ComfyUI | `C:\image-bench\ComfyUI` | The renderer, its models and the custom nodes. |
| MOSS checkpoint | `C:\image-bench\ComfyUI\models\diffusion_models\moss_snofs_v1_sft_bf16.safetensors` | 10.1 GB, the look she rates best. |
| MOSS text encoder | `C:\image-bench\ComfyUI\models\text_encoders\qwen3.5_9b_int8_convrot.safetensors` | 9.7 GB. The trainer keeps a copy under `ai-toolkit\models`. |
| MOSS VAE | `C:\image-bench\ComfyUI\models\vae\flux2-vae_small.safetensors` | Used by the bench graph. |
| MOSS adapter LoRAs | `C:\image-bench\ComfyUI\models\loras\moss\` and `anatomy\moss_bwc_v1.safetensors` | The toolkit table in `PLAN.md` gives each starting weight and trigger. |
| Krea models | `C:\image-bench\ComfyUI\models\diffusion_models\krea2_raw_int8_convrot.safetensors`, `krea2_turbo_int8_convrot.safetensors` | Train on Raw, run on Turbo. |
| Character LoRAs | `C:\image-bench\results\bakeoff\krea_train_20261203\checkpoints\` and `...\moss_train_20261207\checkpoints\` | The bench copies each file into `models\loras\krea_char` or `moss_char` before a draw. |
| Training sets | `C:\image-bench\results\bakeoff\krea_train_20261203\<A, B, C>\` | `face`, `body`, `fresh`, `round2`, `round4`, each with captions. |
| Pictures and logs | `C:\image-bench\results\bakeoff\` and `C:\image-bench\results\desk\` | Every arm's PNG and `runs.jsonl`, and the desk's jobs. |
| The rating rows | `C:\image-bench\results\desk\review\records.jsonl` | The source for `INDEX.md`. |
| The regional node | `C:\image-bench\ComfyUI\custom_nodes\Multi-LoRA-Regional-Node` | Generation3dX, MIT, at `d704794`. Keeps two character LoRAs in their own boxes. |

The trainer is `C:\image-bench\ai-toolkit` with its own virtual environment, and the bench runs on `C:\image-bench\ComfyUI\.venv`.

If a path moves, change it here and in the script that names it, in the same commit.
