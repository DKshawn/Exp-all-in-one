import { parseCsv } from "./helpers/parse-csv";
import { robotBank } from "../src/experiments/matching/server/robot-bank";
import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { localDatabase, migrate } from "../src/lib/server/database";
import { MatchingService } from "../src/experiments/matching/server/service";
import {
  assignParticipantPlan,
  BANK_COUNT,
  buildRoundPlan,
  getAllBankMarkets,
  getBankMarket,
  getPracticeMarket,
  getScheduleCounts,
  getSequenceSpec,
} from "../src/experiments/matching/robot/bank";
import {
  advanceDemoRuns,
  createDemoRuns,
} from "../src/experiments/matching/robot/demo-markets";
import { classroomRobotCsv } from "../src/experiments/matching/server/legacy-robot/export";
import { createHash } from "node:crypto";
import { robotCsv } from "../src/experiments/matching/robot/export";
import { roundResultMessage } from "../src/experiments/matching/robot/result-message";
import {
  analyzeRankingSubmission,
  buildSparseMarket,
  computeCutoffProfile,
  evaluateSubmission,
  LARGE_N,
  LIST_K,
  runSparseDA,
  SMALL_N,
  verifyFourByFourExample,
} from "../src/experiments/matching/robot/market";
import {
  DEFAULT_ROBOT_CONFIG as currentConfig,
  computeFinalSummary,
  newRun,
  participantState,
  studentPresentation,
  runPlan,
  transition,
  type RobotEvent,
  type Run,
} from "../src/experiments/matching/robot/protocol";
import {
  getPeriod1Quiz,
  getPeriod2Quiz,
  getVocab,
  type WordingContext,
} from "../src/experiments/matching/robot/tasks";
import { seededRandom } from "../src/lib/seeded-random";
import type { UiLanguage } from "../src/lib/ui-language";

const TEACHER_KEY = process.env.TEACHER_ACCESS_KEY ?? "";

test("round feedback uses the submitted score boundary and the actual match independently", () => {
  const cards = [
    { id: "A", value: 65 },
    { id: "B", value: 96 },
    { id: "C", value: 74 },
    { id: "D", value: 74 },
  ];
  const message = (
    acceptedIds: string[],
    matchedId: string | null,
    payoff: number,
  ) =>
    roundResultMessage(cards, { acceptedIds, matchedId, payoff }, "job", "ja");
  assert.equal(
    message(["D", "B", "C"], "B", 96),
    "あなたは65～74点の間に基準点を設置し、結果、96点の応募者を採用できました。",
  );
  assert.equal(
    message(["D", "B", "C"], null, 0),
    "あなたは65～74点の間に基準点を設置し、結果、誰も採用できませんでした。",
  );
  assert.match(
    message(["B", "D"], "D", 74),
    /^あなたは74点の応募者の一部を受け入れ、/,
  );
  assert.match(
    message(["A", "B"], "A", 65),
    /^あなたは2人を受入可能欄に入れ、/,
  );
  assert.match(message([], null, 0), /^あなたは全員を断り、/);
  assert.match(
    message(["B", "D", "A", "C"], null, 0),
    /^あなたは全員を受け入れ、結果、誰も採用できませんでした/,
  );
});

function completeRun(
  initial: Run,
  introduceRankError = false,
  stopBeforeFinal = false,
): Run {
  let r = initial;
  let now = 1_700_000_000_000;
  const act = (e: RobotEvent) => {
    now += 4000;
    r = transition(robotBank, r, r.version, e, now);
  };
  let guard = 0;
  while (r.stage !== "done" && guard++ < 400) {
    const spec = getSequenceSpec(r.sequenceId);
    const plan = runPlan(robotBank, r);
    if (stopBeforeFinal && r.stage === "decision" && r.round === plan.length)
      break;
    if (r.stage.startsWith("intro_")) {
      act({ type: "start_activity" });
    } else if (r.stage === "rules_p1") {
      act({ type: "read_p1" });
    } else if (r.stage === "quiz_p1") {
      const qs = getPeriod1Quiz({
        locale: "en",
        context: r.context,
        totalRounds: plan.length,
        baseYenPerPoint: r.baseYenPerPoint,
        periodFormat: spec.period1Format,
      });
      const q = qs[r.quizIndex];
      act({
        type: "quiz_p1",
        answer:
          q.kind === "choice"
            ? q.correct
            : ([...q.correct] as [number, number, number]),
      });
    } else if (r.stage === "practice_p1" || r.stage === "practice_p2") {
      const m = getPracticeMarket(robotBank, r.stage === "practice_p1" ? 1 : 2);
      act({
        type: "practice_submit",
        acceptedIds: m.candidates.slice(0, 5).map((c) => c.id),
        actionLog: [{ t: 1200, op: "cut", pos: 3 }],
        rtMs: 1200,
      });
    } else if (
      r.stage === "practice_p1_result" ||
      r.stage === "practice_p2_result"
    ) {
      act({ type: "practice_advance" });
    } else if (r.stage === "decision") {
      const entry = plan[r.round - 1];
      const m = getBankMarket(robotBank, entry.marketId);
      let acceptedIds = m.candidates.slice(0, 6).map((c) => c.id);
      if (introduceRankError && entry.format === "L") {
        // Reverse order to trigger a rank-order error deliberately
        acceptedIds = [...m.candidates.map((c) => c.id)].reverse().slice(0, 6);
      }
      act({
        type: "submit_decision",
        ...(entry.format === "cutoff" ? { cutoff: 45 } : {}),
        acceptedIds,
        actionLog: [
          { t: 2500, op: entry.format === "T" ? "cut" : "accept", pos: 4 },
        ],
        rtMs: 2500,
      });
    } else if (r.stage === "result") {
      act({ type: "advance" });
    } else if (r.stage === "rules_p2") {
      act({ type: "read_p2" });
    } else if (r.stage === "quiz_p2") {
      const qs = getPeriod2Quiz({
        locale: "en",
        context: r.context,
        totalRounds: plan.length,
        baseYenPerPoint: r.baseYenPerPoint,
        periodFormat: spec.period2Format,
      });
      const q = qs[r.quizIndex];
      assert.equal(q.kind, "choice");
      act({ type: "quiz_p2", answer: q.correct });
    }
  }
  return r;
}

test("Proposal §7.3: 4x4 instructional example yields exact 35 / 90 / 0 outcomes", () => {
  const ex = verifyFourByFourExample();
  assert.deepEqual(ex, { keepBoth: 35, excludeP3: 90, excludeBoth: 0 });
});

test("Proposal §6.4: all 280 bank markets + 2 practice markets match from-scratch DA across every e", () => {
  const all = [
    ...getAllBankMarkets(robotBank),
    getPracticeMarket(robotBank, 1),
    getPracticeMarket(robotBank, 2),
  ];
  assert.equal(all.length, 282);
  const smallMarkets = all.filter((m) => m.n === SMALL_N);
  const largeMarkets = all.filter((m) => m.n === LARGE_N);
  assert.equal(smallMarkets.length, 200);
  assert.equal(largeMarkets.length, 80);

  // Verify every single market's precomputed cfPayoffs against from-scratch runSparseDA
  for (const m of all) {
    const sparse = buildSparseMarket(m.n, m.k, m.seed, m.seat);
    assert.equal(sparse.candidates.length, m.candidates.length);
    for (let e = 0; e <= m.candidates.length; e++) {
      const apps = m.candidates
        .slice(0, m.candidates.length - e)
        .map((c) => c.applicant);
      const brute = runSparseDA(sparse, apps);
      const matched = m.candidates.find(
        (candidate) => candidate.applicant === brute.seatApplicant,
      );
      assert.equal(matched?.id ?? null, m.cfMatchedIds[e], m.id + " e=" + e);
      assert.equal(
        brute.seatPayoff,
        m.cfPayoffs[e],
        `Mismatch on ${m.id} e=${e}`,
      );
    }
  }

  // Verify population incentive curves match Proposal §3.1 / Figure 1 without template collapse:
  // - Small: rises smoothly over e=1..5 with peak at e=5 (~+4.9 pts) and ~39% positive-gain rate
  // - Large: strictly non-increasing with genuine early-e drops (e=1..4) and ~1-2% unmatched@e=0
  const meanAt = (list: typeof smallMarkets, e: number) =>
    list.reduce((s, m) => s + m.cfPayoffs[e], 0) / list.length;
  const smallGain1 = meanAt(smallMarkets, 1) - meanAt(smallMarkets, 0);
  const smallGain3 = meanAt(smallMarkets, 3) - meanAt(smallMarkets, 0);
  const smallGain5 = meanAt(smallMarkets, 5) - meanAt(smallMarkets, 0);
  assert.ok(smallGain1 > 0.7 && smallGain1 < 2.0, `small gain@1=${smallGain1}`);
  assert.ok(smallGain3 > 2.8 && smallGain3 < 4.5, `small gain@3=${smallGain3}`);
  assert.ok(smallGain5 > 4.2 && smallGain5 < 5.8, `small gain@5=${smallGain5}`);
  assert.ok(smallGain5 >= meanAt(smallMarkets, 4) - meanAt(smallMarkets, 0));

  for (let e = 1; e <= 10; e++) {
    assert.ok(
      meanAt(largeMarkets, e) <= meanAt(largeMarkets, e - 1) + 0.01,
      `large curve should be non-increasing at e=${e}`,
    );
  }
  // Finite-bank tolerances around the independent Monte Carlo reference.
  // An unchanged curve at even one of e=1..4 must fail this check.
  const shallowBounds = [
    { e: 1, minLosses: 1, maxLosses: 3, minDrop: 0.01, maxDrop: 0.5 },
    { e: 2, minLosses: 2, maxLosses: 5, minDrop: 0.05, maxDrop: 1 },
    { e: 3, minLosses: 3, maxLosses: 7, minDrop: 0.2, maxDrop: 2 },
    { e: 4, minLosses: 4, maxLosses: 9, minDrop: 1, maxDrop: 3.5 },
  ];
  for (const { e, minLosses, maxLosses, minDrop, maxDrop } of shallowBounds) {
    const losses = largeMarkets.filter(
      (m) => m.cfPayoffs[e] < m.cfPayoffs[0],
    ).length;
    const drop = meanAt(largeMarkets, 0) - meanAt(largeMarkets, e);
    assert.ok(
      losses >= minLosses && losses <= maxLosses,
      "loss count at e=" + e + ": " + losses,
    );
    assert.ok(
      drop >= minDrop && drop <= maxDrop,
      "mean loss at e=" + e + ": " + drop,
    );
  }
});

test("The scheduled 1x and 3x questions offer comparable raw-point gains across presets, formats and positions", () => {
  type Rounds = ReturnType<typeof buildRoundPlan>;
  const gain = (rounds: Rounds, e: number) => {
    assert.ok(rounds.length > 0);
    return (
      rounds.reduce((sum, r) => {
        const curve = robotBank.markets[r.marketId].cfPayoffs;
        return sum + curve[e] - curve[0];
      }, 0) / rounds.length
    );
  };
  for (const schedule of ["quick", "short", "full"] as const) {
    for (const order of ["balanced", "T_first", "L_first"] as const) {
      // 120 arrivals covers all ten banks and the sequence counterbalancing cycle.
      const schedules = Array.from({ length: 120 }, (_, i) =>
        buildRoundPlan(robotBank, {
          ...assignParticipantPlan(i, order),
          thresholdDesign: false,
          schedule,
        }),
      );
      for (const plan of schedules) {
        assert.equal(new Set(plan.map((r) => r.marketId)).size, plan.length);
      }
      const rounds = schedules.flat();
      const distinctMarkets = new Set(rounds.map((r) => r.marketId));
      assert.equal(
        distinctMarkets.size,
        { quick: 70, short: 200, full: 280 }[schedule],
      );
      // The proposal also anticipates a class of about 100; check this incomplete cycle.
      const firstHundred = schedules.slice(0, 100).flat();
      for (const format of ["T", "L"] as const) {
        const rawGain = (marketType: "small_1x" | "small_3x") =>
          gain(
            firstHundred.filter(
              (r) => r.marketType === marketType && r.format === format,
            ),
            5,
          );
        const one = rawGain("small_1x");
        const three = rawGain("small_3x");
        assert.ok(
          one > 0 && three > 0 && Math.abs(one - three) < 2.5,
          [schedule, order, format, one, three].join(" / "),
        );
      }
      for (const format of ["T", "L"] as const) {
        const one = rounds.filter(
          (r) => r.format === format && r.marketType === "small_1x",
        );
        const three = rounds.filter(
          (r) => r.format === format && r.marketType === "small_3x",
        );
        for (let e = 0; e <= LIST_K; e++) {
          const gap = Math.abs(gain(one, e) - gain(three, e));
          const bound = { full: 1, short: 2.5, quick: 4 }[schedule];
          assert.ok(
            gap <= bound,
            [schedule, order, format, e, gap].join(" / "),
          );
        }
        for (const sample of [one, three]) {
          assert.ok(Math.abs(gain(sample, 5) - 5) < 1.5);
        }
        const large = rounds.filter(
          (r) => r.format === format && r.marketType === "large_1x",
        );
        for (const e of [1, 2, 3, 4]) assert.ok(gain(large, e) < 0);
      }
      const sortedLists = rounds.filter((r) => r.format === "LS");
      assert.ok(Math.abs(gain(sortedLists, 5) - 5) < 1.5);
      // Gain by actual display position within each format, including interleaved L/LS.
      for (const type of ["small_1x", "small_3x"]) {
        for (const format of ["T", "L", "LS"]) {
          if (type === "small_3x" && format === "LS") continue;
          const byParticipant = schedules.map((plan) =>
            plan.filter((r) => r.marketType === type && r.format === format),
          );
          for (let pos = 0; pos < byParticipant[0].length; pos++) {
            const atPosition = gain(
              byParticipant.map((plan) => plan[pos]),
              5,
            );
            assert.ok(
              Math.abs(atPosition - 5) < 4,
              [schedule, order, type, format, pos, atPosition].join(" / "),
            );
          }
        }
      }
    }
  }
});

const DEFAULT_ROBOT_CONFIG = {
  ...currentConfig,
  kp: false,
  practiceFirst: true,
};

test("Proposal §6.4: 100 random rank-error submissions match brute-force DA and equal values never flag rank errors", () => {
  const rng = seededRandom(20261209);
  const markets = getAllBankMarkets(robotBank).slice(0, 20);
  for (let i = 0; i < 100; i++) {
    const m = markets[i % markets.length];
    const ids = m.candidates.map((c) => c.id);
    for (let j = ids.length - 1; j > 0; j--) {
      const k = Math.floor(rng() * (j + 1));
      [ids[j], ids[k]] = [ids[k], ids[j]];
    }
    const submitted = ids.slice(0, Math.floor(rng() * (ids.length + 1)));
    const evaluated = evaluateSubmission(m, submitted);
    const sparse = buildSparseMarket(m.n, m.k, m.seed, m.seat);
    const appById = new Map(m.candidates.map((c) => [c.id, c.applicant]));
    const brute = runSparseDA(
      sparse,
      submitted.map((id) => appById.get(id)!),
    );
    assert.equal(evaluated.payoff, brute.seatPayoff);
  }

  // Equal valuations in either order must NEVER be flagged as rankError
  const tied = [
    { id: "A", applicant: 0, value: 90 },
    { id: "B", applicant: 1, value: 70 },
    { id: "C", applicant: 2, value: 70 },
    { id: "D", applicant: 3, value: 40 },
  ];
  assert.equal(
    analyzeRankingSubmission(tied, ["A", "C", "B"]).rankError,
    false,
  );
  assert.equal(analyzeRankingSubmission(tied, ["A", "C"]).rankError, false);
  // Skipping strictly higher value or inverting strictly unequal values MUST flag rankError
  assert.equal(analyzeRankingSubmission(tied, ["A", "D"]).rankError, true);
  assert.equal(analyzeRankingSubmission(tied, ["B", "A"]).rankError, true);
});

test("Proposal §5.1 & §5.4: 12 sequences, 10 banks, half-swapping, and schedule presets are balanced", () => {
  // Check 12-sequence structure and Period 2 reverse order
  for (let seq = 1; seq <= 12; seq++) {
    const spec = getSequenceSpec(seq);
    assert.equal(spec.period1Format, seq <= 6 ? "T" : "L");
    assert.equal(spec.period2Format, seq <= 6 ? "L" : "T");
    assert.deepEqual(spec.period2Markets, [...spec.period1Markets].reverse());
  }

  // Check schedules
  assert.equal(getScheduleCounts("full").totalRounds, 36);
  assert.equal(getScheduleCounts("short").totalRounds, 27);
  assert.equal(getScheduleCounts("quick").totalRounds, 7);

  const fullPlan = buildRoundPlan(robotBank, {
    thresholdDesign: false,
    sequenceId: 1,
    bankId: 1,
    swapHalves: false,
    schedule: "full",
  });
  assert.equal(fullPlan.length, 28);
  assert.equal(fullPlan.filter((r) => r.format === "T").length, 12);
  assert.equal(fullPlan.filter((r) => r.format === "L").length, 12);
  assert.equal(fullPlan.filter((r) => r.format === "LS").length, 4);
  assert.equal(fullPlan.filter((r) => r.marketType === "small_3x").length, 8);
  assert.equal(fullPlan.filter((r) => r.marketType === "large_1x").length, 8);

  const shortPlan = buildRoundPlan(robotBank, {
    thresholdDesign: false,
    sequenceId: 7,
    bankId: 2,
    swapHalves: true,
    schedule: "short",
  });
  assert.equal(shortPlan.length, 20);
  assert.equal(shortPlan.filter((r) => r.format === "T").length, 9);
  assert.equal(shortPlan.filter((r) => r.format === "L").length, 9);
  assert.equal(shortPlan.filter((r) => r.format === "LS").length, 2);

  // Check balanced assignment across 120 arrivals
  const seqCounts = new Map<number, number>();
  const bankCounts = new Map<number, number>();
  let tFirst = 0;
  let swapped = 0;
  for (let i = 0; i < 120; i++) {
    const p = assignParticipantPlan(i, "balanced");
    seqCounts.set(p.sequenceId, (seqCounts.get(p.sequenceId) ?? 0) + 1);
    bankCounts.set(p.bankId, (bankCounts.get(p.bankId) ?? 0) + 1);
    if (p.formatOrder === "T_first") tFirst++;
    if (p.swapHalves) swapped++;
  }
  assert.equal(tFirst, 60);
  assert.equal(swapped, 60);
  for (let s = 1; s <= 12; s++) assert.equal(seqCounts.get(s), 10);
  for (let b = 1; b <= BANK_COUNT; b++) assert.equal(bankCounts.get(b), 12);
});

test("Proposal §7.1: participant-facing quiz and vocabulary contain zero forbidden words", () => {
  const forbidden = [
    "正直",
    "嘘",
    "操作",
    "戦略",
    "切り詰め",
    "不採用",
    "落とす",
    "内定",
    "本当の好み",
    "诚实",
    "说谎",
    "操纵",
    "策略",
    "截断",
    "落选",
    "淘汰",
    "如实申报",
    "honest",
    "truthful",
    "manipulat",
    "strateg",
    "truncat",
    "true preference",
  ];
  const locales: UiLanguage[] = ["ja", "zh-CN", "en"];
  const contexts: WordingContext[] = ["job", "neutral"];
  const formats: ("T" | "L")[] = ["T", "L"];

  for (const locale of locales) {
    for (const context of contexts) {
      const vocabText = Object.values(getVocab(locale, context))
        .join(" ")
        .toLowerCase();
      for (const bad of forbidden) {
        assert.ok(
          !vocabText.includes(bad.toLowerCase()),
          `Forbidden word "${bad}" in vocab (${locale}/${context})`,
        );
      }
      for (const periodFormat of formats) {
        const qs = [
          ...getPeriod1Quiz({
            locale,
            context,
            totalRounds: 28,
            baseYenPerPoint: 20,
            periodFormat,
          }),
          ...getPeriod2Quiz({
            locale,
            context,
            totalRounds: 28,
            baseYenPerPoint: 20,
            periodFormat,
          }),
        ];
        assert.deepEqual(
          qs.map((q) => q.id),
          [1, 2, 3, 4, 5, 6, 7],
        );
        const second = qs[6];
        assert.ok(second.kind === "choice" && second.options.length === 2);
        assert.equal(second.correct, 0);
        assert.match(second.options[0], /E.*76/);
        assert.match(second.options[1], /B.*90/);
        const firstPeriod = qs.slice(0, 6);
        assert.deepEqual(
          firstPeriod.map((q) => q.kind === "choice" && q.options.length),
          [3, 2, 3, 2, 3, 2],
        );
        assert.deepEqual(
          firstPeriod.map((q) => q.correct),
          [0, 1, 1, 0, 0, 1],
        );
        for (const q of qs) {
          const text = [
            q.prompt,
            q.explanation,
            ...(q.kind === "choice" ? q.options : q.labels),
          ]
            .join(" ")
            .toLowerCase();
          for (const bad of forbidden) {
            assert.ok(
              !text.includes(bad.toLowerCase()),
              `Forbidden word "${bad}" in quiz Q${q.id} (${locale}/${context}/${periodFormat})`,
            );
          }
        }
      }
    }
  }
});

test("Enabled activities wait for acknowledgement, and retired first-period briefings still resume", () => {
  for (const quizEnabled of [true, false]) {
    for (const practiceEnabled of [true, false]) {
      const config = { ...DEFAULT_ROBOT_CONFIG, quizEnabled, practiceEnabled };
      const run = newRun({
        config,
        sequenceId: 1,
        bankId: 1,
        swapHalves: false,
      });
      const expected = practiceEnabled
        ? "intro_practice_p1"
        : quizEnabled
          ? "intro_quiz_p1"
          : "decision";
      assert.equal(run.stage, expected);
      const old: Run = {
        ...run,
        practiceFirst: undefined,
        stage: "rules_p1",
        round: 0,
        openedAt: 0,
      };
      const view = participantState(robotBank, old);
      assert.deepEqual(view.taskProgress, {
        completed: 0,
        total:
          view.totalRounds + (quizEnabled ? 7 : 0) + (practiceEnabled ? 2 : 0),
      });
      assert.equal(view.stage, quizEnabled ? "intro_quiz_p1" : expected);
      assert.equal(view.practice, null);
      assert.equal(view.decision?.round ?? 0, expected === "decision" ? 1 : 0);
      const event: RobotEvent = quizEnabled
        ? { type: "quiz_p1", answer: 0 }
        : practiceEnabled
          ? { type: "practice_submit", acceptedIds: [] }
          : { type: "start_block" };
      if (quizEnabled || practiceEnabled) {
        assert.equal(run.openedAt, 0);
        assert.throws(() =>
          transition(robotBank, run, run.version, event, 11000),
        );
        const enter: RobotEvent = { type: "start_activity" };
        const started = transition(robotBank, run, run.version, enter, 12000);
        assert.equal(
          started.stage,
          practiceEnabled ? "practice_p1" : "quiz_p1",
        );
        assert.equal(started.openedAt, practiceEnabled ? 12000 : 0);
        assert.equal(
          transition(robotBank, started, run.version, enter, 13000),
          started,
        );
      }
      const after = transition(robotBank, old, old.version, event, 12345);
      assert.equal(
        after.stage,
        quizEnabled
          ? "quiz_p1"
          : practiceEnabled
            ? "practice_p1_result"
            : "decision",
      );
      assert.equal(after.quizIndex, quizEnabled ? 1 : 0);

      const secondPeriod: Run = { ...run, stage: "rules_p2" };
      const afterBriefing = transition(
        robotBank,
        secondPeriod,
        secondPeriod.version,
        { type: "read_p2" },
        15000,
      );
      assert.equal(
        afterBriefing.stage,
        practiceEnabled ? "practice_p2" : quizEnabled ? "quiz_p2" : "decision",
      );
      if (practiceEnabled) assert.equal(afterBriefing.openedAt, 15000);
    }
  }
});

test("Resumed quizzes preserve their questions, second-period error slots and CSV columns", () => {
  const initial = newRun({
    config: DEFAULT_ROBOT_CONFIG,
    sequenceId: 1,
    bankId: 1,
    swapHalves: false,
  });
  for (const [firstCount, secondCount] of [
    [6, 1],
    [6, 2],
    [9, 2],
  ]) {
    const total = firstCount + secondCount;
    const errors: number[] = Array(total).fill(0);
    const params = {
      locale: "ja",
      context: "job",
      totalRounds: 28,
      baseYenPerPoint: 20,
      periodFormat: getSequenceSpec(initial.sequenceId).period2Format,
      firstPeriodCount: firstCount,
      secondPeriodCount: secondCount,
    } as const;
    const first = getPeriod1Quiz(params);
    assert.equal(first.length, firstCount);
    const assigned = getPeriod2Quiz(params);
    assert.equal(assigned.length, secondCount);
    assert.equal(first[4].kind, total === 11 ? "numeric3" : "choice");
    const unfinished: Run = {
      ...initial,
      practiceFirst: undefined,
      stage: "quiz_p1",
      quizIndex: 4,
      quizEnabled: true,
      quizErrors: errors,
    };
    const next = transition(
      robotBank,
      unfinished,
      unfinished.version,
      { type: "quiz_p1", answer: total === 11 ? [35, 90, 0] : 0 },
      1000,
    );
    assert.equal(next.quizIndex, 5);
    const second: Run = {
      ...next,
      stage: "quiz_p2",
      quizIndex: 0,
      round: runPlan(robotBank, next).find((entry) => entry.period === 2)!
        .round,
    };
    const wrong = transition(
      robotBank,
      second,
      second.version,
      { type: "quiz_p2", answer: 2 },
      2000,
    );
    assert.equal(wrong.quizWrong, true);
    assert.deepEqual(wrong.quizErrors, [
      ...Array(firstCount).fill(0),
      1,
      ...Array(secondCount - 1).fill(0),
    ]);
    assert.equal(computeFinalSummary(wrong).totalQuizQuestions, total);
    const [headers, row] = parseCsv(
      robotCsv(robotBank, "TEST", [
        { market: 1, nickname: "Example", robot_state: wrong },
      ]),
    );
    assert.equal(
      headers.filter((h) => h.startsWith("quiz_errors_q")).length,
      total,
    );
    assert.equal(row[headers.indexOf(`quiz_errors_q${firstCount + 1}`)], "1");
    if (secondCount === 2)
      assert.equal(row[headers.indexOf(`quiz_errors_q${total}`)], "");
    let resumed = wrong;
    for (const question of assigned) {
      assert.ok(question.kind === "choice");
      resumed = transition(
        robotBank,
        resumed,
        resumed.version,
        { type: "quiz_p2", answer: question.correct },
        3000,
      );
    }
    assert.equal(resumed.stage, "intro_practice_p2");
  }
});

test("Direct classroom entry starts the clock at launch, and a saved block opens exactly once", async () => {
  const pg = new PGlite();
  const db = localDatabase(pg);
  try {
    await migrate(db);
    const svc = new MatchingService(db);
    const { code, token } = await svc.create(
      {
        variant: "robot",
        title: "Block entry",
        password: "password123",
        schedule: "quick",
        quizEnabled: false,
        practiceEnabled: false,
        formatOrder: "T_first",
      },
      TEACHER_KEY,
    );
    const student = await svc.join(code, "LocalStudent", "1234");
    async function view() {
      const state = await svc.view(code, student.token, "student");
      assert.ok(state.variant === "robot" && state.role === "student");
      return state.participant;
    }
    const waiting = await view();
    assert.equal(waiting.decision, null);
    assert.equal(waiting.round, 0);
    assert.equal(waiting.openedAt, 0);
    const beforeStart = Date.now();
    await svc.command(code, token, "start");
    const first = await view();
    assert.equal(first.decision?.round, 1);
    assert.ok(first.openedAt >= beforeStart);
    await svc.robotAction(code, student.token, first.version, {
      type: "submit_decision",
      acceptedIds: [],
    });
    const result = await view();
    assert.equal(result.stage, "result");
    // A pre-change client advanced after round one and stopped at the next block.
    await db.query(
      `UPDATE matching_applicants SET
        robot_state=robot_state || jsonb_build_object('stage','block_intro','version',$2::int),
        robot_view=robot_view || jsonb_build_object('stage','block_intro','version',$2::int)
        WHERE room=$1 AND nickname='LocalStudent'`,
      [code, result.version + 1],
    );
    const [resumed, refreshed] = await Promise.all([view(), view()]);
    assert.equal(resumed.decision?.round, 2);
    assert.equal(resumed.completed, 1);
    assert.equal(resumed.version, result.version + 2);
    assert.deepEqual(refreshed, resumed);
    await svc.robotAction(code, student.token, result.version + 1, {
      type: "start_block",
    });
    assert.deepEqual(await view(), resumed);
  } finally {
    await pg.close();
  }
});

test("Reopening a classroom saved on either cutoff briefing opens the same round once", async () => {
  const pg = new PGlite();
  const db = localDatabase(pg);
  try {
    await migrate(db);
    const svc = new MatchingService(db);
    const config = {
      ...DEFAULT_ROBOT_CONFIG,
      quizEnabled: false,
      practiceEnabled: false,
    };
    const { code, token } = await svc.create(
      {
        ...config,
        variant: "robot",
        title: "Cutoff briefing",
        password: "password123",
      },
      TEACHER_KEY,
    );
    const student = await svc.join(code, "LocalStudent", "1234");
    await svc.command(code, token, "start");
    // Sequence 3 starts with short lists, then moves to complete lists in round 5.
    let r = newRun({ config, sequenceId: 3, bankId: 1, swapHalves: false });
    for (const round of [1, 5]) {
      const saved: Run = { ...r, stage: "intro_cutoff", openedAt: 0 };
      await db.query(
        "UPDATE matching_applicants SET robot_state=$2::jsonb, robot_view=$3::jsonb WHERE room=$1",
        [
          code,
          JSON.stringify(saved),
          JSON.stringify(participantState(robotBank, saved)),
        ],
      );
      const view = async () => {
        const v = await svc.view(code, student.token, "student");
        assert.ok(v.variant === "robot" && v.role === "student");
        return v.participant;
      };
      const [a, b] = await Promise.all([view(), view()]);
      assert.deepEqual(a, b);
      assert.equal(a.version, saved.version + 1);
      assert.equal(a.stage, "decision");
      assert.equal(
        a.decision?.marketType,
        round === 1 ? "short2000" : "complete2000",
      );
      assert.equal(a.round, round);
      assert.equal(a.completed, round - 1);
      assert.ok(a.openedAt > 0);
      if (round === 1) {
        await svc.robotAction(code, student.token, a.version, {
          type: "submit_decision",
          acceptedIds: [],
          cutoff: 50,
        });
        const submitted = await view();
        assert.equal(typeof submitted.result?.candidateCount, "number");
        // Results cached before the count was added must reopen with the same score and count.
        await db.query(
          "UPDATE matching_applicants SET robot_view = robot_view #- '{result,candidateCount}' WHERE room=$1",
          [code],
        );
        assert.deepEqual(await view(), submitted);
        for (let i = 0; i < 4; i++) {
          r = transition(
            robotBank,
            r,
            r.version,
            { type: "submit_decision", acceptedIds: [], cutoff: 50 },
            200,
          );
          r = transition(robotBank, r, r.version, { type: "advance" }, 300);
        }
      }
    }
  } finally {
    await pg.close();
  }
});

test("End-to-end KP room flow on PGLite: balanced assignment, six questions, hidden paidRound, and CSV export", async () => {
  const pg = new PGlite();
  const db = localDatabase(pg);
  try {
    await migrate(db);
    const svc = new MatchingService(db);
    const { code, token: teacherToken } = await svc.create(
      {
        variant: "robot",
        title: "Kojima Dec 9",
        showPayment: true,
        password: "password123",
        schedule: "full",
        context: "job",
        formatOrder: "balanced",
        baseYenPerPoint: 20,
        softPromptSec: 90,
        quizEnabled: true,
        practiceEnabled: true,
      },
      TEACHER_KEY,
    );

    const p1 = await svc.join(code, "Alice", "1234", "Blue");
    await svc.join(code, "Bob", "5678");
    // A waiting seat with a cached activity opens on the room's first introduction.
    await db.query(
      `UPDATE matching_applicants SET
        robot_state=jsonb_set(robot_state,'{stage}','"quiz_p1"'),
        robot_view=jsonb_set(robot_view,'{stage}','"quiz_p1"')
        WHERE room=$1 AND nickname='Bob'`,
      [code],
    );
    await svc.command(code, teacherToken, "start");

    // Teacher view checks sequence assignment across first two arrivals
    const tView = await svc.view(code, teacherToken, "teacher");
    assert.ok(tView.variant === "robot" && tView.role === "teacher");
    assert.equal(tView.progress.length, 2);
    assert.ok(tView.progress.every((p) => p.stage === "intro_cutoff"));
    assert.notEqual(tView.progress[0].sequenceId, tView.progress[1].sequenceId);

    async function aliceExport() {
      const [headers, ...rows] = parseCsv(await svc.export(code, teacherToken));
      return rows
        .filter(
          (row) =>
            row[headers.indexOf("student_id")] === "Alice" &&
            row[headers.indexOf("nickname")] === "Blue",
        )
        .map((row) => {
          assert.equal(row.length, headers.length);
          return Object.fromEntries(headers.map((key, i) => [key, row[i]]));
        });
    }
    const [untouched] = await aliceExport();
    assert.equal(untouched.quiz_first_try_correct, "0");
    assert.equal(untouched.quiz_questions_answered, "0");
    assert.equal(untouched.quiz_errors_q1, "");
    for (const field of ["paid_round", "selected_for_payment", "paid_yen"])
      assert.equal(untouched[field], "");

    const actAs = async (tok: string, event: RobotEvent) => {
      const v = await svc.view(code, tok, "student");
      assert.ok(v.variant === "robot" && v.role === "student");
      await svc.robotAction(code, tok, v.participant.version, event);
      const next = await svc.view(code, tok, "student");
      assert.ok(next.variant === "robot" && next.role === "student");
      return next.participant;
    };

    const first = await svc.view(code, p1.token, "student");
    assert.ok(first.variant === "robot" && first.role === "student");
    let s1 = first.participant;
    assert.equal(s1.stage, "intro_cutoff");
    s1 = await actAs(p1.token, { type: "start_activity" });
    assert.equal(s1.stage, "quiz_p1");
    // Wrong answer on Q1 increments error count and keeps user on Q1
    s1 = await actAs(p1.token, { type: "quiz_p1", answer: 2 });
    assert.equal(s1.stage, "quiz_p1");
    assert.equal(s1.quizIndex, 0);
    assert.equal(s1.quizWrong, true);
    assert.equal(s1.taskProgress.completed, 0);

    const [partial] = await aliceExport();
    assert.equal(partial.quiz_first_try_correct, "0");
    assert.equal(partial.quiz_questions_answered, "1");
    assert.equal(partial.quiz_errors_q1, "1");
    assert.equal(partial.quiz_errors_q2, "");

    // Complete rest of Alice's run via service
    let guard = 0;
    while (s1.stage !== "done" && guard++ < 150) {
      // Payment becomes available with the final accepted decision.
      assert.equal("summary" in s1, s1.completed === s1.totalRounds);
      assert.equal("paidRound" in s1, false);
      assert.equal("total" in s1, false);

      if (s1.stage === "block_intro") {
        s1 = await actAs(p1.token, { type: "start_block" });
      } else if (s1.stage.startsWith("intro_")) {
        s1 = await actAs(p1.token, { type: "start_activity" });
      } else if (s1.stage === "quiz_p1") {
        const qs = getPeriod1Quiz({
          locale: "en",
          context: s1.context,
          totalRounds: s1.totalRounds,
          baseYenPerPoint: s1.baseYenPerPoint,
          periodFormat: s1.period1Format,
        });
        const q = qs[s1.quizIndex];
        s1 = await actAs(p1.token, {
          type: "quiz_p1",
          answer:
            q.kind === "choice"
              ? q.correct
              : ([...q.correct] as [number, number, number]),
        });
      } else if (s1.stage === "practice_p1" || s1.stage === "practice_p2") {
        const cards = s1.practice!.candidates;
        s1 = await actAs(p1.token, {
          type: "practice_submit",
          cutoff: 50,
          acceptedIds: cards.slice(0, 5).map((c) => c.id),
          actionLog: Array.from({ length: 258 }, () => ({
            t: 1000,
            op: "cut",
            pos: 3,
          })),
          rtMs: 1000,
        });
      } else if (
        s1.stage === "practice_p1_result" ||
        s1.stage === "practice_p2_result"
      ) {
        s1 = await actAs(p1.token, { type: "practice_advance" });
      } else if (s1.stage === "decision") {
        const d = s1.decision!;
        const ids =
          d.format === "L"
            ? [...d.candidates.map((c) => c.id)].reverse().slice(0, 6)
            : d.candidates.slice(0, 6).map((c) => c.id);
        s1 = await actAs(p1.token, {
          type: "submit_decision",
          acceptedIds: ids,
          ...(d.format === "cutoff" ? { cutoff: 45 } : {}),
          actionLog: Array.from({ length: d.round === 1 ? 257 : 250 }, () => ({
            t: 2200,
            op: d.format === "T" ? "cut" : "accept",
            pos: 4,
          })),
          moveCount: d.round === 1 ? undefined : 310,
          over90s: true, // A stale client flag must never affect the next round.
          rtMs: d.round === 1 ? 95_000 : 2200,
        });
      } else if (s1.stage === "result") {
        assert.ok(s1.result);
        const assignedPlan = assignParticipantPlan(0, "balanced", true);
        const entry = buildRoundPlan(robotBank, {
          ...assignedPlan,
          thresholdDesign: true,
          schedule: "full",
        })[s1.result.round - 1];
        assert.deepEqual(
          s1.result.cfPayoffs,
          getBankMarket(robotBank, entry.marketId).cfPayoffs,
        );
        if (s1.completed === s1.totalRounds) {
          const summary = s1.summary!;
          const rows = await aliceExport();
          const selected = rows.filter(
            (row) => row.selected_for_payment === "1",
          );
          assert.equal(selected.length, 1);
          assert.equal(+selected[0].round, summary.paidRound);
          assert.equal(
            +selected[0].payoff * +selected[0].yen_per_point,
            summary.paidYen,
          );
          assert.ok(rows.every((row) => +row.paid_yen === summary.paidYen));
          const teacher = await svc.view(code, teacherToken, "teacher");
          assert.ok(teacher.variant === "robot" && teacher.role === "teacher");
          assert.equal(teacher.finished, 1);
          assert.equal(
            teacher.progress.find((p) => p.nickname === "Alice")?.paidYen,
            summary.paidYen,
          );
          await svc.command(code, teacherToken, "finish");
          await svc.robotAction(code, p1.token, s1.version - 1, {
            type: "submit_decision",
            acceptedIds: s1.result!.acceptedIds,
            cutoff: s1.result!.cutoff,
            rtMs: 0,
          });
          const closed = await svc.view(code, p1.token, "student");
          assert.ok(closed.variant === "robot" && closed.role === "student");
          assert.equal(closed.phase, "finished");
          assert.deepEqual(closed.participant.summary, summary);
          assert.equal(
            (
              await db.query<{ settled: number }>(
                "SELECT settled FROM matching_rooms WHERE code=$1",
                [code],
              )
            ).rows[0].settled,
            1,
          );
          // A v3 room saved by the previous build may have the final record and
          // original draw, but an older format of cached result feedback.
          await db.query(
            "UPDATE matching_applicants SET robot_view = ((robot_view - 'summary') #- '{result,cfPayoffs}') #- '{result,selectedReferenceIndex}' WHERE room=$1 AND admission_order=1",
            [code],
          );
          await db.query("UPDATE matching_rooms SET settled=0 WHERE code=$1", [
            code,
          ]);
          const historicStudent = await svc.view(code, p1.token, "student");
          assert.ok(
            historicStudent.variant === "robot" &&
              historicStudent.role === "student",
          );
          assert.deepEqual(historicStudent.participant.summary, summary);
          assert.deepEqual(
            historicStudent.participant.result?.cfPayoffs,
            s1.result.cfPayoffs,
          );
          assert.equal(
            historicStudent.participant.result?.selectedReferenceIndex,
            s1.result.selectedReferenceIndex,
          );
          const historicTeacher = await svc.view(code, teacherToken, "teacher");
          assert.ok(
            historicTeacher.variant === "robot" &&
              historicTeacher.role === "teacher",
          );
          assert.equal(historicTeacher.finished, 1);
          assert.equal(
            historicTeacher.progress.find((p) => p.nickname === "Alice")
              ?.paidYen,
            summary.paidYen,
          );
        } else {
          assert.ok(
            (await aliceExport()).every(
              (row) =>
                !row.paid_round && !row.selected_for_payment && !row.paid_yen,
            ),
          );
        }
        s1 = await actAs(p1.token, { type: "advance" });
      } else if (s1.stage === "rules_p2") {
        s1 = await actAs(p1.token, { type: "read_p2" });
      } else if (s1.stage === "quiz_p2") {
        const qs = getPeriod2Quiz({
          locale: "en",
          context: s1.context,
          totalRounds: s1.totalRounds,
          baseYenPerPoint: s1.baseYenPerPoint,
          periodFormat: s1.period2Format,
        });
        const q = qs[s1.quizIndex];
        assert.equal(q.kind, "choice");
        s1 = await actAs(p1.token, { type: "quiz_p2", answer: q.correct });
      }
    }

    assert.equal(s1.stage, "done");
    assert.ok(s1.summary);
    assert.equal(s1.summary.quizErrorsTotal, 1);
    assert.equal(s1.summary.quizFirstTryCorrect, 5);
    assert.equal(s1.summary.exclude3PlusErrors, false);
    assert.equal(
      s1.summary.paidYen,
      s1.summary.paidPoints * s1.summary.yenPerPoint,
    );

    // Export CSV and verify key columns and values
    const csvText = await svc.export(code, teacherToken);
    const parsed = parseCsv(csvText);
    const header = parsed[0];
    assert.ok(header.includes("sequence_id"));
    assert.ok(header.includes("bank_id"));
    assert.ok(header.includes("swap_halves"));
    assert.ok(header.includes("rank_error"));
    assert.ok(header.includes("rank_error_loss"));
    assert.ok(header.includes("cf_payoff_0"));
    assert.ok(header.includes("cf_payoff_10"));
    assert.ok(header.includes("action_log"));
    assert.ok(header.includes("quiz_errors_q1"));
    assert.ok(!header.includes("quiz_errors_q7"));
    assert.ok(!header.includes("quiz_errors_q8"));
    assert.ok(header.includes("selected_for_payment"));
    assert.ok(header.includes("paid_yen"));

    const aliceRows = parsed
      .slice(1)
      .filter(
        (row) =>
          row[header.indexOf("student_id")] === "Alice" &&
          row[header.indexOf("nickname")] === "Blue",
      );
    assert.equal(aliceRows.length, 36);
    assert.equal(
      aliceRows.filter((row) => row[header.indexOf("intro_ms")] !== "").length,
      9,
    );
    const attempts = JSON.parse(aliceRows[0][header.indexOf("quiz_attempts")]);
    assert.equal(attempts.length, 7);
    assert.equal(attempts[0].answer, 2);
    assert.equal(attempts[1].attempt, 2);
    assert.ok(attempts[1].seconds >= 0);
    assert.equal(aliceRows[0][header.indexOf("timed_out")], "1");
    assert.equal(aliceRows[0][header.indexOf("arrival_index")], "0");
    for (const row of aliceRows)
      assert.equal(
        row[header.indexOf("baseline_payoff")],
        row[header.indexOf("cf_cutoff_0")],
      );

    assert.deepEqual(
      aliceRows.map((row) => row[header.indexOf("over_90s")]),
      ["1", ...Array(35).fill("0")],
    );
    assert.deepEqual(
      aliceRows.map((row) => Number(row[header.indexOf("move_count")])),
      [257, ...Array(35).fill(310)],
    );
    for (const row of aliceRows)
      assert.equal(JSON.parse(row[header.indexOf("action_log")]).length, 250);
    assert.ok(
      aliceRows.every((row) => row[header.indexOf("yen_per_point")] === "30"),
    );
    const cutoffRows = aliceRows.filter(
      (row) => row[header.indexOf("format")] === "cutoff",
    );
    assert.equal(cutoffRows.length, 36);
    for (const row of cutoffRows) {
      assert.equal(row[header.indexOf("score_cutoff")], "45");
      assert.equal(
        row[header.indexOf("cf_cutoff_45")],
        row[header.indexOf("payoff")],
      );
      assert.equal(row[header.indexOf("cf_payoff_0")], "");
    }
    const selectedRows = aliceRows.filter(
      (row) => row[header.indexOf("selected_for_payment")] === "1",
    );
    assert.equal(selectedRows.length, 1);
    assert.equal(aliceRows[0][header.indexOf("quiz_errors_q1")], "1");
    assert.equal(aliceRows[0][header.indexOf("total_quiz_errors")], "1");

    // Check the real teacher export with archived JSON, including v1 without a version field.
    for (const human of [false, true]) {
      await db.query(
        "UPDATE matching_rooms SET robot_config=$2::jsonb WHERE code=$1",
        [
          code,
          JSON.stringify(
            human ? { protocolVersion: 2, humanGroupSize: 2 } : {},
          ),
        ],
      );
      const seats = legacySeats(human);
      for (const seat of seats) {
        await db.query(
          "UPDATE matching_applicants SET robot_state=$3::jsonb, nickname=$4,display_nickname=NULL WHERE room=$1 AND admission_order=$2",
          [code, seat.market, JSON.stringify(seat.robot_state), seat.nickname],
        );
      }
      assert.equal(
        await svc.export(code, teacherToken),
        classroomRobotCsv(code, seats, true, human),
      );
    }
  } finally {
    await pg.close();
  }
});

test("Full 28-round run, demo simulator, and legacy pre-v3 CSV safety", () => {
  const run = completeRun(
    newRun({
      config: DEFAULT_ROBOT_CONFIG,
      sequenceId: 1,
      bankId: 3,
      swapHalves: false,
    }),
    true,
  );
  assert.equal(run.stage, "done");
  assert.equal(run.records.length, 28);
  assert.ok(run.rankErrorCount > 0);

  // Demo simulator advances peer alongside human previewer
  let demoRuns = createDemoRuns(
    {
      ...DEFAULT_ROBOT_CONFIG,
      schedule: "quick",
      quizEnabled: false,
      practiceEnabled: false,
    },
    3,
  );
  assert.equal(demoRuns.length, 3);
  assert.equal(demoRuns[0].stage, "decision");
  assert.equal(demoRuns[1].stage, "decision");
  demoRuns = advanceDemoRuns(robotBank, demoRuns, {
    type: "submit_decision",
    acceptedIds: [],
  });
  assert.equal(demoRuns[0].stage, "result");
  assert.equal(demoRuns[1].stage, "result");

  // Legacy pre-v3 seat in CSV export never throws
  const legacyCsv = robotCsv(robotBank, "OLD", [
    {
      market: 1,
      nickname: "LegacyUser",
      robot_state: { protocolVersion: 2, stage: "done" },
    },
    { market: 2, nickname: "V3User", robot_state: run },
  ]);
  const rows = parseCsv(legacyCsv);
  assert.equal(rows[1][3], "legacy-robot-pre-v3");
  assert.equal(rows[2][3], "kojima-cutoff-28");
});

function legacySeats(human: boolean) {
  const record = {
    round: 1,
    structure: "balanced",
    seed: 15,
    keep: 50,
    L: 2,
    cutoff: 1,
    rank: 1,
    points: 100,
    vacancies: 0,
    openedAt: 100,
    submittedAt: 2100,
  };
  const run = {
    n: 2,
    order: ["balanced", "short"],
    seeds: [15, 25],
    feedback: true,
    stage: "done",
    attempts: 1,
    practice: 50,
    risk: null,
    round: 2,
    L: 2,
    openedAt: 3000,
    records: [record],
  };
  if (!human)
    return [
      {
        market: 1,
        nickname: "V1",
        robot_state: {
          ...run,
          records: [
            record,
            {
              ...record,
              round: 2,
              seed: 25,
              structure: "short",
              rank: null,
              points: 0,
            },
          ],
        },
      },
      {
        market: 2,
        nickname: "Waiting",
        robot_state: { ...run, stage: "instructions", records: [] },
      },
    ];
  return [1, 2].map((firm) => ({
    market: firm,
    nickname: "Firm " + firm,
    robot_state: {
      ...run,
      protocolVersion: 2,
      company: { group: 1, firm, target: 2 },
      stage: firm === 1 ? "waiting" : "done",
      marketParameters: { listLength: 2, surplusPercent: 10 },
      scoring: { mode: "sample", perStructure: 1 },
      paidRounds: [1],
      riskPoints: 40,
      ...(firm === 1
        ? { pending: { keep: 25, submittedAt: 4000, timedOut: true } }
        : {}),
    },
  }));
}

test("An unmatched round can still have no hire when everyone is included", () => {
  const market = getBankMarket(robotBank, "L0198");
  assert.equal(market.cfMatchedIds[0], null);
  const run = newRun({
    config: DEFAULT_ROBOT_CONFIG,
    bankId: 1,
    sequenceId: 1,
    swapHalves: false,
  });
  const first = runPlan(robotBank, run)[0];
  const dataset = {
    ...robotBank,
    markets: { ...robotBank.markets, [first.marketId]: market },
  };
  const next = transition(
    dataset,
    { ...run, stage: "decision", round: 1 },
    run.version,
    { type: "submit_decision", acceptedIds: [] },
    1000,
  );
  const result = participantState(dataset, next).result;
  assert.ok(result);
  assert.equal(result.matchedId, null);
  assert.deepEqual(result.cfPayoffs, market.cfPayoffs);
  assert.equal(result.cfPayoffs[0], 0);
  assert.equal(result.selectedReferenceIndex, market.candidates.length);
});

test("S0736 separates a non-reference ranking from reference payoffs in practice and paid rounds", () => {
  const seed = 2026120901 + 735;
  const built = buildSparseMarket(SMALL_N, LIST_K, seed);
  const profile = computeCutoffProfile(built);
  const market = {
    id: "S0736",
    n: SMALL_N,
    k: LIST_K,
    seed,
    seat: built.seat,
    candidates: built.candidates,
    displayOrderL: built.candidates.map((c) => c.id),
    cfPayoffs: profile.cfPayoffs,
    cfMatchedIds: profile.cfMatchedIds,
  };
  // Exercise this exact bank market in a list-format decision and a practice view.
  const run = newRun({
    config: DEFAULT_ROBOT_CONFIG,
    sequenceId: 7,
    bankId: 1,
    swapHalves: false,
  });
  const first = runPlan(robotBank, run)[0];
  assert.equal(first.format, "L");
  const dataset = {
    ...robotBank,
    markets: { ...robotBank.markets, [first.marketId]: market, S0736: market },
    practice: { ...robotBank.practice, p1: market },
  };
  for (const [id, payoff] of [
    ["B", 100],
    ["E", 0],
  ] as const) {
    const decision = transition(
      dataset,
      { ...run, stage: "decision", round: 1 },
      0,
      { type: "submit_decision", acceptedIds: [id], rtMs: 100 },
      100,
    );
    const practice = transition(
      dataset,
      { ...run, stage: "practice_p1" },
      0,
      { type: "practice_submit", acceptedIds: [id], rtMs: 100 },
      100,
    );
    for (const result of [
      participantState(dataset, decision).result,
      participantState(dataset, practice).practice?.result,
    ]) {
      assert.ok(result);
      assert.deepEqual(result.cfPayoffs, profile.cfPayoffs);
      assert.equal(
        result.selectedReferenceIndex,
        built.candidates[0].id === id ? result.excludedCount : null,
      );
      assert.equal(result.rankError, false);
      assert.equal(result.payoff, payoff);
      assert.equal(result.matchedId, payoff ? id : null);
      assert.equal(profile.cfPayoffs[result.excludedCount], 0);
    }
  }
});

test("new and previously drawn 28-round payments settle once on final submission in the demo", () => {
  assert.equal(robotBank.banks.length, BANK_COUNT);
  const config = {
    ...DEFAULT_ROBOT_CONFIG,
    quizEnabled: false,
    practiceEnabled: false,
  };
  for (const priorDraw of [null, 4]) {
    const [fresh, waitingPeer] = createDemoRuns(config, 2);
    assert.equal(fresh.paidRound, null);
    const before = { ...fresh, paidRound: priorDraw };
    const hidden = parseCsv(
      robotCsv(robotBank, "DEMO", [
        { market: 1, nickname: "Demo", robot_state: before },
      ]),
    );
    assert.equal(hidden[1][hidden[0].indexOf("paid_round")], "");
    const lastDecision = completeRun(before, false, true);
    assert.equal(lastDecision.stage, "decision");
    assert.equal(lastDecision.paidRound, priorDraw);
    assert.equal(lastDecision.records.length, 27);
    const event = {
      type: "submit_decision" as const,
      ...(runPlan(robotBank, lastDecision).at(-1)?.format === "cutoff"
        ? { cutoff: 95 }
        : {}),
      acceptedIds: [],
      rtMs: 100,
    };
    const [last, peer] = advanceDemoRuns(
      robotBank,
      [lastDecision, waitingPeer],
      event,
    );
    const result = participantState(robotBank, last);
    assert.equal(result.stage, "result");
    assert.equal(result.completed, 28);
    const hiddenView = studentPresentation(result, false);
    assert.equal("summary" in hiddenView, false);
    assert.equal(hiddenView.stage, "result");
    assert.deepEqual(hiddenView.result, result.result);
    assert.equal(
      studentPresentation({ ...result, stage: "intro_payment" }, false).stage,
      "done",
    );
    assert.ok(result.summary?.paidRound);
    if (priorDraw) assert.equal(result.summary.paidRound, priorDraw);
    const selected = last.records[result.summary.paidRound - 1];
    assert.ok(selected.yenPerPoint !== null);
    assert.equal(
      result.summary.paidYen,
      selected.payoff * selected.yenPerPoint,
    );
    assert.equal(result.summary.quizQuestionsAnswered, 0);
    assert.equal(result.summary.quizFirstTryCorrect, 0);
    assert.equal(
      transition(robotBank, last, last.version - 1, event, 200),
      last,
    );
    const [ack, stillPeer] = advanceDemoRuns(
      robotBank,
      [last, peer],
      { type: "advance" },
      false,
    );
    assert.equal(stillPeer, peer);
    const done = participantState(robotBank, ack);
    assert.equal(done.stage, "done");
    assert.equal("summary" in studentPresentation(done, false), false);
    assert.deepEqual(studentPresentation(done, true).summary, result.summary);
  }
});

test("historical v1 and v2 teacher CSVs preserve complete, pending and group counterfactual rows", () => {
  for (const [human, expected] of [
    [false, "e5139d7c085539f50313bb8c5940f76a28be21a1ec11bb3d6f250e3b510ecf91"],
    [true, "a19b16af8acb5f7f31d9d86ffa19d5a22606080ff8ead6ebd15dda3d65f9b2cc"],
  ] as const) {
    const exported = classroomRobotCsv(
      "HISTORY",
      legacySeats(human),
      true,
      human,
    );
    const [header, ...rows] = parseCsv(exported);
    assert.equal(rows.length, 3);
    assert.ok(rows.every((row) => row.length === header.length));
    assert.ok(header.includes("points_keep_50"));
    assert.ok(header.includes("final_payout_points"));
    // Golden bytes from the exporter on main before the v3 protocol was introduced.
    assert.equal(createHash("sha256").update(exported).digest("hex"), expected);
  }
});
