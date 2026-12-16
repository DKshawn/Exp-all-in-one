import { testStudent } from "./helpers/student";
import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { localDatabase, migrate } from "../src/lib/server/database";
import { PggService } from "../src/experiments/pgg/server/service";
import {
  forecastRounds,
  integratedConfig,
  integratedProtocol,
  pilotProtocol,
  professorProtocol,
  seniorConfig,
  seniorProtocol,
} from "../src/experiments/pgg/protocol";
import {
  demoHref,
  demoSelection,
  demoSessionKey,
  professorDemoConfig,
} from "../src/experiments/pgg/demo";
import {
  scheduledSeconds,
  timingFor,
  type Timing,
  validTiming,
} from "../src/experiments/pgg/timing";
import { teacherReturnPath } from "../src/lib/server/teacher-session";

const timing = {
  countdownSeconds: 2,
  answerSeconds: 4,
  feedbackSeconds: 3,
  forecastSeconds: 6,
  noticeSeconds: 7,
  quizSeconds: 9,
  preSeconds: 12,
  overrides: {
    1: { answerSeconds: 8 },
    9: {
      answerSeconds: 11,
      feedbackSeconds: 5,
      forecastSeconds: 10,
      noticeSeconds: 4,
    },
  },
};

test("PGG timings are validated against the actual preset and active rounds", () => {
  const presets = [seniorProtocol, integratedProtocol, pilotProtocol] as const;
  for (const protocol of presets) {
    assert.equal(scheduledSeconds(protocol, 24, {}), 1160);
    for (const round of forecastRounds)
      assert.equal(timingFor(protocol, {}, round).forecastSeconds, 30);
  }
  assert.equal(scheduledSeconds(professorProtocol, 24, {}), 490);
  assert.equal(
    scheduledSeconds(integratedProtocol, 24, timing),
    2 + 24 * 7 + 6 * 6 + 7 * 2 + 4 + 7 + 2 + 4 - 3,
  );
  assert.ok(validTiming(timing, integratedProtocol));
  assert.ok(!validTiming(timing, professorProtocol));
  for (const invalid of [
    null,
    [],
    { extra: 5 },
    { answerSeconds: 0 },
    { feedbackSeconds: 3601 },
    { answerSeconds: 2.5 },
    { quizSeconds: "30" },
    { overrides: { 25: { answerSeconds: 3 } } },
    { overrides: { 9: { quizSeconds: 2 } } },
    { overrides: { 10: { forecastSeconds: 2 } } },
    { overrides: { 8: { noticeSeconds: 2 } } },
    { overrides: { 1: {} } },
  ])
    assert.ok(!validTiming(invalid, integratedProtocol));
  assert.ok(
    !validTiming(
      { overrides: { 4: { answerSeconds: 9 } } },
      professorProtocol,
      3,
    ),
  );
});

test("PGG settings links preserve custom times and keep old and new demo progress separate", () => {
  const base = demoSelection(
    new URLSearchParams({ preset: integratedProtocol }),
  );
  const changed = { ...base, timing };
  const old = { ...base, timing: { forecastSeconds: 15 } };
  assert.equal(demoSessionKey(old), "pgg:demo:v2:integrated:100");
  assert.notEqual(demoSessionKey(base), demoSessionKey(old));
  assert.equal(
    demoSessionKey({ ...base, timing: { forecastSeconds: 30 } }),
    demoSessionKey(base),
  );
  assert.match(demoHref(old), /forecastSeconds=15/);
  assert.equal(
    demoSessionKey({ ...base, timing: { answerSeconds: 30 } }),
    demoSessionKey(base),
  );
  assert.notEqual(demoSessionKey(changed), demoSessionKey(base));
  const href = demoHref(changed, true);
  assert.deepEqual(
    demoSelection(new URL(href, "http://localhost").searchParams),
    changed,
  );
  const longest = demoHref(
    {
      ...base,
      timing: {
        ...timing,
        overrides: Object.fromEntries(
          Array.from({ length: 24 }, (_, i) => [
            i + 1,
            { answerSeconds: 3600, feedbackSeconds: 3600 },
          ]),
        ),
      },
    },
    true,
  );
  assert.equal(teacherReturnPath(longest), longest);
  assert.equal(timingFor(professorProtocol).answerSeconds, 10);
});

test("PGG exports preserve the original forecast time in rooms created before the new default", async () => {
  const pg = new PGlite();
  try {
    const db = localDatabase(pg);
    await migrate(db);
    const service = new PggService(db, async () => 1000000);
    const room = await service.create("timing", "local-test", "practice", {
      ...seniorConfig,
      timing: { overrides: { 9: { forecastSeconds: 25 } } },
    });
    const exported = async () =>
      (await service.command(
        room.code,
        "teacher",
        room.token,
        "export",
        {},
      )) as {
        config: { forecastSeconds: number; timing: Timing };
      };
    const current = (await exported()).config;
    assert.equal(current.forecastSeconds, 30);
    assert.equal(
      timingFor(seniorProtocol, current.timing, 9).forecastSeconds,
      25,
    );
    // Reproduce a stored room that only recorded the per-round override.
    await db.query(
      "UPDATE pgg_rooms SET config = config #- '{timing,forecastSeconds}' WHERE code=$1",
      [room.code],
    );
    const original = (await exported()).config;
    assert.equal(original.forecastSeconds, 15);
    assert.equal(
      timingFor(seniorProtocol, original.timing, 8).forecastSeconds,
      15,
    );
    assert.equal(
      timingFor(seniorProtocol, original.timing, 9).forecastSeconds,
      25,
    );
  } finally {
    await pg.close();
  }
});

test("PGG integrated demo uses the configured clock through pauses, catch-up, notices and forecasts", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg);
  let now = 1000000;
  try {
    await migrate(db);
    const service = new PggService(db, async () => now);
    await assert.rejects(
      service.create("bad", "", "demo", {
        ...integratedConfig(95),
        timing: { answerSeconds: 0 },
      }),
      /時間設定/,
    );
    const room = await service.create("timed", "", "demo", {
      ...integratedConfig(95),
      timing,
    });
    const cmd = (op: string, d = {}) =>
      service.command(room.code, "student", room.token, op, d);
    type State = {
      rev: number;
      phase: string;
      stage?: string;
      round: number;
      phaseSeconds: number;
      remaining: number;
      prepDeadline: number;
      quizSeconds?: number;
      preSeconds?: number;
      deadline: number;
      opened: number;
    };
    const state = async () => (await cmd("state")) as State;
    const action = async (op: string) => cmd(op, { rev: (await state()).rev });
    assert.equal((await state()).stage, "tour");
    await cmd("finishTour");
    assert.equal((await state()).stage, "quiz");
    assert.equal((await state()).prepDeadline, now / 1000 + 9);
    assert.equal((await state()).quizSeconds, 9);
    assert.equal((await state()).preSeconds, undefined);
    now += 2000;
    await action("demoPause");
    now += 43000;
    assert.equal((await state()).remaining, 7);
    assert.equal((await state()).quizSeconds, 9);
    assert.equal((await state()).stage, "quiz");
    await action("demoResume");
    now += 6999;
    await assert.rejects(cmd("collectiveReview"));
    now += 1;
    assert.equal((await state()).stage, "waitingReview");
    await cmd("collectiveReview");
    assert.equal((await state()).prepDeadline, now / 1000 + 12);
    assert.equal((await state()).quizSeconds, undefined);
    assert.equal((await state()).preSeconds, 12);
    now += 3000;
    await action("demoPause");
    now += 15000;
    assert.equal((await state()).remaining, 9);
    assert.equal((await state()).preSeconds, 12);
    await action("demoResume");
    assert.equal((await state()).prepDeadline, now / 1000 + 9);
    now += 9001;
    await cmd("ready", { pre: 10, curve: Array(11).fill(10) });
    await action("demoNext");
    const check = async (phase: string, round: number, seconds: number) => {
      const current = await state();
      assert.deepEqual(
        [current.phase, current.round, current.phaseSeconds, current.deadline],
        [phase, round, seconds, now / 1000 + seconds],
      );
    };
    await check("countdown", 0, 2);
    now += 2000;
    await check("open", 1, 8);
    now += 3000;
    await action("demoPause");
    now += 30000;
    await action("demoResume");
    assert.equal((await state()).opened, now - 3000);
    await cmd("vote", { round: 1, value: 5 });
    now += 5000;
    await check("feedback", 1, 3);
    now += 3000;
    await check("open", 2, 4);
    now += 6 * 7000;
    await check("forecast", 8, 6);
    now += 13000;
    await check("notice", 9, 4);
    now += 4000;
    await check("forecast", 9, 10);
    now += 1000;
    await action("demoPause");
    now += 3000;
    await action("demoResume");
    assert.equal((await state()).opened, now - 1000);
    now += 9000;
    await check("open", 9, 11);
    now += 11000;
    await check("feedback", 9, 5);
    now += 5000;
    await check("open", 10, 4);
  } finally {
    await pg.close();
  }
});

test("PGG teacher, participant consent and export retain the same custom schedule", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg);
  let now = 1000000;
  try {
    await migrate(db);
    const service = new PggService(db, async () => now);
    const room = await service.create(
      "test",
      "synthetic-password",
      "practice",
      { ...seniorConfig, timing },
    );
    const tc = (op: string) =>
      service.command(room.code, "teacher", room.token, op, {});
    const user = await service.join(room.code, testStudent(0), null);
    const other = await service.join(room.code, testStudent(1), null);
    const state = async (token: string | undefined) =>
      (await service.command(room.code, "student", token, "state", {})) as {
        stage: string;
        prepDeadline?: number;
        quizSeconds?: number;
      };
    assert.equal((await state(user.token)).stage, "tour");
    assert.equal((await state(other.token)).prepDeadline, undefined);
    assert.equal("quizStarted" in (await tc("host")), false);
    await assert.rejects(tc("collectiveReview"));
    await service.command(room.code, "student", user.token, "finishTour", {});
    const host = (await tc("host")) as {
      prepDeadline: number;
      quizSeconds: number;
    };
    const student = await state(user.token);
    assert.equal(student.stage, "quiz");
    assert.equal(host.quizSeconds, 9);
    assert.equal(student.quizSeconds, host.quizSeconds);
    assert.equal(host.prepDeadline, student.prepDeadline);
    assert.equal(host.prepDeadline, 1009);
    now += 4000;
    const tour = await state(other.token);
    assert.equal(tour.stage, "tour");
    assert.equal(tour.prepDeadline, host.prepDeadline);
    await service.command(room.code, "student", other.token, "finishTour", {});
    assert.equal((await state(other.token)).stage, "quiz");
    assert.equal((await state(other.token)).prepDeadline, host.prepDeadline);
    await service.command(room.code, "student", user.token, "finishTour", {});
    assert.equal((await state(user.token)).prepDeadline, host.prepDeadline);
    await assert.rejects(tc("beginQuiz"));
    const { config } = (await tc("export")) as {
      config: Record<string, unknown>;
    };
    assert.deepEqual(config.timing, timing);
    assert.equal(config.answerSeconds, 4);
    assert.equal(config.forecastSeconds, 6);
    const pairedDemo = await service.create("guide", "", "demo", {
      ...seniorConfig,
      timing,
    });
    const guide = (op: string) =>
      service.command(pairedDemo.code, "student", pairedDemo.token, op, {});
    now += 30000;
    const intro = (await guide("state")) as {
      stage: string;
      timing: unknown;
      prepDeadline?: number;
    };
    assert.equal(intro.stage, "tour");
    assert.deepEqual(intro.timing, timing);
    assert.equal(intro.prepDeadline, undefined);
    await guide("finishTour");
    const started = now;
    now += 500;
    await guide("finishTour");
    const quiz = (await guide("state")) as {
      stage: string;
      prepDeadline: number;
    };
    assert.equal(quiz.stage, "quiz");
    assert.equal(quiz.prepDeadline, started / 1000 + 9);
    const demo = await service.create("demo", "", "demo", {
      ...professorDemoConfig,
      size: 60,
      rounds: 2,
      timing: { answerSeconds: 5, countdownSeconds: 1, feedbackSeconds: 2 },
    });
    const cmd = (op: string, d = {}) =>
      service.command(demo.code, "student", demo.token, op, d);
    await cmd("demoSkip", { rev: 0 });
    now += 14999;
    assert.equal(((await cmd("state")) as { phase: string }).phase, "feedback");
    now++;
    assert.equal(((await cmd("state")) as { phase: string }).phase, "done");
  } finally {
    await pg.close();
  }
});
