"""API-format ComfyUI graphs for each IG2 model arm. Settings follow each model's card and ComfyUI template."""
import json
from math import gcd
from pathlib import Path

TEXT_ENCODERS = Path(r"C:\image-bench\ComfyUI\models\text_encoders")
# BFL's FLUX 3 prompt upsampler (gated repo black-forest-labs/flux-3-image-klein-comfy). Until it is installed, the stock
# Qwen3.5-9B (MOSS's encoder file) runs with BFL's published system prompts; the official file is used as soon as it exists.
FLUX_PUP = "qwen3.5_9b_flux3_prompt_upsampler_w4a8.safetensors"
FLUX_PUP_STANDIN = "qwen3.5_9b_int8_convrot.safetensors"
SYSTEM_PROMPTS = json.loads((Path(__file__).parent / "v2_system_prompts.json").read_text(encoding="utf-8"))
# Decoding from the ComfyUI templates' Generate Text nodes: greedy (top_k 1); presence penalty 1.5 for t2i and 0 for edits;
# repetition penalty 1.05 on the distilled templates. The MOSS prompt enhancer uses its template's sampled decoding.
UPSAMPLE = {
    "t2i": dict(system="flux_t2i", presence=1.5), "i2i": dict(system="flux_i2i", presence=0.0), "i2i_bbox": dict(system="flux_i2i_bbox", presence=0.0),
}


def flux_upsampler_file():
    return FLUX_PUP if (TEXT_ENCODERS / FLUX_PUP).exists() else FLUX_PUP_STANDIN


def flux_upsample_mode(mode):
    """The stand-in drops the box table in i2i_bbox mode (tested 26 November: it returned the paragraph only), so with the
    stand-in a box-form prompt goes to FLUX as written; the official upsampler gets it."""
    return None if mode == "i2i_bbox" and flux_upsampler_file() == FLUX_PUP_STANDIN else mode


def _canvas(w, h):
    k = gcd(w, h)
    return f"{w // k}:{h // k}"


def _flux_pup(g, imgs, request, mode, w, h, distilled):
    """Generate Text with BFL's system prompt; returns the caption link. A Preview Any node keeps the caption for the log."""
    u = UPSAMPLE[mode]
    g["pupclip"] = {"class_type": "CLIPLoader", "inputs": {"clip_name": flux_upsampler_file(), "type": "flux3", "device": "default"}}
    user = (f"TARGET CANVAS: {_canvas(w, h)}\n" if mode == "t2i" and w != h else "") + request
    inp = {"clip": ["pupclip", 0], "prompt": user, "max_length": 3584, "thinking": False, "use_default_template": True, "mtp": "off",
           "system_prompt": SYSTEM_PROMPTS[u["system"]], "sampling_mode": "on", "sampling_mode.temperature": 1.0, "sampling_mode.top_k": 1,
           "sampling_mode.top_p": 0.95, "sampling_mode.min_p": 0.0, "sampling_mode.repetition_penalty": 1.05 if distilled else 1.0,
           "sampling_mode.seed": 0, "sampling_mode.presence_penalty": u["presence"]}
    for i, ref in enumerate(imgs):
        inp[f"images.image{i + 1}"] = ref
    g["pup"] = {"class_type": "TextGenerateV2", "inputs": inp}
    g["pupview"] = {"class_type": "PreviewAny", "inputs": {"source": ["pup", 0]}}
    return ["pup", 0]


def _moss_pe(g, clip, request):
    """MOSS-Image's prompt enhancer from its ComfyUI template, on the model's own Qwen3.5-9B encoder."""
    g["pup"] = {"class_type": "TextGenerateV2", "inputs": {"clip": clip, "prompt": request, "max_length": 4096, "thinking": False, "use_default_template": True,
                "mtp": "auto", "system_prompt": SYSTEM_PROMPTS["moss_pe"], "sampling_mode": "on", "sampling_mode.temperature": 0.7, "sampling_mode.top_k": 64,
                "sampling_mode.top_p": 0.95, "sampling_mode.min_p": 0.05, "sampling_mode.repetition_penalty": 1.0, "sampling_mode.seed": 0,
                "sampling_mode.presence_penalty": 0.0}}
    g["pupview"] = {"class_type": "PreviewAny", "inputs": {"source": ["pup", 0]}}
    return ["pup", 0]

SETTINGS = {
    "zimage": dict(unet="z_image_bf16.safetensors", steps=50, cfg=4.0, sampler="res_multistep", scheduler="simple", shift=3.0),
    "zimage_turbo": dict(unet="z_image_turbo_int8_convrot.safetensors", steps=8, cfg=1.0, sampler="res_multistep", scheduler="simple", shift=3.0),
    "zimage_turbo_nvfp4": dict(unet="z_image_turbo_nvfp4.safetensors", steps=8, cfg=1.0, sampler="res_multistep", scheduler="simple", shift=3.0),
    "qwenedit": dict(unet="qwen_image_edit_2511_int8_convrot.safetensors", steps=40, cfg=4.0, sampler="euler", scheduler="simple", shift=3.1),
    "hidream": dict(ckpt="hidream_o1_image_bf16.safetensors", steps=50, cfg=5.0, sampler="dpmpp_2m_sde_gpu", noise_scale=8.0),
    "hidream_dev": dict(ckpt="hidream_o1_image_dev_fp8_scaled.safetensors", steps=28, cfg=1.0, noise_scale=7.6),
    "moss": dict(unet="moss_image_sft_int8_convrot.safetensors", te="qwen3.5_9b_int8_convrot.safetensors", steps=50, cfg=3.0, sampler="er_sde", scheduler="simple"),
    "flux3": dict(unet="flux3_image_klein_base_bf16_from_fp8r.safetensors", te="flux3_qwen3vl_4b_bf16_merged.safetensors", steps=50, cfg=3.5, sampler="euler", scheduler="simple", ref_mp=1.0),
    "flux3_distilled": dict(unet="flux3_image_klein_distilled_bf16_from_fp8r.safetensors", te="flux3_qwen3vl_4b_bf16_merged.safetensors", steps=15, cfg=1.0, sampler="er_sde", scheduler="simple", ref_mp=1.0),
    "moss_edit": dict(unet="moss_image_sft_int8_convrot.safetensors", te="qwen3.5_9b_int8_convrot.safetensors", lora="moss_image_edit_lora_rank_64_bf16.safetensors", steps=30, cfg=4.0, sampler="euler", scheduler="normal"),
    # Civitai fine-tune she downloaded (26 November): base mossSnofsPubE with moss_image_sft_lora_rank_512 merged, same tensors
    # as the MOSS SFT; MOSS's encoder and VAE, its USERGUIDE settings (50 steps, CFG 3, euler). The _edit arm adds the edit LoRA.
    "moss_snofs": dict(unet="moss_snofs_v1_sft_bf16.safetensors", te="qwen3.5_9b_int8_convrot.safetensors", steps=50, cfg=3.0, sampler="euler", scheduler="simple"),
    "moss_snofs_edit": dict(unet="moss_snofs_v1_sft_bf16.safetensors", te="qwen3.5_9b_int8_convrot.safetensors", lora="moss_image_edit_lora_rank_64_bf16.safetensors", steps=50, cfg=3.0, sampler="euler", scheduler="normal"),
}


def _save(g, img_ref, prefix):
    g["save"] = {"class_type": "SaveImage", "inputs": {"images": img_ref, "filename_prefix": prefix}}


def _loads(g, refs):
    out = []
    for i, r in enumerate(refs):
        g[f"ref{i}"] = {"class_type": "LoadImage", "inputs": {"image": r}}
        out.append([f"ref{i}", 0])
    return out


def _lora(g, model_ref, lora, strength):
    if not lora:
        return model_ref
    g["lora"] = {"class_type": "LoraLoaderModelOnly", "inputs": {"model": model_ref, "lora_name": lora, "strength_model": strength}}
    return ["lora", 0]


def build(arm, prompt, negative, seed, refs=(), width=1024, height=1024, prefix="ig2", lora=None, lora_strength=1.0, ref_mp=None, upsample=None, over=None,
          init=None, denoise=1.0):
    """upsample: FLUX 3 upsampler mode ("t2i", "i2i", "i2i_bbox") or "moss_pe" for MOSS text-only; over: setting overrides (v2 jobs).
    init and denoise (FLUX 3 only): img2img from that input image, VAE-encoded as the starting latent at its own size."""
    s = dict(SETTINGS[arm], **(over or {}))
    if ref_mp:
        s["ref_mp"] = ref_mp
    g = {}
    if arm.startswith("zimage"):
        g["unet"] = {"class_type": "UNETLoader", "inputs": {"unet_name": s["unet"], "weight_dtype": "default"}}
        g["clip"] = {"class_type": "CLIPLoader", "inputs": {"clip_name": "qwen_3_4b.safetensors", "type": "lumina2", "device": "default"}}
        g["vae"] = {"class_type": "VAELoader", "inputs": {"vae_name": "ae.safetensors"}}
        m = _lora(g, ["unet", 0], lora, lora_strength)
        g["ms"] = {"class_type": "ModelSamplingAuraFlow", "inputs": {"model": m, "shift": s["shift"]}}
        g["pos"] = {"class_type": "CLIPTextEncode", "inputs": {"clip": ["clip", 0], "text": prompt}}
        if s["cfg"] > 1:
            g["neg"] = {"class_type": "CLIPTextEncode", "inputs": {"clip": ["clip", 0], "text": negative}}
        else:
            g["neg"] = {"class_type": "ConditioningZeroOut", "inputs": {"conditioning": ["pos", 0]}}
        g["lat"] = {"class_type": "EmptySD3LatentImage", "inputs": {"width": width, "height": height, "batch_size": 1}}
        zm = ["ms", 0]
        if s.get("cfgnorm") and s["cfg"] > 1:  # Z-Image's cfg_normalization for realism; CFGNorm is the closest core node
            g["norm"] = {"class_type": "CFGNorm", "inputs": {"model": zm, "strength": 1.0}}
            zm = ["norm", 0]
        g["ks"] = {"class_type": "KSampler", "inputs": {"model": zm, "seed": seed, "steps": s["steps"], "cfg": s["cfg"], "sampler_name": s["sampler"], "scheduler": s["scheduler"], "positive": ["pos", 0], "negative": ["neg", 0], "latent_image": ["lat", 0], "denoise": 1.0}}
        g["dec"] = {"class_type": "VAEDecode", "inputs": {"samples": ["ks", 0], "vae": ["vae", 0]}}
    elif arm == "qwenedit":
        g["unet"] = {"class_type": "UNETLoader", "inputs": {"unet_name": s["unet"], "weight_dtype": "default"}}
        g["clip"] = {"class_type": "CLIPLoader", "inputs": {"clip_name": "qwen_2.5_vl_7b_fp8_scaled.safetensors", "type": "qwen_image", "device": "default"}}
        g["vae"] = {"class_type": "VAELoader", "inputs": {"vae_name": "qwen_image_vae.safetensors"}}
        m = _lora(g, ["unet", 0], lora, lora_strength)
        g["ms"] = {"class_type": "ModelSamplingAuraFlow", "inputs": {"model": m, "shift": s["shift"]}}
        g["norm"] = {"class_type": "CFGNorm", "inputs": {"model": ["ms", 0], "strength": 1.0}}
        imgs = _loads(g, refs[:3])
        for name, text in (("pos", prompt), ("neg", negative)):
            inp = {"clip": ["clip", 0], "prompt": text, "vae": ["vae", 0]}
            for i, ref in enumerate(imgs):
                inp[f"image{i + 1}"] = ref
            g[name + "_enc"] = {"class_type": "TextEncodeQwenImageEditPlus", "inputs": inp}
            g[name] = {"class_type": "FluxKontextMultiReferenceLatentMethod", "inputs": {"conditioning": [name + "_enc", 0], "reference_latents_method": "index_timestep_zero"}}
        g["lat"] = {"class_type": "EmptySD3LatentImage", "inputs": {"width": width, "height": height, "batch_size": 1}}
        g["ks"] = {"class_type": "KSampler", "inputs": {"model": ["norm", 0], "seed": seed, "steps": s["steps"], "cfg": s["cfg"], "sampler_name": s["sampler"], "scheduler": s["scheduler"], "positive": ["pos", 0], "negative": ["neg", 0], "latent_image": ["lat", 0], "denoise": 1.0}}
        g["dec"] = {"class_type": "VAEDecode", "inputs": {"samples": ["ks", 0], "vae": ["vae", 0]}}
    elif arm.startswith("hidream"):
        g["ckpt"] = {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": s["ckpt"]}}
        m = _lora(g, ["ckpt", 0], lora, lora_strength)
        if s.get("shift"):  # the maker's subject-driven runs use shift 1; ModelNoiseScale keeps the shift it receives
            g["shift"] = {"class_type": "ModelSamplingSD3", "inputs": {"model": m, "shift": s["shift"]}}
            m = ["shift", 0]
        g["ns"] = {"class_type": "ModelNoiseScale", "inputs": {"model": m, "noise_scale": s["noise_scale"]}}
        model_for_sampler = ["ns", 0]
        if arm == "hidream":
            g["seam"] = {"class_type": "HiDreamO1PatchSeamSmoothing", "inputs": {"model": ["ns", 0], "start_percent": 0.8, "end_percent": 1.0, "pattern": "single_shift", "passes": "ramp_2_4", "blend": "median", "strength": 1.0}}
            model_for_sampler = ["seam", 0]
            g["smp"] = {"class_type": "KSamplerSelect", "inputs": {"sampler_name": s["sampler"]}}
        else:
            g["smp"] = {"class_type": "SamplerLCM", "inputs": {"s_noise": 1.0, "s_noise_end": 1.0, "noise_clip_std": 2.5}}
        g["pos0"] = {"class_type": "CLIPTextEncode", "inputs": {"clip": ["ckpt", 1], "text": prompt}}
        g["neg0"] = {"class_type": "CLIPTextEncode", "inputs": {"clip": ["ckpt", 1], "text": negative if s["cfg"] > 1 else ""}}
        imgs = _loads(g, refs)
        if imgs:
            inp = {"positive": ["pos0", 0], "negative": ["neg0", 0]}
            for i, ref in enumerate(imgs):
                inp[f"images.image_{i + 1}"] = ref
            g["refs"] = {"class_type": "HiDreamO1ReferenceImages", "inputs": inp}
            pos, neg = ["refs", 0], ["refs", 1]
        else:
            pos, neg = ["pos0", 0], ["neg0", 0]
        g["sched"] = {"class_type": "BasicScheduler", "inputs": {"model": ["ns", 0], "scheduler": "normal", "steps": s["steps"], "denoise": 1.0}}
        g["lat"] = {"class_type": "EmptyHiDreamO1LatentImage", "inputs": {"width": width, "height": height, "batch_size": 1}}
        g["ks"] = {"class_type": "SamplerCustom", "inputs": {"model": model_for_sampler, "add_noise": True, "noise_seed": seed, "cfg": s["cfg"], "positive": pos, "negative": neg, "sampler": ["smp", 0], "sigmas": ["sched", 0], "latent_image": ["lat", 0]}}
        g["dec"] = {"class_type": "VAEDecode", "inputs": {"samples": ["ks", 0], "vae": ["ckpt", 2]}}
    elif arm.startswith("flux3"):
        # ComfyUI's FLUX 3 Image Klein templates: references go to both prompts through Set Reference Multi Latent.
        g["unet"] = {"class_type": "UNETLoader", "inputs": {"unet_name": s["unet"], "weight_dtype": "default"}}
        g["clip"] = {"class_type": "CLIPLoader", "inputs": {"clip_name": s["te"], "type": "flux3", "device": "default"}}
        g["vae"] = {"class_type": "VAELoader", "inputs": {"vae_name": "flux2-vae.safetensors"}}
        m = _lora(g, ["unet", 0], lora, lora_strength)
        imgs = _loads(g, refs)
        if init:
            g["init"] = {"class_type": "LoadImage", "inputs": {"image": init}}
        upsample = flux_upsample_mode(upsample) if upsample else None
        pup_imgs = imgs + ([["init", 0]] if init else [])  # the upsampler sees the picture it describes
        text = _flux_pup(g, pup_imgs, prompt, upsample, width, height, arm == "flux3_distilled") if upsample else prompt
        g["pos0"] = {"class_type": "CLIPTextEncode", "inputs": {"clip": ["clip", 0], "text": text}}
        g["neg0"] = {"class_type": "CLIPTextEncode", "inputs": {"clip": ["clip", 0], "text": negative if s["cfg"] > 1 else ""}}
        if imgs:
            inp = {"positive": ["pos0", 0], "negative": ["neg0", 0], "vae": ["vae", 0], "resolution": "resize", "resolution.megapixels": s["ref_mp"]}
            for i, ref in enumerate(imgs):
                inp[f"images.image{i}"] = ref
            g["refs"] = {"class_type": "ReferenceMultiLatent", "inputs": inp}
            pos, neg = ["refs", 0], ["refs", 1]
        else:
            pos, neg = ["pos0", 0], ["neg0", 0]
        if init:
            g["lat"] = {"class_type": "VAEEncode", "inputs": {"pixels": ["init", 0], "vae": ["vae", 0]}}
        else:
            g["lat"] = {"class_type": "EmptyFlux2LatentImage", "inputs": {"width": width, "height": height, "batch_size": 1}}
        g["ks"] = {"class_type": "KSampler", "inputs": {"model": m, "seed": seed, "steps": s["steps"], "cfg": s["cfg"], "sampler_name": s["sampler"], "scheduler": s["scheduler"], "positive": pos, "negative": neg, "latent_image": ["lat", 0], "denoise": denoise}}
        g["dec"] = {"class_type": "VAEDecode", "inputs": {"samples": ["ks", 0], "vae": ["vae", 0]}}
    elif arm.startswith("moss"):
        g["unet"] = {"class_type": "UNETLoader", "inputs": {"unet_name": s["unet"], "weight_dtype": "default"}}
        g["clip"] = {"class_type": "CLIPLoader", "inputs": {"clip_name": s["te"], "type": "moss_image", "device": "default"}}
        g["vae"] = {"class_type": "VAELoader", "inputs": {"vae_name": "flux2-vae_small.safetensors"}}
        m = ["unet", 0]
        if arm.endswith("_edit"):  # moss_edit, moss_snofs_edit
            g["elora"] = {"class_type": "LoraLoaderModelOnly", "inputs": {"model": m, "lora_name": s["lora"], "strength_model": 1.0}}
            m = ["elora", 0]
        m = _lora(g, m, lora, lora_strength)
        g["slg"] = {"class_type": "SkipLayerGuidanceDiTSimple", "inputs": {"model": m, "double_layers": "", "single_layers": "22", "start_percent": 0.0, "end_percent": 1.0 if arm.endswith("_edit") else 0.5}}
        imgs = _loads(g, refs[:4])
        if arm.endswith("_edit"):
            for i, ref in enumerate(imgs):
                g[f"rs{i}"] = {"class_type": "ImageScaleToTotalPixels", "inputs": {"image": ref, "upscale_method": "lanczos", "megapixels": s.get("ref_mp", 1.0), "resolution_steps": 16}}
            for name, text in (("pos", prompt), ("neg", negative)):
                inp = {"clip": ["clip", 0], "prompt": text, "vae": ["vae", 0], "edit_format": "Moss-Image-Edit", "image_strength": 1.0}
                for i in range(len(imgs)):
                    inp[f"images.image_{i}"] = [f"rs{i}", 0]
                g[name] = {"class_type": "TextEncodeMOSSImageEdit", "inputs": inp}
        else:
            text = _moss_pe(g, ["clip", 0], prompt) if upsample == "moss_pe" else prompt
            g["pos"] = {"class_type": "CLIPTextEncode", "inputs": {"clip": ["clip", 0], "text": text}}
            g["neg"] = {"class_type": "CLIPTextEncode", "inputs": {"clip": ["clip", 0], "text": negative}}
        g["lat"] = {"class_type": "EmptyFlux2LatentImage", "inputs": {"width": width, "height": height, "batch_size": 1}}
        g["ks"] = {"class_type": "KSampler", "inputs": {"model": ["slg", 0], "seed": seed, "steps": s["steps"], "cfg": s["cfg"], "sampler_name": s["sampler"], "scheduler": s["scheduler"], "positive": ["pos", 0], "negative": ["neg", 0], "latent_image": ["lat", 0], "denoise": 1.0}}
        g["dec"] = {"class_type": "VAEDecode", "inputs": {"samples": ["ks", 0], "vae": ["vae", 0]}}
    else:
        raise ValueError(arm)
    _save(g, ["dec", 0], prefix)
    return g


def settings_text(arm, over=None):
    s = dict(SETTINGS[arm], **(over or {}))
    return ", ".join(f"{k}={v}" for k, v in s.items())
