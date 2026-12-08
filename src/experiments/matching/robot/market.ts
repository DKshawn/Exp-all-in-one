import { seededRandom } from "@/lib/seeded-random";
import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";

export const SIZES = [10, 50, 200, 1000] as const;
export type Size = (typeof SIZES)[number];
export const KEEPS = [100, 75, 50, 25, 10, 5] as const;
export type Keep = (typeof KEEPS)[number];
export const STRUCTURES = ["balanced", "surplus", "short"] as const;
export type Structure = (typeof STRUCTURES)[number];
export type MarketParameters = { surplusPercent: number; listLength: number };
export const DEFAULT_MARKET_PARAMETERS: MarketParameters = {
  surplusPercent: 10,
  listLength: 5,
};

export function marketLimits(size: number | "balanced") {
  const largest = size === "balanced" ? SIZES[SIZES.length - 1] : size;
  return {
    maxSurplusPercent: ((MAX_ROOM_PARTICIPANTS - largest) * 100) / largest,
    maxListLength: size === "balanced" ? SIZES[0] : size,
  };
}

export const applicantCount = (
  n: number,
  s: Structure,
  surplusPercent = DEFAULT_MARKET_PARAMETERS.surplusPercent,
) => (s === "surplus" ? n + Math.round((n * surplusPercent) / 100) : n);

function shuffle(values: Uint16Array, random: () => number) {
  for (let i = 0; i < values.length; i++) {
    const j = i + Math.floor(random() * (values.length - i));
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}
function shortList(n: number, length: number, random: () => number) {
  if (!Number.isInteger(length) || length < 1 || length > n)
    throw new RangeError("Invalid application list length");
  const ids = new Set<number>();
  while (ids.size < length) ids.add(Math.floor(random() * n));
  return Uint16Array.from(ids);
}
const range = (length: number) => Uint16Array.from({ length }, (_, i) => i);
export function candidateCount(
  n: number,
  s: Structure,
  seed: number,
  parameters = DEFAULT_MARKET_PARAMETERS,
  firm = 0,
) {
  if (s !== "short") return applicantCount(n, s, parameters.surplusPercent);
  return shortCandidateCounts(n, parameters.listLength, seed)[firm];
}
export function shortCandidateCounts(
  n: number,
  listLength: number,
  seed: number,
) {
  const random = seededRandom(seed);
  const counts = new Uint16Array(n);
  for (let a = 0; a < n; a++)
    for (const firm of shortList(n, listLength, random)) counts[firm]++;
  return counts;
}
function rankings(lists: Uint16Array[], otherCount: number) {
  return lists.map((list) => {
    const rank = new Uint16Array(otherCount);
    list.forEach((id, index) => {
      rank[id] = index + 1;
    });
    return rank;
  });
}
export function makeMarket(
  n: number,
  s: Structure,
  seed: number,
  parameters = DEFAULT_MARKET_PARAMETERS,
) {
  const random = seededRandom(seed),
    count = applicantCount(n, s, parameters.surplusPercent);
  const applicants = Array.from({ length: count }, () =>
    s === "short"
      ? shortList(n, parameters.listLength, random)
      : shuffle(range(n), random),
  );
  // On complete lists every firm finds every applicant eligible. On short
  // lists a firm's ranking contains only the applicants who listed that firm.
  const eligible = Array.from({ length: n }, () => [] as number[]);
  if (s === "short")
    applicants.forEach((list, a) => list.forEach((f) => eligible[f].push(a)));
  const firms = eligible.map((list) =>
    shuffle(s === "short" ? Uint16Array.from(list) : range(count), random),
  );
  return { applicants, firms, firmRanks: rankings(firms, count) };
}

// Each applicant resumes immediately after their last proposal when displaced.
// When `binding` is provided during a fresh DA run with cutoffs, `binding[firm]`
// is set iff an applicant is rejected strictly because of `cutoffs[firm]` while
// the firm is vacant. If `binding[firm] === 0`, raising `cutoffs[firm]` up to L
// yields the exact same matching by DA order independence.
function propose(
  lists: Uint16Array[],
  ranks: Uint16Array[],
  next: Uint16Array,
  held: Int16Array,
  applicant: number,
  cutoffs?: number[],
  binding?: Uint8Array,
) {
  while (applicant >= 0 && next[applicant] < lists[applicant].length) {
    const firm = lists[applicant][next[applicant]++],
      rank = ranks[firm][applicant],
      old = held[firm];
    if (!rank) continue;
    if (cutoffs && rank > cutoffs[firm]) {
      if (old < 0 && binding) binding[firm] = 1;
      continue;
    }
    if (old >= 0 && ranks[firm][old] < rank) continue;
    held[firm] = applicant;
    applicant = old;
  }
}
function deferred(
  lists: Uint16Array[],
  ranks: Uint16Array[],
  cutoffs?: number[],
  binding?: Uint8Array,
) {
  const next = new Uint16Array(lists.length),
    held = new Int16Array(ranks.length).fill(-1);
  for (let i = 0; i < lists.length; i++)
    propose(lists, ranks, next, held, i, cutoffs, binding);
  return { next, held };
}
type Market = ReturnType<typeof makeMarket>;
type Allocation = ReturnType<typeof deferred>;

// Tightening a suffix preserves previous rejections. Only an applicant whose
// held offer is now unacceptable has to resume proposing.
function tighten(
  m: Market,
  state: Allocation,
  cutoffs: number[],
  firm: number,
) {
  const old = state.held[firm];
  if (old < 0 || m.firmRanks[firm][old] <= cutoffs[firm]) return;
  state.held[firm] = -1;
  propose(m.applicants, m.firmRanks, state.next, state.held, old, cutoffs);
}
export const score = (L: number, rank: number | null) =>
  rank === null ? 0 : (100 * (L - rank + 1)) / L;
function distance(a: Int16Array, b: Int16Array) {
  return a.reduce((sum, id, i) => sum + Number(id !== b[i]), 0);
}
const vacancies = (held: Int16Array) =>
  held.reduce((sum, id) => sum + Number(id < 0), 0);

function firmCutoffs(m: Market, choices: (Keep | null)[]) {
  return m.firms.map((list, i) =>
    Math.ceil((list.length * (choices[i] ?? 100)) / 100),
  );
}

export type LiveCompanyOutcome = {
  L: number;
  cutoff: number;
  rank: number | null;
  applicantId: number | null;
  points: number;
  truthRank?: number | null;
  cutoffBinding: boolean;
  vacancies: number;
};

// Fast single-DA settlement for live human-firm markets. Avoids O(N) full-market
// counterfactuals inside the database transaction; optionally computes truthRank
// immediately for small groups when feedback is enabled.
export function evaluateCompaniesLive(
  n: number,
  s: Structure,
  seed: number,
  choices: (Keep | null)[],
  parameters = DEFAULT_MARKET_PARAMETERS,
  computeTruthForFirms?: boolean[],
): LiveCompanyOutcome[] {
  const m = makeMarket(n, s, seed, parameters);
  const cutoffs = firmCutoffs(m, choices);
  const binding = new Uint8Array(n);
  const actual = deferred(m.applicants, m.firmRanks, cutoffs, binding);
  const actualVacancies = vacancies(actual.held);
  return choices.map((keep, firm) => {
    const L = m.firms[firm].length,
      cutoff = cutoffs[firm];
    if ((L === 0) !== (keep === null))
      throw new Error("Invalid choice for eligible list");
    const rank =
      actual.held[firm] < 0 ? null : m.firmRanks[firm][actual.held[firm]];
    const isBinding = Boolean(binding[firm]) && cutoff < L;
    let truthRank: number | null | undefined;
    if (!isBinding) {
      truthRank = rank;
    } else if (computeTruthForFirms?.[firm]) {
      const cf = cutoffs.slice();
      cf[firm] = L;
      const cfHeld = deferred(m.applicants, m.firmRanks, cf).held;
      truthRank = cfHeld[firm] < 0 ? null : m.firmRanks[firm][cfHeld[firm]];
    }
    return {
      L,
      cutoff,
      rank,
      applicantId: actual.held[firm] < 0 ? null : actual.held[firm] + 1,
      points: score(L, rank),
      ...(truthRank !== undefined ? { truthRank } : {}),
      cutoffBinding: isBinding,
      vacancies: actualVacancies,
    };
  });
}

// Compute the exact full-acceptance counterfactual rank for a single firm,
// holding all other firms' submitted cutoffs fixed. Used lazily on read for
// large human markets with feedback enabled.
export function computeFirmTruthRank(
  n: number,
  s: Structure,
  seed: number,
  choices: (Keep | null)[],
  firm: number,
  parameters = DEFAULT_MARKET_PARAMETERS,
): number | null {
  const m = makeMarket(n, s, seed, parameters);
  const cutoffs = firmCutoffs(m, choices);
  cutoffs[firm] = m.firms[firm].length;
  const held = deferred(m.applicants, m.firmRanks, cutoffs).held;
  return held[firm] < 0 ? null : m.firmRanks[firm][held[firm]];
}

export function evaluateRound(
  n: number,
  s: Structure,
  seed: number,
  keep: Keep | null,
  parameters = DEFAULT_MARKET_PARAMETERS,
) {
  return evaluateCompanies(n, s, seed, [keep], parameters)[0];
}

export type CompanyExportEvaluation = {
  L: number;
  cutoff: number;
  rank: number | null;
  applicantId: number | null;
  points: number;
  truthRank?: number | null;
  alternatives?: (number | null)[];
  truthVacancies?: number;
  vacancies: number;
  proposerDistance: number;
  receiverDistance: number;
  coreDiffFirms: number;
};

// Full analysis evaluation used for single-firm robot rounds and CSV exports.
// Uses exact non-binding pruning and monotonic tightening to stay fast at N <= 200.
export function evaluateCompaniesExport(
  n: number,
  s: Structure,
  seed: number,
  choices: (Keep | null)[],
  parameters = DEFAULT_MARKET_PARAMETERS,
  includeAlternatives = true,
): CompanyExportEvaluation[] {
  const m = makeMarket(n, s, seed, parameters);
  const cutoffs = firmCutoffs(m, choices);
  const full = deferred(m.applicants, m.firmRanks);
  const binding = new Uint8Array(n);
  const actual = deferred(m.applicants, m.firmRanks, cutoffs, binding);
  const receiverOptimal = new Int16Array(n).fill(-1);
  deferred(m.firms, rankings(m.applicants, n)).held.forEach(
    (firm, applicant) => {
      if (firm >= 0) receiverOptimal[firm] = applicant;
    },
  );
  const marketResults = {
    vacancies: vacancies(actual.held),
    proposerDistance: distance(actual.held, full.held),
    receiverDistance: distance(actual.held, receiverOptimal),
    coreDiffFirms: distance(full.held, receiverOptimal),
  };
  return choices.map((keep, firm) => {
    const L = m.firms[firm].length,
      cutoff = cutoffs[firm];
    if ((L === 0) !== (keep === null))
      throw new Error("Invalid choice for eligible list");
    const rankOf = (held: Int16Array) =>
      held[firm] < 0 ? null : m.firmRanks[firm][held[firm]];
    const rank = rankOf(actual.held);
    const isBinding = Boolean(binding[firm]) && cutoff < L;
    if (!includeAlternatives) {
      return {
        L,
        cutoff,
        rank,
        applicantId: actual.held[firm] < 0 ? null : actual.held[firm] + 1,
        points: score(L, rank),
        ...(!isBinding
          ? { truthRank: rank, truthVacancies: marketResults.vacancies }
          : {}),
        ...marketResults,
      };
    }
    const counterfactual = cutoffs.slice();
    counterfactual[firm] = L;
    // If firm's cutoff was not binding in `actual`, raising it to L produces
    // `actual` identically; otherwise run a single DA with firm relaxed to L.
    const state: Allocation = isBinding
      ? deferred(m.applicants, m.firmRanks, counterfactual)
      : { next: actual.next.slice(), held: actual.held.slice() };
    const truthVacancies = vacancies(state.held);
    const alternatives = KEEPS.map((k) => {
      const nextCut = Math.ceil((k * L) / 100);
      counterfactual[firm] = nextCut;
      if (isBinding || nextCut < cutoff) {
        tighten(m, state, counterfactual, firm);
      }
      return rankOf(state.held);
    });
    return {
      L,
      cutoff,
      rank,
      applicantId: actual.held[firm] < 0 ? null : actual.held[firm] + 1,
      points: score(L, rank),
      truthRank: alternatives[0],
      alternatives,
      truthVacancies,
      ...marketResults,
    };
  });
}

// Entries are participating firms. Other firms accept their entire list.
export function evaluateCompanies(
  n: number,
  s: Structure,
  seed: number,
  choices: (Keep | null)[],
  parameters = DEFAULT_MARKET_PARAMETERS,
) {
  return evaluateCompaniesExport(n, s, seed, choices, parameters, true).map(
    (row) => ({
      ...row,
      truthRank: row.truthRank ?? null,
      alternatives: row.alternatives!,
      truthVacancies: row.truthVacancies!,
    }),
  );
}
