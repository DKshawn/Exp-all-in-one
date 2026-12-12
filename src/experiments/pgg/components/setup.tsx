"use client";
import {
  protocolNames,
  integratedProtocol,
  studySizes,
  fixedGroupCount,
  integratedSizes,
  professorProtocol,
  professorSizes,
  seniorProtocol,
  type Protocol,
} from "../protocol";
import { useState, useSyncExternalStore } from "react";
import { PggTimingFields } from "./timing-fields";
import { limitRounds, validTiming, type Timing } from "../timing";
import { api, errorMessage } from "@/lib/client";
import { teacherRoomHref } from "@/lib/room-navigation";
import styles from "./setup.module.css";
import { TeacherPasswordHelp } from "@/components/teacher-password-help";
// Keep the native form inert until the client-side submission handler is ready.
const subscribe = () => () => {};
export function PggSetup({ ready }: { ready: boolean }) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [mode, setMode] = useState("practice");
  const [protocol, setProtocol] = useState<Protocol>(professorProtocol);
  const [draft, setDraft] = useState<Timing>({});
  const [rounds, setRounds] = useState(24);
  const timing = limitRounds(draft, rounds);
  const valid = validTiming(timing, protocol, rounds);
  const integrated = protocol === integratedProtocol;
  const senior = protocol === seniorProtocol;
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !valid) return;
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
          config: integrated
            ? { protocol, size: Number(f.get("size")), timing }
            : senior
              ? { protocol, timing }
              : {
                  protocol,
                  timing,
                  size: mode === "formal" ? 150 : Number(f.get("size")),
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
    <section className={styles.setup}>
      <h1>公共財ゲーム</h1>
      <form method="post" onSubmit={submit}>
        <fieldset className={styles.form} disabled={!hydrated || busy}>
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
          <div className={styles.pair}>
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
              実験プリセット
              <select
                value={protocol}
                onChange={(e) => {
                  setProtocol(e.target.value as Protocol);
                  setDraft({});
                  setRounds(24);
                }}
              >
                {Object.entries(protocolNames).map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {integrated ? (
            <>
              <label className="field">
                定員
                <select name="size" key={mode} defaultValue="150">
                  {(mode === "formal" ? studySizes : integratedSizes).map(
                    (n) => (
                      <option key={n} value={n}>
                        {n}人
                        {n < 100
                          ? "（動作確認）"
                          : `（固定${fixedGroupCount(n)}組・交換${(n / 5 - fixedGroupCount(n)) / 2}ペア）`}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <p className={styles.presetSummary}>
                5人組・24回。第9・17回に固定組を除いて1人ずつ交換します。
                {mode === "practice" && "20〜30人は動作確認用です。"}
              </p>
            </>
          ) : senior ? (
            <p className={styles.presetSummary}>
              100人（5人×20組）・24回・第9・17回に交換
            </p>
          ) : (
            <>
              <div className={styles.pair}>
                <label className="field">
                  定員
                  <select
                    name="size"
                    key={mode}
                    defaultValue="150"
                    disabled={mode === "formal"}
                  >
                    {professorSizes.map((n) => (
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
                    value={rounds || ""}
                    onChange={(e) => setRounds(Number(e.target.value))}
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
              </div>
              <fieldset className={styles.measurements}>
                <legend>事前測定</legend>
                <label>
                  <input type="checkbox" name="single" defaultChecked />{" "}
                  単発拠出
                </label>{" "}
                <label>
                  <input type="checkbox" name="conditional" defaultChecked />{" "}
                  条件付き拠出表
                </label>
              </fieldset>
              <details>
                <summary className="button secondary">
                  暫定設定と研究用の承認
                </summary>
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
            </>
          )}
          <PggTimingFields
            key={protocol}
            protocol={protocol}
            rounds={rounds}
            timing={timing}
            onChange={setDraft}
          />
          {error && (
            <p role="alert" className="error-message">
              {error}
            </p>
          )}
          <div className={styles.actions}>
            <button
              className="button primary"
              disabled={!ready || busy || !valid}
            >
              ルームを作成
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
