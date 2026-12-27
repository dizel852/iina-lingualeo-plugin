import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

import { runProbe, traceProbeTransport } from "./probe-session";
import { createBunTransport } from "@/lingualeo/bun-transport";
import { createLinguaLeoClient } from "@/lingualeo/client";
import type { ApiRequest } from "@/lingualeo/transport";

async function main() {
  const args = process.argv.slice(2);
  const showSaveResponse =
    args.length === 2 && args[1] === "--show-save-response";
  const live =
    args[0] === "--permitted-live" && (args.length === 1 || showSaveResponse);

  if ((args.length && !live) || !stdin.isTTY || !stdout.isTTY) {
    console.error(
      "Use a local terminal: bun run api:probe [--permitted-live [--show-save-response]]."
    );
    process.exitCode = 1;
    return;
  }
  if (showSaveResponse)
    console.log(
      "The save response may contain private data. Redact it before sharing."
    );
  let muted = false;
  const terminal = new Writable({
    write(chunk, _encoding, done) {
      if (muted) done();
      else stdout.write(chunk, done);
    }
  });
  const input = createInterface({
    input: stdin,
    output: terminal,
    terminal: true,
    historySize: 0
  });
  const abort = new AbortController();
  input.on("SIGINT", () => input.close());
  input.on("close", () => abort.abort());
  const send = createBunTransport();
  function sendLive(request: ApiRequest) {
    if (!live || abort.signal.aborted) throw new Error("Network disabled");
    return send(request);
  }
  const client = createLinguaLeoClient(
    traceProbeTransport(sendLive, console.log, showSaveResponse)
  );

  try {
    await runProbe(
      client,
      {
        print: (line) => console.log(line),
        async ask(label, secret) {
          if (!secret) return input.question(label, { signal: abort.signal });
          stdout.write(label);
          muted = true;
          try {
            return await input.question("", { signal: abort.signal });
          } finally {
            muted = false;
            stdout.write("\n");
          }
        }
      },
      live
    );
  } finally {
    client.signOut();
    input.close();
  }
}

try {
  await main();
} catch {
  console.error(
    "Probe closed or interrupted. If a write was submitted, verify the official dictionary before retrying."
  );
  process.exitCode = 1;
}
