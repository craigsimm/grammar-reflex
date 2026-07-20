import { requireAppUser, unauthorized } from "../../../lib/auth";
import { updateSettingsData } from "../../../lib/db";
import type { LearnerSettings } from "../../../lib/types";

export async function PUT(request: Request) {
  const user = await requireAppUser();
  if (!user) return unauthorized();
  const settings = await request.json() as LearnerSettings;
  await updateSettingsData(user.id, settings);
  return Response.json({ settings });
}
