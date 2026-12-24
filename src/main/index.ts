import {
  encodeMainMessage,
  overlayInput,
  overlayOutput,
} from "../shared/bridge";
import { createDemoSession } from "./demo-session";
import { createOverlayController } from "./overlay-controller";
import { readPrimarySample } from "./subtitle-source";

const { core, event, mpv, overlay, menu, preferences } = iina;
const controller = createOverlayController({
  readCue: () => readPrimarySample(mpv),
  send: (message) =>
    overlay.postMessage(overlayOutput, encodeMainMessage(message)),
  rendered: () =>
    iina.console.log("Phase 2: React rendered a primary cue from mpv."),
  client: createDemoSession(),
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
    if (polling === undefined) polling = setInterval(controller.poll, 125);
  } else if (polling !== undefined) {
    clearInterval(polling);
    polling = undefined;
  }
}

function readPreference() {
  enabled = preferences.get("enabled") === true;
  toggle.selected = enabled;
  controller.setEnabled(enabled);
  sync();
}

const toggle = menu.item("Show LinguaLeo demo", () => {
  preferences.set("enabled", !enabled);
  preferences.sync();
  readPreference();
  menu.forceUpdate();
});
menu.addItem(toggle);

event.on("iina.window-loaded", () => {
  windowOpen = true;
  readPreference();
});
event.on("iina.window-main.changed", (main) => {
  if (main) readPreference();
});
event.on("iina.plugin-overlay-loaded", () => {
  if (surface === "unloaded") return;
  surface = "loaded";
  // loadFile() clears previous native listeners and the API rejects registration before load.
  overlay.onMessage(overlayInput, (payload: unknown) => {
    void controller.receive(payload).then(sync);
  });
  controller.overlayLoaded();
  sync();
});
event.on("iina.file-loaded", () => {
  const reopening = !windowOpen;
  windowOpen = true;
  if (reopening && surface === "loaded") controller.overlayLoaded();
  controller.mediaLoaded();
  readPreference();
});
function endMedia() {
  controller.mediaEnded();
  sync();
}
event.on("iina.file-started", endMedia);
event.on("mpv.end-file", endMedia);
event.on("mpv.seek", () => {
  controller.seekStarted();
  sync();
});
event.on("mpv.playback-restart", () => {
  controller.seekFinished();
  sync();
});
event.on("iina.window-will-close", () => {
  windowOpen = false;
  controller.close();
  sync();
});

if (core.window.loaded) {
  windowOpen = true;
  if (!core.status.idle) controller.mediaLoaded();
}
readPreference();
iina.console.log("Phase 2: LinguaLeo demo loaded (no account access).");
