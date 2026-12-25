import { createLinguaLeoClient } from "../lingualeo/client";
import {
  encodeMainMessage,
  overlayInput,
  overlayOutput,
  parseOverlayMessage
} from "../shared/bridge";
import { createDemoSession } from "./demo-session";
import { createIinaTransport } from "./iina-transport";
import { createLiveSession } from "./live-session";
import { createLoginPrompt } from "./login-window";
import { createOverlayController } from "./overlay-controller";
import { createPlaybackInteraction } from "./playback-interaction";
import { readPrimarySample } from "./subtitle-source";

const { core, event, input, mpv, overlay, menu, preferences } = iina;
const demo = createDemoSession();
const transport = createIinaTransport(iina.http, {
  allowSave: true,
  report: (operation, status) =>
    iina.console.log(`LinguaLeo ${operation}: HTTP ${status}`)
});
const liveClient = createLinguaLeoClient(transport);
const loginPrompt = createLoginPrompt(iina.standaloneWindow);
const live = createLiveSession(liveClient, loginPrompt);
const playback = createPlaybackInteraction({
  isPaused: () => mpv.getFlag("pause"),
  pause: () => core.pause(),
  resume: () => {
    if (!core.status.idle && !mpv.getFlag("eof-reached")) core.resume();
  },
  isPrimaryVisible: () => mpv.getFlag("sub-visibility"),
  setPrimaryVisible: (visible) => mpv.set("sub-visibility", visible)
});
const controller = createOverlayController({
  readCue: () => readPrimarySample(mpv),
  send: (message) =>
    overlay.postMessage(overlayOutput, encodeMainMessage(message)),
  playback,
  pauseOnLookup: () => preferences.get("pauseOnLookup") !== false,
  wordSetId: () => preferences.get("wordSetId"),
  client: demo
});

let enabled = false;
let windowOpen = false;
let surface: "unloaded" | "loading" | "loaded" = "unloaded";
let visible = false;
let clickable = false;
let polling: ReturnType<typeof setInterval> | undefined;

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
    if (polling === undefined) polling = setInterval(poll, 125);
  } else if (polling !== undefined) {
    clearInterval(polling);
    polling = undefined;
  }
}

function stopOverlay() {
  controller.setEnabled(false);
  enabled = false;
  toggle.selected = false;
  preferences.set("enabled", false);
  preferences.sync();
  sync();
  surface = "unloaded";
  iina.console.log("LinguaLeo overlay stopped after an unexpected error.");
}

function poll() {
  try {
    controller.poll();
  } catch {
    stopOverlay();
  }
}

function readPreference() {
  enabled = preferences.get("enabled") === true;
  const liveLookup = preferences.get("liveLookup") === true;
  controller.setClient(liveLookup ? live : demo, liveLookup ? "live" : "demo");
  toggle.selected = enabled;
  if (!enabled) controller.setEnabled(false);
  controller.setPauseOnHover(preferences.get("pauseOnHover") === true);
  // shortcut: opt-in replacement until IINA exposes a plugin unload callback for restoring visibility.
  controller.setReplacePrimary(preferences.get("replacePrimary") === true);
  if (enabled) controller.setEnabled(true);
  sync();
}

const toggle = menu.item("Show LinguaLeo overlay", toggleOverlay);
menu.addItem(toggle);

let consumedPrimaryToggle = false;
input.onKeyDown("v", handlePrimarySubtitleToggle, input.PRIORITY_HIGH);

event.on("iina.window-loaded", handleWindowLoaded);
event.on("iina.window-main.changed", handleWindowMainChanged);
event.on("iina.plugin-overlay-loaded", handleOverlayLoaded);
event.on("iina.file-loaded", handleFileLoaded);
event.on("iina.file-started", endMedia);
event.on("mpv.end-file", endMedia);
event.on("mpv.pause.changed", playback.pauseChanged);
event.on("mpv.sub-visibility.changed", poll);
event.on("mpv.sid.changed", poll);
event.on("mpv.seek", handleSeekStarted);
event.on("mpv.playback-restart", handleSeekFinished);
event.on("iina.window-will-close", handleWindowClosing);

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
    playback.hideOwnedPrimary();
  if (consumedPrimaryToggle) poll();
  return consumedPrimaryToggle;
}

function handleWindowLoaded() {
  windowOpen = true;
  readPreference();
}

function handleWindowMainChanged(main: boolean) {
  if (main) readPreference();
}

function handleOverlayLoaded() {
  if (surface === "unloaded") return;
  surface = "loaded";
  // loadFile() clears previous native listeners and the API rejects registration before load.
  overlay.onMessage(overlayInput, handleOverlayMessage);
  controller.overlayLoaded();
  sync();
}

function handleOverlayMessage(payload: unknown) {
  if (parseOverlayMessage(payload)?.type === "overlay-failed") stopOverlay();
  else void controller.receive(payload).then(sync, stopOverlay);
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

if (core.window.loaded) {
  windowOpen = true;
  if (!core.status.idle) controller.mediaLoaded();
}
readPreference();
iina.console.log("LinguaLeo overlay loaded.");
