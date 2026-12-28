import { ApiError } from "./transport";
import type {
  LanguagePair,
  TranslationCandidate,
  VocabularyEntry
} from "@/domain/vocabulary";
import { isPronunciationUrl } from "@/shared/pronunciation";

const envelope = { apiVersion: "1.0.0", port: 1001 } as const;

export const loginPayload = (email: string, password: string) => ({
  type: "mixed",
  credentials: { email, password }
});

export const lookupPayload = (text: string, langPair: LanguagePair) => ({
  ...envelope,
  data: {
    text,
    langPair: { source: langPair.source, target: langPair.target }
  }
});

function isCandidateImage(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.origin === "https://contentcdn.lingualeo.com" &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

export function savePayload(entry: VocabularyEntry) {
  if (
    !entry.expression.trim() ||
    !entry.translation.trim() ||
    !Number.isSafeInteger(entry.wordSetId) ||
    entry.wordSetId < 1
  ) {
    throw new ApiError("invalid-entry");
  }
  if (entry.imageUrl && !isCandidateImage(entry.imageUrl))
    throw new ApiError("invalid-image");
  return {
    ...envelope,
    userId: "",
    data: [
      {
        action: "add",
        valueList: {
          wordValue: entry.expression,
          wordSetId: entry.wordSetId,
          translation: {
            tr: entry.translation,
            ctx: entry.context ?? "",
            pic: entry.imageUrl ?? ""
          }
        }
      }
    ]
  };
}

function object(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === "object" && !Array.isArray(value))
    return { ...value };
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function id(value: unknown): string | undefined {
  return typeof value === "number" && Number.isSafeInteger(value)
    ? String(value)
    : text(value);
}

function requireOk(body: unknown) {
  const data = object(body);

  if (!data || !text(data.status)) throw new ApiError("invalid-response");
  if (data.status !== "ok") throw new ApiError("application");
  return data;
}

// RFC 6265 cookie-octet; never interpolate delimiters or control characters.
const cookieOctets = /^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]+$/;

export function parseSessionFields(value: unknown) {
  const { refreshToken, userId, expiresAt } = object(value) ?? {};

  if (
    typeof refreshToken !== "string" ||
    !cookieOctets.test(refreshToken) ||
    typeof userId !== "number" ||
    !Number.isSafeInteger(userId) ||
    userId < 1 ||
    typeof expiresAt !== "number" ||
    !Number.isSafeInteger(expiresAt) ||
    expiresAt < 1
  )
    return undefined;
  return { refreshToken, userId, expiresAt };
}

export function parseLogin(body: unknown) {
  const { accessToken, refreshToken, userId, expiredAt } = requireOk(body);
  const session = parseSessionFields({
    refreshToken,
    userId,
    expiresAt: expiredAt
  });

  if (!text(accessToken) || !session) throw new ApiError("invalid-response");
  return session;
}

export interface LookupResult {
  readonly candidates: readonly TranslationCandidate[];
  readonly transcription?: string;
  readonly pronunciationUrl?: string;
}

export function parseLookup(body: unknown): LookupResult {
  const data = requireOk(body);
  const rows = data.translate ?? [];

  if (!Array.isArray(rows)) throw new ApiError("invalid-response");
  const candidates = rows.flatMap((row, index) => {
    const candidate = object(row);

    if (!candidate) return [];
    const translation =
      text(candidate.tr) ??
      text(candidate.value) ??
      text(candidate.translate_value);

    if (!translation) return [];
    const image = text(candidate.pic_url);
    const { ut, votes } = candidate;
    const hasVoteCount =
      typeof votes === "number" && Number.isSafeInteger(votes) && votes >= 0;

    return [
      {
        id: String(index),
        text: translation,
        usageExample: text(candidate.ctx),
        partOfSpeech: text(candidate.pos),
        imageUrl: image && isCandidateImage(image) ? image : undefined,
        ...(ut === 1 || ut === null ? { inVocabulary: ut === 1 } : {}),
        ...(hasVoteCount ? { communityVoteCount: votes } : {}),
        sourceIds: {
          id: id(candidate.id),
          translationId: id(candidate.twordId)
        }
      }
    ];
  });
  const transcription = text(data.transcription);
  return {
    candidates,
    ...(transcription ? { transcription } : {}),
    ...(isPronunciationUrl(data.sound_url)
      ? { pronunciationUrl: data.sound_url }
      : {})
  };
}

function matchesList(
  value: unknown,
  matches: (row: Record<string, unknown> | undefined) => boolean
): boolean {
  return (
    value === undefined ||
    (Array.isArray(value) && value.some((row) => matches(object(row))))
  );
}

function matchesWord(
  item: Record<string, unknown>,
  entry: VocabularyEntry
): boolean {
  const itemId = id(item.wordId);

  if (item.wordId !== undefined && !itemId) return false;
  if (item.word === undefined) return true;
  const word = object(item.word);

  if (!word) return false;
  const wordId = id(word.wordId);

  if (word.wordId !== undefined && (!wordId || (itemId && itemId !== wordId)))
    return false;
  return (
    (word.wordValue === undefined || word.wordValue === entry.expression) &&
    matchesList(word.translations, (row) => row?.tr === entry.translation) &&
    matchesList(word.wordSets, (row) => id(row?.id) === String(entry.wordSetId))
  );
}

export function validateSave(body: unknown, entry: VocabularyEntry): void {
  const root = object(body);

  if (root?.status === "error") throw new ApiError("application");
  const rows = root?.data;
  const item =
    Array.isArray(rows) && rows.length === 1 ? object(rows[0]) : undefined;

  if (root?.status !== "ok" || !item) throw new ApiError("invalid-response");
  if (item.status === "error") throw new ApiError("application");
  if (item.status !== "ok" || !matchesWord(item, entry))
    throw new ApiError("invalid-response");
}
