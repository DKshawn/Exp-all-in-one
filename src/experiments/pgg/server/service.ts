import { requireNewSeatNickname } from "@/lib/server/errors";
import {
  idHeader,
  isParticipantNo,
  type EntryFields,
} from "@/lib/entry-fields";
import { randomBytes, randomInt } from "node:crypto";
import { defaultAlpha, practiceOthers, validAlpha } from "../allocation";
import {
  database,
  databaseTime,
  type Sql,
  type Database,
} from "@/lib/server/database";
import {
  claimCode,
  requireCurrentRoom,
} from "@/lib/server/experiment-registry";
import {
  newToken,
  digest,
  equal,
  passwordHash,
  passwordMatches,
  prepareSeatPin,
  assertTeacherAccess,
} from "@/lib/server/auth";
import type { RoomSummary } from "@/lib/room-management";
import {
  amount,
  assign,
  check,
  exchange,
  newSeat,
  prepare,
  practice,
  quizAnswers,
  quizCases,
  settle,
  type Mode,
  type Config,
  type Clock,
  type Seat,
  type Row,
  type Vote,
} from "../rules";
import { showConsentForm } from "../consent";

import {
  consentFor,
  integratedProtocol,
  type PairedConfig,
  isPaired,
  minParticipants,
  maxParticipants,
  maxSeats,
  pilotProtocol,
  surveyChoices,
  integratedSizes,
  studySizes,
  studyWindows,
  forecastRounds,
  seniorProtocol,
  professorProtocol,
  professorSizes,
} from "../protocol";
import {
  seniorQuizFor,
  debrief as seniorDebrief,
  integratedDebrief,
} from "./paired-content";
import {
  questionsFor,
  quizOrder,
  type Design,
  startPaired,
  pilotActions,
  pilotRobots,
  preparePaired,
  settlePaired,
  swapPaired,
  reward,
  pilotPaymentPlan,
  pilotReward,
  type SwapRecord,
  type StudyAssignment,
} from "../paired";

import {
  legacyForecastSeconds,
  timingFor,
  validTiming,
  stageSeconds,
  type Timing,
} from "../timing";
import { studyOutcomes } from "../study-outcomes";
import { latestQuizScore, roundProgress } from "./teacher-progress";

async function swaps(tx: Sql, code: string) {
  return (
    await tx.query<{ data: SwapRecord[] }>(
      "SELECT data FROM pgg_swaps WHERE room=$1 ORDER BY round",
      [code],
    )
  ).rows.flatMap((r) => r.data);
}
const unsettled = (c: Clock) =>
  ["forecast", "notice", "open"].includes(c.phase);
type Input = Record<string, unknown>;
type Terms = Record<string, string>;
type RoomConfig = (Config | PairedConfig) & {
  timing?: Timing;
  paymentPlan?: string;
};
function isPairedRoom(
  cfg: RoomConfig,
): cfg is PairedConfig & { timing?: Timing } {
  return isPaired(cfg.protocol);
}
function designOf(config: RoomConfig): Design | undefined {
  if (config.protocol === pilotProtocol) return "pilot";
  if (config.protocol === seniorProtocol)
    return config.pairedRevision === 2 ? "visible" : "legacy";
  if (config.protocol === integratedProtocol)
    return config.pairedRevision === 2 ? "hidden" : "fixed";
}
const revisedRoom = (cfg: RoomConfig) =>
  "pairedRevision" in cfg && cfg.pairedRevision === 2;
const active = (p: Seat) => !p.waiting;
const humanCount = (c: Clock) => (c.activeCount ?? 0) - (c.robotCount ?? 0);
function roomTiming(cfg: RoomConfig, round?: number) {
  // Stored rooms predating revision 2 had a four-minute pre-task.
  return timingFor(
    cfg.protocol,
    isPaired(cfg.protocol) && !revisedRoom(cfg)
      ? { preSeconds: 240, ...cfg.timing }
      : cfg.timing,
    round,
  );
}
type Room = {
  code: string;
  mode: Mode;
  title: string;
  created_at: string;
  config: RoomConfig;
  clock: Clock;
  terms: Terms;
  seed: string;
  allocation: ReturnType<typeof exchange>;
  teacher_hash: string;
  password_hash: string;
};
const approvalFields = [
  "responsible",
  "ethics",
  "payment",
  "contact",
  "retention",
  "withdrawal",
];
function approval(cfg: RoomConfig): Terms {
  let a: Input = {};
  try {
    a =
      JSON.parse(
        (cfg.protocol === integratedProtocol
          ? process.env.PGG_INTEGRATED_APPROVAL_JSON
          : cfg.protocol === seniorProtocol
            ? process.env.PGG_PAIRED_APPROVAL_JSON
            : process.env.PGG_FORMAL_APPROVAL_JSON) ?? "{}",
      ) ?? {};
  } catch {
    /* An incomplete approval cannot open a research room. */
  }
  check(
    a.approved === true &&
      approvalFields.every(
        (k) => typeof a[k] === "string" && (a[k] as string).trim(),
      ),
    "正式実施は承認待ちです。",
    403,
  );
  return Object.fromEntries(approvalFields.map((k) => [k, a[k] as string]));
}
function approved(r: Room) {
  if (r.mode === "formal") {
    const current = approval(r.config);
    check(
      approvalFields.every((k) => current[k] === r.terms[k]),
      "承認内容が変更されました。新しいルームが必要です。",
      403,
    );
  }
}
async function load(tx: Sql, code: string, shared = false) {
  const r = (
    await tx.query<Room>(
      `SELECT * FROM pgg_rooms WHERE code=$1 FOR ${shared ? "SHARE" : "UPDATE"}`,
      [code],
    )
  ).rows[0];
  check(r, "ルームが見つかりません。", 404);
  r.config.alpha ??= defaultAlpha;
  if (isPairedRoom(r.config)) {
    r.config.timing ??= {};
    r.config.timing.forecastSeconds ??= legacyForecastSeconds;
  }
  return r;
}
async function seats(tx: Sql, code: string) {
  return (
    await tx.query<{ profile: Seat }>(
      "SELECT profile FROM pgg_seats WHERE room=$1 ORDER BY id",
      [code],
    )
  ).rows.map((x) => x.profile);
}
async function saveRoster(tx: Sql, code: string, people: Seat[]) {
  await tx.query(
    "UPDATE pgg_seats s SET profile=x.p FROM jsonb_array_elements($2::jsonb) x(p) WHERE room=$1 AND id=(x.p->>'id')::int",
    [code, JSON.stringify(people)],
  );
}
async function insertSeats(
  tx: Sql,
  code: string,
  seats: { profile: Seat; hash: string }[],
) {
  await tx.query(
    "INSERT INTO pgg_seats SELECT $1,(p->'profile'->>'id')::int,p->>'hash',p->'profile' FROM jsonb_array_elements($2::jsonb) AS p",
    [code, JSON.stringify(seats)],
  );
}

async function playRobots(tx: Sql, r: Room, phase: "forecast" | "open") {
  const { round } = r.clock;
  const ids = (
    await tx.query<{ id: number }>(
      "SELECT id FROM pgg_seats WHERE room=$1 AND profile->>'robot'='true' ORDER BY id",
      [r.code],
    )
  ).rows.map((p) => p.id);
  const choices = pilotActions(Number(r.seed), phase, round, ids);
  await tx.query(
    phase === "forecast"
      ? `UPDATE pgg_seats s SET profile=jsonb_set(profile,'{forecast}',jsonb_build_object('round',$2::int,'value',a.value,'elapsed',0))
          FROM jsonb_to_recordset($3::jsonb) AS a(id int,value int) WHERE s.room=$1 AND s.id=a.id`
      : `INSERT INTO pgg_votes(room,round,id,amount,elapsed)
          SELECT $1,$2,a.id,a.value,0 FROM jsonb_to_recordset($3::jsonb) AS a(id int,value int)`,
    [r.code, round, JSON.stringify(choices)],
  );
}
async function history(tx: Sql, code: string) {
  return (
    await tx.query<{ data: Row[] }>(
      "SELECT data FROM pgg_rounds WHERE room=$1 ORDER BY round",
      [code],
    )
  ).rows.flatMap((x) => x.data);
}
async function previous(tx: Sql, code: string, n: number) {
  return (
    (
      await tx.query<{ data: Row[] }>(
        "SELECT data FROM pgg_rounds WHERE room=$1 AND round=$2",
        [code, n],
      )
    ).rows[0]?.data ?? []
  );
}
// Fetch only this seat's settled snapshots, including the former group on a move.
// Never join a past round to the live roster or expose the research IDs.
async function recentFeedback(tx: Sql, code: string, id: number, last: number) {
  if (last < 1) return [];
  const rows = await tx.query<{
    round: number;
    label: string;
    feedback: Row["feedback"];
  }>(
    `SELECT r.round, item->>'label' AS label, item->'feedback' AS feedback
       FROM pgg_rounds r CROSS JOIN LATERAL jsonb_array_elements(r.data) item
      WHERE r.room=$1 AND r.round BETWEEN $2 AND $3 AND (item->>'id')::int=$4
      ORDER BY r.round DESC`,
    [code, Math.max(1, last - 2), last, id],
  );
  return rows.rows.map(({ round, label, feedback }) => ({
    round,
    ...feedback,
    ownLabel: label,
    members: Object.fromEntries(
      Object.entries(feedback.members).sort(([a], [b]) =>
        a.localeCompare(b, "ja"),
      ),
    ),
  }));
}
async function votes(tx: Sql, r: Room) {
  return (
    await tx.query<Vote>(
      "SELECT id,amount,elapsed FROM pgg_votes WHERE room=$1 AND round=$2",
      [r.code, r.clock.round],
    )
  ).rows;
}
async function saveClock(tx: Sql, r: Room) {
  await tx.query("UPDATE pgg_rooms SET clock=$2::jsonb WHERE code=$1", [
    r.code,
    JSON.stringify(r.clock),
  ]);
}
async function advance(
  tx: Sql,
  r: Room,
  now: number,
  missing: boolean,
  time = databaseTime,
) {
  const c = r.clock;
  const config = r.config;
  const design = designOf(config);
  const revised = revisedRoom(config);
  const paired = isPairedRoom(config);
  check(!c.paused && c.phase !== "done", "現在は進行できません。");
  if (c.phase === "lobby") {
    approved(r);
    const all = await seats(tx, r.code);
    if (!revised)
      check(
        all.length === r.config.size && all.every((p) => p.ready && !p.left),
        "全員の同意と準備が必要です。",
      );
    if (paired) {
      if (design === "pilot") {
        const robots = pilotRobots(all, Number(r.seed));
        c.robotCount = robots.length;
        if (robots.length) {
          await insertSeats(
            tx,
            r.code,
            robots.map((profile) => ({ profile, hash: digest(newToken()) })),
          );
          all.push(...robots);
        }
      }
      startPaired(all, Number(r.seed), design, config.alpha);
      if (revised) {
        c.activeCount = all.filter(active).length;
        c.waitingCount = all.filter((p) => p.waiting === "remainder").length;
        c.incompleteCount = all.length - c.activeCount - c.waitingCount;
      }
    } else assign(all, Number(r.seed));
    await saveRoster(tx, r.code, all);
    c.cancellableStart = true;
    c.phase = "countdown";
    now = await time(tx);
  } else if (c.phase === "open") {
    const entries = await votes(tx, r);
    check(
      missing || entries.length === (c.activeCount ?? r.config.size),
      "未回答があります。欠測として締切を選択してください。",
    );
    const all = await seats(tx, r.code);
    const rows = paired
      ? settlePaired(
          all.filter(active),
          entries,
          await history(tx, r.code),
          c.round,
          config.alpha,
        )
      : settle(all, entries, c.round, config.alpha);
    if (paired) await saveRoster(tx, r.code, all);
    await tx.query("INSERT INTO pgg_rounds VALUES($1,$2,$3::jsonb)", [
      r.code,
      c.round,
      JSON.stringify(rows),
    ]);
    c.phase = "feedback";
  } else if (c.phase === "notice") {
    c.phase = "forecast";
  } else if (c.phase === "forecast") {
    c.phase = "open";
  } else if (c.round === r.config.rounds) {
    c.phase = "done";
  } else {
    if (paired && (c.round === 8 || c.round === 16)) {
      const all = await seats(tx, r.code);
      const events = swapPaired(
        all.filter(active),
        await history(tx, r.code),
        c.round + 1,
        Number(r.seed),
        await swaps(tx, r.code),
        design,
      );
      await saveRoster(tx, r.code, all);
      await tx.query("INSERT INTO pgg_swaps VALUES($1,$2,$3::jsonb)", [
        r.code,
        c.round + 1,
        JSON.stringify(events),
      ]);
    } else if (!paired && c.round === 8) {
      const all = await seats(tx, r.code);
      const operator =
        r.mode === "demo"
          ? all.find((seat) => seat.demoArmPreference)
          : undefined;
      r.allocation = exchange(
        all,
        await history(tx, r.code),
        config,
        Number(r.seed),
        operator?.origin !== undefined && operator.demoArmPreference
          ? { group: operator.origin, arm: operator.demoArmPreference }
          : undefined,
      );
      await saveRoster(tx, r.code, all);
      await tx.query(
        "UPDATE pgg_rooms SET allocation=$2::jsonb WHERE code=$1",
        [r.code, JSON.stringify(r.allocation)],
      );
    }
    c.round++;
    c.phase =
      paired && [9, 17].includes(c.round)
        ? "notice"
        : paired && forecastRounds.includes(c.round)
          ? "forecast"
          : "open";
  }
  if (c.robotCount && (c.phase === "forecast" || c.phase === "open"))
    await playRobots(tx, r, c.phase);
  if (c.phase === "forecast") {
    c.opened = now;
    if (r.mode === "demo")
      await tx.query(
        "UPDATE pgg_seats SET profile=jsonb_set(profile,'{forecast}',jsonb_build_object('round',$2::int,'value',(id+$2)%21,'elapsed',0)) WHERE room=$1 AND id<$3 AND profile->>'waiting' IS NULL",
        [r.code, c.round, r.config.size - 1],
      );
  }
  if (c.phase === "open") {
    c.opened = now;
    if (r.mode === "demo")
      await tx.query(
        "INSERT INTO pgg_votes(room,round,id,amount,elapsed) SELECT room,$2,id,(id+$2)%21,0 FROM pgg_seats WHERE room=$1 AND id<$3 AND profile->>'waiting' IS NULL",
        [r.code, c.round, r.config.size - 1],
      );
  }
  if (c.phase !== "countdown") delete c.cancellableStart;
  c.rev++;
  const seconds = stageSeconds(c.phase, roomTiming(config, c.round));
  c.deadline = c.phase === "done" ? null : now + seconds * 1000;
  c.remaining = null;
  await saveClock(tx, r);
}
async function monitor(tx: Sql, r: Room, n: number, roster?: Seat[]) {
  const live =
    (unsettled(r.clock) || r.clock.phase === "countdown") &&
    r.clock.round === n;
  type Member = {
    robot?: true;
    seat: number;
    amount: number | null;
    status: string;
    score: number | null;
  };
  const groups: Member[][] = Array.from(
    { length: n || live ? (r.clock.activeCount ?? r.config.size) / 5 : 0 },
    () => [],
  );
  const conditions: (string | null)[] = [];
  if (live && roster) {
    const submitted = new Map(
      (n ? await votes(tx, r) : []).map((v) => [v.id, v.amount]),
    );
    for (const p of roster) {
      if (p.waiting) continue;
      conditions[p.group!] = p.arm ?? null;
      groups[p.group!].push({
        ...(p.robot ? { robot: true } : {}),
        seat: p.id + 1,
        amount: submitted.get(p.id) ?? null,
        status: submitted.has(p.id)
          ? "active"
          : p.left
            ? "withdrawn"
            : "pending",
        score: null,
      });
    }
  } else if (n) {
    for (const p of await previous(tx, r.code, n)) {
      conditions[p.group] = p.arm;
      groups[p.group].push({
        ...(p.robot ? { robot: true } : {}),
        seat: p.id + 1,
        amount: p.amount,
        status: p.status,
        score: p.feedback.score,
      });
    }
  }
  return {
    round: n,
    settled: !!n && !live,
    groups,
    ...(designOf(r.config) === "fixed" && n >= 9 ? { conditions } : {}),
  };
}
async function counts(tx: Sql, r: Room, now: number) {
  const result = await tx.query<{
    joined: number;
    pending: number;
    touring: number;
    practiced: number;
    reflected: number;
    surveyed: number;
    ready: number;
    submitted: number;
    affected: number;
  }>(
    `SELECT count(*)::int joined,
    count(DISTINCT profile->>'group') FILTER(WHERE v.id IS NULL)::int affected,
    count(*) FILTER(WHERE profile->>'ready'='false' AND profile->>'left'='false')::int pending,
    count(*) FILTER(WHERE profile->>'tourPending'='true' AND profile->>'left'='false')::int touring,
    count(*) FILTER(WHERE profile->>'practiceReviewed'='2' AND profile->>'left'='false')::int practiced,
    count(*) FILTER(WHERE profile->'reflection' IS NOT NULL OR profile->>'left'='true')::int reflected,
    count(*) FILTER(WHERE profile->>'waiting' IS NULL AND (profile->'survey' IS NOT NULL OR profile->>'left'='true'))::int surveyed,
    count(*) FILTER(WHERE profile->>'ready'='true' AND profile->>'left'='false')::int ready,
    count(v.id)::int submitted FROM pgg_seats s
    LEFT JOIN pgg_votes v ON v.room=s.room AND v.id=s.id AND v.round=$2
    WHERE s.room=$1 AND s.profile->>'robot' IS NULL`,
    [r.code, r.clock.round],
  );
  const { practiced, reflected, surveyed, pending, ...base } = result.rows[0];
  const { preStarted, paused, phase } = r.clock;
  const pilotStart =
    revisedRoom(r.config) && phase === "lobby"
      ? {
          pending,
          canStart:
            !paused &&
            base.ready >= minParticipants(r.config.protocol) &&
            (pending === 0 ||
              (r.mode !== "demo" &&
                preStarted !== undefined &&
                now >= preStarted + roomTiming(r.config).preSeconds * 1000)),
        }
      : undefined;
  return {
    ...base,
    withdrawn: base.joined - base.ready - pending,
    pilotStart,
    practiced: designOf(r.config) === "fixed" ? practiced : undefined,
    reflected: revisedRoom(r.config)
      ? surveyed
      : designOf(r.config) === "fixed"
        ? reflected
        : undefined,
  };
}
function needsQuizStart(r: Room, p: Seat) {
  const c = r.clock;
  return (
    isPairedRoom(r.config) &&
    c.phase === "lobby" &&
    c.quizStarted === undefined &&
    c.preStarted === undefined &&
    !c.paused &&
    !p.ready &&
    !p.tourPending
  );
}

// Called under the exclusive room lock. Only the first eligible participant
// starts the shared timer, even if several tours finish at the same time.
async function startQuizIfReady(tx: Sql, r: Room, p: Seat, now: number) {
  const c = r.clock;
  if (!needsQuizStart(r, p)) return;
  // Original five-condition rooms still synchronize after two practice rounds.
  if (
    designOf(r.config) === "fixed" &&
    (p.practiceReviewed < 2 ||
      (await counts(tx, r, now)).practiced !== r.config.size)
  )
    return;
  c.quizStarted = now;
  c.rev++;
  await saveClock(tx, r);
}

async function startPreIfReady(tx: Sql, r: Room, now: number) {
  const c = r.clock;
  if (
    c.phase !== "lobby" ||
    c.quizStarted === undefined ||
    c.preStarted !== undefined ||
    c.paused ||
    now >= c.quizStarted + roomTiming(r.config).quizSeconds * 1000
  )
    return;
  const roster = await seats(tx, r.code);
  const revised = revisedRoom(r.config);
  const participants = revised ? roster.filter((seat) => !seat.left) : roster;
  if (
    participants.length <
      (revised ? minParticipants(r.config.protocol) : r.config.size) ||
    !participants.every((seat) => seat.quiz)
  )
    return;
  c.preStarted = now;
  c.rev++;
  await saveClock(tx, r);
}

function preparationStage(r: Room, p: Seat, now: number) {
  const paired = isPairedRoom(r.config);
  const c = r.clock;
  if ((!paired || designOf(r.config) === "fixed") && p.practiceReviewed < 2)
    return p.practiceRounds.length > p.practiceReviewed
      ? "practiceFeedback"
      : "practice";
  if (p.quiz !== undefined || p.collectiveReview)
    return paired && c.preStarted === undefined ? "waitingPre" : "pre";
  if (paired && c.quizStarted === undefined) return "waitingPractice";
  if (
    paired &&
    c.preStarted === undefined &&
    c.quizStarted !== undefined &&
    now >= c.quizStarted + roomTiming(r.config).quizSeconds * 1000
  )
    return "waitingReview";
  return "quiz";
}

function participantProgress(r: Room, p: Seat, now: number, status?: string) {
  if (p.robot) return { stage: "robot" };
  if (p.left) return { stage: "withdrawn" };
  if (p.waiting) return { stage: p.waiting };
  const c = r.clock;
  if (c.phase === "lobby") {
    if (p.tourPending) return { stage: "tour" };
    if (p.ready) return { stage: "ready" };
    const stage = preparationStage(r, p, now);
    return stage === "practice" || stage === "practiceFeedback"
      ? { stage, practice: p.practiceReviewed + 1 }
      : { stage };
  }
  if (c.phase === "done") {
    if (!c.released && c.round === 24) {
      if (revisedRoom(r.config) && p.survey === undefined)
        return { stage: "survey" };
      if (
        designOf(r.config) === "fixed" &&
        r.mode !== "formal" &&
        p.reflection === undefined
      )
        return { stage: "reflection" };
    }
    return { stage: "finished" };
  }
  return roundProgress(p, c, status);
}

// Only called after the room teacher has authenticated, or for a demo with
// synthetic seats. Keep login fields out of the profile, archive and export.
async function liveMonitor(
  tx: Sql,
  r: Room,
  now: number,
  role: "teacher" | "demo",
) {
  const roster = await seats(tx, r.code);
  const snapshot = await monitor(tx, r, r.clock.round, roster);
  const members = new Map(snapshot.groups.flat().map((p) => [p.seat, p]));
  const ids = new Map<number, string>();
  if (role === "teacher" && r.mode !== "demo") {
    const { rows } = await tx.query<{ id: number; student_id: string }>(
      `SELECT l.id,l.student_id FROM pgg_student_logins l
       JOIN lab_room_registry reg ON reg.code=l.room
       WHERE l.room=$1 AND reg.entry_fields->>'studentId'='true'`,
      [r.code],
    );
    for (const row of rows) {
      const value = row.student_id.trim();
      if (value && !isParticipantNo(value)) ids.set(row.id, value);
    }
  }
  const answers = isPairedRoom(r.config)
    ? seniorQuizFor(r.config.alpha).map((q) => q.correct)
    : quizAnswers(r.config.alpha);
  return {
    ...snapshot,
    progress: roster.map((p) => ({
      seat: p.id + 1,
      ...(role === "teacher" ? { studentId: ids.get(p.id) ?? null } : {}),
      group: p.group === undefined ? null : p.group + 1,
      ...participantProgress(r, p, now, members.get(p.id + 1)?.status),
      quiz: latestQuizScore(p, answers),
    })),
  };
}

class ClockChange {
  constructor(readonly rev: number) {}
}

export class PggService {
  constructor(
    private db: Database,
    private time = databaseTime,
  ) {}
  async create(
    title: string,
    password: string,
    mode: Mode,
    config: RoomConfig,
    entryFields?: EntryFields,
  ) {
    const design = designOf(config);
    const integrated = design === "fixed";
    const revised = revisedRoom(config);
    const paired = isPairedRoom(config);
    check(
      design !== "pilot" || (mode !== "formal" && revised),
      "先輩案 Pilot は予備実験専用です。",
    );
    const terms = mode === "formal" ? approval(config) : {};
    const { alpha = defaultAlpha } = config;
    check(validAlpha(alpha), "限界個人還元率（α）が無効です。");
    check(
      config.timing === undefined ||
        validTiming(config.timing, config.protocol, config.rounds),
      "時間設定が無効です。",
    );
    check(
      paired
        ? (revised
            ? Number.isInteger(config.size) &&
              config.size >= minParticipants(config.protocol) &&
              config.size <=
                (mode === "demo" ? maxSeats : maxParticipants(config.protocol))
            : integrated
              ? (mode === "formal" ? studySizes : integratedSizes).some(
                  (n) => n === config.size,
                )
              : config.size === 100) &&
            config.rounds === 24 &&
            config.single === true &&
            config.conditional === true
        : (!config.protocol || config.protocol === professorProtocol) &&
            professorSizes.some((size) => size === config.size) &&
            (mode !== "formal" || config.size === 150) &&
            Number.isInteger(config.rounds) &&
            config.rounds >= 1 &&
            config.rounds <= 24 &&
            ["ABC", "AAA", "BBB", "CCC"].includes(config.arms) &&
            [6, 8].includes(config.window) &&
            typeof config.single === "boolean" &&
            typeof config.conditional === "boolean",
      "設定が無効です。",
    );
    const timing =
      paired && revised
        ? {
            forecastSeconds: timingFor(config.protocol).forecastSeconds,
            ...config.timing,
          }
        : config.timing;
    const token = newToken();
    const hash = mode === "demo" ? "" : passwordHash(password);
    return this.db.transaction(async (tx) => {
      let code = "";
      if (mode === "demo") {
        code = "D-" + randomBytes(8).toString("hex").toUpperCase();
      } else {
        const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        do {
          code = Array.from(
            { length: 6 },
            () => alphabet[randomInt(alphabet.length)],
          ).join("");
        } while (!(await claimCode(tx, code, "pgg", entryFields)));
      }
      const now = await this.time(tx),
        clock: Clock = {
          phase: "lobby",
          round: 0,
          rev: 0,
          paused: false,
          deadline: null,
          remaining: null,
          opened: 0,
        };
      const seed = randomInt(2 ** 24) * 2 ** 28 + randomInt(2 ** 28);
      await tx.query(
        "INSERT INTO pgg_rooms(code,mode,title,created_at,password_hash,teacher_hash,config,terms,seed,clock) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10::jsonb)",
        [
          code,
          mode,
          title,
          now,
          hash,
          mode === "demo" ? "" : digest(token),
          JSON.stringify({
            ...config,
            alpha,
            timing,
            paymentPlan:
              config.protocol === pilotProtocol ? pilotPaymentPlan : undefined,
          }),
          JSON.stringify(terms),
          seed,
          JSON.stringify(clock),
        ],
      );
      if (mode === "demo") {
        const answers = paired
          ? seniorQuizFor(alpha).map((q) => q.correct)
          : quizAnswers(alpha);
        const bots = Array.from({ length: config.size }, (_, i) => {
          const p = newSeat(
            i,
            now,
            showConsentForm ? consentFor(config.protocol) : null,
          );
          if (i === config.size - 1) {
            p.tourPending = true;
            if (revised) p.quizOrder = quizOrder(seed, i);
          }
          if (paired && i < config.size - 1) {
            if (integrated) {
              for (const round of [1, 2]) {
                practice(p, "practiceRound", { value: i % 21, round }, alpha);
                practice(p, "practiceNext", { round });
              }
            }
            preparePaired(p, "quiz", { quiz: answers }, alpha);
            preparePaired(p, "ready", {
              pre: i % 21,
              curve: Array(11).fill(i % 21),
            });
          } else if (!paired && i < config.size - 1) {
            for (const n of [1, 2]) {
              prepare(
                p,
                "practiceRound",
                { value: i % 21, round: n },
                config,
                mode,
              );
              prepare(p, "practiceNext", { round: n }, config, mode);
            }
            prepare(p, "quiz", { quiz: answers }, config, mode);
            if (!p.ready)
              prepare(
                p,
                "ready",
                { pre: i % 21, curve: Array(11).fill(i % 21) },
                config,
                mode,
              );
          }
          return {
            profile: p,
            hash: i === config.size - 1 ? digest(token) : digest(newToken()),
          };
        });
        await insertSeats(tx, code, bots);
      }
      return { code, token };
    });
  }
  async join(
    code: string,
    input: {
      studentId: string;
      nickname: string;
      pin: string;
      reentryOnly?: boolean;
    },
    agree: string | null = null,
  ) {
    const token = newToken();
    const prior = await this.db.query<{ pin_hash: string }>(
      "SELECT pin_hash FROM pgg_student_logins WHERE room=$1 AND student_id=$2",
      [code, input.studentId],
    );
    const credential = await prepareSeatPin(input.pin, prior.rows[0]?.pin_hash);
    const ok = await this.db.transaction(async (tx) => {
      const r = await load(tx, code);
      check(r.mode !== "demo", "入室できません。", 403);
      const login = (
        await tx.query<{
          now: string;
          joined: number;
          id: number | null;
          pin_hash: string;
          locked_until: string;
          left_room: boolean;
        }>(
          `SELECT (extract(epoch FROM clock_timestamp()) * 1000)::bigint AS now,
            roster.joined,l.id,l.pin_hash,l.locked_until, (s.profile->>'left')::boolean AS left_room
         FROM (SELECT count(*)::int AS joined FROM pgg_seats
               WHERE room=$1 AND profile->>'robot' IS NULL) roster
         LEFT JOIN pgg_student_logins l ON l.room=$1 AND l.student_id=$2
         LEFT JOIN pgg_seats s ON s.room=l.room AND s.id=l.id`,
          [code, input.studentId],
        )
      ).rows[0];
      const now =
        this.time === databaseTime ? Number(login.now) : await this.time(tx);
      if (login.id !== null) {
        check(
          Number(login.locked_until) <= now,
          "1分後に再試行してください。",
          429,
        );
        if (!credential.matches(login.pin_hash)) {
          await tx.query(
            `UPDATE pgg_student_logins SET failures=(failures+1)%5,
            locked_until=CASE WHEN failures>=4 THEN $3::bigint ELSE 0 END WHERE room=$1 AND id=$2`,
            [code, login.id, now + 60000],
          );
          return false;
        }
        check(
          !login.left_room,
          "参加を終了したため再入室できません。",
          403,
          "PARTICIPATION_ENDED",
        );
        await tx.query(
          "UPDATE pgg_student_logins SET failures=0,locked_until=0 WHERE room=$1 AND id=$2",
          [code, login.id],
        );
        await tx.query(
          "UPDATE pgg_seats SET token_hash=$3 WHERE room=$1 AND id=$2",
          [code, login.id, digest(token)],
        );
        return true;
      }
      check(
        r.clock.phase === "lobby",
        "入室受付は終了しました。登録済みの方は同じ名前と暗証番号で入室してください。",
        403,
        "ENTRY_CLOSED",
      );
      approved(r);
      check(
        (!showConsentForm && agree === null) ||
          agree === consentFor(r.config.protocol),
        "現在の説明への同意が必要です。",
      );
      const { joined } = login;
      check(joined < r.config.size, "満室です。", 400, "ROOM_FULL");
      requireNewSeatNickname(input.reentryOnly);
      await tx.query(
        `WITH seat AS (
        INSERT INTO pgg_seats(room,id,token_hash,profile) VALUES($1,$2,$3,$4::jsonb)
        RETURNING room,id
      ) INSERT INTO pgg_student_logins(room,id,student_id,nickname,pin_hash)
        SELECT room,id,$5,$6,$7 FROM seat`,
        [
          code,
          joined,
          digest(token),
          JSON.stringify({
            ...newSeat(joined, now, agree),
            ...(revisedRoom(r.config)
              ? { quizOrder: quizOrder(Number(r.seed), joined) }
              : {}),
            tourPending: true,
          }),
          input.studentId,
          input.nickname,
          credential.forInsert(),
        ],
      );
      return true;
    });
    check(ok, "名前または暗証番号を確認してください。", 403, "REENTRY_DENIED");
    return { code, token };
  }
  private async roster(tx: Sql, code: string, token?: string) {
    const r = await load(tx, code);
    check(
      token && r.mode !== "demo" && equal(digest(token), r.teacher_hash),
      "再入室してください。",
      401,
    );
    return (
      await tx.query<{ id: number; studentId: string; nickname: string }>(
        'SELECT id,student_id AS "studentId",nickname FROM pgg_student_logins WHERE room=$1',
        [code],
      )
    ).rows;
  }
  async attendance(code: string, token?: string) {
    return this.db.transaction((tx) => this.roster(tx, code, token));
  }
  async individualResults(code: string, token?: string) {
    return this.db.transaction(async (tx) => {
      const names = new Map(
        (await this.roster(tx, code, token)).map((p) => [p.id, p]),
      );
      const rows = await history(tx, code);
      return [
        [
          idHeader(names.values().next().value?.studentId),
          "nickname",
          "round",
          "group",
          "status",
          "contribution",
          "score",
        ],
        ...rows
          .filter((row) => !row.robot)
          .map((row) => {
            const person = names.get(row.id);
            return [
              person?.studentId,
              person?.nickname,
              row.round,
              row.group + 1,
              row.status,
              row.amount,
              row.feedback.score,
            ];
          }),
      ];
    });
  }
  async recover(code: string, password: string) {
    return this.db.transaction(async (tx) => {
      const r = await load(tx, code);
      check(
        r.mode !== "demo" && passwordMatches(password, r.password_hash),
        "パスワードを確認してください。",
        403,
      );
      const token = newToken();
      await tx.query("UPDATE pgg_rooms SET teacher_hash=$2 WHERE code=$1", [
        code,
        digest(token),
      ]);
      return { code, token };
    });
  }
  async list(key: string): Promise<RoomSummary[]> {
    assertTeacherAccess(key);
    const { rows } = await this.db.query<
      Pick<Room, "code" | "title" | "created_at" | "clock" | "config"> & {
        count: number;
      }
    >(
      "SELECT code,title,created_at,clock,config,(SELECT count(*)::int FROM pgg_seats WHERE room=code AND profile->>'robot' IS NULL) AS count FROM pgg_rooms WHERE mode<>'demo'",
    );
    return rows.map((r) => ({
      experiment: "pgg",
      code: r.code,
      title: r.title,
      createdAt: Number(r.created_at),
      phase: r.clock.paused
        ? "paused"
        : r.clock.phase === "lobby"
          ? "waiting"
          : r.clock.phase === "done"
            ? "finished"
            : r.clock.phase === "feedback"
              ? "review"
              : "running",
      round: r.clock.round,
      totalRounds: r.config.rounds,
      participantCount: r.count,
      capacity: r.config.size,
      marketCount: Math.floor(
        (r.clock.activeCount ??
          (r.config.protocol === pilotProtocol ? 0 : r.config.size)) / 5,
      ),
      institutions: [],
    }));
  }
  async remove(code: string, key: string) {
    assertTeacherAccess(key);
    await this.db.transaction(async (tx) => {
      const r = await load(tx, code);
      check(r.mode !== "demo", "ルームを確認してください。");
      await tx.query("DELETE FROM pgg_rooms WHERE code=$1", [code]);
      await tx.query(
        "DELETE FROM lab_room_registry WHERE code=$1 AND experiment='pgg'",
        [code],
      );
    });
  }
  async command(
    code: string,
    role: "teacher" | "student",
    token: string | undefined,
    op: string,
    d: Input,
  ) {
    check(token, "再入室してください。", 401);
    let retry: ClockChange | undefined;
    for (;;) {
      const result = await this.execute(code, role, token, op, d, retry);
      if (!(result instanceof ClockChange)) return result;
      // Release the shared lock before taking a write lock. Re-read the clock
      // and credentials so concurrent requests never advance a deadline twice.
      retry = result;
    }
  }
  private async execute(
    code: string,
    role: "teacher" | "student",
    token: string,
    op: string,
    d: Input,
    retry?: ClockChange,
  ) {
    return this.db.transaction(async (tx) => {
      // Hold the clock stable through commit, but serialize only submissions
      // for the same seat. Demos also write the room revision on every answer.
      const submission =
        role === "student" &&
        (op === "vote" || op === "forecast") &&
        !code.startsWith("D-");
      let shared = op === "state" || op === "host" || submission;
      if (retry) {
        // Elect one clock writer per room. A revision predicate alone still
        // queues stale readers for exclusive locks when the deadline passes.
        // Followers wait *before* taking SHARE on the room. Otherwise a
        // stream of readers can prevent the writer from ever advancing it.
        const lock = await tx.query(
          `SELECT code FROM pgg_rooms WHERE code=$1
           AND (clock->>'rev')::int IS NOT DISTINCT FROM $2::int
           AND pg_try_advisory_xact_lock(21435, hashtext($1)) FOR UPDATE`,
          [code, retry.rev],
        );
        shared = lock.rows.length === 0;
        if (shared) {
          await tx.query(
            "SELECT pg_advisory_xact_lock_shared(21435, hashtext($1))",
            [code],
          );
        }
      }
      const r = await load(tx, code, shared),
        c = r.clock,
        cfg = r.config;
      let p: Seat | undefined;
      if (role === "teacher")
        check(
          r.mode !== "demo" && equal(digest(token), r.teacher_hash),
          "再入室してください。",
          401,
        );
      else {
        p = (
          await tx.query<{ profile: Seat }>(
            `SELECT profile FROM pgg_seats WHERE room=$1 AND token_hash=$2${submission ? " FOR NO KEY UPDATE" : ""}`,
            [code, digest(token)],
          )
        ).rows[0]?.profile;
        check(p && !p.left, "再入室してください。", 401);
      }
      const design = designOf(cfg);
      const integrated = design === "fixed";
      const revised = revisedRoom(cfg);
      const paired = isPairedRoom(cfg);
      const debrief = integrated
        ? integratedDebrief(cfg.size)
        : revised && c.activeCount && c.activeCount % 10
          ? seniorDebrief.replace("半数の組では", "一部の組では")
          : seniorDebrief;
      // Protect split-second arrivals from a stale tab after a series switch.
      if (
        r.mode !== "demo" &&
        !shared &&
        c.phase === "lobby" &&
        op !== "export" &&
        op !== "host"
      )
        await requireCurrentRoom(code, tx);
      const initialRevision = c.rev;
      const now = await this.time(tx);
      if (
        shared &&
        ((c.deadline !== null && now >= c.deadline) ||
          (p && !p.waiting && op === "state" && needsQuizStart(r, p)))
      ) {
        return new ClockChange(c.rev);
      }
      // Advance on the persisted schedule even after suspension or an idle server.
      while (c.deadline !== null && now >= c.deadline) {
        await advance(tx, r, c.deadline, true);
      }
      if (p && paired && initialRevision !== c.rev) {
        p = (
          await tx.query<{ profile: Seat }>(
            "SELECT profile FROM pgg_seats WHERE room=$1 AND id=$2",
            [code, p.id],
          )
        ).rows[0].profile;
      }
      const deferPayment =
        cfg.paymentPlan === pilotPaymentPlan &&
        r.mode !== "demo" &&
        (c.phase === "done" || op === "leave") &&
        !!(
          await tx.query(
            `SELECT 1 FROM lab_room_series c JOIN matching_rooms m ON m.code=(c.steps->1->>'code')
        WHERE c.code=$1 AND jsonb_array_length(c.steps)=2 AND m.robot_config->>'paymentPlan'='osf-v1'`,
            [code],
          )
        ).rows.length;
      if (p?.waiting && !c.cancellableStart) {
        check(op === "state" || op === "leave", "待機中です。", 409);
        if (op === "state")
          return {
            waiting: p.waiting,
            phase: c.phase,
            round: c.round,
            serverTime: now / 1000,
            protocol: cfg.protocol,
          };
      }
      // Concurrent polls hold a shared room lock. Only update this seat's
      // presence markers, never overwrite another poll's profile snapshot.
      const presence: Pick<Seat, "seenRound" | "returnRound"> = {};
      if (
        p &&
        paired &&
        c.round &&
        c.phase !== "done" &&
        p.autoFrom &&
        !p.returnRound
      ) {
        presence.returnRound = p.returnRound = c.round + 1;
      }
      if (p && paired && c.phase === "open" && p.seenRound !== c.round) {
        presence.seenRound = p.seenRound = c.round;
      }
      if (p && Object.keys(presence).length) {
        await tx.query(
          "UPDATE pgg_seats SET profile=profile || $3::jsonb WHERE room=$1 AND id=$2",
          [code, p.id, JSON.stringify(presence)],
        );
      }
      // Resume participants who already finished the tour in an older room.
      if (
        !shared &&
        p &&
        paired &&
        c.quizStarted === undefined &&
        (op === "state" || op === "quiz")
      )
        await startQuizIfReady(tx, r, p, now);
      const times = roomTiming(cfg);
      const phaseSeconds = stageSeconds(c.phase, roomTiming(cfg, c.round));
      const prepNow = c.prepPausedAt ?? now;
      const prepDeadline =
        paired && c.phase === "lobby" && c.quizStarted !== undefined
          ? c.preStarted !== undefined
            ? c.preStarted + times.preSeconds * 1000
            : c.quizStarted + times.quizSeconds * 1000
          : null;
      const clock = {
        ...c,
        phaseSeconds,
        deadline: c.deadline === null ? null : c.deadline / 1000,
        remaining:
          c.paused && prepDeadline !== null
            ? Math.max(0, prepDeadline - prepNow) / 1000
            : c.remaining === null
              ? null
              : c.remaining / 1000,
        serverTime: now / 1000,
        ...(prepDeadline === null ? {} : { prepDeadline: prepDeadline / 1000 }),
      };
      if (op === "host") {
        check(role === "teacher", "教員専用です。", 403);
        return {
          ...cfg,
          ...clock,
          deferPayment,
          mode: r.mode,
          ...(paired &&
          c.phase === "lobby" &&
          c.quizStarted !== undefined &&
          c.preStarted === undefined
            ? { solutions: seniorQuizFor(cfg.alpha).map((q) => q.explanation) }
            : {}),
          quizSeconds: paired ? times.quizSeconds : undefined,
          preSeconds: paired ? times.preSeconds : undefined,
          quizElapsed:
            c.quizStarted !== undefined
              ? Math.min(
                  times.quizSeconds,
                  Math.floor((prepNow - c.quizStarted) / 1000),
                )
              : undefined,
          ...(await counts(tx, r, prepNow)),
          monitor: await liveMonitor(tx, r, prepNow, "teacher"),
        };
      }
      if (op === "demoPayments") {
        check(
          r.mode === "demo" &&
            cfg.protocol === pilotProtocol &&
            cfg.paymentPlan === pilotPaymentPlan &&
            c.phase === "done" &&
            c.round === 24 &&
            p,
          "デモの終了後に確認できます。",
          403,
        );
        const data = await history(tx, code);
        const people = (await seats(tx, code)).filter((s) => !s.robot);
        // The dashboard numbers simulated students in seat order, before robot fill.
        return people.map((s) => pilotReward(s, data));
      }
      if (op === "roundResults") {
        check(role === "teacher" || r.mode === "demo", "教員専用です。", 403);
        const n = d.round;
        check(
          typeof n === "number" &&
            Number.isInteger(n) &&
            n >= 1 &&
            n <= c.round - Number(unsettled(c)),
          "未確定の回です。",
        );
        return monitor(tx, r, n);
      }
      if (op === "export") {
        check(role === "teacher" && r.mode !== "demo", "教員専用です。", 403);
        const participants = await seats(tx, code);
        const rounds = await history(tx, code);
        const allocation = paired ? await swaps(tx, code) : r.allocation;
        const versions = new Set(
          participants.filter((p) => !p.robot).map((p) => p.consent),
        );
        return {
          config: {
            ...(paired
              ? {
                  size: cfg.size,
                  rounds: cfg.rounds,
                  single: true,
                  conditional: true,
                  ...(revised
                    ? {
                        pairedRevision: 2,
                        revealDeparture:
                          design === "visible" || design === "pilot",
                        ...(design === "pilot"
                          ? { pilot: true, humanCount: humanCount(c) }
                          : {}),
                        historyDepth: 1,
                      }
                    : {}),
                  ...(integrated
                    ? {
                        studyWindows,
                        historyDepth: 3,
                        pilot: cfg.size < 100,
                        mainExchange: 9,
                      }
                    : {}),
                  forecastRounds,
                  forecastSeconds: times.forecastSeconds,
                  noticeSeconds: times.noticeSeconds,
                  quizSeconds: times.quizSeconds,
                  preSeconds: times.preSeconds,
                }
              : cfg),
            paymentPlan: cfg.paymentPlan,
            alpha: cfg.alpha,
            protocol: cfg.protocol ?? professorProtocol,
            ...clock,
            opened: c.opened / 1000,
            code,
            mode: r.mode,
            seed: Number(r.seed),
            consentVersion:
              versions.size > 1
                ? "mixed"
                : participants.length
                  ? participants[0].consent
                  : showConsentForm
                    ? consentFor(cfg.protocol)
                    : null,
            terms: r.terms,
            prng: "python-random-mt19937-v3",
            countdownSeconds: times.countdownSeconds,
            answerSeconds: times.answerSeconds,
            feedbackSeconds: times.feedbackSeconds,
            timing: cfg.timing,
          },
          participants: participants.map((s) => ({
            ...s,
            ...(paired && !s.robot
              ? { payment: reward(s, rounds, cfg.paymentPlan) }
              : {}),
            ...(s.practiceRounds[0]
              ? {
                  practice: {
                    own: s.practiceRounds[0].own,
                    others: s.practiceRounds[0].others,
                    score: s.practiceRounds[0].score,
                  },
                }
              : {}),
          })),
          allocation,
          ...(integrated
            ? {
                outcomes: studyOutcomes(
                  allocation as StudyAssignment[],
                  rounds,
                  participants,
                  cfg.size,
                ),
              }
            : {}),
          rounds,
        };
      }
      if (op === "releaseDebrief" || op === "collectiveReview") {
        check(
          paired &&
            (role === "teacher" ||
              (op === "collectiveReview" && r.mode === "demo")),
          "教員専用です。",
          403,
        );
        if (op === "releaseDebrief") {
          check(c.phase === "done", "実験終了後に公開できます。");
          if (revised && (await counts(tx, r, now)).reflected !== humanCount(c))
            check(
              d.closeSurvey === true,
              "未回答の参加者がいます。質問票を終了するか確認してください。",
              409,
            );
          c.released = true;
        } else {
          check(
            c.phase === "lobby" &&
              c.preStarted === undefined &&
              c.quizStarted !== undefined &&
              !c.paused &&
              now >= c.quizStarted + times.quizSeconds * 1000,
            "理解問題の制限時間が過ぎてから解説を完了してください。",
          );
          const roster = await seats(tx, code);
          for (const seat of roster)
            if (!seat.quiz) seat.collectiveReview = true;
          c.quizReleased = true;
          c.preStarted = now;
          await saveRoster(tx, code, roster);
        }
        c.rev++;
        await saveClock(tx, r);
        return {};
      }
      if (
        [
          "advance",
          "pause",
          "resume",
          "cancelStart",
          "demoCancelStart",
          "demoSetArm",
          "demoNext",
          "demoSkip",
          "demoPause",
          "demoResume",
          "demoEnd",
        ].includes(op)
      ) {
        check(
          op.startsWith("demo") ? r.mode === "demo" && !!p : role === "teacher",
          "操作権限がありません。",
          403,
        );
        check(
          d.rev === c.rev && c.phase !== "done",
          "画面を更新してください。",
          409,
        );
        if (op === "cancelStart" || op === "demoCancelStart") {
          check(
            c.phase === "countdown" && c.cancellableStart && c.round === 0,
            "開始待ちの間だけ取り消せます。",
            409,
          );
          // Only provisional assignment fields are removed. No answer, consent,
          // withdrawal, login or timer from preparation is rolled back.
          if (c.robotCount && design === "pilot") {
            await tx.query(
              "DELETE FROM pgg_seats WHERE room=$1 AND profile->>'robot'='true' AND NOT EXISTS (SELECT 1 FROM pgg_student_logins l WHERE l.room=$1 AND l.id=pgg_seats.id)",
              [code],
            );
          }
          await tx.query(
            `UPDATE pgg_seats SET profile=profile - ARRAY['group','origin','label','protected','waiting','letters','pregame']::text[] WHERE room=$1`,
            [code],
          );
          delete c.cancellableStart;
          delete c.robotCount;
          delete c.activeCount;
          delete c.waitingCount;
          delete c.incompleteCount;
          c.phase = "lobby";
          c.deadline = c.remaining = null;
          c.paused = false;
          c.rev++;
          await saveClock(tx, r);
        } else if (op === "demoSetArm") {
          check(
            !paired && p && c.round <= 8 && !r.allocation.length,
            "割付は確定しました。",
            409,
          );
          const arm = d.arm;
          check(
            arm === "auto" || arm === "A" || arm === "B" || arm === "C",
            "割付条件を選んでください。",
          );
          if (arm === "auto") delete p.demoArmPreference;
          else p.demoArmPreference = arm;
          await saveRoster(tx, code, [p]);
          c.rev++;
          await saveClock(tx, r);
        } else if (
          ["pause", "resume", "demoPause", "demoResume"].includes(op)
        ) {
          check(
            r.mode === "demo" ||
              c.phase === "countdown" ||
              unsettled(c) ||
              c.phase === "feedback",
            "進行中のみ操作できます。",
          );
          const pause = op === "pause" || op === "demoPause";
          if (pause !== c.paused) {
            if (pause) {
              if (prepDeadline !== null) c.prepPausedAt = now;
              c.remaining =
                c.deadline === null ? null : Math.max(0, c.deadline - now);
              c.deadline = null;
            } else {
              if (c.prepPausedAt !== undefined) {
                const pausedMs = now - c.prepPausedAt;
                if (c.preStarted !== undefined) c.preStarted += pausedMs;
                else if (c.quizStarted !== undefined) c.quizStarted += pausedMs;
                delete c.prepPausedAt;
              }
              if (
                c.remaining !== null &&
                (c.phase === "open" || c.phase === "forecast")
              )
                c.opened = now + c.remaining - phaseSeconds * 1000;
              c.deadline = c.remaining === null ? null : now + c.remaining;
              c.remaining = null;
            }
            c.paused = pause;
          }
          c.rev++;
          await saveClock(tx, r);
        } else if (op === "demoEnd") {
          c.paused = false;
          delete c.prepPausedAt;
          if (c.phase === "open") await advance(tx, r, now, true);
          c.phase = "done";
          c.deadline = c.remaining = null;
          c.rev++;
          await saveClock(tx, r);
        } else {
          if (op === "demoSkip" && p && !p.ready && c.phase === "lobby") {
            delete p.tourPending;
            Object.assign(p, {
              ready: true,
              pre: null,
              curve: null,
              type: "unknown",
              demoSkippedPreparation: true,
            });
            if (paired) {
              p.pre = 10;
              p.curve = Array.from({ length: 11 }, (_, i) => i * 2);
            }
            p.quiz ??= null;
            await saveRoster(tx, code, [p]);
          }
          check(c.phase !== "countdown", "第1回の開始をお待ちください。", 409);
          check(
            !paired || r.mode === "demo" || c.phase === "lobby",
            "サーバーの時計に従って進行します。",
          );
          if (
            !paired &&
            op === "advance" &&
            c.phase === "open" &&
            d.missing === true
          ) {
            const { submitted, affected } = await counts(tx, r, prepNow);
            check(
              d.submitted === submitted && d.affected === affected,
              "未回答の人数が変わりました。もう一度確認してください。",
              409,
            );
          }
          if (revised && c.phase === "lobby") {
            // Admission, withdrawal and pre-task submission take this same room
            // lock. Recheck the roster here even if the clock revision is unchanged.
            const { ready, joined, pilotStart } = await counts(tx, r, prepNow);
            if (role === "teacher" && d.ready !== undefined)
              check(
                d.ready === ready &&
                  (d.joined === undefined || d.joined === joined),
                "完了人数が変わりました。もう一度確認してください。",
                409,
              );
            if (pilotStart) {
              const minimum = minParticipants(cfg.protocol);
              check(
                ready >= minimum,
                `事前課題を終えた参加者が${minimum}人以上必要です。`,
              );
              check(
                pilotStart.canStart,
                "全員が事前課題を提出するか、制限時間が過ぎるまでお待ちください。",
                409,
              );
              if (pilotStart.pending > 0 || d.excludeIncomplete !== undefined)
                check(
                  role === "teacher" &&
                    d.ready === ready &&
                    d.excludeIncomplete === pilotStart.pending,
                  "事前課題の未完了人数をもう一度確認してください。",
                  409,
                );
            }
          }
          await advance(
            tx,
            r,
            now,
            op === "demoSkip" || d.missing === true,
            this.time,
          );
        }
        return {};
      }
      check(p, "参加者専用です。", 403);
      if (op === "state") {
        const last = c.round - Number(unsettled(c));
        const recent = integrated
          ? await recentFeedback(tx, code, p.id, last)
          : undefined;
        const prior =
          integrated || last < 1 ? [] : await previous(tx, code, last);
        const row = prior.find((x) => x.id === p.id);
        const feedback = row?.letters
          ? {
              ...row.feedback,
              ownLabel: "あなた",
              members: Object.fromEntries(
                prior
                  .filter((x) => x.group === row.group)
                  .map(
                    (x) =>
                      [
                        x.id === row.id ? "あなた" : row.letters![x.id],
                        x.amount,
                      ] as const,
                  )
                  .sort(([a], [b]) => a.localeCompare(b)),
              ),
            }
          : row
            ? { ...row.feedback, ownLabel: row.label }
            : null;
        // The first chart needs the group's aliases, never live votes or seat order.
        const openingLabels =
          c.phase === "open" && c.round === 1
            ? revised
              ? ["あなた", "A", "B", "C", "D"]
              : (
                  await tx.query<{ label: string }>(
                    `SELECT profile->>'label' AS label FROM pgg_seats
                WHERE room=$1 AND profile->>'group'=$2 ORDER BY label`,
                    [code, String(p.group)],
                  )
                ).rows.map(({ label }) => label)
            : undefined;
        const reflect =
          c.phase === "done" &&
          c.round === 24 &&
          !c.released &&
          (revised
            ? p.survey === undefined
            : integrated && r.mode !== "formal" && p.reflection === undefined);
        const pairedChange =
          paired &&
          studyWindows.some(({ exchange }) => c.round === exchange) &&
          (!integrated || p.arm !== "C");
        const assignment = r.allocation.find(
          ({ X, Y }) => X === p.origin || Y === p.origin,
        );
        const vote = (
          await tx.query<{ amount: number }>(
            "SELECT amount FROM pgg_votes WHERE room=$1 AND round=$2 AND id=$3",
            [code, c.round, p.id],
          )
        ).rows[0];
        return {
          ...clock,
          deferPayment,
          paymentPlan: cfg.paymentPlan,
          alpha: cfg.alpha,
          protocol: cfg.protocol ?? professorProtocol,
          ...(prepDeadline === null
            ? {}
            : c.preStarted === undefined
              ? { quizSeconds: times.quizSeconds }
              : { preSeconds: times.preSeconds }),
          ...(integrated ? { recent, reflect } : {}),
          ...(revised
            ? {
                pairedRevision: 2,
                reflect,
                ...(p.exchangeDisplay?.round === c.round && unsettled(c)
                  ? { exchangeDisplay: p.exchangeDisplay }
                  : {}),
              }
            : {}),
          ...(paired
            ? {
                ...(c.phase === "notice" || c.phase === "forecast"
                  ? { membersChanged: pairedChange }
                  : {}),
                forecastValue:
                  p.forecast?.round === c.round ? p.forecast.value : null,
                automatic:
                  !!p.autoFrom &&
                  c.round >= p.autoFrom &&
                  (!p.returnRound || c.round < p.returnRound),
                ...(c.phase === "done" &&
                !reflect &&
                !deferPayment &&
                (r.mode === "demo" || c.released)
                  ? {
                      payment: reward(
                        p,
                        await history(tx, code),
                        cfg.paymentPlan,
                      ),
                      debrief,
                    }
                  : {}),
              }
            : {}),
          rounds: cfg.rounds,
          single: cfg.single,
          conditional: cfg.conditional,
          ready: p.ready,
          submitted: !!vote,
          submittedValue: vote?.amount,
          ...(openingLabels
            ? {
                openingGroup: {
                  labels: openingLabels,
                  ownLabel: revised ? "あなた" : p.label,
                },
              }
            : {}),
          showRegroupNotice:
            c.phase === "open" &&
            (paired
              ? pairedChange
              : c.round === 9 && !!assignment?.movers.length),
          feedback: recent?.[0] ?? feedback,
          previous: last,
          ...(r.mode === "demo"
            ? {
                demoArm: assignment?.arm ?? p.demoArmPreference ?? "auto",
                demoGroupChanged: !!assignment?.movers.length,
                counts: await counts(tx, r, prepNow),
                monitor:
                  d.monitor === true
                    ? await liveMonitor(tx, r, prepNow, "demo")
                    : undefined,
              }
            : {}),
          ...(p.tourPending && c.phase === "lobby"
            ? {
                stage: "tour",
                timing: cfg.timing,
                mode: r.mode,
              }
            : !p.ready && c.phase === "lobby"
              ? {
                  stage: preparationStage(r, p, prepNow),
                  practiceRounds: p.practiceRounds,
                  practiceTotal: 2,
                  practiceRound: p.practiceReviewed + 1,
                  practiceOthers,
                  ...(paired
                    ? {
                        questions: questionsFor(p, cfg.alpha),
                      }
                    : { quizCases }),
                }
              : {}),
        };
      }
      if (op === "personalHistory") {
        const after = d.after ?? 0;
        check(
          typeof after === "number" &&
            Number.isInteger(after) &&
            after >= 0 &&
            after <= cfg.rounds,
          "ラウンドが無効です。",
        );
        return (await history(tx, code))
          .filter((x) => x.id === p.id && x.round > after)
          .map((x) => ({
            round: x.round,
            own: x.amount,
            score: x.feedback.score,
          }));
      }
      if (op === "survey") {
        check(
          revised &&
            c.phase === "done" &&
            c.round === 24 &&
            !c.released &&
            p.survey === undefined,
          "回答は終了しました。",
        );
        if (d.skip === true) p.survey = null;
        else {
          const validText = (v: unknown): v is string =>
            typeof v === "string" && v.length <= 1000;
          check(
            typeof d.selection === "string" &&
              surveyChoices.some((x) => x === d.selection) &&
              validText(d.explanation) &&
              validText(d.change),
            "選択肢と記述内容を確認してください。",
          );
          p.survey = {
            selection: d.selection,
            explanation: d.explanation.trim(),
            change: d.change.trim(),
          };
        }
        await saveRoster(tx, code, [p]);
        return {};
      }
      if (op === "reflection") {
        check(
          integrated &&
            r.mode !== "formal" &&
            c.phase === "done" &&
            c.round === 24 &&
            !c.released &&
            p.reflection === undefined,
          "回答は終了しました。",
        );
        const valid = (v: unknown): v is string =>
          typeof v === "string" &&
          ["higher", "lower", "mixed", "unchanged", "uncertain"].includes(v);
        if (d.skip === true) p.reflection = null;
        else {
          check(
            valid(d.first) && valid(d.second),
            "各回の回答を選んでください。",
          );
          p.reflection = { first: d.first, second: d.second };
        }
        await saveRoster(tx, code, [p]);
        return {};
      }
      if (op === "leave") {
        if (paired) p.leftAfter = c.round - Number(unsettled(c));
        p.left = true;
        await saveRoster(tx, code, [p]);
        if (revised) await startPreIfReady(tx, r, now);
        return paired && !deferPayment
          ? {
              payment: reward(p, await history(tx, code), cfg.paymentPlan),
              ...((!integrated && !revised) || c.released ? { debrief } : {}),
            }
          : {};
      }
      check(!c.paused, "一時停止中です。");
      if (op === "finishTour") {
        check(c.phase === "lobby", "準備は終了しました。");
        if (!p.tourPending) return {};
        delete p.tourPending;
        await saveRoster(tx, code, [p]);
        await startQuizIfReady(tx, r, p, now);
        return {};
      }
      check(!p.tourPending, "先に実験説明を確認してください。");
      if (op === "forecast") {
        check(
          paired &&
            c.phase === "forecast" &&
            d.round === c.round &&
            p.ready &&
            typeof d.value === "number" &&
            Number.isFinite(d.value) &&
            d.value >= 0 &&
            d.value <= 20,
          "予想を受け付けていません。",
          409,
        );
        check(p.forecast?.round !== c.round, "送信済みです。", 409);
        p.forecast = {
          round: c.round,
          value: d.value,
          elapsed: (now - c.opened) / 1000,
        };
        await saveRoster(tx, code, [p]);
      } else if (op === "vote") {
        check(
          !paired ||
            !p.autoFrom ||
            c.round < p.autoFrom ||
            (p.returnRound && c.round >= p.returnRound),
          "次の回から入力できます。",
          409,
        );
        check(
          c.phase === "open" && d.round === c.round && p.ready,
          "このラウンドは受付していません。",
          409,
        );
        check(amount(d.value), "0〜20の整数を選んでください。");
        const result = await tx.query(
          "INSERT INTO pgg_votes VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id",
          [code, c.round, p.id, d.value, (now - c.opened) / 1000],
        );
        check(result.rows.length, "送信済みです。", 409);
      } else {
        check(c.phase === "lobby", "準備は終了しました。");
        if (paired) {
          if (integrated && (op === "practiceNext" || op === "practiceRound")) {
            check(c.quizStarted === undefined, "練習は終了しました。");
            practice(p, op, d, cfg.alpha);
            await saveRoster(tx, code, [p]);
            if (p.practiceReviewed === 2) await startQuizIfReady(tx, r, p, now);
            return {};
          }
          if (integrated)
            check(p.practiceReviewed === 2, "練習を完了してください。");
          check(
            c.quizStarted !== undefined,
            "全員の練習終了をお待ちください。",
          );
          // New arrivals during the pre-task still answer the quiz. Their
          // answers do not restart either clock or count as a class review.
          if (op === "quiz")
            check(
              !p.collectiveReview &&
                (c.preStarted !== undefined ||
                  now < c.quizStarted + times.quizSeconds * 1000),
              "全体解説をお待ちください。",
            );
          if (op === "ready") {
            check(
              c.preStarted !== undefined,
              "事前課題の開始をお待ちください。",
            );
            p.preSubmittedAt = now;
            p.preLate = now >= c.preStarted + times.preSeconds * 1000;
          }
          const result = preparePaired(p, op, d, cfg.alpha);
          await saveRoster(tx, code, [p]);
          if (op === "quiz" && p.quiz) await startPreIfReady(tx, r, now);
          return result ?? {};
        }
        prepare(p, op, d, cfg, r.mode);
        await saveRoster(tx, code, [p]);
      }
      if (r.mode === "demo") {
        c.rev++;
        await saveClock(tx, r);
      }
      return {};
    });
  }
}
export const pggService = async () => new PggService(await database());
