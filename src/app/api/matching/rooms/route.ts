import type { NextRequest } from "next/server";
import { z } from "zod";
import { body, failure, loginResponse } from "@/lib/server/http";
import { teacherAccessKey } from "@/lib/server/teacher-session";
import { MECHANISMS } from "@/experiments/matching/engine";
import { MAX_COMPANY_COUNT } from "@/experiments/matching/design";
import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";
import { maxMarkets } from "@/experiments/matching/model";
import { STRUCTURES } from "@/experiments/matching/robot/market";
import {
  DEFAULT_ROBOT_ROUNDS,
  MAX_ROBOT_ROUNDS,
  MAX_ROUND_TIME_LIMIT_SEC,
} from "@/experiments/matching/robot/protocol";
import { matchingService } from "@/experiments/matching/server/service";
import { aiAdmissionSchema } from "@/lib/server/ai-admission";
import { aiConsoleOrigin, prepareAiAdmission } from "@/lib/server/ai-console";

const chen = z
  .object({
    variant: z.literal("chen").optional(),
    title: z.string().trim().min(1).max(60),
    password: z.string().min(8).max(128),
    groups: z.number().int().min(1).max(maxMarkets(1)),
    profile: z.enum(["formal", "practice"]).optional(),
    groupSize: z.number().int().min(1).max(MAX_ROOM_PARTICIPANTS).optional(),
    companyCount: z.number().int().min(1).max(MAX_COMPANY_COUNT).optional(),
    treatment: z.enum([...MECHANISMS, "balanced", "all"]).optional(),
  })
  .strict();
const scoringSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("all") }).strict(),
  z
    .object({
      mode: z.literal("sample"),
      perStructure: z.number().int().min(1).max(MAX_ROBOT_ROUNDS),
    })
    .strict(),
]);
const robot = z
  .object({
    variant: z.literal("robot"),
    humanGroupSize: z.number().int().min(2).max(1000).optional(),
    title: z.string().trim().min(1).max(60),
    password: z.string().min(8).max(128),
    size: z.union([
      z.literal("balanced"),
      z.literal(10),
      z.literal(50),
      z.literal(200),
      z.literal(1000),
    ]),
    structures: z
      .array(z.enum(STRUCTURES))
      .min(1)
      .max(STRUCTURES.length)
      .optional(),
    feedback: z.boolean(),
    feedbackMode: z.enum(["actual", "both", "balanced"]).optional(),
    scoring: scoringSchema.optional(),
    riskTask: z
      .object({
        mode: z.enum(["eg6", "binary", "off"]),
        scored: z.boolean(),
      })
      .strict()
      .optional(),
    roundTimeLimitSec: z
      .number()
      .int()
      .min(0)
      .max(MAX_ROUND_TIME_LIMIT_SEC)
      .nullable()
      .optional(),
    practiceEnabled: z.boolean().optional(),
    marketParameters: z
      .object({
        surplusPercent: z.number().nonnegative(),
        listLength: z.number().int().positive(),
      })
      .strict()
      .optional(),
    rounds: z
      .number()
      .int()
      .min(1)
      .max(MAX_ROBOT_ROUNDS)
      .default(DEFAULT_ROBOT_ROUNDS),
  })
  .strict();
const attendance = chen
  .omit({ groups: true })
  .extend({ grouping: z.literal("attendance") })
  .strict();
const ai = { ai: aiAdmissionSchema.optional() };
const schema = z.union([
  chen.extend(ai),
  attendance.extend(ai),
  robot.extend(ai),
]);
export async function POST(request: NextRequest) {
  try {
    const key = teacherAccessKey(request);
    const { ai, ...settings } = await body(request, schema);
    const enroll =
      ai && prepareAiAdmission(ai, aiConsoleOrigin(request), "matching", key);
    const service = await matchingService();
    const room = await service.create(
      settings.variant === "robot"
        ? settings
        : { ...settings, treatment: "all", protocol: "three-round" },
      key,
    );
    if (enroll) await enroll(room.code);
    return loginResponse(request, room, "teacher");
  } catch (e) {
    return failure(e);
  }
}
