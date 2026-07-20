import { requireAppUser, unauthorized } from "../../../../../lib/auth";
import { nextStudyCard } from "../../../../../lib/db";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireAppUser();
  if (!user) return unauthorized();
  const value = await nextStudyCard(user.id, (await context.params).id);
  return value ? Response.json(value) : Response.json({ error: "Study session not found." }, { status: 404 });
}
