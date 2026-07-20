export type Difficulty = "N5" | "N4" | "N3" | "N2";
export type RecallBand = "Instant" | "Fluent" | "Comfortable" | "Hesitant" | "Learning";
export type DiffKind = "same" | "incorrect" | "correct";

export type DiffSegment = { kind: DiffKind; text: string };

export type LearnerSettings = {
  theme: "system" | "light" | "dark";
  textSize: "standard" | "large" | "extra-large";
  furigana: boolean;
  romaji: boolean;
  translations: boolean;
  reducedMotion: boolean;
  feedbackDetail: "brief" | "balanced" | "detailed";
};

export type CollectionSummaryDTO = {
  id: string;
  name: string;
  phraseCount: number;
  uniquePhraseCount: number;
  mastery: number;
  difficulties: Difficulty[];
};

export type PhraseDTO = {
  id: string;
  collectionId: string;
  english: string;
  japanese: string;
  romaji: string;
  difficulty: Difficulty;
  mastery: number;
  errorCount: number;
};

export type CollectionDetailDTO = CollectionSummaryDTO & { phrases: PhraseDTO[] };

export type WeakPhraseDTO = {
  id: string;
  collectionId: string;
  collectionName: string;
  english: string;
  japanese: string;
  difficulty: Difficulty;
  mastery: number;
  errorCount: number;
  recallBand: RecallBand | null;
};

export type ProgressDTO = {
  overallMastery: number;
  totalUniquePhrases: number;
  masteredPhrases: number;
  recentAttempts: number;
  totalAttempts: number;
  collections: CollectionSummaryDTO[];
  weakPhrases: WeakPhraseDTO[];
};

export type BootstrapDTO = {
  displayName: string;
  settings: LearnerSettings;
  collections: CollectionSummaryDTO[];
  progress: ProgressDTO;
  preferences: {
    collectionIds: string[];
    difficulties: Difficulty[];
    sessionSize: 0 | 5 | 10 | 20;
  };
};

export type StudySessionDTO = {
  id: string;
  desiredCount: number | null;
  answeredCount: number;
  collectionIds: string[];
  difficulties: Difficulty[];
};

export type StudyCardDTO = {
  id: string;
  collectionId: string;
  collectionName: string;
  english: string;
  difficulty: Difficulty;
  progress: { current: number; desired: number | null };
};

export type ErrorClassification = {
  category: "kana or kanji" | "particle" | "conjugation" | "vocabulary" | "word order" | "politeness" | "missing text" | "extra text" | "other" | "unclassified";
  summary: string;
  suggestion: string;
  confidence: number;
  status: "classified" | "pending";
};

export type AttemptResultDTO = {
  attemptId: string;
  correct: boolean;
  typed: string;
  expected: string;
  normalizedTyped: string;
  normalizedExpected: string;
  diff: DiffSegment[];
  recallBand: RecallBand;
  elapsedMs: number;
  phraseMastery: number;
  collectionMastery: number;
  overallMastery: number;
  errorOccurrence: number;
  classification: ErrorClassification | null;
};

export type PhraseAttemptHistoryDTO = {
  id: string;
  typed: string;
  expected: string;
  correct: boolean;
  recallBand: RecallBand;
  elapsedMs: number;
  createdAt: string;
};

export type PhraseErrorSummaryDTO = {
  fingerprint: string;
  count: number;
  lastOccurredAt: string;
  typed: string;
  expected: string;
  diff: DiffSegment[];
  classification: ErrorClassification;
};

export type PhraseDetailsDTO = {
  phrase: PhraseDTO;
  attempts: PhraseAttemptHistoryDTO[];
  errors: PhraseErrorSummaryDTO[];
};

export type PhraseExplanationDTO = {
  kind: "phrase";
  summary: string;
  tokens: Array<{ surface: string; reading: string | null; type: string; english: string }>;
  status: "ready" | "unavailable";
};

export type GrammarExplanationDTO = {
  kind: "grammar";
  summary: string;
  patterns: Array<{ form: string; role: string }>;
  notes: string[];
  status: "ready" | "unavailable";
};

export type HelperDTO = PhraseExplanationDTO | GrammarExplanationDTO;
