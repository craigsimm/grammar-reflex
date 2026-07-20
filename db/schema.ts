import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(), email: text("email").notNull().unique(), displayName: text("display_name").notNull(),
  createdAt: text("created_at").notNull(), updatedAt: text("updated_at").notNull(),
});

export const settings = sqliteTable("settings", {
  userId: text("user_id").primaryKey(), theme: text("theme").notNull().default("system"),
  textSize: text("text_size").notNull().default("standard"), furigana: integer("furigana", { mode: "boolean" }).notNull().default(true),
  romaji: integer("romaji", { mode: "boolean" }).notNull().default(false), translations: integer("translations", { mode: "boolean" }).notNull().default(true),
  reducedMotion: integer("reduced_motion", { mode: "boolean" }).notNull().default(false), feedbackDetail: text("feedback_detail").notNull().default("brief"),
});

export const libraryMeta = sqliteTable("library_meta", {
  userId: text("user_id").primaryKey(), seedVersion: text("seed_version").notNull(),
  collectionIdsJson: text("collection_ids_json").notNull().default("[]"), difficultiesJson: text("difficulties_json").notNull().default('["N5","N4","N3","N2"]'),
  sessionSize: integer("session_size").notNull().default(10), createdAt: text("created_at").notNull(), updatedAt: text("updated_at").notNull(),
});

export const collections = sqliteTable("collections", {
  userId: text("user_id").notNull(), id: text("id").notNull(), name: text("name").notNull(), position: integer("position").notNull().default(0),
  deletedAt: text("deleted_at"), createdAt: text("created_at").notNull(), updatedAt: text("updated_at").notNull(),
}, (table) => [primaryKey({ columns: [table.userId, table.id] }), index("collections_user_active_idx").on(table.userId, table.deletedAt)]);

export const collectionPhrases = sqliteTable("collection_phrases", {
  userId: text("user_id").notNull(), id: text("id").notNull(), collectionId: text("collection_id").notNull(), english: text("english").notNull(),
  japanese: text("japanese").notNull(), normalizedJapanese: text("normalized_japanese").notNull(), romaji: text("romaji").notNull(), difficulty: text("difficulty").notNull(),
  position: integer("position").notNull().default(0), revision: integer("revision").notNull().default(1), deletedAt: text("deleted_at"),
  createdAt: text("created_at").notNull(), updatedAt: text("updated_at").notNull(),
}, (table) => [primaryKey({ columns: [table.userId, table.id] }), index("phrases_collection_active_idx").on(table.userId, table.collectionId, table.deletedAt), index("phrases_canonical_idx").on(table.userId, table.normalizedJapanese)]);

export const phraseStates = sqliteTable("phrase_states", {
  userId: text("user_id").notNull(), canonicalKey: text("canonical_key").notNull(), masteryPercent: integer("mastery_percent").notNull().default(0),
  correctStreak: integer("correct_streak").notNull().default(0), nextDueAt: text("next_due_at"), lastAttemptAt: text("last_attempt_at"),
  lastRecallBand: text("last_recall_band"), attemptCount: integer("attempt_count").notNull().default(0),
}, (table) => [primaryKey({ columns: [table.userId, table.canonicalKey] }), index("phrase_states_due_idx").on(table.userId, table.nextDueAt)]);

export const studySessions = sqliteTable("study_sessions", {
  id: text("id").primaryKey(), userId: text("user_id").notNull(), desiredCount: integer("desired_count"), answeredCount: integer("answered_count").notNull().default(0),
  difficultiesJson: text("difficulties_json").notNull(), status: text("status").notNull().default("active"), createdAt: text("created_at").notNull(), lastActiveAt: text("last_active_at").notNull(),
}, (table) => [index("study_sessions_user_idx").on(table.userId, table.lastActiveAt)]);

export const studySessionCollections = sqliteTable("study_session_collections", {
  sessionId: text("session_id").notNull(), userId: text("user_id").notNull(), collectionId: text("collection_id").notNull(),
}, (table) => [primaryKey({ columns: [table.sessionId, table.collectionId] })]);

export const phraseAttempts = sqliteTable("phrase_attempts", {
  id: text("id").primaryKey(), clientAttemptId: text("client_attempt_id").notNull(), userId: text("user_id").notNull(), sessionId: text("session_id").notNull(),
  phraseId: text("phrase_id").notNull(), canonicalKey: text("canonical_key").notNull(), englishSnapshot: text("english_snapshot").notNull(), expectedSnapshot: text("expected_snapshot").notNull(),
  responseText: text("response_text").notNull(), normalizedResponse: text("normalized_response").notNull(), isCorrect: integer("is_correct", { mode: "boolean" }).notNull(),
  elapsedMs: integer("elapsed_ms").notNull(), recallBand: text("recall_band").notNull(), resultJson: text("result_json").notNull().default("{}"), createdAt: text("created_at").notNull(),
}, (table) => [uniqueIndex("phrase_attempts_user_client_idx").on(table.userId, table.clientAttemptId), index("phrase_attempts_canonical_idx").on(table.userId, table.canonicalKey, table.createdAt), index("phrase_attempts_session_idx").on(table.sessionId, table.createdAt)]);

export const phraseErrors = sqliteTable("phrase_errors", {
  id: text("id").primaryKey(), attemptId: text("attempt_id").notNull().unique(), userId: text("user_id").notNull(), phraseId: text("phrase_id").notNull(),
  canonicalKey: text("canonical_key").notNull(), fingerprint: text("fingerprint").notNull(), diffJson: text("diff_json").notNull(), classificationJson: text("classification_json").notNull().default("{}"),
  status: text("status").notNull().default("pending"), model: text("model").notNull().default(""), promptVersion: text("prompt_version").notNull().default(""),
  latencyMs: integer("latency_ms").notNull().default(0), confidence: real("confidence").notNull().default(0), createdAt: text("created_at").notNull(), updatedAt: text("updated_at").notNull(),
}, (table) => [index("phrase_errors_fingerprint_idx").on(table.userId, table.canonicalKey, table.fingerprint)]);

export const phraseHelpers = sqliteTable("phrase_helpers", {
  id: text("id").primaryKey(), userId: text("user_id").notNull(), canonicalKey: text("canonical_key").notNull(), contentHash: text("content_hash").notNull(),
  kind: text("kind").notNull(), contentJson: text("content_json").notNull(), status: text("status").notNull(), model: text("model").notNull(),
  promptVersion: text("prompt_version").notNull(), latencyMs: integer("latency_ms").notNull(), createdAt: text("created_at").notNull(), updatedAt: text("updated_at").notNull(),
}, (table) => [uniqueIndex("phrase_helpers_cache_idx").on(table.userId, table.canonicalKey, table.contentHash, table.kind)]);
