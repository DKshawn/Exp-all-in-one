import { randomUUID } from "node:crypto";
import { JudgmentService } from "../src/experiments/judgment/server/service";
import { studies } from "../src/experiments/judgment/server/core";
import { demoSelection } from "../src/experiments/pgg/demo";
import { EXPERIMENT_CATALOG } from "../src/lib/experiment-catalog";
import {
  SERIES_PRESETS,
  experimentOf,
  presetOf,
  seriesLabel,
  seriesItem,
} from "../src/lib/series-presets";
import type { Experiment } from "../src/lib/server/experiment-registry";
import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { localDatabase, migrate } from "../src/lib/server/database";
import {
  entryFor,
  requireCurrentRoom,
} from "../src/lib/server/experiment-registry";
import { SeriesService } from "../src/lib/server/series";
import { MatchingService } from "../src/experiments/matching/server/service";
import {
  parseSeries,
  seriesHref,
  keepDemoSeries,
  type SeriesChoice,
} from "../src/lib/experiment-series";

const fields = { nickname: true, studentId: true, pin: false };
const password = "teacher-pass";
const key = process.env.TEACHER_ACCESS_KEY ?? "";
const chen: SeriesChoice = {
  experiment: "matching",
  options: { title: "Chen", grouping: "attendance" },
};
const robot: SeriesChoice = {
  experiment: "matching",
  options: { title: "Kojima", variant: "robot", schedule: "short" },
};
const student = { studentId: "1234567", nickname: "Student", pin: "1234567" };
const all: SeriesChoice[] = [
  chen,
  { experiment: "emh", options: { title: "EMH", experiment: "exp1" } },
  {
    experiment: "evolution",
    options: {
      title: "Evolution",
      settings: {
        groups: 1,
        rounds: 3,
        seconds: 20,
        feedbackSeconds: 5,
        mode: "demand",
        total: "1",
        demandStep: "0.1",
      },
    },
  },
  {
    experiment: "pgg",
    options: {
      title: "PGG",
      mode: "practice",
      config: {
        size: 30,
        rounds: 1,
        arms: "AAA",
        window: 8,
        single: false,
        conditional: false,
      },
    },
  },
  {
    experiment: "institutions",
    options: {
      config: { title: "Auction", capacity: 12, rounds: 2, duration: 60 },
    },
  },
  {
    experiment: "judgment",
    options: { title: "Judgment", settings: { studyIds: ["03-01"] } },
  },
];
async function setup(t: test.TestContext) {
  const pg = new PGlite();
  t.after(() => pg.close());
  const db = localDatabase(pg);
  await migrate(db);
  return { db, series: new SeriesService(db) };
}
function create(steps: SeriesChoice[]) {
  return { steps, entryFields: fields, password, requestId: "a".repeat(32) };
}

test("series links preserve duplicates, validate all choices and keep PGG's own play step", () => {
  const ids = parseSeries("pgg,matching,matching");
  assert.deepEqual(ids, ["pgg", "matching", "matching"]);
  for (const invalid of [
    "matching",
    "matching,unknown",
    "matching.chen,matching.chen.extra",
    "matching.robot,matching.exp2",
    "matching.chen,matching.",
    "pgg.constructor,matching",
    "judgment.99-99,emh.exp1",
    "constructor,pgg",
    "pgg,pgg,pgg,pgg,pgg,pgg,pgg",
  ])
    assert.equal(parseSeries(invalid), null);
  const url = new URL(seriesHref(ids!, 0), "https://example.invalid");
  const play = keepDemoSeries("/pgg/demo?step=play", url.searchParams);
  assert.equal(
    play,
    "/pgg/demo?step=play&series=pgg%2Cmatching%2Cmatching&seriesIndex=0",
  );
});

test("every module keeps two independent presets in classroom and demo links", () => {
  assert.deepEqual(
    Object.keys(SERIES_PRESETS.judgment),
    studies.map((s) => s.id),
  );
  for (const experiment of Object.keys(EXPERIMENT_CATALOG) as Experiment[]) {
    const presets = Object.keys(SERIES_PRESETS[experiment]);
    assert.ok(presets.length >= 2);
    for (const [i, preset] of presets.entries()) {
      const item = seriesItem(experiment, preset);
      assert.equal(experimentOf(item), experiment);
      assert.equal(presetOf(item, experiment), preset);
      const sibling = seriesItem(experiment, presets[(i + 1) % presets.length]);
      for (const lang of ["ja", "zh-CN", "en"] as const)
        assert.notEqual(seriesLabel(item, lang), seriesLabel(sibling, lang));
      const plan = [sibling, item, item];
      const teacher = new URL(seriesHref(plan), "https://example.invalid");
      assert.deepEqual(parseSeries(teacher.searchParams.get("series")), plan);
      const demo = new URL(seriesHref(plan, 1), "https://example.invalid");
      assert.equal(demo.pathname, EXPERIMENT_CATALOG[experiment].demoHref);
      const query = demo.searchParams;
      const actual = parseSeries(query.get("series"))!;
      assert.deepEqual(actual, plan);
      assert.equal(
        presetOf(actual[Number(query.get("seriesIndex"))], experiment),
        preset,
      );
      if (experiment === "pgg")
        assert.equal(demoSelection(query).protocol, preset);
    }
  }
});

test("one admission covers six native experiments, with independent sessions, recovery and deletion", async (t) => {
  const { series, db } = await setup(t);
  const sessions = await series.create(create(all), key);
  const first = sessions[0];
  const { code } = first;
  assert.equal(new Set(sessions.map((s) => s.code)).size, 6);
  assert.equal((await series.find(sessions[5].code))?.code, code);
  assert.deepEqual(await entryFor(code, db), {
    experiment: "matching",
    entryFields: fields,
    seriesCode: code,
    judgment: true,
  });
  await assert.rejects(series.create(create(all), key), {
    code: "SERIES_CREATED",
  });
  const joined = await series.join(code, student, fields);
  assert.equal(joined.length, 1);
  const token = joined[0].token;
  const stored = (await db.query("SELECT * FROM lab_series_members")).rows;
  assert.equal(stored.length, 1);
  assert.ok(!JSON.stringify(stored).includes(token));
  assert.deepEqual(await series.progress(code, "teacher", first.token, 0), {
    position: 0,
  });
  await assert.rejects(series.advance(code, 0, token), { status: 401 });
  await assert.rejects(series.progress(code, "student", first.token, -1), {
    status: 401,
  });
  await assert.rejects(
    series.join(code, { ...student, pin: "9999999" }, fields),
    { code: "REENTRY_DENIED" },
  );
  for (let i = 0; i < 5; i++) {
    assert.equal(await series.advance(code, i, first.token), i + 1);
    await assert.rejects(series.advance(code, i, first.token), {
      code: "SERIES_CHANGED",
    });
    const progress = await series.progress(code, "student", token, i);
    assert.equal(progress.position, i + 1);
    assert.ok("session" in progress && progress.session);
    assert.equal(progress.session.code, sessions[i + 1].code);
    assert.notEqual(progress.session.token, sessions[i + 1].token);
    const known = await series.progress(code, "student", token, i + 1);
    assert.ok(!("session" in known && known.session));
  }
  const again = await series.join(
    code,
    { ...student, nickname: undefined },
    fields,
  );
  assert.deepEqual(
    again.map((s) => s.code),
    [code, sessions[5].code],
  );
  await assert.rejects(series.progress(code, "student", token, -1), {
    status: 401,
  });
  const newTeacher = await series.recover(code, password);
  assert.equal(newTeacher.length, 6);
  await assert.rejects(series.progress(code, "teacher", first.token, 5), {
    status: 401,
  });
  assert.equal(
    (await series.progress(code, "teacher", newTeacher[0].token, 5)).position,
    5,
  );
  await series.remove(code, key);
  for (const table of [
    "lab_room_registry",
    "lab_room_series",
    "lab_series_members",
  ])
    assert.equal((await db.query("SELECT * FROM " + table)).rows.length, 0);
});

test("failed settings and late admission roll back, live experiments cannot be skipped", async (t) => {
  const { series, db } = await setup(t);
  await assert.rejects(
    series.create(
      create([chen, { experiment: "pgg", options: { mode: "demo" } }]),
      key,
    ),
  );
  assert.equal(
    (await db.query("SELECT * FROM lab_room_registry")).rows.length,
    0,
  );
  const [first, second] = await series.create(create([chen, robot]), key);
  await db.query("UPDATE matching_rooms SET phase='finished' WHERE code=$1", [
    second.code,
  ]);
  await assert.rejects(series.join(first.code, student, fields), {
    code: "ENTRY_CLOSED",
  });
  assert.deepEqual(
    await new MatchingService(db).attendance(first.code, first.token),
    [],
  );
  await db.query("UPDATE matching_rooms SET phase='running' WHERE code=$1", [
    first.code,
  ]);
  await assert.rejects(series.advance(first.code, 0, first.token), {
    code: "SERIES_RUNNING",
  });
  assert.equal((await series.find(first.code))?.position, 0);
  await db.query("UPDATE matching_rooms SET phase='finished' WHERE code=$1", [
    first.code,
  ]);
  const attempts = await Promise.allSettled([
    series.advance(first.code, 0, first.token),
    series.advance(first.code, 0, first.token),
  ]);
  assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal((await series.find(first.code))?.position, 1);
});

test("a real lesson must end before a teacher can advance, and older rooms are for review only", async (t) => {
  const { db, series } = await setup(t);
  const [first, second] = await series.create(create([all[5], chen]), key);
  await requireCurrentRoom(first.code, db);
  await assert.rejects(requireCurrentRoom(second.code, db), {
    code: "SERIES_INACTIVE",
  });
  const lesson = new JudgmentService(db);
  const room = await lesson.teacherView(first.code, first.token);
  const running = await lesson.command(first.code, first.token, {
    kind: "start",
    requestId: randomUUID(),
    settings: room.settings,
    expectedRevision: room.revision,
  });
  await assert.rejects(series.advance(first.code, 0, first.token), {
    code: "SERIES_RUNNING",
  });
  await lesson.command(first.code, first.token, {
    kind: "end",
    requestId: randomUUID(),
    lessonId: running.lesson!.id,
    expectedRevision: running.revision,
  });
  await series.advance(first.code, 0, first.token);
  await assert.rejects(requireCurrentRoom(first.code, db), {
    code: "SERIES_INACTIVE",
  });
  await requireCurrentRoom(second.code, db);
  assert.equal(
    (await lesson.teacherView(first.code, first.token)).lesson?.status,
    "ended",
  );
});
