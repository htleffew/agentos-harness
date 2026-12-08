"""The MOSS suite: the tests the MOSS route needs, each with the conditioning its question needs.

Every arm runs on `moss_snofs_v1_sft_bf16` at 50 steps and CFG 3, the checkpoint and settings that drew a12284, with the
character LoRAs trained on this same checkpoint and no reference pictures, which is the route the LoRAs exist to replace.
The anatomy, penetration and POV adapters are the MOSS builds from the toolkit table, one per arm, so a change sits on one
thing and has a drawn control beside it.

The shared prompts are imported from `lora_suite.py`, so the Krea and MOSS suites draw the same words on the same seed and
the same size. The base is the only difference, which is what makes the comparison fair.

Creator keywords are in the arms that need them: `famegrid` opens the Famegrid arm, and `p3n15` sits at the genital clause
of the MOSS Diverse Penis arm. The global adapters load before the character LoRAs, which is the order 021595's saved graph
uses.

usage: lora_suite_moss.py [arm ...]      (default all)   run with ComfyUI's python
Writes results/bakeoff/lora_suite_moss_20261207/<arm>.png and one runs.jsonl row per arm.
"""
import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import graphs  # noqa: E402
from run import run_graph  # noqa: E402
from lora_suite import ACT, FEMALE_BODY, LIBRARY, anchor_for, expression_for  # noqa: E402

ROOT = Path(r"C:\image-bench")
OUT = ROOT / "results" / "bakeoff" / "lora_suite_moss_20261207"
TRAIN = ROOT / "results" / "bakeoff" / "moss_train_20261207"
COMFY = ROOT / "ComfyUI"
SEED = 1645728472
RUN = "moss_snofs_{c}_20261207"
NEGATIVE = "worst quality, bad anatomy, bad hands, extra limbs, watermark, jpeg artifacts, blurry, low resolution"

POV = ("Seen from her own eyes, looking down her own body: zkc7 woman's breasts, belly and thighs fill the lower "
       "half of the picture, her hands at her sides and her feet at the bottom of the frame, and above her zkb7 man "
       "leans over her, his face and shoulders close and sharp, her face out of frame, in a dark wood library lit by "
       "firelight. " + FEMALE_BODY)
LONG = anchor_for("C").replace(
    "in a plain room with soft window daylight",
    "in a small stone-walled chamber with a narrow window on the left and a low wooden bench behind her, the stone in "
    "muted brown and grey with one dark beam across the top of the frame, her long wavy hair worn loose and falling "
    "over one shoulder, her chin level and her eyes on the camera, the daylight from the window soft and cool on the "
    "side of her body nearest the glass and falling away across the room, the flagged floor pale under her feet and "
    "darker at the wall, a shallow depth of field that keeps her sharp from head to feet and lets the bench and the "
    "wall soften, a 35 mm photograph at eye level, natural colour, visible pores and fine hair, nothing in the frame "
    "but her, the bench and the room")


def is_character(name):
    return name in ("A", "B", "C") or ":" in name


def regional_pair_graph(prompt, seed, w, h, prefix, lora_b, lora_c):
    """Two character LoRAs kept to their own boxes by the community MOSS regional node (Generation3dX), the route the
    MOSS community uses for two characters. Model and sampler settings match `moss_snofs`."""
    elements = {"__value__": [
        {"bbox": [0, 0, 1000, 500], "desc": "zkb7 man, nude"},
        {"bbox": [0, 500, 1000, 1000], "desc": "zkc7 woman, nude"}]}
    g = {
        "unet": {"class_type": "UNETLoader", "inputs": {"unet_name": "moss_snofs_v1_sft_bf16.safetensors", "weight_dtype": "default"}},
        "clip": {"class_type": "CLIPLoader", "inputs": {"clip_name": "qwen3.5_9b_int8_convrot.safetensors", "type": "moss_image", "device": "default"}},
        "vae": {"class_type": "VAELoader", "inputs": {"vae_name": "flux2-vae_small.safetensors"}},
        "cond": {"class_type": "RegionalLayoutEncode", "inputs": {"clip": ["clip", 0], "prompt": prompt,
                                                                  "elements": elements,
                                                                  "width": w, "height": h, "character_boxes": "1, 2"}},
        "neg": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["clip", 0], "text": NEGATIVE}},
        "reg1": {"class_type": "MOSSImageRegionLoRA", "inputs": {"box": 1, "lora_name": lora_b, "strength": 1.0}},
        "reg2": {"class_type": "MOSSImageRegionLoRA", "inputs": {"box": 2, "lora_name": lora_c, "strength": 1.0}},
        "regional": {"class_type": "MOSSImageRegionalLoRA",
                     "inputs": {"model": ["unet", 0], "elements": elements,
                                "regions.region0": ["reg1", 0], "regions.region1": ["reg2", 0],
                                "seam_feather": 0.05, "lora_on_text": False}},
        "slg": {"class_type": "SkipLayerGuidanceDiTSimple",
                "inputs": {"model": ["regional", 0], "double_layers": "", "single_layers": "22",
                           "start_percent": 0.0, "end_percent": 0.5}},
        "lat": {"class_type": "EmptyFlux2LatentImage", "inputs": {"width": w, "height": h, "batch_size": 1}},
        "ks": {"class_type": "KSampler", "inputs": {"model": ["slg", 0], "seed": seed, "steps": 50, "cfg": 3.0,
                                                    "sampler_name": "euler", "scheduler": "simple",
                                                    "positive": ["cond", 0], "negative": ["neg", 0],
                                                    "latent_image": ["lat", 0], "denoise": 1.0}},
        "dec": {"class_type": "VAEDecode", "inputs": {"samples": ["ks", 0], "vae": ["vae", 0]}},
    }
    g["save"] = {"class_type": "SaveImage", "inputs": {"images": ["dec", 0], "filename_prefix": prefix}}
    return g


def stage(letter, step):
    stem = RUN.format(c=letter)
    source = TRAIN / "checkpoints" / stem / (f"{stem}.safetensors" if step == "final" else f"{stem}_{int(step):09d}.safetensors")
    if not source.exists():
        raise SystemExit(f"missing LoRA: {source}")
    target = COMFY / "models" / "loras" / "moss_char" / (f"{stem}.safetensors" if step == "final" else f"{stem}_{int(step):09d}.safetensors")
    target.parent.mkdir(parents=True, exist_ok=True)
    if not target.exists() or target.stat().st_size != source.stat().st_size:
        shutil.copyfile(source, target)
    return f"moss_char\\{target.name}"


ARMS = [
    # The solo anchors, judged on likeness first.
    {"id": "anchor-A", "loras": [("A", 1.0)], "w": 1024, "h": 1344, "prompt": anchor_for("A"),
     "question": "Is this A, alone, from his MOSS LoRA and the words only?",
     "plan": "The LoRA route on MOSS, her call of 7 December",
     "prior": "A MOSS character LoRA has never existed. The Krea LoRAs hold their person; MOSS holds the look she rates best (a12284).",
     "read": "The face against his photo, the body, and the MOSS finish on a person."},
    {"id": "anchor-B", "loras": [("B", 1.0)], "w": 1024, "h": 1344, "prompt": anchor_for("B"),
     "question": "Is this B, alone, from his MOSS LoRA and the words only?",
     "plan": "The LoRA route on MOSS, her call of 7 December",
     "prior": "The same, on the corrected captions.",
     "read": "The face against his photo, the body, and the MOSS finish."},
    {"id": "anchor-C", "loras": [("C", 1.0)], "w": 1024, "h": 1344, "prompt": anchor_for("C"),
     "question": "Is this C, alone, from her MOSS LoRA and the words only?",
     "plan": "The LoRA route on MOSS, her call of 7 December",
     "prior": "a12284 drew her from words on MOSS with no likeness. The LoRA is the missing half.",
     "read": "The face, the hair, the body, and whether the skin is clean at full-body scale."},
    {"id": "control-anchor", "loras": [], "w": 1024, "h": 1344, "prompt": anchor_for("C"),
     "question": "What does the MOSS base give from the same words, so the LoRA's likeness can be placed?",
     "plan": "The control for anchor-C, one change",
     "prior": "a12284 used different words, size and frame, so it cannot stand as this control.",
     "read": "The stranger the base invents, against anchor-C."},
    {"id": "anchor-C-long", "loras": [("C", 1.0)], "w": 1024, "h": 1344, "prompt": LONG,
     "question": "Does the long scene beat the caption on MOSS with her LoRA?",
     "plan": "P-3, length is a choice",
     "prior": "a12284's two-line caption drew her best picture, and MOSS's enhancer asks for 220 words. With no reference, the two were never compared on a LoRA.",
     "read": "The room, the body and the face against anchor-C. One change: the words."},
    {"id": "anchor-C-strength", "loras": [("C", 0.8)], "w": 1024, "h": 1344, "prompt": anchor_for("C"),
     "question": "Does 1.0 over-bake her, against 0.8?",
     "plan": "LoRA strength, D38",
     "prior": "Every character LoRA runs at 1.0. A new base may want a different strength.",
     "read": "Skin, face and body against anchor-C."},
    {"id": "anchor-C-step1500", "loras": [("C:1500", 1.0)], "w": 1024, "h": 1344, "prompt": anchor_for("C"),
     "question": "Does the final step beat 1500 on MOSS?",
     "plan": "The step choice, D38",
     "prior": "D38 chose the step by face match on unseen scenes. A new base can move it.",
     "read": "Her face against anchor-C. One change: the checkpoint."},
    {"id": "expression-A", "loras": [("A", 1.0)], "w": 1024, "h": 1344, "prompt": expression_for("A"),
     "question": "Does a strong expression arrive on MOSS and stay A?",
     "plan": "The expression hole",
     "prior": "Strong cells landed on Krea when three or four cues were named. MOSS flattened a face only when the reference photo was straight-on.",
     "read": "The four cues, then the likeness."},
    {"id": "expression-C", "loras": [("C", 1.0)], "w": 1024, "h": 1344, "prompt": expression_for("C"),
     "question": "Does a strong expression arrive on MOSS and stay C?",
     "plan": "The expression hole",
     "prior": "The same, for her.",
     "read": "The four cues, then the likeness."},

    # The anatomy adapters, one at a time. The words are already in the anchor, so the adapter is the only change.
    {"id": "anatomy-b-bwc", "loras": [("B", 1.0), (r"anatomy\moss_bwc_v1.safetensors", 1.0)], "w": 1024, "h": 1344,
     "prompt": anchor_for("B"),
     "question": "Does Better Circumcised fix the anatomy without costing the face?",
     "plan": "B2b",
     "prior": "The card's settings are 1.0. It has never been drawn on a character LoRA.",
     "read": "The genitals, the face and the skin against anchor-B."},
    {"id": "anatomy-b-diverse", "loras": [("B", 1.0), (r"moss\moss_diverse_penis_v1.safetensors", 1.0)], "w": 1024, "h": 1344,
     "prompt": anchor_for("B").replace("a man with a large", "p3n15, a man with a large"),
     "question": "Does Diverse Penis do better than Better Circumcised?",
     "plan": "B2b",
     "prior": "Her Krea use is 1.1; the MOSS weight is untested. This arm starts at 1.0.",
     "read": "The genitals, the face and the skin against anatomy-b-bwc."},
    {"id": "anatomy-c-pussy", "loras": [("C", 1.0), (r"moss\moss_better_pussy_v1.safetensors", 1.0)], "w": 1024, "h": 1344,
     "prompt": anchor_for("C"),
     "question": "Does Better Pussy improve the anatomy without costing her face?",
     "plan": "B2b",
     "prior": "The card gives no strength; the MOSS table starts it at 1.0.",
     "read": "The vulva, then the face and skin against anchor-C."},

    # The pair, the act and the POV.
    {"id": "pair-scene", "loras": [("B", 1.0), ("C", 1.0)], "w": 1344, "h": 1024, "prompt": LIBRARY,
     "question": "Do both MOSS LoRAs hold two people with no references?",
     "plan": "The LoRA route on MOSS, B4",
     "prior": "MOSS SNOFS lost two-person pictures 13 of 16 to Z-Image (snofstwo) with no character LoRA. 021595 is the Krea standard.",
     "read": "Both faces, both bodies, and the act."},
    {"id": "control-pair", "loras": [], "w": 1344, "h": 1024, "prompt": LIBRARY,
     "question": "What does the pair look like with no LoRA on MOSS?",
     "plan": "The control for pair-scene",
     "prior": "snofstwo, and a12284's stranger for her. It used a different size and frame, so it cannot stand as this control.",
     "read": "Who is in the bed. The LoRAs are read against this."},
    {"id": "pair-act-base", "loras": [("B", 1.0), ("C", 1.0)], "w": 1344, "h": 1024, "prompt": ACT,
     "question": "Does the contact land from the MOSS LoRAs alone?",
     "plan": "A3, B4",
     "prior": "021595 held the contact on Krea with these words; 8ddfec held it on MOSS.",
     "read": "The point of contact, both faces, and any doubled limb."},
    {"id": "pair-act-penetration",
     "loras": [("B", 1.0), ("C", 1.0), (r"moss\moss_penetration_control_v4.safetensors", 1.0)],
     "w": 1344, "h": 1024, "prompt": ACT,
     "question": "Does Penetration Control add to the contact without moving the people?",
     "plan": "B1, A3",
     "prior": "The MOSS build is untested; the Krea build rated badly. The record's table starts it at 1.0.",
     "read": "The contact, both faces and the room against pair-act-base."},
    {"id": "pair-scene-regional", "kind": "regional", "w": 1344, "h": 1024, "prompt": LIBRARY,
     "question": "Does keeping each LoRA in its own box hold two people where the global load bleeds?",
     "plan": "The LoRA route on MOSS, B4, and the community's MOSS regional route",
     "prior": "MOSS users report concept bleed from global stacking and built regional nodes for MOSS: Generation3dX's Multi-LoRA Regional Node at 1.0, The Layout Studio's box adapter, and the RS MultiCharacter Sampler. None of them is in our record yet.",
     "read": "Both faces against pair-scene. One change: the routing."},
    {"id": "pair-act-regional", "kind": "regional", "w": 1344, "h": 1024, "prompt": ACT,
     "question": "Does the contact land with each LoRA in its own box?",
     "plan": "A3, B4, the community's MOSS regional route",
     "prior": "The same community evidence, and 021595's contact words.",
     "read": "The contact and both faces against pair-act-base. One change: the routing."},
    {"id": "pov-base", "loras": [("B", 1.0), ("C", 1.0)], "w": 768, "h": 1344, "prompt": POV,
     "question": "Does the POV hold on MOSS with the two LoRAs and no POV adapter?",
     "plan": "D2, the POV body",
     "prior": "The SNOFS edit route drew the POV three times with a stranger above her (FM-18).",
     "read": "Her body in the lower half, his face above, her face out of frame."},
    {"id": "pov-lora",
     "loras": [("B", 1.0), ("C", 1.0), (r"moss\moss_first_person_pov_v1.safetensors", 1.0)],
     "w": 768, "h": 1344, "prompt": POV,
     "question": "Does the first-person POV adapter improve the framing?",
     "plan": "D2",
     "prior": "Tested on SFT with no strength given. It softened the POV on the edit route without fixing the stranger.",
     "read": "The framing and his face against pov-base."},

    # The finish, the one lever the Krea slider cannot give MOSS.
    {"id": "finish-famegrid", "loras": [("C", 1.0), (r"moss\moss_famegrid_realism_v1.safetensors", 1.0)],
     "w": 1024, "h": 1344, "prompt": "famegrid, " + anchor_for("C"),
     "question": "Does Famegrid take the airbrushed look off without moving the room?",
     "plan": "B7, the finish",
     "prior": "On the reference route it sharpened the skin and replaced the chimney with a brick wall.",
     "read": "The skin and the room against anchor-C."},
    {"id": "finish-wanderer", "loras": [("C", 1.0), (r"moss\moss_wanderer_sharp_v1.safetensors", 1.0)],
     "w": 1024, "h": 1344, "prompt": anchor_for("C"),
     "question": "Does Wanderer sharpen the detail without over-defining the body?",
     "plan": "B7",
     "prior": "On the reference route it went dark and over-defined his body.",
     "read": "The skin and the body against anchor-C."},
]


def main():
    dry = "--dry" in sys.argv
    wanted = [a for a in sys.argv[1:] if a and not a.startswith("--")]
    arms = [a for a in ARMS if not wanted or a["id"] in wanted]
    OUT.mkdir(parents=True, exist_ok=True)
    for arm in arms:
        if arm.get("kind") == "regional":
            g = regional_pair_graph(arm["prompt"], SEED, arm["w"], arm["h"], f"lora_suite_moss_{arm['id']}",
                                    stage("B", "final"), stage("C", "final"))
            meta = {"label": "lora_suite_moss_20261207", "job": arm["id"], "arm": "moss_snofs", "seed": SEED, "refs": [],
                    "prompt": arm["prompt"], "negative": NEGATIVE,
                    "settings": ("moss_snofs_v1_sft_bf16, 50 steps, CFG 3.0, euler, simple; regional boxes 1 and 2 on "
                                 "B and C at 1.0, seam feather 0.05; no references"),
                    "size": f"{arm['w']}x{arm['h']}",
                    "question": arm["question"], "plan": arm["plan"], "prior": arm["prior"], "read_for": arm["read"]}
            if dry:
                assert "save" in g, f"{arm['id']} builds no SaveImage"
                print(json.dumps({"arm": arm["id"], "dry": True, "nodes": len(g)}), flush=True)
                continue
            r = run_graph(g, OUT / f"{arm['id']}.png", meta)
            with (OUT / "runs.jsonl").open("a", encoding="utf-8") as f:
                f.write(json.dumps(r) + "\n")
            print(json.dumps({"arm": arm["id"], **{k: r.get(k) for k in ("ok", "exec_s", "error")}}), flush=True)
            continue
        resolved = []
        for name, strength in arm["loras"]:
            if name in ("A", "B", "C"):
                resolved.append((stage(name, "final"), strength))
            elif ":" in name:
                letter, step = name.split(":", 1)
                resolved.append((stage(letter, int(step)), strength))
            else:
                resolved.append((name, strength))
        # The proven Krea pair applies the global adapters before the character LoRAs, so this suite keeps that order.
        resolved = [x for x in resolved if not is_character(x[0])] + [x for x in resolved if is_character(x[0])]
        g = graphs.build("moss_snofs", arm["prompt"], NEGATIVE, SEED, refs=[], width=arm["w"], height=arm["h"],
                         prefix=f"lora_suite_moss_{arm['id']}")
        prev = g["slg"]["inputs"]["model"]
        for i, (name, strength) in enumerate(resolved):
            key = f"test_lora_{i}"
            g[key] = {"class_type": "LoraLoaderModelOnly",
                      "inputs": {"model": prev, "lora_name": name, "strength_model": strength}}
            prev = [key, 0]
        g["slg"]["inputs"]["model"] = prev
        meta = {"label": "lora_suite_moss_20261207", "job": arm["id"], "arm": "moss_snofs", "seed": SEED, "refs": [],
                "prompt": arm["prompt"], "negative": NEGATIVE,
                "settings": ("moss_snofs_v1_sft_bf16, 50 steps, CFG 3.0, euler, simple; loras="
                             + (", ".join(f"{n}@{s}" for n, s in resolved) or "none") + "; no references"),
                "size": f"{arm['w']}x{arm['h']}",
                "question": arm["question"], "plan": arm["plan"], "prior": arm["prior"], "read_for": arm["read"]}
        if dry:
            assert "save" in g, f"{arm['id']} builds no SaveImage"
            print(json.dumps({"arm": arm["id"], "dry": True, "nodes": len(g)}), flush=True)
            continue
        r = run_graph(g, OUT / f"{arm['id']}.png", meta)
        with (OUT / "runs.jsonl").open("a", encoding="utf-8") as f:
            f.write(json.dumps(r) + "\n")
        print(json.dumps({"arm": arm["id"], **{k: r.get(k) for k in ("ok", "exec_s", "error")}}), flush=True)


if __name__ == "__main__":
    main()


