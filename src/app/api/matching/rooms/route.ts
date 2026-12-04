import type { NextRequest } from "next/server";
import { z } from "zod";
import { body, failure, loginResponse } from "@/lib/server/http";
import { teacherAccessKey } from "@/lib/server/teacher-session";
import { MECHANISMS } from "@/experiments/matching/engine";
import { maxMarkets } from "@/experiments/matching/model";
import { matchingService } from "@/experiments/matching/server/service";

const schema = z
  .object({
    title: z.string().trim().min(1).max(60),
    password: z.string().min(8).max(128),
    groups: z.number().int().min(1).max(maxMarkets("practice")),
    profile: z.enum(["formal", "practice"]).default("formal"),
    treatment: z.enum([...MECHANISMS, "balanced"]),
  })
  .strict();
export async function POST(request: NextRequest) {
  try {
    const key = teacherAccessKey(request);
    const { title, password, groups, treatment, profile } = await body(
      request,
      schema,
    );
    return loginResponse(
      request,
      await (
        await matchingService()
      ).create(title, password, groups, treatment, key, profile),
      "teacher",
    );
  } catch (e) {
    return failure(e);
  }
}
