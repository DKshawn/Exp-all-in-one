"use client";
import { useRef } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import {
  MATCHING_VARIANT_LABELS,
  type MatchingVariant,
} from "../variant-labels";
import { scheduleName } from "../components/labels";
import styles from "../components/room.module.css";
import { type ScheduleMode } from "./bank";
import {
  OSF_CONFIG,
  DEFAULT_ROBOT_CONFIG,
  DEFAULT_SOFT_PROMPT_SEC,
  type RobotConfig,
} from "./protocol";
import type { WordingContext } from "./tasks";

export function VariantField({
  value,
  change,
}: {
  value: MatchingVariant;
  change: (v: MatchingVariant) => void;
}) {
  const lang = useExperimentLanguage();
  const t = translator(lang);
  const names = MATCHING_VARIANT_LABELS[lang];
  return (
    <label className={`field ${styles.variantField}`}>
      {t("実験", "实验", "Experiment")}
      <select
        name="variant"
        value={value}
        onChange={(e) => change(e.target.value as MatchingVariant)}
      >
        <option value="chen">{names.chen}</option>
        <option value="robot">{names.robot}</option>
      </select>
    </label>
  );
}

export function RobotFields({
  standalone,
  config,
  change,
}: {
  standalone: boolean;
  config: RobotConfig;
  change: (c: RobotConfig) => void;
}) {
  const t = translator(useExperimentLanguage());
  const custom = useRef<RobotConfig | null>(null);
  const osf = config.paymentPlan === "osf-v1";
  const preset: RobotConfig = {
    ...DEFAULT_ROBOT_CONFIG,
    paymentPlan: "custom",
    showPayment: config.showPayment,
  };
  return (
    <>
      <label className="field">
        {t("実験プラン", "实验方案", "Study plan")}
        <select
          name="paymentPlan"
          value={config.paymentPlan ?? "custom"}
          onChange={(e) => {
            if (e.target.value === "osf-v1") {
              custom.current = config;
              change({ ...OSF_CONFIG });
            } else change(custom.current ?? preset);
          }}
        >
          <option value="custom">{t("カスタム", "自定义", "Custom")}</option>
          <option value="osf-v1">
            {t(
              "OSF 事前登録版（36回）",
              "OSF 预注册版（36轮）",
              "OSF preregistration (36)",
            )}
          </option>
        </select>
      </label>
      {osf ? (
        <p>
          {t(
            "本番36回から1回抽選。1点8円、約107円単位で切り上げ。",
            "正式36轮随机抽1轮，每点8日元，按约107日元向上取整。",
            "One draw from 36 rounds. 8 JPY/point, rounded up in units of about 107 JPY.",
          )}
        </p>
      ) : (
        <>
          <div className="field">
            <span>{t("プリセット", "常用预设", "Presets")}</span>
            <div className={styles.presetBar}>
              <button
                type="button"
                className="button secondary small-button"
                onClick={() => change(preset)}
              >
                {t("標準（36回）", "标准（36轮）", "Standard (36)")}
              </button>
              <button
                type="button"
                className="button secondary small-button"
                onClick={() =>
                  change({
                    ...preset,
                    schedule: "short",
                  })
                }
              >
                {t("短縮（27回）", "缩短（27轮）", "Short (27)")}
              </button>
              <button
                type="button"
                className="button secondary small-button"
                onClick={() => change({ ...preset, context: "neutral" })}
              >
                {t("中立語版", "中性措辞", "Neutral wording")}
              </button>
            </div>
          </div>

          <div className={styles.inlineFields}>
            <label className="field">
              {t("ラウンド構成", "轮次方案", "Round schedule")}
              <select
                name="schedule"
                value={config.schedule}
                onChange={(e) =>
                  change({
                    ...config,
                    schedule: e.target.value as ScheduleMode,
                  })
                }
              >
                <option value="full">{scheduleName("full", t)}</option>
                <option value="short">{scheduleName("short", t)}</option>
              </select>
            </label>

            <label className="field">
              {t("説明の文脈", "说明措辞语境", "Wording context")}
              <select
                name="context"
                value={config.context}
                onChange={(e) =>
                  change({
                    ...config,
                    context: e.target.value as WordingContext,
                  })
                }
              >
                <option value="job">
                  {t(
                    "就職文脈（企業・応募者）",
                    "求职语境（企业・应聘者）",
                    "Job context (Firm / Applicant)",
                  )}
                </option>
                <option value="neutral">
                  {t(
                    "中立文脈（受け手・応募者）",
                    "中性语境（接收方・申请者）",
                    "Neutral context (Receiver / Applicant)",
                  )}
                </option>
              </select>
            </label>
          </div>

          <div className={styles.inlineFields}>
            <label className="field">
              {t(
                "換算レート（円/点）",
                "兑换率（日元/分）",
                "Rate (JPY/point)",
              )}
              <input
                type="number"
                name="baseYenPerPoint"
                required
                min={1}
                max={1000}
                step={1}
                value={config.baseYenPerPoint || ""}
                onChange={(e) =>
                  change({
                    ...config,
                    paymentPlan: "custom",
                    baseYenPerPoint: Number(e.target.value),
                  })
                }
              />
            </label>
            <label className="field">
              {t("確認テスト（6問）", "理解测试（6题）", "Quiz (6 questions)")}
              <select
                name="quizEnabled"
                value={config.quizEnabled ? "on" : "off"}
                onChange={(e) =>
                  change({ ...config, quizEnabled: e.target.value === "on" })
                }
              >
                <option value="on">
                  {t(
                    "実施する（推奨）",
                    "启用（推荐）",
                    "Enabled (recommended)",
                  )}
                </option>
                <option value="off">{t("省略する", "跳过", "Skip")}</option>
              </select>
            </label>

            <label className="field">
              {t("練習（2回）", "练习（2轮）", "Practice (2 rounds)")}
              <select
                name="practiceEnabled"
                value={config.practiceEnabled ? "on" : "off"}
                onChange={(e) =>
                  change({
                    ...config,
                    practiceEnabled: e.target.value === "on",
                  })
                }
              >
                <option value="on">{t("実施する", "启用", "Enabled")}</option>
                <option value="off">{t("省略する", "跳过", "Skip")}</option>
              </select>
            </label>

            <label className="field">
              {t(
                "促し表示（秒・0でオフ）",
                "柔和提示（秒，0为关闭）",
                "Soft prompt (sec, 0=off)",
              )}
              <input
                type="number"
                name="softPromptSec"
                inputMode="numeric"
                min={0}
                max={600}
                step={5}
                value={config.softPromptSec ?? 0}
                onChange={(e) => {
                  const v = e.target.valueAsNumber;
                  change({
                    ...config,
                    softPromptSec:
                      !v || Number.isNaN(v)
                        ? null
                        : Math.max(10, Math.min(600, Math.round(v))),
                  });
                }}
                onBlur={(e) => {
                  const v = e.target.valueAsNumber;
                  if (v > 0 && v < 10) {
                    change({
                      ...config,
                      softPromptSec: DEFAULT_SOFT_PROMPT_SEC,
                    });
                  }
                }}
              />
            </label>
          </div>
        </>
      )}
      {standalone && osf && (
        <>
          <label className="field">
            {t("追加実験", "追加实验", "Extension")}
            <select
              name="regularityExtension"
              value={
                config.regularityExtension === true
                  ? "regularity"
                  : config.regularityExtension || "off"
              }
              onChange={(event) => {
                const mode = event.target.value;
                change({
                  ...config,
                  regularityExtension:
                    mode === "regularity+akl" ? mode : mode === "regularity",
                });
              }}
            >
              <option value="off">
                {t("なし（全36回）", "关闭（共36轮）", "None (36 rounds)")}
              </option>
              <option value="regularity">
                {t(
                  "KP正則性（＋12回）",
                  "KP 正则性（+12轮）",
                  "KP regularity (+12)",
                )}
              </option>
              <option value="regularity+akl">
                {t(
                  "KP正則性＋AKL（＋16回）",
                  "KP 正则性＋AKL（+16轮）",
                  "KP + AKL (+16)",
                )}
              </option>
            </select>
          </label>
          {config.regularityExtension && (
            <p>
              {t(
                "追加分から別途1回を抽選します。追加分の報酬はCSVの得点から別途計算してください。",
                "追加部分单独抽1轮。请根据 CSV 得分另算追加报酬。",
                "One separate draw from the extra rounds. Calculate the extra bonus separately using the CSV score.",
              )}
            </p>
          )}
        </>
      )}
      <label className={styles.single}>
        <input
          type="checkbox"
          name="showPayment"
          checked={config.showPayment}
          onChange={(event) =>
            change({ ...config, showPayment: event.target.checked })
          }
        />
        {t("終了時に報酬を表示", "结束时显示报酬", "Show payment at the end")}
      </label>
    </>
  );
}
