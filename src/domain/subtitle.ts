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
  readonly offsets?: { readonly start: number; readonly end: number };
}
