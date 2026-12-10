import assert from "node:assert/strict";
import test from "node:test";
import {
  assignParticipantPlan,
  buildRoundPlan,
  getBankMarket,
  getScheduleCounts,
} from "../src/experiments/matching/robot/bank";
import { robotExportRows } from "../src/experiments/matching/robot/export";
import {
  REJECT_ALL,
  SCORE_CUTOFFS,
} from "../src/experiments/matching/robot/market";
import { buildThresholdProfile } from "../src/experiments/matching/robot/threshold-market";
import { robotBank } from "../src/experiments/matching/server/robot-bank";
import {
  DEFAULT_ROBOT_CONFIG,
  computeFinalSummary,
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

test("The 21-round fallback draws the first three markets per treatment across all assignments", () => {
  const config = normalizeRobotConfig({
    ...DEFAULT_ROBOT_CONFIG,
    schedule: "short",
    baseYenPerPoint: 20,
  });
  assert.equal(config.baseYenPerPoint, 30);
  assert.equal(config.thresholdDesign, true);
  for (let seat = 0; seat < 160; seat++) {
    const assignment = assignParticipantPlan(seat, "balanced", true);
    const plan = runPlan(robotBank, newRun({ config, ...assignment }));
    const bank = robotBank.banks[assignment.bankId - 1];
    const thresholds = robotBank.threshold!.banks[assignment.bankId - 1];
    const expected = [
      bank.small1xA,
      bank.small1xB,
      bank.small1xLS,
      bank.large1xA,
      bank.large1xB,
      thresholds.short2000,
      thresholds.complete2000,
    ].flatMap((ids) => ids.slice(0, 3));
    assert.equal(plan.length, 21);
    assert.deepEqual(plan.map((r) => r.marketId).sort(), expected.sort());
    assert.ok(plan.every((r) => r.multiplier === 1));
    const lines = plan.filter((r) => r.format === "T" || r.format === "cutoff");
    assert.equal(lines.length, 12);
    assert.ok(
      lines.every(
        (r) => r.period === (assignment.formatOrder === "T_first" ? 1 : 2),
      ),
    );
    const full = buildRoundPlan(robotBank, {
      ...assignment,
      schedule: "full",
      thresholdDesign: true,
    });
    const blockOrder = (rounds: typeof plan) => [
      ...new Set(rounds.map((r) => r.period + ":" + r.marketType)),
    ];
    assert.deepEqual(blockOrder(plan), blockOrder(full));
  }
});

test("Teaching presets and saved short runs retain their legacy markets and rates", () => {
  const opts = { bankId: 2, sequenceId: 10, swapHalves: false };
  const saved = normalizeRobotConfig({
    protocolVersion: 3,
    schedule: "short",
    baseYenPerPoint: 27,
  });
  assert.equal(saved.schedule, "classroom20");
  assert.equal(saved.baseYenPerPoint, 27);
  const teaching = newRun({ config: saved, ...opts });
  const savedRun = {
    ...teaching,
    schedule: "short" as const,
    thresholdDesign: undefined,
  };
  assert.deepEqual(runPlan(robotBank, teaching), runPlan(robotBank, savedRun));
  assert.equal(participantState(robotBank, savedRun).totalRounds, 20);
  for (const [schedule, rounds] of [
    ["classroom20", 20],
    ["quick", 7],
  ] as const) {
    const config = normalizeRobotConfig({
      ...DEFAULT_ROBOT_CONFIG,
      schedule,
      baseYenPerPoint: 22,
    });
    assert.equal(config.baseYenPerPoint, 22);
    assert.equal(config.thresholdDesign, false);
    const plan = runPlan(robotBank, newRun({ config, ...opts }));
    assert.equal(plan.length, rounds);
    assert.ok(plan.some((r) => r.multiplier === 3));
    assert.ok(plan.every((r) => r.format !== "cutoff"));
  }
});

test("A threshold decision exposes the full score distribution and validates and records a single numeric choice", () => {
  const start = newRun({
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
  assert.equal(start.stage, "decision");
  assert.equal(start.round, 1);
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
    "candidateCount",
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
      result.candidateCount,
      getBankMarket(robotBank, record.marketId).candidateCount,
    );
    assert.deepEqual(result.cfPayoffs, record.cfPayoffs);
    assert.equal(result.selectedReferenceIndex, cutoff / 5);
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

test("Both 2,000-applicant markets record an explicit decline-all separately and settle it at zero", () => {
  for (const [sequenceId, k] of [
    [3, 10],
    [4, 2000],
  ]) {
    let run = newRun({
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
    const first = run;
    const submit = {
      type: "submit_decision" as const,
      acceptedIds: [],
      cutoff: REJECT_ALL,
      actionLog: [{ t: 1, op: "reject_all" as const }],
    } satisfies Parameters<typeof transition>[3];
    assert.throws(() =>
      transition(
        robotBank,
        first,
        first.version,
        { ...submit, acceptedIds: ["A"] },
        2,
      ),
    );
    run = transition(robotBank, first, first.version, submit, 2);
    const record = run.records[0];
    assert.equal(record.k, k);
    assert.equal(record.cutoff, REJECT_ALL);
    assert.equal(record.matchedId, null);
    assert.equal(record.payoff, 0);
    assert.equal(record.excludedCount, 2000);
    assert.equal(record.truncated, true);
    assert.deepEqual(record.actionLog, submit.actionLog);
    const result = participantState(robotBank, run).result!;
    assert.equal(result.cutoff, REJECT_ALL);
    assert.deepEqual(result.cfPayoffs, record.cfPayoffs);
    assert.equal(result.selectedReferenceIndex, null);
    assert.equal(transition(robotBank, run, first.version, submit, 3), run);
    assert.throws(() =>
      transition(robotBank, run, first.version, { ...submit, cutoff: 95 }, 3),
    );

    // Fix the payment draw so the completed experiment settles this exact decision.
    run = { ...run, paidRound: 1 };
    for (const entry of runPlan(robotBank, run).slice(1)) {
      run = transition(robotBank, run, run.version, { type: "advance" }, 4);
      if (run.stage === "rules_p2")
        run = transition(robotBank, run, run.version, { type: "read_p2" }, 4);
      run = transition(
        robotBank,
        run,
        run.version,
        {
          type: "submit_decision",
          acceptedIds: [],
          ...(entry.format === "cutoff" && { cutoff: 95 }),
        },
        5,
      );
    }
    const summary = computeFinalSummary(run);
    assert.equal(summary.paidRound, 1);
    assert.equal(summary.paidPoints, 0);
    assert.equal(summary.paidYen, 0);
    const { headers, rows } = robotExportRows(robotBank, "TEST", [
      { market: 1, nickname: "test", robot_state: run },
    ]);
    const col = (r: unknown[], name: string) => {
      assert.ok(headers.includes(name));
      return r[headers.indexOf(name)];
    };
    assert.equal(col(rows[0], "cutoff_reject_all"), 1);
    assert.equal(col(rows[0], "score_cutoff"), null);
    assert.equal(col(rows[0], "paid_yen"), 0);
    assert.equal(col(rows[0], "selected_for_payment"), 1);
    assert.equal(col(rows[1], "cutoff_reject_all"), 0);
    assert.equal(col(rows[1], "score_cutoff"), 95);
    assert.equal(
      col(
        rows.find((row) => col(row, "format") !== "cutoff")!,
        "cutoff_reject_all",
      ),
      null,
    );
  }
});

for (const schedule of ["full", "short"] as const) {
  test(`Every ${schedule} sequence shows feedback after each decision and settles the actual draw`, () => {
    for (let sequenceId = 1; sequenceId <= 8; sequenceId++) {
      let r = newRun({
        config: {
          ...DEFAULT_ROBOT_CONFIG,
          schedule,
          quizEnabled: false,
          practiceEnabled: false,
        },
        sequenceId,
        bankId: 1,
        swapHalves: false,
        now: 1,
      });
      const plan = runPlan(robotBank, r);
      for (const entry of plan) {
        if (r.stage === "rules_p2")
          r = transition(robotBank, r, r.version, { type: "read_p2" }, 1);
        if (entry.format === "cutoff") {
          const view = participantState(robotBank, r);
          assert.equal(
            view.decision?.k,
            entry.marketType === "short2000" ? 10 : 2000,
          );
          assert.equal(view.taskProgress.completed, entry.round - 1);
          assert.ok(view.openedAt > 0);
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
        const result = participantState(robotBank, r).result!;
        assert.deepEqual(
          result.cfPayoffs,
          getBankMarket(robotBank, entry.marketId).cfPayoffs,
        );
        const selected =
          entry.format === "cutoff"
            ? SCORE_CUTOFFS.indexOf(50)
            : result.candidates.length;
        assert.equal(result.selectedReferenceIndex, selected);
        assert.equal(result.cfPayoffs[selected], result.payoff);
        if (entry.marketType === "short2000") {
          assert.equal(
            result.candidateCount,
            getBankMarket(robotBank, entry.marketId).candidateCount,
          );
        } else {
          assert.ok(!("candidateCount" in result));
        }
        r = transition(robotBank, r, r.version, { type: "advance" }, 160);
      }
      assert.equal(r.stage, "intro_payment");
      const summary = computeFinalSummary(r);
      const total = getScheduleCounts(schedule).totalRounds;
      assert.ok(summary.paidRound! >= 1 && summary.paidRound! <= total);
      assert.equal(
        summary.paidYen,
        r.records[summary.paidRound! - 1].payoff * 30,
      );
      const csv = robotExportRows(robotBank, "QA", [
        { market: 1, nickname: "QA", robot_state: r },
      ]);
      assert.equal(csv.rows.length, total);
      assert.ok(
        csv.rows.every(
          (row) =>
            row[csv.headers.indexOf("protocol")] === `kojima-cutoff-${total}`,
        ),
      );
    }
  });
}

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
    if (k < n) {
      let listedFirm = 0;
      for (let applicant = 0; applicant < n; applicant++) {
        const list = preferences.subarray(applicant * k, (applicant + 1) * k);
        if (list.includes(seat)) listedFirm++;
      }
      assert.equal(market.candidateCount, listedFirm, market.id);
    } else {
      assert.ok(!("candidateCount" in market));
    }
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
