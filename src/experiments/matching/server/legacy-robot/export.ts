import { robotBank } from "../robot-bank";
import { csv } from "@/experiments/double-auction/lib/csv";
import {
  robotExportRows,
  type ExportRobotSeat as StoredSeat,
} from "../../robot/export";
import {
  applicantCount,
  DEFAULT_MARKET_PARAMETERS,
  evaluateCompaniesExport,
  KEEPS,
  score,
  type CompanyExportEvaluation,
  type Keep,
  type MarketParameters,
  type Structure,
} from "./market";

type ScoringConfig = { mode: "all" } | { mode: "sample"; perStructure: number };
type RiskConfig = { mode: "eg6" | "binary" | "off"; scored: boolean };
type RoundRecord = {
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

export type LegacyRun = {
  protocolVersion?: 1 | 2;
  marketParameters?: MarketParameters;
  n: number;
  company?: { group: number; firm: number; target: number };
  pending?: { keep: Keep | null; submittedAt: number; timedOut?: boolean };
  feedback: boolean;
  scoring?: ScoringConfig;
  paidRounds?: number[];
  riskTask?: RiskConfig;
  riskOutcome?: string | null;
  riskPoints?: number;
  roundTimeLimitSec?: number | null;
  order: Structure[];
  seeds: number[];
  stage: string;
  attempts: number;
  quizErrors?: number[];
  practice: Keep | null;
  risk: string | null;
  round: number;
  L: number;
  openedAt: number;
  records: RoundRecord[];
};

type ExportRobotSeat = {
  market: number;
  student_id?: string | null;
  nickname: string;
  robot_state: LegacyRun;
};

function legacyExportRows(
  code: string,
  seats: ExportRobotSeat[],
  human = seats.some((seat) => seat.robot_state.company),
) {
  const withIds = seats.some((s) => s.student_id !== undefined);
  const headers = [
    "room",
    "participant",
    "nickname",
    ...(withIds ? ["student_id"] : []),
    "protocol",
    "N",
    "block_order",
    "rounds_per_block",
    "feedback",
    "stage",
    "quiz_attempts",
    "practice_keep",
    "risk_choice",
    "round",
    "structure",
    "seed",
    "L",
    "keep_pct",
    "cutoff",
    "rank",
    "points",
    "unmatched",
    "eligible_for_choice_analysis",
    "truth_rank",
    "truth_points",
    "vacant_firms",
    "truth_vacant_firms",
    "changed_firms_vs_proposer_optimal",
    "changed_firms_vs_receiver_optimal",
    "opened_utc",
    "submitted_utc",
    ...KEEPS.map((k) => "points_keep_" + k),
    "total_rounds",
    "surplus_percent",
    "firms_per_applicant",
    "applicant_count",
    ...(human
      ? [
          "company_mode",
          "market_group",
          "firm_id",
          "target_group_size",
          "matched_applicant_id",
        ]
      : []),
    "effective_keep_pct",
    "has_cutoff_variation",
    "timed_out",
    "result_viewed_ms",
    "core_diff_firms",
    "quiz_errors_detail",
    "scoring_mode",
    "sample_per_structure",
    "selected_for_payment",
    "risk_mode",
    "risk_scored",
    "risk_outcome",
    "risk_points",
    "final_payout_points",
    "round_time_limit_sec",
  ];

  // For human-firm groups whose live settlement deferred full counterfactuals,
  // recompute once per (group, round) deterministically from the saved seed
  // and submitted cutoffs.
  const humanRoundEvals = new Map<string, CompanyExportEvaluation[]>();
  if (human) {
    const grouped = new Map<string, ExportRobotSeat[]>();
    for (const seat of seats) {
      const group = seat.robot_state.company?.group;
      if (group == null) continue;
      for (const rec of seat.robot_state.records) {
        const key = `${group}:${rec.round}`;
        const list = grouped.get(key) ?? [];
        list.push(seat);
        grouped.set(key, list);
      }
    }
    for (const [key, groupSeats] of grouped) {
      const first = groupSeats[0].robot_state;
      const round = Number(key.split(":")[1]);
      if (groupSeats.length !== first.n) continue;
      const ordered = groupSeats
        .slice()
        .sort(
          (a, b) =>
            (a.robot_state.company?.firm ?? 0) -
            (b.robot_state.company?.firm ?? 0),
        );
      const records = ordered.map((s) =>
        s.robot_state.records.find((rec) => rec.round === round),
      );
      if (records.some((rec) => !rec)) continue;
      const sample = records[0]!;
      const needsEval = records.some(
        (rec) =>
          rec!.alternatives === undefined ||
          rec!.proposerDistance === undefined ||
          rec!.coreDiffFirms === undefined,
      );
      if (!needsEval) continue;
      const choices: (Keep | null)[] = records.map((rec) => rec!.keep);
      const parameters = first.marketParameters ?? DEFAULT_MARKET_PARAMETERS;
      humanRoundEvals.set(
        key,
        evaluateCompaniesExport(
          first.n,
          sample.structure,
          sample.seed,
          choices,
          parameters,
          first.n <= 200,
        ),
      );
    }
  }

  const rows: unknown[][] = [];
  for (const { market, nickname, student_id, robot_state: r } of seats) {
    const parameters = r.marketParameters ?? DEFAULT_MARKET_PARAMETERS;
    const protocolVersion = r.protocolVersion ?? 1;
    const scoring = r.scoring ?? { mode: "all" as const };
    const riskMode =
      r.riskTask?.mode ?? (protocolVersion === 1 ? "binary" : "eg6");
    const riskScored =
      riskMode !== "off" && (r.riskTask?.scored ?? protocolVersion === 2);
    const paidSet =
      scoring.mode === "sample" ? new Set(r.paidRounds ?? []) : null;
    const roundsPayout = r.records.reduce(
      (total, record) =>
        total + (!paidSet || paidSet.has(record.round) ? record.points : 0),
      0,
    );
    const settings = [
      r.seeds.length,
      parameters.surplusPercent,
      parameters.listLength,
    ];
    const protocolName = r.company
      ? protocolVersion === 2
        ? "human-firms-da-v2"
        : "human-firms-da-v1"
      : protocolVersion === 2
        ? "robot-da-v2"
        : "robot-da-v1";
    const prefix = [
      code,
      market,
      nickname,
      ...(withIds ? [student_id] : []),
      protocolName,
      r.n,
      r.order.join(">"),
      r.seeds.length % r.order.length === 0
        ? r.seeds.length / r.order.length
        : null,
      r.feedback,
      r.stage,
      r.attempts,
      r.practice,
      r.risk,
    ];
    const company = (applicantId: number | null) =>
      human
        ? [
            "human",
            r.company?.group,
            r.company?.firm,
            r.company?.target,
            applicantId,
          ]
        : [];
    const runMeta = [
      r.quizErrors ? r.quizErrors.join("|") : null,
      scoring.mode,
      scoring.mode === "sample"
        ? Math.max(1, Math.floor(scoring.perStructure || 1))
        : null,
    ];
    const riskMeta = [
      riskMode,
      riskScored,
      r.riskOutcome ?? null,
      riskScored ? (r.riskPoints ?? null) : 0,
      r.stage === "done"
        ? roundsPayout + (riskScored ? (r.riskPoints ?? 0) : 0)
        : null,
      r.roundTimeLimitSec ?? null,
    ];
    for (const row of r.records) {
      const groupEval =
        human && r.company
          ? humanRoundEvals.get(`${r.company.group}:${row.round}`)?.[
              r.company.firm - 1
            ]
          : undefined;
      const truthRank =
        row.truthRank !== undefined ? row.truthRank : groupEval?.truthRank;
      const alternatives = row.alternatives ?? groupEval?.alternatives;
      const truthVacancies = row.truthVacancies ?? groupEval?.truthVacancies;
      const proposerDistance =
        row.proposerDistance ?? groupEval?.proposerDistance ?? null;
      const receiverDistance =
        row.receiverDistance ?? groupEval?.receiverDistance ?? null;
      const coreDiffFirms =
        row.coreDiffFirms ?? groupEval?.coreDiffFirms ?? null;
      const effectiveKeepPct =
        row.L > 0 ? Number(((row.cutoff / row.L) * 100).toFixed(4)) : null;
      const hasVariation = row.L > 1;
      rows.push([
        ...prefix,
        row.round,
        row.structure,
        row.seed,
        row.L,
        row.keep,
        row.cutoff,
        row.rank,
        row.points,
        row.rank === null,
        hasVariation,
        truthRank === undefined ? null : truthRank,
        truthRank === undefined ? null : score(row.L, truthRank),
        row.vacancies,
        truthVacancies ?? null,
        proposerDistance,
        receiverDistance,
        new Date(row.openedAt).toISOString(),
        new Date(row.submittedAt).toISOString(),
        ...(alternatives
          ? alternatives.map((rank) => score(row.L, rank))
          : KEEPS.map(() => null)),
        ...settings,
        applicantCount(r.n, row.structure, parameters.surplusPercent),
        ...company(row.applicantId ?? null),
        effectiveKeepPct,
        hasVariation,
        Boolean(row.timedOut),
        row.resultViewedMs ?? null,
        coreDiffFirms,
        ...runMeta,
        paidSet ? paidSet.has(row.round) : true,
        ...riskMeta,
      ]);
    }
    if (r.pending || !r.records.length) {
      const cells: unknown[] = Array(headers.indexOf("total_rounds")).fill(
        null,
      );
      cells.splice(0, prefix.length, ...prefix);
      const structure = r.pending
        ? r.order[Math.floor(((r.round - 1) * r.order.length) / r.seeds.length)]
        : null;
      const pendingCutoff = r.pending
        ? Math.ceil((r.L * (r.pending.keep ?? 100)) / 100)
        : null;
      if (r.pending) {
        const keep = r.pending.keep;
        for (const [key, value] of Object.entries({
          round: r.round,
          structure,
          seed: r.seeds[r.round - 1],
          L: r.L,
          keep_pct: keep,
          cutoff: pendingCutoff,
          eligible_for_choice_analysis: r.L > 1,
          opened_utc: new Date(r.openedAt).toISOString(),
          submitted_utc: new Date(r.pending.submittedAt).toISOString(),
        }))
          cells[headers.indexOf(key)] = value;
      }
      rows.push([
        ...cells,
        ...settings,
        structure && applicantCount(r.n, structure, parameters.surplusPercent),
        ...company(null),
        r.pending && r.L > 0 && pendingCutoff !== null
          ? Number(((pendingCutoff / r.L) * 100).toFixed(4))
          : null,
        r.pending ? r.L > 1 : null,
        r.pending ? Boolean(r.pending.timedOut) : null,
        null,
        null,
        ...runMeta,
        r.pending ? (paidSet ? paidSet.has(r.round) : true) : null,
        ...riskMeta,
      ]);
    }
  }
  return { headers, rows };
}

// Old rooms retain their exact column names and order. Mixed rooms also keep
// columns unique to each protocol, using the saved run version for each seat.
export function classroomRobotCsv(
  code: string,
  seats: StoredSeat[],
  legacyRoom: boolean,
  human: boolean,
) {
  const legacy: ExportRobotSeat[] = [];
  const current: StoredSeat[] = [];
  for (const seat of seats) {
    const r = seat.robot_state;
    if (
      (r.protocolVersion == null ||
        r.protocolVersion === 1 ||
        r.protocolVersion === 2) &&
      Array.isArray(r.records) &&
      "order" in r &&
      Array.isArray(r.order) &&
      "seeds" in r &&
      Array.isArray(r.seeds)
    ) {
      legacy.push({ ...seat, robot_state: r as LegacyRun });
    } else {
      current.push(seat);
    }
  }
  if (!legacy.length && (current.length || !legacyRoom)) {
    const { headers, rows } = robotExportRows(robotBank, code, current);
    return csv([headers, ...rows]);
  }
  const old = legacyExportRows(code, legacy, human);
  if (!current.length) return csv([old.headers, ...old.rows]);
  const modern = robotExportRows(robotBank, code, current);
  const headers = [...new Set([...old.headers, ...modern.headers])];
  const rows: unknown[][] = [headers];
  for (const table of [old, modern]) {
    const indexes = headers.map((h) => table.headers.indexOf(h));
    for (const row of table.rows) rows.push(indexes.map((i) => row[i]));
  }
  return csv(rows);
}
