"""The round-5 LoRA suite: each arm answers one question the record left open.

The LoRAs are Krea 2 Raw LoRAs (config-v5.yaml: arch krea2, krea2_raw_int8_convrot), and a LoRA is tied to the model it was
trained on, so every arm runs on Krea 2 Turbo at 8 steps, CFG 1, euler, simple, which is the pair the trainer and the
record use: train on Raw, run on Turbo (D37).

The solo arms use the graph `krea_lora_pairs.py` already used to score these LoRAs: one `LoraLoaderModelOnly` at 1.0,
the caption form the set was trained on, trigger first. The pair arms use the proven 021595 recipe from its saved graph,
with only the two character LoRAs swapped for the new ones, so the picture is comparable to the one she called best.

Each arm names the plan item it serves, what the archive already says, and what she is asked to read.

usage: lora_suite.py [arm ...]      (default all)   run with ComfyUI's python
Writes results/bakeoff/lora_suite_20261207/<arm>.png and one runs.jsonl row per arm.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import graphs  # noqa: E402
from run import run_graph  # noqa: E402

ROOT = Path(r"C:\image-bench")
OUT = ROOT / "results" / "bakeoff" / "lora_suite_20261207"
TRAIN = ROOT / "results" / "bakeoff" / "krea_train_20261203"
COMFY = ROOT / "ComfyUI"
# The proven pair, 021595's base draw. Its saved graph is the recipe: regional LoRA zones, the slider, SNOFS, the anatomy
# adapters. Only the two character LoRA files change.
PAIR_SOURCE = ROOT / "results" / "desk" / "20261206" / "20261206-021595_scene.png"
SEED = 1645728472
RUN = "krea2raw_{c}_20261207_v5"
LAST = 2000


def lora_name(letter, step):
    """Copy the checkpoint into ComfyUI's loras folder and return the name the loader takes."""
    stem = RUN.format(c=letter)
    source = TRAIN / "checkpoints" / stem / (f"{stem}.safetensors" if step in (LAST, "final") else f"{stem}_{int(step):09d}.safetensors")
    if not source.exists():
        raise SystemExit(f"missing LoRA: {source}")
    target = COMFY / "models" / "loras" / "krea_char" / (f"{stem}.safetensors" if step in (LAST, "final") else f"{stem}_{int(step):09d}.safetensors")
    target.parent.mkdir(parents=True, exist_ok=True)
    if not target.exists() or target.stat().st_size != source.stat().st_size:
        import shutil
        shutil.copyfile(source, target)
    return f"krea_char\\{target.name}"


def solo_graph(prompt, seed, w, h, prefix, lora=None, strength=1.0):
    """Krea 2 Turbo from words, one character LoRA at 1.0 (bench/krea_lora_pairs.py words_graph, with the control allowed)."""
    g = {"unet": {"class_type": "UNETLoader", "inputs": {"unet_name": "krea2_turbo_int8_convrot.safetensors", "weight_dtype": "default"}},
         "clip": {"class_type": "CLIPLoader", "inputs": {"clip_name": "qwen3vl_4b_int8_convrot.safetensors", "type": "krea2", "device": "default"}},
         "vae": {"class_type": "VAELoader", "inputs": {"vae_name": "qwen_image_vae.safetensors"}}}
    model = ["unet", 0]
    if lora:
        g["lora0"] = {"class_type": "LoraLoaderModelOnly", "inputs": {"model": model, "lora_name": lora, "strength_model": strength}}
        model = ["lora0", 0]
    g["pos"] = {"class_type": "CLIPTextEncode", "inputs": {"clip": ["clip", 0], "text": prompt}}
    g["neg"] = {"class_type": "ConditioningZeroOut", "inputs": {"conditioning": ["pos", 0]}}
    g["lat"] = {"class_type": "EmptyLatentImage", "inputs": {"width": w, "height": h, "batch_size": 1}}
    g["ks"] = {"class_type": "KSampler", "inputs": {"model": model, "seed": seed, "steps": 8, "cfg": 1.0, "sampler_name": "euler",
                                                    "scheduler": "simple", "positive": ["pos", 0], "negative": ["neg", 0],
                                                    "latent_image": ["lat", 0], "denoise": 1.0}}
    g["dec"] = {"class_type": "VAEDecode", "inputs": {"samples": ["ks", 0], "vae": ["vae", 0]}}
    g["save"] = {"class_type": "SaveImage", "inputs": {"images": ["dec", 0], "filename_prefix": prefix}}
    return g


def pair_graph(prompt, seed, w, h, prefix, zones):
    """021595's own graph, with the two character LoRA zones replaced and nothing else changed.

    zones: None keeps the recipe without its character LoRAs (the control), or
    {"a": name_for_B, "b": name_for_C}.
    """
    from PIL import Image
    g = json.loads(Image.open(PAIR_SOURCE).info["prompt"])
    if zones is None:
        g["regional"]["inputs"].update({"lora_a1": "None", "lora_b1": "None"})
    else:
        g["regional"]["inputs"].update({"lora_a1": zones["a"], "strength_a1": 1.0,
                                        "lora_b1": zones["b"], "strength_b1": 1.0})
    g["pos"]["inputs"]["text"] = prompt
    if "neg" in g:
        g["neg"]["inputs"]["text"] = ""
    g["ks"]["inputs"].update({"seed": seed})
    g["lat"]["inputs"].update({"width": w, "height": h})
    save = g.pop("scene_save")
    save["inputs"]["filename_prefix"] = prefix
    g["save"] = save
    return g


ANCHOR = ("{trigger}, full-length photograph, eye level, standing facing the camera with {pos} arms at {pos} sides and "
          "both feet on the floor, nude, in a plain room with soft window daylight")
EXPRESSION = ("{trigger}, waist-up photograph, eye level, facing the camera with {pos} hands at {pos} sides, "
              "{pos} brows drawn hard together, {pos} mouth open in a snarl with {pos} teeth showing, "
              "{pos} head thrust forward and {pos} neck taut, nude, in a plain room with soft window daylight")

# D63 and D56: a full-length nude carries the words for the parts the view shows. D66 keeps the genital words out of a
# waist-up frame. D60 gives her body sentence in her own approved words.
WHO = {"A": ("zka7", "man", "his"), "B": ("zkb7", "man", "his"), "C": ("zkc7", "woman", "her")}
MALE_ANATOMY = "a man with a large erect circumcised penis and natural pubic hair"
FEMALE_BODY = ("She has a soft hourglass figure: large, full natural breasts, a defined waist, wide hips, a full round "
               "backside and full thighs. She is curvy, never thin and never fat.")
FEMALE_HAIR = "trimmed pubic hair"


def anchor_for(letter):
    trigger, noun, pos = WHO[letter]
    text = ANCHOR.format(trigger=f"{trigger} {noun}", pos=pos)
    insert = f"nude, {MALE_ANATOMY}," if letter in ("A", "B") else f"nude, {FEMALE_BODY} {FEMALE_HAIR},"
    return text.replace("nude,", insert, 1)


def expression_for(letter):
    trigger, noun, pos = WHO[letter]
    text = EXPRESSION.format(trigger=f"{trigger} {noun}", pos=pos)
    if letter == "C":
        return text.replace("nude,", f"nude, {FEMALE_BODY},", 1)
    return text


STYLE = "Photograph of " + anchor_for("C")
LIBRARY = ("zkb7 man and zkc7 woman fucking in missionary position in a dark wood library in front of a fireplace. "
           "a 35mm photograph with shallow depth of field, both faces visible.")
ACT = ("Photograph of two people having sex in the missionary position, from head to knees, a library with a "
       "fireplace and a leather chair, a rug, rain against the windows, shot from above. On the left, zkb7 man, "
       "kneeling between the woman's legs, his cock notched against her entrance, fully nude, with a large erect "
       "circumcised penis, his jaw set, looking down at the woman. On the right, zkc7 woman, lying on the rug, her "
       "legs pinned wide, fully nude, an aroused expression with her eyes wide, looking up at the man. " + FEMALE_BODY
       + " trimmed pubic hair. Both faces are visible.")

ARMS = [
    {"id": "anchor-A", "kind": "solo", "lora": ("A", "final", 1.0), "w": 1024, "h": 1344,
     "prompt": anchor_for("A"),
     "question": "Is this A, alone, from his LoRA and the words only?",
     "plan": "The LoRA route, her call of 6 December",
     "prior": "The Krea character LoRAs hold their person 4 of 4 and 8 of 8 (untU13, untU12). The new set is the first with expressions, poses, places and nudes.",
     "read": "The face against his photo, then the body, then whether he is a man throughout."},
    {"id": "anchor-B", "kind": "solo", "lora": ("B", "final", 1.0), "w": 1024, "h": 1344,
     "prompt": anchor_for("B"),
     "question": "Is this B, alone, from his LoRA and the words only?",
     "plan": "The LoRA route, her call of 6 December",
     "prior": "The Krea character LoRAs hold their person; B's final trained on the corrected captions.",
     "read": "The face against his photo, then the body, then whether he is a man throughout."},
    {"id": "anchor-C", "kind": "solo", "lora": ("C", "final", 1.0), "w": 1024, "h": 1344,
     "prompt": anchor_for("C"),
     "question": "Is this C, alone, from her LoRA and the words only?",
     "plan": "The LoRA route, her call of 6 December",
     "prior": "Her Krea LoRA at 1.0 holds her (D70). The dapple came from the nude adapters at full-body scale (FM-19); this graph has none.",
     "read": "The face, the hair, the body, and whether the skin is clean at full-body scale."},
    {"id": "control-anchor", "kind": "solo", "lora": None, "w": 1024, "h": 1344,
     "prompt": anchor_for("C"),
     "question": "What does the base draw from the same words with no LoRA, so the LoRA's likeness can be placed?",
     "plan": "The control for anchor-C, one change",
     "prior": "a12284 drew her from words alone on MOSS, with no likeness. This is the same measurement on Krea Turbo.",
     "read": "The stranger the base invents. Anything the LoRA adds or fixes is read against this picture."},
    {"id": "anchor-C-style", "kind": "solo", "lora": ("C", "final", 1.0), "w": 1024, "h": 1344,
     "prompt": STYLE,
     "question": "Does the trigger's position change the picture, caption form against sentence form?",
     "plan": "Prompt form, lora_training.md item 9",
     "prior": "The sets were trained with the trigger first in a comma caption. The Krea pair's prompts open with a scene sentence. Whether position matters was never tested.",
     "read": "Her face, her body and the room, against anchor-C. One change: the opening words."},
    {"id": "anchor-C-strength", "kind": "solo", "lora": ("C", "final", 0.8), "w": 1024, "h": 1344,
     "prompt": anchor_for("C"),
     "question": "Does 1.0 over-bake her, against 0.8?",
     "plan": "LoRA strength, D38",
     "prior": "Every character LoRA has run at 1.0 since D38. The regional card asks 1.5 only because a masked region needs more push; this is a whole-picture LoRA.",
     "read": "Skin, face and body against anchor-C. One change: strength."},
    {"id": "anchor-C-step1500", "kind": "solo", "lora": ("C", "1500", 1.0), "w": 1024, "h": 1344,
     "prompt": anchor_for("C"),
     "question": "Does the final step beat 1500 on an unseen scene?",
     "plan": "The step choice, D38",
     "prior": "D38 chose each step by face match on unseen scenes: C 2,000, B 1,500, A 1,750. The new sets may move that.",
     "read": "Her face against anchor-C. One change: the checkpoint."},
    {"id": "anchor-A-step1750", "kind": "solo", "lora": ("A", "1750", 1.0), "w": 1024, "h": 1344,
     "prompt": anchor_for("A"),
     "question": "Does A's chosen step of 1750 (D38) hold on the new set, against his final?",
     "plan": "The step choice, D38",
     "prior": "D38 chose 1,750 for A. That checkpoint and his final both read the seven captions that said beside her (FM-20), since his run cached its set before the fix, so this arm does not escape that fault.",
     "read": "His face and body against anchor-A. One change: the checkpoint."},
    {"id": "anchor-B-step1500", "kind": "solo", "lora": ("B", "1500", 1.0), "w": 1024, "h": 1344,
     "prompt": anchor_for("B"),
     "question": "Does B's chosen step of 1500 (D38) hold on the new set, against his final?",
     "plan": "The step choice, D38",
     "prior": "D38 chose 1,500 for B. His run started after the caption fix, so both checkpoints read the corrected set.",
     "read": "His face and body against anchor-B. One change: the checkpoint."},
    {"id": "expression-A", "kind": "solo", "lora": ("A", "final", 1.0), "w": 1024, "h": 1344,
     "prompt": expression_for("A"),
     "question": "Does a strong expression arrive at strength and stay A?",
     "plan": "The expression hole, PLAN 6 December",
     "prior": "Her read of the weak four: subtle. Rage, ecstasy and grief landed when three or four cues were named at full strength.",
     "read": "The four cues, then the likeness."},
    {"id": "expression-C", "kind": "solo", "lora": ("C", "final", 1.0), "w": 1024, "h": 1344,
     "prompt": expression_for("C"),
     "question": "Does a strong expression arrive at strength and stay C?",
     "plan": "The expression hole, PLAN 6 December",
     "prior": "The same three strong cells landed for her. The flat face in the pilot was the word calm.",
     "read": "The four cues, then the likeness."},

    {"id": "pair-scene", "kind": "pair", "zones": ("B", "C"), "w": 1344, "h": 1024, "prompt": LIBRARY,
     "question": "Do both new LoRAs hold two people in one scene with no references?",
     "plan": "The LoRA route, B4",
     "prior": "021595's recipe held the act, both likenesses and both expressions once, on the old LoRAs. The MOSS SNOFS fine-tune lost two-person pictures 13 of 16 to Z-Image (snofstwo).",
     "read": "Both faces, then both bodies, then whether the act is there at all."},
    {"id": "control-pair", "kind": "pair", "zones": None, "w": 1344, "h": 1024, "prompt": LIBRARY,
     "question": "Does the pair beat the same recipe with no character LoRA?",
     "plan": "The control for pair-scene, one change",
     "prior": "snofstwo, and a12284's stranger for her from words alone.",
     "read": "Who is in the bed. Anything the LoRAs add or cost is read against this picture."},
    {"id": "pair-act", "kind": "pair", "zones": ("B", "C"), "w": 1344, "h": 1024, "prompt": ACT,
     "question": "Does the contact land from the LoRAs alone?",
     "plan": "A3, the doing words; B4",
     "prior": "021595 held the contact with the same words. The clock time and the flushed skin are removed, since P-8 and P-5 rule them out.",
     "read": "The point of contact, both faces, and whether a hand or a limb is drawn twice."},
]


def main():
    dry = "--dry" in sys.argv
    wanted = [a for a in sys.argv[1:] if a and not a.startswith("--")]
    arms = [a for a in ARMS if not wanted or a["id"] in wanted]
    OUT.mkdir(parents=True, exist_ok=True)
    for arm in arms:
        if arm["kind"] == "solo":
            name = None
            if arm["lora"]:
                letter, step, strength = arm["lora"]
                name = lora_name(letter, step)
            g = solo_graph(arm["prompt"], SEED, arm["w"], arm["h"], f"lora_suite_{arm['id']}", name,
                           arm["lora"][2] if arm["lora"] else 1.0)
            settings = ("krea2_turbo_int8_convrot, 8 steps, CFG 1.0, euler, simple; "
                        + (f"lora={name}@{arm['lora'][2]} step {arm['lora'][1]}" if arm["lora"] else "no lora")
                        + "; no references")
        else:
            zones = None
            if arm["zones"]:
                zones = {"a": lora_name(arm["zones"][0], "final"), "b": lora_name(arm["zones"][1], "final")}
            g = pair_graph(arm["prompt"], SEED, arm["w"], arm["h"], f"lora_suite_{arm['id']}", zones)
            settings = ("krea2_turbo_int8_convrot, 8 steps, CFG 1.0, euler, simple; 021595 recipe, "
                        + ("zones a and b on the new LoRAs at 1.0" if zones else "no character LoRA")
                        + "; anatomy adapters and SNOFS as 021595; no references")
        meta = {"label": "lora_suite_20261207", "job": arm["id"], "arm": "krea2_turbo", "seed": SEED, "refs": [],
                "prompt": arm["prompt"], "negative": "", "settings": settings,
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
