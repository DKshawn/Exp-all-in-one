import { idHeader } from "@/lib/entry-fields";
import { GOODS } from "../lib/catalog";
import { actionExport, eventOperations } from "../lib/action-log";
import { toView } from "./engine";
import type { AuditEvent, Room } from "./model";
import { studyExport } from "./study-export";
import { isExportKind } from "../lib/exports";
import { AuctionError } from "./model";
import { csv } from "../lib/csv";
export { csv } from "../lib/csv";

export function exportData(
  room: Room,
  events: AuditEvent[],
  now: number,
  kind: string,
) {
  if (!isExportKind(kind))
    throw new AuctionError("ダウンロード形式が正しくありません。", 400);
  if (kind === "actions") return actionExport(eventOperations(events));
  if (room.study) return studyExport(room, events, now, kind, csv);
  const teacher = toView(room, "teacher", now, "online").teacher!;
  if (kind === "settings")
    return {
      extension: "json",
      contentType: "application/json; charset=utf-8",
      content: JSON.stringify(
        {
          protocol: "continuous-double-auction-v1",
          exportedAt: new Date(now).toISOString(),
          code: room.code,
          config: room.config,
          marketSettings: teacher.marketSettings,
          settingsRevision: teacher.settingsRevision,
          currentRound: room.round,
          phase: room.phase,
          rules: {
            priority: "price-then-time",
            executionPrice: "resting-order",
            unitsPerGoodPerRound: 1,
            fixedRoles: true,
            fixedSchedules: true,
            lossMakingQuotesAllowed: false,
            currency: "JPY",
          },
          schedules: teacher.schedules,
          equilibria: teacher.equilibria,
          participants: teacher.participants,
          metrics: teacher.metrics,
        },
        null,
        2,
      ),
    };
  const identityHeader = idHeader(room.participants[0]?.nickname);
  const people = new Map(room.participants.map((p) => [p.id, p]));
  let rows: unknown[][];
  if (kind === "events") {
    rows = [
      ["連番", "日時_UTC", "ラウンド", "種類", "参加者ID", "内容_JSON", "通貨"],
      ...events.map((e) => [
        e.sequence,
        new Date(e.at).toISOString(),
        e.round,
        e.type,
        e.actor,
        JSON.stringify(e.detail),
        "JPY",
      ]),
    ];
  } else if (kind === "metrics") {
    rows = [
      [
        "商品",
        "ラウンド",
        "約定数量",
        "平均価格_円",
        "均衡区間からの平均距離_円",
        "効率_%",
        "均衡下限_円",
        "均衡上限_円",
        "均衡数量",
        "均衡数量上限",
      ],
      ...GOODS.flatMap(({ id, name }) =>
        teacher.metrics[id].map((m) => [
          name,
          m.round,
          m.quantity,
          m.mean,
          m.deviation,
          m.efficiency,
          teacher.equilibria[id].low,
          teacher.equilibria[id].high,
          teacher.equilibria[id].quantity,
          teacher.equilibria[id].quantityMax,
        ]),
      ),
    ];
  } else {
    rows = [
      [
        "取引ID",
        "連番",
        "日時_UTC",
        "ラウンド",
        "商品",
        "価格_円",
        "数量",
        "買い手ID",
        "売り手ID",
        "買い手",
        "売り手",
        "buyer_" + identityHeader,
        "buyer_nickname",
        "seller_" + identityHeader,
        "seller_nickname",
        "買い手価値_円",
        "売り手費用_円",
        "買い手利益_円",
        "売り手利益_円",
      ],
      ...room.trades.map((t) => {
        const buyer = people.get(t.buyerId)!;
        const seller = people.get(t.sellerId)!;
        return [
          t.id,
          t.sequence,
          new Date(t.at).toISOString(),
          t.round,
          GOODS.find((g) => g.id === t.good)!.name,
          t.price,
          1,
          buyer.id,
          seller.id,
          buyer.alias,
          seller.alias,
          buyer.nickname,
          buyer.displayNickname,
          seller.nickname,
          seller.displayNickname,
          buyer.limits[t.good],
          seller.limits[t.good],
          buyer.limits[t.good] - t.price,
          t.price - seller.limits[t.good],
        ];
      }),
    ];
  }
  return {
    extension: "csv",
    contentType: "text/csv; charset=utf-8",
    content: csv(rows),
    rowCount: rows.length - 1,
  };
}
