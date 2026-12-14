import { MAX_SERIES_SIZE } from "@/lib/experiment-series";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { database } from "@/lib/server/database";
import { AuctionError } from "@/lib/server/errors";
import {
  body,
  codeFor,
  failure,
  json,
  sessionFor,
  setSessionCookie,
  tokenFor,
} from "@/lib/server/http";
import { SeriesService } from "@/lib/server/series";
import { teacherAccessKey } from "@/lib/server/teacher-session";

type Context = { params: Promise<{ code: string }> };
export async function GET(request: NextRequest, ctx: Context) {
  try {
    const code = codeFor((await ctx.params).code);
    const role = sessionFor(request);
    if (!role) throw new AuctionError("入室する役割を確認してください。");
    const csv = request.nextUrl.searchParams.get("export") === "csv";
    if (csv && role !== "teacher")
      throw new AuctionError("教員専用です。", 403);
    if (role === "teacher") teacherAccessKey(request);
    const known = Number(request.nextUrl.searchParams.get("position") ?? -1);
    const service = new SeriesService(await database());
    const result = await service.progress(
      code,
      role,
      tokenFor(request, code, role),
      Number.isSafeInteger(known) && known >= 0 && known < MAX_SERIES_SIZE
        ? known
        : -1,
    );
    // Only the signed-in series teacher can discover all the native export rooms.
    if (csv) {
      const series = await service.find(code);
      if (!series) throw new AuctionError("ルームが見つかりません。", 404);
      return json({ steps: series.steps });
    }
    const response = json({ position: result.position });
    if ("session" in result && result.session)
      setSessionCookie(
        response,
        request,
        result.session.code,
        "student",
        result.session.token,
      );
    return response;
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: NextRequest, ctx: Context) {
  try {
    teacherAccessKey(request);
    if (sessionFor(request) !== "teacher")
      throw new AuctionError("教員専用です。", 403);
    const code = codeFor((await ctx.params).code);
    const { position } = await body(
      request,
      z.object({ position: z.number().int().nonnegative() }).strict(),
    );
    const next = await new SeriesService(await database()).advance(
      code,
      position,
      tokenFor(request, code, "teacher"),
    );
    return json({ position: next });
  } catch (e) {
    return failure(e);
  }
}
