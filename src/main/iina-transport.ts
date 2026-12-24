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

interface NativeSafety {
  readonly blocksRedirects: boolean;
  readonly isolatesCookies: boolean;
}

// The installed IINA API uses Just's default redirect policy and shared cookie storage.
const installedSafety: NativeSafety = {
  blocksRedirects: false,
  isolatesCookies: false,
};

export function createIinaTransport(
  http: NativeHttp,
  safety = installedSafety,
  timeoutMs = 10_000,
): Transport {
  return async (request) => {
    if (
      !safety.blocksRedirects ||
      !safety.isolatesCookies ||
      request.method !== "POST" ||
      (request.url !== endpoints.login && request.url !== endpoints.lookup)
    ) {
      throw new ApiError("transport-unavailable");
    }
    const data: unknown = JSON.parse(request.body);
    if (!isObject(data)) throw new ApiError("invalid-request");
    // IINA 1.5.2 passes `data` to Just, which serializes the object for this Content-Type.
    const options = { params: {}, headers: { ...request.headers }, data };
    const pending = http
      .post(request.url, options)
      .then(toResponse, toResponse);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // IINA does not expose task cancellation: this bounds waiting, not the native task.
      return await Promise.race([
        pending,
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new ApiError("timeout")), timeoutMs);
        }),
      ]);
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
