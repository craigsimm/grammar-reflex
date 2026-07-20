import { requireAppUser, unauthorized } from "../../../../../lib/auth";
import { completeErrorClassification, recordPhraseAttempt } from "../../../../../lib/db";
import { classifyPhraseError } from "../../../../../lib/openai";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireAppUser();
  if (!user) return unauthorized();
  try {
    const body = await request.json() as { clientAttemptId?: string; phraseId?: string; answer?: string; elapsedMs?: number };
    if (!body.clientAttemptId || !body.phraseId) return Response.json({ error: "Attempt and phrase IDs are required." }, { status: 400 });
    const saved = await recordPhraseAttempt(user.id, (await context.params).id, { clientAttemptId: body.clientAttemptId, phraseId: body.phraseId, answer: body.answer ?? "", elapsedMs: Number(body.elapsedMs ?? 0) });
    if (!saved) return Response.json({ error: "Session or phrase not found." }, { status: 404 });
    if (!saved.result) return Response.json({ error: "This attempt is still being saved. Please retry." }, { status: 409 });
    if (!saved.classificationInput) return Response.json(saved.result);
    const { value, ...metadata } = await classifyPhraseError(saved.classificationInput);
    return Response.json(await completeErrorClassification(user.id, saved.classificationInput.attemptId, value, metadata) ?? saved.result);
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to save answer." }, { status: 400 });
  }
}
