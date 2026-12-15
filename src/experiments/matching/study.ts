import { idHeader } from "@/lib/entry-fields";
import { csv } from "@/experiments/double-auction/lib/csv";
import { seededRandom } from "@/lib/seeded-random";
import {
  assignRoles,
  companyIndex,
  prioritiesFor,
  type Design,
  type Ranking,
} from "./design";
import { type Mechanism, type StudyRoundResult } from "./engine";
import {
  DEFAULT_ROUND_SECONDS,
  type AutoFill,
  type RoundClock,
} from "./round-clock";

export const CONDITIONS = ["own", "firms", "peers", "full"] as const;
export type Condition = (typeof CONDITIONS)[number];
export const ORDERS = [
  ["boston", "da", "ttc"],
  ["da", "ttc", "boston"],
  ["ttc", "boston", "da"],
  ["boston", "ttc", "da"],
  ["ttc", "da", "boston"],
  ["da", "boston", "ttc"],
] as const;
export const CURRENT_PAYOFF_SCALE = "integer-all-sizes";
export type Study = RoundClock & {
  condition: Condition;
  order: number;
  round: number;
  // Earlier seeded rooms used decimals above 15 companies, or at every size.
  payoffScale?: "integer" | typeof CURRENT_PAYOFF_SCALE;
  // Missing in rooms created with the original company-quality rule.
  preferenceVersion?: 2;
};
export const defaultStudy = (): Study => ({
  condition: "own",
  order: 0,
  round: 1,
  roundSeconds: DEFAULT_ROUND_SECONDS,
  payoffScale: CURRENT_PAYOFF_SCALE,
  preferenceVersion: 2,
});
export type RoundRecord = {
  report: Ranking;
  submittedAt: string | null;
  responseMs?: number;
  autoFill?: AutoFill;
};
export function studentRecord(
  study: Study,
  report: Ranking,
  now: number,
): RoundRecord {
  return {
    report,
    submittedAt: new Date(now).toISOString(),
    responseMs:
      study.startedAt === undefined
        ? undefined
        : Math.max(0, now - study.startedAt),
  };
}
export type History = Partial<Record<Mechanism, RoundRecord>>;
export type Grades = Partial<Record<Mechanism, StudyRoundResult>>;
export const methodFor = (study: Study) => ORDERS[study.order][study.round - 1];
export const topTierCount = (
  count: number,
  version: Study["preferenceVersion"],
) => (version === 2 ? Math.min(2, count) : Math.ceil(count / 4));

export function applicantStudy(study: Study, companyCount: number) {
  const { condition, order, round, payoffScale, preferenceVersion } = study;
  return {
    condition,
    order,
    round,
    roundSeconds: study.roundSeconds,
    deadlineAt: study.deadlineAt,
    forced: study.forced,
    payoffScale,
    topTierCount: topTierCount(companyCount, preferenceVersion),
  };
}
// Reconstruct rooms already running before fit draws were introduced.
function legacyTieredDesign(base: Design): Design {
  const n = base.companies.length;
  const payoffs = base.truth.map((order) => {
    const row: number[] = [];
    order.forEach((id, rank) => {
      const col = companyIndex(id);
      row[col] = 2 * (n - rank) + (col < topTierCount(n, undefined) ? 3 : 0);
    });
    return row;
  });
  const truth = payoffs.map((row) =>
    base.companies
      .map((c) => c.id)
      .sort((a, b) => row[companyIndex(b)] - row[companyIndex(a)]),
  );
  return { ...base, truth, payoffs };
}

const sevenRankPayoffs = [16, 13, 11, 9, 7, 5, 2];
function rankPayoffs(count: number, scale: Study["payoffScale"]): number[] {
  if (scale === CURRENT_PAYOFF_SCALE && count > 15) {
    return Array.from({ length: count }, (_, rank) => count + 1 - rank);
  }
  const payouts: number[] = [];
  for (let rank = 0; rank < count; rank++) {
    const position =
      (rank * (sevenRankPayoffs.length - 1)) / Math.max(1, count - 1);
    const left = Math.floor(position);
    const high = sevenRankPayoffs[left];
    const low = sevenRankPayoffs[Math.ceil(position)];
    const interpolated = high + (low - high) * (position - left);
    if (scale !== undefined && count <= 15) {
      // Leave one integer for each lower rank and keep the previous rank distinct.
      const maximum = rank === 0 ? 16 : payouts[rank - 1] - 1;
      payouts.push(
        Math.max(count - rank + 1, Math.min(maximum, Math.round(interpolated))),
      );
    } else {
      payouts.push(Math.round(100 * interpolated) / 100);
    }
  }
  return payouts;
}

function fitDesign(
  base: Design,
  seed: number,
  study: Pick<Study, "payoffScale" | "preferenceVersion">,
  roleOrder?: readonly number[] | null,
): Design {
  const random = seededRandom(seed);
  const count = base.companies.length;
  const legacyQuality = base.companies.map((_, col) =>
    col < topTierCount(count, undefined) ? 30 : 10,
  );
  const payouts = rankPayoffs(count, study.payoffScale);
  // Draw fit in canonical role order. Quality depends on the displayed seat.
  const seatByRole: number[] = [];
  roleOrder?.forEach((role, seat) => {
    seatByRole[role - 1] = seat + 1;
  });
  const truth: Ranking[] = [];
  const payoffs = base.truth.map((_, roleIndex) => {
    const applicant = seatByRole[roleIndex] ?? roleIndex + 1;
    let quality: readonly number[] = legacyQuality;
    if (study.preferenceVersion === 2)
      quality = applicant % 2 === 1 ? [40, 20] : [20, 40];
    const utilities = base.companies.map(
      (_, col) => (quality[col] ?? 10) + 40 * random(),
    );
    const columns = utilities
      .map((_, i) => i)
      .sort((a, b) => utilities[b] - utilities[a]);
    truth.push(columns.map((col) => base.companies[col].id));
    const row: number[] = [];
    columns.forEach((col, rank) => {
      row[col] = payouts[rank];
    });
    return row;
  });
  return { ...base, truth, payoffs };
}

const tierCache = new WeakMap<Design, Map<string, Design>>();
export function studyGroupDesign(
  base: Design,
  study: Pick<Study, "payoffScale" | "preferenceVersion"> | null,
  fitSeed: number | null,
  roleOrder?: readonly number[] | null,
): Design {
  if (!study) return assignRoles(base, roleOrder);
  let draws = tierCache.get(base);
  if (!draws) {
    draws = new Map();
    tierCache.set(base, draws);
  }
  const key = `${fitSeed}/${study.payoffScale ?? "decimal"}/${study.preferenceVersion ?? 1}/${roleOrder?.join(",") ?? ""}`;
  const cached = draws.get(key);
  if (cached) return cached;
  const design = assignRoles(
    fitSeed === null
      ? legacyTieredDesign(base)
      : fitDesign(base, fitSeed, study, roleOrder),
    roleOrder,
  );
  if (draws.size >= 8) draws.delete(draws.keys().next().value!);
  draws.set(key, design);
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
  return condition === "full" ? { firms: rows, peers: design.payoffs } : rows;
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

export function studySummary(
  markets: import("./model").Market[],
  design: Design,
  study: Study,
  method: Mechanism,
) {
  let students = 0,
    responses = 0,
    length = 0,
    truthful = 0,
    first = 0,
    points = 0,
    groups = 0,
    stable = 0;
  for (const g of markets) {
    const grade = g.grades?.[method];
    if (!grade) continue;
    groups++;
    if (!grade.blockingCount) stable++;
    const bots = new Set(g.bots);
    const truth = studyGroupDesign(
      design,
      study,
      g.fitSeed ?? null,
      g.roleOrder,
    ).truth;
    grade.rows.forEach((row, i) => {
      if (bots.has(i + 1)) return;
      students++;
      points += row.points;
      if (row.autoFill) return;
      responses++;
      const measures = reportMeasures(truth[i], row.report);
      length += row.report.length;
      truthful += Number(measures.fullTruth);
      first += Number(measures.firstTruth);
    });
  }
  return {
    students,
    responses,
    length,
    truthful,
    first,
    points,
    groups,
    stable,
  };
}
export type StudyExportGroup = {
  market: number;
  fit_seed: number | null;
  role_order: number[];
  published_lottery: number[];
  grades: Grades;
  seats: {
    applicant: number;
    student_id?: string | null;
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
      idHeader(
        groups
          .find((g) => g.seats.some((s) => s.student_id))
          ?.seats.find((s) => s.student_id)?.student_id,
      ),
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
      "submission_status",
      "auto_filled",
      "matching_points",
      "actual_points",
      "response_time",
      "group_timeout_count",
    ],
  ];
  const priorityCompany = new Map<number, string>();
  for (const company of base.companies)
    for (const role of company.priorityGroup)
      priorityCompany.set(role, company.id);
  const top = topTierCount(base.companies.length, study.preferenceVersion);
  const types = base.companies
    .map((_, i) => (i < top ? "excellent" : "regular"))
    .join(">");
  const ids = base.companies.map((c) => c.id).join(">");
  const quotas = base.companies.map((c) => c.capacity).join(">");
  for (const g of groups) {
    const design = studyGroupDesign(base, study, g.fit_seed, g.role_order);
    const lottery = g.published_lottery.join(">");
    const timeoutCounts = ORDERS[study.order].map(
      (method) =>
        g.seats.filter((seat) => seat.history[method]?.autoFill).length,
    );
    for (const seat of g.seats) {
      const role = g.role_order[seat.applicant - 1],
        truth = design.truth[seat.applicant - 1];
      for (const [i, algorithm] of ORDERS[study.order].entries()) {
        if (i + 1 > study.round) break;
        const submission = seat.history[algorithm],
          result = g.grades[algorithm]?.rows[seat.applicant - 1];
        const report = submission?.report,
          filled = submission?.autoFill,
          measures =
            report && !filled ? reportMeasures(truth, report) : undefined;
        rows.push([
          code,
          g.market,
          seat.applicant,
          role,
          seat.nickname,
          seat.student_id,
          seat.is_bot ? "robot" : "human",
          base.truth.length,
          base.companies.length,
          i + 1,
          algorithm,
          study.condition,
          ids,
          types,
          quotas,
          design.payoffs[seat.applicant - 1].join(">"),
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
          seat.is_bot
            ? "robot"
            : (filled ?? (submission ? "submitted" : "not_submitted")),
          !!filled,
          result?.matchingPoints ?? result?.points,
          seat.is_bot ? null : result?.points,
          submission?.responseMs === undefined
            ? null
            : submission.responseMs / 1000,
          timeoutCounts[i],
        ]);
      }
    }
  }
  return csv(rows);
}
