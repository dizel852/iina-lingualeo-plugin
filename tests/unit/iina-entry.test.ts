import { afterEach, expect, test, vi } from "vitest";
import { decodeMainMessage } from "../../src/shared/bridge";

const handlers = new Map<string, (payload?: unknown) => void>();
const emit = (name: string, payload?: unknown) => handlers.get(name)?.(payload);

afterEach(() => {
  handlers.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

test("IINA waits for the overlay, only reads while active, and disposes polling when closed", async () => {
  vi.useFakeTimers();
  const overlay = {
    loadFile: vi.fn(),
    show: vi.fn(),
    hide: vi.fn(),
    setClickable: vi.fn(),
    postMessage: vi.fn(),
    onMessage: (name: string, handler: (payload?: unknown) => void) => {
      handlers.set(name, handler);
    },
  };
  const getString = vi.fn((name: string) =>
    name === "sid" ? "1" : "How are you?",
  );
  const log = vi.fn();
  const getPreference = vi.fn(() => true);
  const item = { selected: false };
  vi.stubGlobal("iina", {
    overlay,
    mpv: { getString },
    core: { window: { loaded: false }, status: { idle: true } },
    event: {
      on: (name: string, handler: (payload?: unknown) => void) => {
        handlers.set(name, handler);
      },
    },
    preferences: { get: getPreference },
    menu: { item: () => item, addItem: vi.fn() },
    console: { log },
  });
  await import("../../src/main/index");
  expect(overlay.loadFile).not.toHaveBeenCalled();
  emit("iina.window-loaded");
  expect(overlay.loadFile).toHaveBeenCalledExactlyOnceWith(
    "overlay/index.html",
  );
  emit("iina.file-loaded");
  emit("iina.plugin-overlay-loaded");
  expect(decodeMainMessage(overlay.postMessage.mock.lastCall?.[1])).toEqual({
    type: "hello",
  });
  vi.advanceTimersByTime(500);
  expect(getString).not.toHaveBeenCalled();
  emit("phase2-overlay", { type: "ready" });
  await vi.advanceTimersByTimeAsync(250);
  expect(getString).toHaveBeenCalledWith("sub-text");
  expect(vi.getTimerCount()).toBe(1);
  const messages = overlay.postMessage.mock.calls.flatMap(
    ([, payload]) => decodeMainMessage(payload) ?? [],
  );
  const cue = messages.flatMap((message) =>
    message.type === "cue" && message.cue ? [message.cue] : [],
  )[0];
  expect(cue?.text).toBe("How are you?");
  emit("phase2-overlay", { type: "rendered", cueId: cue?.id });
  expect(log).toHaveBeenCalledWith(
    "Phase 2: React rendered a primary cue from mpv.",
  );
  emit("mpv.end-file");
  expect(vi.getTimerCount()).toBe(0);
  emit("iina.file-loaded");
  expect(vi.getTimerCount()).toBe(1);
  getPreference.mockReturnValue(false);
  emit("iina.window-main.changed", true);
  expect(vi.getTimerCount()).toBe(0);
  getPreference.mockReturnValue(true);
  emit("iina.window-main.changed", true);
  expect(vi.getTimerCount()).toBe(1);
  emit("iina.window-will-close");
  getString.mockClear();
  vi.advanceTimersByTime(500);
  expect(getString).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
  expect(overlay.setClickable).toHaveBeenLastCalledWith(false);
  expect(overlay.hide).toHaveBeenCalled();
});
