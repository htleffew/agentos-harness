"""Refuse a batch arm whose settings do not match the one registry.

The registry is settings_registry.json. This checks each arm's resolved graph, which is the only place the truth is:
the character strengths, the MOSS and Krea sampler settings, the adapters against the act, and the regional box
practice (strength, feather, one box per person, the trigger and appearance in each caption, the box order against the
prompt's positions).

usage: preflight_batch.py [--batch heavy]     exits non-zero on any fault
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

HERE = Path(__file__).parent
REGISTRY = json.loads((HERE / "settings_registry.json").read_text(encoding="utf-8"))


def kind_of(cell, cast):
    if cell == "pov":
        return "pov"
    return "three" if len(cast) > 2 else "pair"


def lora_nodes(graph):
    return [(k, v["inputs"]) for k, v in graph.items()
            if isinstance(v, dict) and v.get("class_type") in ("LoraLoaderModelOnly", "MOSSImageRegionLoRA")]


def check_heavy():
    import heavy_batch as h
    faults = []
    rows = []
    for arm in h.arms():
        cell, method, cast = arm["cell"], arm["method"], arm["cast"]
        kind = kind_of(cell, cast)
        g = h.build(arm)
        rows.append({"arm": arm["id"], "kind": kind, "method": method, "strength": h.STRENGTH})
        names = {v["class_type"]: k for k, v in g.items() if isinstance(v, dict) and "class_type" in v}
        # Character strengths, wherever the character LoRAs are loaded.
        expected = REGISTRY["character_strength"][kind]
        for letter in cast:
            if h.STRENGTH[letter] != expected:
                faults.append(f"{arm['id']}: {letter} at {h.STRENGTH[letter]}, registry says {expected} for a {kind}")
        if method in ("krea", "krea-0"):
            ks = g["ks"]["inputs"]
            want = REGISTRY["krea_pair"]
            for field in ("steps", "cfg"):
                if ks[field] != want[field]:
                    faults.append(f"{arm['id']}: krea {field} {ks[field]}, registry {want[field]}")
            slider = g["slider"]["inputs"]["strength_model"]
            want_slider = 0.0 if method == "krea-0" else want["slider"]
            if slider != want_slider:
                faults.append(f"{arm['id']}: slider {slider}, registry {want_slider}")
            reg = g["regional"]["inputs"]
            for zone, letter in zip(("a", "b"), cast):
                name = reg.get(f"lora_{zone}1")
                if not name or Path(name).stem.split("_20261207")[0].endswith(letter) is False:
                    faults.append(f"{arm['id']}: zone {zone} is '{name}', expected {letter}'s LoRA")
                if reg.get(f"strength_{zone}1") != want["zone_strength"]:
                    faults.append(f"{arm['id']}: zone {zone} at {reg.get(f'strength_{zone}1')}, registry {want['zone_strength']}")
            if g["slider"]["inputs"]["lora_name"] != "snofs_photoSlider14B.safetensors":
                faults.append(f"{arm['id']}: the slider is not the PhotoDetail file")
            continue
        ks = g["ks"]["inputs"]
        want = REGISTRY["moss"]
        for field in ("steps", "cfg"):
            if ks[field] != want[field]:
                faults.append(f"{arm['id']}: moss {field} {ks[field]}, registry {want[field]}")
        # Adapters against the act.
        adapters = [n for _, n in lora_nodes(g) if n["lora_name"] not in [h.moss.stage(c, "final") for c in cast]
                    and "krea_char" not in n["lora_name"]]
        files = {a["lora_name"]: a["strength_model"] for a in adapters}
        pen = REGISTRY["adapters"]["penetration"]["file"]
        if REGISTRY["acts"].get(cell) == "penetration" and method == "anatomy" and pen not in files:
            faults.append(f"{arm['id']}: the act penetrates and Penetration Control is absent")
        if REGISTRY["acts"].get(cell) != "penetration" and pen in files:
            faults.append(f"{arm['id']}: Penetration Control is loaded on a cell whose act does not penetrate")
        for key, spec in REGISTRY["adapters"].items():
            if spec["file"] in files:
                if spec["sex"] == "male" and not any(c in ("A", "B") for c in cast):
                    faults.append(f"{arm['id']}: {key} on a cell with no man")
                if spec["sex"] == "female" and "C" not in cast:
                    faults.append(f"{arm['id']}: {key} on a cell with no woman")
                if files[spec["file"]] != spec["strength"]:
                    faults.append(f"{arm['id']}: {key} at {files[spec['file']]}, registry {spec['strength']}")
        # Regional practice.
        if "regional" in names and method != "krea":
            reg = g["regional"]["inputs"]
            want_reg = REGISTRY["regional"]
            if reg.get("seam_feather") != want_reg["feather"]:
                faults.append(f"{arm['id']}: feather {reg.get('seam_feather')}, registry {want_reg['feather']}")
            if reg.get("lora_on_text") is not False:
                faults.append(f"{arm['id']}: lora_on_text is on")
            loaders = [v["inputs"] for v in g.values() if isinstance(v, dict) and v.get("class_type") == "MOSSImageRegionLoRA"]
            if len(loaders) != len(cast):
                faults.append(f"{arm['id']}: {len(loaders)} region loaders for {len(cast)} people")
            for i, (loader, letter) in enumerate(zip(loaders, cast)):
                if loader["strength"] != want_reg["strength"]:
                    faults.append(f"{arm['id']}: box {i + 1} at {loader['strength']}, registry {want_reg['strength']}")
                if not loader["lora_name"].endswith(f"{letter}_20261207.safetensors"):
                    faults.append(f"{arm['id']}: box {i + 1} carries {loader['lora_name']}, expected {letter}")
            elements = g["cond"]["inputs"]["elements"]["__value__"]
            trigger = {"A": "zka7", "B": "zkb7", "C": "zkc7"}
            for i, (el, letter) in enumerate(zip(elements, cast)):
                desc = el.get("desc", "")
                if trigger[letter] not in desc:
                    faults.append(f"{arm['id']}: box {i + 1} caption lacks {trigger[letter]}")
                if "nude" not in desc:
                    faults.append(f"{arm['id']}: box {i + 1} caption lacks the nude state")
                if letter in ("A", "B") and "penis" not in desc:
                    faults.append(f"{arm['id']}: box {i + 1} caption lacks the man's appearance")
                if letter == "C" and "hourglass" not in desc:
                    faults.append(f"{arm['id']}: box {i + 1} caption lacks her body words")
            prompt = g["cond"]["inputs"]["prompt"].lower()
            positions = [prompt.find(p) for p in ("on the left", "in the centre", "on the right")]
            if all(pos >= 0 for pos in positions) and positions != sorted(positions):
                faults.append(f"{arm['id']}: the prompt's positions are out of order")
    return faults, rows


def main():
    faults, rows = check_heavy()
    widths = {"arm": 22, "kind": 8, "method": 9}
    print(f"{'arm':22} {'kind':8} {'method':9} strength")
    for r in rows:
        print(f"{r['arm']:22} {r['kind']:8} {r['method']:9} {r['strength']}")
    if faults:
        print()
        for f in faults:
            print("FAULT:", f)
        print(f"\n{len(faults)} fault(s) in {len(rows)} arms")
        return 1
    print(f"\n{len(rows)} arms pass the registry")
    return 0


if __name__ == "__main__":
    sys.exit(main())
