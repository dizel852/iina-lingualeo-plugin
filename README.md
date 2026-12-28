# IINA LinguaLeo

IINA LinguaLeo is an unofficial macOS plugin for looking up Russian translations of English words and phrases in subtitles. This [MIT-licensed](LICENSE) preview is available from source only.

You’ll need a video with an English primary text subtitle track. Bitmap subtitles aren’t interactive, and IINA still controls the secondary track.

## Install from source

Install Bun and place IINA at `/Applications/IINA.app`. Earlier builds were tested on Apple Silicon with IINA 1.5.2 (184); this isn’t a compatibility guarantee.

Clone this repository, install dependencies, and build the plugin archive:

```sh
git clone https://github.com/dizel852/iina-lingualeo-plugin.git
cd iina-lingualeo-plugin
bun install --frozen-lockfile
bun run pack
```

**Before disabling, uninstalling, or updating:** If you turned on **Replace IINA’s primary subtitles**, turn off **Plugin → Enable subtitle lookup** first. Otherwise, IINA may leave the primary subtitles hidden. Replacement is off by default. See [how to restore native subtitles after unload](docs/troubleshooting.md#updating-disabling-unlinking-or-removing-with-replacement-on).

1. If you have a development-linked copy, [unlink it](#remove-the-development-link) before installing the archive.
2. In **IINA Settings → Plugins → Install Local Package…**, select the generated `.iinaplgz` file in `dist/`.
3. Review the video overlay, network, and on-screen message permissions, then click **Install**. Confirm the replacement if IINA asks to reinstall an existing copy. Verify that the switch beside **IINA LinguaLeo** in the Plugins list is on.

## Look up your first translation

The default preferences are lookup-only. You don’t need a word set ID or the API probe.

1. Play a video with an English primary text subtitle track and choose **Plugin → Enable subtitle lookup** in the player.
2. Click a word in the interactive subtitles or drag across words to select a phrase. If you’re signed out, the popup says “Sign in before looking up a subtitle.”
3. Choose **Sign in to translate** and read the warning: IINA follows redirects and may retain native cookies after plugin sign-out. Choose **Keep me signed in** to save the unexpired session in your Mac’s Keychain across IINA restarts. It’s off by default and never saves your password. Select **Sign in** to send your credentials through IINA over HTTPS. Use your own account and only a sign-in flow LinguaLeo permits.
4. After sign-in, Russian translation suggestions appear in the popup if the original selection is still current. If the cue changed or you closed the popup, select a word or phrase again. You can read the suggestions and close the popup without saving anything.

When you’re done, choose **Plugin → Sign out of LinguaLeo plugin** to close the popup and clear the session. If the session was remembered, this also prevents it from being used by other windows or after relaunch. IINA may still retain native cookies.

## Optional: save a translation

Saving requires a verified **LinguaLeo word set ID** for one of your own word sets. Set it in **IINA Settings → Plugins → ⓘ beside IINA LinguaLeo → Settings → Advanced**. There’s no set picker; if you don’t have a verified ID, leave it at `0` for lookup only.

After setting the destination, start a fresh lookup. To save, click the suggested translation you want, or choose **Add own translation**, enter your translation, then click the green checkmark or press Enter to confirm. See the user guide for [save outcomes and what to do next](docs/user-guide.md#save-a-translation-optional).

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

After changes, rebuild and restart IINA. You don’t need to link again.

### Remove the development link

Turn off the overlay in IINA, then run this command from the repository root and restart IINA:

```sh
/Applications/IINA.app/Contents/MacOS/iina-plugin unlink dist/iina-lingualeo
```

## Resources

- [User guide](docs/user-guide.md)
- [Troubleshooting](docs/troubleshooting.md)
- [Current verification checklist](docs/integration-notes.md)
- [Plugin architecture](docs/architecture.md)
- [Sign-in and network limitations](docs/native-http-security.md#evidence-and-residual-risks)
- [Project conventions](AGENTS.md)

### API probe

The [LinguaLeo API probe](docs/api-probe.md) is an optional terminal tool for checking service behavior outside IINA. The plugin doesn’t need it.
