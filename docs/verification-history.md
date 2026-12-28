# IINA verification history

These reports apply to the builds and test setups described below, not to the current build. See the [pending stock-IINA upgrade and read-only checklist](integration-notes.md#manual-gate--stock-iina-upgrade-and-read-only-verification) for current verification.

## Phase 1 — owner-reported Bun probe

The owner reported successful authentication, lookup, and one approved save using the local Bun probe, then found the entry in the official vocabulary. The [Phase 1 API report](api-contracts.md#verified-behavior--phase-1-complete) records the result summary and its limits: there was no sanitized request/response capture, and the password-prompt test was mocked. This was not a native IINA test.

## Phase 2 — complete

In the [earlier offline demo report](https://github.com/dizel852/iina-lingualeo-plugin/blob/5c1c64040447e36f78620d30f0d499bbbe5d173b/docs/integration-notes.md), the manifest granted only `video-overlay`. The installed CLI and standalone libmpv were exercised, and packaged JavaScriptCore and WKWebView ran with a mocked IINA host. The actual IINA player and TorrServer checks were pending, and live native HTTP was blocked at that point.

In the [later Phase 2 report](https://github.com/dizel852/iina-lingualeo-plugin/blob/0e78a6bd413c0f96707bd98b23bc314aaa02d6b2/docs/integration-notes.md#phase-2--complete), the account owner confirmed on stock IINA that native LinguaLeo sign-in worked, real translations appeared, primary subtitle extraction and overlay rendering worked, and authorized TorrServer playback worked. No Phase 2 vocabulary write was made. The report did not include HTTP statuses, raw replies, sanitized captures, or per-format playback results.

| Check | Actual result |
| --- | --- |
| Package and player bridge | Packed with the installed IINA CLI. The owner confirmed actual primary text in the overlay. Packaged JavaScriptCore and WKWebView also passed with a mocked IINA host. |
| Local subtitle formats | IINA 1.5.2's bundled mpv 0.41.0 returned both tracks' text from embedded dual SRT and plain primary text from external SRT and ASS. The owner did not separately report each format in the GUI. |
| Lampa → TorrServer → IINA | The owner reported a successful primary subtitle smoke test during TorrServer playback. No stream URL was collected. |
| Native account access | Authentication and one real read-only lookup confirmed by the owner. See the [accepted redirect and cookie limits](native-http-security.md). |

## Phase 3 — baseline verified by the owner

The owner reported that Phase 3 passed manual verification and all tested functionality worked. No individual run results or live save were reported. The [later demo-era UI checklist](https://github.com/dizel852/iina-lingualeo-plugin/blob/67bdc22d34ea7e88063a7a464b620cd4b517b784/docs/integration-notes.md#manual-gate--verify-the-uiux-update-on-stock-iina) retained its original pending entries; the owner subsequently reported a packaged smoke test in Phase 5, not item-by-item results for that checklist.

The historical notes describe these behaviors and limits, not individual native test results:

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

## Phase 4 — owner-confirmed live save

The [Phase 4 report](https://github.com/dizel852/iina-lingualeo-plugin/blob/67bdc22d34ea7e88063a7a464b620cd4b517b784/docs/integration-notes.md#phase-4--owner-confirmed-live-save) records the account owner's confirmation that a direct save from stock IINA appeared in their LinguaLeo vocabulary. The report did not include the expression, translation, destination ID, HTTP status, sanitized request/response capture, or exact app build. No additional live write was performed as part of release preparation.

## Phase 5 — release checks

The [Phase 5 release report](https://github.com/dizel852/iina-lingualeo-plugin/blob/67bdc22d34ea7e88063a7a464b620cd4b517b784/docs/integration-notes.md#phase-5--release-checks) predates demo removal. Release candidate: `dist/iina-lingualeo-0.0.3.iinaplgz`. Build environment: Apple Silicon macOS 26.3.1 (25D2128), Bun 1.3.4, Node.js 26.9.0, stock IINA 1.5.2 (184).

| Check | Result |
| --- | --- |
| Frozen-lockfile install, typecheck, lint, formatting, tests | Passed (82 tests across 12 files); tests did not contact LinguaLeo. |
| Clean production build and IINA CLI pack | Passed from a clean source copy; generated files matched the working build. |
| Archive integrity and contents | Passed: entry and preferences pages, local overlay and login assets, and MIT notices are present. No fixtures, source maps, or local configuration in the archive. |
| Permissions at the time | `video-overlay` and `network-request` only, with initial HTTPS requests restricted to the two LinguaLeo hosts. The [native redirect and cookie limits](native-http-security.md) still apply. |
| Secret check | Targeted history scan found no common token/private-key formats or tracked environment files/captures. This is not an exhaustive secret audit. |
| Fresh stock IINA install from the archive | Owner confirmed **Install from local package** and a working real-use scenario on the fresh install. |
| Packaged player smoke test | Owner passed all seven checks: dual subtitles, text selection, popup resize/fullscreen, demo save, pause/dismissal, stale-lookup handling, and native fallback. |
| Packaged TorrServer playback | Not reported for this build. Earlier stock-IINA TorrServer playback passed in Phase 2. |
