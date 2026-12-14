import type { NextRequest } from "next/server";
import { schema } from "@/experiments/matching/server/room-settings";
import { body, failure, loginResponse } from "@/lib/server/http";
import { teacherAccessKey } from "@/lib/server/teacher-session";
import { matchingService } from "@/experiments/matching/server/service";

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
