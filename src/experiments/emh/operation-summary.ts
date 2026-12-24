import type { Room } from "./types";
import { standingQuotes } from "./order-book";
export const openOrders = (room: Room) =>
  standingQuotes(room, "bid").length + standingQuotes(room, "ask").length;
export const confirmAllocation = (sizes: number[]) =>
  window.confirm(
    sizes.map((n, i) => "市場" + (i + 1) + "　" + n + "人").join(" ／ ") +
      "\n全" +
      sizes.reduce((a, b) => a + b, 0) +
      "人で開始しますか？ 条件の公開後は割り当てを変更できません。",
  );
export function pendingMarkets(
  markets: { status: string; openOrders?: number }[],
) {
  const active = markets.filter((m) => m.status !== "completed");
  return (
    "未終了 " +
    active.length +
    "市場・受付中の注文 " +
    active.reduce((sum, m) => sum + (m.openOrders ?? 0), 0) +
    "件。"
  );
}
