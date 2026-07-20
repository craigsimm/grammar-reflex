import { requireAppUser, unauthorized } from "../../../../../lib/auth";
import { getScenarioForUser, getTimingBaseline, saveAttempt } from "../../../../../lib/db";
import { assessAnswer } from "../../../../../lib/openai";
import type { AttemptTelemetry } from "../../../../../lib/types";

const parse = <T,>(value: unknown, fallback: T): T => {
  try { return typeof value === "string" ? JSON.parse(value) as T : fallback; } catch { return fallback; }
};

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireAppUser();
  if (!user) return unauthorized();
  const { id } = await context.params;
  const body = await request.json() as { clientAttemptId?: string; answer?: string; telemetry?: AttemptTelemetry };
  const answer = body.answer?.trim() ?? "";
  if (!body.clientAttemptId || !answer || answer.length > 500 || !body.telemetry) {
    return Response.json({ error: "A short Japanese answer is required." }, { status: 400 });
  }
  const scenario = await getScenarioForUser(user.id, id);
  if (!scenario) return Response.json({ error: "Scenario not found." }, { status: 404 });
  const completionMs = Math.max(0, body.telemetry.submittedAt - body.telemetry.startedAt);
  const timingBaseline = await getTimingBaseline(user.id, String(scenario.grammar_id));
  const assessed = await assessAnswer({
    grammarId: String(scenario.grammar_id),
    situation: String(scenario.situation),
    goal: String(scenario.goal),
    semanticRequirements: parse(scenario.semantic_requirements_json, [] as string[]),
    referenceAnswers: parse(scenario.reference_answers_json, [] as string[]),
    answer,
    hintLevel: body.telemetry.hintLevel,
    speedRatio: timingBaseline ? completionMs / timingBaseline : null,
    largeRewriteCount: body.telemetry.largeRewriteCount,
  });
  const assessment = await saveAttempt(user.id, scenario, {
    clientAttemptId: body.clientAttemptId,
    answer,
    telemetry: body.telemetry as unknown as Record<string, number | null>,
  }, assessed.value, {
    model: assessed.model,
    promptVersion: assessed.promptVersion,
    latencyMs: assessed.latencyMs,
  });
  return Response.json({ assessment });
}
