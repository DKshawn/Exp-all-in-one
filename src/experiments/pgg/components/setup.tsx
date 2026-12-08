"use client";
import { useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { teacherRoomHref } from "@/lib/room-navigation";
import { TeacherPasswordHelp } from "@/components/teacher-password-help";
import {
  AiAdmissionFields,
  readAiAdmission,
} from "@/components/ai-room-admission";
import { useExperimentLanguage } from "@/components/experiment-language";
import type { AiSetup } from "@/lib/ai-console";
export function PggSetup({
  ready,
  aiConfig,
}: {
  ready: boolean;
  aiConfig?: AiSetup;
}) {
  const language = useExperimentLanguage();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [mode, setMode] = useState("practice"),
    [size, setSize] = useState(150);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const r = await api<{ code: string; tickets: string[] }>(
        "/api/pgg/rooms",
        {
          title: f.get("title"),
          password: f.get("password"),
          mode,
          ai: aiConfig && mode === "practice" ? readAiAdmission(f) : undefined,
          config: {
            size: mode === "formal" ? 150 : size,
            rounds: Number(f.get("rounds")),
            arms: f.get("arms"),
            window: Number(f.get("window")),
            single: f.has("single"),
            conditional: f.has("conditional"),
          },
        },
      );
      sessionStorage.setItem(
        "pgg:tickets:" + r.code,
        JSON.stringify(r.tickets),
      );
      window.location.assign(teacherRoomHref(r.code));
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }
  return (
    <section className="card">
      <h1>公共財ゲーム</h1>
      <form className="join-form" method="post" onSubmit={submit}>
        <label className="field">
          ルーム名
          <input
            name="title"
            defaultValue="公共財ゲーム"
            required
            maxLength={60}
          />
        </label>
        <label className="field">
          再入室用パスワード
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
          />
          <TeacherPasswordHelp />
        </label>
        <label className="field">
          用途
          <select
            name="mode"
            value={mode}
            onChange={(e) => setMode(e.target.value)}
          >
            <option value="practice">予備実験用</option>
            <option value="formal">研究用（承認必須）</option>
          </select>
        </label>
        <label className="field">
          定員
          <select
            name="size"
            value={mode === "formal" ? 150 : size}
            onChange={(e) => setSize(Number(e.target.value))}
            disabled={mode === "formal"}
          >
            {[30, 60, 90, 120, 150].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label className="field">
          ラウンド数
          <input
            type="number"
            name="rounds"
            min={1}
            max={24}
            defaultValue={24}
            required
          />
        </label>
        <label className="field">
          割付（暫定）
          <select name="arms">
            {["ABC", "AAA", "BBB", "CCC"].map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
        <label className="field">
          層別集計期間（暫定）
          <select name="window">
            <option value="6">R1–6</option>
            <option value="8">R1–8</option>
          </select>
        </label>
        <fieldset>
          <legend>事前測定</legend>
          <label>
            <input type="checkbox" name="single" defaultChecked /> 単発拠出
          </label>{" "}
          <label>
            <input type="checkbox" name="conditional" defaultChecked />{" "}
            条件付き拠出表
          </label>
        </fieldset>
        <details>
          <summary>暫定設定と研究用の承認</summary>
          <p>
            5人組を6組ずつ島に分け、第9回の前に一度だけ組を再編成します。事前拠出が4点以下なら低タイプ、16点以上なら高タイプです。各組の保護席と参加を中止した席は移動しません。
          </p>
          <p>
            AはXの低タイプとYの高タイプを交換し、Bは対象者から無作為に交換、Cは固定です。必要な候補がいなければ両組とも元の割付を維持します。
          </p>
          <p>
            研究用は150席です。責任者、倫理審査、報酬、連絡先、保管、撤回後の扱いの承認が必要です。
          </p>
        </details>
        {aiConfig && mode === "practice" && (
          <AiAdmissionFields
            config={aiConfig}
            capacity={size}
            disabled={busy}
            language={language}
          />
        )}
        {error && (
          <p role="alert" className="error-message">
            {error}
          </p>
        )}
        <button className="button primary" disabled={!ready || busy}>
          ルームを作成
        </button>
      </form>
    </section>
  );
}
