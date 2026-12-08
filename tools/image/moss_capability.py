"""The MOSS capabilities the 48 pairs never touched: the enhancer, CFG, the remaining adapters, the fixed POV wording,
the act from C's side, and the edit route with references.

Every arm changes one thing against a picture that already exists. The round is written beside the draws, so the portal
fills it as the pictures land.

usage: moss_capability.py [arm ...]     (default all)   run with ComfyUI's python
"""
import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import graphs  # noqa: E402
from run import run_graph  # noqa: E402
from lora_suite import ACT, LIBRARY, anchor_for  # noqa: E402
import lora_suite_moss as moss  # noqa: E402

ROOT = Path(r"C:\image-bench")
RES = ROOT / "results"
OUT = RES / "bakeoff" / "moss_capability_20261208"
ROUNDS = RES / "desk" / "pair-rounds"
COMFY_IN = ROOT / "ComfyUI" / "input"
SEED = 1645728472
NEG = moss.NEGATIVE
SUITE = "moss_capability_20261208"
BASE = "lora_suite_moss_20261207"


def face(letter):
    src = sorted((RES / "bakeoff" / "krea_train_20261203" / letter / "face").glob("*.png"))[0]
    dest = COMFY_IN / f"cap-ref-{letter}.png"
    shutil.copyfile(src, dest)
    return dest.name


POV_FIX = ("First-person view, seen through the eyes of a woman lying on her back; the picture is what she sees. "
           "Her own breasts, belly and thighs fill the lower half of the frame, her hands at her sides and her feet at "
           "the bottom edge, and above her zkb7 man leans over her, his face and shoulders close and sharp, her face "
           "out of frame, in a dark wood library lit by firelight. The photo is from the woman's perspective.")
ACT_SIDE = ACT + " The camera is on Character C's side of the bed, looking across her shoulder toward him."

ARMS = [
    {"id": "cfg-c-4", "kind": "solo", "letter": "C", "cfg": 4.0, "prompt": anchor_for("C"),
     "question": "Does CFG 4 hold her face better than 3?",
     "plan": "PROMPTING-NOTES, CFG raised for short prompts"},
    {"id": "cfg-c-5", "kind": "solo", "letter": "C", "cfg": 5.0, "prompt": anchor_for("C"),
     "question": "Does CFG 5 hold her face better than 3?",
     "plan": "PROMPTING-NOTES, CFG raised for short prompts"},
    {"id": "enhancer-c", "kind": "solo", "letter": "C", "upsample": "moss_pe", "prompt": anchor_for("C"),
     "question": "Does MOSS's own enhancer word her better than her caption?",
     "plan": "P-3, the enhancer as its own arm; no run has ever used it"},
    {"id": "body-c-better-nudes", "kind": "solo", "letter": "C", "adapter": r"moss\moss_better_nudes_v3.safetensors",
     "prompt": anchor_for("C"), "question": "Does Better Nudes add body and detail without costing her?"},
    {"id": "look-c-mystic", "kind": "solo", "letter": "C", "adapter": r"moss\moss_mystic_xxx_v1.safetensors",
     "prompt": anchor_for("C"), "question": "Does Mystic XXX give a better look than the base finish?"},
    {"id": "anatomy-a-diverse", "kind": "solo", "letter": "A", "adapter": r"moss\moss_diverse_penis_v1.safetensors",
     "prompt": anchor_for("A"), "question": "Does Diverse Penis fix A's anatomy, which was never tested on MOSS?"},
    {"id": "pov-c-fix", "kind": "pair", "prompt": POV_FIX,
     "question": "Does the first-person wording draw the POV she described?"},
    {"id": "pov-c-fix-lora", "kind": "pair", "prompt": POV_FIX, "adapter": r"moss\moss_first_person_pov_v1.safetensors",
     "question": "Does the POV adapter improve the fixed wording?"},
    {"id": "act-c-side", "kind": "regional", "prompt": ACT_SIDE,
     "question": "Does the camera clause put the act on C's side?"},
    {"id": "edit-refs", "kind": "edit", "prompt": LIBRARY,
     "question": "Do her photo references add her face on top of the LoRAs?"},
]

ROUND = {
    "id": "mossCapability",
    "title": "MOSS capabilities: the levers the first suite never touched",
    "blurb": "Ten pairs. CFG 4 and 5, MOSS's own prompt enhancer, the two remaining look and body adapters, A's anatomy, the first-person wording fixed, the POV adapter on the fixed wording, the act with the camera on C's side, and the edit route with her photo references.",
    "pairs": [
        {"id": "cfg4", "question": "Which face is closer to C?", "ask": "Only CFG changes, 3 against 4.",
         "left": {"img": f"bakeoff/{BASE}/anchor-C.png", "model": "MOSS CFG 3"},
         "right": {"img": f"bakeoff/{SUITE}/cfg-c-4.png", "model": "MOSS CFG 4"}},
        {"id": "cfg5", "question": "Which face is closer to C?", "ask": "Only CFG changes, 3 against 5.",
         "left": {"img": f"bakeoff/{BASE}/anchor-C.png", "model": "MOSS CFG 3"},
         "right": {"img": f"bakeoff/{SUITE}/cfg-c-5.png", "model": "MOSS CFG 5"}},
        {"id": "enhancer", "question": "Which keeps her and the room better?", "ask": "Her caption against MOSS's own enhancer wording.",
         "left": {"img": f"bakeoff/{BASE}/anchor-C.png", "model": "her caption, CFG 3"},
         "right": {"img": f"bakeoff/{SUITE}/enhancer-c.png", "model": "MOSS's enhancer"}},
        {"id": "better-nudes", "question": "Whose body and skin are closer to her?", "ask": "Better Nudes v3 is the only change.",
         "left": {"img": f"bakeoff/{BASE}/anchor-C.png", "model": "base"},
         "right": {"img": f"bakeoff/{SUITE}/body-c-better-nudes.png", "model": "Better Nudes v3"}},
        {"id": "mystic", "question": "Which looks more like a photograph?", "ask": "Mystic XXX is the only change.",
         "left": {"img": f"bakeoff/{BASE}/anchor-C.png", "model": "base"},
         "right": {"img": f"bakeoff/{SUITE}/look-c-mystic.png", "model": "Mystic XXX"}},
        {"id": "a-diverse", "question": "Which anatomy is drawn correctly?", "ask": "Diverse Penis is the only change, on A.",
         "left": {"img": f"bakeoff/{BASE}/anchor-A.png", "model": "base"},
         "right": {"img": f"bakeoff/{SUITE}/anatomy-a-diverse.png", "model": "Diverse Penis"}},
        {"id": "pov-fix", "question": "Which is the POV she described?", "ask": "The words are the only change: the old POV passage against the first-person wording.",
         "left": {"img": f"bakeoff/{BASE}/pov-base.png", "model": "the old POV words"},
         "right": {"img": f"bakeoff/{SUITE}/pov-c-fix.png", "model": "the first-person words"}},
        {"id": "pov-fix-lora", "question": "Does the POV adapter help the fixed words?", "ask": "The adapter is the only change.",
         "left": {"img": f"bakeoff/{SUITE}/pov-c-fix.png", "model": "the first-person words"},
         "right": {"img": f"bakeoff/{SUITE}/pov-c-fix-lora.png", "model": "plus the POV adapter"}},
        {"id": "act-side", "question": "Is the camera on C's side, as asked?", "ask": "The camera clause is the only change.",
         "left": {"img": f"bakeoff/{BASE}/pair-act-regional.png", "model": "the act, no camera clause"},
         "right": {"img": f"bakeoff/{SUITE}/act-c-side.png", "model": "the camera on her side"}},
        {"id": "edit-refs", "question": "Do her references add her face?", "ask": "The LoRAs alone against the edit route with her photo references.",
         "left": {"img": f"bakeoff/{BASE}/pair-act-base.png", "model": "LoRAs alone"},
         "right": {"img": f"bakeoff/{SUITE}/edit-refs.png", "model": "edit route plus references"}},
    ],
}


def chain(g, loras):
    prev = g["slg"]["inputs"]["model"]
    for i, (name, strength) in enumerate(loras):
        key = f"cap_lora_{i}"
        g[key] = {"class_type": "LoraLoaderModelOnly",
                  "inputs": {"model": prev, "lora_name": name, "strength_model": strength}}
        prev = [key, 0]
    g["slg"]["inputs"]["model"] = prev
    return g


def build(arm):
    w, h = (768, 1344) if "First-person" in arm["prompt"] else (1024, 1344) if arm["kind"] == "solo" else (1344, 1024)
    if arm["kind"] == "regional":
        return moss.regional_pair_graph(arm["prompt"], SEED, 1344, 1024, f"cap_{arm['id']}",
                                        moss.stage("B", "final"), moss.stage("C", "final"))
    if arm["kind"] == "edit":
        g = graphs.build("moss_snofs_edit", arm["prompt"], NEG, SEED,
                         refs=[face("B"), face("C")], width=1344, height=1024, prefix=f"cap_{arm['id']}")
        return chain(g, [(moss.stage("B", "final"), 1.0), (moss.stage("C", "final"), 1.0)])
    loras = []
    if arm.get("letter"):
        loras.append((moss.stage(arm["letter"], "final"), 1.0))
    if arm.get("adapter"):
        loras.append((arm["adapter"], 1.0))
    over = {"cfg": arm["cfg"]} if arm.get("cfg") else None
    g = graphs.build("moss_snofs", arm["prompt"], NEG, SEED, refs=[], width=w, height=h,
                     prefix=f"cap_{arm['id']}", upsample=arm.get("upsample"), over=over)
    return chain(g, loras)


def main():
    wanted = [a for a in sys.argv[1:] if a and not a.startswith("--")]
    arms = [a for a in ARMS if not wanted or a["id"] in wanted]
    OUT.mkdir(parents=True, exist_ok=True)
    ROUNDS.mkdir(parents=True, exist_ok=True)
    # The round goes in before the first draw, so the portal opens it and fills each pair as its pictures land.
    (ROUNDS / "mossCapability.json").write_text(json.dumps(ROUND, indent=1), encoding="utf-8")
    for arm in arms:
        g = build(arm)
        assert "save" in g, f"{arm['id']} builds no SaveImage"
        meta = {"label": SUITE, "job": arm["id"], "arm": "moss_snofs", "seed": SEED, "refs": [],
                "prompt": arm["prompt"], "negative": NEG,
                "settings": (f"moss_snofs, 50 steps, CFG {arm.get('cfg', 3)}, euler, simple; "
                             + ("enhancer on; " if arm.get("upsample") else "")
                             + ("adapter " + arm["adapter"] + "; " if arm.get("adapter") else "")
                             + ("edit route with two references; " if arm["kind"] == "edit" else "")
                             + "character LoRAs at 1.0"),
                "question": arm["question"], "plan": arm.get("plan", "A lever named in the record, one change against an existing picture."),
                "prior": "Unused lever named in the record, one change against an existing picture.",
                "read_for": arm["question"]}
        r = run_graph(g, OUT / f"{arm['id']}.png", meta)
        with (OUT / "runs.jsonl").open("a", encoding="utf-8") as f:
            f.write(json.dumps(r) + "\n")
        print(json.dumps({"arm": arm["id"], **{k: r.get(k) for k in ("ok", "exec_s", "error")}}), flush=True)
    (ROUNDS / "mossCapability.json").write_text(json.dumps(ROUND, indent=1), encoding="utf-8")
    print(json.dumps({"round": "mossCapability", "pairs": len(ROUND["pairs"])}))


if __name__ == "__main__":
    main()
