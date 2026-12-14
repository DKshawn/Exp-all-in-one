"use client";

import { useEffect, useId, useState } from "react";
import { ApiError } from "@/lib/client";
import { timedRequest } from "@/lib/room-connection";
import {
  entryIssue,
  nicknameOnFirstJoin,
  type EntryInput,
  type EntryFields,
} from "@/lib/entry-fields";
import { watchRoomEntry, type RoomEntry } from "@/lib/room-entry";
import { Spinner } from "./shell";
import {
  MAX_NICKNAME_LENGTH,
  MAX_STUDENT_ID_LENGTH,
} from "@/lib/participant-config";
import { useExperimentLanguage } from "./experiment-language";
import { translator } from "@/lib/ui-language";

function entryError(
  code: string,
  t: ReturnType<typeof translator>,
  fields: EntryFields | undefined,
  judgment: boolean,
) {
  switch (code) {
    case "ROOM_CODE_INVALID":
      return t(
        "6文字のルームコードを入力してください。",
        "请输入 6 位有效房间代码。",
        "Enter a valid six-character room code.",
      );
    case "ROOM_NOT_FOUND":
      return t(
        "ルームが見つかりません。コードを確認してください。",
        "找不到房间，请检查房间代码。",
        "Room not found. Check the code.",
      );
    case "ENTRY_FIELDS_MISMATCH":
      return t(
        "ページを更新して入室項目を確認してください。",
        "请刷新页面，重新确认入室要求。",
        "Refresh the page to check the required fields.",
      );
    case "NICKNAME_REQUIRED":
      return t(
        "ニックネームを入力してください。",
        "请输入昵称。",
        "Enter a nickname.",
      );
    case "NICKNAME_INVALID":
      return t(
        `ニックネームは${MAX_NICKNAME_LENGTH}文字以内で入力してください。`,
        `昵称最多 ${MAX_NICKNAME_LENGTH} 个字符。`,
        `Use up to ${MAX_NICKNAME_LENGTH} characters for your nickname.`,
      );
    case "STUDENT_ID_REQUIRED":
      return t(
        judgment
          ? "学生証番号を入力してください。"
          : "学籍番号を入力してください。",
        "请输入学号。",
        "Enter your student ID.",
      );
    case "STUDENT_ID_INVALID":
      return judgment
        ? t(
            "学生証番号は7桁の数字で入力してください。",
            "请输入 7 位数字学生证号。",
            "Enter a seven-digit student ID.",
          )
        : t(
            `学籍番号は${MAX_STUDENT_ID_LENGTH}文字以内で入力してください。`,
            `学号最多 ${MAX_STUDENT_ID_LENGTH} 个字符。`,
            `Use up to ${MAX_STUDENT_ID_LENGTH} characters for your student ID.`,
          );
    case "PIN_REQUIRED":
      return t(
        "暗証番号を入力してください。",
        "请输入重入 PIN。",
        "Enter a reentry PIN.",
      );
    case "PIN_INVALID":
      return t(
        "暗証番号は数字4桁で入力してください。",
        "PIN 必须是 4 位数字。",
        "Use four digits for the PIN.",
      );
    case "DEVICE_REQUIRED":
      return t(
        "Cookieを有効にして再読み込みしてください。",
        "请开启 Cookie 后刷新。",
        "Enable cookies and reload.",
      );
    case "REENTRY_DENIED":
      if (!fields?.studentId)
        return fields?.nickname
          ? t(
              "このニックネームは使用中です。再入室には初回の暗証番号を入力してください。",
              "昵称已被使用。重入时请输入首次设置的 PIN。",
              "This nickname is in use. To rejoin, enter your original PIN.",
            )
          : t(
              "初回の暗証番号を確認してください。",
              "请检查首次设置的 PIN。",
              "Check your original PIN.",
            );
      return fields.pin
        ? t(
            judgment
              ? "学生証番号または暗証番号を確認してください。"
              : "学籍番号または暗証番号を確認してください。",
            "请检查学号和 PIN。",
            "Check your student ID and PIN.",
          )
        : t(
            "学籍番号を確認してください。",
            "请检查学号。",
            "Check your student ID.",
          );
    case "ROOM_FULL":
      return t(
        "満室のため新規入室できません。",
        "房间已满，无法新增参与者。",
        "This room is full.",
      );
    case "ENTRY_CLOSED":
      return t(
        "新規入室の受付は終了しました。",
        "已停止接收新参与者。",
        "The room is closed to new participants.",
      );
    case "PARTICIPATION_ENDED":
      return t(
        "参加を終了したため再入室できません。",
        "参与已结束，无法重新入室。",
        "Your participation has ended.",
      );
    case "RATE_LIMITED":
      return t(
        "しばらく待ってから再試行してください。",
        "操作过于频繁，请稍后再试。",
        "Too many attempts. Try again later.",
      );
    case "NETWORK_ERROR":
    case "SERVER_UNAVAILABLE":
      return t(
        "接続を確認して再試行してください。",
        "请检查网络后重试。",
        "Check your connection and try again.",
      );
    default:
      return t(
        "入室できません。教員に確認してください。",
        "无法进入房间，请联系教师。",
        "Unable to join. Check with your instructor.",
      );
  }
}

export function JoinForm({
  initialCode = "",
  reentry = false,
}: {
  initialCode?: string;
  reentry?: boolean;
}) {
  const codeId = useId();
  const t = translator(useExperimentLanguage());
  const [code, setCode] = useState(initialCode);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [entry, setEntry] = useState<RoomEntry | null>(null);
  const current = entry?.code === code ? entry : null;
  const judgment =
    current?.experiment === "judgment" ||
    !!(current?.experiment && current.judgment);
  const validCode = /^[A-Z2-9]{6}$/.test(code);
  const fields = current?.experiment ? current.entryFields : undefined;
  const firstJoinOnly = fields && nicknameOnFirstJoin(fields);
  const returning =
    current?.experiment &&
    (current.returning ?? (reentry && code === initialCode));
  const showNickname = fields?.nickname && !(firstJoinOnly && returning);
  const issue =
    current?.status === "invalid"
      ? "ROOM_NOT_FOUND"
      : code.length === 6 && !validCode
        ? "ROOM_CODE_INVALID"
        : error;

  useEffect(() => {
    if (validCode) return watchRoomEntry(code, setEntry);
  }, [code, validCode]);

  async function join(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!validCode) {
      setError("ROOM_CODE_INVALID");
      return;
    }
    if (!fields) return;
    const data = new FormData(event.currentTarget);
    const input: EntryInput = {};
    if (showNickname) {
      const nickname = String(data.get("nickname") ?? "").trim();
      if (nickname || !firstJoinOnly) input.nickname = nickname;
    }
    if (fields.studentId)
      input.studentId = String(data.get("studentId") ?? "").trim();
    if (fields.pin) input.pin = String(data.get("pin") ?? "");
    const invalid = entryIssue(fields, input, judgment);
    if (invalid) {
      setError(invalid);
      return;
    }
    setPending(true);
    setError("");
    try {
      const seriesCode = current?.experiment ? current.seriesCode : undefined;
      const result = await timedRequest<{ code: string }>(
        `/api/rooms/${seriesCode ?? code}/join`,
        input,
        new AbortController().signal,
        seriesCode ? 60000 : undefined,
      );
      // Start with fresh room state after the authentication cookie changes.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- Discard the previous user's client-side room state.
      window.location.assign(`/room/${result.code}`);
    } catch (e) {
      if (
        e instanceof ApiError &&
        e.code === "NICKNAME_REQUIRED" &&
        current?.experiment &&
        returning
      ) {
        setEntry({ ...current, returning: false });
      }
      setError(e instanceof ApiError ? e.code : "NETWORK_ERROR");
    } finally {
      setPending(false);
    }
  }
  const roomHint = {
    invalid: "",
    retrying: t(
      "ルームを再確認しています…",
      "正在重新识别房间…",
      "Checking the room again…",
    ),
    checking: t(
      "ルームを確認しています…",
      "正在识别房间…",
      "Checking the room…",
    ),
    idle: t(
      "教員から共有されたコードを入力してください。",
      "请输入教师分享的房间代码。",
      "Enter the code shared by your instructor.",
    ),
  }[current?.status ?? (validCode ? "checking" : "idle")];

  return (
    <form
      noValidate
      onInput={() => setError("")}
      onSubmit={join}
      className="join-form"
      aria-label={t("実験に参加する", "参加实验", "Join the experiment")}
    >
      <div className="field">
        <div className="entry-code-heading">
          <label htmlFor={codeId}>
            {t("ルームコード", "房间代码", "Room code")}
          </label>
          <span role="status">
            {returning && t("再入室", "重新入室", "Reentry")}
          </span>
        </div>
        <input
          id={codeId}
          className="code-input"
          name="code"
          placeholder={t("例：K7M4PX", "例如：K7M4PX", "e.g. K7M4PX")}
          value={code}
          readOnly={pending}
          onBlur={() => {
            if (code && !validCode) setError("ROOM_CODE_INVALID");
          }}
          onChange={(e) => {
            const next = e.target.value
              .toUpperCase()
              .replace(/[^A-Z0-9]/g, "")
              .slice(0, 6);
            if (next === code) return;
            setEntry(null);
            setError("");
            setCode(next);
          }}
          required
          pattern="[A-Z2-9]{6}"
          minLength={6}
          maxLength={6}
          autoComplete="off"
          spellCheck={false}
        />
        {!fields && !issue && (
          <span className="field-help" aria-live="polite">
            {roomHint}
            {current?.status === "retrying" && <code> ROOM_LOOKUP_RETRY</code>}
          </span>
        )}
      </div>
      {showNickname && (
        <label className="field">
          {t("ニックネーム", "昵称", "Nickname")}
          <input
            name="nickname"
            autoComplete="nickname"
            placeholder={
              firstJoinOnly
                ? t("初回のみ", "仅首次入室", "First visit only")
                : undefined
            }
            required={!firstJoinOnly}
            pattern=".*\S.*"
            maxLength={MAX_NICKNAME_LENGTH}
          />
        </label>
      )}
      {fields?.studentId && (
        <label className="field">
          {judgment
            ? t("学生証番号", "学生证号", "Student ID")
            : t("学籍番号", "学号", "Student ID")}
          <input
            name="studentId"
            placeholder={t("例：1234567", "例如：1234567", "e.g. 1234567")}
            pattern={judgment ? "[0-9]{7}" : ".*\\S.*"}
            inputMode={judgment ? "numeric" : "text"}
            minLength={judgment ? 7 : undefined}
            required
            maxLength={MAX_STUDENT_ID_LENGTH}
            autoComplete="off"
          />
          <span className="field-help">
            {judgment
              ? t("数字7桁", "7 位数字", "7 digits")
              : t(
                  `${MAX_STUDENT_ID_LENGTH}文字以内`,
                  `最多 ${MAX_STUDENT_ID_LENGTH} 个字符`,
                  `Up to ${MAX_STUDENT_ID_LENGTH} characters`,
                )}
          </span>
        </label>
      )}
      {fields?.pin && (
        <label className="field">
          {t("再入室用の暗証番号", "重新入室用 PIN", "Reentry PIN")}
          <input
            type="password"
            name="pin"
            inputMode="numeric"
            placeholder={t("数字4桁", "4 位数字", "4 digits")}
            pattern="[0-9]{4}"
            minLength={4}
            maxLength={4}
            required
            autoComplete="new-password"
          />
        </label>
      )}
      {issue && (
        <p className="error-message entry-error" role="alert">
          {entryError(issue, t, fields, judgment)} <code>{issue}</code>
        </p>
      )}
      {fields && (
        <button className="button primary full" disabled={pending}>
          {pending ? (
            <Spinner />
          ) : returning ? (
            t("再入室する", "重新进入房间", "Rejoin room")
          ) : (
            t("入室する", "进入房间", "Join room")
          )}
        </button>
      )}
    </form>
  );
}
