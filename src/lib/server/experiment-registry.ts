import { AuctionError } from "./errors";
import {
  LEGACY_ENTRY_FIELDS,
  isEntryFields,
  type EntryFields,
} from "../entry-fields";
import { database, type Database, type Sql } from "./database";

export type Experiment =
  "institutions" | "emh" | "judgment" | "evolution" | "pgg" | "matching";
export async function claimCode(
  tx: Sql,
  code: string,
  experiment: Experiment,
  entryFields: EntryFields = LEGACY_ENTRY_FIELDS,
) {
  const result = await tx.query(
    "INSERT INTO lab_room_registry (code, experiment, entry_fields) VALUES ($1, $2, $3::jsonb) ON CONFLICT DO NOTHING RETURNING code",
    [code, experiment, JSON.stringify(entryFields)],
  );
  return result.rows.length > 0;
}
export async function experimentFor(
  code: string,
  db?: Database,
): Promise<Experiment | null> {
  const result = await (db ?? (await database())).query<{
    experiment: Experiment;
  }>("SELECT experiment FROM lab_room_registry WHERE code = $1", [code]);
  return result.rows[0]?.experiment ?? null;
}

export async function entryFor(code: string, db?: Database) {
  const result = await (db ?? (await database())).query<{
    experiment: Experiment;
    entry_fields: unknown;
    series_code: string | null;
    judgment: boolean;
  }>(
    `SELECT experiment,entry_fields,series_code,series_code IS NOT NULL AND EXISTS (
    SELECT 1 FROM lab_room_registry s WHERE s.series_code=r.series_code AND s.experiment='judgment'
  ) AS judgment FROM lab_room_registry r WHERE code=$1`,
    [code],
  );
  const room = result.rows[0];
  if (!room) return null;
  if (!isEntryFields(room.entry_fields))
    throw new Error("Invalid room entry settings");
  return {
    experiment: room.experiment,
    entryFields: room.entry_fields,
    ...(room.series_code && {
      seriesCode: room.series_code,
      judgment: room.judgment,
    }),
  };
}

// Teachers may review or export a previous room but cannot start it again.
export async function requireCurrentRoom(code: string, db?: Database) {
  const { rows } = await (db ?? (await database())).query(
    `SELECT 1 FROM lab_room_registry r JOIN lab_room_series s ON s.code=r.series_code
   WHERE r.code=$1 AND (s.steps->s.position->>'code')<>r.code`,
    [code],
  );
  if (rows.length)
    throw new AuctionError(
      "操作できるのは現在の実験だけです。",
      409,
      "SERIES_INACTIVE",
    );
}
