import { expect, test, vi } from "vitest";

import { selectExpression, subtitleWords } from "../../src/domain/subtitle";
import { createPlaybackInteraction } from "../../src/main/playback-interaction";

const cue = {
  id: "1",
  trackRole: "primary" as const,
  text: " (Don’t re-enter),\n café 猫! "
};

test("words preserve UTF-16 offsets and a phrase preserves the original interior and full context", () => {
  const words = subtitleWords(cue.text);
  expect(words.map(({ start, end }) => cue.text.slice(start, end))).toEqual([
    "Don’t",
    "re-enter",
    "café",
    "猫"
  ]);
  expect(selectExpression(cue, 2, 24)).toEqual({
    cueId: "1",
    expression: "Don’t re-enter),\n café",
    context: cue.text,
    offsets: { start: 2, end: 24 }
  });
  expect(selectExpression(cue, 3, 7)).toBeUndefined();
  expect(selectExpression(cue, 2, 2)).toBeUndefined();
});

test("a whole-cue selection preserves punctuation, line breaks and non-BMP text", () => {
  const text = " \t“𐐀 cat,\n🐈 dog!” \n";

  expect(selectExpression({ ...cue, text }, 2, 19)).toEqual({
    cueId: "1",
    expression: "“𐐀 cat,\n🐈 dog!”",
    context: text,
    offsets: { start: 2, end: 19 }
  });
});

test("the expression limit is 200 UTF-16 code units", () => {
  const text = "𐐀".repeat(100);

  expect(selectExpression({ ...cue, text }, 0, 200)?.expression).toBe(text);
  expect(
    selectExpression({ ...cue, text: `${text}a` }, 0, 201)
  ).toBeUndefined();
});

function player(paused = false, visible = true) {
  const pause = vi.fn(() => {
    paused = true;
  });
  const resume = vi.fn(() => {
    paused = false;
  });
  const setPrimaryVisible = vi.fn((value: boolean) => {
    visible = value;
  });
  const interaction = createPlaybackInteraction({
    pause,
    resume,
    setPrimaryVisible,
    isPaused: () => paused,
    isPrimaryVisible: () => visible
  });
  return {
    interaction,
    pause,
    resume,
    setPrimaryVisible,
    userPlaying: () => {
      paused = false;
      interaction.pauseChanged();
    },
    userSetsPrimaryVisible: (value: boolean) => {
      visible = value;
      interaction.primaryVisibilityChanged();
    }
  };
}

test("only an owned pause can be resumed; seek/file and a user resume invalidate ownership", () => {
  const playing = player();
  const { interaction, pause, resume } = playing;
  interaction.beginLookup();
  interaction.pauseChanged();
  interaction.beginLookup();
  interaction.closeLookup();
  expect(pause).toHaveBeenCalledTimes(1);
  expect(resume).toHaveBeenCalledTimes(1);
  interaction.beginLookup();
  playing.userPlaying();
  interaction.closeLookup();
  interaction.beginLookup();
  interaction.invalidatePause();
  interaction.closeLookup();
  expect(resume).toHaveBeenCalledTimes(1);
  const alreadyPaused = player(true);
  alreadyPaused.interaction.beginLookup();
  alreadyPaused.interaction.closeLookup();
  expect(alreadyPaused.pause).not.toHaveBeenCalled();
  expect(alreadyPaused.resume).not.toHaveBeenCalled();
});

test("restores only owned primary visibility and respects an external visibility change", () => {
  const { interaction, setPrimaryVisible, userSetsPrimaryVisible } = player();
  interaction.cueRendered();
  expect(setPrimaryVisible.mock.calls).toEqual([[false]]);
  interaction.restorePrimary();
  expect(setPrimaryVisible.mock.calls).toEqual([[false], [true]]);
  interaction.cueRendered();
  userSetsPrimaryVisible(true);
  interaction.restorePrimary();
  expect(interaction.canRender()).toBe(false);
  expect(setPrimaryVisible.mock.calls).toEqual([[false], [true], [false]]);
  userSetsPrimaryVisible(false);
  expect(interaction.canRender()).toBe(false);
  userSetsPrimaryVisible(true);
  expect(interaction.canRender()).toBe(true);
  const hidden = player(false, false);
  expect(hidden.interaction.canRender()).toBe(false);
  hidden.interaction.cueRendered();
  hidden.interaction.restorePrimary();
  expect(hidden.setPrimaryVisible).not.toHaveBeenCalled();
});
