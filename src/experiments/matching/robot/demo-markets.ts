import { REJECT_ALL, SCORE_CUTOFFS } from "./market";
import type { BankDataset } from "./bank";
import { randomInt } from "@/experiments/double-auction/lib/random";
import {
  assignParticipantPlan,
  getBankMarket,
  getPracticeMarket,
  getSequenceSpec,
} from "./bank";
import {
  newRun,
  normalizeRobotConfig,
  runPlan,
  transition,
  type RobotConfig,
  type RobotEvent,
  type Run,
} from "./protocol";
import {
  firstPeriodQuizCount,
  secondPeriodQuizCount,
  getPeriod1Quiz,
  getPeriod2Quiz,
} from "./tasks";

export function createDemoRuns(
  config: RobotConfig,
  attendance: number,
  firstIndex = 0,
): Run[] {
  const cfg = normalizeRobotConfig(config);
  return Array.from({ length: attendance }, (_, idx) => {
    const assigned = assignParticipantPlan(
      firstIndex + idx,
      config.formatOrder,
      cfg.thresholdDesign,
      cfg.kp,
    );
    return newRun({
      arrivalIndex: firstIndex + idx,
      config,
      sequenceId: assigned.sequenceId,
      bankId: assigned.bankId,
      swapHalves: assigned.swapHalves,
    });
  });
}

function stepSimulatedPeer(dataset: BankDataset, peer: Run, now: number): Run {
  if (peer.stage === "done") return peer;
  const spec = getSequenceSpec(
    peer.sequenceId,
    peer.thresholdDesign,
    !!peer.kp,
  );
  const plan = runPlan(dataset, peer);
  switch (peer.stage) {
    case "rules_p1":
      return transition(dataset, peer, peer.version, { type: "read_p1" }, now);
    case "intro_quiz_p1":
    case "intro_quiz_p2":
    case "intro_practice_p1":
    case "intro_practice_p2":
    case "intro_cutoff":
    case "extension_notice":
    case "intro_payment":
      return transition(
        dataset,
        peer,
        peer.version,
        { type: "start_activity" },
        now,
      );
    case "quiz_p1": {
      const qs = getPeriod1Quiz({
        locale: "en",
        context: peer.context,
        firstPeriodCount: firstPeriodQuizCount(peer.quizErrors),
        totalRounds: plan.length,
        baseYenPerPoint: peer.baseYenPerPoint,
        periodFormat: spec.period1Format,
      });
      const q = qs[peer.quizIndex];
      if (!q) return peer;
      const ans =
        q.kind === "choice"
          ? q.correct
          : ([...q.correct] as [number, number, number]);
      return transition(
        dataset,
        peer,
        peer.version,
        { type: "quiz_p1", answer: ans },
        now,
      );
    }
    case "practice_p1":
    case "practice_p2": {
      const m = getPracticeMarket(
        dataset,
        peer.stage === "practice_p1" ? 1 : 2,
      );
      const keep = Math.max(0, m.candidates.length - randomInt(4));
      return transition(
        dataset,
        peer,
        peer.version,
        {
          type: "practice_submit",
          ...(peer.kp && { cutoff: 50 }),
          acceptedIds: peer.kp
            ? []
            : m.candidates.slice(0, keep).map((c) => c.id),
          rtMs: 12000,
        },
        now,
      );
    }
    case "practice_p1_result":
    case "practice_p2_result":
      return transition(
        dataset,
        peer,
        peer.version,
        { type: "practice_advance" },
        now,
      );
    case "block_intro":
      return transition(
        dataset,
        peer,
        peer.version,
        { type: "start_block" },
        now,
      );
    case "decision": {
      const entry = plan[peer.round - 1];
      if (!entry) return peer;
      const m = getBankMarket(dataset, entry.marketId);
      if (entry.format === "cutoff")
        return transition(
          dataset,
          peer,
          peer.version,
          {
            type: "submit_decision",
            acceptedIds: [],
            cutoff:
              SCORE_CUTOFFS[randomInt(SCORE_CUTOFFS.length + 1)] ?? REJECT_ALL,
          },
          now,
        );
      const e =
        entry.marketType === "large_1x"
          ? randomInt(2)
          : entry.format === "T"
            ? randomInt(6)
            : randomInt(3);
      return transition(
        dataset,
        peer,
        peer.version,
        {
          type: "submit_decision",
          acceptedIds: m.candidates
            .slice(0, m.candidates.length - e)
            .map((c) => c.id),
          actionLog: [{ t: 5000, op: "cut", pos: e }],
          rtMs: 18000 + randomInt(15000),
          over90s: false,
        },
        now,
      );
    }
    case "result":
      return transition(dataset, peer, peer.version, { type: "advance" }, now);
    case "rules_p2":
      return transition(dataset, peer, peer.version, { type: "read_p2" }, now);
    case "quiz_p2": {
      const qs = getPeriod2Quiz({
        secondPeriodCount: secondPeriodQuizCount(peer.quizErrors),
        locale: "en",
        context: peer.context,
        firstPeriodCount: firstPeriodQuizCount(peer.quizErrors),
        totalRounds: plan.length,
        baseYenPerPoint: peer.baseYenPerPoint,
        periodFormat: spec.period2Format,
      });
      const q = qs[peer.quizIndex];
      if (!q || q.kind !== "choice") return peer;
      return transition(
        dataset,
        peer,
        peer.version,
        { type: "quiz_p2", answer: q.correct },
        now,
      );
    }
  }
}

// New arrivals need their own simulated history, never a copy of another
// participant's answers, scores or market sequence.
export function extendKpDemo(
  dataset: BankDataset,
  config: RobotConfig,
  runs: Run[],
  target: Run,
  attendance: number,
): Run[] {
  if (attendance <= runs.length) return runs;
  const now = Date.now();
  const added = createDemoRuns(config, attendance - runs.length, runs.length);
  return runs.concat(
    added.map((peer) => {
      for (let step = 0; step <= target.version; step++) {
        if (
          peer.stage === target.stage &&
          peer.round === target.round &&
          peer.quizIndex === target.quizIndex &&
          peer.practiceRecords.length === target.practiceRecords.length
        )
          return peer;
        peer = stepSimulatedPeer(dataset, peer, now);
      }
      throw new Error("Cannot align KP demo participants");
    }),
  );
}

export function advanceDemoRuns(
  dataset: BankDataset,
  runs: Run[],
  event: RobotEvent,
  advancePeers = true,
  studentIndex = 0,
  pauses?: import("../control").BreakTime[],
): Run[] {
  const now = Date.now();
  const current = runs[studentIndex];
  const student = transition(
    dataset,
    current,
    current.version,
    event,
    now,
    pauses,
  );
  return runs.map((r, i) => {
    if (i === studentIndex) return student;
    if (
      !advancePeers ||
      (student.kp && student.stage === "quiz_p1" && student.quizWrong)
    )
      return r;
    let peer = stepSimulatedPeer(dataset, r, now);
    if (student.stage === "done") {
      let guard = 0;
      while (peer.stage !== "done" && guard++ < 150) {
        peer = stepSimulatedPeer(dataset, peer, now);
      }
    }
    return peer;
  });
}
