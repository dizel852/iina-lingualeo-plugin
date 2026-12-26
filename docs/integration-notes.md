# IINA integration verification

## Phase 2 — complete

The account owner confirmed on stock IINA that native LinguaLeo sign-in worked, real translations appeared, primary subtitle extraction and overlay rendering worked, and authorized TorrServer playback worked. No Phase 2 vocabulary write was made. The report did not include HTTP statuses, raw replies, or per-format playback results.

| Check                     | Actual result                                                                                                                                                                                   |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Package and player bridge | Packed with the installed IINA CLI. The owner confirmed actual primary text in the overlay. Packaged JavaScriptCore and WKWebView also passed with a mocked IINA host.                          |
| Local subtitle formats    | IINA 1.5.2's bundled mpv 0.41.0 returned both tracks' text from embedded dual SRT and plain primary text from external SRT and ASS. The owner did not separately report each format in the GUI. |
| Lampa → TorrServer → IINA | The owner reported a successful primary subtitle smoke test during TorrServer playback. No stream URL was collected.                                                                            |
| Native account access     | Authentication and one real read-only lookup confirmed by the owner. See the [accepted redirect and cookie limits](native-http-security.md).                                                    |

## Phase 3 — baseline verified by the owner

The owner reported that Phase 3 passed manual verification and all tested functionality worked. No individual run results or live save were reported.

- Click a primary word, drag across words, or Shift-click another word to select a phrase. Main validates UTF-16 boundaries on the current cue and snapshots the original text. Popup generations discard responses after reselection, dismissal, seeking, track/file changes, or loss of the cue. A new non-empty cue on the same track does not rewrite the open popup's context. Phase 3 baseline was lookup-only.
- Pause on lookup is on by default. Close the popup (or press Escape while it has keyboard access) to resume only if the plugin paused playback and still owns that pause. A pre-existing pause, a detected user resume, a seek, or a file change is not overridden. Stock IINA cannot report an explicit pause command that leaves the pause flag unchanged.
- Primary replacement is opt-in; the default leaves native subtitles visible. The overlay hides the native primary only after its first matching render acknowledgement, then keeps it hidden across cue changes, gaps and seeks on that track. Track changes release the old visibility so bitmap or otherwise unsupported tracks can render natively. An initially hidden primary or a user visibility override is respected. Disabling replacement or the overlay, ending or changing media, closing the window, or reporting a render error restores owned visibility. Track selection and secondary visibility/position are untouched.
- IINA’s default **V** shortcut hides the primary overlay without briefly showing the native track. Press **V** again to show subtitles and let the overlay take over. If **V** is bound to another action, the plugin leaves it alone. A native visibility override from another control lasts until native subtitles are hidden again.
- Stock IINA can still show its native **Subtitles Hidden/Visible** notice when the plugin takes over or releases visibility. IINA has no per-notice setting for this message; **Settings → UI → On Screen Display → Enable OSD** turns off these and other optional native notices.
- **Stock IINA unload limitation:** [IINA 1.5.2 tears down the plugin context and its timers without a JS unload callback](https://github.com/iina/iina/blob/v1.5.2/iina/JavascriptPluginInstance.swift). Before unloading, disabling in Settings, or updating an already loaded plugin with replacement enabled, turn off **Plugin → Show LinguaLeo overlay**. If force-unloaded, re-enable the primary track's visibility using IINA's own Subtitles menu. This is why replacement defaults off. Do not treat force-unload restoration as verified.

### What has been tested

- Bundled libmpv 0.41.0, synthetic embedded dual SRT: `sub-start` and `sub-end` were readable; changing `sub-visibility` to `no` and back left both selected IDs, both cue texts, and `secondary-sub-visibility` unchanged. Stock IINA 1.5.2 [allows this specific property](https://github.com/iina/iina/blob/v1.5.2/iina/AppData.swift) without file-system permission. This is not a GUI rendering or pointer test.
- Deterministic tests exercise Unicode words, punctuation, multiline phrase offsets, rapid reselection, closing a pending request, seek/file invalidation, repeated text with different cue timings, frozen context, native visibility ownership and pause ownership. Automated tests never call LinguaLeo.
- Before demo removal, a packaged JavaScriptCore/WKWebView smoke with mocked IINA APIs passed anchored placement, word and phrase highlights, simulated reverse drag and Shift-click, offline demo save and double-click protection, resize with a scrollable long list, stable error feedback, Escape, and pause/primary visibility ownership. No account was contacted. It does not establish native fullscreen, physical pointer capture, or secondary positioning.

## Manual gate — stock IINA upgrade and read-only verification

Pending for the build without demo mode. Upgrade the plugin in stock IINA (or rebuild the linked plugin and restart IINA). Turn off the overlay first if native primary replacement was enabled. If a destination word-set ID (`wordSetId`) was configured, verify that it survives the upgrade, then use `0` temporarily for lookup-only checks. The account owner should enter credentials locally and use only permitted access. Do not perform a real save without separate approval for the expression, translation, and destination.

| Check | Expected |
| ----- | -------- |
| Start after upgrade; open the overlay and select a word before signing in | Starts signed out with no account button over the video. Selection offers **Sign in to translate** in the lookup popup without fetching translations. |
| Open sign-in, review the warning, then cancel without submitting | The separate form warns before submission that IINA follows redirects and may retain cookies after plugin sign-out. Cancel leaves the plugin signed out. Mocked native HTTP tests verify no requests on startup, signed-out selection, or opening and cancelling sign-in. |
| Submit the sign-in form with the original selection still open | Submission is the opt-in to live access. A real read-only lookup shows translations for the original selection; no save is available with destination ID `0`. Repeat after seeking or closing the popup: sign-in may succeed, but no stale lookup should start. |
| Look up a word and a phrase, then activate the speaker if present | A supported recording plays only after activation, highlights the speaker during playback, and stops when it ends, is stopped, or the lookup closes or changes. No speaker appears without a supported recording. |
| Use an authorized clip with native secondary subtitles and a multiline primary cue; enable **Replace native primary text subtitles** | One continuous subtitle background with natural spacing and wrapping. The native secondary track stays visible and player controls remain usable. Repeat on authorized TorrServer playback if available. |
| Click, drag in either direction, Shift-click, and select a whole cue | Highlight covers the exact expression, including internal spaces and whole-cue punctuation; one lookup per selection. |
| Check popup at center and edges, resize, and toggle fullscreen | Popup stays in the viewport and avoids both subtitle tracks where possible. Long text wraps and long lists scroll when available. Close is keyboard-accessible. |
| Close or press Escape with overlay focus; advance the cue with pause off | Dismissal clears highlights and resumes only a plugin-owned pause. A new cue does not change the open lookup’s expression. |
| Reselect rapidly, seek, switch track or file, end playback, try hidden or bitmap subtitles, and disable the overlay | No stale popup or unexpected resume; native visibility is preserved or restored where appropriate. Turn the overlay off before unloading with replacement enabled. |
| Choose **Plugin → Sign out of LinguaLeo plugin**, then try another lookup | The popup closes and IINA shows **Signed out of LinguaLeo plugin**. The next selection offers sign-in again. With two players open, the other player's session is unchanged. Plugin sign-out is not evidence that native cookies were removed. |

Verify saves offline with mocked responses. Clicking a suggested row saves only that translation to the configured destination. Opening, typing in, or cancelling the custom row sends no save. The green checkmark or Enter in the custom editor saves its trimmed text to the same destination. The popup stays open and blocks further saves while the write is pending and after confirmation or uncertainty. A rejected save allows another explicit choice. Reopening allows a different translation if it is not already in the vocabulary. Verify that an explicit negative membership result also allows a new click for a previously confirmed translation, but never unlocks an uncertain write. An uncertain write must not retry automatically. Keep the manual gate read-only.

## Phase 4 — owner-confirmed live save

The account owner confirmed that a direct save from stock IINA appeared in their LinguaLeo vocabulary. The report did not include the expression, translation, destination ID, HTTP status, or exact app build. No additional live write was performed as part of release preparation.

## Phase 5 — release checks

Historical verification from before demo removal. Release candidate: `dist/iina-lingualeo-0.0.3.iinaplgz`. Build environment: Apple Silicon macOS 26.3.1 (25D2128), Bun 1.3.4, Node.js 26.9.0, stock IINA 1.5.2 (184).

| Check                                                       | Result                                                                                                                                                                                       |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frozen-lockfile install, typecheck, lint, formatting, tests | Passed (82 tests across 12 files); tests did not contact LinguaLeo.                                                                                                                          |
| Clean production build and IINA CLI pack                    | Passed from a clean source copy; generated files matched the working build.                                                                                                                  |
| Archive integrity and contents                              | Passed: entry and preferences pages, local overlay and login assets, and MIT notices are present. No fixtures, source maps, or local configuration in the archive.                           |
| Least permissions                                           | `video-overlay` and `network-request` only, with initial HTTPS requests restricted to the two LinguaLeo hosts. The [native redirect and cookie limits](native-http-security.md) still apply. |
| Secret check                                                | Targeted history scan found no common token/private-key formats or tracked environment files/captures. This is not an exhaustive secret audit.                                               |
| Fresh stock IINA install from the archive                   | Owner confirmed **Install from local package** and a working real-use scenario on the fresh install.                                                                                         |
| Packaged player smoke test                                  | Owner passed all seven checks: dual subtitles, text selection, popup resize/fullscreen, demo save, pause/dismissal, stale-lookup handling, and native fallback.                              |
| Packaged TorrServer playback                                | Not reported for this build. Earlier stock-IINA TorrServer playback passed in Phase 2.                                                                                                       |
