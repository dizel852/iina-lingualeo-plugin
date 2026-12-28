import {
  type Credentials,
  loginInput,
  loginOutput,
  parseLoginMessage
} from "@/shared/login-bridge";

export type LoginWindow = Pick<
  IINA.API.StandaloneWindow,
  "loadFile" | "open" | "close" | "setProperty"
> & {
  // Exported by IINA 1.5.2; not yet in the published type definitions.
  isOpen?(): boolean;
  onMessage(name: string, receive: (value: unknown) => void): void;
  postMessage(name: string, payload: { id: number }): void;
};

function handleLoginMessage(
  window: LoginWindow,
  id: number,
  payload: unknown,
  isOpen: (() => boolean | undefined) | undefined,
  settle: (credentials?: Credentials) => void
) {
  const message = parseLoginMessage(payload);

  if (!message) return;
  if (message.type === "ready") {
    window.postMessage(loginOutput, { id });
    return;
  }
  if (message.id !== id) return;
  if (message.type === "cancel") settle();
  else if (isOpen?.() !== false)
    settle({
      email: message.email,
      password: message.password,
      remember: message.remember
    });
}

export function createLoginPrompt(window: LoginWindow) {
  let promptId = 0;
  let finish: ((credentials?: Credentials) => void) | undefined;

  return {
    cancel: () => finish?.(),
    request(): Promise<Credentials | undefined> {
      finish?.();
      return new Promise((resolve, reject) => {
        const id = ++promptId;
        const isOpen =
          typeof window.isOpen === "function"
            ? () => window.isOpen?.()
            : undefined;
        let timer: ReturnType<typeof setInterval> | undefined;
        function settle(credentials?: Credentials) {
          if (finish !== settle) return;
          finish = undefined;
          if (timer !== undefined) clearInterval(timer);
          window.close();
          resolve(credentials);
        }
        finish = settle;
        try {
          window.loadFile("login/index.html");
          window.setProperty({ title: "LinguaLeo sign-in" });
          window.onMessage(loginInput, (payload) => {
            if (finish === settle)
              handleLoginMessage(window, id, payload, isOpen, settle);
          });
          window.open();
          if (isOpen && finish === settle) {
            timer = setInterval(() => {
              if (isOpen() === false) settle();
            }, 250);
          }
        } catch {
          finish = undefined;
          reject(new Error("Could not open local LinguaLeo sign-in."));
        }
      });
    }
  };
}
