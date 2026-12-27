# LinguaLeo API probe

The probe is a maintainer tool, not part of the plugin. It first verified that LinguaLeo sign-in, lookup, and saving worked before the IINA integration. Use it to check whether a problem reproduces outside IINA. Its network behavior differs from IINA’s; a successful probe doesn’t verify the [native HTTP behavior](native-http-security.md).

Install dependencies with `bun install --frozen-lockfile` and run the probe from the repository root in a local terminal.

## Preview a save without network access

Run `bun run api:probe` and enter `preview`. Provide sample values to print the `SetWords` request body without contacting LinguaLeo.

## Check live sign-in and lookup

Use only your own account and a provider-permitted sign-in flow. Run `bun run api:probe --permitted-live`. If you need a comparison, use `anonymous` for a lookup without a session. Then use `login` and `lookup` to test an authenticated request. Stop if LinguaLeo denies access or rate-limits the request.

The terminal doesn’t echo your password. The probe doesn’t load credentials from environment files. Never put credentials in chat, environment files, fixtures, logs, or command-line arguments. Use `sign-out` to clear the probe’s in-memory session.

## Verify one vocabulary save

After a signed-in lookup, enter `save`. Use a disposable expression, pick a specific translation, and enter a verified destination word-set ID. Don’t assume another account’s ID applies to yours.

Review the preview, then type `ADD ONCE` only if you intend to submit that exact write. Anything else cancels. The probe exits after one submitted attempt and doesn’t retry. If the outcome is unclear, check the official LinguaLeo vocabulary before considering a retry.

To debug an unexpected save response, run `bun run api:probe --permitted-live --show-save-response`. The probe prints the `SetWords` response body as escaped text before reporting the outcome, even if it isn’t valid JSON. It does not show headers or sign-in and lookup response bodies. Review and redact the body before sharing it; it may contain private account or vocabulary data. This option does not change save validation or approval.

See the [API contracts](api-contracts.md) for what the original checks verified and what remains unknown.
