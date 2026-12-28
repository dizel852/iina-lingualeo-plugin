import { createIinaTransport } from "./iina-transport";
import { createLinguaLeoSession } from "./lingualeo-session";
import { createLoginPrompt } from "./login-window";
import { createOverlayController } from "./overlay-controller";
import { createRememberedSessionStore } from "./remembered-session";
import { readPrimarySample } from "./subtitle-source";
import { createLinguaLeoClient } from "@/lingualeo/client";
import {
  encodeMainMessage,
  overlayInput,
  overlayOutput,
  type SessionState
} from "@/shared/bridge";

declare global {
  namespace IINA.API {
    interface Event {
      // IINA 1.5.2 emits this before rebuilding the Plugin menu.
      on(event: "iina.menu-update", callback: () => void): string;
    }
  }
}

const { core, event, input, mpv, overlay, menu, preferences } = iina;
const transport = createIinaTransport(iina.http, {
  allowSave: true,
  report: (operation, status) =>
    iina.console.log(`LinguaLeo ${operation}: HTTP ${status}`)
});
function reportRememberFailure() {
  core.osd(
    "Signed in for this window only. Could not remember your LinguaLeo session."
  );
}

const store = createRememberedSessionStore(
  iina.utils,
  iina.file,
  reportRememberFailure
);
const client = createLinguaLeoClient(transport, Date.now, store);
const loginPrompt = createLoginPrompt(iina.standaloneWindow);
const session = createLinguaLeoSession(
  client,
  loginPrompt,
  store ? undefined : reportRememberFailure
);

let enabled = false;
let windowOpen = false;
let surface: "unloaded" | "loading" | "loaded" = "unloaded";
let visible = false;
let clickable = false;
let polling: ReturnType<typeof setInterval> | undefined;
const signOutTitle = "Sign out of LinguaLeo plugin";

function sync() {
  if (enabled && windowOpen && surface === "unloaded") {
    surface = "loading";
    overlay.loadFile("overlay/index.html");
  }
  const show = enabled && windowOpen && surface === "loaded";
  const interact = show && controller.isReady();

  if (interact !== clickable) {
    clickable = interact;
    overlay.setClickable(clickable);
  }
  if (visible !== show) {
    visible = show;
    if (show) overlay.show();
    else overlay.hide();
  }
  if (windowOpen && controller.canPoll()) {
    // IINA attaches generic mpv observations as doubles, not sub-text strings.
    if (polling === undefined) polling = setInterval(controller.poll, 125);
  } else if (polling !== undefined) {
    clearInterval(polling);
    polling = undefined;
  }
}

function stopOverlay() {
  enabled = false;
  toggle.selected = false;
  preferences.set("enabled", false);
  preferences.sync();
  sync();
  surface = "unloaded";
  iina.console.log("LinguaLeo overlay stopped after an unexpected error.");
}

function withOverlayFallback<Args extends unknown[]>(
  handle: (...args: Args) => void
) {
  return function handleWithOverlayFallback(...args: Args) {
    try {
      handle(...args);
    } catch {
      controller.overlayFailed();
    }
  };
}

function readPreference() {
  enabled = preferences.get("enabled") === true;
  toggle.selected = enabled;
  if (!enabled) controller.setEnabled(false);
  controller.setPauseOnHover(preferences.get("pauseOnHover") === true);
  // shortcut: opt-in replacement until IINA exposes a plugin unload callback for restoring visibility.
  controller.setReplacePrimary(preferences.get("replacePrimary") === true);
  if (enabled) controller.setEnabled(true);
  sync();
}

function toggleOverlay() {
  preferences.set("enabled", !enabled);
  preferences.sync();
  readPreference();
  menu.forceUpdate();
}

function handlePrimarySubtitleToggle({ isRepeat }: { isRepeat: boolean }) {
  if (isRepeat) return consumedPrimaryToggle;
  consumedPrimaryToggle =
    input.getAllKeyBindings().v?.action === "cycle sub-visibility" &&
    controller.hidePrimary();
  return consumedPrimaryToggle;
}

function handleWindowLoaded() {
  windowOpen = true;
  readPreference();
}

function updateAccountMenu(state: SessionState) {
  accountItem.title =
    state === "signing-in" ? "Cancel LinguaLeo sign-in" : signOutTitle;
  accountItem.enabled = state !== "signed-out";
}

function refreshAccountMenu() {
  if (windowOpen && !enabled) session.restore();
  updateAccountMenu(controller.sessionState());
}

function handleWindowMainChanged(main: boolean) {
  if (main) readPreference();
}

function endAccountSession() {
  if (!accountItem.enabled) return;
  const signingIn = controller.sessionState() === "signing-in";

  const cleared = controller.signOut();
  if (cleared === false)
    core.osd("Signed out here. Could not forget the saved session.");
  else if (!signingIn) core.osd("Signed out of LinguaLeo plugin");
}

function handleOverlayMessage(payload: unknown) {
  void controller.receive(payload).then(sync, controller.overlayFailed);
}

function handleOverlayLoaded() {
  if (surface === "unloaded") return;
  surface = "loaded";
  // loadFile() clears previous native listeners and the API rejects registration before load.
  overlay.onMessage(overlayInput, handleOverlayMessage);
  controller.overlayLoaded();
  sync();
}

function handleFileLoaded() {
  const reopening = !windowOpen;
  windowOpen = true;
  if (reopening && surface === "loaded") controller.overlayLoaded();
  controller.mediaLoaded();
  readPreference();
}

function endMedia() {
  controller.mediaEnded();
  sync();
}

function handleSeekStarted() {
  controller.seekStarted();
  sync();
}

function handleSeekFinished() {
  controller.seekFinished();
  sync();
}

function handleWindowClosing() {
  windowOpen = false;
  controller.close();
  sync();
}

const controller = createOverlayController({
  readCue: () => readPrimarySample(mpv),
  send: (message) =>
    overlay.postMessage(overlayOutput, encodeMainMessage(message)),
  onOverlayFailed: stopOverlay,
  onSessionChanged: updateAccountMenu,
  player: {
    isPaused: () => mpv.getFlag("pause"),
    pause: () => core.pause(),
    resume: () => {
      if (!core.status.idle && !mpv.getFlag("eof-reached")) core.resume();
    },
    isPrimaryVisible: () => mpv.getFlag("sub-visibility"),
    setPrimaryVisible: (visible) => mpv.set("sub-visibility", visible)
  },
  pauseOnLookup: () => preferences.get("pauseOnLookup") !== false,
  wordSetId: () => preferences.get("wordSetId"),
  client: session
});

const toggle = menu.item(
  "Enable subtitle lookup",
  withOverlayFallback(toggleOverlay)
);
const accountItem = menu.item(
  signOutTitle,
  withOverlayFallback(endAccountSession),
  {
    enabled: false
  }
);
menu.addItem(toggle);
menu.addItem(accountItem);

let consumedPrimaryToggle = false;
input.onKeyDown("v", handlePrimarySubtitleToggle, input.PRIORITY_HIGH);

event.on("iina.window-loaded", withOverlayFallback(handleWindowLoaded));
event.on("iina.menu-update", refreshAccountMenu);
event.on(
  "iina.window-main.changed",
  withOverlayFallback(handleWindowMainChanged)
);
event.on(
  "iina.plugin-overlay-loaded",
  withOverlayFallback(handleOverlayLoaded)
);
event.on("iina.file-loaded", withOverlayFallback(handleFileLoaded));
event.on("iina.file-started", withOverlayFallback(endMedia));
event.on("mpv.end-file", withOverlayFallback(endMedia));
event.on("mpv.pause.changed", controller.pauseChanged);
event.on("mpv.sub-visibility.changed", controller.poll);
event.on("mpv.sid.changed", controller.poll);
event.on("mpv.seek", withOverlayFallback(handleSeekStarted));
event.on("mpv.playback-restart", withOverlayFallback(handleSeekFinished));
event.on("iina.window-will-close", handleWindowClosing);

if (core.window.loaded) {
  windowOpen = true;
  if (!core.status.idle) controller.mediaLoaded();
}
readPreference();
iina.console.log("LinguaLeo overlay loaded.");
