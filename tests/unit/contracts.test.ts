import { expect, test } from "vitest";

import { parseLookup, savePayload } from "@/lingualeo/contracts";

test("saves an empty ctx when the entry has no usage example", () => {
  const payload = savePayload({
    expression: "Hello",
    translation: "Привет",
    wordSetId: 42
  });

  expect(payload.data[0]?.valueList.translation.ctx).toBe("");
});

test.each([
  ["https://audiocdn.lingualeo.com/v2/2/anVuZ2xla639bc0c.mp3", true],
  ["https://audiocdn.lingualeo.com/v2/2/bWlzcw==abb84e0d.mp3", true],
  ["https://audiocdn.lingualeo.com/v2/2/how-are-you.mp3?v=2#clip", true],
  ["https://audiocdn.lingualeo.com/v2/2/clip+.us.mp3", true],
  ["http://audiocdn.lingualeo.com/jungle.mp3", false],
  ["https://audiocdn.lingualeo.com.example.com/jungle.mp3", false],
  ["https://user@audiocdn.lingualeo.com/jungle.mp3", false],
  ["https://audiocdn.lingualeo.com/@example.com", false],
  ["https://audiocdn.lingualeo.com/clip?name=clip.mp3", false],
  ["https://audiocdn.lingualeo.com/clip#clip.mp3", false],
  ["https://audiocdn.lingualeo.com/word clip.mp3", false],
  ["https://audiocdn.lingualeo.com/clip.mp3?token=a\u0000b", false],
  ["https://audiocdn.lingualeo.com/v2\\clip.mp3", false],
  [null, false],
  [undefined, false]
])("keeps only supported pronunciation URLs: %j", (soundUrl, available) => {
  const lookup = parseLookup({ status: "ok", sound_url: soundUrl });

  expect(lookup.pronunciationUrl).toBe(available ? soundUrl : undefined);
});

test.each([
  [{ ut: 1 }, true],
  [{ ut: null }, false],
  [{}, undefined],
  [{ ut: undefined }, undefined],
  [{ ut: 0 }, undefined],
  [{ ut: 2 }, undefined],
  [{ ut: true }, undefined],
  [{ ut: false }, undefined],
  [{ ut: "1" }, undefined],
  [{ ut: [] }, undefined],
  [{ ut: {} }, undefined]
])(
  "parseLookup maps only numeric 1 and null for row membership: %j",
  function checkMembership(fields, expected) {
    const { candidates } = parseLookup({
      status: "ok",
      ut: 1,
      translate: [{ tr: "translation", is_user: true, ...fields }]
    });

    expect(candidates).toHaveLength(1);
    if (expected === undefined) {
      expect(candidates[0]).not.toHaveProperty("inVocabulary");
    } else {
      expect(candidates[0]).toHaveProperty("inVocabulary", expected);
    }
  }
);
