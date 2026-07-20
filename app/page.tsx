import { GrammarReflexApp } from "./grammar-reflex-app";
import { chatGPTSignInPath, getChatGPTUser } from "./chatgpt-auth";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getChatGPTUser();
  const isLocalPreview = process.env.NODE_ENV !== "production";

  if (!user && !isLocalPreview) {
    return (
      <main className="signin-shell">
        <section className="signin-card">
          <div className="brand-mark" aria-hidden="true">文</div>
          <p className="eyebrow">Private personal pilot</p>
          <h1>Grammar Reflex</h1>
          <p>
            Short Japanese recall practice that adapts to what you know,
            what you hesitate over, and what you want to say.
          </p>
          <a className="button button-primary" href={chatGPTSignInPath("/")}>
            Sign in with ChatGPT
          </a>
        </section>
      </main>
    );
  }

  return (
    <GrammarReflexApp
      viewer={{
        displayName: user?.displayName ?? "Craig",
        email: user?.email ?? "preview@grammar-reflex.local",
        isPreview: !user,
      }}
    />
  );
}
