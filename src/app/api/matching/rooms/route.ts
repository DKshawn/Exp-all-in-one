import type { NextRequest } from "next/server";
import { z } from "zod";
import {
  body,
  entryFieldsSchema,
  failure,
  loginResponse,
} from "@/lib/server/http";
import { teacherAccessKey } from "@/lib/server/teacher-session";
import { MECHANISMS } from "@/experiments/matching/engine";
import { MAX_COMPANY_COUNT } from "@/experiments/matching/design";
import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";
import { maxMarkets } from "@/experiments/matching/model";
import { matchingService } from "@/experiments/matching/server/service";

const chen = z
  .object({
    variant: z.literal("chen").optional(),
    title: z.string().trim().min(1).max(60),
    entryFields: entryFieldsSchema,
    password: z.string().min(8).max(128),
    groups: z.number().int().min(1).max(maxMarkets(1)),
    profile: z.enum(["formal", "practice"]).optional(),
    groupSize: z.number().int().min(1).max(MAX_ROOM_PARTICIPANTS).optional(),
    companyCount: z.number().int().min(1).max(MAX_COMPANY_COUNT).optional(),
    treatment: z.enum([...MECHANISMS, "balanced", "all"]).optional(),
  })
  .strict();

const robot = z
  .object({
    variant: z.literal("robot"),
    title: z.string().trim().min(1).max(60),
    entryFields: entryFieldsSchema,
    password: z.string().min(8).max(128),
    schedule: z.enum(["full", "short", "classroom20", "quick"]).optional(),
    context: z.enum(["job", "neutral"]).optional(),
    formatOrder: z.enum(["balanced", "T_first", "L_first"]).optional(),
    baseYenPerPoint: z.number().int().min(1).max(1000).optional(),
    softPromptSec: z.number().int().min(10).max(600).nullable().optional(),
    quizEnabled: z.boolean().optional(),
    practiceEnabled: z.boolean().optional(),
  })
  .strict();

const attendance = chen
  .omit({ groups: true })
  .extend({ grouping: z.literal("attendance") })
  .strict();

const schema = z.union([chen, attendance, robot]);

export async function POST(request: NextRequest) {
  try {
    const key = teacherAccessKey(request);
    const { entryFields, ...settings } = await body(request, schema);
    const service = await matchingService();
    return loginResponse(
      request,
      await service.create(
        settings.variant === "robot"
          ? settings
          : { ...settings, treatment: "all", protocol: "three-round" },
        key,
        entryFields,
      ),
      "teacher",
    );
  } catch (e) {
    return failure(e);
  }
}
