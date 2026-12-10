/**
 * Deterministic generator for the Dec 9, 2026 Kojima-Pathak / List-Effort
 * experimental market bank (Proposal §5.5 & §6.3).
 *
 * Two-stage selection and assignment:
 *   Stage 1 (Global fidelity):
 *     From the candidate pools (2,000 small n=k=10; 600 large n=2000, k=10, exact L=10),
 *     select 200 disjoint small markets and 80 disjoint large markets whose global
 *     mean curve AND per-e drop/gain frequencies approximate the independent Monte Carlo reference
 *     distribution (Proposal §3.1 / Figure 1) across every e = 0..10.
 *   Stage 2 (Within-bank & between-bank balancing):
 *     Partition the fixed 200 small and 80 large sets across 10 banks (and their
 *     T-half / L-half / LS-subset slots) using swaps strictly inside the selected
 *     sets — preserving the exact global empirical distribution while balancing
 *     the treatment curves, the schedule prefixes and the T/L halves.
 *
 * Run: npx tsx scripts/generate-kojima-bank.ts
 */

import fs from "node:fs";
import path from "node:path";
import { format, resolveConfig } from "prettier";
import { seededRandom } from "../src/lib/seeded-random";
import {
  buildSparseMarket,
  computeCutoffProfile,
  evaluateSubmission,
  LARGE_N,
  LIST_K,
  PRACTICE_K,
  PRACTICE_N,
  runSparseDA,
  SMALL_N,
  verifyFourByFourExample,
  type CandidateCard,
} from "../src/experiments/matching/robot/market";

const SMALL_POOL_SIZE = 2000;
const LARGE_POOL_SIZE = 600;
const NUM_BANKS = 10;
const SMALL_PER_BANK = 20; // 4 small1xA + 4 small1xB + 4 small1xLS + 4 small3xA + 4 small3xB
const LARGE_PER_BANK = 8; // 4 large1xA + 4 large1xB
const TOTAL_SMALL = NUM_BANKS * SMALL_PER_BANK; // 200
const TOTAL_LARGE = NUM_BANKS * LARGE_PER_BANK; // 80

// Fixed reproducible master seeds (Proposal §5.5 & §6.3)
const SMALL_SEED_BASE = 2026120901;
const LARGE_SEED_BASE = 2026129001;
const REF_SMALL_SEED_BASE = 2026130001;
const REF_LARGE_SEED_BASE = 2026150001;
const PRACTICE_SEED_1 = 2026120001;
const PRACTICE_SEED_2 = 2026120002;
const OPT_SEED = 2026120999;

type CandidateRecord = {
  id: string;
  n: number;
  k: number;
  seed: number;
  seat: number;
  candidates: CandidateCard[];
  displayOrderL: string[];
  cfPayoffs: number[];
  cfMatchedIds: (string | null)[];
};

type DistributionStats = {
  mean: number[];
  diffRate: number[]; // Pr(cf[e] !== cf[0])
  gainRate: number[]; // Pr(cf[e] > cf[0])
  lossRate: number[]; // Pr(cf[e] < cf[0])
  zeroRate: number[]; // Pr(cf[e] === 0)
  anyGainRate: number; // Pr(max(cf) > cf[0]) = alpha(n)/n
};

function makeDisplayOrderL(
  candidates: readonly CandidateCard[],
  seed: number,
): string[] {
  const rng = seededRandom((seed ^ 0x9e3779b9) >>> 0);
  const ids = candidates.map((c) => c.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}

function generateMarket(
  id: string,
  n: number,
  k: number,
  seed: number,
): CandidateRecord {
  const market = buildSparseMarket(n, k, seed);
  const profile = computeCutoffProfile(market);
  return {
    id,
    n,
    k,
    seed,
    seat: market.seat,
    candidates: market.candidates,
    displayOrderL: makeDisplayOrderL(market.candidates, seed),
    cfPayoffs: profile.cfPayoffs,
    cfMatchedIds: profile.cfMatchedIds,
  };
}

function computeStats(
  curves: readonly (readonly number[])[],
): DistributionStats {
  const m = curves.length;
  const len = curves[0].length;
  const mean = new Array<number>(len).fill(0);
  const diffRate = new Array<number>(len).fill(0);
  const gainRate = new Array<number>(len).fill(0);
  const lossRate = new Array<number>(len).fill(0);
  const zeroRate = new Array<number>(len).fill(0);
  let anyGain = 0;

  for (const cf of curves) {
    const base = cf[0];
    let hasPos = false;
    for (let e = 0; e < len; e++) {
      const v = cf[e];
      mean[e] += v;
      if (v !== base) diffRate[e] += 1;
      if (v > base) {
        gainRate[e] += 1;
        hasPos = true;
      }
      if (v < base) lossRate[e] += 1;
      if (v === 0) zeroRate[e] += 1;
    }
    if (hasPos) anyGain += 1;
  }

  for (let e = 0; e < len; e++) {
    mean[e] /= m;
    diffRate[e] /= m;
    gainRate[e] /= m;
    lossRate[e] /= m;
    zeroRate[e] /= m;
  }
  return {
    mean,
    diffRate,
    gainRate,
    lossRate,
    zeroRate,
    anyGainRate: anyGain / m,
  };
}

function subgroupMean(
  pool: readonly CandidateRecord[],
  indices: readonly number[],
): number[] {
  const len = pool[0].cfPayoffs.length;
  const out = new Array<number>(len).fill(0);
  for (const idx of indices) {
    const cf = pool[idx].cfPayoffs;
    for (let e = 0; e < len; e++) out[e] += cf[e];
  }
  for (let e = 0; e < len; e++) out[e] /= indices.length;
  return out;
}

/**
 * Stage 1: Select `count` disjoint indices from `pool` whose global mean curve
 * AND per-e empirical drop/gain/zero frequencies closely match `target`.
 */
function selectGlobalSample(
  pool: readonly CandidateRecord[],
  count: number,
  target: DistributionStats,
  isSmall: boolean,
  rng: () => number,
  iterations = 45000,
): number[] {
  const len = target.mean.length;
  const order = pool.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const selected = order.slice(0, count);
  const rest = order.slice(count);

  // Maintain O(1) incremental sums for fast exact swaps
  const sumMean = new Array<number>(len).fill(0);
  const sumDiff = new Array<number>(len).fill(0);
  const sumGain = new Array<number>(len).fill(0);
  const sumLoss = new Array<number>(len).fill(0);
  const sumZero = new Array<number>(len).fill(0);
  let sumAnyGain = 0;

  const isPosRec = (cf: readonly number[]) => {
    const b = cf[0];
    for (let e = 1; e < len; e++) if (cf[e] > b) return true;
    return false;
  };

  const applyDelta = (idx: number, sign: 1 | -1) => {
    const cf = pool[idx].cfPayoffs;
    const base = cf[0];
    for (let e = 0; e < len; e++) {
      sumMean[e] += sign * cf[e];
      if (cf[e] !== base) sumDiff[e] += sign;
      if (cf[e] > base) sumGain[e] += sign;
      if (cf[e] < base) sumLoss[e] += sign;
      if (cf[e] === 0) sumZero[e] += sign;
    }
    if (isPosRec(cf)) sumAnyGain += sign;
  };

  for (const idx of selected) applyDelta(idx, 1);

  const computeLoss = () => {
    const m0 = sumMean[0] / count;
    const t0 = target.mean[0];
    let loss = 0;
    for (let e = 0; e < len; e++) {
      const me = sumMean[e] / count;
      const te = target.mean[e];
      const levelErr = me - te;
      const gainErr = me - m0 - (te - t0);
      // Match both absolute level and gain relative to e=0 across EVERY e=0..10
      const eWeight = e >= 1 && e <= 8 ? 10.0 : 4.0;
      loss += 2.0 * levelErr * levelErr + eWeight * gainErr * gainErr;

      // Match empirical frequencies (diff, gain, loss, unmatched) so rare tails
      // like large e=1..4 drops and e=0 unmatched are faithfully preserved!
      const dErr = sumDiff[e] / count - target.diffRate[e];
      const gErr = sumGain[e] / count - target.gainRate[e];
      const lErr = sumLoss[e] / count - target.lossRate[e];
      const zErr = sumZero[e] / count - target.zeroRate[e];
      loss += 1800 * (dErr * dErr + gErr * gErr + lErr * lErr + zErr * zErr);
    }
    const agErr = sumAnyGain / count - target.anyGainRate;
    loss += 2500 * agErr * agErr;

    if (isSmall) {
      // Ensure theoretical peak is genuinely at e = 5 (Proposal §3.1)
      const g4 = sumMean[4] / count - m0;
      const g5 = sumMean[5] / count - m0;
      const g6 = sumMean[6] / count - m0;
      if (g5 <= g4) loss += 200 * (g4 - g5 + 0.15) ** 2;
      if (g5 <= g6) loss += 200 * (g6 - g5 + 0.15) ** 2;
    } else {
      // Ensure strictly monotone non-increasing expected payoff on large markets
      for (let e = 1; e < len; e++) {
        const prev = sumMean[e - 1] / count;
        const curr = sumMean[e] / count;
        if (curr > prev) loss += 500 * (curr - prev + 0.1) ** 2;
      }
      // Favor genuine losses at the shallow cutoffs.
      if (sumLoss[1] < 1) loss += 40;
      if (sumLoss[2] < 2) loss += 40;
      if (sumLoss[3] < 3) loss += 40;
      if (sumLoss[4] < 4) loss += 40;
    }
    return loss;
  };

  let curLoss = computeLoss();
  let bestLoss = curLoss;
  let bestSelected = [...selected];

  for (let it = 0; it < iterations; it++) {
    const progress = it / iterations;
    const temp = progress < 0.65 ? 8.0 * (1 - progress / 0.65) ** 2 : 0;
    const sPos = Math.floor(rng() * count);
    const rPos = Math.floor(rng() * rest.length);
    const oldIdx = selected[sPos];
    const newIdx = rest[rPos];

    applyDelta(oldIdx, -1);
    applyDelta(newIdx, 1);
    const loss = computeLoss();
    const delta = loss - curLoss;

    if (delta <= 0 || (temp > 0 && rng() < Math.exp(-delta / temp))) {
      selected[sPos] = newIdx;
      rest[rPos] = oldIdx;
      curLoss = loss;
      if (loss < bestLoss) {
        bestLoss = loss;
        bestSelected = [...selected];
      }
    } else {
      applyDelta(newIdx, -1);
      applyDelta(oldIdx, 1);
    }
  }

  return bestSelected;
}

/**
 * Stage 2: Partition the FIXED selected indices across `numBanks` banks and
 * `subgroupsPerBank` subgroups (each of size `subSize`) by swapping ONLY
 * among the selected markets. This keeps the global 10-bank distribution 100%
 * intact while balancing every bank and every T / L / LS half!
 */
function partitionIntoBalancedBanks(
  pool: readonly CandidateRecord[],
  selected: readonly number[],
  numBanks: number,
  subgroupsPerBank: number,
  subSize: number,
  pairConstraints: readonly [number, number][],
  targetMean: readonly number[],
  isSmall: boolean,
  rng: () => number,
  iterations = 120000,
): number[][][] {
  const len = targetMean.length;
  const totalSlots = numBanks * subgroupsPerBank * subSize;
  if (selected.length !== totalSlots) {
    throw new Error(`Expected ${totalSlots} markets, got ${selected.length}`);
  }

  const isPosSmall = (idx: number) => {
    const cf = pool[idx].cfPayoffs;
    const base = cf[0];
    for (let e = 1; e < len; e++) if (cf[e] > base) return true;
    return false;
  };

  // Start from a seeded permutation. Sorting by gains here would put the most
  // profitable questions first in the short schedules before balancing even starts.
  const initial = [...selected];
  for (let i = initial.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [initial[i], initial[j]] = [initial[j], initial[i]];
  }
  let cursor = 0;
  const banks = Array.from({ length: numBanks }, () =>
    Array.from({ length: subgroupsPerBank }, () => {
      const group = initial.slice(cursor, cursor + subSize);
      cursor += subSize;
      return group;
    }),
  );

  const pairDist = (a: readonly number[], b: readonly number[]) => {
    let sum = 0;
    for (let e = 0; e < len; e++) {
      const d = a[e] - b[e];
      const g = a[e] - a[0] - (b[e] - b[0]);
      sum += d * d + 3.0 * g * g;
    }
    return sum;
  };

  // Each column is one treatment half (e.g. 1x-A or 3x-A) across all ten
  // banks. Match its whole curve, and its four positions, in raw point units.
  // Currency conversion must happen only after the experimental choice.
  const columnLoss = (g: number) => {
    const groups = banks.map((bank) => bank[g]);
    const mean = subgroupMean(pool, groups.flat());
    let loss = 1200 * pairDist(mean, targetMean);
    const targetGain = targetMean[5] - targetMean[0];
    if (isSmall) loss += 42000 * (mean[5] - mean[0] - targetGain) ** 2;
    for (let slot = 0; slot < subSize; slot++) {
      const position = subgroupMean(
        pool,
        groups.map((group) => group[slot]),
      );
      loss += 12 * pairDist(position, targetMean);
      if (isSmall) {
        const gainGap = position[5] - position[0] - targetGain;
        loss += 1200 * gainGap ** 2;
      }
    }
    return loss;
  };

  const bankLoss = (b: number): number => {
    const subs = banks[b];
    const subMeans = subs.map((s) => subgroupMean(pool, s));
    const fullMean = subgroupMean(pool, subs.flat());
    let loss = 4.0 * pairDist(fullMean, targetMean);
    const tgtG4 = targetMean[4] - targetMean[0];
    const tgtG5 = targetMean[5] - targetMean[0];
    for (let g = 0; g < subgroupsPerBank; g++) {
      loss += 1.5 * pairDist(subMeans[g], targetMean);
      if (isSmall) {
        const pos = subs[g].filter(isPosSmall).length;
        if (pos === 0) loss += 2500;
        else if (pos >= 3) loss += 1000;
        const g4 = subMeans[g][4] - subMeans[g][0];
        const g5 = subMeans[g][5] - subMeans[g][0];
        loss += 40 * (g5 - tgtG5) ** 2 + 20 * (g4 - tgtG4) ** 2;
        if (g5 < 1.5) loss += 200 * (1.5 - g5) ** 2;
      }
    }
    for (const [g1, g2] of pairConstraints) {
      loss += 2.0 * pairDist(subMeans[g1], subMeans[g2]);
    }
    if (isSmall) {
      // Directly balance the exact 8-market T-half (small1xA + small3xA) vs
      // 8-market L-half (small1xB + small3xB) used in main hypothesis H2 (Proposal §4 & §5.5).
      const meanT8 = subgroupMean(pool, [...subs[0], ...subs[3]]);
      const meanL8 = subgroupMean(pool, [...subs[1], ...subs[4]]);
      loss += 5.0 * pairDist(meanT8, meanL8);
      loss +=
        2.5 * pairDist(meanT8, targetMean) + 2.5 * pairDist(meanL8, targetMean);
      const bankGain = fullMean[5] - fullMean[0];
      loss += 800 * (bankGain - tgtG5) ** 2;
      loss += 400 * (meanT8[5] - meanT8[0] - tgtG5) ** 2;
      loss += 400 * (meanL8[5] - meanL8[0] - tgtG5) ** 2;
    } else {
      // Spread early-drop large markets across banks rather than piling 2+ in one bank
      const earlyDrops = subs
        .flat()
        .filter(
          (idx) => pool[idx].cfPayoffs[4] < pool[idx].cfPayoffs[0],
        ).length;
      if (earlyDrops >= 2) loss += 1500 * (earlyDrops - 1) ** 2;
    }
    return loss;
  };

  // Across both halves, the quick prefix should include a loss at each
  // shallow cutoff. The short schedule includes the same prefix.
  const missingQuickLosses = () => {
    if (isSmall) return 0;
    const quick = banks.flatMap((groups) =>
      groups.map((group) => pool[group[0]]),
    );
    return [1, 2, 3, 4].filter(
      (e) => !quick.some((m) => m.cfPayoffs[e] < m.cfPayoffs[0]),
    ).length;
  };
  let quickLossPenalty = 20000 * missingQuickLosses();
  const bankLosses = Array.from({ length: numBanks }, (_, b) => bankLoss(b));
  const columnLosses = Array.from({ length: subgroupsPerBank }, (_, g) =>
    columnLoss(g),
  );
  let curTotal =
    quickLossPenalty +
    [...bankLosses, ...columnLosses].reduce((s, x) => s + x, 0);
  let bestTotal = curTotal;
  let bestBanks = banks.map((b) => b.map((g) => [...g]));

  for (let it = 0; it < iterations; it++) {
    const progress = it / iterations;
    const temp = progress < 0.65 ? 3500 * (1 - progress / 0.65) ** 2 : 0;

    const b1 = Math.floor(rng() * numBanks);
    const g1 = Math.floor(rng() * subgroupsPerBank);
    const s1 = Math.floor(rng() * subSize);

    const b2 = rng() < 0.7 ? Math.floor(rng() * numBanks) : b1;
    const g2 = Math.floor(rng() * subgroupsPerBank);
    const s2 = Math.floor(rng() * subSize);
    if (b1 === b2 && g1 === g2 && s1 === s2) continue;

    const val1 = banks[b1][g1][s1];
    const val2 = banks[b2][g2][s2];
    banks[b1][g1][s1] = val2;
    banks[b2][g2][s2] = val1;

    const oldL1 = bankLosses[b1];
    const oldL2 = b2 === b1 ? 0 : bankLosses[b2];
    const newL1 = bankLoss(b1);
    const newL2 = b2 === b1 ? 0 : bankLoss(b2);
    const newColumn1 = columnLoss(g1);
    const newColumn2 = g1 === g2 ? 0 : columnLoss(g2);
    const nextQuickPenalty = 20000 * missingQuickLosses();
    const delta =
      nextQuickPenalty -
      quickLossPenalty +
      newL1 +
      newL2 -
      (oldL1 + oldL2) +
      newColumn1 -
      columnLosses[g1] +
      newColumn2 -
      (g1 === g2 ? 0 : columnLosses[g2]);

    if (delta <= 0 || (temp > 0 && rng() < Math.exp(-delta / temp))) {
      quickLossPenalty = nextQuickPenalty;
      columnLosses[g1] = newColumn1;
      if (g1 !== g2) columnLosses[g2] = newColumn2;
      bankLosses[b1] = newL1;
      if (b2 !== b1) bankLosses[b2] = newL2;
      curTotal += delta;
      if (curTotal < bestTotal) {
        bestTotal = curTotal;
        bestBanks = banks.map((b) => b.map((g) => [...g]));
      }
    } else {
      banks[b1][g1][s1] = val1;
      banks[b2][g2][s2] = val2;
    }
  }

  return bestBanks;
}

async function main() {
  const t0 = Date.now();
  console.log("Verifying 4x4 example from Proposal §7.3...");
  const ex = verifyFourByFourExample();
  if (ex.keepBoth !== 35 || ex.excludeP3 !== 90 || ex.excludeBoth !== 0) {
    throw new Error(`4x4 example mismatch: ${JSON.stringify(ex)}`);
  }
  console.log("  4x4 example OK:", ex);

  // High-precision Monte Carlo theoretical target matching Proposal §3.1 / Figure 1
  console.log(
    "Computing high-precision theoretical reference curves (12,000 small, 2,000 large)...",
  );
  const refSmallCurves: number[][] = [];
  for (let i = 0; i < 12000; i++) {
    refSmallCurves.push(
      computeCutoffProfile(
        buildSparseMarket(SMALL_N, LIST_K, REF_SMALL_SEED_BASE + i),
      ).cfPayoffs,
    );
  }
  const refSmall = computeStats(refSmallCurves);

  const refLargeCurves: number[][] = [];
  let refLgSeed = REF_LARGE_SEED_BASE;
  while (refLargeCurves.length < 2000) {
    try {
      refLargeCurves.push(
        computeCutoffProfile(buildSparseMarket(LARGE_N, LIST_K, refLgSeed++))
          .cfPayoffs,
      );
    } catch {
      // skip seed without exact L=10 seat
    }
  }
  const refLarge = computeStats(refLargeCurves);
  console.log(
    `  Reference ready (${Date.now() - t0}ms):`,
    "\n    Small gain:",
    refSmall.mean.map((v) => +(v - refSmall.mean[0]).toFixed(2)),
    "\n    Large gain:",
    refLarge.mean.map((v) => +(v - refLarge.mean[0]).toFixed(2)),
  );

  // Candidate pools per Proposal §5.5 (2,000 small, 600 large)
  console.log(
    `Generating candidate pools (${SMALL_POOL_SIZE} small, ${LARGE_POOL_SIZE} large)...`,
  );
  const smallPool: CandidateRecord[] = [];
  for (let i = 0; i < SMALL_POOL_SIZE; i++) {
    smallPool.push(
      generateMarket(
        `S${String(i + 1).padStart(4, "0")}`,
        SMALL_N,
        LIST_K,
        SMALL_SEED_BASE + i,
      ),
    );
  }
  const smallPoolStats = computeStats(smallPool.map((m) => m.cfPayoffs));

  const largePool: CandidateRecord[] = [];
  let seedCursor = LARGE_SEED_BASE;
  while (largePool.length < LARGE_POOL_SIZE) {
    try {
      largePool.push(
        generateMarket(
          `L${String(largePool.length + 1).padStart(4, "0")}`,
          LARGE_N,
          LIST_K,
          seedCursor++,
        ),
      );
    } catch {
      // skip rare seed with zero L=10 seats
    }
  }
  const largePoolStats = computeStats(largePool.map((m) => m.cfPayoffs));

  const rng = seededRandom(OPT_SEED);

  // Select against the independent reference curves and tail frequencies.
  console.log(
    `Stage 1: Selecting ${TOTAL_SMALL} small and ${TOTAL_LARGE} large markets matching reference distribution...`,
  );
  const chosenSmallIdx = selectGlobalSample(
    smallPool,
    TOTAL_SMALL,
    refSmall,
    true,
    rng,
    55000,
  );
  const chosenLargeIdx = selectGlobalSample(
    largePool,
    TOTAL_LARGE,
    refLarge,
    false,
    rng,
    55000,
  );

  // Stage 2: Jointly partition the fixed sets into 10 balanced banks
  console.log(
    `Stage 2: Partitioning fixed sets into ${NUM_BANKS} balanced banks...`,
  );
  const smallBankGrid = partitionIntoBalancedBanks(
    smallPool,
    chosenSmallIdx,
    NUM_BANKS,
    5, // [small1xA, small1xB, small1xLS, small3xA, small3xB]
    4,
    [
      [0, 1],
      [1, 2],
      [0, 2],
      [3, 4],
    ],
    refSmall.mean,
    true,
    rng,
    480000,
  );
  const largeBankGrid = partitionIntoBalancedBanks(
    largePool,
    chosenLargeIdx,
    NUM_BANKS,
    2, // [large1xA, large1xB]
    4,
    [[0, 1]],
    refLarge.mean,
    false,
    rng,
    120000,
  );

  const chosenMarkets: Record<string, CandidateRecord> = {};
  const reg = (pool: CandidateRecord[], idxs: number[]) =>
    idxs.map((i) => {
      const rec = pool[i];
      chosenMarkets[rec.id] = rec;
      return rec.id;
    });

  const banks = Array.from({ length: NUM_BANKS }, (_, bIdx) => {
    const sGrp = smallBankGrid[bIdx];
    const lGrp = largeBankGrid[bIdx];
    const mA = subgroupMean(smallPool, sGrp[0]);
    const mB = subgroupMean(smallPool, sGrp[1]);
    const mLS = subgroupMean(smallPool, sGrp[2]);
    const lA = subgroupMean(largePool, lGrp[0]);
    const lB = subgroupMean(largePool, lGrp[1]);
    console.log(
      `  Bank ${bIdx + 1}: small1x(A/B/LS) gain@5=${(mA[5] - mA[0]).toFixed(1)}/${(mB[5] - mB[0]).toFixed(1)}/${(mLS[5] - mLS[0]).toFixed(1)}, large(A/B) honest=${lA[0].toFixed(1)}/${lB[0].toFixed(1)}`,
    );
    return {
      bankId: bIdx + 1,
      small1xA: reg(smallPool, sGrp[0]),
      small1xB: reg(smallPool, sGrp[1]),
      small1xLS: reg(smallPool, sGrp[2]),
      small3xA: reg(smallPool, sGrp[3]),
      small3xB: reg(smallPool, sGrp[4]),
      large1xA: reg(largePool, lGrp[0]),
      large1xB: reg(largePool, lGrp[1]),
    };
  });

  // Generate 2 fixed practice markets (n = k = 8)
  let practice1: CandidateRecord | null = null;
  let practice2: CandidateRecord | null = null;
  for (let s = PRACTICE_SEED_1; s < PRACTICE_SEED_1 + 200; s++) {
    const rec = generateMarket("P1", PRACTICE_N, PRACTICE_K, s);
    const maxPay = Math.max(...rec.cfPayoffs);
    const gain = maxPay - rec.cfPayoffs[0];
    if (
      !practice1 &&
      gain >= 12 &&
      rec.cfPayoffs[0] >= 35 &&
      rec.cfPayoffs[PRACTICE_K] === 0 &&
      rec.cfPayoffs[PRACTICE_K - 1] === 0
    ) {
      practice1 = rec;
    }
    if (
      !practice2 &&
      s >= PRACTICE_SEED_2 &&
      gain === 0 &&
      rec.cfPayoffs[0] >= 65 &&
      rec.cfPayoffs[4] < rec.cfPayoffs[0]
    ) {
      practice2 = { ...rec, id: "P2" };
    }
    if (practice1 && practice2) break;
  }
  if (!practice1 || !practice2) {
    throw new Error("Could not find suitable practice markets");
  }

  // Proposal §6.4 Verification
  console.log(
    "Running §6.4 verification: all 282 markets vs from-scratch DA...",
  );
  const allToVerify = [...Object.values(chosenMarkets), practice1, practice2];
  for (const rec of allToVerify) {
    const sparse = buildSparseMarket(rec.n, rec.k, rec.seed, rec.seat);
    for (let e = 0; e <= rec.candidates.length; e++) {
      const acceptedApps = rec.candidates
        .slice(0, rec.candidates.length - e)
        .map((c) => c.applicant);
      const brute = runSparseDA(sparse, acceptedApps);
      if (brute.seatPayoff !== rec.cfPayoffs[e]) {
        throw new Error(
          `Cutoff verification mismatch on ${rec.id} e=${e}: table=${rec.cfPayoffs[e]}, brute=${brute.seatPayoff}`,
        );
      }
    }
  }
  console.log("  All 282 markets x all e verified identically!");

  console.log(
    "Running §6.4 verification: 100 random rank-error submissions...",
  );
  const vRng = seededRandom(2026120977);
  const sampleMarkets = [
    ...banks[0].small1xA.map((id) => chosenMarkets[id]),
    ...banks[0].large1xA.map((id) => chosenMarkets[id]),
  ];
  for (let trial = 0; trial < 100; trial++) {
    const rec = sampleMarkets[trial % sampleMarkets.length];
    const ids = rec.candidates.map((c) => c.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(vRng() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    const submitted = ids.slice(0, Math.floor(vRng() * (ids.length + 1)));
    const evalRes = evaluateSubmission(rec, submitted);
    const sparse = buildSparseMarket(rec.n, rec.k, rec.seed, rec.seat);
    const appById = new Map(rec.candidates.map((c) => [c.id, c.applicant]));
    const brute = runSparseDA(
      sparse,
      submitted.map((id) => appById.get(id)!),
    );
    if (evalRes.payoff !== brute.seatPayoff) {
      throw new Error(
        `Rank-error verification mismatch on ${rec.id} trial ${trial}`,
      );
    }
  }
  console.log("  All 100 random rank-error submissions verified identically!");

  const selectedSmall = Object.values(chosenMarkets).filter(
    (m) => m.n === SMALL_N,
  );
  const selectedLarge = Object.values(chosenMarkets).filter(
    (m) => m.n === LARGE_N,
  );
  const selSmallStats = computeStats(selectedSmall.map((m) => m.cfPayoffs));
  const selLargeStats = computeStats(selectedLarge.map((m) => m.cfPayoffs));

  const output = {
    version: 3,
    generatedSeedConfig: {
      smallPoolSize: SMALL_POOL_SIZE,
      largePoolSize: LARGE_POOL_SIZE,
      smallSeedBase: SMALL_SEED_BASE,
      largeSeedBase: LARGE_SEED_BASE,
      refSmallSeedBase: REF_SMALL_SEED_BASE,
      refLargeSeedBase: REF_LARGE_SEED_BASE,
      optSeed: OPT_SEED,
    },
    populationSummary: {
      referenceSmallMeanCurve: refSmall.mean.map((v) => Number(v.toFixed(2))),
      referenceLargeMeanCurve: refLarge.mean.map((v) => Number(v.toFixed(2))),
      smallMeanCurve: smallPoolStats.mean.map((v) => Number(v.toFixed(2))),
      largeMeanCurve: largePoolStats.mean.map((v) => Number(v.toFixed(2))),
      selectedSmallMeanCurve: selSmallStats.mean.map((v) =>
        Number(v.toFixed(2)),
      ),
      selectedLargeMeanCurve: selLargeStats.mean.map((v) =>
        Number(v.toFixed(2)),
      ),
    },
    practice: {
      p1: practice1,
      p2: practice2,
    },
    banks,
    markets: chosenMarkets,
  };

  const outPath = path.join(
    process.cwd(),
    "src/experiments/matching/robot/market-bank.json",
  );
  const formatted = await format(JSON.stringify(output), {
    ...(await resolveConfig(outPath)),
    filepath: outPath,
  });
  fs.writeFileSync(outPath, formatted);
  const bytes = fs.statSync(outPath).size;

  console.log(
    `\nWrote ${outPath} (${(bytes / 1024).toFixed(1)} KB, ${Object.keys(chosenMarkets).length} main + 2 practice markets).`,
  );
  console.log(
    "Selected Small gain vs e=0:",
    selSmallStats.mean.map((v) => +(v - selSmallStats.mean[0]).toFixed(2)),
  );
  console.log(
    "Selected Large gain vs e=0:",
    selLargeStats.mean.map((v) => +(v - selLargeStats.mean[0]).toFixed(2)),
  );
  console.log(
    "Selected Large diff counts (out of 80):",
    selLargeStats.diffRate.map((r) => Math.round(r * TOTAL_LARGE)),
  );
  console.log(
    "Selected Small positive-gain rate:",
    `${(selSmallStats.anyGainRate * 100).toFixed(1)}% (ref ${(refSmall.anyGainRate * 100).toFixed(1)}%)`,
  );
  console.log(
    "Selected Large unmatched@e=0:",
    `${Math.round(selLargeStats.zeroRate[0] * TOTAL_LARGE)}/80 (ref ${(refLarge.zeroRate[0] * 100).toFixed(1)}%)`,
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
