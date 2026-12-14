import { schema } from "@/experiments/evolution/server/room-settings";
import type { NextRequest } from "next/server";
import { body, failure, loginResponse } from "@/lib/server/http";
import { teacherAccessKey } from "@/lib/server/teacher-session";
import { evolutionService } from "@/experiments/evolution/server/service";
export async function POST(request: NextRequest) {
  try {
    const data = await body(request, schema);
    const key = teacherAccessKey(request, data.accessKey);
    return loginResponse(
      request,
      await (
        await evolutionService()
      ).create(data.title, data.password, key, data.settings, data.entryFields),
      "teacher",
    );
  } catch (e) {
    return failure(e);
  }
}
