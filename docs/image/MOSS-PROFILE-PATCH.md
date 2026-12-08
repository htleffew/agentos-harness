# The MOSS profile entries, ready to paste

<!-- Canonical copy in the extension repo. The live pictures, the rating rows and the run logs stay in C:\image-bench; see docs/image/ASSETS.md. -->

The home for a model's prompting rules is `practice.models.moss_image` in `src/image/model-profiles.json`. The prompt builder reads that file, so an entry there is applied to every MOSS draw and is read by anyone who opens the model. `PROMPTING-NOTES.md` is the index that points here.

Two things block it today. The profile is in the extension repo, which is on hold until `W1-WRAP.json` shows completed. And the desk has no MOSS recipe yet (A8), so even an entry would not fire until one exists.

These are the lines to add to `practice.models.moss_image.lines`, each with its source, in the file's own shape.

```json
{
  "topic": "prompt length",
  "says": "The 220 to 320 words belongs to ComfyUI's prompt enhancer, which the template asks to expand a short prompt into that length. It is not a requirement of the model. A short caption is valid and drew her most photorealistic picture (20261206-a12284, a two-line caption). Length is a choice and the enhancer is a separate arm.",
  "source": "ComfyUI's template for MOSS-Image Base, read 1 December 2026; her read of 20261206-a12284 on 6 December",
  "verified": true
},
{
  "topic": "colour words",
  "says": "Keep colour words few and plain. The word 'flushed' painted a red mask across both cheeks in every arm on 6 December, references included. Drop the clause. Do not trade a colour for a sensation: 'warm skin' describes a feeling and paints nothing. Name a visible fact such as 'a sheen of sweat', or leave it out. The same applies to hair and eye colours: say them once, plainly.",
  "source": "her read of 6 December on the moss_forward_20261206 arms",
  "verified": true
},
{
  "topic": "the negative",
  "says": "Its guide recommends nsfw, worst quality, bad anatomy, watermark and jpeg artifact in the negative. We drop nsfw, because her pictures are nude by design, and keep: worst quality, bad anatomy, bad hands, extra limbs, watermark, jpeg artifacts, blurry, low resolution.",
  "source": "the MOSS-Image user guide, read 1 December 2026; her ruling that the pictures are nude",
  "verified": true
},
{
  "topic": "the enhancer",
  "says": "Its ComfyUI template carries a prompt enhancer. No run in the bench has ever used it. It is a test of its own, not a default.",
  "source": "the template, read 1 December 2026; results/bakeoff/runs.jsonl has no row with an enhancer",
  "verified": true
},
{
  "topic": "nothing that does not show",
  "says": "Every phrase changes the picture. A clock time paints nothing: 'It is 8:53 p.m. at night' gives the model nothing, and the light is what matters. So does a sensation: 'her skin warm' is a feeling. Name a visible fact or leave the clause out. The desk checks the final prompt for clock times, sensations on skin and smells, and puts each finding on the receipt.",
  "source": "her ruling of 6 December; lib/visual-check.mjs in the desk",
  "verified": true
},
{
  "topic": "the detail control",
  "says": "The PhotoDetail slider is a Krea 2 LoRA and cannot load on MOSS. The MOSS detail candidates are Famegrid Realism (trigger famegrid), Better Nudes v3.0, which had faces masked out of its training, and Wanderer's Sharp Details.",
  "source": "the slider's card, base krea2_raw; the three MOSS files in C:/image-bench/ComfyUI/models/loras/moss",
  "verified": true
}
```

And the recipe rule, for the desk's MOSS recipe when A8 builds it: the scene words are sent as written, at 220 words or more, with the negative above and CFG 3, and the receipt records which of these applied.
