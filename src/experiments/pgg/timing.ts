import {
  forecastRounds,
  isPaired,
  studyWindows,
  type Protocol,
} from "./protocol";

export const maxStageSeconds = 3600;
// Before rooms saved the forecast duration explicitly, a missing value meant 15s.
export const legacyForecastSeconds = 15;
export const roundKeys = [
  "answerSeconds",
  "feedbackSeconds",
  "forecastSeconds",
  "noticeSeconds",
] as const;
export const timingKeys = [
  ...roundKeys,
  "countdownSeconds",
  "quizSeconds",
  "preSeconds",
] as const;
export type TimingKey = (typeof timingKeys)[number];
export type RoundKey = (typeof roundKeys)[number];
export type RoundTiming = Partial<Record<RoundKey, number>>;
export type Timing = Partial<Record<TimingKey, number>> & {
  overrides?: Record<number, RoundTiming>;
};

export const exchangeRounds = studyWindows.map((w) => w.exchange);
export function usesTiming(
  protocol: Protocol | undefined,
  key: TimingKey,
  round?: number,
) {
  if (key === "answerSeconds" || key === "feedbackSeconds") return true;
  if (key === "countdownSeconds") return round === undefined;
  if (!isPaired(protocol)) return false;
  if (round === undefined) return true;
  return (
    (key === "forecastSeconds" && forecastRounds.includes(round)) ||
    (key === "noticeSeconds" && exchangeRounds.some((n) => n === round))
  );
}

export function timingFor(
  protocol?: Protocol,
  timing?: Timing,
  round?: number,
): Record<TimingKey, number> {
  const { overrides, ...fields } = timing ?? {};
  return {
    answerSeconds: isPaired(protocol) ? 30 : 10,
    feedbackSeconds: 10,
    countdownSeconds: 10,
    forecastSeconds: 30,
    noticeSeconds: 5,
    quizSeconds: 360,
    preSeconds: isPaired(protocol) ? 300 : 240,
    ...fields,
    ...(round !== undefined && overrides?.[round]),
  };
}

export function isSeconds(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= maxStageSeconds
  );
}

export function validTiming(
  value: unknown,
  protocol?: Protocol,
  rounds = 24,
): value is Timing {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.entries(value).every(([key, entry]) => {
    if (key !== "overrides")
      return (
        timingKeys.some((k) => key === k && usesTiming(protocol, k)) &&
        isSeconds(entry)
      );
    if (!entry || typeof entry !== "object" || Array.isArray(entry))
      return false;
    return Object.entries(entry).every(([id, fields]) => {
      const round = Number(id);
      return (
        Number.isInteger(round) &&
        round >= 1 &&
        round <= rounds &&
        String(round) === id &&
        !!fields &&
        typeof fields === "object" &&
        !Array.isArray(fields) &&
        Object.keys(fields).length > 0 &&
        Object.entries(fields).every(
          ([name, n]) =>
            roundKeys.some(
              (k) => k === name && usesTiming(protocol, k, round),
            ) && isSeconds(n),
        )
      );
    });
  });
}

export function stageSeconds(phase: string, times: Record<TimingKey, number>) {
  switch (phase) {
    case "countdown":
      return times.countdownSeconds;
    case "open":
      return times.answerSeconds;
    case "feedback":
      return times.feedbackSeconds;
    case "forecast":
      return times.forecastSeconds;
    case "notice":
      return times.noticeSeconds;
    default:
      return 0;
  }
}

export function limitRounds(timing: Timing, count: number): Timing {
  const { overrides, ...rest } = timing;
  if (!overrides) return timing;
  const kept = Object.entries(overrides).filter(([id]) => Number(id) <= count);
  return kept.length ? { ...rest, overrides: Object.fromEntries(kept) } : rest;
}

export function scheduledSeconds(
  protocol: Protocol,
  rounds: number,
  timing: Timing,
) {
  let total = timingFor(protocol, timing).countdownSeconds;
  for (let round = 1; round <= rounds; round++) {
    const times = timingFor(protocol, timing, round);
    for (const key of roundKeys)
      if (usesTiming(protocol, key, round)) total += times[key];
  }
  return total;
}
