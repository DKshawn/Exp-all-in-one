import { database } from "@/lib/server/database";
import { SeriesService } from "@/lib/server/series";
import { recoverRoom } from "@/lib/server/room-operations";
import { AuctionError } from "@/lib/server/errors";
import { teacherAccessKey } from "@/lib/server/teacher-session";
import { entryFor } from "@/lib/server/experiment-registry";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { body, codeFor, failure, sessionResponse } from "@/lib/server/http";

export const runtime = "nodejs";
export async function POST(
  request: NextRequest,
  ctx: { params: Promise<{ code: string }> },
) {
  try {
    const code = codeFor((await ctx.params).code);
    const { password } = await body(
      request,
      z.object({ password: z.string().min(8).max(128) }).strict(),
    );
    const room = await entryFor(code);
    if (!room)
      throw new AuctionError("ルームが見つかりません。", 404, "ROOM_NOT_FOUND");
    if (
      room.seriesCode ||
      room.experiment === "matching" ||
      room.experiment === "pgg"
    )
      teacherAccessKey(request);
    const db = await database();
    const sessions = room.seriesCode
      ? await new SeriesService(db).recover(room.seriesCode, password)
      : [
          await recoverRoom(
            db,
            { code, experiment: room.experiment },
            password,
          ),
        ];
    return sessionResponse(request, sessions, "teacher");
  } catch (error) {
    return failure(error);
  }
}
