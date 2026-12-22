import { deleteExpiredPggDemos } from "@/experiments/pgg/server/cleanup";
import { equal } from "@/lib/server/auth";
import { database } from "@/lib/server/database";
import { failure, json } from "@/lib/server/http";

export const runtime = "nodejs";

export async function GET(request: Request) {
  // Next.js also calls GET for HEAD requests unless handled explicitly.
  if (request.method !== "GET") return json({ ok: false }, 405);
  const secret = process.env.CRON_SECRET;
  if (
    process.env.VERCEL_ENV !== "production" ||
    !secret?.trim() ||
    !equal(request.headers.get("authorization") ?? "", `Bearer ${secret}`)
  )
    return json({ ok: false }, 401);

  try {
    return json({ deleted: await deleteExpiredPggDemos(await database()) });
  } catch (error) {
    return failure(error);
  }
}
