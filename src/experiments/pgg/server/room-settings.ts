import { z } from "zod";
import { entryFieldsSchema } from "@/lib/server/http";
import { validAlpha } from "../allocation";
import {
  pairedConfig,
  professorProtocol,
  seniorProtocol,
  integratedProtocol,
  minReady,
  maxSeats,
} from "@/experiments/pgg/protocol";
import { validTiming, type Timing } from "@/experiments/pgg/timing";
const alpha = z.number().refine(validAlpha).optional();
const timing = z
  .custom<Timing>((value) => validTiming(value, seniorProtocol))
  .optional();
const common = z
  .object({
    protocol: z.literal(professorProtocol).optional(),
    alpha,
    timing,
    size: z.number().int(),
    rounds: z.number().int(),
    window: z.union([z.literal(6), z.literal(8)]),
    arms: z.enum(["ABC", "AAA", "BBB", "CCC"]),
    single: z.boolean(),
    conditional: z.boolean(),
  })
  .strict();
export const create = z.discriminatedUnion("mode", [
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
      alpha,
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
            alpha,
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

export function roomConfig(
  config: Exclude<z.infer<typeof create>, { mode: "demo" }>["config"],
) {
  return "arms" in config
    ? config
    : { ...pairedConfig(config.protocol, config.size), ...config };
}
