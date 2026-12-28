# IINA LinguaLeo user guide

[Back to the README](../README.md) for installation and your first lookup. Leave the destination at `0` to look up translations without writing to your vocabulary. [Saving](#save-a-translation-optional) is a separate opt-in.

## Preferences

Open **IINA Settings → Plugins → ⓘ beside IINA LinguaLeo → Settings**. When subtitle lookup is off, the other settings keep their values but can’t be changed. Return to the player after changing settings.

| Preference | Default | Effect and when it applies |
| --- | --- | --- |
| **Enable subtitle lookup** | Off | Makes the primary text subtitles interactive. **Plugin → Enable subtitle lookup** in the player takes effect immediately. |
| **Replace IINA’s primary subtitles** | Off | Off leaves IINA’s primary subtitles alone. The plugin waits for the matching interactive subtitle to appear before hiding IINA’s version. Turning replacement off restores visibility only if the plugin hid it. |
| **Pause while hovering over subtitles or the translation popup** | Off | Pauses playback while the pointer is over interactive subtitles or the translation popup. Turning it off releases the hover pause. |
| **Pause playback on lookup** | On | Pauses playing video when you select an expression, including when the popup asks you to sign in. Read on each selection; changing it does not release an existing lookup pause. |
| **Advanced → LinguaLeo word set ID** | `0` | `0` is lookup only. A verified positive integer ID enables saving to that set. The result uses the destination configured when it appears; start a fresh lookup after changing the ID. |

## Select an expression and control playback

- **Click** a word in the overlay to look it up. To select a phrase, **drag** from one word to another in either direction and release. Or **Shift-click** another word to select the range from your previous starting word in the same subtitle.
- Close the popup with its **×**, click outside it on the video, or press **Esc** while the overlay has keyboard focus. Clicking a subtitle word makes a new selection instead. When a Custom Translation editor is open, **Esc** cancels the draft first (before submission).
- Closing the popup releases its lookup pause; moving off the overlay releases its hover pause. If both are holding playback, releasing just one does not resume it. The plugin resumes only a pause it started, not a video that was already paused. If you press Play yourself, the old plugin pause no longer controls playback.

Only the **primary text** track is interactive. The plugin does not select tracks or change the native secondary subtitles. With replacement on and the overlay standing in for the primary, the default **V** shortcut hides it without flashing the native subtitle. Press **V** again to show subtitles and let the overlay take over again. If you rebound **V** to another action, the plugin leaves that binding alone. Turn off **Plugin → Enable subtitle lookup** before disabling, unloading, or updating the plugin with replacement enabled; otherwise IINA may leave the primary hidden.

## Read a lookup

- A **Usage Example**, when supplied, appears under its translation. Use it to judge whether that translation fits your subtitle.
- The four dots show **Relative Community Popularity**: each translation’s vote count compared with the highest count in this lookup, not a measure of accuracy or a score you can compare across lookups. Four empty dots mean zero votes; no dots means there’s no usable count for the row.
- **Pronunciation Audio** is separate from the written transcription. If there’s a speaker next to the transcription or the looked-up expression, click it to play the recording. Click it again to stop (even while loading), or close the popup or start a new lookup. No speaker means no playable clip was offered for that result.
- **Vocabulary Membership** and a **Confirmed Save** use the same green circled checkmark. Screen readers announce **In vocabulary** for a translation already in your LinguaLeo vocabulary, which may be in another set. You can’t save that row again from the popup. **Saved to LinguaLeo** confirms a write to the destination configured for that save, not that the entry is still in your vocabulary today.

## Save a translation (optional)

1. Leave **Advanced → LinguaLeo word set ID** at `0` unless you have a verified ID for one of your own sets. There’s no set picker and no verified procedure for finding an ID; don’t guess. After changing the ID, return to the player and select the word or phrase again. An old result isn’t retargeted: trying to save from it after an ID change dismisses it without writing.
2. To save a suggestion, **click its row**. There’s no extra confirmation. To supply a **Custom Translation**, click **Add own translation** below the suggestions and type it. Opening, typing, or choosing **Cancel** (×) before submission does not write. Click the green checkmark or press **Enter** in the editor to submit. If the text matches a suggestion, the editor flags the duplicate without saving; use the existing row if it’s available. Suggestions with the same text can have different examples; if one is already in your vocabulary, the popup keeps just the membership row.
3. The plugin sends the selected English expression and your chosen translation. Any optional save context comes from that suggestion’s **Usage Example**, not the surrounding subtitle. A custom translation or a suggestion with no example sends no example context. Custom translations aren’t kept in a separate local list for future lookups.

| Save outcome | What to do |
| --- | --- |
| **Pending** | Wait while **Saving translation…** is shown. Other choices are disabled; dismissing the popup won’t cancel the write. |
| **Confirmed** | **Saved to LinguaLeo** and the checkmark mark the completed choice. The popup stays open but won’t accept another save. |
| **Rejected** | Read the error and correct the cause, such as a wrong destination. If LinguaLeo denies access, stop until you can use a permitted flow. Once the cause is resolved, you can explicitly try again or choose another translation if saving is still available. Start a fresh lookup if you changed the destination. |
| **Uncertain** | **Save could not be confirmed** means it may already have happened. The popup blocks further saves. A fresh lookup in the same session won’t unlock that translation for the same expression and set. The plugin doesn’t retry automatically. In LinguaLeo, check your vocabulary for the exact expression and translation in the intended set; don’t try to bypass the block. |

## Cancel sign-in or sign out

Before submitting the sign-in form, choose **Cancel** or close the sign-in window to stop without sending credentials. While sign-in is pending, choose **Plugin → Cancel LinguaLeo sign-in** to discard the attempt, including any late reply. Closing the translation popup only dismisses the lookup; it doesn’t cancel sign-in.

Choose **Keep me signed in** in the sign-in form to remember your session on this Mac until it expires or you sign out. Without it, closing the player ends that window’s session.

When finished, choose **Plugin → Sign out of LinguaLeo plugin** in the active player. This closes its popup and clears its session. If it was remembered, windows using that saved session also lose access. Other window-only sessions are unchanged. An already dispatched request can still finish, and IINA may retain native cookies. Sign-out neither clears those cookies nor revokes the server session. See [sign-in and network limitations](native-http-security.md#evidence-and-residual-risks).
