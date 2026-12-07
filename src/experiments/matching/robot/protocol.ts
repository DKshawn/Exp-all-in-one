import { seededRandom } from "@/lib/seeded-random";
import {
  candidateCount,
  DEFAULT_MARKET_PARAMETERS,
  evaluateRound,
  evaluateCompanies,
  KEEPS,
  STRUCTURES,
  type Keep,
  type MarketParameters,
  type Size,
  type Structure,
} from "./market";

export const DEFAULT_ROUNDS_PER_STRUCTURE = 1;
export const DEFAULT_ROBOT_ROUNDS =
  DEFAULT_ROUNDS_PER_STRUCTURE * STRUCTURES.length;
export const MAX_ROBOT_ROUNDS = 10_000;
export type RobotConfig = {
  humanGroupSize?: number;
  marketParameters: MarketParameters;
  size: Size | "balanced";
  feedback: boolean;
  rounds: number;
};
export type RobotSetup = Omit<RobotConfig, "rounds"> & {
  roundsPerStructure: number;
};

export function robotRunConfig({
  roundsPerStructure,
  ...config
}: RobotSetup): RobotConfig {
  return { ...config, rounds: STRUCTURES.length * roundsPerStructure };
}
export type Stage =
  | "rules"
  | "quiz"
  | "practice"
  | "decision"
  | "submitted"
  | "result"
  | "risk"
  | "done";
export type RobotEvent =
  | { type: "read" }
  | { type: "quiz"; answer: 0 | 1 | 2 }
  | { type: "practice"; keep: Keep }
  | { type: "choose"; keep: Keep | null }
  | { type: "advance" }
  | { type: "risk"; choice: "certain" | "lottery" };
export type RoundRecord = ReturnType<typeof evaluateRound> & {
  round: number;
  seed: number;
  structure: Structure;
  keep: Keep | null;
  openedAt: number;
  submittedAt: number;
};
export type Run = {
  marketParameters?: MarketParameters;
  n: number;
  company?: { group: number; firm: number; target: number };
  pending?: { keep: Keep | null; submittedAt: number };
  feedback: boolean;
  order: Structure[];
  seeds: number[];
  stage: Stage;
  version: number;
  lastEvent: RobotEvent | null;
  attempts: number;
  practice: Keep | null;
  risk: "certain" | "lottery" | null;
  round: number;
  L: number;
  openedAt: number;
  records: RoundRecord[];
};
export function newRun(
  n: number,
  rounds: number,
  feedback: boolean,
  seed: number,
  marketParameters = DEFAULT_MARKET_PARAMETERS,
): Run {
  const random = seededRandom(seed),
    order = [...STRUCTURES];
  for (let i = 0; i < order.length - 1; i++) {
    const j = i + Math.floor(random() * (order.length - i));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return {
    n,
    marketParameters,
    feedback,
    order,
    seeds: Array.from({ length: rounds }, () => Math.floor(random() * 2 ** 32)),
    stage: "rules",
    version: 0,
    lastEvent: null,
    attempts: 0,
    practice: null,
    risk: null,
    round: 0,
    L: 0,
    openedAt: 0,
    records: [],
  };
}
// Split the total evenly across the shuffled blocks, giving earlier blocks
// the spare rounds. Existing 60-round runs keep their original boundaries.
export const structureAt = (r: Run, round: number) =>
  r.order[Math.floor(((round - 1) * r.order.length) / r.seeds.length)];
function openRound(r: Run, now: number): Run {
  const round = r.round + 1;
  return {
    ...r,
    stage: "decision",
    round,
    openedAt: now,
    L: candidateCount(
      r.n,
      structureAt(r, round),
      r.seeds[round - 1],
      r.marketParameters,
      (r.company?.firm ?? 1) - 1,
    ),
  };
}
// JSONB may reorder object keys. Compare the typed choice, not its serialized text.
function sameEvent(a: RobotEvent, b: RobotEvent) {
  if (a.type !== b.type) return false;
  if (a.type === "quiz" && b.type === "quiz") return a.answer === b.answer;
  if (a.type === "risk" && b.type === "risk") return a.choice === b.choice;
  if ("keep" in a && "keep" in b) return a.keep === b.keep;
  return true;
}
export class ProtocolError extends Error {}
export function transition(
  run: Run,
  version: number,
  event: RobotEvent,
  now: number,
): Run {
  if (
    version === run.version - 1 &&
    run.lastEvent &&
    sameEvent(event, run.lastEvent)
  )
    return run;
  if (version !== run.version) throw new ProtocolError("Stale decision");
  const r = { ...run, version: version + 1, lastEvent: event };
  switch (event.type) {
    case "read":
      if (run.stage === "rules") return { ...r, stage: "quiz" };
      break;
    case "quiz":
      if (run.stage === "quiz")
        return {
          ...r,
          attempts: r.attempts + 1,
          stage: event.answer === 1 ? "practice" : "quiz",
        };
      break;
    case "practice":
      if (run.stage === "practice" && KEEPS.includes(event.keep))
        return openRound({ ...r, practice: event.keep }, now);
      break;
    case "choose": {
      if (
        run.stage !== "decision" ||
        (run.L === 0
          ? event.keep !== null
          : event.keep === null || !KEEPS.includes(event.keep))
      )
        break;
      const seed = r.seeds[r.round - 1],
        structure = structureAt(r, r.round);
      if (r.company)
        return {
          ...r,
          stage: "submitted",
          pending: { keep: event.keep, submittedAt: now },
        };
      const record = {
        ...evaluateRound(r.n, structure, seed, event.keep, r.marketParameters),
        round: r.round,
        seed,
        structure,
        keep: event.keep,
        openedAt: r.openedAt,
        submittedAt: now,
      };
      return { ...r, stage: "result", records: [...r.records, record] };
    }
    case "advance":
      if (run.stage === "result")
        return r.round === r.seeds.length
          ? { ...r, stage: "risk" }
          : openRound(r, now);
      break;
    case "risk":
      if (run.stage === "risk")
        return { ...r, stage: "done", risk: event.choice };
      break;
  }
  throw new ProtocolError("Invalid stage or choice");
}

export type CompanyDecision = {
  keep: Keep | null;
  submittedAt: number;
  openedAt: number;
};

// Decisions are ordered by firm ID in both the database and the local demo.
export function companyRoundRecords(
  market: Run,
  decisions: CompanyDecision[],
): RoundRecord[] {
  if (decisions.length !== market.n)
    throw new ProtocolError("Incomplete market");
  const { n, round, marketParameters } = market;
  const seed = market.seeds[round - 1],
    structure = structureAt(market, round);
  const outcomes = evaluateCompanies(
    n,
    structure,
    seed,
    decisions.map((d) => d.keep),
    marketParameters,
  );
  return outcomes.map((outcome, i) => ({
    ...outcome,
    round,
    seed,
    structure,
    ...decisions[i],
  }));
}
export function settleCompanies(runs: Run[]): Run[] {
  const records = companyRoundRecords(
    runs[0],
    runs.map((run) => {
      if (
        !run.pending ||
        run.stage !== "submitted" ||
        run.round !== runs[0].round
      )
        throw new ProtocolError("Companies are not ready");
      return { ...run.pending, openedAt: run.openedAt };
    }),
  );
  return runs.map((run, i) => ({
    ...run,
    pending: undefined,
    stage: "result",
    records: [...run.records, records[i]],
  }));
}
export function participantOutcome(rec: RoundRecord, feedback: boolean) {
  return {
    rank: rec.rank,
    points: rec.points,
    keep: rec.keep,
    cutoff: rec.cutoff,
    ...(feedback ? { truthRank: rec.truthRank } : {}),
  };
}
// Keep seeds, unseen blocks, other firms' preferences and off-treatment
// counterfactuals out of the participant response.
export function participantState(r: Run) {
  const rec = r.records.at(-1);
  const structure = r.round ? structureAt(r, r.round) : null;
  const parameters = r.marketParameters ?? DEFAULT_MARKET_PARAMETERS;
  return {
    n: r.n,
    ...(r.company && { company: r.company }),
    stage: r.stage,
    version: r.version,
    round: r.round,
    rounds: r.seeds.length,
    L: r.L,
    structure,
    ...(structure === "surplus" && {
      surplusPercent: parameters.surplusPercent,
    }),
    ...(structure === "short" && { listLength: parameters.listLength }),
    attempts: r.attempts,
    completed: r.records.length,
    total: r.records.reduce((sum, row) => sum + row.points, 0),
    result:
      r.stage === "result" && rec ? participantOutcome(rec, r.feedback) : null,
  };
}
export type ParticipantState = ReturnType<typeof participantState>;
export type Progress = {
  nickname: string;
  n: number;
  group?: number;
  firm?: number;
  stage: Stage;
  round: number;
  completed: number;
};
export type RobotBase = {
  variant: "robot";
  code: string;
  title: string;
  phase: "waiting" | "running" | "finished";
  joined: number;
  capacity: number;
  config: Omit<RobotConfig, "marketParameters">;
};
export type RobotView = RobotBase &
  (
    | { role: "student"; participant: ParticipantState }
    | {
        role: "teacher";
        config: RobotConfig;
        studyLabel: string;
        progress: Progress[];
        finished: number;
      }
  );
