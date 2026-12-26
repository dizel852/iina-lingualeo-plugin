# IINA LinguaLeo — product specification and implementation plan

**Audience:** Codex working in a newly initialized repository  
**Platform:** macOS (Apple Silicon; tested initially on a MacBook Pro M4 Max)  
**Working name:** IINA LinguaLeo (unofficial, personal-use plugin)  
**Specification date:** 2026-12-24

## 1. Mission and execution rules

Build an IINA plugin for learning English while watching movies and series. Clicking or selecting an unfamiliar word or phrase in the English subtitles should reveal LinguaLeo translations and allow the user to add a chosen translation and, if supported, its subtitle context to their existing LinguaLeo vocabulary.

The user already has a working Lampa → TorrServer → IINA playback setup on macOS and uses IINA's native dual subtitles (English plus a translation). LinguaLeo contains their vocabulary accumulated over many years. Preserve that vocabulary: saving a selected word is the only intended remote mutation in this MVP.

**Read this entire document before implementation.** Inspect the repository, existing instructions, package manager and installed IINA version. Do not recreate Lampa, TorrServer, LinguaLeo, or modify their configuration. Start with Phase 0, then follow the gates in order. Implement small, tested vertical slices. Report concrete results, remaining uncertainty and blocking user input at each gate; never report an untested integration as working.

The core risk is the unofficial LinguaLeo API, not the React UI. Validate network access, authentication, lookup and a single user-approved vocabulary write before implementing the full overlay. If the service does not permit this use, or the integration is blocked by its access controls, stop and discuss a supported alternative. Do not bypass access controls, subscriptions, quotas, CSRF requirements or rate limits. Use only the user's own account and supported access.

**No credentials are included in this specification.** The user will provide credentials locally when ready. Never request passwords or session tokens in chat. Prior captured tokens must not be copied into this repository or used in tests.

## 2. Product requirements

### 2.1 MVP workflow

1. User opens a movie from Lampa; IINA plays the authorized media using TorrServer's HTTP stream. Local media should also work.
2. User enables the plugin and selects English as the interactive subtitle track (primary by default).
3. The plugin displays the current English subtitle text as clickable words. Existing secondary subtitles remain visible in their normal IINA position.
4. The plugin starts signed out. The user reviews the native redirect and cookie warning and submits the separate LinguaLeo sign-in form to opt into live access. Once signed in, the user clicks a word or selects a phrase such as “give up”, “would have been”, or “how are you”.
5. Playback pauses if configured and was playing. The plugin captures the selected text and the complete subtitle cue at the time of selection.
6. A compact overlay displays the selected expression, transcription (when present), and available translations.
7. The user clicks one translation row to save the expression and translation to the configured set. The popup stays open and marks a confirmed save. No further saves are allowed from that popup after confirmation or uncertainty; a rejected save lets the user try again or choose a different translation.
8. User dismisses the popup with Escape, outside click, or an explicit close control. Playback resumes only if the plugin paused it and the user has not intentionally changed playback state.
9. The selected item remains in the user's LinguaLeo account independently of IINA.

### 2.2 Required behavior

- Provide a plugin enable/disable control. When disabled, leave native subtitle rendering, track choices and player controls unchanged.
- Preserve IINA's secondary subtitles, audio, delay, playback speed, fullscreen, and ordinary keyboard controls.
- Support text-based embedded and external subtitles, starting with SRT/plain text. Display actual current cues, not a guessed transcript. Test ASS/SSA plain-text output; exact ASS styling and placement are not required.
- Treat bitmap subtitles and inaccessible/hardcoded subtitles as unsupported. Avoid hiding native subtitles when interactive rendering cannot be prepared.
- Support single words, contractions, hyphenated words, and selection of multiple words. Preserve apostrophes, capitalization, punctuation as appropriate, Unicode and line breaks. Avoid converting idioms into arbitrary individual words.
- Start with minimum source language `en` and target language `ru` (the observed API pair), with settings to choose a target language once validated. Ukrainian `uk` is a desirable option, not a confirmed API contract.
- Make no LinguaLeo request before explicit sign-in form submission. There is no demo mode or live-access preference.
- Keep saving disabled until the user configures a known positive destination word-set ID (`wordSetId`) for their account. Do not default to an ID from observed requests.
- Show translation loading, empty results, API failure, expired login, unavailable subtitles, duplicate/uncertain write and success states. The movie must remain playable when the service is unavailable.
- Use an original, unobtrusive UI matching macOS/IINA conventions, not a visual copy of LinguaLeo. High contrast, multiline text, keyboard-accessible controls, light/dark compatibility, and fullscreen/resizing support.
- Offer lookup and saving via explicit interaction only. Do not translate every cue automatically, send the movie URL/title or entire transcript, or bulk-add words.

### 2.3 MVP non-goals

Automatic translation of the entire video; subtitle downloading or generation; OCR; reproducing styled ASS signage; automatic word-level language detection; a new flashcard app or parallel vocabulary database; screenshots/audio clipping; dictionary cleanup; deletion of words; group management; publishing to the IINA public store; account sharing; servers or cloud synchronization; Chrome extension dependencies. These can be assessed after the MVP. Pronunciation playback and discovering word sets are optional follow-ups.

## 3. Architecture and stack

Use TypeScript throughout, React for the interactive WebView, Bun for dependency management and scripts, Vite for bundling, Biome for formatting/linting and Vitest for deterministic unit and integration tests. Use the currently installed IINA CLI/template and official `iina-plugin-definition` types. Keep dependencies minimal; use a small runtime validation library such as Zod if it materially simplifies wire-response parsing. Pin dependencies and commit the lockfile.

Use one standalone plugin with separate build entrypoints on official, unmodified IINA releases. No companion service, IINA source changes, or upstream API changes are required. Bun is for development and API proof of concept only.

```text
Lampa → TorrServer (HTTP) → IINA / mpv
                                  │ current subtitle text / playback state
                                  ▼
                         Main plugin (JavaScript runtime)
                            │                  │
                            │ typed messages   │ native IINA HTTP API
                            ▼                  ▼
                        React overlay      LinguaLeo API
                        (WebView UI)       (auth/lookup/save)
```

**Trust boundary:** The overlay does not receive session tokens, passwords, cookie headers or raw authentication responses. The plugin main context owns authentication, transport, validation and save operations. Overlay messages contain only the narrow data needed to render UI and request supported actions. Learn and validate the real IINA WebView bridge; do not assume full browser APIs in the main runtime or Node APIs at runtime.

Use a small shared domain model distinct from wire response types:

- `SubtitleCue`: stable cue identity, text, optional start/end times, track role.
- `Selection`: cue identity, selected expression, context snapshot, optional offsets.
- `LanguagePair`: source and target.
- `TranslationCandidate`: local stable choice ID, text, optional transcription evidence/context/image/part of speech, optional source IDs.
- `VocabularyEntry`: expression, selected translation, optional context, destination word-set ID.
- `Session`: authentication state kept only in the trusted main context (never pass it to UI).
- `SaveResult`: confirmed saved, rejected, or unknown outcome.
- `LinguaLeoClient`: authenticate, lookup, add. Add refresh and vocabulary-membership methods only when their real behavior is confirmed.

Separate provider-independent domain functions and interfaces from LinguaLeo wire adapters. Define an injectable transport for Bun and IINA so the same serializers/parsers are exercised against fixtures and both transports. Use explicit discriminated unions for UI states and message types; avoid a generic “execute arbitrary request” overlay bridge.

Suggested repository layout (adapt to the real plugin template, do not blindly overwrite generated files):

```text
Info.json                       # IINA manifest at package root
package.json
bun.lock
tsconfig.json
biome.json
vite.config.ts
src/
  domain/
    subtitle.ts
    vocabulary.ts
    selection.ts
  lingualeo/
    contracts.ts                # wire schemas
    mapping.ts
    client.ts
    transport.ts
    errors.ts
  main/
    index.ts
    iina-adapter.ts
    playback-controller.ts
    subtitle-source.ts
    session.ts
    bridge.ts
  shared/
    messages.ts
  overlay/
    index.html
    main.tsx
    App.tsx
    components/
    styles.css
  preferences/
    index.html
    index.ts
scripts/
  api-probe.ts                  # explicit manual live test
tests/
  fixtures/                     # sanitized synthetic/captured JSON
  unit/
  integration/
docs/
  api-contracts.md
  integration-notes.md
  manual-test-checklist.md
README.md
.env.example                    # variable names only, if necessary
.gitignore
```

Prefer modules with clear responsibilities over speculative abstractions. Build a plain entry bundle compatible with the IINA JavaScript runtime (verify output format against the official template). Bundle the overlay separately as WebView HTML/JS/CSS using relative asset paths; avoid remote scripts, CDN runtime dependencies, Vite dev URLs in the release bundle and assumptions about ESM import support in main. Use one deterministic build producing a valid distributable IINA plugin package.

## 4. Observed LinguaLeo API contracts

The following requests were captured by the user while using LinguaLeo's own website/extension. They are observations of an undocumented service, not a stable public API guarantee. Validate behavior and permitted use before relying on them. Do not substitute historical /addword or /api/login endpoints for the observed routes.

### 4.1 Login

```http
POST https://lingualeo.com/api/auth
Content-Type: application/json
```

```json
{
  "type": "mixed",
  "credentials": {
    "email": "<user-provided email>",
    "password": "<user-provided password>"
  }
}
```

Observed response shape (sensitive values deliberately removed):

```json
{
  "accessToken": "<redacted>",
  "apiVersion": "1.0.0",
  "emailFree": false,
  "expiredAt": 1829664040,
  "foundBy": "email",
  "locale": true,
  "refreshToken": "<redacted>",
  "status": "ok",
  "userId": 123456
}
```

Model required fields as status, accessToken, refreshToken, userId and expiredAt on a validated successful response, while tolerating unknown properties. Treat other fields as optional. Do not assume JWT claims are trustworthy merely because they can be decoded. The observed expiry is Unix seconds; use server time metadata conservatively and handle server-side session rejection regardless of expiry. The captured token lifetime was about one year, but do not hardcode it.

Authentication observations:

- The official Chrome extension redirects to the LinguaLeo website for its login flow.
- A captured authenticated POST to `https://api.lingualeo.com/ProcessTraining` had a Cookie header containing `remember=<refreshToken>; userid=<userId>`. The remember cookie matched the login response refreshToken.
- No Bearer header was present on that particular request. This does not establish the required authentication for every route.
- Other captured cookies appeared unrelated to core authentication; do not copy tracking cookies. Test ordinary authenticated behavior using the least necessary session state.
- `/ProcessTraining` is evidence about headers only; do not call it, because training progress is out of scope.
- Confirm whether ordinary cookie/session handling is sufficient for gettranslates and SetWords. If a supported integration requires a different auth flow, document and use that flow. No fabricated Origin/Referer headers or security-check bypasses.
- No refresh endpoint has been identified. For MVP, re-authentication is acceptable; do not invent one.

Observed CORS on the public web API:

```text
Access-Control-Allow-Origin: https://lingualeo.com
Access-Control-Allow-Credentials: true
Access-Control-Allow-Headers: ... Content-Type,Authorization,Cookie,X-CSRF-Token
Access-Control-Allow-Methods: GET, PUT, POST, DELETE, PATCH, OPTIONS
Vary: Origin
```

Browser/WebView fetches are subject to CORS. The native `iina.http` API is not browser fetch, but the server may enforce its own origin/CSRF/session requirements. Use stock IINA's native transport for legitimate, permitted requests; it does not grant extra authorization. Verify cookie handling, exposed response metadata, and request encoding in each runtime. Do not build a proxy to defeat protections.

**Accepted MVP risks on IINA 1.5.2 (project owner):** Native HTTP automatically follows redirects, uses shared native cookie storage, and provides no way for a plugin to guarantee complete native cookie removal on sign-out. Validate the initial request against exact HTTPS endpoints; do not claim that the plugin validates redirect hops. Keep plugin-managed session state in memory, clear it on sign-out, and disclose the redirect and cookie risks before the user submits the sign-in form. These limitations do not block the MVP or require a companion service or a changed IINA build.

### 4.2 Lookup translations (read-only)

```http
POST https://api.lingualeo.com/gettranslates
Accept: application/json
Content-Type: application/json
```

```json
{
  "apiVersion": "1.0.0",
  "port": 1001,
  "data": {
    "text": "how are you",
    "langPair": { "source": "en", "target": "ru" }
  }
}
```

`port: 1001` is an observed request-body field, not a TCP port to connect to; initially preserve it. Do not append it to the URL.

Representative observed response (truncated to fields useful to the plugin; fixtures may use synthetic values):

```json
{
  "apiVersion": "1.0.0",
  "status": "ok",
  "id": 185481,
  "word_id": 185481,
  "word_value": "how are you",
  "word_type": 2,
  "word_top": 0,
  "srcLang": 0,
  "destLang": 1,
  "directionEnglish": false,
  "invertTranslateDirection": false,
  "is_user": 0,
  "sound_url": "https://audiocdn.lingualeo.com/example.mp3",
  "transcription": "hˈaʊː w̆ə ju",
  "translation": "Как дела?",
  "wordLemmaId": null,
  "wordLemmaValue": null,
  "word_forms": [{ "type": "", "word": "how are you" }],
  "translate": [
    {
      "id": 32,
      "twordId": "142076791",
      "value": "Как дела?",
      "tr": "Как дела?",
      "translate_value": "Как дела?",
      "ctx": "Example context",
      "ctx_tr": "",
      "pic_url": "https://contentcdn.lingualeo.com/example.png",
      "pos": null,
      "is_user": null,
      "pr": "user",
      "ut": null,
      "votes": 10331080,
      "vt": 10331080
    }
  ]
}
```

Parsing and normalization:

- Validate HTTP success and application status; a 200 response alone is insufficient.
- Keep external IDs opaque; normalize string/number variants internally where useful. Do not assume that `id` is a globally unique sense ID.
- `translate` may be absent or empty, fields may be null/missing, duplicates with identical translation text may have different context or IDs. Test these explicitly. Prefer the provided order; optionally display identical entries as one choice only when doing so preserves meaningful sense/context distinctions.
- Map the chosen candidate's `tr`, `value`, or `translate_value` (document precedence and handle empty values) to the domain translation. Do not silently save a different candidate.
- Top-level `translation` may be used as a fallback display if candidate list is missing, provided the user explicitly chooses it and the save contract permits it.
- Display `transcription` and optional part of speech; pronunciation and remote images are optional. If implementing images/audio, validate HTTPS host allowlist and handle missing assets; never auto-play.
- The account owner observed `translate[].ut: 1` for translations in their vocabulary and `null` for translations not in it. Missing or unexpected values mean membership is unknown. This is account-level membership, not confirmation of a save to a specific word set. `is_user` remains unverified. See [lookup vocabulary membership](docs/api-contracts.md#lookup-vocabulary-membership) for how this affects the popup.
- Capture original clicked expression and original cue independently of any lemma returned by the API. Default to saving the original expression; lemma mode, if desired, must be explicit and tested.

### 4.3 Add to vocabulary (remote mutation)

```http
POST https://api.lingualeo.com/SetWords
Accept: application/json
Content-Type: application/json
```

Exact observed request shape, with plain URL rather than Markdown markup:

```json
{
  "apiVersion": "1.0.0",
  "userId": "",
  "port": 1001,
  "data": [
    {
      "action": "add",
      "valueList": {
        "wordValue": "properly",
        "wordSetId": 3,
        "translation": {
          "tr": "правильно",
          "ctx": "text",
          "pic": "https://contentcdn.lingualeo.com/uploads/1611_1361481210.jpg"
        }
      }
    }
  ]
}
```

The empty string `userId` in this envelope was observed; the authenticated request identity comes from the session. Preserve the envelope initially, do not confuse it with the numeric login userId or fabricate another value.

Desired request mapping:

- `wordValue`: selected expression (the same expression that was looked up).
- `wordSetId`: user's configured numeric ID.
- `translation.tr`: explicitly selected or user-edited translation text.
- `translation.ctx`: the frozen, complete subtitle cue if the server accepts and preserves it. Observed value was the literal string `text`; its meaning is unknown. Verify a real sentence survives saving and later dictionary inspection. If unsupported, use a validated supported value and make clear custom context is not saved.
- `translation.pic`: selected translation's actual image URL when provided and accepted; otherwise test empty string. Never attach an unrelated image just because it appeared in the example. If no-image entries are unsupported, present a clear blocker or supported fallback.
- The witnessed payload did not require word_id/twordId. Do not invent extra fields.
- The array suggests batch support, but MVP always submits exactly one operation per explicit user click.

The user provided a real successful response for a _different_ added word (“text”), not the matching request for “properly”. Useful excerpt from that response, simplified:

```json
{
  "apiVersion": "1.0.0",
  "chunk": {
    "current": 1,
    "pause": 1000,
    "premium": 1,
    "total": 1,
    "totalTime": 1.1
  },
  "data": [
    {
      "status": "ok",
      "word": {
        "association": "a text message",
        "combinedTranslation": "текстовое сообщение",
        "origin": "text",
        "learningStatus": 0,
        "progress": 0,
        "transcription": "tɛkst",
        "translations": [
          {
            "tr": "текстовое сообщение",
            "ctx": "text",
            "twordId": 137251989,
            "ut": 1
          },
          {
            "tr": "текст",
            "ctx": "I sent a text to my friend.",
            "twordId": 136395889,
            "ut": null
          }
        ],
        "wordId": 40855,
        "wordLemmaId": 40855,
        "wordLemmaValue": "text",
        "wordValue": "text",
        "wordType": "1",
        "wordSets": [
          { "countWords": 531, "id": 3, "name": "Слова из интернета" }
        ]
      },
      "wordId": 40855
    }
  ],
  "duration": 5,
  "status": "ok",
  "xpAdded": 1
}
```

The real response included additional definitions, examples, synonyms, related words and pronunciation. Ignore unneeded fields rather than designing the whole dictionary service.

A confirmed save must satisfy HTTP success, validated root status `ok`, a matching successful `data[0]` operation, and consistent returned word data when present. Validate the actual result shape during Phase 1. A missing operation result, timeout, malformed reply or connection loss after sending is **unknown outcome**, not success and not proof of failure. Ask the user to verify the dictionary before retrying an uncertain write. No silent retries of writes. Explicit double-click/in-flight protection is required. Never assume backend idempotency, infer that all returned translations are saved, or use xpAdded as the only success indicator.

## 5. Authentication, privacy and operational safety

- First prototype: interactive local login/test session only. Prefer the provider's official supported authorization mechanism if available. If direct login is permitted, collect credentials in a local password prompt or local plugin sign-in form, pass through the trusted main process, and discard the password immediately after authentication. Do not place a password in command-line arguments, shell history, preferences, build-time variables, URL parameters, source code or logs.
- Use in-memory storage for plugin-managed session state and clear it on sign-out. Native HTTP cookies are not under plugin control, may persist, and are not guaranteed to be removed on sign-out. Start signed out on restart even if IINA retains cookies. Multiple player windows may need session coordination. A later version may implement an audited macOS Keychain mechanism behind a credential-store interface, without plaintext fallback. Do not assume plugin preferences are encrypted. Non-sensitive settings such as target language, pause-on-lookup, enabled flag and word-set ID can use preferences.
- Validate and minimize bridge messages. Render subtitle text as text (React escaping); no raw/dangerous HTML from subtitles, API errors or external responses. Keep tokens in trusted context. Do not include credentials in exception messages or debug logs.
- Allow only exact required LinguaLeo hosts in `Info.json` (initially lingualeo.com and api.lingualeo.com) and validate the initial URL against exact HTTPS routes in main. Native redirect destinations are outside the plugin's control, as noted above. Add exact CDN hosts only for optional verified features. Declare least required permissions: video-overlay, network-request, optionally show-osd. Verify current manifest schema; avoid file-system permission unless needed for a separately reviewed feature.
- Use HTTPS with normal certificate verification. No global TLS relaxation. Respect service rate limits and terms. Handle 401/403 and authentication application errors with a clear sign-in/blocked state, not repeated login attempts; handle 429 with backoff/user feedback. Use bounded timeouts and ignore stale lookup results. If IINA does not expose cancellation, use request sequence IDs and do not mistake ignoring a result for aborting it.
- Lookup only after explicit selection. A small, bounded, session-local lookup cache is acceptable; never cache credentials or retain watch history. Clear it on sign-out or account change. No telemetry or automatic submission of captions. Context sent for saving should be visible to the user.
- Sanitized logging: operation name, duration, status code, category of failure. Never record headers, cookies, access/refresh tokens, password, whole response containing auth, or movie/stream URLs.
- Account writes and live probes must be opt-in; confirm selected expression, translation, and destination before a test write. Do not touch the existing vocabulary for automatic tests.

## 6. IINA implementation details

Official references to verify against the installed IINA and bundled mpv versions:

- https://iina.io/plugins/
- https://docs.iina.io/pages/getting-started
- https://docs.iina.io/pages/creating-plugins
- https://docs.iina.io/pages/dev-guide
- https://docs.iina.io/pages/webviews
- https://docs.iina.io/interfaces/IINA.API.Overlay.html
- https://docs.iina.io/interfaces/IINA.API.Event.html
- https://docs.iina.io/interfaces/IINA.API.MPV.html
- https://docs.iina.io/interfaces/IINA.API.Core.html
- https://docs.iina.io/interfaces/IINA.API.HTTP.html
- https://docs.iina.io/interfaces/IINA.HTTPRequestOption.html
- https://docs.iina.io/pages/plugin-preferences
- https://mpv.io/manual/master/
- Reference implementation (MIT): https://github.com/kerim/iina-clickable-subtitles — demonstrates reading sub-text, overlay and clickable text. Study only relevant code, check license and preserve attribution if reusing code. Do not blindly import its assumptions or overwrite the user's native dual subtitles.

### 6.1 Local tooling

Check the installed CLI and its actual flags:

```sh
/Applications/IINA.app/Contents/MacOS/iina-plugin --help
```

Use the CLI's `new` template if useful, preferably in a new empty directory; the documented syntax is `iina-plugin new <name>`. For an already initialized repo, scaffold carefully without replacing existing files. The official CLI supports development linking with `iina-plugin link <dir>` and packaging with `iina-plugin pack <dir>`; use the actual package/build directory containing Info.json and required entries. Verify flags and output using local help. IINA loads symlinked development plugins with the `.iinaplugin-dev` suffix and distributes packaged `.iinaplgz` files. Do not require sudo or write globally installed files. Restart/reload IINA as needed and use its log viewer to debug.

### 6.2 Player adapter and subtitle acquisition

Implement a narrow adapter around IINA's player API and injected clock.

- Retrieve the primary plain-text current cue using `iina.mpv.getString("sub-text")`. The mpv manual says this property returns current text even when native subtitle visibility is off, and strips formatting; verify actual behavior locally.
- The current upstream mpv manual documents `secondary-sub-text`, `sub-start`, and `sub-end`. Availability depends on bundled mpv; probe capability safely against the installed version and avoid calling unsupported properties. In MVP the primary track is interactive; leave secondary native. Supporting interactive secondary can be a later feature.
- Prefer property change events (`mpv.<property>.changed`) when proven reliable with IINA. Otherwise poll ~100–150 ms while enabled and media is open; compare cue snapshots and emit only when content/identity changes. Do not poll forever after stop/unload/disable. Start/stop on appropriate lifecycle events; verify exact event names in installed API.
- Empty cue, seek, file change, track change, end-of-file and disabled state must update/reset or invalidate stale selection state. Take cue/context snapshots for requests.
- Read and snapshot native primary visibility before replacement. Only hide primary after overlay has successfully loaded, reported ready and can render the active cue; preserve native secondary visibility and selected IDs. Verify exact mpv property and effect rather than assuming. Restore original visibility when disabled/closed/error, and track per player/file to avoid overwriting deliberate user changes. On unsupported media or unreadable cue format, default to native display.
- Native overlay interaction may intercept player mouse events; test actual `overlay.setClickable` behavior and WebView CSS hit-testing rather than expecting CSS pointer-events alone to pass input to native player. Ensure regular player controls remain usable; add disable shortcut and use a sidebar/popup fallback if necessary.
- Restore player state and stop timers/listeners when plugin is disabled and on supported teardown events; test a later newly opened file for stale state.
- Pause via documented `iina.core.pause()` and resume using the verified counterpart. Record ownership of pause, player generation and relevant user playback changes. Never resume if movie was paused before lookup or user changed files/paused intentionally. A pending request may not change playback on its own after popup closes.

### 6.3 Overlay and typed message protocol

Use `iina.overlay.loadFile` (verify current API name), package-local HTML and the official WebView `postMessage/onMessage` bridge in each context. WebView cannot directly call main IINA APIs. Register listeners before declaring overlay ready.

Define discriminated message schemas; sample message vocabulary:

- UI → main: overlay-ready, select-expression (cue ID + UTF-16 offsets), save-translation (lookup ID + candidate ID), close-lookup. Main resolves the original expression and candidate text; the overlay cannot supply save text or a destination.
- main → UI: cue-updated, plugin-state, lookup-loading, lookup-result, lookup-error, save-pending, save-result.
- Preferences → main: validated non-sensitive settings changes; local sign-in via a dedicated trusted path, never by shipping session credentials to the overlay.

Every lookup has a monotonically increasing request ID paired to a media generation/cue ID. Apply results only to the current selection, and allow save only for a still-valid selection/lookup pair. Freeze the context even if the displayed cue changes. Stale responses must never overwrite a newer popup or cause saving a different word. Put a finite bound on selection size and validate indices/text against the captured cue.

React UI components:

- Subtitle overlay: one continuous translucent background per cue without word boxes. Preserve ordinary text spacing, punctuation and multiline wrapping. Click one word, drag in either direction, or Shift-click an endpoint; blue rectangles cover the selected words and intervening text. Send one lookup for the exact captured text, including edge punctuation when selecting the whole multiword cue (up to 200 UTF-16 units).
- Translation popup: anchor above the highlighted selection when space permits. Clamp to the WebView and choose a short or alternate placement when needed, reserving the usual upper and lower subtitle areas since IINA does not expose native subtitle bounds. Reposition on window/fullscreen resize. If playback advances to a new cue, keep the previous expression highlighted in the popup header without hiding the new cue.
- Popup appearance: charcoal background, rounded corners, padding and subtle shadow; prominent expression, muted phonetics if provided, divider and vertically stacked, wrapping translations. Scroll the list when it does not fit. Each row has a plus when unselected and a check when selected or saved. Confirmed rows stay checked and cannot be submitted again from the popup. The save action shows progress and accessible feedback; unknown outcomes require checking the vocabulary instead of retrying automatically. Only one write can be in flight.
- Dismiss via Escape, outside click or Close; clear the selection and preserve pause ownership. Keep keyboard access to word and save buttons, and ordinary player controls usable.
- Settings page: plugin enabled, pause-on-lookup (default true), source/target language, destination word-set ID, sign-in/sign-out and session status. Validate values. Show only actual capabilities; if Ukrainian, context saving, image-less saves or membership indicators are unverified, do not promise them.

## 7. Ordered implementation phases and completion gates

### Phase 0 — initialize and characterize

1. Read repo instructions and inspect IINA, CLI, Bun and project tooling locally.
2. Create a README skeleton and docs/api-contracts.md from the observations above, labeling observed, assumed and verified facts separately.
3. Set up TypeScript strict mode, Bun lockfile, Biome, Vitest, and minimal scripts. Configure gitignore for .env files, logs, captures and generated output. Add safe non-secret examples.
4. Define domain interfaces and sanitized fixtures. No account writes.

**Gate:** clean repo structure, typecheck/lint/test scripts run, API contract notes contain no credentials, and actual IINA/tool versions are recorded. Do not begin the React UI.

### Phase 1 — API proof of concept (highest risk)

1. Implement Bun transport and client with auth/lookup/write serializers and runtime validators; write unit tests using fixtures and mock transport.
2. Implement explicit local CLI commands for login/lookup and a dry-run save preview. Credentials entered locally using safe prompting. Keep session in-memory within the same interactive process; sign-out simply clears local state unless an official session-revocation flow is supported.
3. With user participation and permitted access, validate login and a read-only lookup such as “how are you”. Inspect sanitized HTTP response/status; determine session handling, whether unauthenticated lookup works and whether selected fields are required.
4. Only after user chooses a disposable expression, target translation, destination ID and approves a real write, perform one SetWords call. Preview the exact sanitized payload first. Check root/item results and ask user to confirm it appears on the official dictionary site.
5. Capture sanitized matching request/response fixtures and update docs. For optional context, image-less save and target language, use user-approved separate probes only if necessary; do not repeatedly add test words. If unknown, label features unverified and use the smallest validated contract.
6. Examine existing-word behavior without mutating unrelated entries. Only perform a second save or duplicate test by explicit permission; otherwise leave duplicate server behavior unverified.

**Gate:** verified auth + lookup + one explicitly approved successful vocabulary write visible in the real account, OR a written blocker explaining why access is unavailable. In the blocked branch, do not implement fake success; discuss whether user wants an offline mocked prototype. User may choose to defer real account validation; clearly label remaining work.

### Phase 2 — minimal IINA plugin, local connection

**Completed:** the owner verified native authentication, real lookup, primary cue extraction/rendering, and TorrServer playback on stock IINA. See [integration notes](docs/integration-notes.md) for the exact reported scope.

1. Scaffold Info.json and main entry; pack and link a minimal plugin. Establish message round-trip from a simple overlay.
2. Display actual subtitle text in a temporary minimal overlay/sidebar without hiding native subtitles. Test a local video and an authorized TorrServer stream.
3. Use stock IINA's native HTTP adapter with the Phase 1 client; verify request options/serialization and authenticated cookie handling. The accepted native redirect and cookie-store limits are not blockers.
4. Connect lookup to a basic UI with mock fixtures first, then verify one authenticated, read-only lookup with user participation. Use a dedicated local sign-in window separate from the video overlay. Sign-out clears plugin-managed state only.

**Gate:** local dev plugin loads; bridge operates; live primary text appears for embedded/external SRT and TorrServer stream; native IINA authentication and read-only lookup are verified with the account owner. Record genuine service or runtime blockers if either fails; do not advance to Phase 3 until the live gate passes. No vocabulary writes in Phase 2.

### Phase 3 — stable interactive dual-subtitle experience

**Baseline verified:** the owner reported all tested Phase 3 behavior working, including the sign-in requirement. Individual results for the UI update checklist were not reported at this phase. Native primary replacement stays opt-in because IINA 1.5.2 provides no JS callback for forced plugin unload; disable from the player menu before unloading.

1. Implement cue source, lifecycle, token selection, phrase selection and pause ownership.
2. Build React subtitle overlay with ready handshake, native primary visibility restoration, untouched secondary track, disable control.
3. Implement translation popup using mock transport and all state transitions; use request generations and immutable context snapshots. Test rapid reselection, closing while pending and new file.
4. Validate on Mac with user-supplied/authorized media: dual subtitles, pause/resume, fullscreen/window resize, seek, changed track, hidden subtitles, media end, no-subtitle, bitmap subtitle fallback. Resolve player mouse interception or use documented fallback.

**Gate:** movie controls remain usable; overlay replaces only supported primary subtitle rendering; dual subtitles remain visible; disabling restores prior behavior; no stale popup or playback side effects. No remote mutation needed.

### Phase 4 — live save verification

**Owner-confirmed:** a live save from stock IINA added the selected translation to the owner's LinguaLeo vocabulary. See [integration notes](docs/integration-notes.md#phase-4--owner-confirmed-live-save). No additional live write is needed for Phase 5.

Saving requires a configured destination and uses empty `ctx` and `pic` (the validated probe values). Use offline automated tests for confirmed, rejected, and uncertain outcomes. There are no automatic retries or claims about pre-existing membership.

**Historical gate:** the owner verified that the selected translation appeared in their actual LinguaLeo dictionary. For current verification, keep the stock IINA account check read-only unless a separate real write is approved for a specific expression, translation, and destination. Failed or unknown writes must never be presented as confirmed.

### Phase 5 — release and documentation

**Release candidate verified for local use:** the owner confirmed a fresh install from the packed archive, a working live scenario, and all seven local player smoke checks. TorrServer playback passed earlier but was not reported for this archive. See the [release checks](docs/integration-notes.md#phase-5--release-checks).

1. Complete local smoke tests, deterministic tests, production build and least permissions check.
2. Pack the plugin via IINA CLI, inspect archive contents, ensure Info.json entries exist and package opens; install the packed artifact in IINA (not just dev link).
3. Provide README: prerequisites/version, install, settings, sign-in, sample use, dual subtitles limitations, security, troubleshooting, build/test commands and uninstall.
4. Record exact tested versions and conditions, actual live API results and known limitations, without credentials. Cite official API docs and give attribution for any licensed code used.

**Gate:** tested installable .iinaplgz artifact, all automated checks green, manual checklist recorded, no secrets in output or history, clean build from lockfile. Never claim checks or account writes were performed when they weren't.

## 8. Tests and acceptance criteria

### 8.1 Automated (all mocked by default)

- Request body contracts for login, lookup and SetWords; URL paths, methods and data types; chosen translation and context mapping; no false defaults for missing fields.
- Response parsing: success, empty list, malformed JSON, missing/null/extra fields, string/number IDs, duplicate display translations, HTTP 200 with application error, root OK + item error, missing item, 401/403/429/5xx, network failure, timeout and unknown write result.
- Session: signed out at startup, no requests before explicit sign-in form submission, login required for lookup, expired session, sign-out, no credentials in serialized overlay messages or logs.
- Word/phrase selection: punctuation, apostrophes, hyphens, Unicode, multiple words, multiline cues, empty selection, stale cue indices and unsupported subtitles. preserve actual text.
- Bridge parsing: invalid message types, invalid candidate IDs, stale lookup result, rapid selection, close while pending, media change.
- Save: only an explicit click triggers a write to the configured set; repeated clicks do not duplicate an in-flight write. Mock confirmed, rejected, and uncertain outcomes. Show success only for a confirmed response and never automatically retry.
- Playback adapter: original paused state respected; restore native settings only when owned; no auto-resume after user or file state invalidation; timers and listeners disposed. Use fake clocks/mocked player.
- Component tests for accessible selections, loading, errors and confirmed/unknown results. No real account network traffic from Vitest.

### 8.2 Manual matrix (record actual results)

Follow the [stock IINA upgrade and read-only checklist](docs/integration-notes.md#manual-gate--stock-iina-upgrade-and-read-only-verification). Keep the destination unset or `0` for the account check. Exercise save and double-click behavior with offline tests; no real writes without separate approval.

| Scenario                                                | Expected result                                                                                                                    |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Authorized local MKV/movie with embedded text subtitles | Current English text clickable                                                                                                     |
| Authorized TorrServer HTTP stream launched by Lampa     | Same overlay behavior; no full-file download or URL sent to LinguaLeo                                                              |
| External SRT + secondary native subtitles               | English overlay and native second track both visible                                                                               |
| No text cue / bitmap-only subtitles                     | Native rendering retained; explanatory status when appropriate                                                                     |
| Click a word / drag / Shift-click                       | Blue highlight includes phrase spaces; one exact lookup; selection clears on dismissal                                             |
| Multiline cue without interaction                       | Continuous translucent background; native-looking spacing/wrapping and punctuation                                                 |
| Playback playing / already paused                       | Resume only for a pause owned by plugin                                                                                            |
| Select two words rapidly / seek / change file           | Stale results ignored                                                                                                              |
| Fullscreen / resize / selection at window edge          | Popup follows the selection without clipping or obscuring either subtitle when avoidable; long list scrolls; controls still usable |
| Disable / unload / plugin error                         | Restore native subtitle behavior; no leaked polling                                                                                |
| Upgrade an existing installation                        | Destination remains configured if set; starts signed out with no live-access setting                                               |
| Open sign-in / cancel / submit                          | Warning shown before submission; only explicit submission opts into live access                                                    |
| Sign-out / invalid session / network failure            | Clear sign-in/error state; no silent replay                                                                                        |
| Pack and install release                                | Fresh install works without development server                                                                                     |

### 8.3 Quality commands

Expose stable equivalents of:

```sh
bun install
bun run typecheck
bun run lint
bun run format:check
bun run test
bun run build
bun run pack
```

Provide separate clearly named manual commands for live probes, never invoked by the normal CI suite. Keep functions small, typed and testable; avoid pervasive `any`, non-null assertions and leaks of wire formats into UI. Introduce abstractions only for actual portability/testability needs.

## 9. Open decisions after MVP

- Whether a permitted refresh route or official OAuth/integration flow exists.
- macOS Keychain-backed session persistence and multi-window login coordination.
- Word-set discovery and user-selected set names vs numeric IDs.
- Verified context persistence, empty image behavior, duplicate/membership semantics and supported target languages.
- Pronunciation button using the authorized audio URL, optional user-edited translations, lemma selection.
- More advanced subtitle formats, interactive secondary track, dynamic typography/position controls, and optional subtitle sidebar/history (opt-in).
- Distribution/branding and whether provider approves third-party distribution.

## 10. Definition of done

A working personal-use macOS IINA plugin that preserves the user's existing Lampa/TorrServer playback and dual subtitles, lets them look up a selected English word or phrase and explicitly save a chosen translation to their own LinguaLeo account, with clear auth/error states, no silent vocabulary writes, no exposed credentials, validated test results and reproducible install/build instructions. If any live integration gate fails, document the actual blocker rather than representing the plugin as fully functional.
