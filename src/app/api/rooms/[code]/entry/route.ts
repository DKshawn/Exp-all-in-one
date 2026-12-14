import { prepareEntry } from "@/lib/server/entry-credentials";
import type { NextRequest } from "next/server";
import { codeFor, failure, json, cookieName } from "@/lib/server/http";
import { entryFor } from "@/lib/server/experiment-registry";
import { AuctionError } from "@/lib/server/errors";
export const runtime = "nodejs";
export async function GET(
  request: NextRequest,
  ctx: { params: Promise<{ code: string }> },
) {
  try {
    const code = codeFor((await ctx.params).code);
    const room = await entryFor(code);
    if (!room)
      throw new AuctionError("ルームが見つかりません。", 404, "ROOM_NOT_FOUND");
    // A room-scoped student cookie is a display hint, never proof of identity.
    const returning = request.cookies.has(cookieName(code, "student"));
    const response = json(returning ? { ...room, returning: true } : room);
    prepareEntry(request, response, code, room.entryFields);
    return response;
  } catch (error) {
    return failure(error);
  }
}
