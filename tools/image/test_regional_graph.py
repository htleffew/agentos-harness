import json
import shutil
import sys
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, r"C:\image-bench\bench")
import lora_suite_moss as m

smoke = Path(r"C:\image-bench\results\bakeoff\moss_train_20261207\checkpoints\moss_snofs_C_20261207_smoke\moss_snofs_C_20261207_smoke.safetensors")
dest = Path(r"C:\image-bench\ComfyUI\models\loras\moss_char\moss_snofs_C_20261207_smoke.safetensors")
dest.parent.mkdir(parents=True, exist_ok=True)
shutil.copyfile(smoke, dest)
name = r"moss_char\moss_snofs_C_20261207_smoke.safetensors"

g = m.regional_pair_graph(m.LIBRARY, 780, 1024, 768, "regional_probe_780", name, name)
g["ks"]["inputs"]["steps"] = 1
body = json.dumps({"prompt": g}).encode()
req = urllib.request.Request("http://127.0.0.1:8288/prompt", data=body, headers={"Content-Type": "application/json"})
try:
    pid = json.loads(urllib.request.urlopen(req, timeout=60).read())["prompt_id"]
except urllib.error.HTTPError as e:
    print("HTTP", e.code, e.read().decode("utf-8", "replace")[:800])
    raise SystemExit
for _ in range(300):
    time.sleep(1)
    h = json.loads(urllib.request.urlopen(f"http://127.0.0.1:8288/history/{pid}", timeout=30).read())
    if pid in h:
        rec = h[pid]
        print("status", rec.get("status", {}).get("status_str"))
        print("outputs", list(rec.get("outputs", {}).keys()))
        for msg in rec.get("status", {}).get("messages", []):
            if msg[0] != "execution_cached":
                print(msg[0], str(msg[1])[:300])
        break
else:
    print("timeout")
