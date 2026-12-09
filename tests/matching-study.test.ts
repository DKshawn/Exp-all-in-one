import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { localDatabase, migrate } from "../src/lib/server/database";
import { MatchingService } from "../src/experiments/matching/server/service";
import {
  assignRoles,
  companyIndex,
  designFor,
  prioritiesFor,
} from "../src/experiments/matching/design";
import {
  CONDITIONS,
  CURRENT_PAYOFF_SCALE,
  ORDERS,
  excellent,
  tieredDesign,
  reportMeasures,
} from "../src/experiments/matching/study";
import { allocate } from "../src/experiments/matching/engine";
import type { Market } from "../src/experiments/matching/model";

test("quality and independent fit determine rankings; relative ranks determine the payoff", () => {
  for (const n of [2, 3, 5, 6, 7, 10, 14, 15, 16, 20, 150]) {
    const base = designFor("formal", n, 150),
      d = tieredDesign(base, 0, CURRENT_PAYOFF_SCALE);
    assert.equal(
      d.companies.filter((_, i) => excellent(i, n)).length,
      Math.ceil(n / 4),
    );
    for (const [i, ranking] of d.truth.entries()) {
      const payoffs = ranking.map((id) => d.payoffs[i][companyIndex(id)]);
      assert.equal(payoffs[0], Math.max(16, n + 1));
      assert.equal(payoffs.at(-1), 2);
      assert.ok(payoffs.every((p, j) => !j || p < payoffs[j - 1]));
      assert.ok(payoffs.every(Number.isInteger));
      if (n > 15) assert.ok(payoffs.every((p, j) => p === n + 1 - j));
      if (n === 5) assert.deepEqual(payoffs, [16, 12, 9, 6, 2]);
    }
  }
  const base = designFor("formal", 7, 150),
    d = tieredDesign(base, 0, CURRENT_PAYOFF_SCALE);
  assert.deepEqual(d.truth[0], ["A", "G", "F", "B", "E", "C", "D"]);
  assert.deepEqual(d.payoffs[0], [16, 9, 5, 2, 7, 11, 13]);
  assert.deepEqual(
    tieredDesign({ ...base }, 0, CURRENT_PAYOFF_SCALE).payoffs,
    d.payoffs,
  );
  assert.notDeepEqual(
    tieredDesign(base, 1, CURRENT_PAYOFF_SCALE).payoffs,
    d.payoffs,
  );
  assert.ok(d.truth.some((r) => r[0] !== "A" && r[0] !== "B"));
  assert.deepEqual(reportMeasures(["A", "B", "C"], ["A", "C"]), {
    fullTruth: false,
    firstTruth: true,
    inOrder: true,
  });
});

test("groups started without a fit seed keep their original payoff schedule", () => {
  const base = designFor("formal");
  const d = tieredDesign(base, null, undefined);
  base.truth.forEach((ranking, i) =>
    ranking.forEach((id, rank) => {
      const col = companyIndex(id);
      assert.equal(d.payoffs[i][col], 2 * (7 - rank) + (col < 2 ? 3 : 0));
    }),
  );
});

test("groups started with fractional payoffs keep their original points across rounds", () => {
  const base = designFor("formal", 10, 30);
  const previous = tieredDesign(base, 42, undefined);
  const current = tieredDesign(base, 42, CURRENT_PAYOFF_SCALE);
  assert.ok(previous.payoffs[0].some((points) => !Number.isInteger(points)));
  assert.deepEqual(previous.truth, current.truth);
  assert.deepEqual(
    previous.truth[0].map((id) => previous.payoffs[0][companyIndex(id)]),
    [16, 14, 12.33, 11, 9.67, 8.33, 7, 5.67, 4, 2],
  );
  assert.deepEqual(
    current.truth[0].map((id) => current.payoffs[0][companyIndex(id)]),
    [16, 14, 12, 11, 10, 8, 7, 6, 4, 2],
  );
});

test("large rooms already using the capped scale keep their points and ranking", () => {
  const base = designFor("formal", 16, 16);
  const capped = tieredDesign(base, 12, "integer");
  const current = tieredDesign(base, 12, CURRENT_PAYOFF_SCALE);
  const [first, second] = capped.truth[0].map(companyIndex);
  assert.deepEqual(capped.truth, current.truth);
  assert.equal(capped.payoffs[0][first], 16);
  assert.equal(capped.payoffs[0][second], 14.8);
  assert.equal(current.payoffs[0][first], 17);
  assert.equal(current.payoffs[0][second], 16);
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
      const nicknames = ["0012345", "桜002", "Uni003", "葵004"];
      const logins = await Promise.all(
        nicknames.map((id) => service.join(code, id, "1234")),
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
      await assert.rejects(service.view(code, logins[0].token, "teacher"));
      const raw = (
        await db.query<{
          market: number;
          fit_seed: number;
          role_order: number[];
          published_lottery: number[];
        }>(
          "SELECT market,role_order,published_lottery,fit_seed FROM matching_markets WHERE room=$1 ORDER BY market",
          [code],
        )
      ).rows;
      const expected = raw.map((g) =>
        assignRoles(
          tieredDesign(
            designFor("formal", 3, 3),
            g.fit_seed,
            CURRENT_PAYOFF_SCALE,
          ),
          g.role_order,
        ),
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
          assert.deepEqual(
            s.companies.map((c) => c.points),
            d.payoffs[s.applicant - 1],
          );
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
        const progress = await service.view(code, teacher.token, "teacher");
        assert.ok(progress.role === "teacher" && progress.variant !== "robot");
        for (const [i, seat] of snapshots.entries()) {
          const group: Market = progress.markets.find(
            (g) => g.market === seat.market,
          )!;
          assert.ok(group.grades?.[method]);
          assert.equal(
            group.nicknameByApplicant?.[seat.applicant],
            nicknames[i],
          );
          const student = JSON.stringify(await view(i));
          assert.ok(!student.includes("nicknameByApplicant"));
          assert.ok(nicknames.every((name) => !student.includes(name)));
        }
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
      for (const group of teacherView.markets) {
        for (const bot of group.bots ?? [])
          assert.equal(group.nicknameByApplicant?.[bot], undefined);
      }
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
      for (const row of rows) {
        const market = Number(row[header.indexOf("market")]) - 1;
        const seat = Number(row[header.indexOf("applicant")]) - 1;
        const payoffs = expected[market].payoffs[seat];
        assert.equal(row[header.indexOf("payoffs")], payoffs.join(">"));
        assert.equal(
          row[header.indexOf("true_ranking")],
          expected[market].truth[seat].join(">"),
        );
        const hire = row[header.indexOf("hire")];
        assert.equal(
          Number(row[header.indexOf("points")]),
          hire === "unmatched" ? 0 : payoffs[companyIndex(hire)],
        );
        if (row[header.indexOf("seat_type")] === "robot")
          assert.equal(
            row[header.indexOf("reported_ranking")],
            row[header.indexOf("true_ranking")],
          );
      }
      const missing = snapshots[0];
      await db.query(
        "UPDATE matching_applicants SET nickname=NULL WHERE room=$1 AND market=$2 AND applicant=$3",
        [code, missing.market, missing.applicant],
      );
      const historical = await service.view(code, teacher.token, "teacher");
      assert.ok(
        historical.role === "teacher" && historical.variant !== "robot",
      );
      const group = historical.markets.find(
        (g) => g.market === missing.market,
      )!;
      assert.equal(group.nicknameByApplicant?.[missing.applicant], undefined);
      assert.ok(group.grades?.[order[0]]?.rows[missing.applicant - 1]);
    }
  } finally {
    await pg.close();
  }
});
