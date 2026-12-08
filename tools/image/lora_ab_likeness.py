"""Whether MOSS can raise A's and B's facial likeness at another strength or step.

Only C had strength and step arms in the 48 pairs, and both tied, so the question stayed open for the two men whose
likeness trails Krea. This draws nine head-and-shoulders portraits, one change each against the portrait at 1.0: A and B
at 1.2 and 1.4, and the steps D38 chose for each, A at 1,500 and 1,750 and B at 1,500.

Her note of 8 December: a face is judged portrait against portrait, never against a full body.

usage: lora_ab_likeness.py [arm ...]     (default all)   run with ComfyUI's python
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from run import run_graph  # noqa: E402
import lora_suite_moss as moss  # noqa: E402

ROOT = Path(r"C:\image-bench")
OUT = ROOT / "results" / "bakeoff" / "lora_ab_20261208"
SEED = 1645728472
NEGATIVE = moss.NEGATIVE
PORTRAIT = ("{trigger}, head-and-shoulders photograph, eye level, facing the camera with a neutral expression, "
            "wearing a plain grey shirt, in a plain room with soft window daylight")

ARMS = [
    {"id": "A-base", "letter": "A", "step": "final", "strength": 1.0, "question": "A's portrait at 1.0, the baseline."},
    {"id": "A-strength12", "letter": "A", "step": "final", "strength": 1.2, "question": "Is A closer at 1.2 than at 1.0?"},
    {"id": "A-strength14", "letter": "A", "step": "final", "strength": 1.4, "question": "Is A closer at 1.4 than at 1.0?"},
    {"id": "A-step1500", "letter": "A", "step": 1500, "strength": 1.0, "question": "Is A closer at step 1,500 than at the final?"},
    {"id": "A-step1750", "letter": "A", "step": 1750, "strength": 1.0, "question": "Is A closer at step 1,750, the step D38 chose?"},
    {"id": "B-base", "letter": "B", "step": "final", "strength": 1.0, "question": "B's portrait at 1.0, the baseline."},
    {"id": "B-strength12", "letter": "B", "step": "final", "strength": 1.2, "question": "Is B closer at 1.2 than at 1.0?"},
    {"id": "B-strength14", "letter": "B", "step": "final", "strength": 1.4, "question": "Is B closer at 1.4 than at 1.0?"},
    {"id": "B-step1500", "letter": "B", "step": 1500, "strength": 1.0, "question": "Is B closer at step 1,500, the step D38 chose?"},
]


def solo_graph(prompt, seed, w, h, prefix, name, strength):
    import graphs
    g = graphs.build("moss_snofs", prompt, NEGATIVE, seed, refs=[], width=w, height=h, prefix=prefix)
    prev = g["slg"]["inputs"]["model"]
    g["test_lora_0"] = {"class_type": "LoraLoaderModelOnly",
                        "inputs": {"model": prev, "lora_name": name, "strength_model": strength}}
    g["slg"]["inputs"]["model"] = ["test_lora_0", 0]
    return g


def main():
    wanted = [a for a in sys.argv[1:] if a and not a.startswith("--")]
    arms = [a for a in ARMS if not wanted or a["id"] in wanted]
    OUT.mkdir(parents=True, exist_ok=True)
    for arm in arms:
        name = moss.stage(arm["letter"], arm["step"])
        prompt = PORTRAIT.format(trigger=f"{'zka7' if arm['letter'] == 'A' else 'zkb7'} man")
        g = solo_graph(prompt, SEED, 1024, 1344, f"lora_ab_{arm['id']}", name, arm["strength"])
        assert "save" in g
        meta = {"label": "lora_ab_20261208", "job": arm["id"], "arm": "moss_snofs", "seed": SEED, "refs": [],
                "prompt": prompt, "negative": NEGATIVE,
                "settings": f"moss_snofs_v1_sft_bf16, 50 steps, CFG 3.0, euler, simple; lora={name}@{arm['strength']} step {arm['step']}; no references",
                "size": "1024x1344",
                "question": arm["question"], "plan": "The read of 8 December, A's and B's facial likeness",
                "prior": "The 48 pairs put MOSS ahead on the photograph and Krea ahead on A's and B's likeness. Only C had strength and step arms. Portraits, per her note.",
                "read_for": "The face against the photo."}
        r = run_graph(g, OUT / f"{arm['id']}.png", meta)
        with (OUT / "runs.jsonl").open("a", encoding="utf-8") as f:
            f.write(json.dumps(r) + "\n")
        print(json.dumps({"arm": arm["id"], **{k: r.get(k) for k in ("ok", "exec_s", "error")}}), flush=True)


if __name__ == "__main__":
    main()
