"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { detectSubstantialRewrite } from "../lib/adaptive.mjs";
import { parseCommaList } from "../lib/comma-list.mjs";
import type {
  AssessmentDTO,
  BootstrapDTO,
  LearnerProfile,
  LearnerSettings,
  PracticeMode,
  ProfileFact,
  ProgressDTO,
  ScenarioDTO,
} from "../lib/types";

type Screen = "home" | "practice" | "progress" | "profile" | "settings";
type Viewer = { displayName: string; email: string; isPreview: boolean };

const navItems: Array<{ id: Screen; label: string; glyph: string }> = [
  { id: "home", label: "Home", glyph: "家" },
  { id: "practice", label: "Practice", glyph: "文" },
  { id: "progress", label: "Progress", glyph: "伸" },
  { id: "profile", label: "Profile", glyph: "私" },
  { id: "settings", label: "Settings", glyph: "整" },
];

const onboardingFactFields = [
  { kind: "Family", label: "Family", placeholder: "My partner, children, or relatives…" },
  { kind: "Job", label: "Job", placeholder: "What I do for work…" },
  { kind: "Workplace", label: "Workplace", placeholder: "Where or what kind of place I work…" },
  { kind: "Pet", label: "Pets", placeholder: "My pets and their names…" },
] as const;

async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options?.headers ?? {}) },
  });
  const payload = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? "Something went wrong.");
  return payload;
}

export function GrammarReflexApp({ viewer }: { viewer: Viewer }) {
  const [screen, setScreen] = useState<Screen>("home");
  const [data, setData] = useState<BootstrapDTO | null>(null);
  const [scenario, setScenario] = useState<ScenarioDTO | null>(null);
  const [assessment, setAssessment] = useState<AssessmentDTO | null>(null);
  const [answer, setAnswer] = useState("");
  const [hint, setHint] = useState<{ level: number; text: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportSaved, setReportSaved] = useState(false);
  const attemptClientId = useRef("");
  const telemetry = useRef({
    startedAt: Date.now(), firstInputAt: null as number | null, lastEditAt: null as number | null,
    pauseCount: 0, editCount: 0, largeRewriteCount: 0,
  });

  useEffect(() => {
    api<BootstrapDTO>("/api/bootstrap")
      .then(setData)
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Unable to load Grammar Reflex."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!data) return;
    const root = document.documentElement;
    root.dataset.theme = data.settings.theme;
    root.dataset.textSize = data.settings.textSize;
    root.dataset.reduceMotion = String(data.settings.reducedMotion);
  }, [data]);

  const displayName = data?.profile.preferredName || viewer.displayName.split(" ")[0] || "there";

  const resetTelemetry = () => {
    attemptClientId.current = crypto.randomUUID();
    telemetry.current = { startedAt: Date.now(), firstInputAt: null, lastEditAt: null, pauseCount: 0, editCount: 0, largeRewriteCount: 0 };
  };

  async function startPractice(mode: PracticeMode, targetGrammarId?: string) {
    setWorking(true);
    setError("");
    setPickerOpen(false);
    setAssessment(null);
    setHint(null);
    setAnswer("");
    setScreen("practice");
    try {
      const result = await api<{ scenario: ScenarioDTO }>("/api/scenarios", {
        method: "POST",
        body: JSON.stringify({ mode, targetGrammarId }),
      });
      setScenario(result.scenario);
      resetTelemetry();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "A scenario could not be prepared.");
    } finally {
      setWorking(false);
    }
  }

  function updateAnswer(value: string) {
    const now = Date.now();
    if (telemetry.current.firstInputAt === null && value.length > 0) telemetry.current.firstInputAt = now;
    if (telemetry.current.lastEditAt && now - telemetry.current.lastEditAt > 2_000) telemetry.current.pauseCount += 1;
    if (detectSubstantialRewrite(answer, value)) telemetry.current.largeRewriteCount += 1;
    telemetry.current.lastEditAt = now;
    telemetry.current.editCount += 1;
    setAnswer(value);
  }

  async function requestHint() {
    if (!scenario || working) return;
    setWorking(true);
    setError("");
    try {
      const nextLevel = Math.min(6, (hint?.level ?? 0) + 1);
      const result = await api<{ hint: { level: number; text: string } }>(`/api/scenarios/${scenario.id}/hints`, {
        method: "POST",
        body: JSON.stringify({ level: nextLevel }),
      });
      setHint(result.hint);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "A hint is not available right now.");
    } finally {
      setWorking(false);
    }
  }

  async function submitAnswer() {
    if (!scenario || !answer.trim() || working) return;
    setWorking(true);
    setError("");
    try {
      const result = await api<{ assessment: AssessmentDTO }>(`/api/scenarios/${scenario.id}/attempts`, {
        method: "POST",
        body: JSON.stringify({
          clientAttemptId: attemptClientId.current || crypto.randomUUID(),
          answer,
          telemetry: {
            startedAt: telemetry.current.startedAt,
            firstInputAt: telemetry.current.firstInputAt,
            submittedAt: Date.now(),
            pauseCount: telemetry.current.pauseCount,
            editCount: telemetry.current.editCount,
            largeRewriteCount: telemetry.current.largeRewriteCount,
            hintLevel: hint?.level ?? 0,
          },
        }),
      });
      setAssessment(result.assessment);
      api<ProgressDTO>("/api/progress").then((progress) => setData((current) => current ? { ...current, progress } : current)).catch(() => undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your answer could not be assessed.");
    } finally {
      setWorking(false);
    }
  }

  async function report(reason: string) {
    if (!scenario) return;
    await api(`/api/scenarios/${scenario.id}/report`, { method: "POST", body: JSON.stringify({ reason }) });
    setReportOpen(false);
    setReportSaved(true);
  }

  async function persistProfile(next: BootstrapDTO) {
    setWorking(true);
    setError("");
    try {
      const saved = await api<BootstrapDTO>("/api/profile", {
        method: "PUT",
        body: JSON.stringify({
          profile: next.profile,
          facts: next.facts,
          topics: next.topics,
          studiedGrammarIds: next.grammar.filter((item) => item.studied).map((item) => item.id),
        }),
      });
      setData(saved);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your profile could not be saved.");
    } finally {
      setWorking(false);
    }
  }

  async function updateSetting<K extends keyof LearnerSettings>(key: K, value: LearnerSettings[K]) {
    if (!data) return;
    const settings = { ...data.settings, [key]: value };
    setData({ ...data, settings });
    try {
      await api("/api/settings", { method: "PUT", body: JSON.stringify(settings) });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "That setting could not be saved.");
    }
  }

  if (loading) return <LoadingView />;
  if (!data) return <FatalView message={error || "Grammar Reflex could not start."} />;
  if (!data.profile.onboardingComplete) {
    return <Onboarding data={data} busy={working} error={error} onSave={persistProfile} />;
  }

  return (
    <div className="app-shell">
      <aside className="side-nav" aria-label="Primary navigation">
        <button className="brand-lockup" onClick={() => setScreen("home")} aria-label="Grammar Reflex home">
          <span className="brand-mark" aria-hidden="true">文</span>
          <span><strong>Grammar</strong><small>Reflex</small></span>
        </button>
        <nav>
          {navItems.map((item) => (
            <button key={item.id} className={`nav-item ${screen === item.id ? "active" : ""}`} onClick={() => setScreen(item.id)} aria-current={screen === item.id ? "page" : undefined}>
              <span aria-hidden="true">{item.glyph}</span>{item.label}
            </button>
          ))}
        </nav>
        <div className="side-note"><span className="status-dot" />Every answer is saved</div>
      </aside>

      <main className={`main-content ${screen === "practice" ? "practice-focus" : ""}`}>
        {viewer.isPreview && <div className="preview-note">Local preview · signed in as Craig</div>}
        {error && <div className="inline-alert" role="alert"><span>!</span>{error}<button onClick={() => setError("")} aria-label="Dismiss error">×</button></div>}
        {screen === "home" && <HomeView name={displayName} data={data} onStart={startPractice} onOpenPicker={() => setPickerOpen(true)} onNavigate={setScreen} />}
        {screen === "practice" && <PracticeView
          scenario={scenario} assessment={assessment} answer={answer} hint={hint} busy={working}
          settings={data.settings} reportOpen={reportOpen} reportSaved={reportSaved}
          onAnswer={updateAnswer} onHint={requestHint} onSubmit={submitAnswer}
          onReportOpen={() => setReportOpen((value) => !value)} onReport={report}
          onRetry={() => { if (assessment?.pending) void submitAnswer(); else { setAssessment(null); setHint(null); setAnswer(""); resetTelemetry(); } }}
          onContinue={() => startPractice(scenario?.mode === "short" ? "continue" : scenario?.mode ?? "quick")}
          onStop={() => { setScreen("home"); setScenario(null); setAssessment(null); }}
          onPickMode={() => setScreen("home")}
        />}
        {screen === "progress" && <ProgressView progress={data.progress} onPractice={(id) => startPractice("target", id)} />}
        {screen === "profile" && <ProfileView data={data} busy={working} onChange={setData} onSave={persistProfile} />}
        {screen === "settings" && <SettingsView settings={data.settings} onChange={updateSetting} viewer={viewer} />}
      </main>

      <nav className="bottom-nav" aria-label="Primary navigation">
        {navItems.map((item) => (
          <button key={item.id} className={screen === item.id ? "active" : ""} onClick={() => setScreen(item.id)} aria-current={screen === item.id ? "page" : undefined}>
            <span aria-hidden="true">{item.glyph}</span><small>{item.label}</small>
          </button>
        ))}
      </nav>

      {pickerOpen && <GrammarPicker grammar={data.grammar.filter((item) => item.studied)} onChoose={(id) => startPractice("target", id)} onClose={() => setPickerOpen(false)} />}
    </div>
  );
}

function LoadingView() {
  return <main className="loading-shell"><div className="brand-mark">文</div><p>Preparing one small step…</p><span className="loading-line" /></main>;
}

function FatalView({ message }: { message: string }) {
  return <main className="signin-shell"><section className="signin-card"><div className="brand-mark">文</div><h1>We couldn’t open your practice.</h1><p>{message}</p><button className="button button-primary" onClick={() => location.reload()}>Try again</button></section></main>;
}

function HomeView({ name, data, onStart, onOpenPicker, onNavigate }: {
  name: string; data: BootstrapDTO; onStart: (mode: PracticeMode) => void; onOpenPicker: () => void; onNavigate: (screen: Screen) => void;
}) {
  return (
    <div className="page home-page">
      <header className="page-header home-header">
        <div><p className="eyebrow">こんにちは、{name}</p><h1>What would you like to say today?</h1><p>Pick one small practice. You can stop after any answer.</p></div>
        <button className="avatar-button" onClick={() => onNavigate("profile")} aria-label="Open profile">{name.slice(0, 1).toUpperCase()}</button>
      </header>

      <section className="hero-practice-card">
        <div className="hero-copy"><span className="mode-kicker"><span className="pulse-dot" />Ready in under a minute</span><h2>One quick scenario</h2><p>A fresh situation, chosen from grammar you have already studied.</p></div>
        <button className="button button-primary button-large" onClick={() => onStart("quick")}>Start practising <span aria-hidden="true">→</span></button>
      </section>

      <section className="section-block">
        <div className="section-heading"><div><p className="eyebrow">Choose your pace</p><h2>Keep it light</h2></div></div>
        <div className="mode-grid">
          <button className="mode-card" onClick={() => onStart("short")}><span className="mode-icon">三</span><strong>Three scenarios</strong><small>A short adaptive round</small><span className="card-arrow">→</span></button>
          <button className="mode-card" onClick={() => onStart("continue")}><span className="mode-icon">続</span><strong>Keep going</strong><small>Continue while interested</small><span className="card-arrow">→</span></button>
          <button className="mode-card" onClick={() => onStart("mistakes")}><span className="mode-icon">直</span><strong>Recent mistakes</strong><small>New contexts, familiar weak spots</small><span className="card-arrow">→</span></button>
          <button className="mode-card" onClick={onOpenPicker}><span className="mode-icon">選</span><strong>Choose grammar</strong><small>Find it by form or meaning</small><span className="card-arrow">→</span></button>
        </div>
      </section>

      <section className="section-block">
        <div className="section-heading"><div><p className="eyebrow">Useful signals</p><h2>Your learning, in plain language</h2></div><button className="text-button" onClick={() => onNavigate("progress")}>See progress →</button></div>
        <div className="insight-grid">
          {data.progress.insights.slice(0, 3).map((insight) => <article className={`insight-card ${insight.tone}`} key={insight.id}><span className="insight-label">{insight.label}</span><strong>{insight.value}</strong><p>{insight.detail}</p></article>)}
          <article className="insight-card activity"><span className="insight-label">Recently</span><strong>{data.progress.recentCount} scenarios</strong><p>Each saved response adds to your learning history.</p></article>
        </div>
      </section>
    </div>
  );
}

function PracticeView(props: {
  scenario: ScenarioDTO | null; assessment: AssessmentDTO | null; answer: string;
  hint: { level: number; text: string } | null; busy: boolean; settings: LearnerSettings;
  reportOpen: boolean; reportSaved: boolean; onAnswer: (value: string) => void; onHint: () => void;
  onSubmit: () => void; onReportOpen: () => void; onReport: (reason: string) => void;
  onRetry: () => void; onContinue: () => void; onStop: () => void; onPickMode: () => void;
}) {
  const { scenario, assessment, busy } = props;
  if (busy && !scenario) return <div className="practice-loading"><span className="loading-orb">文</span><h1>Making a fresh situation…</h1><p>Something short and useful is on its way.</p></div>;
  if (!scenario) return <div className="empty-state"><h1>Choose a practice from Home.</h1><button className="button button-primary" onClick={props.onPickMode}>Choose a mode</button></div>;
  if (assessment) return <FeedbackView assessment={assessment} settings={props.settings} busy={busy} onRetry={props.onRetry} onContinue={props.onContinue} onStop={props.onStop} />;

  return (
    <div className="practice-page">
      <header className="practice-header">
        <button className="icon-button" onClick={props.onStop} aria-label="Stop and return home">←</button>
        <div className="practice-meta"><span>{scenario.mode === "target" ? scenario.targetLabel : "Adaptive practice"}</span>{scenario.progress && scenario.progress.desired > 1 && <small>{scenario.progress.current} of {scenario.progress.desired}</small>}</div>
        <button className="icon-button" onClick={props.onReportOpen} aria-label="Report this scenario">···</button>
        {props.reportOpen && <div className="report-menu" role="menu"><strong>What feels off?</strong>{["confusing", "unsuitable", "repetitive", "sensitive"].map((reason) => <button key={reason} onClick={() => props.onReport(reason)}>{reason[0].toUpperCase() + reason.slice(1)}</button>)}</div>}
      </header>
      {props.reportSaved && <div className="saved-toast" role="status">Thanks — your report was saved.</div>}
      <section className="scenario-card">
        <div className="scenario-block"><span className="scenario-label"><i aria-hidden="true">1</i>Situation</span><p>{scenario.situation}</p></div>
        <div className="goal-block"><span className="scenario-label"><i aria-hidden="true">2</i>Your goal</span><h1>{scenario.goal}</h1></div>
      </section>
      {props.hint && <div className="hint-card" role="status"><div><span>Hint {props.hint.level} of 6</span><div className="hint-dots" aria-hidden="true">{[1,2,3,4,5,6].map((level) => <i key={level} className={level <= props.hint!.level ? "filled" : ""} />)}</div></div><p>{props.hint.text}</p></div>}
      <div className="answer-area">
        <label htmlFor="japanese-answer">Your Japanese response</label>
        <textarea id="japanese-answer" autoFocus value={props.answer} onChange={(event) => props.onAnswer(event.target.value)} placeholder="日本語で答えてください…" rows={4} lang="ja" maxLength={500} />
        <div className="answer-actions"><button className="button button-quiet" onClick={props.onHint} disabled={busy || props.hint?.level === 6}>Give me a hint</button><button className="button button-primary" onClick={props.onSubmit} disabled={busy || !props.answer.trim()}>{busy ? "Checking gently…" : "Check my answer"}</button></div>
        <p className="privacy-note"><span aria-hidden="true">○</span>No timer is shown. Your response is saved when you submit.</p>
      </div>
    </div>
  );
}

function FeedbackView({ assessment, settings, busy, onRetry, onContinue, onStop }: {
  assessment: AssessmentDTO; settings: LearnerSettings; busy: boolean; onRetry: () => void; onContinue: () => void; onStop: () => void;
}) {
  const outcomeLabel = assessment.pending ? "Saved for later review" : {
    correct: "Meaning communicated", small_error: "Clear with a small fix", valid_different: "Valid alternative", unnatural: "Understandable — let’s smooth it", meaning_failed: "Let’s rebuild the meaning",
  }[assessment.outcome];
  return (
    <div className="feedback-page">
      <header className="feedback-heading"><span className={`result-mark ${assessment.outcome}`} aria-hidden="true">{assessment.pending ? "○" : assessment.outcome === "correct" ? "✓" : "↗"}</span><div><p className="eyebrow">{outcomeLabel}</p><h1>{assessment.headline}</h1></div></header>
      <section className="feedback-card positive"><span className="feedback-label">What worked</span><ul>{assessment.strengths.map((item) => <li key={item}>{item}</li>)}</ul></section>
      <section className="feedback-card correction"><span className="feedback-label">Most useful adjustment</span><p>{assessment.primaryCorrection}</p></section>
      <section className="natural-answer"><span className="feedback-label">A natural example</span><p className="japanese-answer"><RubyText segments={assessment.correctedSegments} furigana={settings.furigana} /></p>{settings.romaji && <p className="reading-line">{toRomaji(assessment.correctedSegments.map((segment) => segment.reading ?? segment.surface).join(""))}</p>}{settings.translations && <p className="translation">{assessment.translation}</p>}</section>
      <details className="details-card" open={settings.feedbackDetail === "detailed"}><summary>See the fuller explanation</summary><p>{assessment.details}</p><DimensionBars dimensions={assessment.dimensions} /></details>
      <div className="feedback-actions"><button className="button button-quiet" onClick={onRetry} disabled={busy}>{assessment.pending ? (busy ? "Retrying…" : "Retry assessment") : "Try this one again"}</button><button className="button button-primary" onClick={onContinue} disabled={busy}>{busy ? "Preparing…" : assessment.pending ? "Skip for now" : "Do one more"}</button></div>
      <button className="text-button centered" onClick={onStop}>Stop here — everything is saved</button>
    </div>
  );
}

function RubyText({ segments, furigana }: { segments: AssessmentDTO["correctedSegments"]; furigana: boolean }) {
  return <>{segments.map((segment, index) => segment.reading && furigana ? <ruby key={`${segment.surface}-${index}`}>{segment.surface}<rt>{segment.reading}</rt></ruby> : <span key={`${segment.surface}-${index}`}>{segment.surface}</span>)}</>;
}

function DimensionBars({ dimensions }: { dimensions: AssessmentDTO["dimensions"] }) {
  const items = [["Meaning", dimensions.meaning], ["Target grammar", dimensions.targetGrammar], ["Conjugation", dimensions.conjugation], ["Particles", dimensions.particles], ["Naturalness", dimensions.naturalness]] as const;
  return <div className="dimension-list">{items.map(([label, score]) => <div key={label}><span>{label}</span><div className="mini-track"><i style={{ width: `${score / 4 * 100}%` }} /></div><strong>{score.toFixed(1)}</strong></div>)}</div>;
}

function ProgressView({ progress, onPractice }: { progress: ProgressDTO; onPractice: (id: string) => void }) {
  const activeGrammar = progress.grammar.filter((item) => item.attempts > 0);
  return <div className="page"><header className="page-header"><div><p className="eyebrow">Progress without pressure</p><h1>What your answers are showing</h1><p>These signals help choose your next scenarios. They are not grades.</p></div></header>
    <div className="stat-strip"><div><strong>{progress.recentCount}</strong><span>scenarios in 7 days</span></div><div><strong>{progress.monthCount}</strong><span>scenarios in 30 days</span></div><div><strong>{activeGrammar.length}</strong><span>grammar points practised</span></div></div>
    <section className="section-block"><div className="section-heading"><h2>Current signals</h2></div><div className="insight-grid">{progress.insights.map((insight) => <article key={insight.id} className={`insight-card ${insight.tone}`}><span className="insight-label">{insight.label}</span><strong>{insight.value}</strong><p>{insight.detail}</p>{insight.grammarId && <button className="text-button" onClick={() => onPractice(insight.grammarId!)}>Practise this →</button>}</article>)}</div></section>
    <section className="section-block"><div className="section-heading"><h2>Grammar recall</h2></div>{activeGrammar.length ? <div className="grammar-progress-list">{activeGrammar.slice(0, 12).map((item) => <article key={item.id}><div><span>{item.structure}</span><strong>{item.title}</strong><small>{item.attempts} attempts · {item.hints} with hints</small></div><div className="mastery"><span>{Math.round(item.mastery / 4 * 100)}%</span><div className="mastery-track"><i style={{ width: `${item.mastery / 4 * 100}%` }} /></div></div><button className="button button-quiet" onClick={() => onPractice(item.id)}>Practise</button></article>)}</div> : <div className="empty-panel"><span>伸</span><h3>Your first insight starts with one answer.</h3><p>There is nothing to catch up on.</p></div>}</section>
    {progress.errorPatterns.length > 0 && <section className="section-block"><div className="section-heading"><h2>Recurring patterns</h2></div><div className="tag-cloud">{progress.errorPatterns.map((item) => <span key={item.label}>{item.label}<strong>{item.count}</strong></span>)}</div></section>}
  </div>;
}

function ProfileView({ data, busy, onChange, onSave }: { data: BootstrapDTO; busy: boolean; onChange: (value: BootstrapDTO) => void; onSave: (value: BootstrapDTO) => Promise<void> }) {
  const [goalText, setGoalText] = useState(() => data.profile.goals.join(", "));
  const [interestText, setInterestText] = useState(() => data.profile.interests.join(", "));
  const studiedCount = data.grammar.filter((item) => item.studied).length;
  const updateProfile = (patch: Partial<LearnerProfile>) => onChange({ ...data, profile: { ...data.profile, ...patch } });
  const addFact = () => onChange({ ...data, facts: [...data.facts, { id: crypto.randomUUID(), kind: "About me", value: "", enabled: true }] });
  const saveProfile = () => {
    const next = { ...data, profile: { ...data.profile, goals: parseCommaList(goalText), interests: parseCommaList(interestText) } };
    onChange(next);
    void onSave(next);
  };
  return <div className="page"><header className="page-header"><div><p className="eyebrow">Your practice ingredients</p><h1>Profile</h1><p>Only enabled details can appear in new scenarios.</p></div><button className="button button-primary" onClick={saveProfile} disabled={busy}>{busy ? "Saving…" : "Save changes"}</button></header>
    <section className="form-card"><h2>Learning profile</h2><div className="form-grid"><label>Preferred name<input value={data.profile.preferredName} onChange={(event) => updateProfile({ preferredName: event.target.value })} /></label><label>Current level<select value={data.profile.level} onChange={(event) => updateProfile({ level: event.target.value as "N5" | "N4" })}><option value="N5">JLPT N5</option><option value="N4">JLPT N4</option></select></label><label className="full">Learning goals<input value={goalText} onChange={(event) => setGoalText(event.target.value)} placeholder="Conversation, travel…" /></label><label className="full">Interests<input value={interestText} onChange={(event) => setInterestText(event.target.value)} placeholder="Technology, GeoGuessr…" /></label></div></section>
    <section className="form-card"><div className="section-heading"><div><h2>Personal details</h2><p>Disable a fact to keep it without using it.</p></div><button className="button button-quiet" onClick={addFact}>Add a fact</button></div><div className="fact-list">{data.facts.map((fact) => <div className="fact-row" key={fact.id}><input aria-label="Fact type" value={fact.kind} onChange={(event) => onChange({ ...data, facts: data.facts.map((item) => item.id === fact.id ? { ...item, kind: event.target.value } : item) })} /><input aria-label="Fact value" value={fact.value} onChange={(event) => onChange({ ...data, facts: data.facts.map((item) => item.id === fact.id ? { ...item, value: event.target.value } : item) })} placeholder="Mochi is my dog" /><label className="switch"><input type="checkbox" checked={fact.enabled} onChange={(event) => onChange({ ...data, facts: data.facts.map((item) => item.id === fact.id ? { ...item, enabled: event.target.checked } : item) })} /><span />Use</label><button className="remove-button" onClick={() => onChange({ ...data, facts: data.facts.filter((item) => item.id !== fact.id) })} aria-label={`Remove ${fact.kind}`}>×</button></div>)}</div></section>
    <section className="form-card"><div className="section-heading"><div><h2>Studied grammar</h2><p>{studiedCount} points currently in your practice pool.</p></div></div><GrammarChecklist data={data} onChange={onChange} /></section>
    <section className="form-card"><h2>Scenario topics</h2><div className="topic-grid">{data.topics.map((topic) => <label key={topic.topic} className={`topic-option ${topic.excluded ? "excluded" : ""}`}><input type="checkbox" checked={!topic.excluded} onChange={(event) => onChange({ ...data, topics: data.topics.map((item) => item.topic === topic.topic ? { ...item, excluded: !event.target.checked } : item) })} /><span>{topic.topic}</span><small>{topic.excluded ? "Excluded" : topic.weight > .65 ? "More often" : topic.weight < .35 ? "Less often" : "Balanced"}</small></label>)}</div></section>
  </div>;
}

function SettingsView({ settings, onChange, viewer }: { settings: LearnerSettings; onChange: <K extends keyof LearnerSettings>(key: K, value: LearnerSettings[K]) => void; viewer: Viewer }) {
  return <div className="page settings-page"><header className="page-header"><div><p className="eyebrow">Make practice comfortable</p><h1>Settings</h1><p>Changes save immediately.</p></div></header>
    <section className="form-card settings-group"><h2>Display</h2><SettingSelect label="Theme" detail="Use your device theme or choose one." value={settings.theme} onChange={(value) => onChange("theme", value as LearnerSettings["theme"])} options={["system", "light", "dark"]} /><SettingSelect label="Text size" detail="Japanese and interface text scale together." value={settings.textSize} onChange={(value) => onChange("textSize", value as LearnerSettings["textSize"])} options={["standard", "large", "extra-large"]} /><SettingToggle label="Reduce animation" detail="Use quieter, near-instant transitions." checked={settings.reducedMotion} onChange={(value) => onChange("reducedMotion", value)} /></section>
    <section className="form-card settings-group"><h2>Japanese support</h2><SettingToggle label="Show furigana" detail="Show readings above kanji in corrected examples." checked={settings.furigana} onChange={(value) => onChange("furigana", value)} /><SettingToggle label="Show romaji" detail="Optional reading support beneath examples." checked={settings.romaji} onChange={(value) => onChange("romaji", value)} /><SettingToggle label="Show English translations" detail="Keep translations visible in feedback." checked={settings.translations} onChange={(value) => onChange("translations", value)} /></section>
    <section className="form-card settings-group"><h2>Feedback</h2><SettingSelect label="Default detail" detail="Long explanations stay optional." value={settings.feedbackDetail} onChange={(value) => onChange("feedbackDetail", value as LearnerSettings["feedbackDetail"])} options={["brief", "balanced", "detailed"]} /></section>
    <section className="account-card"><div className="avatar-button">{viewer.displayName.slice(0,1).toUpperCase()}</div><div><strong>{viewer.displayName}</strong><span>{viewer.email}</span></div>{!viewer.isPreview && <a className="text-button" href="/signout-with-chatgpt?return_to=%2F">Sign out</a>}</section>
  </div>;
}

function SettingToggle({ label, detail, checked, onChange }: { label: string; detail: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <label className="setting-row"><span><strong>{label}</strong><small>{detail}</small></span><span className="toggle"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /><i /></span></label>;
}

function SettingSelect({ label, detail, value, options, onChange }: { label: string; detail: string; value: string; options: string[]; onChange: (value: string) => void }) {
  return <label className="setting-row"><span><strong>{label}</strong><small>{detail}</small></span><select value={value} onChange={(event) => onChange(event.target.value)}>{options.map((option) => <option value={option} key={option}>{option.replace("-", " ")}</option>)}</select></label>;
}

function GrammarChecklist({ data, onChange }: { data: BootstrapDTO; onChange: (value: BootstrapDTO) => void }) {
  return <div className="grammar-checklist">{["N5", "N4"].map((level) => <div key={level}><h3>JLPT {level}</h3><div>{data.grammar.filter((item) => item.level === level).map((grammar) => <label key={grammar.id} className={grammar.studied ? "selected" : ""}><input type="checkbox" checked={grammar.studied} onChange={(event) => onChange({ ...data, grammar: data.grammar.map((item) => item.id === grammar.id ? { ...item, studied: event.target.checked } : item) })} /><span><strong>{grammar.structure}</strong><small>{grammar.title}</small></span></label>)}</div></div>)}</div>;
}

function GrammarPicker({ grammar, onChoose, onClose }: { grammar: BootstrapDTO["grammar"]; onChoose: (id: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => grammar.filter((item) => `${item.structure} ${item.title} ${item.intention} ${item.searchTerms.join(" ")}`.toLowerCase().includes(query.toLowerCase())), [grammar, query]);
  return <div className="modal-backdrop" role="presentation" onMouseDown={onClose}><section className="picker-modal" role="dialog" aria-modal="true" aria-labelledby="picker-title" onMouseDown={(event) => event.stopPropagation()}><header><div><p className="eyebrow">Target grammar</p><h2 id="picker-title">What do you want to retrieve faster?</h2></div><button className="icon-button" onClick={onClose} aria-label="Close">×</button></header><label className="search-field"><span aria-hidden="true">⌕</span><input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search “I plan to…” or ～つもりです" /></label><div className="picker-list">{filtered.map((item) => <button key={item.id} onClick={() => onChoose(item.id)}><span className="level-pill">{item.level}</span><div><strong>{item.structure}</strong><span>{item.title}</span><small>{item.intention}</small></div><i>→</i></button>)}</div>{filtered.length === 0 && <p className="no-results">No studied grammar matches that search.</p>}</section></div>;
}

function Onboarding({ data, busy, error, onSave }: { data: BootstrapDTO; busy: boolean; error: string; onSave: (next: BootstrapDTO) => Promise<void> }) {
  const step = Math.min(4, data.profile.onboardingStep);
  const [draft, setDraft] = useState(data);
  const [goalText, setGoalText] = useState(() => data.profile.goals.join(", "));
  const [interestText, setInterestText] = useState(() => data.profile.interests.join(", "));
  const steps = ["About you", "Grammar", "Goals", "Personal details", "Preferences"];
  const saveStep = async (skipAll = false) => {
    const complete = skipAll || step === steps.length - 1;
    const facts = draft.facts.filter((fact) => fact.value.trim()).map((fact) => ({ ...fact, kind: fact.kind.trim() || "Other", value: fact.value.trim() }));
    const next = { ...draft, facts, profile: { ...draft.profile, goals: parseCommaList(goalText), interests: parseCommaList(interestText), onboardingStep: complete ? steps.length : step + 1, onboardingComplete: complete } };
    setDraft(next);
    await onSave(next);
  };
  const updateProfile = (patch: Partial<LearnerProfile>) => setDraft((current) => ({ ...current, profile: { ...current.profile, ...patch } }));
  const updateFact = (kind: string, value: string) => setDraft((current) => {
    const existing = current.facts.find((fact) => fact.kind === kind);
    return {
      ...current,
      facts: existing
        ? current.facts.map((fact) => fact.id === existing.id ? { ...fact, value } : fact)
        : value ? [...current.facts, { id: crypto.randomUUID(), kind, value, enabled: true }] : current.facts,
    };
  });
  const primaryFactIds = new Set(onboardingFactFields.map((field) => draft.facts.find((fact) => fact.kind === field.kind)?.id).filter(Boolean));
  const customFacts = draft.facts.filter((fact) => !primaryFactIds.has(fact.id));
  return <main className="onboarding-shell"><header className="onboarding-top"><div className="brand-lockup"><span className="brand-mark">文</span><span><strong>Grammar</strong><small>Reflex</small></span></div><button className="text-button" onClick={() => saveStep(true)} disabled={busy}>Skip onboarding</button></header><section className="onboarding-card"><div className="onboarding-progress"><span>Step {step + 1} of {steps.length}</span><div>{steps.map((label, index) => <i key={label} className={index <= step ? "active" : ""} />)}</div></div><p className="eyebrow">{steps[step]}</p>
    {step === 0 && <div className="onboarding-content"><h1>Let’s make practice feel like yours.</h1><p>Every question is optional. You can change this later.</p><label>What should we call you?<input autoFocus value={draft.profile.preferredName} onChange={(event) => updateProfile({ preferredName: event.target.value })} placeholder="Craig" /></label><fieldset><legend>Where are you now?</legend><div className="choice-row">{["N5", "N4"].map((level) => <button key={level} className={draft.profile.level === level ? "selected" : ""} onClick={() => updateProfile({ level: level as "N5" | "N4" })}><strong>JLPT {level}</strong><span>{level === "N5" ? "Building foundations" : "Moving into intermediate"}</span></button>)}</div></fieldset></div>}
    {step === 1 && <div className="onboarding-content wide"><h1>Which grammar have you studied?</h1><p>Only selected grammar will appear in practice. Recognition is enough — this app helps turn it into recall.</p><GrammarChecklist data={draft} onChange={setDraft} /></div>}
    {step === 2 && <div className="onboarding-content"><h1>What brings you to Japanese?</h1><p>A few words are enough. Separate ideas with commas.</p><label>Learning goals<input value={goalText} onChange={(event) => setGoalText(event.target.value)} placeholder="Conversation, travel in Japan" /></label><label>Interests<input value={interestText} onChange={(event) => setInterestText(event.target.value)} placeholder="Technology, electronics, GeoGuessr" /></label></div>}
    {step === 3 && <div className="onboarding-content wide"><h1>Tell us a little about your life.</h1><p>Write only what you would be comfortable seeing in a practice scenario. Every field is optional.</p><div className="onboarding-fact-fields">{onboardingFactFields.map((field) => <label className="onboarding-fact-field" key={field.kind}><span>{field.label}</span><input value={draft.facts.find((fact) => fact.kind === field.kind)?.value ?? ""} onChange={(event) => updateFact(field.kind, event.target.value)} placeholder={field.placeholder} /></label>)}</div><div className="onboarding-custom-header"><div><strong>Anything else?</strong><small>Add another kind of detail in your own words.</small></div><button className="button button-quiet" onClick={() => setDraft((current) => ({ ...current, facts: [...current.facts, { id: crypto.randomUUID(), kind: "Other", value: "", enabled: true }] }))}>Add another detail</button></div>{customFacts.length > 0 && <div className="onboarding-custom-list">{customFacts.map((fact) => <div className="onboarding-custom-row" key={fact.id}><input aria-label="Detail type" value={fact.kind} onChange={(event) => setDraft((current) => ({ ...current, facts: current.facts.map((item) => item.id === fact.id ? { ...item, kind: event.target.value } : item) }))} placeholder="Detail type" /><input aria-label={`${fact.kind || "Other"} detail`} value={fact.value} onChange={(event) => setDraft((current) => ({ ...current, facts: current.facts.map((item) => item.id === fact.id ? { ...item, value: event.target.value } : item) }))} placeholder="Write something about yourself…" /><button className="remove-button" onClick={() => setDraft((current) => ({ ...current, facts: current.facts.filter((item) => item.id !== fact.id) }))} aria-label="Remove this detail">×</button></div>)}</div>}</div>}
    {step === 4 && <div className="onboarding-content wide"><h1>Choose a comfortable practice style.</h1><p>You can keep the defaults and start immediately.</p><fieldset><legend>Japanese tone</legend><div className="choice-row three">{["polite", "mixed", "casual"].map((tone) => <button key={tone} className={draft.profile.politeness === tone ? "selected" : ""} onClick={() => updateProfile({ politeness: tone as LearnerProfile["politeness"] })}><strong>{tone[0].toUpperCase() + tone.slice(1)}</strong><span>{tone === "polite" ? "です・ます first" : tone === "mixed" ? "Match the situation" : "Everyday casual speech"}</span></button>)}</div></fieldset><fieldset><legend>Topics to exclude</legend><div className="topic-grid compact">{draft.topics.map((topic) => <label key={topic.topic} className={topic.excluded ? "excluded" : ""}><input type="checkbox" checked={topic.excluded} onChange={(event) => setDraft({ ...draft, topics: draft.topics.map((item) => item.topic === topic.topic ? { ...item, excluded: event.target.checked } : item) })} /><span>{topic.topic}</span></label>)}</div></fieldset></div>}
    {error && <div className="inline-alert" role="alert">{error}</div>}<footer className="onboarding-actions"><button className="button button-quiet" onClick={() => saveStep()} disabled={busy}>Skip this question</button><button className="button button-primary" onClick={() => saveStep()} disabled={busy}>{busy ? "Saving…" : step === steps.length - 1 ? "Start practising" : "Save and continue"}</button></footer></section></main>;
}

function toRomaji(value: string) {
  const map: Record<string, string> = { あ:"a",い:"i",う:"u",え:"e",お:"o",か:"ka",き:"ki",く:"ku",け:"ke",こ:"ko",さ:"sa",し:"shi",す:"su",せ:"se",そ:"so",た:"ta",ち:"chi",つ:"tsu",て:"te",と:"to",な:"na",に:"ni",ぬ:"nu",ね:"ne",の:"no",は:"ha",ひ:"hi",ふ:"fu",へ:"he",ほ:"ho",ま:"ma",み:"mi",む:"mu",め:"me",も:"mo",や:"ya",ゆ:"yu",よ:"yo",ら:"ra",り:"ri",る:"ru",れ:"re",ろ:"ro",わ:"wa",を:"o",ん:"n",が:"ga",ぎ:"gi",ぐ:"gu",げ:"ge",ご:"go",で:"de" };
  return [...value].map((character) => map[character] ?? character).join(" ").replaceAll("  ", " ");
}
