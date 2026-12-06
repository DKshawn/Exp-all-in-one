"use client";
import { useId } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { SIZES, STRUCTURES, type Size } from "./market";
import { MAX_ROBOT_ROUNDS, robotRunConfig, type RobotSetup } from "./protocol";
import {
  MATCHING_VARIANT_LABELS,
  type MatchingVariant,
} from "../variant-labels";
import styles from "../components/room.module.css";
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
  config: RobotSetup;
  change: (c: RobotSetup) => void;
}) {
  const t = translator(useExperimentLanguage());
  const roundsId = useId();
  const maxPerStructure = Math.floor(MAX_ROBOT_ROUNDS / STRUCTURES.length);
  const { rounds } = robotRunConfig(config);
  const validRounds =
    Number.isInteger(config.roundsPerStructure) &&
    config.roundsPerStructure >= 1 &&
    config.roundsPerStructure <= maxPerStructure;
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
          <option value="balanced">
            {t(
              "4規模に無作為割付",
              "随机分配至四种规模",
              "Randomize across four sizes",
            )}
          </option>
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
      <div className="field">
        <label htmlFor={roundsId}>
          {t(
            "各市場構造のラウンド数",
            "每种市场结构的轮数",
            "Rounds per market structure",
          )}
        </label>
        <div className={styles.roundsInput}>
          <input
            id={roundsId}
            name="roundsPerStructure"
            type="number"
            inputMode="numeric"
            min={1}
            max={maxPerStructure}
            step={1}
            required
            value={
              Number.isNaN(config.roundsPerStructure)
                ? ""
                : config.roundsPerStructure
            }
            onChange={(e) =>
              change({ ...config, roundsPerStructure: e.target.valueAsNumber })
            }
          />
          <output htmlFor={roundsId}>
            {validRounds &&
              t(
                `計${rounds}ラウンド`,
                `共 ${rounds} 轮`,
                `${rounds} rounds total`,
              )}
          </output>
        </div>
      </div>
    </>
  );
}
