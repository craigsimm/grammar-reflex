import { requireAppUser, unauthorized } from "../../../lib/auth";
import { createStudySession, nextStudyCard } from "../../../lib/db";
import type { Difficulty } from "../../../lib/types";

export async function POST(request: Request) {
  const user = await requireAppUser();
  if (!user) return unauthorized();
  try {
    const body = await request.json() as { collectionIds?: string[]; difficulties?: Difficulty[]; desiredCount?: number };
    const session = await createStudySession(user.id, body);
    if (!session) return Response.json({ error: "Unable to create session." }, { status: 400 });
    return Response.json(await nextStudyCard(user.id, session.id), { status: 201 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to create session." }, { status: 400 });
  }
}
