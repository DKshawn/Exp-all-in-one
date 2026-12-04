"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { Spinner } from "./shell";
import { MAX_NICKNAME_LENGTH } from "@/lib/participant-config";

export function JoinForm({ initialCode = "" }: { initialCode?: string }) {
  const router = useRouter();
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
    <form onSubmit={join} className="join-form" aria-label="実験に参加する">
      <label className="field">
        ルームコード
        <input
          className="code-input"
          name="code"
          placeholder="例：K7M4PX"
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
          教員から共有されたコードを入力してください。
        </span>
      </label>
      {!pgg && (
        <>
          <label className="field">
            {judgment ? "学生証番号" : "ニックネーム"}
            <input
              name="nickname"
              placeholder="例：8888888"
              pattern={judgment ? "[0-9]{7}" : undefined}
              inputMode={judgment ? "numeric" : "text"}
              minLength={judgment ? 7 : undefined}
              required
              maxLength={MAX_NICKNAME_LENGTH}
              autoComplete={judgment ? "off" : "nickname"}
            />
            <span className="field-help">
              {judgment
                ? "先頭の0も含めて入力してください。"
                : `教員の指示により、学生証番号を入力する場合があります。${MAX_NICKNAME_LENGTH}文字以内で入力してください。`}
            </span>
          </label>
          <label className="field">
            再入室用の暗証番号
            <input
              type="password"
              name="pin"
              inputMode="numeric"
              placeholder="数字4桁を決めてください"
              pattern="[0-9]{4}"
              minLength={4}
              maxLength={4}
              required
              autoComplete="new-password"
            />
            <span className="field-help">
              再入室には同じ{judgment ? "学生証番号" : "ニックネーム"}
              と暗証番号を使います。
            </span>
          </label>
        </>
      )}
      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
      <button className="button primary full" disabled={pending || identifying}>
        {pending ? <Spinner /> : "入室する"}
      </button>
    </form>
  );
}
