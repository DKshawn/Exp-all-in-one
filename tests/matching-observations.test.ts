import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { localDatabase, migrate } from "../src/lib/server/database";
import { digest } from "../src/lib/server/auth";
import { MatchingService } from "../src/experiments/matching/server/service";
import {
  batch,
  collect,
  downloadReport,
} from "../src/experiments/matching/observations/server";
import { reports } from "../src/experiments/matching/observations/reports";
import { parseCsv } from "./helpers/parse-csv";

test("Kojima observations stay separate, authenticated and idempotent across re-entry", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg);
  try {
    await migrate(db);
    const svc = new MatchingService(db);
    const { code, token } = await svc.create(
      {
        variant: "robot",
        password: "synthetic",
        title: "Test",
        paymentPlan: "osf-v1",
        regularityExtension: "regularity+akl",
      },
      process.env.TEACHER_ACCESS_KEY ?? "",
    );
    const a = await svc.join(code, "synthetic-a", "1234"),
      b = await svc.join(code, "synthetic-b", "2345");
    await svc.command(code, token, "start");
    const original = await svc.export(code, token);
    const student = await svc.view(code, a.token, "student");
    const s = {
      id: randomUUID(),
      stage: "intro_cutoff",
      round: 0,
      version: 0,
      started: 123,
      elapsed: 500,
      device: "phone",
      width: 390,
      height: 850,
      touch: 2,
      mouse: 0,
      keyboard: 0,
      pen: 0,
      scrolls: 3,
      depth: 81,
      hidden: 45,
      changes: 2,
      reload: 1,
      offline: 1,
      online: 1,
    };
    const payload = (t: string) =>
      batch.parse({
        sessionTag: digest("matching-recovery:" + code + ":" + t),
        samples: [s],
      });
    const data = payload(a.token);
    assert.ok(
      !batch.safeParse({ ...data, samples: [{ ...s, student_id: "never" }] })
        .success,
    );
    assert.ok(!batch.safeParse({ ...data, samples: [s, s] }).success);
    await assert.rejects(collect(db, code, b.token, data));
    await assert.rejects(collect(db, code, token, payload(token)));
    for (const k of reports)
      await assert.rejects(downloadReport(db, code, a.token, k));
    await collect(db, code, a.token, data);
    await collect(db, code, a.token, data);
    s.elapsed = 750;
    await collect(db, code, a.token, payload(a.token));
    assert.equal(await svc.export(code, token), original);
    const after = await svc.view(code, a.token, "student");
    assert.ok(
      student.variant === "robot" &&
        student.role === "student" &&
        after.variant === "robot" &&
        after.role === "student",
    );
    assert.deepEqual(student.participant, after.participant);
    const next = await svc.join(code, "synthetic-a", "1234");
    await assert.rejects(collect(db, code, a.token, data));
    s.id = randomUUID();
    await collect(db, code, next.token, payload(next.token));
    const read = async (kind: (typeof reports)[number]) => {
      const file = await downloadReport(db, code, token, kind);
      assert.doesNotMatch(
        file,
        /synthetic-a|synthetic-b|token_hash|sessionTag/,
      );
      const [header, ...rows] = parseCsv(file);
      return rows.map((row) =>
        Object.fromEntries(header.map((name, i) => [name, row[i]])),
      );
    };
    const logs = await read("interaction_log");
    assert.equal(logs.length, 2);
    assert.ok(
      logs.every(
        (x) =>
          x.participant === "1" &&
          x.elapsed_ms === "750" &&
          x.input_method === "touch" &&
          x.page_hidden_ms === "45",
      ),
    );
    const meta = await read("session_metadata");
    assert.equal(meta[0].planned_rounds, "52");
    assert.equal(meta[0].observed_reentries, "1");
    assert.equal(meta[1].observed_sessions, "0");
    assert.equal(meta[1].experiment_version, "");
    assert.equal((await read("practice")).length, 0);
    await db.query("DELETE FROM matching_rooms WHERE code=$1", [code]);
    assert.equal(
      (await db.query("SELECT 1 FROM matching_observations")).rows.length,
      0,
    );
  } finally {
    await pg.close();
  }
});
