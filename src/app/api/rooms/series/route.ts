import type { NextRequest } from "next/server";
import { z } from "zod";
import { MAX_SERIES_SIZE } from "@/lib/experiment-series";
import { database } from "@/lib/server/database";
import {
  body,
  entryFieldsSchema,
  failure,
  MAX_JSON_BODY_BYTES,
  sessionResponse,
} from "@/lib/server/http";
import { teacherAccessKey } from "@/lib/server/teacher-session";
import { SeriesService } from "@/lib/server/series";

export const maxDuration = 60;
const schema = z
  .object({
    requestId: z.string().regex(/^[a-f0-9]{32}$/),
    password: z.string().min(8).max(128),
    entryFields: entryFieldsSchema.unwrap(),
    steps: z
      .array(
        z
          .object({
            experiment: z.enum([
              "institutions",
              "judgment",
              "emh",
              "evolution",
              "matching",
              "pgg",
            ]),
            options: z.record(z.string(), z.unknown()),
          })
          .strict(),
      )
      .min(2)
      .max(MAX_SERIES_SIZE),
  })
  .strict();
export async function POST(request: NextRequest) {
  try {
    const key = teacherAccessKey(request);
    const data = await body(
      request,
      schema,
      "application/json",
      MAX_SERIES_SIZE * MAX_JSON_BODY_BYTES,
    );
    const sessions = await new SeriesService(await database()).create(
      data,
      key,
    );
    return sessionResponse(request, sessions, "teacher");
  } catch (e) {
    return failure(e);
  }
}
