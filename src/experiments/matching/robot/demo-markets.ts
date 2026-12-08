import { randomInt } from "@/experiments/double-auction/lib/random";
import { applicantCount, KEEPS, shortCandidateCounts, SIZES } from "./market";
import {
  newRun,
  openRound,
  resolveFeedbackMode,
  resolveRiskTask,
  resolveScoring,
  resolveStructures,
  resolveTimeLimit,
  settleCompanies,
  structureAt,
  transition,
  type NewRunOptions,
  type RobotConfig,
  type RobotEvent,
  type Run,
} from "./protocol";

export function createDemoMarkets(
  config: RobotConfig,
  attendance: number,
  sizes?: number[],
): Run[][] {
  const structures = resolveStructures(config.structures);
  const feedbackMode = resolveFeedbackMode(config);
  const options: NewRunOptions = {
    structures,
    scoring: resolveScoring(config.scoring),
    riskTask: resolveRiskTask(config.riskTask),
    roundTimeLimitSec: resolveTimeLimit(config.roundTimeLimitSec),
    practiceEnabled: config.practiceEnabled ?? true,
    protocolVersion: 2,
  };
  let feedbackPool: boolean[] = [];
  const nextFeedback = () => {
    if (feedbackMode !== "balanced") return feedbackMode === "both";
    if (!feedbackPool.length) {
      feedbackPool = randomInt(2) === 0 ? [true, false] : [false, true];
    }
    return feedbackPool.pop()!;
  };

  if (sizes) {
    const target = Math.max(config.humanGroupSize ?? 1, ...sizes);
    return sizes.map((n, group) => {
      const run = newRun(
        n,
        config.rounds,
        nextFeedback(),
        randomInt(2 ** 32),
        {
          ...config.marketParameters,
          listLength: Math.min(n, config.marketParameters.listLength),
        },
        options,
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
        nextFeedback(),
        randomInt(2 ** 32),
        config.marketParameters,
        options,
      ),
    ];
  });
}

// Only the first seat receives student input. Every other seat chooses a
// cutoff for its own candidate list and settles with firms in its own market.
export function advanceDemo(markets: Run[][], event: RobotEvent): Run[][] {
  const now = Date.now();
  const first = markets[0][0];
  let student = transition(first, first.version, event, now);
  // Simulated peers are always ready immediately, so never leave the solo demo
  // user waiting at a group sync barrier.
  if (student.stage === "ready") {
    const nextRound = student.round + 1;
    const isNewBlock =
      student.round === 0 ||
      structureAt(student, nextRound) !== structureAt(student, student.round);
    student = isNewBlock
      ? {
          ...student,
          version: student.version + 1,
          stage: "block_intro",
          stageDeadline: null,
        }
      : openRound({ ...student, version: student.version + 1 }, now);
  }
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
    if (event.type === "choose" && seats[0].company) {
      return settleCompanies(seats, now);
    }
    if (student.stage === "risk" || student.stage === "done")
      return seats.map((peer, firm) =>
        index === 0 && firm === 0 ? student : { ...peer, stage: "done" },
      );
    return seats;
  });
}
