import { paymentRow, receipt } from "../series-payment-row";
import { pilotPaymentPlan, pilotReward } from "@/experiments/pgg/paired";
import type { Row, Seat } from "@/experiments/pgg/rules";
import type { computeFinalSummary } from "@/experiments/matching/robot/protocol";
import type { RoomSeries } from "../experiment-series";
import type { Sql } from "./database";
import { AuctionError } from "./errors";

type Summary = ReturnType<typeof computeFinalSummary>;

// Called only after the series teacher token has been checked. Never accept
// child room codes, participant identities or earned amounts from the client.
export async function seriesPayments(
  tx: Sql,
  series: RoomSeries,
  saveMinutes?: number,
) {
  const [first, last] = series.steps;
  if (
    series.steps.length !== 2 ||
    first.experiment !== "pgg" ||
    last.experiment !== "matching" ||
    series.position !== 1
  )
    return null;
  const meta = (
    await tx.query<{
      done: boolean;
      minutes: number | null;
      saved: string | null;
    }>(
      `
 SELECT (p.clock->>'phase'='done' AND p.clock->>'round'='24') AS done,
 s.minutes,s.saved_at::text AS saved
 FROM pgg_rooms p CROSS JOIN matching_rooms m
 LEFT JOIN lab_series_payments s ON s.series=$3
 WHERE p.code=$1 AND m.code=$2 AND p.config->>'paymentPlan'=$4
 AND m.robot_config->>'paymentPlan'='osf-v1'`,
      [first.code, last.code, series.code, pilotPaymentPlan],
    )
  ).rows[0];
  if (!meta) return null;
  const minutes = saveMinutes ?? meta.minutes ?? 90;
  if (
    !Number.isInteger(minutes) ||
    minutes < 0 ||
    minutes > 1440 ||
    minutes % 5 !== 0
  )
    throw new AuctionError("参加時間を5分単位で入力してください。");
  const base = Math.round((minutes * 1280) / 60);
  const records = await tx.query<{
    id: string;
    seat: Seat | null;
    summary: Summary | null;
    matching: boolean;
  }>(
    `
 WITH pilot AS (SELECT l.student_id,s.profile FROM pgg_student_logins l
 JOIN pgg_seats s ON s.room=l.room AND s.id=l.id WHERE l.room=$1),
 matching AS (SELECT nickname,admission_order,robot_view->'summary' AS summary
 FROM matching_applicants WHERE room=$2 AND NOT is_bot AND nickname IS NOT NULL)
 SELECT coalesce(p.student_id,m.nickname) AS id,p.profile AS seat,m.summary,m.nickname IS NOT NULL AS matching
 FROM pilot p FULL OUTER JOIN matching m ON m.nickname=p.student_id ORDER BY m.admission_order,p.student_id`,
    [first.code, last.code],
  );
  const rounds = new Map<number, Row[]>();
  const data = await tx.query<{ data: Row[] }>(
    "SELECT data FROM pgg_rounds WHERE room=$1 ORDER BY round",
    [first.code],
  );
  for (const block of data.rows)
    for (const row of block.data) {
      if (row.robot) continue;
      const own = rounds.get(row.id) ?? [];
      own.push(row);
      rounds.set(row.id, own);
    }
  const rows = records.rows.map(({ id, seat, summary: m, matching }) => {
    const own = seat ? (rounds.get(seat.id) ?? []) : [];
    return calculateRow(id, minutes, seat, own, m, matching, meta.done);
  });
  // A changed source record must never be presented as an approved snapshot.
  let saved = meta.saved;
  if (saved && saveMinutes === undefined) {
    const same = await tx.query<{ same: boolean }>(
      "SELECT snapshot=$2::jsonb AS same FROM lab_series_payments WHERE series=$1",
      [series.code, JSON.stringify(rows)],
    );
    if (!same.rows[0].same) saved = null;
  }
  if (saveMinutes !== undefined) {
    if (!rows.length || rows.some((r) => r.total_yen === null))
      throw new AuctionError("未完了または要確認の参加者がいます。", 409);
    saved = (
      await tx.query<{ saved: string }>(
        `INSERT INTO lab_series_payments(series,minutes,snapshot) VALUES($1,$2,$3::jsonb)
 ON CONFLICT(series) DO UPDATE SET minutes=excluded.minutes,snapshot=excluded.snapshot,saved_at=now()
 RETURNING saved_at::text AS saved`,
        [series.code, minutes, JSON.stringify(rows)],
      )
    ).rows[0].saved;
  }
  return { minutes, base, rows, saved };
}
export type CombinedPayments = Awaited<ReturnType<typeof seriesPayments>>;

function calculateRow(
  id: string,
  minutes: number,
  seat: Seat | null,
  own: Row[],
  m: Summary | null,
  matching: boolean,
  done: boolean,
) {
  const p = seat && !seat.robot && seat.pregame ? pilotReward(seat, own) : null;
  const validRounds =
    own.length === 24 &&
    own.every(
      (r, index) => r.round === index + 1 && Number.isFinite(r.feedback.score),
    );
  const status =
    !matching || !seat
      ? "unmatched"
      : !done || !p || seat.waiting || seat.left || !validRounds
        ? "review_pgg"
        : !m?.paidRound || m.paymentUnits == null || m.paidYen == null
          ? "pending_matching"
          : "ready";
  return paymentRow(id, minutes, p, m, status);
}

// The series token is also the first experiment's seat token. Never accept a student ID.
export async function studentReceipt(tx: Sql, code: string, hash: string) {
  const {
    rows: [member],
  } = await tx.query<{
    position: number;
    finished: boolean;
    enabled: boolean;
    done: boolean;
    minutes: number | null;
    id: string;
    seat: Seat;
    summary: Summary | null;
    saved: ReturnType<typeof paymentRow> | null;
  }>(
    `
 SELECT c.position,m.phase='finished' AS finished,
 coalesce((m.robot_config->>'showPayment')::boolean,true) AS enabled,
 (p.clock->>'phase'='done' AND p.clock->>'round'='24') AS done,
 l.student_id AS id, s.profile AS seat,a.robot_view->'summary' AS summary,b.minutes,
 (SELECT x FROM jsonb_array_elements(b.snapshot) x WHERE x->>'participant_id'=l.student_id LIMIT 1) AS saved
 FROM lab_room_series c
 JOIN lab_series_members u ON u.series=c.code AND u.token_hash=$2
 JOIN pgg_rooms p ON p.code=c.code AND p.config->>'paymentPlan'=$3
 JOIN pgg_seats s ON s.room=p.code AND s.token_hash=u.token_hash
 JOIN pgg_student_logins l ON l.room=s.room AND l.id=s.id
 JOIN matching_rooms m ON m.code=(c.steps->1->>'code') AND m.robot_config->>'paymentPlan'='osf-v1'
 LEFT JOIN matching_applicants a ON a.room=m.code AND a.nickname=l.student_id AND NOT a.is_bot
 LEFT JOIN lab_series_payments b ON b.series=c.code
 WHERE c.code=$1 AND jsonb_array_length(c.steps)=2`,
    [code, hash, pilotPaymentPlan],
  );
  if (!member || member.position !== 1) return null;
  if (!member.finished) return { state: "waiting" as const };
  if (!member.enabled) return { state: "hidden" as const };
  if (!member.done || !member.summary) return { state: "review" as const };
  const own = await tx.query<{ data: Row }>(
    `SELECT entry AS data FROM pgg_rounds r
 CROSS JOIN LATERAL jsonb_array_elements(r.data) entry
 WHERE r.room=$1 AND entry->>'id'=$2 ORDER BY r.round`,
    [code, String(member.seat.id)],
  );
  const row = calculateRow(
    member.id,
    member.minutes ?? 90,
    member.seat,
    own.rows.map((r) => r.data),
    member.summary,
    true,
    true,
  );
  if (row.total_yen === null) return { state: "review" as const };
  const confirmed =
    member.saved !== null &&
    Object.entries(row).every(
      ([k, v]) => member.saved?.[k as keyof typeof row] === v,
    );
  return receipt(row, confirmed);
}
