import { inspect } from "node:util";
import type { VocabularyEntry } from "../src/domain/vocabulary";
import type { createLinguaLeoClient } from "../src/lingualeo/client";
import { type LookupResult, savePayload } from "../src/lingualeo/contracts";
import { ApiError } from "../src/lingualeo/transport";

export interface ProbeIO {
  ask(label: string, secret?: boolean): Promise<string>;
  print(line: string): void;
}

type Client = ReturnType<typeof createLinguaLeoClient>;
const pair = { source: "en", target: "ru" };

function display(value: string): string {
  return inspect(value, { maxStringLength: Infinity });
}

async function collectEntry(
  io: ProbeIO,
  expression: string,
  translation: string,
  imageUrl?: string,
): Promise<VocabularyEntry> {
  const set = (await io.ask("Destination word-set ID (required): ")).trim();
  const wordSetId = /^[0-9]+$/.test(set) ? Number(set) : Number.NaN;
  const context = await io.ask("Context (optional, one line for this probe): ");
  return { expression, translation, wordSetId, context, imageUrl };
}

function printLookup(io: ProbeIO, result: LookupResult) {
  if (result.transcription)
    io.print(`Transcription: ${display(result.transcription)}`);
  if (!result.candidates.length) io.print("No selectable translations.");
  for (const row of result.candidates) {
    io.print(
      `${Number(row.id) + 1}. ${display(row.text)}${row.context ? ` — ${display(row.context)}` : ""}`,
    );
  }
}

function printPreview(io: ProbeIO, entry: VocabularyEntry) {
  // Escape C1 terminal controls too; JSON already escapes C0 characters.
  const json = JSON.stringify(savePayload(entry), null, 2);
  const preview = Array.from(json, (char) => {
    const code = char.charCodeAt(0);
    return code >= 127 && code <= 159
      ? `\\u${code.toString(16).padStart(4, "0")}`
      : char;
  }).join("");
  io.print(`SetWords JSON preview (no session headers):\n${preview}`);
}

export async function runProbe(
  client: Client,
  io: ProbeIO,
  live: boolean,
): Promise<void> {
  let latest: { expression: string; result: LookupResult } | undefined;
  io.print(
    live
      ? "Live probe: use only your own account and provider-permitted access."
      : "Offline preview: network disabled.",
  );
  for (;;) {
    const command = (
      await io.ask(
        live
          ? "login | lookup | anonymous | preview | save | sign-out | quit > "
          : "preview | quit > ",
      )
    ).trim();
    if (command === "quit") return;
    if (!live && command !== "preview") {
      io.print("Live commands require --permitted-live.");
      continue;
    }
    try {
      if (command === "login") {
        latest = undefined;
        const email = (await io.ask("Email: ")).trim();
        if (!email) continue;
        await client.authenticate(email, await io.ask("Password: ", true));
        io.print(
          "Signed in locally. The lookup session still needs verification.",
        );
      } else if (command === "sign-out") {
        client.signOut();
        latest = undefined;
        io.print("Local session cleared.");
      } else if (command === "lookup" || command === "anonymous") {
        latest = undefined;
        const expression = (await io.ask("Expression (en → ru): ")).trim();
        const result = await client.lookup(
          expression,
          pair,
          command === "lookup" ? "session" : "anonymous",
        );
        printLookup(io, result);
        if (command === "lookup") latest = { expression, result };
      } else if (command === "preview") {
        const expression = (await io.ask("Expression: ")).trim();
        const translation = (await io.ask("Translation: ")).trim();
        printPreview(io, await collectEntry(io, expression, translation));
      } else if (command === "save") {
        if (
          !latest?.result.candidates.length ||
          client.session().state !== "signed-in"
        ) {
          io.print(
            "A signed-in lookup with selectable translations is required.",
          );
          continue;
        }
        const number = (
          await io.ask("Choose a displayed translation number: ")
        ).trim();
        const candidate = latest.result.candidates.find(
          ({ id }) => String(Number(id) + 1) === number,
        );
        if (!candidate) {
          io.print("Choose a translation from the current lookup.");
          continue;
        }
        const entry = await collectEntry(
          io,
          latest.expression,
          candidate.text,
          candidate.imageUrl,
        );
        printPreview(io, entry);
        if (
          (await io.ask(
            "Type ADD ONCE to approve this exact write; anything else cancels: ",
          )) !== "ADD ONCE"
        ) {
          io.print("No write sent.");
          continue;
        }
        const result = await client.add(entry);
        if (result.state === "confirmed")
          io.print(
            "Server confirmed the operation. Verify the expression, translation and set in your official dictionary.",
          );
        if (result.state === "rejected")
          io.print(`Save rejected: ${result.reason}. No automatic retry.`);
        if (result.state === "unknown")
          io.print(
            `Save outcome unknown: ${result.reason}. Verify your official dictionary before considering a retry.`,
          );
        return;
      } else {
        io.print("Unknown command.");
      }
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      io.print(
        `Probe error: ${error.code}${error.status ? ` (HTTP ${error.status})` : ""}.`,
      );
      if (error.code === "rate-limited")
        io.print(
          "Stop and respect the provider’s rate limit before trying again.",
        );
      if (error.code === "access-blocked" || error.code === "rate-limited")
        return;
    }
  }
}
