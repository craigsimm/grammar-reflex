const punctuationOrSpace = /[\p{White_Space}\p{Punctuation}]/gu;

export function normalizeJapanese(value) {
  return String(value ?? "").normalize("NFKC").replace(punctuationOrSpace, "");
}

export function graphemes(value) {
  if (typeof Intl !== "undefined" && Intl.Segmenter) {
    return [...new Intl.Segmenter("ja", { granularity: "grapheme" }).segment(value)].map((item) => item.segment);
  }
  return [...value];
}

export function diffJapanese(typed, expected) {
  const left = graphemes(normalizeJapanese(typed));
  const right = graphemes(normalizeJapanese(expected));
  const rows = Array.from({ length: left.length + 1 }, () => new Uint16Array(right.length + 1));
  for (let i = left.length - 1; i >= 0; i -= 1) {
    for (let j = right.length - 1; j >= 0; j -= 1) {
      rows[i][j] = left[i] === right[j] ? rows[i + 1][j + 1] + 1 : Math.max(rows[i + 1][j], rows[i][j + 1]);
    }
  }
  const raw = [];
  let i = 0;
  let j = 0;
  while (i < left.length || j < right.length) {
    if (i < left.length && j < right.length && left[i] === right[j]) {
      raw.push({ kind: "same", text: left[i] }); i += 1; j += 1;
    } else if (i < left.length && (j >= right.length || rows[i + 1][j] >= rows[i][j + 1])) {
      raw.push({ kind: "incorrect", text: left[i] }); i += 1;
    } else {
      raw.push({ kind: "correct", text: right[j] }); j += 1;
    }
  }
  return raw.reduce((segments, item) => {
    const previous = segments[segments.length - 1];
    if (previous?.kind === item.kind) previous.text += item.text;
    else segments.push({ ...item });
    return segments;
  }, []);
}

export function errorFingerprint(diff) {
  return JSON.stringify(diff.filter((item) => item.kind !== "same").map((item) => [item.kind, item.text]));
}

export function masteryFromAttempts(correctValues) {
  return Math.min(100, correctValues.slice(-5).filter(Boolean).length * 20);
}

export function recallBand(elapsedMs) {
  if (elapsedMs <= 8_000) return "Instant";
  if (elapsedMs <= 15_000) return "Fluent";
  if (elapsedMs <= 25_000) return "Comfortable";
  if (elapsedMs <= 40_000) return "Hesitant";
  return "Learning";
}

const speedMultiplier = { Instant: 1.25, Fluent: 1, Comfortable: 0.75, Hesitant: 0.4, Learning: 0.2 };
export function scheduleMs(correctStreak, band) {
  const days = [1, 3, 7, 14, 30][Math.min(4, Math.max(0, correctStreak - 1))];
  return days * speedMultiplier[band] * 86_400_000;
}

export function candidateWeight({ mastery = 0, due = true }) {
  const base = 1 + (100 - mastery) / 20;
  return base * (due ? 4 : 0.25);
}

export function chooseWeighted(items, random = Math.random) {
  if (!items.length) return null;
  const total = items.reduce((sum, item) => sum + Math.max(0, item.weight), 0);
  if (total <= 0) return items[0];
  let cursor = random() * total;
  for (const item of items) {
    cursor -= Math.max(0, item.weight);
    if (cursor <= 0) return item;
  }
  return items[items.length - 1];
}
