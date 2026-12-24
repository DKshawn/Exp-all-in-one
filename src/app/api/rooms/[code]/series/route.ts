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
    if (request.nextUrl.searchParams.get("export") === "payments") {
      if (role !== "teacher") throw new AuctionError("教員専用です。", 403);
      teacherAccessKey(request);
      return json({
        report: await new SeriesService(await database()).payments(
          code,
          tokenFor(request, code, role),
        ),
      });
    }
    if (
      role === "student" &&
      request.nextUrl.searchParams.get("receipt") === "1"
    ) {
      return json({
        receipt: await new SeriesService(await database()).receipt(
          code,
          tokenFor(request, code, role),
        ),
      });
    }
    const csv = request.nextUrl.searchParams.get("export") === "csv";
    if (csv && role !== "teacher")
      throw new AuctionError("教員専用です。", 403);
    if (role === "teacher") teacherAccessKey(request);
    const known = Number(request.nextUrl.searchParams.get("position") ?? -1);
    const service = new SeriesService(await database());
    if (
      role === "teacher" &&
      request.nextUrl.searchParams.get("transition") === "1"
    )
      return json(
        await service.transition(code, tokenFor(request, code, role)),
      );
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
    if (request.nextUrl.searchParams.get("export") === "payments") {
      const { minutes } = await body(
        request,
        z
          .object({ minutes: z.number().int().min(0).max(1440).multipleOf(5) })
          .strict(),
      );
      return json({
        report: await new SeriesService(await database()).payments(
          code,
          tokenFor(request, code, "teacher"),
          minutes,
        ),
      });
    }
    const { position, intent, revision, participants } = await body(
      request,
      z
        .object({
          position: z.number().int().nonnegative(),
          intent: z.enum(["next", "skip", "back"]),
          revision: z.number().int().nonnegative(),
          participants: z.number().int().nonnegative(),
        })
        .strict(),
    );
    const next = await new SeriesService(await database()).advance(
      code,
      position,
      tokenFor(request, code, "teacher"),
      intent,
      revision,
      participants,
    );
    return json({ position: next });
  } catch (e) {
    return failure(e);
  }
}
