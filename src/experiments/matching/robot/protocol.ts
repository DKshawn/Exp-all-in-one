import { MAX_ACTION_LOG, type ActionEvent } from "./telemetry";
import { randomInt } from "@/experiments/double-auction/lib/random";
import {
  type BankDataset,
  buildRoundPlan,
  getBankMarket,
  getDisplayCandidates,
  getPracticeMarket,
  getScheduleCounts,
  getSequenceSpec,
  type FormatOrder,
  type FormatOrderSetting,
  type RoundPlanEntry,
  type ScheduleMode,
} from "./bank";
import {
  evaluateSubmission,
  matchesReferenceList,
  type CandidateCard,
  type MarketType,
  type ReportFormat,
} from "./market";
import {
  getPeriod1Quiz,
  getPeriod2Quiz,
  isQuizAnswerCorrect,
  type WordingContext,
} from "./tasks";

export const PROTOCOL_VERSION = 3 as const;
export const DEFAULT_BASE_YEN_PER_POINT = 20;
export const DEFAULT_SOFT_PROMPT_SEC = 90;
export { MAX_ACTION_LOG, type ActionEvent } from "./telemetry";

export type RobotConfig = {
  protocolVersion?: 3;
  schedule: ScheduleMode;
  context: WordingContext;
  formatOrder: FormatOrderSetting;
  baseYenPerPoint: number;
  softPromptSec: number | null;
  quizEnabled: boolean;
  practiceEnabled: boolean;
};

export const DEFAULT_ROBOT_CONFIG: RobotConfig = {
  protocolVersion: 3,
  schedule: "full",
  context: "job",
  formatOrder: "balanced",
  baseYenPerPoint: DEFAULT_BASE_YEN_PER_POINT,
  softPromptSec: DEFAULT_SOFT_PROMPT_SEC,
  quizEnabled: true,
  practiceEnabled: true,
};

export function normalizeRobotConfig(raw: unknown): RobotConfig {
  const c = (raw && typeof raw === "object" ? raw : {}) as Partial<RobotConfig>;
  const schedule: ScheduleMode =
    c.schedule === "short" || c.schedule === "quick" ? c.schedule : "full";
  const context: WordingContext = c.context === "neutral" ? "neutral" : "job";
  const formatOrder: FormatOrderSetting =
    c.formatOrder === "T_first" || c.formatOrder === "L_first"
      ? c.formatOrder
      : "balanced";
  const baseYenPerPoint =
    typeof c.baseYenPerPoint === "number" &&
    Number.isFinite(c.baseYenPerPoint) &&
    c.baseYenPerPoint >= 1 &&
    c.baseYenPerPoint <= 1000
      ? Math.round(c.baseYenPerPoint)
      : DEFAULT_BASE_YEN_PER_POINT;
  const softPromptSec =
    c.softPromptSec === null
      ? null
      : typeof c.softPromptSec === "number" &&
          Number.isFinite(c.softPromptSec) &&
          c.softPromptSec >= 10 &&
          c.softPromptSec <= 600
        ? Math.round(c.softPromptSec)
        : DEFAULT_SOFT_PROMPT_SEC;
  return {
    protocolVersion: 3,
    schedule,
    context,
    formatOrder,
    baseYenPerPoint,
    softPromptSec,
    quizEnabled: c.quizEnabled ?? true,
    practiceEnabled: c.practiceEnabled ?? true,
  };
}

export type Stage =
  | "rules_p1"
  | "quiz_p1"
  | "practice_p1"
  | "practice_p1_result"
  | "block_intro"
  | "decision"
  | "result"
  | "rules_p2"
  | "quiz_p2"
  | "practice_p2"
  | "practice_p2_result"
  | "done";

export type RobotEvent =
  | { type: "read_p1" }
  | { type: "quiz_p1"; answer: number | [number, number, number] }
  | {
      type: "practice_submit";
      acceptedIds: string[];
      actionLog?: ActionEvent[];
      moveCount?: number;
      rtMs?: number;
    }
  | { type: "practice_advance" }
  | { type: "start_block" }
  | {
      type: "submit_decision";
      acceptedIds: string[];
      actionLog?: ActionEvent[];
      moveCount?: number;
      rtMs?: number;
      over90s?: boolean;
    }
  | { type: "advance" }
  | { type: "read_p2" }
  | { type: "quiz_p2"; answer: number };

export type PracticeRecord = {
  period: 1 | 2;
  format: "T" | "L";
  marketId: "P1" | "P2";
  acceptedIds: string[];
  declinedIds: string[];
  excludedCount: number;
  rankError: boolean;
  matchedId: string | null;
  payoff: number;
  cfPayoffs: number[];
  moveCount: number;
  rtMs: number;
};

export type RoundRecord = {
  round: number;
  period: 1 | 2;
  blockIndex: 1 | 2 | 3;
  roundInBlock: number;
  format: ReportFormat;
  marketType: MarketType;
  n: number;
  k: number;
  multiplier: 1 | 3;
  yenPerPoint: number;
  marketId: string;
  seed: number;
  seat: number;
  acceptedIds: string[];
  declinedIds: string[];
  excludedCount: number;
  truncated: boolean;
  rankError: boolean;
  rankErrorLoss: number;
  matchedId: string | null;
  payoff: number;
  monotonePayoffAtE: number;
  cfPayoffs: number[];
  moveCount: number;
  actionLog: ActionEvent[];
  rtMs: number;
  over90s: boolean;
  openedAt: number;
  submittedAt: number;
  resultViewedMs?: number;
};

export type Run = {
  protocolVersion: 3;
  schedule: ScheduleMode;
  context: WordingContext;
  baseYenPerPoint: number;
  softPromptSec: number | null;
  quizEnabled: boolean;
  practiceEnabled: boolean;
  sequenceId: number;
  bankId: number;
  swapHalves: boolean;
  formatOrder: FormatOrder;
  paidRound: number | null;
  stage: Stage;
  version: number;
  lastEvent: RobotEvent | null;
  quizIndex: number;
  /** Length 11: indices 0..8 = Q1..Q9 (Period 1), indices 9..10 = Q10..Q11 (Period 2) */
  quizErrors: number[];
  quizWrong: boolean;
  practiceRecords: PracticeRecord[];
  round: number;
  openedAt: number;
  rankErrorCount: number;
  records: RoundRecord[];
};

export function isV3Run(raw: unknown): raw is Run {
  return Boolean(
    raw &&
    typeof raw === "object" &&
    (raw as { protocolVersion?: unknown }).protocolVersion === 3,
  );
}

export function runPlan(dataset: BankDataset, r: Run): RoundPlanEntry[] {
  return buildRoundPlan(dataset, {
    sequenceId: r.sequenceId,
    bankId: r.bankId,
    swapHalves: r.swapHalves,
    schedule: r.schedule,
  });
}

export function newRun(opts: {
  config: RobotConfig;
  sequenceId: number;
  bankId: number;
  swapHalves: boolean;
}): Run {
  const cfg = normalizeRobotConfig(opts.config);
  const spec = getSequenceSpec(opts.sequenceId);
  return {
    protocolVersion: 3,
    schedule: cfg.schedule,
    context: cfg.context,
    baseYenPerPoint: cfg.baseYenPerPoint,
    softPromptSec: cfg.softPromptSec,
    quizEnabled: cfg.quizEnabled,
    practiceEnabled: cfg.practiceEnabled,
    sequenceId: spec.sequenceId,
    bankId: opts.bankId,
    swapHalves: opts.swapHalves,
    formatOrder: spec.formatOrder,
    paidRound: null,
    stage: "rules_p1",
    version: 0,
    lastEvent: null,
    quizIndex: 0,
    quizErrors: Array(11).fill(0),
    quizWrong: false,
    practiceRecords: [],
    round: 0,
    openedAt: 0,
    rankErrorCount: 0,
    records: [],
  };
}

export class ProtocolError extends Error {}

function sanitizeActionLog(raw?: ActionEvent[]): ActionEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_ACTION_LOG).map((ev) => ({
    t: Math.max(0, Math.round(Number(ev.t) || 0)),
    op: ev.op,
    ...(ev.cardId !== undefined
      ? { cardId: String(ev.cardId).slice(0, 8) }
      : {}),
    ...(ev.pos !== undefined ? { pos: Math.round(Number(ev.pos) || 0) } : {}),
  }));
}

function sameEvent(a: RobotEvent, b: RobotEvent): boolean {
  if (a.type !== b.type) return false;
  if (a.type === "quiz_p1" && b.type === "quiz_p1") {
    return JSON.stringify(a.answer) === JSON.stringify(b.answer);
  }
  if (a.type === "quiz_p2" && b.type === "quiz_p2") {
    return a.answer === b.answer;
  }
  if (
    (a.type === "practice_submit" && b.type === "practice_submit") ||
    (a.type === "submit_decision" && b.type === "submit_decision")
  ) {
    return (
      a.acceptedIds.length === b.acceptedIds.length &&
      a.acceptedIds.every((id, i) => id === b.acceptedIds[i])
    );
  }
  return true;
}

function validateFormatSubmission(
  candidates: readonly CandidateCard[],
  format: ReportFormat,
  acceptedIds: readonly string[],
) {
  const validIds = new Set(candidates.map((c) => c.id));
  const seen = new Set<string>();
  for (const id of acceptedIds) {
    if (!validIds.has(id) || seen.has(id)) {
      throw new ProtocolError("Invalid candidate selection");
    }
    seen.add(id);
  }
  if (format === "T") {
    // Format T must be a valid top prefix of the sorted candidate list
    for (let i = 0; i < acceptedIds.length; i++) {
      if (acceptedIds[i] !== candidates[i].id) {
        throw new ProtocolError("Invalid line cut position");
      }
    }
  }
}

export function transition(
  dataset: BankDataset,
  run: Run,
  version: number,
  event: RobotEvent,
  now: number,
): Run {
  if (
    version === run.version - 1 &&
    run.lastEvent &&
    sameEvent(event, run.lastEvent)
  ) {
    return run;
  }
  if (version !== run.version) {
    throw new ProtocolError("Stale decision");
  }

  if (
    (event.type === "practice_submit" || event.type === "submit_decision") &&
    event.actionLog &&
    event.actionLog.length > MAX_ACTION_LOG
  ) {
    // Older clients send every action and omit the separate total.
    event = {
      ...event,
      moveCount: Math.max(event.moveCount ?? 0, event.actionLog.length),
      actionLog: event.actionLog.slice(0, MAX_ACTION_LOG),
    };
  }
  const r: Run = { ...run, version: version + 1, lastEvent: event };
  const spec = getSequenceSpec(r.sequenceId);
  const plan = runPlan(dataset, r);
  const totalRounds = plan.length;
  const period1LastRound = plan.filter((p) => p.period === 1).length;

  switch (event.type) {
    case "read_p1": {
      if (run.stage !== "rules_p1") break;
      if (r.quizEnabled) {
        return { ...r, stage: "quiz_p1", quizIndex: 0, quizWrong: false };
      }
      if (r.practiceEnabled) {
        return { ...r, stage: "practice_p1", openedAt: now };
      }
      return { ...r, stage: "block_intro" };
    }

    case "quiz_p1": {
      if (run.stage !== "quiz_p1") break;
      const questions = getPeriod1Quiz({
        locale: "en",
        context: r.context,
        totalRounds,
        baseYenPerPoint: r.baseYenPerPoint,
        periodFormat: spec.period1Format,
      });
      const idx = r.quizIndex;
      const q = questions[idx];
      if (!q) break;
      const errors = [...r.quizErrors];
      if (!isQuizAnswerCorrect(q, event.answer)) {
        errors[idx] = (errors[idx] ?? 0) + 1;
        return { ...r, quizErrors: errors, quizWrong: true, stage: "quiz_p1" };
      }
      if (idx + 1 < questions.length) {
        return {
          ...r,
          quizIndex: idx + 1,
          quizErrors: errors,
          quizWrong: false,
          stage: "quiz_p1",
        };
      }
      const nextBase: Run = {
        ...r,
        quizIndex: questions.length,
        quizErrors: errors,
        quizWrong: false,
      };
      if (r.practiceEnabled) {
        return { ...nextBase, stage: "practice_p1", openedAt: now };
      }
      return { ...nextBase, stage: "block_intro" };
    }

    case "practice_submit": {
      if (run.stage !== "practice_p1" && run.stage !== "practice_p2") break;
      const period: 1 | 2 = run.stage === "practice_p1" ? 1 : 2;
      const format = period === 1 ? spec.period1Format : spec.period2Format;
      const market = getPracticeMarket(dataset, period);
      validateFormatSubmission(market.candidates, format, event.acceptedIds);
      const evalRes = evaluateSubmission(market, event.acceptedIds);
      const acceptedSet = new Set(event.acceptedIds);
      const declinedIds = market.candidates
        .filter((c) => !acceptedSet.has(c.id))
        .map((c) => c.id);
      const log = sanitizeActionLog(event.actionLog);
      const rtMs =
        typeof event.rtMs === "number" &&
        Number.isFinite(event.rtMs) &&
        event.rtMs >= 0
          ? Math.round(event.rtMs)
          : Math.max(0, now - r.openedAt);
      const rec: PracticeRecord = {
        period,
        format,
        marketId: period === 1 ? "P1" : "P2",
        acceptedIds: [...event.acceptedIds],
        declinedIds,
        excludedCount: evalRes.excludedCount,
        rankError: evalRes.rankError,
        matchedId: evalRes.matchedId,
        payoff: evalRes.payoff,
        cfPayoffs: [...market.cfPayoffs],
        moveCount: Math.max(log.length, event.moveCount ?? 0),
        rtMs,
      };
      return {
        ...r,
        practiceRecords: [...r.practiceRecords, rec],
        stage: period === 1 ? "practice_p1_result" : "practice_p2_result",
      };
    }

    case "practice_advance": {
      if (
        run.stage !== "practice_p1_result" &&
        run.stage !== "practice_p2_result"
      ) {
        break;
      }
      return { ...r, stage: "block_intro" };
    }

    case "start_block": {
      if (run.stage !== "block_intro") break;
      const nextRound = r.round + 1;
      if (nextRound > totalRounds) break;
      return {
        ...r,
        stage: "decision",
        round: nextRound,
        openedAt: now,
      };
    }

    case "submit_decision": {
      if (run.stage !== "decision") break;
      const entry = plan[r.round - 1];
      if (!entry) break;
      const market = getBankMarket(dataset, entry.marketId);
      validateFormatSubmission(
        market.candidates,
        entry.format,
        event.acceptedIds,
      );
      const evalRes = evaluateSubmission(market, event.acceptedIds);
      const acceptedSet = new Set(event.acceptedIds);
      const declinedIds = market.candidates
        .filter((c) => !acceptedSet.has(c.id))
        .map((c) => c.id);
      const log = sanitizeActionLog(event.actionLog);
      const serverRtMs = Math.max(0, now - r.openedAt);
      const rtMs =
        typeof event.rtMs === "number" &&
        Number.isFinite(event.rtMs) &&
        event.rtMs >= 0
          ? Math.round(event.rtMs)
          : serverRtMs;
      const thresholdMs = (r.softPromptSec ?? DEFAULT_SOFT_PROMPT_SEC) * 1000;
      const over90s = rtMs >= thresholdMs;
      const yenPerPoint = r.baseYenPerPoint * entry.multiplier;

      const record: RoundRecord = {
        round: entry.round,
        period: entry.period,
        blockIndex: entry.blockIndex,
        roundInBlock: entry.roundInBlock,
        format: entry.format,
        marketType: entry.marketType,
        n: market.n,
        k: market.k,
        multiplier: entry.multiplier,
        yenPerPoint,
        marketId: market.id,
        seed: market.seed,
        seat: market.seat,
        acceptedIds: [...event.acceptedIds],
        declinedIds,
        excludedCount: evalRes.excludedCount,
        truncated: evalRes.truncated,
        rankError: evalRes.rankError,
        rankErrorLoss: evalRes.rankErrorLoss,
        matchedId: evalRes.matchedId,
        payoff: evalRes.payoff,
        monotonePayoffAtE: evalRes.monotonePayoffAtE,
        cfPayoffs: [...market.cfPayoffs],
        moveCount: Math.max(log.length, event.moveCount ?? 0),
        actionLog: log,
        rtMs,
        over90s,
        openedAt: r.openedAt,
        submittedAt: now,
      };
      return {
        ...r,
        stage: "result",
        paidRound:
          r.paidRound ??
          (r.round === totalRounds ? randomInt(totalRounds) + 1 : null),
        rankErrorCount: (r.rankErrorCount ?? 0) + (evalRes.rankError ? 1 : 0),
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
          resultViewedMs: Math.max(0, now - last.submittedAt),
        };
      }
      const updated = { ...r, records };
      if (updated.round === totalRounds) {
        return { ...updated, stage: "done" };
      }
      if (updated.round === period1LastRound) {
        return {
          ...updated,
          stage: "rules_p2",
          quizIndex: 0,
          quizWrong: false,
        };
      }
      const curEntry = plan[updated.round - 1];
      const nextEntry = plan[updated.round];
      if (
        !curEntry ||
        !nextEntry ||
        curEntry.blockIndex !== nextEntry.blockIndex ||
        curEntry.period !== nextEntry.period
      ) {
        return { ...updated, stage: "block_intro" };
      }
      return {
        ...updated,
        stage: "decision",
        round: updated.round + 1,
        openedAt: now,
      };
    }

    case "read_p2": {
      if (run.stage !== "rules_p2") break;
      if (r.quizEnabled) {
        return { ...r, stage: "quiz_p2", quizIndex: 0, quizWrong: false };
      }
      if (r.practiceEnabled) {
        return { ...r, stage: "practice_p2", openedAt: now };
      }
      return { ...r, stage: "block_intro" };
    }

    case "quiz_p2": {
      if (run.stage !== "quiz_p2") break;
      const questions = getPeriod2Quiz({
        locale: "en",
        context: r.context,
        totalRounds,
        baseYenPerPoint: r.baseYenPerPoint,
        periodFormat: spec.period2Format,
      });
      const idx = r.quizIndex; // 0 or 1
      const q = questions[idx];
      if (!q) break;
      const errorSlot = 9 + idx; // slots 9 and 10
      const errors = [...r.quizErrors];
      if (!isQuizAnswerCorrect(q, event.answer)) {
        errors[errorSlot] = (errors[errorSlot] ?? 0) + 1;
        return { ...r, quizErrors: errors, quizWrong: true, stage: "quiz_p2" };
      }
      if (idx + 1 < questions.length) {
        return {
          ...r,
          quizIndex: idx + 1,
          quizErrors: errors,
          quizWrong: false,
          stage: "quiz_p2",
        };
      }
      const nextBase: Run = {
        ...r,
        quizIndex: questions.length,
        quizErrors: errors,
        quizWrong: false,
      };
      if (r.practiceEnabled) {
        return { ...nextBase, stage: "practice_p2", openedAt: now };
      }
      return { ...nextBase, stage: "block_intro" };
    }
  }

  throw new ProtocolError("Invalid stage or choice");
}

export function hasCompletedDecisions(r: Run) {
  return r.records.length === getScheduleCounts(r.schedule).totalRounds;
}

function runPeriod(r: Run): 1 | 2 {
  if (r.stage.includes("_p1")) return 1;
  if (r.stage.includes("_p2")) return 2;
  const counts = getScheduleCounts(r.schedule);
  const firstRounds =
    r.formatOrder === "T_first" ? counts.tPeriodRounds : counts.lPeriodRounds;
  return r.round + (r.stage === "block_intro" ? 1 : 0) > firstRounds ? 2 : 1;
}

// The index counts solved questions in the current quiz. An incorrect attempt
// also counts as answered, but can never earn first-try credit.
export function quizProgress(
  r: Pick<Run, "quizEnabled" | "stage" | "quizIndex" | "quizErrors">,
  period: 1 | 2,
) {
  const offset = period === 1 ? 0 : 9;
  let passed = period === 1 ? 9 : 11;
  if (!r.quizEnabled) passed = 0;
  else if (r.stage === "rules_p1" || r.stage === "rules_p2") passed = offset;
  else if (r.stage === "quiz_p1" || r.stage === "quiz_p2")
    passed = offset + r.quizIndex;
  const attempted =
    passed + Number(r.quizEnabled && (r.quizErrors[passed] ?? 0) > 0);
  return {
    quizQuestionsAnswered: attempted,
    quizFirstTryCorrect: r.quizErrors.slice(0, passed).filter((e) => e === 0)
      .length,
    quizErrorsTotal: r.quizErrors.reduce((s, x) => s + x, 0),
  };
}

export function computeFinalSummary(r: Run) {
  const paidRec = r.records.find((rec) => rec.round === r.paidRound) ?? null;
  const paidPoints = paidRec ? paidRec.payoff : 0;
  const yenPerPoint = paidRec ? paidRec.yenPerPoint : r.baseYenPerPoint;
  const paidYen = paidPoints * yenPerPoint;
  const totalQuizQuestions = r.quizEnabled ? 11 : 0;
  const quiz = quizProgress(r, runPeriod(r));
  return {
    paidRound: r.paidRound,
    paidPeriod: paidRec?.period ?? null,
    paidMarketType: paidRec?.marketType ?? null,
    paidFormat: paidRec?.format ?? null,
    paidMatchedId: paidRec?.matchedId ?? null,
    paidPoints,
    paidMultiplier: paidRec?.multiplier ?? 1,
    yenPerPoint,
    paidYen,
    totalQuizQuestions,
    ...quiz,
    exclude3PlusErrors: quiz.quizErrorsTotal >= 3,
  };
}

/**
 * Participant-safe projection of `Run`.
 * Never reveals paidRound (until the last submission), bankId, sequenceId, seeds, or future markets,
 * and never exposes cumulative points during active rounds (Proposal §5.3).
 */
export function participantState(dataset: BankDataset, r: Run) {
  const spec = getSequenceSpec(r.sequenceId);
  const plan = runPlan(dataset, r);
  const totalRounds = plan.length;
  const period1Rounds = plan.filter((p) => p.period === 1).length;
  const period2Rounds = totalRounds - period1Rounds;

  const currentPeriod = runPeriod(r);
  const periodFormat: "T" | "L" =
    currentPeriod === 1 ? spec.period1Format : spec.period2Format;

  // Practice payload
  let practice: {
    period: 1 | 2;
    format: "T" | "L";
    n: number;
    k: number;
    candidates: { id: string; value: number }[];
    result: {
      acceptedIds: string[];
      declinedIds: string[];
      excludedCount: number;
      rankError: boolean;
      matchesReference: boolean;
      matchedId: string | null;
      payoff: number;
      cfPayoffs: number[];
    } | null;
  } | null = null;

  if (
    r.stage === "practice_p1" ||
    r.stage === "practice_p1_result" ||
    r.stage === "practice_p2" ||
    r.stage === "practice_p2_result"
  ) {
    const pPeriod: 1 | 2 =
      r.stage === "practice_p1" || r.stage === "practice_p1_result" ? 1 : 2;
    const pFormat = pPeriod === 1 ? spec.period1Format : spec.period2Format;
    const pMarket = getPracticeMarket(dataset, pPeriod);
    const display = getDisplayCandidates(pMarket, pFormat);
    const lastPractice = [...r.practiceRecords]
      .reverse()
      .find((rec) => rec.period === pPeriod);
    practice = {
      period: pPeriod,
      format: pFormat,
      n: pMarket.n,
      k: pMarket.k,
      candidates: display.map((c) => ({ id: c.id, value: c.value })),
      result:
        (r.stage === "practice_p1_result" ||
          r.stage === "practice_p2_result") &&
        lastPractice
          ? {
              acceptedIds: lastPractice.acceptedIds,
              declinedIds: lastPractice.declinedIds,
              excludedCount: lastPractice.excludedCount,
              rankError: lastPractice.rankError,
              matchesReference: matchesReferenceList(
                pMarket.candidates,
                lastPractice.acceptedIds,
              ),
              matchedId: lastPractice.matchedId,
              payoff: lastPractice.payoff,
              cfPayoffs: lastPractice.cfPayoffs,
            }
          : null,
    };
  }

  // Upcoming block payload (for block_intro)
  const upcomingEntry =
    r.stage === "block_intro" ? (plan[r.round] ?? null) : null;
  const upcomingBlock = upcomingEntry
    ? {
        period: upcomingEntry.period,
        blockIndex: upcomingEntry.blockIndex,
        blockSize: upcomingEntry.blockSize,
        marketType: upcomingEntry.marketType,
        n: upcomingEntry.marketType === "large_1x" ? 2000 : 10,
        k: 10,
        multiplier: upcomingEntry.multiplier,
        yenPerPoint: r.baseYenPerPoint * upcomingEntry.multiplier,
        periodFormat:
          upcomingEntry.period === 1 ? spec.period1Format : spec.period2Format,
        hasMixedLS:
          upcomingEntry.period === 1
            ? spec.period1Format === "L" &&
              upcomingEntry.marketType === "small_1x"
            : spec.period2Format === "L" &&
              upcomingEntry.marketType === "small_1x",
      }
    : null;

  // Active decision payload
  let decision: {
    round: number;
    period: 1 | 2;
    blockIndex: 1 | 2 | 3;
    roundInBlock: number;
    blockSize: number;
    format: ReportFormat;
    marketType: MarketType;
    n: number;
    k: number;
    multiplier: 1 | 3;
    yenPerPoint: number;
    candidates: { id: string; value: number }[];
  } | null = null;

  if (r.stage === "decision" && r.round >= 1 && r.round <= totalRounds) {
    const entry = plan[r.round - 1];
    const market = getBankMarket(dataset, entry.marketId);
    const display = getDisplayCandidates(market, entry.format);
    decision = {
      round: entry.round,
      period: entry.period,
      blockIndex: entry.blockIndex,
      roundInBlock: entry.roundInBlock,
      blockSize: entry.blockSize,
      format: entry.format,
      marketType: entry.marketType,
      n: market.n,
      k: market.k,
      multiplier: entry.multiplier,
      yenPerPoint: r.baseYenPerPoint * entry.multiplier,
      candidates: display.map((c) => ({ id: c.id, value: c.value })),
    };
  }

  // Completed round result payload (Proposal §5.3: realized outcome + 11-bar counterfactual, NO cumulative points)
  const lastRec = r.records.at(-1);
  const resultMarket =
    r.stage === "result" && lastRec
      ? getBankMarket(dataset, lastRec.marketId)
      : null;
  const result =
    resultMarket && lastRec
      ? {
          round: lastRec.round,
          period: lastRec.period,
          blockIndex: lastRec.blockIndex,
          roundInBlock: lastRec.roundInBlock,
          format: lastRec.format,
          marketType: lastRec.marketType,
          n: lastRec.n,
          k: lastRec.k,
          multiplier: lastRec.multiplier,
          yenPerPoint: lastRec.yenPerPoint,
          candidates: resultMarket.candidates.map((c) => ({
            id: c.id,
            value: c.value,
          })),
          acceptedIds: lastRec.acceptedIds,
          declinedIds: lastRec.declinedIds,
          excludedCount: lastRec.excludedCount,
          rankError: lastRec.rankError,
          matchesReference: matchesReferenceList(
            resultMarket.candidates,
            lastRec.acceptedIds,
          ),
          matchedId: lastRec.matchedId,
          payoff: lastRec.payoff,
          monotonePayoffAtE: lastRec.monotonePayoffAtE,
          cfPayoffs: lastRec.cfPayoffs,
        }
      : null;

  return {
    protocolVersion: 3 as const,
    stage: r.stage,
    openedAt: r.openedAt,
    version: r.version,
    schedule: r.schedule,
    context: r.context,
    baseYenPerPoint: r.baseYenPerPoint,
    softPromptSec: r.softPromptSec,
    quizEnabled: r.quizEnabled,
    practiceEnabled: r.practiceEnabled,
    period: currentPeriod,
    periodFormat,
    period1Format: spec.period1Format,
    period2Format: spec.period2Format,
    round: r.round,
    totalRounds,
    period1Rounds,
    period2Rounds,
    completed: r.records.length,
    quizIndex: r.quizIndex,
    quizCount: r.stage === "quiz_p2" ? 2 : 9,
    quizWrong: r.quizWrong,
    practice,
    upcomingBlock,
    decision,
    result,
    ...(hasCompletedDecisions(r) ? { summary: computeFinalSummary(r) } : {}),
  };
}

export type ParticipantState = ReturnType<typeof participantState>;

export type Progress = {
  nickname: string;
  sequenceId: number;
  bankId: number;
  formatOrder: FormatOrder;
  period: 1 | 2;
  stage: Stage;
  round: number;
  completed: number;
  totalRounds: number;
  quizErrorsTotal: number;
  quizFirstTryCorrect: number;
  rankErrors: number;
  paidYen: number | null;
};

export type RobotBase = {
  variant: "robot";
  code: string;
  title: string;
  phase: "waiting" | "running" | "finished";
  joined: number;
  capacity: number;
  config: RobotConfig;
};

export type RobotView = RobotBase &
  (
    | { role: "student"; participant: ParticipantState; serverNow?: number }
    | {
        role: "teacher";
        studyLabel: string;
        progress: Progress[];
        finished: number;
      }
  );
