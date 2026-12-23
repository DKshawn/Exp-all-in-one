import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { postgresDatabase, migrate } from "../src/lib/server/database";
import { MatchingService } from "../src/experiments/matching/server/service";
import { PggService } from "../src/experiments/pgg/server/service";
import { pilotConfig } from "../src/experiments/pgg/protocol";
import { seniorQuiz } from "../src/experiments/pgg/server/paired-content";
import { AuctionService } from "../src/experiments/double-auction/server/service";
import {
  RealtimeBroker,
  type StreamEvent,
} from "../src/experiments/double-auction/server/realtime";
import {
  applyPatch,
  type RoomPatch,
} from "../src/experiments/double-auction/lib/room-sync";
import type {
  RoomView,
  Command,
} from "../src/experiments/double-auction/lib/types";
import type { Room } from "../src/experiments/double-auction/lib/auction-model";
import { lockBundle } from "../src/experiments/double-auction/server/market-store";
import {
  cachedRoomRoot,
  readRoomRoot,
} from "../src/experiments/double-auction/server/room-read-cache";

const url = process.env.LOCAL_TEST_DATABASE_URL;
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test(
  "local PostgreSQL: concurrent admissions preserve Kojima order, assignments and credentials",
  { skip: !url },
  async (t) => {
    const db = postgresDatabase(url!);
    const k = new MatchingService(db);
    const key = process.env.TEACHER_ACCESS_KEY ?? "";
    await migrate(db);
    const room = await k.create(
      {
        variant: "robot",
        title: "Parallel admission",
        password: "local-test",
        paymentPlan: "osf-v1",
        regularityExtension: "regularity+akl",
      },
      key,
    );
    t.after(async () => {
      try {
        await k.remove(room.code, key);
      } finally {
        await db.close();
      }
    });
    const join = (i: number, pin = "1234") =>
      k.join(room.code, "s" + i, pin, "person" + i);
    const all = await Promise.all(
      Array.from({ length: 20 }, (_, i) => join(i % 16)),
    );
    const roster = async () =>
      (
        await db.query(
          "SELECT admission_order,market,nickname,robot_state FROM matching_applicants WHERE room=$1 ORDER BY admission_order",
          [room.code],
        )
      ).rows;
    const prior = await roster();
    assert.deepEqual(
      prior.map((r) => r.admission_order),
      Array.from({ length: 16 }, (_, i) => i + 1),
    );
    assert.equal(new Set(prior.map((r) => r.nickname)).size, 16);
    assert.ok(prior.every((r) => r.market === r.admission_order));
    assert.equal((await k.view(room.code, room.token, "teacher")).joined, 16);
    await assert.rejects(join(4, "5678"), /確認/);
    const again = await join(4);
    await assert.rejects(k.view(room.code, all[4].token, "student"), /入室/);
    assert.equal(
      (await k.view(room.code, again.token, "student")).phase,
      "waiting",
    );
    assert.deepEqual(await roster(), prior);
  },
);

test(
  "local PostgreSQL: PGG polls and submissions share the clock, serialize each seat and advance deadlines once",
  { skip: !url },
  async (t) => {
    const db = postgresDatabase(url!);
    let now = Date.now();
    const svc = new PggService(db, async () => now);
    await migrate(db);
    const room = await svc.create(
      "Poll race",
      "local-pilot",
      "practice",
      pilotConfig(2),
    );
    t.after(async () => {
      try {
        await svc.remove(room.code, process.env.TEACHER_ACCESS_KEY ?? "");
      } finally {
        await db.close();
      }
    });
    const join = (id: number, pin = "1234") =>
      svc.join(room.code, { studentId: "test" + id, nickname: "s" + id, pin });
    await Promise.all([join(0), join(0)]);
    const students = await Promise.all([join(0), join(1)]);
    await assert.rejects(join(1, "5678"), /確認/);
    await assert.rejects(join(2), /満室/);
    const host = async () =>
      (await svc.command(room.code, "teacher", room.token, "host", {})) as {
        rev: number;
        phase: string;
        joined: number;
        round: number;
      };
    const student = (i: number, op = "state", args = {}) =>
      svc.command(room.code, "student", students[i].token, op, args);
    // A second FOR UPDATE here would wait on this connection until timeout.
    await db.transaction(async (tx) => {
      await tx.query("SELECT code FROM pgg_rooms WHERE code=$1 FOR SHARE", [
        room.code,
      ]);
      const [view] = await Promise.all([host(), student(0), student(1)]);
      assert.equal(view.joined, 2);
    });
    for (const i of [0, 1]) {
      await student(i, "finishTour");
      const s = (await student(i)) as {
        questions: { options: string[] | null }[];
      };
      const quiz = seniorQuiz.map((q, j) =>
        q.options
          ? s.questions[j].options!.indexOf(q.options[q.correct])
          : q.correct,
      );
      await student(i, "quiz", { quiz });
    }
    await Promise.all(
      students.map((_, i) =>
        student(i, "ready", { pre: 10, curve: Array(11).fill(10) }),
      ),
    );
    await svc.command(room.code, "teacher", room.token, "advance", {
      rev: (await host()).rev,
      ready: 2,
    });
    const start = await host();
    assert.equal(start.phase, "countdown");
    now += 10001;
    const polls = await Promise.all(
      Array.from({ length: 15 }, (_, i) =>
        i % 3 === 0 ? host() : student(i % 2),
      ),
    );
    assert.ok(
      polls.every(
        (s) =>
          "round" in s && s.round === 1 && "phase" in s && s.phase === "open",
      ),
    );
    assert.equal((await host()).rev, start.rev + 1);
    const marked = await db.query(
      "SELECT id FROM pgg_seats WHERE room=$1 AND profile->>'seenRound'='1'",
      [room.code],
    );
    assert.equal(marked.rows.length, 2);

    for (const op of ["pause", "resume"]) {
      await svc.command(room.code, "teacher", room.token, op, {
        rev: (await host()).rev,
      });
      if (op === "pause")
        await assert.rejects(
          student(0, "vote", { round: 1, value: 7 }),
          /一時停止/,
        );
    }

    // Stop the first submit after authorization, while it still holds locks.
    // A different seat can commit, but the clock cannot be changed under it.
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const held = new PggService(db, async () => {
      entered.resolve();
      await release.promise;
      return now;
    }).command(room.code, "student", students[0].token, "vote", {
      round: 1,
      value: 7,
    });
    try {
      await Promise.race([entered.promise, held]);
      await student(1, "vote", { round: 1, value: 13 });
      await assert.rejects(
        db.transaction((tx) =>
          tx.query(
            "SELECT code FROM pgg_rooms WHERE code=$1 FOR UPDATE NOWAIT",
            [room.code],
          ),
        ),
        { code: "55P03" },
      );
    } finally {
      release.resolve();
      await held;
    }
    await assert.rejects(
      student(0, "vote", { round: 1, value: 2 }),
      /送信済み/,
    );
    now += 29999;
    await assert.rejects(
      student(0, "vote", { round: 1, value: 2 }),
      /受付していません/,
    );
    // A clock writer may still be waiting for earlier readers. Followers
    // must let it lock the room, even if it exits without advancing the clock.
    const elected = Promise.withResolvers<void>();
    const writer = db.transaction(async (tx) => {
      await tx.query("SELECT pg_advisory_xact_lock(21435, hashtext($1))", [
        room.code,
      ]);
      elected.resolve();
      for (let i = 0; i < 200; i++) {
        const waiting = await tx.query(
          `SELECT 1 FROM pg_locks WHERE locktype='advisory' AND NOT granted
           AND pg_backend_pid() = ANY(pg_blocking_pids(pid))`,
        );
        if (waiting.rows.length) {
          await tx.query(
            "SELECT code FROM pgg_rooms WHERE code=$1 FOR UPDATE NOWAIT",
            [room.code],
          );
          return;
        }
        await delay(10);
      }
      assert.fail("The clock follower did not wait for the elected writer");
    });
    await Promise.race([elected.promise, writer]);
    const [settled] = await Promise.all([host(), writer]);
    assert.equal(settled.phase, "feedback");
    assert.equal(settled.rev, start.rev + 4);
    const recorded = await db.query<{ amount: number }>(
      `SELECT amount FROM pgg_votes JOIN pgg_student_logins USING (room,id)
       WHERE room=$1 AND round=1 ORDER BY amount`,
      [room.code],
    );
    assert.deepEqual(
      recorded.rows.map((v) => v.amount),
      [7, 13],
    );

    // Both submissions hit an expired clock without an intervening poll.
    for (let round = 2; round <= 7; round++) {
      now += round === 2 ? 10000 : 40000;
      await Promise.all(
        students.map((_, i) => student(i, "vote", { round, value: i + 1 })),
      );
    }
    now += 40000;
    assert.equal((await host()).phase, "forecast");
    // Forecasts live in the profile. Concurrent writes must not overwrite
    // the accepted value, even when another participant is also submitting.
    const results = await db.transaction(async (tx) => {
      await tx.query("SELECT code FROM pgg_rooms WHERE code=$1 FOR SHARE", [
        room.code,
      ]);
      return Promise.allSettled([
        student(0, "forecast", { round: 8, value: 4 }),
        student(0, "forecast", { round: 8, value: 6 }),
        student(1, "forecast", { round: 8, value: 9 }),
      ]);
    });
    assert.equal(results[2].status, "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    assert.equal(rejected.length, 1);
    assert.match(rejected[0].reason.message, /送信済み/);
    const states = (await Promise.all([student(0), student(1)])) as {
      forecastValue: number;
    }[];
    assert.deepEqual(
      states.map((s) => s.forecastValue),
      [results[0].status === "fulfilled" ? 4 : 6, 9],
    );
    now += 30000;
    await assert.rejects(
      student(1, "forecast", { round: 8, value: 15 }),
      /予想を受け付けていません/,
    );
    await student(1, "vote", { round: 8, value: 12 });
    assert.equal((await host()).phase, "open");
  },
);

test(
  "local PostgreSQL: a cached root is revalidated after waiting for a concurrent writer's lock",
  { skip: !url },
  async () => {
    const db = postgresDatabase(url!),
      other = postgresDatabase(url!);
    const release = Promise.withResolvers<void>();
    const acquired = Promise.withResolvers<void>();
    let writer: Promise<void> | undefined;
    try {
      await migrate(db);
      const service = new AuctionService(db);
      const teacher = await service.create(
        {
          title: "Before lock",
          protocol: "institutions-v1",
          markets: 1,
          marketSize: 2,
          capacity: 2,
          rounds: 1,
          duration: 180,
          studyInstitutions: ["cda"],
          studyPeriods: { cda: 1 },
        },
        "Local-lock-only",
        "",
      );
      await readRoomRoot(db, teacher.code);
      writer = other.transaction(async (tx) => {
        // Deliberately keep the logical version unchanged to exercise xmin too.
        await tx.query(
          "UPDATE auction_rooms SET state=jsonb_set(state, '{config,title}', '\"After lock\"') WHERE code=$1",
          [teacher.code],
        );
        acquired.resolve();
        await release.promise;
      });
      await Promise.race([acquired.promise, writer]);
      let finished = false;
      const reader = db.transaction(async (tx) => {
        const bundle = await lockBundle(
          tx,
          teacher.code,
          1,
          false,
          cachedRoomRoot(db, teacher.code),
        );
        finished = true;
        return bundle;
      });
      try {
        await delay(50);
        assert.equal(
          finished,
          false,
          "cached data must not bypass the row lock",
        );
      } finally {
        release.resolve();
      }
      const bundle = await reader;
      await writer;
      assert.equal(bundle.root.config.title, "After lock");
      assert.equal(
        cachedRoomRoot(db, teacher.code)!.root.config.title,
        "Before lock",
        "transaction-local rows never enter the shared cache",
      );
      assert.equal(
        (await service.view(teacher.code, teacher.token)).config.title,
        "After lock",
      );
      await service.deleteRoom(teacher.code, "");
    } finally {
      release.resolve();
      await writer?.catch(() => {});
      await db.close();
      await other.close();
    }
  },
);
async function until(fn: () => boolean, timeout = 5000) {
  const end = Date.now() + timeout;
  while (!fn()) {
    if (Date.now() > end)
      throw new Error("Timed out waiting for local synchronization");
    await delay(10);
  }
}

test(
  "local PostgreSQL: a blocked Chen seat leaves other submissions free and only the last group advances",
  { skip: !url },
  async (t) => {
    const db = postgresDatabase(url!);
    const key = process.env.TEACHER_ACCESS_KEY ?? "";
    let now = Date.now();
    const service = new MatchingService(db, () => now);
    await migrate(db);
    const { code, token } = await service.create(
      {
        title: "Chen parallel",
        password: "local-chen",
        protocol: "three-round",
        grouping: "attendance",
      },
      key,
    );
    t.after(async () => {
      try {
        await service.remove(code, key);
      } finally {
        await db.close();
      }
    });
    const students = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        service.join(code, "test" + i, "1234"),
      ),
    );
    await service.command(code, token, "start", {
      by: "size",
      value: 3,
      companyCount: 3,
      roundSeconds: 120,
      order: 0,
    });
    const dashboard = async () => {
      const v = await service.view(code, token, "teacher");
      assert.ok(v.variant !== "robot" && v.role === "teacher" && v.study);
      return { ...v, study: v.study };
    };
    const submit = (i: number, round: number, company = "A") =>
      service.submit(code, students[i].token, [company], round);
    const first = await service.view(code, students[0].token, "student");
    assert.ok("applicant" in first);
    let blocked!: Promise<void>;
    await db.transaction(async (tx) => {
      const {
        rows: [seat],
      } = await tx.query<{ pid: number }>(
        "SELECT pg_backend_pid() AS pid FROM matching_applicants WHERE room=$1 AND market=$2 AND applicant=$3 FOR UPDATE",
        [code, first.market, first.applicant],
      );
      blocked = submit(0, 1);
      // Ensure the request is actually stuck at this seat before sending peers.
      const limit = Date.now() + 3000;
      while (
        !(
          await db.query(
            "SELECT 1 FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))",
            [seat.pid],
          )
        ).rows.length
      ) {
        assert.ok(
          Date.now() < limit,
          "expected the seat lock to block the first submission",
        );
        await delay(10);
      }
      await Promise.all([1, 2, 3, 4, 5].map((i) => submit(i, 1)));
      const partial = await dashboard();
      assert.equal(partial.study.round, 1);
      assert.equal(partial.markets[first.market - 1].submitted, 2);
      assert.equal(partial.markets.filter((m) => m.grades?.boston).length, 1);
    });
    await blocked;
    const second = await dashboard();
    assert.equal(second.study.round, 2);
    assert.ok(second.markets.every((m) => m.grades?.boston && !m.submitted));
    await submit(0, 1);
    await assert.rejects(submit(0, 1, "B"));

    // Race two different answers for one seat, then race both group finishes
    // and duplicate requests. There must be exactly one transition.
    const race = await Promise.allSettled([submit(0, 2), submit(0, 2, "B")]);
    assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
    await Promise.all(
      [1, 2, 3, 4, 5].flatMap((i) => [submit(i, 2), submit(i, 2)]),
    );
    const third = await dashboard();
    assert.equal(third.study.round, 3);
    assert.ok(third.markets.every((m) => m.grades?.da && !m.submitted));

    await submit(0, 3);
    now = third.study.deadlineAt!;
    await Promise.all([
      submit(0, 3),
      ...[1, 2, 3, 4, 5].map((i) => assert.rejects(submit(i, 3), /終了/)),
      dashboard(),
    ]);
    const final = await dashboard();
    assert.equal(final.phase, "finished");
    assert.ok(final.markets.every((m) => m.grades?.ttc));
    assert.equal(
      final.attendance?.filter((a) => a.autoFilled?.ttc === "timeout").length,
      5,
    );
  },
);

test(
  "local PostgreSQL: independent market locks, atomic fills, cross-connection push, privacy, retries and deadlines",
  { skip: !url },
  async () => {
    const db = postgresDatabase(url!),
      db2 = postgresDatabase(url!);
    const broker = new RealtimeBroker(db2);
    const stops: (() => void)[] = [];
    try {
      await migrate(db);
      const svc = new AuctionService(db);
      const teacher = await svc.create(
        {
          title: "ローカル並行検証",
          protocol: "institutions-v1",
          markets: 6,
          capacity: 96,
          rounds: 15,
          duration: 180,
        },
        "Local-Test-2026",
        "",
      );
      const students = await Promise.all(
        Array.from({ length: 96 }, (_, i) =>
          svc.join(teacher.code, `local-${i}`, "123456"),
        ),
      );
      let roster = await Promise.all(
        students.map(async (s) => ({
          ...s,
          view: await svc.view(s.code, s.token),
        })),
      );
      await db.query(
        'UPDATE auction_markets SET state = jsonb_set(state, \'{order}\', \'["cda","call","posted"]\'::jsonb) WHERE room_code = $1',
        [teacher.code],
      );
      const send = async (token: string, command: Command) => {
        const view = await svc.view(teacher.code, token);
        return svc.command(teacher.code, token, {
          requestId: randomUUID(),
          expectedRound: view.round,
          expectedStage: view.study!.market.stageKey,
          command,
        });
      };
      await send(teacher.token, {
        type: "study-randomize",
        expectedRevision: 0,
      });
      const countdown = await send(teacher.token, { type: "start" });
      await delay(
        Math.max(0, countdown.study!.market.deadline! - countdown.serverTime) +
          20,
      );
      roster = await Promise.all(
        students.map(async (s) => ({
          ...s,
          view: await svc.view(s.code, s.token),
        })),
      );
      const group = (id: number) =>
        roster.filter((s) => s.view.study!.market.id === id);
      const seller = group(1).find((s) => s.view.me.role === "seller")!;
      const buyers = group(1).filter((s) => s.view.me.role === "buyer");
      const other = group(2)[0];
      let release!: () => void;
      let locked!: () => void;
      const acquired = new Promise<void>((resolve) => {
        locked = resolve;
      });
      const hold = db.transaction(async (tx) => {
        await tx.query(
          "SELECT market_id FROM auction_markets WHERE room_code = $1 AND market_id = 1 FOR UPDATE",
          [teacher.code],
        );
        locked();
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      });
      await acquired;
      try {
        // This must finish while market 1 is still locked, not after releasing it.
        await Promise.race([
          send(other.token, { type: "study-quote", price: 70 }),
          delay(2000).then(() => {
            throw new Error("Another market blocked the order");
          }),
        ]);
      } finally {
        release();
        await hold;
      }
      const rootBefore = (
        await db.query<{ state: Room }>(
          "SELECT state FROM auction_rooms WHERE code = $1",
          [teacher.code],
        )
      ).rows[0].state;
      let streamed: RoomView | undefined, teacherView: RoomView | undefined;
      let patches = 0;
      const receive = (target: "buyer" | "teacher") => (event: StreamEvent) => {
        if (event.type === "session-error")
          throw new Error(JSON.stringify(event.data));
        if (event.type !== "snapshot" && event.type !== "patch") return;
        const current = target === "buyer" ? streamed : teacherView;
        const next =
          event.type === "snapshot"
            ? (event.data as RoomView)
            : applyPatch(current!, event.data as RoomPatch);
        if (event.type === "patch") patches++;
        if (target === "buyer") streamed = next;
        else teacherView = next;
      };
      stops.push(
        await broker.subscribe(teacher.code, buyers[0].token, receive("buyer")),
      );
      stops.push(
        await broker.subscribe(teacher.code, teacher.token, receive("teacher")),
      );
      const offered = await send(seller.token, {
        type: "study-quote",
        price: 80,
      });
      const orderId = offered.study!.market.orders[0].id;
      await until(() =>
        streamed!.study!.market.orders.some((o) => o.id === orderId),
      );
      const results = await Promise.allSettled(
        buyers
          .slice(0, 2)
          .map((b) => send(b.token, { type: "study-accept", orderId })),
      );
      assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
      await until(
        () =>
          streamed!.study!.market.trades.length === 1 &&
          teacherView!.study!.teacher!.markets[0].trades.length === 1,
      );
      assert.ok(patches > 0);
      const rootAfter = (
        await db.query<{ state: Room }>(
          "SELECT state FROM auction_rooms WHERE code = $1",
          [teacher.code],
        )
      ).rows[0].state;
      assert.deepEqual(
        rootAfter,
        rootBefore,
        "student transactions must not rewrite the room record",
      );
      assert.equal(streamed!.study!.teacher, undefined);
      assert.ok(!JSON.stringify(streamed).includes("tokenHash"));
      assert.ok(
        streamed!.study!.market.trades.every(
          (t) => !("value" in t) && !("cost" in t),
        ),
      );
      const paused = await send(teacher.token, { type: "pause" });
      await until(() => streamed!.phase === "paused");
      assert.ok(
        paused.study!.teacher!.markets.every((m) => m.deadline === null),
      );
      await assert.rejects(
        send(seller.token, { type: "study-quote", price: 81 }),
        /取引時間外/,
      );
      await send(teacher.token, { type: "resume" });
      await until(() => streamed!.phase === "running");

      // Periods now have a feedback interval. Wait for the real timer/push before
      // ending the next period, rather than issuing a command during feedback.
      for (let i = 0; i < 5; i++) {
        await send(teacher.token, { type: "end-round" });
        await until(
          () =>
            streamed!.round === i + 2 &&
            streamed!.study!.market.stage !== "feedback",
          15_000,
        );
      }
      await until(() => streamed!.study!.market.stage === "call");
      assert.equal(
        streamed!.study!.market.trades.length,
        0,
        "student payload is now limited to the Call block",
      );
      const current = await svc.view(teacher.code, buyers[0].token);
      const request = {
        requestId: randomUUID(),
        expectedRound: current.round,
        expectedStage: current.study!.market.stageKey,
        command: { type: "call-submit" as const, prices: [120, 100] },
      };
      await Promise.all([
        svc.command(teacher.code, buyers[0].token, request),
        svc.command(teacher.code, buyers[0].token, request),
      ]);
      await send(seller.token, { type: "call-submit", prices: [40, 60] });
      const stranger = await svc.view(teacher.code, buyers[1].token);
      // Current Call rules publish submitted prices; private values and each
      // participant's own submission remain separately scoped.
      assert.deepEqual(
        stranger.study!.market.orders.map((o) => o.price).sort((a, b) => a - b),
        [40, 60, 100, 120],
      );
      assert.ok(
        stranger.study!.market.orders.every(
          (o) => !("value" in o) && !("cost" in o),
        ),
      );
      assert.deepEqual(stranger.study!.market.myOrders, []);
      await db.transaction(async (tx) => {
        await tx.query(
          "UPDATE auction_markets SET state = jsonb_set(state, '{deadline}', to_jsonb((extract(epoch FROM clock_timestamp()) * 1000)::bigint + 250)), version = version + 1 WHERE room_code = $1 AND market_id = 1",
          [teacher.code],
        );
        await tx.query("SELECT pg_notify('auction_changes', $1)", [
          JSON.stringify({ code: teacher.code, market: 1 }),
        ]);
      });
      await until(() => streamed!.study!.market.call === 2);
      assert.equal(streamed!.study!.market.trades.length, 2);
      assert.equal(teacherView!.study!.teacher!.markets[0].trades.length, 3);
      const exported = await svc.export(teacher.code, teacher.token);
      assert.equal(
        exported.events.filter((e) => e.type === "call-order").length,
        4,
        "retries never duplicate orders",
      );
      assert.equal(exported.events.filter((e) => e.type === "trade").length, 3);
      assert.equal(
        new Set(exported.events.map((e) => `${e.scope ?? 0}:${e.sequence}`))
          .size,
        exported.events.length,
      );

      // A fresh connection repairs missed changes with an authorized snapshot.
      stops[0]();
      await send(teacher.token, { type: "pause" });
      streamed = undefined;
      stops.push(
        await broker.subscribe(teacher.code, buyers[0].token, receive("buyer")),
      );
      assert.equal(streamed!.phase, "paused");
      assert.equal(streamed!.study!.market.trades.length, 2);
      for (const stop of stops.splice(0)) stop();
      await delay(1200);
      streamed = undefined;
      stops.push(
        await broker.subscribe(teacher.code, buyers[0].token, receive("buyer")),
      );
      assert.equal(streamed!.phase, "paused");
      await send(teacher.token, { type: "resume" });
      await until(() => streamed!.phase === "running");
    } finally {
      for (const stop of stops) stop();
      await broker.close();
      await db.close();
      await db2.close();
    }
  },
);
