import { requireCurrentRoom } from "@/lib/server/experiment-registry";
import type { NextRequest } from "next/server";
import { z } from "zod";
import {
  body,
  codeFor,
  failure,
  json,
  sessionFor,
  tokenFor,
} from "@/lib/server/http";
import {
  requireDemoTeacher,
  teacherAccessKey,
} from "@/lib/server/teacher-session";
import { pggService } from "@/experiments/pgg/server/service";
import { check } from "@/experiments/pgg/rules";
const schema = z.object({ op: z.string().max(30) }).catchall(z.unknown());
export async function POST(
  request: NextRequest,
  ctx: { params: Promise<{ code: string }> },
) {
  try {
    const raw = (await ctx.params).code,
      demo = request.nextUrl.searchParams.get("demo") === "1";
    if (demo) {
      requireDemoTeacher(request);
      check(/^D-[A-F0-9]{16}$/.test(raw), "デモを確認してください。", 404);
    }
    const code = demo ? raw : codeFor(raw),
      role = sessionFor(request) ?? "student",
      d = await body(request, schema),
      s = await pggService();
    if (role === "teacher") {
      teacherAccessKey(request);
      if (!demo && !["host", "state", "roundResults", "export"].includes(d.op))
        await requireCurrentRoom(code);
    }
    check(
      d.op !== "entry" && d.op !== "join",
      "入室画面から参加してください。",
      403,
    );
    return json(
      await s.command(code, role, tokenFor(request, code, role), d.op, d),
    );
  } catch (e) {
    return failure(e);
  }
}
