import { idHeader } from "@/lib/entry-fields";
import { benchmarks } from "./engine";
import type { Actor, Room } from "./types";
import { initialUnitsFor } from "./settings";

type Cell = string | number | null | undefined;
export function csv(rows: Cell[][]) {
  return (
    "\uFEFF" +
    rows
      .map((row) =>
        row
          .map((cell) => {
            let value = cell == null ? "" : String(cell);
            // User supplied strings must not become Excel formulas, even after whitespace.
            if (typeof cell === "string" && /^\s*[=+@\-\t\r]/.test(value))
              value = "'" + value;
            return '"' + value.replaceAll('"', '""') + '"';
          })
          .join(","),
      )
      .join("\r\n")
  );
}
export function exportData(room: Room, actor: Actor, kind: string) {
  const iso = (time: number) => new Date(time).toISOString();
  if (actor.role === "student") {
    const person = room.participants.find((p) => p.id === actor.participantId)!;
    const rows: Cell[][] = [
      [
        "room",
        idHeader(person.studentId),
        "nickname",
        "subject_no",
        "year",
        "period",
        "event",
        "time_utc",
        "price",
        "quantity_change",
        "cash_change",
        "holdings_at_payout",
        "dividend",
        "year_profit",
      ],
    ];
    const records: { at: number; row: Cell[] }[] = [];
    for (const trade of room.trades) {
      if (trade.buyerId !== person.id && trade.sellerId !== person.id) continue;
      const buy = trade.buyerId === person.id;
      records.push({
        at: trade.at,
        row: [
          room.code,
          person.studentId,
          person.name,
          person.seat,
          trade.year,
          trade.period,
          buy ? "buy" : "sell",
          iso(trade.at),
          trade.price,
          buy ? 1 : -1,
          buy ? -trade.price : trade.price,
          null,
          null,
          null,
        ],
      });
    }
    for (const result of room.results) {
      const payout = result.payouts.find((p) => p.participantId === person.id)!;
      records.push({
        at: result.endedAt,
        row: [
          room.code,
          person.studentId,
          person.name,
          person.seat,
          result.year,
          result.period,
          "dividend",
          iso(result.endedAt),
          null,
          null,
          null,
          payout.holdings,
          payout.dividend,
          payout.yearProfit,
        ],
      });
    }
    rows.push(...records.sort((a, b) => a.at - b.at).map((r) => r.row));
    return {
      body: csv(rows),
      extension: "csv",
      contentType: "text/csv; charset=utf-8",
    };
  }
  if (kind === "conditions") {
    return {
      body: JSON.stringify(
        {
          schemaVersion: room.schemaVersion,
          code: room.code,
          createdAt: iso(room.createdAt),
          config: {
            ...room.config,
            initialUnits: initialUnitsFor(room.config),
          },
          typeCounts:
            room.typeCounts ??
            [1, 2, 3].map(
              (type) => room.participants.filter((p) => p.type === type).length,
            ),
          benchmarks:
            room.config.experiment === "exp2" ? null : benchmarks(room.config),
          assignment: room.participants.map((p) => ({
            subjectNo: p.seat,
            type: p.type,
            ...(room.config.experiment === "exp2"
              ? { insider: p.insider }
              : {}),
            studentId: p.studentId,
            name: p.name,
          })),
          rules: {
            participants: room.participants.length,
            initialUnits: initialUnitsFor(room.config),
            totalUnits: room.participants.length * initialUnitsFor(room.config),
            unitsPerTrade: 1,
            maxEmptyUnits: room.config.emptyUnitsLimit ?? 2,
            priceBounds: [1, 100000],
            cashConstraint: false,
            tradePrice: "standing-quote",
            ...(room.queuedQuotes
              ? {
                  orderPriority: "price-then-arrival",
                  unfilledLimitExpires: "period-end",
                  maxLimitsPerParticipantPerSide: 1,
                  reservedUnitsPerAsk: 1,
                }
              : {}),
            nomination: "invitation-only",
          },
        },
        null,
        2,
      ),
      extension: "json",
      contentType: "application/json; charset=utf-8",
    };
  }
  const identityHeader = idHeader(room.participants[0]?.studentId);
  const people = new Map(room.participants.map((p) => [p.seat, p]));
  let rows: Cell[][];
  if (kind === "participants") {
    if (room.config.experiment === "exp2") {
      rows = [
        [
          "room",
          identityHeader,
          "nickname",
          "subject_no",
          "type",
          "dividend_state_1",
          "dividend_state_2",
          "dividend_state_3",
          "insider",
          "insider_start_round",
          "completed_years_profit",
        ],
      ];
      rows.push(
        ...room.participants.map((p) => [
          room.code,
          p.studentId,
          p.name,
          p.seat,
          p.type,
          ...(p.type
            ? room.config.states!.dividends[p.type - 1]!
            : [null, null, null]),
          p.insider ? 1 : 0,
          room.config.insiderStartRound ?? 3,
          p.totalProfit,
        ]),
      );
      return {
        body: csv(rows),
        extension: "csv",
        contentType: "text/csv; charset=utf-8",
      };
    }
    rows = [
      [
        "room",
        identityHeader,
        "nickname",
        "subject_no",
        "type",
        "dividend_A",
        "dividend_B",
        "completed_years_profit",
      ],
    ];
    rows.push(
      ...room.participants.map((p) => [
        room.code,
        p.studentId,
        p.name,
        p.seat,
        p.type,
        p.type ? room.config.dividends[p.type - 1]!.a : null,
        p.type ? room.config.dividends[p.type - 1]!.b : null,
        p.totalProfit,
      ]),
    );
  } else if (kind === "results") {
    rows = [
      [
        "room",
        "year",
        "period",
        "ended_utc",
        "reason",
        "volume",
        "mean_price",
        room.config.experiment === "exp2"
          ? "mean_price_over_RE"
          : "mean_price_over_PF",
        "actual_dividend",
        "max_dividend",
        "initial_dividend",
        "allocation_efficiency",
        "gains_efficiency",
        "participants",
        "initial_units",
        "total_units",
        "period_seconds",
        ...(room.config.experiment === "exp2"
          ? ["state", "PI_price", "RE_price"]
          : []),
      ],
    ];
    rows.push(
      ...room.results.map((r) => [
        room.code,
        r.year,
        r.period,
        iso(r.endedAt),
        r.reason,
        r.volume,
        r.meanPrice,
        r.priceRatio,
        r.actualDividend,
        r.maxDividend,
        r.initialDividend,
        r.allocationEfficiency,
        r.gainEfficiency,
        room.participants.length,
        initialUnitsFor(room.config),
        room.participants.length * initialUnitsFor(room.config),
        room.config.periodSeconds,
        ...(room.config.experiment === "exp2"
          ? [r.state, r.piPrice, r.rePrice]
          : []),
      ]),
    );
  } else if (kind === "payouts") {
    rows = [
      [
        "room",
        "year",
        "period",
        "subject_no",
        "holdings",
        "dividend_per_unit",
        "dividend",
        "trading_cash",
        "year_profit",
        identityHeader,
        "nickname",
      ],
    ];
    rows.push(
      ...room.results.flatMap((r) =>
        r.payouts.map((p) => [
          room.code,
          r.year,
          r.period,
          p.seat,
          p.holdings,
          p.perUnit,
          p.dividend,
          p.cash,
          p.yearProfit,
          people.get(p.seat)?.studentId,
          people.get(p.seat)?.name,
        ]),
      ),
    );
  } else if (kind === "audit") {
    rows = [["room", "sequence", "time_utc", "kind", "actor", "details"]];
    rows.push(
      ...room.events.map((e) => [
        room.code,
        e.sequence,
        iso(e.at),
        e.kind,
        e.actor,
        JSON.stringify(e.details),
      ]),
    );
  } else {
    rows = [
      [
        "room",
        "sequence",
        "year",
        "period",
        "unit",
        "time_utc",
        "buyer",
        "seller",
        "price",
        "quantity",
        "buyer_" + identityHeader,
        "buyer_nickname",
        "seller_" + identityHeader,
        "seller_nickname",
      ],
    ];
    rows.push(
      ...room.trades.map((t) => [
        room.code,
        t.sequence,
        t.year,
        t.period,
        t.unit,
        iso(t.at),
        t.buyerSeat,
        t.sellerSeat,
        t.price,
        1,
        people.get(t.buyerSeat)?.studentId,
        people.get(t.buyerSeat)?.name,
        people.get(t.sellerSeat)?.studentId,
        people.get(t.sellerSeat)?.name,
      ]),
    );
  }
  return {
    body: csv(rows),
    extension: "csv",
    contentType: "text/csv; charset=utf-8",
  };
}
