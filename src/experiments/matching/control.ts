import type { RoundClock } from "./round-clock";
export type BreakTime = { from: number; to: number };
export type Controls = {
  revision: number;
  startsAt?: number;
  pausedAt?: number;
  pauses?: BreakTime[];
};
export type Guard = {
  expectedControl: number;
  joined: number;
  settingsRevision?: number;
};
export function pauseTime(from: number, pauses?: BreakTime[]) {
  return from
    ? (pauses?.reduce(
        (ms, p) => ms + Math.max(0, p.to - Math.max(from, p.from)),
        0,
      ) ?? 0)
    : 0;
}
export function resumeClock<T extends RoundClock>(study: T, ms: number): T {
  const shift = (v?: number) => (v === undefined ? undefined : v + ms);
  return {
    ...study,
    startedAt: shift(study.startedAt),
    deadlineAt: shift(study.deadlineAt),
    previousDeadline:
      study.previousDeadline === null ? null : shift(study.previousDeadline),
  };
}
export const launchMs = 5000;
