import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { localDatabase, migrate } from "../src/lib/server/database";
import { MatchingService } from "../src/experiments/matching/server/service";
import { robotCsv } from "../src/experiments/matching/robot/export";
import {
  applicantCount,
  candidateCount,
  computeFirmTruthRank,
  evaluateCompanies,
  evaluateCompaniesExport,
  evaluateCompaniesLive,
  evaluateRound,
  KEEPS,
  makeMarket,
  shortCandidateCounts,
  SIZES,
  STRUCTURES,
  type Structure,
} from "../src/experiments/matching/robot/market";
import {
  newRun,
  participantState,
  robotRunConfig,
  transition,
  type RobotEvent,
  type Run,
} from "../src/experiments/matching/robot/protocol";
import { quizQuestionSpecs } from "../src/experiments/matching/robot/tasks";
import {
  advanceDemo,
  createDemoMarkets,
} from "../src/experiments/matching/robot/demo-markets";

function readCsv(csv: string) {
  const [header, ...rows] = csv
    .trim()
    .split("\r\n")
    .map((line) => line.slice(1, -1).split('","'));
  return rows.map((values) =>
    Object.fromEntries(header.map((name, i) => [name, values[i]])),
  );
}

function passOnboardingLocal(run: Run, nowStart = 1) {
  let r = run;
  let t = nowStart;
  const step = (e: RobotEvent) => {
    r = transition(r, r.version, e, t++);
  };
  step({ type: "read" });
  const specs = quizQuestionSpecs({
    hasShort: r.order.includes("short"),
    listLength: (r.marketParameters ?? { listLength: 5 }).listLength,
    opponents: r.company ? "students" : "robots",
  });
  for (const q of specs) step({ type: "quiz", answer: q.correct });
  while (r.stage === "practice") {
    step({ type: "practice", keep: (r.practiceL ?? 0) > 0 ? 100 : null });
    step({ type: "practice_advance" });
  }
  if (r.stage === "block_intro") step({ type: "start_block" });
  return { run: r, nextTime: t };
}

test("robot DA replays eligible lists and truthful benchmarks across all twelve cells", () => {
  for (const n of SIZES)
    for (const s of STRUCTURES) {
      const seed = 1234,
        m = makeMarket(n, s, seed);
      assert.equal(m.applicants.length, applicantCount(n, s));
      for (const list of m.applicants) {
        assert.equal(list.length, s === "short" ? 5 : n);
        assert.equal(new Set(list).size, list.length);
      }
      assert.equal(candidateCount(n, s, seed), m.firms[0].length);
      if (s === "short")
        assert.deepEqual(
          Array.from(shortCandidateCounts(n, 5, seed)),
          m.firms.map((list) => list.length),
        );
      const truth = evaluateRound(n, s, seed, m.firms[0].length ? 100 : null),
        strict = evaluateRound(n, s, seed, m.firms[0].length ? 5 : null);
      assert.equal(truth.proposerDistance, 0);
      assert.equal(truth.truthRank, truth.rank);
      assert.equal(strict.truthRank, truth.rank);
      assert.equal(strict.alternatives[0], truth.rank);
      assert.equal(strict.alternatives[5], strict.rank);
      assert.ok(strict.rank === null || strict.rank <= strict.cutoff);
      assert.ok(truth.coreDiffFirms >= 0 && truth.coreDiffFirms <= n);
      if (s !== "short") assert.equal(truth.vacancies, 0);
    }
});

test("both optimal benchmarks, live pruning, lazy truthRank, and each cutoff agree with round-by-round DA", () => {
  // This oracle uses simultaneous proposals and explicit preference lists.
  function baseline(
    proposers: Uint16Array[],
    receivers: Uint16Array[],
    cutoff: number | number[] = Infinity,
  ) {
    const held = Array<number>(receivers.length).fill(-1);
    const next = Array<number>(proposers.length).fill(0);
    let active = proposers.map((_, i) => i);
    while (active.length) {
      const offers = held.map((id) => (id === -1 ? [] : [id]));
      for (const a of active) {
        const f = proposers[a][next[a]++];
        if (f !== undefined) offers[f].push(a);
      }
      active = [];
      for (const [f, pool] of offers.entries()) {
        const order = receivers[f].slice(
          0,
          Array.isArray(cutoff) ? cutoff[f] : f === 0 ? cutoff : Infinity,
        );
        held[f] = order.find((a) => pool.includes(a)) ?? -1;
        for (const a of pool)
          if (a !== held[f] && next[a] < proposers[a].length) active.push(a);
      }
    }
    return held;
  }
  for (const structure of STRUCTURES)
    for (let seed = 1; seed <= 35; seed++) {
      const m = makeMarket(10, structure, seed);
      const keeps = m.firms.map((list, i) =>
        list.length ? KEEPS[(seed + 3 * i) % KEEPS.length] : null,
      );
      const cutoffs = keeps.map((k, i) =>
        Math.ceil((m.firms[i].length * (k ?? 100)) / 100),
      );
      const actual = baseline(m.applicants, m.firms, cutoffs);
      const results = evaluateCompanies(10, structure, seed, keeps);
      const liveDeferred = evaluateCompaniesLive(10, structure, seed, keeps);
      for (const [i, result] of results.entries()) {
        assert.equal(result.applicantId, actual[i] < 0 ? null : actual[i] + 1);
        assert.equal(liveDeferred[i].rank, result.rank);
        assert.equal(liveDeferred[i].applicantId, result.applicantId);
        // Verify exact non-binding pruning and lazy truthRank against oracle
        if (!liveDeferred[i].cutoffBinding) {
          assert.equal(liveDeferred[i].truthRank, result.truthRank);
        } else {
          assert.equal(liveDeferred[i].truthRank, undefined);
          assert.equal(
            computeFirmTruthRank(10, structure, seed, keeps, i),
            result.truthRank,
          );
        }
        for (const [j, k] of KEEPS.entries()) {
          const hypothetical = cutoffs.slice();
          hypothetical[i] = Math.ceil((m.firms[i].length * k) / 100);
          const hired = baseline(m.applicants, m.firms, hypothetical)[i];
          assert.equal(
            result.alternatives[j],
            hired === -1 ? null : m.firmRanks[i][hired],
          );
        }
      }
    }
  for (const structure of STRUCTURES)
    for (const seed of [1, 13, 128]) {
      const m = makeMarket(10, structure, seed),
        L = m.firms[0].length;
      const truthful = baseline(m.applicants, m.firms),
        firmsBest = baseline(m.firms, m.applicants);
      const benchmark = m.firms.map((_, i) => firmsBest.indexOf(i));
      for (const k of KEEPS) {
        const result = evaluateRound(10, structure, seed, L ? k : null),
          actual = baseline(m.applicants, m.firms, Math.ceil((L * k) / 100));
        assert.equal(
          result.rank,
          actual[0] === -1 ? null : m.firmRanks[0][actual[0]],
        );
        assert.equal(result.vacancies, actual.filter((id) => id < 0).length);
        assert.equal(
          result.proposerDistance,
          actual.filter((id, i) => id !== truthful[i]).length,
        );
        assert.equal(
          result.receiverDistance,
          actual.filter((id, i) => id !== benchmark[i]).length,
        );
        assert.equal(
          result.coreDiffFirms,
          truthful.filter((id, i) => id !== benchmark[i]).length,
        );
      }
    }
  // Verify N = 200 live settlement and export stay fast
  const m200 = makeMarket(200, "balanced", 77);
  const keeps200 = m200.firms.map((_, i) => KEEPS[i % KEEPS.length]);
  const live200 = evaluateCompaniesLive(200, "balanced", 77, keeps200);
  const export200 = evaluateCompaniesExport(200, "balanced", 77, keeps200);
  assert.equal(live200.length, 200);
  assert.equal(export200.length, 200);
  assert.equal(live200[0].rank, export200[0].rank);
});

test("empty receiver list (L=0) and singleton list (L=1) handle choice eligibility properly", () => {
  let seed0 = 1;
  while (candidateCount(10, "short", seed0) !== 0) seed0++;
  let seed1 = 1;
  while (candidateCount(10, "short", seed1) !== 1) seed1++;
  const base = {
    ...newRun(10, 3, true, 4, undefined, { practiceEnabled: false }),
    order: ["short", "surplus", "balanced"] as Structure[],
    seeds: [seed0, seed1, 3],
  };
  const { run: choice0, nextTime } = passOnboardingLocal(base);
  assert.equal(choice0.L, 0);
  assert.throws(() =>
    transition(
      choice0,
      choice0.version,
      { type: "choose", keep: 100 },
      nextTime,
    ),
  );
  const res0 = transition(
    choice0,
    choice0.version,
    { type: "choose", keep: null },
    nextTime,
  );
  assert.equal(res0.records[0].rank, null);
  assert.equal(res0.records[0].points, 0);
  assert.equal(res0.records[0].keep, null);

  // Also test L = 1 on a 2-round short-only run
  const shortOnly = {
    ...newRun(10, 2, true, 4, undefined, {
      structures: ["short"],
      practiceEnabled: false,
    }),
    seeds: [seed0, seed1],
  };
  let { run: sRun, nextTime: st } = passOnboardingLocal(shortOnly);
  sRun = transition(sRun, sRun.version, { type: "choose", keep: null }, st++);
  sRun = transition(sRun, sRun.version, { type: "advance" }, st++);
  assert.equal(sRun.L, 1);
  sRun = transition(sRun, sRun.version, { type: "choose", keep: 100 }, st++);
  const rows = readCsv(
    robotCsv("TEST", [{ market: 1, nickname: "A", robot_state: sRun }]),
  );
  assert.equal(rows[0].L, "0");
  assert.equal(rows[0].eligible_for_choice_analysis, "false");
  assert.equal(rows[0].has_cutoff_variation, "false");
  assert.equal(rows[1].L, "1");
  assert.equal(rows[1].eligible_for_choice_analysis, "false");
  assert.equal(rows[1].has_cutoff_variation, "false");
  assert.equal(rows[1].effective_keep_pct, "100");
});

test("custom market parameters control the simulated population, lists and recorded decisions", () => {
  const parameters = { surplusPercent: 12.5, listLength: 2 };
  for (const structure of STRUCTURES) {
    const market = makeMarket(50, structure, 372, parameters);
    assert.equal(market.applicants.length, structure === "surplus" ? 56 : 50);
    for (const list of market.applicants) {
      assert.equal(list.length, structure === "short" ? 2 : 50);
      assert.equal(new Set(list).size, list.length);
    }
    const L = candidateCount(50, structure, 372, parameters);
    assert.equal(L, market.firms[0].length);
    assert.equal(
      evaluateRound(50, structure, 372, L ? 25 : null, parameters).L,
      L,
    );
  }
  assert.equal(applicantCount(10, "surplus", 25), 13);
  assert.equal(applicantCount(10, "surplus", 0), 10);
  assert.equal(
    candidateCount(10, "short", 42, { ...parameters, listLength: 10 }),
    10,
  );
  assert.throws(
    () => makeMarket(10, "short", 42, { ...parameters, listLength: 11 }),
    RangeError,
  );
});

test("custom totals split consecutive rounds evenly across the shuffled conditions with block intros", () => {
  for (const total of [1, 2, 3, 4, 5, 7, 8, 12, 60]) {
    const start = newRun(10, total, false, 1234, undefined, {
      practiceEnabled: true,
    });
    let { run, nextTime: t } = passOnboardingLocal(start);
    const act = (event: RobotEvent) => {
      run = transition(run, run.version, event, t++);
    };
    const expected = run.order.flatMap((structure, block) =>
      Array<Structure>(Math.floor(total / 3) + Number(block < total % 3)).fill(
        structure,
      ),
    );
    for (const structure of expected) {
      if (run.stage === "block_intro") act({ type: "start_block" });
      assert.equal(participantState(run).structure, structure);
      act({ type: "choose", keep: run.L ? 100 : null });
      act({ type: "advance" });
    }
    assert.equal(run.records.length, total);
    const rows = readCsv(
      robotCsv("DEMO", [{ market: 1, nickname: "Firm", robot_state: run }]),
    );
    assert.equal(rows.length, total);
    assert.equal(rows[0].total_rounds, String(total));
    assert.equal(
      rows[0].rounds_per_block,
      total % 3 === 0 ? String(total / 3) : "",
    );
    assert.equal(run.stage, "risk");
    act({ type: "risk", choice: "eg3" });
    assert.equal(run.stage, "done");
  }
});

test("configurable structures, sample scoring, balanced feedback, and risk modes work end-to-end", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg),
    svc = new MatchingService(db),
    key = process.env.TEACHER_ACCESS_KEY ?? "";
  try {
    await migrate(db);
    // Single-structure balanced-only room with sample scoring, 1:1 balanced feedback, and EG6 scored risk
    const { code, token } = await svc.create(
      {
        variant: "robot",
        title: "Configurable Kojima",
        password: "password-two",
        size: 10,
        structures: ["balanced"],
        feedback: false,
        feedbackMode: "balanced",
        scoring: { mode: "sample", perStructure: 2 },
        riskTask: { mode: "eg6", scored: true },
        practiceEnabled: false,
        rounds: 4,
      },
      key,
    );
    const s1 = await svc.join(code, "Alpha", "1111");
    const s2 = await svc.join(code, "Beta", "2222");
    await svc.command(code, token, "start");

    const get = async (tok: string) => {
      const v = await svc.view(code, tok, "student");
      assert.ok(v.variant === "robot" && v.role === "student");
      return v.participant;
    };
    const fb1 = (await get(s1.token)).feedback;
    const fb2 = (await get(s2.token)).feedback;
    assert.notEqual(
      fb1,
      fb2,
      "1:1 balanced feedback assigns opposite conditions in a pair",
    );

    const send = async (tok: string, e: RobotEvent) => {
      const st = await get(tok);
      await svc.robotAction(code, tok, st.version, e);
      return get(tok);
    };
    await send(s1.token, { type: "read" });
    const specs = quizQuestionSpecs({
      hasShort: false,
      listLength: 5,
      opponents: "robots",
    });
    for (const q of specs) {
      await send(s1.token, { type: "quiz", answer: q.correct });
    }
    let st = await get(s1.token);
    assert.equal(st.stage, "block_intro");
    assert.equal(
      st.summary,
      undefined,
      "paidRounds must not leak before completion",
    );
    st = await send(s1.token, { type: "start_block" });
    for (let round = 1; round <= 4; round++) {
      assert.equal(st.stage, "decision");
      assert.equal(st.structure, "balanced");
      st = await send(s1.token, { type: "choose", keep: 50 });
      assert.equal(st.stage, "result");
      st = await send(s1.token, { type: "advance" });
    }
    assert.equal(st.stage, "risk");
    st = await send(s1.token, { type: "risk", choice: "eg4" });
    assert.equal(st.stage, "done");
    assert.ok(st.summary);
    assert.equal(st.summary.paidRoundDetails.length, 2);
    assert.ok(st.summary.riskPoints === 20 || st.summary.riskPoints === 110);
    assert.equal(
      Number(st.summary.finalPayout.toFixed(4)),
      Number((st.summary.roundsPayout + st.summary.riskPoints).toFixed(4)),
    );

    const rows = readCsv(await svc.export(code, token)).filter(
      (r) => r.nickname === "Alpha",
    );
    assert.equal(rows.length, 4);
    assert.equal(
      rows.filter((r) => r.selected_for_payment === "true").length,
      2,
    );
    assert.equal(rows[0].scoring_mode, "sample");
    assert.equal(rows[0].risk_mode, "eg6");
    assert.equal(rows[0].risk_scored, "true");
    assert.equal(rows[0].risk_choice, "eg4");

    // Also test riskTask.mode === "off" finishes directly from last advance
    const offRoom = await svc.create(
      {
        variant: "robot",
        title: "No risk task",
        password: "password-off",
        size: 10,
        structures: ["balanced"],
        feedback: false,
        riskTask: { mode: "off", scored: false },
        practiceEnabled: false,
        rounds: 1,
      },
      key,
    );
    const u = await svc.join(offRoom.code, "Solo", "1234");
    await svc.command(offRoom.code, offRoom.token, "start");
    const sendOff = async (e: RobotEvent) => {
      const v = await svc.view(offRoom.code, u.token, "student");
      assert.ok(v.variant === "robot" && v.role === "student");
      await svc.robotAction(offRoom.code, u.token, v.participant.version, e);
    };
    await sendOff({ type: "read" });
    for (const q of specs) await sendOff({ type: "quiz", answer: q.correct });
    await sendOff({ type: "start_block" });
    await sendOff({ type: "choose", keep: 100 });
    await sendOff({ type: "advance" });
    const tv = await svc.view(offRoom.code, offRoom.token, "teacher");
    assert.equal(tv.phase, "finished");
  } finally {
    await pg.close();
  }
});

test("formal robot classroom persists independent 60-round runs, retries, re-entry, private views and export", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg),
    svc = new MatchingService(db),
    key = process.env.TEACHER_ACCESS_KEY ?? "";
  try {
    await migrate(db);
    await migrate(db);
    const { code, token } = await svc.create(
      {
        variant: "robot",
        title: "Kojima seminar",
        password: "password-one",
        size: "balanced",
        feedback: true,
        rounds: 60,
        marketParameters: { surplusPercent: 20, listLength: 3 },
      },
      key,
    );
    const a = await svc.join(code, "First", "1234"),
      b = await svc.join(code, "Second", "2345");
    let active = a.token;
    const get = async (auth = active) => {
      const v = await svc.view(code, auth, "student");
      assert.ok(v.variant === "robot" && v.role === "student");
      assert.equal(v.title, "Matching");
      assert.ok(!("studyLabel" in v));
      return v.participant;
    };
    const send = async (e: RobotEvent) => {
      const st = await get();
      await svc.robotAction(code, active, st.version, e);
      return get();
    };
    await assert.rejects(svc.robotAction(code, active, 0, { type: "read" }));
    await svc.command(code, token, "start");
    assert.notEqual((await get()).n, (await get(b.token)).n);
    await assert.rejects(svc.robotAction(code, token, 0, { type: "read" }));
    await assert.rejects(svc.submit(code, active, ["A", "B", "C"]));
    await send({ type: "read" });
    const specs = quizQuestionSpecs({
      hasShort: true,
      listLength: 3,
      opponents: "robots",
    });
    const wrong = await send({
      type: "quiz",
      answer: ((specs[0].correct + 1) % 3) as 0 | 1 | 2,
    });
    assert.equal(wrong.stage, "quiz");
    assert.equal(wrong.quizWrong, true);
    assert.equal(wrong.attempts, 1);
    for (const q of specs) await send({ type: "quiz", answer: q.correct });

    let st = await get();
    assert.equal(st.stage, "practice");
    while (st.stage === "practice") {
      st = await send({
        type: "practice",
        keep: (st.practiceState?.L ?? 0) > 0 ? 75 : null,
      });
      assert.equal(st.stage, "practice_result");
      st = await send({ type: "practice_advance" });
    }
    assert.equal(st.stage, "block_intro");
    st = await send({ type: "start_block" });

    const conditions: string[] = [];
    for (let i = 1; i <= 60; i++) {
      if (st.stage === "block_intro") st = await send({ type: "start_block" });
      assert.equal(st.round, i);
      assert.equal(st.stage, "decision");
      conditions.push(st.structure!);
      if (st.structure === "surplus") {
        assert.equal(st.surplusPercent, 20);
        assert.equal(st.L, st.n * 1.2);
      } else if (st.structure === "short") assert.equal(st.listLength, 3);
      const e: RobotEvent = { type: "choose", keep: st.L ? 25 : null };
      if (i === 1) {
        await Promise.all([
          svc.robotAction(code, active, st.version, e),
          svc.robotAction(code, active, st.version, e),
        ]);
        await assert.rejects(
          svc.robotAction(code, active, st.version, { type: "advance" }),
        );
        active = (await svc.join(code, "First", "1234")).token;
        await assert.rejects(get(a.token));
      } else await svc.robotAction(code, active, st.version, e);
      const saved = await get();
      assert.ok(saved.result && "truthRank" in saved.result);
      assert.equal(saved.completed, i);
      assert.ok(!("seeds" in saved) && !("alternatives" in saved.result));
      st = await send({ type: "advance" });
    }
    assert.equal(
      new Set([conditions[0], conditions[20], conditions[40]]).size,
      3,
    );
    for (const s of STRUCTURES)
      assert.equal(conditions.filter((x) => x === s).length, 20);
    const fin = await send({ type: "risk", choice: "eg1" });
    assert.equal(fin.stage, "done");
    const teacher = await svc.view(code, token, "teacher");
    assert.ok(teacher.variant === "robot" && teacher.role === "teacher");
    assert.equal(teacher.title, "Kojima seminar");
    assert.equal(teacher.studyLabel, "Kojima–Pathak｜大規模マッチング理論");
    assert.deepEqual(teacher.config.marketParameters, {
      surplusPercent: 20,
      listLength: 3,
    });
    assert.equal(teacher.finished, 1);
    assert.equal(teacher.phase, "running");
    assert.equal((await get(b.token)).stage, "rules");
    await svc.command(code, token, "finish");
    await assert.rejects(svc.robotAction(code, b.token, 0, { type: "read" }));
    const csv = await svc.export(code, token);
    const parsed = readCsv(csv);
    assert.equal(parsed.length, 61);
    const participantRows = parsed.filter((row) => row.nickname === "First");
    assert.equal(participantRows.length, 60);
    assert.ok(participantRows.every((row) => row.risk_choice === "eg1"));
    assert.equal(participantRows[0].quiz_errors_detail, "1|0|0|0|0");
    assert.ok(Number(participantRows[0].result_viewed_ms) >= 0);
    assert.ok("points_keep_5" in participantRows[0]);
    const incompleteRows = parsed.filter((row) => row.nickname === "Second");
    assert.equal(incompleteRows.length, 1);
    assert.equal(incompleteRows[0].stage, "rules");
    assert.equal(incompleteRows[0].total_rounds, "60");
    assert.equal(incompleteRows[0].surplus_percent, "20");
    assert.equal(incompleteRows[0].firms_per_applicant, "3");
    for (const row of participantRows) {
      const applicants = row.structure === "surplus" ? st.n * 1.2 : st.n;
      assert.equal(row.applicant_count, String(applicants));
    }
    await assert.rejects(svc.export(code, b.token));
    await svc.remove(code, key);
  } finally {
    await pg.close();
  }
});

test("human companies shuffle into groups, sync at ready barrier, support forceGroup and lazy export", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg),
    svc = new MatchingService(db);
  try {
    await migrate(db);
    const { code, token } = await svc.create(
      {
        variant: "robot",
        title: "Shared",
        password: "shared-room",
        size: 10,
        humanGroupSize: 4,
        rounds: 3,
        feedback: true,
        practiceEnabled: false,
        marketParameters: { surplusPercent: 50, listLength: 3 },
      },
      process.env.TEACHER_ACCESS_KEY ?? "",
    );
    const seats: string[] = [];
    for (let i = 0; i < 5; i++)
      seats.push((await svc.join(code, `Firm ${i}`, "1234")).token);
    const view = async (i: number) => {
      const v = await svc.view(code, seats[i], "student");
      assert.ok(v.variant === "robot" && v.role === "student");
      return v.participant;
    };
    const send = async (i: number, event: RobotEvent) =>
      svc.robotAction(code, seats[i], (await view(i)).version, event);

    await assert.rejects(
      svc.command(code, token, "start", { by: "count", value: 6 }),
    );
    await svc.command(code, token, "start", { by: "count", value: 2 });

    // Discover shuffled group memberships dynamically
    const group1: number[] = [];
    const group2: number[] = [];
    for (let i = 0; i < 5; i++) {
      const s = await view(i);
      assert.ok(s.company);
      if (s.company.group === 1) {
        group1.push(i);
        assert.equal(s.n, 3);
      } else {
        group2.push(i);
        assert.equal(s.n, 2);
      }
    }
    assert.equal(group1.length, 3);
    assert.equal(group2.length, 2);

    const specs = quizQuestionSpecs({
      hasShort: true,
      listLength: 3,
      opponents: "students",
    });
    for (let i = 0; i < 5; i++) {
      await send(i, { type: "read" });
      for (const q of specs) await send(i, { type: "quiz", answer: q.correct });
    }
    // Once all members in each group finish onboarding, Round 1 opens automatically
    for (let i = 0; i < 5; i++) {
      assert.equal((await view(i)).stage, "decision");
      assert.equal((await view(i)).round, 1);
    }

    // Group 1 first member submits -> waits in submitted
    const g1First = group1[0];
    const first = await view(g1First);
    const event = { type: "choose", keep: first.L ? 25 : null } as const;
    await svc.robotAction(code, seats[g1First], first.version, event);
    assert.equal((await view(g1First)).stage, "submitted");
    assert.equal((await view(g1First)).groupSync?.ready, 1);
    assert.equal((await view(g1First)).groupSync?.total, 3);
    const partial = readCsv(await svc.export(code, token));
    const pending = partial.find((row) => row.nickname === `Firm ${g1First}`)!;
    assert.equal(pending.round, "1");
    assert.equal(pending.points, "");
    assert.ok(pending.submitted_utc);

    // Group 2 completes all 3 rounds independently
    const structures = new Set<string>();
    for (let round = 1; round <= 3; round++) {
      for (const i of group2) {
        let s = await view(i);
        if (s.stage === "block_intro") {
          await send(i, { type: "start_block" });
          s = await view(i);
        }
        structures.add(s.structure!);
        if (s.structure === "short") assert.equal(s.listLength, 2);
        await send(i, { type: "choose", keep: s.L ? 100 : null });
      }
      assert.equal((await view(group2[0])).stage, "result");
      assert.equal((await view(g1First)).stage, "submitted");
      for (const i of group2) await send(i, { type: "advance" });
    }
    assert.equal(structures.size, 3);

    // Teacher forces Group 1 round 1 (auto-submits remaining 2 firms with timedOut = true!)
    await svc.forceGroup(code, token, 1);
    for (const i of group1) {
      const s = await view(i);
      assert.equal(s.completed, 1);
      assert.equal(s.stage, "result");
      assert.ok(s.result && "truthRank" in s.result);
    }
    assert.equal((await view(g1First)).result?.timedOut, false);
    assert.equal((await view(group1[1])).result?.timedOut, true);

    const settled = readCsv(await svc.export(code, token));
    assert.equal(
      settled.find((r) => r.nickname === `Firm ${group1[1]}` && r.round === "1")
        ?.timed_out,
      "true",
    );
    for (const [group, size] of [
      [1, 3],
      [2, 2],
    ]) {
      const rows = settled
        .filter(
          (row) => row.market_group === String(group) && row.round === "1",
        )
        .sort((a, b) => Number(a.firm_id) - Number(b.firm_id));
      assert.equal(rows.length, size);
      assert.equal(new Set(rows.map((row) => row.seed)).size, 1);
      const expected = evaluateCompanies(
        size,
        rows[0].structure as Structure,
        Number(rows[0].seed),
        rows.map((row) =>
          row.keep_pct
            ? (Number(row.keep_pct) as (typeof KEEPS)[number])
            : null,
        ),
        { surplusPercent: 50, listLength: size },
      );
      assert.deepEqual(
        rows.map((row) => row.matched_applicant_id),
        expected.map((outcome) => String(outcome.applicantId ?? "")),
      );
      assert.deepEqual(
        rows.map((row) => row.points_keep_50),
        expected.map((outcome) =>
          String(
            outcome.alternatives[2] === null
              ? 0
              : (100 * (outcome.L - outcome.alternatives[2] + 1)) / outcome.L,
          ),
        ),
      );
    }

    // Complete remaining rounds for Group 1 and risk tasks for all
    for (let round = 2; round <= 3; round++) {
      for (const i of group1) {
        await send(i, { type: "advance" });
        const s = await view(i);
        if (s.stage === "block_intro") await send(i, { type: "start_block" });
        const d = await view(i);
        await send(i, { type: "choose", keep: d.L ? 50 : null });
      }
    }
    for (const i of group1) await send(i, { type: "advance" });
    for (let i = 0; i < 5; i++) await send(i, { type: "risk", choice: "eg2" });
    assert.equal((await svc.view(code, token, "teacher")).phase, "finished");
  } finally {
    await pg.close();
  }
});

test("large human group (N > 40) computes lazy truthRank on read without blocking settlement", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg),
    svc = new MatchingService(db),
    key = process.env.TEACHER_ACCESS_KEY ?? "";
  try {
    await migrate(db);
    const N = 45;
    const { code, token } = await svc.create(
      {
        variant: "robot",
        title: "Large human",
        password: "large-human-pass",
        size: 50,
        humanGroupSize: N,
        structures: ["balanced"],
        rounds: 1,
        feedback: true,
        practiceEnabled: false,
        riskTask: { mode: "off", scored: false },
      },
      key,
    );
    const tokens: string[] = [];
    for (let i = 0; i < N; i++) {
      tokens.push((await svc.join(code, `S${i}`, "1234")).token);
    }
    await svc.command(code, token, "start");
    // Teacher force-starts Round 1 immediately
    await svc.forceGroup(code, token, 1);
    // Have everyone submit varying cutoffs (some 5%, some 10%, some 100%)
    for (let i = 0; i < N; i++) {
      const v = await svc.view(code, tokens[i], "student");
      assert.ok(v.variant === "robot" && v.role === "student");
      await svc.robotAction(code, tokens[i], v.participant.version, {
        type: "choose",
        keep: KEEPS[i % KEEPS.length],
      });
    }
    // Every student reading their result screen gets exact truthRank lazily
    for (let i = 0; i < N; i++) {
      const v = await svc.view(code, tokens[i], "student");
      assert.ok(v.variant === "robot" && v.role === "student");
      assert.equal(v.participant.stage, "result");
      assert.ok(
        v.participant.result && "truthRank" in v.participant.result,
        `Firm ${i} should see counterfactual feedback`,
      );
    }
  } finally {
    await pg.close();
  }
});

test("demo markets advance cleanly across v2 quiz, practice, block intros, rounds, and risk", () => {
  const config = robotRunConfig({
    size: 10,
    humanGroupSize: 4,
    structures: ["balanced", "short"],
    feedback: true,
    feedbackMode: "both",
    scoring: { mode: "sample", perStructure: 1 },
    riskTask: { mode: "eg6", scored: true },
    roundTimeLimitSec: 20,
    practiceEnabled: true,
    roundsPerStructure: 2,
    marketParameters: { surplusPercent: 10, listLength: 4 },
  });
  let markets = createDemoMarkets(config, 4, [4]);
  const act = (e: RobotEvent) => {
    markets = advanceDemo(markets, e);
  };
  act({ type: "read" });
  const specs = quizQuestionSpecs({
    hasShort: true,
    listLength: 4,
    opponents: "simulated",
  });
  for (const q of specs) act({ type: "quiz", answer: q.correct });
  while (markets[0][0].stage === "practice") {
    act({
      type: "practice",
      keep: (markets[0][0].practiceL ?? 0) > 0 ? 50 : null,
    });
    assert.equal(markets[0][0].stage, "practice_result");
    act({ type: "practice_advance" });
  }
  for (let round = 1; round <= 4; round++) {
    if (markets[0][0].stage === "block_intro") act({ type: "start_block" });
    assert.equal(markets[0][0].stage, "decision");
    act({ type: "choose", keep: markets[0][0].L > 0 ? 50 : null });
    assert.equal(markets[0][0].stage, "result");
    act({ type: "advance" });
  }
  assert.equal(markets[0][0].stage, "risk");
  act({ type: "risk", choice: "eg5" });
  assert.equal(markets[0][0].stage, "done");
  assert.ok(
    participantState(markets[0][0]).summary?.paidRoundDetails.length === 2,
  );
});

test("open admission balances arriving participants and freezes the roster at start", async () => {
  const pg = new PGlite();
  const db = localDatabase(pg);
  const svc = new MatchingService(db);
  const key = process.env.TEACHER_ACCESS_KEY ?? "";
  try {
    await migrate(db);
    const { code, token } = await svc.create(
      {
        variant: "robot",
        title: "Open room",
        password: "teacher-pass",
        size: "balanced",
        feedback: false,
      },
      key,
    );
    await assert.rejects(svc.command(code, token, "start"));
    const names = Array.from({ length: 7 }, (_, i) => `User${i}`);
    await Promise.all(names.map((name) => svc.join(code, name, "1234")));
    const before = await svc.view(code, token, "teacher");
    assert.ok(before.variant === "robot" && before.role === "teacher");
    assert.equal(before.joined, 7);
    assert.deepEqual(
      SIZES.map(
        (size) => before.progress.filter((p) => p.n === size).length,
      ).sort(),
      [1, 2, 2, 2],
    );
    const [listing] = await svc.list(key);
    assert.equal(listing.flexibleAdmission, true);
    assert.equal(listing.totalRounds, 3);
    assert.equal(before.config.rounds, 3);
    assert.equal(listing.participantCount, 7);
    const [start, arrival] = await Promise.allSettled([
      svc.command(code, token, "start"),
      svc.join(code, "AtStart", "1234"),
    ]);
    assert.equal(start.status, "fulfilled");
    await assert.rejects(svc.join(code, "Late", "1234"));
    const returning = await svc.join(code, names[0], "1234");
    const active = await svc.view(code, returning.token, "student");
    assert.ok(active.variant === "robot" && active.role === "student");
    assert.equal(
      active.participant.n,
      before.progress.find((p) => p.nickname === names[0])?.n,
    );
    assert.equal(active.capacity, arrival.status === "fulfilled" ? 8 : 7);
    assert.equal(active.joined, active.capacity);
    assert.equal(active.participant.rounds, 3);
    assert.equal((await svc.list(key))[0].flexibleAdmission, false);
  } finally {
    await pg.close();
  }
});

test("rooms saved before round configuration keep 60 rounds and legacy v1 flow for new arrivals", async () => {
  const pg = new PGlite();
  try {
    const db = localDatabase(pg);
    await migrate(db);
    const svc = new MatchingService(db);
    const key = process.env.TEACHER_ACCESS_KEY ?? "";
    const { code, token } = await svc.create(
      {
        variant: "robot",
        title: "Seminar",
        password: "teacher-pass",
        size: 10,
        feedback: false,
      },
      key,
    );
    await db.query(
      "UPDATE matching_rooms SET robot_config = robot_config - 'rounds' - 'marketParameters' - 'protocolVersion' - 'structures' - 'feedbackMode' - 'scoring' - 'riskTask' - 'roundTimeLimitSec' - 'practiceEnabled' WHERE code = $1",
      [code],
    );
    const { token: studentToken } = await svc.join(
      code,
      "Returning class",
      "4321",
    );
    await svc.command(code, token, "start");
    const view = await svc.view(code, studentToken, "student");
    assert.ok(view.variant === "robot" && view.role === "student");
    assert.equal(view.participant.rounds, 60);
    assert.equal(view.participant.protocolVersion, 1);
    assert.equal(view.participant.riskTask.mode, "binary");
    assert.equal((await svc.list(key))[0].totalRounds, 60);
    // Legacy v1 single quiz + single practice still works seamlessly
    await svc.robotAction(code, studentToken, 0, { type: "read" });
    await svc.robotAction(code, studentToken, 1, { type: "quiz", answer: 1 });
    await svc.robotAction(code, studentToken, 2, {
      type: "practice",
      keep: 50,
    });
    const afterPractice = await svc.view(code, studentToken, "student");
    assert.ok(
      afterPractice.variant === "robot" && afterPractice.role === "student",
    );
    assert.equal(afterPractice.participant.stage, "decision");
    assert.equal(afterPractice.participant.round, 1);
  } finally {
    await pg.close();
  }
});

test("timed human group auto-settles expired decision and auto-advances expired result review", async () => {
  const pg = new PGlite();
  try {
    const db = localDatabase(pg);
    await migrate(db);
    const svc = new MatchingService(db);
    const key = process.env.TEACHER_ACCESS_KEY ?? "";
    const { code, token } = await svc.create(
      {
        variant: "robot",
        title: "Timed human",
        password: "timed-human-pass",
        size: 10,
        humanGroupSize: 2,
        structures: ["balanced"],
        rounds: 2,
        feedback: false,
        practiceEnabled: false,
        roundTimeLimitSec: 20,
        riskTask: { mode: "off", scored: false },
      },
      key,
    );
    const u1 = await svc.join(code, "P1", "1111");
    const u2 = await svc.join(code, "P2", "2222");
    await svc.command(code, token, "start");
    await svc.forceGroup(code, token, 1);

    const v1 = await svc.view(code, u1.token, "student");
    assert.ok(v1.variant === "robot" && v1.role === "student");
    assert.equal(v1.participant.stage, "decision");
    assert.ok(v1.participant.stageDeadline);
    // Only u1 submits; u2 lets timer expire
    await svc.robotAction(code, u1.token, v1.participant.version, {
      type: "choose",
      keep: 50,
    });
    // Backdate deadline in DB to simulate timer expiry
    await db.query(
      "UPDATE matching_markets SET result = jsonb_set(result, '{deadline}', to_jsonb($2::bigint)) WHERE room=$1 AND market=1",
      [code, Date.now() - 1000],
    );
    const afterExpiry = await svc.view(code, u2.token, "student");
    assert.ok(
      afterExpiry.variant === "robot" && afterExpiry.role === "student",
    );
    assert.equal(afterExpiry.participant.stage, "result");
    assert.equal(afterExpiry.participant.result?.timedOut, true);
    assert.equal(afterExpiry.participant.result?.keep, 100);
    // Now backdate resultDeadline to simulate review pause expiry -> Round 2 opens automatically
    await db.query(
      "UPDATE matching_markets SET result = jsonb_set(result, '{resultDeadline}', to_jsonb($2::bigint)) WHERE room=$1 AND market=1",
      [code, Date.now() - 1000],
    );
    const round2 = await svc.view(code, u1.token, "student");
    assert.ok(round2.variant === "robot" && round2.role === "student");
    assert.equal(round2.participant.stage, "decision");
    assert.equal(round2.participant.round, 2);
  } finally {
    await pg.close();
  }
});
