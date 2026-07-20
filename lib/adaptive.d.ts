export function clamp(value: number, min?: number, max?: number): number;
export function ewma(previous: number, current: number, alpha?: number): number;
export function scheduleDays(score: number, consecutiveStrong?: number): number;
export function scoreCandidate(candidate: {
  nextDueAt?: string | null;
  targetScore?: number;
  recallScore?: number;
  independenceScore?: number;
  attempts?: number;
  topicPreference?: number;
}, now?: number): number;
export function detectSubstantialRewrite(previous: string, current: string): boolean;
export function outcomeQuality(outcome: string): number;
