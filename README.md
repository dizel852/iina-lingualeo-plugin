# IINA LinguaLeo

IINA LinguaLeo is an unofficial macOS plugin that translates English words and phrases from subtitles into Russian. You can save selected translations to your LinguaLeo vocabulary. This [MIT-licensed](LICENSE) preview is available from source only.

## Install from source

Tested on Apple Silicon with IINA 1.5.2 (184). You’ll need Bun and IINA installed at `/Applications/IINA.app`.

From the repository root, install dependencies and build the plugin archive:

```sh
bun install --frozen-lockfile
bun run pack
```

1. If you have a development-linked copy, [unlink it](#remove-the-development-link) before installing the archive.
2. In **IINA Settings → Plugins → Install from local package**, select the generated `.iinaplgz` file in `dist/`.
3. Review the video overlay, network, and on-screen message permissions, then enable the plugin.

## Look up and save translations

1. Play a video with an English primary text subtitle track. In the player, choose **Plugin → Show LinguaLeo overlay**.
2. Click a word or drag across words to look up a phrase. If you’re signed out, choose **Sign in to translate** in the popup. Review the warning in the separate sign-in window: IINA follows redirects and may retain cookies after plugin sign-out. The plugin starts signed out and makes no LinguaLeo requests until you submit the form. Use your own account and only a sign-in flow LinguaLeo permits.
3. After sign-in, the translation appears if the original selection is still current. If playback has moved on or you’ve closed the popup, select a word or phrase again. Click a suggested translation to add it to your LinguaLeo vocabulary. If the translation you want is missing, choose **Add own translation** at the bottom, enter it, then click the green checkmark or press Enter. The popup stays open and marks the translation when LinguaLeo confirms the save. When you look up the expression again, the suggestions come from LinguaLeo; the plugin doesn’t keep a separate list of your custom translations.

Bitmap subtitles aren’t interactive. IINA still controls the secondary subtitle track.

## Recommended settings

- **Start with lookup only.** In **IINA Settings → Plugins → IINA LinguaLeo → Preferences**, leave the destination word-set ID unset or set it to `0`. To enable saving, enter a verified ID for one of your LinguaLeo word sets. The plugin doesn’t provide a set picker. If a save is rejected, you can try again or choose another translation. After a confirmed or unconfirmed save, the popup won’t accept another choice. If the outcome is unclear, check your vocabulary in LinguaLeo; the plugin won’t retry automatically.
- **Leave native subtitle replacement off** unless you need it. If you enable it, turn off **Plugin → Show LinguaLeo overlay** before disabling, uninstalling, or updating the plugin. Otherwise, IINA may leave the primary subtitles hidden.
- When you’re done, choose **Plugin → Sign out of LinguaLeo plugin**. This closes the translation popup and clears the plugin session in the active player window. IINA may retain native cookies. See the [sign-in and network limitations](docs/native-http-security.md#evidence-and-residual-risks).

## Develop locally

Fork and clone the repository, then run `bun install --frozen-lockfile`. To run the offline checks and link a local build into IINA:

```sh
bun run typecheck
bun run lint
bun run format:check
bun run test
bun run build
/Applications/IINA.app/Contents/MacOS/iina-plugin link dist/iina-lingualeo
```

After changes, rebuild and restart IINA. You don’t need to link again. See [AGENTS.md](AGENTS.md) for project conventions and the [integration notes](docs/integration-notes.md) for what’s been verified in stock IINA.

### Remove the development link

Turn off the overlay in IINA, then run this command from the repository root and restart IINA:

```sh
/Applications/IINA.app/Contents/MacOS/iina-plugin unlink dist/iina-lingualeo
```

### API probe

The [LinguaLeo API probe](docs/api-probe.md) is an optional terminal tool for checking service behavior outside IINA. The plugin doesn’t need it.
