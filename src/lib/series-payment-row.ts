import type { PilotPayment } from "@/experiments/pgg/paired";
import type { computeFinalSummary } from "@/experiments/matching/robot/protocol";
export function paymentRow(
  id: string,
  minutes: number,
  p: PilotPayment | null,
  m: ReturnType<typeof computeFinalSummary> | null,
  status: "unmatched" | "review_pgg" | "pending_matching" | "ready",
) {
  const base = Math.round((minutes * 1280) / 60);
  const complete = status === "ready" && p && m;
  return {
    participant_id: id,
    status,
    base_minutes: minutes,
    base_yen: base,
    pgg_points: p?.roundPoints ?? null,
    pgg_round_yen: p?.roundYen ?? null,
    pre_question: p?.preQuestion ?? null,
    pre_points: p?.preYen ?? null,
    pre_yen: p?.preYen ?? null,
    forecast_hits: p?.hits ?? null,
    forecast_yen: p?.forecastYen ?? null,
    pgg_raw_yen: p?.rawYen ?? null,
    pgg_units: p?.paymentUnits ?? null,
    pgg_yen: p?.yen ?? null,
    paid_round: m?.paidRound ?? null,
    market: m?.paidMarketType ?? null,
    matching_points: m?.paidPoints ?? null,
    matching_raw_yen: m?.rawYen ?? null,
    matching_units: m?.paymentUnits ?? null,
    matching_yen: m?.paidYen ?? null,
    bonus_yen: complete ? p.yen + m.paidYen : null,
    total_yen: complete ? base + p.yen + m.paidYen : null,
    nominal_minutes: complete
      ? minutes + 5 * (p.paymentUnits + m.paymentUnits!)
      : null,
  };
}

export function receipt(
  row: ReturnType<typeof paymentRow>,
  confirmed: boolean,
) {
  return {
    state: "ready" as const,
    confirmed,
    minutes: row.base_minutes,
    base: row.base_yen,
    pgg: row.pgg_yen,
    matching: row.matching_yen,
    total: row.total_yen,
  };
}
export type StudentReceipt =
  ReturnType<typeof receipt> | { state: "waiting" | "review" | "hidden" };
