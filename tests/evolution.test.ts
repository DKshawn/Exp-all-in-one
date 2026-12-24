import { interruptionImpact } from "../src/experiments/evolution/views";
import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { localDatabase, migrate } from "../src/lib/server/database";
import { EvolutionService } from "../src/experiments/evolution/server/service";
import {
  defaults,
  demandStep,
  outcome,
  settingsSchema,
} from "../src/experiments/evolution/settings";
import { add } from "../src/experiments/evolution/numbers";
import {
  newGame,
  newSeat,
  closeAdmission,
  start,
  choose,
  tick,
  teacherAction,
  phaseDeadline,
  type Action,
} from "../src/experiments/evolution/engine";
import { personal, summaries } from "../src/experiments/evolution/views";
import { rawRows } from "../src/experiments/evolution/views";
import { responsesCsv } from "../src/experiments/evolution/export";
import { EvolutionPractice } from "../src/experiments/evolution/practice";

test("both SEG demos include 5,000 seats and settle a complete round", () => {
  for (const mode of ["coordination", "demand"] as const) {
    const demo = new EvolutionPractice(
      "Capacity",
      { ...defaults(mode), rounds: 2 },
      5000,
      0,
    );
    demo.act({ kind: "close" }, 0);
    demo.act({ kind: "start" }, 1000);
    assert.equal(Object.keys(demo.game.round!.entries).length, 5000);
    demo.act({ kind: "choose", round: 1, choice: 0 }, 1500);
    demo.advanceTo(6800);
    assert.equal(demo.game.phase, "feedback");
    assert.equal(
      Object.values(demo.game.round!.entries).filter(
        (entry) => entry.status === "settled",
      ).length,
      5000,
    );
  }
});

test("demo playback can pause across a phase boundary and resume the remaining feedback time", () => {
  const demo = new EvolutionPractice(
    "Review",
    { ...defaults("demand"), rounds: 2, seconds: 5, feedbackSeconds: 3 },
    2,
    0,
  );
  demo.act({ kind: "close" }, 0);
  demo.act({ kind: "start" }, 1000);
  // The last UI tick still showed decisions. Pausing after their deadline holds feedback.
  demo.act({ kind: "playback", paused: true }, 6500);
  assert.equal(demo.game.phase, "feedback");
  const result = personal(demo.game.round!, demo.human);
  demo.fastForward(66500);
  demo.advanceTo(demo.time(66500));
  assert.equal(demo.time(66500), 66500);
  assert.deepEqual(personal(demo.game.round!, demo.human), result);
  demo.act({ kind: "playback", paused: false }, 66500);
  assert.equal(phaseDeadline(demo.game), 69000);
  demo.advanceTo(68999);
  assert.equal(demo.game.phase, "feedback");
  demo.advanceTo(69000);
  assert.equal(demo.game.round?.number, 2);
});

test("Nash drafts stay private, survive reconnect, and submit with the last saved value at the deadline", async () => {
  const pg = new PGlite();
  try {
    const db = localDatabase(pg);
    await migrate(db);
    let at = 100_000;
    const svc = new EvolutionService(db, async () => at);
    const { code, token } = await svc.create(
      "Deadline submission",
      "room-password",
      process.env.TEACHER_ACCESS_KEY ?? "",
      { ...defaults("demand"), seconds: 5, rounds: 3, feedbackSeconds: 3 },
    );
    const join = (nickname: string) =>
      svc.login(code, { role: "student", nickname, pin: "6521" });
    const first = await join("First");
    const second = await join("Second");
    const control = (action?: Action) =>
      svc.view(code, token, "teacher", action);
    const draft = (player: string, round: number, choice: number) =>
      svc.saveDraft(code, player, "student", { kind: "draft", round, choice });
    const student = async (player: string) => {
      const view = await svc.view(code, player, "student");
      assert.equal(view.role, "student");
      return view;
    };
    await control({ kind: "close" });
    const firstRound = await control({ kind: "start" });
    assert.equal(firstRound.role, "teacher");
    at += 1_000;
    await assert.rejects(draft(token, 1, 300));
    await assert.rejects(draft(first.token, 1, 333));
    await draft(first.token, 1, 200);
    await draft(first.token, 1, 300);
    await draft(second.token, 1, 100);
    const other = await student(second.token);
    assert.equal(other.current?.otherChoice, null);
    assert.equal(other.current?.draftChoice, 100);
    const openExport = JSON.parse(await svc.export(code, token, "json"));
    assert.ok(
      openExport.rows.every((row: { choice: unknown }) => row.choice === null),
    );
    assert.doesNotMatch(JSON.stringify(openExport), /draftChoice/);
    const reconnected = await join("First");
    assert.equal((await student(reconnected.token)).current?.draftChoice, 300);
    await svc.view(code, second.token, "student", {
      kind: "choose",
      round: 1,
      choice: 700,
    });
    await assert.rejects(draft(second.token, 1, 600));
    const paused = await control({
      kind: "pause",
      phase: "playing",
      round: 1,
      revision: firstRound.revision,
    });
    assert.equal(paused.role, "teacher");
    at += 10_000;
    assert.equal((await student(reconnected.token)).phase, "playing");
    await assert.rejects(draft(reconnected.token, 1, 400));
    const resumed = await control({
      kind: "resume",
      phase: "playing",
      round: 1,
      revision: paused.revision,
    });
    const deadline = resumed.deadline!;
    at = deadline;
    await assert.rejects(draft(reconnected.token, 1, 400));
    const result = await student(reconnected.token);
    assert.equal(result.phase, "feedback");
    assert.deepEqual(
      [
        result.current?.choice,
        result.current?.otherChoice,
        result.current?.pay,
        result.total,
      ],
      [300, 700, "3/10", "3/10"],
    );
    assert.equal(result.current?.draftChoice, undefined);
    at = result.deadline!;
    const next = await control();
    assert.equal(next.round, 2);
    assert.equal(
      (await student(reconnected.token)).current?.draftChoice,
      undefined,
    );
    await assert.rejects(draft(reconnected.token, 1, 0));
    await draft(reconnected.token, 2, 0);
    at = next.deadline!;
    const unmatched = await student(reconnected.token);
    assert.equal(unmatched.current?.status, "unmatched");
    assert.equal(unmatched.current?.choice, 0);
    assert.equal(unmatched.current?.pay, null);
    assert.equal((await student(second.token)).current?.status, "timeout");
    at = unmatched.deadline!;
    const third = await control();
    assert.equal(third.role, "teacher");
    await draft(reconnected.token, 3, 500);
    assert.equal(
      (
        await control({
          kind: "end",
          phase: "playing",
          round: 3,
          revision: third.revision,
        })
      ).phase,
      "finished",
    );
    const exported = JSON.parse(await svc.export(code, token, "json"));
    const deadlineRows = exported.rows.filter(
      (row: { submissionSource: string }) =>
        row.submissionSource === "deadline",
    );
    assert.deepEqual(
      deadlineRows.map((row: { demand: number }) => row.demand),
      [0.3, 0],
    );
    assert.equal(deadlineRows[0].submittedAt, deadline);
    assert.equal(
      exported.rows.find(
        (row: { submissionSource: string }) =>
          row.submissionSource === "manual",
      ).demand,
      0.7,
    );
    assert.match(await svc.export(code, token, "csv"), /submissionSource/);
  } finally {
    await pg.close();
  }
});

test("both payoff models, orientation and exact input boundaries", () => {
  const c = defaults("coordination");
  assert.equal(c.mode, "coordination");
  assert.deepEqual(
    [0, 1].flatMap((a) => [0, 1].map((b) => outcome(c, a, b).pay)),
    [
      ["4", "4"],
      ["0", "3"],
      ["3", "0"],
      ["2", "2"],
    ],
  );
  c.matrix[1][0] = ["-1.25", "0.01"];
  assert.deepEqual(outcome(c, 1, 0).pay, ["-5/4", "1/100"]);
  assert.ok(!settingsSchema.safeParse({ ...c, names: ["a", "a"] }).success);
  const slider = defaults("demand");
  assert.equal(slider.mode, "demand");
  assert.equal(demandStep(slider), "0.1");
  assert.deepEqual(outcome({ ...slider, demandStep: "0.001" }, 333, 667).pay, [
    "333/1000",
    "667/1000",
  ]);
  assert.deepEqual(outcome(slider, 0, 1000).pay, ["0", "1"]);
  assert.equal(outcome(slider, 334, 667).agreement, false);
  assert.equal(
    settingsSchema.safeParse({ ...slider, rounds: 1000 }).success,
    true,
  );
  const d = {
    ...slider,
    demandStep: undefined,
    options: ["1/3", "1/2", "2/3"],
  };
  assert.equal(d.mode, "demand");
  assert.deepEqual(outcome(d, 0, 2).pay, ["1/3", "2/3"]);
  assert.deepEqual(outcome(d, 1, 1).pay, ["1/2", "1/2"]);
  assert.deepEqual(outcome(d, 2, 2), { pay: ["0", "0"], agreement: false });
  assert.equal(
    outcome({ ...d, total: ".3", options: [".1", "0.2"] }, 0, 1).agreement,
    true,
  );
  assert.equal(add("999999998/999999999", "1/999999999"), "1");
  for (const options of [
    ["0.5", "1/2"],
    ["-1", "0"],
    ["1/0", "0"],
    ["0", "1.01"],
    ["Infinity", "0"],
    ["1e-3", "1"],
  ])
    assert.equal(settingsSchema.safeParse({ ...d, options }).success, false);
  for (const patch of [
    { rounds: 0 },
    { groups: 1.5 },
    { seconds: 0 },
    { total: "0" },
    { feedbackSeconds: -1 },
  ])
    assert.equal(settingsSchema.safeParse({ ...d, ...patch }).success, false);
});

test("Nash submission uses the configured step and accepts the endpoints", () => {
  const slider = defaults("demand");
  assert.equal(slider.mode, "demand");
  assert.equal(
    settingsSchema.safeParse({ ...slider, demandStep: "0.03" }).success,
    false,
  );
  const g = newGame(slider);
  g.seats = ["a", "b"].map(newSeat);
  closeAdmission(g, 0);
  start(g, 100);
  assert.throws(() => choose(g, "a", 1, 301, 101));
  choose(g, "a", 1, 0, 102);
  choose(g, "b", 1, 1000, 103);
  assert.equal(personal(g.round!, "a").pay, "0");
  assert.equal(personal(g.round!, "b").pay, "1");
  const fine = newGame({ ...slider, demandStep: "0.005" });
  fine.seats = ["a", "b"].map(newSeat);
  closeAdmission(fine, 0);
  start(fine, 100);
  assert.throws(() => choose(fine, "a", 1, 331, 101));
  choose(fine, "a", 1, 335, 102);
  choose(fine, "b", 1, 665, 103);
  assert.equal(personal(fine.round!, "a").pay, "67/200");
  assert.equal(personal(fine.round!, "b").pay, "133/200");
  assert.equal(demandStep({ ...slider, demandStep: undefined }), "0.001");
});
for (const mode of ["demand", "coordination"] as const)
  test(
    mode +
      " isolates groups, rotates byes, permits repeats and skips missing payoffs",
    () => {
      const g = newGame({
        ...defaults(mode),
        groups: 3,
        rounds: 9,
        seconds: 5,
        feedbackSeconds: 3,
      });
      g.seats = Array.from({ length: 5 }, (_, i) => newSeat("P" + i));
      assert.throws(() => closeAdmission(g, 0));
      for (let i = 5; i < 10; i++) g.seats.push(newSeat("P" + i));
      closeAdmission(g, 0);
      const membership = g.seats.map((p) => [p.group, p.side]);
      start(g, 100);
      for (let n = 1; n <= 9; n++) {
        const r = g.round!;
        assert.equal(r.number, n);
        const records = r.entries;
        assert.equal(
          Object.values(records).filter((e) => e.status === "bye").length,
          2,
        );
        for (const p of g.seats) {
          const e = records[p.id];
          if (e.opponent) {
            const peer = g.seats.find((q) => q.id === e.opponent)!;
            assert.equal(peer.group, p.group);
            assert.notEqual(p.id, peer.id);
            assert.equal(records[peer.id].opponent, p.id);
            if (mode === "demand") assert.notEqual(p.side, peer.side);
            choose(g, p.id, n, 0, r.openedAt + 1);
          } else assert.throws(() => choose(g, p.id, n, 0, r.openedAt + 1));
        }
        assert.deepEqual(
          g.seats.map((p) => [p.group, p.side]),
          membership,
        );
        if (n < 9) tick(g, r.closedAt! + 3000);
      }
      assert.equal(g.phase, "finished");
      for (const group of [1, 2, 3]) {
        const pool = g.seats.filter((p) => p.group === group);
        const larger =
          pool.filter((p) => p.side === "A").length >= pool.length / 2
            ? "A"
            : "B";
        const eligible = pool.filter((p) => !p.side || p.side === larger);
        const byes = eligible.map((p) => p.byes);
        assert.ok(Math.max(...byes) - Math.min(...byes) <= 1);
      }
    },
  );
test("row locks, reconnects, scoped views, timed advancement and research exports survive service restart", async () => {
  const pg = new PGlite();
  try {
    const db = localDatabase(pg);
    await migrate(db);
    let at = 100000;
    const svc = new EvolutionService(db, async () => at);
    const room = await svc.create(
      "Research",
      "room-password",
      process.env.TEACHER_ACCESS_KEY ?? "",
      {
        mode: "demand",
        demandStep: "0.001",
        total: "1",
        groups: 1,
        rounds: 3,
        seconds: 5,
        feedbackSeconds: 3,
      },
    );
    const { code, token } = room;
    const join = (nickname: string, pin = "6521") =>
      svc.login(code, {
        role: "student",
        nickname,
        displayNickname: "name-" + nickname,
        pin,
      });
    const a = await join("NickA"),
      b = await join("NickB");
    const view = (tk: string, role: "student" | "teacher" = "student") =>
      svc.view(code, tk, role);
    const cmd = (kind: "start" | "close") =>
      svc.view(code, token, "teacher", { kind });
    const submit = (tk: string, round: number, choice: number) =>
      svc.view(code, tk, "student", { kind: "choose", round, choice });
    await assert.rejects(cmd("start"));
    await cmd("close");
    await assert.rejects(join("late"));
    await cmd("start");
    await submit(a.token, 1, 333);
    await assert.rejects(submit(a.token, 1, 1));
    const waiting = await view(b.token);
    assert.equal(waiting.role, "student");
    assert.equal(waiting.current!.otherChoice, null);
    assert.ok(!("seats" in waiting));
    assert.ok(!("sizes" in waiting));
    await assert.rejects(svc.export(code, b.token, "json"));
    await assert.rejects(view(token));
    await assert.rejects(view(b.token, "teacher"));
    await assert.rejects(svc.view(code, b.token, "student", { kind: "start" }));
    await assert.rejects(join("NickA", "1111"));
    const reconnect = await join("NickA");
    await assert.rejects(view(a.token));
    const restored = await new EvolutionService(db, async () => at).view(
      code,
      reconnect.token,
      "student",
    );
    assert.equal(restored.role, "student");
    assert.equal(restored.current!.choice, 333);
    const both = await Promise.all([
      submit(b.token, 1, 667),
      submit(b.token, 1, 667),
    ]);
    assert.ok(
      both.every((v) => v.role === "student" && v.total === "667/1000"),
    );
    at += 3000;
    await view(token, "teacher");
    await submit(reconnect.token, 2, 1);
    at += 5000;
    await assert.rejects(submit(b.token, 2, 0));
    const missed = await view(reconnect.token);
    assert.equal(missed.role, "student");
    assert.equal(missed.current!.status, "unmatched");
    assert.equal(missed.current!.pay, null);
    at += 3000;
    await view(token, "teacher");
    at += 25000;
    const done = await view(token, "teacher");
    assert.equal(done.phase, "finished");
    const raw = JSON.parse(await svc.export(code, token, "json"));
    assert.equal(raw.rows.length, 6);
    assert.equal(raw.rounds.length, 3);
    assert.equal(
      raw.rows.filter((r: { status: string }) => r.status === "timeout").length,
      3,
    );
    assert.equal(raw.rows[0].opponent, raw.rows[1].id);
    assert.equal(raw.rounds[0].agreements, 1);
    assert.equal(raw.rounds[2].submitted, 0);
    assert.doesNotMatch(
      JSON.stringify(raw),
      /NickA|NickB|pin_hash|token_hash|room-password/,
    );
    assert.equal(raw.settings.groups, 1);
    assert.equal(raw.settings.demandStep, "0.001");
    const file = await svc.export(code, token, "csv");
    assert.equal(file.trim().split("\r\n").length, 7);
    assert.match(file, /opponentSubmittedAt/);
    assert.match(file, /"student_id","nickname"/);
    assert.match(file, /"NickA","name-NickA"/);
    assert.match(file, /"NickB","name-NickB"/);
    const again = await view(b.token);
    assert.equal(again.role, "student");
    assert.equal(again.history.length, 2);
    assert.ok(!JSON.stringify(again).includes(raw.rows[0].id));
    const key = process.env.TEACHER_ACCESS_KEY ?? "";
    const coordination = await svc.create(
      "Coordination",
      "room-password",
      key,
      defaults("coordination"),
    );
    const rooms = await svc.listRooms(key);
    const demand = rooms.find((room) => room.code === code);
    assert.equal(demand?.phase, "finished");
    assert.equal(demand.variant, "demand");
    assert.equal(
      rooms.find((room) => room.code === coordination.code)?.variant,
      "coordination",
    );
    await svc.deleteRoom(code, process.env.TEACHER_ACCESS_KEY ?? "");
    await assert.rejects(view(token, "teacher"));
  } finally {
    await pg.close();
  }
});

test("a room created before the storage change still settles the original discrete demands", async () => {
  const pg = new PGlite();
  try {
    const db = localDatabase(pg);
    await migrate(db);
    const svc = new EvolutionService(db);
    const { code, token } = await svc.create(
      "Discrete demand",
      "legacy-password",
      process.env.TEACHER_ACCESS_KEY ?? "",
      {
        ...defaults("demand"),
        demandStep: undefined,
        total: "1",
        options: ["1/3", "1/2", "2/3"],
        rounds: 1,
        mode: "demand",
      },
    );
    await db.query("DELETE FROM evolution_live WHERE room=$1", [code]);
    await db.query(
      "UPDATE evolution_rooms SET game=game-'distributed' WHERE code=$1",
      [code],
    );
    const a = await svc.login(code, {
      role: "student",
      nickname: "A",
      pin: "1234",
    });
    const b = await svc.login(code, {
      role: "student",
      nickname: "B",
      pin: "5678",
    });
    await svc.view(code, token, "teacher", { kind: "close" });
    await svc.view(code, token, "teacher", { kind: "start" });
    await svc.view(code, a.token, "student", {
      kind: "choose",
      round: 1,
      choice: 0,
    });
    const v = await svc.view(code, b.token, "student", {
      kind: "choose",
      round: 1,
      choice: 2,
    });
    assert.equal(v.role, "student");
    assert.equal(v.total, "2/3");
    assert.equal(v.phase, "finished");
    const file = await svc.export(code, token, "csv");
    assert.doesNotMatch(file.split("\r\n")[0], /opponentDemand/);
  } finally {
    await pg.close();
  }
});
test("a timeout exactly at deadline preserves responses and forbids late edits", () => {
  const g = newGame(defaults("coordination"));
  g.seats = ["a", "b"].map(newSeat);
  closeAdmission(g, 0);
  start(g, 10);
  choose(g, "a", 1, 0, 20);
  const r = g.round!;
  assert.throws(() => choose(g, "b", 1, 1, r.deadline));
  tick(g, r.deadline);
  assert.equal(personal(r, "a").otherChoice, null);
  assert.equal(personal(r, "a").status, "unmatched");
  assert.equal(personal(r, "b").pay, null);
  assert.equal(summaries(g, r)[0].settled, 0);
  assert.equal(summaries(g, r)[0].submitted, 1);
});

test("a fresh draw can repeat or change partners, preserving exact signed CSV payoffs", (t) => {
  let draw = 0;
  t.mock.method(globalThis.crypto, "getRandomValues", (buffer: Uint32Array) =>
    buffer.fill(draw),
  );
  const settings = defaults("coordination");
  assert.equal(settings.mode, "coordination");
  settings.matrix[0][0] = ["-1/3", "-1/3"];
  const g = newGame({ ...settings, rounds: 3 });
  g.seats = ["a", "b", "c", "d"].map(newSeat);
  closeAdmission(g, 0);
  start(g, 0);
  const opponent = () => g.round!.entries.a.opponent;
  const first = opponent();
  function finish() {
    const r = g.round!;
    g.seats.forEach((p) => choose(g, p.id, r.number, 0, r.openedAt + 1));
  }
  finish();
  tick(g, g.round!.closedAt! + 8000);
  assert.equal(opponent(), first);
  finish();
  draw = 1;
  tick(g, g.round!.closedAt! + 8000);
  assert.notEqual(opponent(), first);
  finish();
  const rows = rawRows(g, g.round!, "ABC234").map((row) => ({
    ...row,
    heartbeatGap: false,
  }));
  assert.ok(rows.every((r) => r.total === "-1"));
  assert.match(responsesCsv(rows), /"-1\/3"/);
  assert.doesNotMatch(responsesCsv(rows), /"'-/);
  assert.match(responsesCsv([]), /heartbeatGap/);
});

test("heartbeat gaps and PIN re-entry do not imply timeout or change the assigned match", async () => {
  const pg = new PGlite();
  try {
    const db = localDatabase(pg);
    await migrate(db);
    let now = 1000;
    const svc = new EvolutionService(db, async () => now);
    const { code, token } = await svc.create(
      "Presence",
      "presence-pass",
      process.env.TEACHER_ACCESS_KEY ?? "",
      { ...defaults("coordination"), rounds: 1, seconds: 60 },
    );
    const a = await svc.login(code, {
      role: "student",
      nickname: "left",
      pin: "0234",
    });
    const b = await svc.login(code, {
      role: "student",
      nickname: "right",
      pin: "4321",
    });
    await svc.view(code, token, "teacher", { kind: "close" });
    await svc.view(code, token, "teacher", { kind: "start" });
    await svc.view(code, a.token, "student");
    now += 10000;
    await svc.view(code, b.token, "student");
    now += 8000;
    const back = await svc.login(code, {
      role: "student",
      nickname: "left",
      pin: "0234",
    });
    await svc.view(code, back.token, "student", {
      kind: "choose",
      round: 1,
      choice: 0,
    });
    await svc.view(code, b.token, "student", {
      kind: "choose",
      round: 1,
      choice: 1,
    });
    const raw = JSON.parse(await svc.export(code, token, "json"));
    assert.ok(
      raw.rows.every((r: { status: string }) => r.status === "settled"),
    );
    assert.equal(
      raw.rows.filter((r: { heartbeatGap: boolean }) => r.heartbeatGap).length,
      1,
    );
    assert.deepEqual(
      raw.participants.flatMap((p: { gaps: number[][] }) => p.gaps),
      [[16000, 19000]],
    );
  } finally {
    await pg.close();
  }
});
test("timed admission, reopening and teacher controls preserve actual research records", async () => {
  const pg = new PGlite();
  try {
    const db = localDatabase(pg);
    await migrate(db);
    let now = 10_000;
    const svc = new EvolutionService(db, async () => now);
    const { code, token } = await svc.create(
      "Controls",
      "controls-test",
      process.env.TEACHER_ACCESS_KEY ?? "",
      { ...defaults("demand"), rounds: 3, seconds: 15 },
    );
    const join = (name: string) =>
      svc.login(code, { role: "student", nickname: name, pin: "1234" });
    const teacher = (a?: Action) => svc.view(code, token, "teacher", a);
    await teacher({ kind: "timerStart", seconds: 5, revision: 0 });
    now += 5000;
    const a = await join("A");
    const insufficient = await teacher();
    assert.equal(insufficient.phase, "open");
    assert.ok(insufficient.admission.insufficient);
    await join("B");
    await teacher({ kind: "timerStart", seconds: 5, revision: 1 });
    now += 3000;
    await teacher({ kind: "timerPause", revision: 2 });
    now += 10000;
    assert.equal((await teacher()).admission.remaining, 2000);
    await teacher({ kind: "timerResume", revision: 3 });
    now += 2000;
    await assert.rejects(join("late"));
    assert.equal((await teacher()).phase, "ready");
    await teacher({ kind: "reopen", revision: 4 });
    await join("C");
    await join("D");
    await teacher({ kind: "setGroups", groups: 2, revision: 5 });
    await teacher({ kind: "close" });
    await teacher({ kind: "start" });
    const admin = await teacher();
    assert.equal(admin.role, "teacher");
    const revision = admin.revision;
    const pause = {
      kind: "pause",
      round: 1,
      phase: "playing",
      revision,
    } as const;
    await assert.rejects(svc.view(code, a.token, "student", pause));
    await teacher(pause);
    await assert.rejects(teacher(pause));
    now += 60000;
    const chooseFirst = { kind: "choose", round: 1, choice: 0 } as const;
    await assert.rejects(svc.view(code, a.token, "student", chooseFirst));
    assert.equal((await teacher()).round, 1);
    await teacher({ ...pause, kind: "resume", revision: revision + 1 });
    await svc.view(code, a.token, "student", chooseFirst);
    await teacher({ ...pause, kind: "advance", revision: revision + 2 });
    const feedback = await teacher();
    assert.equal(feedback.phase, "feedback");
    await teacher({
      ...pause,
      phase: "feedback",
      kind: "pause",
      revision: revision + 3,
    });
    now += 30000;
    await teacher({
      ...pause,
      phase: "feedback",
      kind: "resume",
      revision: revision + 4,
    });
    assert.equal((await teacher()).deadline, feedback.deadline! + 30000);
    await teacher({
      ...pause,
      phase: "feedback",
      kind: "advance",
      revision: revision + 5,
    });
    assert.equal((await teacher()).round, 2);
    await teacher({ ...pause, kind: "end", round: 2, revision: revision + 6 });
    const data = JSON.parse(await svc.export(code, token, "json"));
    assert.equal(data.phase, "finished");
    assert.equal(data.rows.length, 8);
    assert.equal(data.endedAt, now);
    assert.ok(
      data.rows.every(
        (x: { status: string; pay: string | null }) =>
          x.status === "interrupted" && x.pay === null,
      ),
    );
    assert.equal(
      data.rows.filter((x: { choice: number | null }) => x.choice !== null)
        .length,
      1,
    );
    assert.equal(data.controls.at(-1).kind, "end");
  } finally {
    await pg.close();
  }
});
test("early closure keeps settled and bye payoffs and never credits an unfinished pair", () => {
  const g = newGame(defaults("coordination"));
  g.seats = ["a", "b", "c", "d", "e"].map(newSeat);
  closeAdmission(g, 0);
  start(g, 1);
  const entries = g.round!.entries;
  const [id, e] = Object.entries(entries).find(([, e]) => e.opponent !== null)!;
  choose(g, id, 1, 0, 100);
  choose(g, e.opponent!, 1, 0, 200);
  teacherAction(
    g,
    { kind: "end", phase: "playing", round: 1, revision: 0 },
    300,
  );
  assert.equal(g.phase, "finished");
  assert.equal(phaseDeadline(g), null);
  assert.equal(
    Object.values(entries).filter(
      (e) => e.status === "settled" && e.pay === "4",
    ).length,
    2,
  );
  assert.equal(
    Object.values(entries).filter((e) => e.status === "bye" && e.pay === null)
      .length,
    1,
  );
  assert.equal(
    Object.values(entries).filter(
      (e) => e.status === "interrupted" && e.pay === null,
    ).length,
    2,
  );
});
test("the formal 30-second advance only shortens the current phase and records affected missing responses", () => {
  const game = newGame({ ...defaults("demand"), seconds: 45, rounds: 2 });
  game.seats = ["a", "b"].map(newSeat);
  closeAdmission(game, 0);
  start(game, 1000);
  teacherAction(
    game,
    { kind: "shorten", phase: "playing", round: 1, revision: 0 },
    2000,
  );
  assert.equal(game.round!.deadline, 16000);
  assert.deepEqual(interruptionImpact(game), { pending: 2, pairs: 1 });
  choose(game, "a", 1, 0, 3000);
  assert.deepEqual(interruptionImpact(game), { pending: 1, pairs: 1 });
  tick(game, 16000);
  assert.deepEqual(interruptionImpact(game), { pending: 0, pairs: 0 });
  assert.equal(game.phase, "feedback");
  assert.equal(game.round!.entries.a.choice, 0);
  assert.equal(game.round!.entries.a.status, "interrupted");
  assert.equal(game.round!.entries.b.pay, null);
  teacherAction(
    game,
    { kind: "shorten", phase: "feedback", round: 1, revision: 1 },
    17000,
  );
  assert.equal(game.round!.number, 2);
  assert.equal(game.round!.deadline, 62000);
});
