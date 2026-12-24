import { expect, test, vi } from "vitest";
import { createLinguaLeoClient } from "../../src/lingualeo/client";
import type { ApiRequest } from "../../src/lingualeo/transport";
import {
  createIinaTransport,
  type NativeHttp,
} from "../../src/main/iina-transport";
import fixtures from "../fixtures/lingualeo.json";

const now = () => 1_900_000_000_000;
const pair = { source: "en", target: "ru" };
const auth = ["fixture@example.invalid", "fixture-only"] as const;
const mockLogin = () =>
  vi.fn<NativeHttp["post"]>().mockResolvedValueOnce({
    statusCode: 200,
    text: JSON.stringify(fixtures.login),
  });

test.each([
  "http://lingualeo.com/api/auth",
  "https://lingualeo.com/api/auth?redirect=fixture",
  "https://lingualeo.com.example.invalid/api/auth",
])(
  "rejects an unexpected initial endpoint before native HTTP: %s",
  async (url) => {
    const post = vi.fn<NativeHttp["post"]>();
    const send = createIinaTransport({ post });
    const request = {
      url,
      method: "POST",
      headers: {},
      body: "{}",
    } as ApiRequest;
    await expect(send(request)).rejects.toMatchObject({
      code: "transport-unavailable",
    });
    expect(post).not.toHaveBeenCalled();
  },
);

test("stock IINA receives the shared JSON and Cookie; only operation and status are reported", async () => {
  const post = mockLogin();
  post.mockResolvedValueOnce({
    statusCode: 200,
    text: JSON.stringify(fixtures.lookup),
  });
  post.mockRejectedValueOnce({ statusCode: 401, reason: "not forwarded" });
  const report = vi.fn();
  const client = createLinguaLeoClient(
    createIinaTransport({ post }, { report }),
    now,
  );
  await client.authenticate(...auth);
  expect((await client.lookup("how are you", pair)).candidates).toHaveLength(3);
  expect(post).toHaveBeenNthCalledWith(1, "https://lingualeo.com/api/auth", {
    params: {},
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    data: { type: "mixed", credentials: { email: auth[0], password: auth[1] } },
  });
  expect(post).toHaveBeenNthCalledWith(
    2,
    "https://api.lingualeo.com/gettranslates",
    {
      params: {},
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Cookie: "remember=synthetic-refresh-placeholder; userid=42",
      },
      data: {
        apiVersion: "1.0.0",
        port: 1001,
        data: { text: "how are you", langPair: pair },
      },
    },
  );
  await expect(client.lookup("how are you", pair)).rejects.toMatchObject({
    code: "sign-in-required",
    status: 401,
  });
  expect(client.session().state).toBe("signed-out");
  expect(report.mock.calls).toEqual([
    ["login", 200],
    ["lookup", 200],
    ["lookup", 401],
  ]);
  await expect(client.lookup("how are you", pair)).rejects.toMatchObject({
    code: "sign-in-required",
  });
  expect(post).toHaveBeenCalledTimes(3);
});

test("native HTTP cannot send SetWords unless enabled", async () => {
  const post = mockLogin();
  const client = createLinguaLeoClient(createIinaTransport({ post }), now);
  await client.authenticate(...auth);
  await expect(
    client.add({ expression: "test", translation: "fixture", wordSetId: 3 }),
  ).resolves.toMatchObject({
    state: "rejected",
    reason: "transport-unavailable",
  });
  expect(post).toHaveBeenCalledTimes(1);
});

test("the write-enabled adapter posts the selected translation to the exact save endpoint", async () => {
  const post = mockLogin().mockResolvedValueOnce({
    statusCode: 200,
    text: JSON.stringify({ status: "ok", data: [{ status: "ok" }] }),
  });
  const report = vi.fn();
  const client = createLinguaLeoClient(
    createIinaTransport({ post }, { allowSave: true, report }),
    now,
  );
  await client.authenticate(...auth);
  await expect(
    client.add({
      expression: "How are you?",
      translation: "Как дела?",
      wordSetId: 42,
    }),
  ).resolves.toEqual({ state: "confirmed" });
  expect(post).toHaveBeenNthCalledWith(
    2,
    "https://api.lingualeo.com/SetWords",
    expect.objectContaining({
      data: {
        apiVersion: "1.0.0",
        userId: "",
        port: 1001,
        data: [
          {
            action: "add",
            valueList: {
              wordValue: "How are you?",
              wordSetId: 42,
              translation: { tr: "Как дела?", ctx: "", pic: "" },
            },
          },
        ],
      },
    }),
  );
  expect(report).toHaveBeenLastCalledWith("save", 200);
});

test("native deadline ignores a late completion and does not issue another POST", async () => {
  const post = vi.fn<NativeHttp["post"]>(
    () =>
      new Promise((resolve) =>
        setTimeout(() => resolve({ statusCode: 200, text: "{}" }), 30),
      ),
  );
  const client = createLinguaLeoClient(
    createIinaTransport({ post }, { timeoutMs: 5 }),
  );
  await expect(client.authenticate(...auth)).rejects.toMatchObject({
    code: "timeout",
  });
  expect(client.session().state).toBe("signed-out");
  expect(post).toHaveBeenCalledTimes(1);
});
