// The Settings WebView has a callback-based bridge, unlike the player API.
declare const iina: {
  preferences: {
    get(key: string, callback: (value: unknown) => void): void;
    set(key: string, value: boolean | number): void;
  };
};

const { preferences } = iina;
const enabled = document.querySelector<HTMLInputElement>("#lookup-enabled")!;
const options = document.querySelector<HTMLFieldSetElement>("#lookup-options")!;
const wordSetId = document.querySelector<HTMLInputElement>("#word-set-id")!;
const wordSetError = document.querySelector("#word-set-error")!;
let savedWordSetId = 0;

function loadEnabled(value: unknown) {
  // IINA's Swift bridge can serialize stored booleans as 0 or 1.
  enabled.checked = value === true || value === 1;
  options.disabled = !enabled.checked;
  enabled.disabled = false;
}

function saveEnabled() {
  options.disabled = !enabled.checked;
  preferences.set("enabled", enabled.checked);
}

function loadWordSetId(value: unknown) {
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) {
    savedWordSetId = value;
  }
  wordSetId.value = String(savedWordSetId);
  wordSetId.disabled = false;
}

function saveWordSetId() {
  const digits = wordSetId.value.trim();
  const id = Number(digits);

  // Bypass IINA's data-pref-key binding, which would parse and save partial IDs.
  if (!/^\d+$/.test(digits) || !Number.isSafeInteger(id)) {
    wordSetId.value = String(savedWordSetId);
    wordSetError.textContent =
      "Enter a whole number from 0 to 9,007,199,254,740,991. The previous value was kept.";
    return;
  }

  savedWordSetId = id;
  wordSetId.value = String(id);
  preferences.set("wordSetId", id);
  clearWordSetError();
}

function clearWordSetError() {
  wordSetError.textContent = "";
}

enabled.addEventListener("change", saveEnabled);
wordSetId.addEventListener("change", saveWordSetId);
wordSetId.addEventListener("input", clearWordSetError);
preferences.get("enabled", loadEnabled);
preferences.get("wordSetId", loadWordSetId);

export {};
