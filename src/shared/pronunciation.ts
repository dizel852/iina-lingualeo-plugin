export function isPronunciationUrl(value: unknown): value is string {
  // IINA main does not have the browser URL API.
  const cdnMp3 = /^https:\/\/audiocdn\.lingualeo\.com\/[^?#]*\.mp3(?:[?#]|$)/;

  return (
    typeof value === "string" &&
    !/[\s\\\p{Cc}]/u.test(value) &&
    cdnMp3.test(value)
  );
}
