import {
  loginPayload,
  lookupPayload,
  parseLogin,
  parseLookup,
  parseSessionFields,
  savePayload,
  validateSave
} from "./contracts";
import {
  ApiError,
  type ApiRequest,
  endpoints,
  type Transport
} from "./transport";
import type {
  LanguagePair,
  SaveResult,
  Session,
  VocabularyEntry
} from "@/domain/vocabulary";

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

export interface RememberedSessionStore {
  read(): string | undefined;
  write(value: string, previous: string | undefined): boolean;
  clear(expected: string): boolean;
}

function authorize(
  session: ReturnType<typeof parseLogin>,
  deadline: number,
  remembered?: string
) {
  const { refreshToken, userId, expiresAt } = session;
  return {
    cookie: `remember=${refreshToken}; userid=${userId}`,
    expiresAt,
    deadline,
    remembered
  };
}

export function createLinguaLeoClient(
  send: Transport,
  now = Date.now,
  store?: RememberedSessionStore
) {
  let auth: ReturnType<typeof authorize> | undefined;
  let revision = 0;
  let saving = false;

  function release() {
    revision += 1;
    auth = undefined;
  }

  function signOut() {
    const remembered = auth?.remembered;
    release();
    return remembered ? store?.clear(remembered) !== false : true;
  }

  function restore() {
    if (auth) return;
    const remembered = store?.read();

    if (!remembered) return;
    try {
      const record: unknown = JSON.parse(remembered);
      const session = parseSessionFields(record);
      const deadline =
        record && typeof record === "object" && "deadline" in record
          ? record.deadline
          : undefined;

      if (
        session &&
        typeof deadline === "number" &&
        Number.isSafeInteger(deadline) &&
        deadline > now() &&
        deadline <= session.expiresAt * 1000
      ) {
        auth = authorize(session, deadline, remembered);
        return;
      }
    } catch {
      // Discard malformed stored data without reporting any of its contents.
    }
    store?.clear(remembered);
  }

  function current() {
    if (auth && now() >= auth.deadline) signOut();
    else if (auth?.remembered && store?.read() !== auth.remembered) release();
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
    session?: typeof auth
  ) {
    const headers: Record<string, string> = {
      Accept: "application/json",
      "Content-Type": "application/json"
    };

    if (session) headers.Cookie = session.cookie;
    let response: Awaited<ReturnType<Transport>>;
    try {
      response = await send({
        url,
        method: "POST",
        headers,
        body: JSON.stringify(payload)
      });
    } catch (error) {
      const code = error instanceof ApiError ? error.code : undefined;
      throw new ApiError(
        code === "timeout" || code === "transport-unavailable"
          ? code
          : "network"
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

  restore();
  return {
    async authenticate(
      email: string,
      password: string,
      remember = false
    ): Promise<Session> {
      signOut();
      const attempt = revision;
      const previous = remember ? store?.read() : undefined;
      const { body, date } = await post(
        endpoints.login,
        loginPayload(email, password)
      );
      const session = parseLogin(body);
      const { expiresAt } = session;
      const time = now();
      const serverTime = date ? Date.parse(date) : Number.NaN;
      const skew = Number.isFinite(serverTime)
        ? Math.max(serverTime - time, 0)
        : 0;
      const deadline = expiresAt * 1000 - skew;

      if (revision !== attempt || deadline <= time)
        throw new ApiError("sign-in-required");
      const record =
        remember && store
          ? JSON.stringify({ ...session, deadline })
          : undefined;
      auth = authorize(
        session,
        deadline,
        record && store?.write(record, previous) ? record : undefined
      );
      return { state: "signed-in", expiresAt };
    },
    session(): Session {
      const session = current();
      return session
        ? { state: "signed-in", expiresAt: session.expiresAt }
        : { state: "signed-out" };
    },
    signOut,
    release,
    restore,
    async lookup(
      expression: string,
      pair: LanguagePair,
      mode: "session" | "anonymous" = "session"
    ) {
      if (!expression.trim()) throw new ApiError("invalid-expression");
      const session = mode === "anonymous" ? undefined : requireSession();
      const { body } = await post(
        endpoints.lookup,
        lookupPayload(expression, pair),
        session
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
          reason: error instanceof ApiError ? error.code : "invalid-entry"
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
    }
  };
}
