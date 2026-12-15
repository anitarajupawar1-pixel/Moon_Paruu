# Requirements

- Build a polished, responsive MOON companion dashboard based on the supplied Supervision dark cosmic HUD reference.
- Include a starfield, holographic globe, live-style dashboard indicators, and a clear navigation model for Overview, Chat, Live Mic, and Memory/voice setup.
- Preserve the companion specification: caring, affectionate, playful when appropriate; feminine Hindi phrasing; Hindi and English only, with natural Hinglish only when the user uses Hinglish. Do not force intimacy or emotions into unrelated conversations.
- Chat and Live Mic are intended to share one future conversation context. Do not suggest they currently share a functioning AI backend unless that is implemented and verified.
- Use Gemini for text/live interaction and Gemini Leda for generated audio only after the exact supported models, voice, endpoints, and required server credentials are configured.
- Never use Android/native speech synthesis, `speechSynthesis`, browser speech recognition, or a fallback voice. An unavailable voice action must show a clear retry/setup-required state.
- No Gemini credentials or verified Gemini Live/TTS backend were supplied for this build. Do not fabricate assistant replies or claim live audio works. Chat composer interactions may be previewed locally with a clear non-transmission notice; Live Mic and audio are setup-required.
- Optimize for keyboard access, mobile touch targets, reduced motion, and readable contrast.
- Do not claim unpublished changes are live. Push changes to the specified GitHub repository only through the project repository connection/confirmation flow.

- Provide an installable Android debug APK by packaging the existing dashboard with Capacitor; do not represent the WebView wrapper as a native Expo/React Native rewrite. Gemini credentials stay server-side and are never bundled in the APK. Release signing and Play Store upload require separate setup/authorization.
