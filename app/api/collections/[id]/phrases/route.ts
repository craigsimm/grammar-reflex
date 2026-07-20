import { requireAppUser, unauthorized } from "../../../../../lib/auth";
import { addPhrase } from "../../../../../lib/db";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireAppUser();
  if (!user) return unauthorized();
  try {
    const phrase = await addPhrase(user.id, (await context.params).id, await request.json() as Record<string, unknown>);
    return phrase ? Response.json({ phrase }, { status: 201 }) : Response.json({ error: "Collection not found." }, { status: 404 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to add phrase." }, { status: 400 });
  }
}
