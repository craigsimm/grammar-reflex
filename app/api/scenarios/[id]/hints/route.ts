import { requireAppUser, unauthorized } from "../../../../../lib/auth";
import { recordHint } from "../../../../../lib/db";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireAppUser();
  if (!user) return unauthorized();
  const { id } = await context.params;
  const body = await request.json() as { level?: number };
  const hint = await recordHint(user.id, id, Number(body.level ?? 1));
  if (!hint) return Response.json({ error: "No further hint is available." }, { status: 404 });
  return Response.json({ hint });
}
