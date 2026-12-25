import { useEffect, useRef } from "react";
import { registerPlugin } from "@capacitor/core";
import "./moon-gemini";
import "./live-audio";
import "./moon-memory";

const MoonUpdate = registerPlugin<any>("MoonUpdate");
const MoonControl = registerPlugin<any>("MoonControl");
const MoonWake = registerPlugin<any>("MoonWake");
const UPDATE_URL = "https://github.com/anitarajupawar1-pixel/Moon_Paruu/releases/latest/download/MOON.apk";

export default function App() {
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (
        event.source !== frame.current?.contentWindow ||
        event.origin !== window.location.origin
      ) return;

      if (event.data?.type === "MOON_CONTROL_REQUEST") {
        const { requestId, action, packageName, setting } = event.data;
        try {
          let result;

          if (action === "openApp") {
            if (typeof packageName !== "string" ||
                !/^[a-zA-Z0-9_]+(\.[a-zA-Z0-9_]+)+$/.test(packageName)) {
              throw new Error("Invalid app package name");
            }
            result = await MoonControl.openApp({ packageName });
          } else if (action === "openSettings") {
            if (!["wifi", "bluetooth", "sound", "display"].includes(setting)) {
              throw new Error("Unsupported settings option");
            }
            result = await MoonControl.openSettings({ setting });
          } else {
            throw new Error("Unsupported phone control action");
          }

          frame.current?.contentWindow?.postMessage(
            { type: "MOON_CONTROL_RESULT", requestId, result },
            window.location.origin
          );
        } catch (error: any) {
          frame.current?.contentWindow?.postMessage(
            { type: "MOON_CONTROL_RESULT", requestId, error: error?.message || "Phone control failed" },
            window.location.origin
          );
        }
        return;
      }

      if (event.data?.type === "MOON_WAKE_REQUEST") {
        const { requestId, action } = event.data;
        try {
          if (action === "start") await MoonWake.startListening();
          else if (action === "stop") await MoonWake.stopListening();
          else throw new Error("Unsupported wake action");
          frame.current?.contentWindow?.postMessage(
            { type: "MOON_WAKE_RESULT", requestId, action, status: "success" },
            window.location.origin
          );
        } catch (error: any) {
          frame.current?.contentWindow?.postMessage(
            { type: "MOON_WAKE_RESULT", requestId, action, error: error?.message || "Wake service failed" },
            window.location.origin
          );
        }
        return;
      }

      if (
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
    let wakeListener: { remove: () => Promise<void> } | undefined;
    MoonWake.addListener("wakeDetected", (data: any) => {
      frame.current?.contentWindow?.postMessage(
        { type: "MOON_WAKE_DETECTED", keyword: data?.keyword || "Hey MOON" },
        window.location.origin
      );
    }).then((listener: any) => { wakeListener = listener; });
    return () => {
      window.removeEventListener("message", handleMessage);
      wakeListener?.remove();
    };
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
