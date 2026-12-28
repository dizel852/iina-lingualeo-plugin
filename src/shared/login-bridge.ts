export const loginInput = "phase2-login-form";
export const loginOutput = "phase2-login-ready";

export interface Credentials {
  email: string;
  password: string;
  remember: boolean;
}

export type LoginMessage =
  | { type: "ready" }
  | { type: "cancel"; id: number }
  | ({ type: "submit"; id: number } & Credentials);

export function parseLoginMessage(value: unknown): LoginMessage | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const { type, id, email, password, remember } = { ...value } as Record<
    string,
    unknown
  >;
  const fields = Object.keys(value).length;

  if (type === "ready" && fields === 1) return { type };
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) return;
  if (type === "cancel" && fields === 2) return { type, id };
  if (
    type === "submit" &&
    fields === 5 &&
    typeof remember === "boolean" &&
    typeof email === "string" &&
    email.trim() &&
    email.length <= 254 &&
    typeof password === "string" &&
    password.length > 0 &&
    password.length <= 1024
  ) {
    return { type, id, email: email.trim(), password, remember };
  }
}
