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
  defaultStudy,
  topTierCount,
  studyGroupDesign,
  type Study,
  reportMeasures,
} from "../src/experiments/matching/study";
import { allocate } from "../src/experiments/matching/engine";
import type { Market } from "../src/experiments/matching/model";
import type { Design } from "../src/experiments/matching/design";
import { seededRandom } from "../src/lib/seeded-random";

function previousDesign(
  base: Design,
  seed: number | null,
  payoffScale: Study["payoffScale"],
) {
  return studyGroupDesign(base, { payoffScale }, seed);
}

// Independent oracle: the draw matrix is indexed by role; the quality row is selected by seat.
function expectedRankings(count: number, roles: number[], seed: number) {
  const random = seededRandom(seed);
  const fit = roles.map(() =>
    Array.from({ length: count }, () => 40 * random()),
  );
  return roles.map((role, seat) => {
    const quality = seat % 2 === 0 ? [40, 20] : [20, 40];
    return fit[role - 1]
      .map((value, col) => ({
        id: String.fromCharCode(65 + col),
        utility: value + (quality[col] ?? 10),
      }))
      .sort((a, b) => b.utility - a.utility)
      .map((c) => c.id);
  });
}

test("A/B quality follows the displayed applicant and fit follows the shuffled role", () => {
  const base = designFor("formal", 7, 7),
    study = defaultStudy();
  const swapped = [2, 1, 4, 3, 6, 5, 7];
  for (const roles of [swapped, [1, 2, 3, 4, 5, 6, 7], swapped]) {
    const group = studyGroupDesign(base, study, 42, roles);
    assert.deepEqual(group.truth, expectedRankings(7, roles, 42));
    assert.deepEqual(group.companies, assignRoles(base, roles).companies);
    group.truth.forEach((ranking, i) =>
      assert.deepEqual(
        ranking.map((c) => group.payoffs[i][companyIndex(c)]),
        [16, 13, 11, 9, 7, 5, 2],
      ),
    );
  }
  assert.deepEqual(
    studyGroupDesign(base, study, 42, swapped)
      .truth.slice(0, 4)
      .map((r) => r.join("")),
    ["ABEFCGD", "BCADFGE", "BAGDFEC", "BGCDFAE"],
  );
  for (const n of [2, 3, 7, 16, 150])
    assert.equal(topTierCount(n, study.preferenceVersion), 2);
});

test("quality and independent fit determine rankings; relative ranks determine the payoff", () => {
  for (const n of [2, 3, 5, 6, 7, 10, 14, 15, 16, 20, 150]) {
    const base = designFor("formal", n, 150),
      d = previousDesign(base, 0, CURRENT_PAYOFF_SCALE);
    assert.equal(topTierCount(n, undefined), Math.ceil(n / 4));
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
    d = previousDesign(base, 0, CURRENT_PAYOFF_SCALE);
  assert.deepEqual(d.truth[0], ["A", "G", "F", "B", "E", "C", "D"]);
  assert.deepEqual(d.payoffs[0], [16, 9, 5, 2, 7, 11, 13]);
  assert.deepEqual(
    previousDesign({ ...base }, 0, CURRENT_PAYOFF_SCALE).payoffs,
    d.payoffs,
  );
  assert.notDeepEqual(
    previousDesign(base, 1, CURRENT_PAYOFF_SCALE).payoffs,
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
  const d = previousDesign(base, null, undefined);
  base.truth.forEach((ranking, i) =>
    ranking.forEach((id, rank) => {
      const col = companyIndex(id);
      assert.equal(d.payoffs[i][col], 2 * (7 - rank) + (col < 2 ? 3 : 0));
    }),
  );
});

test("groups started with fractional payoffs keep their original points across rounds", () => {
  const base = designFor("formal", 10, 30);
  const previous = previousDesign(base, 42, undefined);
  const current = previousDesign(base, 42, CURRENT_PAYOFF_SCALE);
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
  const capped = previousDesign(base, 12, "integer");
  const current = previousDesign(base, 12, CURRENT_PAYOFF_SCALE);
  const [first, second] = capped.truth[0].map(companyIndex);
  assert.deepEqual(capped.truth, current.truth);
  assert.equal(capped.payoffs[0][first], 16);
  assert.equal(capped.payoffs[0][second], 14.8);
  assert.equal(current.payoffs[0][first], 17);
  assert.equal(current.payoffs[0][second], 16);
});

test("starting an existing waiting room preserves its stored quality rule and payoff scale", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg),
    service = new MatchingService(db);
  try {
    await migrate(db);
    const teacher = await service.create(
      {
        protocol: "three-round",
        grouping: "attendance",
        companyCount: 16,
        groupSize: 16,
        title: "Old",
        password: "old-room-password",
      },
      process.env.TEACHER_ACCESS_KEY ?? "",
    );
    const { code } = teacher;
    const before = await service.view(code, teacher.token, "teacher");
    assert.ok(
      before.role === "teacher" &&
        before.variant !== "robot" &&
        before.study?.preferenceVersion === 2,
    );
    await db.query(
      "UPDATE matching_rooms SET chen_study=$2::jsonb WHERE code=$1",
      [
        code,
        JSON.stringify({
          condition: "own",
          round: 1,
          order: 0,
          payoffScale: "integer",
        }),
      ],
    );
    const student = await service.join(code, "OldSeat", "1234");
    await service.command(code, teacher.token, "start", {
      by: "size",
      value: 16,
      companyCount: 16,
      condition: "peers",
      order: 1,
    });
    const t = await service.view(code, teacher.token, "teacher");
    assert.ok(t.role === "teacher" && t.variant !== "robot" && t.study);
    assert.equal(t.study.preferenceVersion, undefined);
    assert.equal(t.study.payoffScale, "integer");
    const market = t.markets[0],
      base = designFor("formal", 16, 16);
    const expected = assignRoles(
      previousDesign(base, market.fitSeed!, "integer"),
      market.roleOrder,
    );
    for (let round = 1; round <= 3; round++) {
      const s = await service.view(code, student.token, "student");
      assert.ok(
        s.role === "student" &&
          s.variant !== "robot" &&
          !("waitingForGroup" in s),
      );
      assert.equal(s.study?.topTierCount, 4);
      assert.deepEqual(s.matrix, expected.payoffs);
      assert.deepEqual(s.truth, expected.truth[s.applicant - 1]);
      await service.submit(code, student.token, s.truth, round);
    }
    const historicalCsv = await service.export(code, teacher.token);
    assert.ok(
      historicalCsv.includes(
        '"excellent>excellent>excellent>excellent>regular',
      ),
    );
  } finally {
    await pg.close();
  }
});

test("Chen settings survive teacher reentry before anyone joins and only Start allocates seats", async () => {
  const pg = new PGlite();
  const db = localDatabase(pg);
  try {
    await migrate(db);
    const service = new MatchingService(db);
    const { code, token } = await service.create(
      {
        protocol: "three-round",
        grouping: "attendance",
        title: "Chen",
        password: "study-room",
      },
      process.env.TEACHER_ACCESS_KEY ?? "",
    );
    const settings = {
      by: "count",
      value: 3,
      companyCount: 6,
      condition: "firms",
      order: 5,
      roundSeconds: 90,
    } as const;
    await service.command(code, token, "configure", settings, 2);
    await assert.rejects(
      service.command(
        code,
        token,
        "configure",
        { ...settings, companyCount: 7 },
        1,
      ),
      { code: "SETTINGS_CHANGED" },
    );
    const fresh = new MatchingService(db);
    const teacher = await fresh.recover(code, "study-room");
    const waiting = await fresh.view(code, teacher.token, "teacher");
    assert.ok(waiting.role === "teacher" && waiting.variant !== "robot");
    assert.equal(waiting.phase, "waiting");
    assert.equal(waiting.joined, 0);
    assert.equal(waiting.capacity, 0);
    assert.equal(waiting.settingsRevision, 2);
    assert.deepEqual(waiting.grouping, { by: "count", value: 3 });
    assert.equal(waiting.companyCount, 6);
    assert.equal(waiting.study?.order, 5);
    assert.equal(waiting.study?.condition, "firms");
    assert.equal(waiting.study?.roundSeconds, 90);
    assert.equal(waiting.study?.deadlineAt, undefined);
    assert.deepEqual(waiting.markets, []);
    await assert.rejects(fresh.command(code, token, "configure", settings, 3));
    await assert.rejects(
      fresh.command(
        code,
        teacher.token,
        "configure",
        { ...settings, companyCount: 1 },
        3,
      ),
    );
    const student = await fresh.join(code, "S1", "1234");
    await assert.rejects(
      fresh.command(code, student.token, "configure", settings, 3),
    );
    await assert.rejects(fresh.command(code, teacher.token, "start"));
    await fresh.command(
      code,
      teacher.token,
      "configure",
      { ...settings, by: "size", value: 30, roundSeconds: 0 },
      3,
    );
    const lobby = await fresh.view(code, student.token, "student");
    assert.equal(lobby.phase, "waiting");
    assert.equal("settingsRevision" in lobby, false);
    await fresh.command(code, teacher.token, "start");
    await assert.rejects(
      fresh.command(code, teacher.token, "configure", settings, 4),
    );
    const running = await fresh.view(code, teacher.token, "teacher");
    assert.ok(running.role === "teacher" && running.variant !== "robot");
    assert.equal(running.phase, "running");
    assert.equal(running.groupSize, 30);
    assert.equal(running.study?.roundSeconds, 0);
    assert.equal(running.markets.length, 1);
    assert.equal(running.markets[0].bots?.length, 29);
  } finally {
    await pg.close();
  }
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
        nicknames.map((id) => service.join(code, id, "1234", "Green")),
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
      const first = snapshots[0];
      const cached = await service.view(
        code,
        logins[0].token,
        "student",
        `${first.market}-${first.applicant}`,
      );
      assert.ok("applicant" in cached && cached.matrix === undefined);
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
      const expected = raw.map((g) => {
        const group = studyGroupDesign(
          designFor("formal", 3, 3),
          defaultStudy(),
          g.fit_seed,
          g.role_order,
        );
        assert.deepEqual(
          group.truth,
          expectedRankings(3, g.role_order, g.fit_seed),
        );
        return group;
      });
      const order = ORDERS[1];
      for (const [round, method] of order.entries()) {
        const reports = expected.map((d) => [...d.truth]);
        for (const [i, initial] of snapshots.entries()) {
          const s = await view(i),
            d = expected[s.market - 1];
          assert.equal(s.study?.round, round + 1);
          assert.equal(s.study?.topTierCount, 2);
          assert.ok(s.study && !("preferenceVersion" in s.study));
          assert.deepEqual(s.truth, d.truth[s.applicant - 1]);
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
            const firms = d.truth.map((_, j) =>
              ranks.map((r) => r.indexOf(j + 1) + 1),
            );
            assert.deepEqual(
              s.matrix,
              condition === "full" ? { firms, peers: d.payoffs } : firms,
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
        (r) =>
          r[header.indexOf("student_id")] === "0012345" &&
          r[header.indexOf("nickname")] === "Green",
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
        assert.equal(row[header.indexOf("information_condition")], condition);
        const market = Number(row[header.indexOf("market")]) - 1;
        const seat = Number(row[header.indexOf("applicant")]) - 1;
        const payoffs = expected[market].payoffs[seat];
        assert.equal(
          row[header.indexOf("role_id")],
          String(raw[market].role_order[seat]),
        );
        assert.equal(
          row[header.indexOf("company_types")],
          "excellent>excellent>regular",
        );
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
