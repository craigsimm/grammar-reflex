import { requireAppUser, unauthorized } from "../../../lib/auth";
import { chooseGrammar, createRun, getGenerationContext, saveScenario } from "../../../lib/db";
import { generateScenario } from "../../../lib/openai";
import type { PracticeMode } from "../../../lib/types";

const modes = new Set<PracticeMode>(["quick", "short", "mistakes", "target", "continue"]);

export async function POST(request: Request) {
  const user = await requireAppUser();
  if (!user) return unauthorized();
  try {
    const body = await request.json() as { mode?: PracticeMode; targetGrammarId?: string };
    const mode = body.mode && modes.has(body.mode) ? body.mode : "quick";
    const run = await createRun(user.id, mode, body.targetGrammarId);
    const grammar = await chooseGrammar(user.id, run.mode, body.targetGrammarId);
    const context = await getGenerationContext(user.id);
    const generated = await generateScenario({ grammarId: grammar.id, ...context });
    const scenario = await saveScenario(user.id, run, {
      grammarId: grammar.id,
      ...generated.value,
      factIds: generated.factIds,
      model: generated.model,
      promptVersion: generated.promptVersion,
    });
    return Response.json({ scenario }, { status: 201 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to create a scenario." }, { status: 500 });
  }
}
