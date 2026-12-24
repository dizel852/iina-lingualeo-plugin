import type { PrimarySample } from "./overlay-controller";

export function readPrimarySample(
  mpv: Pick<IINA.API.MPV, "getString">,
): PrimarySample | null {
  const track = mpv.getString("sid");
  if (typeof track !== "string" || !/^[1-9][0-9]*$/.test(track)) return null;
  const text = mpv.getString("sub-text");
  return { track, text: typeof text === "string" ? text : "" };
}
