import { afterEach, expect, test, vi } from "vitest";

import { createLoginPrompt, type LoginWindow } from "@/main/login-window";
import { loginInput, loginOutput } from "@/shared/login-bridge";

function setup() {
  let handler: ((value: unknown) => void) | undefined;
  let shown = false;
  const send = vi.fn<LoginWindow["postMessage"]>();
  const close = vi.fn(() => {
    shown = false;
  });
  const prompt = createLoginPrompt({
    loadFile: vi.fn(),
    setProperty: vi.fn(),
    postMessage: send,
    onMessage: (name, fn) => {
      expect(name).toBe(loginInput);
      handler = fn;
    },
    open: () => {
      shown = true;
    },
    close,
    isOpen: () => shown
  });
  return { prompt, close, send, receive: (value: unknown) => handler?.(value) };
}

afterEach(() => vi.useRealTimers());

test("the dedicated form only returns valid credentials for the active prompt", async () => {
  vi.useFakeTimers();
  const { prompt, close, send, receive } = setup();
  const result = prompt.request();
  receive({ type: "ready" });
  const id = send.mock.lastCall?.[1].id;
  expect(send).toHaveBeenCalledWith(loginOutput, { id });
  receive({
    type: "submit",
    id: 0,
    email: "fixture@example.invalid",
    password: "ignore",
    remember: true
  });
  receive({
    type: "submit",
    id,
    email: "fixture@example.invalid",
    password: "",
    remember: true
  });
  expect(close).not.toHaveBeenCalled();
  const credentials = {
    email: "fixture@example.invalid",
    password: " fixture pass ",
    remember: true
  };
  receive({ type: "submit", id, ...credentials });
  await expect(result).resolves.toEqual(credentials);
  expect(close).toHaveBeenCalledTimes(1);
  expect(send.mock.calls).toEqual([[loginOutput, { id }]]);
  expect(vi.getTimerCount()).toBe(0);
});

test("cancelling or closing the prompt does not return credentials", async () => {
  vi.useFakeTimers();
  const { prompt, close, send, receive } = setup();
  const cancelled = prompt.request();
  receive({ type: "ready" });
  const cancelledId = send.mock.lastCall?.[1].id;
  receive({ type: "cancel", id: cancelledId });
  await expect(cancelled).resolves.toBeUndefined();
  const closed = prompt.request();
  receive({ type: "ready" });
  receive({
    type: "submit",
    id: cancelledId,
    email: "fixture@example.invalid",
    password: "old-password",
    remember: false
  });
  expect(close).toHaveBeenCalledTimes(1);
  close();
  await vi.advanceTimersByTimeAsync(250);
  await expect(closed).resolves.toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
});
