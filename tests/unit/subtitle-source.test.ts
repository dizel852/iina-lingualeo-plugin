import { expect, test, vi } from "vitest";
import { readPrimarySample } from "../../src/main/subtitle-source";

test("reads selected primary text exactly and never accesses the secondary track", () => {
  const getString = vi
    .fn()
    .mockReturnValueOnce("2")
    .mockReturnValueOnce("Don’t give up.\nWe’re close.")
    .mockReturnValueOnce("0.050000")
    .mockReturnValueOnce("1.600000");
  expect(readPrimarySample({ getString })).toEqual({
    track: "2",
    text: "Don’t give up.\nWe’re close.",
    start: 0.05,
    end: 1.6,
  });
  expect(getString.mock.calls).toEqual([
    ["sid"],
    ["sub-text"],
    ["sub-start"],
    ["sub-end"],
  ]);
});

test.each(["no", "auto", undefined, null])(
  "track is unavailable when sid is %s",
  (sid) => {
    const getString = vi.fn().mockReturnValue(sid);
    expect(readPrimarySample({ getString })).toBeNull();
    expect(getString).toHaveBeenCalledExactlyOnceWith("sid");
  },
);

test("null sub-text does not invent a text cue for a selected track", () => {
  const getString = vi.fn().mockReturnValueOnce("1").mockReturnValueOnce(null);
  expect(readPrimarySample({ getString })).toEqual({ track: "1", text: "" });
});
