import type { SubtitleCue } from "../domain/subtitle";

export const overlayInput = "phase2-overlay";
export const overlayOutput = "phase2-main";
export const maxLookupLength = 200;

export type OverlayMessage =
  | { type: "ready" | "sign-in" | "sign-out" }
  | { type: "lookup" | "rendered"; cueId: string };

export type LookupView =
  | { type: "idle" | "loading" }
  | { type: "error"; message: string }
  | {
      type: "result";
      expression: string;
      transcription?: string;
      candidates: readonly { id: string; text: string }[];
    };

export type MainMessage =
  | { type: "hello" }
  | { type: "cue"; cue: SubtitleCue | null }
  | { type: "session"; state: "signed-out" | "signing-in" | "signed-in" }
  | { type: "lookup"; state: LookupView };

export interface WebViewBridge {
  onMessage(name: string, receive: (payload: unknown) => void): void;
  postMessage(name: string, payload: OverlayMessage): void;
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function parseOverlayMessage(
  value: unknown,
): OverlayMessage | undefined {
  if (!record(value)) return;
  const { type, cueId } = value;
  if (
    Object.keys(value).length === 1 &&
    (type === "ready" || type === "sign-in" || type === "sign-out")
  )
    return { type };
  if (
    Object.keys(value).length === 2 &&
    (type === "lookup" || type === "rendered") &&
    typeof cueId === "string" &&
    /^[1-9][0-9]{0,15}$/.test(cueId)
  )
    return { type, cueId };
}

export function encodeMainMessage(message: MainMessage): { encoded: string } {
  // IINA 1.5.2 embeds the outer JSON in a native JavaScript template; keep its payload free of delimiters.
  return { encoded: encodeURIComponent(JSON.stringify(message)) };
}

export function decodeMainMessage(payload: unknown): MainMessage | undefined {
  if (!record(payload) || typeof payload.encoded !== "string") return;
  try {
    const value: unknown = JSON.parse(decodeURIComponent(payload.encoded));
    if (!record(value)) return;
    if (value.type === "hello") return { type: "hello" };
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
  } catch {
    return;
  }
}

function isCue(value: unknown): value is SubtitleCue {
  return (
    record(value) &&
    typeof value.id === "string" &&
    typeof value.text === "string" &&
    value.trackRole === "primary"
  );
}

function isLookup(value: unknown): value is LookupView {
  if (!record(value)) return false;
  if (value.type === "idle" || value.type === "loading") return true;
  if (value.type === "error") return typeof value.message === "string";
  return (
    value.type === "result" &&
    typeof value.expression === "string" &&
    (value.transcription === undefined ||
      typeof value.transcription === "string") &&
    Array.isArray(value.candidates) &&
    value.candidates.every(
      (row: unknown) =>
        record(row) &&
        typeof row.id === "string" &&
        typeof row.text === "string",
    )
  );
}
