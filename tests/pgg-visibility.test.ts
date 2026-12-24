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
  quizOrder,
  questionsFor,
  preparePaired,
} from "../src/experiments/pgg/paired";
import {
  integratedConfig,
  surveyChoices,
} from "../src/experiments/pgg/protocol";
import { seniorQuiz } from "../src/experiments/pgg/server/paired-content";
import type { Exchange, Visibility } from "../src/experiments/pgg/exchange";

function simulate(count: number, design: Visibility, seed: number) {
  const all: Seat[] = Array.from({ length: count }, (_, id) => ({
    ...newSeat(id, 1),
    ready: true,
    pre: id % 21,
    curve: Array(11).fill(id % 21),
  }));
  startPaired(all, seed, design);
  const people = all.filter((p) => !p.waiting);
  const n = Math.floor(count / 5);
  assert.equal(people.length, n * 5);
  assert.equal(all.filter((p) => p.waiting === "remainder").length, count % 5);
  assert.equal(people.filter((p) => p.pregame!.conditional).length, n);
  const history: Row[] = [];
  const events: Exchange[] = [];
  for (let r = 1; r <= 24; r++) {
    if (r === 9 || r === 17) {
      const before = structuredClone(people);
      const prev = history.filter((row) => row.round === r - 1);
      const swaps = swapPaired(
        people,
        history,
        r,
        seed,
        events,
        design,
      ) as Exchange[];
      assert.equal(swaps.length, n);
      assert.equal(new Set(swaps.map((x) => x.group)).size, n);
      const pairs = swaps.filter((x) => x.unitSize === 2 && x.position === 1);
      const ring = swaps.filter((x) => x.unitSize === 3);
      assert.equal(ring.length, n % 2 ? 3 : 0);
      if (ring.length)
        assert.equal(
          ring
            .map((e) => e.out)
            .sort()
            .join(""),
          r === 9 ? "LLM" : "LMM",
        );
      const expected: Record<number, number[]> = {
        6: [2, 1],
        7: [2, 2],
        8: [2, 2],
        9: [2, 2],
        10: [3, 2],
      };
      const same = expected[pairs.length][r === 9 ? 0 : 1];
      assert.deepEqual(
        ["LL", "LM", "MM"].map(
          (t) =>
            pairs.filter((e) => [e.incoming, e.out].sort().join("") === t)
              .length,
        ),
        [same, pairs.length - 2 * same, same],
      );
      for (const e of swaps) {
        const source = swaps.find((x) => x.group === e.source)!;
        assert.equal(source.partner, e.group);
        assert.equal(source.unit, e.unit);
        assert.equal((source.position % e.unitSize) + 1, e.position);
        assert.equal(source.out, e.incoming);
        assert.equal(source.sent, e.received);
        assert.equal(e.sent, e[e.out]);
        assert.notEqual(
          events.find((x) => x.group === e.group)?.partner,
          e.partner,
        );
        const group = people.filter((p) => p.group === e.group);
        assert.equal(group.length, 5);
        const oldGroup = prev.filter((x) => x.group === e.group);
        for (const viewer of group) {
          const display = e.displays[viewer.id];
          const old = before.find((p) => p.id === viewer.id)!;
          const moved = viewer.id === e.received;
          assert.equal(display.moved, moved);
          assert.equal(display.rows.length, 6);
          assert.deepEqual(
            display.rows
              .slice(0, 5)
              .map((x) => x.amount)
              .sort(),
            oldGroup.map((x) => x.amount).sort(),
          );
          assert.equal(display.rows[5].amount, null);
          assert.equal(display.rows[5].status, "in");
          assert.equal(
            display.rows[5].label,
            moved ? "あなた" : viewer.letters![e.received],
          );
          assert.equal(new Set(Object.values(viewer.letters!)).size, 4);
          assert.deepEqual(
            Object.keys(viewer.letters!).map(Number).sort(),
            group
              .filter((p) => p !== viewer)
              .map((p) => p.id)
              .sort(),
          );
          const left = display.rows.filter((row) => row.status === "out");
          if (design === "visible") {
            assert.equal(left.length, 1);
            assert.equal(
              left[0].amount,
              oldGroup.find((x) => x.id === e.sent)!.amount,
            );
            if (!moved) {
              assert.equal(left[0].label, old.letters![e.sent]);
              assert.equal(viewer.label, old.label);
              assert.equal(viewer.letters![e.received], r === 9 ? "E" : "F");
              for (const peer of group.filter(
                (p) => p !== viewer && p.id !== e.received,
              ))
                assert.equal(viewer.letters![peer.id], old.letters![peer.id]);
            }
          } else {
            assert.equal(left.length, 0);
            assert.deepEqual(Object.values(viewer.letters!).sort(), [
              "A",
              "B",
              "C",
              "D",
            ]);
            assert.notEqual(old.label, viewer.label);
            if (!moved)
              assert.deepEqual(
                display.rows.slice(0, 5).map((x) => x.label),
                ["あなた", "A", "B", "C", "D"],
              );
          }
        }
      }
      events.push(...swaps);
    }
    const rows = settlePaired(
      people,
      people.map((p) => ({
        id: p.id,
        amount: (p.id * 3 + r) % 21,
        elapsed: 1,
      })),
      history,
      r,
    );
    assert.equal(rows.length, people.length);
    for (const row of rows)
      assert.deepEqual(
        row.letters,
        people.find((p) => p.id === row.id)!.letters,
      );
    history.push(...rows);
  }
  return {
    waiting: all.filter((p) => p.waiting).map((p) => p.id),
    draws: events.map((e) => [
      e.group,
      e.partner,
      e.source,
      e.sent,
      e.received,
      e.out,
      e.incoming,
      e.L,
      e.M,
      ...e.core,
    ]),
    pay: history.map((row) => row.feedback.score),
  };
}
test("70 to 100 completed seats produce identical random draws and payoffs in both visibility conditions", () => {
  let early = 0;
  for (let count = 70; count <= 100; count++) {
    const open = simulate(count, "visible", 1735 + count);
    assert.deepEqual(open, simulate(count, "hidden", 1735 + count));
    if (open.waiting.some((id) => id < 50)) early++;
  }
  assert.ok(early > 0);
});

test("quiz shuffling is persistent, scores the content, and leaves question 3 numeric", () => {
  const orders = new Set<string>();
  const timeoutOrders = new Set<string>();
  for (let id = 0; id < 40; id++) {
    const p = newSeat(id, 1);
    p.quizOrder = quizOrder(300, id);
    const qs = questionsFor(p);
    orders.add(JSON.stringify(qs));
    timeoutOrders.add(JSON.stringify(qs[4].options));
    const quiz = qs.map(
      (q, i) =>
        q.options?.indexOf(seniorQuiz[i].options![seniorQuiz[i].correct]) ?? 20,
    );
    assert.equal(
      preparePaired(p, "quiz", {
        quiz: quiz.map((a, i) => (i === 2 ? 40 : a)),
      })!.wrong[0].question,
      3,
    );
    assert.deepEqual(questionsFor(p), qs);
    assert.deepEqual(preparePaired(p, "quiz", { quiz }), { wrong: [] });
    assert.deepEqual(p.quiz, [1, 1, 20, 0, 1]);
  }
  assert.ok(orders.size > 1);
  assert.equal(timeoutOrders.size, 2);
});

test("a demo with leftover seats excludes standby bots from forecasts and voting", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg);
  let now = 1000000;
  try {
    await migrate(db);
    const service = new PggService(db, async () => now);
    const room = await service.create(
      "visibility",
      "",
      "demo",
      integratedConfig(98),
    );
    const cmd = (op: string, d = {}) =>
      service.command(room.code, "student", room.token, op, d);
    await cmd("demoSkip", { rev: 0 });
    now += 370000;
    const state = (await cmd("state", { monitor: true })) as {
      waiting?: string;
      monitor?: { groups: unknown[] };
    };
    const standby = (
      await db.query<{ profile: Seat }>(
        `SELECT profile FROM pgg_seats WHERE room=$1 AND profile->>'waiting'='remainder'`,
        [room.code],
      )
    ).rows;
    assert.equal(standby.length, 3);
    assert.ok(
      standby.every(
        (p) =>
          p.profile.forecast === undefined && p.profile.group === undefined,
      ),
    );
    if (standby.some((p) => p.profile.id === 97))
      assert.equal(state.waiting, "remainder");
    else assert.equal(state.monitor!.groups.length, 19);
    const extraVotes = await db.query(
      `SELECT v.id FROM pgg_votes v JOIN pgg_seats s USING(room,id) WHERE v.room=$1 AND s.profile->>'waiting' IS NOT NULL`,
      [room.code],
    );
    assert.equal(extraVotes.rows.length, 0);
  } finally {
    await pg.close();
  }
});
test("paired students share the pre-task when everyone present has passed, including after a withdrawal", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg);
  let now = 1000000;
  try {
    await migrate(db);
    const service = new PggService(db, async () => now);
    const room = await service.create(
      "timing",
      "local-fixture",
      "practice",
      integratedConfig(),
    );
    const join = async (id: number) => {
      const { token } = await service.join(room.code, testStudent(id), null);
      const command = (op: string, data = {}) =>
        service.command(room.code, "student", token, op, data);
      const state = async () =>
        (await command("state")) as {
          stage: string;
          prepDeadline: number;
          questions: ReturnType<typeof questionsFor>;
        };
      const pass = async () => {
        const { stage, questions } = await state();
        assert.equal(stage, "quiz");
        const quiz = seniorQuiz.map(({ correct, options }, i) =>
          options ? questions[i].options!.indexOf(options[correct]) : correct,
        );
        assert.deepEqual(await command("quiz", { quiz }), { wrong: [] });
      };
      return { command, state, pass };
    };
    const first = await join(0);
    await first.command("finishTour");
    await first.pass();
    for (let id = 1; id < 69; id++) {
      const person = await join(id);
      await person.command("finishTour");
      await person.pass();
    }
    assert.equal((await first.state()).stage, "waitingPre");
    const leaving = await join(69);
    const last = await join(70);
    await last.command("finishTour");
    await last.pass();
    assert.equal((await first.state()).stage, "waitingPre");
    now += 30000;
    await leaving.command("leave");
    const pre = await first.state();
    assert.equal(pre.stage, "pre");
    assert.equal(pre.prepDeadline, now / 1000 + 300);
    assert.equal((await last.state()).prepDeadline, pre.prepDeadline);
    now += 360000;
    const late = await join(71);
    await late.command("finishTour");
    const answer = { pre: 10, curve: Array(11).fill(10) };
    await assert.rejects(late.command("ready", answer), /理解問題/);
    await late.pass();
    assert.equal((await late.state()).stage, "pre");
    assert.equal((await late.state()).prepDeadline, pre.prepDeadline);
    await late.command("ready", answer);
    const { participants } = (await service.command(
      room.code,
      "teacher",
      room.token,
      "export",
      {},
    )) as { participants: Seat[] };
    assert.equal(participants[71].preLate, true);
    assert.equal(participants[71].collectiveReview, undefined);
  } finally {
    await pg.close();
  }
});
test("partial attendance, a withdrawal, a late seat and the hidden survey survive export and both exchanges", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg);
  let now = 1000000;
  try {
    await migrate(db);
    const service = new PggService(db, async () => now);
    const room = await service.create(
      "visibility",
      "local-fixture",
      "practice",
      integratedConfig(),
    );
    const tokens: string[] = [];
    const tc = (op: string, d = {}) =>
      service.command(room.code, "teacher", room.token, op, d);
    const sc = (id: number, op: string, d = {}) =>
      service.command(room.code, "student", tokens[id], op, d);
    const host = async () =>
      (await tc("host")) as {
        rev: number;
        phase: string;
        activeCount: number;
        waitingCount: number;
        incompleteCount: number;
        monitor: { groups: unknown[] };
      };
    for (let i = 0; i < 80; i++) {
      tokens.push((await service.join(room.code, testStudent(i), null)).token!);
      await sc(i, "finishTour");
    }
    assert.equal(((await sc(0, "state")) as { stage: string }).stage, "quiz");
    now += 360000;
    await tc("collectiveReview");
    const ready = { pre: 4, curve: Array(11).fill(7) };
    for (let i = 0; i < 69; i++) await sc(i, "ready", ready);
    await assert.rejects(tc("advance", { rev: (await host()).rev }), /70/);
    for (let i = 69; i < 79; i++) await sc(i, "ready", ready);
    await sc(4, "leave");
    await assert.rejects(
      tc("advance", { ready: 79, rev: (await host()).rev }),
      /変わりました/,
    );
    const start = { ready: 78, rev: (await host()).rev, excludeIncomplete: 1 };
    await assert.rejects(tc("advance", start), /制限時間/);
    now += 300000;
    await assert.rejects(
      tc("advance", { ready: 78, rev: start.rev }),
      /未完了人数/,
    );
    await tc("advance", start);
    now += 10000;
    const h = await host();
    assert.deepEqual(
      [
        h.activeCount,
        h.waitingCount,
        h.incompleteCount,
        h.monitor.groups.length,
      ],
      [75, 3, 2, 15],
    );
    const snapshot = (await tc("export")) as {
      participants: (Seat & { payment: { yen: number } })[];
    };
    const waiting = snapshot.participants.filter(
      (p) => p.waiting === "remainder",
    );
    const player = snapshot.participants.find((p) => !p.waiting)!.id;
    assert.equal(waiting.length, 3);
    for (const seat of waiting) {
      assert.equal(seat.payment.yen, 1500);
      assert.equal(
        ((await sc(seat.id, "state")) as { waiting: string }).waiting,
        "remainder",
      );
      await assert.rejects(sc(seat.id, "vote", { round: 1, value: 9 }));
    }
    assert.equal(
      ((await sc(79, "state")) as { waiting: string }).waiting,
      "incomplete",
    );
    assert.equal(snapshot.participants[79].payment.yen, 0);
    now += 350000;
    const state = (await sc(player, "state")) as {
      phase: string;
      exchangeDisplay: Seat["exchangeDisplay"];
    };
    assert.equal(state.phase, "notice");
    assert.ok(state.exchangeDisplay);
    assert.ok(!JSON.stringify(state.exchangeDisplay).includes('"out"'));
    assert.ok(
      !/letters|previousLetters|received|partner|source|sent|quizOrder/.test(
        JSON.stringify(state),
      ),
    );
    now += 900000;
    assert.equal((await host()).phase, "done");
    const end = (await sc(player, "state")) as {
      reflect: boolean;
      payment: unknown;
    };
    assert.ok(end.reflect);
    assert.equal(end.payment, undefined);
    await sc(player, "survey", {
      selection: surveyChoices[0],
      explanation: "",
      change: "同じ",
    });
    await tc("releaseDebrief", { closeSurvey: true });
    const data = (await tc("export")) as {
      rounds: Row[];
      allocation: Exchange[];
      participants: Seat[];
    };
    assert.equal(data.rounds.length, 75 * 24);
    assert.equal(data.allocation.length, 30);
    assert.equal(data.participants[player].survey?.change, "同じ");
    assert.ok(
      data.rounds.every(
        (row) => !data.participants[row.id].waiting && row.letters,
      ),
    );
  } finally {
    await pg.close();
  }
});
