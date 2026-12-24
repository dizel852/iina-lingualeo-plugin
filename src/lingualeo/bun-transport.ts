import { ApiError, endpoints, type Transport } from "./transport";

export function createBunTransport(
  fetchRequest = fetch,
  timeoutMs = 10_000,
): Transport {
  return async ({ url, method, headers, body }) => {
    if (!Object.values(endpoints).includes(url) || method !== "POST")
      throw new ApiError("invalid-request");
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      const response = await fetchRequest(url, {
        method,
        headers,
        body,
        signal,
        redirect: "error",
      });
      const date = response.headers.get("date") ?? undefined;
      return { status: response.status, text: await response.text(), date };
    } catch {
      throw new ApiError(signal.aborted ? "timeout" : "network");
    }
  };
}
