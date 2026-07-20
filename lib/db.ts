import { env } from "cloudflare:workers";
import { grammarCatalog, topicOptions } from "./catalog";
import { ewma, outcomeQuality, scheduleDays, scoreCandidate } from "./adaptive.mjs";
import type {
  AssessmentDTO,
  BootstrapDTO,
  LearnerProfile,
  LearnerSettings,
  PracticeMode,
  ProfileFact,
  ProgressDTO,
  ScenarioDTO,
  TopicPreference,
} from "./types";

type RuntimeEnv = { DB?: D1Database };
type Identity = { email: string; displayName: string };
type RunRow = { id: string; mode: PracticeMode; desired_count: number; answered_count: number };

let ready = false;

export function getD1(): D1Database {
  const database = (env as unknown as RuntimeEnv).DB;
  if (!database) throw new Error("Grammar Reflex database is unavailable.");
  return database;
}

const schemaStatements = [
  `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS profiles (user_id TEXT PRIMARY KEY, preferred_name TEXT NOT NULL DEFAULT '', level TEXT NOT NULL DEFAULT 'N5', goals_json TEXT NOT NULL DEFAULT '[]', interests_json TEXT NOT NULL DEFAULT '[]', politeness TEXT NOT NULL DEFAULT 'polite', onboarding_step INTEGER NOT NULL DEFAULT 0, onboarding_complete INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS profile_facts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL, value TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1)`,
  `CREATE TABLE IF NOT EXISTS topic_preferences (user_id TEXT NOT NULL, topic TEXT NOT NULL, weight REAL NOT NULL DEFAULT 0.5, excluded INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, topic))`,
  `CREATE TABLE IF NOT EXISTS settings (user_id TEXT PRIMARY KEY, theme TEXT NOT NULL DEFAULT 'system', text_size TEXT NOT NULL DEFAULT 'standard', furigana INTEGER NOT NULL DEFAULT 1, romaji INTEGER NOT NULL DEFAULT 0, translations INTEGER NOT NULL DEFAULT 1, reduced_motion INTEGER NOT NULL DEFAULT 0, feedback_detail TEXT NOT NULL DEFAULT 'brief')`,
  `CREATE TABLE IF NOT EXISTS grammar_points (id TEXT PRIMARY KEY, level TEXT NOT NULL, title TEXT NOT NULL, structure TEXT NOT NULL, intention TEXT NOT NULL, construction TEXT NOT NULL, constraints_json TEXT NOT NULL, examples_json TEXT NOT NULL, search_terms_json TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS learner_grammar_state (user_id TEXT NOT NULL, grammar_id TEXT NOT NULL, studied INTEGER NOT NULL DEFAULT 0, mastery_score REAL NOT NULL DEFAULT 2, target_score REAL NOT NULL DEFAULT 2, recall_score REAL NOT NULL DEFAULT 2, independence_score REAL NOT NULL DEFAULT 2, attempts INTEGER NOT NULL DEFAULT 0, hint_count INTEGER NOT NULL DEFAULT 0, strong_streak INTEGER NOT NULL DEFAULT 0, next_due_at TEXT, last_practiced_at TEXT, PRIMARY KEY (user_id, grammar_id))`,
  `CREATE TABLE IF NOT EXISTS practice_runs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, mode TEXT NOT NULL, target_grammar_id TEXT, desired_count INTEGER NOT NULL, answered_count INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, last_active_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS scenarios (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, run_id TEXT NOT NULL, grammar_id TEXT NOT NULL, difficulty INTEGER NOT NULL DEFAULT 2, situation TEXT NOT NULL, goal TEXT NOT NULL, semantic_requirements_json TEXT NOT NULL, hints_json TEXT NOT NULL, reference_answers_json TEXT NOT NULL, topic_tags_json TEXT NOT NULL, fact_ids_json TEXT NOT NULL, signature TEXT NOT NULL, model TEXT NOT NULL, prompt_version TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS attempts (id TEXT PRIMARY KEY, client_attempt_id TEXT NOT NULL, user_id TEXT NOT NULL, scenario_id TEXT NOT NULL, response_text TEXT NOT NULL, outcome TEXT NOT NULL, target_success INTEGER NOT NULL, assessment_json TEXT NOT NULL, started_at_ms INTEGER NOT NULL, first_input_at_ms INTEGER, submitted_at_ms INTEGER NOT NULL, pause_count INTEGER NOT NULL, edit_count INTEGER NOT NULL, large_rewrite_count INTEGER NOT NULL, hint_level INTEGER NOT NULL, pending INTEGER NOT NULL DEFAULT 0, model TEXT NOT NULL, prompt_version TEXT NOT NULL, latency_ms INTEGER NOT NULL, confidence REAL NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS attempt_scores (attempt_id TEXT NOT NULL, dimension TEXT NOT NULL, score REAL NOT NULL, PRIMARY KEY (attempt_id, dimension))`,
  `CREATE TABLE IF NOT EXISTS hint_events (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, scenario_id TEXT NOT NULL, level INTEGER NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS issue_reports (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, scenario_id TEXT NOT NULL, reason TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS scenarios_user_created_idx ON scenarios (user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS attempts_user_created_idx ON attempts (user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS attempts_scenario_idx ON attempts (scenario_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS attempts_user_client_idx ON attempts (user_id, client_attempt_id)`,
];

export async function ensureDatabase() {
  if (ready) return;
  const database = getD1();
  await database.batch(schemaStatements.map((statement) => database.prepare(statement)));
  await database.batch(
    grammarCatalog.map((grammar) => database.prepare(
      `INSERT OR IGNORE INTO grammar_points (id, level, title, structure, intention, construction, constraints_json, examples_json, search_terms_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      grammar.id, grammar.level, grammar.title, grammar.structure, grammar.intention,
      grammar.construction, JSON.stringify(grammar.constraints), JSON.stringify(grammar.examples),
      JSON.stringify(grammar.searchTerms),
    )),
  );
  ready = true;
}

export async function ensureUser(identity: Identity) {
  await ensureDatabase();
  const database = getD1();
  const existing = await database.prepare(`SELECT id FROM users WHERE email = ?`).bind(identity.email).first<{ id: string }>();
  const userId = existing?.id ?? crypto.randomUUID();
  const now = new Date().toISOString();
  if (!existing) {
    await database.batch([
      database.prepare(`INSERT INTO users (id, email, display_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`).bind(userId, identity.email, identity.displayName, now, now),
      database.prepare(`INSERT INTO profiles (user_id, preferred_name, level, goals_json, interests_json, politeness, onboarding_step, onboarding_complete) VALUES (?, ?, 'N5', '[]', '[]', 'polite', 0, 0)`).bind(userId, identity.displayName === identity.email ? "" : identity.displayName.split(" ")[0]),
      database.prepare(`INSERT INTO settings (user_id) VALUES (?)`).bind(userId),
      ...grammarCatalog.filter((item) => item.level === "N5").map((item) => database.prepare(`INSERT INTO learner_grammar_state (user_id, grammar_id, studied) VALUES (?, ?, 1)`).bind(userId, item.id)),
      ...topicOptions.map((topic) => database.prepare(`INSERT INTO topic_preferences (user_id, topic, weight, excluded) VALUES (?, ?, 0.5, 0)`).bind(userId, topic)),
    ]);
  } else {
    await database.prepare(`UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?`).bind(identity.displayName, now, userId).run();
  }
  return userId;
}

const parse = <T,>(value: string | null | undefined, fallback: T): T => {
  try { return value ? JSON.parse(value) as T : fallback; } catch { return fallback; }
};

export async function getBootstrap(userId: string): Promise<BootstrapDTO> {
  await ensureDatabase();
  const database = getD1();
  const [profileRow, settingRow, factResult, topicResult, stateResult] = await Promise.all([
    database.prepare(`SELECT * FROM profiles WHERE user_id = ?`).bind(userId).first<Record<string, unknown>>(),
    database.prepare(`SELECT * FROM settings WHERE user_id = ?`).bind(userId).first<Record<string, unknown>>(),
    database.prepare(`SELECT id, kind, value, enabled FROM profile_facts WHERE user_id = ? ORDER BY rowid`).bind(userId).all<Record<string, unknown>>(),
    database.prepare(`SELECT topic, weight, excluded FROM topic_preferences WHERE user_id = ? ORDER BY topic`).bind(userId).all<Record<string, unknown>>(),
    database.prepare(`SELECT grammar_id, studied FROM learner_grammar_state WHERE user_id = ?`).bind(userId).all<Record<string, unknown>>(),
  ]);
  const studied = new Map(stateResult.results.map((row) => [String(row.grammar_id), Boolean(row.studied)]));
  const profile: LearnerProfile = {
    preferredName: String(profileRow?.preferred_name ?? ""),
    level: profileRow?.level === "N4" ? "N4" : "N5",
    goals: parse(String(profileRow?.goals_json ?? "[]"), []),
    interests: parse(String(profileRow?.interests_json ?? "[]"), []),
    politeness: ["casual", "mixed"].includes(String(profileRow?.politeness)) ? profileRow?.politeness as LearnerProfile["politeness"] : "polite",
    onboardingStep: Number(profileRow?.onboarding_step ?? 0),
    onboardingComplete: Boolean(profileRow?.onboarding_complete),
  };
  const settingsValue: LearnerSettings = {
    theme: (["light", "dark"].includes(String(settingRow?.theme)) ? settingRow?.theme : "system") as LearnerSettings["theme"],
    textSize: (["large", "extra-large"].includes(String(settingRow?.text_size)) ? settingRow?.text_size : "standard") as LearnerSettings["textSize"],
    furigana: Boolean(settingRow?.furigana),
    romaji: Boolean(settingRow?.romaji),
    translations: Boolean(settingRow?.translations),
    reducedMotion: Boolean(settingRow?.reduced_motion),
    feedbackDetail: (["balanced", "detailed"].includes(String(settingRow?.feedback_detail)) ? settingRow?.feedback_detail : "brief") as LearnerSettings["feedbackDetail"],
  };
  return {
    profile,
    facts: factResult.results.map((row) => ({ id: String(row.id), kind: String(row.kind), value: String(row.value), enabled: Boolean(row.enabled) })),
    topics: topicResult.results.map((row) => ({ topic: String(row.topic), weight: Number(row.weight), excluded: Boolean(row.excluded) })),
    settings: settingsValue,
    grammar: grammarCatalog.map((grammar) => ({ ...grammar, studied: studied.get(grammar.id) ?? false })),
    progress: await getProgress(userId),
  };
}

export async function updateProfileData(userId: string, input: {
  profile: LearnerProfile;
  facts: ProfileFact[];
  topics: TopicPreference[];
  studiedGrammarIds: string[];
}) {
  await ensureDatabase();
  const database = getD1();
  const oldFacts = await database.prepare(`SELECT value FROM profile_facts WHERE user_id = ?`).bind(userId).all<{ value: string }>();
  const retainedValues = new Set(input.facts.map((fact) => fact.value));
  const removedValues = oldFacts.results.map((row) => row.value).filter((value) => !retainedValues.has(value));
  await database.batch([
    database.prepare(`UPDATE profiles SET preferred_name = ?, level = ?, goals_json = ?, interests_json = ?, politeness = ?, onboarding_step = ?, onboarding_complete = ? WHERE user_id = ?`).bind(
      input.profile.preferredName.trim().slice(0, 80), input.profile.level,
      JSON.stringify(input.profile.goals.slice(0, 12)), JSON.stringify(input.profile.interests.slice(0, 20)),
      input.profile.politeness, input.profile.onboardingStep, input.profile.onboardingComplete ? 1 : 0, userId,
    ),
    database.prepare(`DELETE FROM profile_facts WHERE user_id = ?`).bind(userId),
    database.prepare(`DELETE FROM topic_preferences WHERE user_id = ?`).bind(userId),
    database.prepare(`UPDATE learner_grammar_state SET studied = 0 WHERE user_id = ?`).bind(userId),
    ...input.facts.filter((fact) => fact.value.trim()).slice(0, 30).map((fact) => database.prepare(`INSERT INTO profile_facts (id, user_id, kind, value, enabled) VALUES (?, ?, ?, ?, ?)`).bind(
      fact.id || crypto.randomUUID(), userId, fact.kind.slice(0, 40), fact.value.trim().slice(0, 160), fact.enabled ? 1 : 0,
    )),
    ...input.topics.map((topic) => database.prepare(`INSERT INTO topic_preferences (user_id, topic, weight, excluded) VALUES (?, ?, ?, ?)`).bind(
      userId, topic.topic, Math.max(0, Math.min(1, topic.weight)), topic.excluded ? 1 : 0,
    )),
    ...input.studiedGrammarIds.filter((id) => grammarCatalog.some((item) => item.id === id)).map((id) => database.prepare(
      `INSERT INTO learner_grammar_state (user_id, grammar_id, studied) VALUES (?, ?, 1) ON CONFLICT(user_id, grammar_id) DO UPDATE SET studied = 1`,
    ).bind(userId, id)),
    ...removedValues.flatMap((value) => [
      database.prepare(`UPDATE scenarios SET situation = REPLACE(situation, ?, '[removed]') WHERE user_id = ?`).bind(value, userId),
      database.prepare(`UPDATE scenarios SET goal = REPLACE(goal, ?, '[removed]') WHERE user_id = ?`).bind(value, userId),
    ]),
  ]);
}

export async function updateSettingsData(userId: string, settings: LearnerSettings) {
  await ensureDatabase();
  await getD1().prepare(`UPDATE settings SET theme = ?, text_size = ?, furigana = ?, romaji = ?, translations = ?, reduced_motion = ?, feedback_detail = ? WHERE user_id = ?`).bind(
    settings.theme, settings.textSize, settings.furigana ? 1 : 0, settings.romaji ? 1 : 0,
    settings.translations ? 1 : 0, settings.reducedMotion ? 1 : 0, settings.feedbackDetail, userId,
  ).run();
}

export async function getGenerationContext(userId: string) {
  await ensureDatabase();
  const database = getD1();
  const [profile, facts, topics, signatures] = await Promise.all([
    database.prepare(`SELECT preferred_name, level, goals_json, interests_json, politeness FROM profiles WHERE user_id = ?`).bind(userId).first<Record<string, unknown>>(),
    database.prepare(`SELECT pf.id, pf.kind, pf.value FROM profile_facts pf WHERE pf.user_id = ? AND pf.enabled = 1 ORDER BY (SELECT COUNT(*) FROM scenarios s WHERE s.user_id = pf.user_id AND instr(s.fact_ids_json, pf.id) > 0) ASC, RANDOM() LIMIT 1`).bind(userId).all<Record<string, unknown>>(),
    database.prepare(`SELECT topic, weight FROM topic_preferences WHERE user_id = ? AND excluded = 0 ORDER BY weight DESC, RANDOM() LIMIT 6`).bind(userId).all<Record<string, unknown>>(),
    database.prepare(`SELECT signature FROM scenarios WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`).bind(userId).all<{ signature: string }>(),
  ]);
  return {
    profile: {
      preferredName: String(profile?.preferred_name ?? "Learner"),
      level: String(profile?.level ?? "N5"),
      goals: parse(String(profile?.goals_json ?? "[]"), [] as string[]),
      interests: parse(String(profile?.interests_json ?? "[]"), [] as string[]),
      politeness: String(profile?.politeness ?? "polite"),
    },
    fact: facts.results[0] ? { id: String(facts.results[0].id), kind: String(facts.results[0].kind), value: String(facts.results[0].value) } : null,
    topics: topics.results.map((row) => String(row.topic)),
    recentSignatures: signatures.results.map((row) => row.signature),
  };
}

export async function chooseGrammar(userId: string, mode: PracticeMode, targetGrammarId?: string | null) {
  await ensureDatabase();
  const database = getD1();
  if (mode === "target" && targetGrammarId) {
    const selected = grammarCatalog.find((item) => item.id === targetGrammarId);
    const studied = await database.prepare(`SELECT 1 AS present FROM learner_grammar_state WHERE user_id = ? AND grammar_id = ? AND studied = 1`).bind(userId, targetGrammarId).first<{ present: number }>();
    if (selected && studied) return selected;
  }
  const recentWeak = mode === "mistakes"
    ? await database.prepare(`SELECT DISTINCT s.grammar_id FROM attempts a JOIN scenarios s ON s.id = a.scenario_id WHERE a.user_id = ? AND a.created_at >= datetime('now', '-30 days') AND (a.target_success = 0 OR a.hint_level > 0 OR a.outcome <> 'correct') ORDER BY a.created_at DESC LIMIT 25`).bind(userId).all<{ grammar_id: string }>()
    : null;
  const recentWeakIds = new Set(recentWeak?.results.map((row) => row.grammar_id) ?? []);
  const rows = await database.prepare(`SELECT grammar_id, target_score, recall_score, independence_score, attempts, hint_count, next_due_at FROM learner_grammar_state WHERE user_id = ? AND studied = 1`).bind(userId).all<Record<string, unknown>>();
  const candidates = rows.results
    .map((row) => ({
      grammar: grammarCatalog.find((item) => item.id === String(row.grammar_id)),
      targetScore: Number(row.target_score), recallScore: Number(row.recall_score),
      independenceScore: Number(row.independence_score), attempts: Number(row.attempts),
      hints: Number(row.hint_count), nextDueAt: row.next_due_at ? String(row.next_due_at) : null,
    }))
    .filter((item) => item.grammar)
    .filter((item) => mode !== "mistakes" || recentWeakIds.size === 0 || recentWeakIds.has(item.grammar!.id))
    .map((item) => ({ ...item, priority: scoreCandidate({ ...item, topicPreference: 0.5 }) + Math.random() * 0.025 }))
    .sort((a, b) => b.priority - a.priority);
  return candidates[0]?.grammar ?? grammarCatalog[0];
}

export async function createRun(userId: string, mode: PracticeMode, targetGrammarId?: string | null): Promise<RunRow> {
  await ensureDatabase();
  const database = getD1();
  if (mode === "continue") {
    const previous = await database.prepare(`SELECT id, mode, desired_count, answered_count FROM practice_runs WHERE user_id = ? ORDER BY last_active_at DESC LIMIT 1`).bind(userId).first<RunRow>();
    if (previous) return previous;
  }
  const run: RunRow = { id: crypto.randomUUID(), mode, desired_count: mode === "short" ? 3 : 1, answered_count: 0 };
  const now = new Date().toISOString();
  await database.prepare(`INSERT INTO practice_runs (id, user_id, mode, target_grammar_id, desired_count, answered_count, created_at, last_active_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)`).bind(
    run.id, userId, mode, targetGrammarId ?? null, run.desired_count, now, now,
  ).run();
  return run;
}

export async function saveScenario(userId: string, run: RunRow, value: {
  grammarId: string; difficulty: number; situation: string; goal: string; semanticRequirements: string[];
  hints: string[]; referenceAnswers: string[]; topicTags: string[]; factIds: string[];
  signature: string; model: string; promptVersion: string;
}): Promise<ScenarioDTO> {
  const database = getD1();
  const id = crypto.randomUUID();
  await database.prepare(`INSERT INTO scenarios (id, user_id, run_id, grammar_id, difficulty, situation, goal, semantic_requirements_json, hints_json, reference_answers_json, topic_tags_json, fact_ids_json, signature, model, prompt_version, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
    id, userId, run.id, value.grammarId, Math.max(1, Math.min(5, value.difficulty)), value.situation, value.goal,
    JSON.stringify(value.semanticRequirements), JSON.stringify(value.hints), JSON.stringify(value.referenceAnswers),
    JSON.stringify(value.topicTags), JSON.stringify(value.factIds), value.signature, value.model,
    value.promptVersion, new Date().toISOString(),
  ).run();
  const grammar = grammarCatalog.find((item) => item.id === value.grammarId) ?? grammarCatalog[0];
  return {
    id, runId: run.id, mode: run.mode, situation: value.situation, goal: value.goal,
    level: grammar.level, targetLabel: run.mode === "target" ? grammar.structure : undefined,
    progress: { current: Math.min(run.answered_count + 1, run.desired_count), desired: run.desired_count },
  };
}

export async function getScenarioForUser(userId: string, scenarioId: string) {
  await ensureDatabase();
  return getD1().prepare(`SELECT s.*, r.mode, r.desired_count, r.answered_count FROM scenarios s JOIN practice_runs r ON r.id = s.run_id WHERE s.id = ? AND s.user_id = ?`).bind(scenarioId, userId).first<Record<string, unknown>>();
}

export async function getTimingBaseline(userId: string, grammarId: string) {
  await ensureDatabase();
  const result = await getD1().prepare(`SELECT submitted_at_ms - started_at_ms AS completion_ms FROM attempts a JOIN scenarios s ON s.id = a.scenario_id WHERE a.user_id = ? AND s.grammar_id = ? AND a.pending = 0 AND a.submitted_at_ms > a.started_at_ms ORDER BY a.created_at DESC LIMIT 20`).bind(userId, grammarId).all<{ completion_ms: number }>();
  if (result.results.length < 5) return null;
  return result.results.reduce((sum, row) => sum + Number(row.completion_ms), 0) / result.results.length;
}

export async function recordHint(userId: string, scenarioId: string, requestedLevel: number) {
  const scenario = await getScenarioForUser(userId, scenarioId);
  if (!scenario) return null;
  const hints = parse(String(scenario.hints_json), [] as string[]);
  const level = Math.max(1, Math.min(6, requestedLevel));
  const text = hints[level - 1];
  if (!text) return null;
  await getD1().prepare(`INSERT INTO hint_events (id, user_id, scenario_id, level, created_at) VALUES (?, ?, ?, ?, ?)`).bind(
    crypto.randomUUID(), userId, scenarioId, level, new Date().toISOString(),
  ).run();
  return { scenarioId, level, text, isFinal: level === 6 };
}

export async function saveAttempt(userId: string, scenario: Record<string, unknown>, input: {
  clientAttemptId: string; answer: string; telemetry: Record<string, number | null>;
}, assessment: Omit<AssessmentDTO, "attemptId">, metadata: { model: string; promptVersion: string; latencyMs: number }) {
  const database = getD1();
  const existing = await database.prepare(`SELECT id, assessment_json, pending FROM attempts WHERE client_attempt_id = ? AND user_id = ?`).bind(input.clientAttemptId, userId).first<{ id: string; assessment_json: string; pending: number }>();
  if (existing && (!existing.pending || assessment.pending)) return { ...parse(existing.assessment_json, assessment), attemptId: existing.id } as AssessmentDTO;

  const attemptId = existing?.id ?? crypto.randomUUID();
  const grammarId = String(scenario.grammar_id);
  const state = await database.prepare(`SELECT * FROM learner_grammar_state WHERE user_id = ? AND grammar_id = ?`).bind(userId, grammarId).first<Record<string, unknown>>();
  const quality = outcomeQuality(assessment.outcome);
  const target = assessment.dimensions.targetGrammar;
  const recall = assessment.dimensions.recall;
  const independence = assessment.dimensions.independence;
  const mastery = ewma(Number(state?.mastery_score ?? -1), (quality + target) / 2);
  const targetScore = ewma(Number(state?.target_score ?? -1), target);
  const recallScore = ewma(Number(state?.recall_score ?? -1), recall);
  const independenceScore = ewma(Number(state?.independence_score ?? -1), independence);
  const strongStreak = target >= 3.5 && Number(input.telemetry.hintLevel ?? 0) === 0 ? Number(state?.strong_streak ?? 0) + 1 : 0;
  const due = new Date();
  due.setDate(due.getDate() + scheduleDays((targetScore + independenceScore) / 2, strongStreak));
  const now = new Date().toISOString();
  const assessmentJson = JSON.stringify({ ...assessment, attemptId });
  const attemptWrite = existing
    ? database.prepare(`UPDATE attempts SET outcome = ?, target_success = ?, assessment_json = ?, pending = 0, model = ?, prompt_version = ?, latency_ms = ?, confidence = ? WHERE id = ? AND user_id = ?`).bind(
      assessment.outcome, assessment.targetSuccess ? 1 : 0, assessmentJson, metadata.model, metadata.promptVersion, metadata.latencyMs, assessment.confidence, attemptId, userId,
    )
    : database.prepare(`INSERT INTO attempts (id, client_attempt_id, user_id, scenario_id, response_text, outcome, target_success, assessment_json, started_at_ms, first_input_at_ms, submitted_at_ms, pause_count, edit_count, large_rewrite_count, hint_level, pending, model, prompt_version, latency_ms, confidence, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
      attemptId, input.clientAttemptId, userId, String(scenario.id), input.answer, assessment.outcome,
      assessment.targetSuccess ? 1 : 0, assessmentJson, input.telemetry.startedAt ?? Date.now(),
      input.telemetry.firstInputAt ?? null, input.telemetry.submittedAt ?? Date.now(), input.telemetry.pauseCount ?? 0,
      input.telemetry.editCount ?? 0, input.telemetry.largeRewriteCount ?? 0, input.telemetry.hintLevel ?? 0,
      assessment.pending ? 1 : 0, metadata.model, metadata.promptVersion, metadata.latencyMs, assessment.confidence, now,
    );
  const scoredStatements = assessment.pending ? [] : [
    ...Object.entries(assessment.dimensions).map(([dimension, score]) => database.prepare(`INSERT INTO attempt_scores (attempt_id, dimension, score) VALUES (?, ?, ?)`).bind(attemptId, dimension, score)),
    database.prepare(`INSERT INTO learner_grammar_state (user_id, grammar_id, studied, mastery_score, target_score, recall_score, independence_score, attempts, hint_count, strong_streak, next_due_at, last_practiced_at) VALUES (?, ?, 1, ?, ?, ?, ?, 1, ?, ?, ?, ?) ON CONFLICT(user_id, grammar_id) DO UPDATE SET mastery_score = excluded.mastery_score, target_score = excluded.target_score, recall_score = excluded.recall_score, independence_score = excluded.independence_score, attempts = learner_grammar_state.attempts + 1, hint_count = learner_grammar_state.hint_count + excluded.hint_count, strong_streak = excluded.strong_streak, next_due_at = excluded.next_due_at, last_practiced_at = excluded.last_practiced_at`).bind(
      userId, grammarId, mastery, targetScore, recallScore, independenceScore, Number(input.telemetry.hintLevel ?? 0) > 0 ? 1 : 0, strongStreak, due.toISOString(), now,
    ),
  ];
  const statements = [
    attemptWrite,
    ...scoredStatements,
    ...(existing ? [] : [database.prepare(`UPDATE practice_runs SET answered_count = answered_count + 1, last_active_at = ? WHERE id = ? AND user_id = ?`).bind(now, String(scenario.run_id), userId)]),
  ];
  await database.batch(statements);
  return { ...assessment, attemptId } as AssessmentDTO;
}

export async function reportScenario(userId: string, scenarioId: string, reason: string, details = "") {
  const scenario = await getScenarioForUser(userId, scenarioId);
  if (!scenario) return false;
  await getD1().prepare(`INSERT INTO issue_reports (id, user_id, scenario_id, reason, details, created_at) VALUES (?, ?, ?, ?, ?, ?)`).bind(
    crypto.randomUUID(), userId, scenarioId, reason.slice(0, 40), details.slice(0, 500), new Date().toISOString(),
  ).run();
  return true;
}

export async function getProgress(userId: string): Promise<ProgressDTO> {
  await ensureDatabase();
  const database = getD1();
  const [counts, grammarResult, attemptsResult] = await Promise.all([
    database.prepare(`SELECT SUM(CASE WHEN created_at >= datetime('now', '-7 days') THEN 1 ELSE 0 END) recent_count, COUNT(*) month_count FROM attempts WHERE user_id = ? AND created_at >= datetime('now', '-30 days')`).bind(userId).first<Record<string, unknown>>(),
    database.prepare(`SELECT g.id, g.title, g.structure, s.attempts, s.mastery_score, s.recall_score, s.hint_count FROM learner_grammar_state s JOIN grammar_points g ON g.id = s.grammar_id WHERE s.user_id = ? AND s.studied = 1 ORDER BY s.attempts DESC, s.mastery_score ASC`).bind(userId).all<Record<string, unknown>>(),
    database.prepare(`SELECT outcome, assessment_json FROM attempts WHERE user_id = ? ORDER BY created_at DESC LIMIT 100`).bind(userId).all<Record<string, unknown>>(),
  ]);
  const grammar = grammarResult.results.map((row) => ({
    id: String(row.id), title: String(row.title), structure: String(row.structure), attempts: Number(row.attempts),
    mastery: Number(row.mastery_score), recall: Number(row.recall_score), hints: Number(row.hint_count),
  }));
  const tagCounts = new Map<string, number>();
  for (const row of attemptsResult.results) {
    const result = parse(String(row.assessment_json), { errorTags: [] as string[] });
    for (const tag of result.errorTags ?? []) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
  }
  const practised = grammar.filter((item) => item.attempts > 0);
  const improving = [...practised].sort((a, b) => b.mastery - a.mastery)[0];
  const attention = [...practised].sort((a, b) => a.mastery - b.mastery)[0];
  const slow = [...practised].filter((item) => item.attempts >= 5).sort((a, b) => a.recall - b.recall)[0];
  const insights: ProgressDTO["insights"] = practised.length ? [
    improving && { id: "improving", tone: "improving" as const, label: "Building confidence", value: improving.structure, detail: `Your recent answers with ${improving.title.toLowerCase()} are becoming steadier.`, grammarId: improving.id },
    attention && { id: "attention", tone: "attention" as const, label: "Worth revisiting", value: attention.structure, detail: `A short practice round will help make ${attention.title.toLowerCase()} easier to retrieve.`, grammarId: attention.id },
    slow && { id: "recall", tone: "steady" as const, label: "Recall to strengthen", value: slow.structure, detail: "You understand this pattern, but it still takes a little time to form.", grammarId: slow.id },
  ].filter(Boolean) as ProgressDTO["insights"] : [
    { id: "start", tone: "steady", label: "Ready when you are", value: "One answer is enough", detail: "Your first response will start shaping personalised practice." },
    { id: "baseline", tone: "improving", label: "Quiet measurement", value: "No timer pressure", detail: "Recall speed is measured privately and never used to punish you." },
  ];
  return {
    recentCount: Number(counts?.recent_count ?? 0), monthCount: Number(counts?.month_count ?? 0),
    insights, grammar,
    errorPatterns: [...tagCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, count]) => ({ label, count })),
  };
}
