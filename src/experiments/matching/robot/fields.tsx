"use client";
import { useId } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { marketStructureName } from "../components/labels";
import { marketLimits, SIZES, STRUCTURES, type Size } from "./market";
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
  const human = config.humanGroupSize !== undefined;
  const { maxSurplusPercent, maxListLength } = marketLimits(
    config.humanGroupSize || config.size,
  );
  const { marketParameters } = config;
  const maxPerStructure = Math.floor(MAX_ROBOT_ROUNDS / STRUCTURES.length);
  const { rounds } = robotRunConfig(config);
  const validRounds =
    Number.isInteger(config.roundsPerStructure) &&
    config.roundsPerStructure >= 1 &&
    config.roundsPerStructure <= maxPerStructure;
  return (
    <>
      <label className="field">
        {t("他社の担当者", "其他公司由谁经营", "Other firms")}
        <select
          name="companyMode"
          value={human ? "human" : "robot"}
          onChange={(e) =>
            change({
              ...config,
              humanGroupSize: e.target.value === "human" ? 10 : undefined,
              marketParameters: {
                ...marketParameters,
                listLength: Math.min(
                  marketParameters.listLength,
                  e.target.value === "human"
                    ? 10
                    : marketLimits(config.size).maxListLength,
                ),
              },
            })
          }
        >
          <option value="robot">{t("ロボット", "机器人", "Robots")}</option>
          <option value="human">
            {t(
              "同じグループの参加者",
              "同组学生",
              "Students in the same group",
            )}
          </option>
        </select>
      </label>
      {human ? (
        <label className="field">
          {t("グループあたりの企業数", "每组公司数", "Firms per group")}
          <input
            name="humanGroupSize"
            type="number"
            min={2}
            max={1000}
            step={1}
            required
            value={
              Number.isNaN(config.humanGroupSize) ? "" : config.humanGroupSize
            }
            onChange={(e) =>
              change({ ...config, humanGroupSize: e.target.valueAsNumber })
            }
            onBlur={(e) => {
              const size = e.target.valueAsNumber;
              if (size < 2 || !(marketParameters.listLength > size)) return;
              change({
                ...config,
                marketParameters: {
                  ...marketParameters,
                  listLength: size,
                },
              });
            }}
          />
        </label>
      ) : (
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
      )}
      <label className="field">
        {t(
          "応募者の増加率（%）",
          "应聘者增幅（%）",
          "Additional applicants (%)",
        )}
        <input
          type="number"
          name="surplusPercent"
          inputMode="decimal"
          min={0}
          max={maxSurplusPercent}
          step="any"
          required
          value={
            Number.isNaN(marketParameters.surplusPercent)
              ? ""
              : marketParameters.surplusPercent
          }
          onChange={(e) =>
            change({
              ...config,
              marketParameters: {
                ...marketParameters,
                surplusPercent: e.target.valueAsNumber,
              },
            })
          }
        />
      </label>
      <label className="field">
        {t("1人あたりの応募先企業数", "每人填报公司数", "Firms per applicant")}
        <input
          type="number"
          name="listLength"
          inputMode="numeric"
          min={1}
          max={maxListLength}
          step={1}
          required
          value={
            Number.isNaN(marketParameters.listLength)
              ? ""
              : marketParameters.listLength
          }
          onChange={(e) =>
            change({
              ...config,
              marketParameters: {
                ...marketParameters,
                listLength: e.target.valueAsNumber,
              },
            })
          }
        />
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
        <div className={styles.roundsCaption}>
          <label htmlFor={roundsId}>
            {t(
              "各市場構造のラウンド数",
              "每种市场结构的轮数",
              "Rounds per market structure",
            )}
          </label>
          <span
            id={`${roundsId}-structures`}
            className={styles.marketStructures}
          >
            {STRUCTURES.map((structure, index) => (
              <span key={structure}>
                {marketStructureName(structure, marketParameters, t)}
                {index < STRUCTURES.length - 1 && t("、", "、", ",")}
              </span>
            ))}
          </span>
        </div>
        <div className={styles.roundsInput}>
          <input
            id={roundsId}
            aria-describedby={`${roundsId}-structures`}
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
