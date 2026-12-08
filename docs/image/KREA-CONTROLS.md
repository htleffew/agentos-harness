# The Krea and Z-Image controls we own, and how they wire

<!-- Canonical copy in the extension repo. The live pictures, the rating rows and the run logs stay in C:\image-bench; see docs/image/ASSETS.md. -->

Read 6 December from the custom nodes and `bench/untested.py`. This is the answer to "we own these and never used them".

## Krea2ReferenceLock and Krea2ReferenceLockMulti

**File:** `C:\image-bench\ComfyUI\custom_nodes\comfyui-krea2-regional-multilora\krea2_reference_lock.py`.

**What it is:** a post-CFG sampler hook, not a ControlNet. It VAE-encodes the reference, builds a mold inside a box, and each step pulls the predicted clean latent toward it. It returns a MODEL, so it goes between the model loader and the KSampler.

**Inputs:** `model`, `vae`, `reference_image`, `strength` (default 0.30), `start_percent` (0), `end_percent` (0.60), `feather` (0.06), `canvas_width`, `canvas_height`. Optional `bboxes`, `box_index`, or manual `box_x0/y0/x1/y1`.

**Range from the tooltip:** 0.2 to 0.4 is a strong anchor that still integrates; 0.7 and up approaches a paste; ending around 0.5 to 0.7 locks identity early and lets the model blend seams and lighting.

**The single node works with no boxes**, using the whole frame. **The Multi node does not:** every reference without a matching box is skipped, and with no boxes it does nothing. A box index past the list falls back to the full frame, which locks the whole picture.

**Box formats it accepts:** `{x,y,width,height}`, `{x,y,w,h}`, `{x0,y0,x1,y1}`, or `[x0,y0,x1,y1]`. Coordinates above 1.0 are treated as pixels and divided by the canvas size.

## krea2_turbo_openpose_controlnet.safetensors

**It is a LoRA, not a ControlNet.** The header is `diffusion_model.blocks.*.lora_A/lora_B`, `ai-toolkit 0.10.22`, `ss_base_model_version: krea2`, which is why `ControlNetLoader` and `DiffControlNetLoader` list nothing.

**Working graph:** `bench/untested.py`, `krea_pose_graph`, lines 748 to 769.

1. `LoraLoaderModelOnly` with the file at `strength_model` 0.9.
2. `Krea2OstrisEditModelPatch` with `kv_cache: True`, fed by the Krea 2 Turbo UNET and the Krea CLIP.
3. The skeleton goes `LoadImage`, `FluxKontextImageScale`, `TextEncodeKrea2OstrisEdit` on `image1`, then `FluxKontextMultiReferenceLatentMethod` with `index_timestep_zero`.
4. 10 steps, CFG 1, euler, simple.

**Loaded as a plain LoRA without the Ostris patch and the reference latent, the skeleton never reaches the model.** Loaded through a ControlNet loader, it is invisible. Those two are the likely source of the artifacts a previous agent saw.

The Z-Image ControlNet is different: `Z-Image-Fun-Controlnet-Union-2.1.safetensors` in `models/model_patches`, loaded by `ModelPatchLoader` and applied by `ZImageFunControlnet` at `strength` 0.9 (the creator's range is 0.65 to 1.0). That is the route `untU10` used and won 6 of 8 with.

## ZImageTwoCharacterComposer

**File:** `C:\image-bench\ComfyUI\custom_nodes\comfyui-zimage-two-character-composer\composer.py`, with `regions.py` and `prompting.py`.

**Identity is LoRA only.** The per-character inputs are a prompt, a LoRA, a strength and a trigger. There is no image socket, so it cannot carry a reference photograph.

**Boxes:** the `boxes` string is used only when `direction` is `Free boxes`, in percent as `x, y, w, h; x, y, w, h`, top-left origin, overlap allowed with Character 1 winning. Left/Right and Top/Bottom use `character_1_percent` and ignore the string.

**Masks:** optional `character_1_mask` and `character_2_mask` replace that character's region, resized to the latent grid.

**It requires native Z-Image Turbo** (`image_model: lumina2`, `dim: 3840`) and a 16-channel latent. Any other model raises.

## What this changes

- The Krea pose control is a real route and it is not a ControlNet: one LoRA, the Ostris patch, and the skeleton as a reference latent at 0.9.
- Krea has an identity reference that needs no LoRA: the Reference Lock at 0.3, ending at 0.6, inside a box.
- The two-character composer is a LoRA route only, and only on Z-Image.
