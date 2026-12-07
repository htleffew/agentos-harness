# Scene pictures

Scene pictures sets what happens when you tap **Picture** on a reply: it draws at once, or it opens the prompt first. Picture sits in a reply's message menu beside **See prompt first**, and you can pin it to the Quick action bar.

## What it does

**Show the prompt before drawing** is off to start with. While it's off, one tap on Picture draws the moment the reply ends on. While it draws, the orange dot on the **Picture** button in the composer bar blinks, and it turns red if a picture fails. Tap **Picture** then to see each picture on its way with the desk's place in its queue, and **Cancel** to stop one. A failed picture there has **Try again** and **Dismiss**, and **Draw another** starts a new picture. The picture shows in a card under the reply when the desk has drawn it, with no reload. Drawing again on the same reply adds another picture beside the first, in its own card, and never replaces one. Under a drawn picture, **Hide** folds the card to one line, and **Show** opens it again; it stays folded when you come back to the chat. **Delete** asks first, then takes the picture and any redraws and edits of it off that reply. The image desk keeps its copy. **See prompt first** asks the image desk which workflow it will draw the picture on and opens the prompt it will use in a box you can edit, with the view switch, **Reset** and **Draw**, before anything is drawn. For one of your characters with their own LoRA, the desk writes that prompt itself, and your edit of it goes to the desk. If the desk doesn't answer, the box shows the extension's own prompt and says so. When the setting is on, Picture opens that box every time and See prompt first leaves the menu.

**In this chat** lets one chat keep its own choice: use the setting above, always show the prompt first, or always draw at once.

The view switch reads **Third person** (everyone present is drawn) or **Your eyes** (the picture is what your persona sees, so your persona is left out). One tap uses the chat's view.

A tap on the finished picture opens it full screen with its receipt: the model and workflow, the shot, the view, the LoRAs and settings, and each rule that shaped it with where the rule comes from. From there, **Redraw** draws again from the current character sheets, **See the prompt** opens the prompt that was sent so you can edit it and draw again, **Keep face** starts a side character's sheet from their face, and **Keep for training** marks the picture for a training set. **Fix a face** says plainly that the desk has no face fix workflow yet.

When the desk has no workflow for the people in a scene, the card says which one is missing and nothing is sent. A pairing your ratings have not covered draws with the nearest method and its receipt says **Untested**; a persona or main character drawn from photos says **Before LoRA**.

## Model calls and cost

Each picture makes one short call to your desktop's decision model, **Picture shot** in [Background jobs](page:background-jobs), which picks the framing, the shape, each person's action and place, one camera angle and whether the scene is an adult one. It sees each person only as a code and a noun, such as "P1, woman", and no name. It waits for your desktop and has no cloud route unless you add one. Then one job goes to the [Image desk](page:image-desk). A redraw, a new view or your edit of the prompt uses the shot already worked out, so it makes no new call. Pictures cost nothing on the spend meter ([Spend](page:spend)).

## Why it works this way

- Nothing draws by itself, and pictures are drawn only on your PC, waiting while it's off.
- The picture stays on the desk and joins your rating page; the reply keeps its address, on the swipe it was drawn for, so swiping back shows that swipe's own picture.
- A picture drawn while you swiped or edited the reply goes on the version it was drawn for, or is dropped when that version is gone.
- Later replies carry one short line for each shown picture, at the reply it belongs to, so the model knows what was drawn and the start of each request stays the same.
