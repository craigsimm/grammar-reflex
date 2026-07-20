import { requireAppUser, unauthorized } from "../../../lib/auth";
import { getBootstrap } from "../../../lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await requireAppUser();
  if (!user) return unauthorized();
  try {
    return Response.json(await getBootstrap(user.id));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to load your learning profile." }, { status: 500 });
  }
}
