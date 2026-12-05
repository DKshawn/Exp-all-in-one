"use client";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { SIZES, type Size } from "./market";
import { MAX_ROBOT_ROUNDS, type RobotConfig } from "./protocol";
import { MATCHING_VARIANT_LABELS } from "../variant-labels";
export type Variant = keyof typeof MATCHING_VARIANT_LABELS;
export function VariantField({
  value,
  change,
}: {
  value: Variant;
  change: (v: Variant) => void;
}) {
  const t = translator(useExperimentLanguage());
  return (
    <label className="field">
      {t("実験", "实验", "Experiment")}
      <select
        name="variant"
        value={value}
        onChange={(e) => change(e.target.value as Variant)}
      >
        <option value="chen">{MATCHING_VARIANT_LABELS.chen}</option>
        <option value="robot">{MATCHING_VARIANT_LABELS.robot}</option>
      </select>
    </label>
  );
}
export function RobotFields({
  config,
  change,
  demo = false,
}: {
  config: RobotConfig;
  change: (c: RobotConfig) => void;
  demo?: boolean;
}) {
  const t = translator(useExperimentLanguage());
  return (
    <>
      <label className="field">
        {t("企業数 N", "公司数 N", "Number of firms (N)")}
        <select
          name="robotSize"
          value={config.size}
          onChange={(e) =>
            change({
              ...config,
              size:
                e.target.value === "balanced"
                  ? "balanced"
                  : (Number(e.target.value) as Size),
            })
          }
        >
          {!demo && (
            <option value="balanced">
              {t(
                "4規模に無作為割付",
                "随机分配至四种规模",
                "Randomize across four sizes",
              )}
            </option>
          )}
          {SIZES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        {t("結果の表示", "结果反馈", "Result feedback")}
        <select
          name="feedback"
          value={config.feedback ? "both" : "actual"}
          onChange={(e) =>
            change({ ...config, feedback: e.target.value === "both" })
          }
        >
          <option value="actual">
            {t("実際の結果", "仅实际结果", "Actual result")}
          </option>
          <option value="both">
            {t(
              "全員を受け入れた場合も表示",
              "附全接受的对照结果",
              "Include full-acceptance result",
            )}
          </option>
        </select>
      </label>
      <label className="field">
        {t("総ラウンド数", "总轮数", "Total rounds")}
        <input
          name="rounds"
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_ROBOT_ROUNDS}
          step={1}
          required
          value={Number.isNaN(config.rounds) ? "" : config.rounds}
          onChange={(e) =>
            change({ ...config, rounds: e.target.valueAsNumber })
          }
        />
      </label>
    </>
  );
}
