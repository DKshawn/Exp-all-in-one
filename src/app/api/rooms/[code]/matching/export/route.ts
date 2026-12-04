import type { NextRequest } from "next/server";
import { codeFor, tokenFor, failure, NO_STORE } from "@/lib/server/http";
import { matchingService } from "@/experiments/matching/server/service";
export async function GET(
  request: NextRequest,
  ctx: { params: Promise<{ code: string }> },
) {
  try {
    const code = codeFor((await ctx.params).code);
    const csv = await (
      await matchingService()
    ).export(code, tokenFor(request, code, "teacher"));
    return new Response(csv, {
      headers: {
        ...NO_STORE,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="matching-${code}.csv"`,
      },
    });
  } catch (e) {
    return failure(e);
  }
}
