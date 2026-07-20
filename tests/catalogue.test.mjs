import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { normalizeJapanese } from "../lib/recall.mjs";

test("collections.json is the complete validated 1.0 seed", async () => {
  const seed = JSON.parse(await readFile(new URL("../collections.json", import.meta.url), "utf8"));
  assert.equal(seed.schema_version, "1.0"); assert.equal(seed.collections.length, 55);
  const phrases = seed.collections.flatMap((collection) => collection.phrases);
  assert.equal(phrases.length, 1269);
  assert.equal(new Set(phrases.map((phrase) => phrase.japanese)).size, 1207);
  assert.equal(new Set(phrases.map((phrase) => normalizeJapanese(phrase.japanese))).size, 1206);
  const ids = new Set();
  for (const collection of seed.collections) {
    assert.ok(collection.id && collection.name && !ids.has(collection.id)); ids.add(collection.id);
    for (const phrase of collection.phrases) { assert.ok(phrase.id && phrase.english && phrase.japanese && phrase.romaji); assert.ok(["N5", "N4", "N3", "N2"].includes(phrase.difficulty)); assert.ok(!ids.has(phrase.id)); ids.add(phrase.id); }
  }
});
