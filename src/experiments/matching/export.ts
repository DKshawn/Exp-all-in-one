import { idHeader } from "@/lib/entry-fields";
import { csv } from "@/experiments/double-auction/lib/csv";
import {
  assignRoles,
  designFor,
  type Design,
  prioritiesFor,
  type Profile,
  type Ranking,
} from "./design";
import { MECHANISMS } from "./engine";
import type { Market } from "./model";
import { DEFAULT_INFORMATION, type InformationLevel } from "./information";
export type ExportSeat = {
  role_order?: readonly number[] | null;
  published_lottery?: number[] | null;
  market: number;
  mechanism: Market["mechanism"];
  applicant: number;
  student_id?: string | null;
  nickname: string | null;
  is_bot?: boolean;
  report: Ranking | null;
  submitted_at: string | Date | null;
  result: Market["result"];
};

export function resultsCsv(
  code: string,
  seats: readonly ExportSeat[],
  profile: Profile,
  byAttendance = false,
  companyCount?: number,
  groupSize?: number,
  informationLevel: InformationLevel = DEFAULT_INFORMATION,
  parallel = seats.some((s) => s.mechanism === "all"),
) {
  const base = designFor(profile, companyCount, groupSize),
    companies = base.companies;
  const groupDesigns = new Map<number, Design>();
  const hasAssignedRoles = seats.some((seat) => seat.role_order != null);
  const separator = companies.length > 26 ? ">" : "";
  const quota = companies.map((c) => c.id + "=" + c.capacity).join(" ");
  const botCounts = new Map<number, number>();
  if (byAttendance)
    for (const seat of seats)
      if (seat.is_bot)
        botCounts.set(seat.market, (botCounts.get(seat.market) ?? 0) + 1);
  const resultFields = [
    "company",
    "points",
    "all_truthful_company",
    "own_truthful_points",
    "own_best_points",
    "market_total",
    "blocking_pairs",
    "pareto_efficient",
  ];
  const headers = [
    "room",
    "market",
    ...(parallel ? [] : ["mechanism"]),
    "applicant",
    "nickname",
    "true_order",
    "reported_order",
    "truthful",
    "submitted_utc",
    ...(parallel
      ? MECHANISMS.flatMap((m) => resultFields.map((field) => m + "_" + field))
      : resultFields),
    ...companies.map((c) => "priority_" + c.id),
    "profile",
    "market_size",
    "quotas",
    "priority_company",
    "lottery",
    ...companies.map((c) => "points_" + c.id),
    "reported_length",
    "company_count",
    ...(byAttendance ? ["seat_type", "group_bots"] : []),
    "information_level",
    ...(hasAssignedRoles ? ["role_id"] : []),
    idHeader(seats.find((s) => s.student_id)?.student_id),
  ];
  return csv([
    headers,
    ...seats.map((s) => {
      let d = groupDesigns.get(s.market);
      if (!d) {
        d = assignRoles(base, s.role_order);
        groupDesigns.set(s.market, d);
      }
      const truth = d.truth[s.applicant - 1].join(separator);
      const saved = s.result;
      const row = saved?.rows[s.applicant - 1];
      const single = row && "company" in row ? row : undefined;
      const singleGroup = saved && "blocking" in saved ? saved : undefined;
      const fields = parallel
        ? MECHANISMS.flatMap((m) => {
            const outcome =
              row && "outcomes" in row ? row.outcomes[m] : undefined;
            const group =
              saved && "summaries" in saved ? saved.summaries[m] : undefined;
            return [
              outcome?.company,
              outcome?.points,
              outcome?.honestCompany,
              outcome?.truthfulPoints,
              outcome?.bestPoints,
              group?.total,
              group?.blockingCount,
              group?.efficient,
            ];
          })
        : [
            single?.company,
            single?.points,
            single?.honestCompany,
            single?.truthfulPoints,
            single?.bestPoints,
            singleGroup?.total,
            singleGroup?.blocking.length,
            singleGroup?.efficient,
          ];
      const lottery = s.result?.lottery ?? s.published_lottery;
      const showPriority =
        profile === "practice" || (s.applicant === 1 && !!lottery);
      const orders = showPriority
        ? prioritiesFor(d, lottery ?? []).map((ids) => ids.join(">"))
        : companies.map(() => "");
      return [
        code,
        s.market,
        ...(parallel ? [] : [s.mechanism]),
        s.applicant,
        s.nickname,
        truth,
        s.report?.join(separator),
        s.report ? s.report.join(separator) === truth : null,
        s.submitted_at ? new Date(s.submitted_at).toISOString() : null,
        ...fields,
        ...orders,
        profile,
        d.truth.length,
        quota,
        profile === "formal" || s.role_order
          ? d.companies.find((c) => c.priorityGroup.includes(s.applicant))?.id
          : null,
        s.applicant === 1 ? lottery?.join(">") : null,
        ...d.payoffs[s.applicant - 1],
        s.report?.length,
        companies.length,
        ...(byAttendance
          ? [s.is_bot ? "robot" : "human", botCounts.get(s.market) ?? 0]
          : []),
        informationLevel,
        ...(hasAssignedRoles
          ? [s.role_order?.[s.applicant - 1] ?? s.applicant]
          : []),
        s.student_id,
      ];
    }),
  ]);
}
