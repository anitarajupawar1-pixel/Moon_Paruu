# MOON AI Dashboard

A responsive cosmic dashboard for MOON, inspired by the supplied Supervision HUD. It includes an animated canvas globe, dashboard overview, Chat, Live Mic, Memory, and voice/setup screens.

## Run locally

```sh
pnpm install
pnpm dev
```

`pnpm dev` starts Vite on port 3000 and the Express API on port 3001. Vite proxies same-origin `/api` calls to Express. After `pnpm build`, `pnpm start` serves the built site and API on `PORT` (default 3000); `pnpm preview` serves it on port 4173.

## Gemini API configuration

The Android app connects directly to Google Gemini. Enter your Gemini API key in the in-app Settings screen. The key is stored locally on the device and is not committed to this repository.

- Chat: Gemini model `gemini-4-hydrogen`
- Live Mic: Gemini Live model `gemini-4-live`
- Speech: Gemini TTS with the `Leda` voice
- Chat history: stored locally on the device

No Render deployment or hosted Express API is required by the Android app.

**Security:** A key stored in the app's local storage is not equivalent to a server-side secret and may be extractable from a compromised device. Restrict the key and set usage limits in Google AI Studio where available. Never commit the key.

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
