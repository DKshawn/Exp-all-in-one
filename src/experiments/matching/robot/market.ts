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

export function marketLimits(size: Size | "balanced") {
  const largest = size === "balanced" ? SIZES[SIZES.length - 1] : size;
  return {
    maxSurplusPercent: ((MAX_ROOM_PARTICIPANTS - largest) * 100) / largest,
    maxListLength: size === "balanced" ? SIZES[0] : size,
  };
}

export const applicantCount = (
  n: Size,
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
function shortList(n: Size, length: number, random: () => number) {
  if (!Number.isInteger(length) || length < 1 || length > n)
    throw new RangeError("Invalid application list length");
  const ids = new Set<number>();
  while (ids.size < length) ids.add(Math.floor(random() * n));
  return Uint16Array.from(ids);
}
const range = (length: number) => Uint16Array.from({ length }, (_, i) => i);
export function candidateCount(
  n: Size,
  s: Structure,
  seed: number,
  parameters = DEFAULT_MARKET_PARAMETERS,
) {
  if (s !== "short") return applicantCount(n, s, parameters.surplusPercent);
  const random = seededRandom(seed);
  let count = 0;
  for (let a = 0; a < n; a++)
    if (shortList(n, parameters.listLength, random).includes(0)) count++;
  return count;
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
  n: Size,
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
type Market = ReturnType<typeof makeMarket>;

// A displaced proposer continues at the next position in its own list.
// -1 is an empty seat. Each receiver holds at most one proposer.
function deferred(
  lists: Uint16Array[],
  rank: Uint16Array[],
  firstCutoff = Infinity,
) {
  const next = new Uint16Array(lists.length),
    held = new Int16Array(rank.length).fill(-1);
  for (let initial = 0; initial < lists.length; initial++) {
    let a = initial;
    while (a >= 0 && next[a] < lists[a].length) {
      const f = lists[a][next[a]++],
        r = rank[f][a],
        old = held[f];
      if (!r || (f === 0 && r > firstCutoff) || (old >= 0 && rank[f][old] < r))
        continue;
      held[f] = a;
      a = old;
    }
  }
  return held;
}
export const score = (L: number, rank: number | null) =>
  rank === null ? 0 : (100 * (L - rank + 1)) / L;
function assignedRank(m: Market, held: Int16Array) {
  return held[0] < 0 ? null : m.firmRanks[0][held[0]];
}
function distance(a: Int16Array, b: Int16Array) {
  return a.reduce((sum, id, i) => sum + Number(id !== b[i]), 0);
}
export function evaluateRound(
  n: Size,
  s: Structure,
  seed: number,
  keep: Keep | null,
  parameters = DEFAULT_MARKET_PARAMETERS,
) {
  const m = makeMarket(n, s, seed, parameters),
    L = m.firms[0].length;
  if ((L === 0) !== (keep === null))
    throw new Error("Invalid choice for eligible list");
  const all = deferred(m.applicants, m.firmRanks);
  const receiverOptimal = new Int16Array(n).fill(-1);
  deferred(m.firms, rankings(m.applicants, n)).forEach((firm, applicant) => {
    if (firm >= 0) receiverOptimal[firm] = applicant;
  });
  const cutoff = Math.ceil(((keep ?? 100) * L) / 100);
  const byCutoff = new Map<number, Int16Array>([[L, all]]);
  // Multiple percentage buttons can represent the same integer cutoff.
  const alternatives = KEEPS.map((k) => {
    const threshold = Math.ceil((k * L) / 100);
    const held =
      byCutoff.get(threshold) ?? deferred(m.applicants, m.firmRanks, threshold);
    byCutoff.set(threshold, held);
    return assignedRank(m, held);
  });
  const actual = byCutoff.get(cutoff)!;
  const rank = assignedRank(m, actual);
  return {
    L,
    cutoff,
    rank,
    points: score(L, rank),
    truthRank: assignedRank(m, all),
    alternatives,
    vacancies: actual.reduce((sum, id) => sum + Number(id < 0), 0),
    truthVacancies: all.reduce((sum, id) => sum + Number(id < 0), 0),
    proposerDistance: distance(actual, all),
    receiverDistance: distance(actual, receiverOptimal),
  };
}
