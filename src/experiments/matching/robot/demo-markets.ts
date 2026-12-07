import { randomInt } from "@/experiments/double-auction/lib/random";
import { applicantCount, KEEPS, shortCandidateCounts, SIZES } from "./market";
import {
  newRun,
  settleCompanies,
  structureAt,
  transition,
  type RobotConfig,
  type RobotEvent,
  type Run,
} from "./protocol";

export function createDemoMarkets(
  config: RobotConfig,
  attendance: number,
  sizes?: number[],
): Run[][] {
  if (sizes) {
    const target = Math.max(config.humanGroupSize ?? 1, ...sizes);
    return sizes.map((n, group) => {
      const run = newRun(
        n,
        config.rounds,
        config.feedback,
        randomInt(2 ** 32),
        {
          ...config.marketParameters,
          listLength: Math.min(n, config.marketParameters.listLength),
        },
      );
      return Array.from({ length: n }, (_, i) => ({
        ...run,
        company: { group: group + 1, firm: i + 1, target },
      }));
    });
  }
  let sizesLeft: number[] = [];
  return Array.from({ length: attendance }, () => {
    if (!sizesLeft.length) sizesLeft = [...SIZES];
    const n =
      config.size === "balanced"
        ? sizesLeft.splice(randomInt(sizesLeft.length), 1)[0]
        : config.size;
    return [
      newRun(
        n,
        config.rounds,
        config.feedback,
        randomInt(2 ** 32),
        config.marketParameters,
      ),
    ];
  });
}

// Only the first seat receives student input. Every other seat chooses a
// cutoff for its own candidate list and settles with firms in its own market.
export function advanceDemo(markets: Run[][], event: RobotEvent): Run[][] {
  const now = Date.now();
  const first = markets[0][0];
  const student = transition(first, first.version, event, now);
  return markets.map((market, index) => {
    const seats = index === 0 ? [student, ...market.slice(1)] : market;
    if (student.stage === "decision") {
      const base = seats[0],
        round = student.round;
      const structure = structureAt(base, round);
      const parameters = base.marketParameters!;
      const counts =
        structure === "short"
          ? shortCandidateCounts(
              base.n,
              parameters.listLength,
              base.seeds[round - 1],
            )
          : null;
      const m = applicantCount(base.n, structure, parameters.surplusPercent);
      return seats.map((peer, firm) => {
        if (index === 0 && firm === 0) return student;
        const L = counts ? counts[firm] : m;
        const keep = L ? KEEPS[randomInt(KEEPS.length)] : null;
        return transition(
          { ...peer, stage: "decision", round, L, openedAt: now },
          peer.version,
          { type: "choose", keep },
          now,
        );
      });
    }
    if (event.type === "choose" && seats[0].company)
      return settleCompanies(seats);
    if (student.stage === "risk")
      return seats.map((peer, firm) =>
        index === 0 && firm === 0 ? student : { ...peer, stage: "done" },
      );
    return seats;
  });
}
