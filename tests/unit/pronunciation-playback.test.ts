import { afterEach, expect, test, vi } from "vitest";

import { playPronunciation } from "../../src/overlay/pronunciation-playback";

const url = "https://audiocdn.lingualeo.com/v2/2/phrase.mp3";

function useFakeAudio() {
  const clip = {
    src: "",
    play: vi.fn(async () => {}),
    pause: vi.fn(),
    load: vi.fn(),
    removeAttribute: vi.fn(),
    onplaying: () => {},
    onwaiting: () => {},
    onended: () => {},
    onerror: () => {}
  };
  vi.stubGlobal("Audio", function fakeAudio() {
    return clip;
  });
  return clip;
}

afterEach(() => vi.unstubAllGlobals());

test("highlights only once playback starts and clears on buffering or completion", () => {
  const clip = useFakeAudio();
  const update = vi.fn();

  playPronunciation(url, update);
  expect(clip.src).toBe(url);
  expect(clip.play).toHaveBeenCalledOnce();
  expect(update.mock.calls).toEqual([["loading"]]);

  clip.onplaying();
  clip.onwaiting();
  clip.onplaying();
  clip.onended();
  expect(update.mock.calls).toEqual([
    ["loading"],
    ["playing"],
    ["loading"],
    ["playing"],
    ["idle"]
  ]);
  expect(clip.removeAttribute).toHaveBeenCalledExactlyOnceWith("src");
});

test("stopping or disposing a clip cancels loading and ignores late events", () => {
  const clip = useFakeAudio();
  const update = vi.fn();
  const stop = playPronunciation(url, update);

  stop();
  stop();
  clip.onplaying();
  clip.onerror();
  expect(clip.pause).toHaveBeenCalledOnce();
  expect(clip.removeAttribute).toHaveBeenCalledExactlyOnceWith("src");
  expect(clip.load).toHaveBeenCalledOnce();
  expect(update.mock.calls).toEqual([["loading"]]);
});

test("reports rejected playback without retrying until asked again", async () => {
  const clip = useFakeAudio();
  const update = vi.fn();
  clip.play.mockRejectedValueOnce(new Error("media unavailable"));

  playPronunciation(url, update);
  await vi.waitFor(() => expect(update).toHaveBeenLastCalledWith("failed"));
  expect(clip.play).toHaveBeenCalledOnce();

  const retry = useFakeAudio();
  playPronunciation(url, update);
  expect(retry.play).toHaveBeenCalledOnce();
  expect(update).toHaveBeenLastCalledWith("loading");
});
