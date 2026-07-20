export const scenarioSchema = {
  type: "object",
  additionalProperties: false,
  required: ["targetGrammarId", "difficulty", "situation", "goal", "semanticRequirements", "hints", "referenceAnswers", "topicTags", "personalFactIds", "signature"],
  properties: {
    targetGrammarId: { type: "string" },
    difficulty: { type: "integer", minimum: 1, maximum: 5 },
    situation: { type: "string", minLength: 12, maxLength: 240 },
    goal: { type: "string", minLength: 8, maxLength: 220 },
    semanticRequirements: { type: "array", minItems: 1, maxItems: 5, items: { type: "string" } },
    hints: { type: "array", minItems: 6, maxItems: 6, items: { type: "string", minLength: 2, maxLength: 180 } },
    referenceAnswers: { type: "array", minItems: 2, maxItems: 4, items: { type: "string" } },
    topicTags: { type: "array", minItems: 1, maxItems: 4, items: { type: "string" } },
    personalFactIds: { type: "array", maxItems: 1, items: { type: "string" } },
    signature: { type: "string", minLength: 8, maxLength: 120 },
  },
};

const dimensionProperties = Object.fromEntries(
  ["meaning", "targetGrammar", "conjugation", "particles", "naturalness", "vocabulary", "recall", "independence", "confidence"].map((key) => [key, { type: "number", minimum: 0, maximum: 4 }]),
);

export const assessmentSchema = {
  type: "object",
  additionalProperties: false,
  required: ["outcome", "headline", "strengths", "primaryCorrection", "correctedAnswer", "correctedSegments", "translation", "details", "errorTags", "targetSuccess", "dimensions", "confidence"],
  properties: {
    outcome: { type: "string", enum: ["correct", "small_error", "valid_different", "unnatural", "meaning_failed"] },
    headline: { type: "string", minLength: 3, maxLength: 140 },
    strengths: { type: "array", minItems: 1, maxItems: 3, items: { type: "string", maxLength: 160 } },
    primaryCorrection: { type: "string", maxLength: 220 },
    correctedAnswer: { type: "string", minLength: 1, maxLength: 260 },
    correctedSegments: {
      type: "array", minItems: 1, maxItems: 30,
      items: { type: "object", additionalProperties: false, required: ["surface", "reading"], properties: { surface: { type: "string" }, reading: { type: ["string", "null"] } } },
    },
    translation: { type: "string", maxLength: 260 },
    details: { type: "string", maxLength: 700 },
    errorTags: { type: "array", maxItems: 6, items: { type: "string", enum: ["particles", "verb conjugation", "adjective conjugation", "word order", "naturalness", "vocabulary", "missing information", "unnecessary information", "grammar choice", "politeness"] } },
    targetSuccess: { type: "boolean" },
    dimensions: { type: "object", additionalProperties: false, required: Object.keys(dimensionProperties), properties: dimensionProperties },
    confidence: { type: "number", minimum: 0, maximum: 1 },
  },
};

export function extractStructuredOutput(payload) {
  const content = payload?.output?.flatMap((item) => item.content ?? []) ?? [];
  if (content.some((item) => item.type === "refusal")) throw new Error("OpenAI refused the structured request");
  const output = content.find((item) => item.type === "output_text")?.text;
  if (!output) throw new Error("OpenAI response did not contain structured text");
  return JSON.parse(output);
}

export async function requestStructured({ fetchImpl = fetch, apiKey, model, effort, schemaName, schema, instructions, input, timeoutMs = 25_000, retries = 2 }) {
  if (!apiKey) throw new Error("OpenAI API key is not configured");
  let lastError;
  for (let attempt = 0; attempt < retries; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model, store: false, reasoning: { effort }, instructions, input, text: { verbosity: "low", format: { type: "json_schema", name: schemaName, strict: true, schema } } }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`OpenAI request failed with ${response.status}`);
      return extractStructuredOutput(await response.json());
    } catch (error) {
      lastError = error;
    } finally {
      clearTimeout(timeout);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("OpenAI request failed");
}
