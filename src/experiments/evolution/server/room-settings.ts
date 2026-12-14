import { z } from "zod";
import { entryFieldsSchema } from "@/lib/server/http";
export const schema = z
  .object({
    title: z.string().trim().min(1).max(60),
    entryFields: entryFieldsSchema,
    password: z.string().min(8).max(128),
    accessKey: z.string().max(256).optional(),
    settings: z.record(z.string(), z.unknown()),
  })
  .strict();
