# IINA LinguaLeo

An unofficial IINA plugin for looking up English words and phrases in subtitles and saving a chosen translation to LinguaLeo. This is a source-only development preview under the [MIT License](LICENSE). No installable download is published. Demo mode is on by default and does not contact LinguaLeo. The latest UI changes and live saving still need manual verification in stock IINA. See the [implementation plan](IINA-LinguaLeo-implementation-plan.md) for project scope and status.

## Development

Local inventory: Apple Silicon macOS 26.3.1 (25D2128), IINA 1.5.2 (184) with mpv 0.41.0, Bun 1.3.4, Node.js 26.9.0, npm 11.19.1, Git 2.51.0. The IINA CLI at `/Applications/IINA.app/Contents/MacOS/iina-plugin` lists `new <name> [--url=template_url]`, `link <path>`, `unlink <path>` and `pack <dir>`; the development link was exercised in a temporary profile, not installed in the user's usual IINA profile.

```sh
bun install --frozen-lockfile
bun run typecheck
bun run lint
bun run format:check
bun run test
```

Automated tests do not contact LinguaLeo.

## IINA plugin

```sh
bun run build
/Applications/IINA.app/Contents/MacOS/iina-plugin link dist/iina-lingualeo
# Optional development archive (rebuilds and replaces the same-version archive):
bun run pack
```

If you already linked this checkout, rebuilding is enough; do not run `link` again. Restart IINA when convenient and choose **Plugin → Show LinguaLeo overlay**, or enable it in the plugin's Preferences. With live access off (the default), **Sign in to demo** uses fixtures; select `How are you` for canned translations and click a plus to try a simulated save. Click a word, drag across words, or click a word then Shift-click another to select a phrase. Use **Close** or press Escape while the overlay has keyboard focus to clear the highlight and release a pause owned by the plugin. Clicks on the video outside the popup go to IINA and may not dismiss the popup. The development archive is `dist/iina-lingualeo-0.0.3.iinaplgz`.

**Pause playback while hovering over the overlay** is off by default. Enable it in the plugin’s Preferences to pause over the subtitles, translation popup, or account button. Moving away resumes only a pause the plugin started, and only if **Pause playback on lookup** isn’t still holding it.

**Replace native primary text subtitles** is off by default. If you enable it, turn off the overlay from IINA's **Plugin** menu before unloading or updating the plugin. IINA does not guarantee a chance to restore native visibility on unload. To remove the development link, then run `/Applications/IINA.app/Contents/MacOS/iina-plugin unlink dist/iina-lingualeo` and restart when convenient.

### Use live lookup

1. Open **IINA Settings → Plugins → IINA LinguaLeo → Preferences**, enable **Enable live LinguaLeo access**, and return to the player. Use only your own account and a provider-permitted sign-in flow.
2. In the overlay, click **Sign in to LinguaLeo**. Enter credentials only in the separate local sign-in window. Confirm the overlay changes to **Sign out of plugin**.
3. Click an English word or select a phrase to look it up. Stop if LinguaLeo denies access; do not try to bypass it.
4. Use **Sign out of plugin** to clear the plugin's in-memory session. IINA follows redirects and may retain native cookies after sign-out. Leave **Live destination word-set ID** unset for read-only use. Once a confirmed destination ID is configured, the plus saves directly without a confirmation dialog. Live IINA writes are not yet verified; use demo mode for the pre-Phase 4 checklist.

See the [pre-Phase 4 player checklist](docs/integration-notes.md#manual-gate--verify-the-uiux-update-on-stock-iina) and [accepted native HTTP risks](docs/native-http-security.md).

## API proof of concept

- **Offline:** `bun run api:probe` in a local terminal, then choose `preview`. It prints a SetWords body without contacting LinguaLeo.
- **Live, only after provider permission and a supported sign-in path are confirmed:** `bun run api:probe --permitted-live`. For the observed flow, start with `anonymous` to compare an unauthenticated lookup, then `login` and `lookup` (for example, `how are you`). The password prompt does not echo. Credentials are not loaded from dotenv; sign-out clears the in-memory session.
- **One write:** use `save` after a signed-in lookup. Check the destination, choose a disposable expression and specific translation, and review the preview before typing `ADD ONCE`. Anything else cancels. The process ends after that attempt; an uncertain outcome means check the official dictionary before considering a retry. Do not assume ID `3` is your set.

The [API contracts and gate status](docs/api-contracts.md) document what is and is not verified. Never put credentials into chat, environment files, fixtures, logs, or command-line arguments.
