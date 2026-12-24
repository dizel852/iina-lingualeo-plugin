import { expect, test, vi } from "vitest";
import { createBunTransport } from "../../src/lingualeo/bun-transport";
import { endpoints } from "../../src/lingualeo/transport";

const request = {
  url: endpoints.lookup,
  method: "POST",
  headers: { Cookie: "fixture" },
  body: "{}",
} as const;

test("native fetch does not follow redirects or expose response cookies", async () => {
  const fetchRequest = vi.fn<typeof fetch>().mockResolvedValue(
    new Response("{}", {
      headers: {
        Date: "Mon, 01 Jan 2024 00:00:00 GMT",
        "Set-Cookie": "session=fixture",
      },
    }),
  );
  const send = createBunTransport(fetchRequest);
  await expect(send(request)).resolves.toEqual({
    status: 200,
    text: "{}",
    date: "Mon, 01 Jan 2024 00:00:00 GMT",
  });
  expect(fetchRequest).toHaveBeenCalledExactlyOnceWith(endpoints.lookup, {
    method: "POST",
    headers: request.headers,
    body: request.body,
    signal: expect.any(AbortSignal),
    redirect: "error",
  });
});

test("timeout covers the response body as well as the request", async () => {
  const fetchRequest = vi.fn<typeof fetch>(
    async (_, init) =>
      new Response(
        new ReadableStream({
          start(controller) {
            init?.signal?.addEventListener("abort", () =>
              controller.error(new Error("private transport detail")),
            );
          },
        }),
      ),
  );
  await expect(
    createBunTransport(fetchRequest, 10)(request),
  ).rejects.toMatchObject({ code: "timeout", message: "timeout" });
  expect(fetchRequest).toHaveBeenCalledTimes(1);
});
