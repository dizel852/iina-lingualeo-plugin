import { expect, test, vi } from "vitest";
import { createOverlayController } from "../../src/main/overlay-controller";
import {
  decodeMainMessage,
  encodeMainMessage,
  type MainMessage,
} from "../../src/shared/bridge";

function actualCue(messages: [MainMessage][]) {
  return messages.flatMap(([message]) =>
    message.type === "cue" && message.cue ? [message.cue] : [],
  )[0];
}

function setup() {
  let sample: { text: string; track: string } | null = null;
  const readCue = vi.fn(() => sample);
  const send = vi.fn<(message: MainMessage) => void>();
  const session = vi.fn((): "signed-in" | "signed-out" => "signed-out");
  const signIn = vi.fn(async () => {});
  const signOut = vi.fn();
  const lookup = vi.fn(async (_text: string) => ({
    candidates: [
      { id: "1", text: "fixture", imageUrl: "private image metadata" },
    ],
  }));
  const rendered = vi.fn();
  const controller = createOverlayController({
    readCue,
    send,
    rendered,
    client: { session, signIn, signOut, lookup },
  });
  return {
    controller,
    send,
    session,
    signIn,
    signOut,
    lookup,
    rendered,
    readCue,
    useCue: (text: string, track = "1") => {
      sample = { text, track };
    },
  };
}

test("the Swift-to-WebView envelope carries only safe template-literal characters and round trips text", () => {
  const cue = {
    id: "1",
    trackRole: "primary" as const,
    text: `Кіт — café 🐈\n<em>text</em> \` \${…} \\`,
  };
  const payload = encodeMainMessage({ type: "cue", cue });
  expect(payload.encoded).not.toMatch(/[`$\\]/);
  expect(decodeMainMessage(payload)).toEqual({ type: "cue", cue });
  expect(decodeMainMessage({ encoded: "%" })).toBeUndefined();
  expect(
    decodeMainMessage({
      encoded: encodeURIComponent('{"type":"cue","cue":{"id":"1","text":42}}'),
    }),
  ).toBeUndefined();
});

test("only a ready, enabled player emits changed primary cues; stale and arbitrary input cannot trigger lookup", async () => {
  const { controller, send, lookup, session, useCue, rendered, readCue } =
    setup();
  useCue("How are you?\nDon’t give up.");
  controller.mediaLoaded();
  controller.poll();
  expect(readCue).not.toHaveBeenCalled();
  controller.setEnabled(true);
  await controller.receive({ type: "ready" });
  const cue = actualCue(send.mock.calls);
  expect(cue?.text).toBe("How are you?\nDon’t give up.");
  send.mockClear();
  controller.poll();
  expect(send).not.toHaveBeenCalled();
  await controller.receive({ type: "rendered", cueId: cue?.id });
  expect(rendered).toHaveBeenCalledTimes(1);
  session.mockReturnValue("signed-in");
  await controller.receive({
    type: "lookup",
    cueId: cue?.id,
    text: "arbitrary text",
  });
  await controller.receive({ type: "save", cueId: cue?.id });
  useCue("New cue");
  await controller.receive({ type: "lookup", cueId: cue?.id });
  expect(lookup).not.toHaveBeenCalled();
  controller.setEnabled(false);
  await controller.receive({ type: "sign-in" });
  expect(readCue).toHaveBeenCalledTimes(3);
});

test("demo sign-in and explicitly requested lookup expose renderable fields only", async () => {
  const { controller, send, session, signIn, lookup, signOut, useCue } =
    setup();
  controller.setEnabled(true);
  controller.mediaLoaded();
  useCue(" How are you? ");
  await controller.receive({ type: "ready" });
  const cue = actualCue(send.mock.calls);
  signIn.mockImplementationOnce(async () => {
    session.mockReturnValue("signed-in");
  });
  await controller.receive({ type: "sign-in" });
  await controller.receive({ type: "lookup", cueId: cue?.id });
  expect(lookup).toHaveBeenCalledExactlyOnceWith("How are you?");
  expect(send).toHaveBeenCalledWith({
    type: "lookup",
    state: {
      type: "result",
      expression: "How are you?",
      transcription: undefined,
      candidates: [{ id: "1", text: "fixture" }],
    },
  });
  await controller.receive({ type: "sign-out" });
  expect(signOut).toHaveBeenCalledTimes(1);
});

test("seek and file changes empty the cue and invalidate pending lookup results", async () => {
  const { controller, send, session, lookup, useCue } = setup();
  controller.setEnabled(true);
  controller.mediaLoaded();
  useCue("How are you?");
  await controller.receive({ type: "ready" });
  const cue = actualCue(send.mock.calls);
  session.mockReturnValue("signed-in");
  let resolve:
    | ((value: Awaited<ReturnType<typeof lookup>>) => void)
    | undefined;
  lookup.mockReturnValueOnce(
    new Promise((done) => {
      resolve = done;
    }),
  );
  const reply = controller.receive({ type: "lookup", cueId: cue?.id });
  controller.seekStarted();
  controller.poll();
  expect(send).toHaveBeenCalledWith({ type: "cue", cue: null });
  controller.mediaEnded();
  resolve?.({ candidates: [{ id: "1", text: "stale", imageUrl: "stale" }] });
  await reply;
  expect(send).not.toHaveBeenCalledWith(
    expect.objectContaining({
      state: expect.objectContaining({ type: "result" }),
    }),
  );
});
