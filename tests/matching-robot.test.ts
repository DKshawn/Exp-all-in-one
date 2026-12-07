import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { localDatabase, migrate } from "../src/lib/server/database";
import { MatchingService } from "../src/experiments/matching/server/service";
import { robotCsv } from "../src/experiments/matching/robot/export";
import {
  applicantCount,
  candidateCount,
  evaluateRound,
  evaluateCompanies,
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
  transition,
  type RobotEvent,
} from "../src/experiments/matching/robot/protocol";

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
      if (s !== "short") assert.equal(truth.vacancies, 0);
    }
});
test("both optimal benchmarks and each realized cutoff agree with round-by-round DA", () => {
  // This oracle uses simultaneous proposals and explicit preference lists.
  // The production solver advances rejection chains one at a time.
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
      for (const [i, result] of results.entries()) {
        assert.equal(result.applicantId, actual[i] < 0 ? null : actual[i] + 1);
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
      const percentages = [100, 75, 50, 25, 10, 5] as const;
      for (const k of percentages) {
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
      }
    }
});

test("empty receiver list is recorded as no decision and zero points", () => {
  let seed = 1;
  while (candidateCount(10, "short", seed) !== 0) seed++;
  const r = {
    ...newRun(10, 3, false, 4),
    order: ["short", "surplus", "balanced"] as Structure[],
    seeds: [seed, 2, 3],
  };
  const quiz = transition(r, 0, { type: "read" }, 1),
    practice = transition(quiz, 1, { type: "quiz", answer: 1 }, 2),
    choice = transition(practice, 2, { type: "practice", keep: 5 }, 3);
  assert.equal(choice.L, 0);
  assert.throws(() => transition(choice, 3, { type: "choose", keep: 100 }, 4));
  const result = transition(choice, 3, { type: "choose", keep: null }, 4);
  assert.equal(result.records[0].rank, null);
  assert.equal(result.records[0].points, 0);
  assert.equal(result.records[0].keep, null);
  assert.ok(!("truthRank" in participantState(result).result!));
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
test("custom totals split consecutive rounds evenly across the shuffled conditions", () => {
  for (const total of [1, 2, 3, 4, 5, 7, 8, 12, 60]) {
    let run = newRun(10, total, false, 1234);
    const act = (event: RobotEvent) => {
      run = transition(run, run.version, event, run.version + 1);
    };
    act({ type: "read" });
    act({ type: "quiz", answer: 1 });
    act({ type: "practice", keep: 100 });
    const expected = run.order.flatMap((structure, block) =>
      Array<Structure>(Math.floor(total / 3) + Number(block < total % 3)).fill(
        structure,
      ),
    );
    for (const structure of expected) {
      assert.equal(participantState(run).structure, structure);
      act({ type: "choose", keep: run.L ? 100 : null });
      act({ type: "advance" });
    }
    assert.equal(run.records.length, total);
    const rows = robotCsv("DEMO", [
      { market: 1, nickname: "Firm", robot_state: run },
    ])
      .trim()
      .split("\r\n");
    assert.equal(rows.length, total + 1);
    const columns = rows[0].split(",");
    const cell = (name: string) =>
      rows[1].split(",")[columns.indexOf(`"${name}"`)];
    assert.equal(cell("total_rounds"), `"${total}"`);
    assert.equal(
      cell("rounds_per_block"),
      total % 3 === 0 ? `"${total / 3}"` : '""',
    );
    assert.equal(run.stage, "risk");
    act({ type: "risk", choice: "certain" });
    assert.equal(run.stage, "done");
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
    const wrong = await send({ type: "quiz", answer: 0 });
    assert.equal(wrong.stage, "quiz");
    assert.equal(wrong.attempts, 1);
    await send({ type: "quiz", answer: 1 });
    let st = await send({ type: "practice", keep: 75 });
    const conditions: string[] = [];
    for (let i = 1; i <= 60; i++) {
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
    const fin = await send({ type: "risk", choice: "certain" });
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
    const lines = csv.trim().split("\r\n");
    assert.equal(lines.length, 62);
    assert.match(lines[0], /points_keep_5/);
    const participantRows = lines
      .slice(1)
      .filter((line) => line.includes(',"First",'));
    assert.equal(participantRows.length, 60);
    assert.ok(participantRows.every((line) => line.includes(',"certain",')));
    const incompleteRows = lines
      .slice(1)
      .filter((line) => line.includes(',"Second",'));
    assert.equal(incompleteRows.length, 1);
    assert.match(incompleteRows[0], /,"rules",/);
    assert.ok(incompleteRows[0].endsWith(',"60","20","3",""'));
    for (const row of participantRows) {
      const applicants = row.includes(',"surplus",') ? st.n * 1.2 : st.n;
      assert.ok(row.endsWith(`,"60","20","3","${applicants}"`));
    }
    await assert.rejects(svc.export(code, b.token));
    await svc.remove(code, key);
  } finally {
    await pg.close();
  }
});

test("human companies settle by group, retain pending choices, and use the last group's actual size", async () => {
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
    for (let i = 0; i < 5; i++) {
      const s = await view(i);
      assert.deepEqual(s.company, {
        group: Math.floor(i / 3) + 1,
        firm: (i % 3) + 1,
        target: 3,
      });
      assert.equal(s.n, i < 3 ? 3 : 2);
      for (const event of [
        { type: "read" },
        { type: "quiz", answer: 1 },
        { type: "practice", keep: 100 },
      ] as const)
        await send(i, event);
    }
    const first = await view(0),
      event = { type: "choose", keep: first.L ? 25 : null } as const;
    await svc.robotAction(code, seats[0], first.version, event);
    seats[0] = (await svc.join(code, "Firm 0", "1234")).token;
    assert.equal((await view(0)).stage, "submitted");
    assert.equal((await view(0)).result, null);
    await assert.rejects(send(0, { type: "advance" }));
    await svc.robotAction(code, seats[0], first.version, event);
    const partial = await svc.export(code, token);
    assert.match(partial, /"human-firms-da-v1"/);
    const readCsv = (csv: string) => {
      const [header, ...rows] = csv
        .trim()
        .split("\r\n")
        .map((line) => line.slice(1, -1).split('","'));
      return rows.map((values) =>
        Object.fromEntries(header.map((name, i) => [name, values[i]])),
      );
    };
    const pending = readCsv(partial).find((row) => row.nickname === "Firm 0")!;
    assert.equal(pending.round, "1");
    assert.equal(pending.points, "");
    assert.ok(pending.submitted_utc);
    const structures = new Set<string>();
    for (let round = 1; round <= 3; round++) {
      for (const i of [3, 4]) {
        const s = await view(i);
        structures.add(s.structure!);
        if (s.structure === "short") assert.equal(s.listLength, 2);
        await send(i, { type: "choose", keep: s.L ? 100 : null });
      }
      assert.equal((await view(3)).stage, "result");
      assert.equal((await view(0)).stage, "submitted");
      for (const i of [3, 4]) await send(i, { type: "advance" });
    }
    assert.equal(structures.size, 3);
    await Promise.all(
      [1, 2].map(async (i) =>
        send(i, { type: "choose", keep: (await view(i)).L ? 75 : null }),
      ),
    );
    await svc.robotAction(code, seats[0], first.version, event);
    for (const i of [0, 1, 2]) {
      const s = await view(i);
      assert.equal(s.completed, 1);
      assert.ok(s.result && "truthRank" in s.result);
    }
    const settled = readCsv(await svc.export(code, token));
    for (const [group, size] of [
      [1, 3],
      [2, 2],
    ]) {
      const rows = settled.filter(
        (row) => row.market_group === String(group) && row.round === "1",
      );
      assert.equal(rows.length, size);
      assert.equal(new Set(rows.map((row) => row.seed)).size, 1);
      assert.ok(
        rows.every(
          (row) => row.N === String(size) && row.company_mode === "human",
        ),
      );
      const ids = rows.map((row) => row.matched_applicant_id).filter(Boolean);
      assert.equal(ids.length, new Set(ids).size);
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
    }
    for (let round = 2; round <= 3; round++) {
      for (const i of [0, 1, 2]) await send(i, { type: "advance" });
      for (const i of [0, 1, 2])
        await send(i, { type: "choose", keep: (await view(i)).L ? 50 : null });
    }
    for (const i of [0, 1, 2]) await send(i, { type: "advance" });
    for (const i of [0, 1, 2, 3, 4])
      await send(i, { type: "risk", choice: "certain" });
    assert.equal((await svc.view(code, token, "teacher")).phase, "finished");
  } finally {
    await pg.close();
  }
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

test("rooms saved before round configuration keep 60 rounds for new arrivals and the room list", async () => {
  const pg = new PGlite();
  try {
    const db = localDatabase(pg);
    await migrate(db);
    const svc = new MatchingService(db);
    const key = process.env.TEACHER_ACCESS_KEY ?? "";
    const { code } = await svc.create(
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
      "UPDATE matching_rooms SET robot_config = robot_config - 'rounds' - 'marketParameters' WHERE code = $1",
      [code],
    );
    const { token } = await svc.join(code, "Returning class", "4321");
    const view = await svc.view(code, token, "student");
    assert.ok(view.variant === "robot" && view.role === "student");
    assert.equal(view.participant.rounds, 60);
    assert.equal((await svc.list(key))[0].totalRounds, 60);
  } finally {
    await pg.close();
  }
});
