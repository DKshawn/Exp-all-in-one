import { seededRandom } from "@/lib/seeded-random";
import {
  candidateCount,
  DEFAULT_MARKET_PARAMETERS,
  evaluateCompanies,
  evaluateCompaniesLive,
  evaluateRound,
  KEEPS,
  score,
  STRUCTURES,
  type Keep,
  type MarketParameters,
  type Size,
  type Structure,
} from "./market";
import {
  DEFAULT_RISK_CONFIG,
  evaluateRiskChoice,
  LEGACY_RISK_CONFIG,
  quizQuestionSpecs,
  type RiskChoice,
  type RiskConfig,
  type RiskOutcome,
} from "./tasks";

export const DEFAULT_ROUNDS_PER_STRUCTURE = 1;
export const DEFAULT_ROBOT_ROUNDS =
  DEFAULT_ROUNDS_PER_STRUCTURE * STRUCTURES.length;
export const MAX_ROBOT_ROUNDS = 10_000;
export const HUMAN_RESULT_REVIEW_MS = 10_000;
export const HUMAN_BLOCK_SWITCH_REVIEW_MS = 12_000;
export const MIN_ROUND_TIME_LIMIT_SEC = 5;
export const MAX_ROUND_TIME_LIMIT_SEC = 600;
export const DEFAULT_HUMAN_TIME_LIMIT_SEC = 20;

export type FeedbackMode = "actual" | "both" | "balanced";
export type ScoringConfig =
  { mode: "all" } | { mode: "sample"; perStructure: number };

export const DEFAULT_SCORING_CONFIG: ScoringConfig = { mode: "all" };

export type RobotConfig = {
  humanGroupSize?: number;
  marketParameters: MarketParameters;
  size: Size | "balanced";
  structures?: Structure[];
  feedback: boolean;
  feedbackMode?: FeedbackMode;
  scoring?: ScoringConfig;
  riskTask?: RiskConfig;
  roundTimeLimitSec?: number | null;
  practiceEnabled?: boolean;
  rounds: number;
};

export type RobotSetup = Omit<RobotConfig, "rounds"> & {
  roundsPerStructure: number;
};

export function resolveStructures(
  structures?: readonly Structure[],
): Structure[] {
  if (!structures?.length) return [...STRUCTURES];
  const set = new Set(structures);
  const valid = STRUCTURES.filter((s) => set.has(s));
  return valid.length ? valid : [...STRUCTURES];
}

export function resolveFeedbackMode(config: {
  feedback: boolean;
  feedbackMode?: FeedbackMode;
}): FeedbackMode {
  return config.feedbackMode ?? (config.feedback ? "both" : "actual");
}

export function resolveScoring(scoring?: ScoringConfig): ScoringConfig {
  if (!scoring || scoring.mode === "all") return DEFAULT_SCORING_CONFIG;
  return {
    mode: "sample",
    perStructure: Math.max(1, Math.floor(scoring.perStructure || 1)),
  };
}

export function resolveRiskTask(
  riskTask: RiskConfig | undefined,
  legacyDefault = false,
): RiskConfig {
  if (!riskTask)
    return legacyDefault ? LEGACY_RISK_CONFIG : DEFAULT_RISK_CONFIG;
  return {
    mode: riskTask.mode,
    scored: riskTask.mode === "off" ? false : Boolean(riskTask.scored),
  };
}

export function resolveTimeLimit(seconds?: number | null): number | null {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return null;
  return Math.round(seconds);
}

export function robotRunConfig({
  roundsPerStructure,
  ...config
}: RobotSetup): RobotConfig {
  const structures = resolveStructures(config.structures);
  const feedbackMode = resolveFeedbackMode(config);
  const scoring = resolveScoring(config.scoring);
  const riskTask = resolveRiskTask(config.riskTask);
  const roundTimeLimitSec = resolveTimeLimit(config.roundTimeLimitSec);
  return {
    ...config,
    structures,
    feedback: feedbackMode === "both",
    feedbackMode,
    scoring:
      scoring.mode === "sample"
        ? {
            mode: "sample",
            perStructure: Math.min(scoring.perStructure, roundsPerStructure),
          }
        : scoring,
    riskTask,
    roundTimeLimitSec,
    practiceEnabled: config.practiceEnabled ?? true,
    rounds: structures.length * roundsPerStructure,
  };
}

export type Stage =
  | "rules"
  | "quiz"
  | "practice"
  | "practice_result"
  | "ready"
  | "block_intro"
  | "decision"
  | "submitted"
  | "result"
  | "risk"
  | "done";

export type RobotEvent =
  | { type: "read" }
  | { type: "quiz"; answer: 0 | 1 | 2 }
  | { type: "practice"; keep: Keep | null }
  | { type: "practice_advance" }
  | { type: "start_block" }
  | { type: "choose"; keep: Keep | null; timedOut?: boolean }
  | { type: "advance" }
  | { type: "risk"; choice: RiskChoice };

export type PracticeRecord = {
  index: number;
  structure: Structure;
  n: number;
  seed: number;
  L: number;
  keep: Keep | null;
  cutoff: number;
  rank: number | null;
  points: number;
  truthRank: number | null;
};

export type RoundRecord = {
  round: number;
  seed: number;
  structure: Structure;
  keep: Keep | null;
  L: number;
  cutoff: number;
  rank: number | null;
  applicantId?: number | null;
  points: number;
  truthRank?: number | null;
  cutoffBinding?: boolean;
  alternatives?: (number | null)[];
  truthVacancies?: number;
  vacancies: number;
  proposerDistance?: number;
  receiverDistance?: number;
  coreDiffFirms?: number;
  openedAt: number;
  submittedAt: number;
  settledAt?: number;
  resultViewedMs?: number;
  timedOut?: boolean;
};

export type Run = {
  protocolVersion?: 1 | 2;
  marketParameters?: MarketParameters;
  n: number;
  company?: { group: number; firm: number; target: number };
  pending?: { keep: Keep | null; submittedAt: number; timedOut?: boolean };
  feedback: boolean;
  scoring?: ScoringConfig;
  paidRounds?: number[];
  riskTask?: RiskConfig;
  riskSeed?: number;
  riskOutcome?: RiskOutcome | null;
  riskRealized?: number | null;
  riskPoints?: number;
  roundTimeLimitSec?: number | null;
  stageDeadline?: number | null;
  practiceEnabled?: boolean;
  order: Structure[];
  seeds: number[];
  stage: Stage;
  version: number;
  lastEvent: RobotEvent | null;
  attempts: number;
  quizIndex?: number;
  quizErrors?: number[];
  quizWrong?: boolean;
  practice: Keep | null;
  practiceIndex?: number;
  practiceN?: number;
  practiceOrder?: Structure[];
  practiceSeeds?: number[];
  practiceL?: number;
  practiceRecords?: PracticeRecord[];
  risk: RiskChoice | null;
  round: number;
  L: number;
  openedAt: number;
  records: RoundRecord[];
};

export type NewRunOptions = {
  structures?: readonly Structure[];
  scoring?: ScoringConfig;
  riskTask?: RiskConfig;
  roundTimeLimitSec?: number | null;
  practiceEnabled?: boolean;
  company?: { group: number; firm: number; target: number };
  protocolVersion?: 1 | 2;
};

function drawSampleRounds(
  order: Structure[],
  totalRounds: number,
  perStructure: number,
  random: () => number,
): number[] {
  const byBlock = Array.from({ length: order.length }, () => [] as number[]);
  for (let round = 1; round <= totalRounds; round++) {
    const block = Math.floor(((round - 1) * order.length) / totalRounds);
    byBlock[block].push(round);
  }
  const chosen: number[] = [];
  for (const rounds of byBlock) {
    const copy = rounds.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    chosen.push(...copy.slice(0, Math.min(perStructure, copy.length)));
  }
  return chosen.sort((a, b) => a - b);
}

export function newRun(
  n: number,
  rounds: number,
  feedback: boolean,
  seed: number,
  marketParameters = DEFAULT_MARKET_PARAMETERS,
  options: NewRunOptions = {},
): Run {
  const random = seededRandom(seed);
  const structures = resolveStructures(options.structures);
  const order = [...structures];
  for (let i = 0; i < order.length - 1; i++) {
    const j = i + Math.floor(random() * (order.length - i));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const seeds = Array.from({ length: rounds }, () =>
    Math.floor(random() * 2 ** 32),
  );
  const scoring = resolveScoring(options.scoring);
  const riskTask = resolveRiskTask(options.riskTask);
  const practiceEnabled = options.practiceEnabled ?? true;
  const practiceOrder = [...structures];
  const practiceN = Math.max(10, marketParameters.listLength);
  const practiceSeeds = practiceOrder.map(() => Math.floor(random() * 2 ** 32));
  const riskSeed = Math.floor(random() * 2 ** 32);
  const paidRounds =
    scoring.mode === "sample"
      ? drawSampleRounds(order, rounds, scoring.perStructure, random)
      : undefined;
  const protocolVersion = options.protocolVersion ?? 2;
  return {
    protocolVersion,
    n,
    marketParameters,
    ...(options.company ? { company: options.company } : {}),
    feedback,
    scoring,
    ...(paidRounds ? { paidRounds } : {}),
    riskTask,
    riskSeed,
    riskOutcome: null,
    riskRealized: null,
    riskPoints: 0,
    roundTimeLimitSec: resolveTimeLimit(options.roundTimeLimitSec),
    stageDeadline: null,
    practiceEnabled,
    order,
    seeds,
    stage: "rules",
    version: 0,
    lastEvent: null,
    attempts: 0,
    quizIndex: 0,
    quizErrors: [0, 0, 0, 0, 0],
    quizWrong: false,
    practice: null,
    practiceIndex: 0,
    practiceN,
    practiceOrder,
    practiceSeeds,
    practiceL: 0,
    practiceRecords: [],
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

export function blockInfoAt(r: Run, round: number) {
  const total = r.seeds.length;
  const blocks = r.order.length;
  const blockIndex = Math.floor(((round - 1) * blocks) / total);
  let start = 1;
  while (
    start <= total &&
    Math.floor(((start - 1) * blocks) / total) < blockIndex
  )
    start++;
  let end = start;
  while (end < total && Math.floor((end * blocks) / total) === blockIndex)
    end++;
  return {
    blockIndex,
    blockCount: blocks,
    blockRound: round - start + 1,
    blockLength: end - start + 1,
    structure: r.order[blockIndex],
  };
}

function practiceParameters(r: Run): MarketParameters {
  const p = r.marketParameters ?? DEFAULT_MARKET_PARAMETERS;
  const pN = r.practiceN ?? Math.max(10, p.listLength);
  return {
    surplusPercent: p.surplusPercent,
    listLength: Math.min(p.listLength, pN),
  };
}

function openPracticeRound(r: Run, index: number): Run {
  const practiceOrder = r.practiceOrder ?? resolveStructures(r.order);
  const practiceSeeds = r.practiceSeeds ?? [r.seeds[0] ?? 1];
  const practiceN =
    r.practiceN ??
    Math.max(10, (r.marketParameters ?? DEFAULT_MARKET_PARAMETERS).listLength);
  const structure = practiceOrder[index];
  const seed = practiceSeeds[index];
  const L = candidateCount(
    practiceN,
    structure,
    seed,
    practiceParameters(r),
    0,
  );
  return {
    ...r,
    stage: "practice",
    practiceIndex: index,
    practiceN,
    practiceL: L,
    stageDeadline: null,
  };
}

export function openRound(
  r: Run,
  now: number,
  sharedDeadline?: number | null,
): Run {
  const round = r.round + 1;
  const limit = resolveTimeLimit(r.roundTimeLimitSec);
  const deadline =
    sharedDeadline !== undefined
      ? sharedDeadline
      : limit
        ? now + limit * 1000
        : null;
  return {
    ...r,
    stage: "decision",
    round,
    openedAt: now,
    stageDeadline: deadline,
    L: candidateCount(
      r.n,
      structureAt(r, round),
      r.seeds[round - 1],
      r.marketParameters,
      (r.company?.firm ?? 1) - 1,
    ),
  };
}

function enterFirstPlayStage(r: Run): Run {
  if (r.company) {
    return { ...r, stage: "ready", stageDeadline: null };
  }
  return { ...r, stage: "block_intro", stageDeadline: null };
}

function quizContextFor(r: Run) {
  return {
    hasShort: r.order.includes("short"),
    listLength: (r.marketParameters ?? DEFAULT_MARKET_PARAMETERS).listLength,
    opponents: r.company ? ("students" as const) : ("robots" as const),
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

function transitionLegacyV1(
  run: Run,
  r: Run,
  event: RobotEvent,
  now: number,
): Run {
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
      if (
        run.stage === "practice" &&
        event.keep !== null &&
        KEEPS.includes(event.keep)
      )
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
          pending: {
            keep: event.keep,
            submittedAt: now,
            timedOut: Boolean(event.timedOut),
          },
        };
      const record: RoundRecord = {
        ...evaluateRound(r.n, structure, seed, event.keep, r.marketParameters),
        round: r.round,
        seed,
        structure,
        keep: event.keep,
        openedAt: r.openedAt,
        submittedAt: now,
        settledAt: now,
        timedOut: Boolean(event.timedOut),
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
      if (
        run.stage === "risk" &&
        (event.choice === "certain" || event.choice === "lottery")
      )
        return { ...r, stage: "done", risk: event.choice };
      break;
  }
  throw new ProtocolError("Invalid stage or choice");
}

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
  const r: Run = { ...run, version: version + 1, lastEvent: event };
  if ((run.protocolVersion ?? 1) === 1) {
    return transitionLegacyV1(run, r, event, now);
  }

  switch (event.type) {
    case "read":
      if (run.stage === "rules") {
        return {
          ...r,
          stage: "quiz",
          quizIndex: 0,
          quizErrors: [0, 0, 0, 0, 0],
          quizWrong: false,
        };
      }
      break;
    case "quiz":
      if (run.stage === "quiz") {
        const specs = quizQuestionSpecs(quizContextFor(run));
        const idx = run.quizIndex ?? 0;
        const spec = specs[idx];
        if (!spec) break;
        const errors = [...(run.quizErrors ?? specs.map(() => 0))];
        const attempts = r.attempts + 1;
        if (event.answer !== spec.correct) {
          errors[idx] = (errors[idx] ?? 0) + 1;
          return {
            ...r,
            attempts,
            quizErrors: errors,
            quizWrong: true,
            stage: "quiz",
          };
        }
        if (idx + 1 < specs.length) {
          return {
            ...r,
            attempts,
            quizIndex: idx + 1,
            quizErrors: errors,
            quizWrong: false,
            stage: "quiz",
          };
        }
        const passed: Run = {
          ...r,
          attempts,
          quizIndex: specs.length,
          quizErrors: errors,
          quizWrong: false,
        };
        return passed.practiceEnabled === false
          ? enterFirstPlayStage(passed)
          : openPracticeRound(passed, 0);
      }
      break;
    case "practice": {
      if (run.stage !== "practice") break;
      const pL = run.practiceL ?? 0;
      if (
        pL === 0
          ? event.keep !== null
          : event.keep === null || !KEEPS.includes(event.keep)
      )
        break;
      const idx = run.practiceIndex ?? 0;
      const practiceOrder = run.practiceOrder ?? resolveStructures(run.order);
      const practiceSeeds = run.practiceSeeds ?? [run.seeds[0] ?? 1];
      const practiceN = run.practiceN ?? 10;
      const structure = practiceOrder[idx];
      const seed = practiceSeeds[idx];
      const outcome = evaluateRound(
        practiceN,
        structure,
        seed,
        event.keep,
        practiceParameters(run),
      );
      const rec: PracticeRecord = {
        index: idx,
        structure,
        n: practiceN,
        seed,
        L: outcome.L,
        keep: event.keep,
        cutoff: outcome.cutoff,
        rank: outcome.rank,
        points: outcome.points,
        truthRank: outcome.truthRank,
      };
      return {
        ...r,
        practice: event.keep ?? r.practice,
        practiceRecords: [...(run.practiceRecords ?? []), rec],
        stage: "practice_result",
      };
    }
    case "practice_advance": {
      if (run.stage !== "practice_result") break;
      const idx = (run.practiceIndex ?? 0) + 1;
      const total = (run.practiceOrder ?? resolveStructures(run.order)).length;
      if (idx < total) return openPracticeRound(r, idx);
      return enterFirstPlayStage(r);
    }
    case "start_block":
      if (run.stage === "block_intro") {
        return openRound(r, now);
      }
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
      const timedOut = Boolean(event.timedOut);
      if (r.company) {
        return {
          ...r,
          stage: "submitted",
          pending: { keep: event.keep, submittedAt: now, timedOut },
        };
      }
      const record: RoundRecord = {
        ...evaluateRound(r.n, structure, seed, event.keep, r.marketParameters),
        round: r.round,
        seed,
        structure,
        keep: event.keep,
        openedAt: r.openedAt,
        submittedAt: now,
        settledAt: now,
        timedOut,
      };
      return {
        ...r,
        stage: "result",
        stageDeadline: null,
        records: [...r.records, record],
      };
    }
    case "advance": {
      if (run.stage !== "result") break;
      const records = r.records.slice();
      const last = records.at(-1);
      if (last && last.resultViewedMs === undefined) {
        records[records.length - 1] = {
          ...last,
          resultViewedMs: Math.max(
            0,
            now - (last.settledAt ?? last.submittedAt),
          ),
        };
      }
      const updated = { ...r, records };
      if (updated.round === updated.seeds.length) {
        const riskTask = resolveRiskTask(updated.riskTask);
        return riskTask.mode === "off"
          ? { ...updated, stage: "done", stageDeadline: null }
          : { ...updated, stage: "risk", stageDeadline: null };
      }
      const nextRound = updated.round + 1;
      const changedBlock =
        structureAt(updated, nextRound) !== structureAt(updated, updated.round);
      if (updated.company && resolveTimeLimit(updated.roundTimeLimitSec)) {
        return { ...updated, stage: "ready" };
      }
      if (changedBlock) {
        return { ...updated, stage: "block_intro", stageDeadline: null };
      }
      return openRound(updated, now);
    }
    case "risk": {
      if (run.stage !== "risk") break;
      const riskTask = resolveRiskTask(run.riskTask);
      if (riskTask.mode === "off") break;
      let evaluated: ReturnType<typeof evaluateRiskChoice>;
      try {
        evaluated = evaluateRiskChoice(
          riskTask.mode,
          event.choice,
          riskTask.scored,
          run.riskSeed ?? 1,
        );
      } catch {
        break;
      }
      return {
        ...r,
        stage: "done",
        stageDeadline: null,
        risk: evaluated.choice,
        riskOutcome: evaluated.outcome,
        riskRealized: evaluated.realizedPoints,
        riskPoints: evaluated.scoredPoints,
      };
    }
  }
  throw new ProtocolError("Invalid stage or choice");
}

export type CompanyDecision = {
  keep: Keep | null;
  submittedAt: number;
  openedAt: number;
  timedOut?: boolean;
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
    settledAt: decisions[i].submittedAt,
  }));
}

// Fast live settlement for human-firm markets: avoids O(N) full-market
// counterfactuals inside the database lock. Small groups with feedback compute
// truthRank immediately; larger groups compute it lazily per participant on read.
export function companyLiveRecords(
  market: Run,
  decisions: CompanyDecision[],
  settledAt: number,
  feedbackFlags?: boolean[],
): RoundRecord[] {
  if (decisions.length !== market.n)
    throw new ProtocolError("Incomplete market");
  const { n, round, marketParameters } = market;
  const seed = market.seeds[round - 1],
    structure = structureAt(market, round);
  const computeTruth = feedbackFlags && n <= 40 ? feedbackFlags : undefined;
  const outcomes = evaluateCompaniesLive(
    n,
    structure,
    seed,
    decisions.map((d) => d.keep),
    marketParameters,
    computeTruth,
  );
  return outcomes.map((outcome, i) => ({
    ...outcome,
    round,
    seed,
    structure,
    ...decisions[i],
    settledAt,
  }));
}

export function settleCompanies(runs: Run[], now = Date.now()): Run[] {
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
    stageDeadline: null,
    records: [...run.records, { ...records[i], settledAt: now }],
  }));
}

export function participantOutcome(rec: RoundRecord, feedback: boolean) {
  return {
    rank: rec.rank,
    points: rec.points,
    keep: rec.keep,
    cutoff: rec.cutoff,
    timedOut: Boolean(rec.timedOut),
    ...(feedback && rec.truthRank !== undefined
      ? { truthRank: rec.truthRank }
      : {}),
  };
}

export function computeFinalSummary(r: Run) {
  const scoring = resolveScoring(r.scoring);
  const riskTask = resolveRiskTask(r.riskTask, (r.protocolVersion ?? 1) === 1);
  const allRoundsTotal = r.records.reduce((sum, row) => sum + row.points, 0);
  const paidSet =
    scoring.mode === "sample" ? new Set(r.paidRounds ?? []) : null;
  const paidRoundDetails = paidSet
    ? r.records
        .filter((row) => paidSet.has(row.round))
        .map((row) => ({
          round: row.round,
          structure: row.structure,
          rank: row.rank,
          points: row.points,
        }))
    : [];
  const roundsPayout = paidSet
    ? paidRoundDetails.reduce((sum, row) => sum + row.points, 0)
    : allRoundsTotal;
  const riskPoints = riskTask.scored ? (r.riskPoints ?? 0) : 0;
  return {
    scoring,
    allRoundsTotal,
    roundsPayout,
    paidRoundDetails,
    riskMode: riskTask.mode,
    riskScored: riskTask.scored,
    riskChoice: r.risk,
    riskOutcome: r.riskOutcome ?? null,
    riskRealized: r.riskRealized ?? null,
    riskPoints,
    finalPayout: roundsPayout + riskPoints,
  };
}

// Keep seeds, unseen blocks, other firms' preferences, paid rounds (until done)
// and off-treatment counterfactuals out of the participant response.
export function participantState(
  r: Run,
  extra?: {
    groupSync?: { ready: number; total: number };
    serverNow?: number;
  },
) {
  const protocolVersion = r.protocolVersion ?? 1;
  const rec = r.records.at(-1);
  const structure = r.round ? structureAt(r, r.round) : null;
  const parameters = r.marketParameters ?? DEFAULT_MARKET_PARAMETERS;
  const canonicalStructures = resolveStructures(r.order);
  const scoring = resolveScoring(r.scoring);
  const riskTask = resolveRiskTask(r.riskTask, protocolVersion === 1);
  const currentBlock = r.round ? blockInfoAt(r, r.round) : null;
  const upcomingRound =
    r.stage === "block_intro" || r.stage === "ready"
      ? r.round + 1
      : r.stage === "result" && r.round < r.seeds.length
        ? r.round + 1
        : null;
  const upcomingBlock =
    upcomingRound && upcomingRound <= r.seeds.length
      ? blockInfoAt(r, upcomingRound)
      : null;
  const upcomingBlockChanged =
    upcomingBlock !== null &&
    (currentBlock === null ||
      upcomingBlock.blockIndex !== currentBlock.blockIndex);

  const pIdx = r.practiceIndex ?? 0;
  const pOrder = r.practiceOrder ?? canonicalStructures;
  const pRec = r.practiceRecords?.at(-1);
  const practiceState =
    protocolVersion === 2 &&
    (r.stage === "practice" || r.stage === "practice_result")
      ? {
          index: pIdx + 1,
          total: pOrder.length,
          n: r.practiceN ?? 10,
          structure: pOrder[pIdx] ?? canonicalStructures[0],
          L: r.practiceL ?? 0,
          result:
            r.stage === "practice_result" && pRec
              ? {
                  keep: pRec.keep,
                  cutoff: pRec.cutoff,
                  rank: pRec.rank,
                  points: pRec.points,
                  ...(r.feedback ? { truthRank: pRec.truthRank } : {}),
                }
              : null,
        }
      : null;

  const blockHistory =
    structure && r.records.length
      ? r.records
          .filter((row) => {
            const b = blockInfoAt(r, row.round);
            return currentBlock && b.blockIndex === currentBlock.blockIndex;
          })
          .map((row) => ({
            round: row.round,
            L: row.L,
            keep: row.keep,
            cutoff: row.cutoff,
            rank: row.rank,
            points: row.points,
            timedOut: Boolean(row.timedOut),
            ...(r.feedback && row.truthRank !== undefined
              ? {
                  truthRank: row.truthRank,
                  truthPoints: score(row.L, row.truthRank),
                }
              : {}),
          }))
      : [];

  return {
    protocolVersion,
    n: r.n,
    ...(r.company && { company: r.company }),
    stage: r.stage,
    version: r.version,
    round: r.round,
    rounds: r.seeds.length,
    L: r.L,
    structure,
    structures: canonicalStructures,
    surplusPercent: parameters.surplusPercent,
    listLength: parameters.listLength,
    feedback: r.feedback,
    scoring,
    riskTask,
    roundTimeLimitSec: resolveTimeLimit(r.roundTimeLimitSec),
    stageDeadline: r.stageDeadline ?? null,
    ...(extra?.serverNow !== undefined ? { serverNow: extra.serverNow } : {}),
    ...(extra?.groupSync ? { groupSync: extra.groupSync } : {}),
    ...(currentBlock
      ? {
          blockIndex: currentBlock.blockIndex,
          blockCount: currentBlock.blockCount,
          blockRound: currentBlock.blockRound,
          blockLength: currentBlock.blockLength,
        }
      : {}),
    ...(upcomingBlock &&
    (r.stage === "block_intro" || r.stage === "ready" || upcomingBlockChanged)
      ? {
          upcomingBlock: {
            blockIndex: upcomingBlock.blockIndex,
            blockCount: upcomingBlock.blockCount,
            blockLength: upcomingBlock.blockLength,
            structure: upcomingBlock.structure,
            isNewBlock: upcomingBlockChanged,
          },
        }
      : {}),
    attempts: r.attempts,
    quizIndex: r.quizIndex ?? 0,
    quizCount: protocolVersion === 2 ? 5 : 1,
    quizWrong: Boolean(r.quizWrong),
    ...(practiceState ? { practiceState } : {}),
    completed: r.records.length,
    total: r.records.reduce((sum, row) => sum + row.points, 0),
    blockHistory,
    result:
      r.stage === "result" && rec ? participantOutcome(rec, r.feedback) : null,
    ...(r.stage === "done" ? { summary: computeFinalSummary(r) } : {}),
  };
}

export type ParticipantState = ReturnType<typeof participantState>;

export type Progress = {
  nickname: string;
  n: number;
  group?: number;
  firm?: number;
  feedback?: boolean;
  stage: Stage;
  round: number;
  completed: number;
};

export type HumanGroupSummary = {
  group: number;
  size: number;
  round: number;
  ready: number;
  submitted: number;
  inDecision: number;
  inResult: number;
  done: number;
  deadline: number | null;
  resultDeadline: number | null;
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
        groups?: HumanGroupSummary[];
        serverNow?: number;
        finished: number;
      }
  );
