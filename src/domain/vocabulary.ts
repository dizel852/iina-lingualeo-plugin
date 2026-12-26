export interface LanguagePair {
  readonly source: string;
  readonly target: string;
}

export interface TranslationCandidate {
  readonly id: string;
  readonly text: string;
  readonly usageExample?: string;
  readonly partOfSpeech?: string;
  readonly imageUrl?: string;
  readonly inVocabulary?: boolean;
  readonly communityVoteCount?: number;
  readonly sourceIds?: {
    readonly id?: string;
    readonly translationId?: string;
  };
}

export interface VocabularyEntry {
  readonly expression: string;
  readonly translation: string;
  readonly context?: string;
  readonly imageUrl?: string;
  readonly wordSetId: number;
}

export type Session =
  | { readonly state: "signed-out" }
  | { readonly state: "signed-in"; readonly expiresAt: number };

export type SaveResult =
  | { readonly state: "confirmed" }
  | { readonly state: "rejected"; readonly reason: string }
  | { readonly state: "unknown"; readonly reason: string };
