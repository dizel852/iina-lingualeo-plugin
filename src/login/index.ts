import {
  type LoginMessage,
  loginInput,
  loginOutput
} from "../shared/login-bridge";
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
const submit = document.querySelector<HTMLButtonElement>("#submit");
const cancel = document.querySelector<HTMLButtonElement>("#cancel");

if (bridge && form && email && password && submit && cancel) {
  let id: number | undefined;
  bridge.onMessage(loginOutput, (value) => {
    if (typeof value?.id !== "number" || id !== undefined) return;
    id = value.id;
    submit.disabled = false;
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (id === undefined || submit.disabled) return;
    const credentials = { email: email.value, password: password.value };
    form.reset();
    submit.disabled = true;
    bridge.postMessage(loginInput, { type: "submit", id, ...credentials });
  });
  function close() {
    form?.reset();
    if (id !== undefined)
      bridge?.postMessage(loginInput, { type: "cancel", id });
  }
  cancel.addEventListener("click", close);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") close();
  });
  bridge.postMessage(loginInput, { type: "ready" });
}
