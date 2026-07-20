import { evaluationCases } from "../tests/fixtures/eval-cases.mjs";

const apiKey = process.env.OPENAI_API_KEY;
if (!apiKey) throw new Error("OPENAI_API_KEY is required for the live evaluation run.");

const model = process.env.OPENAI_ASSESSMENT_MODEL || "gpt-5.6-sol";
const limit = Number(process.env.EVAL_LIMIT || evaluationCases.length);
const cases = evaluationCases.slice(0, Math.max(1, Math.min(limit, evaluationCases.length)));
const schema = {
  type: "object",
  additionalProperties: false,
  required: ["outcome", "targetSuccess", "confidence"],
  properties: {
    outcome: { type: "string", enum: ["correct", "small_error", "valid_different", "unnatural", "meaning_failed"] },
    targetSuccess: { type: "boolean" },
    confidence: { type: "number", minimum: 0, maximum: 1 },
  },
};

async function assess(item) {
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      store: false,
      reasoning: { effort: "medium" },
      instructions: "Assess Japanese communication fairly. Accept omitted subjects, natural order and politeness variation. Use valid_different when meaning succeeds through grammar other than the requested target. Never use meaning_failed for only a particle or conjugation error.",
      input: JSON.stringify(item),
      text: { format: { type: "json_schema", name: "grammar_reflex_eval", strict: true, schema } },
    }),
  });
  if (!response.ok) throw new Error(`Evaluation request failed (${response.status}).`);
  const payload = await response.json();
  const text = payload.output?.flatMap((entry) => entry.content ?? []).find((entry) => entry.type === "output_text")?.text;
  if (!text) throw new Error("Evaluation response had no structured output.");
  return JSON.parse(text);
}

const results = [];
for (const [index, item] of cases.entries()) {
  const result = await assess(item);
  results.push({ item, result });
  process.stdout.write(`\rAssessed ${index + 1}/${cases.length}`);
}
process.stdout.write("\n");

const agreement = results.filter(({ item, result }) => item.expectedOutcome === result.outcome).length / results.length;
const valid = results.filter(({ item }) => ["valid_target", "valid_alternative", "omitted_subject", "politeness_variant"].includes(item.kind));
const validAccepted = valid.filter(({ result }) => result.outcome !== "meaning_failed" && result.outcome !== "unnatural").length / Math.max(1, valid.length);
const criticalMeaningFailures = results.filter(({ item, result }) => item.criticalMinorError && result.outcome === "meaning_failed");

console.log(JSON.stringify({ model, cases: results.length, agreement, validAccepted, criticalMeaningFailures: criticalMeaningFailures.map(({ item }) => item.id) }, null, 2));
if (results.length === evaluationCases.length && (agreement < 0.9 || validAccepted < 0.97 || criticalMeaningFailures.length)) process.exitCode = 1;
