export type Playback = "idle" | "loading" | "playing" | "failed";

export function playPronunciation(
  url: string,
  onPlayback: (state: Playback) => void
) {
  const clip = new Audio();
  let stopped = false;

  function stop() {
    if (stopped) return;
    stopped = true;
    clip.pause();
    clip.removeAttribute("src");
    clip.load();
  }

  function finish(state: "idle" | "failed") {
    if (stopped) return;
    stop();
    onPlayback(state);
  }

  function complete() {
    finish("idle");
  }

  function fail() {
    finish("failed");
  }

  function playing() {
    if (!stopped) onPlayback("playing");
  }

  function waiting() {
    if (!stopped) onPlayback("loading");
  }

  clip.onplaying = playing;
  clip.onwaiting = waiting;
  clip.onpause = complete;
  clip.onended = complete;
  clip.onerror = fail;
  clip.src = url;
  onPlayback("loading");
  void clip.play().catch(fail);
  return stop;
}
