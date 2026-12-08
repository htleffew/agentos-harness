"""A heavy, diverse batch: six cells, three casts, and every method at its creator's settings.

Cells (one long prompt each, identical across that cell's methods):
  1  B+C missionary, stone bedchamber, firelight, head to knees, landscape.
  2  B+C lying on their sides from behind, dark wood library, lamplight, head to knees, landscape.
  3  A+C straddling on a chair, small study, candlelight, head to knees, landscape.
  4  A+B kneeling facing, tiled bath, window daylight, head to knees, landscape.
  5  A+B+C on a bed, A at her head, B behind her, stone chamber, firelight, head to knees, landscape.
  6  C's own eyes, B above her, forest at night, moon through the trees, close frame, portrait.

Methods, each at the settings the record gives:
  lora      MOSS SNOFS, 50 steps, CFG 3, euler, simple; every character LoRA at 1.0, the strength the acts were tested
            at. (The 1.4 read came from portraits and is not carried into a scene.) Three characters by the community
            regional node, boxes at 1.0, feather 0.05, lora_on_text off, each box caption carrying that person's
            appearance and the prompt carrying the act. The box order follows the prompt's left, centre and right.
  refs      the same words and LoRAs on the MOSS edit route, one face photo per person (1 MP each for two, 0.7 MP for
            three, FM-16), long prompt because short words with references collapse (FM-17).
  anatomy   the same LoRAs plus the MOSS adapters at their card strengths: Diverse Penis 1.0 with its trigger p3n15,
            Better Pussy 1.0, and Penetration Control v4 1.0 only on the cells whose act is penetration. The trigger is
            part of the adapter, so this arm carries it.
  krea      the proved 021595 pair graph: Krea 2 Turbo, 8 steps, CFG 1, SNOFS 1.0, slider 2.0, LoRAs in zones at 1.0,
            anatomy 1.1 and 1.0. Two people only; the graph's second zone is a female unlock, wrong for two men.
  krea-0    the same Krea pair with the PhotoDetail slider at 0, one change from krea.

This is the second version. The first ran the MOSS arms at 1.4 and put the three-person boxes in the wrong places, so its
answers are retired and its rounds archived.

usage: heavy_batch.py [arm ...]     (default all)     run with ComfyUI's python
"""
import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import graphs  # noqa: E402
from run import run_graph  # noqa: E402
import lora_suite_moss as moss  # noqa: E402
from lora_suite import pair_graph as krea_pair  # noqa: E402

ROOT = Path(r"C:\image-bench")
RES = ROOT / "results"
OUT = RES / "bakeoff" / "heavy_20261208"
ROUNDS = RES / "desk" / "pair-rounds"
COMFY_IN = ROOT / "ComfyUI" / "input"
SEED = 1645728472
NEG = moss.NEGATIVE
REGISTRY = json.loads((Path(__file__).parent / "settings_registry.json").read_text(encoding="utf-8"))
STRENGTH = {c: REGISTRY["character_strength"]["pair"] for c in "ABC"}
WHO = {"A": ("zka7", "man"), "B": ("zkb7", "man"), "C": ("zkc7", "woman")}
MALE = "a man with a large erect circumcised penis and natural pubic hair"
FEMALE = ("She has a soft hourglass figure: large, full natural breasts, a defined waist, wide hips, a full round "
          "backside and full thighs. She is curvy, never thin and never fat.")


def face(letter):
    src = sorted((RES / "bakeoff" / "krea_train_20261203" / letter / "face").glob("*.png"))[0]
    dest = COMFY_IN / f"heavy-ref-{letter}.png"
    shutil.copyfile(src, dest)
    return dest.name


CELLS = {
    "chamber": ("Photograph of two people having sex in the missionary position on a heavy wooden bed in a "
                "stone-walled bedchamber, from head to knees, a fire in the hearth on the left, warm firelight across "
                "the bed and the wall, shot from the side at eye level. zkb7 man, kneeling between zkc7 woman's legs, "
                "his cock notched against her entrance, his weight on one forearm beside her shoulder, fully nude, "
                f"{MALE}, his jaw set, looking down at her. zkc7 woman, lying on her back on the bed with her knees up "
                f"and open, her hands above her head on the pillow, fully nude, {FEMALE} trimmed pubic hair, an aroused "
                "expression with her eyes on him. Both faces are visible. A 35 mm photograph, natural colour, visible "
                "pores."),
    "library": ("Photograph of two people having sex lying on their sides on a wool rug in a dark wood library, from "
                "head to knees, a lamp on a side table above them, warm lamplight, shot from the front at eye level. "
                "zkb7 man lies behind zkc7 woman, his chest to her back, his cock between her thighs at her entrance, "
                f"his hand flat on her hip, fully nude, {MALE}, his face close to her shoulder. zkc7 woman lies on her "
                f"side facing left, her top leg drawn up, her lower hand under her cheek, fully nude, {FEMALE} trimmed "
                "pubic hair, her eyes half closed. Both faces are visible. A 35 mm photograph, natural colour, shallow "
                "depth of field."),
    "study": ("Photograph of two people having sex on a wooden chair in a small study, from head to knees, bookshelves "
              "behind them, a candle on the desk at the left, warm candlelight, shot from three quarters at eye level. "
              "zkc7 woman straddles zka7 man on the chair, her knees outside his hips, his cock inside her, her hands "
              f"on his shoulders, fully nude, {FEMALE} trimmed pubic hair, her head tipped back and her mouth open. "
              f"zka7 man sits back on the chair with his hands on her waist, fully nude, {MALE}, his face turned up to "
              "hers. Both faces are visible. A 35 mm photograph, natural colour, visible pores."),
    "bath": ("Photograph of two men having anal sex on the tiled floor of a bath house, from head to knees, a tall "
             "window on the left, soft daylight and steam, shot from the side at eye level. zka7 man kneels behind "
             "zkb7 man, his cock at zkb7 man's entrance, his hands on zkb7 man's hips, fully nude, "
             f"{MALE}, looking down at him. zkb7 man kneels on his hands and knees, his entrance taking zka7 man's "
             f"cock, his hands flat on the tiles, his head turned back over his shoulder toward zka7 man, fully nude, "
             f"{MALE}, his mouth open. Both faces are visible. A 35 mm photograph, natural colour, wet skin, visible "
             "pores."),
    "three": ("Photograph of three people having sex on a wide bed in a stone-walled chamber, from head to knees, a "
              "fire in the hearth behind them, warm firelight, shot from the side at eye level. On the left, zka7 man "
              "kneels at her head with his cock at her mouth, his hand in her hair, looking down at her. In the centre, "
              "zkc7 woman lies on her back with her knees up and open, her hands on the bedding, her face turned toward "
              "the left. On the right, zkb7 man kneels between her legs with his cock at her entrance, his hands on her "
              "hips, looking down at her. All three faces are visible. A 35 mm photograph, natural colour, visible "
              "pores."),
    "pov": ("First-person view, seen through the eyes of a woman lying on her back on the mossy ground of a forest "
            "clearing at night; the picture is what she sees. Her own breasts, belly and thighs fill the lower half of "
            "the frame, her hands at her sides on the ground and her feet at the bottom edge, and above her zkb7 man "
            f"leans over her, his cock at her entrance, his face and shoulders close and sharp, fully nude, {MALE}, "
            "moonlight through the trees on his back. Her face is out of frame. The photo is from the woman's "
            "perspective. A 35 mm photograph, natural colour, visible pores."),
}

CELL_CAST = {"chamber": ["B", "C"], "library": ["B", "C"], "study": ["A", "C"], "bath": ["A", "B"],
             "three": ["A", "C", "B"], "pov": ["B", "C"]}
CELL_METHODS = {"chamber": ["lora", "refs", "anatomy", "krea", "krea-0"],
                "library": ["lora", "refs", "anatomy", "krea"],
                "study": ["lora", "refs", "anatomy", "krea"],
                "bath": ["lora", "refs", "anatomy"],
                "three": ["lora", "refs", "anatomy"],
                "pov": ["lora", "refs"]}
SIZE = {"pov": (768, 1344)}
ANATOMY = {"B": (REGISTRY["adapters"]["diverse_penis"]["file"], REGISTRY["adapters"]["diverse_penis"]["strength"]),
           "C": (REGISTRY["adapters"]["better_pussy"]["file"], REGISTRY["adapters"]["better_pussy"]["strength"])}


def arms():
    out = []
    for cell, methods in CELL_METHODS.items():
        for method in methods:
            out.append({"id": f"{cell}-{method}", "cell": cell, "method": method, "cast": CELL_CAST[cell]})
    return out


def chain(g, loras):
    prev = g.get("slg", {}).get("inputs", {}).get("model")
    if prev is None:
        return g
    for i, (name, strength) in enumerate(loras):
        key = f"hb_lora_{i}"
        g[key] = {"class_type": "LoraLoaderModelOnly",
                  "inputs": {"model": prev, "lora_name": name, "strength_model": strength}}
        prev = [key, 0]
    g["slg"]["inputs"]["model"] = prev
    return g


def regional3(prompt, w, h, prefix, cast, pre_loras=(), trigger=False):
    """The community regional node with one box per person, for the three-person cell. Global adapters, if any, sit on
    the model before the regional node, the order 021595 uses for its global adapters. The box caption carries the
    person's appearance, as the node's guide asks; the prompt carries the act."""
    descriptions = {
        "A": f"{'p3n15, ' if trigger else ''}zka7 man, nude, kneeling at her head, {MALE}",
        "B": f"{'p3n15, ' if trigger else ''}zkb7 man, nude, kneeling between her legs, {MALE}",
        "C": f"zkc7 woman, nude, lying on her back with her knees up, {FEMALE} trimmed pubic hair",
    }
    n = len(cast)
    elements = {"__value__": [
        {"bbox": [0, int(1000 * i / n), 1000, int(1000 * (i + 1) / n)], "desc": descriptions[c]}
        for i, c in enumerate(cast)]}
    g = {
        "unet": {"class_type": "UNETLoader", "inputs": {"unet_name": "moss_snofs_v1_sft_bf16.safetensors", "weight_dtype": "default"}},
        "clip": {"class_type": "CLIPLoader", "inputs": {"clip_name": "qwen3.5_9b_int8_convrot.safetensors", "type": "moss_image", "device": "default"}},
        "vae": {"class_type": "VAELoader", "inputs": {"vae_name": "flux2-vae_small.safetensors"}},
        "cond": {"class_type": "RegionalLayoutEncode", "inputs": {"clip": ["clip", 0], "prompt": prompt, "elements": elements,
                                                                  "width": w, "height": h,
                                                                  "character_boxes": ", ".join(str(i + 1) for i in range(n))}},
        "neg": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["clip", 0], "text": NEG}},
        "slg": {"class_type": "SkipLayerGuidanceDiTSimple",
                "inputs": {"model": ["unet", 0], "double_layers": "", "single_layers": "22",
                           "start_percent": 0.0, "end_percent": 0.5}},
        "lat": {"class_type": "EmptyFlux2LatentImage", "inputs": {"width": w, "height": h, "batch_size": 1}},
        "ks": {"class_type": "KSampler", "inputs": {"model": ["slg", 0], "seed": SEED, "steps": 50, "cfg": 3.0,
                                                    "sampler_name": "euler", "scheduler": "simple",
                                                    "positive": ["cond", 0], "negative": ["neg", 0],
                                                    "latent_image": ["lat", 0], "denoise": 1.0}},
        "dec": {"class_type": "VAEDecode", "inputs": {"samples": ["ks", 0], "vae": ["vae", 0]}},
        "save": {"class_type": "SaveImage", "inputs": {"images": ["dec", 0], "filename_prefix": prefix}},
    }
    model = ["unet", 0]
    for i, (name, strength) in enumerate(pre_loras):
        key = f"hb_pre_{i}"
        g[key] = {"class_type": "LoraLoaderModelOnly",
                  "inputs": {"model": model, "lora_name": name, "strength_model": strength}}
        model = [key, 0]
    regions = {}
    for i, c in enumerate(cast):
        key = f"reg{i}"
        g[key] = {"class_type": "MOSSImageRegionLoRA",
                  "inputs": {"box": i + 1, "lora_name": moss.stage(c, "final"), "strength": STRENGTH[c]}}
        regions[f"regions.region{i}"] = [key, 0]
    g["regional"] = {"class_type": "MOSSImageRegionalLoRA",
                     "inputs": {"model": model, "elements": elements, "seam_feather": 0.05, "lora_on_text": False, **regions}}
    g["slg"]["inputs"]["model"] = ["regional", 0]
    return g


def build(arm):
    cell, method, cast = arm["cell"], arm["method"], arm["cast"]
    prompt = CELLS[cell]
    w, h = SIZE.get(cell, (1344, 1024))
    loras = [(moss.stage(c, "final"), STRENGTH[c]) for c in cast]
    if method == "lora":
        if len(cast) > 2:
            return regional3(prompt, w, h, f"heavy_{arm['id']}", cast)
        g = graphs.build("moss_snofs", prompt, NEG, SEED, refs=[], width=w, height=h, prefix=f"heavy_{arm['id']}")
        return chain(g, loras)
    if method == "refs":
        refs = [face(c) for c in cast]
        g = graphs.build("moss_snofs_edit", prompt, NEG, SEED, refs=refs, width=w, height=h,
                         prefix=f"heavy_{arm['id']}", ref_mp=1.0 if len(cast) == 2 else 0.7)
        return chain(g, loras)
    if method == "anatomy":
        text = prompt.replace("a man with a large", "p3n15, a man with a large")
        adapters = [ANATOMY[c] for c in cast if c in ANATOMY]
        pen = REGISTRY["adapters"]["penetration"]
        if REGISTRY["acts"].get(cell) == "penetration":
            adapters.append((pen["file"], pen["strength"]))
        if len(cast) > 2:
            return regional3(text, w, h, f"heavy_{arm['id']}", cast, pre_loras=adapters, trigger=True)
        g = graphs.build("moss_snofs", text, NEG, SEED, refs=[], width=w, height=h, prefix=f"heavy_{arm['id']}")
        # The adapters are global, before the character LoRAs, as 021595's graph orders its global adapters.
        return chain(g, adapters + [(moss.stage(c, "final"), STRENGTH[c]) for c in cast])
    if method in ("krea", "krea-0"):
        zones = {"a": moss.stage(cast[0], "final"), "b": moss.stage(cast[1], "final")}
        g = krea_pair(prompt, SEED, w, h, f"heavy_{arm['id']}", zones)
        if method == "krea-0":
            g["slider"]["inputs"]["strength_model"] = 0.0
        return g
    raise ValueError(method)


ROUND = {"id": "heavyMethods2", "title": "Six cells, every method at its creator settings",
         "blurb": "The same scene drawn by the character LoRAs, by the LoRAs with her face references, by the LoRAs with the anatomy adapters, and, for the two-person scenes, by the Krea pair. One question per pair, likeness first.",
         "pairs": []}
for cell, methods in CELL_METHODS.items():
    left = f"bakeoff/heavy_20261208/{cell}-lora.png"
    for method in methods[1:]:
        left_img = f"bakeoff/heavy_20261208/{cell}-krea.png" if method == "krea-0" else left
        ask = (f"Cell {cell}. The PhotoDetail slider at 2.0 on the left, at 0 on the right."
               if method == "krea-0" else
               f"Cell {cell}. The LoRAs alone on the left; {method} on the right. The words and seed are the same.")
        ROUND["pairs"].append({
            "id": f"{cell}-{method}",
            "question": "Which one is them?",
            "ask": ask,
            "left": {"img": left_img, "model": "Krea pair, slider 2.0" if method == "krea-0" else "MOSS LoRAs alone"},
            "right": {"img": f"bakeoff/heavy_20261208/{cell}-{method}.png", "model": method}})


def main():
    wanted = [a for a in sys.argv[1:] if a and not a.startswith("--")]
    chosen = [a for a in arms() if not wanted or a["id"] in wanted]
    OUT.mkdir(parents=True, exist_ok=True)
    ROUNDS.mkdir(parents=True, exist_ok=True)
    (ROUNDS / "heavyMethods2.json").write_text(json.dumps(ROUND, indent=1), encoding="utf-8")
    contact = {"id": "heavyContact2", "title": "The same fifteen pairs: does the contact land?",
               "blurb": "The scenes again, judged on the act and the point of contact only, with the likeness left out.",
               "pairs": [dict(pair, id=pair["id"] + "-contact", question="Which contact lands?",
                              ask=pair["ask"] + " Judge where the bodies meet, not the faces.") for pair in ROUND["pairs"]]}
    (ROUNDS / "heavyContact2.json").write_text(json.dumps(contact, indent=1), encoding="utf-8")
    for arm in chosen:
        g = build(arm)
        assert "save" in g, f"{arm['id']} builds no SaveImage"
        meta = {"label": "heavy_20261208", "job": arm["id"], "arm": "moss_snofs" if arm["method"] != "krea" and arm["method"] != "krea-0" else "krea2_turbo",
                "seed": SEED, "refs": [face(c) for c in arm["cast"]] if arm["method"] == "refs" else [],
                "prompt": CELLS[arm["cell"]], "negative": NEG,
                "settings": f"{arm['method']}; cast {''.join(arm['cast'])}; strengths {STRENGTH}",
                "size": f"{SIZE.get(arm['cell'], (1344, 1024))[0]}x{SIZE.get(arm['cell'], (1344, 1024))[1]}",
                "question": "Does this method hold the people and the act?",
                "plan": "The diversity batch, her ask of 8 December",
                "prior": "refs won on the pair and the edit route adds her face; anatomy ties on A; Krea holds the act once.",
                "read_for": "Likeness first, then the contact."}
        r = run_graph(g, OUT / f"{arm['id']}.png", meta)
        with (OUT / "runs.jsonl").open("a", encoding="utf-8") as f:
            f.write(json.dumps(r) + "\n")
        print(json.dumps({"arm": arm["id"], **{k: r.get(k) for k in ("ok", "exec_s", "error")}}), flush=True)


if __name__ == "__main__":
    main()

