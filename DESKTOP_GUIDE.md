# Desktop setup for background memory jobs

The extension sends judgment calls, capture and the other memory jobs to Ollama on your desktop over your home network or Tailscale. It finds the desktop by itself: a saved Custom (OpenAI-compatible) connection profile whose address is on your home network or tailnet becomes the desktop route, and a profile that names `gemma4:12b` is preferred. The steps below are yours to apply on the desktop. The extension changes nothing there.

## What the extension does with the desktop

- Keeps `gemma4:12b` and `nomic-embed-text` loaded together during play (about 9.9 GB of a 16 GB card), so a play session causes no model swaps.
- Sends one small call when you open a chat and when you return to the app after ten minutes away, so the first job meets a loaded model. A cold load took 5.5 to 6.2 seconds on 23 November.
- Runs one background job at a time and lets a judgment call go ahead of waiting jobs. A judgment call the desktop cannot answer within 1 second goes to the on-phone model.
- Holds jobs that name another model, such as `d3:4b`, until an idle window (no message for 10 minutes, or the app in the background) and runs them as one group, with one swap out and one swap back.

## 1. Context size

Set `OLLAMA_CONTEXT_LENGTH` to `16384`. The extension sizes its requests for a 16K context. Ollama may otherwise reserve a much larger context, which costs memory for every loaded model.

## 2. Keep the model loaded between turns

Set `OLLAMA_KEEP_ALIVE` to `1h`. Ollama unloads an idle model after 5 minutes by default, and a turn that arrives after that meets a cold model, so its judgment call goes to the phone. The extension's warm-up covers the start of a chat and a return to the app; the longer keep-alive covers slow turns in between.

## 3. Optional: `d3:4b` for tidy screening

Set `OLLAMA_ORIGINS` to `http://tauri.localhost` only if you want `d3:4b` to screen candidate pairs for tidy. TauriTavern's page has that origin. SillyTavern's server forwards only chat completions to a Custom address. Without this step, tidy screening stays on `gemma4:12b`.

## 4. Network

Keep Ollama reachable on the home network and over Tailscale.

1. Set your home Wi-Fi profile to Private (Settings, Network and internet, Wi-Fi, the network, Network profile type).
2. Turn off the Public profile of the two inbound firewall rules for `ollama.exe` (Windows Defender Firewall with Advanced Security, Inbound Rules). The Private rule stays on.
3. Optional, for HTTPS away from home: run `tailscale serve --bg --https=11434 http://<home address>:11434` and set `OLLAMA_HOST` to `<home address>:11434`, so Ollama listens on the home address and Tailscale Serve answers on the tailnet name. The phone's profile address then becomes `https://<desktop name>.<tailnet>.ts.net:11434/v1`. Do not use Tailscale Funnel for Ollama, which has no sign-in of its own.

## 5. Prompt cache on Claude routes

SillyTavern places Claude's cache markers from a server setting, so the extension cannot set them per request. The request layout keeps its deepest in-chat block at depth 1 (the recall block, with the rule reminder at depth 0), so one fixed value fits every turn: the marker goes on the reply just above the recall block, and the next turn reads the entry it wrote. The converter test on SillyTavern 1.19.0 gave the same value for the direct Claude route and for Claude through OpenRouter.

In the SillyTavern `config.yaml` of whichever install sends your Claude requests (TauriTavern keeps its own), set:

```
claude:
  cachingAtDepth: 1
  extendedTTL: true
```

`extendedTTL` picks the 1-hour cache lifetime. In the measured sessions, 49 percent of the gaps between requests fell between 4 minutes and an hour, against a break-even of 9.3 percent, which makes the 1-hour lifetime the cheaper one. Restart SillyTavern after the change.

## Applying the settings

Open PowerShell and run, for each setting you choose:

```
setx OLLAMA_CONTEXT_LENGTH 16384
setx OLLAMA_KEEP_ALIVE 1h
```

Quit Ollama from the tray and start it again. Opening `http://<desktop address>:11434/api/ps` in a browser after a chat call lists the loaded models with their context length.
