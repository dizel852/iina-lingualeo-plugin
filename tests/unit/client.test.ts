import { expect, test, vi } from "vitest";

import fixtures from "../fixtures/lingualeo.json";
import type { VocabularyEntry } from "@/domain/vocabulary";
import { createLinguaLeoClient } from "@/lingualeo/client";
import { ApiError, type Transport } from "@/lingualeo/transport";

const pair = { source: "en", target: "ru" };
const entry: VocabularyEntry = {
  expression: "how are you",
  translation: "Как поживаете?",
  context: "She asked, ‘how are you?’",
  wordSetId: 3
};
const reply = (body: unknown, status = 200) => ({
  status,
  text: JSON.stringify(body)
});
const setup = () => {
  const send = vi.fn<Transport>().mockResolvedValueOnce(reply(fixtures.login));
  return { send, client: createLinguaLeoClient(send, () => 1_900_000_000_000) };
};

test("observed URLs, methods and JSON; cookie experiment only on the two API routes", async () => {
  const { client, send } = setup();
  send
    .mockResolvedValueOnce(reply(fixtures.lookup))
    .mockResolvedValueOnce(reply(fixtures.save));
  expect(
    await client.authenticate("fixture@example.invalid", "fixture-password")
  ).toEqual({ state: "signed-in", expiresAt: 2000000000 });
  const lookup = await client.lookup(entry.expression, pair);
  expect(lookup.candidates.map(({ text }) => text)).toEqual([
    "Как дела?",
    "Как дела?",
    entry.translation
  ]);
  expect(new Set(lookup.candidates.map(({ id }) => id)).size).toBe(3);
  expect(
    lookup.candidates
      .slice(0, 2)
      .map(({ sourceIds, usageExample }) => [sourceIds, usageExample])
  ).toEqual([
    [{ id: "7", translationId: "101" }, "First example."],
    [{ id: "7", translationId: "102" }, "Different example."]
  ]);
  expect(lookup.transcription).toBe(fixtures.lookup.transcription);
  expect(await client.add(entry)).toEqual({ state: "confirmed" });
  const headers = {
    Accept: "application/json",
    "Content-Type": "application/json"
  };
  const cookie = "remember=synthetic-refresh-placeholder; userid=42";
  expect(
    send.mock.calls.map(([request]) => ({
      ...request,
      body: JSON.parse(request.body)
    }))
  ).toEqual([
    {
      url: "https://lingualeo.com/api/auth",
      method: "POST",
      headers,
      body: {
        type: "mixed",
        credentials: {
          email: "fixture@example.invalid",
          password: "fixture-password"
        }
      }
    },
    {
      url: "https://api.lingualeo.com/gettranslates",
      method: "POST",
      headers: { ...headers, Cookie: cookie },
      body: {
        apiVersion: "1.0.0",
        port: 1001,
        data: { text: "how are you", langPair: pair }
      }
    },
    {
      url: "https://api.lingualeo.com/SetWords",
      method: "POST",
      headers: { ...headers, Cookie: cookie },
      body: {
        apiVersion: "1.0.0",
        userId: "",
        port: 1001,
        data: [
          {
            action: "add",
            valueList: {
              wordValue: "how are you",
              wordSetId: 3,
              translation: {
                tr: "Как поживаете?",
                ctx: "She asked, ‘how are you?’",
                pic: ""
              }
            }
          }
        ]
      }
    }
  ]);
});

test("only an opted-in session survives restart, and signing out stops other clients from using it", async () => {
  let stored: string | undefined;
  const store = {
    read: () => stored,
    write: (record: string) => {
      stored = record;
      return true;
    },
    clear: () => {
      stored = undefined;
      return true;
    }
  };
  const send = vi.fn<Transport>().mockResolvedValueOnce(reply(fixtures.login));
  const create = () =>
    createLinguaLeoClient(send, () => 1_900_000_000_000, store);
  await create().authenticate("email", "fixture-password");
  expect(create().session()).toEqual({ state: "signed-out" });

  send.mockResolvedValueOnce(reply(fixtures.login));
  await create().authenticate("email", "fixture-password", true);
  expect(stored).not.toContain("fixture-password");
  send.mockClear();
  const reopened = create();
  expect(reopened.session()).toEqual({
    state: "signed-in",
    expiresAt: 2000000000
  });
  expect(send).not.toHaveBeenCalled();
  send.mockResolvedValueOnce(reply(fixtures.lookup));
  await reopened.lookup(entry.expression, pair);
  expect(send.mock.lastCall?.[0].headers.Cookie).toBe(
    "remember=synthetic-refresh-placeholder; userid=42"
  );
  create().signOut();
  await expect(reopened.lookup(entry.expression, pair)).rejects.toMatchObject({
    code: "sign-in-required"
  });
  expect(send).toHaveBeenCalledOnce();
  expect(create().session()).toEqual({ state: "signed-out" });
});

test.each(["expired", "rejected", "malformed"])(
  "a %s saved session cannot be restored again",
  async (scenario) => {
    let stored: string | undefined = JSON.stringify({
      refreshToken:
        scenario === "malformed" ? "bad; cookie" : "synthetic-refresh",
      userId: 42,
      expiresAt: 2000000000,
      deadline: scenario === "expired" ? 1_899_999_999_999 : 2_000_000_000_000
    });
    const store = {
      read: () => stored,
      write: () => false,
      clear: () => {
        stored = undefined;
        return true;
      }
    };
    const send = vi.fn<Transport>().mockResolvedValue(reply({}, 401));
    const create = () =>
      createLinguaLeoClient(send, () => 1_900_000_000_000, store);
    const client = create();

    if (scenario === "rejected") {
      await expect(client.lookup(entry.expression, pair)).rejects.toMatchObject(
        { code: "sign-in-required" }
      );
      expect(send).toHaveBeenCalledOnce();
    } else {
      expect(send).not.toHaveBeenCalled();
    }
    expect(stored).toBeUndefined();
    expect(create().session()).toEqual({ state: "signed-out" });
  }
);

test("authenticated lookup preserves membership on each duplicate translation", async () => {
  const { client, send } = setup();
  await client.authenticate("email", "password");
  send.mockResolvedValueOnce(
    reply({
      status: "ok",
      translate: [
        { tr: entry.translation, ut: 1 },
        { tr: entry.translation, ut: null },
        { tr: entry.translation }
      ]
    })
  );

  const { candidates } = await client.lookup(entry.expression, pair);
  expect(candidates).toMatchObject([
    { id: "0", text: entry.translation, inVocabulary: true },
    { id: "1", text: entry.translation, inVocabulary: false },
    { id: "2", text: entry.translation }
  ]);
  expect(candidates[2]).not.toHaveProperty("inVocabulary");
});

test.each([
  {},
  { translate: [] },
  { translate: null },
  { translate: [null, {}, { tr: " " }] }
])("empty or unusable lookup entries stay empty: %j", async (fields) => {
  const response = reply({
    status: "ok",
    translation: "not a selectable candidate",
    ...fields
  });
  const send = vi.fn<Transport>().mockResolvedValue(response);
  const client = createLinguaLeoClient(send);
  await expect(client.lookup("text", pair, "anonymous")).resolves.toEqual({
    candidates: []
  });
  expect(send.mock.calls[0]?.[0].headers).not.toHaveProperty("Cookie");
});

test.each([
  [401, "sign-in-required"],
  [403, "access-blocked"],
  [429, "rate-limited"],
  [503, "http"]
])("lookup HTTP %s is not an application success", async (status, code) => {
  const { client, send } = setup();
  await client.authenticate("email", "password");
  send.mockResolvedValueOnce(reply(fixtures.lookup, status));
  await expect(client.lookup("text", pair)).rejects.toMatchObject({
    code,
    status
  });
  if (status === 401 || status === 403)
    expect(client.session().state).toBe("signed-out");
});

test.each([
  [{ status: "error", message: "must not leak" }, "application"],
  [{ status: "ok", translate: {} }, "invalid-response"],
  [null, "invalid-response"]
])("lookup validates the response envelope", async (body, code) => {
  const send = vi.fn<Transport>().mockResolvedValue(reply(body));
  await expect(
    createLinguaLeoClient(send).lookup("text", pair, "anonymous")
  ).rejects.toMatchObject({ code });
});

test("malformed JSON and network failures report only sanitized errors", async () => {
  const send = vi
    .fn<Transport>()
    .mockResolvedValueOnce({ status: 200, text: "secret!" })
    .mockRejectedValueOnce(new Error("secret!"));
  const client = createLinguaLeoClient(send);
  await expect(client.authenticate("email", "password")).rejects.toMatchObject({
    code: "invalid-response",
    message: "invalid-response"
  });
  await expect(client.lookup("text", pair, "anonymous")).rejects.toMatchObject({
    code: "network",
    message: "network"
  });
});

test.each([
  { accessToken: null },
  { refreshToken: "unsafe; cookie" },
  { userId: "42" },
  { expiredAt: 1 }
])(
  "invalid or expired login does not establish a session: %j",
  async (fields) => {
    const send = vi
      .fn<Transport>()
      .mockResolvedValue(reply({ ...fixtures.login, ...fields }));
    const client = createLinguaLeoClient(send, () => 1_900_000_000_000);
    await expect(
      client.authenticate("email", "password")
    ).rejects.toBeDefined();
    expect(client.session()).toEqual({ state: "signed-out" });
  }
);

test("lookup and write require a current session (except explicit anonymous lookup)", async () => {
  const clock = vi.fn(() => 1_900_000_000_000);
  const send = vi.fn<Transport>().mockResolvedValue(reply(fixtures.login));
  const client = createLinguaLeoClient(send, clock);
  await expect(client.lookup("text", pair)).rejects.toMatchObject({
    code: "sign-in-required"
  });
  await client.authenticate("email", "password");
  clock.mockReturnValue(2_000_000_000_000);
  expect(client.session().state).toBe("signed-out");
  expect(await client.add(entry)).toMatchObject({
    state: "rejected",
    reason: "sign-in-required"
  });
  clock.mockReturnValue(1_900_000_000_000);
  await client.authenticate("email", "password");
  client.signOut();
  expect(client.session().state).toBe("signed-out");
  expect(send).toHaveBeenCalledTimes(2);
});

test.each([
  [reply({ status: "error" }), "rejected"],
  [reply({ status: "ok", data: [{ status: "error" }] }), "rejected"],
  [reply({ status: "ok", xpAdded: 1 }), "unknown"],
  [reply({ status: "ok", data: [{}] }), "unknown"],
  [reply({ status: "ok", data: [{ status: "ok", word: null }] }), "unknown"],
  [
    reply({
      status: "ok",
      data: [...fixtures.save.data, ...fixtures.save.data]
    }),
    "unknown"
  ],
  [
    reply({
      status: "ok",
      data: [{ status: "ok", word: { wordValue: "wrong" } }]
    }),
    "unknown"
  ],
  [
    reply({
      status: "ok",
      data: [{ status: "ok", word: { translations: [{ tr: "wrong" }] } }]
    }),
    "unknown"
  ],
  [
    reply({
      status: "ok",
      data: [{ status: "ok", word: { wordSets: [{ id: 2 }] } }]
    }),
    "unknown"
  ],
  [
    reply({
      status: "ok",
      data: [{ status: "ok", wordId: 4, word: { wordId: "5" } }]
    }),
    "unknown"
  ],
  [reply(fixtures.save, 503), "unknown"],
  [reply(fixtures.save, 429), "rejected"],
  [{ status: 200, text: "not JSON" }, "unknown"]
])(
  "write validates both levels and never retries (%j)",
  async (response, state) => {
    const { client, send } = setup();
    await client.authenticate("email", "password");
    send.mockResolvedValueOnce(response);
    expect(await client.add(entry)).toMatchObject({ state });
    expect(send).toHaveBeenCalledTimes(2);
  }
);

test("concurrent saves send once and a lost response is unknown", async () => {
  const { client, send } = setup();
  await client.authenticate("email", "password");
  send.mockRejectedValueOnce(new Error("connection lost"));
  const pending = client.add(entry);
  expect(await client.add(entry)).toMatchObject({
    state: "rejected",
    reason: "save-in-flight"
  });
  expect(await pending).toMatchObject({ state: "unknown", reason: "network" });
  expect(send).toHaveBeenCalledTimes(2);
});

test("a write timeout is unknown and does not trigger a retry", async () => {
  const { client, send } = setup();
  await client.authenticate("email", "password");
  send.mockRejectedValueOnce(new ApiError("timeout"));
  expect(await client.add(entry)).toEqual({
    state: "unknown",
    reason: "timeout"
  });
  expect(send).toHaveBeenCalledTimes(2);
});

test("server date can shorten, but never extend, the local session deadline", async () => {
  const expiresAt = fixtures.login.expiredAt;
  const { client, send } = setup();
  send.mockReset().mockResolvedValue({
    ...reply(fixtures.login),
    date: new Date(expiresAt * 1000).toUTCString()
  });
  await expect(client.authenticate("email", "password")).rejects.toMatchObject({
    code: "sign-in-required"
  });
  expect(client.session().state).toBe("signed-out");

  const expiredClock = createLinguaLeoClient(send, () => expiresAt * 1000);
  send.mockResolvedValueOnce({
    ...reply(fixtures.login),
    date: new Date(0).toUTCString()
  });
  await expect(
    expiredClock.authenticate("email", "password")
  ).rejects.toMatchObject({ code: "sign-in-required" });
});

test("invalid set or unrelated image never sends a write", async () => {
  const { client, send } = setup();
  await client.authenticate("email", "password");
  expect(await client.add({ ...entry, wordSetId: 0 })).toMatchObject({
    state: "rejected"
  });
  expect(
    await client.add({
      ...entry,
      imageUrl: "https://other.example.invalid/image"
    })
  ).toMatchObject({ state: "rejected" });
  expect(send).toHaveBeenCalledTimes(1);
});
