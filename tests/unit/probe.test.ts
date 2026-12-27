import { expect, test, vi } from "vitest";

import {
  type ProbeIO,
  runProbe,
  traceProbeTransport
} from "../../scripts/probe-session";
import fixtures from "../fixtures/lingualeo.json";
import { createLinguaLeoClient } from "@/lingualeo/client";
import type { Transport } from "@/lingualeo/transport";

function setup(answers: string[]) {
  const io: ProbeIO = {
    ask: vi.fn(async () => answers.shift() ?? "quit"),
    print: vi.fn()
  };
  const send = vi.fn<Transport>();
  return {
    io,
    send,
    client: createLinguaLeoClient(send, () => 1_900_000_000_000)
  };
}

test("offline preview never opens a network connection or prompts for a password", async () => {
  const { client, send, io } = setup([
    "login",
    "lookup",
    "preview",
    "give up",
    "сдаваться",
    "3",
    "Don’t give up.",
    "quit"
  ]);
  await runProbe(client, io, false);
  expect(send).not.toHaveBeenCalled();
  expect(io.ask).not.toHaveBeenCalledWith(expect.anything(), true);
  expect(io.print).toHaveBeenCalledWith(
    expect.stringContaining("Don’t give up.")
  );
});

test.each([false, true])(
  "an invalid save body is visible only with response diagnostics enabled (%s)",
  async (showSaveResponse) => {
    const { send, io } = setup([
      "login",
      "fixture@example.invalid",
      "fixture-password",
      "lookup",
      "how are you",
      "save",
      "3",
      "3",
      "",
      "ADD ONCE"
    ]);
    send
      .mockResolvedValueOnce({
        status: 200,
        text: JSON.stringify(fixtures.login)
      })
      .mockResolvedValueOnce({
        status: 200,
        text: JSON.stringify(fixtures.lookup)
      })
      .mockResolvedValueOnce({
        status: 200,
        text: "unexpected body\n\x1b\x9b"
      });
    const client = createLinguaLeoClient(
      traceProbeTransport(send, io.print, showSaveResponse),
      () => 1_900_000_000_000
    );

    await runProbe(client, io, true);

    expect(send).toHaveBeenCalledTimes(3);
    expect(io.print).toHaveBeenCalledWith(
      expect.stringContaining("Save outcome unknown: invalid-response")
    );
    const output = vi.mocked(io.print).mock.calls.flat().join("\n");

    if (showSaveResponse)
      expect(output).toContain(
        "SetWords response body: 'unexpected body\\n\\x1B\\x9B'"
      );
    else expect(output).not.toContain("unexpected body");
    expect(output).not.toMatch(/synthetic-refresh|fixture-password/);
    expect(output).not.toContain("\x1b");
    expect(output).not.toContain("\x9b");
    expect(output).not.toContain(JSON.stringify(fixtures.lookup));
  }
);

test.each(["ADD ONCE ", "ADD ONCE"])(
  "only exact explicit approval sends one write (%s)",
  async (approval) => {
    const { client, send, io } = setup([
      "login",
      "fixture@example.invalid",
      "fixture-password",
      "lookup",
      "how are you",
      "save",
      "3",
      "3",
      "She asked, ‘how are you?’",
      approval,
      ...(approval === "ADD ONCE" ? ["save", "3", "3", "", "ADD ONCE"] : []),
      "quit"
    ]);
    send.mockResolvedValueOnce({
      status: 200,
      text: JSON.stringify(fixtures.login)
    });
    send.mockResolvedValueOnce({
      status: 200,
      text: JSON.stringify(fixtures.lookup)
    });
    send.mockRejectedValueOnce(new Error("fixture-secret"));
    await runProbe(client, io, true);
    expect(io.ask).toHaveBeenCalledWith("Password: ", true);
    expect(io.print).toHaveBeenCalledWith(
      expect.stringContaining("Как поживаете?")
    );
    const saves = send.mock.calls.filter(([request]) =>
      request.url.endsWith("/SetWords")
    );
    expect(saves).toHaveLength(approval === "ADD ONCE" ? 1 : 0);
    if (approval === "ADD ONCE") {
      expect(
        JSON.parse(saves[0]?.[0].body ?? "null").data[0].valueList.translation
          .tr
      ).toBe("Как поживаете?");
      expect(io.print).toHaveBeenCalledWith(
        expect.stringContaining(
          "Verify your official dictionary before considering a retry"
        )
      );
    } else {
      expect(io.print).toHaveBeenCalledWith("No write sent.");
    }
    expect(JSON.stringify(vi.mocked(io.print).mock.calls)).not.toMatch(
      /fixture-password|fixture-secret|synthetic-refresh/
    );
  }
);
