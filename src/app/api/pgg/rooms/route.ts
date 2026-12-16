import type { NextRequest } from "next/server";
import { create, roomConfig } from "@/experiments/pgg/server/room-settings";
import { showConsentForm } from "@/experiments/pgg/consent";
import { body, failure, json, setSessionCookie } from "@/lib/server/http";
import {
  teacherAccessKey,
  requireDemoTeacher,
} from "@/lib/server/teacher-session";
import {
  consentFor,
  isPaired,
  pairedConfig,
  pilotProtocol,
  pilotDemoSize,
  professorProtocol,
} from "@/experiments/pgg/protocol";
import { professorDemoConfig } from "@/experiments/pgg/demo";
import { check } from "@/experiments/pgg/rules";
import { pggService } from "@/experiments/pgg/server/service";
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
          ...(isPaired(d.protocol)
            ? pairedConfig(
                d.protocol,
                d.size ??
                  (d.protocol === pilotProtocol ? pilotDemoSize : undefined),
              )
            : {
                ...professorDemoConfig,
                size: d.size ?? professorDemoConfig.size,
                rounds: d.rounds ?? professorDemoConfig.rounds,
              }),
          alpha: d.alpha,
          timing: d.timing,
        })
      : await s.create(
          d.title,
          d.password,
          d.mode,
          roomConfig(d.config),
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
