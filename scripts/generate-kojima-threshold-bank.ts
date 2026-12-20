import { format, resolveConfig } from "prettier";
import { writeFileSync } from "node:fs";
import { seededRandom } from "../src/lib/seeded-random";
import {
  matchAtCutoff,
  buildThresholdProfile,
  thresholdMarket,
} from "../src/experiments/matching/robot/threshold-market";
import { MARKET_TYPES } from "../src/experiments/matching/robot/market";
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
}
// The finite 300-market pools can differ substantially from the reference
// simulation. Keep the initial selection where possible, optimizing the
// full and short means together, stopping inside the tolerance.
const targets = {
  S10: [66.9, 70.2, 71.5, 59.8, 21.3],
  S20: [70.2, 71.1, 69.1, 55.1, 19.1],
  S50: [71.5, 71.3, 67.8, 53, 18.2],
  S200: [72, 71.4, 67.7, 52.5, 17.9],
  L10: [71.5, 70.9, 66.8, 51.4, 17.3],
  L50: [86.7, 86.8, 86.2, 78.8, 35.7],
  L100: [88.1, 88.2, 88.7, 88.1, 53.2],
  L200: [88.1, 88.2, 88.8, 91, 76.1],
  L2000: [87.8, 88, 88.5, 91.2, 97.6],
};
function calibrate(pool: BankMarket[], target: number[]) {
  const initial = pool.slice(0, 40);
  const columns = [0, 5, 10, 15, 19];
  const prefix = (i: number) => i < 40 && i % 4 !== 3;
  const means = (short: boolean) =>
    columns.map(
      (c) =>
        pool
          .slice(0, 40)
          .reduce(
            (sum, m, i) => sum + (!short || prefix(i) ? m.cfPayoffs[c] : 0),
            0,
          ) / (short ? 30 : 40),
    );
  const full = means(false),
    short = means(true);
  const cost = (d: number) => Math.max(0, Math.abs(d) - 1.9) ** 2;
  for (let step = 0; step < 80; step++) {
    let best = 0,
      a = -1,
      b = -1;
    for (let i = 0; i < 40; i++)
      for (let j = i + 1; j < pool.length; j++) {
        const df = Number(j >= 40) / 40,
          ds = (Number(prefix(i)) - Number(prefix(j))) / 30;
        if (!df && !ds) continue;
        let delta = 0;
        columns.forEach((c, h) => {
          const diff = pool[j].cfPayoffs[c] - pool[i].cfPayoffs[c];
          const x = full[h] - target[h],
            y = short[h] - target[h];
          delta +=
            cost(x + df * diff) - cost(x) + cost(y + ds * diff) - cost(y);
        });
        if (delta < best) {
          best = delta;
          a = i;
          b = j;
        }
      }
    if (a < 0) break;
    [pool[a], pool[b]] = [pool[b], pool[a]];
    full.splice(0, 5, ...means(false));
    short.splice(0, 5, ...means(true));
  }
  if (
    [full, short].some((row) => row.some((x, i) => Math.abs(x - target[i]) > 2))
  )
    throw Error(JSON.stringify({ full, short }));
  return {
    full,
    short,
    replacedSeeds: initial
      .filter((m) => !pool.slice(0, 40).includes(m))
      .map((m) => m.seed),
  };
}
async function main() {
  const banks = Array.from({ length: 10 }, () =>
    Object.fromEntries(MARKET_TYPES.map(({ id }) => [id, [] as string[]])),
  );
  const report: Record<string, unknown> = {};
  const markets: Record<string, BankMarket> = {};
  for (const { id: kind, n, k, seedBase } of MARKET_TYPES) {
    const pool = Array.from({ length: 300 }, (_, i) => {
      const seed = seedBase + i;
      return thresholdMarket(
        buildThresholdProfile(n, k, seed),
        kind + "-" + i,
        seed,
      );
    });

    selectBanks(pool, seedBase);
    const stats = calibrate(pool, targets[kind]);
    const selected = pool.slice(0, 40);
    const profitable = selected.filter((m) => {
      const profile = buildThresholdProfile(n, k, m.seed);
      for (let c = 1; c <= 100; c++) {
        const a = matchAtCutoff(profile, c);
        if (a >= 0 && profile.scores[a] > m.cfPayoffs[0]) return true;
      }
      return false;
    }).length;
    report[kind] = { ...stats, profitable, percent: (100 * profitable) / 40 };
    console.log(kind, report[kind]);

    selected.forEach((m, i) => {
      banks[Math.floor(i / 4)][kind].push(m.id);
      markets[m.id] = m;
    });
    console.log(kind + ": selected 40 of 300 markets");
  }
  writeFileSync(
    "docs/experiments/kp-bank.json",
    JSON.stringify(report, null, 2) + "\n",
  );
  const practice = [10, 30].map((k, i) =>
    thresholdMarket(
      buildThresholdProfile(30, k, 7100000 + i),
      "KP" + (i + 1),
      7100000 + i,
    ),
  );
  const file = "src/experiments/matching/robot/threshold-bank.json";
  writeFileSync(
    file,
    await format(JSON.stringify({ banks, markets, practice }), {
      ...(await resolveConfig(file)),
      filepath: file,
    }),
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
