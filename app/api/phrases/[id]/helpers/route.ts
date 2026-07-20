import { requireAppUser, unauthorized } from "../../../../../lib/auth";
import { getHelperCache, saveHelperCache } from "../../../../../lib/db";
import { generatePhraseHelper } from "../../../../../lib/openai";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireAppUser();
  if (!user) return unauthorized();
  const body = await request.json() as { kind?: string };
  if (body.kind !== "phrase" && body.kind !== "grammar") return Response.json({ error: "Choose phrase or grammar." }, { status: 400 });
  const phraseId = (await context.params).id;
  const cached = await getHelperCache(user.id, phraseId, body.kind);
  if (!cached) return Response.json({ error: "Phrase not found." }, { status: 404 });
  if (cached.value?.status === "ready") return Response.json({ helper: cached.value, cached: true });
  const { value, ...metadata } = await generatePhraseHelper(body.kind, cached.phrase);
  await saveHelperCache(user.id, phraseId, body.kind, value, metadata);
  return Response.json({ helper: value, cached: false });
}
