import { testStudent } from "./helpers/student";
import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { localDatabase, migrate } from "../src/lib/server/database";
import { PggService } from "../src/experiments/pgg/server/service";
import {
  consentFor,
  seniorConfig,
  seniorProtocol,
  surveyChoices,
  forecastRounds,
} from "../src/experiments/pgg/protocol";
import type { Row, Seat } from "../src/experiments/pgg/rules";
import { seniorQuiz } from "../src/experiments/pgg/server/paired-content";
import { summarizeSchedule, type Swap } from "../src/experiments/pgg/paired";

test("paired pre-task classifications preserve flat, monotone, correlated and hump-shaped schedules", () => {
  assert.deepEqual(summarizeSchedule(Array(11).fill(0)), {
    category: "zero",
    slope: 0,
  });
  assert.deepEqual(
    summarizeSchedule(Array.from({ length: 11 }, (_, i) => i * 2)),
    { category: "conditional", slope: 1 },
  );
  assert.equal(
    summarizeSchedule([0, 2, 4, 8, 6, 10, 12, 14, 16, 20, 18]).category,
    "conditional",
  );
  assert.equal(
    summarizeSchedule([0, 2, 4, 6, 8, 10, 8, 6, 4, 2, 0]).category,
    "hump",
  );
  assert.equal(summarizeSchedule(Array(11).fill(10)).category, "other");
});

test("paired formal room: 100 student logins, 24 timed rounds, two swaps, six forecasts and deferred payment", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg);
  let now = 1000000;
  const s = new PggService(db, async () => now);
  const config = seniorConfig;
  const old = process.env.PGG_PAIRED_APPROVAL_JSON;
  try {
    await migrate(db);
    delete process.env.PGG_PAIRED_APPROVAL_JSON;
    await assert.rejects(
      s.create("test", "paired-local", "formal", config),
      /承認/,
    );
    process.env.PGG_PAIRED_APPROVAL_JSON = JSON.stringify({
      approved: true,
      ...Object.fromEntries(
        [
          "responsible",
          "ethics",
          "payment",
          "contact",
          "retention",
          "withdrawal",
        ].map((k) => [k, "synthetic"]),
      ),
    });
    const room = await s.create("test", "paired-local", "formal", config);
    const tc = (op: string, d = {}) =>
      s.command(room.code, "teacher", room.token, op, d);
    const tokens: string[] = [];
    const sc = (id: number, op: string, d = {}) =>
      s.command(room.code, "student", tokens[id], op, d);
    const clock = async () =>
      (await tc("host")) as {
        phase: string;
        round: number;
        rev: number;
        deadline: number;
      };
    const version = consentFor(seniorProtocol);
    await assert.rejects(s.join(room.code, testStudent(0), consentFor()));
    await assert.rejects(tc("beginQuiz"));
    const correct = seniorQuiz.map((q) => q.correct);
    assert.deepEqual(correct, [1, 1, 20, 0, 1]);
    assert.deepEqual(
      seniorQuiz.map((q) => q.options?.length),
      [2, 2, undefined, 3, 2],
    );
    for (let i = 0; i < 100; i++) {
      const joined = await s.join(room.code, testStudent(i), version);
      tokens.push(joined.token!);
    }
    for (let i = 0; i < 100; i++) {
      await sc(i, "finishTour");
      if (i === 99) continue;
      const { questions } = (await sc(i, "state")) as {
        questions: { options: string[] | null }[];
      };
      const shown = (answers: number[]) =>
        answers.map(
          (v, j) =>
            questions[j].options?.indexOf(seniorQuiz[j].options![v]) ?? v,
        );
      if (i === 0) {
        for (const quiz of [
          [1, 1, null, 0, 1],
          [1, 1, "20", 0, 1],
          [1, 1, 20, 0, 2],
          [0, 1, 2, 1, 0, 2],
        ])
          await assert.rejects(sc(i, "quiz", { quiz }), /全問に回答/);
        assert.deepEqual(
          await sc(i, "quiz", { quiz: shown(Array(5).fill(0)) }),
          {
            wrong: [0, 1, 2, 4].map((i) => ({
              question: i + 1,
              explanation: seniorQuiz[i].explanation,
            })),
          },
        );
      }
      await sc(i, "quiz", { quiz: shown(correct) });
    }
    const stage = async (i: number) =>
      ((await sc(i, "state")) as { stage: string }).stage;
    assert.equal(await stage(0), "waitingPre");
    assert.equal(await stage(99), "quiz");
    await assert.rejects(
      sc(0, "ready", { pre: 10, curve: Array(11).fill(7) }),
      /事前課題/,
    );
    await assert.rejects(tc("collectiveReview"));
    now += 360000;
    assert.equal(await stage(99), "waitingReview");
    assert.equal(await stage(0), "waitingPre");
    await assert.rejects(sc(99, "quiz", { quiz: correct }), /全体解説/);
    await tc("collectiveReview");
    assert.equal(await stage(0), "pre");
    assert.equal(await stage(99), "pre");
    await assert.rejects(tc("collectiveReview"));
    for (let i = 0; i < 99; i++)
      await sc(i, "ready", {
        pre: i % 21,
        curve: Array.from({ length: 11 }, (_, j) => j * 2),
      });
    now += 300001;
    await sc(99, "ready", { pre: 15, curve: Array(11).fill(17) });
    await tc("advance", { rev: (await clock()).rev });
    now += 10000;
    for (let n = 1; n <= 24; n++) {
      if (n === 9 || n === 17) {
        assert.equal((await clock()).phase, "notice");
        now += 5000;
      }
      if (forecastRounds.includes(n)) {
        const prediction = await clock();
        assert.equal(prediction.phase, "forecast");
        assert.equal(Math.round(prediction.deadline * 1000) - now, 30000);
        const forecast = (await sc(0, "state")) as { membersChanged: boolean };
        assert.equal(forecast.membersChanged, n === 9 || n === 17);
        await assert.rejects(sc(0, "vote", { round: n, value: 0 }));
        await sc(0, "forecast", { round: n, value: 9.25 });
        await assert.rejects(sc(0, "forecast", { round: n, value: 9.25 }));
        now += 30000;
      }
      const state = await clock();
      assert.deepEqual(
        [state.phase, state.round, Math.round(state.deadline * 1000) - now],
        ["open", n, 30000],
      );
      // Seat 0 chooses zero; seat 1 stays online but times out; seat 2 goes offline and returns mid-round.
      for (let id = 0; id < 100; id++) {
        if (id === 3 && n === 24) {
          const receipt = (await sc(id, "leave")) as { debrief: string };
          assert.equal(receipt.debrief, undefined);
          continue;
        }
        if (id === 1) {
          await sc(id, "state");
          continue;
        }
        if (id === 2 && n >= 5 && n <= 8) {
          if (n === 8) {
            await sc(id, "state");
            await assert.rejects(sc(id, "vote", { round: n, value: 1 }));
          }
          continue;
        }
        await sc(id, "vote", {
          round: n,
          value:
            id === 0
              ? 0
              : id === 2
                ? n < 4
                  ? 0
                  : n === 4
                    ? 18
                    : n % 21
                : id % 21,
        });
      }
      if (n === 1) await assert.rejects(sc(0, "vote", { round: n, value: 20 }));
      now += 30000;
      assert.equal((await clock()).phase, "feedback");
      now += 10000;
    }
    assert.equal((await clock()).phase, "done");
    assert.equal("payment" in ((await sc(0, "state")) as object), false);
    assert.equal("debrief" in ((await sc(0, "state")) as object), false);
    await assert.rejects(sc(0, "export"));
    await assert.rejects(sc(0, "releaseDebrief"));
    await assert.rejects(tc("releaseDebrief"), /未回答/);
    const survey = {
      selection: surveyChoices[1],
      explanation: "観察",
      change: "同じ",
    };
    await sc(0, "survey", survey);
    await sc(1, "survey", { skip: true });
    await assert.rejects(sc(0, "survey", survey));
    assert.equal("payment" in ((await sc(0, "state")) as object), false);
    await tc("releaseDebrief", { closeSurvey: true });
    const x = (await tc("export")) as {
      config: { protocol: string };
      participants: (Seat & {
        payment: {
          roundYen: number;
          preYen: number;
          forecastYen: number;
          yen: number;
        };
      })[];
      rounds: Row[];
      allocation: Swap[];
    };
    assert.deepEqual(x.participants[0].survey, survey);
    assert.equal(x.participants[1].survey, null);
    assert.equal(x.config.protocol, seniorProtocol);
    assert.equal(x.rounds.length, 2400);
    assert.equal(x.allocation.length, 40);
    assert.equal(
      x.participants.filter((p) => p.pregame?.conditional).length,
      20,
    );
    assert.equal(x.participants[0].quizAttempts?.length, 2);
    assert.equal(x.participants[99].collectiveReview, true);
    assert.equal(x.participants[99].preLate, true);
    assert.equal(x.participants[0].preLate, false);
    assert.equal(x.rounds.filter((r) => r.forecast).length, 600);
    const lookup = (id: number, n: number) =>
      x.rounds.find((row) => row.id === id && row.round === n)!;
    assert.equal(lookup(0, 1).status, "active");
    assert.equal(lookup(0, 1).amount, 0);
    assert.ok(
      x.rounds
        .filter((r) => r.id === 1)
        .every((r) => r.status === "timeout" && r.amount === 0),
    );
    assert.deepEqual(
      [5, 6, 7, 8, 9].map((n) => lookup(2, n).status),
      ["timeout", "timeout", "automatic", "automatic", "active"],
    );
    assert.equal(lookup(2, 7).amount, 14);
    assert.equal(lookup(2, 8).amount, 17);
    assert.equal(lookup(3, 24).status, "withdrawn");
    for (const row of x.rounds) {
      const peers = row.peers.map((id) => lookup(id, row.round).amount!);
      const sum = peers.reduce((a, b) => a + b, 0);
      assert.equal(
        row.feedback.score,
        (200 - 10 * row.amount! + 4 * (sum + row.amount!)) / 10,
      );
      if (row.forecast) {
        assert.equal(row.forecast.otherMean, sum / 4);
        assert.equal(row.forecast.value, row.id === 0 ? 9.25 : null);
        assert.equal(
          row.forecast.bonus,
          row.id === 0 && Math.abs(sum / 4 - 9.25) <= 1 ? 5 : 0,
        );
      }
    }
    for (const n of [9, 17]) {
      const events = x.allocation.filter((e) => e.round === n);
      assert.deepEqual(
        ["LL", "LM", "ML", "MM"].map(
          (t) => events.filter((e) => e.out + e.incoming === t).length,
        ),
        n === 9 ? [6, 4, 4, 6] : [4, 6, 6, 4],
      );
      for (const e of events) {
        if (n === 17)
          assert.notEqual(
            e.partner,
            x.allocation.find((a) => a.round === 9 && a.group === e.group)!
              .partner,
          );
        assert.equal(lookup(e.sent, n).group, e.partner);
        assert.equal(lookup(e.received, n).group, e.group);
        const before = x.rounds.filter(
          (r) => r.round === n - 1 && r.group === e.group,
        );
        const total = (id: number) =>
          [1, 2, 3, 4].reduce((sum, k) => sum + lookup(id, n - k).amount!, 0);
        assert.equal(total(e.L), Math.min(...before.map((r) => total(r.id))));
        assert.equal(new Set([e.L, e.M, ...e.core]).size, 5);
        for (const row of before)
          assert.equal(
            lookup(row.id, n).label === row.label,
            row.id !== e.sent,
          );
      }
    }
    for (const p of x.participants) {
      const group = x.participants.filter((q) => q.origin === p.origin);
      const chosen = group.find((q) => q.pregame!.conditional)!;
      const others = group
        .filter((q) => q !== chosen)
        .reduce((n, q) => n + q.pre!, 0);
      const index = others / 8,
        lo = Math.floor(index);
      const value =
        chosen.curve![lo] +
        (index - lo) * (chosen.curve![Math.ceil(index)] - chosen.curve![lo]);
      const own = p === chosen ? value : p.pre!;
      assert.ok(
        Math.abs(p.payment.preYen - (20 - own + 0.4 * (others + value)) * 5) <
          1e-9,
      );
      const rows = x.rounds.filter(
        (r) => r.id === p.id && (p.id !== 3 || r.round < 24),
      );
      assert.equal(
        p.payment.roundYen,
        rows.reduce((a, r) => a + Math.round(r.feedback.score! * 10), 0) / 5,
      );
      assert.equal(
        p.payment.forecastYen,
        rows.reduce((a, r) => a + (r.forecast?.bonus ?? 0) * 2, 0),
      );
      assert.equal(
        p.payment.yen,
        Math.round(
          p.payment.preYen + p.payment.roundYen + p.payment.forecastYen,
        ),
      );
    }
    assert.deepEqual(
      ((await sc(0, "state")) as { payment: unknown }).payment,
      x.participants[0].payment,
    );
  } finally {
    if (old === undefined) delete process.env.PGG_PAIRED_APPROVAL_JSON;
    else process.env.PGG_PAIRED_APPROVAL_JSON = old;
    await pg.close();
  }
});
