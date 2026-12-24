import { pauseTime, type BreakTime } from "../control";
import { MAX_ACTION_LOG, type ActionEvent } from "./telemetry";
import { randomInt } from "@/experiments/double-auction/lib/random";
import {
  CORE_ROUNDS,
  extraRounds,
  arrivalOrder,
  type Extension,
  type BankDataset,
  buildRoundPlan,
  getBankMarket,
  getDisplayCandidates,
  getPracticeMarket,
  getScheduleCounts,
  isResearchSchedule,
  getSequenceSpec,
  type FormatOrder,
  type FormatOrderSetting,
  type RoundPlanEntry,
  type ScheduleMode,
} from "./bank";
import {
  evaluateSubmission,
  matchesReferenceList,
  SCORE_CUTOFFS,
  REJECT_ALL,
  type CutoffChoice,
  type CandidateCard,
  type MarketType,
  type ReportFormat,
} from "./market";
import {
  firstPeriodQuizCount,
  secondPeriodQuizCount,
  PERIOD1_QUIZ_COUNT,
  PERIOD2_QUIZ_COUNT,
  getPeriod1Quiz,
  getPeriod2Quiz,
  isQuizAnswerCorrect,
  type WordingContext,
} from "./tasks";

export const PROTOCOL_VERSION = 3 as const;
export const STANDARD_YEN_PER_POINT = 30;
export const DEFAULT_BASE_YEN_PER_POINT = 20;
export const DEFAULT_SOFT_PROMPT_SEC = 90;
export { MAX_ACTION_LOG, type ActionEvent } from "./telemetry";

export type PaymentPlan = "osf-v1" | "custom";
export const OSF_HOURLY_YEN = 1280;
export function matchingBonus(
  points: number,
  rate: number,
  plan?: PaymentPlan,
) {
  const rawYen = points * rate;
  // Use the exact 1/12-hour unit, rounding to whole yen only for disbursement.
  const paymentUnits =
    plan === "osf-v1" ? Math.ceil((rawYen * 12) / OSF_HOURLY_YEN) : null;
  return {
    rawYen,
    paymentUnits,
    paidYen:
      paymentUnits === null
        ? rawYen
        : Math.round((paymentUnits * OSF_HOURLY_YEN) / 12),
  };
}

export type RobotConfig = {
  regularityExtension?: Extension;
  paymentPlan?: PaymentPlan;
  practiceVersion?: 1 | 2;
  kp?: boolean;
  balancedQuestionOrder?: boolean;
  protocolVersion?: 3;
  thresholdDesign?: boolean;
  /** Saved rooms without this flag used the quiz before the practice round. */
  practiceFirst?: boolean;
  schedule: ScheduleMode;
  context: WordingContext;
  formatOrder: FormatOrderSetting;
  baseYenPerPoint: number;
  softPromptSec: number | null;
  quizEnabled: boolean;
  practiceEnabled: boolean;
  showPayment: boolean;
};

export const DEFAULT_ROBOT_CONFIG: RobotConfig = {
  practiceVersion: 2,
  protocolVersion: 3,
  thresholdDesign: true,
  kp: true,
  balancedQuestionOrder: true,
  practiceFirst: false,
  schedule: "full",
  context: "job",
  formatOrder: "balanced",
  baseYenPerPoint: STANDARD_YEN_PER_POINT,
  softPromptSec: DEFAULT_SOFT_PROMPT_SEC,
  quizEnabled: true,
  practiceEnabled: true,
  showPayment: false,
};

export const OSF_CONFIG: RobotConfig = {
  ...DEFAULT_ROBOT_CONFIG,
  paymentPlan: "osf-v1",
  baseYenPerPoint: 8,
  showPayment: true,
};

export function normalizeRobotConfig(raw: unknown): RobotConfig {
  const c = (raw && typeof raw === "object" ? raw : {}) as Partial<RobotConfig>;
  if (c.paymentPlan === "osf-v1")
    return {
      ...OSF_CONFIG,
      ...((c.regularityExtension === true ||
        c.regularityExtension === "regularity+akl") && {
        regularityExtension: c.regularityExtension,
      }),
      showPayment: c.showPayment ?? OSF_CONFIG.showPayment,
    };
  const requestedSchedule =
    c.schedule === "short" ||
    c.schedule === "classroom20" ||
    c.schedule === "quick"
      ? c.schedule
      : "full";
  const thresholdDesign =
    isResearchSchedule(requestedSchedule) &&
    (c.thresholdDesign ?? c.protocolVersion !== 3);
  // Saved v3 rooms without this marker retain their original bank and flow.
  const kp = thresholdDesign && (c.kp ?? c.protocolVersion !== 3);
  // Existing short rooms used the classroom bank before the 21-round design.
  const schedule =
    requestedSchedule === "short" && !thresholdDesign
      ? "classroom20"
      : requestedSchedule;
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
    thresholdDesign,
    kp,
    balancedQuestionOrder:
      kp && (c.balancedQuestionOrder ?? c.protocolVersion !== 3),
    practiceVersion: c.practiceVersion ?? (c.protocolVersion === 3 ? 1 : 2),
    practiceFirst: kp
      ? false
      : !thresholdDesign && c.kp
        ? true
        : (c.practiceFirst ?? c.protocolVersion !== 3),
    context,
    formatOrder: kp ? "balanced" : formatOrder,
    paymentPlan: kp && c.paymentPlan === "custom" ? "custom" : undefined,
    baseYenPerPoint:
      thresholdDesign && !(kp && c.paymentPlan === "custom")
        ? STANDARD_YEN_PER_POINT
        : baseYenPerPoint,
    softPromptSec,
    quizEnabled: c.quizEnabled ?? true,
    practiceEnabled: c.practiceEnabled ?? true,
    showPayment: c.showPayment === true,
  };
}

export type Stage =
  | "extension_notice"
  | "rules_p1"
  | "intro_quiz_p1"
  | "intro_quiz_p2"
  | "intro_practice_p1"
  | "intro_practice_p2"
  | "intro_payment"
  | "intro_cutoff"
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
  | { type: "start_activity" }
  | { type: "quiz_p1"; answer: number | [number, number, number] }
  | {
      type: "practice_submit";
      cutoff?: CutoffChoice;
      acceptedIds: string[];
      actionLog?: ActionEvent[];
      moveCount?: number;
      rtMs?: number;
    }
  | { type: "practice_advance" }
  | { type: "start_block" }
  | {
      type: "submit_decision";
      cutoff?: CutoffChoice;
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
  format: "T" | "L" | "cutoff";
  cutoff?: CutoffChoice;
  marketId: "P1" | "P2" | "KP1" | "KP2";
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
  cutoff?: CutoffChoice;
  round: number;
  period: 1 | 2;
  blockIndex: number;
  roundInBlock: number;
  format: ReportFormat;
  marketType: MarketType;
  m?: number;
  n: number;
  k: number;
  multiplier: 1 | 3;
  yenPerPoint: number | null;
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
  introMs?: number;
  candidateCount?: number;
  timedOut?: boolean;
};

export type Run = {
  regularityExtension?: Extension;
  extensionNoticeMs?: number;
  extensionOrder?: number;
  paidRoundExt?: number;
  paymentPlan?: PaymentPlan;
  practiceVersion?: 1 | 2;
  balancedQuestionOrder?: boolean;
  kp?: boolean;
  introMs?: number;
  quizAttempts?: {
    question: number;
    attempt: number;
    answer: number | [number, number, number];
    seconds: number;
  }[];
  thresholdDesign?: boolean;
  practiceFirst?: boolean;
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
  /** One error counter per assigned question, in period order. */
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

function kpPractice(dataset: BankDataset, r: Run) {
  const bank = dataset.threshold!;
  return r.practiceVersion === 2 && bank.practiceV2
    ? bank.practiceV2
    : bank.practice;
}

export function runPlan(dataset: BankDataset, r: Run): RoundPlanEntry[] {
  return buildRoundPlan(dataset, {
    sequenceId: r.sequenceId,
    bankId: r.bankId,
    swapHalves: r.swapHalves,
    thresholdDesign: Boolean(r.thresholdDesign),
    kp: !!r.kp,
    balancedQuestionOrder: !!r.balancedQuestionOrder,
    regularityExtension: r.regularityExtension,
    extensionOrder: r.extensionOrder,
    schedule: r.schedule,
  });
}

export function periodEntryStage(
  config: Pick<
    RobotConfig,
    "quizEnabled" | "practiceEnabled" | "practiceFirst" | "kp"
  >,
  period: 1 | 2,
) {
  if (config.kp) return "intro_cutoff";
  if (config.practiceEnabled && (config.practiceFirst || !config.quizEnabled))
    return period === 1 ? "intro_practice_p1" : "practice_p2";
  if (config.quizEnabled) return period === 1 ? "intro_quiz_p1" : "quiz_p2";
  return "decision";
}

function openNextRound(run: Run, now: number): Run {
  if (
    run.kp &&
    run.stage !== "block_intro" &&
    run.round % getScheduleCounts(run.schedule).perBlock === 0
  )
    return { ...run, stage: "block_intro", openedAt: now };
  return { ...run, stage: "decision", round: run.round + 1, openedAt: now };
}

export function newRun(opts: {
  arrivalIndex?: number;
  now?: number;
  config: RobotConfig;
  sequenceId: number;
  bankId: number;
  swapHalves: boolean;
}): Run {
  const cfg = normalizeRobotConfig(opts.config);
  const spec = getSequenceSpec(opts.sequenceId, cfg.thresholdDesign, cfg.kp);
  const stage = periodEntryStage(cfg, 1);
  return {
    protocolVersion: 3,
    thresholdDesign: cfg.thresholdDesign,
    kp: cfg.kp,
    balancedQuestionOrder: cfg.balancedQuestionOrder,
    practiceVersion: cfg.practiceVersion,
    practiceFirst: cfg.practiceFirst,
    schedule: cfg.schedule,
    context: cfg.context,
    paymentPlan: cfg.paymentPlan,
    ...(cfg.regularityExtension && {
      regularityExtension: cfg.regularityExtension,
    }),
    ...(cfg.regularityExtension === "regularity+akl" && {
      extensionOrder: arrivalOrder(opts.arrivalIndex),
    }),
    baseYenPerPoint: cfg.baseYenPerPoint,
    softPromptSec: cfg.softPromptSec,
    quizEnabled: cfg.quizEnabled,
    practiceEnabled: cfg.practiceEnabled,
    sequenceId: spec.sequenceId,
    bankId: opts.bankId,
    swapHalves: opts.swapHalves,
    formatOrder: spec.formatOrder,
    paidRound: null,
    stage,
    version: 0,
    lastEvent: null,
    quizIndex: 0,
    quizErrors: Array(
      PERIOD1_QUIZ_COUNT + (cfg.kp ? 0 : PERIOD2_QUIZ_COUNT),
    ).fill(0),
    quizWrong: false,
    practiceRecords: [],
    round: stage === "decision" ? 1 : 0,
    openedAt: stage === "decision" ? (opts.now ?? Date.now()) : 0,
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
      a.cutoff === b.cutoff &&
      a.acceptedIds.length === b.acceptedIds.length &&
      a.acceptedIds.every((id, i) => id === b.acceptedIds[i])
    );
  }
  return true;
}

function evaluateCutoff(
  market: ReturnType<typeof getBankMarket>,
  event: { cutoff?: CutoffChoice; acceptedIds: string[] },
) {
  const choice = event.cutoff;
  if (choice === undefined || event.acceptedIds.length || !market.histogram)
    throw new ProtocolError("Invalid score cutoff");
  let excludedCount = market.m ?? market.n;
  let payoff = 0;
  let matchedId: string | null = null;
  if (choice !== REJECT_ALL) {
    const index = SCORE_CUTOFFS.indexOf(choice);
    if (index < 0) throw new ProtocolError("Invalid score cutoff");
    excludedCount = market.histogram
      .slice(0, Math.max(0, choice - 1))
      .reduce((sum, count) => sum + count, 0);
    payoff = market.cfPayoffs[index];
    matchedId = market.cfMatchedIds[index];
  }
  return {
    excludedCount,
    truncated: choice !== 0,
    rankError: false,
    rankErrorLoss: 0,
    payoff,
    matchedId,
    monotonePayoffAtE: payoff,
  };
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
  pauses?: BreakTime[],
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
  const plan = runPlan(dataset, run);
  // A client already on the first activity can still submit its answer if
  // the stored run predates the retirement of the first-period briefing.
  if (run.stage === "rules_p1" && event.type !== "read_p1") {
    let stage: Stage = periodEntryStage(run, 1);
    if (stage === "intro_quiz_p1" && event.type === "quiz_p1")
      stage = "quiz_p1";
    if (stage === "intro_practice_p1" && event.type === "practice_submit")
      stage = "practice_p1";
    if (stage === "decision" && event.type === "start_block")
      stage = "block_intro";
    run = stage === "decision" ? openNextRound(run, now) : { ...run, stage };
  }
  const r: Run = { ...run, version: version + 1, lastEvent: event };
  const spec = getSequenceSpec(r.sequenceId, r.thresholdDesign, !!r.kp);
  const totalRounds = plan.length;
  const coreRounds = r.regularityExtension ? CORE_ROUNDS : totalRounds;
  const period1LastRound = plan.filter((p) => p.period === 1).length;

  switch (event.type) {
    case "start_activity":
      switch (run.stage) {
        case "extension_notice":
          return {
            ...r,
            stage: "block_intro",
            extensionNoticeMs: Math.max(
              0,
              now - run.openedAt - pauseTime(run.openedAt, pauses),
            ),
            openedAt: now,
          };
        case "intro_quiz_p1":
          return { ...r, stage: "quiz_p1" };
        case "intro_quiz_p2":
          return { ...r, stage: "quiz_p2" };
        case "intro_practice_p1":
          return { ...r, stage: "practice_p1", openedAt: now };
        case "intro_practice_p2":
          return { ...r, stage: "practice_p2", openedAt: now };
        case "intro_cutoff":
          if (r.kp) {
            if (r.quizEnabled) return { ...r, stage: "quiz_p1", openedAt: now };
            if (r.practiceEnabled) return { ...r, stage: "intro_practice_p1" };
            return openNextRound(r, now);
          }
          return { ...r, stage: "decision", openedAt: now };
        case "intro_payment":
          return { ...r, stage: "done" };
      }
      break;
    case "read_p1": {
      if (run.stage !== "rules_p1") break;
      const stage = periodEntryStage(r, 1);
      return stage === "decision"
        ? openNextRound(r, now)
        : { ...r, stage, openedAt: 0 };
    }

    case "quiz_p1": {
      if (run.stage !== "quiz_p1") break;
      const questions = getPeriod1Quiz({
        locale: "en",
        context: r.context,
        firstPeriodCount: firstPeriodQuizCount(r.quizErrors),
        totalRounds: coreRounds,
        baseYenPerPoint: r.baseYenPerPoint,
        periodFormat: spec.period1Format,
      });
      const idx = r.quizIndex;
      const q = questions[idx];
      if (!q) break;
      if (r.kp) {
        r.quizAttempts = [
          ...(r.quizAttempts ?? []),
          {
            question: idx + 1,
            attempt: r.quizErrors[idx] + 1,
            answer: event.answer,
            seconds:
              Math.max(0, now - r.openedAt - pauseTime(r.openedAt, pauses)) /
              1000,
          },
        ];
        r.openedAt = now;
      }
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
      if (r.practiceEnabled && !r.practiceFirst) {
        return { ...nextBase, stage: "intro_practice_p1", openedAt: 0 };
      }
      return openNextRound(nextBase, now);
    }

    case "practice_submit": {
      if (run.stage !== "practice_p1" && run.stage !== "practice_p2") break;
      const period: 1 | 2 = run.stage === "practice_p1" ? 1 : 2;
      const format = period === 1 ? spec.period1Format : spec.period2Format;
      if (r.kp) {
        const market = kpPractice(dataset, r)[r.practiceRecords.length];
        if (!market) break;
        const outcome = evaluateCutoff(market, event);
        const rec: PracticeRecord = {
          period: 1,
          format: "cutoff",
          marketId: r.practiceRecords.length ? "KP2" : "KP1",
          cutoff: event.cutoff,
          acceptedIds: [],
          declinedIds: [],
          ...outcome,
          cfPayoffs: market.cfPayoffs,
          moveCount: event.moveCount ?? 0,
          rtMs:
            event.rtMs ??
            Math.max(0, now - r.openedAt - pauseTime(r.openedAt, pauses)),
        };
        return {
          ...r,
          practiceRecords: [...r.practiceRecords, rec],
          stage: "practice_p1_result",
        };
      }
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
          : r.openedAt > 0
            ? Math.max(0, now - r.openedAt - pauseTime(r.openedAt, pauses))
            : 0;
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
      if (r.kp && r.practiceRecords.length === 1)
        return { ...r, stage: "practice_p1", openedAt: now };
      if (r.practiceFirst && r.quizEnabled) {
        return {
          ...r,
          stage:
            run.stage === "practice_p1_result"
              ? "intro_quiz_p1"
              : "intro_quiz_p2",
          quizIndex: 0,
          quizWrong: false,
          openedAt: 0,
        };
      }
      return openNextRound(r, now);
    }

    case "start_block": {
      if (run.stage !== "block_intro") break;
      if (r.round >= totalRounds) break;
      if (r.kp)
        r.introMs = Math.max(
          0,
          now - r.openedAt - pauseTime(r.openedAt, pauses),
        );
      return openNextRound(r, now);
    }

    case "submit_decision": {
      if (run.stage !== "decision") break;
      const entry = plan[r.round - 1];
      if (!entry) break;
      const market = getBankMarket(dataset, entry.marketId);
      let evalRes;
      if (entry.format === "cutoff") {
        evalRes = evaluateCutoff(market, event);
      } else {
        if (event.cutoff !== undefined)
          throw new ProtocolError("Unexpected score cutoff");
        validateFormatSubmission(
          market.candidates,
          entry.format,
          event.acceptedIds,
        );
        evalRes = evaluateSubmission(market, event.acceptedIds);
      }
      const acceptedSet = new Set(event.acceptedIds);
      const declinedIds = market.candidates
        .filter((c) => !acceptedSet.has(c.id))
        .map((c) => c.id);
      const log = sanitizeActionLog(event.actionLog);
      const serverRtMs = Math.max(
        0,
        now - r.openedAt - pauseTime(r.openedAt, pauses),
      );
      const rtMs =
        typeof event.rtMs === "number" &&
        Number.isFinite(event.rtMs) &&
        event.rtMs >= 0
          ? Math.round(event.rtMs)
          : serverRtMs;
      const thresholdMs = (r.softPromptSec ?? DEFAULT_SOFT_PROMPT_SEC) * 1000;
      const over90s = rtMs >= thresholdMs;
      const yenPerPoint =
        r.regularityExtension && entry.round > CORE_ROUNDS
          ? null
          : r.baseYenPerPoint * entry.multiplier;

      const record: RoundRecord = {
        ...(entry.format === "cutoff" ? { cutoff: event.cutoff } : {}),
        ...(r.kp && {
          introMs: entry.roundInBlock === 1 ? r.introMs : undefined,
          candidateCount: market.candidateCount,
          timedOut: r.softPromptSec != null && over90s,
        }),
        round: entry.round,
        period: entry.period,
        blockIndex: entry.blockIndex,
        roundInBlock: entry.roundInBlock,
        format: entry.format,
        marketType: entry.marketType,
        n: market.n,
        ...(market.m && { m: market.m }),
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
          (r.round === coreRounds ? randomInt(coreRounds) + 1 : null),
        ...(r.regularityExtension &&
          r.round === totalRounds && {
            paidRoundExt:
              CORE_ROUNDS + 1 + randomInt(extraRounds(r.regularityExtension)),
          }),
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
          resultViewedMs: Math.max(
            0,
            now - last.submittedAt - pauseTime(last.submittedAt, pauses),
          ),
        };
      }
      const updated = { ...r, records };
      if (updated.regularityExtension && updated.round === CORE_ROUNDS) {
        return { ...updated, stage: "extension_notice", openedAt: now };
      }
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
      return openNextRound(updated, now);
    }

    case "read_p2": {
      if (run.stage !== "rules_p2") break;
      const stage = periodEntryStage(r, 2);
      if (stage === "decision") return openNextRound(r, now);
      return {
        ...r,
        stage,
        quizIndex: 0,
        quizWrong: false,
        openedAt: stage === "practice_p2" ? now : 0,
      };
    }

    case "quiz_p2": {
      if (run.stage !== "quiz_p2") break;
      const questions = getPeriod2Quiz({
        secondPeriodCount: secondPeriodQuizCount(r.quizErrors),
        locale: "en",
        context: r.context,
        firstPeriodCount: firstPeriodQuizCount(r.quizErrors),
        totalRounds,
        baseYenPerPoint: r.baseYenPerPoint,
        periodFormat: spec.period2Format,
      });
      const idx = r.quizIndex;
      const q = questions[idx];
      if (!q) break;
      const errorSlot = q.id - 1;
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
      if (r.practiceEnabled && !r.practiceFirst) {
        return { ...nextBase, stage: "intro_practice_p2", openedAt: 0 };
      }
      return openNextRound(nextBase, now);
    }
  }

  throw new ProtocolError("Invalid stage or choice");
}

export function hasCompletedDecisions(r: Run) {
  return (
    r.records.length ===
    getScheduleCounts(r.schedule, Boolean(r.thresholdDesign), !!r.kp)
      .totalRounds +
      extraRounds(r.regularityExtension)
  );
}

function runPeriod(r: Run): 1 | 2 {
  if (r.regularityExtension) return 1;
  if (r.stage.includes("_p1")) return 1;
  if (r.stage.includes("_p2")) return 2;
  const counts = getScheduleCounts(
    r.schedule,
    Boolean(r.thresholdDesign),
    !!r.kp,
  );
  const firstRounds =
    r.formatOrder === "T_first" ? counts.tPeriodRounds : counts.lPeriodRounds;
  return r.round + (r.stage === "block_intro" ? 1 : 0) > firstRounds ? 2 : 1;
}

type QuizProgressState = Pick<
  Run,
  "quizEnabled" | "practiceFirst" | "stage" | "quizIndex" | "quizErrors"
>;

function passedQuizQuestions(r: QuizProgressState, period: 1 | 2) {
  if (!r.quizEnabled) return 0;
  const firstCount = firstPeriodQuizCount(r.quizErrors);
  const offset = period === 1 ? 0 : firstCount;
  if (
    r.stage === "rules_p1" ||
    r.stage === "rules_p2" ||
    r.stage === "intro_cutoff" ||
    r.stage === "intro_quiz_p1" ||
    r.stage === "intro_quiz_p2" ||
    (r.practiceFirst && r.stage.includes("practice"))
  )
    return offset;
  if (r.stage === "quiz_p1" || r.stage === "quiz_p2")
    return offset + r.quizIndex;
  return period === 1
    ? firstCount
    : firstCount + secondPeriodQuizCount(r.quizErrors);
}

// An incorrect attempt counts as answered, but does not complete a question.
export function quizProgress(r: QuizProgressState, period: 1 | 2) {
  const passed = passedQuizQuestions(r, period);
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
  const extension =
    r.regularityExtension && r.paidRoundExt != null
      ? r.records.find((rec) => rec.round === r.paidRoundExt)
      : undefined;
  const paidPoints = paidRec ? paidRec.payoff : 0;
  const yenPerPoint = paidRec?.yenPerPoint ?? r.baseYenPerPoint;
  const bonus = matchingBonus(paidPoints, yenPerPoint, r.paymentPlan);
  const totalQuizQuestions = r.quizEnabled ? r.quizErrors.length : 0;
  const quiz = quizProgress(r, runPeriod(r));
  return {
    ...(extension && {
      extensionDraw: { round: extension.round, points: extension.payoff },
    }),
    paidRound: r.paidRound,
    paidPeriod: paidRec?.period ?? null,
    paidMarketType: paidRec?.marketType ?? null,
    paidFormat: paidRec?.format ?? null,
    paidMatchedId: paidRec?.matchedId ?? null,
    paidPoints,
    paidMultiplier: paidRec?.multiplier ?? 1,
    yenPerPoint,
    ...bonus,
    totalQuizQuestions,
    ...quiz,
    exclude3PlusErrors: quiz.quizErrorsTotal >= 3,
  };
}

function referenceFeedback(
  candidates: readonly CandidateCard[],
  record: Pick<
    RoundRecord,
    "cutoff" | "acceptedIds" | "excludedCount" | "cfPayoffs"
  >,
) {
  let selectedReferenceIndex: number | null = null;
  if (typeof record.cutoff === "number") {
    selectedReferenceIndex = SCORE_CUTOFFS.indexOf(record.cutoff);
  } else if (
    record.cutoff === undefined &&
    matchesReferenceList(candidates, record.acceptedIds)
  ) {
    selectedReferenceIndex = record.excludedCount;
  }
  return { cfPayoffs: record.cfPayoffs, selectedReferenceIndex };
}

/**
 * Participant-safe projection of `Run`.
 * Never reveals paidRound (until the last submission), bankId, sequenceId, seeds, or future markets,
 * and never exposes cumulative points during active rounds (Proposal §5.3).
 */
export function participantState(dataset: BankDataset, r: Run) {
  const plan = runPlan(dataset, r);
  if (r.stage === "rules_p1") {
    const stage = periodEntryStage(r, 1);
    r = stage === "decision" ? openNextRound(r, 0) : { ...r, stage };
  }
  const spec = getSequenceSpec(r.sequenceId, r.thresholdDesign, !!r.kp);
  const inExtension = r.regularityExtension && isExtensionStage(r);
  const totalRounds = plan.length;
  const period1Rounds = r.regularityExtension
    ? totalRounds
    : plan.filter((p) => p.period === 1).length;
  const period2Rounds = totalRounds - period1Rounds;

  const currentPeriod = runPeriod(r);
  const periodFormat =
    currentPeriod === 1 ? spec.period1Format : spec.period2Format;

  // Practice payload
  let practice: {
    period: 1 | 2;
    format: "T" | "L" | "cutoff";
    histogram?: number[];
    practiceIndex: number;
    n: number;
    k: number;
    candidates: { id: string; value: number }[];
    result: {
      cutoff?: CutoffChoice;
      candidateCount?: number;
      acceptedIds: string[];
      declinedIds: string[];
      excludedCount: number;
      rankError: boolean;
      cfPayoffs: number[];
      selectedReferenceIndex: number | null;
      matchedId: string | null;
      payoff: number;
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
    const practiceIndex = r.kp
      ? r.practiceRecords.length + Number(!r.stage.endsWith("_result"))
      : pPeriod;
    const pMarket = r.kp
      ? kpPractice(dataset, r)[practiceIndex - 1]
      : getPracticeMarket(dataset, pPeriod);
    const display = getDisplayCandidates(pMarket, pFormat);
    const lastPractice = [...r.practiceRecords]
      .reverse()
      .find((rec) => rec.period === pPeriod);
    practice = {
      period: pPeriod,
      format: r.kp ? "cutoff" : pFormat,
      practiceIndex,
      histogram: pMarket.histogram,
      n: pMarket.n,
      k: pMarket.k,
      candidates: display.map((c) => ({ id: c.id, value: c.value })),
      result:
        (r.stage === "practice_p1_result" ||
          r.stage === "practice_p2_result") &&
        lastPractice
          ? {
              cutoff: lastPractice.cutoff,
              candidateCount: pMarket.candidateCount,
              acceptedIds: lastPractice.acceptedIds,
              declinedIds: lastPractice.declinedIds,
              excludedCount: lastPractice.excludedCount,
              rankError: lastPractice.rankError,
              ...referenceFeedback(pMarket.candidates, lastPractice),
              matchedId: lastPractice.matchedId,
              payoff: lastPractice.payoff,
            }
          : null,
    };
  }

  // Active decision payload
  let decision: {
    round: number;
    period: 1 | 2;
    blockIndex: number;
    roundInBlock: number;
    blockSize: number;
    format: ReportFormat;
    marketType: MarketType;
    m?: number;
    n: number;
    k: number;
    multiplier: 1 | 3;
    yenPerPoint?: number;
    histogram?: number[];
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
      ...(inExtension && { m: market.m ?? market.n }),
      k: market.k,
      multiplier: entry.multiplier,
      yenPerPoint: inExtension
        ? undefined
        : r.baseYenPerPoint * entry.multiplier,
      ...(entry.format === "cutoff" ? { histogram: market.histogram } : {}),
      candidates: display.map((c) => ({ id: c.id, value: c.value })),
    };
  }

  // Completed round feedback is based on the submitted list and this round’s recorded market.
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
          ...(lastRec.format === "cutoff" &&
            lastRec.k < lastRec.n && {
              candidateCount: resultMarket.candidateCount,
            }),
          n: lastRec.n,
          k: lastRec.k,
          multiplier: lastRec.multiplier,
          yenPerPoint: lastRec.yenPerPoint,
          candidates: resultMarket.candidates.map((c) => ({
            id: c.id,
            value: c.value,
          })),
          cutoff: lastRec.cutoff,
          acceptedIds: lastRec.acceptedIds,
          declinedIds: lastRec.declinedIds,
          excludedCount: lastRec.excludedCount,
          rankError: lastRec.rankError,
          ...referenceFeedback(resultMarket.candidates, lastRec),
          matchedId: lastRec.matchedId,
          payoff: lastRec.payoff,
        }
      : null;

  return {
    protocolVersion: 3 as const,
    kp: r.kp,
    block:
      r.kp && r.stage === "block_intro"
        ? (() => {
            const { n, m, k } = getBankMarket(dataset, plan[r.round].marketId);
            return { n, ...(m && { m }), k, index: plan[r.round].blockIndex };
          })()
        : null,
    stage: r.stage,
    openedAt: r.openedAt,
    version: r.version,
    schedule: r.schedule,
    context: r.context,
    baseYenPerPoint: r.baseYenPerPoint,
    softPromptSec: r.softPromptSec,
    quizEnabled: r.quizEnabled,
    practiceEnabled: r.practiceEnabled,
    practiceFirst: r.practiceFirst,
    period: currentPeriod,
    periodFormat,
    period1Format: spec.period1Format,
    period2Format: spec.period2Format,
    round: r.round,
    totalRounds,
    period1Rounds,
    period2Rounds,
    completed: r.records.length,
    taskProgress: inExtension
      ? {
          completed: r.records.length - CORE_ROUNDS,
          total: extraRounds(r.regularityExtension),
        }
      : {
          completed:
            passedQuizQuestions(r, currentPeriod) +
            r.practiceRecords.length +
            r.records.length,
          total:
            (r.quizEnabled ? r.quizErrors.length : 0) +
            (r.practiceEnabled ? 2 : 0) +
            (r.regularityExtension ? CORE_ROUNDS : totalRounds),
        },
    quizIndex: r.quizIndex,
    firstPeriodQuizCount: firstPeriodQuizCount(r.quizErrors),
    quizCount:
      currentPeriod === 2
        ? secondPeriodQuizCount(r.quizErrors)
        : firstPeriodQuizCount(r.quizErrors),
    quizWrong: r.quizWrong,
    practice,
    decision,
    result,
    ...(hasCompletedDecisions(r) ? { summary: computeFinalSummary(r) } : {}),
  };
}

export type ParticipantState = ReturnType<typeof participantState>;

// Keep the full summary in the saved view for teacher progress and exports.
function isExtensionStage({ round, stage }: { round: number; stage: Stage }) {
  return (
    round > CORE_ROUNDS ||
    stage === "extension_notice" ||
    (stage === "block_intro" && round === CORE_ROUNDS)
  );
}

// Only the participant response (including re-entry and demo) is filtered.
export function studentPresentation(
  state: ParticipantState,
  showPayment: boolean,
): ParticipantState {
  const result = { ...state };
  // Keep the registered task count, quiz and progress unchanged through result 36.
  if (state.kp && state.totalRounds > CORE_ROUNDS && !isExtensionStage(state)) {
    result.totalRounds = CORE_ROUNDS;
    result.period1Rounds = CORE_ROUNDS;
  }
  if (!showPayment) delete result.summary;
  // Rooms saved on the previous payment prompt resume on the final screen.
  if (result.stage === "intro_payment") result.stage = "done";
  return result;
}

export type Progress = {
  demoSummary?: ReturnType<typeof computeFinalSummary>;
  paidPoints?: number | null;
  paidRound?: number | null;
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
  controls?: import("../control").Controls;
  serverNow?: number;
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
