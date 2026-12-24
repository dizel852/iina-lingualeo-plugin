import { expect, test } from "vitest";
import { positionPopup } from "../../src/overlay/popup-position";

const viewport = { width: 600, height: 400, subtitleFloor: 340 };
const size = { width: 240, height: 200 };

test("centers above the selection and clamps against either edge", () => {
  expect(
    positionPopup(
      { left: 240, right: 360, top: 280, bottom: 320 },
      viewport,
      size,
    ),
  ).toMatchObject({ left: 180, top: 72 });
  expect(
    positionPopup({ left: 0, right: 50, top: 280, bottom: 320 }, viewport, size)
      .left,
  ).toBe(12);
  expect(
    positionPopup(
      { left: 550, right: 600, top: 280, bottom: 320 },
      viewport,
      size,
    ).left,
  ).toBe(348);
});

test("uses room below when needed without entering the secondary subtitle area", () => {
  const position = positionPopup(
    { left: 130, right: 470, top: 60, bottom: 100 },
    viewport,
    size,
  );
  expect(position).toMatchObject({ top: 108, maxHeight: 232 });
});

test("caps a tall list below the upper subtitle band", () => {
  const position = positionPopup(
    { left: 140, right: 460, top: 285, bottom: 330 },
    { ...viewport, subtitleCeiling: 60 },
    { width: 360, height: 320 },
  );
  expect(position).toMatchObject({ top: 60, maxHeight: 217 });
});

test("uses a side when it fits, otherwise caps the height in a small window", () => {
  expect(
    positionPopup(
      { left: 12, right: 120, top: 90, bottom: 320 },
      viewport,
      size,
    ).left,
  ).toBe(128);
  expect(
    positionPopup(
      { left: 20, right: 280, top: 130, bottom: 164 },
      { width: 300, height: 220, subtitleFloor: 180 },
      size,
    ),
  ).toMatchObject({ top: 12, maxHeight: 110 });
});
