import { useLayoutEffect, useRef, useState } from "react";

type Playback = "idle" | "loading" | "playing" | "failed";

function releaseClip(clip: HTMLAudioElement) {
  clip.pause();
  clip.removeAttribute("src");
  clip.load();
}

export function PronunciationButton({ url }: { url: string }) {
  const activeClip = useRef<HTMLAudioElement | null>(null);
  const [playback, setPlayback] = useState<Playback>("idle");

  useLayoutEffect(() => {
    return () => {
      const clip = activeClip.current;
      activeClip.current = null;
      if (clip) releaseClip(clip);
    };
  }, []);

  function finish(clip: HTMLAudioElement, next: "idle" | "failed") {
    if (clip !== activeClip.current) return;
    activeClip.current = null;
    releaseClip(clip);
    setPlayback(next);
  }

  function togglePlayback() {
    const current = activeClip.current;

    if (current) {
      finish(current, "idle");
      return;
    }
    const clip = new Audio();
    activeClip.current = clip;
    setPlayback("loading");

    function update(next: "loading" | "playing") {
      if (clip === activeClip.current) setPlayback(next);
    }

    function complete() {
      finish(clip, "idle");
    }

    function fail() {
      finish(clip, "failed");
    }

    clip.onplaying = () => update("playing");
    clip.onwaiting = () => update("loading");
    clip.onpause = complete;
    clip.onended = complete;
    clip.onerror = fail;
    clip.src = url;
    void clip.play().catch(fail);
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
