import type { Sql } from "@/lib/server/database";
import { pilotProtocol } from "../protocol";

const retentionMs = 7 * 24 * 60 * 60 * 1000;

export async function deleteExpiredPggDemos(db: Sql) {
  // Use one database timestamp and leave busy rooms for the next run.
  // The foreign keys on seats, votes, rounds and swaps handle deletion.
  const { rows } = await db.query<{ deleted: number }>(
    `WITH expired AS (
       SELECT r.code FROM pgg_rooms r
       WHERE r.mode = 'demo' AND r.code ~ '^D-[0-9A-F]{16}$'
         AND r.created_at < floor(extract(epoch FROM CURRENT_TIMESTAMP) * 1000)::bigint - $1::bigint
         AND r.config->>'protocol' IS DISTINCT FROM $2::text
         AND r.password_hash = '' AND r.teacher_hash = ''
         AND NOT EXISTS (SELECT 1 FROM lab_room_registry WHERE code = r.code)
         AND NOT EXISTS (SELECT 1 FROM pgg_student_logins WHERE room = r.code)
       FOR UPDATE OF r SKIP LOCKED
     ), removed AS (
       DELETE FROM pgg_rooms r USING expired
       WHERE r.code = expired.code AND r.mode = 'demo'
       RETURNING 1
     )
     SELECT count(*)::int AS deleted FROM removed`,
    [retentionMs, pilotProtocol],
  );
  return rows[0].deleted;
}
