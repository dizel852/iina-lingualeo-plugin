import type { PrimarySample } from "./overlay-controller";

export function readPrimarySample(
  mpv: Pick<IINA.API.MPV, "getString">
): PrimarySample | null {
  const track = mpv.getString("sid");

  if (typeof track !== "string" || !/^[1-9][0-9]*$/.test(track)) return null;
  const text = mpv.getString("sub-text");

  if (typeof text !== "string" || !text) return { track, text: "" };
  const timing = (key: string) => {
    const value = mpv.getString(key);
    return typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value)
      ? Number(value)
      : undefined;
  };
  return { track, text, start: timing("sub-start"), end: timing("sub-end") };
}
