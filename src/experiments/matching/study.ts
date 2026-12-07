import { csv } from "@/experiments/double-auction/lib/csv";
import {
  companyIndex,
  prioritiesFor,
  type Design,
  type Ranking,
} from "./design";
import { type Mechanism, type StudyRoundResult } from "./engine";

export const CONDITIONS = ["own", "firms", "peers"] as const;
export type Condition = (typeof CONDITIONS)[number];
export const ORDERS = [
  ["boston", "da", "ttc"],
  ["da", "ttc", "boston"],
  ["ttc", "boston", "da"],
  ["boston", "ttc", "da"],
  ["ttc", "da", "boston"],
  ["da", "boston", "ttc"],
] as const;
export type Study = { condition: Condition; order: number; round: number };
export const defaultStudy = (): Study => ({
  condition: "own",
  order: 0,
  round: 1,
});
export type RoundRecord = { report: Ranking; submittedAt: string | null };
export type History = Partial<Record<Mechanism, RoundRecord>>;
export type Grades = Partial<Record<Mechanism, StudyRoundResult>>;
export const methodFor = (study: Study) => ORDERS[study.order][study.round - 1];
export const excellent = (column: number, count: number) =>
  column < Math.ceil(count / 4);
const tierCache = new WeakMap<Design, Design>();
export function tieredDesign(base: Design): Design {
  const cached = tierCache.get(base);
  if (cached) return cached;
  const n = base.companies.length;
  const payoffs = base.truth.map((order) => {
    const row: number[] = [];
    order.forEach((id, rank) => {
      const col = companyIndex(id);
      row[col] = 2 * (n - rank) + (excellent(col, n) ? 3 : 0);
    });
    return row;
  });
  const truth = payoffs.map((row) =>
    base.companies
      .map((c) => c.id)
      .sort((a, b) => row[companyIndex(b)] - row[companyIndex(a)]),
  );
  const design = { ...base, truth, payoffs };
  tierCache.set(base, design);
  return design;
}
export function studyMatrix(
  design: Design,
  condition: Condition,
  lottery: number[],
) {
  if (condition === "own") return undefined;
  if (condition === "peers") return design.payoffs;
  const rows: number[][] = design.truth.map(() => []);
  prioritiesFor(design, lottery).forEach((list, col) =>
    list.forEach((id, rank) => {
      rows[id - 1][col] = rank + 1;
    }),
  );
  return rows;
}
export function reportMeasures(truth: Ranking, report: Ranking) {
  const chosen = new Set(report);
  const inOrder = truth
    .filter((id) => chosen.has(id))
    .every((id, index) => id === report[index]);
  return {
    fullTruth: inOrder && report.length === truth.length,
    inOrder,
    firstTruth: report[0] === truth[0],
  };
}
export type StudyExportGroup = {
  market: number;
  role_order: number[];
  published_lottery: number[];
  grades: Grades;
  seats: {
    applicant: number;
    nickname: string | null;
    is_bot: boolean;
    history: History;
  }[];
};
export function studyCsv(
  code: string,
  study: Study,
  base: Design,
  groups: StudyExportGroup[],
) {
  const rows: unknown[][] = [
    [
      "room",
      "market",
      "applicant",
      "role_id",
      "nickname",
      "seat_type",
      "market_size",
      "company_count",
      "round",
      "algorithm",
      "information_condition",
      "companies",
      "company_types",
      "capacities",
      "payoffs",
      "priority_company",
      "common_lottery",
      "true_ranking",
      "reported_ranking",
      "submitted_at",
      "reported_length",
      "first_choice",
      "first_choice_truthful",
      "full_truthful",
      "chosen_in_truthful_order",
      "hire",
      "points",
      "blocking_pairs",
      "pareto_efficient",
    ],
  ];
  const priorityCompany = new Map<number, string>();
  for (const company of base.companies)
    for (const role of company.priorityGroup)
      priorityCompany.set(role, company.id);
  const types = base.companies
    .map((_, i) =>
      excellent(i, base.companies.length) ? "excellent" : "regular",
    )
    .join(">");
  const ids = base.companies.map((c) => c.id).join(">");
  const quotas = base.companies.map((c) => c.capacity).join(">");
  for (const g of groups) {
    const lottery = g.published_lottery.join(">");
    for (const seat of g.seats) {
      const role = g.role_order[seat.applicant - 1],
        truth = base.truth[role - 1];
      for (const [i, algorithm] of ORDERS[study.order].entries()) {
        if (i + 1 > study.round) break;
        const submission = seat.history[algorithm],
          result = g.grades[algorithm]?.rows[seat.applicant - 1];
        const report = submission?.report,
          measures = report && reportMeasures(truth, report);
        rows.push([
          code,
          g.market,
          seat.applicant,
          role,
          seat.nickname,
          seat.is_bot ? "robot" : "human",
          base.truth.length,
          base.companies.length,
          i + 1,
          algorithm,
          study.condition,
          ids,
          types,
          quotas,
          base.payoffs[role - 1].join(">"),
          priorityCompany.get(role),
          seat.applicant === 1 ? lottery : null,
          truth.join(">"),
          report?.join(">"),
          submission?.submittedAt,
          report?.length,
          report?.[0],
          measures?.firstTruth,
          measures?.fullTruth,
          measures?.inOrder,
          result ? (result.company ?? "unmatched") : null,
          result?.points,
          g.grades[algorithm]?.blockingCount,
          g.grades[algorithm]?.efficient,
        ]);
      }
    }
  }
  return csv(rows);
}
