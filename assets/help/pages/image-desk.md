# Image desk

Image desk holds the address of the image desk, the program on your PC that draws the extension's pictures, keeps them, and shows the graphics card, the queues and your rating page in one place. Open it once to type the address and check that your phone can reach the desk.

## What it does

**Image desk address** takes the desk's tailnet address, such as 100.97.15.107:8295, and saves it when you leave the box. With no port, the desk's port 8295 is added. Text that isn't an address shows the reason under the box.

**Test** asks the desk whether it's there, and the answer shows under the box: that the desk answered, and whether the graphics card is free or busy and with what. When something other than the desk answers at that address, it says so. When nothing answers, it says to check that Tailscale is running on this phone and the desk is running on the PC. The first time your phone talks to the desk, TauriTavern asks whether to trust the address. That choice is yours, and the extension never answers it for you.

While a picture waits for the graphics card, the extension shows a short note saying it's waiting, and the picture arrives with its receipt when the desk has drawn it.

## Model calls and cost

Test sends one small request to the desk and calls no model. The desk draws pictures on your own graphics card, so pictures cost nothing on the spend meter ([Spend](page:spend)).

## Why it works this way

- Pictures are drawn and kept on your PC, so they stay on your own devices and your phone views them over Tailscale.
- One desk runs every picture job in turn, so the graphics card never has two jobs at once and the text model on the desktop is put back when a picture is done.
- The address check and Test show at once whether the phone can reach the desk, before any picture is asked for.
