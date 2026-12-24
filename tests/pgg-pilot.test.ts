import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { localDatabase, migrate } from "../src/lib/server/database";
import { testStudent } from "./helpers/student";
import {
  pilotConfig,
  pilotProtocol,
  seniorProtocol,
  integratedProtocol,
  forecastRounds,
} from "../src/experiments/pgg/protocol";
import {
  demoHref,
  demoSelection,
  demoSessionKey,
} from "../src/experiments/pgg/demo";
import {
  create,
  roomConfig,
} from "../src/experiments/pgg/server/room-settings";
import { PggService } from "../src/experiments/pgg/server/service";
import { seniorQuiz } from "../src/experiments/pgg/server/paired-content";
import {
  pilotRobots,
  pilotReward,
  reward,
  startPaired,
  swapPaired,
  settlePaired,
  type SwapRecord,
} from "../src/experiments/pgg/paired";
import {
  newSeat,
  payoff,
  type Seat,
  type Row,
  type Clock,
} from "../src/experiments/pgg/rules";

test("senior pilot is an independent practice preset with its own demo and sizes", () => {
  const base = {
    title: "Pilot",
    password: "local-only",
    mode: "practice",
    config: { protocol: pilotProtocol, size: 13, alpha: 1.2 },
  };
  const parsed = create.parse(base);
  assert.equal(parsed.mode, "practice");
  assert.deepEqual(roomConfig(parsed.config), {
    ...pilotConfig(13),
    alpha: 1.2,
  });
  assert.ok(!create.safeParse({ ...base, mode: "formal" }).success);
  for (const size of [0, 1.5, 5001])
    assert.ok(
      !create.safeParse({ ...base, config: { ...base.config, size } }).success,
    );
  for (const protocol of [seniorProtocol, integratedProtocol])
    assert.ok(
      !create.safeParse({ ...base, config: { ...base.config, protocol } })
        .success,
    );
  const demo = demoSelection(
    new URLSearchParams({ preset: pilotProtocol, size: "13" }),
  );
  assert.equal(demo.protocol, pilotProtocol);
  assert.equal(demo.size, 13);
  assert.deepEqual(
    demoSelection(
      new URL(demoHref(demo, true), "http://localhost").searchParams,
    ),
    demo,
  );
  assert.notEqual(
    demoSessionKey(demo),
    demoSessionKey({ ...demo, protocol: seniorProtocol }),
  );
});

test("pilot fills the next pair of five-person groups and preserves both visible exchanges", () => {
  const seed = 1216;
  for (const count of [
    1, 5, 9, 10, 11, 13, 15, 19, 20, 21, 69, 70, 75, 99, 100, 101,
  ]) {
    const people: Seat[] = Array.from({ length: count }, (_, id) => ({
      ...newSeat(id, 0),
      ready: true,
      pre: 10,
      curve: Array(11).fill(10),
    }));
    const robots = pilotRobots(people, seed);
    assert.equal(robots.length, (10 - (count % 10)) % 10);
    assert.deepEqual(robots, pilotRobots(people, seed));
    people.push(...robots);
    startPaired(people, seed, "pilot");
    assert.ok(
      people.every(
        (p) => !p.waiting && p.pregame && Object.keys(p.letters!).length === 4,
      ),
    );
    const groups = people.length / 5;
    const byGroup = Array.from(
      { length: groups },
      (_, g) => robots.filter((p) => p.group === g).length,
    );
    assert.ok(Math.max(...byGroup) - Math.min(...byGroup) <= 1);
    let previous: SwapRecord[] = [];
    for (const round of [9, 17]) {
      const history = [4, 3, 2, 1].flatMap((offset) =>
        settlePaired(
          people,
          people.map((p) => ({ id: p.id, amount: p.id % 21, elapsed: 1 })),
          [],
          round - offset,
        ),
      );
      const draws = swapPaired(people, history, round, seed, previous, "pilot");
      assert.equal(draws.length, groups);
      for (const d of draws) {
        assert.ok("unitSize" in d && d.unitSize === 2);
        assert.equal(
          draws.find((x) => x.group === d.partner)?.partner,
          d.group,
        );
        if (round === 17)
          assert.equal(
            previous.find((x) => x.group === d.group)?.partner === d.partner,
            groups === 2,
          );
        assert.equal(people.filter((p) => p.group === d.group).length, 5);
        for (const display of Object.values(d.displays)) {
          assert.equal(
            display.rows.filter((x) => x.status === "out").length,
            1,
          );
          assert.equal(display.rows.filter((x) => x.status === "in").length, 1);
        }
      }
      previous = draws;
    }
  }
});

test("pilot never replaces a ready student or fills a withdrawn or unfinished seat", () => {
  const people: Seat[] = Array.from({ length: 15 }, (_, id) => ({
    ...newSeat(id, 0),
    ready: id !== 2,
    left: id === 8,
    pre: 8,
    curve: Array(11).fill(8),
  }));
  const robots = pilotRobots(people, 42);
  assert.equal(robots.length, 7);
  const roster = people.concat(robots);
  startPaired(roster, 42, "pilot");
  assert.equal(new Set(roster.map((p) => p.id)).size, 22);
  assert.deepEqual(
    roster.filter((p) => p.waiting).map((p) => [p.id, p.waiting]),
    [
      [2, "incomplete"],
      [8, "incomplete"],
    ],
  );
  assert.equal(people.filter((p) => p.group !== undefined).length, 13);
  assert.equal(robots.filter((p) => p.group !== undefined).length, 7);
});

test("pilot protects pending students, rechecks exclusions and allows late submissions", async (t) => {
  const pg = new PGlite();
  t.after(() => pg.close());
  const db = localDatabase(pg);
  await migrate(db);
  let now = 1_000_000;
  const service = new PggService(db, async () => now);
  const room = await service.create("Pilot", "test-only", "practice", {
    ...pilotConfig(100),
    timing: { preSeconds: 120 },
  });
  const teacher = (op: string, d = {}) =>
    service.command(room.code, "teacher", room.token, op, d);
  const host = async () =>
    (await teacher("host")) as Clock & {
      pilotStart: { pending: number; canStart: boolean };
    };
  const students = [];
  for (let i = 0; i < 32; i++) {
    const { token } = await service.join(room.code, testStudent(i));
    students.push((op: string, d = {}) =>
      service.command(room.code, "student", token, op, d),
    );
  }
  const { participants } = (await teacher("export")) as {
    participants: Seat[];
  };
  for (const [id, student] of students.entries()) {
    await student("finishTour");
    const order = participants[id].quizOrder!;
    await student("quiz", {
      quiz: seniorQuiz.map((q, i) => order[i]?.indexOf(q.correct) ?? q.correct),
    });
  }
  const pre = { pre: 10, curve: Array(11).fill(10) };
  for (const student of students.slice(0, 11)) await student("ready", pre);
  now += 103_409;
  const before = await host();
  const start = { rev: before.rev, ready: 11, excludeIncomplete: 21 };
  assert.deepEqual(before.pilotStart, { pending: 21, canStart: false });
  await assert.rejects(teacher("advance", start), /制限時間/);
  now += 16_591;
  const expired = await host();
  assert.equal(expired.phase, "lobby");
  assert.deepEqual(expired.pilotStart, { pending: 21, canStart: true });
  // A teacher actually confirms too early. An excluded student must be able to
  // finish preparation in the same room after the teacher cancels the start.
  await teacher("advance", start);
  const partial = await host();
  assert.equal(partial.phase, "countdown");
  assert.equal(partial.incompleteCount, 21);
  assert.equal(partial.activeCount, 20);
  assert.equal(partial.robotCount, 9);
  const pending = (await students[11]("state")) as {
    phase: string;
    waiting?: string;
    openingGroup?: unknown;
  };
  assert.equal(pending.phase, "countdown");
  assert.equal(pending.waiting, undefined);
  assert.equal(pending.openingGroup, undefined);
  await teacher("cancelStart", { rev: partial.rev });
  const reopened = await host();
  assert.deepEqual(reopened.pilotStart, { pending: 21, canStart: true });
  await assert.rejects(teacher("advance", start), /更新/);
  start.rev = reopened.rev;
  await students[31]("leave");
  await assert.rejects(teacher("advance", start), /未完了人数/);
  await students[11]("ready", pre);
  await assert.rejects(
    teacher("advance", { ...start, excludeIncomplete: 20 }),
    /完了人数が変わりました/,
  );
  for (const student of students.slice(12, 31)) await student("ready", pre);
  assert.deepEqual((await host()).pilotStart, { pending: 0, canStart: true });
  await teacher("advance", { rev: reopened.rev, ready: 31 });
  const started = await host();
  assert.equal(started.activeCount, 40);
  assert.equal(started.robotCount, 9);
  await teacher("pause", { rev: started.rev });
  await assert.rejects(teacher("cancelStart", { rev: started.rev }));
  await teacher("cancelStart", { rev: (await host()).rev });
  const restored = await host();
  assert.equal(restored.phase, "lobby");
  const data = (await teacher("export")) as { participants: Seat[] };
  assert.equal(data.participants.length, 32);
  assert.equal(
    data.participants.filter(
      (p) => p.ready && !p.left && p.pre === 10 && p.group === undefined,
    ).length,
    31,
  );
  await teacher("advance", { rev: restored.rev, ready: 31 });
  const countdown = await host();
  now += 10000;
  await assert.rejects(teacher("cancelStart", { rev: countdown.rev }));
  assert.equal((await host()).phase, "open");
});

test("one real student can finish the entire pilot including survey and payout, with nine robots", async () => {
  const pg = new PGlite();
  const db = localDatabase(pg);
  let now = 1000000;
  try {
    await migrate(db);
    const service = new PggService(db, async () => now);
    await assert.rejects(
      service.create("invalid", "", "formal", pilotConfig(1)),
      /予備実験/,
    );
    const room = await service.create("Pilot", "local-test", "practice", {
      ...pilotConfig(1),
      alpha: 1.2,
    });
    const tc = (op: string, d = {}) =>
      service.command(room.code, "teacher", room.token, op, d);
    const host = async () =>
      (await tc("host")) as Clock & {
        joined: number;
        ready: number;
        submitted: number;
        reflected: number;
        monitor: { groups: { robot?: true; amount: number | null }[][] };
      };
    const snapshot = async () =>
      (await tc("export")) as {
        config: Clock & { humanCount: number; revealDeparture: boolean };
        participants: (Seat & { payment?: { yen: number } })[];
        rounds: Row[];
        allocation: SwapRecord[];
      };
    await assert.rejects(tc("advance", { rev: 0, ready: 0 }), /1人/);
    const student = await service.join(room.code, testStudent(0));
    const sc = (op: string, d = {}) =>
      service.command(room.code, "student", student.token, op, d);
    await sc("finishTour");
    const order = (await snapshot()).participants[0].quizOrder!;
    await sc("quiz", {
      quiz: seniorQuiz.map((q, i) => order[i]?.indexOf(q.correct) ?? q.correct),
    });
    assert.equal(((await sc("state")) as { stage: string }).stage, "pre");
    await sc("ready", { pre: 11, curve: Array(11).fill(10) });
    const rev = (await host()).rev;
    await assert.rejects(tc("advance", { rev, ready: 2 }), /変わりました/);
    await tc("advance", { rev, ready: 1 });
    await assert.rejects(tc("advance", { rev, ready: 1 }));
    now += 10000;
    const first = await host();
    assert.deepEqual(
      [
        first.joined,
        first.ready,
        first.activeCount,
        first.robotCount,
        first.submitted,
      ],
      [1, 1, 10, 9, 0],
    );
    assert.equal(
      first.monitor.groups.flat().filter((p) => p.robot && p.amount !== null)
        .length,
      9,
    );
    await sc("vote", { round: 1, value: 11 });
    assert.equal((await host()).submitted, 1);
    now += 280000;
    const forecast = await host();
    assert.equal(forecast.phase, "forecast");
    assert.equal(forecast.round, 8);
    now += 29000;
    await sc("forecast", { round: 8, value: 10 });
    now += 41000;
    const state = (await sc("state")) as {
      phase: string;
      exchangeDisplay: Seat["exchangeDisplay"];
    };
    assert.equal(state.phase, "notice");
    assert.ok(state.exchangeDisplay?.rows.some((row) => row.status === "out"));
    assert.ok(!JSON.stringify(state.exchangeDisplay).includes("robot"));
    now += 1000000;
    assert.equal((await host()).phase, "done");
    await assert.rejects(tc("releaseDebrief"), /未回答/);
    await sc("survey", { skip: true });
    assert.equal((await host()).reflected, 1);
    await tc("releaseDebrief");
    const data = await snapshot();
    assert.equal(data.config.humanCount, 1);
    assert.equal(data.config.revealDeparture, true);
    assert.equal(data.allocation.length, 4);
    assert.equal(
      data.participants.filter(
        (p) => p.robot && !p.payment && !p.quiz && !p.survey,
      ).length,
      9,
    );
    assert.equal(
      data.participants[0].payment?.yen,
      ((await sc("state")) as { payment: { yen: number } }).payment.yen,
    );
    assert.equal(data.rounds.length, 240);
    assert.equal(data.rounds.filter((r) => r.robot).length, 216);
    for (const row of data.rounds) {
      assert.equal(
        row.feedback.score,
        payoff(row.amount!, row.feedback.total!, 1.2),
      );
      if (!row.robot) continue;
      assert.ok(row.amount !== null && row.amount >= 0 && row.amount <= 20);
      if (forecastRounds.includes(row.round))
        assert.ok(row.forecast?.value != null);
    }
    assert.equal((await service.attendance(room.code, room.token)).length, 1);
    assert.equal(
      (await service.individualResults(room.code, room.token)).length,
      25,
    );
    const demo = await service.create(
      "Pilot demo",
      "",
      "demo",
      pilotConfig(13),
    );
    const dc = (op: string, d = {}) =>
      service.command(demo.code, "student", demo.token, op, d);
    await assert.rejects(dc("demoNext", { rev: 0 }), /制限時間/);
    await dc("demoSkip", { rev: 0 });
    const provisional = (await dc("state")) as Clock;
    assert.equal(provisional.phase, "countdown");
    await dc("demoCancelStart", { rev: provisional.rev });
    const waiting = (await dc("state")) as Clock;
    assert.equal(waiting.phase, "lobby");
    await dc("demoNext", { rev: waiting.rev });
    now += 10000;
    const preview = (await dc("state", { monitor: true })) as Clock & {
      counts: { submitted: number };
      monitor: { groups: { amount: number | null }[][] };
    };
    assert.deepEqual(
      [preview.activeCount, preview.robotCount, preview.counts.submitted],
      [20, 7, 12],
    );
    assert.equal(
      preview.monitor.groups.flat().filter((p) => p.amount !== null).length,
      19,
    );
  } finally {
    await pg.close();
  }
});

test("pilot rounds the fractional subtotal once and excludes other seats and post-exit rounds", () => {
  const person = {
    ...newSeat(0, 0),
    pregame: { conditional: true, payoff: 28, amount: 10 },
  };
  const rows = Array.from({ length: 24 }, (_, i) => ({
    id: 0,
    round: i + 1,
    feedback: { score: 27.5 },
    forecast: i < 2 ? { bonus: 5 } : undefined,
  })) as Row[];
  const result = pilotReward(person, [...rows, { ...rows[0], id: 1 }]);
  assert.deepEqual(
    [
      result.roundYen,
      result.preYen,
      result.preQuestion,
      result.forecastYen,
      result.rawYen,
      result.paymentUnits,
      result.yen,
    ],
    [165, 28, 2, 20, 213, 2, 213],
  );
  assert.equal(reward(person, rows).yen, 1480);
  assert.equal(pilotReward({ ...person, leftAfter: 1 }, rows).rawYen, 44.875);
  assert.equal(
    pilotReward(
      { ...person, pregame: { ...person.pregame, payoff: 28.375 } },
      rows,
    ).yen,
    320,
  );
  assert.equal(
    pilotReward(
      person,
      rows.map((r) => ({ ...r, feedback: { ...r.feedback, score: 100 } })),
    ).yen,
    427,
  );
});
