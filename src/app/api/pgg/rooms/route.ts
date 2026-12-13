import type { NextRequest } from "next/server";
import { z } from "zod";
import { showConsentForm } from "@/experiments/pgg/consent";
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
import { professorDemoConfig } from "@/experiments/pgg/demo";
import { validTiming, type Timing } from "@/experiments/pgg/timing";
import { check } from "@/experiments/pgg/rules";
import { pggService } from "@/experiments/pgg/server/service";
const timing = z
  .custom<Timing>((value) => validTiming(value, seniorProtocol))
  .optional();
const common = z
  .object({
    protocol: z.literal(professorProtocol).optional(),
    timing,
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
      consentMode: z.literal("external").optional(),
      agree: z.literal(true).optional(),
      protocol: z
        .enum([seniorProtocol, professorProtocol, integratedProtocol])
        .optional(),
      size: z.number().int().optional(),
      rounds: z.number().int().min(1).max(24).optional(),
      timing,
      version: z.string().optional(),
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
            timing,
          })
          .strict(),
        z.object({ protocol: z.literal(seniorProtocol), timing }).strict(),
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
        (d.size === undefined || d.protocol !== seniorProtocol) &&
          (d.rounds === undefined ||
            !d.protocol ||
            d.protocol === professorProtocol),
        "定員が無効です。",
      );
      check(
        d.consentMode === "external"
          ? !showConsentForm && d.agree === undefined && d.version === undefined
          : d.agree === true && d.version === consentFor(d.protocol),
        "説明への同意が必要です。",
      );
    } else teacherAccessKey(request);
    const s = await pggService();
    const result = demo
      ? await s.create("公共財ゲーム Demo", "", "demo", {
          ...(d.protocol === integratedProtocol
            ? integratedConfig(d.size)
            : d.protocol === seniorProtocol
              ? seniorConfig
              : {
                  ...professorDemoConfig,
                  size: d.size ?? professorDemoConfig.size,
                  rounds: d.rounds ?? professorDemoConfig.rounds,
                }),
          timing: d.timing,
        })
      : await s.create(d.title, d.password, d.mode, {
          ...(d.config.protocol === integratedProtocol
            ? integratedConfig(d.config.size)
            : d.config.protocol === seniorProtocol
              ? seniorConfig
              : d.config),
          timing: d.config.timing,
        });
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
