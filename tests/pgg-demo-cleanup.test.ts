import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { deleteExpiredPggDemos } from "../src/experiments/pgg/server/cleanup";
import { pilotProtocol } from "../src/experiments/pgg/protocol";
import { localDatabase, migrate } from "../src/lib/server/database";

test("PGG cleanup deletes only unregistered demos older than seven days and cascades once", async (t) => {
  const pg = new PGlite();
  t.after(() => pg.close());
  const db = localDatabase(pg);
  await migrate(db);
  await db.transaction(async (tx) => {
    // CURRENT_TIMESTAMP is fixed for the whole transaction, including cleanup.
    const {
      rows: [clock],
    } = await tx.query<{ now: string }>(
      "SELECT floor(extract(epoch FROM CURRENT_TIMESTAMP)*1000)::bigint AS now",
    );
    const limit = Number(clock.now) - 7 * 24 * 60 * 60 * 1000;
    const demo = (n: number) => "D-" + String(n).padStart(16, "0");
    const rooms = [
      [demo(1), "demo", limit - 1, {}],
      [demo(2), "demo", limit, {}],
      [demo(3), "demo", limit + 1, {}],
      [demo(4), "demo", limit - 1, { protocol: pilotProtocol }],
      [demo(5), "demo", limit - 1, {}],
      [demo(6), "demo", limit - 1, {}],
      ["FORMAL", "formal", limit - 1, {}],
      ["PILOTT", "practice", limit - 1, { protocol: pilotProtocol }],
      ["PRACTC", "practice", limit - 1, {}],
    ] as const;
    for (const [code, mode, createdAt, config] of rooms) {
      await tx.query(
        `INSERT INTO pgg_rooms(code,mode,title,created_at,password_hash,teacher_hash,config,terms,seed,clock)
         VALUES ($1,$2,'Demo',$3,'','',$4::jsonb,'{}',1,'{}')`,
        [code, mode, createdAt, JSON.stringify(config)],
      );
      await tx.query("INSERT INTO pgg_seats VALUES ($1,0,'seat','{}')", [code]);
      await tx.query("INSERT INTO pgg_votes VALUES ($1,1,0,10,1)", [code]);
      await tx.query("INSERT INTO pgg_rounds VALUES ($1,1,'{}')", [code]);
      await tx.query("INSERT INTO pgg_swaps VALUES ($1,1,'{}')", [code]);
    }
    await tx.query(
      "INSERT INTO lab_room_registry (code,experiment) VALUES ($1,'pgg')",
      [demo(5)],
    );
    await tx.query(
      "INSERT INTO pgg_student_logins(room,id,student_id,nickname,pin_hash) VALUES ($1,0,'sample','test','pin')",
      [demo(6)],
    );
    assert.equal(await deleteExpiredPggDemos(tx), 1);
    assert.equal(await deleteExpiredPggDemos(tx), 0);
    const kept = rooms
      .slice(1)
      .map(([code]) => code)
      .sort();
    for (const table of [
      "pgg_rooms",
      "pgg_seats",
      "pgg_votes",
      "pgg_rounds",
      "pgg_swaps",
    ]) {
      const field = table === "pgg_rooms" ? "code" : "room";
      const { rows } = await tx.query(`SELECT ${field} AS code FROM ${table}`);
      assert.deepEqual(rows.map((r) => r.code).sort(), kept, table);
    }
    assert.equal(
      (await tx.query("SELECT 1 FROM pgg_student_logins")).rows.length,
      1,
    );
  });
});
