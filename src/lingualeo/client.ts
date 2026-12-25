import type {
  LanguagePair,
  SaveResult,
  Session,
  VocabularyEntry,
} from "../domain/vocabulary";
import {
  loginPayload,
  lookupPayload,
  parseLogin,
  parseLookup,
  savePayload,
  validateSave,
} from "./contracts";
import {
  ApiError,
  type ApiRequest,
  endpoints,
  type Transport,
} from "./transport";

function failedSave(error: unknown): SaveResult {
  const reason = error instanceof ApiError ? error.code : "invalid-response";
  switch (reason) {
    case "sign-in-required":
    case "access-blocked":
    case "rate-limited":
    case "application":
    case "transport-unavailable":
      return { state: "rejected", reason };
    default:
      return { state: "unknown", reason };
  }
}

export function createLinguaLeoClient(send: Transport, now = Date.now) {
  let auth: { cookie: string; expiresAt: number; deadline: number } | undefined;
  let revision = 0;
  let saving = false;

  function signOut() {
    revision += 1;
    auth = undefined;
  }

  function current() {
    if (auth && now() >= auth.deadline) signOut();
    return auth;
  }

  function requireSession() {
    const session = current();
    if (!session) throw new ApiError("sign-in-required");
    return session;
  }

  function checkStatus(status: number, session: typeof auth) {
    if ((status === 401 || status === 403) && session && auth === session)
      signOut();
    if (status === 401) throw new ApiError("sign-in-required", status);
    if (status === 403) throw new ApiError("access-blocked", status);
    if (status === 429) throw new ApiError("rate-limited", status);
    if (status < 200 || status >= 300) throw new ApiError("http", status);
  }

  async function post(
    url: ApiRequest["url"],
    payload: unknown,
    session?: typeof auth,
  ) {
    const headers: Record<string, string> = {
      Accept: "application/json",
      "Content-Type": "application/json",
    };
    if (session) headers.Cookie = session.cookie;
    let response: Awaited<ReturnType<Transport>>;
    try {
      response = await send({
        url,
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });
    } catch (error) {
      const code = error instanceof ApiError ? error.code : undefined;
      throw new ApiError(
        code === "timeout" || code === "transport-unavailable"
          ? code
          : "network",
      );
    }
    const { status } = response;
    checkStatus(status, session);
    try {
      const body: unknown = JSON.parse(response.text);
      return { body, date: response.date };
    } catch {
      throw new ApiError("invalid-response", status);
    }
  }

  return {
    async authenticate(email: string, password: string): Promise<Session> {
      signOut();
      const attempt = revision;
      const { body, date } = await post(
        endpoints.login,
        loginPayload(email, password),
      );
      const { userId, refreshToken, expiresAt } = parseLogin(body);
      const time = now();
      const serverTime = date ? Date.parse(date) : Number.NaN;
      const skew = Number.isFinite(serverTime)
        ? Math.max(serverTime - time, 0)
        : 0;
      const deadline = expiresAt * 1000 - skew;
      if (revision !== attempt || deadline <= time)
        throw new ApiError("sign-in-required");
      auth = {
        cookie: `remember=${refreshToken}; userid=${userId}`,
        expiresAt,
        deadline,
      };
      return { state: "signed-in", expiresAt };
    },
    session(): Session {
      const session = current();
      return session
        ? { state: "signed-in", expiresAt: session.expiresAt }
        : { state: "signed-out" };
    },
    signOut,
    async lookup(
      expression: string,
      pair: LanguagePair,
      mode: "session" | "anonymous" = "session",
    ) {
      if (!expression.trim()) throw new ApiError("invalid-expression");
      const session = mode === "anonymous" ? undefined : requireSession();
      const { body } = await post(
        endpoints.lookup,
        lookupPayload(expression, pair),
        session,
      );
      if (session && current() !== session)
        throw new ApiError("sign-in-required");
      return parseLookup(body);
    },
    async add(entry: VocabularyEntry): Promise<SaveResult> {
      if (saving) return { state: "rejected", reason: "save-in-flight" };
      let session: ReturnType<typeof requireSession>;
      let payload: ReturnType<typeof savePayload>;
      try {
        session = requireSession();
        payload = savePayload(entry);
      } catch (error) {
        return {
          state: "rejected",
          reason: error instanceof ApiError ? error.code : "invalid-entry",
        };
      }
      saving = true;
      try {
        const { body } = await post(endpoints.save, payload, session);
        validateSave(body, entry);
        return { state: "confirmed" };
      } catch (error) {
        return failedSave(error);
      } finally {
        saving = false;
      }
    },
  };
}
