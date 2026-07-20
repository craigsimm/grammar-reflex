"use client";

import { useEffect, useRef, useState } from "react";
import type {
  AttemptResultDTO, BootstrapDTO, CollectionDetailDTO, Difficulty, HelperDTO, LearnerSettings,
  PhraseDetailsDTO, PhraseDTO, ProgressDTO, StudyCardDTO, StudySessionDTO,
} from "../lib/types";

type Screen = "home" | "collections" | "progress" | "settings" | "practice";
type Viewer = { displayName: string; email: string; isPreview: boolean };
type SessionPayload = { session: StudySessionDTO; card: StudyCardDTO | null; done: boolean };
const levels: Difficulty[] = ["N5", "N4", "N3", "N2"];
const navItems: Array<{ id: Exclude<Screen, "practice">; label: string; glyph: string }> = [
  { id: "home", label: "Home", glyph: "家" }, { id: "collections", label: "Collections", glyph: "集" },
  { id: "progress", label: "Progress", glyph: "伸" }, { id: "settings", label: "Settings", glyph: "整" },
];

async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...options, headers: { "Content-Type": "application/json", ...(options?.headers ?? {}) } });
  const payload = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? "Something went wrong.");
  return payload;
}

function Meter({ value }: { value: number }) {
  return <div className="meter" aria-label={`${value}% mastery`}><i style={{ width: `${value}%` }} /></div>;
}

function MasteryBadge({ value }: { value: number }) {
  return <span className={`mastery-badge ${value === 100 ? "complete" : ""}`}>{value}%</span>;
}

export function GrammarReflexApp({ viewer }: { viewer: Viewer }) {
  const [screen, setScreen] = useState<Screen>("home");
  const [data, setData] = useState<BootstrapDTO | null>(null);
  const [progress, setProgress] = useState<ProgressDTO | null>(null);
  const [session, setSession] = useState<StudySessionDTO | null>(null);
  const [card, setCard] = useState<StudyCardDTO | null>(null);
  const [answer, setAnswer] = useState("");
  const [result, setResult] = useState<AttemptResultDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  const refresh = async () => {
    const next = await api<BootstrapDTO>("/api/bootstrap");
    setData(next); setProgress(next.progress); return next;
  };

  useEffect(() => {
    let active = true;
    api<BootstrapDTO>("/api/bootstrap").then((next) => {
      if (active) { setData(next); setProgress(next.progress); }
    }).catch((cause) => {
      if (active) setError(cause instanceof Error ? cause.message : "Unable to load Grammar Reflex.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!data) return;
    const root = document.documentElement;
    root.dataset.theme = data.settings.theme;
    root.dataset.textSize = data.settings.textSize;
    root.dataset.reduceMotion = String(data.settings.reducedMotion);
  }, [data]);

  const navigate = (next: Exclude<Screen, "practice">) => { setScreen(next); setError(""); if (next === "progress") api<ProgressDTO>("/api/progress").then(setProgress).catch(() => undefined); };
  const begin = (payload: SessionPayload) => { setSession(payload.session); setCard(payload.card); setAnswer(""); setResult(null); setScreen("practice"); };

  if (loading) return <main className="loading-shell"><div className="brand-mark">文</div><div className="loading-line" /><p>Preparing your phrase library…</p></main>;
  if (!data || !progress) return <main className="loading-shell"><h1>Grammar Reflex</h1><p>{error || "Your library could not be loaded."}</p><button className="button button-primary" onClick={() => location.reload()}>Try again</button></main>;
  if (screen === "practice") return <PracticeScreen session={session} card={card} answer={answer} result={result} working={working} error={error} setAnswer={setAnswer} setResult={setResult} setWorking={setWorking} setError={setError} setCard={setCard} setSession={setSession} onStop={async () => { await refresh(); setScreen("home"); }} />;

  return (
    <div className="app-shell">
      <aside className="side-nav">
        <button className="brand-lockup" onClick={() => navigate("home")}><span className="brand-mark">文</span><span><strong>Grammar Reflex</strong><small>Phrase recall</small></span></button>
        <nav aria-label="Primary navigation">{navItems.map((item) => <button key={item.id} className={`nav-item ${screen === item.id ? "active" : ""}`} onClick={() => navigate(item.id)}><span>{item.glyph}</span>{item.label}</button>)}</nav>
        <div className="side-note"><i className="status-dot" /> Progress saves automatically</div>
      </aside>
      <main className="main-content">
        {viewer.isPreview && <div className="preview-note">Local preview account</div>}
        {error && <div className="inline-alert" role="alert"><span>{error}</span><button onClick={() => setError("")} aria-label="Dismiss">×</button></div>}
        {screen === "home" && <HomeScreen data={data} onBegin={begin} setWorking={setWorking} working={working} setError={setError} />}
        {screen === "collections" && <CollectionsScreen bootstrap={data} onChanged={refresh} setError={setError} />}
        {screen === "progress" && <ProgressScreen progress={progress} onStudy={(collectionId) => startQuickSession(collectionId, setWorking, setError, begin)} />}
        {screen === "settings" && <SettingsScreen viewer={viewer} settings={data.settings} onSaved={async (settings) => { setData({ ...data, settings }); await api("/api/settings", { method: "PUT", body: JSON.stringify(settings) }); }} setError={setError} />}
      </main>
      <nav className="bottom-nav" aria-label="Primary navigation">{navItems.map((item) => <button key={item.id} className={screen === item.id ? "active" : ""} onClick={() => navigate(item.id)}><span>{item.glyph}</span><small>{item.label}</small></button>)}</nav>
    </div>
  );
}

async function startQuickSession(collectionId: string, setWorking: (value: boolean) => void, setError: (value: string) => void, onBegin: (value: SessionPayload) => void) {
  setWorking(true); setError("");
  try { onBegin(await api<SessionPayload>("/api/study-sessions", { method: "POST", body: JSON.stringify({ collectionIds: [collectionId], difficulties: levels, desiredCount: 10 }) })); }
  catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to start studying."); }
  finally { setWorking(false); }
}

function HomeScreen({ data, onBegin, setWorking, working, setError }: { data: BootstrapDTO; onBegin: (value: SessionPayload) => void; setWorking: (value: boolean) => void; working: boolean; setError: (value: string) => void }) {
  const usable = data.collections.filter((item) => item.phraseCount > 0);
  const fallback = data.preferences.collectionIds.filter((id) => usable.some((item) => item.id === id));
  const [selected, setSelected] = useState<string[]>(fallback.length ? fallback : usable.slice(0, 1).map((item) => item.id));
  const [difficulty, setDifficulty] = useState<Difficulty[]>(data.preferences.difficulties.length ? data.preferences.difficulties : levels);
  const [size, setSize] = useState<0 | 5 | 10 | 20>(data.preferences.sessionSize);
  const [query, setQuery] = useState("");
  const visible = usable.filter((item) => item.name.toLowerCase().includes(query.toLowerCase()));
  const start = async () => {
    setWorking(true); setError("");
    try { onBegin(await api<SessionPayload>("/api/study-sessions", { method: "POST", body: JSON.stringify({ collectionIds: selected, difficulties: difficulty, desiredCount: size }) })); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to start studying."); }
    finally { setWorking(false); }
  };
  return <section className="page">
    <header className="page-header home-header"><div><p className="eyebrow">Welcome back</p><h1>Build reliable Japanese, one phrase at a time.</h1><p>Choose what you want to recall. Weaker and due phrases will appear more often.</p></div><div className="overall-orb"><strong>{data.progress.overallMastery}%</strong><span>overall mastery</span></div></header>
    <section className="setup-card">
      <div className="section-heading"><div><p className="eyebrow">New session</p><h2>What would you like to study?</h2></div><span className="selection-count">{selected.length} selected</span></div>
      <input className="search-input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a collection…" aria-label="Find a collection" />
      <div className="collection-selector">{visible.map((item) => <label key={item.id} className={selected.includes(item.id) ? "selected" : ""}><input type="checkbox" checked={selected.includes(item.id)} onChange={() => setSelected((value) => value.includes(item.id) ? value.filter((id) => id !== item.id) : [...value, item.id])} /><span><strong>{item.name}</strong><small>{item.phraseCount} phrases</small></span><MasteryBadge value={item.mastery} /></label>)}</div>
      <div className="session-options">
        <fieldset><legend>Difficulty</legend><div className="chip-row">{levels.map((item) => <label key={item} className={difficulty.includes(item) ? "active" : ""}><input type="checkbox" checked={difficulty.includes(item)} onChange={() => setDifficulty((value) => value.includes(item) ? value.filter((level) => level !== item) : [...value, item])} />{item}</label>)}</div></fieldset>
        <fieldset><legend>Session length</legend><div className="chip-row">{([5, 10, 20, 0] as const).map((item) => <button key={item} className={size === item ? "active" : ""} onClick={() => setSize(item)}>{item || "Unlimited"}</button>)}</div></fieldset>
      </div>
      <button className="button button-primary button-large start-button" disabled={working || !selected.length || !difficulty.length} onClick={start}>{working ? "Starting…" : "Start recall session"}<span>→</span></button>
    </section>
  </section>;
}

function CollectionsScreen({ bootstrap, onChanged, setError }: { bootstrap: BootstrapDTO; onChanged: () => Promise<BootstrapDTO>; setError: (value: string) => void }) {
  const [collections, setCollections] = useState(bootstrap.collections);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<CollectionDetailDTO | null>(null);
  const [query, setQuery] = useState("");
  const [newName, setNewName] = useState("");
  const [working, setWorking] = useState(false);
  const load = async (id: string) => { setSelectedId(id); setDetail((await api<{ collection: CollectionDetailDTO }>(`/api/collections/${id}`)).collection); };
  const sync = async (focus?: string | null) => { const next = await onChanged(); setCollections(next.collections); if (focus) await load(focus); };
  const create = async () => { if (!newName.trim()) return; setWorking(true); try { const value = await api<{ collection: CollectionDetailDTO }>("/api/collections", { method: "POST", body: JSON.stringify({ name: newName }) }); setNewName(""); await sync(value.collection.id); } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to create collection."); } finally { setWorking(false); } };
  if (selectedId && detail) return <CollectionEditor detail={detail} onBack={() => { setSelectedId(null); setDetail(null); }} onChanged={() => sync(selectedId)} onDeleted={async () => { setSelectedId(null); setDetail(null); await sync(); }} setError={setError} />;
  return <section className="page"><header className="page-header"><div><p className="eyebrow">Personal library</p><h1>Collections</h1><p>Edit the phrases you want to make automatic. Your attempt history stays intact when library items are removed.</p></div></header>
    <div className="library-tools"><input className="search-input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search 55 collections…" /><div className="create-row"><input value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="New collection name" onKeyDown={(event) => { if (event.key === "Enter") create(); }} /><button className="button button-primary" disabled={working || !newName.trim()} onClick={create}>Add collection</button></div></div>
    <div className="collection-library">{collections.filter((item) => item.name.toLowerCase().includes(query.toLowerCase())).map((item) => <button key={item.id} onClick={() => load(item.id)}><div><strong>{item.name}</strong><small>{item.phraseCount ? `${item.phraseCount} phrases · ${item.difficulties.join(" · ")}` : "Empty collection"}</small></div><div className="library-mastery"><MasteryBadge value={item.mastery} /><Meter value={item.mastery} /></div><span aria-hidden="true">›</span></button>)}</div>
  </section>;
}

function CollectionEditor({ detail, onBack, onChanged, onDeleted, setError }: { detail: CollectionDetailDTO; onBack: () => void; onChanged: () => Promise<void>; onDeleted: () => Promise<void>; setError: (value: string) => void }) {
  const [name, setName] = useState(detail.name);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ english: "", japanese: "", romaji: "", difficulty: "N5" as Difficulty });
  const mutate = async (work: () => Promise<unknown>) => { try { await work(); await onChanged(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to update collection."); } };
  return <section className="page"><button className="text-button back-link" onClick={onBack}>← All collections</button><header className="editor-header"><div><p className="eyebrow">Collection</p><input className="title-input" value={name} onChange={(event) => setName(event.target.value)} aria-label="Collection name" /></div><div><MasteryBadge value={detail.mastery} /><button className="button button-quiet" onClick={() => mutate(() => api(`/api/collections/${detail.id}`, { method: "PATCH", body: JSON.stringify({ name }) }))}>Save name</button><button className="button danger-button" onClick={async () => { if (confirm(`Delete “${detail.name}” and its ${detail.phraseCount} phrases? Attempt history will be retained.`)) await mutate(async () => { await api(`/api/collections/${detail.id}`, { method: "DELETE" }); await onDeleted(); }); }}>Delete</button></div></header>
    <div className="section-heading"><div><h2>{detail.phraseCount} phrases</h2><p>{detail.uniquePhraseCount} unique Japanese targets</p></div><button className="button button-primary" onClick={() => setAdding((value) => !value)}>{adding ? "Cancel" : "Add phrase"}</button></div>
    {adding && <form className="phrase-form" onSubmit={(event) => { event.preventDefault(); mutate(async () => { await api(`/api/collections/${detail.id}/phrases`, { method: "POST", body: JSON.stringify(draft) }); setDraft({ english: "", japanese: "", romaji: "", difficulty: "N5" }); setAdding(false); }); }}><label>English prompt<input value={draft.english} onChange={(event) => setDraft({ ...draft, english: event.target.value })} required /></label><label>Expected Japanese<input lang="ja" value={draft.japanese} onChange={(event) => setDraft({ ...draft, japanese: event.target.value })} required /></label><label>Romaji<input value={draft.romaji} onChange={(event) => setDraft({ ...draft, romaji: event.target.value })} /></label><label>Difficulty<select value={draft.difficulty} onChange={(event) => setDraft({ ...draft, difficulty: event.target.value as Difficulty })}>{levels.map((level) => <option key={level}>{level}</option>)}</select></label><button className="button button-primary" type="submit">Save phrase</button></form>}
    <div className="phrase-list">{detail.phrases.map((phrase) => <PhraseEditor key={phrase.id} phrase={phrase} onChanged={onChanged} setError={setError} />)}{!detail.phrases.length && <div className="empty-panel"><h3>This collection is empty</h3><p>Add a phrase to make it available for study.</p></div>}</div>
  </section>;
}

function PhraseEditor({ phrase, onChanged, setError }: { phrase: PhraseDTO; onChanged: () => Promise<void>; setError: (value: string) => void }) {
  const [draft, setDraft] = useState(phrase); const [open, setOpen] = useState(false); const [details, setDetails] = useState<PhraseDetailsDTO | null>(null);
  const save = async () => { try { await api(`/api/phrases/${phrase.id}`, { method: "PATCH", body: JSON.stringify(draft) }); await onChanged(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to save phrase."); } };
  const showDetails = async () => { const next = !open; setOpen(next); if (next && !details) { try { setDetails((await api<{ details: PhraseDetailsDTO }>(`/api/phrases/${phrase.id}/details`)).details); } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load history."); } } };
  return <article className="phrase-row"><div className="phrase-grid"><label>English<input value={draft.english} onChange={(event) => setDraft({ ...draft, english: event.target.value })} /></label><label>Japanese<input lang="ja" value={draft.japanese} onChange={(event) => setDraft({ ...draft, japanese: event.target.value })} /></label><label>Romaji<input value={draft.romaji} onChange={(event) => setDraft({ ...draft, romaji: event.target.value })} /></label><label>Level<select value={draft.difficulty} onChange={(event) => setDraft({ ...draft, difficulty: event.target.value as Difficulty })}>{levels.map((level) => <option key={level}>{level}</option>)}</select></label><div className="phrase-actions"><MasteryBadge value={phrase.mastery} /><button className="button button-quiet" onClick={save}>Save</button><button className="icon-danger" aria-label="Delete phrase" onClick={async () => { if (confirm(`Delete “${phrase.english}”? Attempt history will be retained.`)) { await api(`/api/phrases/${phrase.id}`, { method: "DELETE" }); await onChanged(); } }}>×</button></div></div><button className="details-toggle" onClick={showDetails}>{open ? "Hide" : "Show"} mastery, attempts and recurring errors <span>{phrase.errorCount ? `${phrase.errorCount} errors` : ""}</span></button>{open && <PhraseDetails phraseId={phrase.id} details={details} />}</article>;
}

function PhraseDetails({ phraseId, details }: { phraseId: string; details: PhraseDetailsDTO | null }) {
  const [helper, setHelper] = useState<Record<string, HelperDTO | null>>({}); const [loading, setLoading] = useState("");
  const getHelper = async (kind: "phrase" | "grammar") => { setLoading(kind); try { setHelper((value) => ({ ...value, [kind]: null })); const response = await api<{ helper: HelperDTO }>(`/api/phrases/${phraseId}/helpers`, { method: "POST", body: JSON.stringify({ kind }) }); setHelper((value) => ({ ...value, [kind]: response.helper })); } finally { setLoading(""); } };
  if (!details) return <div className="details-body">Loading history…</div>;
  return <div className="details-body"><div className="history-stats"><span><strong>{details.phrase.mastery}%</strong> mastery</span><span><strong>{details.attempts.length}</strong> recent attempts</span><span><strong>{details.errors.length}</strong> recurring patterns</span></div>
    <div className="helper-buttons"><button className="button button-quiet" onClick={() => getHelper("phrase")}>{loading === "phrase" ? "Loading…" : "Phrase explanation"}</button><button className="button button-quiet" onClick={() => getHelper("grammar")}>{loading === "grammar" ? "Loading…" : "Grammar explanation"}</button><button className="button button-quiet" disabled>Pronunciation · Coming soon</button></div>{helper.phrase && <HelperPanel helper={helper.phrase} />}{helper.grammar && <HelperPanel helper={helper.grammar} />}
    {details.errors.length > 0 && <div className="error-history"><h4>Recurring errors</h4>{details.errors.map((item) => <div key={item.fingerprint}><strong>{item.classification.category}</strong><span>{item.count}× · last {new Date(item.lastOccurredAt).toLocaleDateString()}</span><p>{item.classification.summary}</p></div>)}</div>}
    <div className="attempt-history"><h4>Recent attempts</h4>{details.attempts.slice(0, 8).map((item) => <div key={item.id}><span className={item.correct ? "correct-text" : "incorrect-text"}>{item.correct ? "Correct" : "Error"}</span><span lang="ja">{item.typed}</span><small>{item.recallBand} · {(item.elapsedMs / 1000).toFixed(1)}s</small></div>)}</div>
  </div>;
}

function PracticeScreen(props: { session: StudySessionDTO | null; card: StudyCardDTO | null; answer: string; result: AttemptResultDTO | null; working: boolean; error: string; setAnswer: (value: string) => void; setResult: (value: AttemptResultDTO | null) => void; setWorking: (value: boolean) => void; setError: (value: string) => void; setCard: (value: StudyCardDTO | null) => void; setSession: (value: StudySessionDTO | null) => void; onStop: () => Promise<void> }) {
  const { session, card, answer, result, working, error, setAnswer, setResult, setWorking, setError, setCard, setSession, onStop } = props;
  const timer = useRef({ started: 0, excluded: 0, hiddenAt: null as number | null }); const [helpers, setHelpers] = useState<Record<string, HelperDTO | null>>({}); const [helperLoading, setHelperLoading] = useState("");
  useEffect(() => { timer.current = { started: performance.now(), excluded: 0, hiddenAt: document.hidden ? performance.now() : null }; }, [card?.id]);
  useEffect(() => { const visibility = () => { const now = performance.now(); if (document.hidden && timer.current.hiddenAt === null) timer.current.hiddenAt = now; else if (!document.hidden && timer.current.hiddenAt !== null) { timer.current.excluded += now - timer.current.hiddenAt; timer.current.hiddenAt = null; } }; document.addEventListener("visibilitychange", visibility); return () => document.removeEventListener("visibilitychange", visibility); }, []);
  const elapsed = () => Math.max(0, performance.now() - timer.current.started - timer.current.excluded - (timer.current.hiddenAt === null ? 0 : performance.now() - timer.current.hiddenAt));
  const submit = async () => { if (!session || !card) return; setWorking(true); setError(""); try { setResult(await api<AttemptResultDTO>(`/api/study-sessions/${session.id}/attempts`, { method: "POST", body: JSON.stringify({ clientAttemptId: crypto.randomUUID(), phraseId: card.id, answer, elapsedMs: elapsed() }) })); } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to save your answer."); } finally { setWorking(false); } };
  const next = async () => { if (!session) return; setWorking(true); try { const value = await api<SessionPayload>(`/api/study-sessions/${session.id}/next`, { method: "POST" }); setSession(value.session); setCard(value.card); setAnswer(""); setResult(null); setHelpers({}); } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load the next phrase."); } finally { setWorking(false); } };
  const helper = async (kind: "phrase" | "grammar") => { if (!card) return; setHelperLoading(kind); try { const value = await api<{ helper: HelperDTO }>(`/api/phrases/${card.id}/helpers`, { method: "POST", body: JSON.stringify({ kind }) }); setHelpers((current) => ({ ...current, [kind]: value.helper })); } catch (cause) { setError(cause instanceof Error ? cause.message : "Explanation unavailable."); } finally { setHelperLoading(""); } };
  if (!card) return <main className="practice-shell"><section className="session-complete"><div className="brand-mark">了</div><p className="eyebrow">Session complete</p><h1>Good work. Your progress is saved.</h1><p>You can stop here without losing anything.</p><button className="button button-primary" onClick={onStop}>Return home</button></section></main>;
  return <main className="practice-shell"><section className="practice-page"><header className="practice-header"><button className="icon-button" onClick={onStop} aria-label="Stop session">×</button><div className="practice-meta"><strong>{card.collectionName}</strong><small>Phrase {card.progress.current}{card.progress.desired ? ` of ${card.progress.desired}` : ""} · {card.difficulty}</small></div><span /></header>{error && <div className="inline-alert" role="alert">{error}</div>}
    {!result ? <><article className="recall-card"><p className="eyebrow">Write this in Japanese</p><h1>{card.english}</h1><p>The timer is running quietly. It will never submit or skip this phrase.</p></article><div className="answer-area"><label htmlFor="recall-answer">Your Japanese answer</label><textarea id="recall-answer" lang="ja" autoFocus value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="日本語で入力してください" onKeyDown={(event) => { if ((event.ctrlKey || event.metaKey) && event.key === "Enter") submit(); }} /><button className="button button-primary button-large submit-answer" disabled={working || !answer.trim()} onClick={submit}>{working ? "Checking…" : "Check answer"}</button><p className="privacy-note">Ctrl/⌘ + Enter to submit · exact match after spacing and punctuation are ignored</p></div></> : <section className="result-section"><div className={`result-banner ${result.correct ? "success" : "error"}`}><span>{result.correct ? "✓" : "!"}</span><div><p className="eyebrow">{result.correct ? "Exact match" : "Not yet"}</p><h1>{result.correct ? "Correct" : "Review the difference"}</h1><p>{result.recallBand} recall · {(result.elapsedMs / 1000).toFixed(1)} seconds</p></div><MasteryBadge value={result.phraseMastery} /></div>
      {!result.correct && <article className="diff-card"><div className="diff-legend"><span className="incorrect-text">− Incorrect or extra</span><span className="correct-text">+ Required</span></div><div className="diff-output" lang="ja" aria-label="Character comparison">{result.diff.map((segment, index) => <span key={index} className={`diff-${segment.kind}`}>{segment.text}</span>)}</div><div className="answer-comparison"><p><strong>You typed</strong><span lang="ja">{result.typed}</span></p><p><strong>Expected</strong><span lang="ja">{result.expected}</span></p></div><p className="occurrence">This exact error pattern has occurred <strong>{result.errorOccurrence} {result.errorOccurrence === 1 ? "time" : "times"}</strong>.</p>{result.classification && <div className="classification"><strong>{result.classification.category}</strong><p>{result.classification.summary}</p><small>{result.classification.suggestion}</small></div>}</article>}
      {result.correct && <article className="correct-answer-card"><p className="eyebrow">Expected phrase</p><p lang="ja">{result.expected}</p><span>Collection {result.collectionMastery}% · Overall {result.overallMastery}%</span></article>}
      <div className="helper-area"><details><summary>Phrase explanation</summary>{helpers.phrase ? <HelperPanel helper={helpers.phrase} /> : <button className="button button-quiet" disabled={helperLoading === "phrase"} onClick={() => helper("phrase")}>{helperLoading === "phrase" ? "Loading…" : "Generate explanation"}</button>}</details><details><summary>Grammar explanation</summary>{helpers.grammar ? <HelperPanel helper={helpers.grammar} /> : <button className="button button-quiet" disabled={helperLoading === "grammar"} onClick={() => helper("grammar")}>{helperLoading === "grammar" ? "Loading…" : "Generate explanation"}</button>}</details><details><summary>Pronunciation</summary><p className="muted">Coming soon.</p></details></div>
      <div className="feedback-actions"><button className="button button-quiet" onClick={onStop}>Stop here</button><button className="button button-primary button-large" disabled={working} onClick={next}>{working ? "Loading…" : "Continue"} →</button></div>
    </section>}</section></main>;
}

function HelperPanel({ helper }: { helper: HelperDTO }) {
  if (helper.status === "unavailable") return <div className="helper-panel"><p>{helper.summary}</p><small>Exact grading and progress are still working normally.</small></div>;
  if (helper.kind === "phrase") return <div className="helper-panel"><p>{helper.summary}</p><div className="token-list">{helper.tokens.map((token, index) => <span key={`${token.surface}-${index}`}><ruby>{token.surface}{token.reading && <rt>{token.reading}</rt>}</ruby><small>{token.type} · {token.english}</small></span>)}</div></div>;
  return <div className="helper-panel"><p>{helper.summary}</p>{helper.patterns.map((pattern, index) => <div className="pattern" key={index}><strong lang="ja">{pattern.form}</strong><span>{pattern.role}</span></div>)}{helper.notes.length > 0 && <ul>{helper.notes.map((note, index) => <li key={index}>{note}</li>)}</ul>}</div>;
}

function ProgressScreen({ progress, onStudy }: { progress: ProgressDTO; onStudy: (id: string) => void }) {
  return <section className="page"><header className="page-header"><div><p className="eyebrow">Your recall</p><h1>Progress</h1><p>Mastery reflects exact performance across your latest five attempts per unique Japanese phrase.</p></div><div className="overall-orb"><strong>{progress.overallMastery}%</strong><span>overall mastery</span></div></header><div className="stat-strip"><div><strong>{progress.masteredPhrases}</strong><span>phrases at 100%</span></div><div><strong>{progress.recentAttempts}</strong><span>attempts in 7 days</span></div><div><strong>{progress.totalUniquePhrases}</strong><span>unique active targets</span></div></div>
    <section className="section-block"><div className="section-heading"><div><p className="eyebrow">Needs attention</p><h2>Weaker phrases</h2></div></div><div className="weak-grid">{progress.weakPhrases.map((item) => <article key={item.id}><div><span className="level-pill">{item.difficulty}</span><MasteryBadge value={item.mastery} /></div><strong>{item.english}</strong><p lang="ja">{item.japanese}</p><small>{item.collectionName}{item.errorCount ? ` · ${item.errorCount} logged errors` : ""}{item.recallBand ? ` · ${item.recallBand}` : ""}</small></article>)}</div></section>
    <section className="section-block"><div className="section-heading"><div><p className="eyebrow">Library</p><h2>Collection mastery</h2></div></div><div className="progress-list">{progress.collections.map((item) => <article key={item.id}><div><strong>{item.name}</strong><small>{item.uniquePhraseCount} unique targets</small></div><div><span>{item.mastery}%</span><Meter value={item.mastery} /></div><button className="button button-quiet" disabled={!item.phraseCount} onClick={() => onStudy(item.id)}>Study</button></article>)}</div></section>
  </section>;
}

function SettingsScreen({ viewer, settings, onSaved, setError }: { viewer: Viewer; settings: LearnerSettings; onSaved: (value: LearnerSettings) => Promise<void>; setError: (value: string) => void }) {
  const [value, setValue] = useState(settings); const [saved, setSaved] = useState(false);
  const save = async () => { try { await onSaved(value); setSaved(true); setTimeout(() => setSaved(false), 1800); } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to save settings."); } };
  const toggle = (key: keyof Pick<LearnerSettings, "furigana" | "romaji" | "translations" | "reducedMotion">) => setValue({ ...value, [key]: !value[key] });
  return <section className="page"><header className="page-header"><div><p className="eyebrow">Preferences</p><h1>Settings</h1><p>Display and Japanese-support options apply across your private account.</p></div></header><div className="settings-card"><SettingSelect label="Theme" value={value.theme} options={["system", "light", "dark"]} onChange={(next) => setValue({ ...value, theme: next as LearnerSettings["theme"] })} /><SettingSelect label="Text size" value={value.textSize} options={["standard", "large", "extra-large"]} onChange={(next) => setValue({ ...value, textSize: next as LearnerSettings["textSize"] })} /><SettingSelect label="Feedback detail" value={value.feedbackDetail} options={["brief", "balanced", "detailed"]} onChange={(next) => setValue({ ...value, feedbackDetail: next as LearnerSettings["feedbackDetail"] })} />{(["furigana", "romaji", "translations", "reducedMotion"] as const).map((key) => <label className="setting-row" key={key}><span><strong>{key === "reducedMotion" ? "Reduced motion" : key[0].toUpperCase() + key.slice(1)}</strong><small>{key === "furigana" ? "Show readings when explanations provide them" : key === "romaji" ? "Show optional romanised readings" : key === "translations" ? "Show English translations in helpers" : "Minimise interface animation"}</small></span><span className="toggle"><input type="checkbox" checked={value[key]} onChange={() => toggle(key)} /><i /></span></label>)}<button className="button button-primary" onClick={save}>{saved ? "Saved" : "Save settings"}</button></div><div className="account-card"><div className="avatar">{viewer.displayName.slice(0, 1).toUpperCase()}</div><div><strong>{viewer.displayName}</strong><span>{viewer.email}</span></div>{!viewer.isPreview && <a className="button button-quiet" href="/signout-with-chatgpt?return_to=%2F">Sign out</a>}</div></section>;
}

function SettingSelect({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (value: string) => void }) {
  return <label className="setting-row"><span><strong>{label}</strong></span><select value={value} onChange={(event) => onChange(event.target.value)}>{options.map((option) => <option key={option} value={option}>{option.replace("-", " ")}</option>)}</select></label>;
}
