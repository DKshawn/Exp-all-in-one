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
  type Study,
  type StudyExportGroup,
  type History,
} from "../study";
import { gradeStudyRound } from "../engine";
import { MATCHING_VARIANT_LABELS } from "../variant-labels";
import { resultsCsv, type ExportSeat } from "../export";
import {
  applicantCompanies,
  fullInformation,
  type InformationLevel,
} from "../information";
import { database, type Database, type Sql } from "@/lib/server/database";
import { claimCode } from "@/lib/server/experiment-registry";
import {
  assertTeacherAccess,
  digest,
  equal,
  newToken,
  passwordHash,
  passwordMatches,
} from "@/lib/server/auth";
import { AuctionError } from "@/lib/server/errors";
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
  DEFAULT_ROBOT_ROUNDS,
  HUMAN_BLOCK_SWITCH_REVIEW_MS,
  HUMAN_RESULT_REVIEW_MS,
  MAX_ROBOT_ROUNDS,
  MAX_ROUND_TIME_LIMIT_SEC,
  MIN_ROUND_TIME_LIMIT_SEC,
  companyLiveRecords,
  newRun,
  openRound,
  participantState,
  ProtocolError,
  resolveFeedbackMode,
  resolveRiskTask,
  resolveScoring,
  resolveStructures,
  resolveTimeLimit,
  structureAt,
  transition,
  type CompanyDecision,
  type FeedbackMode,
  type HumanGroupSummary,
  type NewRunOptions,
  type ParticipantState,
  type Progress,
  type RobotConfig,
  type RobotEvent,
  type Run,
} from "../robot/protocol";
import {
  candidateCount,
  computeFirmTruthRank,
  DEFAULT_MARKET_PARAMETERS,
  marketLimits,
  SIZES,
  STRUCTURES,
  type Keep,
  type MarketParameters,
  type Size,
} from "../robot/market";
import { DEFAULT_RISK_CONFIG } from "../robot/tasks";
import { robotCsv } from "../robot/export";
import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";

import {
  companyGroupSizes,
  planGrouping,
  studentsInGroup,
  validGrouping,
  type Grouping,
  type GroupingUpdate,
} from "../grouping";

type RobotRoomSettings = Omit<RobotConfig, "rounds" | "marketParameters"> & {
  rounds?: number;
  marketParameters?: MarketParameters;
  protocolVersion?: 1 | 2;
};
// Rooms created before the total was configurable always ran 60 rounds.
const storedRobotRounds = (config: RobotRoomSettings) => config.rounds ?? 60;

type HumanGroupStore = {
  round: number;
  deadline: number | null;
  resultDeadline: number | null;
  choices: Record<string, (Keep | null)[]>;
};

function emptyGroupStore(): HumanGroupStore {
  return { round: 0, deadline: null, resultDeadline: null, choices: {} };
}

function parseGroupStore(raw: unknown): HumanGroupStore {
  if (raw && typeof raw === "object" && "round" in raw) {
    const obj = raw as Partial<HumanGroupStore>;
    return {
      round: typeof obj.round === "number" ? obj.round : 0,
      deadline: typeof obj.deadline === "number" ? obj.deadline : null,
      resultDeadline:
        typeof obj.resultDeadline === "number" ? obj.resultDeadline : null,
      choices:
        obj.choices && typeof obj.choices === "object" ? obj.choices : {},
    };
  }
  return emptyGroupStore();
}

function robotRunOptions(config: RobotRoomSettings): NewRunOptions {
  const isLegacy = config.protocolVersion !== 2;
  return {
    structures: resolveStructures(config.structures),
    scoring: resolveScoring(config.scoring),
    riskTask: resolveRiskTask(config.riskTask, isLegacy),
    roundTimeLimitSec: resolveTimeLimit(config.roundTimeLimitSec),
    practiceEnabled: config.practiceEnabled ?? true,
    protocolVersion: isLegacy ? 1 : 2,
  };
}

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
  chen_study: Study | null;
  information_level: InformationLevel;
  requested_groups: number | null;
  group_size: number | null;
  company_count: number | null;
  arrival_treatment: Treatment | null;
  robot_config:
    | (RobotRoomSettings & {
        allocation: Size[];
        feedbackAllocation?: boolean[];
      })
    | null;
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
async function room(tx: Sql, code: string, lock = false) {
  const { rows } = await tx.query<Room>(
    `SELECT * FROM matching_rooms WHERE code=$1${lock ? " FOR UPDATE" : ""}`,
    [code],
  );
  if (!rows[0]) throw new AuctionError("ルームが見つかりません。", 404);
  return rows[0];
}
async function regroupCompanies(tx: Sql, r: Room, setting: Grouping) {
  const config = r.robot_config!;
  const sizes = companyGroupSizes(r.joined, setting);
  const parameters = config.marketParameters ?? DEFAULT_MARKET_PARAMETERS;
  const structures = resolveStructures(config.structures);
  if (
    !sizes.length ||
    (structures.includes("surplus") &&
      parameters.surplusPercent > marketLimits(sizes[0]).maxSurplusPercent)
  )
    throw new AuctionError(
      "入室人数に合わせてグループ分けを確認してください。",
      409,
    );
  const target = setting.by === "size" ? setting.value : sizes[0];
  const feedbackMode = resolveFeedbackMode(config);
  const options = robotRunOptions(config);
  // Randomly shuffle admitted students into groups so arrival order and seating
  // do not bias shared-market groupings.
  const shuffledArrivals = shuffle(
    Array.from({ length: r.joined }, (_, i) => i + 1),
  );
  // Keep every student's credentials while moving the occupied seats. The
  // room lock prevents admissions and concurrent starts during this transaction.
  await tx.query(
    "INSERT INTO matching_markets(room,market,mechanism) VALUES ($1,0,'da') ON CONFLICT DO NOTHING",
    [r.code],
  );
  await tx.query(
    "UPDATE matching_applicants SET market=0, applicant=admission_order WHERE room=$1 AND market<>0",
    [r.code],
  );
  await tx.query("DELETE FROM matching_markets WHERE room=$1 AND market<>0", [
    r.code,
  ]);
  await insertMarkets(tx, r.code, sizes.length, "da");
  await tx.query(
    "UPDATE matching_markets SET result=$2::jsonb WHERE room=$1 AND market>0",
    [r.code, JSON.stringify(emptyGroupStore())],
  );
  let feedbackPool: boolean[] = [];
  let offset = 0;
  for (let start = 0; start < sizes.length; start += 32) {
    const assignments: {
      arrival: number;
      group: number;
      firm: number;
      state: Run;
      view: ParticipantState;
    }[] = [];
    for (const [i, n] of sizes.slice(start, start + 32).entries()) {
      const groupId = start + i + 1;
      if (feedbackMode === "balanced" && !feedbackPool.length) {
        feedbackPool = shuffle([true, false]);
      }
      const groupFeedback =
        feedbackMode === "balanced"
          ? feedbackPool.pop()!
          : feedbackMode === "both";
      const baseState = newRun(
        n,
        storedRobotRounds(config),
        groupFeedback,
        randomInt(2 ** 32),
        { ...parameters, listLength: Math.min(parameters.listLength, n) },
        options,
      );
      for (let f = 0; f < n; f++) {
        const arrival = shuffledArrivals[offset++];
        const state: Run = {
          ...baseState,
          company: { group: groupId, firm: f + 1, target },
        };
        assignments.push({
          arrival,
          group: groupId,
          firm: f + 1,
          state,
          view: participantState(state),
        });
      }
    }
    await tx.query(
      `UPDATE matching_applicants a SET market=s.group_id, applicant=s.firm,
        robot_state=s.state, robot_view=s.view
      FROM jsonb_to_recordset($2::jsonb) AS s(arrival int, group_id int, firm int, state jsonb, view jsonb)
      WHERE a.room=$1 AND a.market=0 AND a.admission_order=s.arrival`,
      [
        r.code,
        JSON.stringify(
          assignments.map((a) => ({
            arrival: a.arrival,
            group_id: a.group,
            firm: a.firm,
            state: a.state,
            view: a.view,
          })),
        ),
      ],
    );
  }
  await tx.query("DELETE FROM matching_markets WHERE room=$1 AND market=0", [
    r.code,
  ]);
  await tx.query(
    "UPDATE matching_rooms SET robot_config=jsonb_set(robot_config,'{humanGroupSize}',to_jsonb($2::int)), requested_groups=$3 WHERE code=$1",
    [r.code, target, setting.by === "count" ? setting.value : null],
  );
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
  includeRoundResults = false,
) {
  const { rows } = await tx.query<Seat>(
    `SELECT a.market,a.applicant,a.report,a.chen_history,m.mechanism,m.role_order,m.published_lottery,m.fit_seed,
      CASE WHEN $3::boolean THEN (SELECT jsonb_object_agg(key, value->'rows'->(a.applicant-1)) FROM jsonb_each(m.chen_grades)) END AS round_outcomes,
      ARRAY(SELECT b.applicant FROM matching_applicants b WHERE b.room=a.room AND b.market=a.market AND b.is_bot ORDER BY b.applicant) AS bots,m.result->'rows'->(a.applicant-1) AS result
    FROM matching_applicants a JOIN matching_markets m USING(room,market) WHERE a.room=$1 AND a.token_hash=$2`,
    [code, digest(token ?? ""), includeRoundResults],
  );
  if (!rows[0]) throw new AuctionError("もう一度入室してください。", 401);
  return rows[0];
}
// Polling reads the small public view. The replayable history stays server-side.
async function saveRun(
  tx: Sql,
  code: string,
  market: number,
  run: Run,
  firm = 1,
) {
  await tx.query(
    "UPDATE matching_applicants SET robot_state=$3::jsonb,robot_view=$4::jsonb WHERE room=$1 AND market=$2 AND applicant=$5",
    [
      code,
      market,
      JSON.stringify(run),
      JSON.stringify(participantState(run)),
      firm,
    ],
  );
}
async function saveGroupRuns(
  tx: Sql,
  code: string,
  group: number,
  runs: Run[],
  store: HumanGroupStore,
) {
  await tx.query(
    `UPDATE matching_applicants a SET
      robot_state = s.state,
      robot_view = s.view
     FROM jsonb_to_recordset($3::jsonb) AS s(firm int, state jsonb, view jsonb)
     WHERE a.room=$1 AND a.market=$2 AND a.applicant=s.firm`,
    [
      code,
      group,
      JSON.stringify(
        runs.map((run, idx) => ({
          firm: idx + 1,
          state: run,
          view: participantState(run),
        })),
      ),
    ],
  );
  await tx.query(
    "UPDATE matching_markets SET result=$3::jsonb WHERE room=$1 AND market=$2",
    [code, group, JSON.stringify(store)],
  );
}

// Synchronizes a shared human-firm group across ready barriers, timed or
// untimed round settlement, timed result review, and teacher force-advance.
// Caller must already hold FOR UPDATE on matching_markets(code, group).
async function syncHumanGroup(
  tx: Sql,
  code: string,
  group: number,
  now: number,
  force = false,
): Promise<boolean> {
  const mRes = await tx.query<{ result: unknown }>(
    "SELECT result FROM matching_markets WHERE room=$1 AND market=$2",
    [code, group],
  );
  const store = parseGroupStore(mRes.rows[0]?.result);
  const { rows } = await tx.query<{ applicant: number; robot_state: Run }>(
    "SELECT applicant,robot_state FROM matching_applicants WHERE room=$1 AND market=$2 ORDER BY applicant FOR UPDATE",
    [code, group],
  );
  if (!rows.length) return false;
  const runs = rows.map((row) => row.robot_state);
  const first = runs[0];
  const totalRounds = first.seeds.length;
  const timeLimit = resolveTimeLimit(first.roundTimeLimitSec);

  // Phase A: Pre-round 1 sync barrier (all firms ready, or teacher force-starts)
  const anyStartedRound = runs.some((r) => r.round >= 1);
  if (store.round === 0 && !anyStartedRound) {
    const allReady = runs.every((r) => r.stage === "ready");
    if (allReady || force) {
      const deadline = timeLimit ? now + timeLimit * 1000 : null;
      const updated = runs.map((run) =>
        openRound(
          {
            ...run,
            version: run.version + 1,
            round: 0,
            pending: undefined,
            stageDeadline: null,
          },
          now,
          deadline,
        ),
      );
      await saveGroupRuns(tx, code, group, updated, {
        ...store,
        round: 1,
        deadline,
        resultDeadline: null,
      });
      return true;
    }
    return false;
  }

  // Phase B: Timed result-review barrier -> simultaneously open next round
  if (
    timeLimit !== null &&
    store.round >= 1 &&
    store.round < totalRounds &&
    store.resultDeadline !== null
  ) {
    const allReady = runs.every((r) => r.stage === "ready");
    if (allReady || now >= store.resultDeadline || force) {
      const nextRound = store.round + 1;
      const deadline = now + timeLimit * 1000;
      const updated = runs.map((run) => {
        const records = run.records.slice();
        const last = records.at(-1);
        if (
          run.stage === "result" &&
          last &&
          last.resultViewedMs === undefined
        ) {
          records[records.length - 1] = {
            ...last,
            resultViewedMs: Math.max(
              0,
              now - (last.settledAt ?? last.submittedAt),
            ),
          };
        }
        return openRound(
          {
            ...run,
            version: run.version + 1,
            round: store.round,
            records,
            pending: undefined,
          },
          now,
          deadline,
        );
      });
      await saveGroupRuns(tx, code, group, updated, {
        ...store,
        round: nextRound,
        deadline,
        resultDeadline: null,
      });
      return true;
    }
    return false;
  }

  // Phase C: Settle active decision round
  let targetRound = 0;
  if (timeLimit !== null) {
    if (
      store.round >= 1 &&
      store.resultDeadline === null &&
      !store.choices[String(store.round)]
    ) {
      targetRound = store.round;
    }
  } else {
    for (const run of runs) {
      if (run.stage === "submitted" && run.round > targetRound) {
        targetRound = run.round;
      }
    }
    if (!targetRound && force) {
      const activeRounds = runs
        .filter((r) => r.records.length < totalRounds)
        .map((r) =>
          r.stage === "decision" || r.stage === "submitted"
            ? r.round
            : r.records.length + 1,
        );
      if (activeRounds.length) targetRound = Math.max(...activeRounds);
    }
  }

  if (targetRound >= 1 && !store.choices[String(targetRound)]) {
    const allSubmitted = runs.every(
      (r) => r.stage === "submitted" && r.round === targetRound && r.pending,
    );
    const expired =
      timeLimit !== null && store.deadline !== null && now >= store.deadline;
    if (allSubmitted || expired || force) {
      const targetStructure = structureAt(first, targetRound);
      const targetSeed = first.seeds[targetRound - 1];
      const decisions: CompanyDecision[] = runs.map((run, idx) => {
        if (
          run.stage === "submitted" &&
          run.round === targetRound &&
          run.pending
        ) {
          return { ...run.pending, openedAt: run.openedAt };
        }
        const L =
          run.round === targetRound
            ? run.L
            : candidateCount(
                run.n,
                targetStructure,
                targetSeed,
                run.marketParameters,
                idx,
              );
        return {
          keep: L > 0 ? 100 : null,
          submittedAt: now,
          openedAt: run.round === targetRound ? run.openedAt : now,
          timedOut: true,
        };
      });
      const marketRef: Run = { ...first, round: targetRound };
      const feedbackFlags = runs.map((r) => r.feedback);
      const records = companyLiveRecords(
        marketRef,
        decisions,
        now,
        feedbackFlags,
      );
      let resultDeadline: number | null = null;
      if (timeLimit !== null && targetRound < totalRounds) {
        const changedBlock =
          structureAt(first, targetRound + 1) !== targetStructure;
        resultDeadline =
          now +
          (changedBlock
            ? HUMAN_BLOCK_SWITCH_REVIEW_MS
            : HUMAN_RESULT_REVIEW_MS);
      }
      const updated = runs.map((run, idx) => {
        const prevRecords = run.records.slice();
        const prevLast = prevRecords.at(-1);
        if (
          run.stage === "result" &&
          prevLast &&
          prevLast.resultViewedMs === undefined
        ) {
          prevRecords[prevRecords.length - 1] = {
            ...prevLast,
            resultViewedMs: Math.max(
              0,
              now - (prevLast.settledAt ?? prevLast.submittedAt),
            ),
          };
        }
        return {
          ...run,
          version: run.version + 1,
          round: targetRound,
          L: records[idx].L,
          pending: undefined,
          stage: "result" as const,
          stageDeadline: resultDeadline,
          records: [...prevRecords, records[idx]],
        };
      });
      const nextStore: HumanGroupStore = {
        round: targetRound,
        deadline: null,
        resultDeadline,
        choices: {
          ...store.choices,
          [String(targetRound)]: decisions.map((d) => d.keep),
        },
      };
      await saveGroupRuns(tx, code, group, updated, nextStore);
      return true;
    }
  }

  return false;
}
export class MatchingService {
  constructor(private db: Database) {}
  async create(settings: RoomSettings, key: string) {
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
      const { size, feedback, rounds = DEFAULT_ROBOT_ROUNDS } = settings;
      const target = settings.humanGroupSize;
      if (
        target !== undefined &&
        (!Number.isInteger(target) || target < 2 || target > 1000)
      )
        throw new AuctionError("グループの企業数を確認してください。");
      if (size !== "balanced" && !SIZES.includes(size))
        throw new AuctionError("規模を確認してください。");
      if (!Number.isInteger(rounds) || rounds < 1 || rounds > MAX_ROBOT_ROUNDS)
        throw new AuctionError("総ラウンド数を確認してください。");
      const structures = resolveStructures(settings.structures);
      if (
        settings.structures !== undefined &&
        (!settings.structures.length ||
          settings.structures.some((s) => !STRUCTURES.includes(s)))
      )
        throw new AuctionError("市場構造の設定を確認してください。");
      const feedbackMode: FeedbackMode = resolveFeedbackMode({
        feedback,
        feedbackMode: settings.feedbackMode,
      });
      const scoring = resolveScoring(settings.scoring);
      const riskTask = resolveRiskTask(settings.riskTask, false);
      const rawLimit = settings.roundTimeLimitSec;
      if (
        rawLimit !== undefined &&
        rawLimit !== null &&
        rawLimit !== 0 &&
        (!Number.isInteger(rawLimit) ||
          rawLimit < MIN_ROUND_TIME_LIMIT_SEC ||
          rawLimit > MAX_ROUND_TIME_LIMIT_SEC)
      )
        throw new AuctionError("制限時間を確認してください。");
      const roundTimeLimitSec = resolveTimeLimit(rawLimit);
      const practiceEnabled = settings.practiceEnabled ?? true;
      const marketParameters =
        settings.marketParameters ?? DEFAULT_MARKET_PARAMETERS;
      const { surplusPercent, listLength } = marketParameters;
      const { maxSurplusPercent, maxListLength } = marketLimits(target ?? size);
      if (
        (structures.includes("surplus") &&
          (!Number.isFinite(surplusPercent) ||
            surplusPercent < 0 ||
            surplusPercent > maxSurplusPercent)) ||
        (structures.includes("short") &&
          (!Number.isInteger(listLength) ||
            listLength < 1 ||
            listLength > maxListLength))
      )
        throw new AuctionError("市場構造の設定を確認してください。");
      robotConfig = {
        ...(target && { humanGroupSize: target }),
        size,
        structures,
        feedback: feedbackMode === "both",
        feedbackMode,
        scoring,
        riskTask: settings.riskTask ? riskTask : DEFAULT_RISK_CONFIG,
        roundTimeLimitSec,
        practiceEnabled,
        protocolVersion: 2,
        rounds,
        marketParameters,
        allocation: shuffle([...SIZES]),
        ...(feedbackMode === "balanced"
          ? { feedbackAllocation: shuffle([true, false]) }
          : {}),
      };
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
      } while (!(await claimCode(tx, code, "matching")));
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
  async join(code: string, nickname: string, pin: string) {
    const token = newToken();
    return this.db.transaction(async (tx) => {
      const r = await room(tx, code, true);
      const existing = (
        await tx.query<{ pin_hash: string }>(
          "SELECT pin_hash FROM matching_applicants WHERE room=$1 AND nickname=$2",
          [code, nickname],
        )
      ).rows[0];
      if (existing) {
        if (!passwordMatches(pin, existing.pin_hash))
          throw new AuctionError(
            "ニックネームまたは暗証番号を確認してください。",
            403,
          );
        await tx.query(
          "UPDATE matching_applicants SET token_hash=$3 WHERE room=$1 AND nickname=$2",
          [code, nickname, digest(token)],
        );
      } else {
        const open =
          (r.robot_config !== null || r.arrival_treatment !== null) &&
          r.capacity === 0;
        if (
          r.phase !== "waiting" ||
          r.joined >= (open ? MAX_ROOM_PARTICIPANTS : r.capacity)
        )
          throw new AuctionError("このルームの受付は終了しました。", 409);
        const order = r.joined + 1;
        const target = r.robot_config?.humanGroupSize;
        const group = target ? Math.ceil(order / target) : order;
        const firm = target ? ((order - 1) % target) + 1 : 1;
        if (open && r.robot_config && firm === 1) {
          await tx.query(
            "INSERT INTO matching_markets(room,market,mechanism) VALUES ($1,$2,'da')",
            [code, group],
          );
        }
        const {
          rows: [seat],
        } = await tx.query<{ market: number }>(
          r.arrival_treatment
            ? "INSERT INTO matching_applicants(room,market,applicant,admission_order,nickname,pin_hash,token_hash) VALUES ($1,0,$2,$2,$3,$4,$5) RETURNING market"
            : open
              ? "INSERT INTO matching_applicants(room,market,applicant,admission_order,nickname,pin_hash,token_hash) VALUES ($1,$6,$7,$2,$3,$4,$5) RETURNING market"
              : "UPDATE matching_applicants SET nickname=$3,pin_hash=$4,token_hash=$5 WHERE room=$1 AND admission_order=$2 RETURNING market",
          [
            code,
            order,
            nickname,
            passwordHash(pin),
            digest(token),
            ...(open && r.robot_config ? [group, firm] : []),
          ],
        );
        if (r.robot_config) {
          let configUpdated = false;
          if (
            open &&
            !target &&
            r.robot_config.size === "balanced" &&
            r.joined > 0 &&
            r.joined % SIZES.length === 0
          ) {
            r.robot_config.allocation = shuffle([...SIZES]);
            configUpdated = true;
          }
          const feedbackMode = resolveFeedbackMode(r.robot_config);
          if (
            open &&
            !target &&
            feedbackMode === "balanced" &&
            (!r.robot_config.feedbackAllocation?.length ||
              (r.joined > 0 && r.joined % 2 === 0))
          ) {
            r.robot_config.feedbackAllocation = shuffle([true, false]);
            configUpdated = true;
          }
          if (configUpdated) {
            await tx.query(
              "UPDATE matching_rooms SET robot_config=$2::jsonb WHERE code=$1",
              [code, JSON.stringify(r.robot_config)],
            );
          }
          const n =
            r.robot_config.size === "balanced"
              ? r.robot_config.allocation[(seat.market - 1) % SIZES.length]
              : r.robot_config.size;
          const seatFeedback =
            !target && feedbackMode === "balanced"
              ? (r.robot_config.feedbackAllocation ?? [true, false])[
                  (seat.market - 1) % 2
                ]
              : feedbackMode === "both";
          const runOptions = robotRunOptions(r.robot_config);
          const run =
            target && firm > 1
              ? (
                  await tx.query<{ robot_state: Run }>(
                    "SELECT robot_state FROM matching_applicants WHERE room=$1 AND market=$2 AND applicant=1",
                    [code, group],
                  )
                ).rows[0].robot_state
              : newRun(
                  target ?? n,
                  storedRobotRounds(r.robot_config),
                  seatFeedback,
                  randomInt(2 ** 32),
                  r.robot_config.marketParameters,
                  runOptions,
                );
          if (target) run.company = { group, firm, target };
          await saveRun(tx, code, seat.market, run, firm);
        }
        await tx.query(
          "UPDATE matching_rooms SET joined=joined+1 WHERE code=$1",
          [code],
        );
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
    const r = await room(this.db, code);
    const base = {
      profile: r.profile,
      byAttendance: r.arrival_treatment !== null,
      code,
      title: role === "teacher" ? r.title : "Matching",
      phase: r.phase,
      capacity: r.capacity,
      joined: r.joined,
    };
    if (r.robot_config) {
      const cfg = r.robot_config;
      const isLegacy = cfg.protocolVersion !== 2;
      const shared = {
        ...base,
        variant: "robot" as const,
        config: {
          ...(cfg.humanGroupSize && {
            humanGroupSize: cfg.humanGroupSize,
          }),
          size: cfg.size,
          structures: resolveStructures(cfg.structures),
          feedback: cfg.feedback,
          feedbackMode: resolveFeedbackMode(cfg),
          scoring: resolveScoring(cfg.scoring),
          riskTask: resolveRiskTask(cfg.riskTask, isLegacy),
          roundTimeLimitSec: resolveTimeLimit(cfg.roundTimeLimitSec),
          practiceEnabled: cfg.practiceEnabled ?? true,
          rounds: storedRobotRounds(cfg),
        },
      };
      const now = Date.now();
      if (role === "teacher") {
        requireTeacher(r, token);
        // Auto-settle any human groups whose round/review timers have expired.
        if (cfg.humanGroupSize && r.phase === "running") {
          const expired = await this.db.query<{ market: number }>(
            `SELECT market FROM matching_markets WHERE room=$1 AND market>0 AND (
               (result->>'deadline' IS NOT NULL AND (result->>'deadline')::bigint <= $2) OR
               (result->>'resultDeadline' IS NOT NULL AND (result->>'resultDeadline')::bigint <= $2)
             )`,
            [code, now],
          );
          for (const { market } of expired.rows) {
            await this.db.transaction(async (tx) => {
              const locked = await room(tx, code, false);
              if (locked.phase !== "running") return;
              await tx.query(
                "SELECT market FROM matching_markets WHERE room=$1 AND market=$2 FOR UPDATE",
                [code, market],
              );
              await syncHumanGroup(tx, code, market, now, false);
            });
          }
        }
        const { rows } = await this.db.query<Progress>(
          `SELECT nickname,(robot_view->>'n')::int AS n,robot_view->>'stage' AS stage,
          (robot_view->>'round')::int AS round,(robot_view->>'completed')::int AS completed,
          (robot_view->>'feedback')::boolean AS feedback,
          (robot_view->'company'->>'group')::int AS "group", (robot_view->'company'->>'firm')::int AS firm
          FROM matching_applicants WHERE room=$1 AND nickname IS NOT NULL ORDER BY admission_order`,
          [code],
        );
        let groups: HumanGroupSummary[] | undefined;
        if (cfg.humanGroupSize && r.phase !== "waiting") {
          const mRows = await this.db.query<{
            market: number;
            result: unknown;
          }>(
            "SELECT market,result FROM matching_markets WHERE room=$1 AND market>0 ORDER BY market",
            [code],
          );
          const byGroup = new Map<number, Progress[]>();
          for (const p of rows) {
            if (!p.group) continue;
            const list = byGroup.get(p.group) ?? [];
            list.push(p);
            byGroup.set(p.group, list);
          }
          groups = mRows.rows.map(({ market, result }) => {
            const members = byGroup.get(market) ?? [];
            const store = parseGroupStore(result);
            const activeRound =
              store.round || Math.max(0, ...members.map((m) => m.round));
            return {
              group: market,
              size: members.length,
              round: activeRound,
              ready: members.filter((m) => m.stage === "ready").length,
              submitted: members.filter((m) => m.stage === "submitted").length,
              inDecision: members.filter((m) => m.stage === "decision").length,
              inResult: members.filter((m) => m.stage === "result").length,
              done: members.filter((m) => m.stage === "done").length,
              deadline: store.deadline,
              resultDeadline: store.resultDeadline,
            };
          });
        }
        return {
          ...shared,
          role,
          studyLabel: MATCHING_VARIANT_LABELS.ja.robot,
          config: {
            ...shared.config,
            marketParameters: cfg.marketParameters ?? DEFAULT_MARKET_PARAMETERS,
          },
          progress: rows,
          ...(groups ? { groups } : {}),
          serverNow: Date.now(),
          finished: r.settled,
        };
      }
      const tokenHash = digest(token ?? "");
      const initial = await this.db.query<{
        market: number;
        applicant: number;
        robot_view: ParticipantState;
      }>(
        "SELECT market,applicant,robot_view FROM matching_applicants WHERE room=$1 AND token_hash=$2",
        [code, tokenHash],
      );
      if (!initial.rows[0])
        throw new AuctionError("もう一度入室してください。", 401);
      const { market, applicant: firm } = initial.rows[0];
      let view = initial.rows[0].robot_view;

      // Auto-advance expired deadlines (human groups or timed robot rounds)
      if (r.phase === "running") {
        if (cfg.humanGroupSize) {
          const mCheck = await this.db.query<{ result: unknown }>(
            "SELECT result FROM matching_markets WHERE room=$1 AND market=$2",
            [code, market],
          );
          const store = parseGroupStore(mCheck.rows[0]?.result);
          if (
            (store.deadline !== null && now >= store.deadline) ||
            (store.resultDeadline !== null && now >= store.resultDeadline)
          ) {
            await this.db.transaction(async (tx) => {
              const locked = await room(tx, code, false);
              if (locked.phase !== "running") return;
              await tx.query(
                "SELECT market FROM matching_markets WHERE room=$1 AND market=$2 FOR UPDATE",
                [code, market],
              );
              await syncHumanGroup(tx, code, market, now, false);
            });
            const refreshed = await this.db.query<{
              robot_view: ParticipantState;
            }>(
              "SELECT robot_view FROM matching_applicants WHERE room=$1 AND token_hash=$2",
              [code, tokenHash],
            );
            if (refreshed.rows[0]) view = refreshed.rows[0].robot_view;
          }
        } else if (
          view.stage === "decision" &&
          view.stageDeadline &&
          now >= view.stageDeadline
        ) {
          await this.db.transaction(async (tx) => {
            const { rows: sRows } = await tx.query<{ robot_state: Run }>(
              "SELECT robot_state FROM matching_applicants WHERE room=$1 AND token_hash=$2 FOR UPDATE",
              [code, tokenHash],
            );
            const cur = sRows[0]?.robot_state;
            if (
              cur &&
              cur.stage === "decision" &&
              cur.stageDeadline &&
              now >= cur.stageDeadline
            ) {
              const nextRun = transition(
                cur,
                cur.version,
                {
                  type: "choose",
                  keep: cur.L > 0 ? 100 : null,
                  timedOut: true,
                },
                now,
              );
              await saveRun(tx, code, market, nextRun, firm);
              view = participantState(nextRun);
            }
          });
        }
      }

      // Lazy counterfactual truthRank for large human groups with feedback enabled:
      // runs 1 single DA outside any group lock and caches on this seat only.
      if (
        cfg.humanGroupSize &&
        view.stage === "result" &&
        view.feedback &&
        view.L > 0 &&
        view.result &&
        !("truthRank" in view.result)
      ) {
        const { rows: detail } = await this.db.query<{
          robot_state: Run;
          market_result: unknown;
        }>(
          `SELECT a.robot_state, m.result AS market_result
           FROM matching_applicants a JOIN matching_markets m USING(room,market)
           WHERE a.room=$1 AND a.token_hash=$2`,
          [code, tokenHash],
        );
        const cur = detail[0]?.robot_state;
        const store = parseGroupStore(detail[0]?.market_result);
        const lastRec = cur?.records.at(-1);
        const choices = lastRec
          ? store.choices[String(lastRec.round)]
          : undefined;
        if (cur && lastRec && choices && choices.length === cur.n) {
          const truthRank = computeFirmTruthRank(
            cur.n,
            lastRec.structure,
            lastRec.seed,
            choices,
            firm - 1,
            cur.marketParameters,
          );
          const updatedRecords = cur.records.slice();
          updatedRecords[updatedRecords.length - 1] = {
            ...lastRec,
            truthRank,
          };
          const patched: Run = { ...cur, records: updatedRecords };
          await this.db.transaction(async (tx) => {
            const { rows: check } = await tx.query<{ robot_state: Run }>(
              "SELECT robot_state FROM matching_applicants WHERE room=$1 AND market=$2 AND applicant=$3 FOR UPDATE",
              [code, market, firm],
            );
            const live = check[0]?.robot_state;
            if (live && live.version === cur.version) {
              await saveRun(tx, code, market, patched, firm);
              view = participantState(patched);
            }
          });
        }
      }

      // Attach live group sync progress when waiting on groupmates.
      let groupSync: { ready: number; total: number } | undefined;
      if (
        cfg.humanGroupSize &&
        r.phase === "running" &&
        (view.stage === "ready" || view.stage === "submitted")
      ) {
        const targetStage = view.stage;
        const { rows: counts } = await this.db.query<{
          ready: number;
          total: number;
        }>(
          `SELECT
             count(*) FILTER (WHERE robot_view->>'stage' = $3 AND (robot_view->>'round')::int = $4)::int AS ready,
             count(*)::int AS total
           FROM matching_applicants WHERE room=$1 AND market=$2`,
          [code, market, targetStage, view.round],
        );
        if (counts[0]) groupSync = counts[0];
      }

      return {
        ...shared,
        role,
        participant: {
          ...view,
          serverNow: Date.now(),
          ...(groupSync ? { groupSync } : {}),
        },
      };
    }
    const design = roomDesign(r);
    const chenBase = {
      ...base,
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
               ARRAY(SELECT jsonb_object_keys(chen_history)) AS submitted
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
        markets: rows,
      };
    }
    const s = await applicant(
      this.db,
      code,
      token,
      !!r.chen_study && r.phase === "finished",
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
    action: "start" | "finish" | "configure",
    setting?: GroupingUpdate,
  ) {
    await this.db.transaction(async (tx) => {
      const r = await room(tx, code, true);
      requireTeacher(r, token);
      if (
        action === "start" &&
        (r.arrival_treatment || r.robot_config?.humanGroupSize) &&
        r.phase === "running"
      )
        return;
      const sharedStart =
        action === "start" && !!r.robot_config?.humanGroupSize;
      if (
        sharedStart &&
        (setting?.companyCount !== undefined ||
          setting?.informationLevel !== undefined ||
          setting?.condition !== undefined ||
          setting?.order !== undefined)
      )
        throw new AuctionError("グループ分けの設定を確認してください。");
      if ((setting && !sharedStart) || action === "configure") {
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
          r.chen_study = { ...r.chen_study, condition, order, round: 1 };
          await tx.query(
            "UPDATE matching_rooms SET chen_study=$2::jsonb WHERE code=$1",
            [code, JSON.stringify(r.chen_study)],
          );
        } else if (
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
          "UPDATE matching_rooms SET group_size=$2,profile=$3,requested_groups=$4,company_count=$5,information_level=$6 WHERE code=$1",
          [
            code,
            r.group_size,
            r.profile,
            r.requested_groups,
            companies,
            r.information_level,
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
        } else if (r.robot_config?.humanGroupSize) {
          await regroupCompanies(
            tx,
            r,
            setting ?? { by: "size", value: r.robot_config.humanGroupSize },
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
        if (r.chen_study)
          await recordRobotReports(tx, code, methodFor(r.chen_study));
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
    await this.db.transaction(async (tx) => {
      const r = await room(tx, code, true);
      const s = await applicant(tx, code, token);
      if (r.robot_config)
        throw new AuctionError("操作を確認してください。", 409);
      const base = roomDesign(r);
      const design = studyGroupDesign(
        base,
        r.chen_study,
        s.fit_seed,
        s.role_order,
      );
      if (!isRanking(report, design))
        throw new AuctionError("志望する企業を重複なく選んでください。");
      if (r.chen_study) {
        const study = r.chen_study,
          method = ORDERS[study.order][(roundNumber ?? 0) - 1];
        if (!method)
          throw new AuctionError("ラウンドを確認してください。", 409);
        const previous = s.chen_history[method];
        if (previous && previous.report.join(">") === report.join(">")) return;
        if (previous || study.round !== roundNumber || r.phase !== "running")
          throw new AuctionError("現在は提出できません。", 409);
        await tx.query(
          `UPDATE matching_applicants SET report=$4::jsonb,submitted_at=now(),chen_history=chen_history || jsonb_build_object($5::text,jsonb_build_object('report',$4::jsonb,'submittedAt',now())) WHERE room=$1 AND market=$2 AND applicant=$3`,
          [code, s.market, s.applicant, JSON.stringify(report), method],
        );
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
          design,
          s.published_lottery!,
        );
        await tx.query(
          "UPDATE matching_markets SET chen_grades=chen_grades || jsonb_build_object($3::text,$4::jsonb) WHERE room=$1 AND market=$2",
          [code, s.market, method, JSON.stringify(grade)],
        );
        const pending = await tx.query(
          "SELECT 1 FROM matching_markets WHERE room=$1 AND market>0 AND NOT (chen_grades ? $2::text) LIMIT 1",
          [code, method],
        );
        if (pending.rows.length) return;
        if (study.round === 3)
          await tx.query(
            "UPDATE matching_rooms SET phase='finished',settled=capacity/group_size WHERE code=$1",
            [code],
          );
        else {
          const next = { ...study, round: study.round + 1 };
          await tx.query(
            "UPDATE matching_rooms SET chen_study=$2::jsonb WHERE code=$1",
            [code, JSON.stringify(next)],
          );
          await tx.query(
            "UPDATE matching_applicants SET report=NULL,submitted_at=NULL WHERE room=$1 AND NOT is_bot",
            [code],
          );
          await recordRobotReports(tx, code, methodFor(next));
        }
        return;
      }
      if (s.report && s.report.join(">") === report.join(">")) return;
      if (s.report || r.phase !== "running")
        throw new AuctionError("現在は提出できません。", 409);
      await tx.query(
        "UPDATE matching_applicants SET report=$4::jsonb,submitted_at=now() WHERE room=$1 AND market=$2 AND applicant=$3",
        [code, s.market, s.applicant, JSON.stringify(report)],
      );
      const { rows } = await tx.query<{ report: Ranking }>(
        "SELECT report FROM matching_applicants WHERE room=$1 AND market=$2 AND report IS NOT NULL ORDER BY applicant",
        [code, s.market],
      );
      if (rows.length === design.truth.length) {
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
  }
  async forceGroup(code: string, token: string | undefined, group: number) {
    await this.db.transaction(async (tx) => {
      const r = await room(tx, code, false);
      requireTeacher(r, token);
      if (!r.robot_config?.humanGroupSize || r.phase !== "running")
        throw new AuctionError("現在は操作できません。", 409);
      const locked = await tx.query<{ market: number }>(
        "SELECT market FROM matching_markets WHERE room=$1 AND market=$2 FOR UPDATE",
        [code, group],
      );
      if (!locked.rows[0])
        throw new AuctionError("グループが見つかりません。", 404);
      await syncHumanGroup(tx, code, group, Date.now(), true);
    });
  }
  async robotAction(
    code: string,
    token: string | undefined,
    version: number,
    event: RobotEvent,
  ) {
    let needsRoomUpdateLock = event.type === "risk";
    if (event.type === "advance") {
      const { rows: rmRows } = await this.db.query<{ rm: string | null }>(
        "SELECT robot_config->'riskTask'->>'mode' AS rm FROM matching_rooms WHERE code=$1",
        [code],
      );
      if (rmRows[0]?.rm === "off") needsRoomUpdateLock = true;
    }
    await this.db.transaction(async (tx) => {
      // Independent participants may decide concurrently. Only completion
      // needs an exclusive room lock to update the number of finished runs.
      const { rows: rooms } = await tx.query<Room>(
        `SELECT * FROM matching_rooms WHERE code=$1 FOR ${needsRoomUpdateLock ? "UPDATE" : "SHARE"}`,
        [code],
      );
      const r = rooms[0];
      if (!r?.robot_config)
        throw new AuctionError("実験を確認してください。", 409);
      const maySyncGroup =
        Boolean(r.robot_config.humanGroupSize) &&
        (event.type === "choose" ||
          event.type === "practice_advance" ||
          event.type === "advance" ||
          event.type === "quiz");
      if (maySyncGroup) {
        // Take the market lock before any seat lock. Simultaneous final submissions settle once.
        await tx.query(
          `SELECT m.market FROM matching_markets m JOIN matching_applicants a USING(room,market)
          WHERE m.room=$1 AND a.token_hash=$2 FOR UPDATE OF m`,
          [code, digest(token ?? "")],
        );
      }
      const { rows } = await tx.query<{
        market: number;
        applicant: number;
        robot_state: Run;
      }>(
        "SELECT market,applicant,robot_state FROM matching_applicants WHERE room=$1 AND token_hash=$2 FOR UPDATE",
        [code, digest(token ?? "")],
      );
      if (!rows[0]) throw new AuctionError("もう一度入室してください。", 401);
      const state = rows[0].robot_state;
      if (
        r.phase !== "running" &&
        !(
          r.phase === "finished" &&
          state.stage === "done" &&
          (event.type === "risk" || event.type === "advance")
        )
      )
        throw new AuctionError("現在は提出できません。", 409);
      let updated: Run;
      const now = Date.now();
      try {
        updated = transition(state, version, event, now);
      } catch (error) {
        if (error instanceof ProtocolError)
          throw new AuctionError("画面を更新して操作を確認してください。", 409);
        throw error;
      }
      if (updated === state) return;
      const group = rows[0].market;
      await saveRun(tx, code, group, updated, rows[0].applicant);
      if (
        r.robot_config.humanGroupSize &&
        (updated.stage === "submitted" || updated.stage === "ready")
      ) {
        await syncHumanGroup(tx, code, group, now, false);
      }
      if (updated.stage === "done")
        await tx.query(
          "UPDATE matching_rooms SET settled=settled+1,phase=CASE WHEN settled+1=capacity THEN 'finished' ELSE phase END WHERE code=$1",
          [code],
        );
    });
  }
  async export(code: string, token?: string) {
    const r = await room(this.db, code);
    requireTeacher(r, token);
    if (r.robot_config) {
      const { rows } = await this.db.query<{
        market: number;
        nickname: string;
        robot_state: Run;
      }>(
        "SELECT CASE WHEN $2::boolean THEN admission_order ELSE market END AS market,nickname,robot_state FROM matching_applicants WHERE room=$1 AND robot_state IS NOT NULL ORDER BY 1",
        [code, !!r.robot_config.humanGroupSize],
      );
      return robotCsv(code, rows, !!r.robot_config.humanGroupSize);
    }
    if (r.chen_study) {
      const { rows } = await this.db.query<StudyExportGroup>(
        `SELECT m.market,m.role_order,m.published_lottery,m.fit_seed,
        CASE WHEN $2::boolean THEN m.chen_grades ELSE '{}'::jsonb END AS grades,
        jsonb_agg(jsonb_build_object('applicant',a.applicant,'nickname',a.nickname,'is_bot',a.is_bot,'history',a.chen_history) ORDER BY a.applicant) AS seats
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
      `SELECT m.market,m.mechanism,m.result,m.role_order,m.published_lottery,jsonb_agg(jsonb_build_object('applicant',a.applicant,'nickname',a.nickname,'is_bot',a.is_bot,'report',a.report,'submitted_at',a.submitted_at) ORDER BY a.applicant) AS seats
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
      `SELECT code,title,profile,group_size,requested_groups,robot_config,chen_study,arrival_treatment,phase,created_at,capacity,joined,CASE WHEN robot_config IS NOT NULL THEN (SELECT COALESCE(max((robot_view->>'round')::int),0) FROM matching_applicants WHERE room=code) ELSE 0 END AS current_round FROM matching_rooms`,
    );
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
        ? storedRobotRounds(r.robot_config)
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
        ? (r.requested_groups ??
          Math.ceil(
            (r.capacity || r.joined) / (r.robot_config.humanGroupSize ?? 1),
          ))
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
