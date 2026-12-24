import type { Sql, Database } from "./database";
import { AuctionError } from "./errors";
import type { SeriesStep } from "../experiment-series";
import type { Experiment } from "./experiment-registry";
import { assertTeacherAccess } from "./auth";
import { removeRoom } from "./room-operations";

export type Stage = "empty" | "ready" | "active" | "survey" | "finished";
type Step = Pick<SeriesStep, "code" | "experiment">;
// Hold the native room lock through the decision. A reserved seat by itself
// does not mean the next experiment has started.
const states: Record<Experiment, string> = {
  matching:
    "SELECT CASE WHEN phase='waiting' AND controls->>'startsAt' IS NULL THEN 'empty' WHEN phase='finished' THEN 'finished' ELSE 'active' END AS stage FROM matching_rooms WHERE code=$1 FOR UPDATE",
  pgg: `SELECT CASE WHEN clock->>'phase'='done' THEN
   CASE WHEN config->>'pairedRevision'='2' AND NOT coalesce((clock->>'released')::boolean,false) THEN 'survey' ELSE 'finished' END
   WHEN clock->>'phase'='lobby' AND clock->>'quizStarted' IS NULL AND clock->>'preStarted' IS NULL AND NOT EXISTS (
     SELECT 1 FROM pgg_seats WHERE room=$1 AND profile->>'robot' IS NULL AND (profile->>'tourPending' IS DISTINCT FROM 'true' OR profile->>'ready'='true' OR profile->>'left'='true')) THEN 'empty'
    ELSE 'active' END AS stage FROM pgg_rooms WHERE code=$1 FOR UPDATE`,
  evolution: `SELECT CASE game->>'phase' WHEN 'open' THEN 'empty' WHEN 'ready' THEN 'ready' WHEN 'finished' THEN 'finished' ELSE 'active' END AS stage FROM evolution_rooms WHERE code=$1 FOR UPDATE`,
  judgment: `SELECT CASE WHEN state->>'activeLesson' IS NOT NULL THEN 'active' WHEN (state->>'lessonCount')::int>0 THEN 'finished' ELSE 'empty' END AS stage FROM judgment_rooms WHERE code=$1 FOR UPDATE`,
  emh: `SELECT CASE WHEN state->>'status'='open' THEN 'empty' WHEN state->>'status'='assigned' THEN 'ready' WHEN (SELECT bool_and(state->>'status'='completed') FROM emh_markets WHERE room_code=$1) THEN 'finished' ELSE 'active' END AS stage FROM emh_sessions WHERE code=$1 FOR UPDATE`,
  institutions: `SELECT CASE WHEN r.state->>'phase'='waiting' THEN CASE WHEN r.state#>>'{study,lobby,randomizedAt}' IS NOT NULL THEN 'ready' ELSE 'empty' END WHEN r.state->>'phase'='finished' OR (SELECT bool_and(m.state->>'stage'='done' AND (m.state->>'round')::int=(r.state->'config'->>'rounds')::int) FROM auction_markets m WHERE m.room_code=r.code) THEN 'finished' ELSE 'active' END AS stage FROM auction_rooms r WHERE code=$1 FOR UPDATE`,
};
export async function stageOf(
  tx: Sql,
  step: Step,
  lock = true,
): Promise<Stage> {
  const result = await tx.query<{ stage: Stage }>(
    lock
      ? states[step.experiment]
      : states[step.experiment].replace(/ FOR UPDATE$/, ""),
    [step.code],
  );
  if (!result.rows[0]) throw new AuctionError("ルームが見つかりません。", 404);
  return result.rows[0].stage;
}
const records: Record<Experiment, string> = {
  matching: `SELECT coalesce(sum(CASE WHEN robot_state IS NOT NULL THEN jsonb_array_length(coalesce(robot_state->'records','[]'::jsonb)) ELSE greatest((SELECT count(*) FROM jsonb_object_keys(chen_history)),(report IS NOT NULL)::int) END),0)::int n FROM matching_applicants WHERE room=$1 AND NOT is_bot`,
  pgg: `SELECT count(*)::int n FROM pgg_votes v JOIN pgg_seats s USING(room,id) WHERE v.room=$1 AND s.profile->>'robot' IS NULL`,
  judgment: `SELECT coalesce(sum(jsonb_array_length(s->'responses')),0)::int n FROM judgment_runs r, LATERAL jsonb_array_elements(r.state->'steps') s WHERE room_code=$1`,
  evolution: `SELECT (
 (SELECT coalesce(sum((s->>'submitted')::int),0) FROM evolution_rounds, LATERAL jsonb_array_elements(summary) s WHERE room=$1)
 +CASE WHEN game->>'distributed'='true' THEN
 (SELECT count(*) FROM evolution_entries WHERE room=$1 AND number=(game#>>'{round,number}')::int AND entry->>'choice' IS NOT NULL)
 ELSE (SELECT count(*) FROM jsonb_each(game#>'{round,entries}') WHERE CASE WHEN value ? 'memo' THEN value->>'submittedAt' ELSE value->>'choice' END IS NOT NULL) END
 )::int n FROM evolution_rooms WHERE code=$1`,
  emh: `SELECT coalesce(sum(jsonb_array_length(state->'results')),0)::int n FROM emh_markets WHERE room_code=$1`,
  institutions: `SELECT count(*)::int n FROM auction_action_logs WHERE room_code=$1 AND actor<>'teacher'`,
};
export async function manageRoom(
  db: Database,
  code: string,
  key: string,
  action: "archive" | "restore" | "inspect" | "delete",
  confirmation?: string,
  series?: boolean,
) {
  assertTeacherAccess(key);
  return db.transaction(async (tx) => {
    const linked = (
      await tx.query<{ steps: SeriesStep[] }>(
        "SELECT steps FROM lab_room_series WHERE code=$1 FOR UPDATE",
        [code],
      )
    ).rows[0];
    const room = (
      await tx.query<{
        experiment: Experiment;
        series_code: string | null;
        archived: boolean;
      }>(
        "SELECT experiment,series_code,archived_at IS NOT NULL archived FROM lab_room_registry WHERE code=$1 FOR UPDATE",
        [code],
      )
    ).rows[0];
    if (!room || (room.series_code && !linked))
      throw new AuctionError("組み合わせの管理画面を確認してください。", 409);
    const steps: Step[] = linked?.steps ?? [
      { code, experiment: room.experiment },
    ];
    if (action === "restore" || action === "archive") {
      if (action === "archive")
        for (const step of steps) {
          if (["survey", "active"].includes(await stageOf(tx, step)))
            throw new AuctionError("進行中の実験があります。", 409);
        }
      await tx.query(
        "UPDATE lab_room_registry SET archived_at=CASE WHEN $2 THEN now() ELSE NULL END WHERE code=$1",
        [code, action === "archive"],
      );
      return { ok: true };
    }
    const totals = [];
    for (const step of steps) {
      const status = await stageOf(tx, step);
      if (status === "active" || status === "survey")
        throw new AuctionError("進行中の実験は削除できません。", 409);
      if (action === "inspect")
        totals.push({
          experiment: step.experiment,
          count: (
            await tx.query<{ n: number }>(records[step.experiment], [step.code])
          ).rows[0].n,
        });
    }
    if (action === "inspect") return { totals };
    if (!room.archived || confirmation !== code || !!linked !== !!series)
      throw new AuctionError(
        "アーカイブとルームコードを確認してください。",
        409,
      );
    const scoped: Database = {
      mode: db.mode,
      query: (s, p) => tx.query(s, p),
      transaction: (fn) => fn(tx),
    };
    for (const step of steps.reverse()) await removeRoom(scoped, step, key);
    return { deleted: code };
  });
}
