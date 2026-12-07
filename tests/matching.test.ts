import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { localDatabase, migrate } from "../src/lib/server/database";
import { MatchingService } from "../src/experiments/matching/server/service";
import { formatApplicantNumbers } from "../src/experiments/matching/information";
import { MAX_ROOM_PARTICIPANTS } from "../src/lib/participant-config";
import {
  allocate,
  comparisonFor,
  evaluate,
  evaluateAll,
  MECHANISMS,
} from "../src/experiments/matching/engine";
import {
  resultsByMechanism,
  studentReporting,
} from "../src/experiments/matching/mechanism-results";

import {
  COMPANY_IDS,
  FORMAL,
  assignRoles,
  designFor,
  PRACTICE,
  PRACTICE_PRIORITY,
  isRanking,
  prioritiesFor,
  type Company,
  type Ranking,
} from "../src/experiments/matching/design";
const TRUE_RANKS = PRACTICE.truth;
test("renumbering moves the entire role and preserves all three matching outcomes", () => {
  assert.equal(formatApplicantNumbers([1, 2, 5, 7, 8, 9]), "1–2, 5, 7–9");
  for (const [base, roles] of [
    [PRACTICE, [2, 3, 1]],
    [designFor("formal", 3, 8), [2, 6, 3, 7, 1, 8, 5, 4]],
  ] as const) {
    const design = assignRoles(base, roles);
    assert.equal(assignRoles(base, null), base);
    const roleIds: readonly number[] = roles;
    const display = (role: number) => roleIds.indexOf(role) + 1;
    const lottery = base.truth.map((_, i) => i + 1);
    const orders = prioritiesFor(base, lottery);
    assert.deepEqual(
      prioritiesFor(design, lottery.map(display)),
      orders.map((order) => order.map(display)),
    );
    for (const [i, role] of roles.entries()) {
      assert.deepEqual(design.payoffs[i], base.payoffs[role - 1]);
      assert.deepEqual(design.truth[i], base.truth[role - 1]);
    }
    for (const [i, firm] of design.companies.entries()) {
      assert.deepEqual(
        firm.priorityGroup,
        base.companies[i].priorityGroup.map(display).sort((a, b) => a - b),
      );
    }
    const reports = base.truth.map((rank, i) =>
      i % 2 ? rank.slice(0, 1) : rank,
    );
    const actual = evaluateAll(
      roles.map((role) => reports[role - 1]),
      design,
      lottery.map(display),
    );
    const original = evaluateAll(reports, base, lottery);
    assert.deepEqual(
      actual.rows.map((row) => row.outcomes),
      roles.map((role) => original.rows[role - 1].outcomes),
    );
  }
});
test("one submission yields three equally weighted outcomes using the same lottery", () => {
  for (const design of [PRACTICE, designFor("formal", 7, 21)]) {
    const lottery = design.truth.map((_, i) => design.truth.length - i);
    for (const reports of [design.truth, design.truth.map(() => ["A"])]) {
      const parallel = evaluateAll(reports, design, lottery);
      for (const m of MECHANISMS) {
        const single = evaluate(m, reports, design, lottery);
        assert.deepEqual(parallel.summaries[m], {
          total: single.total,
          blockingCount: single.blocking.length,
          efficient: single.efficient,
        });
        for (const [
          i,
          { company, points, honestCompany, truthfulPoints, bestPoints },
        ] of single.rows.entries()) {
          assert.deepEqual(parallel.rows[i].outcomes[m], {
            company,
            points,
            honestCompany,
            truthfulPoints,
            bestPoints,
          });
          assert.equal("points" in parallel.rows[i], false);
        }
      }
    }
  }
});
test("all three comparisons use the submitted lists and original priorities, including in older rooms", () => {
  for (const d of [PRACTICE, designFor("formal", 4, 9)]) {
    const lottery = d.truth.map((_, i) => d.truth.length - i);
    const reports = d.truth.map((truth, i) =>
      i % 2 ? truth : truth.slice(0, 1),
    );
    const { comparison, ...saved } = evaluate("boston", reports, d, lottery);
    assert.deepEqual(comparisonFor("boston", saved, d), comparison);
    if (d.profile === "formal") {
      assert.equal(
        comparisonFor("boston", { ...saved, lottery: [] }, d),
        undefined,
      );
    }
    const actual = {
      market: 1,
      mechanism: "boston" as const,
      submitted: reports.length,
      result: saved,
      bots: [2],
    };
    const summary = resultsByMechanism(
      [actual, { ...actual, market: 2, result: null }],
      d,
    );
    for (const { mechanism, actual: observed, replay } of summary) {
      const checked = evaluate(mechanism, reports, d, lottery);
      assert.deepEqual(
        comparison[mechanism].hires,
        checked.rows.map((row) => row.company),
      );
      assert.equal(comparison[mechanism].stable, !checked.blocking.length);
      const students = checked.rows.filter((row) => row.applicant !== 2);
      assert.deepEqual(
        studentReporting({ ...actual, mechanism, result: checked }),
        {
          truthful: Math.floor(reports.length / 2) - 1,
          students: reports.length - 1,
        },
      );
      assert.equal(observed.groups, Number(mechanism === "boston"));
      assert.deepEqual(replay, {
        groups: 1,
        students: students.length,
        points: students.reduce((sum, row) => sum + row.points, 0),
        stable: Number(!checked.blocking.length),
      });
    }
  }
});
function requireHire(job: Company | null): Company {
  assert.ok(job !== null);
  return job;
}
const RANKINGS: Ranking[] = [
  ["A", "B", "C"],
  ["A", "C", "B"],
  ["B", "A", "C"],
  ["B", "C", "A"],
  ["C", "A", "B"],
  ["C", "B", "A"],
];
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
    [],
    ["A", "A", "C"],
    ["B", "B"],
    ["A", "B", "C", "D"],
    ["A", "B", "D"],
  ])
    assert.equal(isRanking(malformed, PRACTICE), false);
  for (const report of [["C"], ["B", "A"], ["C", "A", "B"]])
    assert.equal(isRanking(report, PRACTICE), true);
});

test("exhaustive three-person markets satisfy feasibility, DA stability, TTC efficiency and individual incentives", () => {
  for (const a of RANKINGS)
    for (const b of RANKINGS)
      for (const c of RANKINGS) {
        const prefs = [a, b, c];
        for (const m of MECHANISMS) {
          const allocation = allocate(m, prefs).map(requireHire);
          assert.equal(allocation.length, 3);
          assert.deepEqual(new Set(allocation), new Set(["A", "B", "C"]));
          if (m === "boston") continue;
          for (const [i, pref] of prefs.entries()) {
            const rank = pref.indexOf(allocation[i]);
            for (const alt of RANKINGS) {
              const changed = prefs.map((p, j) => (i === j ? alt : p));
              assert.ok(
                pref.indexOf(requireHire(allocate(m, changed)[i])) >= rank,
              );
            }
            if (m === "da")
              for (const company of pref.slice(0, rank)) {
                const priority =
                  PRACTICE_PRIORITY[COMPANY_IDS.indexOf(company)];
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

test("partial lists permit vacancies and unmatched outcomes under every mechanism", () => {
  const lists: Ranking[] = [
    ["A"],
    ["B"],
    ["C"],
    ...RANKINGS.map((r) => r.slice(0, 2)),
    ...RANKINGS,
  ];
  for (const a of lists)
    for (const b of lists)
      for (const c of lists) {
        const reports = [a, b, c];
        for (const mechanism of MECHANISMS) {
          const r = evaluate(mechanism, reports);
          const jobs = r.rows.map((row) => row.company);
          const filled = jobs.filter((job) => job !== null);
          assert.equal(new Set(filled).size, filled.length);
          for (const [i, job] of jobs.entries()) {
            assert.ok(job === null || reports[i].includes(job));
            assert.equal(
              r.rows[i].points,
              job === null ? 0 : PRACTICE.payoffs[i][COMPANY_IDS.indexOf(job)],
            );
            if (mechanism === "da") {
              const preferred =
                job === null
                  ? reports[i]
                  : reports[i].slice(0, reports[i].indexOf(job));
              for (const target of preferred) {
                const hired = jobs.indexOf(target) + 1;
                const priority = PRACTICE_PRIORITY[COMPANY_IDS.indexOf(target)];
                assert.ok(
                  hired > 0 &&
                    priority.indexOf(hired) < priority.indexOf(i + 1),
                );
              }
            }
          }
          // Every job is worth more than the outside option. An improving assignment,
          // if one exists, can therefore be extended to a full permutation.
          const canImprove = RANKINGS.some((perm) => {
            const gains = perm.map(
              (job, i) =>
                PRACTICE.payoffs[i][COMPANY_IDS.indexOf(job)] -
                r.rows[i].points,
            );
            return (
              gains.every((gain) => gain >= 0) && gains.some((gain) => gain > 0)
            );
          });
          assert.equal(r.efficient, !canImprove);
          const blocks = r.rows.flatMap((row, i) =>
            row.truth
              .filter((job) => {
                const col = COMPANY_IDS.indexOf(job);
                const holder = jobs.indexOf(job) + 1;
                const priority = PRACTICE_PRIORITY[col];
                return (
                  PRACTICE.payoffs[i][col] > row.points &&
                  (!holder ||
                    priority.indexOf(i + 1) < priority.indexOf(holder))
                );
              })
              .map((company) => ({ applicant: i + 1, company })),
          );
          assert.deepEqual(r.blocking, blocks);
        }
      }
  // All three mechanisms must release an applicant who has exhausted their list.
  for (const mechanism of MECHANISMS)
    assert.deepEqual(allocate(mechanism, [["A"], ["A"], ["A"]]), [
      null,
      null,
      "A",
    ]);
});

test("classroom assignment, recovery, private views, concurrent settlement and export", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg),
    svc = new MatchingService(db);
  const key = process.env.TEACHER_ACCESS_KEY ?? "";
  try {
    await migrate(db);
    const teacher = await svc.create(
      {
        title: "Chen–Sönmez seminar",
        password: "teacher-pass",
        groups: 3,
        treatment: "balanced",
        profile: "practice",
      },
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
    assert.equal(
      (await svc.view(code, renewed.token, "student")).title,
      "Matching",
    );
    const readTeacher = async () => {
      const v = await svc.view(code, teacher.token, "teacher");
      assert.ok(v.role === "teacher" && v.variant !== "robot");
      return v;
    };
    const initial = (await readTeacher()).markets;
    assert.equal(new Set(initial.map((m) => m.mechanism)).size, 1);
    // Older fixed-capacity rooms could have picked a different algorithm for group 2.
    await db.query(
      "UPDATE matching_markets SET mechanism=$2 WHERE room=$1 AND market=2",
      [code, initial[0].mechanism === "da" ? "boston" : "da"],
    );
    await assert.rejects(svc.view(code, renewed.token, "teacher"));
    await assert.rejects(svc.command(code, renewed.token, "start"));
    await assert.rejects(svc.export(code, renewed.token));
    await assert.rejects(svc.submit(code, renewed.token, TRUE_RANKS[0]));
    await svc.command(code, teacher.token, "start");
    await Promise.all(
      logins.map(async ({ token }) => {
        const s = await svc.view(code, token, "student");
        assert.ok(
          s.role === "student" &&
            s.variant !== "robot" &&
            !("waitingForGroup" in s),
        );
        assert.equal("markets" in s, false);
        assert.equal("mechanism" in s, false);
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
    assert.ok(
      final.markets.every(
        (market) => market.mechanism === initial[0].mechanism,
      ),
    );
    assert.equal(
      "mechanism" in (await svc.view(code, renewed.token, "student")),
      false,
    );
    for (const market of final.markets) {
      assert.ok(market.mechanism !== "all");
      assert.deepEqual(
        market.roleOrder?.toSorted((a, b) => a - b),
        [1, 2, 3],
      );
      const design = assignRoles(designFor("formal", 3, 3), market.roleOrder);
      assert.ok(market.result?.lottery);
      assert.deepEqual(
        market.result,
        evaluate(market.mechanism, design.truth, design, market.result.lottery),
      );
    }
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
      {
        title: "Short session",
        password: "classroom-pass",
        groups: 1,
        treatment: "da",
        profile: "practice",
      },
      key,
    );
    const seats = await Promise.all(
      ["one", "two", "three"].map((name) => svc.join(early.code, name, "4321")),
    );
    // Old unstarted rooms used the profile to supply both dimensions.
    await db.query(
      "UPDATE matching_rooms SET profile='practice',group_size=NULL,company_count=NULL,information_level='full' WHERE code=$1",
      [early.code],
    );
    await svc.command(early.code, early.token, "start");
    await svc.submit(early.code, seats[0].token, ["C"]);
    await svc.command(early.code, early.token, "finish");
    await assert.rejects(svc.submit(early.code, seats[1].token, TRUE_RANKS[1]));
    const partial = await svc.view(early.code, seats[0].token, "student");
    assert.ok(
      partial.role === "student" &&
        partial.variant !== "robot" &&
        !("waitingForGroup" in partial),
    );
    assert.deepEqual(partial.report, ["C"]);
    assert.equal(partial.profile, "formal");
    assert.deepEqual(partial.publishedLottery?.toSorted(), [1, 2, 3]);
    assert.equal(partial.result, null);
    const exportRows = (await svc.export(early.code, early.token)).split(
      "\r\n",
    );
    const submitted = exportRows.find((row) => row.includes('"one"'))!;
    assert.equal(submitted.split(",")[6], '"C"');
    const exportedFields = exportRows[0].split(",");
    assert.equal(
      submitted.split(",")[exportedFields.indexOf('"reported_length"')],
      '"1"',
    );
    assert.equal(
      submitted.split(",")[exportedFields.indexOf('"company_count"')],
      '"3"',
    );
    assert.equal(submitted.split(",")[9], '""'); // An incomplete market has no hire.
  } finally {
    await pg.close();
  }
});

test("formal market has 150 neutral roles, fills the seven quotas and uses one common lottery", () => {
  const d = FORMAL;
  assert.equal(d.truth.length, 150);
  assert.equal(new Set(d.payoffs.map((r) => r.join(","))).size, 36);
  assert.deepEqual(
    d.companies.map((c) => c.capacity),
    [12, 13, 25, 25, 25, 25, 25],
  );
  assert.ok(
    d.payoffs.every(
      (r) =>
        r.length === 7 &&
        new Set(r).size === 7 &&
        r.every((p) => p >= 1 && p <= 16),
    ),
  );
  assert.deepEqual(d.payoffs[0], [14, 8, 10, 13, 16, 12, 3]);
  assert.deepEqual(d.payoffs[12], [8, 7, 14, 9, 4, 11, 1]);
  assert.deepEqual(d.payoffs[149], [6, 3, 10, 14, 11, 16, 1]);
  const lottery = Array.from({ length: 150 }, (_, i) => 150 - i);
  const priorities = prioritiesFor(d, lottery);
  for (const [i, c] of d.companies.entries()) {
    assert.deepEqual(
      priorities[i].slice(0, c.capacity),
      c.priorityGroup.toReversed(),
    );
    assert.deepEqual(
      priorities[i].slice(c.capacity),
      lottery.filter((id) => !c.priorityGroup.includes(id)),
    );
  }
  assert.throws(() =>
    prioritiesFor(
      d,
      lottery.map(() => 1),
    ),
  );
  assert.equal(isRanking(["A", "B", "C"], d), true);
  assert.equal(isRanking(["G", "B", "E", "C", "A"], d), true);
  assert.equal(isRanking(["A", "B", "C", "D", "E", "F", "F"], d), false);
  for (const m of MECHANISMS) {
    const truthful = evaluate(m, d.truth, d, lottery);
    assert.equal(truthful.rows.length, 150);
    assert.ok(
      truthful.rows.every(
        (r) =>
          r.truthful &&
          r.company === r.honestCompany &&
          r.points === r.truthfulPoints,
      ),
    );
    if (m === "da") assert.equal(truthful.blocking.length, 0);
    if (m === "ttc") assert.ok(truthful.efficient);
    for (const c of d.companies)
      assert.equal(
        truthful.rows.filter((r) => r.company === c.id).length,
        c.capacity,
      );
    const reports = d.truth.map((r, i) => (i % 3 === 0 ? r.toReversed() : r));
    const observed = evaluate(m, reports, d, lottery);
    for (const c of d.companies)
      assert.equal(
        observed.rows.filter((r) => r.company === c.id).length,
        c.capacity,
      );
    const expectedBlocks = observed.rows.flatMap((r) =>
      r.truth
        .slice(
          0,
          r.company === null ? r.truth.length : r.truth.indexOf(r.company),
        )
        .filter((c) => {
          const priority = priorities[COMPANY_IDS.indexOf(c)];
          return observed.rows.some(
            (h) =>
              h.company === c &&
              priority.indexOf(h.applicant) > priority.indexOf(r.applicant),
          );
        })
        .map((company) => ({ applicant: r.applicant, company })),
    );
    assert.deepEqual(observed.blocking, expectedBlocks);
    assert.ok(
      observed.rows.every(
        (r) => r.bestPoints >= Math.max(r.points, r.truthfulPoints),
      ),
    );
    if (m !== "boston")
      assert.ok(observed.rows.every((r) => r.bestPoints === r.truthfulPoints));
    // A single first choice for everyone makes capacity cutoffs visible in all rules.
    const congested = allocate(
      m,
      Array.from({ length: 150 }, () =>
        d.companies.map((company) => company.id),
      ),
      d,
      lottery,
    ).map(requireHire);
    for (const [i, c] of d.companies.entries()) {
      const previous = congested.flatMap((job, j) =>
        COMPANY_IDS.indexOf(job) < i ? [j + 1] : [],
      );
      assert.deepEqual(
        congested
          .flatMap((job, j) => (job === c.id ? [j + 1] : []))
          .sort((a, b) => a - b),
        priorities[i]
          .filter((id) => !previous.includes(id))
          .slice(0, c.capacity)
          .sort((a, b) => a - b),
      );
    }
  }
});

test("custom formal company counts preserve shared points and fill 150 positions", () => {
  const largest = designFor("formal", 150);
  for (const n of [1, 2, 3, 7, 10, 16, 17, 26, 27, 149, 150]) {
    const d = designFor("formal", n);
    assert.equal(d.companies.length, n);
    assert.equal(d.truth.length, 150);
    assert.deepEqual(
      d.companies.flatMap((c) => c.priorityGroup),
      Array.from({ length: 150 }, (_, i) => i + 1),
    );
    assert.ok(
      d.companies.every(
        (c) => c.capacity === c.priorityGroup.length && c.capacity >= 1,
      ),
    );
    for (const [i, row] of d.payoffs.entries()) {
      assert.deepEqual(row, largest.payoffs[i].slice(0, n));
      assert.equal(new Set(row).size, n);
      assert.ok(row.every((p) => p >= 1 && p <= 16));
    }
    assert.ok(isRanking([d.companies[n - 1].id], d));
    assert.equal(isRanking(["EU"], d), false);
  }
  for (const n of [0, -1, 1.5, 151])
    assert.throws(() => designFor("formal", n));
  assert.equal(designFor("formal", 7), FORMAL);
  const d = designFor("formal", 27),
    lottery = Array.from({ length: 150 }, (_, i) => 150 - i);
  for (const mechanism of MECHANISMS) {
    const reports = d.truth.map((truth, i) =>
      i === 149 ? ["AA", "A"] : truth,
    );
    const result = evaluate(mechanism, reports, d, lottery);
    assert.deepEqual(result.rows[149].report, ["AA", "A"]);
    assert.ok(
      result.rows.every(
        (r) => r.company === null || r.report.includes(r.company),
      ),
    );
    for (const c of d.companies)
      assert.ok(
        result.rows.filter((r) => r.company === c.id).length <= c.capacity,
      );
  }
});

test("both dimensions determine the design and group quotas", () => {
  assert.equal(designFor("practice", 3, 3), PRACTICE);
  assert.equal(designFor("formal", 7, 150), FORMAL);
  const original = designFor("formal", 7, 36);
  assert.deepEqual(
    original.companies.map((c) => c.capacity),
    [3, 3, 6, 6, 6, 6, 6],
  );
  assert.equal(new Set(original.payoffs.map((row) => row.join(","))).size, 36);
  for (const [n, c] of [
    [1, 1],
    [3, 2],
    [3, 3],
    [4, 3],
    [30, 10],
    [36, 7],
    [100, 100],
    [200, 7],
    [MAX_ROOM_PARTICIPANTS, 7],
  ]) {
    const design = designFor("formal", c, n);
    assert.equal(design.truth.length, n);
    assert.deepEqual(
      design.companies.flatMap((firm) => firm.priorityGroup),
      Array.from({ length: n }, (_, i) => i + 1),
    );
    assert.ok(design.companies.every((firm) => firm.capacity > 0));
    assert.ok(
      design.truth.every((row) => row.length === c && new Set(row).size === c),
    );
    const lottery = Array.from({ length: n }, (_, i) => n - i);
    for (const mechanism of MECHANISMS)
      assert.ok(
        evaluate(mechanism, design.truth, design, lottery).rows.every(
          (row) => row.company !== null,
        ),
      );
  }
  for (const [n, c] of [
    [0, 1],
    [MAX_ROOM_PARTICIPANTS + 1, 1],
    [200, 151],
    [3, 4],
    [10, 0],
    [10, 2.5],
  ])
    assert.throws(() => designFor("formal", c, n));
});

test("rooms created with dimensions alone use them for admission, bots, results and CSV", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg),
    svc = new MatchingService(db);
  const key = process.env.TEACHER_ACCESS_KEY ?? "";
  const defaults = {
    title: "Sizes",
    password: "teacher-pass",
    treatment: "da" as const,
  };
  try {
    await migrate(db);
    await assert.rejects(
      svc.create(
        { ...defaults, groups: 1, groupSize: 3, companyCount: 4 },
        key,
      ),
    );
    for (const [n, c] of [
      [3, 3],
      [150, 7],
      [200, 7],
      [30, 10],
    ]) {
      const teacher = await svc.create(
        { ...defaults, groups: 2, groupSize: n, companyCount: c },
        key,
      );
      const v = await svc.view(teacher.code, teacher.token, "teacher");
      assert.ok(v.role === "teacher" && v.variant !== "robot");
      assert.equal(v.groupSize, n);
      assert.equal(v.companyCount, c);
      assert.equal(v.profile, "formal");
      assert.equal(v.capacity, 2 * n);
      assert.equal(
        (await svc.list(key)).find((room) => room.code === teacher.code)
          ?.marketCount,
        2,
      );
    }
    const { code, token } = await svc.create(
      { ...defaults, grouping: "attendance", groupSize: 8, companyCount: 4 },
      key,
    );
    await assert.rejects(
      db.query("UPDATE matching_rooms SET group_size=2 WHERE code=$1", [code]),
      /matching_rooms_group_dimensions_check/,
    );
    const students = [];
    for (let i = 0; i < 9; i++)
      students.push(await svc.join(code, "s" + i, "1234"));
    await svc.command(code, token, "start");
    const teacher = await svc.view(code, token, "teacher");
    assert.ok(teacher.role === "teacher" && teacher.variant !== "robot");
    assert.equal(teacher.capacity, 16);
    assert.deepEqual(
      teacher.markets.map((m) => m.bots?.length),
      [0, 7],
    );
    for (const student of students) {
      const v = await svc.view(code, student.token, "student");
      assert.ok(
        v.role === "student" &&
          v.variant !== "robot" &&
          !("waitingForGroup" in v),
      );
      assert.equal(v.groupSize, 8);
      assert.equal(v.truth.length, 4);
      await svc.submit(code, student.token, [v.truth[0]]);
    }
    const final = await svc.view(code, token, "teacher");
    assert.ok(
      final.role === "teacher" &&
        final.variant !== "robot" &&
        final.phase === "finished",
    );
    assert.deepEqual(
      final.markets.map((m) => m.result?.lottery?.length),
      [8, 8],
    );
    const [header, ...rows] = (await svc.export(code, token))
      .trim()
      .split("\r\n")
      .map((line) => line.slice(1, -1).split('","'));
    assert.equal(rows.length, 16);
    for (const row of rows) {
      assert.equal(row[header.indexOf("market_size")], "8");
      assert.equal(row[header.indexOf("company_count")], "4");
      assert.equal(
        row[header.indexOf("reported_length")],
        row[header.indexOf("seat_type")] === "robot" ? "4" : "1",
      );
    }
    // Rooms from before both dimensions existed still infer their original size.
    await db.query(
      "UPDATE matching_rooms SET group_size=NULL WHERE code<>$1 AND profile='practice'",
      [code],
    );
    const legacy = (await svc.list(key)).find((room) => room.capacity === 6);
    assert.equal(legacy?.marketCount, 2);
  } finally {
    await pg.close();
  }
});

test("an existing attendance room can keep 151 students in one group after migration", async () => {
  const pg = new PGlite();
  const db = localDatabase(pg);
  const service = new MatchingService(db);
  try {
    await migrate(db);
    const { code, token } = await service.create(
      {
        title: "Attendance",
        password: "teacher-pass",
        grouping: "attendance",
        treatment: "da",
      },
      process.env.TEACHER_ACCESS_KEY ?? "",
    );
    await db.query(`ALTER TABLE matching_rooms DROP CONSTRAINT matching_rooms_group_dimensions_check,
      ADD CONSTRAINT matching_rooms_group_size_check CHECK (group_size BETWEEN 1 AND 150 AND company_count <= group_size)`);
    await migrate(db);
    await migrate(db);

    const students = [];
    for (let i = 1; i <= 151; i++)
      students.push(await service.join(code, "s" + i, "1234"));
    await assert.rejects(
      service.command(code, token, "start", { by: "count", value: 152 }),
    );
    await service.command(code, token, "start", { by: "count", value: 1 });
    const group = await service.view(code, token, "teacher");
    assert.ok(group.role === "teacher" && group.variant !== "robot");
    assert.equal(group.groupSize, 151);
    assert.equal(group.markets.length, 1);
    assert.deepEqual(group.markets[0].bots, []);
    for (const student of students)
      await service.submit(code, student.token, ["A"]);
    const final = await service.view(code, token, "teacher");
    assert.ok(final.role === "teacher" && final.variant !== "robot");
    assert.equal(final.phase, "finished");
    assert.equal(final.markets[0].result?.rows.length, 151);
  } finally {
    await pg.close();
  }
});

test("legacy classrooms retain three seats per market through migration", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg);
  try {
    await db.query(
      `CREATE TABLE matching_rooms(code text PRIMARY KEY,title text,password_hash text,teacher_hash text,created_at bigint,phase text,joined integer,capacity integer,settled integer)`,
    );
    // 150 is also a valid legacy room capacity (50 three-person markets).
    await db.query(
      "INSERT INTO matching_rooms VALUES ('LEGACY','legacy','','',0,'waiting',0,150,0)",
    );
    await migrate(db);
    await migrate(db);
    const svc = new MatchingService(db);
    const [legacy] = await svc.list(process.env.TEACHER_ACCESS_KEY ?? "");
    assert.equal(legacy.marketCount, 50);
    const { rows } = await db.query(
      "SELECT profile FROM matching_rooms WHERE code='LEGACY'",
    );
    assert.equal(rows[0].profile, "practice");
  } finally {
    await pg.close();
  }
});

test("an in-progress group from before role assignment keeps its original payoffs, priorities and export", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg),
    service = new MatchingService(db);
  try {
    await migrate(db);
    const { code, token } = await service.create(
      {
        title: "Older practice",
        password: "teacher-pass",
        profile: "practice",
        groups: 1,
      },
      process.env.TEACHER_ACCESS_KEY ?? "",
    );
    const seats = await Promise.all(
      ["a", "b", "c"].map((name) => service.join(code, name, "1234")),
    );
    await service.command(code, token, "start");
    // Recreate the schema and running state of an old, unsubmitted practice room.
    await db.query(
      "UPDATE matching_rooms SET profile='practice' WHERE code=$1",
      [code],
    );
    await db.query("ALTER TABLE matching_markets DROP COLUMN role_order");
    await migrate(db);
    for (const seat of seats) {
      const view = await service.view(code, seat.token, "student");
      assert.ok("applicant" in view);
      assert.deepEqual(
        view.companies.map((firm) => firm.points),
        PRACTICE.payoffs[view.applicant - 1],
      );
      assert.deepEqual(
        view.companies.map((firm) => firm.priorityIds),
        [[3], [1], [2]],
      );
      await service.submit(code, seat.token, view.truth);
    }
    const teacher = await service.view(code, token, "teacher");
    assert.ok("markets" in teacher);
    assert.deepEqual(
      teacher.markets[0].result,
      evaluateAll(PRACTICE.truth, PRACTICE, []),
    );
    assert.ok(!(await service.export(code, token)).includes('"role_id"'));
  } finally {
    await pg.close();
  }
});

test("three-seat attendance groups use a common draw and fill only the final group with truthful robots", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg),
    svc = new MatchingService(db);
  const key = process.env.TEACHER_ACCESS_KEY ?? "";
  try {
    await migrate(db);
    for (const count of [1, 2, 3, 4, 5, 6, 7]) {
      const { code, token } = await svc.create(
        {
          title: "Practice",
          password: "teacher-pass",
          profile: "practice",
          grouping: "attendance",
          treatment: "balanced",
        },
        key,
      );
      await assert.rejects(svc.command(code, token, "start"));
      const students = await Promise.all(
        Array.from({ length: count }, (_, i) =>
          svc.join(code, "Student" + i, "4321"),
        ),
      );
      students[0] = await svc.join(code, "Student0", "4321");
      const readTeacher = async () => {
        const view = await svc.view(code, token, "teacher");
        assert.ok(view.role === "teacher" && view.variant !== "robot");
        return view;
      };
      const waiting = await readTeacher();
      assert.equal(waiting.joined, count);
      assert.deepEqual(waiting.markets, []);
      assert.ok(
        "waitingForGroup" in
          (await svc.view(code, students[0].token, "student")),
      );
      await assert.rejects(svc.command(code, students[0].token, "start"));
      await Promise.all([
        svc.command(code, token, "start"),
        svc.command(code, token, "start"),
      ]);
      await assert.rejects(svc.join(code, "late", "4321"));
      const assigned = await svc.view(code, students[0].token, "student");
      students[0] = await svc.join(code, "Student0", "4321");
      assert.deepEqual(
        await svc.view(code, students[0].token, "student"),
        assigned,
      );
      const started = await readTeacher(),
        groups = Math.ceil(count / 3),
        bots = groups * 3 - count;
      assert.equal(started.joined, count);
      assert.equal(started.capacity, groups * 3);
      assert.equal(started.markets.length, groups);
      assert.equal(new Set(started.markets.map((m) => m.mechanism)).size, 1);
      assert.equal("mechanism" in assigned, false);
      for (const group of started.markets) {
        const expected = group.market === groups ? bots : 0;
        assert.equal(group.bots?.length, expected);
        assert.equal(group.submitted, expected);
      }
      await Promise.all(
        students.map(async (student) => {
          const v = await svc.view(code, student.token, "student");
          assert.ok(
            v.role === "student" &&
              v.variant !== "robot" &&
              !("waitingForGroup" in v),
          );
          assert.ok(!started.markets[v.market - 1].bots?.includes(v.applicant));
          assert.equal(v.bots, undefined);
          await svc.submit(code, student.token, v.truth);
        }),
      );
      const final = await readTeacher();
      assert.equal(final.phase, "finished");
      for (const group of final.markets) {
        assert.ok(group.mechanism !== "all");
        const design = assignRoles(designFor("formal", 3, 3), group.roleOrder);
        assert.ok(group.result?.lottery);
        assert.deepEqual(
          group.result,
          evaluate(group.mechanism, design.truth, design, group.result.lottery),
        );
      }
      const [headers, ...records] = (await svc.export(code, token))
        .trim()
        .split("\r\n")
        .map((row) => row.slice(1, -1).split('","'));
      assert.equal(records.length, groups * 3);
      assert.equal(
        records.filter((row) => row[headers.indexOf("seat_type")] === "robot")
          .length,
        bots,
      );
      assert.equal(
        records.filter((row) => row[headers.indexOf("seat_type")] === "human")
          .length,
        count,
      );
      for (const row of records)
        assert.equal(
          Number(row[headers.indexOf("group_bots")]),
          Number(row[1]) === groups ? bots : 0,
        );
    }
  } finally {
    await pg.close();
  }
});

test("formal attendance fills only the final 150-seat group with truthful robots after a schema upgrade", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg),
    svc = new MatchingService(db);
  const key = process.env.TEACHER_ACCESS_KEY ?? "";
  try {
    await migrate(db);
    const legacy = await svc.create(
      {
        title: "Practice",
        password: "teacher-pass",
        profile: "practice",
        grouping: "attendance",
        treatment: "da",
      },
      key,
    );
    await db.query(
      "UPDATE matching_rooms SET profile='practice' WHERE code=$1",
      [legacy.code],
    );
    await db.query(`ALTER TABLE matching_rooms DROP CONSTRAINT matching_rooms_attendance_modes_check,
      ADD CHECK (arrival_treatment IS NULL OR (arrival_treatment IN ('boston','da','ttc','balanced') AND profile='practice' AND robot_config IS NULL))`);
    await migrate(db);
    await migrate(db);
    const oldView = await svc.view(legacy.code, legacy.token, "teacher");
    assert.ok(
      oldView.variant !== "robot" &&
        oldView.byAttendance &&
        oldView.profile === "practice",
    );

    for (const count of [30, 150, 151]) {
      const { code, token } = await svc.create(
        {
          title: "Attendance",
          password: "teacher-pass",
          profile: "formal",
          grouping: "attendance",
          companyCount: 10,
          treatment: "da",
        },
        key,
      );
      await assert.rejects(svc.command(code, token, "start"));
      const students = [];
      for (let i = 0; i < count; i++)
        students.push(await svc.join(code, "s" + i, "4321"));
      await svc.command(code, token, "start");
      await svc.command(code, token, "start");
      await assert.rejects(svc.join(code, "late", "4321"));
      const started = await svc.view(code, token, "teacher");
      assert.ok(started.role === "teacher" && started.variant !== "robot");
      const groups = Math.ceil(count / 150);
      assert.equal(started.capacity, groups * 150);
      assert.equal(started.joined, count);
      assert.equal(started.markets.length, groups);
      for (const m of started.markets) {
        const expected = m.market === groups ? groups * 150 - count : 0;
        assert.equal(m.bots?.length, expected);
        assert.equal(m.submitted, expected);
      }
      if (count !== 30) continue;
      const humanReports = new Map<number, Ranking>();
      for (const [i, s] of students.entries()) {
        const v = await svc.view(code, s.token, "student");
        assert.ok(
          v.role === "student" &&
            v.variant !== "robot" &&
            !("waitingForGroup" in v),
        );
        const report = [v.truth[0]];
        humanReports.set(v.applicant, report);
        if (i === count - 1) {
          const pending = await svc.view(code, token, "teacher");
          assert.ok(pending.role === "teacher" && pending.variant !== "robot");
          assert.equal(pending.markets[0].submitted, 149);
          assert.equal(pending.markets[0].result, null);
        }
        await svc.submit(code, s.token, report);
      }
      const final = await svc.view(code, token, "teacher");
      assert.ok(
        final.role === "teacher" &&
          final.variant !== "robot" &&
          final.phase === "finished",
      );
      const result = final.markets[0].result;
      assert.ok(result?.lottery);
      const design = assignRoles(
        designFor("formal", 10),
        final.markets[0].roleOrder,
      );
      const reports = design.truth.map(
        (truth, i) => humanReports.get(i + 1) ?? truth,
      );
      assert.deepEqual(result, evaluate("da", reports, design, result.lottery));
      const [header, ...rows] = (await svc.export(code, token))
        .trim()
        .split("\r\n")
        .map((line) => line.slice(1, -1).split('","'));
      assert.equal(rows.length, 150);
      for (const row of rows) {
        const human = humanReports.has(
          Number(row[header.indexOf("applicant")]),
        );
        assert.equal(
          row[header.indexOf("seat_type")],
          human ? "human" : "robot",
        );
        assert.equal(
          row[header.indexOf("reported_length")],
          human ? "1" : "10",
        );
        const id = Number(row[header.indexOf("applicant")]);
        const role = Number(row[header.indexOf("role_id")]);
        assert.equal(role, final.markets[0].roleOrder![id - 1]);
        assert.equal(
          Number(row[header.indexOf("points_A")]),
          design.payoffs[id - 1][0],
        );
        assert.equal(row[header.indexOf("group_bots")], "120");
      }
    }
  } finally {
    await pg.close();
  }
});

test("default live market waits for all 150 distinct reports and persists the draw and every hire", async () => {
  const pg = new PGlite(),
    db = localDatabase(pg),
    svc = new MatchingService(db);
  try {
    await migrate(db);
    const teacher = await svc.create(
      { title: "Formal", password: "teacher-pass", groups: 1, treatment: "da" },
      process.env.TEACHER_ACCESS_KEY ?? "",
    );
    const { code, token } = teacher;
    const seats = [];
    for (let i = 0; i < 150; i++)
      seats.push(await svc.join(code, "ID" + i, "4321"));
    const view = async () => {
      const v = await svc.view(code, token, "teacher");
      assert.ok(v.role === "teacher" && v.variant !== "robot");
      return v;
    };
    assert.equal((await view()).profile, "formal");
    assert.equal((await view()).companyCount, 7);
    assert.equal((await view()).capacity, 150);
    await svc.command(code, token, "start");
    await assert.rejects(svc.submit(code, seats[0].token, []));
    for (const s of seats.slice(0, -1)) {
      const v = await svc.view(code, s.token, "student");
      assert.ok(
        v.role === "student" &&
          v.variant !== "robot" &&
          !("waitingForGroup" in v),
      );
      await svc.submit(code, s.token, v.truth);
    }
    const pending = await view();
    assert.equal(pending.markets[0].submitted, 149);
    assert.equal(pending.markets[0].result, null);
    const last = seats[149],
      personal = await svc.view(code, last.token, "student");
    assert.ok(
      personal.role === "student" &&
        personal.variant !== "robot" &&
        !("waitingForGroup" in personal),
    );
    await Promise.all([
      svc.submit(code, last.token, personal.truth),
      svc.submit(code, last.token, personal.truth),
    ]);
    const final = await view(),
      result = final.markets[0].result;
    assert.equal(final.phase, "finished");
    assert.ok(result?.lottery);
    assert.ok("blocking" in result);
    assert.equal(result.blocking.length, 0);
    const design = assignRoles(FORMAL, final.markets[0].roleOrder);
    assert.deepEqual(
      result,
      evaluate("da", design.truth, design, result.lottery),
    );
    const saved = await svc.view(code, last.token, "student");
    assert.ok(
      saved.role === "student" &&
        saved.variant !== "robot" &&
        !("waitingForGroup" in saved),
    );
    assert.deepEqual(saved.result, result.rows[saved.applicant - 1]);
    const csv = await svc.export(code, token);
    const rows = csv
      .trim()
      .split("\r\n")
      .map((line) => line.slice(1, -1).split('","'));
    assert.equal(rows.length, 151);
    const headers = rows.shift()!;
    assert.equal(rows[0][headers.indexOf("lottery")], result.lottery.join(">"));
    assert.equal(
      rows.filter((r) => r[headers.indexOf("priority_G")] !== "").length,
      1,
    );
    for (const row of rows) {
      assert.equal(row[headers.indexOf("profile")], "formal");
      assert.equal(
        row[headers.indexOf("quotas")],
        "A=12 B=13 C=25 D=25 E=25 F=25 G=25",
      );
    }
  } finally {
    await pg.close();
  }
});

test("a teacher can change grouping as students arrive and start a balanced group count", async () => {
  const pg = new PGlite();
  const db = localDatabase(pg);
  const service = new MatchingService(db);
  try {
    await migrate(db);
    const { code, token } = await service.create(
      {
        title: "Open roster",
        password: "teacher-pass",
        treatment: "da",
        grouping: "attendance",
      },
      process.env.TEACHER_ACCESS_KEY ?? "",
    );
    const configure = (
      by: "size" | "count",
      value: number,
      companyCount?: number,
    ) => service.command(code, token, "configure", { by, value, companyCount });
    const initial = await service.view(code, token, "teacher");
    assert.ok(initial.role === "teacher" && initial.variant !== "robot");
    assert.equal(initial.companyCount, 7);
    await configure("size", 3, 3);
    await assert.rejects(configure("size", 2));
    const students = [];
    for (let i = 0; i < 7; i++)
      students.push(await service.join(code, "S" + i, "1234"));
    await assert.rejects(
      service.command(code, students[0].token, "configure", {
        by: "size",
        value: 7,
      }),
    );
    await configure("count", 3, 10);
    for (const invalid of [0, 1.5, 151])
      await assert.rejects(configure("count", 3, invalid));
    await assert.rejects(
      service.command(code, token, "start", { by: "count", value: 8 }),
    );
    const pending = await service.view(code, token, "teacher");
    assert.ok(pending.role === "teacher" && pending.variant !== "robot");
    assert.deepEqual(pending.grouping, { by: "count", value: 3 });
    assert.equal(pending.companyCount, 10);
    assert.equal(pending.joined, 7);
    await Promise.all([
      service.command(code, token, "start", {
        by: "count",
        value: 3,
        companyCount: 3,
      }),
      service.command(code, token, "start", {
        by: "count",
        value: 3,
        companyCount: 3,
      }),
    ]);
    await assert.rejects(configure("count", 3, 10));
    const started = await service.view(code, token, "teacher");
    assert.ok(started.role === "teacher" && started.variant !== "robot");
    assert.equal(started.groupSize, 3);
    assert.equal(started.companyCount, 3);
    assert.equal(started.profile, "formal");
    assert.equal(started.capacity, 9);
    assert.deepEqual(
      started.markets.map((m) => m.bots?.length),
      [0, 1, 1],
    );
    for (const s of students) await service.submit(code, s.token, ["A"]);
    const final = await service.view(code, token, "teacher");
    assert.ok(final.role === "teacher" && final.variant !== "robot");
    assert.equal(final.phase, "finished");
    const exported = (await service.export(code, token)).trim().split("\r\n");
    assert.equal(exported.length, 10);
  } finally {
    await pg.close();
  }
});

test("legacy fixed rooms can change company count without reassigning seats", async () => {
  const pg = new PGlite();
  const db = localDatabase(pg);
  const service = new MatchingService(db);
  try {
    await migrate(db);
    const { code, token } = await service.create(
      {
        title: "Practice",
        password: "teacher-pass",
        profile: "practice",
        groups: 1,
        treatment: "da",
      },
      process.env.TEACHER_ACCESS_KEY ?? "",
    );
    const students = [];
    for (let i = 0; i < 3; i++)
      students.push(await service.join(code, "S" + i, "1234"));
    const original = await service.view(code, students[0].token, "student");
    await assert.rejects(
      service.command(code, token, "configure", {
        by: "size",
        value: 4,
        companyCount: 2,
      }),
    );
    await service.command(code, token, "configure", {
      by: "size",
      value: 3,
      companyCount: 2,
    });
    await service.command(code, token, "start");
    const current = await service.view(code, students[0].token, "student");
    assert.ok(
      original.role === "student" &&
        "applicant" in original &&
        current.role === "student" &&
        "applicant" in current,
    );
    assert.equal(current.applicant, original.applicant);
    assert.equal(current.market, original.market);
    assert.equal(current.companyCount, 2);
    assert.equal(current.truth.length, 2);
    assert.equal(current.capacity, 3);
    for (const s of students) await service.submit(code, s.token, ["B"]);
    const csv = (await service.export(code, token))
      .trim()
      .split("\r\n")
      .map((line) => line.slice(1, -1).split('","'));
    assert.equal(csv.length, 4);
    assert.ok(
      csv.slice(1).every((row) => row[csv[0].indexOf("company_count")] === "2"),
    );
  } finally {
    await pg.close();
  }
});
