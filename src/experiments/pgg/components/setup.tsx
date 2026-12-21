"use client";
import { useSeriesPreset, useSeriesStep } from "@/components/series-step";
import {
  EntryFieldSettings,
  readEntryFields,
} from "@/components/entry-field-settings";
import {
  protocolNames,
  isPaired,
  minParticipants,
  maxParticipants,
  pilotProtocol,
  maxSeats,
  professorProtocol,
  professorSizes,
  type Protocol,
} from "../protocol";
import { useState, useSyncExternalStore } from "react";
import { PggTimingFields } from "./timing-fields";
import { PggAlphaField } from "./alpha-field";
import { defaultAlpha, validAlpha } from "../allocation";
import { limitRounds, validTiming, type Timing } from "../timing";
import { api, errorMessage } from "@/lib/client";
import { teacherRoomHref } from "@/lib/room-navigation";
import styles from "./setup.module.css";
import { TeacherPasswordHelp } from "@/components/teacher-password-help";
// Keep the native form inert until the client-side submission handler is ready.
const subscribe = () => () => {};
export function PggSetup({ ready }: { ready: boolean }) {
  const series = useSeriesStep();
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [mode, setMode] = useState("practice");
  const preset = useSeriesPreset("pgg");
  const [protocol, setProtocol] = useState<Protocol>(
    preset ?? professorProtocol,
  );
  const [draft, setDraft] = useState<Timing>({});
  const [alpha, setAlpha] = useState(defaultAlpha);
  const [rounds, setRounds] = useState(24);
  const timing = limitRounds(draft, rounds);
  const valid = validAlpha(alpha) && validTiming(timing, protocol, rounds);
  const paired = isPaired(protocol);
  const pilot = protocol === pilotProtocol;
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !valid) return;
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const options = {
        entryFields: readEntryFields(f),
        title: f.get("title"),
        password: f.get("password"),
        mode,
        config: paired
          ? { protocol, size: Number(f.get("size")), alpha, timing }
          : {
              protocol,
              alpha,
              timing,
              size: mode === "formal" ? 150 : Number(f.get("size")),
              rounds: Number(f.get("rounds")),
              arms: f.get("arms"),
              window: Number(f.get("window")),
              single: f.has("single"),
              conditional: f.has("conditional"),
            },
      };
      if (series) {
        setBusy(false);
        return series.save(options);
      }
      const r = await api<{ code: string }>("/api/pgg/rooms", options);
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
              defaultValue={series?.name ?? "公共財ゲーム"}
              required
              maxLength={60}
            />
          </label>
          {!series && (
            <>
              {" "}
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
              <EntryFieldSettings />{" "}
            </>
          )}
          <div className={styles.pair}>
            <label className="field">
              用途
              <select
                name="mode"
                value={mode}
                disabled={pilot}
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
                  if (e.target.value === pilotProtocol) setMode("practice");
                  setProtocol(e.target.value as Protocol);
                  series?.setPreset(e.target.value);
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
          {paired ? (
            <>
              <label className="field">
                {pilot ? "参加者の上限（ロボットを除く）" : "定員"}
                <input
                  type="number"
                  key={protocol}
                  name="size"
                  min={minParticipants(protocol)}
                  max={maxParticipants(protocol)}
                  defaultValue={maxSeats}
                  required
                />
              </label>
              <p className={styles.presetSummary}>
                {pilot
                  ? "事前課題を終えた1人から開始できます。ロボットで10人単位に補い、5人組を2組ずつペアにします。全24回のうち第9・17回に1人ずつ交代します。2組だけなら同じペアを使います。事前課題は1点1円、本番は1点0.25円、予想は的中1回10円です。PGGの合計を約107円単位で切り上げます（上限427円）。"
                  : "事前課題を終えた70〜100人で開始できます。5人組・24回。第9・17回に各グループで1人ずつ交代します。"}
              </p>
            </>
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
          <PggAlphaField value={alpha} onChange={setAlpha} />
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
              {series?.label ?? "ルームを作成"}
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
