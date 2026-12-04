# Image desk

Image Desk is a separate PC service that draws and stores pictures and shows the queue and rating page. With that service already running, enter its address here and tap **Test**. You can use the rest of Roleplay Instructions without an Image Desk.

## What it does

**Image desk address** takes the desk's tailnet address, such as 100.64.0.1:8295, and saves it when you leave the box. With no port, the desk's port 8295 is added. Text that isn't an address shows the reason under the box.

**Test** asks the desk whether it's there, and the answer shows under the box: that the desk answered, and whether the graphics card is free or busy and with what. When something other than the desk answers at that address, it says so. When nothing answers, it says to check that Tailscale is running on this phone and the desk is running on the PC. The first time your phone talks to the desk, TauriTavern asks whether to trust the address. That choice is yours, and the extension never answers it for you.

**Test** checks only the Image Desk address. Scene pictures also need a text model to frame the shot. Set the **Picture shot** connection in [Background jobs](page:background-jobs). While a picture waits for the graphics card, the extension shows its status. The receipt appears with the finished picture.

## Model calls and cost

Test sends one small request to the desk and calls no model. The desk draws pictures on your own graphics card, so pictures cost nothing on the spend meter ([Spend](page:spend)).

## Private picture profile

The profile is optional. Use a character sheet to choose a character's references individually. A version 1 JSON profile lets you reuse your own cast references, character descriptions and adapter settings across chats.

For example, this file assigns a face reference to Character A. The filename must match a file your Image Desk can already read. In **Character sheets**, link a character to A to use that reference.

```json
{"version": 1, "held": {"A": {"photos": {"face": "my-character/portrait.png"}}}}
```

In **Pictures › Image desk**, tap **Import a private picture profile** and choose your JSON file. SillyTavern or TauriTavern saves it in its extension settings. Settings backups can include the profile. When you draw a picture, the configured Image Desk receives the prompt and any character names, scene facts, reference filenames and adapter settings needed for that job.

## Why it works this way

- Pictures are drawn and kept on your PC, so they stay on your own devices and your phone views them over Tailscale.
- One desk runs every picture job in turn, so the graphics card never has two jobs at once and the text model on the desktop is put back when a picture is done.
- The address check and Test show at once whether the phone can reach the desk, before any picture is asked for.
