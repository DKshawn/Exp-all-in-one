import assert from "node:assert/strict";
import test from "node:test";
import {
  assignParticipantPlan,
  buildRoundPlan,
  getBankMarket,
} from "../src/experiments/matching/robot/bank";
import { SCORE_CUTOFFS } from "../src/experiments/matching/robot/market";
import { buildThresholdProfile } from "../src/experiments/matching/robot/threshold-market";
import { robotBank } from "../src/experiments/matching/server/robot-bank";
import {
  DEFAULT_ROBOT_CONFIG,
  newRun,
  normalizeRobotConfig,
  participantState,
  runPlan,
  transition,
} from "../src/experiments/matching/robot/protocol";

test("Eight sequences cross ten banks and both halves with the same seven four-round treatments", () => {
  const combinations = new Set<string>();
  for (let i = 0; i < 160; i++) {
    const assignment = assignParticipantPlan(i, "balanced", true);
    combinations.add(JSON.stringify(assignment));
    const plan = buildRoundPlan(robotBank, {
      ...assignment,
      schedule: "full",
      thresholdDesign: true,
    });
    assert.equal(new Set(plan.map((r) => r.marketId)).size, 28);
    const counts = new Map<string, number>();
    for (const r of plan) {
      const condition = r.format + "-" + r.marketType;
      counts.set(condition, (counts.get(condition) ?? 0) + 1);
      assert.equal(r.multiplier, 1);
    }
    assert.equal(counts.size, 7);
    assert.ok([...counts.values()].every((count) => count === 4));
    const linePeriod = plan.filter(
      (r) => r.format === "T" || r.format === "cutoff",
    );
    const listPeriod = plan.filter(
      (r) => r.format === "L" || r.format === "LS",
    );
    assert.deepEqual(
      [
        ...new Set(
          linePeriod.filter((r) => r.format === "T").map((r) => r.marketType),
        ),
      ].reverse(),
      [...new Set(listPeriod.map((r) => r.marketType))],
    );
  }
  assert.equal(combinations.size, 160);
  const older = {
    protocolVersion: 3 as const,
    schedule: "full",
    baseYenPerPoint: 24,
  };
  const oldRun = newRun({
    config: normalizeRobotConfig(older),
    sequenceId: 1,
    bankId: 1,
    swapHalves: false,
  });
  assert.equal(oldRun.baseYenPerPoint, 24);
  assert.equal(
    runPlan(robotBank, oldRun).filter((r) => r.multiplier === 3).length,
    8,
  );
});

test("A threshold decision exposes the full score distribution and validates and records a single numeric choice", () => {
  const intro = newRun({
    now: 100,
    config: {
      ...DEFAULT_ROBOT_CONFIG,
      quizEnabled: false,
      practiceEnabled: false,
    },
    sequenceId: 3,
    bankId: 1,
    swapHalves: false,
  });
  assert.equal(intro.stage, "intro_cutoff");
  assert.equal(intro.openedAt, 0);
  const firstView = participantState(robotBank, intro);
  assert.deepEqual(firstView.cutoffIntro, { n: 2000, k: 10 });
  assert.equal(firstView.decision, null);
  const start = transition(
    robotBank,
    intro,
    intro.version,
    { type: "start_activity" },
    100,
  );
  assert.equal(start.round, intro.round);
  assert.equal(start.openedAt, 100);
  const decision = participantState(robotBank, start).decision!;
  assert.equal(decision.format, "cutoff");
  assert.equal(decision.k, 10);
  assert.deepEqual(decision.candidates, []);
  assert.equal(
    decision.histogram!.reduce((a, b) => a + b),
    2000,
  );
  for (const key of [
    "seed",
    "seat",
    "cfPayoffs",
    "cfMatchedIds",
    "preferences",
    "eligibleIds",
  ])
    assert.ok(!(key in decision));
  for (const cutoff of [undefined, -5, 4, 100])
    assert.throws(() =>
      transition(
        robotBank,
        start,
        start.version,
        { type: "submit_decision", acceptedIds: [], cutoff },
        101,
      ),
    );
  assert.throws(() =>
    transition(
      robotBank,
      start,
      start.version,
      { type: "submit_decision", acceptedIds: ["A"], cutoff: 0 },
      101,
    ),
  );
  for (const cutoff of SCORE_CUTOFFS) {
    const event = { type: "submit_decision" as const, acceptedIds: [], cutoff };
    const end = transition(robotBank, start, start.version, event, 101);
    const record = end.records[0];
    assert.equal(record.cutoff, cutoff);
    assert.equal(record.yenPerPoint, 30);
    assert.equal(
      record.excludedCount,
      decision
        .histogram!.slice(0, Math.max(0, cutoff - 1))
        .reduce((a, b) => a + b, 0),
    );
    assert.equal(record.payoff, record.cfPayoffs[cutoff / 5]);
    const result = participantState(robotBank, end).result!;
    assert.equal(result.cutoff, cutoff);
    assert.equal(
      result.acceptAllPayoff,
      result.matchedId === null ? record.cfPayoffs[0] : null,
    );
    assert.equal(transition(robotBank, end, start.version, event, 102), end);
    assert.throws(() =>
      transition(
        robotBank,
        end,
        start.version,
        { ...event, cutoff: (cutoff + 5) % 100 },
        102,
      ),
    );
  }
});

test("Every standard sequence introduces the cutoff only before its first cutoff decision", () => {
  for (let sequenceId = 1; sequenceId <= 8; sequenceId++) {
    let r = newRun({
      config: {
        ...DEFAULT_ROBOT_CONFIG,
        quizEnabled: false,
        practiceEnabled: false,
      },
      sequenceId,
      bankId: 1,
      swapHalves: false,
      now: 1,
    });
    const plan = runPlan(robotBank, r);
    const firstCutoff = plan.find((entry) => entry.format === "cutoff")!;
    for (const entry of plan) {
      if (r.stage === "rules_p2")
        r = transition(robotBank, r, r.version, { type: "read_p2" }, 1);
      if (entry.round === firstCutoff.round) {
        const s = participantState(robotBank, r);
        assert.equal(s.stage, "intro_cutoff");
        assert.equal(s.period, entry.period);
        assert.equal(s.taskProgress.completed, entry.round - 1);
        assert.equal(
          s.cutoffIntro?.k,
          entry.marketType === "short2000" ? 10 : 2000,
        );
        const next = { type: "start_activity" } as const;
        const opened = transition(robotBank, r, r.version, next, 100);
        assert.equal(
          transition(robotBank, opened, r.version, next, 101),
          opened,
        );
        assert.equal(opened.openedAt, 100);
        r = opened;
      }
      assert.equal(r.stage, "decision");
      assert.equal(r.round, entry.round);
      r = transition(
        robotBank,
        r,
        r.version,
        {
          type: "submit_decision",
          acceptedIds: [],
          ...(entry.format === "cutoff" && { cutoff: 50 }),
        },
        150,
      );
      assert.equal(r.stage, "result");
      r = transition(robotBank, r, r.version, { type: "advance" }, 160);
    }
    assert.equal(r.stage, "intro_payment");
  }
});

// Check the bundled answers with a separate, batched implementation of DA:
// all free applicants propose simultaneously before the next wave.
test("All 1,600 saved cutoff outcomes match independent applicant-proposing DA", () => {
  const bank = robotBank.threshold!;
  assert.equal(Object.keys(bank.markets).length, 80);
  for (const market of Object.values(bank.markets)) {
    const { n, k, seat, scores, preferences, ranks } = buildThresholdProfile(
      market.n,
      market.k,
      market.seed,
    );
    assert.equal(market.seat, seat);
    const histogram = Array<number>(100).fill(0);
    for (const score of scores) histogram[score - 1]++;
    assert.deepEqual(market.histogram, histogram);
    for (const [idx, cutoff] of SCORE_CUTOFFS.entries()) {
      const held = new Int32Array(n).fill(-1),
        next = new Uint16Array(n);
      let free = Array.from({ length: n }, (_, i) => i);
      while (free.length) {
        const rejected: number[] = [];
        for (const a of free) {
          const f = preferences[a * k + next[a]++];
          const incumbent = held[f];
          if (
            (f !== seat || scores[a] >= cutoff) &&
            (incumbent < 0 || ranks[f * n + a] < ranks[f * n + incumbent])
          ) {
            held[f] = a;
            if (incumbent >= 0 && next[incumbent] < k) rejected.push(incumbent);
          } else if (next[a] < k) rejected.push(a);
        }
        free = rejected;
      }
      const hired = held[seat];
      assert.equal(
        market.cfPayoffs[idx],
        hired < 0 ? 0 : scores[hired],
        market.id,
      );
      assert.equal(
        market.cfMatchedIds[idx],
        hired < 0 ? null : String(hired + 1),
        market.id,
      );
    }
    assert.equal(getBankMarket(robotBank, market.id), market);
  }
});
