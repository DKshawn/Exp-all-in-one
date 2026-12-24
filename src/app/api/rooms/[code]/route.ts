import { database } from "@/lib/server/database";
import { manageRoom } from "@/lib/server/room-safety";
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
    return json(
      await manageRoom(
        await database(),
        code,
        accessKey,
        "delete",
        data.confirmation,
        data.series,
      ),
    );
  } catch (error) {
    return failure(error);
  }
}
