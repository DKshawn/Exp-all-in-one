"use client";

import { useId, useState } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { type Protocol } from "../protocol";
import {
  isSeconds,
  maxStageSeconds,
  roundKeys,
  scheduledSeconds,
  timingFor,
  usesTiming,
  validTiming,
  type RoundKey,
  type Timing,
  type TimingKey,
} from "../timing";
import styles from "./setup.module.css";

export function PggTimingFields({
  protocol,
  rounds,
  timing,
  onChange,
}: {
  protocol: Protocol;
  rounds: number;
  timing: Timing;
  onChange: (timing: Timing) => void;
}) {
  const t = translator(useExperimentLanguage());
  const timingTitle = useId();
  const [selected, setSelected] = useState(1);
  const count = Math.max(1, Math.min(24, Math.trunc(rounds) || 1));
  const round = Math.min(selected, count);
  const overrides = timing.overrides ?? {};
  const values = timingFor(protocol, timing);
  const labels = {
    answerSeconds: t("毎回の配分", "每轮作答", "Decision"),
    feedbackSeconds: t("結果表示", "结果展示", "Feedback"),
    forecastSeconds: t("予想", "预测", "Forecast"),
    noticeSeconds: t("入替通知", "换人提示", "Group notice"),
    countdownSeconds: t("開始前の待機", "开始倒计时", "Countdown"),
    quizSeconds: t("理解問題", "理解题", "Quiz"),
    preSeconds: t("事前課題", "事前测量", "Pre-task"),
  };
  const valid = validTiming(timing, protocol, count);
  const duration = scheduledSeconds(protocol, count, timing);
  const minutes = Math.floor(duration / 60),
    seconds = duration % 60;

  function changeRound(key: RoundKey, value: string) {
    const changed = { ...overrides[round] };
    if (value === "") delete changed[key];
    else changed[key] = Number(value);
    const next = { ...overrides };
    if (Object.keys(changed).length) next[round] = changed;
    else delete next[round];
    const result = { ...timing };
    if (Object.keys(next).length) result.overrides = next;
    else delete result.overrides;
    onChange(result);
  }

  function field(key: TimingKey, individual = false) {
    if (!usesTiming(protocol, key, individual ? round : undefined)) return null;
    const value = individual
      ? overrides[round]?.[key as RoundKey]
      : values[key];
    const label =
      individual && key === "answerSeconds"
        ? t("配分", "作答", "Decision")
        : labels[key];
    return (
      <label className="field" key={key}>
        {label}
        <input
          type="number"
          inputMode="numeric"
          name={individual ? `round${round}.${key}` : key}
          aria-label={individual ? `R${round} ${label}` : label}
          min={1}
          max={maxStageSeconds}
          step={1}
          required={!individual}
          aria-invalid={value !== undefined && !isSeconds(value)}
          value={individual ? (value ?? "") : value || ""}
          placeholder={individual ? String(values[key]) : undefined}
          onChange={(e) =>
            individual
              ? changeRound(key as RoundKey, e.target.value)
              : onChange({ ...timing, [key]: Number(e.target.value) })
          }
        />
      </label>
    );
  }

  return (
    <section className={styles.timing} aria-labelledby={timingTitle}>
      <div className={styles.timeRow}>
        <h3 id={timingTitle}>
          {t("時間設定（秒）", "时间设置（秒）", "Timing (s)")}
        </h3>
        <button
          type="button"
          className="button secondary small-button"
          onClick={() => {
            onChange({});
            setSelected(1);
          }}
        >
          {t("初期値に戻す", "恢复默认", "Reset times")}
        </button>
      </div>
      <div className={styles.timeGrid}>
        {roundKeys.map((key) => field(key))}
      </div>
      <details className={styles.moreTiming}>
        <summary className={styles.timeRow}>
          <span className="button secondary small-button">
            {t("準備・回別設定", "准备与逐轮设置", "Setup & rounds")}
            {Object.keys(overrides).length > 0 &&
              ` (${Object.keys(overrides).length})`}
          </span>
          {valid && (
            <output className={styles.duration} aria-live="polite">
              {t(
                `本番 約${minutes}分${seconds}秒`,
                `预计 ${minutes} 分 ${seconds} 秒`,
                `Est. ${minutes}m ${seconds}s`,
              )}
            </output>
          )}
        </summary>
        <div className={styles.extraTimes}>
          <div className={styles.timeGrid}>
            {field("countdownSeconds")}
            {field("quizSeconds")}
            {field("preSeconds")}
          </div>
          <label className="field">
            {t("個別に設定する回", "单独设置轮次", "Round to customize")}
            <select
              name="timingRound"
              value={round}
              disabled={Object.values(overrides[round] ?? {}).some(
                (n) => !isSeconds(n),
              )}
              onChange={(e) => setSelected(Number(e.target.value))}
            >
              {Array.from({ length: count }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {t(`第${n}回`, `第 ${n} 轮`, `Round ${n}`)}
                  {overrides[n] && t("（変更あり）", "（已修改）", " (custom)")}
                </option>
              ))}
            </select>
          </label>
          <div className={styles.timeGrid}>
            {roundKeys.map((key) => field(key, true))}
          </div>
          <span className="field-help">
            {t(
              "空欄には共通の秒数を使います。",
              "留空沿用统一时间。",
              "Leave blank to use the shared times.",
            )}
          </span>
        </div>
      </details>
      {!valid && (
        <span className="error-message" role="alert">
          {t(
            "1〜3600秒の整数を入力してください。",
            "请输入 1 至 3600 的整数秒数。",
            "Enter whole seconds from 1 to 3600.",
          )}
        </span>
      )}
    </section>
  );
}
