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
  SEQUENCE_COUNT,
} from "../src/experiments/matching/robot/bank";
import {
  advanceDemoRuns,
  createDemoRuns,
} from "../src/experiments/matching/robot/demo-markets";
import { classroomRobotCsv } from "../src/experiments/matching/server/legacy-robot/export";
import { createHash } from "node:crypto";
import { robotCsv } from "../src/experiments/matching/robot/export";
import {
  analyzeRankingSubmission,
  buildSparseMarket,
  evaluateSubmission,
  LARGE_N,
  runSparseDA,
  SMALL_N,
  verifyFourByFourExample,
} from "../src/experiments/matching/robot/market";
import {
  DEFAULT_ROBOT_CONFIG,
  newRun,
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

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" && src[i + 1] === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i++;
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function completeRun(initial: Run, introduceRankError = false): Run {
  let r = initial;
  let now = 1_700_000_000_000;
  const act = (e: RobotEvent) => {
    now += 4000;
    r = transition(r, r.version, e, now);
  };
  let guard = 0;
  while (r.stage !== "done" && guard++ < 400) {
    const spec = getSequenceSpec(r.sequenceId);
    const plan = runPlan(r);
    if (r.stage === "rules_p1") {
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
      const m = getPracticeMarket(r.stage === "practice_p1" ? 1 : 2);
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
    } else if (r.stage === "block_intro") {
      act({ type: "start_block" });
    } else if (r.stage === "decision") {
      const entry = plan[r.round - 1];
      const m = getBankMarket(entry.marketId);
      let acceptedIds = m.candidates.slice(0, 6).map((c) => c.id);
      if (introduceRankError && entry.format === "L") {
        // Reverse order to trigger a rank-order error deliberately
        acceptedIds = [...m.candidates.map((c) => c.id)].reverse().slice(0, 6);
      }
      act({
        type: "submit_decision",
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
    ...getAllBankMarkets(),
    getPracticeMarket(1),
    getPracticeMarket(2),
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
      assert.equal(
        brute.seatPayoff,
        m.cfPayoffs[e],
        `Mismatch on ${m.id} e=${e}`,
      );
    }
  }

  // Verify population incentive curves: small optimal e=5 (+4..+7), large optimal e=0 (0.0)
  const meanAt = (list: typeof smallMarkets, e: number) =>
    list.reduce((s, m) => s + m.cfPayoffs[e], 0) / list.length;
  const smallGain = meanAt(smallMarkets, 5) - meanAt(smallMarkets, 0);
  assert.ok(smallGain > 4.0 && smallGain < 7.0, `small gain=${smallGain}`);
  for (let e = 1; e <= 10; e++) {
    assert.ok(
      meanAt(largeMarkets, e) <= meanAt(largeMarkets, 0) + 0.01,
      `large gain should be <= 0 at e=${e}`,
    );
  }
});

test("Proposal §6.4: 100 random rank-error submissions match brute-force DA and equal values never flag rank errors", () => {
  const rng = seededRandom(20261209);
  const markets = getAllBankMarkets().slice(0, 20);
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
  for (let seq = 1; seq <= SEQUENCE_COUNT; seq++) {
    const spec = getSequenceSpec(seq);
    assert.equal(spec.period1Format, seq <= 6 ? "T" : "L");
    assert.equal(spec.period2Format, seq <= 6 ? "L" : "T");
    assert.deepEqual(spec.period2Markets, [...spec.period1Markets].reverse());
  }

  // Check schedules
  assert.equal(getScheduleCounts("full").totalRounds, 28);
  assert.equal(getScheduleCounts("short").totalRounds, 20);
  assert.equal(getScheduleCounts("quick").totalRounds, 7);

  const fullPlan = buildRoundPlan({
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

  const shortPlan = buildRoundPlan({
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
  for (let s = 1; s <= SEQUENCE_COUNT; s++) assert.equal(seqCounts.get(s), 10);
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
        assert.equal(qs.length, 11);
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

test("End-to-end 12/9 room flow on PGLite: balanced assignment, 9+2 quiz errors, hidden paidRound, and CSV export", async () => {
  const pg = new PGlite();
  const db = localDatabase(pg);
  try {
    await migrate(db);
    const svc = new MatchingService(db);
    const { code, token: teacherToken } = await svc.create(
      {
        variant: "robot",
        title: "Kojima Dec 9",
        password: "password123",
        schedule: "quick",
        context: "job",
        formatOrder: "balanced",
        baseYenPerPoint: 20,
        softPromptSec: 90,
        quizEnabled: true,
        practiceEnabled: true,
      },
      TEACHER_KEY,
    );

    const p1 = await svc.join(code, "Alice", "1234");
    await svc.join(code, "Bob", "5678");
    await svc.command(code, teacherToken, "start");

    // Teacher view checks 50/50 balanced assignment across first two arrivals
    const tView = await svc.view(code, teacherToken, "teacher");
    assert.ok(tView.variant === "robot" && tView.role === "teacher");
    assert.equal(tView.progress.length, 2);
    assert.notEqual(
      tView.progress[0].formatOrder,
      tView.progress[1].formatOrder,
    );

    // Student 1 advances through rules -> deliberate wrong Q1 -> Q1..Q9 (including Q5 numeric) -> all 7 rounds -> done
    const actAs = async (tok: string, event: RobotEvent) => {
      const v = await svc.view(code, tok, "student");
      assert.ok(v.variant === "robot" && v.role === "student");
      await svc.robotAction(code, tok, v.participant.version, event);
      const next = await svc.view(code, tok, "student");
      assert.ok(next.variant === "robot" && next.role === "student");
      return next.participant;
    };

    let s1 = await actAs(p1.token, { type: "read_p1" });
    assert.equal(s1.stage, "quiz_p1");
    // Wrong answer on Q1 increments error count and keeps user on Q1
    s1 = await actAs(p1.token, { type: "quiz_p1", answer: 2 });
    assert.equal(s1.stage, "quiz_p1");
    assert.equal(s1.quizIndex, 0);
    assert.equal(s1.quizWrong, true);

    // Complete rest of Alice's run via service
    let guard = 0;
    while (s1.stage !== "done" && guard++ < 150) {
      // Verify paidRound and cumulative points are NEVER exposed before done
      assert.equal("summary" in s1, false);
      assert.equal("paidRound" in s1, false);
      assert.equal("total" in s1, false);

      if (s1.stage === "quiz_p1") {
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
      } else if (s1.stage === "block_intro") {
        s1 = await actAs(p1.token, { type: "start_block" });
      } else if (s1.stage === "decision") {
        const d = s1.decision!;
        const ids =
          d.format === "L"
            ? [...d.candidates.map((c) => c.id)].reverse().slice(0, 6)
            : d.candidates.slice(0, 6).map((c) => c.id);
        s1 = await actAs(p1.token, {
          type: "submit_decision",
          acceptedIds: ids,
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
        assert.equal(s1.result?.cfPayoffs.length, 11);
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
    assert.equal(s1.summary.quizFirstTryCorrect, 10);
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
    assert.ok(header.includes("quiz_errors_q11"));
    assert.ok(header.includes("selected_for_payment"));
    assert.ok(header.includes("paid_yen"));

    const aliceRows = parsed
      .slice(1)
      .filter((row) => row[header.indexOf("nickname")] === "Alice");
    assert.equal(aliceRows.length, 7);
    assert.deepEqual(
      aliceRows.map((row) => row[header.indexOf("over_90s")]),
      ["1", "0", "0", "0", "0", "0", "0"],
    );
    assert.deepEqual(
      aliceRows.map((row) => Number(row[header.indexOf("move_count")])),
      [257, 310, 310, 310, 310, 310, 310],
    );
    for (const row of aliceRows)
      assert.equal(JSON.parse(row[header.indexOf("action_log")]).length, 250);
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
          "UPDATE matching_applicants SET robot_state=$3::jsonb, nickname=$4 WHERE room=$1 AND admission_order=$2",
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
      paySeed: 42,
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
  demoRuns = advanceDemoRuns(demoRuns, { type: "read_p1" });
  assert.equal(demoRuns[0].stage, "block_intro");
  assert.equal(demoRuns[1].stage, "block_intro");

  // Legacy pre-v3 seat in CSV export never throws
  const legacyCsv = robotCsv("OLD", [
    {
      market: 1,
      nickname: "LegacyUser",
      robot_state: { protocolVersion: 2, stage: "done" },
    },
    { market: 2, nickname: "V3User", robot_state: run },
  ]);
  const rows = parseCsv(legacyCsv);
  assert.equal(rows[1][3], "legacy-robot-pre-v3");
  assert.equal(rows[2][3], "kojima-list-effort-v3");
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
