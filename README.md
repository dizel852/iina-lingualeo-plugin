# IINA LinguaLeo

An unofficial IINA plugin for looking up English words and phrases in subtitles and saving a chosen translation to LinguaLeo. This is an [MIT-licensed](LICENSE) preview; no binary download is published. Live access is off by default, and demo mode does not contact LinguaLeo. The account owner confirmed a fresh install from the local release candidate archive and successful live lookup and vocabulary saving in stock IINA. See the [implementation plan](IINA-LinguaLeo-implementation-plan.md) for project scope and status.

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

In source code, leave a blank line between a group of local variable declarations and the `if` statement that immediately follows. Keep related declarations together. Biome preserves this spacing but does not enforce it.

## Install from a local archive

The supported test target is stock IINA **1.5.2 (184)** on Apple Silicon macOS. Building locally requires Bun and IINA installed at `/Applications/IINA.app`.

```sh
bun install --frozen-lockfile
bun run pack
```

If a dev-linked copy is loaded, first turn off **Plugin → Show LinguaLeo overlay** (especially if native primary replacement is enabled), then unlink it using the command below and restart IINA. In **IINA Settings → Plugins**, choose **Install from local package** and select `dist/iina-lingualeo-0.0.3.iinaplgz`. Review the video overlay and network permissions, enable the plugin, and choose **Plugin → Show LinguaLeo overlay** in the player.

For an offline smoke test, leave **Enable live LinguaLeo access** off, play an authorized clip with the primary text cue `How are you?`, choose **Sign in to demo**, select the phrase, and click the plus on one translation. This only simulates saving. If clicking a subtitle shows no translations, check that the overlay is enabled, a text subtitle track is active, and you’ve signed in to demo or live mode. The plugin does not make bitmap subtitles interactive; the native secondary track stays under IINA’s control.

To uninstall a packaged copy, turn off the overlay in the player first, then remove the plugin in **IINA Settings → Plugins**. The archive includes the project MIT license and the MIT notice for React, React DOM, and Scheduler.

## Development link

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
4. Use **Sign out of plugin** to clear the plugin's in-memory session. IINA follows redirects and may retain native cookies after sign-out. Leave **Live destination word-set ID** unset for read-only use. Once a confirmed destination ID is configured, the plus saves directly without a confirmation dialog. If the outcome is uncertain (for example, after a disconnect), check your official LinguaLeo vocabulary before retrying.

See the [player checklist](docs/integration-notes.md#manual-gate--verify-the-uiux-update-on-stock-iina), [release checks](docs/integration-notes.md#phase-5--release-checks), and [native HTTP risks](docs/native-http-security.md).

## API proof of concept

- **Offline:** `bun run api:probe` in a local terminal, then choose `preview`. It prints a SetWords body without contacting LinguaLeo.
- **Live, only after provider permission and a supported sign-in path are confirmed:** `bun run api:probe --permitted-live`. For the observed flow, start with `anonymous` to compare an unauthenticated lookup, then `login` and `lookup` (for example, `how are you`). The password prompt does not echo. Credentials are not loaded from dotenv; sign-out clears the in-memory session.
- **One write:** use `save` after a signed-in lookup. Check the destination, choose a disposable expression and specific translation, and review the preview before typing `ADD ONCE`. Anything else cancels. The process ends after that attempt; an uncertain outcome means check the official dictionary before considering a retry. Do not assume ID `3` is your set.

The [API contracts and gate status](docs/api-contracts.md) document what is and is not verified. Never put credentials into chat, environment files, fixtures, logs, or command-line arguments.
