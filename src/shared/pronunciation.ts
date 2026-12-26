export function isPronunciationUrl(value: unknown): value is string {
  // shortcut: accept the observed CDN MP3 path shape until LinguaLeo supplies other formats or paths.
  // IINA main does not have the browser URL API.
  const cdnMp3 =
    /^https:\/\/audiocdn\.lingualeo\.com\/(?:[\w-]+\/)*[\w-]+\.mp3(?:\?[^\s#\\]*)?(?:#[^\s#\\]*)?$/;

  return typeof value === "string" && cdnMp3.test(value);
}
