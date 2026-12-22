import { z } from "zod";
import type { Sql } from "@/lib/server/database";
import { digest, equal } from "@/lib/server/auth";
import { AuctionError } from "@/lib/server/errors";
import { normalizeRobotConfig, type Run } from "../robot/protocol";
import { buildInfo, reportCsv, type Report, type Observation } from "./reports";

const count = z.number().int().min(0).max(2147483647);
const sample = z
  .object({
    id: z.string().uuid(),
    stage: z.enum([
      "waiting",
      "intro_cutoff",
      "quiz_p1",
      "intro_practice_p1",
      "practice_p1",
      "practice_p1_result",
      "block_intro",
      "decision",
      "result",
      "extension_notice",
      "done",
    ]),
    round: count.max(52),
    version: count,
    started: z.number().int().min(0).max(8640000000000000),
    elapsed: count,
    device: z.enum(["phone", "tablet", "desktop"]),
    width: count,
    height: count,
    touch: count,
    mouse: count,
    keyboard: count,
    pen: count,
    scrolls: count,
    depth: count.max(100),
    hidden: count,
    changes: count,
    reload: count.max(1),
    offline: count,
    online: count,
  })
  .strict();
export const batch = z
  .object({
    sessionTag: z.string().length(64),
    samples: z
      .array(sample)
      .min(1)
      .max(16)
      .refine(
        (list) =>
          new Set(list.map((s) => s.id.toLowerCase())).size === list.length,
      ),
  })
  .strict();
function denied(): never {
  throw new AuctionError("アクセスできません。", 403);
}
export async function collect(
  db: Sql,
  code: string,
  token: string | undefined,
  data: z.infer<typeof batch>,
) {
  if (
    !token ||
    !equal(data.sessionTag, digest("matching-recovery:" + code + ":" + token))
  )
    denied();
  // Authenticate the seat in the write itself. Never accept a participant ID from the browser.
  const { rows } = await db.query(
    `INSERT INTO matching_observations(room,participant,segment,visit,sample,build)
 SELECT a.room,a.admission_order,(s->>'id')::uuid,$3,s,$4::jsonb
 FROM matching_applicants a CROSS JOIN jsonb_array_elements($5::jsonb) s
 WHERE a.room=$1 AND a.token_hash=$2 AND a.robot_state->>'kp'='true'
 AND (SELECT count(*) FROM matching_observations o WHERE o.room=a.room AND o.participant=a.admission_order)<512
 AND (s->>'version')::int <= (a.robot_state->>'version')::int
 AND (s->>'round')::int <= (a.robot_state->>'round')::int
 ON CONFLICT(room,participant,segment) DO UPDATE SET sample=excluded.sample
 WHERE matching_observations.visit=excluded.visit AND
 (matching_observations.sample->>'elapsed')::int <= (excluded.sample->>'elapsed')::int
 RETURNING participant`,
    [
      code,
      digest(token),
      digest("observation:" + code + ":" + token),
      JSON.stringify(buildInfo()),
      JSON.stringify(data.samples),
    ],
  );
  if (!rows.length) denied();
}
export async function downloadReport(
  db: Sql,
  code: string,
  token: string | undefined,
  kind: Report,
) {
  if (!token) denied();
  const {
    rows: [room],
  } = await db.query<{ teacher_hash: string; robot_config: unknown }>(
    "SELECT teacher_hash,robot_config FROM matching_rooms WHERE code=$1 AND robot_config->>'kp'='true'",
    [code],
  );
  if (!room || !equal(room.teacher_hash, digest(token))) denied();
  const seats = await db.query<{ participant: number; run: Run }>(
    "SELECT admission_order AS participant,robot_state AS run FROM matching_applicants WHERE room=$1 AND robot_state->>'kp'='true' ORDER BY admission_order",
    [code],
  );
  const logs =
    kind === "practice"
      ? []
      : (
          await db.query<Observation>(
            "SELECT participant,visit,sample,build FROM matching_observations WHERE room=$1 ORDER BY participant,(sample->>'version')::int,(sample->>'started')::bigint",
            [code],
          )
        ).rows;
  return reportCsv(
    kind,
    code,
    normalizeRobotConfig(room.robot_config),
    seats.rows,
    logs,
  );
}
