import { idHeader } from "@/lib/entry-fields";
import { PERIOD1_QUIZ_COUNT, PERIOD2_QUIZ_COUNT } from "./tasks";
import { csv } from "@/experiments/double-auction/lib/csv";
import {
  CORE_ROUNDS,
  extensionOrder,
  type BankDataset,
  getBankMarket,
  getDisplayCandidates,
  getScheduleCounts,
} from "./bank";
import {
  hasCompletedDecisions,
  computeFinalSummary,
  isV3Run,
  type Run,
} from "./protocol";

export type ExportRobotSeat = {
  market: number;
  student_id?: string | null;
  nickname: string;
  robot_state: Run | Record<string, unknown>;
};

import { REJECT_ALL, SCORE_CUTOFFS } from "./market";
const CF_HEADERS = Array.from({ length: 11 }, (_, e) => `cf_payoff_${e}`);
export function robotCsv(
  dataset: BankDataset,
  code: string,
  seats: ExportRobotSeat[],
) {
  const { headers, rows } = robotExportRows(dataset, code, seats);
  return csv([headers, ...rows]);
}

export function robotExportRows(
  dataset: BankDataset,
  code: string,
  seats: ExportRobotSeat[],
) {
  const questionCount = seats.reduce(
    (count, { robot_state }) =>
      isV3Run(robot_state)
        ? Math.max(count, robot_state.quizErrors.length)
        : count,
    seats.some((s) => isV3Run(s.robot_state) && s.robot_state.kp)
      ? 6
      : PERIOD1_QUIZ_COUNT + PERIOD2_QUIZ_COUNT,
  );
  const quizHeaders = Array.from(
    { length: questionCount },
    (_, i) => `quiz_errors_q${i + 1}`,
  );
  const cutoffHeaders = seats.some(
    (s) => isV3Run(s.robot_state) && s.robot_state.thresholdDesign,
  )
    ? [
        "arrival_index",
        "intro_ms",
        "candidate_count",
        "timed_out",
        "quiz_attempts",
        "baseline_payoff",
        "gain",
        "score_cutoff",
        ...SCORE_CUTOFFS.map((c) => `cf_cutoff_${c}`),
        "cutoff_reject_all",
      ]
    : [];
  const withIds = seats.some((s) => s.student_id !== undefined);
  const extraHeaders = seats.some(
    ({ robot_state: s }) => isV3Run(s) && s.regularityExtension,
  )
    ? [
        "phase",
        "extension_order",
        "extension_block",
        "M",
        "paid_round_core",
        "paid_round_ext",
        "ext_notice_ms",
      ]
    : [];
  const headers = [
    "room",
    "participant",
    "nickname",
    ...(withIds ? [idHeader(seats.find((s) => s.student_id)?.student_id)] : []),
    "protocol",
    "context",
    "schedule",
    "sequence_id",
    "bank_id",
    "swap_halves",
    "format_order",
    "stage",
    "period",
    "round",
    "block_index",
    "round_in_block",
    "format",
    "market_type",
    "n",
    "k",
    "multiplier",
    "yen_per_point",
    "market_id",
    "seed",
    "seat",
    "candidate_values",
    "display_order",
    "submitted_ranking",
    "declined_ids",
    "excluded_count",
    "truncated",
    "rank_error",
    "rank_error_loss",
    "matched_id",
    "payoff",
    "monotone_payoff_at_e",
    ...CF_HEADERS,
    "move_count",
    "action_log",
    "rt_ms",
    "over_90s",
    "result_viewed_ms",
    ...quizHeaders,
    "total_quiz_errors",
    "quiz_first_try_correct",
    "exclude_3plus_errors",
    "paid_round",
    "selected_for_payment",
    "paid_yen",
    "opened_utc",
    "submitted_utc",
    "quiz_questions_answered",
    ...cutoffHeaders,
    "payment_plan",
    "raw_matching_yen",
    "matching_units",
    ...extraHeaders,
  ];

  const rows: unknown[][] = [];

  for (const { market, nickname, student_id, robot_state: raw } of seats) {
    if (!isV3Run(raw)) {
      // The server routes complete legacy records to their version-specific exporter.
      rows.push([
        code,
        market,
        nickname,
        ...(withIds ? [student_id] : []),
        "legacy-robot-pre-v3",
        ...Array(headers.length - (withIds ? 5 : 4)).fill(null),
      ]);
      continue;
    }

    const r = raw;
    const summary = computeFinalSummary(r);
    const settled = r.regularityExtension
      ? r.paidRound != null
      : hasCompletedDecisions(r);
    function extraCells(round = 0, block?: number, applicants?: number) {
      if (!extraHeaders.length) return [];
      const extra = round > CORE_ROUNDS;
      return [
        extra ? "extension" : "core",
        r.regularityExtension
          ? (r.extensionOrder ?? extensionOrder(r.sequenceId))
          : null,
        extra ? block : null,
        applicants ?? null,
        r.paidRound,
        r.paidRoundExt ?? null,
        r.extensionNoticeMs ?? null,
      ];
    }
    const payment = [
      r.paymentPlan ?? "legacy",
      settled ? summary.rawYen : null,
      settled ? summary.paymentUnits : null,
    ];
    const quizCols = quizHeaders.map((_, i) =>
      i < summary.quizQuestionsAnswered ? r.quizErrors[i] : null,
    );
    const prefix = [
      code,
      market,
      nickname,
      ...(withIds ? [student_id] : []),
      r.thresholdDesign
        ? `kojima-cutoff-${getScheduleCounts(r.schedule, true, !!r.kp).totalRounds}`
        : "kojima-list-effort-v3",
      r.context,
      r.schedule,
      r.sequenceId,
      r.bankId,
      r.kp ? null : r.swapHalves ? 1 : 0,
      r.kp ? "cutoff" : r.formatOrder,
      r.stage,
    ];
    const quizMeta = [
      ...quizCols,
      summary.quizErrorsTotal,
      summary.quizFirstTryCorrect,
      summary.exclude3PlusErrors ? 1 : 0,
      settled ? r.paidRound : null,
    ];

    if (!r.records.length) {
      rows.push([
        ...prefix,
        // 40 round-level + cf + telemetry columns before quizMeta
        ...Array(24 + 11 + 5).fill(null),
        ...quizMeta,
        null,
        settled ? summary.paidYen : null,
        null,
        null,
        summary.quizQuestionsAnswered,
        ...cutoffHeaders.map((name) =>
          name === "arrival_index"
            ? market - 1
            : name === "quiz_attempts"
              ? JSON.stringify(r.quizAttempts ?? [])
              : null,
        ),
        ...payment,
        ...extraCells(),
      ]);
      continue;
    }

    for (const rec of r.records) {
      const extra = r.regularityExtension && rec.round > CORE_ROUNDS;
      let candidateValues = "";
      let displayOrder = "";
      try {
        const mkt = getBankMarket(dataset, rec.marketId);
        candidateValues = mkt.candidates
          .map((c) => `${c.id}:${c.value}`)
          .join("|");
        displayOrder = getDisplayCandidates(mkt, rec.format)
          .map((c) => c.id)
          .join(">");
      } catch {
        // Fallback if custom market id
      }
      const cfCols = Array.from({ length: 11 }, (_, e) =>
        rec.format === "cutoff" ? null : (rec.cfPayoffs[e] ?? null),
      );
      rows.push([
        ...prefix,
        rec.period,
        rec.round,
        rec.blockIndex,
        rec.roundInBlock,
        rec.format,
        rec.marketType,
        rec.n,
        rec.k,
        rec.multiplier,
        rec.yenPerPoint,
        rec.marketId,
        rec.seed,
        rec.seat,
        candidateValues,
        displayOrder,
        rec.acceptedIds.join(">"),
        rec.declinedIds.join("|"),
        rec.excludedCount,
        rec.truncated ? 1 : 0,
        rec.rankError ? 1 : 0,
        rec.rankErrorLoss,
        rec.matchedId,
        rec.payoff,
        rec.format === "cutoff" ? null : rec.monotonePayoffAtE,
        ...cfCols,
        rec.moveCount,
        JSON.stringify(rec.actionLog),
        rec.rtMs,
        rec.over90s ? 1 : 0,
        rec.resultViewedMs ?? null,
        ...quizMeta,
        extra
          ? r.paidRoundExt
            ? Number(rec.round === r.paidRoundExt)
            : null
          : settled
            ? Number(rec.round === r.paidRound)
            : null,
        !extra && settled ? summary.paidYen : null,
        new Date(rec.openedAt).toISOString(),
        new Date(rec.submittedAt).toISOString(),
        summary.quizQuestionsAnswered,
        ...(rec.format === "cutoff"
          ? [
              market - 1,
              rec.introMs ?? null,
              rec.candidateCount ?? null,
              rec.timedOut == null ? null : Number(rec.timedOut),
              JSON.stringify(r.quizAttempts ?? []),
              rec.cfPayoffs[0],
              rec.payoff - rec.cfPayoffs[0],
              typeof rec.cutoff === "number" ? rec.cutoff : null,
              ...rec.cfPayoffs,
              Number(rec.cutoff === REJECT_ALL),
            ]
          : Array(cutoffHeaders.length).fill(null)),
        ...(extra ? [r.paymentPlan, null, null] : payment),
        ...extraCells(rec.round, rec.blockIndex, rec.m ?? rec.n),
      ]);
    }
  }

  return { headers, rows };
}
