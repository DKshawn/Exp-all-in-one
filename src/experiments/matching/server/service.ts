import { launchMs, resumeClock, type Controls, type Guard } from "../control";
import type { EntryFields } from "@/lib/entry-fields";
import { robotBank } from "./robot-bank";
import { randomInt } from "node:crypto";
import {
  CONDITIONS,
  applicantStudy,
  ORDERS,
  defaultStudy,
  methodFor,
  studyCsv,
  studyMatrix,
  studyGroupDesign,
  studentRecord,
  type Study,
  type StudyExportGroup,
  type History,
} from "../study";
import { gradeStudyRound } from "../engine";
import {
  changeClock,
  expired,
  MAX_ROUND_SECONDS,
  openRound,
  type ClockCommand,
} from "../round-clock";
import { MATCHING_VARIANT_LABELS } from "../variant-labels";
import { resultsCsv, type ExportSeat } from "../export";
import {
  applicantCompanies,
  fullInformation,
  type InformationLevel,
} from "../information";
import { database, type Database, type Sql } from "@/lib/server/database";
import {
  claimCode,
  requireCurrentRoom,
} from "@/lib/server/experiment-registry";
import {
  assertTeacherAccess,
  digest,
  equal,
  newToken,
  passwordHash,
  passwordMatches,
  prepareSeatPin,
} from "@/lib/server/auth";
import { AuctionError, requireNewSeatNickname } from "@/lib/server/errors";
import type { RoomSession } from "@/lib/room-session";
import type { RoomSummary } from "@/lib/room-management";
import { evaluate, evaluateAll, MECHANISMS, type Ranking } from "../engine";
import {
  type AttendanceEntry,
  type ApplicantView,
  maxMarkets,
  resolveRoomMechanism,
  type Treatment,
  type Phase,
  type Market,
  type View,
} from "../model";

import {
  drawPermutation,
  DEFAULT_COMPANY_COUNT,
  designFor,
  drawLottery,
  isRanking,
  validMarketSize,
  defaultGroupSize,
  type Profile,
} from "../design";

import {
  assignParticipantPlan,
  extraRounds,
  getScheduleCounts,
  type FormatOrder,
} from "../robot/bank";
import {
  isV3Run,
  hasCompletedDecisions,
  computeFinalSummary,
  quizProgress,
  newRun,
  periodEntryStage,
  normalizeRobotConfig,
  participantState,
  studentPresentation,
  ProtocolError,
  transition,
  type ParticipantState,
  type Progress,
  type RobotConfig,
  type RobotEvent,
  type Run,
  type Stage,
} from "../robot/protocol";
import { classroomRobotCsv } from "./legacy-robot/export";
import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";

import {
  planGrouping,
  studentsInGroup,
  validGrouping,
  type Grouping,
  type GroupingUpdate,
} from "../grouping";

type RobotRoomSettings = Partial<RobotConfig>;

type RoomSettings = { title: string; password: string } & (
  | ({
      variant?: "chen";
      profile?: Profile;
      groupSize?: number;
      companyCount?: number;
      treatment?: Treatment;
      protocol?: "three-round";
    } & ({ groups: number } | { grouping: "attendance" }))
  | ({ variant: "robot" } & RobotRoomSettings)
);

type Room = {
  controls: Controls | null;
  settings_revision: number;
  chen_study: Study | null;
  information_level: InformationLevel;
  requested_groups: number | null;
  group_size: number | null;
  company_count: number | null;
  arrival_treatment: Treatment | null;
  robot_config: RobotConfig | null;
  profile: Profile;
  code: string;
  title: string;
  capacity: number;
  joined: number;
  phase: Phase;
  settled: number;
  created_at: string;
  password_hash: string;
  teacher_hash: string;
};
type Seat = {
  fit_seed: number | null;
  chen_history: History;
  round_outcomes: ApplicantView["roundOutcomes"];
  role_order: number[] | null;
  published_lottery: number[] | null;
  bots: number[];
  market: number;
  applicant: number;
  nickname: string | null;
  pin_hash: string | null;
  report: Ranking | null;
  mechanism: Market["mechanism"];
  result: ApplicantView["result"];
};

async function recordRobotReports(tx: Sql, code: string, method: string) {
  await tx.query(
    `UPDATE matching_applicants SET submitted_at=now(),chen_history=chen_history || jsonb_build_object($2::text,jsonb_build_object('report',report,'submittedAt',now())) WHERE room=$1 AND is_bot`,
    [code, method],
  );
}

// Called with the room locked by the last group or by the deadline handler.
async function advanceStudy(tx: Sql, r: Room, study: Study, now: number) {
  if (study.round === 3) {
    await tx.query(
      "UPDATE matching_rooms SET phase='finished',settled=capacity/group_size WHERE code=$1",
      [r.code],
    );
    r.phase = "finished";
    return;
  }
  const next = openRound({ ...study, round: study.round + 1 }, now);
  await tx.query(
    "UPDATE matching_applicants SET report=NULL,submitted_at=NULL WHERE room=$1 AND NOT is_bot",
    [r.code],
  );
  await recordRobotReports(tx, r.code, methodFor(next));
  await tx.query(
    "UPDATE matching_rooms SET chen_study=$2::jsonb WHERE code=$1",
    [r.code, JSON.stringify(next)],
  );
  r.chen_study = next;
}

// Deadlines survive disconnections and server restarts. Only unfinished
// markets are graded. Store substitutions in history, never as human reports.
async function settleExpired(tx: Sql, r: Room, now: number) {
  while (
    r.controls?.pausedAt === undefined &&
    r.phase === "running" &&
    r.chen_study &&
    expired(r.chen_study, now)
  ) {
    const study = r.chen_study;
    const method = methodFor(study);
    const autoFill = study.forced ? "teacher_forced" : "timeout";
    const { rows } = await tx.query<{
      market: number;
      fit_seed: number | null;
      role_order: number[];
      published_lottery: number[];
      reports: (Ranking | null)[];
    }>(
      `SELECT m.market,m.fit_seed,m.role_order,m.published_lottery,
        jsonb_agg(a.report ORDER BY a.applicant) AS reports
       FROM matching_markets m JOIN matching_applicants a USING(room,market)
       WHERE m.room=$1 AND m.market>0 AND NOT (m.chen_grades ? $2::text)
       GROUP BY m.room,m.market`,
      [r.code, method],
    );
    const base = roomDesign(r);
    const missing: { market: number; applicant: number; report: Ranking }[] =
      [];
    const results = rows.map((g) => {
      const design = studyGroupDesign(base, study, g.fit_seed, g.role_order);
      const grade = gradeStudyRound(
        method,
        g.reports,
        design,
        g.published_lottery,
        autoFill,
      );
      grade.rows.forEach((row, i) => {
        if (row.autoFill)
          missing.push({
            market: g.market,
            applicant: i + 1,
            report: row.report,
          });
      });
      return { market: g.market, grade };
    });
    await tx.query(
      `UPDATE matching_applicants a SET chen_history=a.chen_history ||
        jsonb_build_object($2::text,jsonb_build_object('report',s.report,'submittedAt',null,'autoFill',$3::text))
       FROM jsonb_to_recordset($4::jsonb) AS s(market int, applicant int, report jsonb)
       WHERE a.room=$1 AND a.market=s.market AND a.applicant=s.applicant AND NOT a.is_bot AND a.report IS NULL`,
      [r.code, method, autoFill, JSON.stringify(missing)],
    );
    await tx.query(
      `UPDATE matching_markets m SET chen_grades=m.chen_grades || jsonb_build_object($2::text,s.grade)
       FROM jsonb_to_recordset($3::jsonb) AS s(market int, grade jsonb)
       WHERE m.room=$1 AND m.market=s.market`,
      [r.code, method, JSON.stringify(results)],
    );
    await advanceStudy(tx, r, study, study.deadlineAt!);
  }
}
function shuffle<T>(items: T[]) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
async function insertMarkets(
  tx: Sql,
  code: string,
  groups: number,
  treatment: Treatment,
) {
  await tx.query(
    "INSERT INTO matching_markets(room,market,mechanism) SELECT $1,n,$3 FROM generate_series(1,$2::int) AS g(n)",
    [code, groups, resolveRoomMechanism(treatment)],
  );
}

async function groupArrivals(
  tx: Sql,
  code: string,
  joined: number,
  treatment: Treatment,
  size: number,
  setting: Grouping,
  groups: number,
) {
  const capacity = groups * size;
  const students = shuffle(Array.from({ length: joined }, (_, i) => i + 1));
  const order: number[] = [];
  let offset = 0,
    nextBot = joined + 1;
  for (let i = 0; i < groups; i++) {
    const count = studentsInGroup(joined, setting, groups, i);
    const seats = students.slice(offset, offset + count);
    offset += count;
    while (seats.length < size) seats.push(nextBot++);
    order.push(...shuffle(seats));
  }
  if (capacity > joined) {
    await tx.query(
      "INSERT INTO matching_applicants(room,market,applicant,admission_order,is_bot) SELECT $1,0,n,n,true FROM generate_series($2::int,$3::int) AS n",
      [code, joined + 1, capacity],
    );
  }
  await insertMarkets(tx, code, groups, treatment);
  // Move waiting-room credentials to the shuffled seats.
  await tx.query(
    `UPDATE matching_applicants AS a SET market=(s.n-1)/$3::int+1,applicant=(s.n-1)%$3::int+1
    FROM unnest($2::int[]) WITH ORDINALITY AS s(arrival,n)
    WHERE a.room=$1 AND a.market=0 AND a.admission_order=s.arrival`,
    [code, order, size],
  );
  await tx.query("DELETE FROM matching_markets WHERE room=$1 AND market=0", [
    code,
  ]);
  return capacity;
}
async function room(tx: Sql, code: string, lock: boolean | "submit" = false) {
  // Submissions may overlap. Teacher actions, re-entry and expiration still
  // take FOR UPDATE and cannot change the clock or seats under a submission.
  const clause =
    lock === "submit" ? " FOR KEY SHARE" : lock ? " FOR UPDATE" : "";
  const { rows } = await tx.query<Room>(
    `SELECT * FROM matching_rooms WHERE code=$1${clause}`,
    [code],
  );
  if (!rows[0]) throw new AuctionError("ルームが見つかりません。", 404);
  return rows[0];
}
function roomDesign(r: Room, profile = r.profile) {
  return designFor(
    profile,
    r.company_count ?? (r.profile === "practice" ? 3 : DEFAULT_COMPANY_COUNT),
    r.group_size ?? defaultGroupSize(r.profile),
  );
}
function roomGrouping(r: Room): Grouping {
  return r.requested_groups == null
    ? { by: "size", value: r.group_size ?? defaultGroupSize(r.profile) }
    : { by: "count", value: r.requested_groups };
}
function requireTeacher(r: Room, token?: string) {
  if (!token || !equal(digest(token), r.teacher_hash))
    throw new AuctionError("教員として再入室してください。", 401);
}
async function applicant(
  tx: Sql,
  code: string,
  token?: string,
  mode: "read" | "results" | "submit" = "read",
) {
  const { rows } = await tx.query<Seat>(
    `SELECT a.market,a.applicant,a.report,a.chen_history,m.mechanism,m.role_order,m.published_lottery,m.fit_seed,
      CASE WHEN $3::boolean THEN (SELECT jsonb_object_agg(key, value->'rows'->(a.applicant-1)) FROM jsonb_each(m.chen_grades)) END AS round_outcomes,
      ARRAY(SELECT b.applicant FROM matching_applicants b WHERE b.room=a.room AND b.market=a.market AND b.is_bot ORDER BY b.applicant) AS bots,m.result->'rows'->(a.applicant-1) AS result
    FROM matching_applicants a JOIN matching_markets m USING(room,market) WHERE a.room=$1 AND a.token_hash=$2${mode === "submit" ? " FOR NO KEY UPDATE OF a" : ""}`,
    [code, digest(token ?? ""), mode === "results"],
  );
  if (!rows[0]) throw new AuctionError("もう一度入室してください。", 401);
  return rows[0];
}

// Lock only after saving the individual report. Check for missing reports in
// a separate statement so READ COMMITTED sees the preceding writer's commit.
async function lockGroupForGrading(tx: Sql, code: string, market: number) {
  await tx.query(
    "SELECT market FROM matching_markets WHERE room=$1 AND market=$2 FOR NO KEY UPDATE",
    [code, market],
  );
}

function retiredIntroEvent(run: Run): RobotEvent | null {
  if (run.kp) return null;
  if (run.stage === "block_intro") return { type: "start_block" };
  if (run.stage === "rules_p1" && periodEntryStage(run, 1) === "decision")
    return { type: "read_p1" };
  if (run.stage === "intro_cutoff") return { type: "start_activity" };
  return null;
}

// Polling reads the small public view. The replayable history stays server-side.
async function saveRun(
  tx: Sql,
  code: string,
  market: number,
  run: Run,
  firm = 1,
) {
  const view = participantState(robotBank, run);
  await tx.query(
    "UPDATE matching_applicants SET robot_state=$3::jsonb,robot_view=$4::jsonb WHERE room=$1 AND market=$2 AND applicant=$5",
    [code, market, JSON.stringify(run), JSON.stringify(view), firm],
  );
  return view;
}
export class MatchingService {
  constructor(
    private db: Database,
    private now: () => number = Date.now,
  ) {}

  private async currentRoom(
    code: string,
    token: string | undefined,
    role: RoomSession,
  ) {
    let initial = await room(this.db, code);
    if (
      initial.controls?.startsAt !== undefined &&
      this.now() >= initial.controls.startsAt
    ) {
      await this.command(
        code,
        token,
        "activate",
        undefined,
        undefined,
        undefined,
        role,
      );
      initial = await room(this.db, code);
    }
    if (initial.controls?.pausedAt !== undefined) return initial;
    if (
      initial.phase !== "running" ||
      !initial.chen_study ||
      !expired(initial.chen_study, this.now())
    )
      return initial;
    return this.db.transaction(async (tx) => {
      const r = await room(tx, code, true);
      if (role === "teacher") requireTeacher(r, token);
      else await applicant(tx, code, token);
      await settleExpired(tx, r, this.now());
      return r;
    });
  }

  async clock(code: string, token: string | undefined, command: ClockCommand) {
    await this.db.transaction(async (tx) => {
      const r = await room(tx, code, true);
      requireTeacher(r, token);
      const now = this.now();
      await requireCurrentRoom(code, tx);
      if (
        r.controls?.pausedAt !== undefined ||
        !r.chen_study ||
        r.phase !== "running"
      )
        throw new AuctionError("現在は操作できません。", 409);
      if (expired(r.chen_study, now)) return settleExpired(tx, r, now);
      const next = changeClock(r.chen_study, command, now);
      if (next !== r.chen_study)
        await tx.query(
          "UPDATE matching_rooms SET chen_study=$2::jsonb WHERE code=$1",
          [code, JSON.stringify(next)],
        );
    });
  }
  async create(settings: RoomSettings, key: string, entryFields?: EntryFields) {
    assertTeacherAccess(key);
    const groupSize =
      settings.variant === "robot"
        ? null
        : (settings.groupSize ??
          defaultGroupSize(settings.profile ?? "formal"));
    let capacity = 0;
    let companyCount: number | null = null;
    const byAttendance =
      "grouping" in settings && settings.grouping === "attendance";
    let robotConfig: Room["robot_config"] = null;
    if (settings.variant === "robot") {
      if (
        settings.baseYenPerPoint !== undefined &&
        (!Number.isInteger(settings.baseYenPerPoint) ||
          settings.baseYenPerPoint < 1 ||
          settings.baseYenPerPoint > 1000)
      ) {
        throw new AuctionError("換算レートを確認してください。");
      }
      if (
        settings.softPromptSec !== undefined &&
        settings.softPromptSec !== null &&
        (!Number.isInteger(settings.softPromptSec) ||
          settings.softPromptSec < 10 ||
          settings.softPromptSec > 600)
      ) {
        throw new AuctionError("促し表示の時間を確認してください。");
      }
      robotConfig = normalizeRobotConfig({
        ...settings,
        balancedQuestionOrder: true,
        practiceVersion: 2,
        thresholdDesign: true,
        practiceFirst: true,
      });
    } else {
      const { treatment = "all" } = settings;
      const groups = "groups" in settings ? settings.groups : 0;
      companyCount =
        settings.companyCount ??
        (settings.profile === "practice" ? 3 : DEFAULT_COMPANY_COUNT);
      if (groupSize === null || !validMarketSize(groupSize, companyCount))
        throw new AuctionError("応募者数と企業数を確認してください。");
      // Older clients can still request the three-seat defaults by name.
      if (
        (settings.profile === "practice" &&
          (groupSize !== 3 || companyCount !== 3)) ||
        (!byAttendance &&
          (!Number.isInteger(groups) ||
            groups < 1 ||
            groups > maxMarkets(groupSize))) ||
        (treatment !== "all" &&
          treatment !== "balanced" &&
          !MECHANISMS.includes(treatment))
      )
        throw new AuctionError("設定を確認してください。");
      capacity = groups * groupSize;
    }
    const token = newToken(),
      hash = passwordHash(settings.password);
    return this.db.transaction(async (tx) => {
      const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let code: string;
      do {
        code = Array.from(
          { length: 6 },
          () => alphabet[randomInt(alphabet.length)],
        ).join("");
      } while (!(await claimCode(tx, code, "matching", entryFields)));
      await tx.query(
        "INSERT INTO matching_rooms(code,title,password_hash,teacher_hash,created_at,capacity,profile,robot_config,company_count,arrival_treatment,group_size) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11)",
        [
          code,
          settings.title,
          hash,
          digest(token),
          Date.now(),
          capacity,
          "formal",
          robotConfig ? JSON.stringify(robotConfig) : null,
          companyCount,
          byAttendance ? (settings.treatment ?? "all") : null,
          groupSize,
        ],
      );
      if (settings.variant !== "robot" && settings.protocol === "three-round") {
        if ((companyCount ?? 0) < 2)
          throw new AuctionError("企業数は2社以上にしてください。");
        await tx.query(
          "UPDATE matching_rooms SET chen_study=$2::jsonb,information_level='zero' WHERE code=$1",
          [code, JSON.stringify(defaultStudy())],
        );
      }
      // Robot seats are created on arrival. Their final count is set at start.
      if (settings.variant === "robot") return { code, token };
      if ("grouping" in settings) {
        await tx.query(
          // Unassigned arrivals share a temporary market until the roster closes.
          "INSERT INTO matching_markets(room,market,mechanism) VALUES ($1,0,'da')",
          [code],
        );
        return { code, token };
      }
      const { groups, treatment = "all" } = settings;
      await insertMarkets(tx, code, groups, treatment);
      const admission = shuffle(
        Array.from({ length: capacity }, (_, i) => i + 1),
      );

      await tx.query(
        `INSERT INTO matching_applicants(room,market,applicant,admission_order)
        SELECT $1,(n-1)/$3::integer+1,(n-1)%$3::integer+1,admission FROM unnest($2::integer[]) WITH ORDINALITY AS t(admission,n)`,
        [code, admission, groupSize],
      );
      return { code, token };
    });
  }
  async join(
    code: string,
    nickname: string,
    pin: string,
    displayNickname?: string,
    reentryOnly = false,
  ) {
    const token = newToken();
    const prior = await this.db.query<{ pin_hash: string }>(
      "SELECT pin_hash FROM matching_applicants WHERE room=$1 AND nickname=$2",
      [code, nickname],
    );
    const credential = await prepareSeatPin(pin, prior.rows[0]?.pin_hash);
    return this.db.transaction(async (tx) => {
      const r = await room(tx, code, true);
      const existing = (
        await tx.query<{ pin_hash: string }>(
          "SELECT pin_hash FROM matching_applicants WHERE room=$1 AND nickname=$2",
          [code, nickname],
        )
      ).rows[0];
      if (existing) {
        if (!credential.matches(existing.pin_hash))
          throw new AuctionError(
            "ニックネームまたは暗証番号を確認してください。",
            403,
            "REENTRY_DENIED",
          );
        await tx.query(
          "UPDATE matching_applicants SET token_hash=$3,display_nickname=coalesce(display_nickname,$4) WHERE room=$1 AND nickname=$2",
          [code, nickname, digest(token), displayNickname ?? null],
        );
      } else {
        const open =
          (r.robot_config !== null || r.arrival_treatment !== null) &&
          r.capacity === 0;
        if (
          r.phase !== "waiting" ||
          r.controls?.startsAt !== undefined ||
          r.joined >= (open ? MAX_ROOM_PARTICIPANTS : r.capacity)
        )
          throw new AuctionError(
            "このルームの受付は終了しました。",
            409,
            r.phase === "waiting" && !r.controls?.startsAt
              ? "ROOM_FULL"
              : "ENTRY_CLOSED",
          );
        requireNewSeatNickname(reentryOnly);
        const order = r.joined + 1;
        let run: Run | undefined;
        if (r.robot_config) {
          const cfg = normalizeRobotConfig(r.robot_config);
          const assigned = assignParticipantPlan(
            order - 1,
            cfg.formatOrder,
            cfg.thresholdDesign,
            cfg.kp,
          );
          run = newRun({
            arrivalIndex: order - 1,
            now: 0, // The classroom clock starts when the teacher opens the room.
            config: cfg,
            sequenceId: assigned.sequenceId,
            bankId: assigned.bankId,
            swapHalves: assigned.swapHalves,
          });
        }
        // Admit the next seat and increment the counter in one round trip.
        // Never reserve an arrival number until the room is locked.
        const market =
          open && run
            ? `market AS (
               INSERT INTO matching_markets(room,market,mechanism)
               VALUES ($1,$2,'da') RETURNING room,market
             ),`
            : "";
        const claim = r.arrival_treatment
          ? `INSERT INTO matching_applicants(room,market,applicant,admission_order,nickname,pin_hash,token_hash,display_nickname)
              VALUES ($1,0,$2,$2,$3,$4,$5,$6)`
          : open
            ? `INSERT INTO matching_applicants(room,market,applicant,admission_order,nickname,pin_hash,token_hash,display_nickname,robot_state,robot_view)
                SELECT room,market,1,market,$3,$4,$5,$6,$7::jsonb,$8::jsonb FROM market`
            : `UPDATE matching_applicants SET nickname=$3,pin_hash=$4,token_hash=$5,display_nickname=$6
                ${run ? ",robot_state=$7::jsonb,robot_view=$8::jsonb" : ""}
                WHERE room=$1 AND admission_order=$2`;
        const claimed = await tx.query(
          `WITH ${market} seat AS (${claim} RETURNING room)
            UPDATE matching_rooms SET joined=joined+1 FROM seat
            WHERE code=seat.room RETURNING joined`,
          [
            code,
            order,
            nickname,
            credential.forInsert(),
            digest(token),
            displayNickname ?? null,
            ...(run
              ? [
                  JSON.stringify(run),
                  JSON.stringify(participantState(robotBank, run)),
                ]
              : []),
          ],
        );
        if (!claimed.rows.length) throw new Error("Missing matching seat");
      }
      return { code, token };
    });
  }
  async recover(code: string, password: string) {
    return this.db.transaction(async (tx) => {
      const r = await room(tx, code, true);
      if (!passwordMatches(password, r.password_hash))
        throw new AuctionError("パスワードを確認してください。", 403);
      const token = newToken();
      await tx.query(
        "UPDATE matching_rooms SET teacher_hash=$2 WHERE code=$1",
        [code, digest(token)],
      );
      return { code, token };
    });
  }
  async view(
    code: string,
    token: string | undefined,
    role: RoomSession,
    knownPayoffTable?: string | null,
  ): Promise<View> {
    const r = await this.currentRoom(code, token, role);
    const base = {
      controls: r.controls ?? undefined,
      serverNow: this.now(),
      profile: r.profile,
      byAttendance: r.arrival_treatment !== null,
      code,
      title: role === "teacher" ? r.title : "Matching",
      phase: r.phase,
      capacity: r.capacity,
      joined: r.joined,
    };
    if (r.robot_config) {
      const cfg = normalizeRobotConfig(r.robot_config);
      const totalRoundsDefault =
        getScheduleCounts(cfg.schedule, cfg.thresholdDesign, cfg.kp)
          .totalRounds + extraRounds(cfg.regularityExtension);
      const shared = {
        ...base,
        variant: "robot" as const,
        config: cfg,
      };
      if (role === "teacher") {
        requireTeacher(r, token);
        const { rows } = await this.db.query<{
          nickname: string;
          sequenceId: number | null;
          bankId: number | null;
          formatOrder: FormatOrder | null;
          period: number | null;
          stage: Stage | null;
          round: number | null;
          completed: number | null;
          totalRounds: number | null;
          quizErrors: number[] | null;
          quizIndex: number | null;
          priorFinal: Run | null;
          rankErrors: number | null;
          paidRound: number | null;
          paidPoints: number | null;
          paidYen: number | null;
        }>(
          `SELECT nickname,
            (robot_state->>'sequenceId')::int AS "sequenceId",
            (robot_state->>'bankId')::int AS "bankId",
            robot_state->>'formatOrder' AS "formatOrder",
            (robot_view->>'period')::int AS period,
            robot_view->>'stage' AS stage,
            (robot_view->>'round')::int AS round,
            (robot_view->>'completed')::int AS completed,
            (robot_view->>'totalRounds')::int AS "totalRounds",
            (robot_state->>'quizIndex')::int AS "quizIndex",
            CASE WHEN robot_state->>'protocolVersion'='3' AND robot_view->>'stage'='result'
              AND robot_view->>'completed'=robot_view->>'totalRounds' AND NOT (robot_view ? 'summary')
              THEN robot_state END AS "priorFinal",
            robot_state->'quizErrors' AS "quizErrors",
            (robot_state->>'rankErrorCount')::int AS "rankErrors",
            (robot_view->'summary'->>'paidRound')::int AS "paidRound",
            (robot_view->'summary'->>'paidPoints')::int AS "paidPoints",
            (robot_view->'summary'->>'paidYen')::int AS "paidYen"
          FROM matching_applicants
          WHERE room=$1 AND nickname IS NOT NULL
          ORDER BY admission_order`,
          [code],
        );
        const progress: Progress[] = rows.map((row) => {
          const prior = row.priorFinal
            ? computeFinalSummary(row.priorFinal)
            : null;
          const errs = Array.isArray(row.quizErrors) ? row.quizErrors : [];
          const stage =
            r.phase === "waiting"
              ? "rules_p1"
              : !row.stage || row.stage === "rules_p1"
                ? periodEntryStage(cfg, 1)
                : row.stage;
          return {
            nickname: row.nickname,
            sequenceId: row.sequenceId ?? 0,
            bankId: row.bankId ?? 0,
            formatOrder: row.formatOrder === "L_first" ? "L_first" : "T_first",
            period: row.period === 2 ? 2 : 1,
            stage,
            round: row.round ?? 0,
            completed: row.completed ?? 0,
            totalRounds: row.totalRounds ?? totalRoundsDefault,
            ...quizProgress(
              {
                quizEnabled: cfg.quizEnabled,
                practiceFirst: cfg.practiceFirst,
                stage,
                quizIndex: row.quizIndex ?? 0,
                quizErrors: errs,
              },
              row.period === 2 ? 2 : 1,
            ),
            rankErrors: row.rankErrors ?? 0,
            paidRound: row.paidRound ?? prior?.paidRound ?? null,
            paidPoints: row.paidPoints ?? prior?.paidPoints ?? null,
            paidYen: row.paidYen ?? prior?.paidYen ?? null,
          };
        });
        return {
          ...shared,
          role,
          studyLabel: MATCHING_VARIANT_LABELS.ja.robot,
          progress,
          finished: progress.filter((p) => p.paidYen !== null).length,
        };
      }
      const tokenHash = digest(token ?? "");
      const initial = await this.db.query<{
        robot_view: ParticipantState;
        opened_at: number;
        prior_result: Run | null;
      }>(
        `SELECT robot_view, COALESCE((robot_view->>'openedAt')::float8, (robot_state->>'openedAt')::float8, 0) AS opened_at,
          CASE WHEN robot_state->>'protocolVersion'='3' AND (
            NOT (robot_view ? 'taskProgress') OR (robot_view->>'stage' IN ('rules_p1','block_intro','intro_cutoff') AND robot_state->>'kp' IS DISTINCT FROM 'true') OR
            (robot_view->>'stage'='result' AND (
              NOT ((robot_view->'result') ? 'selectedReferenceIndex') OR
              (robot_view#>>'{result,marketType}'='short2000' AND NOT ((robot_view->'result') ? 'candidateCount'))
            )) OR
            (robot_view->>'stage' IN ('practice_p1_result','practice_p2_result') AND
             NOT ((robot_view->'practice'->'result') ? 'selectedReferenceIndex'))
          ) THEN robot_state END AS prior_result
          FROM matching_applicants WHERE room=$1 AND token_hash=$2`,
        [code, tokenHash],
      );
      if (!initial.rows[0])
        throw new AuctionError("もう一度入室してください。", 401);
      const seat = initial.rows[0];
      let participant = seat.prior_result
        ? participantState(robotBank, seat.prior_result)
        : { ...seat.robot_view, openedAt: seat.opened_at };
      // Resume rooms saved on a retired introduction. Only the first reader
      // opens the question, so concurrent refreshes share its clock and version.
      if (
        r.phase === "running" &&
        seat.prior_result &&
        retiredIntroEvent(seat.prior_result)
      ) {
        participant = await this.db.transaction(async (tx) => {
          const {
            rows: [saved],
          } = await tx.query<{
            market: number;
            applicant: number;
            robot_state: Run;
          }>(
            "SELECT market,applicant,robot_state FROM matching_applicants WHERE room=$1 AND token_hash=$2 FOR UPDATE",
            [code, tokenHash],
          );
          if (!saved) throw new AuctionError("もう一度入室してください。", 401);
          const run = saved.robot_state;
          const event = retiredIntroEvent(run);
          if (!event) return participantState(robotBank, run);
          return saveRun(
            tx,
            code,
            saved.market,
            transition(robotBank, run, run.version, event, Date.now()),
            saved.applicant,
          );
        });
      }
      return {
        ...shared,
        role,
        serverNow: this.now(),
        participant: {
          ...studentPresentation(participant, cfg.showPayment),
          ...(r.phase === "waiting" && {
            stage: "rules_p1" as const,
            round: 0,
            openedAt: 0,
            practice: null,
            decision: null,
          }),
        },
      };
    }
    const design = roomDesign(r);
    const chenBase = {
      ...base,
      serverNow:
        r.chen_study || r.controls?.startsAt
          ? (r.controls?.pausedAt ?? this.now())
          : undefined,
      informationLevel: r.information_level,
      groupSize: design.truth.length,
      companyCount: design.companies.length,
    };
    if (role === "teacher") {
      requireTeacher(r, token);
      const { rows } = await this.db.query<Market>(
        `SELECT m.market,m.mechanism,m.result,CASE WHEN $2::boolean THEN m.chen_grades END AS grades,m.role_order AS "roleOrder",m.fit_seed AS "fitSeed",count(a.report)::int AS submitted,
        CASE WHEN $2::boolean AND m.chen_grades <> '{}'::jsonb THEN
          jsonb_object_agg(a.applicant, a.nickname) FILTER (WHERE NOT a.is_bot AND btrim(a.nickname) <> '')
        END AS "nicknameByApplicant",
        COALESCE(array_agg(a.applicant ORDER BY a.applicant) FILTER (WHERE a.is_bot), ARRAY[]::int[]) AS bots
        FROM matching_markets m JOIN matching_applicants a USING(room,market) WHERE m.room=$1 AND m.market>0 GROUP BY m.room,m.market ORDER BY m.market`,
        [code, !!r.chen_study && r.phase !== "waiting"],
      );
      const attendance = r.chen_study
        ? (
            await this.db.query<AttendanceEntry>(
              `SELECT admission_order AS "admissionOrder", nickname,
               ARRAY(SELECT key FROM jsonb_each(chen_history) WHERE NOT (value ? 'autoFill')) AS submitted,
               (SELECT jsonb_object_agg(key, value->'autoFill') FROM jsonb_each(chen_history)
                 WHERE value ? 'autoFill') AS "autoFilled"
             FROM matching_applicants
             WHERE room=$1 AND NOT is_bot AND token_hash IS NOT NULL
             ORDER BY admission_order`,
              [code],
            )
          ).rows
        : undefined;
      return {
        ...chenBase,
        study: r.chen_study ?? undefined,
        role,
        attendance,
        grouping: r.arrival_treatment ? roomGrouping(r) : undefined,
        settingsRevision: r.settings_revision,
        markets: rows,
      };
    }
    const s = await applicant(
      this.db,
      code,
      token,
      r.chen_study && r.phase === "finished" ? "results" : "read",
    );
    const study = r.chen_study
      ? applicantStudy(r.chen_study, chenBase.companyCount)
      : undefined;
    if (r.arrival_treatment && r.phase === "waiting")
      return {
        ...chenBase,
        study,
        role,
        waitingForGroup: true,
      };
    const groupDesign = studyGroupDesign(
      design,
      r.chen_study,
      s.fit_seed,
      s.role_order,
    );
    return {
      bots: s.result || r.phase === "finished" ? s.bots : undefined,
      ...chenBase,
      study,
      role,
      market: s.market,
      applicant: s.applicant,
      truth: groupDesign.truth[s.applicant - 1],
      fullInformation:
        r.phase !== "waiting" &&
        knownPayoffTable !== `${s.market}-${s.applicant}`
          ? fullInformation(groupDesign, r.information_level)
          : undefined,
      companies: applicantCompanies(
        groupDesign,
        s.applicant,
        r.information_level,
      ),
      publishedLottery:
        r.information_level === "full" && r.phase !== "waiting"
          ? (s.published_lottery ?? undefined)
          : undefined,
      matrix:
        r.chen_study &&
        r.phase !== "waiting" &&
        knownPayoffTable !== `${s.market}-${s.applicant}`
          ? studyMatrix(
              groupDesign,
              r.chen_study.condition,
              s.published_lottery!,
            )
          : undefined,
      roundOutcomes:
        r.chen_study && r.phase === "finished"
          ? (s.round_outcomes ?? undefined)
          : undefined,
      report: r.chen_study
        ? (s.chen_history[methodFor(r.chen_study)]?.report ?? null)
        : s.report,
      result: s.result,
    };
  }
  async command(
    code: string,
    token: string | undefined,
    action:
      | "start"
      | "finish"
      | "configure"
      | "activate"
      | "cancelStart"
      | "pause"
      | "resume",
    setting?: GroupingUpdate,
    revision?: number,
    guard?: Guard,
    role: RoomSession = "teacher",
  ) {
    await this.db.transaction(async (tx) => {
      const r = await room(tx, code, true);
      if (action === "activate" && role === "student")
        await applicant(tx, code, token);
      else requireTeacher(r, token);
      if (action !== "activate") await requireCurrentRoom(code, tx);
      const now = this.now(),
        current = r.controls ?? { revision: 0 };
      const save = async (data: Partial<Controls>) => {
        await tx.query(
          "UPDATE matching_rooms SET controls=$2::jsonb WHERE code=$1",
          [
            code,
            JSON.stringify({
              ...current,
              ...data,
              revision: current.revision + 1,
            }),
          ],
        );
      };
      const conflict = () =>
        new AuctionError(
          "状況が変わりました。もう一度確認してください。",
          409,
          "SETTINGS_CHANGED",
        );
      if (
        guard &&
        (guard.joined !== r.joined ||
          guard.expectedControl !== current.revision ||
          (guard.settingsRevision !== undefined &&
            guard.settingsRevision !== r.settings_revision))
      )
        throw conflict();
      if (action === "activate") {
        if (
          !current.startsAt ||
          now < current.startsAt ||
          r.phase !== "waiting"
        )
          return;
        await save({ startsAt: undefined });
        action = "start";
      } else if (action === "cancelStart") {
        if (
          !current.startsAt ||
          now >= current.startsAt ||
          r.phase !== "waiting"
        )
          throw conflict();
        return save({ startsAt: undefined });
      } else if (current.startsAt !== undefined) throw conflict();
      if (action === "resume") {
        if (r.phase !== "running" || current.pausedAt === undefined)
          throw conflict();
        const from = current.pausedAt,
          to = Math.max(now, from);
        if (r.chen_study)
          await tx.query(
            "UPDATE matching_rooms SET chen_study=$2::jsonb WHERE code=$1",
            [code, JSON.stringify(resumeClock(r.chen_study, to - from))],
          );
        return save({
          pausedAt: undefined,
          pauses: [...(current.pauses ?? []), { from, to }],
        });
      }
      if (current.pausedAt !== undefined) throw conflict();
      if (action === "pause") {
        if (r.chen_study) await settleExpired(tx, r, now);
        if (r.phase !== "running") throw conflict();
        return save({ pausedAt: now });
      }
      // A delayed save must neither advance a live round nor replace a newer edit.
      if (action === "configure") {
        if (r.phase !== "waiting" || r.robot_config)
          throw new AuctionError("設定を変更できません。", 409);
        if (revision !== undefined && revision <= r.settings_revision)
          throw new AuctionError(
            "設定が更新されました。",
            409,
            "SETTINGS_CHANGED",
          );
      }
      if (
        r.chen_study &&
        r.phase === "running" &&
        expired(r.chen_study, this.now())
      ) {
        await settleExpired(tx, r, this.now());
        return;
      }
      if (action === "start" && r.arrival_treatment && r.phase === "running")
        return;
      if (setting || action === "configure") {
        if (!setting || r.robot_config || r.phase !== "waiting")
          throw new AuctionError("グループ分けを変更できません。", 409);
        // Legacy fixed-capacity rooms already have applicant seats assigned.
        const currentSize = r.group_size ?? defaultGroupSize(r.profile);
        if (
          !r.arrival_treatment &&
          (setting.by !== "size" || setting.value !== currentSize)
        )
          throw new AuctionError("グループ分けを変更できません。", 409);
        const companies =
          setting.companyCount ?? roomDesign(r).companies.length;
        if (!validGrouping(setting, companies))
          throw new AuctionError("グループ分けの設定を確認してください。");
        if (r.chen_study) {
          const roundSeconds =
            setting.roundSeconds ?? r.chen_study.roundSeconds ?? 0;
          if (
            !Number.isInteger(roundSeconds) ||
            roundSeconds < 0 ||
            roundSeconds > MAX_ROUND_SECONDS
          )
            throw new AuctionError("制限時間を確認してください。");
          const condition = setting.condition ?? r.chen_study.condition,
            order = setting.order ?? r.chen_study.order;
          if (
            companies < 2 ||
            !CONDITIONS.includes(condition) ||
            !Number.isInteger(order) ||
            !ORDERS[order] ||
            (setting.informationLevel && setting.informationLevel !== "zero")
          )
            throw new AuctionError("企業数と情報条件を確認してください。");
          r.chen_study = {
            ...r.chen_study,
            condition,
            order,
            round: 1,
            roundSeconds,
          };
          await tx.query(
            "UPDATE matching_rooms SET chen_study=$2::jsonb WHERE code=$1",
            [code, JSON.stringify(r.chen_study)],
          );
        } else if (
          setting.roundSeconds !== undefined ||
          setting.condition !== undefined ||
          setting.order !== undefined
        )
          throw new AuctionError("情報条件を確認してください。");
        r.company_count = companies;
        r.information_level = setting.informationLevel ?? r.information_level;
        r.requested_groups = setting.by === "count" ? setting.value : null;
        r.group_size =
          setting.by === "size"
            ? setting.value
            : Math.max(companies, currentSize);
        r.profile = "formal";
        await tx.query(
          "UPDATE matching_rooms SET group_size=$2,profile=$3,requested_groups=$4,company_count=$5,information_level=$6,settings_revision=$7 WHERE code=$1",
          [
            code,
            r.group_size,
            r.profile,
            r.requested_groups,
            companies,
            r.information_level,
            revision ?? r.settings_revision + 1,
          ],
        );
      }
      if (action === "configure") return;
      if (action === "start") {
        if (r.phase !== "waiting")
          throw new AuctionError("このルームはすでに開始しています。", 409);
        if (r.joined === 0)
          throw new AuctionError("参加者の入室を待ってください。", 409);
        if (r.capacity > 0 && r.joined !== r.capacity)
          throw new AuctionError("全員の入室を待ってください。", 409);
        if (guard) {
          if (
            r.arrival_treatment &&
            !planGrouping(
              r.joined,
              roomDesign(r).companies.length,
              roomGrouping(r),
            ).ready
          )
            throw conflict();
          return save({ startsAt: now + launchMs });
        }
        let capacity = r.joined;
        if (r.arrival_treatment) {
          const grouping = roomGrouping(r);
          const companies = roomDesign(r).companies.length;
          const plan = planGrouping(r.joined, companies, grouping);
          if (!plan.ready)
            throw new AuctionError(
              "入室人数に合わせてグループ数を確認してください。",
              409,
            );
          r.company_count = companies;
          r.group_size = plan.size;
          capacity = await groupArrivals(
            tx,
            code,
            r.joined,
            r.arrival_treatment,
            plan.size,
            grouping,
            plan.groups,
          );
        } else if (!r.robot_config) {
          // Older fixed-capacity rooms could already have different assignments while waiting.
          await tx.query(
            `UPDATE matching_markets m SET mechanism=first_group.mechanism
             FROM matching_markets first_group WHERE first_group.room=$1 AND first_group.market=1
             AND m.room=first_group.room AND m.market>0 AND m.mechanism<>first_group.mechanism`,
            [code],
          );
        }
        if (!r.robot_config) {
          // Group dimensions and the lottery are fixed at start. The room already
          // carries the preference rule chosen at creation.
          const design = roomDesign(r, "formal");
          await tx.query(
            "UPDATE matching_rooms SET group_size=$2,company_count=$3,profile='formal' WHERE code=$1",
            [code, design.truth.length, design.companies.length],
          );
          const roleOrders = Array.from(
            { length: capacity / design.truth.length },
            () => drawPermutation(design.truth.length, randomInt),
          );
          const lotteries =
            r.chen_study || r.information_level === "full"
              ? roleOrders.map(() => drawLottery(design, randomInt))
              : null;
          const fitSeeds = r.chen_study
            ? roleOrders.map(() => randomInt(2 ** 31))
            : null;
          await tx.query(
            "UPDATE matching_markets SET role_order=$2::jsonb -> (market-1), published_lottery=$3::jsonb -> (market-1), fit_seed=($4::jsonb ->> (market-1))::int WHERE room=$1 AND market>0",
            [
              code,
              JSON.stringify(roleOrders),
              lotteries && JSON.stringify(lotteries),
              fitSeeds && JSON.stringify(fitSeeds),
            ],
          );
          if (capacity > r.joined) {
            const botRankings = roleOrders.map(
              (order, group) =>
                studyGroupDesign(
                  design,
                  r.chen_study,
                  fitSeeds?.[group] ?? null,
                  order,
                ).truth,
            );
            await tx.query(
              `UPDATE matching_applicants SET report=$2::jsonb -> (market-1) -> (applicant-1), submitted_at=now()
               WHERE room=$1 AND is_bot`,
              [code, JSON.stringify(botRankings)],
            );
          }
        }
        if (r.robot_config?.protocolVersion === 3) {
          // Participants who joined before activity introductions were added
          // may have a cached first question or practice deck in a waiting room.
          const entry = periodEntryStage(
            normalizeRobotConfig(r.robot_config),
            1,
          );
          if (entry === "decision") {
            await tx.query(
              `UPDATE matching_applicants
               SET robot_state=robot_state || jsonb_build_object('openedAt',$2::bigint),
                   robot_view=robot_view || jsonb_build_object('openedAt',$2::bigint)
               WHERE room=$1 AND robot_state->>'stage'='decision' AND robot_state->>'version'='0'`,
              [code, this.now()],
            );
          } else
            await tx.query(
              `UPDATE matching_applicants
             SET robot_state=robot_state || jsonb_build_object('stage',$2::text,'openedAt',0),
                 robot_view=robot_view || jsonb_build_object('stage',$2::text,'openedAt',0,'practice',null)
             WHERE room=$1 AND robot_state->>'version'='0'
               AND robot_state->>'stage' IN ('rules_p1','quiz_p1','practice_p1')`,
              [code, entry],
            );
        }
        if (r.chen_study) {
          await recordRobotReports(tx, code, methodFor(r.chen_study));
          r.chen_study = openRound(r.chen_study, this.now());
        }
        await tx.query(
          "UPDATE matching_rooms SET phase='running',capacity=$2,chen_study=$3::jsonb WHERE code=$1",
          [code, capacity, r.chen_study && JSON.stringify(r.chen_study)],
        );
        return;
      }
      if (r.phase === "waiting")
        throw new AuctionError("まだ開始していません。", 409);
      await tx.query(
        "UPDATE matching_rooms SET phase='finished' WHERE code=$1",
        [code],
      );
    });
  }
  async submit(
    code: string,
    token: string | undefined,
    report: Ranking,
    roundNumber?: number,
  ) {
    const now = this.now();
    const expiration = await this.db.transaction(async (tx) => {
      const r = await room(tx, code, "submit");
      const s = await applicant(tx, code, token, "submit");
      if (r.controls?.pausedAt !== undefined)
        throw new AuctionError("一時停止中です。", 409);
      if (r.robot_config)
        throw new AuctionError("操作を確認してください。", 409);
      const base = roomDesign(r);
      if (!isRanking(report, base))
        throw new AuctionError("志望する企業を重複なく選んでください。");
      if (r.chen_study) {
        const study = r.chen_study,
          method = ORDERS[study.order][(roundNumber ?? 0) - 1];
        if (!method)
          throw new AuctionError("ラウンドを確認してください。", 409);
        const previous = s.chen_history[method];
        const alreadySaved =
          previous &&
          !previous.autoFill &&
          previous.report.join(">") === report.join(">");
        if (r.phase === "running" && expired(study, now))
          return alreadySaved ? "saved" : "late";
        if (alreadySaved) return;
        if (
          previous ||
          study.round !== roundNumber ||
          r.phase !== "running" ||
          (study.startedAt !== undefined && now < study.startedAt)
        )
          throw new AuctionError("現在は提出できません。", 409);
        await tx.query(
          `UPDATE matching_applicants SET report=$4::jsonb->'report',submitted_at=($4::jsonb->>'submittedAt')::timestamptz,chen_history=chen_history || jsonb_build_object($5::text,$4::jsonb) WHERE room=$1 AND market=$2 AND applicant=$3`,
          [
            code,
            s.market,
            s.applicant,
            JSON.stringify(studentRecord(study, report, now)),
            method,
          ],
        );
        await lockGroupForGrading(tx, code, s.market);
        const outstanding = await tx.query(
          "SELECT 1 FROM matching_applicants WHERE room=$1 AND market=$2 AND report IS NULL LIMIT 1",
          [code, s.market],
        );
        if (outstanding.rows.length) return;
        const { rows } = await tx.query<{ report: Ranking }>(
          "SELECT report FROM matching_applicants WHERE room=$1 AND market=$2 ORDER BY applicant",
          [code, s.market],
        );
        const reports = rows.map((row) => row.report);
        const grade = gradeStudyRound(
          method,
          reports,
          studyGroupDesign(base, study, s.fit_seed, s.role_order),
          s.published_lottery!,
        );
        await tx.query(
          "UPDATE matching_markets SET chen_grades=chen_grades || jsonb_build_object($3::text,$4::jsonb) WHERE room=$1 AND market=$2",
          [code, s.market, method, JSON.stringify(grade)],
        );
        // Only completed groups coordinate. NO KEY UPDATE is compatible with
        // other submitters' KEY SHARE locks. The next statement sees any group
        // that finished while we waited, so exactly one advances the round.
        await tx.query(
          "SELECT code FROM matching_rooms WHERE code=$1 FOR NO KEY UPDATE",
          [code],
        );
        const pending = await tx.query(
          "SELECT 1 FROM matching_markets WHERE room=$1 AND market>0 AND NOT (chen_grades ? $2::text) LIMIT 1",
          [code, method],
        );
        if (pending.rows.length) return;
        await advanceStudy(tx, r, study, this.now());
        return;
      }
      if (s.report && s.report.join(">") === report.join(">")) return;
      if (s.report || r.phase !== "running")
        throw new AuctionError("現在は提出できません。", 409);
      await tx.query(
        "UPDATE matching_applicants SET report=$4::jsonb,submitted_at=now() WHERE room=$1 AND market=$2 AND applicant=$3",
        [code, s.market, s.applicant, JSON.stringify(report)],
      );
      await lockGroupForGrading(tx, code, s.market);
      const { rows } = await tx.query<{ report: Ranking }>(
        "SELECT report FROM matching_applicants WHERE room=$1 AND market=$2 AND report IS NOT NULL ORDER BY applicant",
        [code, s.market],
      );
      if (rows.length === base.truth.length) {
        const design = studyGroupDesign(base, null, s.fit_seed, s.role_order);
        const reports = rows.map((row) => row.report);
        const lottery = s.published_lottery ?? drawLottery(design, randomInt);
        const result =
          s.mechanism === "all"
            ? evaluateAll(reports, design, lottery)
            : evaluate(s.mechanism, reports, design, lottery);
        await tx.query(
          "UPDATE matching_markets SET result=$3::jsonb WHERE room=$1 AND market=$2",
          [code, s.market, JSON.stringify(result)],
        );
        await tx.query(
          "UPDATE matching_rooms SET settled=settled+1, phase=CASE WHEN (settled+1)*$2::integer=capacity THEN 'finished' ELSE phase END WHERE code=$1",
          [code, design.truth.length],
        );
      }
    });
    // Release the seat and shared room lock before taking the deadline path.
    // Concurrent late arrivals must never upgrade each other's shared locks.
    if (expiration) {
      await this.currentRoom(code, token, "student");
      if (expiration === "late")
        throw new AuctionError("このラウンドは終了しました。", 409);
    }
  }
  async robotAction(
    code: string,
    token: string | undefined,
    version: number,
    event: RobotEvent,
  ) {
    await this.db.transaction(async (tx) => {
      // Teacher commands take FOR UPDATE. Independent submissions can share this
      // lock while final submissions atomically increment the non-key room counter.
      const { rows: rooms } = await tx.query<Room>(
        `SELECT * FROM matching_rooms WHERE code=$1 FOR KEY SHARE`,
        [code],
      );
      const r = rooms[0];
      if (!r?.robot_config)
        throw new AuctionError("実験を確認してください。", 409);
      const { rows } = await tx.query<{
        market: number;
        applicant: number;
        robot_state: unknown;
        had_summary: boolean;
      }>(
        "SELECT market,applicant,robot_state,robot_view ? 'summary' AS had_summary FROM matching_applicants WHERE room=$1 AND token_hash=$2 FOR UPDATE",
        [code, digest(token ?? "")],
      );
      if (!rows[0]) throw new AuctionError("もう一度入室してください。", 401);
      if (r.controls?.pausedAt !== undefined)
        throw new AuctionError("一時停止中です。", 409);
      const state = rows[0].robot_state;
      if (!isV3Run(state))
        throw new AuctionError("旧プロトコルのルームは再開できません。", 409);
      if (
        r.phase !== "running" &&
        !(
          r.phase === "finished" &&
          hasCompletedDecisions(state) &&
          (event.type === "advance" ||
            event.type === "submit_decision" ||
            event.type === "start_activity")
        )
      )
        throw new AuctionError("現在は提出できません。", 409);
      let updated: Run;
      const now = this.now();
      try {
        updated = transition(
          robotBank,
          state,
          version,
          event,
          now,
          r.controls?.pauses,
        );
      } catch (error) {
        if (error instanceof ProtocolError)
          throw new AuctionError("画面を更新して操作を確認してください。", 409);
        throw error;
      }
      if (updated === state) return;
      await saveRun(tx, code, rows[0].market, updated, rows[0].applicant);
      if (!rows[0].had_summary && hasCompletedDecisions(updated))
        await tx.query(
          "UPDATE matching_rooms SET settled=settled+1,phase=CASE WHEN settled+1=capacity THEN 'finished' ELSE phase END WHERE code=$1",
          [code],
        );
    });
  }
  async attendance(code: string, token?: string) {
    return this.db.transaction(async (tx) => {
      requireTeacher(await room(tx, code, true), token);
      return (
        await tx.query<{ studentId: string; nickname: string | null }>(
          'SELECT nickname AS "studentId",display_nickname AS nickname FROM matching_applicants WHERE room=$1 AND NOT is_bot AND nickname IS NOT NULL',
          [code],
        )
      ).rows;
    });
  }
  async export(code: string, token?: string) {
    const r = await this.currentRoom(code, token, "teacher");
    requireTeacher(r, token);
    if (r.robot_config) {
      const legacyRoom = r.robot_config.protocolVersion !== 3;
      const human =
        "humanGroupSize" in r.robot_config && !!r.robot_config.humanGroupSize;
      const { rows } = await this.db.query<{
        market: number;
        nickname: string;
        student_id: string;
        robot_state: Run | Record<string, unknown>;
      }>(
        "SELECT CASE WHEN $2::boolean THEN admission_order ELSE market END AS market,nickname AS student_id,coalesce(display_nickname,'') AS nickname,robot_state FROM matching_applicants WHERE room=$1 AND robot_state IS NOT NULL ORDER BY 1",
        [code, !legacyRoom || human],
      );
      // Pre-v3 rooms collected only a nickname. Preserve their original export
      // when there has been no student-ID login.
      if (legacyRoom && rows.every((row) => !row.nickname))
        return classroomRobotCsv(
          code,
          rows.map(({ market, student_id, robot_state }) => ({
            market,
            nickname: student_id,
            robot_state,
          })),
          true,
          human,
        );
      return classroomRobotCsv(code, rows, legacyRoom, human);
    }
    if (r.chen_study) {
      const { rows } = await this.db.query<StudyExportGroup>(
        `SELECT m.market,m.role_order,m.published_lottery,m.fit_seed,
        CASE WHEN $2::boolean THEN m.chen_grades ELSE '{}'::jsonb END AS grades,
        jsonb_agg(jsonb_build_object('applicant',a.applicant,'nickname',a.display_nickname,'student_id',a.nickname,'is_bot',a.is_bot,'history',a.chen_history) ORDER BY a.applicant) AS seats
        FROM matching_markets m JOIN matching_applicants a USING(room,market) WHERE m.room=$1 AND m.role_order IS NOT NULL GROUP BY m.room,m.market ORDER BY m.market`,
        [code, r.phase === "finished"],
      );
      return studyCsv(code, r.chen_study, roomDesign(r), rows);
    }
    // Read the result once per market, not once per applicant.
    const { rows } = await this.db.query<{
      market: number;
      mechanism: Market["mechanism"];
      result: Market["result"];
      published_lottery: number[] | null;
      role_order: number[] | null;
      seats: Omit<
        ExportSeat,
        "result" | "market" | "mechanism" | "published_lottery" | "role_order"
      >[];
    }>(
      `SELECT m.market,m.mechanism,m.result,m.role_order,m.published_lottery,jsonb_agg(jsonb_build_object('applicant',a.applicant,'nickname',a.display_nickname,'student_id',a.nickname,'is_bot',a.is_bot,'report',a.report,'submitted_at',a.submitted_at) ORDER BY a.applicant) AS seats
      FROM matching_markets m JOIN matching_applicants a USING(room,market) WHERE m.room=$1 AND m.market>0 GROUP BY m.room,m.market ORDER BY m.market`,
      [code],
    );
    return resultsCsv(
      code,
      rows.flatMap(({ seats, ...market }) =>
        seats.map((s) => ({ ...s, ...market })),
      ),
      r.profile,
      r.arrival_treatment !== null,
      r.company_count ?? undefined,
      r.group_size ?? undefined,
      r.information_level,
      r.arrival_treatment === "all" || rows.some((m) => m.mechanism === "all"),
    );
  }
  async list(key: string): Promise<RoomSummary[]> {
    assertTeacherAccess(key);
    const { rows } = await this.db.query<Room & { current_round: number }>(
      `SELECT controls,code,title,profile,group_size,requested_groups,robot_config,chen_study,arrival_treatment,phase,created_at,capacity,joined,CASE WHEN robot_config IS NOT NULL THEN (SELECT COALESCE(max((robot_view->>'round')::int),0) FROM matching_applicants WHERE room=code) ELSE 0 END AS current_round FROM matching_rooms`,
    );
    // Project elapsed rounds without grading every inactive room just to
    // display the management list. Opening or exporting settles under lock.
    const now = this.now();
    for (const r of rows) {
      while (
        r.phase === "running" &&
        r.chen_study &&
        r.controls?.pausedAt === undefined &&
        expired(r.chen_study, now)
      ) {
        const study = r.chen_study;
        if (study.round === 3) r.phase = "finished";
        else
          r.chen_study = openRound(
            { ...study, round: study.round + 1 },
            study.deadlineAt!,
          );
      }
    }
    return rows.map((r) => ({
      experiment: "matching",
      variant: r.robot_config ? "robot" : "chen",
      code: r.code,
      title: r.title,
      createdAt: Number(r.created_at),
      phase: r.phase,
      round: r.robot_config
        ? r.current_round
        : r.phase === "waiting"
          ? 0
          : (r.chen_study?.round ?? 1),
      totalRounds: r.robot_config
        ? getScheduleCounts(
            normalizeRobotConfig(r.robot_config).schedule,
            r.robot_config.thresholdDesign ?? false,
            !!r.robot_config.kp,
          ).totalRounds + extraRounds(r.robot_config.regularityExtension)
        : r.chen_study
          ? 3
          : 1,
      participantCount: r.joined,
      admissionRemaining:
        r.phase === "waiting"
          ? ((r.robot_config !== null || r.arrival_treatment !== null) &&
            r.capacity === 0
              ? MAX_ROOM_PARTICIPANTS
              : r.capacity) - r.joined
          : undefined,
      capacity: r.arrival_treatment ? r.joined : r.capacity,
      flexibleAdmission:
        (r.robot_config !== null || r.arrival_treatment !== null) &&
        r.capacity === 0,
      marketCount: r.robot_config
        ? r.capacity || r.joined
        : r.capacity / (r.group_size ?? defaultGroupSize(r.profile)),
      institutions: [],
    }));
  }
  async remove(code: string, key: string) {
    assertTeacherAccess(key);
    await this.db.transaction(async (tx) => {
      await room(tx, code, true);
      await tx.query("DELETE FROM matching_rooms WHERE code=$1", [code]);
      await tx.query(
        "DELETE FROM lab_room_registry WHERE code=$1 AND experiment='matching'",
        [code],
      );
    });
  }
}
export const matchingService = async () =>
  new MatchingService(await database());
