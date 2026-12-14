import { matchingService } from "@/experiments/matching/server/service";
import { pggService } from "@/experiments/pgg/server/service";
import { entryCredentials } from "@/lib/server/entry-credentials";
import { AuctionError } from "@/lib/server/errors";
import { entryFor } from "@/lib/server/experiment-registry";
import { evolutionService } from "@/experiments/evolution/server/service";
import { emhService } from "@/experiments/emh/server/service";
import { judgmentService } from "@/experiments/judgment/server/service";
import type { NextRequest } from "next/server";
import { codeFor, failure, loginResponse, tokenFor } from "@/lib/server/http";
import { service } from "@/experiments/double-auction/server/service";

export const runtime = "nodejs";
export async function POST(
  request: NextRequest,
  ctx: { params: Promise<{ code: string }> },
) {
  try {
    const code = codeFor((await ctx.params).code);
    const room = await entryFor(code);
    if (!room)
      throw new AuctionError("ルームが見つかりません。", 404, "ROOM_NOT_FOUND");
    const { experiment, entryFields } = room;
    const { nickname, studentId, pin } = await entryCredentials(
      request,
      code,
      entryFields,
      experiment === "judgment",
    );
    // Existing rooms key re-entry by the ID stored in their legacy nickname field.
    const reentryOnly = entryFields.nickname && nickname === undefined;
    const student = {
      reentryOnly,
      role: "student" as const,
      nickname: studentId,
      displayNickname: nickname,
      pin,
    };

    if (experiment === "matching")
      return loginResponse(
        request,
        await (
          await matchingService()
        ).join(code, studentId, pin, nickname, reentryOnly),
        "student",
      );
    if (experiment === "pgg")
      return loginResponse(
        request,
        await (
          await pggService()
        ).join(code, { studentId, nickname: nickname ?? "", pin, reentryOnly }),
        "student",
      );
    if (experiment === "evolution")
      return loginResponse(
        request,
        await (await evolutionService()).login(code, student),
        "student",
      );
    if (experiment === "judgment")
      return loginResponse(
        request,
        await (
          await judgmentService()
        ).login(code, {
          role: "student",
          studentId,
          entryFields,
          reentryOnly,
          displayNickname: nickname,
          pin,
        }),
        "student",
      );
    if (experiment === "emh")
      return loginResponse(
        request,
        await (await emhService()).login(code, student),
        "student",
      );
    return loginResponse(
      request,
      await (
        await service()
      ).join(
        code,
        studentId,
        pin,
        tokenFor(request, code, "student"),
        nickname,
        reentryOnly,
      ),
      "student",
    );
  } catch (error) {
    return failure(error);
  }
}
