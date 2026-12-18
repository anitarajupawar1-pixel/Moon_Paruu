import { useEffect, useRef } from "react";
import { registerPlugin } from "@capacitor/core";
import "./moon-gemini";
import "./live-audio";
import "./moon-memory";

const MoonUpdate = registerPlugin<any>("MoonUpdate");
const UPDATE_URL = "https://github.com/anitarajupawar1-pixel/Moon_Paruu/releases/latest/download/MOON.apk";

export default function App() {
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (
        event.source !== frame.current?.contentWindow ||
        event.origin !== window.location.origin ||
        event.data?.type !== "MOON_UPDATE_INSTALL" ||
        event.data?.url !== UPDATE_URL
      ) return;

      try {
        const result = await MoonUpdate.downloadAndInstall({ url: UPDATE_URL });
        frame.current?.contentWindow?.postMessage(
          { type: "MOON_UPDATE_RESULT", result },
          window.location.origin
        );
      } catch (error: any) {
        frame.current?.contentWindow?.postMessage(
          { type: "MOON_UPDATE_RESULT", error: error?.message || "Update failed" },
          window.location.origin
        );
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  return (
    <main className="moon-shell">
      <iframe
        ref={frame}
        className="moon-frame"
        src="/moon-original.html"
        title="MOON — The Suchit AI"
        allow="microphone; autoplay"
      />
    </main>
  );
}
