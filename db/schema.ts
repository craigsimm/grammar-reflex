import { integer, real, sqliteTable, text, primaryKey, uniqueIndex } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  displayName: text("display_name").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const profiles = sqliteTable("profiles", {
  userId: text("user_id").primaryKey(),
  preferredName: text("preferred_name").notNull().default(""),
  level: text("level").notNull().default("N5"),
  goalsJson: text("goals_json").notNull().default("[]"),
  interestsJson: text("interests_json").notNull().default("[]"),
  politeness: text("politeness").notNull().default("polite"),
  onboardingStep: integer("onboarding_step").notNull().default(0),
  onboardingComplete: integer("onboarding_complete", { mode: "boolean" }).notNull().default(false),
});

export const profileFacts = sqliteTable("profile_facts", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  kind: text("kind").notNull(),
  value: text("value").notNull(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
});

export const topicPreferences = sqliteTable("topic_preferences", {
  userId: text("user_id").notNull(),
  topic: text("topic").notNull(),
  weight: real("weight").notNull().default(0.5),
  excluded: integer("excluded", { mode: "boolean" }).notNull().default(false),
}, (table) => [primaryKey({ columns: [table.userId, table.topic] })]);

export const settings = sqliteTable("settings", {
  userId: text("user_id").primaryKey(),
  theme: text("theme").notNull().default("system"),
  textSize: text("text_size").notNull().default("standard"),
  furigana: integer("furigana", { mode: "boolean" }).notNull().default(true),
  romaji: integer("romaji", { mode: "boolean" }).notNull().default(false),
  translations: integer("translations", { mode: "boolean" }).notNull().default(true),
  reducedMotion: integer("reduced_motion", { mode: "boolean" }).notNull().default(false),
  feedbackDetail: text("feedback_detail").notNull().default("brief"),
});

export const grammarPoints = sqliteTable("grammar_points", {
  id: text("id").primaryKey(),
  level: text("level").notNull(),
  title: text("title").notNull(),
  structure: text("structure").notNull(),
  intention: text("intention").notNull(),
  construction: text("construction").notNull(),
  constraintsJson: text("constraints_json").notNull(),
  examplesJson: text("examples_json").notNull(),
  searchTermsJson: text("search_terms_json").notNull(),
});

export const learnerGrammarState = sqliteTable("learner_grammar_state", {
  userId: text("user_id").notNull(),
  grammarId: text("grammar_id").notNull(),
  studied: integer("studied", { mode: "boolean" }).notNull().default(false),
  masteryScore: real("mastery_score").notNull().default(2),
  targetScore: real("target_score").notNull().default(2),
  recallScore: real("recall_score").notNull().default(2),
  independenceScore: real("independence_score").notNull().default(2),
  attempts: integer("attempts").notNull().default(0),
  hintCount: integer("hint_count").notNull().default(0),
  strongStreak: integer("strong_streak").notNull().default(0),
  nextDueAt: text("next_due_at"),
  lastPracticedAt: text("last_practiced_at"),
}, (table) => [primaryKey({ columns: [table.userId, table.grammarId] })]);

export const practiceRuns = sqliteTable("practice_runs", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  mode: text("mode").notNull(),
  targetGrammarId: text("target_grammar_id"),
  desiredCount: integer("desired_count").notNull(),
  answeredCount: integer("answered_count").notNull().default(0),
  createdAt: text("created_at").notNull(),
  lastActiveAt: text("last_active_at").notNull(),
});

export const scenarios = sqliteTable("scenarios", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  runId: text("run_id").notNull(),
  grammarId: text("grammar_id").notNull(),
  difficulty: integer("difficulty").notNull().default(2),
  situation: text("situation").notNull(),
  goal: text("goal").notNull(),
  semanticRequirementsJson: text("semantic_requirements_json").notNull(),
  hintsJson: text("hints_json").notNull(),
  referenceAnswersJson: text("reference_answers_json").notNull(),
  topicTagsJson: text("topic_tags_json").notNull(),
  factIdsJson: text("fact_ids_json").notNull(),
  signature: text("signature").notNull(),
  model: text("model").notNull(),
  promptVersion: text("prompt_version").notNull(),
  createdAt: text("created_at").notNull(),
});

export const attempts = sqliteTable("attempts", {
  id: text("id").primaryKey(),
  clientAttemptId: text("client_attempt_id").notNull(),
  userId: text("user_id").notNull(),
  scenarioId: text("scenario_id").notNull(),
  responseText: text("response_text").notNull(),
  outcome: text("outcome").notNull(),
  targetSuccess: integer("target_success", { mode: "boolean" }).notNull(),
  assessmentJson: text("assessment_json").notNull(),
  startedAtMs: integer("started_at_ms").notNull(),
  firstInputAtMs: integer("first_input_at_ms"),
  submittedAtMs: integer("submitted_at_ms").notNull(),
  pauseCount: integer("pause_count").notNull(),
  editCount: integer("edit_count").notNull(),
  largeRewriteCount: integer("large_rewrite_count").notNull(),
  hintLevel: integer("hint_level").notNull(),
  pending: integer("pending", { mode: "boolean" }).notNull().default(false),
  model: text("model").notNull(),
  promptVersion: text("prompt_version").notNull(),
  latencyMs: integer("latency_ms").notNull(),
  confidence: real("confidence").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [uniqueIndex("attempts_user_client_idx").on(table.userId, table.clientAttemptId)]);

export const attemptScores = sqliteTable("attempt_scores", {
  attemptId: text("attempt_id").notNull(),
  dimension: text("dimension").notNull(),
  score: real("score").notNull(),
}, (table) => [primaryKey({ columns: [table.attemptId, table.dimension] })]);

export const hintEvents = sqliteTable("hint_events", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  scenarioId: text("scenario_id").notNull(),
  level: integer("level").notNull(),
  createdAt: text("created_at").notNull(),
});

export const issueReports = sqliteTable("issue_reports", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  scenarioId: text("scenario_id").notNull(),
  reason: text("reason").notNull(),
  details: text("details").notNull().default(""),
  createdAt: text("created_at").notNull(),
});
