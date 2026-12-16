"use client";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import {
  MATCHING_VARIANT_LABELS,
  type MatchingVariant,
} from "../variant-labels";
import { scheduleName } from "../components/labels";
import styles from "../components/room.module.css";
import {
  isResearchSchedule,
  type FormatOrderSetting,
  type ScheduleMode,
} from "./bank";
import {
  DEFAULT_BASE_YEN_PER_POINT,
  STANDARD_YEN_PER_POINT,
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
  config,
  change,
}: {
  config: RobotConfig;
  change: (c: RobotConfig) => void;
}) {
  const t = translator(useExperimentLanguage());
  const preset = { ...DEFAULT_ROBOT_CONFIG, showPayment: config.showPayment };
  const standard = isResearchSchedule(config.schedule);
  const sequences = standard ? 8 : 12;
  const yen3 = config.baseYenPerPoint * 3;

  return (
    <>
      <div className="field">
        <span>{t("プリセット", "常用预设", "Presets")}</span>
        <div className={styles.presetBar}>
          <button
            type="button"
            className="button secondary small-button"
            onClick={() => change(preset)}
          >
            {t("標準（28回）", "标准（28轮）", "Standard (28)")}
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
            {t("短縮（21回）", "缩短（21轮）", "Short (21)")}
          </button>
          <button
            type="button"
            className="button secondary small-button"
            onClick={() => change({ ...preset, context: "neutral" })}
          >
            {t("中立語版", "中性措辞", "Neutral wording")}
          </button>
          <button
            type="button"
            className="button secondary small-button"
            onClick={() =>
              change({
                ...preset,
                schedule: "quick",
                baseYenPerPoint: DEFAULT_BASE_YEN_PER_POINT,
              })
            }
          >
            {t("授業用（7回）", "教学用（7轮）", "Classroom (7)")}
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
                baseYenPerPoint: isResearchSchedule(
                  e.target.value as ScheduleMode,
                )
                  ? STANDARD_YEN_PER_POINT
                  : standard
                    ? DEFAULT_BASE_YEN_PER_POINT
                    : config.baseYenPerPoint,
              })
            }
          >
            <option value="full">{scheduleName("full", t)}</option>
            <option value="short">{scheduleName("short", t)}</option>
            <option value="classroom20">
              {scheduleName("classroom20", t)}
            </option>
            <option value="quick">{scheduleName("quick", t)}</option>
          </select>
        </label>

        <label className="field">
          {t("説明の文脈", "说明措辞语境", "Wording context")}
          <select
            name="context"
            value={config.context}
            onChange={(e) =>
              change({ ...config, context: e.target.value as WordingContext })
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
          {t("方式の順序", "输入方式顺序", "Format order")}
          <select
            name="formatOrder"
            value={config.formatOrder}
            onChange={(e) =>
              change({
                ...config,
                formatOrder: e.target.value as FormatOrderSetting,
              })
            }
          >
            <option value="balanced">
              {t(
                `半数ずつ入替（${sequences}系列）`,
                `1:1 对半分（${sequences} 序列）`,
                `50/50 balanced (${sequences} sequences)`,
              )}
            </option>
            <option value="T_first">
              {t(
                "全員・線引き先行",
                "全部先划线后列表",
                "All Line first (T → L)",
              )}
            </option>
            <option value="L_first">
              {t(
                "全員・リスト作成先行",
                "全部先列表后划线",
                "All List first (L → T)",
              )}
            </option>
          </select>
        </label>

        <label className="field">
          {standard
            ? t("換算レート（円/点）", "兑换率（日元/分）", "Rate (JPY/point)")
            : t(
                `基本レート（円/点・3倍=${yen3}円）`,
                `基础汇率（日元/分・3倍=${yen3}日元）`,
                `Base rate (JPY/pt · 3x=${yen3})`,
              )}
          <input
            type="number"
            readOnly={standard}
            name="baseYenPerPoint"
            inputMode="numeric"
            min={1}
            max={1000}
            step={1}
            required
            value={
              standard
                ? STANDARD_YEN_PER_POINT
                : Number.isNaN(config.baseYenPerPoint)
                  ? ""
                  : config.baseYenPerPoint
            }
            onChange={(e) => {
              const v = e.target.valueAsNumber;
              change({
                ...config,
                baseYenPerPoint: Number.isNaN(v)
                  ? DEFAULT_BASE_YEN_PER_POINT
                  : Math.max(1, Math.min(1000, Math.round(v))),
              });
            }}
          />
        </label>
      </div>

      <div className={styles.inlineFields}>
        <label className="field">
          {t("確認テスト（6+1問）", "理解测试（6+1题）", "Comprehension quiz")}
          <select
            name="quizEnabled"
            value={config.quizEnabled ? "on" : "off"}
            onChange={(e) =>
              change({ ...config, quizEnabled: e.target.value === "on" })
            }
          >
            <option value="on">
              {t("実施する（推奨）", "启用（推荐）", "Enabled (recommended)")}
            </option>
            <option value="off">{t("省略する", "跳过", "Skip")}</option>
          </select>
        </label>

        <label className="field">
          {t(
            "練習ラウンド（各期1回）",
            "练习轮（每阶段1轮）",
            "Practice rounds",
          )}
          <select
            name="practiceEnabled"
            value={config.practiceEnabled ? "on" : "off"}
            onChange={(e) =>
              change({ ...config, practiceEnabled: e.target.value === "on" })
            }
          >
            <option value="on">
              {t("実施する（n=k=8）", "启用（n=k=8）", "Enabled (n=k=8)")}
            </option>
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
                change({ ...config, softPromptSec: DEFAULT_SOFT_PROMPT_SEC });
              }
            }}
          />
        </label>
      </div>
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
