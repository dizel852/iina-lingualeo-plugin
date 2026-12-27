import { isPronunciationUrl } from "./pronunciation";
import { maxCueLength, type SubtitleCue } from "@/domain/subtitle";

export const overlayInput = "phase2-overlay";
export const overlayOutput = "phase2-main";
export const customTranslationId = "custom";
export const maxCustomTranslationLength = 500;
export const popularityDotCount = 4;

export type SessionState = "signed-out" | "signing-in" | "signed-in";

export type OverlayMessage =
  | {
      type: "ready" | "close-lookup" | "overlay-failed";
    }
  | { type: "rendered"; cueId: string }
  | { type: "hover"; inside: boolean }
  | ({ type: "select-expression" | "sign-in" } & CueRange)
  | { type: "save-translation"; lookupId: number; candidateId: string }
  | { type: "save-custom-translation"; lookupId: number; text: string };

export interface CueRange {
  cueId: string;
  start: number;
  end: number;
}

export type CandidateSave =
  | { state: "saving" | "saved" }
  | { state: "rejected" | "unknown"; message: string };

export function canSaveCandidate(
  save: CandidateSave | undefined,
  inVocabulary: true | undefined
) {
  return !inVocabulary && (!save || save.state === "rejected");
}

export type LookupView =
  | { type: "idle" }
  | { type: "loading"; expression: string; selection: CueRange }
  | {
      type: "sign-in-required";
      expression: string;
      selection: CueRange;
      message: string;
    }
  | {
      type: "error";
      message: string;
      expression?: string;
      selection?: CueRange;
    }
  | {
      type: "result";
      lookupId: number;
      expression: string;
      context: string;
      transcription?: string;
      pronunciationUrl?: string;
      selection: CueRange;
      saveUnavailable?: true;
      saving?: true;
      completedCandidateId?: string;
      candidates: readonly {
        id: string;
        text: string;
        usageExample?: string;
        popularityDots?: number;
        inVocabulary?: true;
        save?: CandidateSave;
      }[];
    };

export function hasSuggestedTranslation(
  candidates: Extract<LookupView, { type: "result" }>["candidates"],
  text: string
) {
  return candidates.some(
    (row) => row.id !== customTranslationId && row.text.trim() === text
  );
}

export type MainMessage =
  | { type: "hello" }
  | { type: "cue"; cue: SubtitleCue | null }
  | { type: "presentation"; replacePrimary: boolean }
  | { type: "session"; state: SessionState }
  | { type: "lookup"; state: LookupView };

export interface WebViewBridge {
  onMessage(name: string, receive: (payload: unknown) => void): void;
  postMessage(name: string, payload: OverlayMessage): void;
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isCueId(value: unknown): value is string {
  return typeof value === "string" && /^[1-9][0-9]{0,15}$/.test(value);
}

function isCueRange(value: unknown): value is CueRange {
  if (!record(value)) return false;
  const { cueId, start, end } = value;
  return (
    isCueId(cueId) &&
    typeof start === "number" &&
    typeof end === "number" &&
    Number.isInteger(start) &&
    Number.isInteger(end) &&
    start >= 0 &&
    end > start &&
    end <= maxCueLength
  );
}

function parseSaveMessage(
  value: Record<string, unknown>
): OverlayMessage | undefined {
  const { type, lookupId, candidateId, text } = value;

  if (
    typeof lookupId !== "number" ||
    !Number.isSafeInteger(lookupId) ||
    lookupId <= 0
  )
    return;
  if (
    type === "save-translation" &&
    typeof candidateId === "string" &&
    /^[0-9]{1,16}$/.test(candidateId)
  )
    return { type, lookupId, candidateId };
  if (type !== "save-custom-translation" || typeof text !== "string") return;
  const trimmed = text.trim();

  if (trimmed && text.length <= maxCustomTranslationLength)
    return { type, lookupId, text: trimmed };
}

export function parseOverlayMessage(
  value: unknown
): OverlayMessage | undefined {
  if (!record(value)) return;
  const { type, cueId } = value;
  const fields = Object.keys(value).length;

  if (
    fields === 1 &&
    (type === "ready" || type === "close-lookup" || type === "overlay-failed")
  )
    return { type };
  if (fields === 3) return parseSaveMessage(value);
  if (fields === 2 && type === "hover" && typeof value.inside === "boolean")
    return { type, inside: value.inside };
  if (fields === 2 && type === "rendered" && isCueId(cueId))
    return { type, cueId };
  if (
    fields === 4 &&
    (type === "select-expression" || type === "sign-in") &&
    isCueRange(value)
  )
    return { type, cueId: value.cueId, start: value.start, end: value.end };
}

export function encodeMainMessage(message: MainMessage): { encoded: string } {
  // IINA 1.5.2 embeds the outer JSON in a native JavaScript template; keep its payload free of delimiters.
  return { encoded: encodeURIComponent(JSON.stringify(message)) };
}

function isCue(value: unknown): value is SubtitleCue {
  return (
    record(value) &&
    typeof value.id === "string" &&
    typeof value.text === "string" &&
    value.trackRole === "primary"
  );
}

function isCandidateSave(value: unknown): value is CandidateSave {
  return (
    record(value) &&
    (value.state === "saving" ||
      value.state === "saved" ||
      ((value.state === "rejected" || value.state === "unknown") &&
        typeof value.message === "string"))
  );
}

function isLookup(value: unknown): value is LookupView {
  if (!record(value)) return false;
  switch (value.type) {
    case "idle":
      return true;
    case "error":
      return (
        typeof value.message === "string" &&
        (value.expression === undefined ||
          typeof value.expression === "string") &&
        (value.selection === undefined || isCueRange(value.selection))
      );
  }
  if (typeof value.expression !== "string" || !isCueRange(value.selection))
    return false;
  if (value.type === "loading") return true;
  if (value.type === "sign-in-required")
    return typeof value.message === "string";
  return (
    value.type === "result" &&
    typeof value.lookupId === "number" &&
    typeof value.context === "string" &&
    (value.saveUnavailable === undefined || value.saveUnavailable === true) &&
    (value.saving === undefined || value.saving === true) &&
    (value.completedCandidateId === undefined ||
      typeof value.completedCandidateId === "string") &&
    (value.transcription === undefined ||
      typeof value.transcription === "string") &&
    (value.pronunciationUrl === undefined ||
      isPronunciationUrl(value.pronunciationUrl)) &&
    Array.isArray(value.candidates) &&
    value.candidates.every(
      (row: unknown) =>
        record(row) &&
        typeof row.id === "string" &&
        typeof row.text === "string" &&
        (row.usageExample === undefined ||
          typeof row.usageExample === "string") &&
        (row.popularityDots === undefined ||
          (row.id !== customTranslationId &&
            typeof row.popularityDots === "number" &&
            Number.isInteger(row.popularityDots) &&
            row.popularityDots >= 0 &&
            row.popularityDots <= popularityDotCount)) &&
        (row.inVocabulary === undefined || row.inVocabulary === true) &&
        (row.save === undefined || isCandidateSave(row.save))
    )
  );
}

function parseMainMessage(value: unknown): MainMessage | undefined {
  if (!record(value)) return;
  if (value.type === "hello") return { type: "hello" };
  if (
    value.type === "presentation" &&
    typeof value.replacePrimary === "boolean"
  )
    return { type: "presentation", replacePrimary: value.replacePrimary };
  if (value.type === "cue" && (value.cue === null || isCue(value.cue)))
    return { type: "cue", cue: value.cue };
  if (
    value.type === "session" &&
    (value.state === "signed-out" ||
      value.state === "signing-in" ||
      value.state === "signed-in")
  )
    return { type: "session", state: value.state };
  if (value.type === "lookup" && isLookup(value.state))
    return { type: "lookup", state: value.state };
}

export function decodeMainMessage(payload: unknown): MainMessage | undefined {
  if (!record(payload) || typeof payload.encoded !== "string") return;
  try {
    const decoded = decodeURIComponent(payload.encoded);
    return parseMainMessage(JSON.parse(decoded));
  } catch {
    return;
  }
}
