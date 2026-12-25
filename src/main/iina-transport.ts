import {
  ApiError,
  type ApiResponse,
  endpoints,
  type Transport,
} from "../lingualeo/transport";

export interface NativeHttp {
  post(
    url: string,
    options: IINA.HTTPRequestOption<Record<string, unknown>>,
  ): Promise<unknown>;
}

interface TransportOptions {
  readonly timeoutMs?: number;
  readonly allowSave?: boolean;
  report?(operation: "login" | "lookup" | "save", status: number): void;
}

function allowedOperation(url: string, allowSave: boolean) {
  switch (url) {
    case endpoints.login:
      return "login";
    case endpoints.lookup:
      return "lookup";
    case endpoints.save:
      return allowSave ? "save" : undefined;
  }
}

export function createIinaTransport(
  http: NativeHttp,
  { allowSave = false, report, timeoutMs = 10_000 }: TransportOptions = {},
): Transport {
  return async (request) => {
    const operation = allowedOperation(request.url, allowSave);
    if (request.method !== "POST" || !operation) {
      throw new ApiError("transport-unavailable");
    }
    const data: unknown = JSON.parse(request.body);
    if (!isObject(data)) throw new ApiError("invalid-request");
    // IINA serializes this object as JSON; its native redirects and cookie store are outside plugin control.
    const options = { params: {}, headers: { ...request.headers }, data };
    const pending = http
      .post(request.url, options)
      .then(toResponse, toResponse);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // IINA does not expose task cancellation: this bounds waiting, not the native task.
      const response = await Promise.race([
        pending,
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new ApiError("timeout")), timeoutMs);
        }),
      ]);
      report?.(operation, response.status);
      return response;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function toResponse(value: unknown): ApiResponse {
  if (
    !isObject(value) ||
    typeof value.statusCode !== "number" ||
    !Number.isInteger(value.statusCode) ||
    value.statusCode < 100 ||
    value.statusCode > 599
  ) {
    throw new ApiError("network");
  }
  // Native response headers (including Date and Set-Cookie) and final URL are not exported.
  return {
    status: value.statusCode,
    text: typeof value.text === "string" ? value.text : "",
  };
}
