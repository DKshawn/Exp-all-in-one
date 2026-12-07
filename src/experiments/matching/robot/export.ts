import { csv } from "@/experiments/double-auction/lib/csv";
import {
  applicantCount,
  DEFAULT_MARKET_PARAMETERS,
  KEEPS,
  score,
} from "./market";
import { structureAt, type Run } from "./protocol";
export function robotCsv(
  code: string,
  seats: { market: number; nickname: string; robot_state: Run }[],
  human = seats.some((seat) => seat.robot_state.company),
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
    ...(human
      ? [
          "company_mode",
          "market_group",
          "firm_id",
          "target_group_size",
          "matched_applicant_id",
        ]
      : []),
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
      r.company ? "human-firms-da-v1" : "robot-da-v1",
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
        ...company(row.applicantId ?? null),
      ]);
    if (r.pending || !r.records.length) {
      const cells: unknown[] = Array(headers.indexOf("total_rounds")).fill(
        null,
      );
      cells.splice(0, prefix.length, ...prefix);
      const structure = r.pending ? structureAt(r, r.round) : null;
      if (r.pending) {
        const keep = r.pending.keep;
        for (const [key, value] of Object.entries({
          round: r.round,
          structure,
          seed: r.seeds[r.round - 1],
          L: r.L,
          keep_pct: keep,
          cutoff: Math.ceil((r.L * (keep ?? 100)) / 100),
          eligible_for_choice_analysis: r.L > 0,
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
      ]);
    }
  }
  return csv(rows);
}
