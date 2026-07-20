export const clamp = (value, min = 0, max = 4) => Math.min(max, Math.max(min, value));

export function ewma(previous, current, alpha = 0.3) {
  if (!Number.isFinite(previous) || previous < 0) return clamp(current);
  return clamp(previous * (1 - alpha) + current * alpha);
}

export function scheduleDays(score, consecutiveStrong = 0) {
  if (score < 1.5) return 0;
  if (score < 2.5) return 1;
  if (score < 3.25) return 3;
  if (consecutiveStrong >= 2) return 30;
  if (consecutiveStrong >= 1) return 14;
  return 7;
}

export function scoreCandidate(candidate, now = Date.now()) {
  const due = !candidate.nextDueAt || Date.parse(candidate.nextDueAt) <= now ? 1 : 0.2;
  const target = Number.isFinite(candidate.targetScore) ? candidate.targetScore : 2;
  const recall = Number.isFinite(candidate.recallScore) ? candidate.recallScore : 2;
  const independence = Number.isFinite(candidate.independenceScore) ? candidate.independenceScore : 2;
  const attempts = Number.isFinite(candidate.attempts) ? candidate.attempts : 0;
  const topic = Number.isFinite(candidate.topicPreference) ? candidate.topicPreference : 0.5;
  return (
    due * 0.35 +
    (1 - target / 4) * 0.25 +
    (1 - recall / 4) * 0.15 +
    (1 - independence / 4) * 0.10 +
    (1 - Math.min(attempts, 10) / 10) * 0.10 +
    topic * 0.05
  );
}

export function detectSubstantialRewrite(previous, current) {
  if (previous.length < 5) return false;
  return current.length <= previous.length * 0.65;
}

export function outcomeQuality(outcome) {
  return {
    correct: 4,
    small_error: 3,
    valid_different: 3,
    unnatural: 2,
    meaning_failed: 0,
  }[outcome] ?? 0;
}
