import assert from "node:assert/strict";
import test from "node:test";
import { errorClassificationSchema, extractStructuredOutput, grammarExplanationSchema, phraseExplanationSchema, requestStructured } from "../lib/ai-contracts.mjs";

const payload = (value) => ({ output: [{ content: [{ type: "output_text", text: JSON.stringify(value) }] }] });
const response = (value, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => value });
const options = { apiKey: "test-key", model: "test-model", effort: "low", schemaName: "test", schema: errorClassificationSchema, instructions: "test", input: "{}", timeoutMs: 20 };

test("strict schemas cover classification and both helpers", () => {
  assert.equal(errorClassificationSchema.additionalProperties, false);
  assert.ok(errorClassificationSchema.required.includes("confidence"));
  assert.ok(phraseExplanationSchema.required.includes("tokens"));
  assert.ok(grammarExplanationSchema.required.includes("patterns"));
});

test("structured output succeeds", async () => {
  const value = { category: "particle", confidence: 0.8 };
  assert.deepEqual(await requestStructured({ ...options, fetchImpl: async () => response(payload(value)) }), value);
});

test("refusal and malformed output are retried", async () => {
  let refusalCalls = 0;
  await assert.rejects(requestStructured({ ...options, fetchImpl: async () => { refusalCalls += 1; return response({ output: [{ content: [{ type: "refusal" }] }] }); } }), /refused/);
  assert.equal(refusalCalls, 2);
  let malformedCalls = 0;
  const result = await requestStructured({ ...options, fetchImpl: async () => { malformedCalls += 1; return response(malformedCalls === 1 ? { output: [{ content: [{ type: "output_text", text: "{" }] }] } : payload({ ok: true })); } });
  assert.deepEqual(result, { ok: true }); assert.equal(malformedCalls, 2);
});

test("timeouts retry and low confidence remains explicit", async () => {
  let calls = 0;
  const fetchImpl = async (_url, init) => new Promise((_resolve, reject) => { calls += 1; init.signal.addEventListener("abort", () => reject(new DOMException("Timed out", "AbortError")), { once: true }); });
  await assert.rejects(requestStructured({ ...options, fetchImpl, timeoutMs: 1 }), /Timed out/);
  assert.equal(calls, 2);
  assert.equal(extractStructuredOutput(payload({ confidence: 0.2 })).confidence, 0.2);
});
