"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { Spinner } from "./shell";
import { MAX_NICKNAME_LENGTH } from "@/lib/participant-config";
import { useExperimentLanguage } from "./experiment-language";
import { translator } from "@/lib/ui-language";

// The experiments return their original admission errors. Translate them only
// for the student entry form, where the identity field is labeled Student ID.
function entryError(message: string, t: ReturnType<typeof translator>) {
  switch (message) {
    case "ニックネームまたは暗証番号を確認してください。":
    case "名前または暗証番号を確認してください。":
      return t(
        "学籍番号または暗証番号を確認してください。",
        "请检查学号和 PIN。",
        "Check your student ID and PIN.",
      );
    case "同じ名前が使われています。再入室する場合は正しい暗証番号を入力してください。":
      return t(
        "この学籍番号は登録済みです。再入室には初回の暗証番号を入力してください。",
        "该学号已登记。请使用首次入室时的 PIN 重新入室。",
        "This student ID is already registered. Use your original PIN to rejoin.",
      );
    case "入室受付は終了しました。登録済みの方は同じ名前と暗証番号で入室してください。":
    case "実験開始後は新しく参加できません。以前の名前と暗証番号で再入室してください。":
      return t(
        "新規の受付は終了しました。再入室には初回と同じ学籍番号と暗証番号を入力してください。",
        "新参与者登记已关闭。已登记的学生可使用原学号和 PIN 重新入室。",
        "Registration is closed. To rejoin, use your original student ID and PIN.",
      );
    case "実験は終了しています。記録を確認する場合は以前の名前と暗証番号で再入室してください。":
      return t(
        "実験は終了しています。記録を見るには初回と同じ学籍番号と暗証番号で再入室してください。",
        "实验已结束。请使用原学号和 PIN 重新入室查看记录。",
        "The experiment has ended. Rejoin with your original student ID and PIN to view your record.",
      );
    case "学生証番号または暗証番号が正しくありません。":
      return t(
        message,
        "请检查学生证号和 PIN。",
        "Check your student ID and PIN.",
      );
    case "学生証番号は7桁、暗証番号は4桁の数字で入力してください。":
      return t(
        message,
        "请输入 7 位数字学生证号和 4 位数字 PIN。",
        "Enter a seven-digit student ID and a four-digit PIN.",
      );
    case "再入室してください。":
      return t(message, "请重新入室。", "Please rejoin the room.");
    default:
      return message;
  }
}

export function JoinForm({ initialCode = "" }: { initialCode?: string }) {
  const router = useRouter();
  const t = translator(useExperimentLanguage());
  const [code, setCode] = useState(initialCode);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [entry, setEntry] = useState<{
    code: string;
    experiment: string | null;
  } | null>(null);
  const judgment = entry?.code === code && entry.experiment === "judgment";
  const pgg = entry?.code === code && entry.experiment === "pgg";
  const identifying = /^[A-Z2-9]{6}$/.test(code) && entry?.code !== code;
  useEffect(() => {
    if (!/^[A-Z2-9]{6}$/.test(code)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api<{ experiment: string }>(
        `/api/rooms/${code}/entry`,
        undefined,
        controller.signal,
      )
        .then((result) => {
          if (!controller.signal.aborted)
            setEntry({ code, experiment: result.experiment });
        })
        .catch(() => {
          if (!controller.signal.aborted) setEntry({ code, experiment: null });
        });
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [code]);
  async function join(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pgg) {
      router.push(`/room/${code}`);
      return;
    }
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const result = await api<{ code: string }>(
        `/api/rooms/${code.toUpperCase()}/join`,
        { nickname: String(data.get("nickname")).trim(), pin: data.get("pin") },
      );
      // Start with fresh room state after the authentication cookie changes.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- Discard the previous user's client-side room state.
      window.location.assign(`/room/${result.code}`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  }
  return (
    <form
      onSubmit={join}
      className="join-form"
      aria-label={t("実験に参加する", "参加实验", "Join the experiment")}
    >
      <label className="field">
        {t("ルームコード", "房间代码", "Room code")}
        <input
          className="code-input"
          name="code"
          placeholder={t("例：K7M4PX", "例如：K7M4PX", "e.g. K7M4PX")}
          value={code}
          onChange={(e) =>
            setCode(
              e.target.value
                .toUpperCase()
                .replace(/[^A-Z0-9]/g, "")
                .slice(0, 6),
            )
          }
          required
          pattern="[A-Z2-9]{6}"
          minLength={6}
          maxLength={6}
          autoComplete="off"
          spellCheck={false}
        />
        <span className="field-help">
          {t(
            "教員から共有されたコードを入力してください。",
            "请输入教师分享的房间代码。",
            "Enter the code shared by your instructor.",
          )}
        </span>
      </label>
      {!pgg && (
        <>
          <label className="field">
            {judgment
              ? t("学生証番号", "学生证号", "Student ID")
              : t("学籍番号", "学号", "Student ID")}
            <input
              name="nickname"
              placeholder={t("例：0012345", "例如：0012345", "e.g. 0012345")}
              pattern={judgment ? "[0-9]{7}" : undefined}
              inputMode={judgment ? "numeric" : "text"}
              minLength={judgment ? 7 : undefined}
              required
              maxLength={MAX_NICKNAME_LENGTH}
              autoComplete={judgment ? "off" : "nickname"}
            />
            <span className="field-help">
              {judgment
                ? t(
                    "先頭の0も含めて入力してください。",
                    "请保留开头的 0。",
                    "Include any leading zeros.",
                  )
                : t(
                    `先頭の0も含めて${MAX_NICKNAME_LENGTH}文字以内で入力してください。`,
                    `最多 ${MAX_NICKNAME_LENGTH} 个字符，请保留开头的 0。`,
                    `Use up to ${MAX_NICKNAME_LENGTH} characters, including any leading zeros.`,
                  )}
            </span>
          </label>
          <label className="field">
            {t("再入室用の暗証番号", "重新入室用 PIN", "Reentry PIN")}
            <input
              type="password"
              name="pin"
              inputMode="numeric"
              placeholder={t(
                "数字4桁を決めてください",
                "设置 4 位数字 PIN",
                "Choose a four-digit PIN",
              )}
              pattern="[0-9]{4}"
              minLength={4}
              maxLength={4}
              required
              autoComplete="new-password"
            />
            <span className="field-help">
              {t(
                `再入室には初回と同じ${judgment ? "学生証番号" : "学籍番号"}と暗証番号を使います。`,
                `重新入室时，请使用首次入室时的${judgment ? "学生证号" : "学号"}和 PIN。`,
                "To rejoin, use the same student ID and PIN as on your first visit.",
              )}
            </span>
          </label>
        </>
      )}
      {error && (
        <p className="error-message" role="alert">
          {entryError(error, t)}
        </p>
      )}
      <button className="button primary full" disabled={pending || identifying}>
        {pending ? <Spinner /> : t("入室する", "进入房间", "Join room")}
      </button>
    </form>
  );
}
