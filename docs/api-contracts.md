# LinguaLeo API contracts

## Observed in the specification, not reproduced here

| Operation | Observed shape                                                                                                                                                                                                                                                                                                                                                                                       |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Login     | `POST https://lingualeo.com/api/auth`, JSON `{ type: "mixed", credentials: { email, password } }`. A successful response has `status: "ok"`, `accessToken`, `refreshToken`, numeric `userId`, and `expiredAt` (Unix seconds).                                                                                                                                                                        |
| Lookup    | `POST https://api.lingualeo.com/gettranslates`, JSON `{ apiVersion: "1.0.0", port: 1001, data: { text, langPair: { source: "en", target: "ru" } } }`. Candidates are in `translate`; response can also contain `transcription`, `translation`, and lemma metadata. `port` is a body field, not a network port.                                                                                       |
| Add       | `POST https://api.lingualeo.com/SetWords`, JSON `{ apiVersion: "1.0.0", userId: "", port: 1001, data: [{ action: "add", valueList: { wordValue, wordSetId, translation: { tr, ctx, pic } } }] }`. The successful response excerpt is for a different request; it shows root and item `status: "ok"` and returned word data. Set ID `3` identifies “Слова из интернета” in the observed account only. |

An unrelated captured training call sent cookies named `remember` (matching the refresh token) and `userid`, with no Bearer header. This does not establish authorization requirements for lookup or add. Do not call the training endpoint, reuse captured credentials, add tracking cookies, or spoof browser headers. The observed CORS policy allowed the site's origin, not arbitrary WebViews.

## Assumptions to verify

- Permitted third-party use and the provider-supported authentication path. No public developer API or authorization flow was found in the initial search. The [published Russian user agreement](https://lingualeo.com/ru/blog/termsofuse/) does not establish permission for this integration; ask [LinguaLeo support](https://support.lingualeo.com/) for the applicable terms and supported access. This is not a finding that API access is forbidden.
- Anonymous vs authenticated lookup; session cookie scope and lifetime; required fields; how lookup/add report expired sessions and limits. No refresh route is known.
- Matching successful write and dictionary visibility. Full cue persistence, empty `pic`, other target languages, and duplicate/membership behavior are not established. `is_user`, `ut`, and XP are not proof of a save.

## Verified here

No live LinguaLeo API calls. Checked-in fixtures are synthetic and only verify local behavior. Do not treat them as captures or evidence of provider support.
