import { requireCurrentRoom } from "@/lib/server/experiment-registry";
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
import { digest } from "@/lib/server/auth";
import { AuctionError } from "@/lib/server/errors";
import { COMPANY_IDS, MAX_COMPANY_COUNT } from "@/experiments/matching/design";
import { matchingService } from "@/experiments/matching/server/service";
import { matchingDecisionView } from "@/experiments/matching/server/ai-context";
import { INFORMATION_LEVELS } from "@/experiments/matching/information";
import { REJECT_ALL } from "@/experiments/matching/robot/market";
import { CONDITIONS, ORDERS } from "@/experiments/matching/study";
import { MAX_ROUND_SECONDS } from "@/experiments/matching/round-clock";

type Context = { params: Promise<{ code: string }> };

// Bind a delayed retry to the original browser session, even if another
// student has entered the same room in a different tab. This is not a credential.
const sessionTag = (code: string, token?: string) =>
  digest("matching-recovery:" + code + ":" + token);
const actionEvent = z
  .object({
    t: z.number().nonnegative(),
    op: z.enum([
      "cut",
      "reject_all",
      "accept",
      "decline",
      "unassign",
      "move_up",
      "move_down",
      "reorder",
    ]),
    cardId: z.string().max(8).optional(),
    pos: z.number().int().optional(),
  })
  .strict();

const robotEvent = z.discriminatedUnion("type", [
  z
    .object({
      type: z.enum([
        "read_p1",
        "start_activity",
        "practice_advance",
        "start_block",
        "advance",
        "read_p2",
      ]),
    })
    .strict(),
  z
    .object({
      type: z.literal("quiz_p1"),
      answer: z.union([
        z.union([z.literal(0), z.literal(1), z.literal(2)]),
        z.tuple([z.number().int(), z.number().int(), z.number().int()]),
      ]),
    })
    .strict(),
  z
    .object({
      type: z.literal("quiz_p2"),
      answer: z.union([z.literal(0), z.literal(1), z.literal(2)]),
    })
    .strict(),
  z
    .object({
      type: z.literal("practice_submit"),
      cutoff: z
        .union([
          z.number().int().min(0).max(95).multipleOf(5),
          z.literal(REJECT_ALL),
        ])
        .optional(),

      acceptedIds: z.array(z.string().min(1).max(8)).max(12),
      actionLog: z.array(actionEvent).optional(),
      moveCount: z.number().int().nonnegative().optional(),
      rtMs: z.number().nonnegative().optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("submit_decision"),
      cutoff: z
        .union([
          z.number().int().min(0).max(95).multipleOf(5),
          z.literal(REJECT_ALL),
        ])
        .optional(),
      acceptedIds: z.array(z.string().min(1).max(8)).max(12),
      actionLog: z.array(actionEvent).optional(),
      moveCount: z.number().int().nonnegative().optional(),
      rtMs: z.number().nonnegative().optional(),
      over90s: z.boolean().optional(),
    })
    .strict(),
]);

const grouping = z
  .object({
    by: z.enum(["size", "count"]),
    value: z.number().int().positive(),
    companyCount: z.number().int().min(1).max(MAX_COMPANY_COUNT).optional(),
    informationLevel: z.enum(INFORMATION_LEVELS).optional(),
    condition: z.enum(CONDITIONS).optional(),
    roundSeconds: z.number().int().min(0).max(MAX_ROUND_SECONDS).optional(),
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
      sessionTag: z.string().optional(),
      version: z.number().int().nonnegative(),
      event: robotEvent,
    })
    .strict(),
  z
    .object({
      action: z.literal("configure"),
      grouping,
      revision: z.number().int().positive().max(2147483646).optional(),
    })
    .strict(),
  z
    .object({
      action: z.enum(["start", "pause", "resume", "cancelStart"]),
      joined: z.number().int().nonnegative(),
      expectedControl: z.number().int().nonnegative(),
      settingsRevision: z.number().int().nonnegative().optional(),
      grouping: grouping.optional(),
    })
    .strict(),
  z.object({ action: z.literal("finish") }).strict(),
  z
    .object({
      action: z.enum(["extend", "advance", "cancelClose"]),
      round: z.number().int().min(1).max(3),
      deadlineAt: z.number().int().positive().nullable(),
    })
    .strict(),
  z
    .object({
      action: z.literal("submit"),
      sessionTag: z.string().optional(),
      round: z.number().int().min(1).max(3).optional(),
      report: z.array(z.enum(COMPANY_IDS)).min(1).max(COMPANY_IDS.length),
    })
    .strict(),
]);

export async function GET(request: NextRequest, ctx: Context) {
  try {
    const code = codeFor((await ctx.params).code),
      role = sessionFor(request) ?? "student";
    const token = tokenFor(request, code, role);
    const view = await (
      await matchingService()
    ).view(
      code,
      token,
      role,
      request.nextUrl.searchParams.get("knownPayoffTable"),
    );
    return json(
      request.nextUrl.searchParams.get("decisionContext") === "1"
        ? matchingDecisionView(view)
        : role === "student"
          ? { ...view, sessionTag: sessionTag(code, token) }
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
    if (role === "teacher") await requireCurrentRoom(code);
    const token = tokenFor(request, code, role),
      service = await matchingService();
    if ("sessionTag" in d && d.sessionTag !== sessionTag(code, token))
      throw new AuctionError("もう一度入室してください。", 401);
    if (d.action === "submit")
      await service.submit(code, token, d.report, d.round);
    else if (d.action === "robot")
      await service.robotAction(code, token, d.version, d.event);
    else if ("deadlineAt" in d) await service.clock(code, token, d);
    else
      await service.command(
        code,
        token,
        d.action,
        "grouping" in d ? d.grouping : undefined,
        d.action === "configure" ? d.revision : undefined,
        "expectedControl" in d ? d : undefined,
      );
    return json({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
