import type { AutoFill } from "./round-clock";
import {
  companyIndex,
  PRACTICE,
  isRanking,
  prioritiesFor,
  pointsFor,
  type Company,
  type Ranking,
  type Design,
} from "./design";
export type { Company, Ranking } from "./design";
export const MECHANISMS = ["boston", "da", "ttc"] as const;
export type Mechanism = (typeof MECHANISMS)[number];

function acceptance(
  design: Design,
  reports: readonly Ranking[],
  priorities: number[][],
  deferred: boolean,
): (Company | null)[] {
  const count = reports.length;
  const held = design.companies.map(() => [] as number[]);
  const next = Array<number>(count).fill(0);
  let rejected = Array.from({ length: count }, (_, i) => i + 1);
  while (rejected.length) {
    const pools = design.companies.map(() => new Set<number>());
    for (const id of rejected) {
      const report = reports[id - 1];
      if (next[id - 1] >= report.length) continue;
      const company = report[next[id - 1]++];
      pools[companyIndex(company)].add(id);
    }
    rejected = [];
    for (const [i, c] of design.companies.entries()) {
      const pool = pools[i];
      if (!pool.size) continue;
      const available = c.capacity - (deferred ? 0 : held[i].length);
      if (deferred) for (const id of held[i]) pool.add(id);
      const ranked = priorities[i].filter((id) => pool.has(id));
      const offers = ranked.slice(0, available);
      held[i] = deferred ? offers : held[i].concat(offers);
      rejected.push(...ranked.slice(available));
    }
  }
  const outcome = Array<Company | null>(count).fill(null);
  held.forEach((ids, i) => {
    for (const id of ids) outcome[id - 1] = design.companies[i].id;
  });
  return outcome;
}

function topTradingCycles(
  design: Design,
  reports: readonly Ranking[],
  priority: number[][],
): (Company | null)[] {
  const left = design.companies.map((c) => c.capacity);
  const ownerIndex = left.map(() => 0);
  const remaining = new Set(
    Array.from({ length: reports.length }, (_, i) => i + 1),
  );
  const outcome = Array<Company | null>(reports.length).fill(null);
  while (remaining.size) {
    const owners = left.map((n, i) => {
      if (!n) return undefined;
      while (!remaining.has(priority[i][ownerIndex[i]])) ownerIndex[i]++;
      return priority[i][ownerIndex[i]];
    });
    // Clear a single cycle. Other disjoint cycles survive unchanged. A company
    // contributes one job to this cycle and stays active until its quota is used.
    let id = remaining.values().next().value!;
    const path = new Map<number, Company>();
    while (!path.has(id)) {
      const company = reports[id - 1].find((c) => left[companyIndex(c)] > 0);
      if (company === undefined) {
        // This applicant exits unmatched. Recompute ownership before following another path.
        remaining.delete(id);
        break;
      }
      path.set(id, company);
      id = owners[companyIndex(company)]!;
    }
    if (!remaining.has(id)) continue;
    const first = id;
    do {
      const company = path.get(id)!,
        i = companyIndex(company);
      outcome[id - 1] = company;
      remaining.delete(id);
      left[i]--;
      id = owners[i]!;
    } while (id !== first);
  }
  return outcome;
}
function match(
  mechanism: Mechanism,
  reports: readonly Ranking[],
  design: Design,
  priority: number[][],
) {
  return mechanism === "ttc"
    ? topTradingCycles(design, reports, priority)
    : acceptance(design, reports, priority, mechanism === "da");
}
function validate(design: Design, reports: readonly Ranking[]) {
  if (
    reports.length !== design.truth.length ||
    !reports.every((r) => isRanking(r, design))
  )
    throw new Error("A valid ranking is required from every applicant");
}
export function allocate(
  mechanism: Mechanism,
  reports: readonly Ranking[],
  design = PRACTICE,
  lottery: readonly number[] = [],
) {
  validate(design, reports);
  return match(mechanism, reports, design, prioritiesFor(design, lottery));
}

// With strict preferences and a full market, a Pareto improvement exists
// exactly when applicants can trade jobs around a directed preference cycle.
function paretoEfficient(design: Design, allocation: (Company | null)[]) {
  // There is one job per applicant and all jobs have positive value in the induced preferences.
  // An unmatched applicant can take a vacant job without displacing anyone.
  if (!allocation.every((c) => c !== null)) return false;
  const edges = design.companies.map(() => new Set<Company>());
  allocation.forEach((current, i) => {
    const truth = design.truth[i];
    for (const better of truth.slice(0, truth.indexOf(current)))
      edges[companyIndex(current)].add(better);
  });
  const active = new Set<Company>(),
    done = new Set<Company>();
  function cyclic(c: Company): boolean {
    if (active.has(c)) return true;
    if (done.has(c)) return false;
    active.add(c);
    for (const next of edges[companyIndex(c)]) if (cyclic(next)) return true;
    active.delete(c);
    done.add(c);
    return false;
  }
  return !design.companies.some((c) => cyclic(c.id));
}
function* blockingPairs(
  design: Design,
  outcome: (Company | null)[],
  order: Map<number, number>[],
) {
  const worst = design.companies.map(() => -1);
  const vacancies = design.companies.map((c) => c.capacity);
  outcome.forEach((c, i) => {
    if (c === null) return;
    const col = companyIndex(c);
    vacancies[col]--;
    worst[col] = Math.max(worst[col], order[col].get(i + 1)!);
  });
  for (const [i, current] of outcome.entries()) {
    for (const company of design.truth[i]) {
      if (company === current) break;
      const col = companyIndex(company);
      if (vacancies[col] > 0 || order[col].get(i + 1)! < worst[col])
        yield { applicant: i + 1, company };
    }
  }
}

type AllocationResult = { hires: (Company | null)[]; stable: boolean };
type Comparison = Record<Mechanism, AllocationResult>;

function compareAllocations(
  actualMechanism: Mechanism,
  actual: AllocationResult,
  reports: readonly Ranking[],
  design: Design,
  priority: number[][],
  order: Map<number, number>[],
): Comparison {
  function run(mechanism: Mechanism) {
    if (mechanism === actualMechanism) return actual;
    const hires = match(mechanism, reports, design, priority);
    return { hires, stable: !!blockingPairs(design, hires, order).next().done };
  }
  return { boston: run("boston"), da: run("da"), ttc: run("ttc") };
}

function evaluateMechanism(
  mechanism: Mechanism,
  reports: readonly Ranking[],
  design: Design,
  priority: number[][],
  order: Map<number, number>[],
) {
  const outcome = match(mechanism, reports, design, priority);
  const honest = match(mechanism, design.truth, design, priority);
  const firstChoices =
    mechanism === "boston"
      ? design.companies.map((c) =>
          priority[companyIndex(c.id)].filter(
            (id) => reports[id - 1][0] === c.id,
          ),
        )
      : [];
  const rows = reports.map((report, i) => {
    const applicant = i + 1,
      truth = design.truth[i],
      truthful = truth.every((c, j) => c === report[j]);
    const truthfulCompany = truthful
      ? outcome[i]
      : match(
          mechanism,
          reports.map((r, j) => (i === j ? truth : r)),
          design,
          priority,
        )[i];
    const truthfulPoints = pointsFor(design, applicant, truthfulCompany);
    // Under Boston, any company attainable in a later round can also be won
    // in round one. DA and TTC are strategy-proof for applicants.
    const best =
      mechanism === "boston"
        ? truth.find((c) => {
            const col = companyIndex(c),
              rank = order[col].get(applicant)!;
            return (
              firstChoices[col].filter((id) => order[col].get(id)! < rank)
                .length < design.companies[col].capacity
            );
          })!
        : truthfulCompany;
    return {
      applicant,
      truth,
      report,
      truthful,
      company: outcome[i],
      points: pointsFor(design, applicant, outcome[i]),
      honestCompany: honest[i],
      truthfulPoints,
      bestPoints: pointsFor(design, applicant, best),
    };
  });
  return {
    rows,
    hires: outcome,
    efficient: paretoEfficient(design, outcome),
    total: rows.reduce((n, row) => n + Math.round(row.points * 10), 0) / 10,
  };
}

export function evaluate(
  mechanism: Mechanism,
  reports: readonly Ranking[],
  design = PRACTICE,
  lottery: readonly number[] = [],
) {
  validate(design, reports);
  const priority = prioritiesFor(design, lottery);
  const order = priority.map((list) => new Map(list.map((id, i) => [id, i])));
  const { hires, ...result } = evaluateMechanism(
    mechanism,
    reports,
    design,
    priority,
    order,
  );
  const blocking = [...blockingPairs(design, hires, order)];
  return {
    ...result,
    blocking,
    comparison: compareAllocations(
      mechanism,
      { hires, stable: !blocking.length },
      reports,
      design,
      priority,
      order,
    ),
    ...(design.profile === "formal" ? { lottery: [...lottery] } : {}),
  };
}
export function evaluateAll(
  reports: readonly Ranking[],
  design = PRACTICE,
  lottery: readonly number[] = [],
) {
  validate(design, reports);
  const priority = prioritiesFor(design, lottery);
  const order = priority.map((list) => new Map(list.map((id, i) => [id, i])));
  const run = (m: Mechanism) =>
    evaluateMechanism(m, reports, design, priority, order);
  const results = { boston: run("boston"), da: run("da"), ttc: run("ttc") };
  const summary = (m: Mechanism) => {
    const { total, efficient, hires } = results[m];
    const pairs = blockingPairs(design, hires, order);
    let blockingCount = 0;
    while (!pairs.next().done) blockingCount++;
    return { total, efficient, blockingCount };
  };
  return {
    summaries: {
      boston: summary("boston"),
      da: summary("da"),
      ttc: summary("ttc"),
    },
    rows: reports.map((report, i) => {
      const outcome = (m: Mechanism) => {
        const { company, points, honestCompany, truthfulPoints, bestPoints } =
          results[m].rows[i];
        return { company, points, honestCompany, truthfulPoints, bestPoints };
      };
      const truth = design.truth[i];
      return {
        applicant: i + 1,
        truth,
        report,
        truthful: truth.every((c, j) => c === report[j]),
        outcomes: {
          boston: outcome("boston"),
          da: outcome("da"),
          ttc: outcome("ttc"),
        },
      };
    }),
    ...(design.profile === "formal" ? { lottery: [...lottery] } : {}),
  };
}
// Only the disclosed algorithm uses the submissions from this round.
export function gradeStudyRound(
  mechanism: Mechanism,
  submissions: readonly (Ranking | null)[],
  design: Design,
  lottery: number[],
  autoFill?: AutoFill,
) {
  const reports = submissions.map((report, i) => {
    if (report) return report;
    if (!autoFill) throw new Error("Missing ranking before the deadline");
    return design.truth[i];
  });
  validate(design, reports);
  const priority = prioritiesFor(design, lottery);
  const hires = match(mechanism, reports, design, priority);
  const order = priority.map((list) => new Map(list.map((id, i) => [id, i])));
  let blockingCount = 0;
  const pairs = blockingPairs(design, hires, order);
  while (!pairs.next().done) blockingCount++;
  const rows = hires.map((company, i) => {
    const matchingPoints = pointsFor(design, i + 1, company);
    const filled = submissions[i] === null;
    return {
      report: reports[i],
      company,
      points: filled ? 0 : matchingPoints,
      ...(filled && { autoFill, matchingPoints }),
    };
  });
  return {
    rows,
    total:
      rows.reduce(
        (sum, r) => sum + Math.round((r.matchingPoints ?? r.points) * 100),
        0,
      ) / 100,
    efficient: paretoEfficient(design, hires),
    blockingCount,
  };
}
export type StudyRoundResult = ReturnType<typeof gradeStudyRound>;
export type ParallelResult = ReturnType<typeof evaluateAll>;
export type MarketResult = Omit<ReturnType<typeof evaluate>, "comparison"> & {
  comparison?: Comparison;
};

// Earlier rooms saved the actual outcome and the draw, before comparisons were recorded.
export function comparisonFor(
  mechanism: Mechanism,
  result: MarketResult,
  design: Design,
) {
  if (result.comparison) return result.comparison;
  if (
    design.profile === "formal" &&
    result.lottery?.length !== design.truth.length
  )
    return undefined;
  const priority = prioritiesFor(design, result.lottery ?? []);
  return compareAllocations(
    mechanism,
    {
      hires: result.rows.map((row) => row.company),
      stable: !result.blocking.length,
    },
    result.rows.map((row) => row.report),
    design,
    priority,
    priority.map((list) => new Map(list.map((id, i) => [id, i]))),
  );
}
