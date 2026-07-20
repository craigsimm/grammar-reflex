import { requireAppUser, unauthorized } from "../../../../lib/auth";
import { deleteCollection, getCollection, updateCollection } from "../../../../lib/db";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireAppUser();
  if (!user) return unauthorized();
  const value = await getCollection(user.id, (await context.params).id);
  return value ? Response.json({ collection: value }) : Response.json({ error: "Collection not found." }, { status: 404 });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireAppUser();
  if (!user) return unauthorized();
  try {
    const body = await request.json() as { name?: unknown };
    const value = await updateCollection(user.id, (await context.params).id, body.name);
    return value ? Response.json({ collection: value }) : Response.json({ error: "Collection not found." }, { status: 404 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to update collection." }, { status: 400 });
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireAppUser();
  if (!user) return unauthorized();
  return await deleteCollection(user.id, (await context.params).id) ? new Response(null, { status: 204 }) : Response.json({ error: "Collection not found." }, { status: 404 });
}
