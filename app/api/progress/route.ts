import { requireAppUser, unauthorized } from "../../../lib/auth";
import { getProgress } from "../../../lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await requireAppUser();
  if (!user) return unauthorized();
  return Response.json(await getProgress(user.id));
}
