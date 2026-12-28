# Current IINA verification

**Status: Pending for the current build without demo mode.** Earlier installs, lookups, and saves are recorded in the [verification history](verification-history.md); they do not close this gate.

## Manual gate — stock IINA upgrade and read-only verification

1. If native primary replacement was enabled, turn off subtitle lookup from the player’s **Plugin** menu before upgrading.
2. Review the permissions in the [current manifest](../Info.json): video overlay (`video-overlay`), network requests (`network-request`) for `lingualeo.com` and `api.lingualeo.com`, and on-screen messages (`show-osd`) for notices such as sign-out. The host list applies to initial native requests; see the [redirect and cookie limits](native-http-security.md). Then [install the rebuilt local package](../README.md#install-from-source) in stock IINA, or rebuild the linked plugin and restart IINA.
3. In [plugin settings](user-guide.md#preferences), open **Advanced** and check that any configured **LinguaLeo word set ID** (`wordSetId`) survives the upgrade. Then set it to `0` temporarily for lookup-only checks. The account owner should enter credentials locally and use only permitted access. Do not perform a real save without separate approval for the expression, translation, and destination.

| Check | Expected |
| --- | --- |
| In plugin settings, tab through the controls with lookup off, then enable lookup and expand **Advanced**. Enter an invalid ID such as `1e3`, leave the field, click **Done**, and reopen settings. | With lookup off, dependent inputs are skipped. **Advanced** is collapsed on open. Invalid input shows an inline error and keeps the previous ID. Toggling lookup off and back on keeps dependent values. |
| Start after upgrade; enable subtitle lookup and select a word before signing in | Starts signed out with no account button over the video. Selection offers **Sign in to translate** in the lookup popup without fetching translations. |
| Open sign-in, review the warning, then cancel without submitting | The separate form warns before submission that IINA follows redirects and may retain cookies after plugin sign-out. Cancel leaves the plugin signed out. |
| Submit the sign-in form with the original selection still open | Submission is the opt-in to live access. A real read-only lookup shows translations for the original selection; no save is available with destination ID `0`. |
| Sign out, select an expression, and open a new sign-in form. Then seek or close the lookup popup before you submit the form. | Sign-in can succeed, but no stale lookup starts. Select the expression again to start a fresh read-only lookup. |
| Look up a word and a phrase, then activate the speaker if present | A supported recording plays only after activation, highlights the speaker during playback, and stops when it ends, is stopped, or the lookup closes or changes. No speaker appears without a supported recording. |
| Use an authorized clip with native secondary subtitles and a multiline primary cue; enable **Replace IINA’s primary subtitles** | One continuous subtitle background with natural spacing and wrapping. The native secondary track stays visible and player controls remain usable. Repeat on authorized TorrServer playback if available. |
| Click, drag in either direction, Shift-click, and select a whole cue | Highlight covers the exact expression, including internal spaces and whole-cue punctuation; one lookup per selection. |
| Check popup at center and edges, resize, and toggle fullscreen | Popup stays in the viewport and avoids both subtitle tracks where possible. Long text wraps and long lists scroll when available. Close is keyboard-accessible. |
| Close or press Escape with overlay focus; advance the cue with pause off | Dismissal clears highlights and resumes only a plugin-owned pause. A new cue does not change the open lookup’s expression. |
| While signed in, choose **Plugin → Sign out of LinguaLeo plugin**, then select another expression | The popup closes and IINA shows **Signed out of LinguaLeo plugin**. The next selection offers sign-in again. Plugin sign-out is not evidence that native cookies were removed. |
| Open two players and sign in to each with **Keep me signed in** unchecked. Sign out of one using the Plugin menu. | The player you signed out of offers sign-in on the next selection. The other player can still look up a translation without signing in again. |
| Sign in with **Keep me signed in**, close and reopen the player, then quit and relaunch IINA. | Read-only lookup works after each reopen without another sign-in. No password is saved and startup sends no LinguaLeo requests. |
| With two players using the remembered session, sign out in one, then select a word in the other and again after relaunching IINA. | Both selections offer sign-in. If a Keychain write failed at sign-in, the plugin should have reported that sign-in applies only to the current window instead. |
| In the still-signed-in player, reselect rapidly, seek, switch track or file, end playback, and try hidden or bitmap subtitles. Return to a visible text cue and disable the overlay last. | No stale popup or unexpected resume; native visibility is preserved or restored where appropriate. Turn off **Plugin → Enable subtitle lookup** before unloading with replacement enabled. |

After the checks, leave the destination at `0` for lookup only, or restore the prior ID if you intend to re-enable saving.

## Offline checks with mocks

The [IINA entry tests](../tests/unit/iina-entry.test.ts) verify no LinguaLeo requests at startup, on signed-out selection, or when opening and cancelling sign-in without submission. These tests do not establish native account or player behavior.

Save verification is separate from the manual gate. Use [mocked save responses](../tests/unit/overlay-controller.test.ts) and [overlay tests](../tests/unit/overlay-view.test.tsx):

- Clicking a suggested row saves only that translation to the configured destination. Opening, typing in, or cancelling the custom row sends no save; the green checkmark or Enter in the editor saves its trimmed text to the same destination.
- The popup stays open and blocks further saves while a write is pending and after a confirmed or uncertain outcome. A rejected save allows another explicit choice. An uncertain write must not retry automatically.
- A fresh lookup allows a different translation if it is not already in the vocabulary. For the same expression, translation, and destination, an explicit negative Vocabulary Membership result clears a local Confirmed Save only if no matching row reports positive membership and no save for that entry was pending when the lookup started. A lookup never unlocks an uncertain write.
