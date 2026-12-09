/**
 * Deterministic generator for the Dec 9, 2026 Kojima-Pathak / List-Effort
 * experimental market bank (Proposal §5.5 & §6.3).
 *
 * Generates:
 *   - 2,000 candidate small markets (n = 10, k = 10)
 *   - 600 candidate large markets (n = 2000, k = 10, exact L = 10 seat)
 *   - Selects 10 disjoint balanced banks (each: 12 small_1x + 8 small_3x + 8 large_1x = 28)
 *     via local-search swap optimization matching T-half, L-half, LS-subset, and population curves.
 *   - 2 fixed unscored practice markets (n = 8, k = 8).
 *   - Verifies §6.4 invariants (every bank entry's cfPayoffs[0..10] vs brute-force DA,
 *     plus 100 random rank-error submissions vs brute-force DA, plus 4x4 example).
 *
 * Run: npx tsx scripts/generate-kojima-bank.ts
 */

import fs from "node:fs";
import path from "node:path";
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

// Fixed reproducible master seeds (Proposal §5.5 & §6.3)
const SMALL_SEED_BASE = 2026120901;
const LARGE_SEED_BASE = 2026129001;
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

function makeDisplayOrderL(
  candidates: readonly CandidateCard[],
  seed: number,
): string[] {
  const rng = seededRandom((seed ^ 0x9e3779b9) >>> 0);
  const ids = candidates.map((c) => c.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = ids[i];
    ids[i] = ids[j];
    ids[j] = tmp;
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

function meanCurve(items: readonly CandidateRecord[]): number[] {
  const len = items[0].cfPayoffs.length;
  const out = new Array<number>(len).fill(0);
  for (const item of items) {
    for (let e = 0; e < len; e++) out[e] += item.cfPayoffs[e];
  }
  for (let e = 0; e < len; e++) out[e] /= items.length;
  return out;
}

function hasPositiveGain(rec: CandidateRecord): boolean {
  return Math.max(...rec.cfPayoffs) > rec.cfPayoffs[0];
}

function curveLoss(
  a: readonly number[],
  b: readonly number[],
  isSmall: boolean,
): number {
  let sum = 0;
  for (let e = 0; e < a.length; e++) {
    const d = a[e] - b[e];
    const g = a[e] - a[0] - (b[e] - b[0]);
    sum += d * d + 4.0 * g * g;
  }
  if (isSmall) {
    const peakGainA = Math.max(...a) - a[0];
    const peakGainB = Math.max(...b) - b[0];
    const g5 = a[5] - a[0] - (b[5] - b[0]);
    const g4 = a[4] - a[0] - (b[4] - b[0]);
    sum +=
      35.0 * (peakGainA - peakGainB) ** 2 + 30.0 * g5 * g5 + 15.0 * g4 * g4;
  }
  return sum;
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
 * Simulated-annealing + local-search optimizer that partitions disjoint
 * items from `available` into `groupSizes` so every subgroup's mean payoff curve
 * closely matches the population target curve AND paired subgroups match tightly.
 */
function selectBalancedSubgroups(
  pool: readonly CandidateRecord[],
  available: number[],
  groupSizes: readonly number[],
  pairConstraints: readonly [number, number][],
  targetCurve: readonly number[],
  isSmall: boolean,
  rng: () => number,
  iterations = 35000,
): number[][] {
  const totalNeeded = groupSizes.reduce((s, x) => s + x, 0);
  const shuffled = [...available];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const groups: number[][] = [];
  let cursor = 0;
  for (const sz of groupSizes) {
    groups.push(shuffled.slice(cursor, cursor + sz));
    cursor += sz;
  }
  const rest = shuffled.slice(totalNeeded);

  const computeTotalLoss = (grps: number[][]) => {
    const means = grps.map((g) => subgroupMean(pool, g));
    let loss = 0;
    for (let gi = 0; gi < grps.length; gi++) {
      loss += 3.0 * curveLoss(means[gi], targetCurve, isSmall);
      if (isSmall) {
        // Target 1–2 positive-gain markets per 4-round block (matching ~39.4% population rate)
        const pos = grps[gi].filter((idx) => hasPositiveGain(pool[idx])).length;
        if (pos === 0) loss += 25000;
        else if (pos >= 3) loss += 2000;
        // Also ensure gain at e=4 or e=5 is strictly positive in every small block
        const g45 = Math.max(means[gi][4], means[gi][5]) - means[gi][0];
        if (g45 < 2.0) loss += 12000 * (2.0 - g45);
      }
    }
    for (const [g1, g2] of pairConstraints) {
      loss += 1.5 * curveLoss(means[g1], means[g2], isSmall);
    }
    const allIdx = grps.flat();
    loss += 4.0 * curveLoss(subgroupMean(pool, allIdx), targetCurve, isSmall);
    return loss;
  };

  let curLoss = computeTotalLoss(groups);
  let bestLoss = curLoss;
  let bestGroups = groups.map((g) => [...g]);

  for (let it = 0; it < iterations; it++) {
    const progress = it / iterations;
    const temp = progress < 0.65 ? 500 * (1 - progress / 0.65) ** 2 : 0;

    const gIdx = Math.floor(rng() * groups.length);
    const slot = Math.floor(rng() * groups[gIdx].length);

    if (rng() < 0.75 && rest.length > 0) {
      const rSlot = Math.floor(rng() * rest.length);
      const oldVal = groups[gIdx][slot];
      const newVal = rest[rSlot];
      groups[gIdx][slot] = newVal;
      const loss = computeTotalLoss(groups);
      const delta = loss - curLoss;
      if (delta <= 0 || (temp > 0 && rng() < Math.exp(-delta / temp))) {
        rest[rSlot] = oldVal;
        curLoss = loss;
        if (loss < bestLoss) {
          bestLoss = loss;
          bestGroups = groups.map((g) => [...g]);
        }
      } else {
        groups[gIdx][slot] = oldVal;
      }
    } else if (groups.length > 1) {
      let g2 = Math.floor(rng() * groups.length);
      if (g2 === gIdx) g2 = (gIdx + 1) % groups.length;
      const slot2 = Math.floor(rng() * groups[g2].length);
      const a = groups[gIdx][slot];
      const b = groups[g2][slot2];
      groups[gIdx][slot] = b;
      groups[g2][slot2] = a;
      const loss = computeTotalLoss(groups);
      const delta = loss - curLoss;
      if (delta <= 0 || (temp > 0 && rng() < Math.exp(-delta / temp))) {
        curLoss = loss;
        if (loss < bestLoss) {
          bestLoss = loss;
          bestGroups = groups.map((g) => [...g]);
        }
      } else {
        groups[gIdx][slot] = a;
        groups[g2][slot2] = b;
      }
    }
  }

  return bestGroups;
}

function main() {
  const t0 = Date.now();
  console.log("Verifying 4x4 example from Proposal §7.3...");
  const ex = verifyFourByFourExample();
  if (ex.keepBoth !== 35 || ex.excludeP3 !== 90 || ex.excludeBoth !== 0) {
    throw new Error(`4x4 example mismatch: ${JSON.stringify(ex)}`);
  }
  console.log("  4x4 example OK:", ex);

  console.log(`Generating ${SMALL_POOL_SIZE} small markets (n=k=10)...`);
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
  const smallPop = meanCurve(smallPool);
  const smallGain = Math.max(...smallPop) - smallPop[0];
  const smallOptE = smallPop.indexOf(Math.max(...smallPop));
  console.log(
    `  Small pool done (${Date.now() - t0}ms): honest=${smallPop[0].toFixed(2)}, opt e=${smallOptE} (${smallPop[smallOptE].toFixed(2)}, gain=+${smallGain.toFixed(2)})`,
  );

  const t1 = Date.now();
  console.log(
    `Generating ${LARGE_POOL_SIZE} large markets (n=2000, k=10, exact L=10)...`,
  );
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
      // Extremely rare seed with zero L=10 seats; skip deterministically
    }
  }
  const largePop = meanCurve(largePool);
  const largeGain = Math.max(...largePop) - largePop[0];
  const largeOptE = largePop.indexOf(Math.max(...largePop));
  console.log(
    `  Large pool done (${Date.now() - t1}ms): honest=${largePop[0].toFixed(2)}, opt e=${largeOptE} (${largePop[largeOptE].toFixed(2)}, gain=+${largeGain.toFixed(2)})`,
  );

  const rng = seededRandom(OPT_SEED);
  const usedSmall = new Set<number>();
  const usedLarge = new Set<number>();

  const banks: Array<{
    bankId: number;
    small1xA: string[];
    small1xB: string[];
    small1xLS: string[];
    small3xA: string[];
    small3xB: string[];
    large1xA: string[];
    large1xB: string[];
  }> = [];

  const chosenMarkets: Record<string, CandidateRecord> = {};

  console.log(`Optimizing ${NUM_BANKS} disjoint balanced banks...`);
  for (let b = 1; b <= NUM_BANKS; b++) {
    const availSmall = smallPool
      .map((_, i) => i)
      .filter((i) => !usedSmall.has(i));
    // 5 subgroups of 4: [small1xA, small1xB, small1xLS, small3xA, small3xB]
    const smallGroups = selectBalancedSubgroups(
      smallPool,
      availSmall,
      [4, 4, 4, 4, 4],
      [
        [0, 1], // small1xA <-> small1xB (T vs L)
        [1, 2], // small1xB <-> small1xLS (L vs LS)
        [0, 2], // small1xA <-> small1xLS (T vs LS)
        [3, 4], // small3xA <-> small3xB (T 3x vs L 3x)
      ],
      smallPop,
      true,
      rng,
      28000,
    );
    for (const idx of smallGroups.flat()) usedSmall.add(idx);

    const availLarge = largePool
      .map((_, i) => i)
      .filter((i) => !usedLarge.has(i));
    // 2 subgroups of 4: [large1xA, large1xB]
    const largeGroups = selectBalancedSubgroups(
      largePool,
      availLarge,
      [4, 4],
      [[0, 1]],
      largePop,
      false,
      rng,
      12000,
    );
    for (const idx of largeGroups.flat()) usedLarge.add(idx);

    const reg = (pool: CandidateRecord[], idxs: number[]) =>
      idxs.map((i) => {
        const rec = pool[i];
        chosenMarkets[rec.id] = rec;
        return rec.id;
      });

    banks.push({
      bankId: b,
      small1xA: reg(smallPool, smallGroups[0]),
      small1xB: reg(smallPool, smallGroups[1]),
      small1xLS: reg(smallPool, smallGroups[2]),
      small3xA: reg(smallPool, smallGroups[3]),
      small3xB: reg(smallPool, smallGroups[4]),
      large1xA: reg(largePool, largeGroups[0]),
      large1xB: reg(largePool, largeGroups[1]),
    });

    const mA = subgroupMean(smallPool, smallGroups[0]);
    const mB = subgroupMean(smallPool, smallGroups[1]);
    const mLS = subgroupMean(smallPool, smallGroups[2]);
    const lA = subgroupMean(largePool, largeGroups[0]);
    const lB = subgroupMean(largePool, largeGroups[1]);
    console.log(
      `  Bank ${b}: small1x(A/B/LS) gain=${(mA[5] - mA[0]).toFixed(1)}/${(mB[5] - mB[0]).toFixed(1)}/${(mLS[5] - mLS[0]).toFixed(1)}, large(A/B) honest=${lA[0].toFixed(1)}/${lB[0].toFixed(1)}`,
    );
  }

  // Generate 2 fixed practice markets (n = k = 8)
  // Pick two representative seeds: P1 with a clear moderate truncation gain,
  // P2 where honest is already optimal (balanced neutral illustration).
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
  console.log("Practice P1 cfPayoffs:", practice1.cfPayoffs);
  console.log("Practice P2 cfPayoffs:", practice2.cfPayoffs);

  // Proposal §6.4 Verification:
  // 1. Verify EVERY single bank market (280 + 2 practice) cfPayoffs[0..L] against from-scratch runSparseDA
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

  // 2. Verify 100 random rank-error submissions across sample small & large markets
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
    const keepLen = Math.floor(vRng() * (ids.length + 1));
    const submitted = ids.slice(0, keepLen);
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

  // Summarize selected bank curves vs population
  const selectedSmall = Object.values(chosenMarkets).filter(
    (m) => m.n === SMALL_N,
  );
  const selectedLarge = Object.values(chosenMarkets).filter(
    (m) => m.n === LARGE_N,
  );
  const selSmallCurve = meanCurve(selectedSmall);
  const selLargeCurve = meanCurve(selectedLarge);

  const output = {
    version: 3,
    generatedSeedConfig: {
      smallPoolSize: SMALL_POOL_SIZE,
      largePoolSize: LARGE_POOL_SIZE,
      smallSeedBase: SMALL_SEED_BASE,
      largeSeedBase: LARGE_SEED_BASE,
      optSeed: OPT_SEED,
    },
    populationSummary: {
      smallMeanCurve: smallPop.map((v) => Number(v.toFixed(2))),
      largeMeanCurve: largePop.map((v) => Number(v.toFixed(2))),
      selectedSmallMeanCurve: selSmallCurve.map((v) => Number(v.toFixed(2))),
      selectedLargeMeanCurve: selLargeCurve.map((v) => Number(v.toFixed(2))),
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
  fs.writeFileSync(outPath, JSON.stringify(output));
  const bytes = fs.statSync(outPath).size;
  console.log(
    `\nWrote ${outPath} (${(bytes / 1024).toFixed(1)} KB, ${Object.keys(chosenMarkets).length} main + 2 practice markets).`,
  );
  console.log(
    "Selected Small curve:",
    output.populationSummary.selectedSmallMeanCurve,
  );
  console.log(
    "Selected Large curve:",
    output.populationSummary.selectedLargeMeanCurve,
  );
}

main();
