# IINA LinguaLeo

Unofficial macOS IINA/mpv plugin for looking up words and phrases in English subtitles and saving a chosen translation to LinguaLeo. TypeScript, React for the overlay, Bun for tooling, Vite for bundling, Biome and Vitest.

## Runtime boundaries

- `src/main` runs in stock IINA's JavaScriptCore, not Node, Bun, or a browser. It owns playback, session state and native HTTP. The overlay and separate sign-in window are package-local WebViews; keep credentials between sign-in and main, and use the validated message contracts in `src/shared`.
- Keep `src/domain` independent of IINA and LinguaLeo wire formats. The shared LinguaLeo client uses injected transports: native IINA HTTP in the plugin, Bun in the CLI probe. Keep native requests restricted to the exact HTTPS routes and manifest hosts.

## Invariants

- Only primary text subtitles are interactive; leave track selection and secondary subtitles to IINA. Primary replacement is opt-in and waits for a matching render acknowledgement. Restore only visibility the plugin changed, and resume only pauses it owns.
- Validate UTF-16 selection offsets against the current cue. Freeze the original expression and context, and discard stale results rather than updating a newer lookup.
- Start signed out unless an unexpired session was explicitly remembered. Keep startup offline, and require explicit form submission for a fresh sign-in. Disclose native redirect and cookie limits before submission. Keep remembered credentials in Keychain only. Save only explicitly chosen translations from the current lookup to the user's configured set. An uncertain write is not a failure or a success; never retry it automatically.

## Coding conventions

- Extract non-trivial event handlers, async callbacks, and standalone logic into small named functions. Name them for what they do, not how, and compose them so call sites show the flow. Declare functions before first use when practical.
- Keep trivial callbacks like `(item) => item.id` inline. Skip wrappers that add no meaning.
- Leave a blank line between a group of local declarations and an immediately following `if`; Biome doesn't enforce this.

## Development

- Install with `bun install --frozen-lockfile`. Run `bun run typecheck`, `bun run lint`, `bun run format:check`, `bun run test`, and `bun run build`.
- Keep Vitest offline with synthetic fixtures and mocked IINA/HTTP, including save outcomes. For player behavior and read-only account verification, use the [stock-IINA upgrade checklist](docs/integration-notes.md#manual-gate--stock-iina-upgrade-and-read-only-verification). Test real writes only with separate approval.

See [README](README.md) for linking and packaging, [API contracts](docs/api-contracts.md) before changing provider behavior, and [native HTTP security](docs/native-http-security.md) for redirect, cookie and sign-out limits.

## Agent skills

### Issue tracker

Use GitHub Issues for specs and tickets. See [issue tracker](docs/agents/issue-tracker.md).

### Triage labels

Use the five default labels. See [triage labels](docs/agents/triage-labels.md).

### Domain docs

This repo uses a single domain context. See [domain docs](docs/agents/domain.md).
