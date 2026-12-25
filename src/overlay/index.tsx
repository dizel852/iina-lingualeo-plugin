import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { SubtitleCue } from "../domain/subtitle";
import {
  decodeMainMessage,
  type LookupView,
  type MainMessage,
  type OverlayMessage,
  overlayInput,
  overlayOutput,
  type WebViewBridge
} from "../shared/bridge";
import { App } from "./App";
import "./style.css";

const bridge = (window as Window & { iina?: WebViewBridge }).iina;
const send = (message: OverlayMessage) =>
  bridge?.postMessage(overlayInput, message);

function Overlay() {
  const [cue, setCue] = useState<SubtitleCue | null>(null);
  const [replacePrimary, setReplacePrimary] = useState(false);
  const [session, setSession] = useState<
    Extract<MainMessage, { type: "session" }>
  >({
    type: "session",
    mode: "demo",
    state: "signed-out"
  });
  const [lookup, setLookup] = useState<LookupView>({ type: "idle" });

  useEffect(() => {
    function handleMainMessage(payload: unknown) {
      const message = decodeMainMessage(payload);

      if (message?.type === "hello") send({ type: "ready" });
      if (message?.type === "cue") setCue(message.cue);
      if (message?.type === "presentation")
        setReplacePrimary(message.replacePrimary);
      if (message?.type === "session") setSession(message);
      if (message?.type === "lookup") setLookup(message.state);
    }

    bridge?.onMessage(overlayOutput, handleMainMessage);
    // Ready also covers a WebView that commits before/after IINA's didFinish event.
    send({ type: "ready" });
  }, []);
  useEffect(() => {
    if (cue) send({ type: "rendered", cueId: cue.id });
  }, [cue]);

  return (
    <App
      cue={cue}
      replacePrimary={replacePrimary}
      session={session.state}
      mode={session.mode}
      lookup={lookup}
      send={send}
    />
  );
}

const root = document.getElementById("root");

if (root)
  createRoot(root, {
    onUncaughtError: () => send({ type: "overlay-failed" })
  }).render(<Overlay />);
