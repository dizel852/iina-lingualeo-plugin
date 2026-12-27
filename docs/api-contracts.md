# LinguaLeo API contracts

## Observed request/response shapes from the specification

| Operation | Observed shape                                                                                                                                                                                                                                                                                                                                                                                       |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Login     | `POST https://lingualeo.com/api/auth`, JSON `{ type: "mixed", credentials: { email, password } }`. A successful response has `status: "ok"`, `accessToken`, `refreshToken`, numeric `userId`, and `expiredAt` (Unix seconds).                                                                                                                                                                        |
| Lookup    | `POST https://api.lingualeo.com/gettranslates`, JSON `{ apiVersion: "1.0.0", port: 1001, data: { text, langPair: { source: "en", target: "ru" } } }`. Candidates are in `translate`; response can also contain `transcription`, `translation`, and lemma metadata. `port` is a body field, not a network port.                                                                                       |
| Add       | `POST https://api.lingualeo.com/SetWords`, JSON `{ apiVersion: "1.0.0", userId: "", port: 1001, data: [{ action: "add", valueList: { wordValue, wordSetId, translation: { tr, ctx, pic } } }] }`. The successful response excerpt is for a different request; it shows root and item `status: "ok"` and returned word data. Set ID `3` identifies “Слова из интернета” in the observed account only. |

An unrelated captured training call sent cookies named `remember` (matching the refresh token) and `userid`, with no Bearer header. This does not establish authorization requirements for lookup or add. Do not call the training endpoint, reuse captured credentials, add tracking cookies, or spoof browser headers. The observed CORS policy allowed the site's origin, not arbitrary WebViews.

## Assumptions to verify

- Permitted third-party use and the provider-supported authentication path. No public developer API or authorization flow was found in the initial search. The [published Russian user agreement](https://lingualeo.com/ru/blog/termsofuse/) does not establish permission for this integration; ask [LinguaLeo support](https://support.lingualeo.com/) for the applicable terms and supported access. This is not a finding that API access is forbidden.
- Anonymous lookup, individual field and cookie requirements, cookie scope and lifetime, and application-level expiry/rate-limit codes remain unverified. No refresh route is known.
- Whether LinguaLeo persists a non-empty `translation.ctx` and returns it on later lookups is unverified. Non-empty `pic` handling, other target languages, and duplicate-write behavior are also unverified. Neither `is_user` nor XP proves a save.

## Lookup pronunciation audio

The account owner supplied lookup responses for `jungle` and `miss` with a top-level `sound_url`. The plugin accepts URLs beginning with `https://audiocdn.lingualeo.com/` whose path ends in `.mp3` before any query or fragment. Filenames may contain punctuation such as the `==` in `bWlzcw==abb84e0d.mp3`, but the URL must not contain raw whitespace, control characters, or backslashes. Missing or unsupported URLs leave the translations available without a speaker. The same rule applies to phrase lookups, but phrase recordings have not been verified with a live response.

Only the overlay can request the clip, and only after the user activates the speaker. The overlay's media policy allows that CDN origin only; native HTTP routes and the manifest are unchanged. The WebView makes the media request without adding plugin authentication headers or session credentials. Real CDN playback and WebView cookie behavior have not been verified on stock IINA.

## Lookup vocabulary membership

The account owner observed two values for the per-translation `translate[].ut`: `1` (number) means the translation is in the user's vocabulary; `null` means it is not. Missing or unexpected values leave membership unknown. This field does not identify a word set; top-level and row-level `is_user` are not used.

On each lookup, a translation already in the vocabulary gets the same green circled checkmark and row styling as a confirmed save and cannot be saved again from the popup, even if it belongs to another word set. Screen readers announce membership, and an uncertain write still shows its warning instead of a checkmark. If rows repeat the same text, a positive membership row takes precedence and appears once. A later explicit `null` clears a local confirmed save for that expression, translation and destination unless a matching row reports `1` or the lookup started while a save for that entry was pending. Missing or unexpected values do not clear a confirmed save. A lookup never clears an uncertain write or retries it.

### Popup ranking

The popup puts positive vocabulary membership first, then sorts each group by `translate[].votes` from highest to lowest. The parser accepts non-negative safe integers; missing or invalid values count as zero for ranking. Ties keep response order. Ranking runs after duplicate handling and does not boost local confirmed saves. An account-owner lookup response showed integer `votes` on both the community suggestion and an exact-text vocabulary copy, with 2,296 votes on the suggestion and 1 on the copy.

When vocabulary membership collapses exact-text duplicates, the retained row uses the highest valid Community Vote Count among those duplicates for its indicator only. Ranking and the retained row’s other fields are unchanged. The four-dot indicator compares each retained translation’s count with the highest count before local save-state filtering or sorting and rounds up to the next dot. Explicit zero votes show four inactive dots; missing or invalid counts and locally entered custom translations show no indicator.

## Verified behavior — Phase 1 complete

The account owner reported running the local Bun probe: `/api/auth` returned HTTP 200, authenticated `gettranslates` returned valid translations, and one explicitly approved `SetWords` produced a successful operation. The new expression was then found in the official vocabulary. That write used empty strings for both `translation.ctx` and `translation.pic`; the service accepted them. This establishes that the tested session flow worked for the probe, not that every field is required or that the endpoints are a supported public API.

The owner supplied a result summary, not a sanitized matching request/response capture. Checked-in fixtures remain synthetic. No additional lookup or account write was performed by the assistant. The mocked terminal test verified that the local Bun password prompt did not echo.

## Probe implementation decisions (not server guarantees)

- Authenticated requests explicitly test `remember` and `userid` only on the two exact API routes. The probe uses no Bearer header, browser header spoofing, redirects, or browser cookie import. It does not yet apply `Set-Cookie` responses; if cookie issuance/rotation or another flow is required, validate the provider-supported method before adapting it. Session expiry uses Unix seconds with a conservative HTTP `Date` adjustment. Only HTTP 401/403 are known local mappings; application-level session-error codes are unverified.
- `translate` permits missing/null/empty arrays and skips unusable candidates; a non-array value is invalid. Candidate text is the first nonblank `tr`, `value`, or `translate_value`, in that order. The parser preserves duplicate display text for its callers. Top-level `translation`, lemma, and membership flags are not sent in writes. A candidate image is passed only for the observed exact HTTPS CDN origin; otherwise the probe previews empty `pic`. Context is only sent on the explicitly confirmed write. The local probe accepts a one-line context; the client preserves multiline input.
- A save requires a successful HTTP response, root `ok`, exactly one item with `ok`, and consistent word value, IDs, translation and set when returned. A literal root/item `error` or HTTP 401/403/429 is treated as a rejection by this prototype; an unexpected/missing result, contradictory returned word, other HTTP failure, timeout or transport loss is unknown. No automatic retry. For live verification, this response validation is separate from confirming the entry in the official dictionary.

## Phase 2 — IINA transport

See [integration notes](integration-notes.md) for native HTTP compatibility and the runtime test matrix, and the [security assessment](native-http-security.md) for the native redirect and cookie risks disclosed before sign-in submission. The plugin starts signed out; explicit form submission is the opt-in to live access. The account owner previously confirmed successful native authentication and real read-only translation lookup on stock IINA. No HTTP codes or sanitized captures were supplied for that run. No account write was performed during Phase 2.

## Phase 4 — owner-confirmed IINA save

The owner confirmed that saving from stock IINA added the selected translation directly to their LinguaLeo vocabulary. The report did not include an HTTP status or sanitized request/response capture; checked-in fixtures remain synthetic.

The IINA client saves the exact selected expression and the chosen translation to the configured word set. If the chosen suggestion has a usage example, the client sends it as `translation.ctx`. For custom translations or suggestions without an example, `ctx` is empty; the client never substitutes the subtitle text. `pic` remains empty.

Saving is disabled without a configured destination ID. Automated tests use mocked save outcomes; manual verification is read-only unless a real write is separately approved. A confirmed result is not a membership probe, and an uncertain response must be checked in the official vocabulary before any retry.
