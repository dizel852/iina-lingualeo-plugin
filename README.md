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

Automated tests do not contact LinguaLeo. Build and pack commands belong to the plugin phases. See [API contracts and gate status](docs/api-contracts.md). Never put credentials into chat, environment files, fixtures, or command-line arguments.
