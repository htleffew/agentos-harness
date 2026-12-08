"""Write the arms of both LoRA suites to JSON, so the desk's check runs on the exact prompts the suites draw.

Writes results/bakeoff/suite_rows/krea.json and moss.json. Each row carries its model, its LoRAs with strengths, the
character letters it uses, and the question, plan, prior and read the arm will record.
"""
import json
import sys
from pathlib import Path

BENCH = Path(r"C:\image-bench\bench")
sys.path.insert(0, str(BENCH))
OUT = Path(r"C:\image-bench\results\bakeoff\suite_rows")

import lora_suite as krea  # noqa: E402
import lora_suite_moss as moss  # noqa: E402


def krea_rows():
    rows = []
    for a in krea.ARMS:
        loras, letters = [], []
        if a.get("lora"):
            letter, step, strength = a["lora"]
            loras.append({"name": letter, "strength": strength})
            letters.append(letter)
        if a.get("zones"):
            letters += list(a["zones"])
        rows.append({"id": a["id"], "kind": a["kind"], "model": "krea2_turbo", "prompt": a["prompt"],
                     "loras": loras, "letters": letters, "zones": list(a["zones"]) if a.get("zones") else None,
                     "question": a["question"], "plan": a["plan"], "prior": a["prior"], "read": a["read"]})
    return rows


def moss_rows():
    rows = []
    for a in moss.ARMS:
        if a.get("kind") == "regional":
            rows.append({"id": a["id"], "kind": "regional", "model": "moss_snofs", "prompt": a["prompt"],
                         "loras": [{"name": "B", "strength": 1.0}, {"name": "C", "strength": 1.0}],
                         "letters": ["B", "C"], "zones": None,
                         "question": a["question"], "plan": a["plan"], "prior": a["prior"], "read": a["read"]})
            continue
        loras, letters = [], []
        for name, strength in a["loras"]:
            loras.append({"name": name, "strength": strength})
            if name in ("A", "B", "C"):
                letters.append(name)
            elif ":" in name:
                letters.append(name.split(":", 1)[0])
        rows.append({"id": a["id"], "kind": a.get("kind") or ("solo" if len(letters) < 2 else "pair"), "model": "moss_snofs",
                     "prompt": a["prompt"], "loras": loras, "letters": letters, "zones": None,
                     "question": a["question"], "plan": a["plan"], "prior": a["prior"], "read": a["read"]})
    return rows


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, rows in (("krea", krea_rows()), ("moss", moss_rows())):
        (OUT / f"{name}.json").write_text(json.dumps(rows), encoding="utf-8")
        print(name, len(rows))


if __name__ == "__main__":
    main()
