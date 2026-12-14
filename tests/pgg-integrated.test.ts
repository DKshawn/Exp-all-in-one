import { testStudent } from "./helpers/student";
import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { localDatabase, migrate } from "../src/lib/server/database";
import { PggService } from "../src/experiments/pgg/server/service";
import { newSeat, type Row, type Seat } from "../src/experiments/pgg/rules";
import {
  startPaired,
  settlePaired,
  swapPaired,
  type StudyAssignment,
} from "../src/experiments/pgg/paired";
import {
  integratedSizes,
  consentFor,
  integratedProtocol,
  seniorProtocol,
  forecastRounds,
} from "../src/experiments/pgg/protocol";
import { seniorQuiz } from "../src/experiments/pgg/server/paired-content";
import { studyOutcomes } from "../src/experiments/pgg/study-outcomes";

// Unversioned, previously stored five-condition rooms must remain reproducible.
function legacyConfig(size: number) {
  return {
    protocol: integratedProtocol,
    size,
    rounds: 24,
    single: true,
    conditional: true,
  } as const;
}
function runStudy(size: number, seed: number, tie = false) {
  const people: Seat[] = Array.from({ length: size }, (_, id) => ({
    ...newSeat(id, 1),
    pre: 10,
    curve: Array.from({ length: 11 }, (_, i) => 2 * i),
  }));
  startPaired(people, seed, "fixed");
  const allocation: StudyAssignment[] = [],
    rounds: Row[] = [];
  for (let n = 1; n <= 24; n++) {
    if (n === 9 || n === 17)
      allocation.push(
        ...(swapPaired(
          people,
          rounds,
          n,
          seed,
          allocation,
          "fixed",
        ) as StudyAssignment[]),
      );
    const votes = people.map((p) => ({
      id: p.id,
      elapsed: 1,
      amount: tie ? 10 : (p.id + 3 * n) % 21,
    }));
    rounds.push(...settlePaired(people, votes, rounds, n));
  }
  return { rounds, allocation, people };
}

test("legacy integrated: stratified fixed groups, balanced directions, nonrecurring pairs, fresh cores and aliases", () => {
  for (const size of integratedSizes)
    for (const seed of [9, 1042, 98521]) {
      const { rounds, allocation } = runStudy(size, seed, seed === 9);
      const first = allocation.filter((e) => e.round === 9);
      const lookup = (n: number, id: number) =>
        rounds.find((r) => r.round === n && r.id === id)!;
      if (seed === 9)
        assert.deepEqual(runStudy(size, seed, true).allocation, allocation);
      for (const n of [9, 17]) {
        const events = allocation.filter((e) => e.round === n);
        assert.equal(events.length, size / 5);
        const controls = events.filter((e) => e.condition === "C");
        assert.equal(controls.length, size >= 100 ? size / 25 : size / 5 - 4);
        if (size >= 100) {
          for (const cell of ["LL", "LM", "ML", "MM", "C"])
            assert.equal(
              events.filter((e) => e.condition === cell).length,
              size / 25,
            );
          for (let block = 0; block < size / 25; block++) {
            const five = first.filter((e) => e.block === block);
            assert.equal(five.length, 5);
            assert.equal(five.filter((e) => e.condition === "C").length, 1);
            assert.ok(
              five.every((e) =>
                first.every(
                  (other) =>
                    other.block! <= block ||
                    other.baselineMean >= e.baselineMean,
                ),
              ),
            );
          }
        }
        for (const e of events) {
          const ids = [e.L, e.M, ...e.core];
          assert.equal(new Set(ids).size, 5);
          assert.equal(e.core.length, 3);
          const avg = (id: number) =>
            [1, 2, 3, 4].reduce(
              (sum, k) => sum + lookup(n - k, id).amount!,
              0,
            ) / 4;
          assert.deepEqual(
            e.lowestTies.slice().sort(),
            ids.filter((i) => avg(i) === Math.min(...ids.map(avg))).sort(),
          );
          assert.equal(e.candidateGap, avg(e.M) - avg(e.L));
          assert.equal(e.baselineMean, ids.reduce((s, i) => s + avg(i), 0) / 5);
          if (seed === 9) assert.equal(e.lowestTies.length, 5);
          for (const id of ids) {
            assert.equal(lookup(n - 1, id).group, e.group);
            assert.equal(
              lookup(n, id).group,
              id === e.sent ? e.partner : e.group,
            );
            assert.notEqual(lookup(n - 1, id).label, lookup(n, id).label);
          }
          const prev = first[e.group];
          assert.equal(prev.block, e.block);
          assert.equal(prev.condition === "C", e.condition === "C");
          if (e.partner === null) {
            assert.equal(e.condition, "C");
            assert.deepEqual(
              [e.sent, e.received, e.out, e.incoming],
              [null, null, null, null],
            );
          } else {
            assert.equal(events[e.partner].partner, e.group);
            assert.equal(events[e.partner].received, e.sent);
            assert.equal(e.sent, e[e.out]);
            assert.equal(e.condition, e.out + e.incoming);
            if (n === 17) assert.notEqual(prev.partner, e.partner);
          }
        }
      }
    }
});

test("study windows ignore notification rounds, separate persistence and count active zero transitions with bounds", () => {
  const { allocation, rounds, people } = runStudy(100, 3, true);
  const e = allocation.find((e) => e.round === 9 && e.condition === "LM")!;
  const [a, b, c] = e.core;
  const at = (id: number, n: number) =>
    rounds.find((r) => r.id === id && r.round === n)!;
  for (let n = 5; n <= 8; n++) at(e.L, n).amount = 0;
  e.activeZeros[e.L] = 4;
  for (const id of e.core) {
    at(id, 9).amount = 0;
    for (const n of [8, 9, 12])
      at(id, n).forecast = {
        value: n === 8 ? 10 : 8.5,
        otherMean: 10,
        bonus: 0,
        elapsed: 1,
      };
    for (const n of [10, 11, 12]) at(id, n).amount = id === a ? 0 : 15;
  }
  for (const n of [13, 14]) at(a, n).amount = 0;
  const result = () => studyOutcomes(allocation, rounds, people, 100)[0];
  const first = result(),
    group = first.groups[e.group];
  assert.equal(group.singleRepeatedZero, true);
  assert.equal(first.estimates!.newZeros.onlyL.groups.LM, 1);
  assert.equal(first.estimates!.newZeros.onlyL.incomingM, null);
  assert.equal(group.members[1].anyZero9To16, true);
  assert.equal(group.members[1].converted, false);
  assert.equal(group.change, 0);
  assert.equal(group.immediateChange, -10);
  assert.equal(group.newZeros, 1);
  assert.equal(group.rate, 1 / 3);
  assert.equal(group.persistentZeros, 1);
  assert.equal(group.members[0].deviationChange, -8.5);
  assert.equal(first.estimates!.newZeros.outgoing, 1 / 8);
  assert.equal(first.estimates!.contribution.outgoing, 0);
  at(b, 6).amount = 0;
  for (const n of [10, 11]) {
    at(b, n).amount = 0;
    Object.assign(at(c, n), {
      status: n === 10 ? "timeout" : "automatic",
      amount: 0,
    });
  }
  const missing = result();
  assert.equal(missing.groups[e.group].eligible, 2);
  assert.equal(missing.groups[e.group].unknown, 1);
  assert.equal(missing.estimates!.newZeros.cellBounds.upper.LM, 0.5);
  assert.equal(missing.estimates!.newZeros.cellBounds.lower.LM, 0.25);
  assert.equal(missing.groups[e.group].newZeros, null);
  assert.equal(missing.estimates!.newZeros.outgoing, null);
  assert.deepEqual(missing.estimates!.newZeros.bounds, {
    lower: 1 / 8,
    upper: 2 / 8,
  });
  assert.equal(
    studyOutcomes(
      allocation,
      rounds.filter((r) => r.round <= 11),
      people,
      100,
    )[0].complete,
    false,
  );
  const pilot = runStudy(25, 42);
  assert.equal(
    studyOutcomes(pilot.allocation, pilot.rounds, pilot.people, 25)[0]
      .estimates,
    null,
  );
});

test("legacy integrated research room: consent, practice, 150 seats, private history across both exchanges, payment and export", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg);
  let now = 1000000;
  const service = new PggService(db, async () => now);
  const old = process.env.PGG_INTEGRATED_APPROVAL_JSON;
  try {
    await migrate(db);
    delete process.env.PGG_INTEGRATED_APPROVAL_JSON;
    const create = (size: number) =>
      service.create(
        "Synthetic",
        "local-fixture",
        "formal",
        legacyConfig(size),
      );
    await assert.rejects(create(150), /承認/);
    process.env.PGG_INTEGRATED_APPROVAL_JSON = JSON.stringify({
      approved: true,
      responsible: "fixture",
      ethics: "fixture",
      payment: "fixture",
      contact: "fixture",
      retention: "fixture",
      withdrawal: "fixture",
    });
    await assert.rejects(create(25));
    await assert.rejects(create(125));
    assert.ok(!("tickets" in (await create(100))));
    const room = await create(150);
    const tc = (op: string, d = {}) =>
      service.command(room.code, "teacher", room.token, op, d);
    const tokens: string[] = [];
    const sc = (id: number, op: string, d = {}) =>
      service.command(room.code, "student", tokens[id], op, d);
    const host = async () =>
      (await tc("host")) as {
        phase: string;
        rev: number;
        practiced: number;
        monitor: { conditions: string[] };
      };
    const version = consentFor(integratedProtocol);
    await assert.rejects(
      service.join(room.code, testStudent(0), consentFor(seniorProtocol)),
    );
    await assert.rejects(tc("beginQuiz"));
    for (let id = 0; id < 150; id++) {
      tokens.push(
        (await service.join(room.code, testStudent(id), version)).token!,
      );
      await sc(id, "finishTour");
      for (const round of [1, 2]) {
        await sc(id, "practiceRound", { round, value: 3 });
        await sc(id, "practiceNext", { round });
      }
      if (id === 0)
        assert.equal(
          ((await sc(0, "state")) as { stage: string }).stage,
          "waitingPractice",
        );
    }
    assert.equal((await host()).practiced, 150);
    assert.equal(((await sc(0, "state")) as { stage: string }).stage, "quiz");
    for (const id of tokens.keys())
      await sc(id, "quiz", { quiz: seniorQuiz.map((q) => q.correct) });
    for (const id of tokens.keys())
      await sc(id, "ready", { pre: 10, curve: Array(11).fill(8) });
    await tc("advance", { rev: (await host()).rev });
    now += 10000;
    const first = (await sc(0, "state")) as {
      openingGroup: { labels: string[]; ownLabel: string };
      feedback: unknown;
      recent: unknown[];
    };
    assert.equal(first.feedback, null);
    assert.deepEqual(first.recent, []);
    assert.deepEqual(Object.keys(first.openingGroup).sort(), [
      "labels",
      "ownLabel",
    ]);
    assert.equal(new Set(first.openingGroup.labels).size, 5);
    assert.ok(first.openingGroup.labels.includes(first.openingGroup.ownLabel));
    for (let n = 1; n <= 24; n++) {
      const changes = new Map<number, boolean>();
      if (n === 9 || n === 17) {
        const state = await host();
        assert.equal(state.phase, "notice");
        assert.equal(
          state.monitor.conditions.filter((x) => x === "C").length,
          6,
        );
        const data = (await tc("export")) as {
          allocation: StudyAssignment[];
          rounds: Row[];
        };
        const events = data.allocation.filter((e) => e.round === n);
        const control = events.find((e) => e.condition === "C")!,
          moving = events.find((e) => e.condition === "ML")!;
        for (const id of [control.L, moving.sent!, moving.core[0]]) {
          const st = (await sc(id, "state")) as {
            membersChanged: boolean;
            recent: { round: number; ownLabel: string; members: object }[];
          };
          assert.equal(st.membersChanged, id !== control.L);
          assert.equal("openingGroup" in st, false);
          changes.set(id, st.membersChanged);
          assert.deepEqual(
            st.recent.map((r) => r.round),
            [n - 1, n - 2, n - 3],
          );
          for (const row of st.recent) {
            const oldRow = data.rounds.find(
              (r) => r.id === id && r.round === row.round,
            )!;
            assert.deepEqual(row.members, oldRow.feedback.members);
            assert.equal(row.ownLabel, oldRow.label);
          }
          assert.doesNotMatch(
            JSON.stringify(st),
            /"(id|group|core|arm|peers|allocation|condition|partner|sent|received|debrief|seed)":/,
          );
        }
        now += 5000;
      }
      if (forecastRounds.includes(n)) {
        for (const [id, changed] of changes) {
          const forecast = (await sc(id, "state")) as {
            phase: string;
            membersChanged: boolean;
          };
          assert.equal(forecast.phase, "forecast");
          assert.equal(forecast.membersChanged, changed);
        }
        await sc(0, "forecast", { round: n, value: 10 });
        now += 15000;
      }
      for (const [id, changed] of changes) {
        const state = (await sc(id, "state")) as { showRegroupNotice: boolean };
        assert.equal(state.showRegroupNotice, changed);
      }
      await sc(0, "vote", { round: n, value: 10 });
      now += 40000;
    }
    assert.equal((await host()).phase, "done");
    await assert.rejects(sc(0, "reflection", { skip: true }));
    await assert.rejects(sc(0, "export"));
    assert.equal("debrief" in (await sc(0, "state")), false);
    await tc("releaseDebrief");
    assert.ok("payment" in (await sc(0, "state")));
    const data = (await tc("export")) as {
      allocation: StudyAssignment[];
      rounds: Row[];
      outcomes: ReturnType<typeof studyOutcomes>;
    };
    assert.equal(data.rounds.length, 3600);
    assert.doesNotMatch(
      JSON.stringify(data),
      /Test Student|student_id|pin_hash/,
    );
    await assert.rejects(service.individualResults(room.code, tokens[0]));
    const rows = await service.individualResults(room.code, room.token);
    assert.equal(rows.length, 3601);
    for (const [i, row] of data.rounds.entries()) {
      const { studentId, nickname } = testStudent(row.id);
      assert.deepEqual(rows[i + 1], [
        studentId,
        nickname,
        row.round,
        row.group + 1,
        row.status,
        row.amount,
        row.feedback.score,
      ]);
    }
    const rejoined = await service.join(room.code, testStudent(0));
    assert.equal((await service.attendance(room.code, room.token)).length, 150);
    await assert.rejects(sc(0, "state"));
    assert.ok(
      "payment" in
        (await service.command(
          room.code,
          "student",
          rejoined.token,
          "state",
          {},
        )),
    );
    assert.equal(data.allocation.length, 60);
    assert.equal(data.outcomes.length, 2);
    assert.ok(data.outcomes.every((x) => x.complete && x.groups.length === 30));
    assert.equal(data.rounds.filter((r) => r.forecast?.bonus === 5).length, 0);
    assert.equal(data.rounds.filter((r) => r.id === 0 && r.forecast).length, 6);
    assert.ok(
      data.rounds.every(
        (r) =>
          r.round < 9 ||
          r.arm ===
            data.allocation.find(
              (e) => e.group === r.group && e.round === (r.round < 17 ? 9 : 17),
            )!.condition,
      ),
    );
  } finally {
    if (old === undefined) delete process.env.PGG_INTEGRATED_APPROVAL_JSON;
    else process.env.PGG_INTEGRATED_APPROVAL_JSON = old;
    await pg.close();
  }
});

test("legacy integrated demo guides the participant before two practices and keeps the example out of the records", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg);
  let now = 5000;
  try {
    await migrate(db);
    const s = new PggService(db, async () => now);
    const room = await s.create("demo", "", "demo", legacyConfig(25));
    const cmd = (op: string, d = {}) =>
      s.command(room.code, "student", room.token, op, d);
    const status = async () =>
      (await cmd("state")) as {
        stage: string;
        rev: number;
        reflect: boolean;
        debrief?: string;
      };
    assert.equal((await status()).stage, "tour");
    await assert.rejects(
      cmd("practiceRound", { round: 1, value: 4 }),
      /実験説明/,
    );
    await cmd("finishTour");
    await cmd("finishTour");
    assert.equal((await status()).stage, "practice");
    const state = (await cmd("state")) as {
      practiceRounds: unknown[];
      practiceRound: number;
    };
    assert.deepEqual(state.practiceRounds, []);
    assert.equal(state.practiceRound, 1);
    await assert.rejects(
      cmd("quiz", { quiz: seniorQuiz.map((q) => q.correct) }),
    );
    await assert.rejects(cmd("reflection", { skip: true }));
    for (const round of [1, 2]) {
      await cmd("practiceRound", { round, value: 1 });
      assert.equal((await status()).stage, "practiceFeedback");
      await cmd("practiceNext", { round });
    }
    assert.equal((await status()).stage, "quiz");
    await cmd("quiz", { quiz: seniorQuiz.map((q) => q.correct) });
    assert.equal((await status()).stage, "pre");
    await cmd("ready", { pre: 10, curve: Array(11).fill(10) });
    await cmd("demoNext", { rev: (await status()).rev });
    now += 1100000;
    const end = await status();
    assert.equal(end.reflect, true);
    assert.equal(end.debrief, undefined);
    await cmd("reflection", { first: "mixed", second: "uncertain" });
    assert.match((await status()).debrief!, /固定組/);
    await assert.rejects(cmd("reflection", { skip: true }));
  } finally {
    await pg.close();
  }
});
