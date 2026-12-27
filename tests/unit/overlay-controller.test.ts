import { expect, test, vi } from "vitest";

import type { SubtitleCue } from "@/domain/subtitle";
import type { SaveResult, VocabularyEntry } from "@/domain/vocabulary";
import { type LookupResult, parseLookup } from "@/lingualeo/contracts";
import { ApiError } from "@/lingualeo/transport";
import { createOverlayController } from "@/main/overlay-controller";
import {
  decodeMainMessage,
  encodeMainMessage,
  type MainMessage,
  parseOverlayMessage
} from "@/shared/bridge";

function actualCue(messages: [MainMessage][]) {
  return messages.flatMap(([message]) =>
    message.type === "cue" && message.cue ? [message.cue] : []
  )[0];
}

const select = (cue: SubtitleCue | undefined, start: number, end: number) => ({
  type: "select-expression",
  cueId: cue?.id,
  start,
  end
});

function setup() {
  let sample: { text: string; track: string; start?: number } | null = null;
  const readCue = vi.fn(() => sample);
  const send = vi.fn<(message: MainMessage) => void>();
  const session = vi.fn((): "signed-in" | "signed-out" => "signed-out");
  const signIn = vi.fn(async () => {});
  const signOut = vi.fn();
  const lookup = vi.fn(
    async (_text: string): Promise<LookupResult> => ({
      candidates: [
        { id: "1", text: "fixture", imageUrl: "private image metadata" }
      ]
    })
  );
  const add = vi.fn(
    async (_entry: VocabularyEntry): Promise<SaveResult> => ({
      state: "confirmed"
    })
  );
  const wordSetId = vi.fn((): number | undefined => undefined);
  let paused = false;
  let visible = true;
  const pause = vi.fn(() => {
    paused = true;
  });
  const resume = vi.fn(() => {
    paused = false;
  });
  const setPrimaryVisible = vi.fn((value: boolean) => {
    visible = value;
  });
  const client = { session, signIn, signOut, lookup, add };
  const controller = createOverlayController({
    readCue,
    send,
    onOverlayFailed: vi.fn(),
    player: {
      pause,
      resume,
      setPrimaryVisible,
      isPaused: () => paused,
      isPrimaryVisible: () => visible
    },
    pauseOnLookup: () => true,
    client,
    wordSetId
  });
  controller.setReplacePrimary(true);
  controller.overlayLoaded();
  return {
    controller,
    send,
    session,
    signIn,
    signOut,
    lookup,
    setPrimaryVisible,
    pause,
    resume,
    readCue,
    add,
    wordSetId,
    setPaused: (value: boolean) => {
      paused = value;
      controller.pauseChanged(value);
    },
    useCue: (text: string, track = "1", start?: number) => {
      sample = { text, track, start };
    }
  };
}

async function setupSignedInCue(text: string) {
  const fixture = setup();
  const { controller, session, send, useCue: setCue } = fixture;
  setCue(text);
  controller.setEnabled(true);
  controller.mediaLoaded();
  session.mockReturnValue("signed-in");
  await controller.receive({ type: "ready" });
  return { ...fixture, cue: actualCue(send.mock.calls) };
}

function lookupUpdates(send: ReturnType<typeof setup>["send"]) {
  return send.mock.calls.flatMap(([message]) =>
    message.type === "lookup" ? [message.state] : []
  );
}

function deferLookup(lookup: ReturnType<typeof setup>["lookup"]) {
  let resolve!: (result: Awaited<ReturnType<typeof lookup>>) => void;
  let reject!: (error: Error) => void;
  lookup.mockReturnValueOnce(
    new Promise((done, fail) => {
      resolve = done;
      reject = fail;
    })
  );
  return { resolve, reject };
}

test("the Swift-to-WebView envelope carries only safe template-literal characters and round trips text", () => {
  const cue = {
    id: "1",
    trackRole: "primary" as const,
    text: `Кіт — café 🐈\n<em>text</em> \` \${…} \\`
  };
  const payload = encodeMainMessage({ type: "cue", cue });
  expect(payload.encoded).not.toMatch(/[`$\\]/);
  expect(decodeMainMessage(payload)).toEqual({ type: "cue", cue });
  expect(decodeMainMessage({ encoded: "%" })).toBeUndefined();
  expect(
    decodeMainMessage({
      encoded: encodeURIComponent('{"type":"cue","cue":{"id":"1","text":42}}')
    })
  ).toBeUndefined();
});

test("the bridge carries sign-in progress and rejects invalid session states", () => {
  const message = { type: "session", state: "signing-in" } as const;
  expect(decodeMainMessage(encodeMainMessage(message))).toEqual(message);
  expect(
    decodeMainMessage({
      encoded: encodeURIComponent('{"type":"session","state":"invalid"}')
    })
  ).toBeUndefined();
});

test("the bridge accepts an end offset of 8192 but rejects 8193", () => {
  const message = {
    type: "select-expression",
    cueId: "1",
    start: 8190,
    end: 8192
  };

  expect(parseOverlayMessage(message)).toEqual(message);
  expect(parseOverlayMessage({ ...message, end: 8193 })).toBeUndefined();
});

test.each([
  [-1, 1],
  [0, 1.5],
  [2, 1],
  [1, 1],
  [0, "1"]
])("the bridge rejects malformed offsets (%s, %s)", (start, end) => {
  expect(
    parseOverlayMessage({ type: "select-expression", cueId: "1", start, end })
  ).toBeUndefined();
});

test("a cue is interactive at 8192 UTF-16 code units but not at 8193", async () => {
  const text = `${" ".repeat(8190)}𐐀`;
  const { controller, send, lookup, useCue, cue } =
    await setupSignedInCue(text);
  expect(cue?.text).toBe(text);
  await controller.receive(select(cue, 8190, 8192));
  expect(lookup).toHaveBeenCalledExactlyOnceWith("𐐀");

  useCue(`${text}!`);
  controller.poll();
  expect(send).toHaveBeenLastCalledWith({ type: "cue", cue: null });
});

test("only a valid range on the current cue can look up a word without its punctuation", async () => {
  const { controller, lookup, cue } = await setupSignedInCue("“𐐀!”");
  const beyondCue = select(cue, 1, 6);
  expect(parseOverlayMessage(beyondCue)).toEqual(beyondCue);
  await controller.receive(beyondCue);
  await controller.receive(select(cue, 1, 2.5));
  await controller.receive(select(cue, 1, 2));
  expect(lookup).not.toHaveBeenCalled();

  await controller.receive(select(cue, 1, 3));
  expect(lookup).toHaveBeenCalledExactlyOnceWith("𐐀");
});

test("only a ready, enabled player emits changed primary cues; stale and arbitrary input cannot trigger lookup", async () => {
  const {
    controller,
    send,
    lookup,
    session,
    useCue,
    setPrimaryVisible,
    readCue
  } = setup();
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
  expect(setPrimaryVisible).not.toHaveBeenCalled();
  await controller.receive({ type: "rendered", cueId: cue?.id });
  expect(setPrimaryVisible).toHaveBeenCalledExactlyOnceWith(false);
  session.mockReturnValue("signed-in");
  await controller.receive({
    ...select(cue, 0, 3),
    text: "arbitrary text"
  });
  await controller.receive({ type: "save", cueId: cue?.id });
  useCue("New cue");
  await controller.receive(select(cue, 0, 3));
  expect(lookup).not.toHaveBeenCalled();
  expect(setPrimaryVisible).toHaveBeenCalledExactlyOnceWith(false);
  controller.setEnabled(false);
  expect(setPrimaryVisible).toHaveBeenLastCalledWith(true);
  await controller.receive({ type: "sign-in" });
  expect(readCue).toHaveBeenCalledTimes(4);
});

test("a failed overlay cannot become ready again before a new load", async () => {
  const { controller, readCue, send, useCue } = setup();
  useCue("How are you?");
  controller.mediaLoaded();
  controller.setEnabled(true);
  await controller.receive({ type: "ready" });
  controller.overlayFailed();
  send.mockClear();
  readCue.mockClear();

  await controller.receive({ type: "ready" });
  controller.setEnabled(true);
  expect(send).not.toHaveBeenCalled();
  expect(readCue).not.toHaveBeenCalled();

  controller.overlayLoaded();
  await controller.receive({ type: "ready" });
  expect(actualCue(send.mock.calls)?.text).toBe("How are you?");
});

test("sign-in and explicitly requested lookup expose renderable fields only", async () => {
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
  const pronunciationUrl = "https://audiocdn.lingualeo.com/v2/2/phrase.mp3";
  lookup.mockResolvedValueOnce({
    pronunciationUrl,
    candidates: [{ id: "1", text: "fixture", imageUrl: "private metadata" }]
  });
  await controller.receive(select(cue, 1, 12));
  await controller.receive({
    cueId: cue?.id,
    start: 1,
    end: 12,
    type: "sign-in"
  });
  expect(lookup).toHaveBeenCalledExactlyOnceWith("How are you");
  expect(send).toHaveBeenCalledWith({
    type: "lookup",
    state: {
      type: "result",
      lookupId: expect.any(Number),
      expression: "How are you",
      context: " How are you? ",
      selection: { cueId: cue?.id, start: 1, end: 12 },
      transcription: undefined,
      pronunciationUrl,
      saveUnavailable: true,
      candidates: [{ id: "1", text: "fixture" }]
    }
  });
  controller.signOut();
  expect(signOut).toHaveBeenCalledTimes(1);
});

test("closing the player clears the popup without resuming playback", async () => {
  const { controller, cue, send, resume } =
    await setupSignedInCue("How are you?");
  await controller.receive(select(cue, 0, 11));
  send.mockClear();

  controller.close();

  expect(send).toHaveBeenCalledWith({
    type: "lookup",
    state: { type: "idle" }
  });
  expect(resume).not.toHaveBeenCalled();
});

test("hiding the same subtitle track dismisses the lookup and releases its pause", async () => {
  const {
    controller,
    send,
    session,
    useCue,
    setPrimaryVisible,
    pause,
    resume
  } = setup();
  controller.setReplacePrimary(false);
  useCue("How are you?");
  controller.setEnabled(true);
  controller.mediaLoaded();
  session.mockReturnValue("signed-in");
  await controller.receive({ type: "ready" });
  await controller.receive(select(actualCue(send.mock.calls), 0, 12));
  expect(pause).toHaveBeenCalledTimes(1);

  setPrimaryVisible(false);
  controller.poll();
  expect(send).toHaveBeenCalledWith({
    type: "lookup",
    state: { type: "idle" }
  });
  expect(send).toHaveBeenLastCalledWith({ type: "cue", cue: null });
  expect(resume).toHaveBeenCalledTimes(1);
});

test("hover pause is opt-in, releases on exit or disable, and respects an existing pause", async () => {
  const { controller, pause, resume, setPaused } = setup();
  const enter = () => controller.receive({ type: "hover", inside: true });
  const leave = () => controller.receive({ type: "hover", inside: false });
  controller.setEnabled(true);
  controller.mediaLoaded();
  await controller.receive({ type: "ready" });
  await enter();
  expect(pause).not.toHaveBeenCalled();

  controller.setPauseOnHover(true);
  await controller.receive({ type: "hover", inside: "true" });
  expect(pause).not.toHaveBeenCalled();
  await enter();
  await enter();
  expect(pause).toHaveBeenCalledTimes(1);
  await leave();
  expect(resume).toHaveBeenCalledTimes(1);

  setPaused(true);
  await enter();
  await leave();
  expect(resume).toHaveBeenCalledTimes(1);
  setPaused(false);
  await enter();
  setPaused(false);
  await leave();
  expect(resume).toHaveBeenCalledTimes(1);

  await enter();
  controller.setPauseOnHover(false);
  expect(resume).toHaveBeenCalledTimes(2);
  controller.setPauseOnHover(true);
  await enter();
  controller.setEnabled(false);
  expect(resume).toHaveBeenCalledTimes(3);
  await enter();
  expect(pause).toHaveBeenCalledTimes(4);
});

test("hover and lookup each keep the plugin's pause until both are released", async () => {
  const { controller, useCue, send, session, pause, resume } = setup();
  useCue("How are you?");
  controller.setEnabled(true);
  controller.setPauseOnHover(true);
  controller.mediaLoaded();
  session.mockReturnValue("signed-in");
  await controller.receive({ type: "ready" });
  const cue = actualCue(send.mock.calls);
  const enter = () => controller.receive({ type: "hover", inside: true });
  const leave = () => controller.receive({ type: "hover", inside: false });
  const close = () => controller.receive({ type: "close-lookup" });
  const lookup = () => controller.receive(select(cue, 0, 12));

  await enter();
  await lookup();
  await leave();
  expect(resume).not.toHaveBeenCalled();
  await close();
  expect(resume).toHaveBeenCalledTimes(1);

  await lookup();
  await enter();
  await close();
  expect(resume).toHaveBeenCalledTimes(1);
  await leave();
  expect(resume).toHaveBeenCalledTimes(2);
  expect(pause).toHaveBeenCalledTimes(2);
});

test("a lookup after session expiry updates the overlay sign-in control", async () => {
  const { controller, send, session, useCue, lookup } = setup();
  useCue("How are you?");
  controller.setEnabled(true);
  controller.mediaLoaded();
  session.mockReturnValue("signed-in");
  await controller.receive({ type: "ready" });
  expect(send).toHaveBeenCalledWith({
    type: "session",
    state: "signed-in"
  });

  session.mockReturnValue("signed-out");
  await controller.receive(select(actualCue(send.mock.calls), 0, 12));
  expect(lookup).not.toHaveBeenCalled();
  expect(send).toHaveBeenCalledWith({
    type: "session",
    state: "signed-out"
  });
});

test("a current lookup rejection shows the provider error for the selected expression", async () => {
  const { controller, send, lookup, cue } =
    await setupSignedInCue("How are you?");
  const reply = deferLookup(lookup);
  const pending = controller.receive(select(cue, 0, 3));
  reply.reject(new ApiError("timeout"));
  await pending;

  expect(send).toHaveBeenLastCalledWith({
    type: "lookup",
    state: {
      type: "error",
      expression: "How",
      selection: { cueId: cue?.id, start: 0, end: 3 },
      message: "LinguaLeo did not respond in time."
    }
  });
});

test.each(["unchanged", "signed out", "signed out and back in"])(
  "a dismissed lookup can report session expiry only for the same sign-in (%s)",
  async function reportsExpiryOnlyForCurrentSession(change) {
    const { controller, send, session, signIn, lookup, cue } =
      await setupSignedInCue("How are you?");
    const reply = deferLookup(lookup);
    const pending = controller.receive(select(cue, 0, 3));
    await controller.receive({ type: "close-lookup" });
    if (change !== "unchanged") {
      session.mockReturnValue("signed-out");
      controller.signOut();
    }
    if (change === "signed out and back in") {
      signIn.mockImplementationOnce(async () => {
        session.mockReturnValue("signed-in");
      });
      await controller.receive(select(cue, 0, 3));
      await controller.receive({
        cueId: cue?.id,
        start: 0,
        end: 3,
        type: "sign-in"
      });
      expect(send).toHaveBeenCalledWith({
        type: "session",
        state: "signed-in"
      });
    }
    send.mockClear();

    if (change === "unchanged") session.mockReturnValue("signed-out");
    reply.reject(new ApiError("sign-in-required", 401));
    await pending;

    expect(send.mock.calls).toEqual(
      change === "unchanged" ? [[{ type: "session", state: "signed-out" }]] : []
    );
  }
);

test("a failed save progress publish sends no write and a fresh selection can save after reopening", async () => {
  const { controller, session, useCue, send, add, wordSetId } = setup();
  useCue("How are you?");
  wordSetId.mockReturnValue(42);
  session.mockReturnValue("signed-in");
  controller.setEnabled(true);
  controller.mediaLoaded();
  await controller.receive({ type: "ready" });

  async function selectAndChooseTranslation() {
    await controller.receive(select(actualCue(send.mock.calls), 0, 12));
    const result = send.mock.lastCall?.[0];

    if (result?.type !== "lookup" || result.state.type !== "result")
      throw Error("missing live result");
    return {
      type: "save-translation",
      lookupId: result.state.lookupId,
      candidateId: "1"
    };
  }

  const initialChoice = await selectAndChooseTranslation();
  send.mockImplementationOnce(() => {
    throw Error("WebView unavailable");
  });
  // The IINA message listener sends rejected handlers through overlay fallback.
  await controller.receive(initialChoice).catch(controller.overlayFailed);
  expect(send.mock.lastCall?.[0]).toMatchObject({
    type: "lookup",
    state: { candidates: [{ save: { state: "saving" } }] }
  });
  expect(add).not.toHaveBeenCalled();

  send.mockClear();
  controller.setEnabled(true);
  controller.overlayLoaded();
  await controller.receive({ type: "ready" });
  const freshChoice = await selectAndChooseTranslation();
  await controller.receive(freshChoice);
  expect(add).toHaveBeenCalledExactlyOnceWith({
    expression: "How are you?",
    translation: "fixture",
    wordSetId: 42
  });
  expect(send.mock.lastCall?.[0]).toMatchObject({
    type: "lookup",
    state: { candidates: [{ save: { state: "saved" } }] }
  });
});

async function savesOnlyOnceAfterUnconfirmedWrite(outcome: string) {
  const { controller, session, useCue: setCue, send, add, wordSetId } = setup();
  wordSetId.mockReturnValue(42);
  setCue("How are you?");
  controller.setEnabled(true);
  controller.mediaLoaded();
  await controller.receive({ type: "ready" });
  session.mockReturnValue("signed-in");
  await controller.receive(select(actualCue(send.mock.calls), 0, 12));
  const result = send.mock.lastCall?.[0];
  if (result?.type !== "lookup" || result.state.type !== "result")
    throw Error("missing lookup result");
  const message = {
    type: "save-translation",
    lookupId: result.state.lookupId,
    candidateId: "1"
  };
  await controller.receive({ ...message, candidateId: ["1"] });
  await controller.receive({ ...message, candidateId: "forged" });
  await controller.receive({ ...message, candidateId: "99" });
  await controller.receive({ ...message, lookupId: message.lookupId + 1 });
  await controller.receive({ ...message, text: "forged" });
  expect(add).not.toHaveBeenCalled();
  if (outcome === "unknown")
    add.mockResolvedValueOnce({ state: "unknown", reason: "timeout" });
  else add.mockRejectedValueOnce(new Error("Provider unavailable"));
  await Promise.all([controller.receive(message), controller.receive(message)]);
  await controller.receive(message);
  expect(add).toHaveBeenCalledExactlyOnceWith({
    expression: "How are you?",
    translation: "fixture",
    wordSetId: 42
  });
  expect(lookupUpdates(send).at(-1)).toMatchObject({
    type: "result",
    completedCandidateId: "1",
    candidates: [
      {
        save: {
          state: "unknown",
          message: expect.stringContaining("Check")
        }
      }
    ]
  });
}

test.each(["unknown", "throws"])(
  "saves only once (%s)",
  savesOnlyOnceAfterUnconfirmedWrite
);

test("adds trimmed custom text to the current word set and shows it only in that popup", async function saveCustomTranslation() {
  const { controller, send, cue, lookup, add, wordSetId } =
    await setupSignedInCue("How are you?");
  wordSetId.mockReturnValue(42);
  lookup.mockResolvedValue({ candidates: [{ id: "1", text: " fixture " }] });
  const selection = select(cue, 0, 12);
  await controller.receive(selection);
  const result = lookupUpdates(send).at(-1);

  if (result?.type !== "result") throw Error("missing lookup result");
  const custom = {
    type: "save-custom-translation",
    lookupId: result.lookupId,
    text: "  Как дела?  "
  };
  await controller.receive({ ...custom, lookupId: result.lookupId + 1 });
  await controller.receive({ ...custom, text: "   " });
  await controller.receive({ ...custom, text: "a".repeat(501) });
  await controller.receive({ ...custom, text: ["Как дела?"] });
  await controller.receive({ ...custom, expression: "forged" });
  await controller.receive({ ...custom, text: " fixture " });
  expect(add).not.toHaveBeenCalled();

  await controller.receive(custom);
  await controller.receive({ ...custom, text: "Как поживаете?" });
  await controller.receive({
    type: "save-translation",
    lookupId: result.lookupId,
    candidateId: "1"
  });
  expect(add).toHaveBeenCalledExactlyOnceWith({
    expression: "How are you?",
    translation: "Как дела?",
    wordSetId: 42
  });
  expect(lookupUpdates(send).at(-1)).toMatchObject({
    type: "result",
    candidates: [
      { text: " fixture " },
      { text: "Как дела?", save: { state: "saved" } }
    ]
  });
  await controller.receive({ type: "close-lookup" });
  await controller.receive(selection);
  expect(lookupUpdates(send).at(-1)).toMatchObject({
    type: "result",
    candidates: [{ text: " fixture " }]
  });
  const reopened = lookupUpdates(send).at(-1);

  if (reopened?.type !== "result") throw Error("missing lookup result");
  await controller.receive({ ...custom, lookupId: reopened.lookupId });
  expect(add).toHaveBeenCalledTimes(1);
  await controller.receive({
    type: "save-translation",
    lookupId: reopened.lookupId,
    candidateId: "1"
  });
  expect(add).toHaveBeenCalledTimes(2);
});

test("a rejected custom save can be corrected, but an uncertain write stays blocked", async function recoverCustomSave() {
  const { controller, send, cue, lookup, add, wordSetId } =
    await setupSignedInCue("How are you?");
  wordSetId.mockReturnValue(42);
  lookup.mockResolvedValue({ candidates: [] });
  const selection = select(cue, 0, 12);
  await controller.receive(selection);
  const result = lookupUpdates(send).at(-1);

  if (result?.type !== "result") throw Error("missing lookup result");
  const custom = {
    type: "save-custom-translation",
    lookupId: result.lookupId,
    text: "Как дела?"
  };
  add.mockResolvedValueOnce({ state: "rejected", reason: "application" });
  await controller.receive(custom);
  expect(lookupUpdates(send).at(-1)).toMatchObject({
    candidates: [{ text: "Как дела?", save: { state: "rejected" } }]
  });
  add.mockResolvedValueOnce({ state: "unknown", reason: "timeout" });
  await controller.receive({ ...custom, text: "Как вы?" });
  await controller.receive({ ...custom, text: "Как поживаете?" });
  expect(lookupUpdates(send).at(-1)).toMatchObject({
    candidates: [{ text: "Как вы?", save: { state: "unknown" } }]
  });

  await controller.receive({ type: "close-lookup" });
  await controller.receive(selection);
  const reopened = lookupUpdates(send).at(-1);

  if (reopened?.type !== "result") throw Error("missing lookup result");
  expect(reopened.candidates).toEqual([]);
  await controller.receive({
    ...custom,
    lookupId: reopened.lookupId,
    text: "Как вы?"
  });
  expect(lookupUpdates(send).at(-1)).toMatchObject({
    candidates: [{ text: "Как вы?", save: { state: "unknown" } }]
  });
  expect(add.mock.calls.map(([entry]) => entry.translation)).toEqual([
    "Как дела?",
    "Как вы?"
  ]);
  await controller.receive({
    ...custom,
    lookupId: reopened.lookupId,
    text: "Как поживаете?"
  });
  expect(add).toHaveBeenLastCalledWith({
    expression: "How are you?",
    translation: "Как поживаете?",
    wordSetId: 42
  });
});

test.each(["rejected", "unknown"] as const)(
  "only a rejection allows another choice in the same popup after a %s outcome",
  async function chooseAfterSave(state) {
    const { controller, send, cue, lookup, add, wordSetId } =
      await setupSignedInCue("How are you?");
    wordSetId.mockReturnValue(42);
    lookup.mockResolvedValue({
      candidates: ["first", "second", "first", "second"].map((text, index) => ({
        id: String(index),
        text,
        imageUrl: "private image metadata"
      }))
    });
    const selection = select(cue, 0, 12);
    await controller.receive(selection);
    const result = lookupUpdates(send).at(-1);

    if (result?.type !== "result") throw Error("missing lookup result");
    const choice = {
      type: "save-translation",
      lookupId: result.lookupId,
      candidateId: "0"
    };
    add.mockResolvedValueOnce(
      state === "unknown"
        ? { state, reason: "timeout" }
        : { state, reason: "application" }
    );
    await controller.receive(choice);
    expect(lookupUpdates(send).at(-1)).toMatchObject({
      type: "result",
      lookupId: result.lookupId,
      candidates: [
        { save: { state } },
        { text: "second" },
        { save: { state } },
        { text: "second" }
      ]
    });
    await controller.receive({ ...choice, candidateId: "3" });
    await controller.receive(choice);
    expect(add.mock.calls.map(([entry]) => entry.translation)).toEqual(
      state === "unknown" ? ["first"] : ["first", "second"]
    );
    const afterChoice = lookupUpdates(send).at(-1);
    expect(afterChoice).toMatchObject({
      type: "result",
      completedCandidateId: state === "unknown" ? "0" : "3"
    });
    if (state === "rejected")
      expect(afterChoice).toMatchObject({
        candidates: [
          { id: "0", save: { state: "rejected" } },
          { id: "2", save: { state: "rejected" } },
          { id: "3", save: { state: "saved" } }
        ]
      });

    await controller.receive({ type: "close-lookup" });
    await controller.receive(selection);
    const reopened = lookupUpdates(send).at(-1);

    if (reopened?.type !== "result") throw Error("missing reopened lookup");
    const blockedId = state === "unknown" ? "2" : "1";
    const availableId = state === "unknown" ? "1" : "0";
    add.mockClear();
    await controller.receive({
      ...choice,
      lookupId: reopened.lookupId,
      candidateId: blockedId
    });
    expect(add).not.toHaveBeenCalled();
    await controller.receive({
      ...choice,
      lookupId: reopened.lookupId,
      candidateId: availableId
    });
    expect(add).toHaveBeenCalledExactlyOnceWith({
      expression: "How are you?",
      translation: state === "unknown" ? "second" : "first",
      wordSetId: 42
    });
  }
);

test("lookup puts vocabulary members first, then ranks by community vote count without breaking ties", async () => {
  const { controller, send, cue, lookup } = await setupSignedInCue("Hello");
  lookup.mockResolvedValueOnce(
    parseLookup({
      status: "ok",
      translate: [
        { tr: "negative", votes: -1 },
        { tr: "popular", votes: 1000 },
        { tr: "member", votes: 100, ut: null },
        { tr: "member", votes: 1, ut: 1 },
        { tr: "member", votes: 200, ut: 1 },
        { tr: "missing" },
        { tr: "top member", votes: 5, ut: 1 },
        { tr: "equally popular", votes: 1000, ut: null },
        { tr: "fractional", votes: 2.5 },
        { tr: "not a count", votes: true },
        { tr: "zero", votes: 0 },
        { tr: "quarter", votes: 250 },
        { tr: "half", votes: 500 },
        { tr: "three quarters", votes: 750 },
        { tr: "above three quarters", votes: 751 }
      ]
    })
  );

  await controller.receive(select(cue, 0, 5));

  const result = lookupUpdates(send).at(-1);

  if (result?.type !== "result") throw Error("missing lookup result");
  expect(result.candidates).toEqual([
    { id: "6", text: "top member", inVocabulary: true, popularityDots: 1 },
    { id: "3", text: "member", inVocabulary: true, popularityDots: 1 },
    { id: "1", text: "popular", popularityDots: 4 },
    { id: "7", text: "equally popular", popularityDots: 4 },
    { id: "14", text: "above three quarters", popularityDots: 4 },
    { id: "13", text: "three quarters", popularityDots: 3 },
    { id: "12", text: "half", popularityDots: 2 },
    { id: "11", text: "quarter", popularityDots: 1 },
    { id: "0", text: "negative" },
    { id: "5", text: "missing" },
    { id: "8", text: "fractional" },
    { id: "9", text: "not a count" },
    { id: "10", text: "zero", popularityDots: 0 }
  ]);
});

test("rounds a safe-integer vote count just above 75% up to four dots", async () => {
  const { controller, send, cue, lookup } = await setupSignedInCue("Hello");
  lookup.mockResolvedValueOnce({
    candidates: [
      { id: "0", text: "highest", communityVoteCount: 9007199254740989 },
      { id: "1", text: "just above", communityVoteCount: 6755399441055742 },
      { id: "2", text: "just below", communityVoteCount: 6755399441055741 }
    ]
  });

  await controller.receive(select(cue, 0, 5));

  expect(lookupUpdates(send).at(-1)).toMatchObject({
    candidates: [
      { popularityDots: 4 },
      { popularityDots: 4 },
      { popularityDots: 3 }
    ]
  });
});

test("publishes inactive popularity for every valid zero when no translation has votes", async () => {
  const { controller, send, cue, lookup } = await setupSignedInCue("Hello");
  lookup.mockResolvedValueOnce({
    candidates: [
      { id: "0", text: "first", communityVoteCount: 0 },
      { id: "1", text: "second", communityVoteCount: 0 }
    ]
  });

  await controller.receive(select(cue, 0, 5));

  expect(lookupUpdates(send).at(-1)).toMatchObject({
    candidates: [{ popularityDots: 0 }, { popularityDots: 0 }]
  });
});

test("saves the usage example from the chosen row when translations have the same text", async () => {
  const { controller, send, cue, lookup, add, wordSetId } =
    await setupSignedInCue("Hello there!");
  wordSetId.mockReturnValue(42);
  lookup.mockResolvedValueOnce({
    candidates: [
      { id: "0", text: "first", usageExample: "She said, ‘Hello!’" },
      { id: "1", text: "first", usageExample: "He replied, ‘hello.’" },
      { id: "2", text: "second" },
      { id: "3", text: "third", usageExample: "Say hello.", inVocabulary: true }
    ]
  });
  await controller.receive(select(cue, 0, 5));
  const result = lookupUpdates(send).at(-1);

  if (result?.type !== "result") throw Error("missing lookup result");
  expect(result.context).toBe("Hello there!");
  expect(result.candidates).toEqual([
    { id: "3", text: "third", usageExample: "Say hello.", inVocabulary: true },
    { id: "0", text: "first", usageExample: "She said, ‘Hello!’" },
    { id: "1", text: "first", usageExample: "He replied, ‘hello.’" },
    { id: "2", text: "second" }
  ]);

  await controller.receive({
    type: "save-translation",
    lookupId: result.lookupId,
    candidateId: "1"
  });
  expect(add).toHaveBeenCalledExactlyOnceWith({
    expression: "Hello",
    translation: "first",
    context: "He replied, ‘hello.’",
    wordSetId: 42
  });
  expect(lookupUpdates(send).at(-1)).toMatchObject({
    candidates: [
      { id: "3", usageExample: "Say hello.", inVocabulary: true },
      {
        id: "1",
        usageExample: "He replied, ‘hello.’",
        save: { state: "saved" }
      },
      { id: "2" }
    ]
  });
});

test("a reopened vocabulary duplicate keeps the suggestion's community popularity", async () => {
  const { controller, send, cue, lookup, wordSetId } = await setupSignedInCue(
    "It's acting up again."
  );
  wordSetId.mockReturnValue(42);
  const selection = select(cue, 5, 14);
  const suggestion = {
    tr: "барахлит, шалит, плохо работает",
    ctx: "It's acting up again.",
    twordId: "137156890",
    votes: 2296,
    ut: null
  };
  const other = { tr: "шалит, плохо работает", votes: 427, ut: null };
  lookup.mockResolvedValueOnce(
    parseLookup({ status: "ok", translate: [suggestion, other] })
  );
  await controller.receive(selection);
  const initial = lookupUpdates(send).at(-1);

  if (initial?.type !== "result") throw Error("missing initial lookup");
  expect(initial.candidates[0]).toMatchObject({ popularityDots: 4 });
  await controller.receive({
    type: "save-translation",
    lookupId: initial.lookupId,
    candidateId: "0"
  });
  await controller.receive({ type: "close-lookup" });
  lookup.mockResolvedValueOnce(
    parseLookup({
      status: "ok",
      translate: [
        suggestion,
        other,
        { ...suggestion, twordId: null, votes: 1, ut: 1 }
      ]
    })
  );
  await controller.receive(selection);

  expect(lookupUpdates(send).at(-1)).toMatchObject({
    candidates: [
      {
        id: "2",
        inVocabulary: true,
        usageExample: suggestion.ctx,
        popularityDots: 4
      },
      { id: "1", popularityDots: 1 }
    ]
  });
});

test("reopening a lookup keeps the first saved duplicate without boosting it in the ranking", async () => {
  const { controller, send, cue, lookup, add, wordSetId } =
    await setupSignedInCue("Hello");
  wordSetId.mockReturnValue(42);
  const selection = select(cue, 0, 5);
  await controller.receive(selection);
  const initial = lookupUpdates(send).at(-1);

  if (initial?.type !== "result") throw Error("missing initial lookup");
  await controller.receive({
    type: "save-translation",
    lookupId: initial.lookupId,
    candidateId: "1"
  });
  expect(add).toHaveBeenCalledTimes(1);
  await controller.receive({ type: "close-lookup" });
  lookup.mockResolvedValueOnce({
    candidates: [
      { id: "2", text: "fixture", communityVoteCount: 1 },
      { id: "3", text: "fixture", communityVoteCount: 10 },
      { id: "4", text: "another", communityVoteCount: 5 }
    ]
  });
  await controller.receive(selection);

  const reopened = lookupUpdates(send).at(-1);

  if (reopened?.type !== "result") throw Error("missing reopened lookup");
  expect(reopened.candidates).toEqual([
    { id: "4", text: "another", popularityDots: 2 },
    { id: "2", text: "fixture", popularityDots: 1, save: { state: "saved" } }
  ]);
});

test.each(["confirmed", "unknown"] as const)(
  "a fresh lookup reconciles vocabulary membership after a %s write",
  async function reopenAfterWrite(state) {
    const { controller, send, cue, lookup, add, wordSetId } =
      await setupSignedInCue("Hello");
    const selection = select(cue, 0, 5);
    wordSetId.mockReturnValue(42);
    lookup.mockResolvedValue({
      candidates: [
        { id: "0", text: "fixture", inVocabulary: false },
        { id: "1", text: "fixture", inVocabulary: true },
        { id: "2", text: "fixture", inVocabulary: true },
        { id: "3", text: "another", inVocabulary: false }
      ]
    });
    await controller.receive(selection);
    expect(lookupUpdates(send).at(-1)).toMatchObject({
      candidates: [
        { id: "1", text: "fixture", inVocabulary: true },
        { id: "3", text: "another" }
      ]
    });
    await controller.receive({ type: "close-lookup" });
    await controller.receive(selection);
    const initial = lookupUpdates(send).at(-1);

    if (initial?.type !== "result") throw Error("missing reopened lookup");
    expect(initial.candidates).toEqual([
      { id: "1", text: "fixture", inVocabulary: true },
      { id: "3", text: "another" }
    ]);
    await controller.receive({
      type: "save-translation",
      lookupId: initial.lookupId,
      candidateId: "1"
    });
    expect(add).not.toHaveBeenCalled();
    add.mockResolvedValueOnce(
      state === "confirmed" ? { state } : { state, reason: "timeout" }
    );
    await controller.receive({
      type: "save-translation",
      lookupId: initial.lookupId,
      candidateId: "3"
    });
    expect(add).toHaveBeenCalledExactlyOnceWith({
      expression: "Hello",
      translation: "another",
      wordSetId: 42
    });
    await controller.receive({ type: "close-lookup" });
    lookup.mockResolvedValueOnce({
      candidates: [{ id: "3", text: "another", inVocabulary: false }]
    });
    await controller.receive(selection);
    const reopened = lookupUpdates(send).at(-1);

    if (reopened?.type !== "result") throw Error("missing reopened lookup");
    expect(reopened.candidates).toEqual([
      state === "confirmed"
        ? { id: "3", text: "another" }
        : {
            id: "3",
            text: "another",
            save: { state: "unknown", message: expect.any(String) }
          }
    ]);
    await controller.receive({
      type: "save-translation",
      lookupId: reopened.lookupId,
      candidateId: "3"
    });
    expect(add).toHaveBeenCalledTimes(state === "confirmed" ? 2 : 1);
  }
);

test("an uncertain write locks the lookup even if publishing session status fails", async () => {
  const { controller, send, cue, lookup, add, wordSetId } =
    await setupSignedInCue("How are you?");
  wordSetId.mockReturnValue(42);
  lookup.mockResolvedValue({
    candidates: ["first", "second"].map((text, index) => ({
      id: String(index),
      text,
      imageUrl: "private image metadata"
    }))
  });
  await controller.receive(select(cue, 0, 12));
  const result = lookupUpdates(send).at(-1);

  if (result?.type !== "result") throw Error("missing lookup result");
  const choice = { type: "save-translation", lookupId: result.lookupId };
  add.mockResolvedValueOnce({ state: "unknown", reason: "timeout" });
  send.mockImplementation((message) => {
    if (message.type === "session") throw Error("WebView unavailable");
  });
  await expect(
    controller.receive({ ...choice, candidateId: "0" })
  ).rejects.toThrow("WebView unavailable");
  await controller.receive({ ...choice, candidateId: "1" });
  expect(add).toHaveBeenCalledTimes(1);
});

test("changing the word set dismisses the old lookup and a fresh choice saves to the new set", async () => {
  const {
    controller,
    send,
    session,
    lookup,
    add,
    wordSetId,
    useCue,
    pause,
    resume
  } = setup();
  useCue("How are you?");
  wordSetId.mockReturnValue(42);
  session.mockReturnValue("signed-in");
  lookup.mockResolvedValue({
    candidates: [
      {
        id: "1",
        text: "first translation",
        imageUrl: "private image metadata"
      },
      {
        id: "2",
        text: "chosen translation",
        imageUrl: "private image metadata"
      }
    ]
  });
  controller.setEnabled(true);
  controller.mediaLoaded();
  await controller.receive({ type: "ready" });
  const selection = select(actualCue(send.mock.calls), 0, 12);
  await controller.receive(selection);
  const initial = lookupUpdates(send).at(-1);

  if (initial?.type !== "result") throw Error("missing initial lookup result");
  const choice = {
    type: "save-translation",
    lookupId: initial.lookupId,
    candidateId: "2"
  };
  expect(pause).toHaveBeenCalledTimes(1);
  expect(resume).not.toHaveBeenCalled();

  wordSetId.mockReturnValue(43);
  await controller.receive(choice);
  expect(add).not.toHaveBeenCalled();
  expect(lookupUpdates(send).at(-1)).toEqual({ type: "idle" });
  expect(pause).toHaveBeenCalledTimes(1);
  expect(resume).toHaveBeenCalledTimes(1);

  wordSetId.mockReturnValue(42);
  await controller.receive(choice);
  expect(add).not.toHaveBeenCalled();
  expect(resume).toHaveBeenCalledTimes(1);

  wordSetId.mockReturnValue(43);
  await controller.receive(selection);
  const fresh = lookupUpdates(send).at(-1);

  if (fresh?.type !== "result") throw Error("missing fresh lookup result");
  await controller.receive({ ...choice, lookupId: fresh.lookupId });
  expect(add).toHaveBeenCalledExactlyOnceWith({
    expression: "How are you?",
    translation: "chosen translation",
    wordSetId: 43
  });
  expect(pause).toHaveBeenCalledTimes(2);
  expect(resume).toHaveBeenCalledTimes(1);
});

function deferSave(add: ReturnType<typeof setup>["add"]) {
  let resolve!: (result: SaveResult) => void;
  add.mockReturnValueOnce(
    new Promise((done) => {
      resolve = done;
    })
  );
  return { resolve };
}

test("a lookup started during a save cannot erase its later confirmation", async () => {
  const { controller, send, cue, lookup, add, wordSetId } =
    await setupSignedInCue("Hello");
  const selection = select(cue, 0, 5);
  wordSetId.mockReturnValue(42);
  await controller.receive(selection);
  const initial = lookupUpdates(send).at(-1);

  if (initial?.type !== "result") throw Error("missing initial lookup");
  const pendingSave = deferSave(add);
  const saving = controller.receive({
    type: "save-translation",
    lookupId: initial.lookupId,
    candidateId: "1"
  });
  await controller.receive({ type: "close-lookup" });
  const pendingLookup = deferLookup(lookup);
  const reopening = controller.receive(selection);
  pendingSave.resolve({ state: "confirmed" });
  await saving;
  pendingLookup.resolve({
    candidates: [{ id: "1", text: "fixture", inVocabulary: false }]
  });
  await reopening;

  expect(lookupUpdates(send).at(-1)).toMatchObject({
    candidates: [{ id: "1", save: { state: "saved" } }]
  });
});

test("a pending save does not prevent clearing confirmation for a different translation", async () => {
  const { controller, send, cue, lookup, add, wordSetId } =
    await setupSignedInCue("Hello");
  const selection = select(cue, 0, 5);
  wordSetId.mockReturnValue(42);
  await controller.receive(selection);
  const initial = lookupUpdates(send).at(-1);

  if (initial?.type !== "result") throw Error("missing initial lookup");
  const choose = { type: "save-translation", candidateId: "1" };
  await controller.receive({ ...choose, lookupId: initial.lookupId });
  await controller.receive({ type: "close-lookup" });
  lookup.mockResolvedValueOnce({ candidates: [{ id: "1", text: "other" }] });
  await controller.receive(selection);
  const other = lookupUpdates(send).at(-1);

  if (other?.type !== "result") throw Error("missing second lookup");
  const pendingSave = deferSave(add);
  const saving = controller.receive({ ...choose, lookupId: other.lookupId });
  await controller.receive({ type: "close-lookup" });
  lookup.mockResolvedValueOnce({
    candidates: [{ id: "1", text: "fixture", inVocabulary: false }]
  });
  await controller.receive(selection);
  pendingSave.resolve({ state: "confirmed" });
  await saving;
  const reopened = lookupUpdates(send).at(-1);

  if (reopened?.type !== "result") throw Error("missing reopened lookup");
  expect(reopened.candidates).toEqual([{ id: "1", text: "fixture" }]);
  await controller.receive({ ...choose, lookupId: reopened.lookupId });
  expect(add).toHaveBeenCalledTimes(3);
});

test.each(["dismissal", "account change", "word-set change"] as const)(
  "a pending save leaves no stale popup after %s",
  async function finishesAfterPopupChange(change) {
    const { controller, session, useCue, send, add, lookup, wordSetId } =
      setup();
    useCue("How are you?");
    wordSetId.mockReturnValue(42);
    session.mockReturnValue("signed-in");
    lookup.mockResolvedValueOnce({
      candidates: ["first", "second"].map((text, index) => ({
        id: String(index),
        text,
        imageUrl: "private image metadata"
      }))
    });
    controller.setEnabled(true);
    controller.mediaLoaded();
    await controller.receive({ type: "ready" });
    await controller.receive(select(actualCue(send.mock.calls), 0, 12));
    const result = lookupUpdates(send).at(-1);

    if (result?.type !== "result") throw Error("missing lookup result");
    const first = deferSave(add);
    const pending = controller.receive({
      type: "save-translation",
      lookupId: result.lookupId,
      candidateId: "0"
    });
    await controller.receive({
      type: "save-translation",
      lookupId: result.lookupId,
      candidateId: "1"
    });
    expect(add).toHaveBeenCalledTimes(1);

    if (change === "dismissal")
      await controller.receive({ type: "close-lookup" });
    if (change === "account change") controller.signOut();
    if (change === "word-set change") wordSetId.mockReturnValue(43);
    first.resolve({ state: "confirmed" });
    await pending;
    expect(add).toHaveBeenCalledExactlyOnceWith({
      expression: "How are you?",
      translation: "first",
      wordSetId: 42
    });
    expect(lookupUpdates(send).at(-1)).toEqual({ type: "idle" });
  }
);

test("a live save requires a destination, stays exclusive across reload, and cannot reopen a dismissed popup", async () => {
  const { controller, session, useCue, send, add, wordSetId } = setup();
  useCue("How are you?");
  controller.setEnabled(true);
  controller.mediaLoaded();
  await controller.receive({ type: "ready" });
  session.mockReturnValue("signed-in");
  const cue = actualCue(send.mock.calls);
  await controller.receive(select(cue, 0, 12));
  let result = send.mock.lastCall?.[0];
  if (result?.type !== "lookup" || result.state.type !== "result")
    throw Error("missing live result");
  expect(result.state.saveUnavailable).toBe(true);
  await controller.receive({
    type: "save-translation",
    lookupId: result.state.lookupId,
    candidateId: "1"
  });
  expect(add).not.toHaveBeenCalled();

  wordSetId.mockReturnValue(42);
  await controller.receive(select(cue, 0, 12));
  result = send.mock.lastCall?.[0];
  if (result?.type !== "lookup" || result.state.type !== "result")
    throw Error("missing live result");
  const reply = deferSave(add);
  const choice = {
    type: "save-translation",
    lookupId: result.state.lookupId,
    candidateId: "1"
  };
  const pending = controller.receive(choice);
  expect(send.mock.lastCall?.[0]).toMatchObject({
    type: "lookup",
    state: { candidates: [{ save: { state: "saving" } }] }
  });

  send.mockClear();
  controller.overlayLoaded();
  await controller.receive({ type: "ready" });
  const reloadedCue = actualCue(send.mock.calls);
  await controller.receive(select(reloadedCue, 0, 3));
  const reloadedResult = send.mock.lastCall?.[0];

  if (
    reloadedResult?.type !== "lookup" ||
    reloadedResult.state.type !== "result"
  )
    throw Error("missing reloaded result");
  expect(reloadedResult.state).toMatchObject({
    expression: "How",
    saving: true
  });
  await controller.receive(choice);
  await controller.receive({
    ...choice,
    lookupId: reloadedResult.state.lookupId
  });
  expect(add).toHaveBeenCalledTimes(1);

  await controller.receive({ type: "close-lookup" });
  reply.resolve({ state: "confirmed" });
  await pending;
  expect(send.mock.lastCall?.[0]).toEqual({
    type: "lookup",
    state: { type: "idle" }
  });
  expect(add).toHaveBeenCalledExactlyOnceWith({
    expression: "How are you?",
    translation: "fixture",
    wordSetId: 42
  });
  await controller.receive(select(reloadedCue, 0, 12));
  expect(send.mock.lastCall?.[0]).toMatchObject({
    type: "lookup",
    state: { candidates: [{ save: { state: "saved" } }] }
  });
});

test.each(["seek", "file change"])(
  "a %s empties the cue and invalidates a pending lookup",
  async function invalidatesLookupOnPlaybackChange(change) {
    const { controller, send, session, lookup, useCue, resume } = setup();
    controller.setEnabled(true);
    controller.mediaLoaded();
    useCue("How are you?");
    await controller.receive({ type: "ready" });
    session.mockReturnValue("signed-in");
    const reply = deferLookup(lookup);
    const pending = controller.receive(
      select(actualCue(send.mock.calls), 0, 11)
    );
    send.mockClear();

    if (change === "seek") {
      controller.seekStarted();
      controller.poll();
      reply.reject(new ApiError("timeout"));
    } else {
      controller.mediaEnded();
      reply.resolve({ candidates: [] });
    }
    await pending;

    expect(send).toHaveBeenCalledWith({ type: "cue", cue: null });
    expect(lookupUpdates(send)).toEqual([{ type: "idle" }]);
    expect(resume).not.toHaveBeenCalled();
  }
);

test("rapid reselection and close while pending cannot replace a newer popup or change playback on completion", async () => {
  const { controller, send, lookup, pause, resume, cue } =
    await setupSignedInCue("How are you?");
  const initialReply = deferLookup(lookup);
  const latestReply = deferLookup(lookup);
  const initial = controller.receive(select(cue, 0, 3));
  send.mockClear();
  const latest = controller.receive(select(cue, 4, 11));
  expect(lookupUpdates(send)).toEqual([
    {
      type: "loading",
      expression: "are you",
      selection: { cueId: cue?.id, start: 4, end: 11 }
    }
  ]);
  send.mockClear();
  initialReply.reject(new ApiError("timeout"));
  await initial;
  expect(send).not.toHaveBeenCalled();

  await controller.receive({ type: "close-lookup" });
  latestReply.resolve({ candidates: [] });
  await latest;
  expect(send.mock.lastCall?.[0]).toEqual({
    type: "lookup",
    state: { type: "idle" }
  });
  expect(pause).toHaveBeenCalledTimes(1);
  expect(resume).toHaveBeenCalledTimes(1);
});

test("native primary stays hidden across cue changes, gaps and seeks on the same track", async () => {
  const { controller, send, useCue, setPrimaryVisible } = setup();
  useCue("Again", "1", 1);
  controller.setEnabled(true);
  controller.mediaLoaded();
  await controller.receive({ type: "ready" });
  const first = actualCue(send.mock.calls);
  await controller.receive({ type: "rendered", cueId: first?.id });
  useCue("Again", "1", 2);
  send.mockClear();
  controller.poll();
  const second = actualCue(send.mock.calls);
  expect(second?.id).not.toBe(first?.id);
  await controller.receive({ type: "rendered", cueId: first?.id });
  await controller.receive({ type: "rendered", cueId: second?.id });
  useCue("");
  controller.poll();
  expect(send).toHaveBeenLastCalledWith({ type: "cue", cue: null });
  controller.seekStarted();
  useCue("After seeking");
  send.mockClear();
  controller.seekFinished();
  const afterSeek = actualCue(send.mock.calls);
  expect(afterSeek?.text).toBe("After seeking");
  await controller.receive({ type: "rendered", cueId: afterSeek?.id });
  expect(setPrimaryVisible).toHaveBeenCalledExactlyOnceWith(false);

  // A different primary track may be bitmap subtitles and must remain visible.
  useCue("", "2");
  controller.poll();
  expect(send).toHaveBeenLastCalledWith({ type: "cue", cue: null });
  expect(setPrimaryVisible.mock.calls).toEqual([[false], [true]]);
});

test.each(["resolves", "rejects"])(
  "the new primary cue replaces the popup when a lookup %s before the next poll",
  async function replacesPopupWhenTrackChanges(outcome) {
    const { controller, send, lookup, useCue, cue } =
      await setupSignedInCue("First cue.");
    const reply = deferLookup(lookup);
    const pending = controller.receive(select(cue, 0, 5));
    send.mockClear();

    useCue("New primary cue.", "2");
    if (outcome === "resolves") reply.resolve({ candidates: [] });
    else reply.reject(new Error("Provider failed"));
    await pending;

    expect(actualCue(send.mock.calls)?.text).toBe("New primary cue.");
    expect(lookupUpdates(send)).toEqual([{ type: "idle" }]);
  }
);

test("failure to publish a cue at lookup completion is not a provider error", async () => {
  const { controller, send, lookup, useCue, cue } =
    await setupSignedInCue("First cue.");
  const reply = deferLookup(lookup);
  const pending = controller.receive(select(cue, 0, 5));
  send.mockClear();
  send.mockImplementationOnce(() => {
    throw new Error("Could not publish cue.");
  });
  useCue("Next cue.");
  reply.resolve({ candidates: [] });

  await expect(pending).rejects.toThrow("Could not publish cue.");
  expect(lookupUpdates(send)).toEqual([]);
});

test("a lookup keeps its frozen original cue as the same track advances", async () => {
  const { controller, send, session, lookup, useCue } = setup();
  useCue("First cue.");
  controller.setEnabled(true);
  controller.mediaLoaded();
  await controller.receive({ type: "ready" });
  session.mockReturnValue("signed-in");
  const reply = deferLookup(lookup);
  const pending = controller.receive(select(actualCue(send.mock.calls), 0, 5));
  send.mockClear();
  useCue("Next cue.");
  reply.resolve({ candidates: [] });
  await pending;

  expect(actualCue(send.mock.calls)?.text).toBe("Next cue.");
  expect(send.mock.lastCall?.[0]).toEqual({
    type: "lookup",
    state: {
      type: "result",
      lookupId: expect.any(Number),
      expression: "First",
      context: "First cue.",
      selection: { cueId: "1", start: 0, end: 5 },
      transcription: undefined,
      saveUnavailable: true,
      candidates: []
    }
  });
});
