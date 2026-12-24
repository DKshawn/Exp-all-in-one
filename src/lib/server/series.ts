import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { stageOf } from "./room-safety";
import { seriesPayments, studentReceipt } from "./series-payments";
import type { EntryFields } from "../entry-fields";
import {
  MAX_SERIES_SIZE,
  type RoomSeries,
  type SeriesChoice,
  type SeriesStep,
} from "../experiment-series";
import { assertTeacherAccess, digest, equal } from "./auth";
import type { Database, Sql } from "./database";
import { AuctionError } from "./errors";
import {
  createStep,
  joinRoom,
  recoverRoom,
  removeRoom,
  type Credentials,
  type Session,
} from "./room-operations";

type StoredSeries = RoomSeries & { teacher_hash: string; revision: number };
type CreateInput = {
  steps: SeriesChoice[];
  requestId: string;
  password: string;
  entryFields: EntryFields;
};

// Native services use their normal transaction API. The outer transaction owns
// the commit so a failed admission or creation never leaves a partial series.
function scoped(db: Database, tx: Sql): Database {
  return {
    mode: db.mode,
    query: (sql, params) => tx.query(sql, params),
    transaction: (run) => run(tx),
  };
}
async function readSeries(tx: Sql, code: string, forUpdate = true) {
  const { rows } = await tx.query<StoredSeries>(
    "SELECT code,position,steps,teacher_hash,revision FROM lab_room_series WHERE code=$1" +
      (forUpdate ? " FOR UPDATE" : ""),
    [code],
  );
  if (!rows[0])
    throw new AuctionError(
      "実験の組み合わせが見つかりません。",
      404,
      "ROOM_NOT_FOUND",
    );
  return rows[0];
}
function requireTeacher(series: StoredSeries, token?: string) {
  if (!token || !equal(series.teacher_hash, digest(token)))
    throw new AuctionError("教員として再入室してください。", 401);
}

// Only the browser's random first-room credential can unlock later credentials.
// Neither the PIN nor any plaintext session token is persisted.
function seal(first: Session, remaining: Session[]) {
  const iv = randomBytes(12);
  const cipher = createCipheriv(
    "aes-256-gcm",
    Buffer.from(first.token, "hex"),
    iv,
  );
  cipher.setAAD(Buffer.from(first.code));
  return Buffer.concat([
    iv,
    cipher.update(JSON.stringify(remaining)),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64");
}
function unseal(first: Session, sealed: string): Session[] {
  const data = Buffer.from(sealed, "base64");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    Buffer.from(first.token, "hex"),
    data.subarray(0, 12),
  );
  decipher.setAAD(Buffer.from(first.code));
  decipher.setAuthTag(data.subarray(-16));
  return JSON.parse(
    Buffer.concat([
      decipher.update(data.subarray(12, -16)),
      decipher.final(),
    ]).toString("utf8"),
  );
}

// Lock the native room while checking its stopping point. Waiting rooms can
// be skipped explicitly. Live and paused experiments must be ended first.
export class SeriesService {
  constructor(private db: Database) {}
  async find(code: string) {
    const { rows } = await this.db.query<RoomSeries>(
      `SELECT s.code,s.position,s.steps FROM lab_room_registry r
    JOIN lab_room_series s ON s.code=r.series_code WHERE r.code=$1`,
      [code],
    );
    return rows[0] ?? null;
  }
  async create(input: CreateInput, key: string) {
    assertTeacherAccess(key);
    if (input.steps.length < 2 || input.steps.length > MAX_SERIES_SIZE)
      throw new AuctionError("実験数を確認してください。");
    return this.db.transaction(async (tx) => {
      await tx.query("SELECT pg_advisory_xact_lock(21434,hashtext($1))", [
        input.requestId,
      ]);
      const existing = await tx.query<{ code: string }>(
        "SELECT code FROM lab_room_series WHERE request_id=$1",
        [input.requestId],
      );
      if (existing.rows[0])
        throw new AuctionError(
          "作成済みです。" + existing.rows[0].code + " に再入室してください。",
          409,
          "SERIES_CREATED",
        );
      const db = scoped(this.db, tx);
      const steps: SeriesStep[] = [];
      const sessions: Session[] = [];
      for (const choice of input.steps) {
        try {
          const { code, token, title } = await createStep(
            db,
            choice,
            input.password,
            input.entryFields,
            key,
          );
          steps.push({ code, title, experiment: choice.experiment });
          sessions.push({ code, token });
        } catch (e) {
          if (e instanceof AuctionError)
            throw new AuctionError(
              "実験 " + (steps.length + 1) + " · " + e.message,
              e.status,
              e.code,
            );
          throw e;
        }
      }
      const root = sessions[0];
      await tx.query(
        "INSERT INTO lab_room_series(code,request_id,teacher_hash,steps) VALUES ($1,$2,$3,$4::jsonb)",
        [root.code, input.requestId, digest(root.token), JSON.stringify(steps)],
      );
      await tx.query(
        "UPDATE lab_room_registry SET series_code=$1 WHERE code=ANY($2::text[])",
        [root.code, steps.map((s) => s.code)],
      );
      return sessions;
    });
  }
  async join(code: string, input: Credentials, fields: EntryFields) {
    const result = await this.db.transaction(async (tx) => {
      // A single admission may reserve up to six seats during a classroom rush.
      await tx.query("SET LOCAL statement_timeout = '50s'");
      await tx.query("SET LOCAL lock_timeout = '45s'");
      const series = await readSeries(tx, code);
      const db = scoped(this.db, tx);
      const sessions: Session[] = [];
      for (const step of series.steps) {
        try {
          sessions.push(await joinRoom(db, step, input, fields));
        } catch (e) {
          // Commit failed PIN counters from the first room, without creating seats.
          if (
            !sessions.length &&
            e instanceof AuctionError &&
            e.code === "REENTRY_DENIED"
          )
            return e;
          throw e;
        }
      }
      const first = sessions[0];
      await tx.query(
        `INSERT INTO lab_series_members(series,login_hash,token_hash,sealed) VALUES ($1,$2,$3,$4)
     ON CONFLICT (series,login_hash) DO UPDATE SET token_hash=excluded.token_hash,sealed=excluded.sealed`,
        [
          code,
          digest(JSON.stringify([code, input.studentId])),
          digest(first.token),
          seal(first, sessions.slice(1)),
        ],
      );
      return series.position ? [first, sessions[series.position]] : [first];
    });
    if (result instanceof AuctionError) throw result;
    return result;
  }
  async recover(code: string, password: string) {
    const result = await this.db.transaction(async (tx) => {
      const series = await readSeries(tx, code);
      const db = scoped(this.db, tx);
      const sessions: Session[] = [];
      for (const step of series.steps) {
        try {
          sessions.push(await recoverRoom(db, step, password));
        } catch (e) {
          // Preserve native failed-login counters without rotating any sessions.
          if (
            !sessions.length &&
            e instanceof AuctionError &&
            [401, 403, 429].includes(e.status)
          )
            return e;
          throw e;
        }
      }
      await tx.query(
        "UPDATE lab_room_series SET teacher_hash=$2 WHERE code=$1",
        [code, digest(sessions[0].token)],
      );
      return sessions;
    });
    if (result instanceof AuctionError) throw result;
    return result;
  }
  async progress(
    code: string,
    role: "teacher" | "student",
    token: string | undefined,
    known: number,
  ) {
    if (!token) throw new AuctionError("再入室してください。", 401);
    if (role === "teacher") {
      const { rows } = await this.db.query<{ position: number }>(
        "SELECT position FROM lab_room_series WHERE code=$1 AND teacher_hash=$2",
        [code, digest(token)],
      );
      if (!rows[0])
        throw new AuctionError("教員として再入室してください。", 401);
      return { position: rows[0].position };
    }
    const { rows } = await this.db.query<{
      position: number;
      sealed: string | null;
    }>(
      `SELECT s.position,
   CASE WHEN s.position<>$3 THEN m.sealed END AS sealed FROM lab_room_series s
   JOIN lab_series_members m ON s.code=m.series WHERE s.code=$1 AND m.token_hash=$2`,
      [code, digest(token), known],
    );
    const member = rows[0];
    if (!member) throw new AuctionError("再入室してください。", 401);
    const { position, sealed } = member;
    const session =
      position && sealed
        ? unseal({ code, token }, sealed)[position - 1]
        : undefined;
    return { position, session };
  }
  async receipt(code: string, token?: string) {
    if (!token) throw new AuctionError("再入室してください。", 401);
    return this.db.transaction((tx) => studentReceipt(tx, code, digest(token)));
  }
  async payments(code: string, token?: string, minutes?: number) {
    return this.db.transaction(async (tx) => {
      const series = await readSeries(tx, code);
      requireTeacher(series, token);
      return seriesPayments(tx, series, minutes);
    });
  }
  async transition(code: string, token?: string) {
    return this.db.transaction(async (tx) => {
      const series = await readSeries(tx, code, false);
      requireTeacher(series, token);
      const current = series.steps[series.position];
      const stage = await stageOf(tx, current, false);
      const participants = (
        await tx.query<{ n: number }>(
          "SELECT count(*)::int n FROM lab_series_members WHERE series=$1",
          [code],
        )
      ).rows[0].n;
      return {
        position: series.position,
        revision: series.revision,
        stage,
        participants,
      };
    });
  }
  async advance(
    code: string,
    position: number,
    token?: string,
    intent: "next" | "skip" | "back" = "next",
    expectedRevision?: number,
    participants?: number,
  ) {
    return this.db.transaction(async (tx) => {
      const series = await readSeries(tx, code);
      requireTeacher(series, token);
      const target = position + (intent === "back" ? -1 : 1);
      if (
        position !== series.position ||
        !series.steps[target] ||
        (expectedRevision !== undefined && expectedRevision !== series.revision)
      )
        throw new AuctionError(
          "現在の実験を確認してください。",
          409,
          "SERIES_CHANGED",
        );
      const stage = await stageOf(tx, series.steps[position]);
      if (stage === "active" || stage === "survey")
        throw new AuctionError(
          stage === "survey"
            ? "質問票を終了してから次に進んでください。"
            : "現在の実験を終了してから次に進んでください。",
          409,
          "SERIES_RUNNING",
        );
      if (
        (intent === "back" && stage !== "empty") ||
        (intent === "next" && stage !== "finished") ||
        (intent === "skip" && stage === "finished")
      )
        throw new AuctionError(
          "実施状況をもう一度確認してください。",
          409,
          "SERIES_CHANGED",
        );
      if (
        participants !== undefined &&
        (
          await tx.query<{ n: number }>(
            "SELECT count(*)::int n FROM lab_series_members WHERE series=$1",
            [code],
          )
        ).rows[0].n !== participants
      )
        throw new AuctionError(
          "入室人数が変わりました。",
          409,
          "SERIES_CHANGED",
        );
      await tx.query(
        "UPDATE lab_room_series SET position=$2,revision=revision+1 WHERE code=$1",
        [code, target],
      );
      return target;
    });
  }
  async remove(code: string, key: string) {
    assertTeacherAccess(key);
    await this.db.transaction(async (tx) => {
      const series = await readSeries(tx, code);
      const db = scoped(this.db, tx);
      for (const step of series.steps.slice().reverse())
        await removeRoom(db, step, key);
    });
  }
}
