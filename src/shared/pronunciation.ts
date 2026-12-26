export function isPronunciationUrl(value: unknown): value is string {
  // Match the observed CDN's plain MP3 paths without relying on the browser URL API in IINA main.
  return (
    typeof value === "string" &&
    /^https:\/\/audiocdn\.lingualeo\.com\/(?:[\w-]+\/)*[\w-]+\.mp3$/.test(value)
  );
}
