import type { NextRequest } from "next/server";
import { z } from "zod";
import { showConsentForm } from "@/experiments/pgg/consent";
import {
  body,
  entryFieldsSchema,
  failure,
  json,
  setSessionCookie,
} from "@/lib/server/http";
import {
  teacherAccessKey,
  requireDemoTeacher,
} from "@/lib/server/teacher-session";
import {
  consentFor,
  integratedProtocol,
  pairedConfig,
  minReady,
  maxSeats,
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
      entryFields: entryFieldsSchema,
      password: z.string().min(8).max(128),
      config: z.union([
        common,
        z
          .object({
            protocol: z.enum([seniorProtocol, integratedProtocol]),
            size: z
              .number()
              .int()
              .min(minReady)
              .max(maxSeats)
              .default(maxSeats),
            timing,
          })
          .strict(),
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
        d.rounds === undefined ||
          !d.protocol ||
          d.protocol === professorProtocol,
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
          ...(d.protocol === integratedProtocol || d.protocol === seniorProtocol
            ? pairedConfig(d.protocol, d.size)
            : {
                ...professorDemoConfig,
                size: d.size ?? professorDemoConfig.size,
                rounds: d.rounds ?? professorDemoConfig.rounds,
              }),
          timing: d.timing,
        })
      : await s.create(
          d.title,
          d.password,
          d.mode,
          {
            ...(!("arms" in d.config)
              ? pairedConfig(d.config.protocol, d.config.size)
              : d.config),
            timing: d.config.timing,
          },
          d.entryFields,
        );
    const response = json({ code: result.code });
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
