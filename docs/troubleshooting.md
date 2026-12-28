# Troubleshooting

[Back to the README](../README.md)

## Two copies of the primary subtitles

- **Check:** If one copy is clickable and the other is IINA's native primary text, the overlay and native primary are both visible. This is normal with **Replace native primary text subtitles** off (the default). A separate native secondary line is not a duplicate the plugin can remove.
- **Action:** In **IINA Settings → Plugins → IINA LinguaLeo → Preferences**, turn on **Replace native primary text subtitles**, then return to the player. To watch with native subtitles only, turn off **Plugin → Show LinguaLeo overlay** instead.
- **Expected:** With replacement on, the native primary hides only after the overlay successfully renders the current cue. IINA keeps control of the secondary track; the plugin does not change it.

## The primary subtitles are hidden

- **Check:** If a clickable line is visible with replacement on, the native primary is hidden on purpose. If the line disappeared after toggling primary subtitle visibility, the track can still be selected even though it is hidden.
- **Action:** If you hid it with IINA's default **V** binding, press **V** again. If you changed that binding, use **Show Subtitles** in IINA's **Subtitles** menu, not **Show Secondary Subtitles**. To check native visibility without replacement, turn off the overlay first, then use **Show Subtitles** if the primary is still hidden.
- **Expected:** At the next active cue, the primary text returns natively or in the overlay, depending on your settings. The secondary track stays as it was.

## No primary line appears, or the line isn't clickable

- **Check:** Turn off the overlay temporarily and look at a point where dialogue should have subtitles. In IINA's **Subtitles** menu, check the **Subtitle** (primary) selection and that primary subtitles are shown. A visible secondary line does not mean a primary track is selected. A selected track can also have no cue at the current time.
- **Action:** If the primary track is missing, select an English text track or use **Load External Subtitle…** with a matching text file such as SRT. If the track is selected but there is no cue yet, play to a known subtitled line. Leave the **Secondary Subtitle** selection and visibility alone. Then turn on **Plugin → Show LinguaLeo overlay**.
- **Expected:** An active English primary text cue becomes clickable. If no primary text appears with the overlay off, the plugin has no subtitle to use; check the primary track or file in IINA.

## Bitmap subtitles are visible but not clickable

- **Check:** Image-based tracks such as PGS or VobSub can show a native line without supplying selectable text to the plugin.
- **Action:** Keep that track to watch natively, or choose or load an English text track as the primary for lookup. Leave the secondary track alone.
- **Expected:** Bitmap subtitles stay native even with replacement on. Only a primary text cue can become interactive.

## Playback pauses unexpectedly or stays paused after closing a lookup

- **Check:** **Pause playback on lookup** is on by default; **Pause playback while hovering over the overlay** is off by default. If both are on, either the open lookup or the pointer over the subtitle can hold the same pause. Also check whether you had already paused the video yourself.
- **Action:** Close the popup and move the pointer away from the interactive subtitle. If you paused the video yourself, use IINA's Play control when ready. Change the two preferences if you don't want the corresponding pauses.
- **Expected:** If the plugin paused playback and still owns that pause, it resumes only after both reasons are gone. A pause already in effect before hover or lookup is not the plugin's to release.

## Signing in didn't bring back the selection

- **Check:** Closing the popup, seeking, a change of cue, or selecting something else during sign-in can invalidate the original lookup even if sign-in succeeds.
- **Action:** After sign-in, select the word or phrase again in the current primary subtitle. If you don't want to continue signing in, cancel in the form or choose **Plugin → Cancel LinguaLeo sign-in** while sign-in is pending.
- **Expected:** A new selection starts a fresh lookup if you're signed in; a dismissed selection does not reopen. Cancel leaves that player signed out and discards a late result, but cannot recall a request already sent by IINA.

## Another player is still signed in

- **Check:** **Plugin → Sign out of LinguaLeo plugin** acts on the active player, not every open window or the LinguaLeo website.
- **Action:** In each player you want to sign out of, activate the window and choose **Sign out of LinguaLeo plugin**. Use **Cancel LinguaLeo sign-in** instead if sign-in is still pending there.
- **Expected:** Each affected popup closes and the next selection offers **Sign in to translate**. Other players are unchanged. IINA may retain native cookies; plugin sign-out does not revoke the server session or cancel a request that has already been sent.

## Pronunciation Audio is missing or won't play

- **Check:** Look for the speaker by the word or its transcription. Written transcription isn't a recording. No speaker means LinguaLeo did not provide a supported recording for this lookup. If the speaker is present but playback fails, the popup can show **Couldn’t play pronunciation.**
- **Action:** Continue with the text translation or try the speaker again if it is present. To stop a clip, click the speaker again or close the popup.
- **Expected:** Translations remain available without Pronunciation Audio. The recording plays only when requested; failed playback doesn't retry automatically.

## Saving is unavailable or a translation already has a checkmark

- **Check:** A **Destination word-set ID** of `0` (the default) is lookup-only. A green circled checkmark can mean **Vocabulary Membership**, not a **Confirmed Save**. Membership means the translation is already in your vocabulary, possibly in a different set.
- **Action:** Keep `0` for lookup only. To opt in to saving, enter a verified ID for your own set in plugin Preferences, return to the player, and select the expression again. There is no set picker; don't guess the ID. If a translation is already in your vocabulary, check its set in LinguaLeo rather than trying to save that row again.
- **Expected:** Lookups work without sending saves at `0`. A fresh lookup with a valid destination can offer saving for eligible translations; a row already in your vocabulary stays blocked.

## A save is pending, confirmed, rejected, or uncertain

| What you see | What to do | What to expect |
| --- | --- | --- |
| **Saving translation…** | Wait for the result without selecting a second translation. | The plugin blocks additional saves while the write is pending. Closing the popup doesn't cancel a write IINA already sent. |
| **Saved to LinguaLeo** | Stop; no second click is needed. | The plugin confirmed that save to your configured set and locks further choices in that popup. This is a past outcome, not a check of current Vocabulary Membership. |
| A rejection such as **LinguaLeo rejected the save** | Check the error and correct the cause, such as a wrong destination ID. If you change the ID, start a fresh lookup. If LinguaLeo denies access, stop until you can use a permitted flow. | A rejection isn't a Confirmed Save. After resolving the issue, you can make another explicit choice. |
| **Save could not be confirmed** | Open your [official LinguaLeo vocabulary](https://lingualeo.com/) and look for the exact expression and translation in the intended set. Don't retry automatically or try to bypass the block by reopening the popup, changing settings, or signing out. | The write may have gone through. If you find the entry, there's nothing to resend. If you can't verify it, treat the outcome as uncertain, not rejected. The popup blocks further choices after uncertainty and the plugin does not retry it. |

## Updating, disabling, unlinking, or removing with replacement on

- **Check:** If **Replace native primary text subtitles** is on and the overlay has taken over, the plugin may have hidden the native primary. IINA may unload the plugin without giving it a chance to restore visibility.
- **Action:** **Before unloading**, turn off **Plugin → Show LinguaLeo overlay** in the affected player windows. Wait for a subtitled line and verify that the native primary is visible if you want it shown. Then disable or uninstall the plugin in **IINA Settings → Plugins**, install the rebuilt local package to update, or rebuild and restart IINA for a development-linked copy. To remove a development link, run `/Applications/IINA.app/Contents/MacOS/iina-plugin unlink dist/iina-lingualeo` from the repository root and restart IINA.
- **Expected:** Turning off the overlay while the plugin still runs restores native visibility it changed; it does not reveal a track you had already hidden or change the secondary track. **If it was already force-unloaded**, use IINA's **Subtitles → Show Subtitles** for the primary and confirm an active cue on the selected primary track. You don't need to reinstall the plugin to restore native visibility.
