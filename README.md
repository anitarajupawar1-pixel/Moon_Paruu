# MOON AI Dashboard

A responsive cosmic dashboard for MOON, inspired by the supplied Supervision HUD. It includes an animated canvas globe, dashboard overview, Chat, Live Mic, Memory, and voice/setup screens.

## Run locally

```sh
pnpm install
pnpm dev
```

`pnpm dev` starts Vite on port 3000 and the Express API on port 3001. Vite proxies same-origin `/api` calls to Express. After `pnpm build`, `pnpm start` serves the built site and API on `PORT` (default 3000); `pnpm preview` serves it on port 4173.

## Gemini server configuration

The backend reads `GEMINI_API_KEY` from the server process environment at request time. No key is present in this repository, and the browser bundle never receives the key. Configure it only as a protected server-side environment secret when ready; for a local shell, export it before starting `pnpm dev`. Do not use a `VITE_` variable, paste it into source code, or commit it. The `.env` pattern is ignored by Git.

When the key is absent, `/api/moon/status` returns `configured: false`; the Chat, Live-token, and TTS endpoints return HTTP 503 with `GEMINI_NOT_CONFIGURED`. No Gemini call is made. The frontend UI is intentionally not wired to these routes in this backend-only change, and there is no persistent database configured.

## API routes

All routes are same-origin JSON endpoints under `/api/moon`:

| Route | Request | Success response |
| --- | --- | --- |
| `GET /api/moon/status` | — | Configuration state and fixed model/voice names; never returns the key |
| `POST /api/moon/chat` | `{ "message": "...", "conversationId": "optional-id" }` | `{ "conversationId", "reply", "model", "historyStorage": "process-memory" }` |
| `POST /api/moon/live/token` | `{ "conversationId": "..." }` | Short-lived, single-use Live token, constrained to `gemini-4-live` and MOON's server-defined instructions |
| `POST /api/moon/tts` | `{ "text": "...", "style": "optional delivery guidance" }` | `{ "audioBase64", "mimeType": "audio/wav", "voice": "Leda", "model" }` |

Chat history lives only in bounded server-process memory for up to two hours; it is lost on restart and is not shared across multiple server instances. To pass recent Chat context into a Live session, send the same `conversationId` to the token route. No transcript is written to a database. Request limits, origin checks, bounded input sizes, and per-route in-memory rate limits are applied.

The dashboard's Chat, Live Mic, and voice controls remain in their prior setup-required/local-preview state: this work adds the API only, not browser Live streaming, microphone capture, or client-side audio playback. No browser/Android speech fallback is used. Before making this service publicly accessible, add application authentication and deployment-level abuse controls; these routes are not an identity or billing boundary.

## Model references

- [Gemini models](https://ai.google.dev/gemini-api/docs/models) — chat defaults to `gemini-4-hydrogen`; `GEMINI_CHAT_MODEL` can override it server-side.
- [Live API ephemeral tokens](https://ai.google.dev/gemini-api/docs/live-api/ephemeral-tokens) — token is limited to one session start and is time-limited.
- [Gemini speech generation](https://ai.google.dev/gemini-api/docs/speech-generation) — TTS uses `gemini-3.8-flash-lite-tts`, the `Leda` prebuilt voice, and API version `v1beta`.


## Android debug APK

This Vite dashboard is packaged with Capacitor as an Android WebView app (not rewritten in Expo/React Native). Build an installable, debug-signed APK with:

```sh
pnpm android:build
```

The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk` when built locally. A prebuilt debug APK is also checked in at [`releases/MOON-debug.apk`](releases/MOON-debug.apk). It uses application ID `com.moon.paruu` and package name `MOON`. This is a debug build, not a Play Store release; release signing and store upload are not configured. The APK contains the dashboard web assets only: the Chat/Live/TTS UI is not connected to the Gemini endpoints, and server-side `GEMINI_API_KEY` must never be embedded in the app. Build needs Android SDK platform 36, Java 21, and accepted SDK licenses.
