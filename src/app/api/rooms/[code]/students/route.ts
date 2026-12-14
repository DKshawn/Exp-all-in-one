import type { NextRequest } from "next/server";
import { csv } from "@/experiments/double-auction/lib/csv";
import { service } from "@/experiments/double-auction/server/service";
import { emhService } from "@/experiments/emh/server/service";
import { evolutionService } from "@/experiments/evolution/server/service";
import { judgmentService } from "@/experiments/judgment/server/service";
import { matchingService } from "@/experiments/matching/server/service";
import { pggService } from "@/experiments/pgg/server/service";
import { entryFor } from "@/lib/server/experiment-registry";
import { AuctionError } from "@/lib/server/errors";
import {
  codeFor,
  failure,
  NO_STORE,
  sessionFor,
  tokenFor,
} from "@/lib/server/http";
import { teacherAccessKey } from "@/lib/server/teacher-session";

const services = {
  institutions: service,
  emh: emhService,
  evolution: evolutionService,
  judgment: judgmentService,
  matching: matchingService,
  pgg: pggService,
};

export async function GET(
  request: NextRequest,
  ctx: { params: Promise<{ code: string }> },
) {
  try {
    teacherAccessKey(request);
    const code = codeFor((await ctx.params).code);
    const token = tokenFor(request, code, "teacher");
    if (sessionFor(request) !== "teacher" || !token)
      throw new AuctionError("教員専用です。", 403);
    const info = await entryFor(code);
    if (!info) throw new AuctionError("ルームが見つかりません。", 404);
    const { experiment, entryFields } = info;
    const kind = request.nextUrl.searchParams.get("kind");
    const room = await services[experiment]();
    let rows: unknown[][];
    if (kind === "attendance") {
      const students = await room.attendance(code, token);
      rows = [
        [entryFields.studentId ? "student_id" : "participant_no", "nickname"],
        ...students
          .sort((a, b) => a.studentId.localeCompare(b.studentId))
          .map((p) => [p.studentId, p.nickname]),
      ];
    } else if (kind === "results" && "individualResults" in room) {
      rows = await room.individualResults(code, token);
    } else throw new AuctionError("出力形式を確認してください。", 400);
    return new Response(csv(rows), {
      headers: {
        ...NO_STORE,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${kind}-${code}.csv"`,
      },
    });
  } catch (e) {
    return failure(e);
  }
}
