import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

import { createBunTransport } from "../src/lingualeo/bun-transport";
import { createLinguaLeoClient } from "../src/lingualeo/client";
import { endpoints } from "../src/lingualeo/transport";
import { runProbe } from "./probe-session";

async function main() {
  const args = process.argv.slice(2);
  const live = args.length === 1 && args[0] === "--permitted-live";
  if ((args.length && !live) || !stdin.isTTY || !stdout.isTTY) {
    console.error(
      "Use a local terminal: bun run api:probe [--permitted-live]. No other arguments are accepted."
    );
    process.exitCode = 1;
    return;
  }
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
  const client = createLinguaLeoClient(async (request) => {
    if (!live || abort.signal.aborted) throw new Error("Network disabled");
    const operation = Object.entries(endpoints).find(
      ([, url]) => url === request.url
    )?.[0];
    const start = performance.now();
    const response = await send(request);
    const elapsedMs = Math.round(performance.now() - start);
    console.log(`${operation}: HTTP ${response.status} (${elapsedMs} ms)`);
    return response;
  });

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
