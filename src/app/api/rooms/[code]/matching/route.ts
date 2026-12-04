import type { NextRequest } from "next/server";
import { z } from "zod";
import {
  body,
  codeFor,
  failure,
  json,
  sessionFor,
  tokenFor,
} from "@/lib/server/http";
import { AuctionError } from "@/lib/server/errors";
import { isRanking } from "@/experiments/matching/engine";
import { matchingService } from "@/experiments/matching/server/service";
type Context = { params: Promise<{ code: string }> };
const action = z.discriminatedUnion("action", [
  z.object({ action: z.enum(["start", "finish"]) }).strict(),
  z
    .object({
      action: z.literal("submit"),
      report: z
        .tuple([
          z.enum(["A", "B", "C"]),
          z.enum(["A", "B", "C"]),
          z.enum(["A", "B", "C"]),
        ])
        .refine(isRanking),
    })
    .strict(),
]);
export async function GET(request: NextRequest, ctx: Context) {
  try {
    const code = codeFor((await ctx.params).code),
      role = sessionFor(request) ?? "student";
    return json(
      await (
        await matchingService()
      ).view(code, tokenFor(request, code, role), role),
    );
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: NextRequest, ctx: Context) {
  try {
    const code = codeFor((await ctx.params).code),
      d = await body(request, action);
    const role = d.action === "submit" ? "student" : "teacher";
    if (sessionFor(request) !== role)
      throw new AuctionError("入室する役割を確認してください。", 403);
    const token = tokenFor(request, code, role),
      service = await matchingService();
    if (d.action === "submit") await service.submit(code, token, d.report);
    else await service.command(code, token, d.action);
    return json({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
