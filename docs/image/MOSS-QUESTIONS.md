# The MOSS draws against the plan and the archive

<!-- Canonical copy in the extension repo. The live pictures, the rating rows and the run logs stay in C:\image-bench; see docs/image/ASSETS.md. -->

Written 6 December after she asked whether the run had forgotten the plan, the labels and the archive. It had. This maps every arm to a plan item and to what the archive already says, so the draws that repeat known ground are named as repeats.

**Superseded for what runs by `TEST-PLAN.md`.** This file stays as the evidence audit; every arm now carries references (her ruling of 6 December), so the text-only arms below are historical evidence and not candidates.

## What the archive already answers

| Question | The archive's answer | Where |
| --- | --- | --- |
| Does the Krea identity route hold two people? | Yes, 12 of 12 comparisons | `untU13`, `untU12` |
| Does the MOSS body LoRA fix a body? | Body right, then plastic skin, a bad face and bad hair | `untU18p` |
| Does SNOFS beat Z-Image on two people? | No. Z-Image Base or Turbo won 13 of 16 | `snofstwo` |
| Does a photo identity route on MOSS hold? | Words only won 3 of 4, but the test was faulty: four photos duplicated a person, prompts were 82 to 98 words, no enhancer | `untU1` |
| Does a face fix help? | No fix won 4 of 7 | `ffFace` |
| Does first person work? | Third person won 8 of 12, but the first person pictures showed only hands, arms or knees, which she has since rejected | `untU24` |
| Which pose control wins for two people touching? | Z-Image Turbo with a pose skeleton and C's LoRA, 6 of 8 | `untU10` |
| Which expression and angle pairs win? | Ranked per expression and per angle, 24 items | `untU21`, `untU22` |

## Every arm against the plan

| Arm | Plan item | Already answered by | Still needed |
| --- | --- | --- | --- |
| `base` | A3, A8 | Nothing. The clean long prompt is new | Yes |
| `diverse_penis` | B2b | The Krea build only. The MOSS file is untested | Yes |
| `better_pussy` | B2b | Partly, by `untU18p` on `moss_realistic_nudes_v2` (plastic skin) | Yes, on this scene |
| `penetration_control` | A3, B1 | The Krea build rated "genitals malformed". The MOSS build is untested | Yes |
| `mystic_xxx` | None | Nothing. It is a look test with no plan item | Speculative. Keep only as a finish probe |
| `act_and_anatomy` | B4 | Nothing, and it combines three LoRAs before any single read | Premature. Drawn |
| `pov` | D2 | `untU24`, but with the stripped rule she has rejected | Yes |
| `famegrid` | B7 finish | Nothing | Yes |
| `wanderer_sharp` | B7 finish | Nothing | Yes |
| `better_nudes` | B2b | `untU18p` on a different MOSS body file | Yes |
| `all_detail` | None | Nothing, and it combines three detail LoRAs before any read | Premature. Drawn |
| `body_lora` | B9 | `untU18p` already rated this exact file: body right, face and finish bad | A repeat on a new scene. Keep as the body control |
| `candidate` | None | Nothing, and it combines five LoRAs before any read | Premature. Drawn |
| `edit_c_face` | B2, B7 | `untU1`, faulty | Yes, as a ceiling test |
| `edit_bc_faces` | B2, B8 | `untU1`, faulty | Yes. The key ceiling test |
| `edit_pov_bc_face` | D2, B8 | `untU24` | Yes |
| `edit_pov_bc_body` | D2, B9 | `untU24` | Yes |
| `edit_bc_faces_cbody` | B8 | Nothing. The reference count was never tested cleanly | Yes: three references, two faces and one body |
| `edit_bc_all4` | B8 | `untU1`, faulty at 0.5 MP and 98 words | Yes: four references, two each |
| `edit_pov_bc_face_body` | D2, B8 | Nothing | Yes: the POV with a face and a body |

## What went wrong in the execution

1. **The draws were not tied to plan items.** Three arms had no plan item, and two combined several LoRAs before any single arm had been read.
2. **The archive was checked late.** The body LoRA repeat and the MOSS photo-route repeat were both avoidable by reading `untU18p` and `untU1` first.
3. **The labels were not touched.** The desk holds 367 pictures and 4,204 votes, and none of them was consulted for this run.
4. **The training sets were not touched.** `kreaSetA`, `kreaSetB` and `kreaSetC` hold the pictures the LoRAs were trained on, and none of them has been rated.

## What happens next

- No new arm without a plan item and a line in the table above saying what the archive does not answer.
- The next work is the plan's order: the doing words and the contact guard on the desk (A3, A4), then the best file and the chat (C1, C6). The MOSS draws already queued finish, and their reads go into B2, B9 and D2.
- The labels and the training sets are the next evidence to read, before any further draw.
