import { testStudent } from "./helpers/student";
import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  CONSENT,
  assign,
  exchange,
  newSeat,
  prepare,
  settle,
  type Config,
  type Row,
  type Seat,
} from "../src/experiments/pgg/rules";
import { PggService } from "../src/experiments/pgg/server/service";
import { localDatabase, migrate } from "../src/lib/server/database";
const config: Config = {
  size: 30,
  rounds: 24,
  window: 6,
  arms: "ABC",
  single: true,
  conditional: true,
};
test("PGG matches the Python review's seeded seating, A/B/C pools and directions", () => {
  for (const [seed, expected, events] of [
    [
      42,
      [5, 3, 3, 5, 4, 1, 1, 4, 5, 2, 0, 1],
      [
        ["A", 0, 4, []],
        ["C", 3, 2, []],
        ["B", 5, 1, [20, 15]],
      ],
    ],
    [
      2 ** 49 + 7,
      [0, 2, 3, 4, 3, 2, 4, 4, 1, 2, 1, 0],
      [
        ["C", 0, 1, []],
        ["A", 4, 2, [3, 28]],
        ["B", 5, 3, [19, 15]],
      ],
    ],
  ] as const) {
    const people = Array.from({ length: 30 }, (_, i) => ({
      ...newSeat(i, 100),
      type: (["low", "high", "middle"] as const)[i % 3],
    }));
    assign(people, seed);
    assert.deepEqual(
      people.slice(0, 12).map((p) => p.group),
      expected,
    );
    const labels = people.map((p) => p.label);
    const history = Array.from(
      { length: 6 },
      (_, group) => ({ group, round: 1, amount: group % 3 }) as Row,
    );
    const audit = exchange(people, history, config, seed);
    assert.deepEqual(
      audit.map((e) => [e.arm, e.X, e.Y, e.movers]),
      events,
    );
    for (const p of people) {
      assert.equal(p.label === labels[p.id], p.group === p.origin);
      if (p.protected) assert.equal(p.group, p.origin);
    }
  }
});
test("PGG practice round identity, comprehension, single/curve precedence and missing scores", () => {
  const p = newSeat(0, 0);
  assert.throws(() => prepare(p, "quiz", { quiz: [20, 28] }, config, "formal"));
  for (const round of [1, 2]) {
    prepare(p, "practiceRound", { round, value: 0 }, config, "formal");
    prepare(p, "practiceRound", { round, value: 0 }, config, "formal");
    assert.throws(() =>
      prepare(p, "practiceRound", { round, value: 3 }, config, "formal"),
    );
    prepare(p, "practiceNext", { round }, config, "formal");
  }
  assert.deepEqual(
    p.practiceRounds.map((r) => r.score),
    [26.4, 26.4],
  );
  assert.throws(() => prepare(p, "quiz", { quiz: null }, config, "formal"));
  prepare(p, "quiz", { quiz: [20, 28] }, config, "formal");
  prepare(p, "ready", { pre: 4, curve: Array(11).fill(20) }, config, "formal");
  assert.equal(p.type, "low");
  const roster = Array.from({ length: 5 }, (_, i) => newSeat(i, 0));
  assign(roster, 1);
  roster[4].left = true;
  const rows = settle(roster, [{ id: 0, amount: 0, elapsed: 1 }], 1);
  assert.equal(rows[0].amount, 0);
  assert.equal(rows[0].status, "active");
  assert.equal(rows[4].status, "withdrawn");
  assert.equal(rows[1].status, "missing");
  assert.ok(
    rows.every((r) => r.feedback.total === null && r.feedback.score === null),
  );
});
test("PGG defaults closed, separates demo, freezes clocks and advances overdue rounds after reconnect", async () => {
  const db = new PGlite(),
    sql = localDatabase(db);
  let now = 1_000_000;
  const service = new PggService(sql, async () => now);
  const old = process.env.PGG_FORMAL_APPROVAL_JSON;
  delete process.env.PGG_FORMAL_APPROVAL_JSON;
  try {
    await migrate(sql);
    await assert.rejects(
      service.create("test", "synthetic-pass", "formal", {
        ...config,
        size: 150,
      }),
      /承認/,
    );
    const room = await service.create("demo", "", "demo", config);
    const cmd = (op: string, data = {}) =>
      service.command(room.code, "student", room.token, op, data);
    await assert.rejects(cmd("export"));
    await cmd("demoSkip", { rev: 0 });
    const clock = async () =>
      (await cmd("state")) as {
        phase: string;
        round: number;
        rev: number;
        deadline: number;
        remaining: number;
        opened: number;
      };
    const start = await clock();
    assert.deepEqual(
      [start.phase, start.round, start.deadline],
      ["countdown", 0, (now + 10000) / 1000],
    );
    await assert.rejects(cmd("demoNext", { rev: start.rev }), /第1回/);
    await assert.rejects(cmd("demoSkip", { rev: start.rev }), /第1回/);
    now += 3000;
    await cmd("demoPause", { rev: start.rev });
    now += 12000;
    const paused = await clock();
    assert.equal(paused.remaining, 7);
    await cmd("demoResume", { rev: paused.rev });
    now += 6999;
    await assert.rejects(cmd("vote", { round: 1, value: 0 }), /受付/);
    assert.equal((await clock()).phase, "countdown");
    assert.equal(
      (await sql.query("SELECT id FROM pgg_votes WHERE room=$1", [room.code]))
        .rows.length,
      0,
    );
    now += 1;
    const first = await clock();
    assert.deepEqual(
      [first.round, first.phase, first.opened, first.deadline],
      [1, "open", now, (now + 10000) / 1000],
    );
    await cmd("vote", { round: 1, value: 0 });
    await assert.rejects(cmd("vote", { round: 1, value: 0 }));
    let v = (await cmd("state")) as {
      rev: number;
      round: number;
      phase: string;
    };
    now += 3000;
    await cmd("demoPause", { rev: v.rev });
    now += 25000;
    v = (await cmd("state")) as typeof v;
    assert.equal(v.phase, "open");
    await cmd("demoResume", { rev: v.rev });
    now += 7000;
    v = (await cmd("state")) as typeof v;
    assert.equal(v.phase, "feedback");
    await assert.rejects(cmd("vote", { round: 1, value: 5 }));
    now += 10000;
    v = (await cmd("state")) as typeof v;
    assert.equal(v.round, 2);
    now += 220000;
    v = (await cmd("state")) as typeof v;
    assert.equal(v.round, 13);
    assert.equal(
      (
        await sql.query("SELECT * FROM lab_room_registry WHERE code=$1", [
          room.code,
        ])
      ).rows.length,
      0,
    );
  } finally {
    if (old === undefined) delete process.env.PGG_FORMAL_APPROVAL_JSON;
    else process.env.PGG_FORMAL_APPROVAL_JSON = old;
    await db.close();
  }
});

test("Demo arm selection persists through R8 feedback and locks to the R9 exchange", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg);
  let now = 1000000;
  const service = new PggService(db, async () => now);
  try {
    await migrate(db);
    for (const arm of ["auto", "A", "B", "C"]) {
      const room = await service.create("Demo", "", "demo", config);
      const cmd = (op: string, data = {}) =>
        service.command(room.code, "student", room.token, op, data);
      const state = async () =>
        (await cmd("state")) as {
          rev: number;
          phase: string;
          round: number;
          demoArm: string;
          demoGroupChanged: boolean;
          deadline: number;
        };
      assert.equal((await state()).demoArm, "auto");
      await assert.rejects(cmd("demoSetArm", { rev: 0, arm: "D" }));
      await cmd("demoSetArm", { rev: 0, arm: "C" });
      await cmd("demoSkip", { rev: 1 });
      now += 160000;
      const r8 = await state();
      assert.deepEqual([r8.round, r8.phase, r8.demoArm], [8, "feedback", "C"]);
      await cmd("demoSetArm", { rev: r8.rev, arm });
      const updated = await state();
      assert.deepEqual([updated.demoArm, updated.deadline], [arm, r8.deadline]);
      const before = (
        await db.query<{ profile: Seat }>(
          "SELECT profile FROM pgg_seats WHERE room=$1 ORDER BY id",
          [room.code],
        )
      ).rows.map((r) => r.profile);
      assert.ok(before.every((p) => p.group === p.origin && !p.arm));
      now += 10000;
      await assert.rejects(cmd("demoSetArm", { rev: updated.rev, arm: "A" }));
      const r9 = await state();
      const [{ allocation }] = (
        await db.query<{ allocation: ReturnType<typeof exchange> }>(
          "SELECT allocation FROM pgg_rooms WHERE code=$1",
          [room.code],
        )
      ).rows;
      const after = (
        await db.query<{ profile: Seat }>(
          "SELECT profile FROM pgg_seats WHERE room=$1 ORDER BY id",
          [room.code],
        )
      ).rows.map((r) => r.profile);
      const participant = after[29];
      const pair = allocation.find(
        (e) => e.X === participant.origin || e.Y === participant.origin,
      )!;
      assert.deepEqual(allocation.map((e) => e.arm).sort(), ["A", "B", "C"]);
      assert.deepEqual(
        [r9.round, r9.demoArm, participant.arm, r9.demoGroupChanged],
        [9, pair.arm, pair.arm, pair.movers.length > 0],
      );
      if (arm !== "auto") assert.equal(pair.arm, arm);
      const group = after.filter((p) => p.group === participant.origin);
      assert.equal(group.length, 5);
      assert.equal(
        group.filter((p) => p.origin !== participant.origin).length,
        Number(r9.demoGroupChanged),
      );
      if (arm === "B" || arm === "C")
        assert.equal(r9.demoGroupChanged, arm === "B");
      await assert.rejects(
        cmd("demoSetArm", { rev: r9.rev, arm: "C" }),
        /確定/,
      );
      assert.deepEqual(await state(), r9);
    }
  } finally {
    await pg.close();
  }
});

test("PGG additive migration preserves legacy room codes and rechecks approval on admission and launch", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg),
    service = new PggService(db);
  const fields = {
    responsible: "TEST",
    ethics: "TEST",
    payment: "TEST",
    contact: "TEST",
    retention: "TEST",
    withdrawal: "TEST",
  };
  const old = process.env.PGG_FORMAL_APPROVAL_JSON;
  try {
    await db.query(
      "CREATE TABLE lab_room_registry(code text PRIMARY KEY,experiment text NOT NULL CHECK(experiment IN ('institutions','emh','judgment','evolution')))",
    );
    const legacy = ["institutions", "emh", "judgment", "evolution"];
    for (const [i, name] of legacy.entries())
      await db.query("INSERT INTO lab_room_registry VALUES($1,$2)", [
        "OLDAB" + (2 + i),
        name,
      ]);
    await migrate(db);
    await migrate(db);
    assert.deepEqual(
      (
        await db.query("SELECT experiment FROM lab_room_registry ORDER BY code")
      ).rows.map((x) => x.experiment),
      legacy,
    );
    process.env.PGG_FORMAL_APPROVAL_JSON = JSON.stringify({
      approved: true,
      ...fields,
    });
    const r = await service.create(
      "Synthetic",
      "synthetic-password",
      "formal",
      { ...config, size: 150 },
    );
    await assert.rejects(
      service.command(r.code, "teacher", r.token, "demoSetArm", {
        rev: 0,
        arm: "B",
      }),
      /操作権限/,
    );
    process.env.PGG_FORMAL_APPROVAL_JSON = JSON.stringify({
      approved: false,
      ...fields,
    });
    await assert.rejects(service.join(r.code, testStudent(0), CONSENT), /承認/);
    await assert.rejects(service.join(r.code, testStudent(0), null), /承認/);
    await assert.rejects(
      service.command(r.code, "teacher", r.token, "advance", { rev: 0 }),
      /承認/,
    );
    process.env.PGG_FORMAL_APPROVAL_JSON = JSON.stringify({
      approved: true,
      ...fields,
      payment: "CHANGED",
    });
    await assert.rejects(service.join(r.code, testStudent(0), CONSENT), /変更/);
    await assert.rejects(service.join(r.code, testStudent(0), null), /変更/);
    assert.equal((await db.query("SELECT * FROM pgg_seats")).rows.length, 0);
    process.env.PGG_FORMAL_APPROVAL_JSON = JSON.stringify({
      approved: true,
      ...fields,
    });
    await assert.rejects(
      service.join(r.code, testStudent(0), "ja-draft-2"),
      /現在の説明/,
    );
    await service.join(r.code, testStudent(0), CONSENT);
    // A participant who joined before the wording revision keeps that consent record.
    await db.query(
      "UPDATE pgg_seats SET profile = jsonb_set(profile, '{consent}', to_jsonb($2::text)) WHERE room=$1 AND id=0",
      [r.code, "ja-draft-2"],
    );
    const readExport = async () =>
      (await service.command(r.code, "teacher", r.token, "export", {})) as {
        config: { consentVersion: string | null };
        participants: Seat[];
      };
    assert.equal((await readExport()).config.consentVersion, "ja-draft-2");
    await service.join(r.code, testStudent(1), CONSENT);
    const mixed = await readExport();
    assert.equal(mixed.config.consentVersion, "mixed");
    assert.deepEqual(
      mixed.participants.map((p) => p.consent),
      ["ja-draft-2", CONSENT],
    );
    await service.join(r.code, testStudent(2), null);
    const updated = await readExport();
    assert.equal(updated.config.consentVersion, "mixed");
    assert.deepEqual(updated.participants.slice(0, 2), mixed.participants);
    const external = updated.participants[2];
    assert.equal(external.consentMode, "external");
    assert.equal(external.consent, null);
    assert.equal(external.accepted, null);
    assert.equal(typeof external.joinedAt, "number");
  } finally {
    if (old === undefined) delete process.env.PGG_FORMAL_APPROVAL_JSON;
    else process.env.PGG_FORMAL_APPROVAL_JSON = old;
    await pg.close();
  }
});

test("PGG uses one seat per ID, throttles PIN failures, and preserves withdrawal", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg);
  let now = 1797226800000;
  try {
    await migrate(db);
    const svc = new PggService(db, async () => now);
    const { code, token } = await svc.create(
      "Synthetic",
      "synthetic-password",
      "practice",
      config,
    );
    const a = testStudent(12);
    const seat = await svc.join(code, a);
    for (let i = 0; i < 5; i++)
      await assert.rejects(svc.join(code, { ...a, pin: "1357" }), /暗証番号/);
    await assert.rejects(svc.join(code, a), /1分後/);
    now += 60001;
    const again = await svc.join(code, { ...a, nickname: "Renamed" });
    const roster = await svc.attendance(code, token);
    assert.equal(roster.length, 1);
    assert.equal(roster[0].nickname, a.nickname);
    await assert.rejects(svc.command(code, "student", seat.token, "state", {}));
    await svc.command(code, "student", again.token, "leave", {});
    await assert.rejects(svc.join(code, a), /参加を終了/);
    assert.equal((await svc.attendance(code, token)).length, 1);
  } finally {
    await pg.close();
  }
});
