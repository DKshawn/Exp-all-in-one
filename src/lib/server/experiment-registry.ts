import {
  DEFAULT_ENTRY_FIELDS,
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
  entryFields: EntryFields = DEFAULT_ENTRY_FIELDS,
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
  }>("SELECT experiment,entry_fields FROM lab_room_registry WHERE code=$1", [
    code,
  ]);
  const room = result.rows[0];
  if (!room) return null;
  if (!isEntryFields(room.entry_fields))
    throw new Error("Invalid room entry settings");
  return { experiment: room.experiment, entryFields: room.entry_fields };
}
