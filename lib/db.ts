import { env } from "cloudflare:workers";
import catalogueJson from "../collections.json";
import { candidateWeight, chooseWeighted, diffJapanese, errorFingerprint, masteryFromAttempts, normalizeJapanese, recallBand, scheduleMs } from "./recall.mjs";
import type {
  AttemptResultDTO, BootstrapDTO, CollectionDetailDTO, CollectionSummaryDTO, Difficulty, ErrorClassification,
  GrammarExplanationDTO, HelperDTO, LearnerSettings, PhraseDTO, PhraseDetailsDTO, PhraseExplanationDTO,
  ProgressDTO, RecallBand, StudyCardDTO, StudySessionDTO,
} from "./types";

type RuntimeEnv = { DB?: D1Database };
type Identity = { email: string; displayName: string };
type SeedPhrase = { id: string; english: string; japanese: string; romaji: string; difficulty: Difficulty };
type SeedCollection = { id: string; name: string; phrases: SeedPhrase[] };
type SeedCatalogue = { schema_version: string; collections: SeedCollection[] };
type StateRow = { canonical_key: string; mastery_percent: number; correct_streak: number; next_due_at: string | null; last_recall_band: string | null; attempt_count: number };
type CollectionRow = { id: string; name: string; position: number };
type PhraseRow = { id: string; collection_id: string; english: string; japanese: string; normalized_japanese: string; romaji: string; difficulty: string; position: number };

const catalogue = catalogueJson as SeedCatalogue;
const difficulties: Difficulty[] = ["N5", "N4", "N3", "N2"];
const difficultySet = new Set(difficulties);
let ready = false;

export function getD1(): D1Database {
  const database = (env as unknown as RuntimeEnv).DB;
  if (!database) throw new Error("Grammar Reflex database is unavailable.");
  return database;
}

const schemaStatements = [
  `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS settings (user_id TEXT PRIMARY KEY, theme TEXT NOT NULL DEFAULT 'system', text_size TEXT NOT NULL DEFAULT 'standard', furigana INTEGER NOT NULL DEFAULT 1, romaji INTEGER NOT NULL DEFAULT 0, translations INTEGER NOT NULL DEFAULT 1, reduced_motion INTEGER NOT NULL DEFAULT 0, feedback_detail TEXT NOT NULL DEFAULT 'brief')`,
  `CREATE TABLE IF NOT EXISTS library_meta (user_id TEXT PRIMARY KEY, seed_version TEXT NOT NULL, collection_ids_json TEXT NOT NULL DEFAULT '[]', difficulties_json TEXT NOT NULL DEFAULT '["N5","N4","N3","N2"]', session_size INTEGER NOT NULL DEFAULT 10, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS collections (user_id TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0, deleted_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (user_id, id))`,
  `CREATE TABLE IF NOT EXISTS collection_phrases (user_id TEXT NOT NULL, id TEXT NOT NULL, collection_id TEXT NOT NULL, english TEXT NOT NULL, japanese TEXT NOT NULL, normalized_japanese TEXT NOT NULL, romaji TEXT NOT NULL, difficulty TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 1, deleted_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (user_id, id))`,
  `CREATE TABLE IF NOT EXISTS phrase_states (user_id TEXT NOT NULL, canonical_key TEXT NOT NULL, mastery_percent INTEGER NOT NULL DEFAULT 0, correct_streak INTEGER NOT NULL DEFAULT 0, next_due_at TEXT, last_attempt_at TEXT, last_recall_band TEXT, attempt_count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, canonical_key))`,
  `CREATE TABLE IF NOT EXISTS study_sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, desired_count INTEGER, answered_count INTEGER NOT NULL DEFAULT 0, difficulties_json TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL, last_active_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS study_session_collections (session_id TEXT NOT NULL, user_id TEXT NOT NULL, collection_id TEXT NOT NULL, PRIMARY KEY (session_id, collection_id))`,
  `CREATE TABLE IF NOT EXISTS phrase_attempts (id TEXT PRIMARY KEY, client_attempt_id TEXT NOT NULL, user_id TEXT NOT NULL, session_id TEXT NOT NULL, phrase_id TEXT NOT NULL, canonical_key TEXT NOT NULL, english_snapshot TEXT NOT NULL, expected_snapshot TEXT NOT NULL, response_text TEXT NOT NULL, normalized_response TEXT NOT NULL, is_correct INTEGER NOT NULL, elapsed_ms INTEGER NOT NULL, recall_band TEXT NOT NULL, result_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS phrase_errors (id TEXT PRIMARY KEY, attempt_id TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL, phrase_id TEXT NOT NULL, canonical_key TEXT NOT NULL, fingerprint TEXT NOT NULL, diff_json TEXT NOT NULL, classification_json TEXT NOT NULL DEFAULT '{}', status TEXT NOT NULL DEFAULT 'pending', model TEXT NOT NULL DEFAULT '', prompt_version TEXT NOT NULL DEFAULT '', latency_ms INTEGER NOT NULL DEFAULT 0, confidence REAL NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS phrase_helpers (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, canonical_key TEXT NOT NULL, content_hash TEXT NOT NULL, kind TEXT NOT NULL, content_json TEXT NOT NULL, status TEXT NOT NULL, model TEXT NOT NULL, prompt_version TEXT NOT NULL, latency_ms INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS collections_user_active_idx ON collections (user_id, deleted_at)`,
  `CREATE INDEX IF NOT EXISTS phrases_collection_active_idx ON collection_phrases (user_id, collection_id, deleted_at)`,
  `CREATE INDEX IF NOT EXISTS phrases_canonical_idx ON collection_phrases (user_id, normalized_japanese)`,
  `CREATE INDEX IF NOT EXISTS phrase_states_due_idx ON phrase_states (user_id, next_due_at)`,
  `CREATE INDEX IF NOT EXISTS study_sessions_user_idx ON study_sessions (user_id, last_active_at DESC)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS phrase_attempts_user_client_idx ON phrase_attempts (user_id, client_attempt_id)`,
  `CREATE INDEX IF NOT EXISTS phrase_attempts_canonical_idx ON phrase_attempts (user_id, canonical_key, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS phrase_attempts_session_idx ON phrase_attempts (session_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS phrase_errors_fingerprint_idx ON phrase_errors (user_id, canonical_key, fingerprint)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS phrase_helpers_cache_idx ON phrase_helpers (user_id, canonical_key, content_hash, kind)`,
];

function parse<T>(value: unknown, fallback: T): T {
  try { return typeof value === "string" ? JSON.parse(value) as T : fallback; } catch { return fallback; }
}

function cleanText(value: unknown, max: number) {
  return String(value ?? "").trim().slice(0, max);
}

function validatedDifficulty(value: unknown): Difficulty {
  return difficultySet.has(value as Difficulty) ? value as Difficulty : "N5";
}

function validateCatalogue() {
  if (catalogue.schema_version !== "1.0" || catalogue.collections.length !== 55) throw new Error("collections.json must contain schema version 1.0 and 55 collections.");
  const ids = new Set<string>();
  let phraseCount = 0;
  for (const collection of catalogue.collections) {
    if (!collection.id || !collection.name || ids.has(collection.id)) throw new Error("collections.json contains an invalid collection ID.");
    ids.add(collection.id);
    for (const phrase of collection.phrases) {
      phraseCount += 1;
      if (!phrase.id || !phrase.english || !phrase.japanese || !phrase.romaji || !difficultySet.has(phrase.difficulty) || ids.has(phrase.id)) throw new Error(`Invalid phrase in ${collection.id}.`);
      ids.add(phrase.id);
    }
  }
  if (phraseCount !== 1269) throw new Error("collections.json must contain 1,269 phrases.");
}

async function runBatches(statements: D1PreparedStatement[], size = 100) {
  const database = getD1();
  for (let index = 0; index < statements.length; index += size) await database.batch(statements.slice(index, index + size));
}

export async function ensureDatabase() {
  if (ready) return;
  validateCatalogue();
  const database = getD1();
  await runBatches(schemaStatements.map((statement) => database.prepare(statement)), 25);
  ready = true;
}

async function seedLibrary(userId: string) {
  const database = getD1();
  const seeded = await database.prepare(`SELECT seed_version FROM library_meta WHERE user_id = ?`).bind(userId).first<{ seed_version: string }>();
  if (seeded) return;
  const now = new Date().toISOString();
  const statements: D1PreparedStatement[] = [];
  catalogue.collections.forEach((collection, collectionIndex) => {
    statements.push(database.prepare(`INSERT OR IGNORE INTO collections (user_id, id, name, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`).bind(userId, collection.id, collection.name, collectionIndex, now, now));
    collection.phrases.forEach((phrase, phraseIndex) => {
      statements.push(database.prepare(`INSERT OR IGNORE INTO collection_phrases (user_id, id, collection_id, english, japanese, normalized_japanese, romaji, difficulty, position, revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`).bind(
        userId, phrase.id, collection.id, phrase.english, phrase.japanese, normalizeJapanese(phrase.japanese), phrase.romaji, phrase.difficulty, phraseIndex, now, now,
      ));
    });
  });
  await runBatches(statements);
  await database.prepare(`INSERT INTO library_meta (user_id, seed_version, collection_ids_json, difficulties_json, session_size, created_at, updated_at) VALUES (?, ?, ?, ?, 10, ?, ?)`).bind(
    userId, catalogue.schema_version, JSON.stringify(catalogue.collections.map((item) => item.id)), JSON.stringify(difficulties), now, now,
  ).run();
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
      database.prepare(`INSERT INTO settings (user_id) VALUES (?)`).bind(userId),
    ]);
  } else {
    await database.prepare(`UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?`).bind(identity.displayName, now, userId).run();
  }
  await seedLibrary(userId);
  return userId;
}

async function getSettings(userId: string): Promise<LearnerSettings> {
  const row = await getD1().prepare(`SELECT * FROM settings WHERE user_id = ?`).bind(userId).first<Record<string, unknown>>();
  return {
    theme: (["light", "dark"].includes(String(row?.theme)) ? row?.theme : "system") as LearnerSettings["theme"],
    textSize: (["large", "extra-large"].includes(String(row?.text_size)) ? row?.text_size : "standard") as LearnerSettings["textSize"],
    furigana: Boolean(row?.furigana), romaji: Boolean(row?.romaji), translations: Boolean(row?.translations), reducedMotion: Boolean(row?.reduced_motion),
    feedbackDetail: (["balanced", "detailed"].includes(String(row?.feedback_detail)) ? row?.feedback_detail : "brief") as LearnerSettings["feedbackDetail"],
  };
}

async function librarySnapshot(userId: string) {
  const database = getD1();
  const [collectionResult, phraseResult, stateResult] = await Promise.all([
    database.prepare(`SELECT id, name, position FROM collections WHERE user_id = ? AND deleted_at IS NULL ORDER BY position, name`).bind(userId).all<CollectionRow>(),
    database.prepare(`SELECT id, collection_id, english, japanese, normalized_japanese, romaji, difficulty, position FROM collection_phrases WHERE user_id = ? AND deleted_at IS NULL ORDER BY collection_id, position`).bind(userId).all<PhraseRow>(),
    database.prepare(`SELECT canonical_key, mastery_percent, correct_streak, next_due_at, last_recall_band, attempt_count FROM phrase_states WHERE user_id = ?`).bind(userId).all<StateRow>(),
  ]);
  return {
    collections: collectionResult.results,
    phrases: phraseResult.results,
    states: new Map(stateResult.results.map((row) => [row.canonical_key, row])),
  };
}

function collectionSummaries(snapshot: Awaited<ReturnType<typeof librarySnapshot>>): CollectionSummaryDTO[] {
  return snapshot.collections.map((collection) => {
    const phrases = snapshot.phrases.filter((phrase) => phrase.collection_id === collection.id);
    const canonical = [...new Set(phrases.map((phrase) => phrase.normalized_japanese))];
    const mastery = canonical.length ? Math.round(canonical.reduce((sum, key) => sum + Number(snapshot.states.get(key)?.mastery_percent ?? 0), 0) / canonical.length) : 0;
    return {
      id: collection.id, name: collection.name, phraseCount: phrases.length, uniquePhraseCount: canonical.length, mastery,
      difficulties: difficulties.filter((level) => phrases.some((phrase) => phrase.difficulty === level)),
    };
  });
}

function phraseDto(row: PhraseRow, states: Map<string, StateRow>, errorCounts = new Map<string, number>()): PhraseDTO {
  return {
    id: row.id, collectionId: row.collection_id, english: row.english, japanese: row.japanese, romaji: row.romaji,
    difficulty: validatedDifficulty(row.difficulty), mastery: Number(states.get(row.normalized_japanese)?.mastery_percent ?? 0), errorCount: errorCounts.get(row.normalized_japanese) ?? 0,
  };
}

export async function getProgress(userId: string): Promise<ProgressDTO> {
  const database = getD1();
  const snapshot = await librarySnapshot(userId);
  const summaries = collectionSummaries(snapshot);
  const canonical = [...new Set(snapshot.phrases.map((phrase) => phrase.normalized_japanese))];
  const [counts, errorRows] = await Promise.all([
    database.prepare(`SELECT COUNT(*) AS total, SUM(CASE WHEN created_at >= datetime('now', '-7 days') THEN 1 ELSE 0 END) AS recent FROM phrase_attempts WHERE user_id = ?`).bind(userId).first<{ total: number; recent: number }>(),
    database.prepare(`SELECT canonical_key, COUNT(*) AS count FROM phrase_errors WHERE user_id = ? GROUP BY canonical_key`).bind(userId).all<{ canonical_key: string; count: number }>(),
  ]);
  const errorCounts = new Map(errorRows.results.map((row) => [row.canonical_key, Number(row.count)]));
  const representative = new Map<string, PhraseRow>();
  snapshot.phrases.forEach((phrase) => { if (!representative.has(phrase.normalized_japanese)) representative.set(phrase.normalized_japanese, phrase); });
  const collectionNames = new Map(snapshot.collections.map((item) => [item.id, item.name]));
  const weakPhrases = [...representative.values()].map((phrase) => ({
    ...phraseDto(phrase, snapshot.states, errorCounts), collectionName: collectionNames.get(phrase.collection_id) ?? "Collection",
    recallBand: (snapshot.states.get(phrase.normalized_japanese)?.last_recall_band as RecallBand | null | undefined) ?? null,
  })).sort((a, b) => a.mastery - b.mastery || b.errorCount - a.errorCount).slice(0, 12);
  const masteryTotal = canonical.reduce((sum, key) => sum + Number(snapshot.states.get(key)?.mastery_percent ?? 0), 0);
  return {
    overallMastery: canonical.length ? Math.round(masteryTotal / canonical.length) : 0,
    totalUniquePhrases: canonical.length,
    masteredPhrases: canonical.filter((key) => Number(snapshot.states.get(key)?.mastery_percent ?? 0) === 100).length,
    recentAttempts: Number(counts?.recent ?? 0), totalAttempts: Number(counts?.total ?? 0), collections: summaries, weakPhrases,
  };
}

export async function getBootstrap(userId: string): Promise<BootstrapDTO> {
  const database = getD1();
  const [user, settingsValue, progress, meta] = await Promise.all([
    database.prepare(`SELECT display_name FROM users WHERE id = ?`).bind(userId).first<{ display_name: string }>(), getSettings(userId), getProgress(userId),
    database.prepare(`SELECT collection_ids_json, difficulties_json, session_size FROM library_meta WHERE user_id = ?`).bind(userId).first<Record<string, unknown>>(),
  ]);
  return {
    displayName: user?.display_name ?? "Learner", settings: settingsValue, collections: progress.collections, progress,
    preferences: {
      collectionIds: parse(String(meta?.collection_ids_json ?? "[]"), [] as string[]).filter((id) => progress.collections.some((item) => item.id === id)),
      difficulties: parse(String(meta?.difficulties_json ?? "[]"), difficulties).filter((item): item is Difficulty => difficultySet.has(item as Difficulty)),
      sessionSize: [0, 5, 10, 20].includes(Number(meta?.session_size)) ? Number(meta?.session_size) as 0 | 5 | 10 | 20 : 10,
    },
  };
}

export async function updateSettingsData(userId: string, value: LearnerSettings) {
  await getD1().prepare(`UPDATE settings SET theme = ?, text_size = ?, furigana = ?, romaji = ?, translations = ?, reduced_motion = ?, feedback_detail = ? WHERE user_id = ?`).bind(
    value.theme, value.textSize, value.furigana ? 1 : 0, value.romaji ? 1 : 0, value.translations ? 1 : 0, value.reducedMotion ? 1 : 0, value.feedbackDetail, userId,
  ).run();
}

export async function listCollections(userId: string) {
  return collectionSummaries(await librarySnapshot(userId));
}

export async function getCollection(userId: string, collectionId: string): Promise<CollectionDetailDTO | null> {
  const snapshot = await librarySnapshot(userId);
  const collection = snapshot.collections.find((item) => item.id === collectionId);
  if (!collection) return null;
  const errorRows = await getD1().prepare(`SELECT canonical_key, COUNT(*) AS count FROM phrase_errors WHERE user_id = ? GROUP BY canonical_key`).bind(userId).all<{ canonical_key: string; count: number }>();
  const errorCounts = new Map(errorRows.results.map((row) => [row.canonical_key, Number(row.count)]));
  const summary = collectionSummaries(snapshot).find((item) => item.id === collectionId)!;
  return { ...summary, phrases: snapshot.phrases.filter((item) => item.collection_id === collectionId).map((item) => phraseDto(item, snapshot.states, errorCounts)) };
}

export async function createCollection(userId: string, nameValue: unknown) {
  const name = cleanText(nameValue, 100);
  if (!name) throw new Error("A collection name is required.");
  const database = getD1();
  const position = await database.prepare(`SELECT COALESCE(MAX(position), -1) + 1 AS next FROM collections WHERE user_id = ?`).bind(userId).first<{ next: number }>();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await database.prepare(`INSERT INTO collections (user_id, id, name, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`).bind(userId, id, name, Number(position?.next ?? 0), now, now).run();
  return getCollection(userId, id);
}

export async function updateCollection(userId: string, id: string, nameValue: unknown) {
  const name = cleanText(nameValue, 100);
  if (!name) throw new Error("A collection name is required.");
  const result = await getD1().prepare(`UPDATE collections SET name = ?, updated_at = ? WHERE user_id = ? AND id = ? AND deleted_at IS NULL`).bind(name, new Date().toISOString(), userId, id).run();
  return result.meta.changes ? getCollection(userId, id) : null;
}

export async function deleteCollection(userId: string, id: string) {
  const database = getD1();
  const now = new Date().toISOString();
  const results = await database.batch([
    database.prepare(`UPDATE collections SET deleted_at = ?, updated_at = ? WHERE user_id = ? AND id = ? AND deleted_at IS NULL`).bind(now, now, userId, id),
    database.prepare(`UPDATE collection_phrases SET deleted_at = ?, updated_at = ? WHERE user_id = ? AND collection_id = ? AND deleted_at IS NULL`).bind(now, now, userId, id),
  ]);
  return Number(results[0].meta.changes) > 0;
}

export async function addPhrase(userId: string, collectionId: string, input: Record<string, unknown>) {
  const collection = await getD1().prepare(`SELECT 1 AS present FROM collections WHERE user_id = ? AND id = ? AND deleted_at IS NULL`).bind(userId, collectionId).first<{ present: number }>();
  if (!collection) return null;
  const english = cleanText(input.english, 300); const japanese = cleanText(input.japanese, 300); const romaji = cleanText(input.romaji, 300);
  if (!english || !japanese) throw new Error("English and Japanese are required.");
  const database = getD1(); const id = crypto.randomUUID(); const now = new Date().toISOString();
  const position = await database.prepare(`SELECT COALESCE(MAX(position), -1) + 1 AS next FROM collection_phrases WHERE user_id = ? AND collection_id = ?`).bind(userId, collectionId).first<{ next: number }>();
  await database.prepare(`INSERT INTO collection_phrases (user_id, id, collection_id, english, japanese, normalized_japanese, romaji, difficulty, position, revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`).bind(
    userId, id, collectionId, english, japanese, normalizeJapanese(japanese), romaji, validatedDifficulty(input.difficulty), Number(position?.next ?? 0), now, now,
  ).run();
  return getPhrase(userId, id);
}

async function getPhraseRow(userId: string, id: string, includeDeleted = false) {
  return getD1().prepare(`SELECT id, collection_id, english, japanese, normalized_japanese, romaji, difficulty, position FROM collection_phrases WHERE user_id = ? AND id = ? ${includeDeleted ? "" : "AND deleted_at IS NULL"}`).bind(userId, id).first<PhraseRow>();
}

export async function getPhrase(userId: string, id: string) {
  const row = await getPhraseRow(userId, id);
  if (!row) return null;
  const state = await getD1().prepare(`SELECT canonical_key, mastery_percent, correct_streak, next_due_at, last_recall_band, attempt_count FROM phrase_states WHERE user_id = ? AND canonical_key = ?`).bind(userId, row.normalized_japanese).first<StateRow>();
  const errors = await getD1().prepare(`SELECT COUNT(*) AS count FROM phrase_errors WHERE user_id = ? AND canonical_key = ?`).bind(userId, row.normalized_japanese).first<{ count: number }>();
  return phraseDto(row, new Map(state ? [[state.canonical_key, state]] : []), new Map([[row.normalized_japanese, Number(errors?.count ?? 0)]]));
}

export async function updatePhrase(userId: string, id: string, input: Record<string, unknown>) {
  const current = await getPhraseRow(userId, id);
  if (!current) return null;
  const english = cleanText(input.english, 300); const japanese = cleanText(input.japanese, 300); const romaji = cleanText(input.romaji, 300);
  if (!english || !japanese) throw new Error("English and Japanese are required.");
  await getD1().prepare(`UPDATE collection_phrases SET english = ?, japanese = ?, normalized_japanese = ?, romaji = ?, difficulty = ?, revision = revision + 1, updated_at = ? WHERE user_id = ? AND id = ? AND deleted_at IS NULL`).bind(
    english, japanese, normalizeJapanese(japanese), romaji, validatedDifficulty(input.difficulty), new Date().toISOString(), userId, id,
  ).run();
  return getPhrase(userId, id);
}

export async function deletePhrase(userId: string, id: string) {
  const result = await getD1().prepare(`UPDATE collection_phrases SET deleted_at = ?, updated_at = ? WHERE user_id = ? AND id = ? AND deleted_at IS NULL`).bind(new Date().toISOString(), new Date().toISOString(), userId, id).run();
  return Number(result.meta.changes) > 0;
}

export async function createStudySession(userId: string, input: { collectionIds?: string[]; difficulties?: Difficulty[]; desiredCount?: number }) {
  const snapshot = await librarySnapshot(userId);
  const collectionIds = [...new Set(input.collectionIds ?? [])].filter((id) => snapshot.collections.some((item) => item.id === id));
  const selectedDifficulties = [...new Set(input.difficulties ?? [])].filter((item): item is Difficulty => difficultySet.has(item));
  const sessionSize = [0, 5, 10, 20].includes(Number(input.desiredCount)) ? Number(input.desiredCount) as 0 | 5 | 10 | 20 : 10;
  if (!collectionIds.length) throw new Error("Choose at least one collection.");
  if (!selectedDifficulties.length) throw new Error("Choose at least one difficulty.");
  if (!snapshot.phrases.some((phrase) => collectionIds.includes(phrase.collection_id) && selectedDifficulties.includes(validatedDifficulty(phrase.difficulty)))) throw new Error("Those selections do not contain any phrases.");
  const id = crypto.randomUUID(); const now = new Date().toISOString(); const database = getD1();
  await database.batch([
    database.prepare(`INSERT INTO study_sessions (id, user_id, desired_count, answered_count, difficulties_json, status, created_at, last_active_at) VALUES (?, ?, ?, 0, ?, 'active', ?, ?)`).bind(id, userId, sessionSize || null, JSON.stringify(selectedDifficulties), now, now),
    ...collectionIds.map((collectionId) => database.prepare(`INSERT INTO study_session_collections (session_id, user_id, collection_id) VALUES (?, ?, ?)`).bind(id, userId, collectionId)),
    database.prepare(`UPDATE library_meta SET collection_ids_json = ?, difficulties_json = ?, session_size = ?, updated_at = ? WHERE user_id = ?`).bind(JSON.stringify(collectionIds), JSON.stringify(selectedDifficulties), sessionSize, now, userId),
  ]);
  return getStudySession(userId, id);
}

export async function getStudySession(userId: string, id: string): Promise<StudySessionDTO | null> {
  const database = getD1();
  const [row, selected] = await Promise.all([
    database.prepare(`SELECT id, desired_count, answered_count, difficulties_json FROM study_sessions WHERE id = ? AND user_id = ?`).bind(id, userId).first<Record<string, unknown>>(),
    database.prepare(`SELECT collection_id FROM study_session_collections WHERE session_id = ? AND user_id = ?`).bind(id, userId).all<{ collection_id: string }>(),
  ]);
  if (!row) return null;
  return { id: String(row.id), desiredCount: row.desired_count == null ? null : Number(row.desired_count), answeredCount: Number(row.answered_count), collectionIds: selected.results.map((item) => item.collection_id), difficulties: parse(String(row.difficulties_json), difficulties) };
}

export async function nextStudyCard(userId: string, sessionId: string): Promise<{ session: StudySessionDTO; card: StudyCardDTO | null; done: boolean } | null> {
  const session = await getStudySession(userId, sessionId);
  if (!session) return null;
  if (session.desiredCount !== null && session.answeredCount >= session.desiredCount) return { session, card: null, done: true };
  const snapshot = await librarySnapshot(userId);
  const candidatesByKey = new Map<string, PhraseRow>();
  snapshot.phrases.filter((phrase) => session.collectionIds.includes(phrase.collection_id) && session.difficulties.includes(validatedDifficulty(phrase.difficulty))).forEach((phrase) => {
    if (!candidatesByKey.has(phrase.normalized_japanese)) candidatesByKey.set(phrase.normalized_japanese, phrase);
  });
  if (!candidatesByKey.size) return { session, card: null, done: true };
  const recentResult = await getD1().prepare(`SELECT canonical_key FROM phrase_attempts WHERE user_id = ? AND session_id = ? ORDER BY created_at DESC LIMIT 2`).bind(userId, sessionId).all<{ canonical_key: string }>();
  const recent = new Set(recentResult.results.map((item) => item.canonical_key));
  let available = [...candidatesByKey.values()].filter((item) => !recent.has(item.normalized_japanese));
  if (!available.length) available = [...candidatesByKey.values()];
  const now = Date.now();
  const weighted = available.map((phrase) => {
    const state = snapshot.states.get(phrase.normalized_japanese);
    return { phrase, weight: candidateWeight({ mastery: Number(state?.mastery_percent ?? 0), due: !state?.next_due_at || Date.parse(state.next_due_at) <= now }) };
  });
  const selected = chooseWeighted(weighted)?.phrase;
  if (!selected) return { session, card: null, done: true };
  const collectionName = snapshot.collections.find((item) => item.id === selected.collection_id)?.name ?? "Collection";
  return {
    session, done: false,
    card: { id: selected.id, collectionId: selected.collection_id, collectionName, english: selected.english, difficulty: validatedDifficulty(selected.difficulty), progress: { current: session.answeredCount + 1, desired: session.desiredCount } },
  };
}

const unclassified = (): ErrorClassification => ({ category: "unclassified", summary: "The exact difference is saved below.", suggestion: "Compare the highlighted characters and try the phrase again when it returns.", confidence: 0, status: "pending" });

export async function recordPhraseAttempt(userId: string, sessionId: string, input: { clientAttemptId: string; phraseId: string; answer: string; elapsedMs: number }) {
  const database = getD1();
  const existing = await database.prepare(`SELECT result_json FROM phrase_attempts WHERE user_id = ? AND client_attempt_id = ?`).bind(userId, input.clientAttemptId).first<{ result_json: string }>();
  if (existing) return { result: parse(existing.result_json, null as AttemptResultDTO | null), classificationInput: null as null | { attemptId: string; english: string; typed: string; expected: string; diff: ReturnType<typeof diffJapanese> } };
  const [session, phrase] = await Promise.all([getStudySession(userId, sessionId), getPhraseRow(userId, input.phraseId)]);
  if (!session || !phrase || !session.collectionIds.includes(phrase.collection_id) || !session.difficulties.includes(validatedDifficulty(phrase.difficulty))) return null;
  const answer = cleanText(input.answer, 500);
  if (!answer) throw new Error("Type a Japanese answer first.");
  const normalizedTyped = normalizeJapanese(answer); const normalizedExpected = phrase.normalized_japanese;
  const correct = Boolean(normalizedTyped) && normalizedTyped === normalizedExpected;
  const elapsedMs = Math.max(0, Math.min(3_600_000, Math.round(Number(input.elapsedMs) || 0)));
  const band = recallBand(elapsedMs); const diff = diffJapanese(answer, phrase.japanese); const fingerprint = correct ? "" : errorFingerprint(diff);
  const recent = await database.prepare(`SELECT is_correct FROM phrase_attempts WHERE user_id = ? AND canonical_key = ? ORDER BY created_at DESC LIMIT 4`).bind(userId, normalizedExpected).all<{ is_correct: number }>();
  const mastery = masteryFromAttempts([...recent.results].reverse().map((item) => Boolean(item.is_correct)).concat(correct));
  const state = await database.prepare(`SELECT correct_streak FROM phrase_states WHERE user_id = ? AND canonical_key = ?`).bind(userId, normalizedExpected).first<{ correct_streak: number }>();
  const streak = correct ? Number(state?.correct_streak ?? 0) + 1 : 0;
  const nowDate = new Date(); const now = nowDate.toISOString(); const due = correct ? new Date(nowDate.getTime() + scheduleMs(streak, band)).toISOString() : now;
  const attemptId = crypto.randomUUID(); const errorId = correct ? null : crypto.randomUUID();
  await database.batch([
    database.prepare(`INSERT INTO phrase_attempts (id, client_attempt_id, user_id, session_id, phrase_id, canonical_key, english_snapshot, expected_snapshot, response_text, normalized_response, is_correct, elapsed_ms, recall_band, result_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', ?)`).bind(
      attemptId, input.clientAttemptId, userId, sessionId, phrase.id, normalizedExpected, phrase.english, phrase.japanese, answer, normalizedTyped, correct ? 1 : 0, elapsedMs, band, now,
    ),
    database.prepare(`INSERT INTO phrase_states (user_id, canonical_key, mastery_percent, correct_streak, next_due_at, last_attempt_at, last_recall_band, attempt_count) VALUES (?, ?, ?, ?, ?, ?, ?, 1) ON CONFLICT(user_id, canonical_key) DO UPDATE SET mastery_percent = excluded.mastery_percent, correct_streak = excluded.correct_streak, next_due_at = excluded.next_due_at, last_attempt_at = excluded.last_attempt_at, last_recall_band = excluded.last_recall_band, attempt_count = phrase_states.attempt_count + 1`).bind(userId, normalizedExpected, mastery, streak, due, now, band),
    database.prepare(`UPDATE study_sessions SET answered_count = answered_count + 1, last_active_at = ?, status = CASE WHEN desired_count IS NOT NULL AND answered_count + 1 >= desired_count THEN 'complete' ELSE status END WHERE id = ? AND user_id = ?`).bind(now, sessionId, userId),
    ...(errorId ? [database.prepare(`INSERT INTO phrase_errors (id, attempt_id, user_id, phrase_id, canonical_key, fingerprint, diff_json, classification_json, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, '{}', 'pending', ?, ?)`).bind(errorId, attemptId, userId, phrase.id, normalizedExpected, fingerprint, JSON.stringify(diff), now, now)] : []),
  ]);
  const progress = await getProgress(userId);
  const collectionMastery = progress.collections.find((item) => item.id === phrase.collection_id)?.mastery ?? 0;
  const occurrence = correct ? 0 : Number((await database.prepare(`SELECT COUNT(*) AS count FROM phrase_errors WHERE user_id = ? AND canonical_key = ? AND fingerprint = ?`).bind(userId, normalizedExpected, fingerprint).first<{ count: number }>())?.count ?? 1);
  const result: AttemptResultDTO = {
    attemptId, correct, typed: answer, expected: phrase.japanese, normalizedTyped, normalizedExpected, diff, recallBand: band, elapsedMs,
    phraseMastery: mastery, collectionMastery, overallMastery: progress.overallMastery, errorOccurrence: occurrence, classification: correct ? null : unclassified(),
  };
  await database.prepare(`UPDATE phrase_attempts SET result_json = ? WHERE id = ? AND user_id = ?`).bind(JSON.stringify(result), attemptId, userId).run();
  return { result, classificationInput: correct ? null : { attemptId, english: phrase.english, typed: answer, expected: phrase.japanese, diff } };
}

export async function getPendingErrorForPhrase(userId: string, phraseId: string) {
  const phrase = await getPhraseRow(userId, phraseId);
  if (!phrase) return null;
  const row = await getD1().prepare(`SELECT e.attempt_id, e.diff_json, a.english_snapshot, a.response_text, a.expected_snapshot FROM phrase_errors e JOIN phrase_attempts a ON a.id = e.attempt_id WHERE e.user_id = ? AND e.canonical_key = ? AND e.status = 'pending' ORDER BY e.created_at DESC LIMIT 1`).bind(userId, phrase.normalized_japanese).first<Record<string, unknown>>();
  return row ? { attemptId: String(row.attempt_id), english: String(row.english_snapshot), typed: String(row.response_text), expected: String(row.expected_snapshot), diff: parse(String(row.diff_json), []) as ReturnType<typeof diffJapanese> } : null;
}

export async function completeErrorClassification(userId: string, attemptId: string, classification: ErrorClassification, metadata: { model: string; promptVersion: string; latencyMs: number }) {
  const database = getD1(); const now = new Date().toISOString();
  const attempt = await database.prepare(`SELECT result_json FROM phrase_attempts WHERE id = ? AND user_id = ?`).bind(attemptId, userId).first<{ result_json: string }>();
  if (!attempt) return null;
  const result = parse(attempt.result_json, null as AttemptResultDTO | null);
  if (!result) return null;
  const next = { ...result, classification };
  await database.batch([
    database.prepare(`UPDATE phrase_errors SET classification_json = ?, status = ?, model = ?, prompt_version = ?, latency_ms = ?, confidence = ?, updated_at = ? WHERE attempt_id = ? AND user_id = ?`).bind(JSON.stringify(classification), classification.status, metadata.model, metadata.promptVersion, metadata.latencyMs, classification.confidence, now, attemptId, userId),
    database.prepare(`UPDATE phrase_attempts SET result_json = ? WHERE id = ? AND user_id = ?`).bind(JSON.stringify(next), attemptId, userId),
  ]);
  return next;
}

export async function getPhraseDetails(userId: string, phraseId: string): Promise<PhraseDetailsDTO | null> {
  const phraseRow = await getPhraseRow(userId, phraseId);
  if (!phraseRow) return null;
  const phrase = await getPhrase(userId, phraseId);
  if (!phrase) return null;
  const database = getD1();
  const [attemptRows, errorRows] = await Promise.all([
    database.prepare(`SELECT id, response_text, expected_snapshot, is_correct, recall_band, elapsed_ms, created_at FROM phrase_attempts WHERE user_id = ? AND canonical_key = ? ORDER BY created_at DESC LIMIT 20`).bind(userId, phraseRow.normalized_japanese).all<Record<string, unknown>>(),
    database.prepare(`SELECT e.fingerprint, e.diff_json, e.classification_json, e.status, e.created_at, a.response_text, a.expected_snapshot FROM phrase_errors e JOIN phrase_attempts a ON a.id = e.attempt_id WHERE e.user_id = ? AND e.canonical_key = ? ORDER BY e.created_at DESC LIMIT 100`).bind(userId, phraseRow.normalized_japanese).all<Record<string, unknown>>(),
  ]);
  const grouped = new Map<string, { count: number; row: Record<string, unknown> }>();
  errorRows.results.forEach((row) => { const key = String(row.fingerprint); const existing = grouped.get(key); if (existing) existing.count += 1; else grouped.set(key, { count: 1, row }); });
  return {
    phrase,
    attempts: attemptRows.results.map((row) => ({ id: String(row.id), typed: String(row.response_text), expected: String(row.expected_snapshot), correct: Boolean(row.is_correct), recallBand: row.recall_band as RecallBand, elapsedMs: Number(row.elapsed_ms), createdAt: String(row.created_at) })),
    errors: [...grouped.entries()].map(([fingerprint, value]) => ({
      fingerprint, count: value.count, lastOccurredAt: String(value.row.created_at), typed: String(value.row.response_text), expected: String(value.row.expected_snapshot),
      diff: parse(String(value.row.diff_json), []), classification: value.row.status === "classified" ? parse(String(value.row.classification_json), unclassified()) : unclassified(),
    })),
  };
}

function contentHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) { hash ^= value.charCodeAt(index); hash = Math.imul(hash, 16777619); }
  return (hash >>> 0).toString(16);
}

export async function getHelperCache(userId: string, phraseId: string, kind: "phrase" | "grammar") {
  const phrase = await getPhraseRow(userId, phraseId);
  if (!phrase) return null;
  const hash = contentHash(`${phrase.english}\n${phrase.japanese}\n${phrase.romaji}`);
  const row = await getD1().prepare(`SELECT content_json FROM phrase_helpers WHERE user_id = ? AND canonical_key = ? AND content_hash = ? AND kind = ?`).bind(userId, phrase.normalized_japanese, hash, kind).first<{ content_json: string }>();
  return { phrase, hash, value: row ? parse(row.content_json, null as HelperDTO | null) : null };
}

export async function saveHelperCache(userId: string, phraseId: string, kind: "phrase" | "grammar", value: PhraseExplanationDTO | GrammarExplanationDTO, metadata: { model: string; promptVersion: string; latencyMs: number }) {
  const cached = await getHelperCache(userId, phraseId, kind);
  if (!cached) return null;
  const now = new Date().toISOString();
  await getD1().prepare(`INSERT INTO phrase_helpers (id, user_id, canonical_key, content_hash, kind, content_json, status, model, prompt_version, latency_ms, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, canonical_key, content_hash, kind) DO UPDATE SET content_json = excluded.content_json, status = excluded.status, model = excluded.model, prompt_version = excluded.prompt_version, latency_ms = excluded.latency_ms, updated_at = excluded.updated_at`).bind(
    crypto.randomUUID(), userId, cached.phrase.normalized_japanese, cached.hash, kind, JSON.stringify(value), value.status, metadata.model, metadata.promptVersion, metadata.latencyMs, now, now,
  ).run();
  return value;
}
