import {
  maxLookupLength,
  type SubtitleCue,
  selectExpression,
  subtitleWords
} from "../domain/subtitle";
import type { SaveResult, VocabularyEntry } from "../domain/vocabulary";
import type { LookupResult } from "../lingualeo/contracts";
import { ApiError } from "../lingualeo/transport";
import {
  type CandidateSave,
  type CueRange,
  type LookupMode,
  type LookupView,
  type MainMessage,
  type OverlayMessage,
  parseOverlayMessage
} from "../shared/bridge";
import { createPlaybackInteraction, type Player } from "./playback-interaction";

export interface PrimarySample {
  readonly track: string;
  readonly text: string;
  readonly start?: number;
  readonly end?: number;
}

interface LookupSession {
  session(): "signed-out" | "signed-in";
  signIn(): Promise<void>;
  signOut(): void;
  lookup(expression: string): Promise<LookupResult>;
  add(entry: VocabularyEntry): Promise<SaveResult>;
}

interface ControllerOptions {
  readCue(): PrimarySample | null;
  send(message: MainMessage): void;
  player: Player;
  pauseOnLookup(): boolean;
  wordSetId(): unknown;
  client: LookupSession;
}

function failureMessage(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError)) return fallback;
  if (error.code === "sign-in-required")
    return "Check your sign-in and try again.";
  if (error.code === "access-blocked")
    return "LinguaLeo denied access. Check the supported sign-in method before retrying.";
  if (error.code === "rate-limited")
    return "LinguaLeo is rate-limiting requests. Wait before trying again.";
  if (error.code === "timeout") return "LinguaLeo did not respond in time.";
  return error.status ? `${fallback} (HTTP ${error.status})` : fallback;
}

function saveFeedback(result: SaveResult): CandidateSave {
  if (result.state === "confirmed") return { state: "saved" };
  if (result.state === "unknown")
    return {
      state: "unknown",
      message:
        "Save could not be confirmed. Check your LinguaLeo vocabulary before retrying."
    };
  return {
    state: "rejected",
    message:
      result.reason === "application"
        ? "LinguaLeo rejected the save. Check the destination word-set ID."
        : failureMessage(
            new ApiError(result.reason),
            "Couldn’t save this translation. Try again."
          )
  };
}

function sameSample(
  previous: PrimarySample | null,
  next: PrimarySample | null
) {
  return (
    previous?.text === next?.text &&
    previous?.start === next?.start &&
    previous?.end === next?.end
  );
}

function hasSubtitleWords(text: string) {
  return text.length <= 8192 && subtitleWords(text).length > 0;
}

type ResultView = Extract<LookupView, { type: "result" }>;

export function createOverlayController({
  readCue,
  send,
  player,
  pauseOnLookup,
  wordSetId,
  client: initialClient
}: ControllerOptions) {
  const playback = createPlaybackInteraction(player);
  let client = initialClient;
  let mode: LookupMode = "demo";
  let enabled = false;
  let active = false;
  let ready = false;
  let seeking = false;
  let cue: SubtitleCue | null = null;
  let track: string | null = null;
  let lastSample: PrimarySample | null = null;
  let cueId = 0;
  let painted = false;
  let replacePrimary = false;
  let pauseOnHover = false;
  let lookupGeneration = 0;
  let authGeneration = 0;
  let signingIn = false;
  let resultView: ResultView | undefined;
  let resultSet: number | undefined;
  let savePending = false;
  let saveStates = new Map<string, CandidateSave>();

  const canPoll = () => enabled && active && ready && !seeking;
  const postSession = () =>
    send({
      type: "session",
      mode,
      state: signingIn ? "signing-in" : client.session()
    });

  function clearLookup() {
    lookupGeneration += 1;
    resultView = undefined;
    playback.closeLookup();
    if (ready) send({ type: "lookup", state: { type: "idle" } });
  }

  function clearCue(keepTrack = false) {
    if (!keepTrack) {
      playback.restorePrimary();
      track = null;
    }
    lastSample = null;
    cue = null;
    painted = false;
    clearLookup();
    if (ready) send({ type: "cue", cue: null });
  }

  function publishCue(
    previousCue: SubtitleCue | null,
    changedTrack: boolean,
    sample: PrimarySample | null
  ) {
    // An empty sample on the same text track is a gap, not a reason to show native subtitles.
    if (changedTrack || !sample || (sample.text && !cue))
      playback.restorePrimary();
    if (previousCue && (changedTrack || !cue)) clearLookup();
    if (cue || previousCue) send({ type: "cue", cue });
  }

  function poll() {
    if (!canPoll()) return;
    const current = readCue();
    const sample = playback.canRender() ? current : null;
    const nextTrack = current?.track ?? null;
    const nextText = sample?.text ?? "";
    const changedTrack = track !== nextTrack;

    if (!changedTrack && sameSample(lastSample, sample)) return;
    lastSample = sample;
    if (changedTrack) playback.invalidateLookupPause();
    painted = false;
    const previousCue = cue;
    track = nextTrack;
    cue = hasSubtitleWords(nextText)
      ? {
          id: String(++cueId),
          text: nextText,
          start: sample?.start,
          end: sample?.end,
          trackRole: "primary"
        }
      : null;
    publishCue(previousCue, changedTrack, sample);
  }

  function signOut() {
    authGeneration += 1;
    saveStates = new Map();
    signingIn = false;
    client.signOut();
    clearLookup();
    if (ready) postSession();
  }

  async function signIn() {
    if (signingIn || client.session() === "signed-in") return;
    const attempt = ++authGeneration;
    saveStates = new Map();
    signingIn = true;
    postSession();
    clearLookup();
    try {
      await client.signIn();
    } catch (error) {
      if (authGeneration === attempt)
        send({
          type: "lookup",
          state: {
            type: "error",
            message: failureMessage(error, "Sign-in failed.")
          }
        });
    } finally {
      if (authGeneration === attempt) {
        signingIn = false;
        postSession();
      }
    }
  }

  async function lookup({
    cueId: requestedId,
    start,
    end
  }: Extract<OverlayMessage, { type: "select-expression" }>) {
    if (!canPoll()) return;
    poll();
    if (!cue || cue.id !== requestedId) return;
    const range = { cueId: requestedId, start, end };
    const selection = selectExpression(cue, start, end);

    if (!selection) {
      if (end <= cue.text.length && end - start > maxLookupLength) {
        lookupGeneration += 1;
        resultView = undefined;
        send({
          type: "lookup",
          state: {
            type: "error",
            message: `Select ${maxLookupLength} characters or fewer.`,
            selection: range
          }
        });
      }
      return;
    }
    await requestLookup(selection, range);
  }

  async function requestLookup(
    { expression, context }: NonNullable<ReturnType<typeof selectExpression>>,
    range: CueRange
  ) {
    const request = ++lookupGeneration;
    resultView = undefined;
    if (client.session() !== "signed-in") {
      postSession();
      send({
        type: "lookup",
        state: {
          type: "error",
          message: "Sign in before looking up a subtitle.",
          expression,
          selection: range
        }
      });
      return;
    }
    if (pauseOnLookup()) playback.beginLookup();
    send({
      type: "lookup",
      state: { type: "loading", expression, selection: range }
    });
    try {
      const result = await client.lookup(expression);

      if (request !== lookupGeneration) return;
      poll();
      if (request !== lookupGeneration) return;
      const candidates = result.candidates.map(({ id, text }) => ({
        id,
        text
      }));
      resultView = {
        type: "result",
        lookupId: request,
        expression,
        context,
        selection: range,
        transcription: result.transcription,
        candidates
      };
      resultSet = destination();
      postResult();
    } catch (error) {
      if (request !== lookupGeneration) return;
      postSession();
      send({
        type: "lookup",
        state: {
          type: "error",
          message: failureMessage(error, "Lookup failed."),
          expression,
          selection: range
        }
      });
    }
  }

  function destination() {
    const value = mode === "demo" ? 3 : wordSetId();
    return typeof value === "number" && Number.isSafeInteger(value) && value > 0
      ? value
      : undefined;
  }

  const saveKey = (set: number, expression: string, translation: string) =>
    JSON.stringify([set, expression, translation]);

  function postResult() {
    const result = resultView;
    const set = resultSet;

    if (!result) return;
    send({
      type: "lookup",
      state: {
        ...result,
        ...(set === undefined && { saveUnavailable: true }),
        ...(savePending && { saving: true }),
        candidates: result.candidates.map((candidate) => {
          const save =
            set === undefined
              ? undefined
              : saveStates.get(saveKey(set, result.expression, candidate.text));
          return save ? { ...candidate, save } : candidate;
        })
      }
    });
  }

  async function saveTranslation({
    lookupId,
    candidateId
  }: Extract<OverlayMessage, { type: "save-translation" }>) {
    if (!canPoll() || savePending) return;
    poll();
    const result = resultView;

    if (result?.lookupId !== lookupId) return;
    const candidate = result.candidates.find(({ id }) => id === candidateId);
    const set = resultSet;

    if (set !== destination()) {
      clearLookup();
      return;
    }
    if (!candidate || set === undefined) return;
    const key = saveKey(set, result.expression, candidate.text);
    const states = saveStates;
    const previous = states.get(key);

    if (previous && previous.state !== "rejected") return;
    if (client.session() !== "signed-in") {
      states.set(key, {
        state: "rejected",
        message: "Sign in again before saving."
      });
      postSession();
      postResult();
      return;
    }
    await persistTranslation(key, states, {
      expression: result.expression,
      translation: candidate.text,
      wordSetId: set
    });
  }

  async function persistTranslation(
    key: string,
    states: typeof saveStates,
    entry: VocabularyEntry
  ) {
    states.set(key, { state: "saving" });
    savePending = true;
    postResult();
    let saved: SaveResult;
    try {
      saved = await client.add(entry);
    } catch {
      saved = { state: "unknown", reason: "unexpected-response" };
    }
    states.set(key, saveFeedback(saved));
    savePending = false;
    if (ready && states === saveStates && saved.state !== "confirmed")
      postSession();
    postResult();
  }

  function markReady() {
    if (ready) return;
    ready = true;
    send({ type: "presentation", replacePrimary });
    postSession();
    clearCue();
    poll();
  }

  function markRendered(renderedCueId: string) {
    if (!canPoll() || cue?.id !== renderedCueId || painted) return;
    poll();
    if (cue?.id !== renderedCueId) return;
    painted = true;
    if (replacePrimary) playback.cueRendered();
  }

  function setEnabled(value: boolean) {
    if (enabled === value) return;
    enabled = value;
    if (enabled) {
      playback.resetVisibilityOverride();
      poll();
    } else {
      playback.setHovered(false);
      signOut();
      clearCue();
    }
  }

  return {
    canPoll,
    isReady: () => ready,
    poll,
    pauseChanged: playback.pauseChanged,
    hidePrimary() {
      if (!playback.hideOwnedPrimary()) return false;
      poll();
      return true;
    },
    setClient(next: LookupSession, nextMode: LookupMode) {
      if (next === client) return;
      signOut();
      client = next;
      mode = nextMode;
      if (ready) postSession();
    },
    setReplacePrimary(value: boolean) {
      if (replacePrimary === value) return;
      replacePrimary = value;
      if (!value) playback.restorePrimary();
      if (ready) {
        send({ type: "presentation", replacePrimary });
        poll();
        if (value && painted && cue) playback.cueRendered();
      }
    },
    setPauseOnHover(value: boolean) {
      pauseOnHover = value;
      if (!value) playback.setHovered(false);
    },
    setEnabled,
    overlayFailed() {
      ready = false;
      setEnabled(false);
    },
    overlayLoaded() {
      ready = false;
      playback.setHovered(false);
      clearCue();
      send({ type: "hello" });
    },
    mediaLoaded() {
      playback.invalidatePause();
      active = true;
      seeking = false;
      playback.resetVisibilityOverride();
      clearCue();
      poll();
    },
    mediaEnded() {
      playback.invalidatePause();
      active = false;
      seeking = false;
      clearCue();
    },
    seekStarted() {
      playback.invalidateLookupPause();
      seeking = true;
      // Seeking invalidates the cue, not the selected track.
      clearCue(true);
    },
    seekFinished() {
      seeking = false;
      poll();
    },
    close() {
      playback.invalidatePause();
      ready = false;
      active = false;
      signOut();
      clearCue();
    },
    async receive(value: unknown) {
      const message = parseOverlayMessage(value);

      if (!message) return;
      if (message.type === "ready") return markReady();
      if (!enabled || !ready) return;
      switch (message.type) {
        case "hover":
          if (!message.inside || (pauseOnHover && canPoll()))
            playback.setHovered(message.inside);
          break;
        case "rendered":
          markRendered(message.cueId);
          break;
        case "sign-in":
          await signIn();
          break;
        case "sign-out":
          signOut();
          break;
        case "close-lookup":
          clearLookup();
          break;
        case "select-expression":
          await lookup(message);
          break;
        case "save-translation":
          await saveTranslation(message);
          break;
      }
    }
  };
}
