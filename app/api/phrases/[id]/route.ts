import { requireAppUser, unauthorized } from "../../../../lib/auth";
import { deletePhrase, updatePhrase } from "../../../../lib/db";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireAppUser();
  if (!user) return unauthorized();
  try {
    const phrase = await updatePhrase(user.id, (await context.params).id, await request.json() as Record<string, unknown>);
    return phrase ? Response.json({ phrase }) : Response.json({ error: "Phrase not found." }, { status: 404 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to update phrase." }, { status: 400 });
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireAppUser();
  if (!user) return unauthorized();
  return await deletePhrase(user.id, (await context.params).id) ? new Response(null, { status: 204 }) : Response.json({ error: "Phrase not found." }, { status: 404 });
}
