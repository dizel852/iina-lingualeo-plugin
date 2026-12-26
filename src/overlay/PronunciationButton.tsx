import { useLayoutEffect, useRef, useState } from "react";

import { type Playback, playPronunciation } from "./pronunciation-playback";

export function PronunciationButton({ url }: { url: string }) {
  const stopClip = useRef<(() => void) | null>(null);
  const [playback, setPlayback] = useState<Playback>("idle");

  useLayoutEffect(() => {
    return function releaseActiveClip() {
      stopClip.current?.();
      stopClip.current = null;
    };
  }, []);

  function updatePlayback(state: Playback) {
    if (state === "idle" || state === "failed") stopClip.current = null;
    setPlayback(state);
  }

  function togglePlayback() {
    if (stopClip.current) {
      stopClip.current();
      updatePlayback("idle");
    } else {
      stopClip.current = playPronunciation(url, updatePlayback);
    }
  }

  return (
    <>
      <button
        type="button"
        className="pronunciation-button"
        data-clickable
        data-playing={playback === "playing"}
        aria-label={
          playback === "loading" || playback === "playing"
            ? "Stop pronunciation"
            : "Play pronunciation"
        }
        onClick={togglePlayback}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 9v6h4l5 4V5L7 9H3Zm12 0a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12" />
        </svg>
      </button>
      <span className="pronunciation-feedback" role="status">
        {playback === "failed" ? "Couldn’t play pronunciation." : ""}
      </span>
    </>
  );
}
