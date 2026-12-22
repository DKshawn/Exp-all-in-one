import { seededRandom } from "@/lib/seeded-random";
import type { BankMarket } from "./bank";
import { SCORE_CUTOFFS } from "./market";

// Offline profile generation. A uniform strict ordering for a robot firm is
// distributionally identical to iid integer scores with random tie-breaking.
export function buildUnbalancedProfile(
  n: number,
  m: number,
  k: number,
  seed: number,
) {
  const rng = seededRandom(seed);
  const seat = Math.floor(rng() * n);
  const preferences = new Uint16Array(m * k);
  const ranks = new Uint16Array(n * m);
  const scores = Uint8Array.from(
    { length: m },
    () => 1 + Math.floor(rng() * 100),
  );
  const firms = Uint16Array.from({ length: n }, (_, i) => i);
  const applicants = Uint16Array.from({ length: m }, (_, i) => i);
  function shuffle(order: Uint16Array, take: number) {
    for (let i = 0; i < take; i++) {
      const j = i + Math.floor(rng() * (order.length - i));
      const value = order[i];
      order[i] = order[j];
      order[j] = value;
    }
  }
  for (let a = 0; a < m; a++) {
    shuffle(firms, k);
    preferences.set(firms.subarray(0, k), a * k);
  }
  for (let f = 0; f < n; f++) {
    shuffle(applicants, m);
    // At the human seat the shuffled order supplies a fixed tie-break.
    if (f === seat) applicants.sort((a, b) => scores[b] - scores[a]);
    for (let i = 0; i < m; i++) ranks[f * m + applicants[i]] = i;
  }
  return { n, m, k, seat, preferences, ranks, scores };
}

export function matchUnbalanced(
  profile: ReturnType<typeof buildUnbalancedProfile>,
  cutoff: number,
) {
  const { n, m, k, seat, preferences, ranks, scores } = profile;
  const next = new Uint16Array(m),
    held = new Int32Array(n).fill(-1);
  for (let a = 0; a < m; a++) {
    let applicant = a;
    while (applicant !== -1 && next[applicant] < k) {
      const firm = preferences[applicant * k + next[applicant]++];
      if (firm === seat && scores[applicant] < cutoff) continue;
      const incumbent = held[firm];
      if (
        incumbent !== -1 &&
        ranks[firm * m + incumbent] < ranks[firm * m + applicant]
      )
        continue;
      held[firm] = applicant;
      applicant = incumbent;
    }
  }
  return held[seat];
}

export function unbalancedMarket(
  profile: ReturnType<typeof buildUnbalancedProfile>,
  id: string,
  seed: number,
): BankMarket {
  const { n, m, k, seat, scores, preferences } = profile;
  const histogram = Array<number>(100).fill(0);
  for (const score of scores) histogram[score - 1]++;
  const matches = SCORE_CUTOFFS.map((c) => matchUnbalanced(profile, c));
  return {
    id,
    seed,
    n,
    m,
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
