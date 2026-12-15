# MOON AI Dashboard

A responsive cosmic dashboard for MOON, inspired by the supplied Supervision HUD. It includes an animated canvas globe, dashboard overview, Chat, Live Mic, Memory, and voice/setup screens.

## Run locally

```sh
pnpm install
pnpm dev
```

## Current integration state

This repository does not contain verified Gemini credentials, a supported Gemini Live endpoint, or a confirmed Gemini Leda TTS model/voice combination. The UI clearly marks those integrations as needing setup. Chat notes are in-memory, local to the page, and are not transmitted. Live Mic does not request microphone access, and no browser/Android speech synthesis or fallback voice is used.
