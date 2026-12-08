"""Write the comparison rounds for both LoRA suites, so each changed arm is answered against its control.

The portal reads results/desk/pair-rounds/<id>.json and opens one job per round, with one question per pair. A pair shows
once both its pictures exist, so this can be written before the suites draw and rerun after.

usage: suite_rounds.py [--check]     (the check only prints how many pairs have both pictures)
"""
import json
import sys
from pathlib import Path

ROOT = Path(r"C:\image-bench")
RES = ROOT / "results"
OUT = RES / "desk" / "pair-rounds"
SUITE = {"moss": "lora_suite_moss_20261207", "krea": "lora_suite_20261207", "ab": "lora_ab_20261208"}
MODEL = {"moss": "MOSS SNOFS, 50 steps", "krea": "Krea 2 Turbo, 8 steps", "ab": "MOSS SNOFS, 50 steps"}


def img(suite, arm):
    return f"bakeoff/{SUITE[suite]}/{arm}.png"


def face(letter):
    folder = RES / "bakeoff" / "krea_train_20261203" / letter / "face"
    if not folder.exists():
        return None
    for f in sorted(folder.glob("*.png")):
        return f"bakeoff/krea_train_20261203/{letter}/face/{f.name}"
    return None


def pair(pid, question, ask, left, right, ref=None):
    p = {"id": pid, "question": question, "ask": ask,
         "left": {"img": img(*left), "model": MODEL[left[0]]},
         "right": {"img": img(*right), "model": MODEL[right[0]]}}
    refs = [ref] if isinstance(ref, str) else list(ref or [])
    shown = [(r, face(r)) for r in refs]
    shown = [(r, f) for r, f in shown if f]
    if shown:
        p["refs"] = [f for _, f in shown]
        p["refLabels"] = [f"{r}, your photo" for r, _ in shown]
    return p


MOSS_PAIRS = [
    pair("anchor-c-control", "Which one is C?", "Judge the face and the body only.", ("moss", "anchor-C"), ("moss", "control-anchor"), "C"),
    pair("anchor-c-long", "Which keeps her and the room better?", "The words are the only change: a short caption against a full scene.", ("moss", "anchor-C"), ("moss", "anchor-C-long"), "C"),
    pair("anchor-c-strength", "Which skin and face look more like a photograph of her?", "Only the LoRA strength changes, 1.0 against 0.8.", ("moss", "anchor-C"), ("moss", "anchor-C-strength"), "C"),
    pair("anchor-c-step", "Which face is closer to C?", "Only the saved step changes, 1,500 against the final.", ("moss", "anchor-C"), ("moss", "anchor-C-step1500"), "C"),
    pair("anatomy-b-bwc", "Which genitals look right?", "Same scene, words and seed; the anatomy adapter is the change.", ("moss", "anchor-B"), ("moss", "anatomy-b-bwc"), "B"),
    pair("anatomy-b-diverse", "Which genitals look right?", "Two anatomy adapters, one scene.", ("moss", "anatomy-b-bwc"), ("moss", "anatomy-b-diverse"), "B"),
    pair("anatomy-c-pussy", "Which vulva looks right?", "The adapter is the only change.", ("moss", "anchor-C"), ("moss", "anatomy-c-pussy"), "C"),
    pair("pair-scene-control", "Which one has B and C in it?", "The same words, seed and size; the two character LoRAs are the change.", ("moss", "control-pair"), ("moss", "pair-scene")),
    pair("pair-routing", "Which keeps both people distinct?", "The same picture drawn with both LoRAs global and with each in its own box.", ("moss", "pair-scene"), ("moss", "pair-scene-regional")),
    pair("pair-act-penetration", "Which shows the contact?", "Penetration Control is the only change.", ("moss", "pair-act-base"), ("moss", "pair-act-penetration")),
    pair("pair-act-routing", "Which keeps both people distinct?", "Global LoRAs against a box per person.", ("moss", "pair-act-base"), ("moss", "pair-act-regional")),
    pair("pov-lora", "Which is the point of view she described?", "Her body in the lower half, his face above, her face out of frame.", ("moss", "pov-base"), ("moss", "pov-lora"), "C"),
    pair("finish-famegrid", "Which skin looks more like a photograph?", "Judge the skin and the room; Famegrid is the only change.", ("moss", "anchor-C"), ("moss", "finish-famegrid"), "C"),
    pair("finish-wanderer", "Which skin looks more like a photograph?", "Judge the skin and the body; Wanderer is the only change.", ("moss", "anchor-C"), ("moss", "finish-wanderer"), "C"),
]

KREA_PAIRS = [
    pair("anchor-c-control", "Which one is C?", "Judge the face and the body only.", ("krea", "anchor-C"), ("krea", "control-anchor"), "C"),
    pair("anchor-c-style", "Which face is closer to C?", "Only the opening words change, the caption form against a scene sentence.", ("krea", "anchor-C"), ("krea", "anchor-C-style"), "C"),
    pair("anchor-c-strength", "Which skin and face look more like a photograph of her?", "Only the LoRA strength changes, 1.0 against 0.8.", ("krea", "anchor-C"), ("krea", "anchor-C-strength"), "C"),
    pair("anchor-c-step", "Which face is closer to C?", "Only the saved step changes, 1,500 against the final.", ("krea", "anchor-C"), ("krea", "anchor-C-step1500"), "C"),
    pair("anchor-a-step", "Which face is closer to A?", "Only the saved step changes, 1,750 against the final.", ("krea", "anchor-A"), ("krea", "anchor-A-step1750"), "A"),
    pair("anchor-b-step", "Which face is closer to B?", "Only the saved step changes, 1,500 against the final.", ("krea", "anchor-B"), ("krea", "anchor-B-step1500"), "B"),
    pair("pair-scene-control", "Which one has B and C in it?", "The same words, seed and size; the two character LoRAs are the change.", ("krea", "control-pair"), ("krea", "pair-scene")),
]

CROSS = [("anchor-A", "A"), ("anchor-B", "B"), ("anchor-C", "C")]
CROSS += [("pair-scene", None), ("control-pair", None), ("pair-act-base", None)]
CROSS += [("expression-A", "A"), ("expression-C", "C")]
# The Krea suite names its act arm pair-act; the MOSS suite names it pair-act-base.
KREA_NAME = {"pair-act-base": "pair-act"}

LIKENESS = [
    pair(f"base-{arm}", f"Which one is {ch}?" if ch else "Which one has B and C in it?",
         "The same words, seed and size on two bases.", ("krea", KREA_NAME.get(arm, arm)), ("moss", arm), ch)
    for arm, ch in CROSS
]
FINISH = [
    pair(f"finish-{arm}", "Which looks more like a real photograph?",
         "The same words, seed and size on two bases.", ("krea", KREA_NAME.get(arm, arm)), ("moss", arm), ch)
    for arm, ch in CROSS
]
BODY = [
    pair(f"body-{arm}", "Whose body is closer to the reference?" if ch else "Which pair of bodies is closer to the references?",
         "Judge the build, the proportions and the hips; leave the face out of it.",
         ("krea", KREA_NAME.get(arm, arm)), ("moss", arm), ch or ["B", "C"])
    for arm, ch in CROSS
]
# Anatomy is judged only where the view shows it (D66), so the pair act and the two bare anchors.
ANATOMY = [
    pair(f"anatomy-{arm}", "Which anatomy is drawn correctly?",
         "Judge the genitals and the attachment; leave the face and the skin out of it.",
         ("krea", KREA_NAME.get(arm, arm)), ("moss", arm), ch)
    for arm, ch in [("anchor-B", "B"), ("anchor-C", "C"), ("pair-act-base", None)]
]
AB_PAIRS = [
    pair("ab-A-strength12", "Which face is closer to A?", "Portraits at the same size and seed. Only the LoRA strength changes, 1.0 against 1.2.", ("ab", "A-base"), ("ab", "A-strength12"), "A"),
    pair("ab-A-strength14", "Which face is closer to A?", "Portraits at the same size and seed. Only the LoRA strength changes, 1.0 against 1.4.", ("ab", "A-base"), ("ab", "A-strength14"), "A"),
    pair("ab-A-step1500", "Which face is closer to A?", "Portraits at the same size and seed. Only the saved step changes, 1,500 against the final.", ("ab", "A-base"), ("ab", "A-step1500"), "A"),
    pair("ab-A-step1750", "Which face is closer to A?", "Portraits at the same size and seed. Only the saved step changes, 1,750 against the final.", ("ab", "A-base"), ("ab", "A-step1750"), "A"),
    pair("ab-B-strength12", "Which face is closer to B?", "Portraits at the same size and seed. Only the LoRA strength changes, 1.0 against 1.2.", ("ab", "B-base"), ("ab", "B-strength12"), "B"),
    pair("ab-B-strength14", "Which face is closer to B?", "Portraits at the same size and seed. Only the LoRA strength changes, 1.0 against 1.4.", ("ab", "B-base"), ("ab", "B-strength14"), "B"),
    pair("ab-B-step1500", "Which face is closer to B?", "Portraits at the same size and seed. Only the saved step changes, 1,500 against the final.", ("ab", "B-base"), ("ab", "B-step1500"), "B"),
]

ROUNDS = [
    {"id": "loraSuiteMoss", "title": "MOSS LoRA suite: each change beside its control",
     "blurb": "Fourteen pairs. Each pair is one arm of the MOSS suite beside the arm it changes: the control, the word length, the strength, the step, each adapter, the pair routing, the POV and the two finishes. The question over each pair names the one thing to judge.",
     "pairs": MOSS_PAIRS},
    {"id": "loraSuiteKrea", "title": "Krea LoRA suite: each change beside its control",
     "blurb": "Seven pairs from the Krea suite: the control, the prompt form, the strength, the step for each character, and the pair against its control.",
     "pairs": KREA_PAIRS},
    {"id": "baseLikeness", "title": "Krea against MOSS: likeness",
     "blurb": "Eight pairs. The same words, seed and size on Krea 2 Turbo and on MOSS SNOFS, both with the character LoRAs. One question: which one is the person.",
     "pairs": LIKENESS},
    {"id": "baseFinish", "title": "Krea against MOSS: the photograph",
     "blurb": "The same eight pairs, asked a different way: which one looks more like a real photograph.",
     "pairs": FINISH},
    {"id": "baseBody", "title": "Krea against MOSS: the body",
     "blurb": "The same eight pairs again, judged on the body alone: build, proportions and hips, with the face and the skin left out.",
     "pairs": BODY},
    {"id": "baseAnatomy", "title": "Krea against MOSS: anatomy",
     "blurb": "Three pairs where the view shows the genitals, judged on the anatomy alone.",
     "pairs": ANATOMY},
    {"id": "abLikeness", "title": "A and B on MOSS: can the likeness rise?",
     "blurb": "Seven pairs against the anchor at 1.0 and the final step: A and B at strength 1.2 and 1.4, and A at steps 1,500 and 1,750 with B at 1,500. One question, the face.",
     "pairs": AB_PAIRS},
]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    total = drawn = 0
    for round in ROUNDS:
        (OUT / f"{round['id']}.json").write_text(json.dumps(round, indent=1), encoding="utf-8")
        both = sum((RES / p["left"]["img"]).exists() and (RES / p["right"]["img"]).exists() for p in round["pairs"])
        total += len(round["pairs"])
        drawn += both
        print(round["id"], len(round["pairs"]), "pairs,", both, "with both pictures")
    print(drawn, "of", total, "pairs ready")


if __name__ == "__main__":
    main()
