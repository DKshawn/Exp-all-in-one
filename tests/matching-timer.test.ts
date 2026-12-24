import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { localDatabase, migrate } from "../src/lib/server/database";
import { MatchingService } from "../src/experiments/matching/server/service";
import { designFor } from "../src/experiments/matching/design";
import {
  gradeStudyRound,
  MECHANISMS,
} from "../src/experiments/matching/engine";
import {
  changeClock,
  openRound,
} from "../src/experiments/matching/round-clock";
import { defaultStudy, studySummary } from "../src/experiments/matching/study";

test("substitutes occupy the same seats in Boston, DA and TTC but receive no student credit", () => {
  const design = designFor("formal", 3, 3);
  for (const method of MECHANISMS) {
    const lottery = [2, 1, 3];
    const all = gradeStudyRound(method, design.truth, design, lottery);
    const missing = [null, design.truth[1], null];
    assert.throws(() => gradeStudyRound(method, missing, design, lottery));
    const filled = gradeStudyRound(method, missing, design, lottery, "timeout");
    assert.equal(filled.total, all.total);
    assert.equal(filled.blockingCount, all.blockingCount);
    assert.equal(filled.efficient, all.efficient);
    for (const [i, row] of filled.rows.entries()) {
      assert.deepEqual(row.report, design.truth[i]);
      assert.equal(row.company, all.rows[i].company);
      if (i === 1) assert.deepEqual(row, all.rows[i]);
      else {
        assert.equal(row.points, 0);
        assert.ok(row.matchingPoints && row.matchingPoints > 0);
        assert.equal(row.matchingPoints, all.rows[i].points);
        assert.equal(row.autoFill, "timeout");
      }
    }
  }
});

test("a stale or repeated command never extends the grace period or a short countdown", () => {
  const clock = openRound(defaultStudy(), 1000);
  assert.equal(clock.deadlineAt, 121000);
  const advance = { action: "advance", round: 1, deadlineAt: 121000 } as const;
  assert.equal(changeClock(clock, advance, 111000), clock);
  assert.equal(changeClock(clock, { ...advance, round: 2 }, 5000), clock);
  const forced = changeClock(clock, advance, 5000);
  assert.equal(forced.deadlineAt, 15000);
  assert.equal(
    changeClock(
      forced,
      { ...advance, deadlineAt: 15000, action: "extend" },
      6000,
    ),
    forced,
  );
});

async function classroom(
  t: test.TestContext,
  students: number,
  seconds?: number,
) {
  const pg = new PGlite();
  t.after(() => pg.close());
  const db = localDatabase(pg);
  await migrate(db);
  const clock = { now: 1_800_000_000_000 };
  const service = new MatchingService(db, () => clock.now);
  const teacher = await service.create(
    {
      title: "Chen timer",
      password: "teacher-pass",
      protocol: "three-round",
      grouping: "attendance",
      companyCount: 3,
      groupSize: 3,
    },
    process.env.TEACHER_ACCESS_KEY ?? "",
  );
  const { code, token } = teacher;
  const logins = await Promise.all(
    Array.from({ length: students }, (_, i) =>
      service.join(code, "S" + i, "1234"),
    ),
  );
  const start = (roundSeconds?: number) =>
    service.command(code, token, "start", {
      by: "size",
      value: 3,
      roundSeconds,
    });
  await assert.rejects(start(-1));
  await assert.rejects(start(1.5));
  await start(seconds);
  async function dashboard() {
    const v = await service.view(code, token, "teacher");
    assert.ok(v.variant !== "robot" && v.role === "teacher" && v.study);
    return { ...v, study: v.study };
  }
  async function student(i: number) {
    const v = await service.view(code, logins[i].token, "student");
    assert.ok("applicant" in v && v.study);
    return { ...v, study: v.study };
  }
  return { clock, service, code, token, logins, dashboard, student };
}

test("only missing students are filled, once, and can participate in the next round", async (t) => {
  const { clock, service, code, token, logins, dashboard, student } =
    await classroom(t, 4);
  const start = clock.now;
  const initial = await Promise.all(logins.map((_, i) => student(i)));
  const absent = initial.findIndex((s) => s.market === 1);
  const seat = initial[absent];
  const submit = (i: number, round: number) =>
    service.submit(code, logins[i].token, initial[i].truth, round);
  assert.equal(seat.study.deadlineAt, start + 120000);
  const extend = {
    action: "extend",
    round: 1,
    deadlineAt: start + 120000,
  } as const;
  await assert.rejects(service.clock(code, logins[0].token, extend));
  await Promise.all([
    service.clock(code, token, extend),
    service.clock(code, token, extend),
  ]);
  assert.equal((await dashboard()).study.deadlineAt, start + 150000);
  clock.now += 123456;
  await Promise.all(
    logins.map((_, i) => (i === absent ? undefined : submit(i, 1))),
  );
  const first = await dashboard();
  assert.ok(first.markets[1].grades?.boston);
  assert.ok(!first.markets[0].grades?.boston);
  clock.now = start + 150000;
  await assert.rejects(submit(absent, 1));
  const [second, resumed] = await Promise.all([dashboard(), student(absent)]);
  assert.equal(second.study.round, 2);
  assert.equal(second.study.deadlineAt, clock.now + 120000);
  assert.deepEqual(
    second.markets[1].grades?.boston,
    first.markets[1].grades?.boston,
  );
  // Concurrent requests can acquire the room lock in a different order.
  const lateSeat = second.attendance?.find((r) => r.nickname === "S" + absent);
  assert.equal(lateSeat?.autoFilled?.boston, "timeout");
  assert.deepEqual(lateSeat?.submitted, []);
  assert.equal(resumed.applicant, seat.applicant);
  assert.deepEqual(resumed.truth, seat.truth);
  assert.equal(resumed.report, null);
  assert.equal(resumed.roundOutcomes, undefined);
  const grade = second.markets[0].grades!.boston!;
  const row = grade.rows[seat.applicant - 1];
  assert.equal(row.autoFill, "timeout");
  assert.equal(row.points, 0);
  assert.ok(row.matchingPoints! > 0);
  const summary = studySummary(
    second.markets,
    designFor("formal", 3, 3),
    second.study,
    "boston",
  );
  assert.equal(summary.groups, 2);
  assert.equal(summary.students, 4);
  assert.equal(summary.responses, 3);
  assert.equal(summary.length, 9);
  assert.equal(summary.truthful, 3);
  assert.equal(summary.first, 3);
  assert.equal(
    summary.points,
    second.markets.reduce(
      (sum, g) =>
        sum +
        g.grades!.boston!.rows.reduce(
          (p, r, i) => p + (g.bots?.includes(i + 1) ? 0 : r.points),
          0,
        ),
      0,
    ),
  );
  const advance = {
    action: "advance",
    round: 2,
    deadlineAt: second.study.deadlineAt!,
  } as const;
  await service.clock(code, token, advance);
  clock.now += 9999;
  await submit(absent, 2);
  await service.clock(code, token, advance);
  assert.equal((await student(absent)).study.deadlineAt, clock.now + 1);
  clock.now++;
  const [third, concurrent] = await Promise.all([dashboard(), student(absent)]);
  assert.equal(third.study.round, 3);
  assert.equal(concurrent.study.round, 3);
  assert.equal(third.study.deadlineAt, clock.now + 120000);
  assert.equal(third.study.forced, false);
  assert.equal(
    third.attendance?.find((r) => r.nickname === "S" + absent)?.submitted[0],
    "da",
  );
  assert.equal(
    third.attendance?.filter((r) => r.autoFilled?.da === "teacher_forced")
      .length,
    3,
  );
  await Promise.all(logins.map((_, i) => submit(i, 3)));
  const final = await student(absent);
  assert.equal(final.phase, "finished");
  assert.deepEqual(final.roundOutcomes?.boston, row);
  assert.ok(final.roundOutcomes!.da!.points > 0);
  const [headers, ...lines] = (await service.export(code, token))
    .trim()
    .split("\r\n")
    .map((line) => line.slice(1, -1).split('","'));
  const data = lines.map((line) =>
    Object.fromEntries(headers.map((key, i) => [key, line[i]])),
  );
  const [late, own, normal] = data.filter((r) => r.student_id === "S" + absent);
  assert.equal(late.submission_status, "timeout");
  assert.equal(late.auto_filled, "true");
  assert.equal(late.reported_ranking, late.true_ranking);
  assert.equal(late.full_truthful, "");
  assert.equal(late.first_choice_truthful, "");
  assert.equal(late.response_time, "");
  assert.equal(late.submitted_at, "");
  assert.equal(late.actual_points, "0");
  assert.equal(late.matching_points, String(row.matchingPoints));
  assert.equal(late.group_timeout_count, "1");
  assert.equal(own.response_time, "9.999");
  assert.equal(own.group_timeout_count, "2");
  assert.equal(normal.submission_status, "submitted");
  assert.equal(normal.actual_points, normal.matching_points);
  assert.equal(
    data.filter((r) => r.submission_status === "teacher_forced").length,
    3,
  );
  assert.equal(data.filter((r) => r.response_time === "123.456").length, 3);
  assert.ok(
    data
      .filter((r) => r.seat_type === "robot")
      .every(
        (r) =>
          r.submission_status === "robot" &&
          r.auto_filled === "false" &&
          !r.actual_points,
      ),
  );
});

test("unlimited rounds only close on submission or teacher cutoff, including the last round", async (t) => {
  const { clock, service, code, token, logins, student, dashboard } =
    await classroom(t, 1, 0);
  clock.now += 1000000;
  assert.equal((await student(0)).study.deadlineAt, undefined);
  await service.clock(code, token, {
    action: "advance",
    round: 1,
    deadlineAt: null,
  });
  await service.submit(code, logins[0].token, ["A"], 1);
  clock.now += 1000000;
  assert.equal((await dashboard()).study.round, 2);
  await service.submit(code, logins[0].token, ["B"], 2);
  await service.clock(code, token, {
    action: "advance",
    round: 3,
    deadlineAt: null,
  });
  clock.now += 10000;
  const final = await student(0);
  assert.equal(final.phase, "finished");
  assert.equal(final.roundOutcomes?.ttc?.autoFill, "teacher_forced");
  assert.equal(final.roundOutcomes?.ttc?.points, 0);
  await assert.rejects(service.submit(code, logins[0].token, final.truth, 3));
});

test("a disconnected room catches up on export without inventing a human decision", async (t) => {
  const { clock, service, code, token, dashboard } = await classroom(t, 1, 15);
  const list = async () =>
    (await service.list(process.env.TEACHER_ACCESS_KEY ?? ""))[0];
  clock.now += 15000;
  assert.equal((await list()).round, 2);
  clock.now += 30000;
  assert.equal((await list()).phase, "finished");
  const csv = await service.export(code, token);
  assert.equal(csv.match(/"timeout"/g)?.length, 3);
  assert.equal((await dashboard()).phase, "finished");
  assert.equal(await service.export(code, token), csv);
});

test("guarded Chen launch, undo, reconnect, pause across expiration and retract force without losing a report", async (t) => {
  const pg = new PGlite();
  t.after(() => pg.close());
  const db = localDatabase(pg);
  await migrate(db);
  let now = 1800000000000;
  const service = new MatchingService(db, () => now);
  const { code, token } = await service.create(
    {
      title: "simulation",
      password: "teacher-pass",
      protocol: "three-round",
      grouping: "attendance",
      companyCount: 3,
      groupSize: 3,
    },
    process.env.TEACHER_ACCESS_KEY ?? "",
  );
  const a = await service.join(code, "a", "1234");
  const b = await service.join(code, "b", "1234");
  const change = (
    action: "start" | "cancelStart" | "pause" | "resume",
    expectedControl: number,
    joined = 2,
  ) =>
    service.command(code, token, action, undefined, undefined, {
      expectedControl,
      joined,
    });
  await assert.rejects(change("start", 0, 1));
  await change("start", 0);
  await assert.rejects(service.join(code, "c", "1234"));
  await change("cancelStart", 1);
  now += 5100;
  const get = () =>
    new MatchingService(db, () => now).view(code, a.token, "student");
  assert.equal((await get()).phase, "waiting");
  await assert.rejects(change("start", 0));
  await change("start", 2);
  now += 5100;
  const live = await get();
  assert.ok("applicant" in live && live.study?.deadlineAt);
  const deadline = live.study.deadlineAt;
  await service.submit(code, a.token, ["A"], 1);
  await service.clock(code, token, {
    action: "advance",
    round: 1,
    deadlineAt: deadline,
  });
  await change("pause", 4);
  now += 300000;
  await assert.rejects(change("pause", 4));
  await assert.rejects(service.submit(code, b.token, ["A"], 1));
  const frozen = await get();
  assert.ok("applicant" in frozen && frozen.study?.round === 1);
  await change("resume", 5);
  await service.clock(code, token, {
    action: "cancelClose",
    round: 1,
    deadlineAt: now + 10000,
  });
  const restored = await get();
  assert.ok(
    "applicant" in restored && restored.study?.deadlineAt === deadline + 300000,
  );
  assert.deepEqual(restored.report, ["A"]);
  await service.submit(code, b.token, ["B"], 1);
  const next = await get();
  assert.ok("applicant" in next && next.study?.round === 2);
});
