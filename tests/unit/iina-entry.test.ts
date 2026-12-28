import { afterEach, expect, test, vi } from "vitest";

import fixtures from "../fixtures/lingualeo.json";
import { decodeMainMessage } from "@/shared/bridge";
import { loginInput } from "@/shared/login-bridge";

const handlers = new Map<string, (payload?: unknown) => void>();
const on = (name: string, handler: (payload?: unknown) => void) => {
  handlers.set(name, handler);
};
const emit = (name: string, payload?: unknown) => handlers.get(name)?.(payload);
const credentials = {
  email: "fixture@example.invalid",
  password: "private-fixture-password",
  remember: false
};

function mockLoginWindow() {
  return {
    loadFile: vi.fn(),
    setProperty: vi.fn(),
    open: vi.fn(),
    close: vi.fn(),
    isOpen: () => true,
    onMessage: on,
    postMessage: vi.fn()
  };
}

function readyLoginWindow(loginWindow: ReturnType<typeof mockLoginWindow>) {
  emit(loginInput, { type: "ready" });
  return loginWindow.postMessage.mock.lastCall?.[1].id;
}

function nativeReply(body: unknown) {
  return { statusCode: 200, text: JSON.stringify(body) };
}

afterEach(() => {
  handlers.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

test("IINA waits for the overlay, only reads while active, and disposes polling when closed", async () => {
  vi.useFakeTimers();
  const overlay = {
    loadFile: vi.fn(),
    show: vi.fn(),
    hide: vi.fn(),
    setClickable: vi.fn(),
    postMessage: vi.fn(),
    onMessage: on
  };
  const getString = vi.fn((name: string) =>
    name === "sid" ? "1" : "How are you?"
  );
  const log = vi.fn();
  let paused = false;
  const pause = vi.fn(() => {
    paused = true;
  });
  const resume = vi.fn(() => {
    paused = false;
  });
  let pauseOnHover = false;
  const getPreference = vi.fn(
    (key: string) =>
      key === "enabled" || (key === "pauseOnHover" && pauseOnHover)
  );
  const item = { selected: false };
  vi.stubGlobal("iina", {
    overlay,
    input: { onKeyDown: vi.fn() },
    mpv: {
      getString,
      getFlag: (key: string) =>
        key === "pause" ? paused : key === "sub-visibility",
      set: vi.fn()
    },
    core: { window: { loaded: false }, status: { idle: false }, pause, resume },
    event: { on },
    preferences: { get: getPreference },
    menu: { item: () => item, addItem: vi.fn() },
    console: { log }
  });
  await import("@/main/index");
  expect(overlay.loadFile).not.toHaveBeenCalled();
  emit("iina.window-loaded");
  expect(overlay.loadFile).toHaveBeenCalledExactlyOnceWith(
    "overlay/index.html"
  );
  emit("iina.file-loaded");
  emit("iina.plugin-overlay-loaded");
  expect(decodeMainMessage(overlay.postMessage.mock.lastCall?.[1])).toEqual({
    type: "hello"
  });
  vi.advanceTimersByTime(500);
  expect(getString).not.toHaveBeenCalled();
  emit("phase2-overlay", { type: "ready" });
  await vi.advanceTimersByTimeAsync(250);
  expect(getString).toHaveBeenCalledWith("sub-text");
  expect(vi.getTimerCount()).toBe(1);
  const messages = overlay.postMessage.mock.calls.flatMap(
    ([, payload]) => decodeMainMessage(payload) ?? []
  );
  const cue = messages.flatMap((message) =>
    message.type === "cue" && message.cue ? [message.cue] : []
  )[0];
  expect(cue?.text).toBe("How are you?");
  emit("phase2-overlay", { type: "rendered", cueId: cue?.id });
  expect(log).toHaveBeenCalledWith("LinguaLeo overlay loaded.");
  emit("phase2-overlay", { type: "hover", inside: true });
  expect(pause).not.toHaveBeenCalled();
  pauseOnHover = true;
  emit("iina.window-main.changed", true);
  emit("phase2-overlay", { type: "hover", inside: true });
  expect(pause).toHaveBeenCalledTimes(1);
  emit("phase2-overlay", { type: "hover", inside: false });
  expect(resume).toHaveBeenCalledTimes(1);
  emit("mpv.end-file");
  expect(vi.getTimerCount()).toBe(0);
  emit("iina.file-loaded");
  expect(vi.getTimerCount()).toBe(1);
  getPreference.mockReturnValue(false);
  emit("iina.window-main.changed", true);
  expect(vi.getTimerCount()).toBe(0);
  getPreference.mockImplementation((key) => key === "enabled");
  emit("iina.window-main.changed", true);
  expect(vi.getTimerCount()).toBe(1);
  emit("iina.window-will-close");
  getString.mockClear();
  vi.advanceTimersByTime(500);
  expect(getString).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
  expect(overlay.setClickable).toHaveBeenLastCalledWith(false);
  expect(overlay.hide).toHaveBeenCalled();
});

test.each([false, true])(
  "render failure restores playback ownership and ignores stale work (already paused: %s)",
  async (alreadyPaused) => {
    vi.useFakeTimers();
    let paused = alreadyPaused;
    let visible = true;
    const preferences = new Map<string, boolean>([
      ["enabled", true],
      ["replacePrimary", true]
    ]);
    const overlay = {
      loadFile: vi.fn(),
      show: vi.fn(),
      hide: vi.fn(),
      setClickable: vi.fn(),
      postMessage: vi.fn(),
      onMessage: on
    };
    const getString = vi.fn((key: string) =>
      key === "sid" ? "1" : key === "sub-text" ? "How are you?" : null
    );
    const resume = vi.fn(() => {
      paused = false;
    });
    const loginWindow = mockLoginWindow();
    let finishLookup: (() => void) | undefined;
    const lookupReply = new Promise((resolve) => {
      finishLookup = () => resolve(nativeReply(fixtures.lookup));
    });
    const post = vi
      .fn()
      .mockResolvedValueOnce(nativeReply(fixtures.login))
      .mockReturnValueOnce(lookupReply);
    vi.stubGlobal("iina", {
      overlay,
      standaloneWindow: loginWindow,
      http: { post },
      input: { onKeyDown: vi.fn() },
      mpv: {
        getString,
        getFlag: (key: string) =>
          key === "pause" ? paused : key === "sub-visibility" && visible,
        set: (_key: string, value: boolean) => {
          visible = value;
        }
      },
      core: {
        window: { loaded: true },
        status: { idle: false },
        pause: () => {
          paused = true;
        },
        resume
      },
      event: { on },
      preferences: {
        get: (key: string) => preferences.get(key),
        set: (key: string, value: boolean) => preferences.set(key, value),
        sync: vi.fn()
      },
      menu: { item: () => ({ selected: false }), addItem: vi.fn() },
      console: { log: vi.fn() }
    });
    const lastMessage = () =>
      decodeMainMessage(overlay.postMessage.mock.lastCall?.[1]);
    await import("@/main/index");
    emit("iina.plugin-overlay-loaded");
    emit("phase2-overlay", { type: "ready" });
    const message = lastMessage();

    if (message?.type !== "cue" || !message.cue)
      throw new Error("Expected a rendered cue.");
    const cueId = message.cue.id;
    emit("phase2-overlay", { type: "rendered", cueId });
    expect(visible).toBe(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(overlay.setClickable).toHaveBeenLastCalledWith(true);
    expect(vi.getTimerCount()).toBe(1);
    emit("phase2-overlay", {
      type: "select-expression",
      cueId,
      start: 0,
      end: 11
    });
    emit("phase2-overlay", { type: "sign-in", cueId, start: 0, end: 11 });
    emit(loginInput, {
      type: "submit",
      id: readyLoginWindow(loginWindow),
      ...credentials
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(lastMessage()).toMatchObject({
      type: "lookup",
      state: { type: "loading" }
    });
    expect(paused).toBe(true);

    // Fail before the pending lookup publishes its result.
    emit("phase2-overlay", { type: "overlay-failed" });
    finishLookup?.();
    expect(preferences.get("enabled")).toBe(false);
    expect(visible).toBe(true);
    expect(paused).toBe(alreadyPaused);
    expect(resume).toHaveBeenCalledTimes(alreadyPaused ? 0 : 1);
    expect(overlay.hide).toHaveBeenCalledOnce();
    expect(overlay.setClickable).toHaveBeenLastCalledWith(false);

    overlay.postMessage.mockClear();
    getString.mockClear();
    emit("phase2-overlay", { type: "ready" });
    emit("phase2-overlay", { type: "rendered", cueId });
    await vi.advanceTimersByTimeAsync(250);
    expect(vi.getTimerCount()).toBe(0);
    expect(preferences.get("enabled")).toBe(false);
    expect(overlay.loadFile).toHaveBeenCalledOnce();
    expect(getString).not.toHaveBeenCalled();
    expect(overlay.postMessage).not.toHaveBeenCalled();
    expect(visible).toBe(true);

    preferences.set("enabled", true);
    emit("iina.window-main.changed", true);
    emit("phase2-overlay", { type: "ready" });
    emit("phase2-overlay", { type: "rendered", cueId });
    await vi.advanceTimersByTimeAsync(250);
    expect(overlay.loadFile).toHaveBeenCalledTimes(2);
    expect(getString).not.toHaveBeenCalled();
    expect(overlay.postMessage).not.toHaveBeenCalled();
    expect(overlay.setClickable).toHaveBeenLastCalledWith(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(visible).toBe(true);

    emit("iina.plugin-overlay-loaded");
    emit("phase2-overlay", { type: "ready" });
    const reloaded = lastMessage();

    if (reloaded?.type !== "cue" || !reloaded.cue)
      throw new Error("Expected a new cue after reload.");
    expect(reloaded.cue.id).not.toBe(cueId);
    emit("phase2-overlay", { type: "rendered", cueId });
    expect(visible).toBe(true);
    emit("phase2-overlay", { type: "rendered", cueId: reloaded.cue.id });
    expect(visible).toBe(false);
  }
);

test.each(["seek completion", "disabling via preferences"])(
  "a post failure during %s restores native subtitles and allows a fresh overlay",
  async function restoresOverlayAfterPostFailure(trigger) {
    vi.useFakeTimers();
    let text = "First cue";
    let visible = true;
    const preferences = new Map([
      ["enabled", true],
      ["replacePrimary", true]
    ]);
    const overlay = {
      loadFile: vi.fn(),
      show: vi.fn(),
      hide: vi.fn(),
      setClickable: vi.fn(),
      postMessage: vi.fn(),
      onMessage: on
    };
    const set = vi.fn((key: string, value: boolean) => {
      if (key === "sub-visibility") visible = value;
    });
    const resume = vi.fn();
    vi.stubGlobal("iina", {
      overlay,
      input: { onKeyDown: vi.fn() },
      mpv: {
        getString: (key: string) =>
          key === "sid" ? "1" : key === "sub-text" ? text : null,
        getFlag: (key: string) =>
          key === "pause" || (key === "sub-visibility" && visible),
        set
      },
      core: { window: { loaded: true }, status: { idle: false }, resume },
      event: { on },
      preferences: {
        get: (key: string) => preferences.get(key),
        set: (key: string, value: boolean) => preferences.set(key, value),
        sync: vi.fn()
      },
      menu: { item: () => ({ selected: false }), addItem: vi.fn() },
      console: { log: vi.fn() }
    });
    function postedCue() {
      const message = decodeMainMessage(overlay.postMessage.mock.lastCall?.[1]);

      if (message?.type !== "cue" || !message.cue)
        throw new Error("Expected a subtitle cue.");
      return message.cue;
    }

    await import("@/main/index");
    emit("iina.plugin-overlay-loaded");
    emit("phase2-overlay", { type: "ready" });
    const originalCue = postedCue();
    emit("phase2-overlay", { type: "rendered", cueId: originalCue.id });
    await vi.advanceTimersByTimeAsync(0);
    expect(visible).toBe(false);
    expect(overlay.setClickable).toHaveBeenLastCalledWith(true);
    expect(vi.getTimerCount()).toBe(1);

    const seeking = trigger === "seek completion";

    if (seeking) emit("mpv.seek");
    else preferences.set("enabled", false);
    text = "Next cue";
    overlay.postMessage.mockImplementationOnce(() => {
      throw new Error("Could not publish the overlay update.");
    });
    emit(seeking ? "mpv.playback-restart" : "iina.window-main.changed", true);
    const failed = decodeMainMessage(overlay.postMessage.mock.lastCall?.[1]);
    expect(failed).toMatchObject(
      seeking
        ? { type: "cue", cue: { text: "Next cue" } }
        : { type: "lookup", state: { type: "idle" } }
    );
    const staleCueId = failed?.type === "cue" ? failed.cue?.id : originalCue.id;
    expect(preferences.get("enabled")).toBe(false);
    expect(overlay.hide).toHaveBeenCalledOnce();
    expect(overlay.setClickable).toHaveBeenLastCalledWith(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(visible).toBe(true);
    expect(set.mock.calls).toEqual([
      ["sub-visibility", false],
      ["sub-visibility", true]
    ]);
    expect(resume).not.toHaveBeenCalled();

    preferences.set("enabled", true);
    emit("iina.window-main.changed", true);
    emit("iina.plugin-overlay-loaded");
    emit("phase2-overlay", { type: "ready" });
    const reloadedCue = postedCue();
    expect(reloadedCue.text).toBe("Next cue");
    expect(reloadedCue.id).not.toBe(staleCueId);
    emit("phase2-overlay", { type: "rendered", cueId: staleCueId });
    expect(visible).toBe(true);
    emit("phase2-overlay", { type: "rendered", cueId: reloadedCue.id });
    await vi.advanceTimersByTimeAsync(0);
    expect(visible).toBe(false);
    expect(overlay.setClickable).toHaveBeenLastCalledWith(true);
    expect(vi.getTimerCount()).toBe(1);
  }
);

test("a cue post failure on file load leaves user-hidden primary subtitles alone", async () => {
  vi.useFakeTimers();
  const overlay = {
    loadFile: vi.fn(),
    show: vi.fn(),
    hide: vi.fn(),
    setClickable: vi.fn(),
    postMessage: vi.fn(),
    onMessage: on
  };
  const set = vi.fn();
  const getPreference = vi.fn(
    (key: string) => key === "enabled" || key === "replacePrimary"
  );
  const setPreference = vi.fn();
  vi.stubGlobal("iina", {
    overlay,
    input: { onKeyDown: vi.fn() },
    mpv: {
      getString: (key: string) => (key === "sid" ? "1" : null),
      getFlag: () => false,
      set
    },
    core: { window: { loaded: true }, status: { idle: false } },
    event: { on },
    preferences: { get: getPreference, set: setPreference, sync: vi.fn() },
    menu: { item: () => ({ selected: false }), addItem: vi.fn() },
    console: { log: vi.fn() }
  });
  await import("@/main/index");
  emit("iina.plugin-overlay-loaded");
  emit("phase2-overlay", { type: "ready" });
  await vi.advanceTimersByTimeAsync(0);
  expect(vi.getTimerCount()).toBe(1);
  overlay.postMessage.mockImplementation((_name, payload) => {
    if (decodeMainMessage(payload)?.type === "cue")
      throw new Error("Could not publish the cleared cue.");
  });
  getPreference.mockClear();
  emit("iina.file-loaded");
  expect(decodeMainMessage(overlay.postMessage.mock.lastCall?.[1])).toEqual({
    type: "cue",
    cue: null
  });
  expect(set).not.toHaveBeenCalled();
  expect(setPreference).toHaveBeenCalledExactlyOnceWith("enabled", false);
  expect(getPreference).not.toHaveBeenCalled();
  expect(overlay.hide).toHaveBeenCalledOnce();
  expect(overlay.setClickable).toHaveBeenLastCalledWith(false);
  expect(vi.getTimerCount()).toBe(0);
});

test("V hides the overlay-owned primary without flashing native subtitles and the next V brings it back", async () => {
  vi.useFakeTimers();
  let visible = true;
  const set = vi.fn((_key: string, value: boolean) => {
    visible = value;
  });
  const bindings = { v: { action: "cycle sub-visibility" } };
  const onKeyDown = vi.fn<IINA.API.Input["onKeyDown"]>();
  const postMessage = vi.fn();
  const hide = vi.fn();
  vi.stubGlobal("iina", {
    overlay: {
      loadFile: vi.fn(),
      show: vi.fn(),
      hide,
      setClickable: vi.fn(),
      onMessage: on,
      postMessage
    },
    input: { onKeyDown, PRIORITY_HIGH: 100, getAllKeyBindings: () => bindings },
    mpv: {
      getString: (key: string) =>
        key === "sid" ? "1" : key === "sub-text" ? "How are you?" : null,
      getFlag: (key: string) => key === "sub-visibility" && visible,
      set
    },
    core: { window: { loaded: true }, status: { idle: false } },
    event: { on },
    preferences: { get: () => true, set: vi.fn(), sync: vi.fn() },
    menu: { item: () => ({ selected: false }), addItem: vi.fn() },
    console: { log: vi.fn() }
  });
  const lastMessage = () => decodeMainMessage(postMessage.mock.lastCall?.[1]);
  const acknowledgeCue = () => {
    const message = lastMessage();
    expect(message).toMatchObject({
      type: "cue",
      cue: { text: "How are you?" }
    });
    if (message?.type === "cue")
      emit("phase2-overlay", { type: "rendered", cueId: message.cue?.id });
  };
  const pressV = (isRepeat = false) => {
    if (onKeyDown.mock.lastCall?.[1]({ x: 0, y: 0, isRepeat })) return true;
    if (bindings.v.action === "cycle sub-visibility") {
      visible = !visible;
      emit("mpv.sub-visibility.changed", visible);
    }
    return false;
  };

  await import("@/main/index");
  expect(onKeyDown).toHaveBeenCalledExactlyOnceWith(
    "v",
    expect.any(Function),
    100
  );
  emit("iina.plugin-overlay-loaded");
  emit("phase2-overlay", { type: "ready" });
  acknowledgeCue();
  pressV();
  expect(visible).toBe(false);
  expect(lastMessage()).toEqual({ type: "cue", cue: null });
  expect(pressV(true)).toBe(true);
  expect(set).toHaveBeenCalledExactlyOnceWith("sub-visibility", false);

  expect(pressV()).toBe(false);
  acknowledgeCue();
  expect(visible).toBe(false);
  expect(set).toHaveBeenCalledTimes(2);
  bindings.v.action = "cycle pause";
  expect(pressV()).toBe(false);

  bindings.v.action = "cycle sub-visibility";
  postMessage.mockImplementationOnce(() => {
    throw new Error("Could not publish the cleared cue.");
  });
  expect(pressV()).toBe(true);
  expect(pressV(true)).toBe(true);
  expect(hide).toHaveBeenCalledOnce();
  expect(visible).toBe(false);
});

async function startAccountOverlay(storage?: { utils: object; file: object }) {
  vi.useFakeTimers();
  const overlayPost = vi.fn();
  const loginWindow = mockLoginWindow();
  const log = vi.fn();
  const post = vi.fn();
  const osd = vi.fn();
  let subtitle = "How are you?";
  let paused = false;
  const pause = vi.fn(() => {
    paused = true;
  });
  const addItem =
    vi.fn<
      (item: { title: string; enabled: boolean; action: () => void }) => void
    >();
  vi.stubGlobal("iina", {
    ...storage,
    overlay: {
      loadFile: vi.fn(),
      show: vi.fn(),
      hide: vi.fn(),
      setClickable: vi.fn(),
      onMessage: on,
      postMessage: overlayPost
    },
    standaloneWindow: loginWindow,
    http: { post },
    input: { onKeyDown: vi.fn() },
    mpv: {
      getString: (key: string) =>
        key === "sid" ? "1" : key === "sub-text" ? subtitle : undefined,
      getFlag: (key: string) =>
        key === "pause" ? paused : key === "sub-visibility",
      set: vi.fn()
    },
    core: {
      window: { loaded: true },
      status: { idle: false },
      pause,
      resume: () => {
        paused = false;
      },
      osd
    },
    preferences: {
      get: (key: string) => key === "enabled" || key === "pauseOnLookup"
    },
    event: { on },
    console: { log },
    menu: {
      item: (
        title: string,
        action: () => void,
        options?: { enabled?: boolean }
      ) => ({
        title,
        action,
        enabled: options?.enabled ?? true,
        selected: false
      }),
      addItem
    }
  });
  await import("@/main/index");
  emit("iina.plugin-overlay-loaded");
  emit("phase2-overlay", { type: "ready" });
  const messages = () =>
    overlayPost.mock.calls.flatMap(
      ([, payload]) => decodeMainMessage(payload) ?? []
    );
  const cue = messages().flatMap((message) =>
    message.type === "cue" && message.cue ? [message.cue] : []
  )[0];

  if (!cue) throw new Error("Expected an interactive cue.");
  const accountItem = addItem.mock.calls.find(
    ([item]) => item.title === "Sign out of LinguaLeo plugin"
  )?.[0];

  if (!accountItem) throw new Error("Expected a Plugin menu account item.");
  return {
    loginWindow,
    log,
    post,
    messages,
    osd,
    accountItem,
    pause,
    resumePlayback() {
      paused = false;
      emit("mpv.pause.changed", false);
    },
    setSubtitle(text: string) {
      subtitle = text;
    },
    selection: { type: "select-expression", cueId: cue.id, start: 0, end: 11 },
    signIn: { type: "sign-in", cueId: cue.id, start: 0, end: 11 }
  };
}

async function signInForReadOnlyLookup() {
  const {
    loginWindow,
    log,
    post,
    messages,
    selection,
    signIn,
    accountItem,
    osd
  } = await startAccountOverlay();
  expect(accountItem.enabled).toBe(false);
  post
    .mockResolvedValueOnce(nativeReply(fixtures.login))
    .mockResolvedValueOnce(nativeReply(fixtures.lookup));
  expect(post).not.toHaveBeenCalled();
  emit("phase2-overlay", selection);
  expect(messages()).toContainEqual(
    expect.objectContaining({
      type: "lookup",
      state: expect.objectContaining({
        type: "sign-in-required",
        message: "Sign in before looking up a subtitle."
      })
    })
  );
  expect(post).not.toHaveBeenCalled();
  emit("phase2-overlay", { ...signIn, ...credentials });
  emit("phase2-overlay", { ...signIn, end: 3 });
  expect(loginWindow.loadFile).not.toHaveBeenCalled();
  emit("phase2-overlay", signIn);
  expect(loginWindow.loadFile).toHaveBeenCalledExactlyOnceWith(
    "login/index.html"
  );
  expect(post).not.toHaveBeenCalled();
  expect(accountItem).toMatchObject({
    title: "Cancel LinguaLeo sign-in",
    enabled: true
  });
  const canceledId = readyLoginWindow(loginWindow);
  emit(loginInput, { type: "cancel", id: canceledId });
  await vi.advanceTimersByTimeAsync(0);
  expect(post).not.toHaveBeenCalled();

  emit("phase2-overlay", signIn);
  const id = readyLoginWindow(loginWindow);
  emit(loginInput, { type: "submit", id: canceledId, ...credentials });
  expect(post).not.toHaveBeenCalled();
  emit(loginInput, { type: "submit", id, ...credentials });
  await vi.advanceTimersByTimeAsync(0);
  expect(messages()).toContainEqual({
    type: "session",
    state: "signed-in"
  });
  expect(post).toHaveBeenCalledTimes(2);
  expect(messages()).toContainEqual(
    expect.objectContaining({
      type: "lookup",
      state: expect.objectContaining({ type: "result", saveUnavailable: true })
    })
  );
  expect(accountItem).toMatchObject({
    title: "Sign out of LinguaLeo plugin",
    enabled: true
  });
  accountItem.action();
  expect(osd).toHaveBeenCalledExactlyOnceWith("Signed out of LinguaLeo plugin");
  expect(accountItem.enabled).toBe(false);
  expect(messages().slice(-2)).toEqual([
    { type: "lookup", state: { type: "idle" } },
    { type: "session", state: "signed-out" }
  ]);
  emit("phase2-overlay", selection);
  expect(messages().at(-1)).toMatchObject({
    type: "lookup",
    state: { type: "sign-in-required" }
  });
  expect(post.mock.calls.map(([url]) => url)).toEqual([
    "https://lingualeo.com/api/auth",
    "https://api.lingualeo.com/gettranslates"
  ]);
  expect(
    JSON.stringify([
      messages(),
      loginWindow.postMessage.mock.calls,
      log.mock.calls
    ])
  ).not.toMatch(/private-fixture-password|fixture@example|synthetic-refresh/);
  expect(log).toHaveBeenCalledWith("LinguaLeo login: HTTP 200");
  expect(log).toHaveBeenCalledWith("LinguaLeo lookup: HTTP 200");
}

test(
  "the overlay stays offline until explicit sign-in submission, then supports read-only lookup",
  signInForReadOnlyLookup
);

test("an opted-in login survives restart but cannot be restored after sign-out even if Keychain cleanup fails", async () => {
  let keychain = "";
  let consent: string | undefined;
  const storage = {
    utils: {
      keychainRead: () => keychain || false,
      keychainWrite: vi.fn(
        (_service: string, _account: string, value: string) => {
          keychain = value;
          return true;
        }
      )
    },
    file: {
      exists: () => consent !== undefined,
      read: () => consent,
      write: (_path: string, value: string) => {
        consent = value;
      }
    }
  };
  const first = await startAccountOverlay(storage);
  first.post.mockResolvedValueOnce(nativeReply(fixtures.login));
  emit("phase2-overlay", first.selection);
  emit("phase2-overlay", first.signIn);
  emit(loginInput, {
    type: "submit",
    id: readyLoginWindow(first.loginWindow),
    ...credentials,
    remember: true
  });
  await vi.advanceTimersByTimeAsync(0);
  expect(first.messages()).toContainEqual({
    type: "session",
    state: "signed-in"
  });
  emit("iina.window-will-close");
  vi.resetModules();

  const reopened = await startAccountOverlay(storage);
  expect(reopened.messages()).toContainEqual({
    type: "session",
    state: "signed-in"
  });
  expect(reopened.post).not.toHaveBeenCalled();
  expect(consent).not.toContain("synthetic-refresh");
  storage.utils.keychainWrite.mockReturnValue(false);
  reopened.accountItem.action();
  expect(keychain).toContain("synthetic-refresh");
  emit("iina.window-will-close");
  vi.resetModules();

  const signedOut = await startAccountOverlay(storage);
  emit("phase2-overlay", signedOut.selection);
  expect(signedOut.messages().at(-1)).toMatchObject({
    type: "lookup",
    state: { type: "sign-in-required" }
  });
  expect(signedOut.post).not.toHaveBeenCalled();
});

test("failed Keychain writes leave the current window signed in without saving the session", async () => {
  let consent: string | undefined;
  const storage = {
    utils: { keychainRead: () => false, keychainWrite: () => false },
    file: {
      exists: () => consent !== undefined,
      read: () => consent,
      write: (_path: string, value: string) => {
        consent = value;
      }
    }
  };
  const window = await startAccountOverlay(storage);
  window.post.mockResolvedValueOnce(nativeReply(fixtures.login));
  emit("phase2-overlay", window.selection);
  emit("phase2-overlay", window.signIn);
  emit(loginInput, {
    type: "submit",
    id: readyLoginWindow(window.loginWindow),
    ...credentials,
    remember: true
  });
  await vi.advanceTimersByTimeAsync(0);
  expect(window.messages()).toContainEqual({
    type: "session",
    state: "signed-in"
  });
  expect(window.osd).toHaveBeenCalledWith(
    expect.stringContaining("this window only")
  );
  emit("iina.window-will-close");
  vi.resetModules();
  const reopened = await startAccountOverlay(storage);
  expect(reopened.messages()).toContainEqual({
    type: "session",
    state: "signed-out"
  });
  expect(reopened.post).not.toHaveBeenCalled();
});

test.each(["cue changes", "popup is dismissed", "selection changes"])(
  "sign-in succeeds without starting a stale lookup if the %s",
  async (change) => {
    const { loginWindow, messages, post, selection, setSubtitle, signIn } =
      await startAccountOverlay();
    post.mockResolvedValueOnce(nativeReply(fixtures.login));
    emit("phase2-overlay", selection);
    emit("phase2-overlay", signIn);
    const id = readyLoginWindow(loginWindow);

    if (change === "cue changes") setSubtitle("New subtitle");
    else if (change === "popup is dismissed")
      emit("phase2-overlay", { type: "close-lookup" });
    else emit("phase2-overlay", { ...selection, end: 3 });

    emit(loginInput, { type: "submit", id, ...credentials });
    await vi.advanceTimersByTimeAsync(0);
    expect(post.mock.calls.map(([url]) => url)).toEqual([
      "https://lingualeo.com/api/auth"
    ]);
    expect(messages()).toContainEqual({ type: "session", state: "signed-in" });
    expect(
      messages()
        .filter((message) => message.type === "lookup")
        .at(-1)
    ).toEqual({ type: "lookup", state: { type: "idle" } });
  }
);

test("the lookup resumed by sign-in respects Play and discards its reply if the cue moves on", async () => {
  const {
    loginWindow,
    messages,
    pause,
    post,
    resumePlayback,
    selection,
    setSubtitle,
    signIn
  } = await startAccountOverlay();
  let finishLookup: (() => void) | undefined;
  const pending = new Promise((resolve) => {
    finishLookup = () => resolve(nativeReply(fixtures.lookup));
  });
  post
    .mockResolvedValueOnce(nativeReply(fixtures.login))
    .mockReturnValueOnce(pending);
  emit("phase2-overlay", selection);
  expect(pause).toHaveBeenCalledOnce();
  emit("phase2-overlay", signIn);
  resumePlayback();
  emit(loginInput, {
    type: "submit",
    id: readyLoginWindow(loginWindow),
    ...credentials
  });
  await vi.advanceTimersByTimeAsync(0);
  expect(post).toHaveBeenCalledTimes(2);
  expect(pause).toHaveBeenCalledOnce();

  setSubtitle("New subtitle");
  finishLookup?.();
  await vi.advanceTimersByTimeAsync(0);
  expect(
    messages()
      .filter((message) => message.type === "lookup")
      .at(-1)
  ).toEqual({ type: "lookup", state: { type: "idle" } });
  expect(messages()).not.toContainEqual(
    expect.objectContaining({
      type: "lookup",
      state: expect.objectContaining({ type: "result" })
    })
  );
});

test("failed sign-in keeps the current selection available to retry", async () => {
  const { loginWindow, messages, post, selection, signIn } =
    await startAccountOverlay();
  post
    .mockResolvedValueOnce({ statusCode: 401, text: "" })
    .mockResolvedValueOnce(nativeReply(fixtures.login))
    .mockResolvedValueOnce(nativeReply(fixtures.lookup));
  emit("phase2-overlay", selection);

  function submitSignIn() {
    emit("phase2-overlay", signIn);
    emit(loginInput, {
      type: "submit",
      id: readyLoginWindow(loginWindow),
      ...credentials
    });
  }

  submitSignIn();
  await vi.advanceTimersByTimeAsync(0);
  expect(post).toHaveBeenCalledTimes(1);
  expect(messages().at(-1)).toMatchObject({
    type: "lookup",
    state: {
      type: "sign-in-required",
      expression: "How are you",
      message: "Check your sign-in and try again."
    }
  });
  submitSignIn();
  await vi.advanceTimersByTimeAsync(0);
  expect(messages().at(-1)).toMatchObject({
    type: "lookup",
    state: { type: "result", expression: "How are you" }
  });
});

test("canceling pending sign-in from the Plugin menu discards a late login reply", async () => {
  const { accountItem, loginWindow, messages, osd, post, selection, signIn } =
    await startAccountOverlay();
  let finishLogin: (() => void) | undefined;
  const pending = new Promise((resolve) => {
    finishLogin = () => resolve(nativeReply(fixtures.login));
  });
  post.mockReturnValueOnce(pending);
  emit("phase2-overlay", selection);
  emit("phase2-overlay", signIn);
  emit(loginInput, {
    type: "submit",
    id: readyLoginWindow(loginWindow),
    ...credentials
  });
  await vi.advanceTimersByTimeAsync(0);
  expect(post).toHaveBeenCalledTimes(1);

  accountItem.action();
  finishLogin?.();
  await vi.advanceTimersByTimeAsync(0);
  expect(post).toHaveBeenCalledTimes(1);
  expect(osd).not.toHaveBeenCalled();
  expect(messages().at(-1)).toEqual({ type: "session", state: "signed-out" });
  emit("phase2-overlay", selection);
  expect(messages().at(-1)).toMatchObject({
    type: "lookup",
    state: { type: "sign-in-required" }
  });
});

test("opening the Plugin menu reflects session expiry without a lookup", async () => {
  const { accountItem, loginWindow, post, selection, signIn } =
    await startAccountOverlay();
  post
    .mockResolvedValueOnce(nativeReply(fixtures.login))
    .mockResolvedValueOnce(nativeReply(fixtures.lookup));
  emit("phase2-overlay", selection);
  emit("phase2-overlay", signIn);
  emit(loginInput, {
    type: "submit",
    id: readyLoginWindow(loginWindow),
    ...credentials
  });
  await vi.advanceTimersByTimeAsync(0);
  expect(accountItem.enabled).toBe(true);

  vi.setSystemTime(fixtures.login.expiredAt * 1000);
  emit("iina.menu-update");
  expect(accountItem.enabled).toBe(false);
  expect(post).toHaveBeenCalledTimes(2);
});

async function reSignInWhileLookupIsPending() {
  const { loginWindow, post, messages, selection, signIn, accountItem } =
    await startAccountOverlay();
  let finishStaleLookup: (() => void) | undefined;
  const staleLookup = new Promise((resolve) => {
    finishStaleLookup = () => resolve({ statusCode: 401, text: "" });
  });
  post
    .mockResolvedValueOnce(nativeReply(fixtures.login))
    .mockReturnValueOnce(staleLookup)
    .mockResolvedValueOnce(nativeReply(fixtures.login))
    .mockResolvedValueOnce(nativeReply(fixtures.lookup));

  async function authenticate() {
    emit("phase2-overlay", selection);
    emit("phase2-overlay", signIn);
    emit(loginInput, {
      type: "submit",
      id: readyLoginWindow(loginWindow),
      ...credentials
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(
      messages()
        .filter((message) => message.type === "session")
        .at(-1)
    ).toEqual({ type: "session", state: "signed-in" });
  }

  await authenticate();
  expect(post).toHaveBeenCalledTimes(2);
  accountItem.action();
  await authenticate();

  const messageCount = messages().length;
  if (!finishStaleLookup) throw new Error("Expected a pending lookup.");
  finishStaleLookup();
  await vi.advanceTimersByTimeAsync(0);
  expect(messages()).toHaveLength(messageCount);
  expect(post).toHaveBeenCalledTimes(4);
  expect(messages().at(-1)).toMatchObject({
    type: "lookup",
    state: { type: "result" }
  });
}

test(
  "a stale native 401 does not sign out a newer session or prevent lookup",
  reSignInWhileLookupIsPending
);
