import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { localDatabase, migrate } from "../src/lib/server/database";
import { MatchingService } from "../src/experiments/matching/server/service";
import { robotBank as bank } from "../src/experiments/matching/server/robot-bank";
import {
  buildThresholdProfile,
  matchAtCutoff,
} from "../src/experiments/matching/robot/threshold-market";
import { SCORE_CUTOFFS } from "../src/experiments/matching/robot/market";
import {
  createDemoRuns,
  advanceDemoRuns,
} from "../src/experiments/matching/robot/demo-markets";
import { robotCsv } from "../src/experiments/matching/robot/export";
import {
  OSF_CONFIG,
  runPlan,
  participantState,
  studentPresentation,
  normalizeRobotConfig,
  type RobotEvent,
  type Stage,
} from "../src/experiments/matching/robot/protocol";
import report from "../docs/experiments/kp-regularity-bank.json";
import { parseCsv } from "./helpers/parse-csv";
import {
  buildUnbalancedProfile,
  matchUnbalanced,
  unbalancedMarket,
} from "../src/experiments/matching/robot/unbalanced-market";
import aklReport from "../docs/experiments/kp-akl-bank.json";
const combined = {
  ...OSF_CONFIG,
  regularityExtension: "regularity+akl" as const,
};
const config = { ...OSF_CONFIG, regularityExtension: true };
test("registered KP files stay byte-identical and 120 extra markets replay at all cutoffs", () => {
  const sha = (f: string) =>
    createHash("sha256").update(readFileSync(f)).digest("hex");
  assert.equal(
    sha("src/experiments/matching/robot/threshold-bank.json"),
    "ae740874182c63532e501c0a0c441d2e44efcf049f109c5f753f02d03c93107b",
  );
  assert.equal(
    sha("docs/experiments/kp-bank.json"),
    "9668d23dbb9c9bc61d2a596db407093ccad75da990d6398ca2066f46248e3687",
  );
  const extra = bank.regularity!;
  const markets = Object.values(extra.markets);
  assert.equal(markets.length, 120);
  assert.equal(new Set(markets.map((m) => m.seed)).size, 120);
  assert.equal(
    new Set(extra.banks.flatMap((b) => Object.values(b).flat())).size,
    120,
  );
  for (const [name, n, base, lo, hi] of [
    ["C20", 20, 6610000, 50, 65],
    ["C50", 50, 6710000, 65, 80],
    ["C200", 200, 6810000, 85, 95],
  ] as const) {
    const ms = extra.banks.flatMap((b) =>
      b[name].map((id) => extra.markets[id]),
    );
    assert.equal(ms.length, 40);
    for (const m of ms) {
      assert.equal(m.id, name + "-" + (m.seed - base));
      assert.ok(m.seed >= base && m.seed < base + 300);
      assert.equal(m.n, n);
      assert.equal(m.k, n);
      const profile = buildThresholdProfile(n, n, m.seed);
      for (const [i, c] of SCORE_CUTOFFS.entries()) {
        const a = matchAtCutoff(profile, c);
        assert.equal(m.cfPayoffs[i], profile.scores[a] ?? 0);
        assert.equal(m.cfMatchedIds[i], a < 0 ? null : String(a + 1));
      }
    }
    const curve = SCORE_CUTOFFS.map(
      (_, i) => ms.reduce((s, m) => s + m.cfPayoffs[i], 0) / 40,
    );
    const best = curve.indexOf(Math.max(...curve)) * 5;
    assert.ok(best >= lo && best <= hi);
    assert.ok(report[name].maxDifference < 1);
    for (const i of [0, 5, 10, 15, 19])
      assert.ok(Math.abs(curve[i] - report[name].targets[i]) <= 2);
  }
});
test("100 arrivals preserve all core questions and balance the 6 extension orders and 10 banks", () => {
  const original = createDemoRuns(OSF_CONFIG, 100),
    runs = createDemoRuns(config, 100);
  const orders = [
    "20,50,200",
    "20,200,50",
    "50,20,200",
    "50,200,20",
    "200,20,50",
    "200,50,20",
  ];
  const counts = orders.map(() => 0),
    banks = Array(10).fill(0);
  const positions = new Set<string>();
  for (const [i, r] of runs.entries()) {
    const plan = runPlan(bank, r);
    assert.deepEqual(plan.slice(0, 36), runPlan(bank, original[i]));
    assert.equal(plan.length, 48);
    assert.equal(r.bankId, 1 + (i % 10));
    banks[r.bankId - 1]++;
    assert.equal(
      plan
        .slice(36)
        .filter((p) => p.roundInBlock === 1)
        .map((p) => p.marketType.slice(1))
        .join(),
      orders[i % 6],
    );
    counts[i % 6]++;
    if (i < 40)
      for (const p of plan.slice(36))
        positions.add(p.marketId + "@" + p.roundInBlock);
  }
  assert.equal(positions.size, 480);
  assert.deepEqual(counts, [17, 17, 17, 17, 16, 16]);
  assert.deepEqual(banks, Array(10).fill(10));
  assert.equal(
    normalizeRobotConfig({ ...config, paymentPlan: "custom" })
      .regularityExtension,
    undefined,
  );
});
function action(stage: Stage, quizIndex: number): RobotEvent {
  switch (stage) {
    case "intro_cutoff":
    case "intro_practice_p1":
    case "extension_notice":
      return { type: "start_activity" };
    case "quiz_p1":
      return { type: "quiz_p1", answer: [0, 1, 1, 0, 0, 1][quizIndex] };
    case "practice_p1":
      return { type: "practice_submit", acceptedIds: [], cutoff: 0 };
    case "practice_p1_result":
      return { type: "practice_advance" };
    case "block_intro":
      return { type: "start_block" };
    case "decision":
      return { type: "submit_decision", acceptedIds: [], cutoff: 50 };
    case "result":
      return { type: "advance" };
    default:
      throw Error(stage);
  }
}
test("demo preserves the core flow and runs the optional notice and extra decisions for simulated peers", () => {
  for (const cfg of [OSF_CONFIG, config, combined]) {
    let runs = createDemoRuns(cfg, 2);
    for (let i = 0; i < 150 && runs[0].stage !== "done"; i++) {
      const r = runs[0];
      const v = studentPresentation(participantState(bank, r), cfg.showPayment);
      if (r.round < 36 || (r.round === 36 && r.stage === "result")) {
        assert.equal(v.totalRounds, 36);
        assert.equal(v.taskProgress.total, 44);
      }
      if (r.stage === "extension_notice") {
        assert.equal(v.summary, undefined);
        assert.ok(r.paidRound);
        assert.equal(r.paidRoundExt, undefined);
      }
      runs = advanceDemoRuns(bank, runs, action(r.stage, r.quizIndex));
    }
    for (const r of runs) {
      assert.equal(r.stage, "done");
      assert.equal(
        r.records.length,
        cfg === combined ? 52 : cfg.regularityExtension ? 48 : 36,
      );
      const state = participantState(bank, r);
      for (const enabled of [true, false]) {
        const normalized = normalizeRobotConfig({
          ...cfg,
          showPayment: enabled,
        });
        assert.equal(normalized.showPayment, enabled);
        const visible = studentPresentation(state, normalized.showPayment);
        assert.equal(!!visible.summary, enabled);
        if (enabled && cfg.regularityExtension) {
          const drawn = r.records.find((rec) => rec.round === r.paidRoundExt)!;
          assert.deepEqual(visible.summary?.extensionDraw, {
            round: drawn.round,
            points: drawn.payoff,
          });
        } else assert.equal(visible.summary?.extensionDraw, undefined);
      }
      assert.equal(r.practiceRecords.length, 2);
      assert.equal(r.quizIndex, 6);
    }
    const [header, ...rows] = parseCsv(
      robotCsv(
        bank,
        "demo",
        runs.map((r, i) => ({
          market: i + 1,
          nickname: "Demo",
          robot_state: r,
        })),
      ),
    );
    assert.equal(header.includes("phase"), !!cfg.regularityExtension);
    assert.equal(
      rows.length,
      cfg === combined ? 104 : cfg.regularityExtension ? 96 : 72,
    );
  }
});
test("two live participants resume with separate draws, no resampling and complete CSV", async () => {
  const pg = new PGlite();
  const db = localDatabase(pg);
  try {
    await migrate(db);
    let now = Date.now();
    const svc = new MatchingService(db, () => now);
    const { code, token } = await svc.create(
      {
        variant: "robot",
        title: "Synthetic",
        password: "test-password",
        paymentPlan: "osf-v1",
        regularityExtension: "regularity+akl",
        showPayment: false,
      },
      process.env.TEACHER_ACCESS_KEY ?? "",
    );
    const people = [
      await svc.join(code, "Student1", "1234"),
      await svc.join(code, "Student2", "1234"),
    ];
    await svc.command(code, token, "start");
    for (const person of people) {
      async function view() {
        const v = await new MatchingService(db).view(
          code,
          person.token,
          "student",
        );
        assert.ok(v.variant === "robot" && v.role === "student");
        assert.equal(v.participant.summary, undefined);
        return v.participant;
      }
      for (let i = 0; i < 155; i++) {
        const s = await view();
        if (s.stage === "done") break;
        if (
          s.stage === "extension_notice" ||
          (s.round === 38 && s.stage === "decision")
        )
          assert.deepEqual(await view(), s);
        const event = action(s.stage, s.quizIndex);
        if (s.stage === "decision" && s.round === 36 && person === people[0]) {
          await svc.command(code, token, "pause");
          now += 120000;
          await assert.rejects(
            svc.robotAction(code, person.token, s.version, event),
            /一時停止/,
          );
          await svc.command(code, token, "resume");
          assert.deepEqual(await view(), s);
        }
        await svc.robotAction(code, person.token, s.version, event);
        if ([36, 52].includes(s.round) && s.stage === "decision")
          await svc.robotAction(code, person.token, s.version, event);
      }
      assert.equal((await view()).stage, "done");
    }
    assert.equal((await svc.view(code, token, "teacher")).phase, "finished");
    const [header, ...rows] = parseCsv(await svc.export(code, token));
    assert.equal(rows.length, 104);
    for (const [i, row] of rows.entries()) {
      const col = (k: string) => row[header.indexOf(k)];
      const round = (i % 52) + 1;
      assert.equal(row.length, header.length);
      assert.equal(+col("round"), round);
      const akl = i < 52 ? round >= 49 : round >= 45 && round <= 48;
      assert.equal(+col("M"), akl ? 180 : +col("n"));
      if (akl) assert.equal(+col("n"), 200);
      assert.equal(col("phase"), round > 36 ? "extension" : "core");
      assert.equal(col("extension_order"), String(Math.floor(i / 52)));
      assert.equal(
        col("extension_block"),
        round > 36 ? String(Math.ceil((round - 36) / 4)) : "",
      );
      assert.ok(col("ext_notice_ms") !== "" && +col("ext_notice_ms") >= 0);
      const core = +col("paid_round_core"),
        ext = +col("paid_round_ext");
      assert.ok(core >= 1 && core <= 36 && ext >= 37 && ext <= 52);
      assert.equal(+col("paid_round"), core);
      assert.equal(
        +col("selected_for_payment"),
        Number(round === core || round === ext),
      );
      if (round > 36) {
        assert.equal(col("paid_yen"), "");
        assert.equal(col("yen_per_point"), "");
        assert.equal(col("candidate_count"), "");
        assert.equal(col("payoff"), col("cf_cutoff_50"));
      }
    }
    assert.equal(
      rows.filter((row) => row[header.indexOf("selected_for_payment")] === "1")
        .length,
      4,
    );
  } finally {
    await pg.close();
  }
});

test("A200 hand example and 160 distinct question IDs and seeds", () => {
  // Applicant 1 displaces 0 at firm 3. Applicant 0 takes firm 1. Applicant 2 gets firm 0.
  const small = {
    n: 4,
    m: 3,
    k: 4,
    seat: 3,
    scores: new Uint8Array([60, 80, 90]),
    preferences: new Uint16Array([3, 1, 0, 2, 3, 2, 1, 0, 0, 1, 2, 3]),
    ranks: new Uint16Array([0, 1, 2, 0, 1, 2, 0, 1, 2, 2, 1, 0]),
  };
  assert.equal(matchUnbalanced(small, 0), 1);
  assert.equal(matchUnbalanced(small, 80), 1);
  assert.equal(matchUnbalanced(small, 85), -1);
  const ms = bank.akl!.banks.flatMap((b) =>
    b.A200.map((id) => bank.akl!.markets[id]),
  );
  assert.equal(ms.length, 40);
  const all = [...ms, ...Object.values(bank.regularity!.markets)];
  assert.equal(new Set(all.map((m) => m.id)).size, 160);
  assert.equal(new Set(all.map((m) => m.seed)).size, 160);
  for (const m of ms) {
    assert.equal(m.id, "A200-" + (m.seed - 6910000));
    assert.ok(m.seed >= 6910000 && m.seed < 6910300);
    assert.deepEqual(
      m,
      unbalancedMarket(
        buildUnbalancedProfile(200, 180, 200, m.seed),
        m.id,
        m.seed,
      ),
    );
    assert.equal(
      m.histogram!.reduce((a, b) => a + b),
      180,
    );
  }
  assert.equal(ms.filter((m) => !m.cfPayoffs[0]).length, 4);
  const curve = SCORE_CUTOFFS.map(
    (_, i) => ms.reduce((a, b) => a + b.cfPayoffs[i], 0) / 40,
  );
  assert.ok(curve.indexOf(Math.max(...curve)) * 5 <= 15);
  assert.ok(aklReport.A200.maxDifference < 1);
  for (const i of [0, 5, 10, 15, 19])
    assert.ok(Math.abs(curve[i] - aklReport.A200.targets[i]) <= 2);
});
test("V2 uses all 24 orders including after sequence rollover and retains every core rotation", () => {
  const original = createDemoRuns(OSF_CONFIG, 100),
    runs = createDemoRuns(combined, 100);
  const orders = new Map<string, number>(),
    banks = Array(10).fill(0);
  for (const [i, run] of runs.entries()) {
    const plan = runPlan(bank, run);
    assert.deepEqual(plan.slice(0, 36), runPlan(bank, original[i]));
    assert.equal(plan.length, 52);
    assert.equal(run.extensionOrder, i % 24);
    assert.equal(run.bankId, 1 + (i % 10));
    banks[run.bankId - 1]++;
    const types = plan
      .slice(36)
      .filter((p) => p.roundInBlock === 1)
      .map((p) => p.marketType);
    assert.deepEqual([...types].sort(), ["A200", "C20", "C200", "C50"]);
    const order = types.join();
    if (i < 24) orders.set(order, 0);
    assert.equal(order, [...orders.keys()][i % 24]);
    orders.set(order, orders.get(order)! + 1);
  }
  assert.equal([...orders.keys()][0], "C20,C50,C200,A200");
  assert.equal([...orders.keys()][1], "C20,C50,A200,C200");
  assert.equal([...orders.keys()][23], "A200,C200,C50,C20");
  assert.deepEqual(
    [...orders.values()],
    Array.from({ length: 24 }, (_, i) => (i < 4 ? 5 : 4)),
  );
  assert.deepEqual(banks, Array(10).fill(10));
});
