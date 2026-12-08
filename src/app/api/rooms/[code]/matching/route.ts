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
import { COMPANY_IDS, MAX_COMPANY_COUNT } from "@/experiments/matching/design";
import { matchingService } from "@/experiments/matching/server/service";
import { matchingDecisionView } from "@/experiments/matching/server/ai-context";
import { INFORMATION_LEVELS } from "@/experiments/matching/information";
import { CONDITIONS, ORDERS } from "@/experiments/matching/study";
type Context = { params: Promise<{ code: string }> };
const keep = z.union([
  z.literal(100),
  z.literal(75),
  z.literal(50),
  z.literal(25),
  z.literal(10),
  z.literal(5),
]);
const riskChoice = z.enum([
  "eg1",
  "eg2",
  "eg3",
  "eg4",
  "eg5",
  "eg6",
  "certain",
  "lottery",
]);
const robotEvent = z.discriminatedUnion("type", [
  z
    .object({
      type: z.enum(["read", "practice_advance", "start_block", "advance"]),
    })
    .strict(),
  z
    .object({
      type: z.literal("quiz"),
      answer: z.union([z.literal(0), z.literal(1), z.literal(2)]),
    })
    .strict(),
  z.object({ type: z.literal("practice"), keep: keep.nullable() }).strict(),
  z
    .object({
      type: z.literal("choose"),
      keep: keep.nullable(),
      timedOut: z.boolean().optional(),
    })
    .strict(),
  z.object({ type: z.literal("risk"), choice: riskChoice }).strict(),
]);
const grouping = z
  .object({
    by: z.enum(["size", "count"]),
    value: z.number().int().positive(),
    companyCount: z.number().int().min(1).max(MAX_COMPANY_COUNT).optional(),
    informationLevel: z.enum(INFORMATION_LEVELS).optional(),
    condition: z.enum(CONDITIONS).optional(),
    order: z
      .number()
      .int()
      .min(0)
      .max(ORDERS.length - 1)
      .optional(),
  })
  .strict();
const action = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("robot"),
      version: z.number().int().nonnegative(),
      event: robotEvent,
    })
    .strict(),
  z.object({ action: z.literal("configure"), grouping }).strict(),
  z
    .object({ action: z.literal("start"), grouping: grouping.optional() })
    .strict(),
  z
    .object({
      action: z.literal("force_group"),
      group: z.number().int().positive(),
    })
    .strict(),
  z.object({ action: z.literal("finish") }).strict(),
  z
    .object({
      action: z.literal("submit"),
      round: z.number().int().min(1).max(3).optional(),
      report: z.array(z.enum(COMPANY_IDS)).min(1).max(COMPANY_IDS.length),
    })
    .strict(),
]);
export async function GET(request: NextRequest, ctx: Context) {
  try {
    const code = codeFor((await ctx.params).code),
      role = sessionFor(request) ?? "student";
    const view = await (
      await matchingService()
    ).view(
      code,
      tokenFor(request, code, role),
      role,
      request.nextUrl.searchParams.get("knownPayoffTable"),
    );
    return json(
      request.nextUrl.searchParams.get("decisionContext") === "1"
        ? matchingDecisionView(view)
        : view,
    );
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: NextRequest, ctx: Context) {
  try {
    const code = codeFor((await ctx.params).code),
      d = await body(request, action);
    const role =
      d.action === "submit" || d.action === "robot" ? "student" : "teacher";
    if (sessionFor(request) !== role)
      throw new AuctionError("入室する役割を確認してください。", 403);
    const token = tokenFor(request, code, role),
      service = await matchingService();
    if (d.action === "submit")
      await service.submit(code, token, d.report, d.round);
    else if (d.action === "robot")
      await service.robotAction(code, token, d.version, d.event);
    else if (d.action === "force_group")
      await service.forceGroup(code, token, d.group);
    else
      await service.command(
        code,
        token,
        d.action,
        "grouping" in d ? d.grouping : undefined,
      );
    return json({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
