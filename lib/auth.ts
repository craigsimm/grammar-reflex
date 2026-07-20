import { getChatGPTUser } from "../app/chatgpt-auth";
import { ensureUser } from "./db";

export async function requireAppUser() {
  const chatGPTUser = await getChatGPTUser();
  const identity = chatGPTUser
    ? { email: chatGPTUser.email, displayName: chatGPTUser.displayName }
    : process.env.NODE_ENV !== "production"
      ? { email: "preview@grammar-reflex.local", displayName: "Craig" }
      : null;
  if (!identity) return null;
  const id = await ensureUser(identity);
  return { id, ...identity };
}

export function unauthorized() {
  return Response.json({ error: "Sign in is required." }, { status: 401 });
}
