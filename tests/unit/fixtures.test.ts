import { expect, test } from "vitest";
import fixtures from "../fixtures/lingualeo.json";

test("baseline fixtures use synthetic credentials and a matching lookup/save pair", () => {
  expect(fixtures.login.accessToken).toBe("synthetic-access-placeholder");
  expect(fixtures.login.refreshToken).toBe("synthetic-refresh-placeholder");
  expect(fixtures.save.data).toHaveLength(1);
  expect(fixtures.save.data[0]?.word.wordValue).toBe(
    fixtures.lookup.word_value,
  );
});
