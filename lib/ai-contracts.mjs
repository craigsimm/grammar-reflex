export const errorClassificationSchema = {
  type: "object",
  additionalProperties: false,
  required: ["category", "summary", "suggestion", "confidence"],
  properties: {
    category: { type: "string", enum: ["kana or kanji", "particle", "conjugation", "vocabulary", "word order", "politeness", "missing text", "extra text", "other"] },
    summary: { type: "string", minLength: 1, maxLength: 180 },
    suggestion: { type: "string", minLength: 1, maxLength: 220 },
    confidence: { type: "number", minimum: 0, maximum: 1 },
  },
};

export const phraseExplanationSchema = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "tokens"],
  properties: {
    summary: { type: "string", minLength: 1, maxLength: 260 },
    tokens: {
      type: "array", minItems: 1, maxItems: 40,
      items: {
        type: "object", additionalProperties: false, required: ["surface", "reading", "type", "english"],
        properties: {
          surface: { type: "string", minLength: 1 }, reading: { type: ["string", "null"] },
          type: { type: "string", minLength: 1, maxLength: 60 }, english: { type: "string", minLength: 1, maxLength: 120 },
        },
      },
    },
  },
};

export const grammarExplanationSchema = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "patterns", "notes"],
  properties: {
    summary: { type: "string", minLength: 1, maxLength: 320 },
    patterns: {
      type: "array", maxItems: 12,
      items: { type: "object", additionalProperties: false, required: ["form", "role"], properties: { form: { type: "string", minLength: 1, maxLength: 100 }, role: { type: "string", minLength: 1, maxLength: 180 } } },
    },
    notes: { type: "array", maxItems: 10, items: { type: "string", minLength: 1, maxLength: 220 } },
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
