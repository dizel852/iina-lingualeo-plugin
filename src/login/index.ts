import {
  type LoginMessage,
  loginInput,
  loginOutput
} from "@/shared/login-bridge";
import "./style.css";

const bridge = (
  window as Window & {
    iina?: {
      onMessage(name: string, receive: (value: { id?: unknown }) => void): void;
      postMessage(name: string, value: LoginMessage): void;
    };
  }
).iina;
const form = document.querySelector<HTMLFormElement>("#login");
const email = document.querySelector<HTMLInputElement>("#email");
const password = document.querySelector<HTMLInputElement>("#password");
const remember = document.querySelector<HTMLInputElement>("#remember");
const submit = document.querySelector<HTMLButtonElement>("#submit");
const cancel = document.querySelector<HTMLButtonElement>("#cancel");

if (bridge && form && email && password && remember && submit && cancel) {
  let id: number | undefined;

  const handlePromptId = (value: { id?: unknown }) => {
    if (typeof value?.id !== "number" || id !== undefined) return;
    id = value.id;
    submit.disabled = false;
  };

  const submitCredentials = (event: SubmitEvent) => {
    event.preventDefault();
    if (id === undefined || submit.disabled) return;
    const credentials = {
      email: email.value,
      password: password.value,
      remember: remember.checked
    };
    form.reset();
    submit.disabled = true;
    bridge.postMessage(loginInput, { type: "submit", id, ...credentials });
  };

  const cancelLogin = () => {
    form.reset();
    if (id !== undefined)
      bridge.postMessage(loginInput, { type: "cancel", id });
  };

  function cancelOnEscape(event: KeyboardEvent) {
    if (event.key === "Escape") cancelLogin();
  }

  bridge.onMessage(loginOutput, handlePromptId);
  form.addEventListener("submit", submitCredentials);
  cancel.addEventListener("click", cancelLogin);
  document.addEventListener("keydown", cancelOnEscape);
  bridge.postMessage(loginInput, { type: "ready" });
}
