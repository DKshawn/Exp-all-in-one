import { csv } from "@/experiments/double-auction/lib/csv";
import {
  PRIORITY,
  TRUE_RANKS,
  type MarketResult,
  type Mechanism,
  type Ranking,
} from "./engine";
export type ExportSeat = {
  market: number;
  mechanism: Mechanism;
  applicant: number;
  nickname: string | null;
  report: Ranking | null;
  submitted_at: string | Date | null;
  result: MarketResult | null;
};
export function resultsCsv(code: string, seats: readonly ExportSeat[]) {
  const headers = [
    "room",
    "market",
    "mechanism",
    "applicant",
    "nickname",
    "true_order",
    "reported_order",
    "truthful",
    "submitted_utc",
    "company",
    "points",
    "all_truthful_company",
    "own_truthful_points",
    "own_best_points",
    "market_total",
    "blocking_pairs",
    "pareto_efficient",
    "priority_A",
    "priority_B",
    "priority_C",
  ];
  return csv([
    headers,
    ...seats.map((s) => {
      const row = s.result?.rows[s.applicant - 1],
        truth = TRUE_RANKS[s.applicant - 1].join("");
      return [
        code,
        s.market,
        s.mechanism,
        s.applicant,
        s.nickname,
        truth,
        s.report?.join(""),
        s.report ? s.report.join("") === truth : null,
        s.submitted_at ? new Date(s.submitted_at).toISOString() : null,
        row?.company,
        row?.points,
        row?.honestCompany,
        row?.truthfulPoints,
        row?.bestPoints,
        s.result?.total,
        s.result?.blocking.length,
        s.result?.efficient,
        ...[PRIORITY.A, PRIORITY.B, PRIORITY.C].map((order) => order.join(">")),
      ];
    }),
  ]);
}
