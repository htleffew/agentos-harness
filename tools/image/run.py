"""IG2 benchmark runner. Resumable: a job whose PNG exists is skipped.

usage: run.py <plan> [--limit N] [--tag TAG]
plans: portraits, zimage, zimage_turbo, coreviews, qwenedit, hidream, hidream_dev, moss
"""
import os
import json
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import graphs  # noqa: E402
from gpu_turn import turn, wait_until_picture_stops  # noqa: E402

API = "http://127.0.0.1:8288"
ROOT = Path(r"C:\image-bench")
COMFY = ROOT / "ComfyUI"
RES = ROOT / "results"
SPEC = json.loads((Path(__file__).parent / "spec.json").read_text(encoding="utf-8"))
REFS = COMFY / "input" / "ig2"


def http(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(API + path, data=data, method=method, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read() or b"{}")


def gpu_used_mib():
    """Card memory in use; 0 when nvidia-smi returns nothing (it did once on 25 November and stopped a run)."""
    try:
        out = subprocess.run(["nvidia-smi", "--query-gpu=memory.used", "--format=csv,noheader,nounits"], capture_output=True, text=True, timeout=20).stdout
        return int(out.strip().splitlines()[0])
    except (IndexError, ValueError, subprocess.SubprocessError):
        return 0


def ollama_ps():
    try:
        out = subprocess.run(["ollama", "ps"], capture_output=True, text=True, timeout=20).stdout.strip().splitlines()[1:]
    except subprocess.SubprocessError:
        return []
    return [l.split()[0] for l in out if l.strip()]


COMFY_CMD = [str(COMFY / ".venv" / "Scripts" / "python.exe"), "main.py", "--listen", "127.0.0.1", "--port", "8288", "--disable-auto-launch"]


def comfy_up():
    try:
        urllib.request.urlopen(API + "/queue", timeout=5).read()
        return True
    except OSError:
        return False


def comfy_start():
    """Start ComfyUI with this process's environment (keys already stripped by clean-env.sh)."""
    log = open(ROOT / "tools" / "comfy.log", "ab")
    flags = subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.DETACHED_PROCESS
    env = dict(os.environ, PYTHONIOENCODING="utf-8")  # the SeedVR2 node prints emoji; a cp1252 log stream stops ComfyUI at load
    subprocess.Popen(COMFY_CMD, cwd=COMFY, stdout=log, stderr=subprocess.STDOUT, creationflags=flags, env=env)
    for _ in range(120):
        time.sleep(2)
        if comfy_up():
            return True
    return False


def run_graph(g, out_png, meta):
    with turn("picture", f"Bench {meta.get('job', 'picture')} ({meta['arm']})"):
        if not comfy_up() and not comfy_start():
            raise RuntimeError("ComfyUI did not start.")
        return draw_graph(g, out_png, meta)


def draw_graph(g, out_png, meta):
    http("POST", "/bench/reset", {})
    base_mib = gpu_used_mib()
    peak_mib = base_mib
    t0 = time.time()
    pid = http("POST", "/prompt", {"prompt": g})["prompt_id"]
    h = None
    try:
        while h is None:
            time.sleep(1)
            peak_mib = max(peak_mib, gpu_used_mib())
            h = http("GET", f"/history/{pid}").get(pid)
    finally:
        if h is None:
            wait_until_picture_stops(lambda route: http("GET", route), pid)
    wall = time.time() - t0
    st = h.get("status", {})
    msgs = {m[0]: m[1] for m in st.get("messages", [])}
    if st.get("status_str") != "success":
        err = msgs.get("execution_error", {})
        return dict(meta, ok=False, error=f"{err.get('exception_type')}: {err.get('exception_message', '')[:300]}", wall_s=round(wall, 1))
    exec_s = (msgs["execution_success"]["timestamp"] - msgs["execution_start"]["timestamp"]) / 1000
    img = h["outputs"]["save"]["images"][0]
    src = COMFY / "output" / img.get("subfolder", "") / img["filename"]
    out_png.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src, out_png)
    peak = http("GET", "/bench/peak")
    if "pupview" in h["outputs"]:  # the caption the upsampler wrote: what the image model actually received
        meta = dict(meta, upsampled=h["outputs"]["pupview"].get("text", [None])[0])
    meta = dict(meta, contended_by=[], timing_valid=True)
    return dict(meta, ok=True, exec_s=round(exec_s, 1), wall_s=round(wall, 1),
                torch_peak_alloc_gib=round(peak["max_allocated"] / 2**30, 2),
                torch_peak_reserved_gib=round(peak["max_reserved"] / 2**30, 2),
                smi_base_mib=base_mib, smi_peak_mib=peak_mib, ollama=ollama_ps())


def look(p):
    return SPEC["people"][p]


def text_prompt(shot, p):
    pe = look(p)
    return SPEC["style"] + " " + shot["text"].format(who=pe["look"], outfit=pe["outfit"])


def ref_files(p, views=("portrait", "three_quarter", "full_figure")):
    return [f"ig2/{p}_{v}.png" for v in views]


MAX_REFS = {"qwenedit": 3, "moss": 4}  # slots per model; FLUX 3 and HiDream take more


def person_refs(p, max_n):
    """(reference files, view words) for one person: the invented sheet, or Heather's own images (sheet face first)."""
    pe = look(p)
    if pe["role"] == "mine":
        refs = pe["refs"][:max_n]
        return refs, ["photo"] * len(refs)
    views = ("portrait", "three_quarter", "full_figure")[:max_n]
    return ref_files(p, views), [VIEW_WORDS[v] for v in views]


def described(noun, look_line, extra=""):
    return ", ".join(x for x in (noun, look_line, extra) if x)


VIEW_WORDS = {"portrait": "face", "three_quarter": "three-quarter view", "full_figure": "full figure"}


# Each model's own marker for reference slot n (1-based): Qwen's and MOSS's edit encoders insert
# "Picture n:"; FLUX 3 Image Klein reads <ref_image_0> for the first slot.
TOKENS = {"qwenedit": "Picture {n}", "moss": "Picture {n}", "flux3": "<ref_image_{m}>", "flux3_distilled": "<ref_image_{m}>"}


def tok(arm, n):
    return TOKENS.get(arm, "Picture {n}").format(n=n, m=n - 1)


def tok_range(arm, a, b):
    if a == b:
        return tok(arm, a)
    if arm.startswith("flux3"):
        return ", ".join(tok(arm, i) for i in range(a, b + 1))
    return f"{tok(arm, a)} to {tok(arm, b)}"


def ref_prompt(shot, p, style, words, arm="qwenedit", trigger=None):
    pe = look(p)
    n = len(words)
    noun = f"{trigger} {pe['noun'].removeprefix('the ')}" if trigger else pe["noun"]
    if style == "plain":
        lead = " ".join(f"Image {i + 1}: {pe['noun']}, {w}." for i, w in enumerate(words))
        lead += " Keep the person the same as in their images."
        who = described(noun, pe["look"])
    else:
        who = described(f"{noun} from {tok_range(arm, 1, n)}", pe["look"])
        lead = f"Keep {pe['noun']} exactly the same person as in {tok_range(arm, 1, n)}."
    return lead + " " + SPEC["style"] + " " + shot["text"].format(who=who, outfit=pe["outfit"])


def pair_job(pair, seed, arm, refs_ok, token_style, max_refs):
    """Two people; people with a sheet send their face (and full figure when slots allow)."""
    views = ("portrait", "full_figure") if max_refs >= 4 else ("portrait",)
    refs, parts, lead = [], {}, []
    for side, key in (("a", pair["a"]), ("b", pair["b"])):
        pe = look(key)
        has_sheet = refs_ok and pe["role"] in ("character", "persona", "mine")
        desc = described(pe["noun"], pe["look"], f"wearing {pe['outfit']}")
        if has_sheet:
            if pe["role"] == "mine":
                files, words = person_refs(key, len(views))
            else:
                files, words = ref_files(key, views), [VIEW_WORDS[v] for v in views]
            idx = []
            for f in files:
                refs.append(f)
                idx.append(len(refs))
            label = " and ".join(tok(arm, i) if token_style else f"Image {i}" for i in idx)
            if token_style:
                desc = described(f"{pe['noun']} from {label}", pe["look"], f"wearing {pe['outfit']}")
            else:
                lead += [f"Image {i}: {pe['noun']}, {w}." for i, w in zip(idx, words)]
        parts[side] = desc
    head = (" ".join(lead) + " Keep each person the same as in their images. ") if lead else ""
    prompt = head + SPEC["style"] + " " + pair["text"].format(**parts)
    return prompt, refs


def jobs_for(plan):
    shots, people = SPEC["shots"], ("C1", "C2", "P1")
    J = []
    if plan == "portraits":
        for p in people:
            pe = look(p)
            for s in SPEC["portrait"]["seeds"]:
                J.append(dict(arm="zimage", label="portraits", job=f"{p}_seed{s}", seed=s, refs=[],
                              prompt=SPEC["style"] + " " + SPEC["portrait"]["text"].format(**pe)))
        return J
    if plan == "coreviews":
        for p in people:
            for v, t in SPEC["core_views"].items():
                J.append(dict(arm="qwenedit", label="coreviews", job=f"{p}_{v}", seed=601, refs=[f"ig2/{p}_portrait.png"],
                              prompt=t.format(outfit=look(p)["outfit"]), h=1344 if v == "full_figure" else 1024, w=768 if v == "full_figure" else 1024))
        return J
    if plan.startswith("v2"):
        import v2  # fixed prompts of 26 November; every label ends in __v2, so first-round pictures stay as they are
        return v2.jobs(plan, sys.modules[__name__])
    if plan.startswith("amalgam:"):
        return amalgam_jobs(plan.split(":", 1)[1])
    if plan.startswith("interact_repaint:"):
        return interact_repaint_jobs(plan.split(":", 1)[1])
    if plan.startswith("interact:"):
        return interact_jobs(plan.split(":", 1)[1])
    if plan == "core:all":
        # View by view across the three sheet models, so each view is complete (and opens for her) as early as possible.
        per_arm = [core_jobs(a) for a in ("flux3_distilled", "moss", "hidream", "qwenedit", "flux3")]
        return [j for group in zip(*per_arm) for j in group]
    if plan.startswith("core:"):
        return core_jobs(plan.split(":", 1)[1])
    if plan.startswith("repaint:"):
        return repaint_jobs(plan.split(":", 1)[1])
    if plan.startswith("single:"):
        return single_jobs(plan.split(":", 1)[1])
    if plan.startswith("groups:"):
        return group_jobs(plan.split(":", 1)[1])
    if plan.startswith("refs_lora:"):
        # References plus a LoRA (trained by ai-toolkit on C1 at 1,000 steps), the same shots and seeds as refs_token,
        # with the LoRA's trigger word beside the noun. Only C1 has a LoRA.
        arm = plan.split(":", 1)[1]
        files, words = person_refs("C1", 3)
        for sh in shots:
            J.append(dict(arm=arm, label=f"{arm}__refs_lora", job=f"C1_{sh['id']}", seed=sh["seed"], refs=files,
                          prompt=ref_prompt(sh, "C1", "token", words, arm=arm, trigger="ig2kv"),
                          lora="ig2_flux3_C1_1000.safetensors", lora_strength=1.0))
        return J
    # "mine:<arm>" runs Heather's own identities (mine_spec.json): reference and pair arms only, labels "mine__<arm>__...".
    mine = plan.startswith("mine:")
    arm = plan.split(":", 1)[1] if mine else plan
    pre = "mine__" if mine else ""
    if mine:
        people = tuple(k for k, v in SPEC["people"].items() if v["role"] == "mine")
    has_refs = arm in ("qwenedit", "hidream", "hidream_dev", "moss", "flux3", "flux3_distilled")
    token_model = arm in ("qwenedit", "moss", "flux3", "flux3_distilled")
    ref_arm = "moss_edit" if arm == "moss" else arm
    max_refs = MAX_REFS.get(arm, 4)
    single_max = MAX_REFS.get(arm, 5 if mine else 3)
    if not mine:
        for p in people:
            for sh in shots:
                J.append(dict(arm=arm, label=f"{arm}__text", job=f"{p}_{sh['id']}", seed=sh["seed"], refs=[], prompt=text_prompt(sh, p)))
    if has_refs:
        styles = ["plain", "token"] if token_model else ["plain"]
        for st in styles:
            for p in people:
                files, words = person_refs(p, single_max)
                for sh in shots:
                    J.append(dict(arm=ref_arm, label=f"{pre}{arm}__refs_{st}", job=f"{p}_{sh['id']}", seed=sh["seed"],
                                  refs=files, prompt=ref_prompt(sh, p, st, words, arm=arm)))
    for pr in SPEC["pairs"]:
        for sd in SPEC["pair_seeds"]:
            prompt, refs = pair_job(pr, sd, arm, has_refs, token_model, max_refs)
            J.append(dict(arm=ref_arm if refs else arm, label=f"{pre}{arm}__pairs", job=f"{pr['id']}_seed{sd}", seed=sd, refs=refs, prompt=prompt))
    return J


AMALGAM_SPEC = ROOT / "amalgam_spec.json"
AMALGAM = {
    # Heather's ruling (25 November): candidates built from all of a character's images, by model, before she picks.
    "face": ("Head and shoulders portrait photograph of {who}, one consistent face drawn from all of the reference images, "
             "facing the camera, neutral expression, plain light grey backdrop, soft even light, true skin texture with visible pores."),
    "body": ("Full-length photograph of {who}, standing, facing the camera, neutral pose, arms relaxed at the sides, whole body "
             "visible from head to feet, the same face and the same build as in the reference images, wearing a plain fitted grey "
             "t-shirt and fitted dark trousers that show the build, plain light grey backdrop, soft even light."),
}
AMALGAM_ARMS = {"flux3": dict(max_refs=10, seeds=(701, 702)), "qwenedit": dict(max_refs=3, seeds=(701, 702)),
                "moss": dict(max_refs=4, seeds=(701, 702))}


def amalgam_jobs(arm):
    spec = json.loads(AMALGAM_SPEC.read_text(encoding="utf-8"))
    cfg = AMALGAM_ARMS[arm]
    J = []
    for char, c in spec.items():
        for kind in ("face", "body"):
            # first-round lists (amalgam_spec.json v1_*), so these pictures stay reproducible after the 800 px rule
            refs = (c.get("v1_face_refs", c["face_refs"]) if kind == "face" else c.get("v1_body_refs", c["body_refs"]))[:cfg["max_refs"]]
            who = f"{c['noun']} from {tok_range(arm, 1, len(refs))}" + (f", {c['note']}" if c.get("note") else "")
            prompt = SPEC["style"] + " " + AMALGAM[kind].format(who=who)
            for seed in cfg["seeds"]:
                J.append(dict(arm="moss_edit" if arm == "moss" else arm, label="mine__amalgam", job=f"{char}__{kind}__{arm}__s{seed}",
                              seed=seed, refs=refs, prompt=prompt, w=1024 if kind == "face" else 768, h=1024 if kind == "face" else 1344,
                              ref_mp=0.5 if (len(refs) > 4 or arm == "moss") else None))
    return J


# One uploaded photo (her ruling of 25 November: "uploading an image to have a character sheet made from it"): face and
# body candidates drawn from a single image of each character, the case where she has one picture of someone.
# Character 1 skips 09.png, which resembles a well-known television character (IG2 section 6), and uses its next face.
SINGLE_PHOTO = {"character-1": 1, "character-2": 0, "character-3": 0}  # index into single_face_refs
SINGLE = {
    "face": ("Head and shoulders portrait photograph of {who}, the same face as in the reference image, facing the camera, "
             "neutral expression, plain light grey backdrop, soft even light, true skin texture with visible pores."),
    "body": AMALGAM["body"].replace("the same face and the same build as in the reference images", "the same face as in the reference image, with a build that fits that person"),
}


def single_jobs(arm):
    spec = json.loads(AMALGAM_SPEC.read_text(encoding="utf-8"))
    J = []
    for char, c in spec.items():
        refs = [c.get("v1_single_face_refs", c["single_face_refs"])[SINGLE_PHOTO[char]]]  # first-round list, see amalgam_jobs
        who = f"{c['noun']} from {tok_range(arm, 1, 1)}" + (f", {c['note']}" if c.get("note") else "")
        for kind in ("face", "body"):
            prompt = SPEC["style"] + " " + SINGLE[kind].format(who=who)
            for seed in (701, 702):
                J.append(dict(arm="moss_edit" if arm == "moss" else arm, label="mine__single", job=f"{char}__{kind}__{arm}__s{seed}", seed=seed, refs=refs, prompt=prompt,
                              w=1024 if kind == "face" else 768, h=1024 if kind == "face" else 1344))
    return J


# Core views (her ruling of 25 November): her picked face on her picked body, read from her saved ranking on the rating
# page (results/prefs.jsonl, the latest "face:" and "body:" orders), drawn by each candidate sheet model for her approval.
CORE_VIEWS = {
    "face_front": ("Head and shoulders portrait photograph, facing the camera, neutral expression", 1024, 1024),
    "face_three_quarter": ("Head and shoulders portrait photograph, head turned in a three-quarter view to the left, neutral expression", 1024, 1024),
    "face_profile": ("Head and shoulders portrait photograph in left profile, neutral expression", 1024, 1024),
    "full_front": ("Full-length photograph, standing, facing the camera, arms relaxed at the sides, whole body visible from head to feet", 768, 1344),
    "full_three_quarter": ("Full-length photograph, standing in a three-quarter view to the left, whole body visible from head to feet", 768, 1344),
}
CORE_TEXT = ("{view} of {noun} with the face from {face} and the build and body shape from {body}, wearing a plain fitted grey "
             "t-shirt and fitted dark trousers, plain light grey backdrop, soft even light, true skin texture with visible pores.")


def core_picks():
    import csv
    picks = {}
    for line in (RES / "prefs.jsonl").read_text(encoding="utf-8").splitlines():
        if line.strip():
            v = json.loads(line)
            if v.get("job") in ("face", "body") and v.get("choice") not in (None, "none"):
                picks[v["item"]] = v["choice"]
    files = {(r["character"], r["code"]): r["file"] for r in csv.DictReader(open(RES / "amalgam_codes.csv", encoding="utf-8-sig"))}
    return {ch: {part: Path(files[(ch, picks[f"{part}:{ch}"])]) for part in ("face", "body")}
            for ch in ("character-1", "character-2", "character-3") if f"face:{ch}" in picks and f"body:{ch}" in picks}


def core_jobs(arm):
    import shutil
    spec = json.loads(AMALGAM_SPEC.read_text(encoding="utf-8"))
    dst = COMFY / "input" / "ig2_core"
    dst.mkdir(parents=True, exist_ok=True)
    J = []
    for ch, pick in core_picks().items():
        refs = []
        for part in ("face", "body"):
            name = f"{ch}__{part}.png"
            shutil.copyfile(pick[part], dst / name)
            refs.append(f"ig2_core/{name}")
        c = spec[ch]
        noun = c["noun"] + (f", {c['note']}" if c.get("note") else "")
        for view, (text, w, h) in CORE_VIEWS.items():
            prompt = SPEC["style"] + " " + CORE_TEXT.format(view=text, noun=noun, face=tok(arm, 1), body=tok(arm, 2))
            J.append(dict(arm="moss_edit" if arm == "moss" else arm, label="mine__core", job=f"{ch}__{view}__{arm}", seed=901, refs=refs, prompt=prompt, w=w, h=h, ref_mp=0.5 if arm == "moss" else None))
    return J


# Interaction (her request of 26 November): two of her characters touching, the hard case the side-by-side group
# pictures did not test. References are her face and body picks; Qwen's encoder takes three images, so it gets faces only.
INTERACT_PAIRS = (("character-1", "character-2"), ("character-1", "character-3"), ("character-2", "character-3"))
INTERACT_ACTIONS = {
    "hands": "walking side by side along a park path holding hands, both smiling, seen from the front",
    "hug": "in a close warm hug, arms wrapped around each other, both faces visible to the camera",
    "kiss": "kissing gently, faces in profile, one hand on the other's cheek",
    "dance": "slow dancing close together in a softly lit living room, one hand on the other's waist",
    "sofa": "sitting together on a sofa, the one on the left with an arm around the other's shoulders, both laughing",
}
INTERACT_TEXT = "Photograph of two people {action}: on the left {a}, on the right {b}. Natural light, realistic proportions, correct hands."


def interact_jobs(arm):
    spec = json.loads(AMALGAM_SPEC.read_text(encoding="utf-8"))
    picks = core_picks()
    dst = COMFY / "input" / "ig2_core"
    J = []
    for a, b in INTERACT_PAIRS:
        if a not in picks or b not in picks:
            continue
        refs, who = [], []
        for ch in (a, b):
            parts = ("face",) if arm == "qwenedit" else ("face", "body")
            start = len(refs) + 1
            for part in parts:
                name = f"{ch}__{part}.png"
                if not (dst / name).exists():
                    dst.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(picks[ch][part], dst / name)
                refs.append(f"ig2_core/{name}")
            c = spec[ch]
            words = c["noun"] + (f", {c['note']}" if c.get("note") else "")
            who.append(words if arm == "zimage_turbo" else f"{words} from {tok_range(arm, start, len(refs))}")
        if arm == "zimage_turbo":
            refs = []
        pair = f"{a[-1]}{b[-1]}"
        for act, text in INTERACT_ACTIONS.items():
            prompt = SPEC["style"] + " " + INTERACT_TEXT.format(action=text, a=who[0], b=who[1])
            J.append(dict(arm="moss_edit" if arm == "moss" else arm, label=f"mine__interact__{arm}", job=f"p{pair}__{act}", seed=951, refs=refs, prompt=prompt, w=1344, h=1024,
                          ref_mp=0.5 if (len(refs) > 2 or arm == "moss") else None))
    return J


def interact_repaint_jobs(arm):
    """Z-Image Turbo's interaction scene with both faces painted in from her face picks."""
    picks = core_picks()
    dst = COMFY / "input" / "ig2_repaint"
    dst.mkdir(parents=True, exist_ok=True)
    J = []
    for a, b in INTERACT_PAIRS:
        if a not in picks or b not in picks:
            continue
        pair = f"{a[-1]}{b[-1]}"
        for act in INTERACT_ACTIONS:
            src = RES / "mine__interact__zimage_turbo" / f"p{pair}__{act}.png"
            if not src.exists():
                continue
            name = f"interact_p{pair}__{act}.png"
            shutil.copyfile(src, dst / name)
            refs = [f"ig2_repaint/{name}", f"ig2_core/{a}__face.png", f"ig2_core/{b}__face.png"]
            prompt = REPAINT_PAIR.format(scene=tok(arm, 1), a=tok(arm, 2), b=tok(arm, 3))
            J.append(dict(arm="moss_edit" if arm == "moss" else arm, label=f"mine__interact__repaint_{arm}", job=f"p{pair}__{act}", seed=951, refs=refs, prompt=prompt, w=1344, h=1024))
    return J


# Repaint (26 November, from her ratings): Z-Image Turbo won on looks for new people and scenes but takes no references.
# Its scene is given to a reference model as Picture 1 with the person's sheet face after it, and only the face is
# repainted, so the scene keeps Z-Image's look and the face becomes the known person.
REPAINT_SINGLE = ("Keep {scene} exactly as it is: the same scene, framing, pose, clothes, hands and light. Change only the face "
                  "and hair of {noun} so that it is the same person as in {face}. Photograph, true skin texture with visible pores.")
REPAINT_PAIR = ("Keep {scene} exactly as it is: the same scene, framing, poses, clothes, hands and light. Change only the faces "
                "and hair: the person on the left becomes the same person as in {a}, and the person on the right becomes the same "
                "person as in {b}. Photograph, true skin texture with visible pores.")


def repaint_jobs(arm):
    import shutil
    dst = COMFY / "input" / "ig2_repaint"
    dst.mkdir(parents=True, exist_ok=True)
    J = []
    for p in ("C1", "C2", "P1"):
        for sh in SPEC["shots"]:
            src = RES / "zimage_turbo__text" / f"{p}_{sh['id']}.png"
            shutil.copyfile(src, dst / src.name)
            refs = [f"ig2_repaint/{src.name}", f"ig2/{p}_portrait.png", f"ig2/{p}_three_quarter.png"]
            prompt = REPAINT_SINGLE.format(scene=tok(arm, 1), noun=look(p)["noun"], face=tok_range(arm, 2, 3))
            J.append(dict(arm="moss_edit" if arm == "moss" else arm, label=f"repaint__{arm}", job=f"{p}_{sh['id']}", seed=sh["seed"], refs=refs, prompt=prompt))
    for pr in SPEC["pairs"]:
        if pr["id"] not in ("T1", "T2"):  # only these two pairings have a sheet for both people
            continue
        for sd in SPEC["pair_seeds"]:
            src = RES / "zimage_turbo__pairs" / f"{pr['id']}_seed{sd}.png"
            name = f"pair_{src.name}"
            shutil.copyfile(src, dst / name)
            refs = [f"ig2_repaint/{name}", f"ig2/{pr['a']}_portrait.png", f"ig2/{pr['b']}_portrait.png"]
            prompt = REPAINT_PAIR.format(scene=tok(arm, 1), a=tok(arm, 2), b=tok(arm, 3))
            J.append(dict(arm="moss_edit" if arm == "moss" else arm, label=f"repaint__{arm}__pairs", job=f"{pr['id']}_seed{sd}", seed=sd, refs=refs, prompt=prompt))
    return J


# Her characters together (her request of 26 November), from her original single-person images, before her
# picks: each person's references are labelled to that person in the prompt, left to right in combo order.
GROUP_COMBOS = ("12", "13", "23", "123")
GROUP_REFS_PER_PERSON = {"flux3": 3, "qwenedit": 1}  # FLUX takes up to 10 references, Qwen's encoder 3
GROUP_TEXT = {2: "Photograph of two people standing side by side, facing the camera, neutral standing pose, plain light grey "
                 "backdrop, soft even light, whole bodies from head to knees: on the left {p0}, on the right {p1}.",
              3: "Photograph of three people standing side by side, facing the camera, neutral standing pose, plain light grey "
                 "backdrop, soft even light, whole bodies from head to knees: on the left {p0}, in the middle {p1}, on the right {p2}."}


def group_jobs(arm):
    spec = json.loads(AMALGAM_SPEC.read_text(encoding="utf-8"))
    n_refs = GROUP_REFS_PER_PERSON[arm]
    J = []
    for combo in GROUP_COMBOS:
        chars = [f"character-{d}" for d in combo]
        refs, parts = [], {}
        for i, ch in enumerate(chars):
            c = spec[ch]
            own = c.get("v1_single_face_refs", c["single_face_refs"])[:n_refs]  # first-round list, see amalgam_jobs
            start = len(refs) + 1
            refs += own
            parts[f"p{i}"] = f"{c['noun']} from {tok_range(arm, start, len(refs))}" + (f", {c['note']}" if c.get("note") else "")
        prompt = SPEC["style"] + " " + GROUP_TEXT[len(chars)].format(**parts)
        for seed in (801, 802):
            J.append(dict(arm=arm, label="mine__groups", job=f"g{combo}__{arm}__s{seed}", seed=seed, refs=refs, prompt=prompt,
                          w=1344, h=768, ref_mp=0.5 if len(refs) > 4 else None))
    return J


MINE_SPEC = ROOT / "mine_spec.json"


def use_spec(plan):
    """Heather's own identities replace the invented ones for "mine:" plans (written by mine_prep.py)."""
    global SPEC
    if plan.startswith("mine:"):
        SPEC = json.loads(MINE_SPEC.read_text(encoding="utf-8"))


def main():
    plan = sys.argv[1]
    if plan.startswith("timing:"):
        sys.exit("This timing plan needs chat and pictures to share the card. Use a picture plan to measure pictures on their own.")
    use_spec(plan)
    limit = int(sys.argv[sys.argv.index("--limit") + 1]) if "--limit" in sys.argv else None
    only = sys.argv[sys.argv.index("--only") + 1] if "--only" in sys.argv else None
    jobs = jobs_for(plan)
    if only:
        jobs = [j for j in jobs if only in j["label"]]
    log = RES / "results.jsonl"
    RES.mkdir(parents=True, exist_ok=True)
    done = 0
    for j in jobs:
        out = RES / j["label"] / f"{j['job']}.png"
        if out.exists():
            continue
        done += run_one(j, out, log)
        if limit and done >= limit:
            break


def run_one(j, out, log):
    neg = j.get("negative", SPEC["negative"])  # v2 jobs carry each model's own negative ("" or " " where the maker uses none)
    g = graphs.build(j["arm"], j["prompt"], neg, j["seed"], refs=j["refs"],
                     width=j.get("w", 1024), height=j.get("h", 1024), prefix=f"ig2_{j['label']}", lora=j.get("lora"), lora_strength=j.get("lora_strength", 1.0), ref_mp=j.get("ref_mp"),
                     upsample=j.get("upsample"), over=j.get("over"), init=j.get("init"), denoise=j.get("denoise", 1.0))
    meta = dict(label=j["label"], job=j["job"], arm=j["arm"], seed=j["seed"], refs=j["refs"], prompt=j["prompt"],
                negative=neg, settings=graphs.settings_text(j["arm"], j.get("over")) + (f", ref_mp={j['ref_mp']}" if j.get("ref_mp") else ""), size=f"{j.get('w', 1024)}x{j.get('h', 1024)}",
                ts=time.strftime("%Y-%m-%d %H:%M:%S"), lora=j.get("lora"))
    if j.get("upsample") and j["arm"].startswith("flux3"):
        used = graphs.flux_upsample_mode(j["upsample"])
        meta.update(upsample=used or f"none ({j['upsample']} prompt sent as written: the stand-in drops the box table)",
                    upsampler=graphs.flux_upsampler_file() if used else None)
    elif j.get("upsample"):
        meta.update(upsample=j["upsample"], upsampler="MOSS prompt enhancer (template system prompt)")
    for k in ("prep", "boxes", "init", "source", "denoise"):
        if j.get(k):
            meta[k] = j[k]
    r = None
    for attempt in range(6):
        try:
            r = run_graph(g, out, meta)
        except OSError as e:
            # Try again if the connection to ComfyUI was interrupted.
            print(f"picture interrupted ({type(e).__name__}); waiting for the card, then redrawing", flush=True)
            r = dict(meta, ok=False, error=f"interrupted: {type(e).__name__}")
            time.sleep(30)
            continue
        if r["ok"] or "memory" not in r.get("error", "").lower():
            break
        print("out of memory; waiting 5 min before retry", flush=True)
        time.sleep(300)
    with log.open("a", encoding="utf-8") as f:
        f.write(json.dumps(r) + "\n")
    print(json.dumps({k: r.get(k) for k in ("label", "job", "ok", "exec_s", "torch_peak_reserved_gib", "smi_peak_mib", "timing_valid", "error")}), flush=True)
    return 1


if __name__ == "__main__":
    main()
