export interface SubtitleCue {
  readonly id: string;
  readonly text: string;
  readonly start?: number;
  readonly end?: number;
  readonly trackRole: "primary" | "secondary";
}

export interface Selection {
  readonly cueId: SubtitleCue["id"];
  readonly expression: string;
  readonly context: string;
  readonly offsets: { readonly start: number; readonly end: number };
}

export const maxCueLength = 8192;
export const maxLookupLength = 200;

export function trimmedCueBounds(text: string) {
  return {
    start: text.length - text.trimStart().length,
    end: text.trimEnd().length
  };
}

export function subtitleWords(text: string) {
  return Array.from(
    text.matchAll(
      /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’\-‐‑][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu
    ),
    (word) => ({
      start: word.index,
      end: word.index + word[0].length
    })
  );
}

export function selectExpression(
  cue: SubtitleCue,
  start: number,
  end: number
): Selection | undefined {
  if (end <= start || end - start > maxLookupLength) return;
  const words = subtitleWords(cue.text);

  if (!words.length) return;
  const bounds = trimmedCueBounds(cue.text);
  const wholeCue = start === bounds.start && end === bounds.end;
  const hasValidBoundaries =
    wholeCue ||
    (words.some((word) => word.start === start) &&
      words.some((word) => word.end === end));

  if (!hasValidBoundaries) return;
  return {
    cueId: cue.id,
    expression: cue.text.slice(start, end),
    context: cue.text,
    offsets: { start, end }
  };
}
