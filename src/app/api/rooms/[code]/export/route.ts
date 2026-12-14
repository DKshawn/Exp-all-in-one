import type { NextRequest } from "next/server";
import { exportData } from "@/experiments/double-auction/server/export";
import { codeFor, failure, json, NO_STORE, tokenFor } from "@/lib/server/http";
import {
  EXPORTS,
  isExportKind,
} from "@/experiments/double-auction/lib/exports";
import { service } from "@/experiments/double-auction/server/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(
  request: NextRequest,
  ctx: { params: Promise<{ code: string }> },
) {
  try {
    const code = codeFor((await ctx.params).code);
    const kind = request.nextUrl.searchParams.get("kind") || "trades";
    if (!isExportKind(kind))
      return json({ error: "ダウンロード形式が正しくありません。" }, 400);
    const auction = await service();
    const result =
      kind === "actions"
        ? await auction.exportActions(code, tokenFor(request, code))
        : await (async () => {
            const { room, events, now } = await auction.export(
              code,
              tokenFor(request, code),
            );
            return exportData(room, events, now, kind);
          })();
    if (
      result.rowCount === 0 &&
      request.nextUrl.searchParams.get("includeEmpty") !== "1"
    )
      return json(
        { error: EXPORTS.find((item) => item.kind === kind)!.empty },
        422,
      );
    return new Response(result.content, {
      headers: {
        ...NO_STORE,
        "Content-Type": result.contentType,
        "Content-Disposition": `attachment; filename="auction-${code}-${kind}.${result.extension}"`,
      },
    });
  } catch (error) {
    return failure(error);
  }
}
