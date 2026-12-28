import { createPlaybackInteraction, type Player } from "./playback-interaction";
import {
  maxCueLength,
  maxLookupLength,
  type Selection,
  type SubtitleCue,
  selectExpression,
  subtitleWords
} from "@/domain/subtitle";
import type { SaveResult, VocabularyEntry } from "@/domain/vocabulary";
import type { LookupResult } from "@/lingualeo/contracts";
import { ApiError } from "@/lingualeo/transport";
import {
  type CandidateSave,
  type CueRange,
  canSaveCandidate,
  customTranslationId,
  hasSuggestedTranslation,
  type LookupView,
  type MainMessage,
  type OverlayMessage,
  parseOverlayMessage,
  popularityDotCount,
  type SessionState
} from "@/shared/bridge";

export interface PrimarySample {
  readonly track: string;
  readonly text: string;
  readonly start?: number;
  readonly end?: number;
}

interface LookupSession {
  session(): "signed-out" | "signed-in";
  signIn(): Promise<void>;
  signOut(mode?: "release"): boolean | void;
  restore?(): void;
  lookup(expression: string): Promise<LookupResult>;
  add(entry: VocabularyEntry): Promise<SaveResult>;
}

interface ControllerOptions {
  readCue(): PrimarySample | null;
  send(message: MainMessage): void;
  onOverlayFailed(): void;
  onSessionChanged?(state: SessionState): void;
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
        ? "LinguaLeo rejected the save. Check your LinguaLeo word set ID."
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
  return text.length <= maxCueLength && subtitleWords(text).length > 0;
}

type ResultView = Extract<LookupView, { type: "result" }>;
type LookupRow = ResultView["candidates"][number];

// Index by translation text: a member's row ID, null for absence, no entry for unknown.
type VocabularyMembership = ReadonlyMap<string, string | null>;

function indexVocabularyMembership({
  candidates
}: LookupResult): VocabularyMembership {
  const rows = new Map<string, string | null>();

  for (const { id, text, inVocabulary } of candidates) {
    // A positive row wins over a conflicting or unknown duplicate.
    if (rows.get(text) != null) continue;
    if (inVocabulary === true) rows.set(text, id);
    if (inVocabulary === false) rows.set(text, null);
  }
  return rows;
}

function buildLookupResult(
  lookupId: number,
  { expression, context, cueId, offsets }: Selection,
  result: LookupResult,
  membership: VocabularyMembership,
  voteCountsById: ReadonlyMap<string, number | undefined>
): ResultView {
  const candidates: ResultView["candidates"][number][] = [];
  const popularityVotesById = new Map(voteCountsById);

  for (const {
    id,
    text,
    usageExample,
    communityVoteCount
  } of result.candidates) {
    const memberId = membership.get(text);
    const row = { id, text, ...(usageExample && { usageExample }) };

    if (typeof memberId !== "string") {
      candidates.push(row);
      continue;
    }
    if (id === memberId) candidates.push({ ...row, inVocabulary: true });

    // A saved copy can have a lower count than its community suggestion.
    if (
      communityVoteCount !== undefined &&
      communityVoteCount > (popularityVotesById.get(memberId) ?? -1)
    )
      popularityVotesById.set(memberId, communityVoteCount);
  }
  const maxVotes = candidates.reduce(
    (max, { id }) => Math.max(max, popularityVotesById.get(id) ?? 0),
    0
  );

  const denominator = BigInt(maxVotes || 1);

  function addPopularity(row: LookupRow): LookupRow {
    const votes = popularityVotesById.get(row.id);

    if (votes === undefined) return row;
    // Round up exactly so large vote counts cannot round onto a lower threshold.
    const scaledVotes = BigInt(votes) * BigInt(popularityDotCount);
    const popularityDots = Number(
      (scaledVotes + denominator - 1n) / denominator
    );
    return { ...row, popularityDots };
  }

  return {
    type: "result",
    lookupId,
    expression,
    context,
    selection: { cueId, ...offsets },
    transcription: result.transcription,
    ...(result.pronunciationUrl
      ? { pronunciationUrl: result.pronunciationUrl }
      : {}),
    candidates: candidates.map(addPopularity)
  };
}

export function createOverlayController({
  readCue,
  send,
  onOverlayFailed,
  onSessionChanged,
  player,
  pauseOnLookup,
  wordSetId,
  client
}: ControllerOptions) {
  const playback = createPlaybackInteraction(player);
  let enabled = false;
  let active = false;
  let readiness: "unloaded" | "waiting" | "ready" = "unloaded";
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
  let pendingSignInLookup: Selection | undefined;
  let currentResult:
    | {
        view: ResultView;
        wordSetId: number | undefined;
        voteCountsById: ReadonlyMap<string, number | undefined>;
      }
    | undefined;
  let pendingSaveKey: string | undefined;
  let saveStates = new Map<string, CandidateSave>();

  const isReady = () => readiness === "ready";
  const canPoll = () => enabled && active && isReady() && !seeking;
  const sessionState = (): SessionState =>
    signingIn ? "signing-in" : client.session();

  function postSession() {
    const state = sessionState();
    onSessionChanged?.(state);
    if (isReady()) send({ type: "session", state });
  }

  function clearLookup() {
    lookupGeneration += 1;
    pendingSignInLookup = undefined;
    currentResult = undefined;
    playback.closeLookup();
    if (isReady()) send({ type: "lookup", state: { type: "idle" } });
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
    if (isReady()) send({ type: "cue", cue: null });
  }

  function publishCue(
    previousCue: SubtitleCue | null,
    changedTrack: boolean,
    sample: PrimarySample | null
  ) {
    // An empty sample on the same text track is a gap, not a reason to show native subtitles.
    if (changedTrack || !sample || (sample.text && !cue))
      playback.restorePrimary();
    if (previousCue && (changedTrack || !cue || pendingSignInLookup))
      clearLookup();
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

  function signOut(mode?: "release") {
    authGeneration += 1;
    saveStates = new Map();
    signingIn = false;
    const cleared = client.signOut(mode);
    clearLookup();
    postSession();
    return cleared;
  }

  function destination() {
    const value = wordSetId();
    return typeof value === "number" && Number.isSafeInteger(value) && value > 0
      ? value
      : undefined;
  }

  const saveKey = ({ wordSetId, expression, translation }: VocabularyEntry) =>
    JSON.stringify([wordSetId, expression, translation]);

  function clearRemovedSaves(
    set: number,
    expression: string,
    membership: VocabularyMembership,
    pendingKeyAtLookup: string | undefined
  ) {
    for (const [translation, memberId] of membership) {
      if (memberId !== null) continue;
      const key = saveKey({ wordSetId: set, expression, translation });

      // An overlapping lookup may predate this entry's confirmed write.
      if (key !== pendingKeyAtLookup && saveStates.get(key)?.state === "saved")
        saveStates.delete(key);
    }
  }

  function lookupRows(view: ResultView, set: number) {
    const savedTexts = new Set<string>();
    const completed = view.candidates.find(
      ({ id }) => id === view.completedCandidateId
    );

    function visibleRow(candidate: ResultView["candidates"][number]) {
      const { id, text } = candidate;
      const save = saveStates.get(
        saveKey({
          wordSetId: set,
          expression: view.expression,
          translation: text
        })
      );

      if (save?.state === "saved") {
        // Keep the clicked row so the popup can still announce its save.
        if (
          savedTexts.has(text) ||
          (completed?.text === text && completed.id !== id)
        )
          return [];
        savedTexts.add(text);
      }
      return [save ? { ...candidate, save } : candidate];
    }

    return view.candidates.flatMap(visibleRow);
  }

  function postResult() {
    if (!currentResult) return;
    const { view, wordSetId: set, voteCountsById } = currentResult;
    const candidates =
      set === undefined ? [...view.candidates] : lookupRows(view, set);

    function compareLookupRows(left: LookupRow, right: LookupRow) {
      if (left.id === customTranslationId) return 1;
      if (right.id === customTranslationId) return -1;
      if (left.inVocabulary !== right.inVocabulary)
        return right.inVocabulary ? 1 : -1;
      return (
        (voteCountsById.get(right.id) ?? 0) - (voteCountsById.get(left.id) ?? 0)
      );
    }

    send({
      type: "lookup",
      state: {
        ...view,
        ...(set === undefined && { saveUnavailable: true }),
        ...(pendingSaveKey !== undefined && { saving: true }),
        candidates: candidates.sort(compareLookupRows)
      }
    });
  }

  async function fetchLookup(
    expression: string
  ): Promise<{ result: LookupResult } | { error: unknown }> {
    try {
      return { result: await client.lookup(expression) };
    } catch (error) {
      return { error };
    }
  }

  function refreshSessionAfterLookupFailure(lookupId: number) {
    // A stale failure only needs to report expiry of the session it used.
    if (
      isReady() &&
      (lookupId === lookupGeneration || client.session() === "signed-out")
    )
      postSession();
  }

  function publishLookupResult(
    lookupId: number,
    selection: Selection,
    result: LookupResult,
    pendingKeyAtLookup: string | undefined
  ) {
    const set = destination();
    const membership = indexVocabularyMembership(result);

    if (set !== undefined)
      clearRemovedSaves(
        set,
        selection.expression,
        membership,
        pendingKeyAtLookup
      );
    const voteCountsById = new Map(
      result.candidates.map(({ id, communityVoteCount }) => [
        id,
        communityVoteCount
      ])
    );
    currentResult = {
      view: buildLookupResult(
        lookupId,
        selection,
        result,
        membership,
        voteCountsById
      ),
      wordSetId: set,
      voteCountsById
    };
    postResult();
  }

  function offerSignIn(
    selection: Selection,
    message = "Sign in before looking up a subtitle."
  ) {
    const { cueId, offsets, expression } = selection;
    pendingSignInLookup = selection;
    send({
      type: "lookup",
      state: {
        type: "sign-in-required",
        message,
        expression,
        selection: { cueId, ...offsets }
      }
    });
  }

  function publishLookupFailure(selection: Selection, error: unknown) {
    const { cueId, offsets, expression } = selection;
    const message = failureMessage(error, "Lookup failed.");

    if (client.session() === "signed-out" && cue?.id === cueId) {
      offerSignIn(selection, message);
    } else {
      send({
        type: "lookup",
        state: {
          type: "error",
          message,
          expression,
          selection: { cueId, ...offsets }
        }
      });
    }
  }

  async function requestLookup(
    selection: Selection,
    source: "selection" | "sign-in"
  ) {
    const lookupId = ++lookupGeneration;
    const authGenerationAtRequest = authGeneration;
    const pendingKeyAtLookup = pendingSaveKey;
    const { expression, cueId, offsets } = selection;
    const range = { cueId, ...offsets };

    currentResult = undefined;
    pendingSignInLookup = undefined;
    if (client.session() !== "signed-in") {
      postSession();
      offerSignIn(selection);
      return;
    }
    send({
      type: "lookup",
      state: { type: "loading", expression, selection: range }
    });
    const reply = await fetchLookup(expression);

    if (lookupId === lookupGeneration) poll();
    if (authGenerationAtRequest !== authGeneration) return;
    if ("error" in reply) refreshSessionAfterLookupFailure(lookupId);
    if (lookupId !== lookupGeneration) return;
    // Unlike an explicit lookup, the sign-in continuation is tied to the live cue.
    if (source === "sign-in" && cue?.id !== cueId) return clearLookup();
    if ("error" in reply) return publishLookupFailure(selection, reply.error);
    publishLookupResult(lookupId, selection, reply.result, pendingKeyAtLookup);
  }

  async function finishSignIn(selection: Selection, failure?: string) {
    signingIn = false;
    postSession();
    poll();
    if (client.session() === "signed-in") {
      if (selection === pendingSignInLookup)
        await requestLookup(selection, "sign-in");
      else if (pendingSignInLookup) clearLookup();
    } else if (failure && selection === pendingSignInLookup) {
      offerSignIn(selection, failure);
    }
  }

  async function signIn({ cueId, start, end }: CueRange) {
    if (signingIn || client.session() === "signed-in") return;
    poll();
    const selection = pendingSignInLookup;

    if (
      !selection ||
      selection.cueId !== cueId ||
      selection.offsets.start !== start ||
      selection.offsets.end !== end
    )
      return;
    const attempt = ++authGeneration;
    saveStates = new Map();
    signingIn = true;
    postSession();
    let failure: string | undefined;
    try {
      await client.signIn();
    } catch (error) {
      failure = failureMessage(error, "Sign-in failed.");
    }
    if (authGeneration === attempt) await finishSignIn(selection, failure);
  }

  async function lookup({ cueId: requestedId, start, end }: CueRange) {
    if (!canPoll()) return;
    poll();
    if (!cue || cue.id !== requestedId) return;
    const selection = selectExpression(cue, start, end);

    if (!selection) {
      if (end <= cue.text.length && end - start > maxLookupLength) {
        lookupGeneration += 1;
        pendingSignInLookup = undefined;
        currentResult = undefined;
        send({
          type: "lookup",
          state: {
            type: "error",
            message: `Select ${maxLookupLength} characters or fewer.`,
            selection: { cueId: requestedId, start, end }
          }
        });
      }
      return;
    }
    if (pauseOnLookup()) playback.beginLookup();
    await requestLookup(selection, "selection");
  }

  async function persistTranslation(
    entry: VocabularyEntry,
    states: typeof saveStates,
    key: string
  ) {
    const previous = states.get(key);

    if (client.session() !== "signed-in") {
      states.set(key, {
        state: "rejected",
        message: "Sign in again before saving."
      });
      return "rejected";
    }
    states.set(key, { state: "saving" });
    try {
      postResult();
    } catch (error) {
      if (previous) states.set(key, previous);
      else states.delete(key);
      throw error;
    }
    let saved: SaveResult;
    try {
      saved = await client.add(entry);
    } catch {
      saved = { state: "unknown", reason: "unexpected-response" };
    }
    states.set(key, saveFeedback(saved));
    return saved.state;
  }

  function revalidateSaveLookup(lookupId: number) {
    if (!canPoll()) return;
    poll();
    if (currentResult?.view.lookupId !== lookupId) return;
    if (currentResult.wordSetId !== destination()) {
      clearLookup();
      return;
    }
    return currentResult;
  }

  function customCandidate(
    view: ResultView,
    text: string
  ): LookupRow | undefined {
    if (!hasSuggestedTranslation(view.candidates, text))
      return { id: customTranslationId, text };
  }

  function setCustomRow(view: ResultView, candidate: LookupRow) {
    view.candidates = [
      ...view.candidates.filter(({ id }) => id !== customTranslationId),
      candidate
    ];
  }

  async function submitSave(
    view: ResultView,
    candidate: LookupRow,
    entry: VocabularyEntry
  ) {
    const states = saveStates;
    const key = saveKey(entry);
    const isCustom = candidate.id === customTranslationId;

    if (isCustom) setCustomRow(view, candidate);
    if (!canSaveCandidate(states.get(key), candidate.inVocabulary)) {
      // Report the prior outcome without consuming this popup's save.
      if (isCustom) postResult();
      return;
    }
    let outcome: SaveResult["state"];
    pendingSaveKey = key;
    try {
      outcome = await persistTranslation(entry, states, key);
      // Lock the originating popup before any bridge update can fail.
      if (outcome !== "rejected") view.completedCandidateId = candidate.id;
      revalidateSaveLookup(view.lookupId);
    } finally {
      pendingSaveKey = undefined;
    }
    postResult();
    if (isReady() && states === saveStates && outcome !== "confirmed")
      postSession();
  }

  async function saveTranslation(
    message: Extract<
      OverlayMessage,
      { type: "save-translation" | "save-custom-translation" }
    >
  ) {
    if (pendingSaveKey !== undefined) return;
    const { lookupId } = message;
    const result = revalidateSaveLookup(lookupId);

    if (result?.wordSetId === undefined || result.view.completedCandidateId)
      return;
    const { view, wordSetId: set } = result;
    const candidate =
      message.type === "save-custom-translation"
        ? customCandidate(view, message.text)
        : view.candidates.find(({ id }) => id === message.candidateId);

    if (!candidate) return;
    await submitSave(view, candidate, {
      expression: view.expression,
      translation: candidate.text,
      ...(candidate.usageExample && { context: candidate.usageExample }),
      wordSetId: set
    });
  }

  function markReady() {
    if (readiness !== "waiting") return;
    readiness = "ready";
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

  function updateHover(inside: boolean) {
    if (!inside || (pauseOnHover && canPoll())) playback.setHovered(inside);
  }

  function setEnabled(value: boolean) {
    if (enabled === value) return;
    enabled = value;
    if (enabled) {
      client.restore?.();
      postSession();
      playback.resetVisibilityOverride();
      poll();
    } else {
      playback.setHovered(false);
      signOut("release");
      clearCue();
    }
  }

  function overlayFailed() {
    readiness = "unloaded";
    // A post can fail after disabling but before clearing the cue and restoring visibility.
    if (enabled) setEnabled(false);
    else clearCue();
    onOverlayFailed();
  }

  function pollSafely() {
    try {
      poll();
    } catch {
      overlayFailed();
    }
  }

  return {
    canPoll,
    isReady,
    poll: pollSafely,
    pauseChanged: playback.pauseChanged,
    hidePrimary() {
      if (!playback.hideOwnedPrimary()) return false;
      pollSafely();
      return true;
    },
    setReplacePrimary(value: boolean) {
      if (replacePrimary === value) return;
      replacePrimary = value;
      if (!value) playback.restorePrimary();
      if (isReady()) {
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
    sessionState,
    signOut,
    overlayFailed,
    overlayLoaded() {
      if (enabled) client.restore?.();
      readiness = "waiting";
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
      if (isReady()) send({ type: "lookup", state: { type: "idle" } });
      readiness = "unloaded";
      active = false;
      signOut("release");
      clearCue();
    },
    async receive(value: unknown) {
      if (readiness === "unloaded") return;
      const message = parseOverlayMessage(value);

      if (!message) return;
      if (message.type === "overlay-failed") return overlayFailed();
      if (message.type === "ready") return markReady();
      if (!enabled || !isReady()) return;
      switch (message.type) {
        case "hover":
          updateHover(message.inside);
          break;
        case "rendered":
          markRendered(message.cueId);
          break;
        case "sign-in":
          await signIn(message);
          break;
        case "close-lookup":
          clearLookup();
          break;
        case "select-expression":
          await lookup(message);
          break;
        case "save-translation":
        case "save-custom-translation":
          await saveTranslation(message);
          break;
      }
    }
  };
}
