import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { localDatabase, migrate } from "../src/lib/server/database";
import { MatchingService } from "../src/experiments/matching/server/service";
import {
  assignRoles,
  designFor,
  prioritiesFor,
} from "../src/experiments/matching/design";
import {
  CONDITIONS,
  ORDERS,
  excellent,
  tieredDesign,
  reportMeasures,
} from "../src/experiments/matching/study";
import { allocate } from "../src/experiments/matching/engine";

test("company quality changes preferences while allowing a standard firm to rank first", () => {
  for (const n of [2, 3, 7, 17, 150]) {
    const base = designFor("formal", n, 150),
      d = tieredDesign(base);
    assert.equal(
      d.companies.filter((_, i) => excellent(i, n)).length,
      Math.ceil(n / 4),
    );
    for (const [i, rank] of base.truth.entries()) {
      assert.equal(new Set(d.payoffs[i]).size, n);
      rank.forEach((id, j) => {
        const col = base.companies.findIndex((c) => c.id === id);
        assert.equal(
          d.payoffs[i][col],
          2 * (n - j) + (excellent(col, n) ? 3 : 0),
        );
      });
    }
  }
  const base = designFor("formal", 7, 150),
    d = tieredDesign(base);
  assert.ok(d.truth.some((r, i) => r[0] !== base.truth[i][0]));
  assert.ok(d.truth.some((r) => r[0] !== "A" && r[0] !== "B"));
  assert.deepEqual(reportMeasures(["A", "B", "C"], ["A", "C"]), {
    fullTruth: false,
    firstTruth: true,
    inOrder: true,
  });
});

test("classroom collects three distinct reports, synchronizes groups, keeps disclosures separate and exports student IDs", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg),
    service = new MatchingService(db);
  try {
    await migrate(db);
    for (const condition of CONDITIONS) {
      const teacher = await service.create(
        {
          protocol: "three-round",
          grouping: "attendance",
          groupSize: 3,
          companyCount: 3,
          title: "Chen",
          password: "study-room",
        },
        process.env.TEACHER_ACCESS_KEY ?? "",
      );
      const { code } = teacher;
      const logins = await Promise.all(
        ["0012345", "002", "003", "004"].map((id) =>
          service.join(code, id, "1234"),
        ),
      );
      await service.command(code, teacher.token, "start", {
        by: "size",
        value: 3,
        companyCount: 3,
        condition,
        order: 1,
      });
      const view = async (i: number) => {
        const v = await service.view(code, logins[i].token, "student");
        assert.ok(
          v.variant !== "robot" &&
            v.role === "student" &&
            !("waitingForGroup" in v),
        );
        return v;
      };
      const snapshots = await Promise.all(logins.map((_, i) => view(i)));
      const raw = (
        await db.query<{
          market: number;
          role_order: number[];
          published_lottery: number[];
        }>(
          "SELECT market,role_order,published_lottery FROM matching_markets WHERE room=$1 ORDER BY market",
          [code],
        )
      ).rows;
      const expected = raw.map((g) =>
        assignRoles(tieredDesign(designFor("formal", 3, 3)), g.role_order),
      );
      const order = ORDERS[1];
      for (const [round, method] of order.entries()) {
        const reports = expected.map((d) => [...d.truth]);
        for (const [i, initial] of snapshots.entries()) {
          const s = await view(i),
            d = expected[s.market - 1];
          assert.equal(s.study?.round, round + 1);
          assert.equal(s.report, null);
          assert.equal(s.roundOutcomes, undefined);
          assert.deepEqual(s.companies, initial.companies);
          assert.ok(
            s.companies.every(
              (c) => Object.keys(c).sort().join() === "capacity,id,points",
            ),
          );
          assert.equal(s.publishedLottery, undefined);
          assert.equal(s.fullInformation, undefined);
          if (condition === "own") assert.equal(s.matrix, undefined);
          else if (condition === "peers") assert.deepEqual(s.matrix, d.payoffs);
          else {
            const ranks = prioritiesFor(d, raw[s.market - 1].published_lottery);
            assert.deepEqual(
              s.matrix,
              d.truth.map((_, j) => ranks.map((r) => r.indexOf(j + 1) + 1)),
            );
          }
          reports[s.market - 1][s.applicant - 1] = [
            ["A", "B"],
            ["C"],
            ["B", "A", "C"],
          ][round];
        }
        const studentReport = [["A", "B"], ["C"], ["B", "A", "C"]][round];
        await assert.rejects(
          service.submit(code, logins[0].token, studentReport),
        );
        await service.submit(code, logins[0].token, studentReport, round + 1);
        await assert.rejects(
          service.submit(code, logins[0].token, ["A"], round + 1),
        );
        assert.equal((await view(0)).study?.round, round + 1);
        await Promise.all(
          logins
            .slice(1)
            .map((s) =>
              service.submit(code, s.token, studentReport, round + 1),
            ),
        );
        await service.submit(code, logins[0].token, studentReport, round + 1);
        const data = await db.query<{
          market: number;
          chen_grades: Record<string, { rows: { company: string | null }[] }>;
        }>("SELECT market,chen_grades FROM matching_markets WHERE room=$1", [
          code,
        ]);
        for (const g of data.rows) {
          const index = g.market - 1;
          assert.deepEqual(
            g.chen_grades[method].rows.map((r) => r.company),
            allocate(
              method,
              reports[index],
              expected[index],
              raw[index].published_lottery,
            ),
          );
        }
      }
      const s = await view(0);
      assert.equal(s.phase, "finished");
      assert.deepEqual(
        order.map((m) => s.roundOutcomes![m]!.report),
        [["A", "B"], ["C"], ["B", "A", "C"]],
      );
      const teacherView = await service.view(code, teacher.token, "teacher");
      assert.ok(
        teacherView.role === "teacher" && teacherView.variant !== "robot",
      );
      assert.ok(
        teacherView.markets.every((g) => Object.keys(g.grades!).length === 3),
      );
      assert.ok(!JSON.stringify(teacherView).includes("0012345"));
      const lines = (await service.export(code, teacher.token))
        .split("\r\n")
        .map((l) => l.trim().slice(1, -1).split('","'));
      const [header, ...rows] = lines;
      assert.equal(rows.length, 18);
      const mine = rows.filter(
        (r) => r[header.indexOf("nickname")] === "0012345",
      );
      assert.deepEqual(
        mine.map((r) => r[header.indexOf("algorithm")]),
        order,
      );
      assert.deepEqual(
        mine.map((r) => r[header.indexOf("reported_length")]),
        ["2", "1", "3"],
      );
      assert.ok(rows.every((r) => r[header.indexOf("points")] !== ""));
    }
  } finally {
    await pg.close();
  }
});
