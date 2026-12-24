import { expect, test, vi } from "vitest";
import { createLinguaLeoClient } from "../../src/lingualeo/client";
import {
  createIinaTransport,
  type NativeHttp,
} from "../../src/main/iina-transport";
import fixtures from "../fixtures/lingualeo.json";

const isolated = { blocksRedirects: true, isolatesCookies: true };

function setup() {
  const post = vi.fn<NativeHttp["post"]>();
  return { post };
}

test("installed native API fails closed before sending credentials", async () => {
  const { post } = setup();
  const client = createLinguaLeoClient(createIinaTransport({ post }));
  await expect(
    client.authenticate("fixture@example.invalid", "fixture-only"),
  ).rejects.toMatchObject({ code: "transport-unavailable" });
  expect(post).not.toHaveBeenCalled();
});

test("IINA data receives a JSON object, and the shared client owns the cookie and parsing", async () => {
  const { post } = setup();
  post.mockResolvedValueOnce({
    statusCode: 200,
    text: JSON.stringify(fixtures.login),
  });
  post.mockResolvedValueOnce({
    statusCode: 200,
    text: JSON.stringify(fixtures.lookup),
  });
  post.mockRejectedValueOnce({ statusCode: 401, reason: "not forwarded" });
  const client = createLinguaLeoClient(
    createIinaTransport({ post }, isolated),
    () => 1_900_000_000_000,
  );
  await client.authenticate("fixture@example.invalid", "fixture-only");
  const pair = { source: "en", target: "ru" };
  expect((await client.lookup("how are you", pair)).candidates).toHaveLength(3);
  expect(post).toHaveBeenNthCalledWith(1, "https://lingualeo.com/api/auth", {
    params: {},
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    data: {
      type: "mixed",
      credentials: {
        email: "fixture@example.invalid",
        password: "fixture-only",
      },
    },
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
});

test("Phase 2 cannot send SetWords even with an isolated transport", async () => {
  const { post } = setup();
  post.mockResolvedValueOnce({
    statusCode: 200,
    text: JSON.stringify(fixtures.login),
  });
  const client = createLinguaLeoClient(
    createIinaTransport({ post }, isolated),
    () => 1_900_000_000_000,
  );
  await client.authenticate("fixture@example.invalid", "fixture-only");
  await expect(
    client.add({ expression: "test", translation: "fixture", wordSetId: 3 }),
  ).resolves.toMatchObject({
    state: "rejected",
    reason: "transport-unavailable",
  });
  expect(post).toHaveBeenCalledTimes(1);
});

test("native deadline ignores a late completion and does not issue another POST", async () => {
  const { post } = setup();
  post.mockImplementation(
    () =>
      new Promise((resolve) =>
        setTimeout(() => resolve({ statusCode: 200, text: "{}" }), 30),
      ),
  );
  const client = createLinguaLeoClient(
    createIinaTransport({ post }, isolated, 5),
  );
  await expect(
    client.authenticate("fixture@example.invalid", "fixture-only"),
  ).rejects.toMatchObject({ code: "timeout" });
  expect(client.session().state).toBe("signed-out");
  expect(post).toHaveBeenCalledTimes(1);
});
