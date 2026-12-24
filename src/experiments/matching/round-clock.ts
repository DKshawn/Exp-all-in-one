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
  previousDeadline?: number | null;
  adjustments?: { round: number; action: ClockCommand["action"]; at: number }[];
};
export type ClockCommand = {
  action: "extend" | "advance" | "cancelClose";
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
    previousDeadline: undefined,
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
    (study.forced && command.action !== "cancelClose") ||
    expired(study, now)
  )
    return study;
  const adjustments = [
    ...(study.adjustments ?? []),
    { round: study.round, action: command.action, at: now },
  ];
  if (command.action === "cancelClose") {
    if (!study.forced || study.previousDeadline === undefined) return study;
    return {
      ...study,
      adjustments,
      forced: false,
      deadlineAt: study.previousDeadline ?? undefined,
      previousDeadline: undefined,
    };
  }
  if (command.action === "extend") {
    if (study.deadlineAt === undefined) return study;
    return {
      ...study,
      adjustments,
      deadlineAt: study.deadlineAt + EXTENSION_SECONDS * 1000,
    };
  }
  const deadlineAt = now + GRACE_SECONDS * 1000;
  if (study.deadlineAt !== undefined && study.deadlineAt <= deadlineAt)
    return study;
  return {
    ...study,
    adjustments,
    previousDeadline: study.deadlineAt ?? null,
    deadlineAt,
    forced: true,
  };
}
