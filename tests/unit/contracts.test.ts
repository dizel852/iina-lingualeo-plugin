import { expect, test } from "vitest";

import { parseLookup } from "../../src/lingualeo/contracts";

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
