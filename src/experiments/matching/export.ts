import { csv } from "@/experiments/double-auction/lib/csv";
import { designFor, prioritiesFor, type Profile, type Ranking } from "./design";
import type { MarketResult, Mechanism } from "./engine";
export type ExportSeat = {
  market: number;
  mechanism: Mechanism;
  applicant: number;
  nickname: string | null;
  is_bot?: boolean;
  report: Ranking | null;
  submitted_at: string | Date | null;
  result: MarketResult | null;
};

export function resultsCsv(
  code: string,
  seats: readonly ExportSeat[],
  profile: Profile,
  byAttendance = false,
) {
  const d = designFor(profile),
    companies = d.companies;
  const quota = companies.map((c) => c.id + "=" + c.capacity).join(" ");
  const botCounts = new Map<number, number>();
  if (byAttendance)
    for (const seat of seats)
      if (seat.is_bot)
        botCounts.set(seat.market, (botCounts.get(seat.market) ?? 0) + 1);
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
    ...companies.map((c) => "priority_" + c.id),
    "profile",
    "market_size",
    "quotas",
    "priority_company",
    "lottery",
    ...companies.map((c) => "points_" + c.id),
    "reported_length",
    ...(byAttendance ? ["seat_type", "group_bots"] : []),
  ];
  return csv([
    headers,
    ...seats.map((s) => {
      const row = s.result?.rows[s.applicant - 1],
        truth = d.truth[s.applicant - 1].join("");
      const lottery = s.result?.lottery;
      const showPriority =
        profile === "practice" || (s.applicant === 1 && !!lottery);
      const orders = showPriority
        ? prioritiesFor(d, lottery ?? []).map((ids) => ids.join(">"))
        : companies.map(() => "");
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
        ...orders,
        profile,
        d.truth.length,
        quota,
        profile === "formal"
          ? companies.find((c) => c.priorityGroup.includes(s.applicant))?.id
          : null,
        s.applicant === 1 ? lottery?.join(">") : null,
        ...d.payoffs[s.applicant - 1],
        s.report?.length,
        ...(byAttendance
          ? [s.is_bot ? "robot" : "human", botCounts.get(s.market) ?? 0]
          : []),
      ];
    }),
  ]);
}
