import { useEffect, useRef } from "react";
import { registerPlugin } from "@capacitor/core";
import "./moon-gemini";
import "./live-audio";
import "./moon-memory";

const MoonUpdate = registerPlugin<any>("MoonUpdate");
const MoonControl = registerPlugin<any>("MoonControl");
const MoonWake = registerPlugin<any>("MoonWake");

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

      const updateType = event.data?.type;
      if (
        updateType !== "MOON_UPDATE_CHECK" &&
        updateType !== "MOON_UPDATE_INSTALL" &&
        updateType !== "MOON_UPDATE_VERSION"
      ) return;

      const responseType =
        updateType === "MOON_UPDATE_CHECK" ? "MOON_UPDATE_CHECK_RESULT" :
        updateType === "MOON_UPDATE_INSTALL" ? "MOON_UPDATE_INSTALL_RESULT" :
        "MOON_UPDATE_VERSION_RESULT";

      try {
        let result;

        if (updateType === "MOON_UPDATE_CHECK") {
          result = await MoonUpdate.checkAndDownload();
        } else if (updateType === "MOON_UPDATE_INSTALL") {
          result = await MoonUpdate.installDownloaded({
            versionCode: String(event.data?.versionCode || "")
          });
        } else {
          result = await MoonUpdate.getInstalledVersion();
        }

        frame.current?.contentWindow?.postMessage(
          { type: responseType, result },
          window.location.origin
        );
      } catch (error: any) {
        frame.current?.contentWindow?.postMessage(
          {
            type: responseType,
            error: error?.message || "MOON update failed"
          },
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
