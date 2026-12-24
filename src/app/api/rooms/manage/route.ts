import { manageRoom } from "@/lib/server/room-safety";
import { database } from "@/lib/server/database";
import type { RoomSeries } from "@/lib/experiment-series";
import { emhService } from "@/experiments/emh/server/service";
import { matchingService } from "@/experiments/matching/server/service";
import { pggService } from "@/experiments/pgg/server/service";
import { evolutionService } from "@/experiments/evolution/server/service";
import { judgmentService } from "@/experiments/judgment/server/service";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { body, failure, json } from "@/lib/server/http";
import { service } from "@/experiments/double-auction/server/service";
import { teacherAccessKey } from "@/lib/server/teacher-session";

export const runtime = "nodejs";
const schema = z
  .object({
    accessKey: z.string().max(256).default(""),
    code: z.string().max(20).optional(),
    action: z.enum(["archive", "restore", "inspect"]).optional(),
  })
  .strict();

export async function POST(request: NextRequest) {
  try {
    const data = await body(request, schema);
    const accessKey = teacherAccessKey(request, data.accessKey);
    const db = await database();
    if (data.code && data.action)
      return json(await manageRoom(db, data.code, accessKey, data.action));
    const archived = new Set(
      (
        await db.query<{ code: string }>(
          "SELECT code FROM lab_room_registry WHERE archived_at IS NOT NULL",
        )
      ).rows.map((x) => x.code),
    );
    const rooms = [
      ...(await (await matchingService()).list(accessKey)),
      ...(await (await pggService()).list(accessKey)),
      ...(await (await service()).listRooms(accessKey)),
      ...(await (await emhService()).listRooms(accessKey)),
      ...(await (await judgmentService()).listRooms(accessKey)),
      ...(await (await evolutionService()).listRooms(accessKey)),
    ];
    const { rows } = await (
      await database()
    ).query<RoomSeries>("SELECT code,position,steps FROM lab_room_series");
    const grouped = new Map(
      rows.flatMap((series) =>
        series.steps.map((step) => [step.code, series] as const),
      ),
    );
    const visible = rooms.flatMap((room) => {
      const series = grouped.get(room.code);
      if (!series) return [{ ...room, archived: archived.has(room.code) }];
      return series.steps[series.position].code === room.code
        ? [
            {
              ...room,
              code: series.code,
              series,
              archived: archived.has(series.code),
            },
          ]
        : [];
    });
    return json({ rooms: visible.sort((a, b) => b.createdAt - a.createdAt) });
  } catch (error) {
    return failure(error);
  }
}
