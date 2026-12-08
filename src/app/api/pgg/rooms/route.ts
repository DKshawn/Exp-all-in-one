import type { NextRequest } from "next/server";
import { z } from "zod";
import { body, failure, json, setSessionCookie } from "@/lib/server/http";
import {
  teacherAccessKey,
  requireDemoTeacher,
} from "@/lib/server/teacher-session";
import { pggService } from "@/experiments/pgg/server/service";
import { aiAdmissionSchema } from "@/lib/server/ai-admission";
import { aiConsoleOrigin, prepareAiAdmission } from "@/lib/server/ai-console";
import { check } from "@/experiments/pgg/rules";
const common = z
  .object({
    size: z.number().int(),
    rounds: z.number().int(),
    window: z.union([z.literal(6), z.literal(8)]),
    arms: z.enum(["ABC", "AAA", "BBB", "CCC"]),
    single: z.boolean(),
    conditional: z.boolean(),
  })
  .strict();
const create = z.discriminatedUnion("mode", [
  z
    .object({
      mode: z.literal("demo"),
      agree: z.literal(true),
      version: z.literal("ja-draft-2"),
    })
    .strict(),
  z
    .object({
      mode: z.enum(["practice", "formal"]),
      title: z.string().trim().min(1).max(60),
      password: z.string().min(8).max(128),
      config: common,
      ai: aiAdmissionSchema.optional(),
    })
    .strict(),
]);
export async function POST(request: NextRequest) {
  try {
    const d = await body(request, create),
      demo = d.mode === "demo";
    if (demo) requireDemoTeacher(request);
    const key = demo ? "" : teacherAccessKey(request);
    const ai = demo ? undefined : d.ai;
    if (ai)
      check(d.mode === "practice", "AI は予備実験用ルームに参加できます。");
    const enroll =
      ai && prepareAiAdmission(ai, aiConsoleOrigin(request), "pgg", key);
    const s = await pggService();
    const result = demo
      ? await s.create("公共財ゲーム Demo", "", "demo", {
          size: 30,
          rounds: 24,
          arms: "ABC",
          window: 6,
          single: true,
          conditional: true,
        })
      : await s.create(d.title, d.password, d.mode, d.config, ai?.count);
    if (enroll) await enroll(result.code);
    const response = json(
      demo
        ? { code: result.code }
        : { code: result.code, tickets: result.tickets },
    );
    setSessionCookie(
      response,
      request,
      result.code,
      demo ? "student" : "teacher",
      result.token,
    );
    return response;
  } catch (e) {
    return failure(e);
  }
}
