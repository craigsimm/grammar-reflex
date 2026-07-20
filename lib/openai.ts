import { env } from "cloudflare:workers";
import { grammarById } from "./catalog";
import { assessmentSchema, requestStructured, scenarioSchema } from "./ai-contracts.mjs";
import type { AssessmentDTO, DimensionScores, OutcomeCategory } from "./types";

const PROMPT_VERSION = "grammar-reflex-v1";
const GENERATION_MODEL = "gpt-5.6-terra";
const ASSESSMENT_MODEL = "gpt-5.6-sol";

type GeneratedScenario = {
  targetGrammarId: string;
  difficulty: number;
  situation: string;
  goal: string;
  semanticRequirements: string[];
  hints: string[];
  referenceAnswers: string[];
  topicTags: string[];
  personalFactIds: string[];
  signature: string;
};

function runtimeValue(name: string, fallback: string) {
  const workerValue = (env as unknown as Record<string, string | undefined>)[name];
  return workerValue ?? process.env[name] ?? fallback;
}

async function callStructured<T>(options: {
  model: string;
  schemaName: string;
  schema: object;
  instructions: string;
  input: string;
  effort: "low" | "medium";
}) {
  return requestStructured<T>({ ...options, apiKey: runtimeValue("OPENAI_API_KEY", "") });
}

export async function generateScenario(input: {
  grammarId: string;
  profile: { preferredName: string; level: string; goals: string[]; interests: string[]; politeness: string };
  fact: { id: string; kind: string; value: string } | null;
  topics: string[];
  recentSignatures: string[];
}) {
  const grammar = grammarById.get(input.grammarId)!;
  const useFact = Boolean(input.fact) && Math.random() < 0.4;
  const model = runtimeValue("OPENAI_GENERATION_MODEL", GENERATION_MODEL);
  const started = Date.now();
  try {
    const generated = await callStructured<GeneratedScenario>({
      model,
      effort: "low",
      schemaName: "grammar_reflex_scenario",
      schema: scenarioSchema,
      instructions: [
        "Role: create one short Japanese production exercise for a beginner or intermediate learner.",
        "Goal: the learner sees an English situation and communication goal, then writes any natural Japanese response.",
        "Keep the situation calm, specific, plausible, and answerable in under one minute.",
        "Target exactly the supplied grammar point. Do not reveal a full answer in the situation or goal.",
        "Hints must progress through: intention, concept, pattern, construction rule, partial sentence, complete example.",
        "Reference answers are internal and must include natural alternatives. Avoid sensitive, excluded, or high-stakes topics.",
        "Echo the supplied target ID. When one personal fact is supplied, use it naturally and return that exact fact ID; otherwise return no fact IDs.",
        "Use no more than one supplied personal fact. Keep scenarios varied and unlike recent signatures.",
      ].join("\n"),
      input: JSON.stringify({
        learner: { ...input.profile, personalFact: useFact ? input.fact : null },
        allowedTopics: input.topics,
        grammar,
        recentSignatures: input.recentSignatures,
      }),
    });
    const allowedFactIds = useFact && input.fact ? [input.fact.id] : [];
    if (generated.targetGrammarId !== grammar.id || input.recentSignatures.includes(generated.signature) || JSON.stringify(generated.personalFactIds) !== JSON.stringify(allowedFactIds)) throw new Error("Unsafe scenario metadata");
    return { value: generated, model, promptVersion: PROMPT_VERSION, latencyMs: Date.now() - started, factIds: useFact && input.fact ? [input.fact.id] : [] };
  } catch {
    const fallback = fallbackScenario(grammar.id, useFact ? input.fact : null, input.topics, input.recentSignatures);
    return { value: fallback, model: "curated-fallback", promptVersion: PROMPT_VERSION, latencyMs: Date.now() - started, factIds: useFact && input.fact ? [input.fact.id] : [] };
  }
}

export async function assessAnswer(input: {
  grammarId: string;
  situation: string;
  goal: string;
  semanticRequirements: string[];
  referenceAnswers: string[];
  answer: string;
  hintLevel: number;
  speedRatio: number | null;
  largeRewriteCount: number;
}) {
  const grammar = grammarById.get(input.grammarId)!;
  const model = runtimeValue("OPENAI_ASSESSMENT_MODEL", ASSESSMENT_MODEL);
  const started = Date.now();
  try {
    const result = await callStructured<Omit<AssessmentDTO, "attemptId" | "pending">>({
      model,
      effort: "medium",
      schemaName: "grammar_reflex_assessment",
      schema: assessmentSchema,
      instructions: [
        "Role: assess a Japanese learner's production fairly and supportively.",
        "Judge whether the requested meaning is communicated, not whether the answer matches one reference string.",
        "Accept omitted subjects, natural word-order variation, politeness variation, and valid alternative grammar.",
        "Never mark the whole answer as meaning_failed for one particle or conjugation error.",
        "If meaning is clear but the requested target was not used, choose valid_different and set targetSuccess false.",
        "Give one primary correction, a natural corrected answer, and concise feedback. Scores use 0–4.",
        "Use speedRatio for recall only when it is not null; otherwise keep recall neutral at 2. Never mention that the learner was slow.",
        "Independence reflects hint use. Confidence reflects assessment confidence, not learner confidence.",
      ].join("\n"),
      input: JSON.stringify({ ...input, grammar }),
    });
    return { value: { ...result, pending: false }, model, promptVersion: PROMPT_VERSION, latencyMs: Date.now() - started };
  } catch {
    return {
      value: pendingAssessment(input.referenceAnswers[0] ?? grammar.examples[0].japanese),
      model: "pending-review",
      promptVersion: PROMPT_VERSION,
      latencyMs: Date.now() - started,
    };
  }
}

function fallbackScenario(grammarId: string, fact: { id: string; value: string } | null, topics: string[], recentSignatures: string[] = []): GeneratedScenario {
  const grammar = grammarById.get(grammarId)!;
  const candidates = topics.length ? topics : ["everyday life"];
  const topic = candidates.find((item) => !recentSignatures.includes(`${grammar.id}-${item.toLowerCase().replaceAll(" ", "-")}-${fact ? "personal" : "general"}`)) ?? candidates[recentSignatures.length % candidates.length];
  const personal = fact ? ` The situation can naturally involve ${fact.value}.` : "";
  return {
    targetGrammarId: grammar.id,
    difficulty: grammar.level === "N5" ? 2 : 3,
    situation: `A friend asks you a simple question about ${topic.toLowerCase()}.${personal}`,
    goal: `${grammar.intention}. Give one natural Japanese sentence.`,
    semanticRequirements: [grammar.intention],
    hints: [
      `Think about how Japanese helps you ${grammar.intention.toLowerCase()}.`,
      `The key idea is “${grammar.title.toLowerCase()}.”`,
      `Use the pattern ${grammar.structure}.`,
      grammar.construction,
      `${grammar.examples[0].japanese.slice(0, Math.max(3, Math.floor(grammar.examples[0].japanese.length * 0.55)))}＿＿＿`,
      `${grammar.examples[0].japanese} — ${grammar.examples[0].english}`,
    ],
    referenceAnswers: grammar.examples.map((example) => example.japanese).concat([grammar.examples[0].japanese]),
    topicTags: [topic],
    personalFactIds: fact ? [fact.id] : [],
    signature: `${grammar.id}-${topic.toLowerCase().replaceAll(" ", "-")}-${fact ? "personal" : "general"}${recentSignatures.length >= candidates.length ? `-${recentSignatures.length % 3}` : ""}`,
  };
}

function neutralDimensions(): DimensionScores {
  return { meaning: 2, targetGrammar: 2, conjugation: 2, particles: 2, naturalness: 2, vocabulary: 2, recall: 2, independence: 2, confidence: 2 };
}

function pendingAssessment(reference: string): Omit<AssessmentDTO, "attemptId"> {
  return {
    outcome: "small_error" as OutcomeCategory,
    headline: "Your answer is saved.",
    strengths: ["You completed the communication attempt."],
    primaryCorrection: "Assessment is temporarily unavailable, so this answer has not affected your grammar score.",
    correctedAnswer: reference,
    correctedSegments: [{ surface: reference, reading: null }],
    translation: "A reference example is shown while assessment is retried.",
    details: "You can continue now and revisit this saved answer later.",
    errorTags: [],
    targetSuccess: false,
    dimensions: neutralDimensions(),
    confidence: 0,
    pending: true,
  };
}
