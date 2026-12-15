# MOON AI Dashboard — Architecture & Design

## Product shape

A responsive companion control room for MOON: a cosmic, observatory-inspired dashboard that makes presence, conversation access, and voice setup legible without pretending unavailable AI services are connected. The approved direction combines the Supervision reference's starfield, luminous globe, and quiet HUD with the MOON companion identity.

## Design system

- **Design movement:** Contemporary sci-fi observatory HUD, softened into a warm personal space rather than a command console.
- **Core principles:** Ambient, never noisy; emotionally warm but not presumptuous; transparent about service availability; touch-first and accessible.
- **Color philosophy:** Ink-black violet conveys night and depth; moonlit lilac marks MOON's identity; restrained cyan is reserved for live/technical signals; warm peach is used for caring moments.
- **Layout paradigm:** A fixed desktop instrument rail beside a fluid, asymmetric dashboard canvas; collapses to a compact bottom navigation on mobile.
- **Signature elements:** A hand-rendered rotating holographic globe, fine orbital rings and stars; translucent status panels with generous negative space; small moon-phase motifs.
- **Interaction philosophy:** Quiet transitions and clear state changes; no pretend live connection. Chat drafts are local until a real model backend is configured. Live Mic and voice generation remain unavailable until a supported Gemini integration is connected.
- **Animation:** Slow globe drift, gentle star twinkle, and short panel entrances; pause or reduce motion when the system requests reduced motion.
- **Typography:** Manrope for display and interface, with system-ui fallback. A light display weight contrasts with compact, crisp labels and readable body text.
- **Brand essence:** A private-feeling, emotionally aware AI companion space for Suchit Sir, distinct for its calm cosmic atmosphere and honest connection states. **Adjectives:** caring, luminous, composed.
- **Brand voice:** Short, warm, and context-aware; Hindi/English only when MOON responses are available. Examples: “Your space is ready, Boss.” “Gemini connection is needed before MOON can reply.”
- **Wordmark & mark:** A custom crescent-and-orbit mark next to a spaced MOON wordmark.
- **Signature brand color:** Moon lilac `#b49aff`.

## Technical structure

- React 18 + TypeScript + Vite; browser UI is served on port 3000.
- `src/App.tsx` holds dashboard views and shared local UI state; `src/components/OrbitalGlobe.tsx` owns the animated canvas; `src/styles.css` owns responsive styling.
- No external runtime AI, microphone, speech synthesis, or persistence is assumed. The present repository has no verified Gemini credentials or supported Gemini Live/TTS endpoint. Chat, Live Mic, and Gemini Leda audio states therefore remain clearly marked as setup-required; the browser does not call `speechSynthesis` or browser speech recognition.
- Add `public/manus-routes.json` to declare the served `/` route before starting Preview.


## Android package

- Capacitor 8.7.1 wraps the existing Vite `dist/` assets in an Android WebView. `capacitor.config.ts` declares `com.moon.paruu`; the generated `android/` Gradle project is the native container.
- `pnpm android:build` builds web assets, syncs them into Android, and runs Gradle `assembleDebug`. It produces an installable debug-signed APK; release signing and Play distribution are outside the current scope.
- The app wrapper does not bundle the Express server, Gemini API key, or Gemini UI integration. Chat, Live Mic, and TTS remain setup-required/local-preview in the current dashboard.
