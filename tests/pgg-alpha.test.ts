import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { localDatabase, migrate } from "../src/lib/server/database";
import { payoff, validAlpha } from "../src/experiments/pgg/allocation";
import {
  demoHref,
  demoSelection,
  demoSessionKey,
  professorDemoConfig,
} from "../src/experiments/pgg/demo";
import { newSeat, prepare, type Row } from "../src/experiments/pgg/rules";
import { reward, startPaired } from "../src/experiments/pgg/paired";
import {
  integratedConfig,
  seniorConfig,
} from "../src/experiments/pgg/protocol";
import {
  create,
  roomConfig,
} from "../src/experiments/pgg/server/room-settings";
import { PggService } from "../src/experiments/pgg/server/service";
import { seniorQuizFor } from "../src/experiments/pgg/server/paired-content";
import { testStudent } from "./helpers/student";

test("PGG accepts hundredths including rates above one and isolates demo sessions", () => {
  const base = demoSelection(new URLSearchParams());
  assert.equal(base.alpha, 0.4);
  assert.equal(demoSessionKey(base), "pgg:demo");
  for (const alpha of [0.21, 0.29, 0.37, 0.4, 0.99, 1, 1.01, 1.2, 12.34, 100]) {
    assert.ok(validAlpha(alpha));
    const selection = { ...base, alpha };
    const url = new URL(demoHref(selection, true), "http://localhost");
    assert.deepEqual(demoSelection(url.searchParams), selection);
    assert.equal(
      demoSessionKey(selection) === demoSessionKey(base),
      alpha === 0.4,
    );
    assert.ok(create.safeParse({ mode: "demo", alpha }).success);
  }
  for (const alpha of [0.2, 0.399, 1.001, NaN, Infinity, "0.4", null]) {
    assert.ok(!validAlpha(alpha));
    assert.ok(!create.safeParse({ mode: "demo", alpha }).success);
  }
  for (const { protocol } of [seniorConfig, integratedConfig()]) {
    const parsed = create.parse({
      title: "PGG",
      password: "test-password",
      mode: "formal",
      config: { protocol, alpha: 1.2 },
    });
    assert.ok(parsed.mode === "formal");
    assert.equal(roomConfig(parsed.config).alpha, 1.2);
  }
});

test("PGG quiz has one correct score per question even at unit return", () => {
  for (const [alpha, first, second] of [
    [1, 30, 100],
    [1.2, 34, 120],
    [1.27, 35.4, 127],
  ]) {
    const questions = seniorQuizFor(alpha);
    for (const [i, expected] of [first, second].entries()) {
      const { options, correct, explanation } = questions[i];
      assert.deepEqual(
        options!.filter((text) => text.endsWith(`= ${expected}点`)),
        [options![correct]],
      );
      assert.ok(explanation.includes(`${expected}点です`));
    }
    assert.equal(questions[2].correct, 20);
  }
});

test("professor practice and numeric quiz accept fractional scores using the room rate", () => {
  const seat = newSeat(1, 0);
  const config = { ...professorDemoConfig, alpha: 0.37 };
  for (const round of [1, 2]) {
    prepare(seat, "practiceRound", { round, value: 10 }, config, "practice");
    prepare(seat, "practiceNext", { round }, config, "practice");
  }
  assert.equal(seat.practiceRounds[0].score, 19.62);
  assert.throws(
    () => prepare(seat, "quiz", { quiz: [20, 28] }, config, "practice"),
    /0\.37倍/,
  );
  prepare(seat, "quiz", { quiz: [19.25, 27.4] }, config, "practice");
  assert.deepEqual(seat.quiz, [19.25, 27.4]);
});

test("PGG preserves interpolated eighths and hundredths until the final yen payment", () => {
  const people = Array.from({ length: 70 }, (_, id) => ({
    ...newSeat(id, 0),
    ready: true,
    pre: 1,
    curve: [0, 1, ...Array(9).fill(0)],
  }));
  startPaired(people, 123, "visible", 0.37);
  const chosen = people.find((p) => p.pregame!.conditional)!;
  assert.equal(chosen.pregame!.amount, 0.5);
  assert.equal(chosen.pregame!.payoff, 21.165);
  const round = {
    id: chosen.id,
    round: 1,
    feedback: { score: payoff(10, 26, 0.37) },
  } as Row;
  // Rounding the three 19.62-point scores to tenths would pay 223 instead.
  const history = [1, 2, 3].map((n) => ({ ...round, round: n }));
  assert.deepEqual(reward(chosen, history), {
    roundYen: 117.72,
    preYen: 105.825,
    forecastYen: 0,
    yen: 224,
  });
  // 0.37 × 0.125 includes a fraction of a cent, even before payment conversion.
  assert.equal(payoff(0.125, 1.125, 0.37), 20.29125);
});

test("PGG custom rate reaches all three demos, student and teacher quiz text, and export", async () => {
  const pg = new PGlite();
  const db = localDatabase(pg);
  let now = 1000000;
  try {
    await migrate(db);
    const service = new PggService(db, async () => now);
    await assert.rejects(
      service.create("bad", "", "demo", { ...seniorConfig, alpha: 1.001 }),
      /α/,
    );
    for (const preset of [
      professorDemoConfig,
      seniorConfig,
      integratedConfig(),
    ]) {
      const room = await service.create("demo", "", "demo", {
        ...preset,
        alpha: 1.27,
        timing: { countdownSeconds: 1, answerSeconds: 1 },
      });
      const command = (op: string, d = {}) =>
        service.command(room.code, "student", room.token, op, d);
      await command("demoSkip", { rev: 0 });
      now += 1000;
      await command("vote", { round: 1, value: 10, alpha: 0.9 });
      now += 1000;
      const state = (await command("state")) as {
        alpha: number;
        feedback: Row["feedback"];
      };
      assert.equal(state.alpha, 1.27);
      assert.equal(
        state.feedback.score,
        (1000 + 127 * state.feedback.total!) / 100,
      );
    }
    const room = await service.create("test", "test-password", "practice", {
      ...seniorConfig,
      alpha: 0.37,
    });
    const student = await service.join(room.code, testStudent(1), null);
    const sc = (op: string, d = {}) =>
      service.command(room.code, "student", student.token, op, d);
    const tc = (op: string) =>
      service.command(room.code, "teacher", room.token, op, {});
    await sc("finishTour");
    await tc("beginQuiz");
    const { questions } = (await sc("state")) as {
      questions: { options: string[] }[];
    };
    const { solutions } = (await tc("host")) as { solutions: string[] };
    assert.match(questions[0].options.join(" "), /0\.37 × .*17\.4点/);
    assert.match(questions[1].options.join(" "), /0\.37 × .*37点/);
    assert.match(solutions[0], /7\.4点.*17\.4点/);
    const wrong = (await sc("quiz", {
      quiz: [
        questions[0].options.findIndex((s) => s.endsWith("30点")),
        0,
        20,
        0,
        0,
      ],
    })) as { wrong: { explanation: string }[] };
    assert.equal(wrong.wrong[0].explanation, solutions[0]);
    const exported = (await tc("export")) as { config: { alpha: number } };
    assert.equal(exported.config.alpha, 0.37);
    await db.query("UPDATE pgg_rooms SET config=config-'alpha' WHERE code=$1", [
      room.code,
    ]);
    assert.equal(((await sc("state")) as { alpha: number }).alpha, 0.4);
  } finally {
    await pg.close();
  }
});
