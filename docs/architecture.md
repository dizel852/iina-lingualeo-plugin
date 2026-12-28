# Plugin architecture

IINA/mpv owns playback and track selection. The plugin's main script runs in IINA's JavaScriptCore runtime and owns playback interactions, the LinguaLeo session, and native API calls. The React overlay owns presentation and gestures; the separate sign-in window owns the form. Both WebViews load files from the plugin package; the sign-in WebView has no direct network access.

```mermaid
flowchart TB
    subgraph player["Stock IINA player"]
        mpv["IINA / mpv"]
        overlay["Subtitle overlay (package-local WebView)"]
        login["Sign-in window (package-local WebView)"]
        subgraph runtime["Main (IINA JavaScriptCore)"]
            main["Playback and session controller"]
            domain["Subtitle and vocabulary domain"]
            client["Shared LinguaLeo client"]
            main --- domain
            main --> client
        end
        mpv <-->|"Primary cue / controls"| main
        main -->|"Validated view state"| overlay
        overlay -->|"Validated intents / render ack"| main
        main -->|"Prompt ID"| login
        login -->|"Validated submit matched to active prompt"| main
    end
    subgraph terminal["Bun terminal probe"]
        probe["Shared LinguaLeo client"]
    end
    api["LinguaLeo API"]
    cdn["LinguaLeo audio CDN"]
    client -->|"Injected iina.http"| api
    probe -->|"Injected Bun fetch"| api
    overlay -->|"WebView media on speaker click"| cdn
```

The [overlay bridge](../src/shared/bridge.ts) and [sign-in bridge](../src/shared/login-bridge.ts) are separate message contracts. Domain code does not depend on IINA or LinguaLeo's wire format. Each runtime instantiates the same client with its own transport: the plugin uses native `iina.http` on exact initial HTTPS routes, and the optional [terminal probe](api-probe.md) uses Bun `fetch` with redirects disabled. The overlay does not use either transport for **Pronunciation Audio**. See the [API contracts](api-contracts.md) for wire formats and the [native HTTP security assessment](native-http-security.md) for platform limits.

## From selection to an optional save

1. **Select a range.** For the primary text cue `🎬 They turned it down.`, the overlay sends the cue ID and UTF-16 range `[8, 22)` for `turned it down`. Main refreshes the primary cue, checks that the ID still matches, and validates the range against word boundaries (or the trimmed whole cue). The emoji takes two UTF-16 code units. Main slices the original text, freezing the exact expression and the full cue as local context. This step sends nothing to LinguaLeo.
2. **Sign in if needed.** In a signed-out player, the overlay can ask main to open the sign-in window, but sends only the selection identifiers. Nothing goes to LinguaLeo until explicit form submission. The form discloses native redirect and cookie limits, passes email and password directly to main on its own bridge, and clears the fields. Main validates the submission and checks that its prompt ID matches the active sign-in prompt before sending credentials to LinguaLeo through native HTTPS. The overlay gets session status, never credentials, cookie values, or the raw login response.
3. **Look up the frozen expression.** The authenticated request sends `turned it down` and the English-to-Russian language pair with session cookie values, not the full subtitle context, cue ID, or offsets. Main sends a renderable view back to the overlay. Moving to another interactive cue on the same track does not rewrite an explicit lookup: its result can still describe the original selection. Reselection, dismissal, seeking, a track or file change, loss of the interactive subtitle, or sign-out can invalidate old lookup replies. The continuation after sign-in is stricter: it can resume only while the original selection is still current, and even its in-flight reply is discarded if the cue moves on.
4. **Play audio only on request.** If the result contains a validated CDN URL, the overlay offers a speaker. Activating it requests the clip directly from the audio CDN in the WebView, without adding plugin session credentials or calling native API transport. Displaying the result alone sends no media request. See the [audio contract](api-contracts.md#lookup-pronunciation-audio) for the media policy and its verification limits.
5. **Choose a translation to save.** With the default destination of `0`, this is lookup-only. With a configured destination, clicking a suggestion such as `отказались` sends its candidate ID and lookup ID to main; confirming a **Custom Translation** sends its text and lookup ID instead. Main checks that the lookup is still current, the choice is eligible, and the configured destination still matches the one captured with the result. A changed destination requires a fresh lookup, not a write to either set. The write sends the frozen expression, the chosen translation, and the destination, with session cookie values. A suggestion's **Usage Example** can supply optional save context; the surrounding subtitle never does.
6. **Handle the outcome.** Main shows a pending state and prevents another write while one is in flight. A **Confirmed Save** is a successful write to the configured destination; **Vocabulary Membership** from a lookup does not identify a set. A rejection does not lock out a new explicit choice; an uncertain response (such as a timeout after dispatch) does not establish success or failure. The plugin blocks another choice in that popup and does not retry automatically. Check the official LinguaLeo vocabulary before any retry. A late save reply cannot reopen a dismissed popup or complete a newer lookup's choice.

Sign-in is scoped to the player window by default. **Keep me signed in** lets other windows and fresh IINA launches restore one unexpired session from Keychain without contacting LinguaLeo. Closing a player or disabling its overlay releases its local session and discards pending results without forgetting the saved session. Explicit sign-out, local expiry, or provider authentication rejection prevents reuse of that saved session without changing independent window-only sessions. This does not revoke the LinguaLeo server session, cancel an already dispatched native request, or clear IINA's shared native cookie store. See the [security assessment](native-http-security.md#evidence-and-residual-risks) for what stock IINA exposes.

## Playback ownership

- **Visibility:** Replacement is opt-in. Main publishes the primary cue and waits until the overlay acknowledges rendering that same cue; it checks that the acknowledgement still matches before hiding native primary subtitles. It can keep an owned hide across cue changes, gaps, and seeks on the same track, but releases it on a track change, disable, or overlay failure. It never restores a primary subtitle the user hid. If the user makes the primary visible, the plugin gives up ownership. With IINA's default `V` binding, hiding a currently replaced primary removes the overlay subtitle without flashing the native one. The plugin never changes track selection or secondary subtitle visibility. Turn the overlay off before unloading the plugin with replacement enabled, since forced unload may not allow cleanup.
- **Pause:** Hover (opt-in) and lookup (on by default) may share a pause the plugin started, but neither claims playback that was already paused. When the last owned reason ends, the plugin can resume playback. A user resume releases ownership; a seek or track change invalidates the old lookup's pause, and media changes or player close clear pause ownership. An old popup or late reply must not undo those actions. IINA does not expose a repeated Pause command if playback was already paused.

## Offline evidence for this walkthrough

| Boundary | Scenarios to trace in the existing tests |
| --- | --- |
| Player and overlay bridge | [IINA entry](../tests/unit/iina-entry.test.ts) covers ready/render, the default `V` binding, and restoration after render failure. [Subtitle and playback rules](../tests/unit/interactive-subtitle.test.ts) cover UTF-16 slicing and pause/visibility ownership. [Overlay controller](../tests/unit/overlay-controller.test.ts) covers invalid ranges, frozen context, and dropping replies after reselection, dismissal, or seek. |
| Sign-in and session | [Sign-in window](../tests/unit/login-window.test.ts) rejects stale or invalid submissions. [IINA entry](../tests/unit/iina-entry.test.ts) traces no HTTP before submission, session-only overlay messages, menu cancellation, expiry, and stale sign-in continuations. |
| Lookup and save | [Provider client](../tests/unit/client.test.ts) checks request payloads, session requirements, and uncertain writes without retries. [Overlay controller](../tests/unit/overlay-controller.test.ts) checks destination changes, a chosen row's Usage Example, and rejected versus uncertain outcomes. |
| HTTP versus media | [Native transport](../tests/unit/iina-transport.test.ts) and [Bun transport](../tests/unit/bun-transport.test.ts) exercise injected HTTP separately. [Overlay view](../tests/unit/overlay-view.test.tsx) checks the speaker and CDN URL validation; [pronunciation playback](../tests/unit/pronunciation-playback.test.ts) uses a mocked audio element. |

These tests use synthetic or mocked boundaries. They're not evidence of live account access, native redirect or cookie behavior, CDN playback, or a real vocabulary write.
