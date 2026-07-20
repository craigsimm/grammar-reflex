import { requireAppUser, unauthorized } from "../../../lib/auth";
import { createCollection, listCollections } from "../../../lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await requireAppUser();
  if (!user) return unauthorized();
  return Response.json({ collections: await listCollections(user.id) });
}

export async function POST(request: Request) {
  const user = await requireAppUser();
  if (!user) return unauthorized();
  try {
    const body = await request.json() as { name?: unknown };
    return Response.json({ collection: await createCollection(user.id, body.name) }, { status: 201 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to create collection." }, { status: 400 });
  }
}
