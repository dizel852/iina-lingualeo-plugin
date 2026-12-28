import { afterEach, expect, it, vi } from "vitest";

async function openPreferences() {
  vi.resetModules();
  const enabled = Object.assign(new EventTarget(), {
    checked: false,
    disabled: true
  });
  const options = { disabled: true };
  const wordSetId = Object.assign(new EventTarget(), {
    value: "",
    disabled: true
  });
  const error = { textContent: "" };
  const elements = new Map<string, object>([
    ["lookup-enabled", enabled],
    ["lookup-options", options],
    ["word-set-id", wordSetId],
    ["word-set-error", error]
  ]);
  const reads = new Map<string, (value: unknown) => void>();
  const set = vi.fn();

  vi.stubGlobal("document", {
    querySelector: (selector: string) => elements.get(selector.slice(1)) ?? null
  });
  vi.stubGlobal("iina", {
    preferences: {
      get: (key: string, callback: (value: unknown) => void) =>
        reads.set(key, callback),
      set
    }
  });

  await import("@/preferences/index");
  return { enabled, options, wordSetId, error, reads, set };
}

afterEach(() => vi.unstubAllGlobals());

it.each([false, 0, true, 1])(
  "loads the saved lookup state %s and gates dependent preferences",
  async function gatesDependentPreferences(value) {
    const { enabled, options, reads, set } = await openPreferences();

    expect(enabled.disabled).toBe(true);
    expect(options.disabled).toBe(true);
    reads.get("enabled")?.(value);
    expect(enabled.disabled).toBe(false);
    expect(enabled.checked).toBe(Boolean(value));
    expect(options.disabled).toBe(!value);
    expect(set).not.toHaveBeenCalled();

    enabled.checked = !enabled.checked;
    enabled.dispatchEvent(new Event("change"));
    expect(options.disabled).toBe(Boolean(value));
    expect(set).toHaveBeenCalledExactlyOnceWith("enabled", !value);
  }
);

it("keeps the previous word set when an edit is not a nonnegative decimal integer", async function rejectsInvalidId() {
  const { wordSetId, error, reads, set } = await openPreferences();

  reads.get("enabled")?.(true);
  reads.get("wordSetId")?.(42);
  expect(wordSetId.value).toBe("42");
  for (const invalidId of ["", "1e3", "2.5", "-1", "9007199254740992"]) {
    wordSetId.value = invalidId;
    wordSetId.dispatchEvent(new Event("change"));
    expect(wordSetId.value).toBe("42");
    expect(error.textContent).not.toBe("");
  }
  expect(set).not.toHaveBeenCalled();

  wordSetId.value = "0";
  wordSetId.dispatchEvent(new Event("change"));
  expect(set).toHaveBeenCalledExactlyOnceWith("wordSetId", 0);
  expect(error.textContent).toBe("");
});
