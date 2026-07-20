import { env } from "cloudflare:workers";
import { errorClassificationSchema, grammarExplanationSchema, phraseExplanationSchema, requestStructured } from "./ai-contracts.mjs";
import type { DiffSegment, ErrorClassification, GrammarExplanationDTO, HelperDTO, PhraseExplanationDTO } from "./types";

const PROMPT_VERSION = "collection-recall-v1";

function runtimeValue(name: string, fallback = "") {
  const workerValue = (env as unknown as Record<string, string | undefined>)[name];
  return workerValue ?? process.env[name] ?? fallback;
}

async function structured<T>(options: { model: string; schemaName: string; schema: object; instructions: string; input: string; effort: "low" | "medium" }) {
  return await requestStructured({ ...options, apiKey: runtimeValue("OPENAI_API_KEY") }) as T;
}

export async function classifyPhraseError(input: { english: string; typed: string; expected: string; diff: DiffSegment[] }) {
  const model = runtimeValue("OPENAI_ASSESSMENT_MODEL", "gpt-5.6-sol");
  const started = Date.now();
  try {
    const value = await structured<Omit<ErrorClassification, "status">>({
      model, effort: "low", schemaName: "phrase_error_classification", schema: errorClassificationSchema,
      instructions: [
        "Classify one deterministic English-to-Japanese recall error.",
        "Correctness has already been decided by exact normalized matching; do not re-grade or accept alternatives.",
        "Identify the most useful primary cause and give one concise, learner-friendly suggestion.",
        "Use Japanese examples only when helpful. Do not expose internal reasoning.",
      ].join("\n"),
      input: JSON.stringify(input),
    });
    return { value: { ...value, status: "classified" as const }, model, promptVersion: PROMPT_VERSION, latencyMs: Date.now() - started };
  } catch {
    return {
      value: { category: "unclassified", summary: "This error is saved for later analysis.", suggestion: "Compare the marked characters with the expected answer.", confidence: 0, status: "pending" } satisfies ErrorClassification,
      model: "unavailable", promptVersion: PROMPT_VERSION, latencyMs: Date.now() - started,
    };
  }
}

export async function generatePhraseHelper(kind: "phrase" | "grammar", input: { english: string; japanese: string; romaji: string }) {
  const model = runtimeValue("OPENAI_GENERATION_MODEL", "gpt-5.6-terra");
  const started = Date.now();
  try {
    if (kind === "phrase") {
      const content = await structured<Omit<PhraseExplanationDTO, "kind" | "status">>({
        model, effort: "low", schemaName: "phrase_explanation", schema: phraseExplanationSchema,
        instructions: "Explain the supplied Japanese phrase concisely. Segment it into useful tokens. Give kana readings for kanji, a simple part-of-speech/type label, and an English gloss. Do not invent a different target phrase.",
        input: JSON.stringify(input),
      });
      return { value: { kind: "phrase", ...content, status: "ready" } satisfies PhraseExplanationDTO, model, promptVersion: PROMPT_VERSION, latencyMs: Date.now() - started };
    }
    const content = await structured<Omit<GrammarExplanationDTO, "kind" | "status">>({
      model, effort: "low", schemaName: "grammar_explanation", schema: grammarExplanationSchema,
      instructions: "Explain only the important grammar in the supplied Japanese phrase. Describe constructions, particle roles, conjugation, and usage notes concisely for an English-speaking learner.",
      input: JSON.stringify(input),
    });
    return { value: { kind: "grammar", ...content, status: "ready" } satisfies GrammarExplanationDTO, model, promptVersion: PROMPT_VERSION, latencyMs: Date.now() - started };
  } catch {
    const value: HelperDTO = kind === "phrase"
      ? { kind: "phrase", summary: "Phrase explanation is temporarily unavailable.", tokens: [], status: "unavailable" }
      : { kind: "grammar", summary: "Grammar explanation is temporarily unavailable.", patterns: [], notes: [], status: "unavailable" };
    return { value, model: "unavailable", promptVersion: PROMPT_VERSION, latencyMs: Date.now() - started };
  }
}
