import { z } from "zod";
import { entryFieldsSchema } from "@/lib/server/http";
import { MECHANISMS } from "@/experiments/matching/engine";
import { MAX_COMPANY_COUNT } from "@/experiments/matching/design";
import { MAX_ROOM_PARTICIPANTS } from "@/lib/participant-config";
import { maxMarkets } from "@/experiments/matching/model";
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
    regularityExtension: z
      .union([z.boolean(), z.literal("regularity+akl")])
      .optional(),
    paymentPlan: z.enum(["osf-v1", "custom"]).optional(),
    baseYenPerPoint: z.number().int().min(1).max(1000).optional(),
    softPromptSec: z.number().int().min(10).max(600).nullable().optional(),
    quizEnabled: z.boolean().optional(),
    practiceEnabled: z.boolean().optional(),
    showPayment: z.boolean().optional(),
  })
  .strict();

const attendance = chen
  .omit({ groups: true })
  .extend({ grouping: z.literal("attendance") })
  .strict();

export const schema = z.union([chen, attendance, robot]);
