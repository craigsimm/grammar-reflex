import assert from "node:assert/strict";
import test from "node:test";
import { parseCommaList } from "../lib/comma-list.mjs";

test("comma-separated onboarding values preserve spaces within each item", () => {
  assert.deepEqual(
    parseCommaList("Conversation practice, travel in Japan, Japanese films"),
    ["Conversation practice", "travel in Japan", "Japanese films"],
  );
});

test("trailing commas and surrounding spaces are harmless when saving", () => {
  assert.deepEqual(parseCommaList("Technology, electronics, "), ["Technology", "electronics"]);
});
