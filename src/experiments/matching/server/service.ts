import { randomInt } from "node:crypto";
import { resultsCsv, type ExportSeat } from "../export";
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
import {
  evaluate,
  MECHANISMS,
  type Ranking,
  type Mechanism,
  type MarketResult,
} from "../engine";
import {
  maxMarkets,
  type Treatment,
  type Phase,
  type Market,
  type View,
} from "../model";

import { designFor, drawLottery, isRanking, type Profile } from "../design";

type Room = {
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
  market: number;
  applicant: number;
  nickname: string | null;
  pin_hash: string | null;
  report: Ranking | null;
  mechanism: Mechanism;
  result: MarketResult["rows"][number] | null;
};

function shuffle<T>(items: T[]) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
async function room(tx: Sql, code: string, lock = false) {
  const { rows } = await tx.query<Room>(
    `SELECT * FROM matching_rooms WHERE code=$1${lock ? " FOR UPDATE" : ""}`,
    [code],
  );
  if (!rows[0]) throw new AuctionError("ルームが見つかりません。", 404);
  return rows[0];
}
function requireTeacher(r: Room, token?: string) {
  if (!token || !equal(digest(token), r.teacher_hash))
    throw new AuctionError("教員として再入室してください。", 401);
}
async function applicant(tx: Sql, code: string, token?: string) {
  const { rows } = await tx.query<Seat>(
    `SELECT a.market,a.applicant,a.report,m.mechanism,m.result->'rows'->(a.applicant-1) AS result
    FROM matching_applicants a JOIN matching_markets m USING(room,market) WHERE a.room=$1 AND a.token_hash=$2`,
    [code, digest(token ?? "")],
  );
  if (!rows[0]) throw new AuctionError("もう一度入室してください。", 401);
  return rows[0];
}
export class MatchingService {
  constructor(private db: Database) {}
  async create(
    title: string,
    password: string,
    groups: number,
    treatment: Treatment,
    key: string,
    profile: Profile = "formal",
  ) {
    assertTeacherAccess(key);
    const size = designFor(profile).truth.length;
    if (
      !Number.isInteger(groups) ||
      groups < 1 ||
      groups > maxMarkets(profile) ||
      (treatment !== "balanced" && !MECHANISMS.includes(treatment))
    )
      throw new AuctionError("設定を確認してください。");
    const token = newToken(),
      hash = passwordHash(password);
    const mechanisms: Mechanism[] = [];
    while (mechanisms.length < groups)
      mechanisms.push(
        ...(treatment === "balanced" ? shuffle([...MECHANISMS]) : [treatment]),
      );
    const admission = shuffle(
      Array.from({ length: groups * size }, (_, i) => i + 1),
    );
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
        "INSERT INTO matching_rooms(code,title,password_hash,teacher_hash,created_at,capacity,profile) VALUES ($1,$2,$3,$4,$5,$6,$7)",
        [code, title, hash, digest(token), Date.now(), groups * size, profile],
      );
      await tx.query(
        "INSERT INTO matching_markets(room,market,mechanism) SELECT $1,n,mechanism FROM unnest($2::text[]) WITH ORDINALITY AS t(mechanism,n)",
        [code, mechanisms.slice(0, groups)],
      );
      await tx.query(
        `INSERT INTO matching_applicants(room,market,applicant,admission_order)
        SELECT $1,(n-1)/$3::integer+1,(n-1)%$3::integer+1,admission FROM unnest($2::integer[]) WITH ORDINALITY AS t(admission,n)`,
        [code, admission, size],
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
        if (r.phase !== "waiting" || r.joined >= r.capacity)
          throw new AuctionError("このルームの受付は終了しました。", 409);
        await tx.query(
          "UPDATE matching_applicants SET nickname=$3,pin_hash=$4,token_hash=$5 WHERE room=$1 AND admission_order=$2",
          [code, r.joined + 1, nickname, passwordHash(pin), digest(token)],
        );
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
  ): Promise<View> {
    const r = await room(this.db, code);
    const base = {
      profile: r.profile,
      code,
      title: r.title,
      phase: r.phase,
      capacity: r.capacity,
      joined: r.joined,
    };
    if (role === "teacher") {
      requireTeacher(r, token);
      const { rows } = await this.db.query<Market>(
        `SELECT m.market,m.mechanism,m.result,count(a.report)::int AS submitted
        FROM matching_markets m JOIN matching_applicants a USING(room,market) WHERE m.room=$1 GROUP BY m.room,m.market ORDER BY m.market`,
        [code],
      );
      return { ...base, role, markets: rows };
    }
    const s = await applicant(this.db, code, token);
    return {
      ...base,
      role,
      market: s.market,
      applicant: s.applicant,
      truth: designFor(r.profile).truth[s.applicant - 1],
      mechanism: s.mechanism,
      report: s.report,
      result: s.result,
    };
  }
  async command(
    code: string,
    token: string | undefined,
    action: "start" | "finish",
  ) {
    await this.db.transaction(async (tx) => {
      const r = await room(tx, code, true);
      requireTeacher(r, token);
      if (
        action === "start" &&
        (r.phase !== "waiting" || r.joined !== r.capacity)
      )
        throw new AuctionError("全員の入室を待ってください。", 409);
      if (action === "finish" && r.phase === "waiting")
        throw new AuctionError("まだ開始していません。", 409);
      await tx.query("UPDATE matching_rooms SET phase=$2 WHERE code=$1", [
        code,
        action === "start" ? "running" : "finished",
      ]);
    });
  }
  async submit(code: string, token: string | undefined, report: Ranking) {
    await this.db.transaction(async (tx) => {
      const r = await room(tx, code, true);
      const s = await applicant(tx, code, token);
      const design = designFor(r.profile);
      if (!isRanking(report, design))
        throw new AuctionError("すべての企業を重複なく順位付けしてください。");
      if (s.report && s.report.join("") === report.join("")) return;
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
        const result = evaluate(
          s.mechanism,
          rows.map((row) => row.report),
          design,
          drawLottery(design, randomInt),
        );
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
  async export(code: string, token?: string) {
    const r = await room(this.db, code);
    requireTeacher(r, token);
    // Read the result once per market, not once per applicant.
    const { rows } = await this.db.query<{
      market: number;
      mechanism: Mechanism;
      result: MarketResult | null;
      seats: Omit<ExportSeat, "result" | "market" | "mechanism">[];
    }>(
      `SELECT m.market,m.mechanism,m.result,jsonb_agg(jsonb_build_object('applicant',a.applicant,'nickname',a.nickname,'report',a.report,'submitted_at',a.submitted_at) ORDER BY a.applicant) AS seats
      FROM matching_markets m JOIN matching_applicants a USING(room,market) WHERE m.room=$1 GROUP BY m.room,m.market ORDER BY m.market`,
      [code],
    );
    return resultsCsv(
      code,
      rows.flatMap(({ seats, ...market }) =>
        seats.map((s) => ({ ...s, ...market })),
      ),
      r.profile,
    );
  }
  async list(key: string): Promise<RoomSummary[]> {
    assertTeacherAccess(key);
    const { rows } = await this.db.query<Room>(
      "SELECT code,title,profile,phase,created_at,capacity,joined FROM matching_rooms",
    );
    return rows.map((r) => ({
      experiment: "matching",
      code: r.code,
      title: r.title,
      createdAt: Number(r.created_at),
      phase: r.phase,
      round: r.phase === "waiting" ? 0 : 1,
      totalRounds: 1,
      participantCount: r.joined,
      capacity: r.capacity,
      marketCount: r.capacity / designFor(r.profile).truth.length,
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
