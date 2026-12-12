import { seededRandom } from "@/lib/seeded-random";
import type { BankMarket } from "./bank";
import { SCORE_CUTOFFS } from "./market";

// Offline profile generation. A uniform strict ordering for a robot firm is
// distributionally identical to iid integer scores with random tie-breaking.
export function buildThresholdProfile(n: number, k: number, seed: number) {
  const rng = seededRandom(seed);
  const seat = Math.floor(rng() * n);
  const preferences = new Uint16Array(n * k);
  const ranks = new Uint16Array(n * n);
  const scores = Uint8Array.from(
    { length: n },
    () => 1 + Math.floor(rng() * 100),
  );
  const order = Uint16Array.from({ length: n }, (_, i) => i);
  function shuffle(take: number) {
    for (let i = 0; i < take; i++) {
      const j = i + Math.floor(rng() * (n - i));
      const value = order[i];
      order[i] = order[j];
      order[j] = value;
    }
  }
  for (let a = 0; a < n; a++) {
    shuffle(k);
    preferences.set(order.subarray(0, k), a * k);
  }
  for (let f = 0; f < n; f++) {
    shuffle(n);
    // At the human seat the shuffled order supplies a fixed tie-break.
    if (f === seat) order.sort((a, b) => scores[b] - scores[a]);
    for (let i = 0; i < n; i++) ranks[f * n + order[i]] = i;
  }
  return { n, k, seat, preferences, ranks, scores };
}

export function matchAtCutoff(
  profile: ReturnType<typeof buildThresholdProfile>,
  cutoff: number,
) {
  const { n, k, seat, preferences, ranks, scores } = profile;
  const next = new Uint16Array(n),
    held = new Int32Array(n).fill(-1);
  for (let a = 0; a < n; a++) {
    let applicant = a;
    while (applicant !== -1 && next[applicant] < k) {
      const firm = preferences[applicant * k + next[applicant]++];
      if (firm === seat && scores[applicant] < cutoff) continue;
      const incumbent = held[firm];
      if (
        incumbent !== -1 &&
        ranks[firm * n + incumbent] < ranks[firm * n + applicant]
      )
        continue;
      held[firm] = applicant;
      applicant = incumbent;
    }
  }
  return held[seat];
}

export function thresholdMarket(
  profile: ReturnType<typeof buildThresholdProfile>,
  id: string,
  seed: number,
): BankMarket {
  const { n, k, seat, scores, preferences } = profile;
  const histogram = Array<number>(100).fill(0);
  for (const score of scores) histogram[score - 1]++;
  const matches = SCORE_CUTOFFS.map((c) => matchAtCutoff(profile, c));
  return {
    id,
    seed,
    n,
    k,
    seat,
    candidates: [],
    displayOrderL: [],
    histogram,
    ...(k < n && {
      candidateCount: preferences.reduce(
        (count, firm) => count + Number(firm === seat),
        0,
      ),
    }),
    cfPayoffs: matches.map((a) => (a < 0 ? 0 : scores[a])),
    cfMatchedIds: matches.map((a) => (a < 0 ? null : String(a + 1))),
  };
}
