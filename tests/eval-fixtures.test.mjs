import assert from "node:assert/strict";
import test from "node:test";
import { evaluationCases } from "./fixtures/eval-cases.mjs";

test("Japanese assessment evaluation set contains 200 scoped responses", () => {
  assert.equal(evaluationCases.length, 200);
  assert.equal(new Set(evaluationCases.map((item) => item.grammarId)).size, 25);
  for (const kind of ["valid_target", "valid_alternative", "omitted_subject", "politeness_variant", "particle_error", "conjugation_error", "unnatural_but_clear", "missing_meaning"]) {
    assert.equal(evaluationCases.filter((item) => item.kind === kind).length, 25);
  }
});

test("critical minor-error cases are never labelled meaning failed", () => {
  const critical = evaluationCases.filter((item) => item.criticalMinorError);
  assert.equal(critical.length, 50);
  assert.equal(critical.some((item) => item.expectedOutcome === "meaning_failed"), false);
});

test("valid alternatives communicate successfully without target credit", () => {
  const alternatives = evaluationCases.filter((item) => item.kind === "valid_alternative");
  assert.ok(alternatives.every((item) => item.expectedOutcome === "valid_different" && item.targetSuccess === false));
});
