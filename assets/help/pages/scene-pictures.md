# Scene pictures

Scene pictures sets what happens when you tap **Picture** on a reply: it draws at once, or it opens the prompt first. Picture sits in a reply's message menu beside **See prompt first**, and you can pin it to the Quick action bar.

## What it does

**Show the prompt before drawing** is off to start with. While it's off, one tap on Picture draws the moment the reply ends on. While it draws, the orange dot on the **Picture** button in the composer bar blinks, and it turns red if a picture fails. Tap **Picture** then to see each picture on its way with the desk's place in its queue, and **Cancel** to stop one. A failed picture there has **Try again** and **Dismiss**, and **Draw another** starts a new picture. The picture shows in a card under the reply when the desk has drawn it, with no reload. Drawing again on the same reply adds another picture beside the first, in its own card, and never replaces one. Under a drawn picture, **Hide** folds the card to one line, and **Show** opens it again; it stays folded when you come back to the chat. **Delete** asks first, then takes the picture and any redraws and edits of it off that reply. The image desk keeps its copy. **See prompt first** asks the image desk which workflow it will draw the picture on and opens the prompt it will use in a box you can edit, with the view switch, **Reset** and **Draw**, before anything is drawn. For one of your characters with their own LoRA, the desk writes that prompt itself, and your edit of it goes to the desk. If the desk doesn't answer, the box shows the extension's own prompt and says so. When the setting is on, Picture opens that box every time and See prompt first leaves the menu.

**In this chat** lets one chat keep its own choice: use the setting above, always show the prompt first, or always draw at once.

The view switch reads **Third person** (everyone present is drawn) or **Your eyes** (the picture is what your persona sees, so your persona is left out). One tap uses the chat's view.

A tap on the finished picture opens the full-screen viewer and its receipt. **Redraw** starts from the saved prompt and lets you compare a new result before keeping it. **See the prompt** opens the saved scene prompt. **Fix a face** uses a saved face reference. **Edit an area** redraws the region you mark, and **Requested change** in the receipt shows the exact edit text. **Other versions** opens earlier results for comparison. **Keep face** begins a side character's sheet and **Keep for training** marks an eligible picture for your training set.

When the Desk has a similar workflow for an unsupported pairing, the receipt marks the selected workflow **Untested**. If the extension cannot select a workflow, it reports the gap before sending a picture job. A persona or main character drawn from photos is marked **Before LoRA**. A character on their own can draw on Krea 2 Turbo from their LoRA and face photo when the Image Desk uses that workflow.

Open **Pictures › Scene pictures**. Turn on **Also draw every variation, for testing** to compare the Desk's saved variations on the same seed. The regular result appears in chat and the comparison goes to the rating page.

## Model calls and cost

**Picture shot** in [Background jobs](page:background-jobs) chooses the framing, camera angle and each person's action and place. A new shot, including a first preview, sends recent messages and scene facts to the selected text model with character names replaced by codes such as P1. A reply without saved scene tracking can first need a separate scene recovery request. That request can include character names and the recent conversation. The recovered facts are saved on the reply before drawing.

The default Picture shot route uses the desktop. A configured remote route can receive those requests and add charges. Redraws, view changes and prompt edits reuse the shot. The [Image desk](page:image-desk) draws on the PC's graphics card.

## Why it works this way

- Nothing draws by itself, and pictures are drawn only on your PC, waiting while it's off.
- The Desk keeps the job, receipt and image file and adds the picture to the rating page. The chat swipe stores the picture address, request and receipt so it can show the same picture again.
- If you swipe while a picture draws, the result belongs to the swipe that started it. If that swipe changes or disappears, the job and image remain on the Desk and the result may be unattached in chat.
- Later replies carry one short line for each shown picture, at the reply it belongs to, so the model knows what was drawn and the start of each request stays the same.
