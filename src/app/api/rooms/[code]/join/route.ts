import { database } from "@/lib/server/database";
import { SeriesService } from "@/lib/server/series";
import { joinRoom } from "@/lib/server/room-operations";
import { entryCredentials } from "@/lib/server/entry-credentials";
import { AuctionError } from "@/lib/server/errors";
import { entryFor } from "@/lib/server/experiment-registry";
import type { NextRequest } from "next/server";
import { codeFor, failure, sessionResponse, tokenFor } from "@/lib/server/http";

export const maxDuration = 60;
export const runtime = "nodejs";
export async function POST(
  request: NextRequest,
  ctx: { params: Promise<{ code: string }> },
) {
  try {
    const code = codeFor((await ctx.params).code);
    const room = await entryFor(code);
    if (!room)
      throw new AuctionError("ルームが見つかりません。", 404, "ROOM_NOT_FOUND");
    const { experiment, entryFields } = room;
    const { nickname, studentId, pin } = await entryCredentials(
      request,
      room.seriesCode ?? code,
      entryFields,
      experiment === "judgment" || !!room.judgment,
    );
    const db = await database();
    const input = { nickname, studentId, pin };
    const sessions = room.seriesCode
      ? await new SeriesService(db).join(room.seriesCode, input, entryFields)
      : [
          await joinRoom(
            db,
            { code, experiment },
            input,
            entryFields,
            tokenFor(request, code, "student"),
          ),
        ];
    return sessionResponse(request, sessions, "student");
  } catch (error) {
    return failure(error);
  }
}
