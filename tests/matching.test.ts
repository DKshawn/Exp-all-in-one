import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { localDatabase, migrate } from "../src/lib/server/database";
import { MatchingService } from "../src/experiments/matching/server/service";
import {
  allocate,
  evaluate,
  isRanking,
  MECHANISMS,
  PRIORITY,
  RANKINGS,
  TRUE_RANKS,
} from "../src/experiments/matching/engine";

test("all truthful benchmarks and the profitable Boston deviation", () => {
  for (const [m, expected, score, blocks] of [
    ["boston", "CAB", 70, 1],
    ["da", "BAC", 70, 0],
    ["ttc", "ACB", 80, 1],
  ] as const) {
    const result = evaluate(m, TRUE_RANKS);
    assert.equal(result.rows.map((row) => row.company).join(""), expected);
    assert.equal(result.total, score);
    assert.equal(result.blocking.length, blocks);
    assert.ok(result.efficient && result.rows.every((row) => row.truthful));
    assert.equal(result.rows[0].bestPoints, m === "ttc" ? 30 : 20);
  }
  const strategic = evaluate("boston", [
    ["B", "A", "C"],
    ...TRUE_RANKS.slice(1),
  ]);
  assert.deepEqual(
    [
      strategic.rows[0].points,
      strategic.rows[0].truthfulPoints,
      strategic.rows[0].truthful,
    ],
    [20, 10, false],
  );
  for (const malformed of [
    null,
    ["A", "A", "C"],
    ["A", "B"],
    ["A", "B", "C", "D"],
    ["A", "B", "D"],
  ])
    assert.equal(isRanking(malformed), false);
});

test("exhaustive three-person markets satisfy feasibility, DA stability, TTC efficiency and individual incentives", () => {
  for (const a of RANKINGS)
    for (const b of RANKINGS)
      for (const c of RANKINGS) {
        const prefs = [a, b, c];
        for (const m of MECHANISMS) {
          const allocation = allocate(m, prefs);
          assert.equal(allocation.length, 3);
          assert.deepEqual(new Set(allocation), new Set(["A", "B", "C"]));
          if (m === "boston") continue;
          for (const [i, pref] of prefs.entries()) {
            const rank = pref.indexOf(allocation[i]);
            for (const alt of RANKINGS) {
              const changed = prefs.map((p, j) => (i === j ? alt : p));
              assert.ok(pref.indexOf(allocate(m, changed)[i]) >= rank);
            }
            if (m === "da")
              for (const company of pref.slice(0, rank)) {
                const priority = PRIORITY[company];
                assert.ok(
                  priority.indexOf(i + 1) >
                    priority.indexOf(allocation.indexOf(company) + 1),
                );
              }
          }
          if (m === "ttc")
            for (const perm of RANKINGS) {
              const gains = prefs.map(
                (p, i) => p.indexOf(allocation[i]) - p.indexOf(perm[i]),
              );
              assert.ok(
                !gains.every((v) => v >= 0) || !gains.some((v) => v > 0),
              );
            }
        }
      }
});

test("classroom assignment, recovery, private views, concurrent settlement and export", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg),
    svc = new MatchingService(db);
  const key = process.env.TEACHER_ACCESS_KEY ?? "";
  try {
    await migrate(db);
    const teacher = await svc.create(
      "Matching",
      "teacher-pass",
      3,
      "balanced",
      key,
    );
    const { code } = teacher;
    await assert.rejects(svc.command(code, teacher.token, "start"));
    const logins = await Promise.all(
      Array.from({ length: 9 }, (_, i) => svc.join(code, "User" + i, "4321")),
    );
    await assert.rejects(svc.join(code, "extra", "4321"));
    await assert.rejects(svc.join(code, "User0", "9999"));
    const renewed = await svc.join(code, "User0", "4321");
    await assert.rejects(svc.view(code, logins[0].token, "student"));
    logins[0] = renewed;
    const readTeacher = async () => {
      const v = await svc.view(code, teacher.token, "teacher");
      assert.ok(v.role === "teacher");
      return v;
    };
    assert.deepEqual(
      new Set((await readTeacher()).markets.map((m) => m.mechanism)),
      new Set(MECHANISMS),
    );
    await assert.rejects(svc.view(code, renewed.token, "teacher"));
    await assert.rejects(svc.command(code, renewed.token, "start"));
    await assert.rejects(svc.export(code, renewed.token));
    await assert.rejects(svc.submit(code, renewed.token, TRUE_RANKS[0]));
    await svc.command(code, teacher.token, "start");
    await Promise.all(
      logins.map(async ({ token }) => {
        const s = await svc.view(code, token, "student");
        assert.ok(s.role === "student");
        assert.equal("markets" in s, false);
        assert.equal(s.result, null);
        await svc.submit(code, token, s.truth);
        await svc.submit(code, token, s.truth);
        await assert.rejects(
          svc.submit(
            code,
            token,
            RANKINGS.find((r) => r.join("") !== s.truth.join(""))!,
          ),
        );
      }),
    );
    const final = await readTeacher();
    assert.equal(final.phase, "finished");
    for (const market of final.markets)
      assert.deepEqual(market.result, evaluate(market.mechanism, TRUE_RANKS));
    assert.equal(
      (await svc.export(code, teacher.token)).split("\r\n").length,
      10,
    );
    const recovered = await svc.recover(code, "teacher-pass");
    await assert.rejects(svc.view(code, teacher.token, "teacher"));
    const v = await svc.view(code, recovered.token, "teacher");
    assert.equal(v.phase, "finished");
    assert.equal(
      (await svc.list(key)).find((r) => r.code === code)?.participantCount,
      9,
    );
    await svc.remove(code, key);
    await assert.rejects(svc.view(code, recovered.token, "teacher"));

    const early = await svc.create(
      "Short session",
      "classroom-pass",
      1,
      "da",
      key,
    );
    const seats = await Promise.all(
      ["one", "two", "three"].map((name) => svc.join(early.code, name, "4321")),
    );
    await svc.command(early.code, early.token, "start");
    await svc.submit(early.code, seats[0].token, TRUE_RANKS[0]);
    await svc.command(early.code, early.token, "finish");
    await assert.rejects(svc.submit(early.code, seats[1].token, TRUE_RANKS[1]));
    const partial = await svc.view(early.code, seats[0].token, "student");
    assert.ok(partial.role === "student");
    assert.deepEqual(partial.report, TRUE_RANKS[0]);
    assert.equal(partial.result, null);
    const exportRows = (await svc.export(early.code, early.token)).split(
      "\r\n",
    );
    const submitted = exportRows.find((row) => row.includes('"one"'))!;
    assert.ok(submitted.includes('"ABC"'));
    assert.equal(submitted.split(",")[9], '""'); // An incomplete market has no hire.
  } finally {
    await pg.close();
  }
});
