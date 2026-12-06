import { csv } from "@/experiments/double-auction/lib/csv";
import {
  applicantCount,
  DEFAULT_MARKET_PARAMETERS,
  KEEPS,
  score,
} from "./market";
import type { Run } from "./protocol";
export function robotCsv(
  code: string,
  seats: { market: number; nickname: string; robot_state: Run }[],
) {
  const headers = [
    "room",
    "participant",
    "nickname",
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
  ];
  const rows: unknown[][] = [headers];
  for (const { market, nickname, robot_state: r } of seats) {
    const parameters = r.marketParameters ?? DEFAULT_MARKET_PARAMETERS;
    const settings = [
      r.seeds.length,
      parameters.surplusPercent,
      parameters.listLength,
    ];
    const prefix = [
      code,
      market,
      nickname,
      "robot-da-v1",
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
    if (!r.records.length)
      rows.push([
        ...prefix,
        ...Array(headers.length - prefix.length - settings.length - 1).fill(
          null,
        ),
        ...settings,
        null,
      ]);
    for (const row of r.records)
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
        row.L > 0,
        row.truthRank,
        score(row.L, row.truthRank),
        row.vacancies,
        row.truthVacancies,
        row.proposerDistance,
        row.receiverDistance,
        new Date(row.openedAt).toISOString(),
        new Date(row.submittedAt).toISOString(),
        ...row.alternatives.map((rank) => score(row.L, rank)),
        ...settings,
        applicantCount(r.n, row.structure, parameters.surplusPercent),
      ]);
  }
  return csv(rows);
}
