export type PracticeMode = "quick" | "short" | "mistakes" | "target" | "continue";

export type OutcomeCategory =
  | "correct"
  | "small_error"
  | "valid_different"
  | "unnatural"
  | "meaning_failed";

export type DimensionName =
  | "meaning"
  | "targetGrammar"
  | "conjugation"
  | "particles"
  | "naturalness"
  | "vocabulary"
  | "recall"
  | "independence"
  | "confidence";

export type DimensionScores = Record<DimensionName, number>;

export type RubySegment = { surface: string; reading: string | null };

export type GrammarPoint = {
  id: string;
  level: "N5" | "N4";
  title: string;
  structure: string;
  intention: string;
  construction: string;
  constraints: string[];
  examples: Array<{ japanese: string; english: string }>;
  searchTerms: string[];
  studied?: boolean;
};

export type ScenarioDTO = {
  id: string;
  runId: string;
  mode: PracticeMode;
  situation: string;
  goal: string;
  level: "N5" | "N4";
  targetLabel?: string;
  progress?: { current: number; desired: number };
};

export type HintDTO = {
  scenarioId: string;
  level: number;
  text: string;
  isFinal: boolean;
};

export type AssessmentDTO = {
  attemptId: string;
  outcome: OutcomeCategory;
  headline: string;
  strengths: string[];
  primaryCorrection: string;
  correctedAnswer: string;
  correctedSegments: RubySegment[];
  translation: string;
  details: string;
  errorTags: string[];
  targetSuccess: boolean;
  dimensions: DimensionScores;
  confidence: number;
  pending: boolean;
};

export type LearnerProfile = {
  preferredName: string;
  level: "N5" | "N4";
  goals: string[];
  interests: string[];
  politeness: "polite" | "casual" | "mixed";
  onboardingStep: number;
  onboardingComplete: boolean;
};

export type ProfileFact = {
  id: string;
  kind: string;
  value: string;
  enabled: boolean;
};

export type TopicPreference = {
  topic: string;
  weight: number;
  excluded: boolean;
};

export type LearnerSettings = {
  theme: "system" | "light" | "dark";
  textSize: "standard" | "large" | "extra-large";
  furigana: boolean;
  romaji: boolean;
  translations: boolean;
  reducedMotion: boolean;
  feedbackDetail: "brief" | "balanced" | "detailed";
};

export type ProgressInsight = {
  id: string;
  tone: "improving" | "attention" | "steady";
  label: string;
  value: string;
  detail: string;
  grammarId?: string;
};

export type ProgressDTO = {
  recentCount: number;
  monthCount: number;
  insights: ProgressInsight[];
  grammar: Array<{
    id: string;
    title: string;
    structure: string;
    attempts: number;
    mastery: number;
    recall: number;
    hints: number;
  }>;
  errorPatterns: Array<{ label: string; count: number }>;
};

export type BootstrapDTO = {
  profile: LearnerProfile;
  facts: ProfileFact[];
  topics: TopicPreference[];
  settings: LearnerSettings;
  grammar: GrammarPoint[];
  progress: ProgressDTO;
};

export type AttemptTelemetry = {
  startedAt: number;
  firstInputAt: number | null;
  submittedAt: number;
  pauseCount: number;
  editCount: number;
  largeRewriteCount: number;
  hintLevel: number;
};
