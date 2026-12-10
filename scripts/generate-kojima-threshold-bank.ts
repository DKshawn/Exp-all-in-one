import { format, resolveConfig } from "prettier";
import { writeFileSync } from "node:fs";
import { seededRandom } from "../src/lib/seeded-random";
import {
  buildThresholdProfile,
  thresholdMarket,
} from "../src/experiments/matching/robot/threshold-market";
import type { BankMarket } from "../src/experiments/matching/robot/bank";

// Select ten disjoint four-market sets per condition. Minimize squared
// deviations of each set's mean raw payoff curve from its 300-market pool.
function selectBanks(pool: BankMarket[], seed: number) {
  const rng = seededRandom(seed);
  const size = 4;
  const means = pool[0].cfPayoffs.map(
    (_, c) => pool.reduce((sum, m) => sum + m.cfPayoffs[c], 0) / pool.length,
  );
  const sums = Array.from({ length: 10 }, (_, b) =>
    means.map((_, c) =>
      pool
        .slice(b * size, b * size + size)
        .reduce((sum, m) => sum + m.cfPayoffs[c], 0),
    ),
  );
  for (let iteration = 0; iteration < 100000; iteration++) {
    const i = Math.floor(rng() * 40),
      j = Math.floor(rng() * pool.length);
    const a = Math.floor(i / size),
      b = Math.floor(j / size);
    if (a === b) continue;
    const left = pool[i].cfPayoffs,
      right = pool[j].cfPayoffs;
    let delta = 0;
    for (let c = 0; c < means.length; c++) {
      const change = right[c] - left[c];
      delta += change * (2 * (sums[a][c] - size * means[c]) + change);
      if (b < 10)
        delta += change * (-2 * (sums[b][c] - size * means[c]) + change);
    }
    if (delta >= 0) continue;
    for (let c = 0; c < means.length; c++) {
      sums[a][c] += right[c] - left[c];
      if (b < 10) sums[b][c] -= right[c] - left[c];
    }
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 40);
}
async function main() {
  const banks = Array.from({ length: 10 }, () => ({
    short2000: [] as string[],
    complete2000: [] as string[],
  }));
  const markets: Record<string, BankMarket> = {};
  for (const [kind, k, seedBase] of [
    ["short2000", 10, 3910000],
    ["complete2000", 2000, 4910000],
  ] as const) {
    const pool = Array.from({ length: 300 }, (_, i) => {
      const seed = seedBase + i;
      return thresholdMarket(
        buildThresholdProfile(2000, k, seed),
        kind + "-" + i,
        seed,
      );
    });
    const selected = selectBanks(pool, seedBase);
    selected.forEach((m, i) => {
      banks[Math.floor(i / 4)][kind].push(m.id);
      markets[m.id] = m;
    });
    console.log(kind + ": selected 40 of 300 markets");
  }
  const file = "src/experiments/matching/robot/threshold-bank.json";
  writeFileSync(
    file,
    await format(JSON.stringify({ banks, markets }), {
      ...(await resolveConfig(file)),
      filepath: file,
    }),
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
