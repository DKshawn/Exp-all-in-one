import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { localDatabase, migrate } from "../src/lib/server/database";
import {
  pilotConfig,
  seniorConfig,
  surveyChoices,
} from "../src/experiments/pgg/protocol";
import { professorDemoConfig } from "../src/experiments/pgg/demo";
import { quizAnswers, type Row, type Seat } from "../src/experiments/pgg/rules";
import { PggService } from "../src/experiments/pgg/server/service";
import { seniorQuiz } from "../src/experiments/pgg/server/paired-content";
import { testStudent } from "./helpers/student";

type Monitor = {
  groups: { seat: number }[][];
  progress: {
    seat: number;
    studentId?: string | null;
    stage: string;
    round?: number;
    quiz: { correct: number; total: number } | null;
  }[];
};

test("teacher progress follows individual submissions, group changes and surveys", async () => {
  const pg = new PGlite();
  const db = localDatabase(pg);
  let now = 1_000_000;
  try {
    await migrate(db);
    const service = new PggService(db, async () => now);
    const room = await service.create(
      "progress",
      "test-only",
      "practice",
      pilotConfig(4),
    );
    const teacher = (op: string, data = {}) =>
      service.command(room.code, "teacher", room.token, op, data);
    const host = async () =>
      (await teacher("host")) as { rev: number; monitor: Monitor };
    const progress = async () => (await host()).monitor.progress;
    const admissions = [];
    for (let i = 0; i < 4; i++)
      admissions.push(await service.join(room.code, testStudent(i)));
    const tokens = admissions.map((a) => a.token);
    const student = (id: number, op: string, data = {}) =>
      service.command(room.code, "student", tokens[id], op, data);
    const research = async () =>
      (await teacher("export")) as { participants: Seat[]; rounds: Row[] };
    const order = (await research()).participants;
    const answers = (id: number) =>
      seniorQuiz.map(
        ({ correct }, i) =>
          order[id].quizOrder?.[i]?.indexOf(correct) ?? correct,
      );
    await assert.rejects(student(0, "host"), /教員/);
    await assert.rejects(
      service.command(room.code, "teacher", tokens[0], "host", {}),
      /再入室/,
    );
    await student(1, "finishTour");
    await student(2, "finishTour");
    await student(3, "finishTour");
    await student(2, "quiz", {
      quiz: answers(2).map((n) => (n === 0 ? 1 : 0)),
    });
    await student(3, "quiz", { quiz: answers(3) });
    const mixed = await progress();
    assert.deepEqual(
      mixed.map((p) => p.stage),
      ["tour", "quiz", "quiz", "waitingPre"],
    );
    assert.deepEqual(
      mixed.map((p) => p.studentId),
      [0, 1, 2, 3].map((i) => testStudent(i).studentId),
    );
    assert.deepEqual(
      mixed.map((p) => p.quiz),
      [null, null, { correct: 0, total: 5 }, { correct: 5, total: 5 }],
    );
    const wrong = answers(2);
    wrong[2] = 40;
    await student(2, "quiz", { quiz: wrong });
    assert.deepEqual((await progress())[2].quiz, { correct: 4, total: 5 });
    await assert.rejects(
      student(2, "ready", { pre: 1, curve: Array(11).fill(1) }),
    );
    await student(0, "finishTour");
    for (const id of [0, 1, 2])
      await student(id, "quiz", { quiz: answers(id) });
    assert.equal((await progress())[2].quiz?.correct, 5);
    for (const id of [0, 1, 2])
      await student(id, "ready", { pre: 1, curve: Array(11).fill(1) });
    assert.deepEqual(
      (await progress()).map((p) => p.stage),
      ["ready", "ready", "ready", "pre"],
    );
    const start = { rev: (await host()).rev, ready: 3 };
    now += 299_999;
    await assert.rejects(teacher("advance", start), /制限時間/);
    await assert.rejects(
      teacher("advance", { ...start, excludeIncomplete: 1 }),
      /制限時間/,
    );
    now++;
    await assert.rejects(teacher("advance", start), /未完了人数/);
    await assert.rejects(
      teacher("advance", { ...start, excludeIncomplete: 2 }),
      /未完了人数/,
    );
    await teacher("advance", { ...start, excludeIncomplete: 1 });
    now += 10_000;
    await student(0, "vote", { round: 1, value: 0 });
    const first = await progress();
    assert.deepEqual(
      first.slice(0, 4).map((p) => [p.stage, p.round]),
      [
        ["submitted", 1],
        ["decision", 1],
        ["decision", 1],
        ["incomplete", undefined],
      ],
    );
    assert.ok(
      first
        .slice(4)
        .every(
          (p) => p.stage === "robot" && p.studentId === null && p.quiz === null,
        ),
    );
    for (let round = 1; round <= 7; round++) {
      for (const id of [0, 1, 2]) await student(id, "state");
      now += 40_000;
    }
    await student(0, "forecast", { round: 8, value: 0 });
    assert.deepEqual(
      (await progress()).slice(0, 2).map((p) => [p.stage, p.round]),
      [
        ["forecastSubmitted", 8],
        ["forecast", 8],
      ],
    );
    now += 70_000;
    const changed = (await host()).monitor;
    assert.equal(changed.progress[0].stage, "notice");
    const prior = (await teacher("roundResults", { round: 8 })) as Monitor;
    const data = await research();
    for (const [snapshot, source] of [
      [prior, data.rounds.filter((p) => p.round === 8)],
      [changed, data.participants.filter((p) => !p.waiting)],
    ] as const) {
      assert.doesNotMatch(
        JSON.stringify(snapshot),
        /"label"|"aliases"|"letters"/,
      );
      snapshot.groups.forEach((group, i) => {
        assert.deepEqual(
          new Set(group.map((member) => member.seat)),
          new Set(source.filter((p) => p.group === i).map((p) => p.id + 1)),
        );
      });
    }
    assert.doesNotMatch(JSON.stringify(prior), /studentId|7000000/);
    await assert.rejects(student(0, "roundResults", { round: 8 }), /教員/);
    assert.doesNotMatch(
      JSON.stringify(await student(0, "state", { monitor: true })),
      /7000000|studentId|quizAttempts|monitor|aliases/,
    );
    assert.doesNotMatch(
      JSON.stringify(data),
      /studentId|Test Student|student_id|pin_hash/,
    );
    now += 1_000_000;
    assert.equal((await progress())[0].stage, "survey");
    await student(0, "survey", { skip: true });
    await student(1, "survey", {
      selection: surveyChoices[0],
      explanation: "Private survey answer",
      change: "",
    });
    assert.deepEqual(
      (await progress()).slice(0, 3).map((p) => p.stage),
      ["finished", "finished", "survey"],
    );
    assert.doesNotMatch(
      JSON.stringify((await host()).monitor),
      /Private survey answer/,
    );
    await teacher("releaseDebrief", { closeSurvey: true });
    assert.equal((await progress())[2].stage, "finished");
  } finally {
    await pg.close();
  }
});

test("teacher list never substitutes a nickname or participant number, even in a demo", async () => {
  const pg = new PGlite();
  try {
    const db = localDatabase(pg);
    await migrate(db);
    const service = new PggService(db, async () => 1000000);
    const room = await service.create(
      "no IDs",
      "test-only",
      "practice",
      professorDemoConfig,
      { nickname: true, studentId: false, pin: true },
    );
    const student = await service.join(room.code, {
      ...testStudent(0),
      studentId: "#0000001",
    });
    const run = (op: string, data = {}) =>
      service.command(room.code, "student", student.token, op, data);
    const progress = async () =>
      (
        (await service.command(
          room.code,
          "teacher",
          room.token,
          "host",
          {},
        )) as { monitor: Monitor }
      ).monitor.progress[0];
    assert.equal((await progress()).studentId, null);
    await run("finishTour");
    for (const round of [1, 2]) {
      assert.equal((await progress()).stage, "practice");
      await run("practiceRound", { round, value: 1 });
      assert.equal((await progress()).stage, "practiceFeedback");
      await run("practiceNext", { round });
    }
    await assert.rejects(
      run("quiz", { quiz: quizAnswers().map((n) => n + 1) }),
      /もう一度回答/,
    );
    assert.equal((await progress()).quiz, null);
    await run("quiz", { quiz: quizAnswers() });
    assert.deepEqual((await progress()).quiz, {
      correct: quizAnswers().length,
      total: quizAnswers().length,
    });
    await run("leave");
    assert.equal((await progress()).stage, "withdrawn");
    const demo = await service.create("demo", "", "demo", seniorConfig);
    const preview = (await service.command(
      demo.code,
      "student",
      demo.token,
      "state",
      { monitor: true },
    )) as { monitor: Monitor };
    assert.equal(preview.monitor.progress.length, 100);
    assert.ok(preview.monitor.progress.every((p) => !("studentId" in p)));
    assert.doesNotMatch(
      JSON.stringify(preview.monitor),
      /nickname|quizAttempts|student_id|pin_hash/,
    );
  } finally {
    await pg.close();
  }
});
