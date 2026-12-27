import { inspect } from "node:util";

import type { VocabularyEntry } from "@/domain/vocabulary";
import type { createLinguaLeoClient } from "@/lingualeo/client";
import { type LookupResult, savePayload } from "@/lingualeo/contracts";
import { ApiError, endpoints, type Transport } from "@/lingualeo/transport";

export interface ProbeIO {
  ask(label: string, secret?: boolean): Promise<string>;
  print(line: string): void;
}

type Client = ReturnType<typeof createLinguaLeoClient>;
const pair = { source: "en", target: "ru" };

function display(value: string): string {
  return inspect(value, { maxStringLength: Infinity });
}

export function traceProbeTransport(
  send: Transport,
  print: ProbeIO["print"],
  showSaveResponse: boolean
): Transport {
  return async function sendWithTrace(request) {
    const operation = Object.entries(endpoints).find(
      ([, url]) => url === request.url
    )?.[0];
    const start = performance.now();
    const response = await send(request);
    const elapsedMs = Math.round(performance.now() - start);

    print(`${operation}: HTTP ${response.status} (${elapsedMs} ms)`);
    if (showSaveResponse && request.url === endpoints.save)
      print(`SetWords response body: ${display(response.text)}`);
    return response;
  };
}

async function collectEntry(
  io: ProbeIO,
  expression: string,
  translation: string,
  imageUrl?: string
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
      `${Number(row.id) + 1}. ${display(row.text)}${row.usageExample ? ` — ${display(row.usageExample)}` : ""}`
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

type LatestLookup = { expression: string; result: LookupResult };

async function lookup(client: Client, io: ProbeIO, session: boolean) {
  const expression = (await io.ask("Expression (en → ru): ")).trim();
  const result = await client.lookup(
    expression,
    pair,
    session ? "session" : "anonymous"
  );
  printLookup(io, result);
  if (session) return { expression, result };
}

async function saveOnce(client: Client, io: ProbeIO, latest?: LatestLookup) {
  if (
    !latest?.result.candidates.length ||
    client.session().state !== "signed-in"
  ) {
    io.print("A signed-in lookup with selectable translations is required.");
    return false;
  }
  const number = (
    await io.ask("Choose a displayed translation number: ")
  ).trim();
  const candidate = latest.result.candidates.find(
    ({ id }) => String(Number(id) + 1) === number
  );
  if (!candidate) {
    io.print("Choose a translation from the current lookup.");
    return false;
  }
  const entry = await collectEntry(
    io,
    latest.expression,
    candidate.text,
    candidate.imageUrl
  );
  printPreview(io, entry);
  if (
    (await io.ask(
      "Type ADD ONCE to approve this exact write; anything else cancels: "
    )) !== "ADD ONCE"
  ) {
    io.print("No write sent.");
    return false;
  }
  const result = await client.add(entry);
  switch (result.state) {
    case "confirmed":
      io.print(
        "Server confirmed the operation. Verify the expression, translation and set in your official dictionary."
      );
      break;
    case "rejected":
      io.print(`Save rejected: ${result.reason}. No automatic retry.`);
      break;
    case "unknown":
      io.print(
        `Save outcome unknown: ${result.reason}. Verify your official dictionary before considering a retry.`
      );
      break;
  }
  return true;
}

function reportProbeError(io: ProbeIO, error: unknown) {
  if (!(error instanceof ApiError)) throw error;
  io.print(
    `Probe error: ${error.code}${error.status ? ` (HTTP ${error.status})` : ""}.`
  );
  if (error.code === "rate-limited")
    io.print("Stop and respect the provider’s rate limit before trying again.");
  return error.code === "access-blocked" || error.code === "rate-limited";
}

export async function runProbe(
  client: Client,
  io: ProbeIO,
  live: boolean
): Promise<void> {
  let latest: LatestLookup | undefined;
  async function handleCommand(command: string) {
    switch (command) {
      case "login": {
        latest = undefined;
        const email = (await io.ask("Email: ")).trim();
        if (!email) break;
        await client.authenticate(email, await io.ask("Password: ", true));
        io.print(
          "Signed in locally. The lookup session still needs verification."
        );
        break;
      }
      case "sign-out":
        client.signOut();
        latest = undefined;
        io.print("Local session cleared.");
        break;
      case "lookup":
      case "anonymous":
        latest = undefined;
        latest = await lookup(client, io, command === "lookup");
        break;
      case "preview": {
        const expression = (await io.ask("Expression: ")).trim();
        const translation = (await io.ask("Translation: ")).trim();
        printPreview(io, await collectEntry(io, expression, translation));
        break;
      }
      case "save":
        return saveOnce(client, io, latest);
      default:
        io.print("Unknown command.");
    }
  }

  io.print(
    live
      ? "Live probe: use only your own account and provider-permitted access."
      : "Offline preview: network disabled."
  );
  const prompt = live
    ? "login | lookup | anonymous | preview | save | sign-out | quit > "
    : "preview | quit > ";
  for (;;) {
    const command = (await io.ask(prompt)).trim();
    if (command === "quit") return;
    if (!live && command !== "preview") {
      io.print("Live commands require --permitted-live.");
      continue;
    }
    try {
      if (await handleCommand(command)) return;
    } catch (error) {
      if (reportProbeError(io, error)) return;
    }
  }
}
