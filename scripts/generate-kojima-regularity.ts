import { format, resolveConfig } from "prettier";
import { writeFileSync } from "node:fs";
import { selectBanks } from "./kojima-selection";
import {
  matchAtCutoff,
  buildThresholdProfile,
  thresholdMarket,
} from "../src/experiments/matching/robot/threshold-market";
import { SCORE_CUTOFFS } from "../src/experiments/matching/robot/market";
import type { BankMarket } from "../src/experiments/matching/robot/bank";

import {
  buildUnbalancedProfile,
  matchUnbalanced,
  unbalancedMarket,
} from "../src/experiments/matching/robot/unbalanced-market";
const akl = process.argv.includes("--akl");
const conditions = akl
  ? [
      {
        id: "A200",
        n: 200,
        seedBase: 6910000,
        range: [0, 15],
        check: [
          61.31, 61.3, 61.23, 61.08, 60.79, 60.41, 59.92, 59.24, 58.29, 57.13,
          55.58, 53.62, 51.16, 48.09, 44.47, 40.32, 35.26, 29.01, 21.43, 12.6,
        ],
      },
    ]
  : [
      {
        id: "C20",
        n: 20,
        seedBase: 6610000,
        check: [
          72.09, 72.39, 72.87, 73.39, 73.91, 74.53, 75.26, 75.99, 76.68, 77.26,
          77.8, 78.01, 78.03, 77.29, 75.72, 72.84, 68.08, 60.29, 48.61, 31.03,
        ],
        range: [50, 65],
      },
      {
        id: "C50",
        n: 50,
        seedBase: 6710000,
        check: [
          77.14, 77.35, 77.57, 77.92, 78.35, 78.82, 79.27, 79.81, 80.43, 81.1,
          81.99, 82.86, 83.73, 84.54, 85.19, 85.17, 83.68, 79.45, 69.66, 50.83,
        ],
        range: [65, 80],
      },
      {
        id: "C200",
        n: 200,
        seedBase: 6810000,
        check: [
          83.03, 83.09, 83.16, 83.27, 83.52, 83.68, 83.98, 84.31, 84.6, 85.03,
          85.5, 85.96, 86.64, 87.53, 88.62, 89.87, 91.45, 92.62, 93.14, 85.69,
        ],
        range: [85, 95],
      },
    ];
const trials = 20000;
const columns = [0, 5, 10, 15, 19];
function scoreAtCutoff(n: number, seed: number) {
  if (akl) {
    const profile = buildUnbalancedProfile(n, 180, n, seed);
    return (c: number) => profile.scores[matchUnbalanced(profile, c)] ?? 0;
  }
  const profile = buildThresholdProfile(n, n, seed);
  return (c: number) => profile.scores[matchAtCutoff(profile, c)] ?? 0;
}
function reference(n: number, base: number) {
  const sums = SCORE_CUTOFFS.map(() => 0);
  for (let i = 0; i < trials; i++) {
    const score = scoreAtCutoff(n, base + i);
    SCORE_CUTOFFS.forEach((c, j) => {
      sums[j] += score(c);
    });
  }
  return sums.map((x) => x / trials);
}
function calibrate(pool: BankMarket[], target: number[], range: number[]) {
  const initial = pool.slice(0, 40);
  const means = () =>
    SCORE_CUTOFFS.map(
      (_, i) => pool.slice(0, 40).reduce((s, m) => s + m.cfPayoffs[i], 0) / 40,
    );
  const vacant = (row: BankMarket) => Number(row.cfPayoffs[0] === 0);
  const vacancies = () => pool.slice(0, 40).filter(vacant).length;
  function cost(v: number[], count = vacancies()) {
    const best = Math.max(...v.slice(range[0] / 5, range[1] / 5 + 1));
    return (
      (akl ? (count - 4) ** 2 : 0) +
      columns.reduce(
        (s, i) => s + Math.max(0, Math.abs(v[i] - target[i]) - 1.9) ** 2,
        0,
      ) +
      Math.max(0, Math.max(...v) - best) ** 2
    );
  }
  for (let step = 0; step < 80; step++) {
    const v = means();
    const count = vacancies();
    let best = cost(v),
      a = -1,
      b = -1;
    if (!best) break;
    for (let i = 0; i < 40; i++)
      for (let j = 40; j < pool.length; j++) {
        const loss = cost(
          v.map(
            (x, c) => x + (pool[j].cfPayoffs[c] - pool[i].cfPayoffs[c]) / 40,
          ),
          count - vacant(pool[i]) + vacant(pool[j]),
        );
        if (loss < best) {
          best = loss;
          a = i;
          b = j;
        }
      }
    if (a < 0) break;
    [pool[a], pool[b]] = [pool[b], pool[a]];
  }
  const curve = means(),
    optimum = curve.indexOf(Math.max(...curve)) * 5;
  if (cost(curve) > 0 || optimum < range[0] || optimum > range[1])
    throw Error(JSON.stringify(curve));
  const selected = pool.slice(0, 40);
  return {
    ...(akl && { vacancies: vacancies() }),
    full: columns.map((i) => curve[i]),
    curve,
    optimum,
    replacedSeeds: initial
      .filter((m) => !selected.includes(m))
      .map((m) => m.seed),
    addedSeeds: selected.filter((m) => !initial.includes(m)).map((m) => m.seed),
  };
}
async function main() {
  const banks = Array.from({ length: 10 }, () =>
    Object.fromEntries(conditions.map(({ id }) => [id, [] as string[]])),
  );
  const markets: Record<string, BankMarket> = {},
    report: Record<string, unknown> = {};
  for (const { id, n, seedBase, check, range } of conditions) {
    const referenceBase = seedBase + 10000;
    const targets = reference(n, referenceBase);
    const maxDifference = Math.max(
      ...targets.map((x, i) => Math.abs(x - check[i])),
    );
    console.log(id, targets, maxDifference);
    if (maxDifference >= 1) throw Error(id + " reference discrepancy");
    const pool = Array.from({ length: 300 }, (_, i) =>
      akl
        ? unbalancedMarket(
            buildUnbalancedProfile(n, 180, n, seedBase + i),
            id + "-" + i,
            seedBase + i,
          )
        : thresholdMarket(
            buildThresholdProfile(n, n, seedBase + i),
            id + "-" + i,
            seedBase + i,
          ),
    );
    selectBanks(pool, seedBase);
    const stats = calibrate(pool, targets, range);
    const selected = pool.slice(0, 40);
    const profitable = selected.filter((m) => {
      const score = scoreAtCutoff(n, m.seed);
      for (let c = 1; c <= 100; c++) if (score(c) > m.cfPayoffs[0]) return true;
      return false;
    }).length;
    report[id] = {
      seedBase,
      referenceBase,
      trials,
      targets,
      maxDifference,
      ...stats,
      profitable,
      percent: (100 * profitable) / 40,
    };
    console.log(id, stats.optimum, stats.full);
    selected.forEach((m, i) => {
      banks[Math.floor(i / 4)][id].push(m.id);
      markets[m.id] = m;
    });
  }
  const file = akl
    ? "src/experiments/matching/robot/akl-bank.json"
    : "src/experiments/matching/robot/regularity-bank.json";
  writeFileSync(
    file,
    await format(JSON.stringify({ banks, markets }), {
      ...(await resolveConfig(file)),
      filepath: file,
    }),
  );
  writeFileSync(
    akl
      ? "docs/experiments/kp-akl-bank.json"
      : "docs/experiments/kp-regularity-bank.json",
    JSON.stringify(report, null, 2) + "\n",
  );
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
