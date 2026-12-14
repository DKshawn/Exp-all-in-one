export const DEFAULT_ROUND_SECONDS = 120;
export const WARNING_SECONDS = 30;
export const EXTENSION_SECONDS = 30;
export const GRACE_SECONDS = 10;
export const MAX_ROUND_SECONDS = 86400;

export type RoundClock = {
  // Older rooms have no clock. Zero explicitly selects unlimited time.
  roundSeconds?: number;
  startedAt?: number;
  deadlineAt?: number;
  forced?: boolean;
};
export type ClockCommand = {
  action: "extend" | "advance";
  round: number;
  deadlineAt: number | null;
};
export type AutoFill = "timeout" | "teacher_forced";

export function openRound<T extends RoundClock>(study: T, now: number): T {
  return {
    ...study,
    startedAt: now,
    deadlineAt: study.roundSeconds
      ? now + study.roundSeconds * 1000
      : undefined,
    forced: false,
  };
}

export function expired(clock: RoundClock, now: number) {
  return clock.deadlineAt !== undefined && now >= clock.deadlineAt;
}

// A retry, a stale confirmation or a second teacher tab cannot change a
// different deadline. A forced close can only shorten an existing timer.
export function changeClock<T extends RoundClock & { round: number }>(
  study: T,
  command: ClockCommand,
  now: number,
): T {
  if (
    study.round !== command.round ||
    (study.deadlineAt ?? null) !== command.deadlineAt ||
    study.forced ||
    expired(study, now)
  )
    return study;
  if (command.action === "extend") {
    if (study.deadlineAt === undefined) return study;
    return {
      ...study,
      deadlineAt: study.deadlineAt + EXTENSION_SECONDS * 1000,
    };
  }
  const deadlineAt = now + GRACE_SECONDS * 1000;
  if (study.deadlineAt !== undefined && study.deadlineAt <= deadlineAt)
    return study;
  return { ...study, deadlineAt, forced: true };
}
