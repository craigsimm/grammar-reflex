import assert from "node:assert/strict";
import test from "node:test";
import { assessmentSchema, extractStructuredOutput, requestStructured, scenarioSchema } from "../lib/ai-contracts.mjs";

const payload = (value) => ({ output: [{ content: [{ type: "output_text", text: JSON.stringify(value) }] }] });
const response = (value, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => value });
const options = { apiKey: "test-key", model: "test-model", effort: "low", schemaName: "test", schema: scenarioSchema, instructions: "test", input: "{}", timeoutMs: 20 };

test("schemas require all scenario metadata and all assessment dimensions", () => {
  for (const field of ["targetGrammarId", "difficulty", "semanticRequirements", "hints", "referenceAnswers", "topicTags", "personalFactIds"]) assert.ok(scenarioSchema.required.includes(field));
  assert.equal(scenarioSchema.properties.hints.minItems, 6);
  assert.equal(scenarioSchema.properties.hints.maxItems, 6);
  assert.deepEqual(assessmentSchema.properties.outcome.enum, ["correct", "small_error", "valid_different", "unnatural", "meaning_failed"]);
  assert.equal(assessmentSchema.properties.dimensions.required.length, 9);
});

test("structured success is returned", async () => {
  const value = { targetGrammarId: "n5-tai", difficulty: 2 };
  const result = await requestStructured({ ...options, fetchImpl: async () => response(payload(value)) });
  assert.deepEqual(result, value);
});

test("refusals are retried once and then surfaced", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return response({ output: [{ content: [{ type: "refusal", refusal: "no" }] }] }); };
  await assert.rejects(requestStructured({ ...options, fetchImpl }), /refused/);
  assert.equal(calls, 2);
});

test("malformed output is retried and a later valid result succeeds", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return response(calls === 1 ? { output: [{ content: [{ type: "output_text", text: "{" }] }] } : payload({ ok: true }));
  };
  assert.deepEqual(await requestStructured({ ...options, fetchImpl }), { ok: true });
  assert.equal(calls, 2);
});

test("timeouts are retried and do not become grades", async () => {
  let calls = 0;
  const fetchImpl = async (_url, init) => new Promise((_resolve, reject) => {
    calls += 1;
    init.signal.addEventListener("abort", () => reject(new DOMException("Timed out", "AbortError")), { once: true });
  });
  await assert.rejects(requestStructured({ ...options, fetchImpl, timeoutMs: 1 }), /Timed out/);
  assert.equal(calls, 2);
});

test("low confidence remains explicit for caller-side handling", () => {
  const result = extractStructuredOutput(payload({ outcome: "small_error", confidence: 0.2 }));
  assert.equal(result.confidence, 0.2);
});
