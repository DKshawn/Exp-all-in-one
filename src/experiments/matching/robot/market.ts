import { seededRandom } from "@/lib/seeded-random";

export const CANDIDATE_COUNT = 10;
export const SMALL_N = 10;
export const LARGE_N = 2000;
export const LIST_K = 10;
export const PRACTICE_N = 8;
export const PRACTICE_K = 8;

export const REJECT_ALL = "reject_all";
export type CutoffChoice = number | typeof REJECT_ALL;
export const SCORE_CUTOFFS = Array.from({ length: 20 }, (_, i) => i * 5);
export const FORMATS = ["T", "L", "LS", "cutoff"] as const;
export type ReportFormat = (typeof FORMATS)[number];

export const MARKET_TYPES = [
  { id: "S10", n: 10, k: 10, seedBase: 5910000 },
  { id: "S20", n: 20, k: 10, seedBase: 6010000 },
  { id: "S50", n: 50, k: 10, seedBase: 6110000 },
  { id: "S200", n: 200, k: 10, seedBase: 6210000 },
  { id: "L10", n: 2000, k: 10, seedBase: 3910000 },
  { id: "L50", n: 2000, k: 50, seedBase: 6310000 },
  { id: "L100", n: 2000, k: 100, seedBase: 6410000 },
  { id: "L200", n: 2000, k: 200, seedBase: 6510000 },
  { id: "L2000", n: 2000, k: 2000, seedBase: 4910000 },
] as const;
export type KpMarket = (typeof MARKET_TYPES)[number]["id"];
export type RegularityMarket = "C20" | "C50" | "C200";
export type MarketType =
  | "A200"
  | RegularityMarket
  | KpMarket
  | "small_1x"
  | "large_1x"
  | "small_3x"
  | "short2000"
  | "complete2000";

export type CandidateCard = {
  /** Stable identifier shown on the card (A..J for main, A..H for practice) */
  id: string;
  /** Applicant index in the underlying market (0..n-1) */
  applicant: number;
  /** Integer valuation in 1..100 */
  value: number;
};

export type SparseMarket = {
  n: number;
  k: number;
  /** Applicant preference lists: length n, each Uint16Array of length k */
  applicants: Uint16Array[];
  /** For each firm r, the list of applicants who listed r, in r's true descending preference order */
  firms: Uint16Array[];
  /** For each firm r, Map-like parallel arrays: rank of applicant a (1..L_r) via linear/indexed lookup */
  firmVals: Uint8Array[];
  /** Seat index assigned to the human participant */
  seat: number;
  /** Ordered candidates for the participant (descending true preference order, length L_seat) */
  candidates: CandidateCard[];
};

const LABELS = "ABCDEFGHIJKLMNOPQRST";

function shuffleU16(arr: Uint16Array, rng: () => number) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function drawShortList(n: number, k: number, rng: () => number): Uint16Array {
  if (k === n) {
    const arr = Uint16Array.from({ length: n }, (_, i) => i);
    return shuffleU16(arr, rng);
  }
  const out = new Uint16Array(k);
  const used = new Set<number>();
  let filled = 0;
  while (filled < k) {
    const f = Math.floor(rng() * n);
    if (!used.has(f)) {
      used.add(f);
      out[filled++] = f;
    }
  }
  return out;
}

/**
 * Deterministically reconstruct a sparse 1-to-1 market with i.i.d. Uniform{1..100}
 * integer valuations and hidden random tie-breaking (proposal §2.1 & §6.1).
 * For n = 2000, k = 10 this uses O(n*k) memory (~200KB) and runs in < 2ms.
 */
export function buildSparseMarket(
  n: number,
  k: number,
  seed: number,
  seat?: number,
): SparseMarket {
  const rng = seededRandom(seed);
  const applicants: Uint16Array[] = Array.from({ length: n }, () =>
    drawShortList(n, k, rng),
  );
  const incoming: number[][] = Array.from({ length: n }, () => []);
  for (let a = 0; a < n; a++) {
    const list = applicants[a];
    for (let j = 0; j < list.length; j++) {
      incoming[list[j]].push(a);
    }
  }

  // Always consume one RNG draw for seat selection so passing an explicit `seat`
  // reproduces the exact same valuation and tie-break RNG stream.
  const seatRoll = rng();
  let chosenSeat = seat ?? 0;
  if (seat === undefined) {
    if (k === n) {
      chosenSeat = 0;
    } else {
      const exact: number[] = [];
      for (let f = 0; f < n; f++) {
        if (incoming[f].length === k) exact.push(f);
      }
      if (!exact.length) {
        throw new Error(`No seat with exact L=${k} for seed=${seed}`);
      }
      chosenSeat = exact[Math.floor(seatRoll * exact.length)];
    }
  } else if (incoming[chosenSeat].length !== k && n === LARGE_N) {
    throw new Error(
      `Seat ${chosenSeat} has L=${incoming[chosenSeat].length}, expected ${k}`,
    );
  }

  // Draw i.i.d. Uniform{1..100} valuations + random tie-break for every eligible pair
  const firms: Uint16Array[] = new Array(n);
  const firmVals: Uint8Array[] = new Array(n);
  for (let f = 0; f < n; f++) {
    const pool = incoming[f];
    const m = pool.length;
    const entries = pool.map((a) => ({
      a,
      v: 1 + Math.floor(rng() * 100),
      tie: rng(),
    }));
    entries.sort((x, y) => (y.v !== x.v ? y.v - x.v : y.tie - x.tie));
    const order = new Uint16Array(m);
    const vals = new Uint8Array(m);
    for (let i = 0; i < m; i++) {
      order[i] = entries[i].a;
      vals[i] = entries[i].v;
    }
    firms[f] = order;
    firmVals[f] = vals;
  }

  // Assign card labels A..J to the participant's candidates in deterministic random order
  // so letters do not reveal rank (still stable across all views of that market).
  const seatApps = firms[chosenSeat];
  const seatVals = firmVals[chosenSeat];
  const labelIndices = Uint16Array.from(
    { length: seatApps.length },
    (_, i) => i,
  );
  shuffleU16(labelIndices, rng);
  const candidates: CandidateCard[] = Array.from(
    { length: seatApps.length },
    (_, i) => ({
      id: LABELS[labelIndices[i]] ?? `C${i + 1}`,
      applicant: seatApps[i],
      value: seatVals[i],
    }),
  );

  return {
    n,
    k,
    applicants,
    firms,
    firmVals,
    seat: chosenSeat,
    candidates,
  };
}

/**
 * Sparse applicant-proposing DA (SOSM).
 * Optional `seatRanking`: explicit list of accepted applicant IDs in submitted
 * preference order (most preferred first) for `market.seat`. When omitted,
 * `market.seat` accepts all candidates in true preference order.
 */
export function runSparseDA(
  market: SparseMarket,
  seatRanking?: readonly number[],
): {
  held: Int32Array;
  next: Uint16Array;
  seatApplicant: number | null;
  seatPayoff: number;
} {
  const { n, applicants, firms, firmVals, seat } = market;

  // Build fast rank lookup for each firm over its sparse incoming list.
  // Because each firm's list has avg length 10 (max ~30), linear scan is faster
  // and far smaller than an n x n dense matrix!
  const seatRankMap = seatRanking
    ? new Map<number, number>(seatRanking.map((a, idx) => [a, idx + 1]))
    : null;

  const rankOf = (firm: number, applicant: number): number => {
    if (firm === seat && seatRankMap) {
      return seatRankMap.get(applicant) ?? 0;
    }
    const list = firms[firm];
    for (let i = 0; i < list.length; i++) {
      if (list[i] === applicant) return i + 1;
    }
    return 0;
  };

  const next = new Uint16Array(n);
  const held = new Int32Array(n).fill(-1);
  const heldRank = new Int32Array(n).fill(0);

  for (let start = 0; start < n; start++) {
    let app = start;
    while (app >= 0 && next[app] < applicants[app].length) {
      const firm = applicants[app][next[app]++];
      const r = rankOf(firm, app);
      if (r === 0) continue;
      const curRank = heldRank[firm];
      if (curRank > 0 && curRank < r) continue;
      const displaced = held[firm];
      held[firm] = app;
      heldRank[firm] = r;
      app = displaced;
    }
  }

  const matched = held[seat];
  if (matched < 0) {
    return { held, next, seatApplicant: null, seatPayoff: 0 };
  }
  const seatList = firms[seat];
  let payoff = 0;
  for (let i = 0; i < seatList.length; i++) {
    if (seatList[i] === matched) {
      payoff = firmVals[seat][i];
      break;
    }
  }
  return { held, next, seatApplicant: matched, seatPayoff: payoff };
}

/**
 * Compute all L+1 monotone cutoff outcomes (e = 0..L declined from bottom)
 * using McVitie-Wilson incremental rejection chains from the truthful DA state.
 * Matches from-scratch DA identically for every e = 0..L (verified in tests).
 */
export function computeCutoffProfile(market: SparseMarket): {
  cfPayoffs: number[];
  cfMatchedApplicants: (number | null)[];
  cfMatchedIds: (string | null)[];
} {
  const { n, applicants, firms, firmVals, seat, candidates } = market;
  const L = candidates.length;
  const idByApp = new Map(candidates.map((c) => [c.applicant, c.id]));
  const valByApp = new Map(candidates.map((c) => [c.applicant, c.value]));

  // Precompute rank lookup helper
  const rankOf = (firm: number, applicant: number): number => {
    const list = firms[firm];
    for (let i = 0; i < list.length; i++) {
      if (list[i] === applicant) return i + 1;
    }
    return 0;
  };

  // Step 1: Run full truthful DA once
  const next = new Uint16Array(n);
  const held = new Int32Array(n).fill(-1);
  const heldRank = new Int32Array(n).fill(0);

  const proposeChain = (startApp: number, seatCutoff: number) => {
    let app = startApp;
    while (app >= 0 && next[app] < applicants[app].length) {
      const firm = applicants[app][next[app]++];
      const r = rankOf(firm, app);
      if (r === 0) continue;
      if (firm === seat && r > seatCutoff) continue;
      const curRank = heldRank[firm];
      if (curRank > 0 && curRank < r) continue;
      const displaced = held[firm];
      held[firm] = app;
      heldRank[firm] = r;
      app = displaced;
    }
  };

  for (let i = 0; i < n; i++) proposeChain(i, L);

  const cfPayoffs: number[] = new Array(L + 1);
  const cfMatchedApplicants: (number | null)[] = new Array(L + 1);
  const cfMatchedIds: (string | null)[] = new Array(L + 1);

  for (let e = 0; e <= L; e++) {
    const cutoff = L - e;
    if (held[seat] >= 0 && heldRank[seat] > cutoff) {
      const rejected = held[seat];
      held[seat] = -1;
      heldRank[seat] = 0;
      proposeChain(rejected, cutoff);
    }
    const matched = held[seat];
    if (matched < 0) {
      cfPayoffs[e] = 0;
      cfMatchedApplicants[e] = null;
      cfMatchedIds[e] = null;
    } else {
      cfPayoffs[e] = valByApp.get(matched) ?? 0;
      cfMatchedApplicants[e] = matched;
      cfMatchedIds[e] = idByApp.get(matched) ?? null;
    }
  }
  // Silence unused lint on firmVals if not directly referenced here
  void firmVals;
  return { cfPayoffs, cfMatchedApplicants, cfMatchedIds };
}

/**
 * Check whether a submitted ranking of candidate IDs is monotone non-increasing
 * in valuation AND forms a valid suffix-truncation (no lower-valued candidate
 * accepted while a strictly higher-valued candidate is declined).
 * Equal valuations in either order are NEVER flagged as a rank error.
 */
export function analyzeRankingSubmission(
  candidates: readonly CandidateCard[],
  acceptedIds: readonly string[],
): {
  excludedCount: number;
  truncated: boolean;
  hasRankOrderError: boolean;
  hasSkippingError: boolean;
  rankError: boolean;
  acceptedApplicants: number[];
} {
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const seen = new Set<string>();
  const accepted: CandidateCard[] = [];
  for (const id of acceptedIds) {
    const card = byId.get(id);
    if (!card || seen.has(id)) {
      throw new Error(`Invalid or duplicate candidate id: ${id}`);
    }
    seen.add(id);
    accepted.push(card);
  }
  const declined = candidates.filter((c) => !seen.has(c.id));

  // Order error: accepted list has v_i < v_{i+1}
  let hasRankOrderError = false;
  for (let i = 0; i + 1 < accepted.length; i++) {
    if (accepted[i].value < accepted[i + 1].value) {
      hasRankOrderError = true;
      break;
    }
  }

  // Skipping error: some declined card has strictly higher valuation than some accepted card
  let hasSkippingError = false;
  if (accepted.length > 0 && declined.length > 0) {
    const minAccepted = Math.min(...accepted.map((c) => c.value));
    const maxDeclined = Math.max(...declined.map((c) => c.value));
    if (maxDeclined > minAccepted) {
      hasSkippingError = true;
    }
  }

  const excludedCount = candidates.length - accepted.length;
  return {
    excludedCount,
    truncated: excludedCount > 0,
    hasRankOrderError,
    hasSkippingError,
    rankError: hasRankOrderError || hasSkippingError,
    acceptedApplicants: accepted.map((c) => c.applicant),
  };
}

export function matchesReferenceList(
  candidates: readonly CandidateCard[],
  acceptedIds: readonly string[],
): boolean {
  return acceptedIds.every((id, index) => id === candidates[index]?.id);
}

/**
 * Evaluate a submitted ranking against a market.
 * - If monotone & suffix-only (no rank error, and no tie-split ambiguity), uses
 *   the precomputed cutoff table in O(1).
 * - If there is a rank error OR a tie split across equal values, runs exact
 *   sparse DA from scratch (< 0.5ms even at n = 2000).
 */
export function evaluateSubmission(
  marketSpec: {
    n: number;
    k: number;
    seed: number;
    seat: number;
    candidates: readonly CandidateCard[];
    cfPayoffs: readonly number[];
    cfMatchedIds: readonly (string | null)[];
  },
  acceptedIds: readonly string[],
): {
  excludedCount: number;
  truncated: boolean;
  rankError: boolean;
  matchedId: string | null;
  payoff: number;
  monotonePayoffAtE: number;
  rankErrorLoss: number;
} {
  const analysis = analyzeRankingSubmission(marketSpec.candidates, acceptedIds);
  const e = analysis.excludedCount;
  const monotonePayoffAtE = marketSpec.cfPayoffs[e];

  if (
    !analysis.rankError &&
    matchesReferenceList(marketSpec.candidates, acceptedIds)
  ) {
    return {
      excludedCount: e,
      truncated: analysis.truncated,
      rankError: false,
      matchedId: marketSpec.cfMatchedIds[e],
      payoff: monotonePayoffAtE,
      monotonePayoffAtE,
      rankErrorLoss: 0,
    };
  }

  // Exact sparse DA for rank errors or tie-order deviations
  const sparse = buildSparseMarket(
    marketSpec.n,
    marketSpec.k,
    marketSpec.seed,
    marketSpec.seat,
  );
  const result = runSparseDA(sparse, analysis.acceptedApplicants);
  const idByApp = new Map(sparse.candidates.map((c) => [c.applicant, c.id]));
  const matchedId =
    result.seatApplicant === null
      ? null
      : (idByApp.get(result.seatApplicant) ?? null);
  return {
    excludedCount: e,
    truncated: analysis.truncated,
    rankError: analysis.rankError,
    matchedId,
    payoff: result.seatPayoff,
    monotonePayoffAtE,
    rankErrorLoss: analysis.rankError
      ? Math.max(0, monotonePayoffAtE - result.seatPayoff)
      : 0,
  };
}

/**
 * Verify the exact 4x4 instructional example from proposal §7.3 using our DA solver.
 * Applicants: P1(B->You->C, v=90), P2(C->D, v=60), P3(You->B, v=35), P4(D->C, v=15).
 * Firms: 0=You, 1=B (P3>P1), 2=C (P1>P4>P2), 3=D (P2>P4).
 */
export function verifyFourByFourExample() {
  // Applicants 0=P1, 1=P2, 2=P3, 3=P4
  // Firms 0=You, 1=B, 2=C, 3=D
  const market: SparseMarket = {
    n: 4,
    k: 3,
    applicants: [
      Uint16Array.from([1, 0, 2]), // P1: B -> You -> C
      Uint16Array.from([2, 3]), // P2: C -> D
      Uint16Array.from([0, 1]), // P3: You -> B
      Uint16Array.from([3, 2]), // P4: D -> C
    ],
    firms: [
      Uint16Array.from([0, 2]), // You: P1(90) > P3(35)
      Uint16Array.from([2, 0]), // B: P3 > P1
      Uint16Array.from([0, 3, 1]), // C: P1 > P4 > P2
      Uint16Array.from([1, 3]), // D: P2 > P4
    ],
    firmVals: [
      Uint8Array.from([90, 35]),
      Uint8Array.from([80, 40]),
      Uint8Array.from([90, 60, 30]),
      Uint8Array.from([80, 40]),
    ],
    seat: 0,
    candidates: [
      { id: "P1", applicant: 0, value: 90 },
      { id: "P3", applicant: 2, value: 35 },
    ],
  };
  return {
    keepBoth: runSparseDA(market, [0, 2]).seatPayoff, // 35
    excludeP3: runSparseDA(market, [0]).seatPayoff, // 90
    excludeBoth: runSparseDA(market, []).seatPayoff, // 0
  };
}
