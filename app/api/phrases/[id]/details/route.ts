import { requireAppUser, unauthorized } from "../../../../../lib/auth";
import { completeErrorClassification, getPendingErrorForPhrase, getPhraseDetails } from "../../../../../lib/db";
import { classifyPhraseError } from "../../../../../lib/openai";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireAppUser();
  if (!user) return unauthorized();
  const phraseId = (await context.params).id;
  const pending = await getPendingErrorForPhrase(user.id, phraseId);
  if (pending) {
    const { value, ...metadata } = await classifyPhraseError(pending);
    await completeErrorClassification(user.id, pending.attemptId, value, metadata);
  }
  const details = await getPhraseDetails(user.id, phraseId);
  return details ? Response.json({ details }) : Response.json({ error: "Phrase not found." }, { status: 404 });
}
