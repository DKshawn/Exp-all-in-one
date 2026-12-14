import { randomInt } from "node:crypto";
import { z } from "zod";
import type { NextRequest, NextResponse } from "next/server";
import {
  DEFAULT_ENTRY_FIELDS,
  entryIssue,
  type EntryInput,
  type EntryFields,
} from "../entry-fields";
import { digest, newToken } from "./auth";
import { database, type Database } from "./database";
import { AuctionError } from "./errors";
import { body } from "./http";
const entryInputSchema = z
  .object({
    nickname: z.string().optional(),
    studentId: z.string().optional(),
    pin: z.string().optional(),
  })
  .strict();

// Public seat numbers are independent of the nickname and the private browser credential.
// Seven digits keep Judgment's partner task usable without collecting university IDs.
async function guestSeat(db: Database, code: string, login: string) {
  const hash = digest(JSON.stringify([code, login]));
  for (let retry = 0; retry < 5; retry++) {
    const { rows } = await db.query<{ participant_no: number }>(
      `INSERT INTO lab_entry_guests(room,login_hash,participant_no)
       VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING participant_no`,
      [code, hash, randomInt(1000000, 10000000)],
    );
    if (rows[0]) return "#" + rows[0].participant_no;
    const existing = await db.query<{ participant_no: number }>(
      "SELECT participant_no FROM lab_entry_guests WHERE room=$1 AND login_hash=$2",
      [code, hash],
    );
    if (existing.rows[0]) return "#" + existing.rows[0].participant_no;
  }
  throw new AuctionError("入室できませんでした。", 503, "SERVER_UNAVAILABLE");
}

function deviceCookie(code: string) {
  return `room_${code}_device`;
}

// The PIN alone cannot identify a person. Issue the device key before submission
// so a lost POST response can be retried without claiming another seat.
export function prepareEntry(
  request: NextRequest,
  response: NextResponse,
  code: string,
  fields: EntryFields,
) {
  if (!fields.studentId && !fields.nickname && !deviceKey(request, code))
    response.cookies.set(deviceCookie(code), newToken(), {
      httpOnly: true,
      secure: request.nextUrl.protocol === "https:",
      sameSite: "lax",
      path: `/api/rooms/${code}`,
      maxAge: 60 * 60 * 24 * 14,
    });
}
function deviceKey(request: NextRequest, code: string) {
  const token = request.cookies.get(deviceCookie(code))?.value;
  return token && /^[a-f0-9]{64}$/.test(token) ? token : undefined;
}
export function validatedEntry(
  input: EntryInput,
  fields: EntryFields = DEFAULT_ENTRY_FIELDS,
  judgment = false,
) {
  const error = entryIssue(fields, input, judgment);
  if (error) throw new AuctionError("入室項目を確認してください。", 400, error);
  const studentId = input.studentId?.trim();
  const nickname = input.nickname?.trim();
  const pin = input.pin ?? studentId;
  if (!pin)
    throw new AuctionError("入室項目を確認してください。", 400, "PIN_REQUIRED");
  return { studentId, nickname, pin };
}
export async function entryCredentials(
  request: NextRequest,
  code: string,
  fields: EntryFields,
  judgment: boolean,
) {
  const input = entryInputSchema.safeParse(await body(request, z.unknown()));
  if (!input.success)
    throw new AuctionError(
      "入室項目を確認してください。",
      400,
      "ENTRY_FIELDS_MISMATCH",
    );
  const { nickname, studentId, pin } = validatedEntry(
    input.data,
    fields,
    judgment,
  );
  const login = studentId ?? nickname ?? deviceKey(request, code);
  if (!login)
    throw new AuctionError(
      "Cookieを有効にしてください。",
      400,
      "DEVICE_REQUIRED",
    );
  return {
    nickname,
    studentId: studentId ?? (await guestSeat(await database(), code, login)),
    pin,
  };
}
