# IINA LinguaLeo

Unofficial personal-use project for looking up English subtitle selections in IINA and saving an explicitly chosen translation to LinguaLeo. The [implementation plan](IINA-LinguaLeo-implementation-plan.md) is the product specification. No plugin package or UI exists yet.

## Development

Local inventory: Apple Silicon macOS 26.3.1 (25D2128), IINA 1.5.2 (184), Bun 1.3.4, Node.js 26.9.0, npm 11.19.1, Git 2.51.0. The IINA CLI at `/Applications/IINA.app/Contents/MacOS/iina-plugin` lists `new <name> [--url=template_url]`, `link <path>`, `unlink <path>` and `pack <dir>`; it was not used to modify IINA.

```sh
bun install --frozen-lockfile
bun run typecheck
bun run lint
bun run format:check
bun run test
```

Automated tests do not contact LinguaLeo. Build and pack commands belong to the plugin phases.

## API proof of concept

- **Offline:** `bun run api:probe` in a local terminal, then choose `preview`. It prints a SetWords body without contacting LinguaLeo.
- **Live, only after provider permission and a supported sign-in path are confirmed:** `bun run api:probe --permitted-live`. For the observed flow, start with `anonymous` to compare an unauthenticated lookup, then `login` and `lookup` (for example, `how are you`). The password prompt does not echo. Credentials are not loaded from dotenv; sign-out clears the in-memory session.
- **One write:** use `save` after a signed-in lookup. Check the destination, choose a disposable expression and specific translation, and review the preview before typing `ADD ONCE`. Anything else cancels. The process ends after that attempt; an uncertain outcome means check the official dictionary before considering a retry. Do not assume ID `3` is your set.

The [API contracts and gate status](docs/api-contracts.md) document what is and is not verified. Never put credentials into chat, environment files, fixtures, logs, or command-line arguments.
