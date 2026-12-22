import type { NextRequest } from "next/server";
import { body, codeFor, tokenFor, NO_STORE, failure } from "@/lib/server/http";
import { database } from "@/lib/server/database";
import {
  batch,
  collect,
  downloadReport,
} from "@/experiments/matching/observations/server";
import { reports } from "@/experiments/matching/observations/reports";
type Context = { params: Promise<{ code: string }> };
export async function POST(req: NextRequest, ctx: Context) {
  try {
    const code = codeFor((await ctx.params).code);
    const data = await body(req, batch, "application/json", 16384);
    await collect(await database(), code, tokenFor(req, code, "student"), data);
    return new Response(null, { status: 204, headers: NO_STORE });
  } catch (error) {
    return failure(error);
  }
}
export async function GET(req: NextRequest, ctx: Context) {
  try {
    const code = codeFor((await ctx.params).code);
    const kind = reports.find(
      (k) => k === req.nextUrl.searchParams.get("report"),
    );
    if (!kind) return new Response(null, { status: 400 });
    const data = await downloadReport(
      await database(),
      code,
      tokenFor(req, code, "teacher"),
      kind,
    );
    return new Response(data, {
      headers: {
        ...NO_STORE,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="' + kind + '.csv"',
      },
    });
  } catch (error) {
    return failure(error);
  }
}
