export const COMPANIES = ["A", "B", "C"] as const;
export type Company = (typeof COMPANIES)[number];
export type Ranking = readonly [Company, Company, Company];
export const MECHANISMS = ["boston", "da", "ttc"] as const;
export type Mechanism = (typeof MECHANISMS)[number];

// Applicant numbers in the interface are one-based. Each company has one job.
export const PRIORITY: Record<Company, readonly number[]> = {
  A: [3, 2, 1],
  B: [1, 2, 3],
  C: [2, 1, 3],
};
export const TRUE_RANKS: readonly Ranking[] = [
  ["A", "B", "C"],
  ["A", "C", "B"],
  ["B", "C", "A"],
];
export const RANKINGS: readonly Ranking[] = [
  ["A", "B", "C"],
  ["A", "C", "B"],
  ["B", "A", "C"],
  ["B", "C", "A"],
  ["C", "A", "B"],
  ["C", "B", "A"],
];
export function isRanking(value: unknown): value is Ranking {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    RANKINGS.some((order) => order.every((company, i) => value[i] === company))
  );
}
export function points(applicant: number, company: Company) {
  return 30 - 10 * TRUE_RANKS[applicant - 1].indexOf(company);
}

function acceptance(reports: readonly Ranking[], deferred: boolean) {
  const held = new Map<Company, number>();
  const next = [0, 0, 0];
  while (held.size < 3) {
    const proposals = new Map<Company, number[]>();
    const placed = new Set(held.values());
    for (const applicant of [1, 2, 3]) {
      if (placed.has(applicant)) continue;
      const company = reports[applicant - 1][next[applicant - 1]++];
      const pool = proposals.get(company) ?? [];
      pool.push(applicant);
      proposals.set(company, pool);
    }
    for (const [company, pool] of proposals) {
      const incumbent = held.get(company);
      if (incumbent !== undefined) {
        if (!deferred) continue;
        pool.push(incumbent);
      }
      held.set(
        company,
        PRIORITY[company].find((id) => pool.includes(id))!,
      );
    }
  }
  return invert(held);
}
function invert(placed: Map<Company, number>): Company[] {
  const outcome: Company[] = [];
  for (const [company, applicant] of placed) outcome[applicant - 1] = company;
  return outcome;
}

function topTradingCycles(reports: readonly Ranking[]) {
  const placed = new Map<Company, number>();
  const remaining = new Set([1, 2, 3]);
  while (remaining.size) {
    const choices = new Map<number, Company>();
    const successors = new Map<number, number>();
    for (const applicant of remaining) {
      const choice = reports[applicant - 1].find(
        (company) => !placed.has(company),
      )!;
      choices.set(applicant, choice);
      successors.set(
        applicant,
        PRIORITY[choice].find((id) => remaining.has(id))!,
      );
    }
    // Disjoint cycles can be cleared one at a time. A cycle persists until cleared.
    let current = remaining.values().next().value!;
    const path = new Set<number>();
    while (!path.has(current)) {
      path.add(current);
      current = successors.get(current)!;
    }
    const first = current;
    do {
      placed.set(choices.get(current)!, current);
      remaining.delete(current);
      current = successors.get(current)!;
    } while (current !== first);
  }
  return invert(placed);
}

export function allocate(mechanism: Mechanism, reports: readonly Ranking[]) {
  if (reports.length !== 3 || !reports.every(isRanking))
    throw new Error("Three complete rankings required");
  return mechanism === "ttc"
    ? topTradingCycles(reports)
    : acceptance(reports, mechanism === "da");
}

export function evaluate(mechanism: Mechanism, reports: readonly Ranking[]) {
  const outcome = allocate(mechanism, reports);
  const honest = allocate(mechanism, TRUE_RANKS);
  const rows = reports.map((report, i) => ({
    applicant: i + 1,
    truth: TRUE_RANKS[i],
    report,
    truthful: report.join("") === TRUE_RANKS[i].join(""),
    company: outcome[i],
    points: points(i + 1, outcome[i]),
    honestCompany: honest[i],
    // Hold the other two submitted rankings fixed for this individual's comparison.
    truthfulPoints: payoffForReport(mechanism, reports, i, TRUE_RANKS[i]),
    bestPoints: Math.max(
      ...RANKINGS.map((order) => payoffForReport(mechanism, reports, i, order)),
    ),
  }));
  const blocking = rows.flatMap((row) =>
    COMPANIES.filter((company) => {
      const priority = PRIORITY[company];
      return (
        points(row.applicant, company) > row.points &&
        priority.indexOf(row.applicant) <
          priority.indexOf(outcome.indexOf(company) + 1)
      );
    }).map((company) => ({ applicant: row.applicant, company })),
  );
  // All six permutations are feasible one-job-per-company assignments.
  const efficient = !RANKINGS.some((assignment) => {
    const gains = rows.map(
      (row, i) => points(i + 1, assignment[i]) - row.points,
    );
    return gains.every((gain) => gain >= 0) && gains.some((gain) => gain > 0);
  });
  return {
    rows,
    blocking,
    efficient,
    total: rows.reduce((n, row) => n + row.points, 0),
  };
}
function payoffForReport(
  mechanism: Mechanism,
  reports: readonly Ranking[],
  i: number,
  alternative: Ranking,
) {
  const changed = reports.map((report, j) => (i === j ? alternative : report));
  return points(i + 1, allocate(mechanism, changed)[i]);
}
export type MarketResult = ReturnType<typeof evaluate>;
