import type { NextRequest } from "next/server";
import { z } from "zod";
import { body, failure, json, setSessionCookie } from "@/lib/server/http";
import {
  teacherAccessKey,
  requireDemoTeacher,
} from "@/lib/server/teacher-session";
import {
  consentFor,
  integratedProtocol,
  integratedConfig,
  integratedSizes,
  seniorConfig,
  seniorProtocol,
  professorProtocol,
} from "@/experiments/pgg/protocol";
import { check } from "@/experiments/pgg/rules";
import { pggService } from "@/experiments/pgg/server/service";
const common = z
  .object({
    protocol: z.literal(professorProtocol).optional(),
    size: z.number().int(),
    rounds: z.number().int(),
    window: z.union([z.literal(6), z.literal(8)]),
    arms: z.enum(["ABC", "AAA", "BBB", "CCC"]),
    single: z.boolean(),
    conditional: z.boolean(),
  })
  .strict();
const size = z
  .number()
  .int()
  .refine((n) => integratedSizes.some((value) => value === n));
const create = z.discriminatedUnion("mode", [
  z
    .object({
      mode: z.literal("demo"),
      agree: z.literal(true),
      protocol: z
        .enum([seniorProtocol, professorProtocol, integratedProtocol])
        .optional(),
      size: size.optional(),
      version: z.string(),
    })
    .strict(),
  z
    .object({
      mode: z.enum(["practice", "formal"]),
      title: z.string().trim().min(1).max(60),
      password: z.string().min(8).max(128),
      config: z.union([
        common,
        z
          .object({
            protocol: z.literal(integratedProtocol),
            size: size.default(150),
          })
          .strict(),
        z.object({ protocol: z.literal(seniorProtocol) }).strict(),
      ]),
    })
    .strict(),
]);
export async function POST(request: NextRequest) {
  try {
    const d = await body(request, create),
      demo = d.mode === "demo";
    if (demo) {
      requireDemoTeacher(request);
      check(
        d.size === undefined || d.protocol === integratedProtocol,
        "定員が無効です。",
      );
      check(d.version === consentFor(d.protocol), "説明への同意が必要です。");
    } else teacherAccessKey(request);
    const s = await pggService();
    const result = demo
      ? await s.create(
          "公共財ゲーム Demo",
          "",
          "demo",
          d.protocol === integratedProtocol
            ? integratedConfig(d.size)
            : d.protocol === seniorProtocol
              ? seniorConfig
              : {
                  size: 30,
                  rounds: 24,
                  arms: "ABC",
                  window: 6,
                  single: true,
                  conditional: true,
                },
        )
      : await s.create(
          d.title,
          d.password,
          d.mode,
          d.config.protocol === integratedProtocol
            ? integratedConfig(d.config.size)
            : d.config.protocol === seniorProtocol
              ? seniorConfig
              : d.config,
        );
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
