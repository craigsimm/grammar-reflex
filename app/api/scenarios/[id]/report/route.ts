import { requireAppUser, unauthorized } from "../../../../../lib/auth";
import { reportScenario } from "../../../../../lib/db";

const reasons = new Set(["confusing", "unsuitable", "repetitive", "sensitive"]);

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireAppUser();
  if (!user) return unauthorized();
  const { id } = await context.params;
  const body = await request.json() as { reason?: string; details?: string };
  const reason = body.reason && reasons.has(body.reason) ? body.reason : "confusing";
  const saved = await reportScenario(user.id, id, reason, body.details ?? "");
  if (!saved) return Response.json({ error: "Scenario not found." }, { status: 404 });
  return Response.json({ saved: true });
}
