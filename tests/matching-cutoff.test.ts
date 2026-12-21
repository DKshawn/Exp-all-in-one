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
  advanceDemoRuns,
  createDemoRuns,
  extendKpDemo,
} from "../src/experiments/matching/robot/demo-markets";
import {
  REJECT_ALL,
  SCORE_CUTOFFS,
} from "../src/experiments/matching/robot/market";
import { buildThresholdProfile } from "../src/experiments/matching/robot/threshold-market";
import { robotBank } from "../src/experiments/matching/server/robot-bank";
import {
  DEFAULT_ROBOT_CONFIG,
  matchingBonus,
  OSF_CONFIG,
  computeFinalSummary,
  newRun,
  normalizeRobotConfig,
  participantState,
  runPlan,
  transition,
} from "../src/experiments/matching/robot/protocol";

test("All 180 sequence/bank pairs use the Williams orders and balanced prefixes", () => {
  const orders =
    "129384756 231495867 342516978 453627189 564738291 675849312 786951423 897162534 918273645 657483921 768594132 879615243 981726354 192837465 213948576 324159687 435261798 546372819".split(
      " ",
    );
  const types = [
    "S10",
    "S20",
    "S50",
    "S200",
    "L10",
    "L50",
    "L100",
    "L200",
    "L2000",
  ];
  for (const [idx, order] of orders.entries())
    for (let bankId = 1; bankId <= 10; bankId++)
      for (const schedule of ["full", "short"] as const) {
        const plan = buildRoundPlan(robotBank, {
          sequenceId: idx + 1,
          bankId,
          schedule,
          swapHalves: false,
        });
        const size = schedule === "full" ? 4 : 3;
        assert.equal(new Set(plan.map((r) => r.marketId)).size, size * 9);
        assert.equal(plan.length, size * 9);
        for (const [i, r] of plan.entries()) {
          assert.equal(
            r.marketType,
            types[Number(order[Math.floor(i / size)]) - 1],
          );
          assert.equal(r.format, "cutoff");
          assert.equal(r.period, 1);
          assert.equal(r.multiplier, 1);
          assert.equal(r.blockIndex, Math.floor(i / size) + 1);
          assert.equal(r.roundInBlock, (i % size) + 1);
        }
        assert.deepEqual(
          plan.map((r) => r.marketId).sort(),
          Object.values(robotBank.threshold!.banks[bankId - 1])
            .flatMap((group) => group.slice(0, size))
            .sort(),
        );
      }
  const seats = Array.from({ length: 40 }, (_, i) =>
    assignParticipantPlan(i, "balanced", true),
  );
  for (const [i, a] of seats.entries()) {
    assert.equal(a.sequenceId, (i % 18) + 1);
    assert.equal(a.bankId, (i % 10) + 1);
  }
});
test("KP balances positions at every prefix without simultaneous repeats in 90 seats", () => {
  for (const schedule of ["full", "short"] as const) {
    const size = schedule === "full" ? 4 : 3;
    const rounds = Array.from({ length: size * 9 }, () => new Set<string>());
    const counts = new Map<string, number[]>();
    for (let i = 0; i < 90; i++) {
      const seat = assignParticipantPlan(i, "balanced", true);
      const config = { ...DEFAULT_ROBOT_CONFIG, schedule };
      const plan = runPlan(robotBank, newRun({ ...seat, config }));
      const saved = { ...config };
      delete saved.balancedQuestionOrder;
      const old = newRun({ ...seat, config: saved });
      assert.equal(old.balancedQuestionOrder, false);
      delete old.balancedQuestionOrder;
      const original = runPlan(robotBank, old);
      for (const [j, r] of plan.entries()) {
        assert.equal(r.marketType, original[j].marketType);
        const bank = robotBank.threshold!.banks[seat.bankId - 1];
        const ids = bank[r.marketType as keyof typeof bank].slice(0, size);
        const shift = (seat.sequenceId + seat.bankId - 2) % size;
        assert.equal(original[j].marketId, ids[(j + shift) % size]);
        assert.ok(ids.includes(r.marketId));
        assert.equal(rounds[j].has(r.marketId), false);
        rounds[j].add(r.marketId);
        const freq = counts.get(r.marketId) ?? Array(size).fill(0);
        freq[j % size]++;
        counts.set(r.marketId, freq);
        assert.ok(Math.max(...freq) - Math.min(...freq) <= 1);
      }
      if (i + 1 === size * 10) {
        assert.equal(counts.size, size * 90);
        for (const freq of counts.values())
          assert.deepEqual(freq, Array(size).fill(1));
      }
    }
  }
});

test("KP demo controls the selected arrival and keeps practice outside the paid plan", () => {
  const config = { ...DEFAULT_ROBOT_CONFIG, quizEnabled: false };
  const seat = 10;
  let runs = createDemoRuns(config, 11);
  const initial = runPlan(robotBank, runs[seat]);
  assert.equal(runs[seat].sequenceId, 11);
  assert.equal(runs[seat].bankId, 1);
  assert.equal(initial[0].marketType, "L100");
  const step = (event: Parameters<typeof advanceDemoRuns>[2]) => {
    runs = advanceDemoRuns(robotBank, runs, event, true, seat);
  };
  step({ type: "start_activity" });
  step({ type: "start_activity" });
  step({ type: "practice_submit", cutoff: 40, acceptedIds: [] });
  assert.equal(runs[seat].practiceRecords[0].payoff, 40);
  assert.equal(runs[0].practiceRecords[0].payoff, 0);
  step({ type: "practice_advance" });
  step({ type: "practice_submit", cutoff: 50, acceptedIds: [] });
  assert.equal(runs[seat].practiceRecords[1].payoff, 87);
  step({ type: "practice_advance" });
  assert.equal(runs[seat].records.length, 0);
  assert.deepEqual(runPlan(robotBank, runs[seat]), initial);
  const saved = { ...config };
  delete saved.practiceVersion;
  const legacy = createDemoRuns(saved, 1)[0];
  assert.equal(legacy.practiceVersion, 1);
  const [first, second] = robotBank.threshold!.practiceV2!;
  assert.deepEqual(
    first.cfPayoffs,
    SCORE_CUTOFFS.map((c) => (c <= 40 ? 40 : 0)),
  );
  assert.deepEqual(
    second.cfPayoffs,
    SCORE_CUTOFFS.map((c) => (c < 50 ? 48 : c < 90 ? 87 : 0)),
  );
});

test("KP demo switching preserves seat histories, round and market assignment", () => {
  for (const schedule of ["short", "full"] as const) {
    const cfg = {
      ...DEFAULT_ROBOT_CONFIG,
      schedule,
      quizEnabled: false,
      practiceEnabled: false,
    };
    let runs = createDemoRuns(cfg, 1);
    for (const type of ["start_activity", "start_block"] as const)
      runs = advanceDemoRuns(robotBank, runs, { type });
    const first = runs[0];
    runs = extendKpDemo(robotBank, cfg, runs, first, 11);
    assert.equal(runs[0], first);
    assert.equal(runs[10].stage, "decision");
    assert.equal(runPlan(robotBank, runs[10])[0].marketType, "L100");
    runs = advanceDemoRuns(
      robotBank,
      runs,
      { type: "submit_decision", acceptedIds: [], cutoff: 35 },
      true,
      10,
    );
    const selected = runs[10];
    assert.equal(selected.records[0].cutoff, 35);
    assert.equal(
      selected.records[0].marketId,
      runPlan(robotBank, selected)[0].marketId,
    );
    assert.notEqual(runs[0].records[0].marketId, selected.records[0].marketId);
    runs = extendKpDemo(robotBank, cfg, runs, selected, 21);
    assert.equal(runs[20].stage, "result");
    assert.equal(runs[10], selected);
    runs = advanceDemoRuns(robotBank, runs, { type: "advance" }, true, 20);
    assert.ok(runs.every((r) => r.round === 2 && r.stage === "decision"));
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
  let start = newRun({
    now: 100,
    config: {
      ...DEFAULT_ROBOT_CONFIG,
      quizEnabled: false,
      practiceEnabled: false,
    },
    sequenceId: 5,
    bankId: 1,
    swapHalves: false,
  });
  start = transition(
    robotBank,
    start,
    start.version,
    { type: "start_activity" },
    20,
  );
  start = transition(
    robotBank,
    start,
    start.version,
    { type: "start_block" },
    100,
  );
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
    [5, 10],
    [9, 2000],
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
    run = transition(
      robotBank,
      run,
      run.version,
      { type: "start_activity" },
      1,
    );
    run = transition(robotBank, run, run.version, { type: "start_block" }, 1);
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
      if (run.stage === "block_intro")
        run = transition(
          robotBank,
          run,
          run.version,
          { type: "start_block" },
          4,
        );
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
    assert.equal(col(rows[0], "baseline_payoff"), record.cfPayoffs[0]);
  }
});

for (const schedule of ["full", "short"] as const) {
  test(`Every ${schedule} sequence shows feedback after each decision and settles the actual draw`, () => {
    for (let sequenceId = 1; sequenceId <= 18; sequenceId++) {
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
      r = transition(robotBank, r, r.version, { type: "start_activity" }, 1);
      for (const entry of plan) {
        if (r.stage === "block_intro")
          r = transition(robotBank, r, r.version, { type: "start_block" }, 1);
        if (entry.format === "cutoff") {
          const view = participantState(robotBank, r);
          assert.equal(
            view.decision?.k,
            getBankMarket(robotBank, entry.marketId).k,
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
        if (result.k < result.n) {
          assert.equal(
            result.candidateCount,
            getBankMarket(robotBank, entry.marketId).candidateCount,
          );
        } else {
          assert.ok(!("candidateCount" in result));
        }
        r = transition(robotBank, r, r.version, { type: "advance" }, 160);
      }
      assert.equal(r.stage, "done");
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
test("All 7,200 saved cutoff outcomes match independent applicant-proposing DA", () => {
  const bank = robotBank.threshold!;
  assert.equal(Object.keys(bank.markets).length, 360);
  for (const market of Object.values(bank.markets)) {
    const { n, k, seat, scores, preferences, ranks } = buildThresholdProfile(
      market.n,
      market.k,
      market.seed,
    );
    if (n === 10) assert.ok(market.cfPayoffs[0] > 0);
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

test("OSF locks the bank design and independently rounds the selected bonus", () => {
  const locked = normalizeRobotConfig({
    paymentPlan: "osf-v1",
    schedule: "short",
    context: "neutral",
    quizEnabled: false,
    practiceEnabled: false,
    baseYenPerPoint: 30,
  });
  assert.deepEqual(locked, OSF_CONFIG);
  const [run] = createDemoRuns(locked, 1);
  assert.equal(run.paymentPlan, "osf-v1");
  assert.equal(runPlan(robotBank, run).length, 36);
  for (const [points, units, yen] of [
    [0, 0, 0],
    [1, 1, 107],
    [13, 1, 107],
    [14, 2, 213],
    [40, 3, 320],
    [41, 4, 427],
    [72, 6, 640],
    [80, 6, 640],
    [81, 7, 747],
    [100, 8, 853],
  ]) {
    assert.deepEqual(matchingBonus(points, 8, run.paymentPlan), {
      rawYen: points * 8,
      paymentUnits: units,
      paidYen: yen,
    });
  }
  const { headers, rows } = robotExportRows(robotBank, "test", [
    { market: 1, nickname: "Test", robot_state: run },
  ]);
  assert.equal(rows[0].length, headers.length);
  assert.equal(rows[0][headers.indexOf("payment_plan")], "osf-v1");
  assert.equal(rows[0][headers.indexOf("paid_yen")], null);
  assert.equal(rows[0][headers.indexOf("matching_units")], null);
  const custom = normalizeRobotConfig({
    ...DEFAULT_ROBOT_CONFIG,
    paymentPlan: "custom",
    baseYenPerPoint: 17,
    schedule: "short",
  });
  assert.equal(custom.schedule, "short");
  assert.equal(custom.baseYenPerPoint, 17);
  assert.equal(matchingBonus(72, 17, custom.paymentPlan).paidYen, 1224);
  assert.equal(
    normalizeRobotConfig({ ...DEFAULT_ROBOT_CONFIG, baseYenPerPoint: 8 })
      .baseYenPerPoint,
    30,
  );
});
