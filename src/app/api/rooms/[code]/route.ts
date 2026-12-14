import { database } from "@/lib/server/database";
import { SeriesService } from "@/lib/server/series";
import { removeRoom } from "@/lib/server/room-operations";
import { AuctionError } from "@/lib/server/errors";
import { entryFor } from "@/lib/server/experiment-registry";

import type { NextRequest } from "next/server";
import {
  body,
  codeFor,
  deleteRoomSchema,
  failure,
  json,
  roomViewResponse,
  sessionFor,
  tokenFor,
} from "@/lib/server/http";
import { service } from "@/experiments/double-auction/server/service";
import { teacherAccessKey } from "@/lib/server/teacher-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(
  request: NextRequest,
  ctx: { params: Promise<{ code: string }> },
) {
  try {
    const code = codeFor((await ctx.params).code);
    return roomViewResponse(
      request,
      await (
        await service()
      ).view(code, tokenFor(request, code), sessionFor(request)),
    );
  } catch (error) {
    return failure(error);
  }
}

export async function DELETE(
  request: NextRequest,
  ctx: { params: Promise<{ code: string }> },
) {
  try {
    const code = codeFor((await ctx.params).code);
    const data = await body(request, deleteRoomSchema);
    const accessKey = teacherAccessKey(request, data.accessKey);
    const room = await entryFor(code);
    if (!room) throw new AuctionError("ルームが見つかりません。", 404);
    const db = await database();
    if (room.seriesCode) {
      if (room.seriesCode !== code || !data.series)
        throw new AuctionError("組み合わせ全体の削除を確認してください。", 409);
      await new SeriesService(db).remove(code, accessKey);
    } else
      await removeRoom(db, { code, experiment: room.experiment }, accessKey);
    return json({ deleted: code });
  } catch (error) {
    return failure(error);
  }
}
