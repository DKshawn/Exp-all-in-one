import {
  MAX_NICKNAME_LENGTH,
  MAX_STUDENT_ID_LENGTH,
} from "./participant-config";

export const DEFAULT_ENTRY_FIELDS = {
  nickname: true,
  studentId: true,
  pin: false,
};
// Older API clients omit entryFields and send all three fields when joining.
export const LEGACY_ENTRY_FIELDS = { ...DEFAULT_ENTRY_FIELDS, pin: true };
export type EntryFields = typeof DEFAULT_ENTRY_FIELDS;
export type EntryInput = Partial<Record<keyof EntryFields, string>>;

export function isEntryFields(value: unknown): value is EntryFields {
  return (
    typeof value === "object" &&
    value !== null &&
    Object.keys(value).length === 3 &&
    "nickname" in value &&
    typeof value.nickname === "boolean" &&
    "studentId" in value &&
    typeof value.studentId === "boolean" &&
    "pin" in value &&
    typeof value.pin === "boolean" &&
    (value.studentId || value.pin)
  );
}

function hasControl(value: string) {
  return Array.from(value).some((char) => char.charCodeAt(0) < 32);
}

// With student ID as the sole credential, a nickname is collected only for a new seat.
export function nicknameOnFirstJoin(fields: EntryFields) {
  return fields.nickname && fields.studentId && !fields.pin;
}

// Both the form and the endpoint use the room's saved rules.
export function entryIssue(
  fields: EntryFields,
  input: EntryInput,
  judgment: boolean,
) {
  const { nickname, studentId, pin } = input;
  if (
    (!fields.nickname && nickname !== undefined) ||
    (!fields.studentId && studentId !== undefined) ||
    (!fields.pin && pin !== undefined)
  )
    return "ENTRY_FIELDS_MISMATCH";
  if (
    fields.nickname &&
    !(nicknameOnFirstJoin(fields) && nickname === undefined)
  ) {
    if (!nickname?.trim()) return "NICKNAME_REQUIRED";
    if (nickname.trim().length > MAX_NICKNAME_LENGTH || hasControl(nickname))
      return "NICKNAME_INVALID";
  }
  if (fields.studentId) {
    if (!studentId?.trim()) return "STUDENT_ID_REQUIRED";
    if (
      studentId.trim().length > MAX_STUDENT_ID_LENGTH ||
      hasControl(studentId) ||
      (judgment && !/^\d{7}$/.test(studentId.trim()))
    )
      return "STUDENT_ID_INVALID";
  }
  if (fields.pin) {
    if (!pin) return "PIN_REQUIRED";
    if (!/^\d{4}$/.test(pin)) return "PIN_INVALID";
  }
}

// A leading # plus seven digits cannot be a student ID (at most seven characters).
// It denotes a public, room-local number, never a login secret.
export function isParticipantNo(value?: string | null) {
  return Boolean(value && /^#\d{7}$/.test(value));
}
export function idHeader(value?: string | null) {
  return isParticipantNo(value) ? "participant_no" : "student_id";
}
