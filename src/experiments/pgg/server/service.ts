import { randomBytes, randomInt } from "node:crypto";
import {
  database,
  databaseTime,
  type Sql,
  type Database,
} from "@/lib/server/database";
import { claimCode } from "@/lib/server/experiment-registry";
import {
  newToken,
  digest,
  equal,
  passwordHash,
  passwordMatches,
  assertTeacherAccess,
} from "@/lib/server/auth";
import type { RoomSummary } from "@/lib/room-management";
import {
  CONSENT,
  amount,
  assign,
  check,
  exchange,
  newSeat,
  prepare,
  quizCases,
  settle,
  type Mode,
  type Config,
  type Clock,
  type Seat,
  type Row,
  type Vote,
} from "../rules";

type Input = Record<string, unknown>;
type Terms = Record<string, string>;
type Room = {
  code: string;
  mode: Mode;
  title: string;
  created_at: string;
  config: Config;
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
function approval(): Terms {
  let a: Input = {};
  try {
    a = JSON.parse(process.env.PGG_FORMAL_APPROVAL_JSON ?? "{}") ?? {};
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
    const current = approval();
    check(
      approvalFields.every((k) => current[k] === r.terms[k]),
      "承認内容が変更されました。新しいルームが必要です。",
      403,
    );
  }
}
async function load(tx: Sql, code: string) {
  const r = (
    await tx.query<Room>("SELECT * FROM pgg_rooms WHERE code=$1 FOR UPDATE", [
      code,
    ])
  ).rows[0];
  check(r, "ルームが見つかりません。", 404);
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
  check(!c.paused && c.phase !== "done", "現在は進行できません。");
  if (c.phase === "lobby") {
    approved(r);
    const all = await seats(tx, r.code);
    check(
      all.length === r.config.size && all.every((p) => p.ready && !p.left),
      "全員の同意と準備が必要です。",
    );
    assign(all, Number(r.seed));
    await saveRoster(tx, r.code, all);
    c.phase = "countdown";
    now = await time(tx);
  } else if (c.phase === "open") {
    const entries = await votes(tx, r);
    check(
      missing || entries.length === r.config.size,
      "未回答があります。欠測として締切を選択してください。",
    );
    const rows = settle(await seats(tx, r.code), entries, c.round);
    await tx.query("INSERT INTO pgg_rounds VALUES($1,$2,$3::jsonb)", [
      r.code,
      c.round,
      JSON.stringify(rows),
    ]);
    c.phase = "feedback";
  } else if (c.round === r.config.rounds) {
    c.phase = "done";
  } else {
    if (c.round === 8) {
      const all = await seats(tx, r.code);
      const operator =
        r.mode === "demo"
          ? all.find((seat) => seat.demoArmPreference)
          : undefined;
      r.allocation = exchange(
        all,
        await history(tx, r.code),
        r.config,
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
    c.phase = "open";
  }
  if (c.phase === "open") {
    c.opened = now;
    if (r.mode === "demo")
      await tx.query(
        "INSERT INTO pgg_votes(room,round,id,amount,elapsed) SELECT room,$2,id,(id+$2)%21,0 FROM pgg_seats WHERE room=$1 AND id<29",
        [r.code, c.round],
      );
  }
  c.rev++;
  c.deadline = c.phase === "done" ? null : now + 10000;
  c.remaining = null;
  await saveClock(tx, r);
}
async function monitor(tx: Sql, r: Room, n: number) {
  const live = r.clock.phase === "open" && r.clock.round === n;
  type Member = {
    label: string;
    amount: number | null;
    status: string;
    score: number | null;
  };
  const groups: Member[][] = Array.from(
    { length: n ? r.config.size / 5 : 0 },
    () => [],
  );
  if (live) {
    const submitted = new Map(
      (await votes(tx, r)).map((v) => [v.id, v.amount]),
    );
    for (const p of await seats(tx, r.code)) {
      groups[p.group!].push({
        label: p.label!,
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
    for (const p of await previous(tx, r.code, n))
      groups[p.group].push({
        label: p.label,
        amount: p.amount,
        status: p.status,
        score: p.feedback.score,
      });
  }
  return { round: n, settled: !!n && !live, groups };
}
async function counts(tx: Sql, r: Room) {
  const result = await tx.query<{
    joined: number;
    ready: number;
    submitted: number;
  }>(
    `SELECT count(*)::int joined,count(*) FILTER(WHERE profile->>'ready'='true' AND profile->>'left'='false')::int ready,
 (SELECT count(*)::int FROM pgg_votes WHERE room=$1 AND round=$2) submitted FROM pgg_seats WHERE room=$1`,
    [r.code, r.clock.round],
  );
  return result.rows[0];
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
    config: Config,
    aiSeats = 0,
  ) {
    check(
      aiSeats === 0 ||
        (mode === "practice" &&
          Number.isInteger(aiSeats) &&
          aiSeats > 0 &&
          aiSeats <= config.size),
      "AI は予備実験用ルームの空席に参加できます。",
    );
    const terms = mode === "formal" ? approval() : {};
    check(
      [30, 60, 90, 120, 150].includes(config.size) &&
        (mode !== "formal" || config.size === 150) &&
        (mode !== "demo" || config.size === 30) &&
        Number.isInteger(config.rounds) &&
        config.rounds >= 1 &&
        config.rounds <= 24 &&
        ["ABC", "AAA", "BBB", "CCC"].includes(config.arms) &&
        [6, 8].includes(config.window) &&
        typeof config.single === "boolean" &&
        typeof config.conditional === "boolean",
      "設定が無効です。",
    );
    const token = newToken(),
      tickets = Array.from({ length: config.size - aiSeats }, () =>
        randomBytes(14).toString("base64url"),
      );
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
        } while (!(await claimCode(tx, code, "pgg")));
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
      await tx.query(
        "INSERT INTO pgg_rooms(code,mode,title,created_at,password_hash,teacher_hash,config,terms,seed,clock) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10::jsonb)",
        [
          code,
          mode,
          title,
          now,
          hash,
          mode === "demo" ? "" : digest(token),
          JSON.stringify(config),
          JSON.stringify(terms),
          randomInt(2 ** 24) * 2 ** 28 + randomInt(2 ** 28),
          JSON.stringify(clock),
        ],
      );
      if (mode === "demo") {
        const bots = Array.from({ length: 30 }, (_, i) => {
          const p = newSeat(i, now);
          if (i < 29) {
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
            prepare(p, "quiz", { quiz: [20, 28] }, config, mode);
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
            hash: i === 29 ? digest(token) : digest(newToken()),
          };
        });
        await tx.query(
          "INSERT INTO pgg_seats SELECT $1,(p->'profile'->>'id')::int,p->>'hash',p->'profile' FROM jsonb_array_elements($2::jsonb) AS p",
          [code, JSON.stringify(bots)],
        );
      } else
        await tx.query(
          "INSERT INTO pgg_tickets SELECT $1,h FROM jsonb_array_elements_text($2::jsonb) h",
          [code, JSON.stringify(tickets.map(digest))],
        );
      return { code, token, tickets: mode === "demo" ? [] : tickets };
    });
  }
  async entry(code: string, ticket: string, agree?: string) {
    return this.db.transaction(async (tx) => {
      const r = await load(tx, code);
      check(
        r.mode !== "demo" && r.clock.phase === "lobby",
        "入室できません。",
        403,
      );
      const hash = digest(ticket);
      check(
        (
          await tx.query(
            "SELECT 1 FROM pgg_tickets WHERE room=$1 AND hash=$2",
            [code, hash],
          )
        ).rows.length,
        "参加券を確認してください。",
        403,
      );
      approved(r);
      if (agree === undefined)
        return {
          code,
          mode: r.mode,
          rounds: r.config.rounds,
          terms: r.terms,
          version: CONSENT,
        };
      check(agree === CONSENT, "現在の説明への同意が必要です。");
      const token = newToken(),
        { joined } = await counts(tx, r);
      check(joined < r.config.size, "満室です。");
      await tx.query("DELETE FROM pgg_tickets WHERE room=$1 AND hash=$2", [
        code,
        hash,
      ]);
      await tx.query("INSERT INTO pgg_seats VALUES($1,$2,$3,$4::jsonb)", [
        code,
        joined,
        digest(token),
        JSON.stringify(newSeat(joined, await this.time(tx))),
      ]);
      return { code, token };
    });
  }
  async joinAi(code: string, nickname: string, key: string) {
    assertTeacherAccess(key);
    return this.db.transaction(async (tx) => {
      const r = await load(tx, code);
      check(
        r.mode === "practice" && r.clock.phase === "lobby",
        "AI は入室受付中の予備実験用ルームに参加できます。",
        409,
      );
      const { joined } = await counts(tx, r);
      check(joined < r.config.size, "満室です。", 409);
      const token = newToken();
      const profile: Seat = {
        ...newSeat(joined, await this.time(tx)),
        aiName: nickname,
        consent: null,
        accepted: null,
      };
      await tx.query("INSERT INTO pgg_seats VALUES($1,$2,$3,$4::jsonb)", [
        code,
        joined,
        digest(token),
        JSON.stringify(profile),
      ]);
      return token;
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
      Pick<
        Room,
        "code" | "title" | "created_at" | "clock" | "config" | "mode"
      > & {
        count: number;
      }
    >(
      "SELECT code,title,created_at,clock,config,mode,(SELECT count(*)::int FROM pgg_seats WHERE room=code) AS count FROM pgg_rooms WHERE mode<>'demo'",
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
      admissionRemaining:
        r.mode === "practice" && r.clock.phase === "lobby"
          ? r.config.size - r.count
          : undefined,
      capacity: r.config.size,
      marketCount: r.config.size / 5,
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
    return this.db.transaction(async (tx) => {
      const r = await load(tx, code),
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
            "SELECT profile FROM pgg_seats WHERE room=$1 AND token_hash=$2",
            [code, digest(token)],
          )
        ).rows[0]?.profile;
        check(p && !p.left, "再入室してください。", 401);
      }
      const now = await this.time(tx);
      // Advance on the persisted schedule even after suspension or an idle server.
      while (c.deadline !== null && now >= c.deadline) {
        await advance(tx, r, c.deadline, true);
      }
      const clock = {
        ...c,
        deadline: c.deadline === null ? null : c.deadline / 1000,
        remaining: c.remaining === null ? null : c.remaining / 1000,
        serverTime: now / 1000,
      };
      if (op === "host") {
        check(role === "teacher", "教員専用です。", 403);
        return {
          ...cfg,
          ...clock,
          mode: r.mode,
          ...(await counts(tx, r)),
          monitor: await monitor(tx, r, c.round),
        };
      }
      if (op === "roundResults") {
        check(role === "teacher" || r.mode === "demo", "教員専用です。", 403);
        const n = d.round;
        check(
          typeof n === "number" &&
            Number.isInteger(n) &&
            n >= 1 &&
            n <= c.round - Number(c.phase === "open"),
          "未確定の回です。",
        );
        return monitor(tx, r, n);
      }
      if (op === "export") {
        check(role === "teacher" && r.mode !== "demo", "教員専用です。", 403);
        return {
          config: {
            ...cfg,
            ...clock,
            opened: c.opened / 1000,
            code,
            mode: r.mode,
            seed: Number(r.seed),
            consentVersion: CONSENT,
            terms: r.terms,
            prng: "python-random-mt19937-v3",
            answerSeconds: 10,
            feedbackSeconds: 10,
          },
          participants: (await seats(tx, code)).map((s) => ({
            ...s,
            ...(s.practiceRounds[0]
              ? {
                  practice: {
                    own: s.practiceRounds[0].own,
                    others: 16,
                    score: s.practiceRounds[0].score,
                  },
                }
              : {}),
          })),
          allocation: r.allocation,
          rounds: await history(tx, code),
        };
      }
      if (
        [
          "advance",
          "pause",
          "resume",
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
        if (op === "demoSetArm") {
          check(
            p && c.round <= 8 && !r.allocation.length,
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
              c.phase === "open" ||
              c.phase === "feedback",
            "進行中のみ操作できます。",
          );
          const pause = op === "pause" || op === "demoPause";
          if (pause !== c.paused) {
            if (pause) {
              c.remaining =
                c.deadline === null ? null : Math.max(0, c.deadline - now);
              c.deadline = null;
            } else {
              c.deadline = c.remaining === null ? null : now + c.remaining;
              c.remaining = null;
            }
            c.paused = pause;
          }
          c.rev++;
          await saveClock(tx, r);
        } else if (op === "demoEnd") {
          c.paused = false;
          if (c.phase === "open") await advance(tx, r, now, true);
          c.phase = "done";
          c.deadline = c.remaining = null;
          c.rev++;
          await saveClock(tx, r);
        } else {
          if (op === "demoSkip" && p && !p.ready && c.phase === "lobby") {
            Object.assign(p, {
              ready: true,
              pre: null,
              curve: null,
              type: "unknown",
              demoSkippedPreparation: true,
            });
            p.quiz ??= null;
            await saveRoster(tx, code, [p]);
          }
          check(c.phase !== "countdown", "第1回の開始をお待ちください。", 409);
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
        const last = c.round - Number(c.phase === "open"),
          row = (await previous(tx, code, last)).find((x) => x.id === p.id);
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
          rounds: cfg.rounds,
          single: cfg.single,
          conditional: cfg.conditional,
          ready: p.ready,
          submitted: !!vote,
          submittedValue: vote?.amount,
          showRegroupNotice:
            c.round === 9 && c.phase === "open" && !!assignment?.movers.length,
          feedback: row ? { ...row.feedback, ownLabel: row.label } : null,
          previous: last,
          ...(r.mode === "demo"
            ? {
                demoArm: assignment?.arm ?? p.demoArmPreference ?? "auto",
                demoGroupChanged: !!assignment?.movers.length,
                counts: await counts(tx, r),
                monitor:
                  d.monitor === true
                    ? await monitor(tx, r, c.round)
                    : undefined,
              }
            : {}),
          ...(!p.ready && c.phase === "lobby"
            ? {
                stage:
                  p.quiz !== undefined
                    ? "pre"
                    : p.practiceReviewed === 2
                      ? "quiz"
                      : p.practiceRounds.length > p.practiceReviewed
                        ? "practiceFeedback"
                        : "practice",
                practiceRounds: p.practiceRounds,
                practiceTotal: 2,
                practiceRound: p.practiceReviewed + 1,
                practiceOthers: 16,
                quizCases,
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
      if (op === "leave") {
        p.left = true;
        await saveRoster(tx, code, [p]);
        return {};
      }
      check(!c.paused, "一時停止中です。");
      if (op === "vote") {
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
