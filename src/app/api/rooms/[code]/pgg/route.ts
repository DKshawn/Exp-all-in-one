import type { NextRequest } from "next/server";
import { z } from "zod";
import {
  body,
  codeFor,
  failure,
  json,
  loginResponse,
  sessionFor,
  tokenFor,
} from "@/lib/server/http";
import {
  requireDemoTeacher,
  teacherAccessKey,
} from "@/lib/server/teacher-session";
import { pggService } from "@/experiments/pgg/server/service";
import { showConsentForm } from "@/experiments/pgg/consent";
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
    if (role === "teacher") teacherAccessKey(request);
    if (d.op === "entry" || d.op === "join") {
      check(
        !demo &&
          role === "student" &&
          typeof d.ticket === "string" &&
          d.ticket.length <= 100,
        "参加券を確認してください。",
        403,
      );
      if (d.op === "entry") return json(await s.entry(code, d.ticket));
      let version: string | null = null;
      if (!showConsentForm && d.consentMode === "external") {
        check(
          d.agree === undefined && d.version === undefined,
          "参加情報を確認してください。",
        );
      } else {
        check(
          d.consentMode === undefined &&
            d.agree === true &&
            typeof d.version === "string",
          "説明を確認し、同意してください。",
        );
        version = d.version;
      }
      const result = await s.entry(code, d.ticket, version);
      check(typeof result.token === "string", "入室できません。");
      return loginResponse(request, { code, token: result.token }, "student");
    }
    return json(
      await s.command(code, role, tokenFor(request, code, role), d.op, d),
    );
  } catch (e) {
    return failure(e);
  }
}
