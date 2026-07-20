import assert from "node:assert/strict";
import test from "node:test";
import { detectSubstantialRewrite, ewma, outcomeQuality, scheduleDays, scoreCandidate } from "../lib/adaptive.mjs";

test("adaptive score follows the documented 35/25/15/10/10/5 weighting", () => {
  const score = scoreCandidate({ nextDueAt: null, targetScore: 0, recallScore: 0, independenceScore: 0, attempts: 0, topicPreference: 1 });
  assert.equal(score, 1);
  const strong = scoreCandidate({ nextDueAt: "2999-01-01", targetScore: 4, recallScore: 4, independenceScore: 4, attempts: 10, topicPreference: 0 });
  assert.ok(Math.abs(strong - 0.07) < 1e-9);
});

test("mastery uses alpha 0.3 and remains within the 0-4 scale", () => {
  assert.equal(ewma(2, 3), 2.3);
  assert.equal(ewma(-1, 7), 4);
  assert.ok(Math.abs(ewma(4, -2) - 2.2) < 1e-9);
});

test("review intervals move through immediate, 1, 3, 7, 14 and 30 days", () => {
  assert.deepEqual([
    scheduleDays(1), scheduleDays(2), scheduleDays(3), scheduleDays(3.5),
    scheduleDays(3.5, 1), scheduleDays(3.5, 2),
  ], [0, 1, 3, 7, 14, 30]);
});

test("valid alternative grammar communicates successfully without full target credit", () => {
  assert.equal(outcomeQuality("valid_different"), 3);
  assert.notEqual(outcomeQuality("valid_different"), outcomeQuality("correct"));
});

test("rewrite telemetry records substantial replacement, not ordinary editing", () => {
  assert.equal(detectSubstantialRewrite("日本へ行きたいです", "日本へ"), true);
  assert.equal(detectSubstantialRewrite("日本へ行きたい", "日本へ行きたいです"), false);
});
