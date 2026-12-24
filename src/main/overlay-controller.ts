import type { SubtitleCue } from "../domain/subtitle";
import type { LookupResult } from "../lingualeo/contracts";
import {
  type MainMessage,
  maxLookupLength,
  parseOverlayMessage,
} from "../shared/bridge";

export interface PrimarySample {
  readonly track: string;
  readonly text: string;
}

interface ControllerOptions {
  readCue(): PrimarySample | null;
  send(message: MainMessage): void;
  rendered(): void;
  client: {
    session(): "signed-out" | "signed-in";
    signIn(): Promise<void>;
    signOut(): void;
    lookup(expression: string): Promise<LookupResult>;
  };
}

export function createOverlayController({
  readCue,
  send,
  rendered,
  client,
}: ControllerOptions) {
  let enabled = false;
  let active = false;
  let ready = false;
  let seeking = false;
  let cue: SubtitleCue | null = null;
  let track: string | null = null;
  let cueId = 0;
  let painted = false;
  let lookupGeneration = 0;
  let authGeneration = 0;
  let signingIn = false;

  const canPoll = () => enabled && active && ready && !seeking;
  const postSession = () =>
    send({
      type: "session",
      state: signingIn ? "signing-in" : client.session(),
    });

  function clearLookup() {
    lookupGeneration += 1;
    if (ready) send({ type: "lookup", state: { type: "idle" } });
  }

  function clearCue() {
    track = null;
    cue = null;
    clearLookup();
    if (ready) send({ type: "cue", cue: null });
  }

  function poll() {
    if (!canPoll()) return;
    const sample = readCue();
    const nextTrack = sample?.track ?? null;
    const nextText = sample?.text ?? "";
    const text =
      nextText.length <= 8192 && nextText.trim() ? nextText : undefined;
    if (track === nextTrack && cue?.text === text) return;
    if (track !== nextTrack) clearLookup();
    track = nextTrack;
    cue = text ? { id: String(++cueId), text, trackRole: "primary" } : null;
    send({ type: "cue", cue });
  }

  function signOut() {
    authGeneration += 1;
    signingIn = false;
    client.signOut();
    clearLookup();
    if (ready) postSession();
  }

  async function signIn() {
    if (signingIn || client.session() === "signed-in") return;
    const attempt = ++authGeneration;
    signingIn = true;
    postSession();
    clearLookup();
    try {
      await client.signIn();
    } catch {
      if (authGeneration === attempt)
        send({
          type: "lookup",
          state: { type: "error", message: "Demo sign-in failed." },
        });
    } finally {
      if (authGeneration === attempt) {
        signingIn = false;
        postSession();
      }
    }
  }

  async function lookup(requestedId: string) {
    if (!canPoll()) return;
    poll();
    if (!cue || cue.id !== requestedId) return;
    const expression = cue.text.trim();
    if (expression.length > maxLookupLength) return;
    const request = ++lookupGeneration;
    send({ type: "lookup", state: { type: "loading" } });
    try {
      const result = await client.lookup(expression);
      if (request !== lookupGeneration) return;
      const candidates = result.candidates.map(({ id, text }) => ({
        id,
        text,
      }));
      send({
        type: "lookup",
        state: {
          type: "result",
          expression,
          transcription: result.transcription,
          candidates,
        },
      });
    } catch {
      if (request !== lookupGeneration) return;
      postSession();
      send({
        type: "lookup",
        state: {
          type: "error",
          message:
            client.session() === "signed-out"
              ? "Sign in to the demo first."
              : "Demo lookup failed.",
        },
      });
    }
  }

  return {
    canPoll,
    isReady: () => ready,
    poll,
    setEnabled(value: boolean) {
      if (enabled === value) return;
      enabled = value;
      if (enabled) poll();
      else {
        signOut();
        clearCue();
      }
    },
    overlayLoaded() {
      ready = false;
      clearCue();
      send({ type: "hello" });
    },
    mediaLoaded() {
      active = true;
      seeking = false;
      painted = false;
      clearCue();
      poll();
    },
    mediaEnded() {
      active = false;
      seeking = false;
      clearCue();
    },
    seekStarted() {
      seeking = true;
      clearCue();
    },
    seekFinished() {
      seeking = false;
      poll();
    },
    close() {
      ready = false;
      active = false;
      signOut();
      clearCue();
    },
    async receive(value: unknown) {
      const message = parseOverlayMessage(value);
      if (!message) return;
      if (message.type === "ready") {
        if (ready) return;
        ready = true;
        postSession();
        clearCue();
        poll();
        return;
      }
      if (!enabled || !ready) return;
      if (
        message.type === "rendered" &&
        cue &&
        message.cueId === cue.id &&
        !painted
      ) {
        painted = true;
        rendered();
      } else if (message.type === "sign-in") await signIn();
      else if (message.type === "sign-out") signOut();
      else if (message.type === "lookup") await lookup(message.cueId);
    },
  };
}
