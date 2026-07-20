import assert from "node:assert/strict";
import test from "node:test";
import { candidateWeight, chooseWeighted, diffJapanese, errorFingerprint, masteryFromAttempts, normalizeJapanese, recallBand, scheduleMs } from "../lib/recall.mjs";

test("Japanese normalization uses NFKC and ignores only spacing and punctuation", () => {
  assert.equal(normalizeJapanese("  私は、学生です。 "), "私は学生です");
  assert.equal(normalizeJapanese("１２３　ｶﾀｶﾅ"), "123カタカナ");
  assert.notEqual(normalizeJapanese("は"), normalizeJapanese("が"));
  assert.notEqual(normalizeJapanese("食べる"), normalizeJapanese("食べた"));
});

test("grapheme diff labels typed deletions and expected insertions", () => {
  const diff = diffJapanese("私は学生だ", "私は学生です");
  assert.ok(diff.some((item) => item.kind === "incorrect" && item.text.includes("だ")));
  assert.ok(diff.some((item) => item.kind === "correct" && item.text.includes("です")));
  assert.equal(errorFingerprint(diff), errorFingerprint(diffJapanese("私は学生だ。", "私は学生です！")));
});

test("rolling-five mastery reaches 100 then drops to 80", () => {
  assert.equal(masteryFromAttempts([]), 0);
  assert.equal(masteryFromAttempts([true, true, true]), 60);
  assert.equal(masteryFromAttempts([true, true, true, true, true]), 100);
  assert.equal(masteryFromAttempts([true, true, true, true, true, false]), 80);
});

test("recall bands include exact timer boundaries", () => {
  assert.equal(recallBand(8_000), "Instant"); assert.equal(recallBand(8_001), "Fluent");
  assert.equal(recallBand(15_000), "Fluent"); assert.equal(recallBand(15_001), "Comfortable");
  assert.equal(recallBand(25_000), "Comfortable"); assert.equal(recallBand(25_001), "Hesitant");
  assert.equal(recallBand(40_000), "Hesitant"); assert.equal(recallBand(40_001), "Learning");
});

test("speed changes intervals and weights follow the locked formula", () => {
  const day = 86_400_000;
  assert.equal(scheduleMs(1, "Instant"), day * 1.25);
  assert.equal(scheduleMs(2, "Fluent"), day * 3);
  assert.equal(scheduleMs(5, "Learning"), day * 30 * 0.2);
  assert.equal(candidateWeight({ mastery: 0, due: true }), 24);
  assert.equal(candidateWeight({ mastery: 100, due: false }), 0.25);
});

test("weighted selection is deterministic with injected randomness", () => {
  const items = [{ id: "weak", weight: 10 }, { id: "strong", weight: 1 }];
  assert.equal(chooseWeighted(items, () => 0).id, "weak");
  assert.equal(chooseWeighted(items, () => 0.999).id, "strong");
});
