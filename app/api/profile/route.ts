import { requireAppUser, unauthorized } from "../../../lib/auth";
import { getBootstrap, updateProfileData } from "../../../lib/db";
import type { LearnerProfile, ProfileFact, TopicPreference } from "../../../lib/types";

export async function PUT(request: Request) {
  const user = await requireAppUser();
  if (!user) return unauthorized();
  const body = await request.json() as {
    profile?: LearnerProfile;
    facts?: ProfileFact[];
    topics?: TopicPreference[];
    studiedGrammarIds?: string[];
  };
  if (!body.profile || !Array.isArray(body.facts) || !Array.isArray(body.topics) || !Array.isArray(body.studiedGrammarIds)) {
    return Response.json({ error: "Profile data is incomplete." }, { status: 400 });
  }
  await updateProfileData(user.id, {
    profile: body.profile,
    facts: body.facts,
    topics: body.topics,
    studiedGrammarIds: body.studiedGrammarIds,
  });
  return Response.json(await getBootstrap(user.id));
}
