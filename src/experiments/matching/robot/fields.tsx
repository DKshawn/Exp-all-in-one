"use client";
import { useId } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { marketStructureName } from "../components/labels";
import {
  DEFAULT_MARKET_PARAMETERS,
  marketLimits,
  SIZES,
  STRUCTURES,
  type Size,
  type Structure,
} from "./market";
import {
  DEFAULT_HUMAN_TIME_LIMIT_SEC,
  DEFAULT_SCORING_CONFIG,
  MAX_ROBOT_ROUNDS,
  MAX_ROUND_TIME_LIMIT_SEC,
  MIN_ROUND_TIME_LIMIT_SEC,
  resolveFeedbackMode,
  resolveRiskTask,
  resolveScoring,
  resolveStructures,
  robotRunConfig,
  type FeedbackMode,
  type RobotSetup,
} from "./protocol";
import { DEFAULT_RISK_CONFIG, type RiskMode } from "./tasks";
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
  const structures = resolveStructures(config.structures);
  const hasSurplus = structures.includes("surplus");
  const hasShort = structures.includes("short");
  const feedbackMode = resolveFeedbackMode(config);
  const scoring = resolveScoring(config.scoring);
  const riskTask = resolveRiskTask(config.riskTask);
  const practiceEnabled = config.practiceEnabled ?? true;
  const { maxSurplusPercent, maxListLength } = marketLimits(
    config.humanGroupSize || config.size,
  );
  const { marketParameters } = config;
  const maxPerStructure = Math.floor(MAX_ROBOT_ROUNDS / structures.length);
  const { rounds } = robotRunConfig(config);
  const validRounds =
    Number.isInteger(config.roundsPerStructure) &&
    config.roundsPerStructure >= 1 &&
    config.roundsPerStructure <= maxPerStructure;

  const toggleStructure = (target: Structure) => {
    const active = structures.includes(target);
    if (active && structures.length === 1) return;
    const next = active
      ? structures.filter((s) => s !== target)
      : STRUCTURES.filter((s) => s === target || structures.includes(s));
    change({ ...config, structures: next });
  };

  return (
    <>
      <div className="field">
        <span>{t("プリセット", "常用配置预设", "Presets")}</span>
        <div className={styles.presetBar}>
          <button
            type="button"
            className="button secondary small-button"
            onClick={() =>
              change({
                size: "balanced",
                humanGroupSize: undefined,
                structures: [...STRUCTURES],
                roundsPerStructure: 20,
                marketParameters: DEFAULT_MARKET_PARAMETERS,
                feedback: false,
                feedbackMode: "balanced",
                scoring: { mode: "sample", perStructure: 2 },
                riskTask: DEFAULT_RISK_CONFIG,
                roundTimeLimitSec: null,
                practiceEnabled: true,
              })
            }
          >
            {t(
              "ロボット研究 (3×20)",
              "机器人研究 (3×20)",
              "Robot study (3×20)",
            )}
          </button>
          <button
            type="button"
            className="button secondary small-button"
            onClick={() =>
              change({
                size: 10,
                humanGroupSize: 10,
                structures: ["balanced"],
                roundsPerStructure: 30,
                marketParameters: DEFAULT_MARKET_PARAMETERS,
                feedback: false,
                feedbackMode: "actual",
                scoring: { mode: "sample", perStructure: 3 },
                riskTask: DEFAULT_RISK_CONFIG,
                roundTimeLimitSec: DEFAULT_HUMAN_TIME_LIMIT_SEC,
                practiceEnabled: true,
              })
            }
          >
            {t("全員人間・均等 (30)", "全真人均等 (30)", "Human balanced (30)")}
          </button>
          <button
            type="button"
            className="button secondary small-button"
            onClick={() =>
              change({
                ...config,
                humanGroupSize: undefined,
                structures: [...STRUCTURES],
                roundsPerStructure: 1,
                marketParameters: DEFAULT_MARKET_PARAMETERS,
                feedback: true,
                feedbackMode: "both",
                scoring: DEFAULT_SCORING_CONFIG,
                riskTask: DEFAULT_RISK_CONFIG,
                roundTimeLimitSec: null,
                practiceEnabled: true,
              })
            }
          >
            {t("簡易テスト (3×1)", "快速演示 (3×1)", "Quick run (3×1)")}
          </button>
        </div>
      </div>

      <div className={styles.inlineFields}>
        <label className="field">
          {t("他社の担当者", "其他公司由谁经营", "Other firms")}
          <select
            name="companyMode"
            value={human ? "human" : "robot"}
            onChange={(e) => {
              const nextHuman = e.target.value === "human";
              change({
                ...config,
                humanGroupSize: nextHuman ? 10 : undefined,
                roundTimeLimitSec: nextHuman
                  ? (config.roundTimeLimitSec ?? DEFAULT_HUMAN_TIME_LIMIT_SEC)
                  : null,
                marketParameters: {
                  ...marketParameters,
                  listLength: Math.min(
                    marketParameters.listLength,
                    nextHuman ? 10 : marketLimits(config.size).maxListLength,
                  ),
                },
              });
            }}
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
      </div>

      <fieldset className={`${styles.rangeField} field`}>
        <legend>
          {t("実施する市場構造", "启用的市场结构", "Market structures")}
        </legend>
        <div className={styles.structureChecks}>
          {STRUCTURES.map((st) => {
            const checked = structures.includes(st);
            return (
              <label key={st} className={styles.structureCheck}>
                <input
                  type="checkbox"
                  name="structures"
                  value={st}
                  checked={checked}
                  disabled={checked && structures.length === 1}
                  onChange={() => toggleStructure(st)}
                />
                <span>{marketStructureName(st, marketParameters, t)}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {(hasSurplus || hasShort) && (
        <div className={styles.inlineFields}>
          {hasSurplus && (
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
          )}
          {hasShort && (
            <label className="field">
              {t(
                "1人あたりの応募先企業数",
                "每人填报公司数",
                "Firms per applicant",
              )}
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
          )}
        </div>
      )}

      <div className="field">
        <div className={styles.roundsCaption}>
          <label htmlFor={roundsId}>
            {t(
              "各市場構造のラウンド数",
              "每种市场结构的轮数",
              "Rounds per market structure",
            )}
          </label>
        </div>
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

      <div className={styles.inlineFields}>
        <label className="field">
          {t("結果の表示", "对照反馈", "Result feedback")}
          <select
            name="feedbackMode"
            value={feedbackMode}
            onChange={(e) => {
              const mode = e.target.value as FeedbackMode;
              change({
                ...config,
                feedback: mode === "both",
                feedbackMode: mode,
              });
            }}
          >
            <option value="actual">
              {t("実際の結果のみ", "仅实际结果", "Actual result only")}
            </option>
            <option value="both">
              {t(
                "全員受入の比較も表示",
                "全部附全接受对照",
                "Include full-acceptance",
              )}
            </option>
            <option value="balanced">
              {t(
                "比較あり／なしを無作為割付",
                "随机 1:1 分配有无对照",
                "Randomize 1:1 (with / without)",
              )}
            </option>
          </select>
        </label>

        <label className="field">
          {t("練習ラウンド", "练习轮", "Practice rounds")}
          <select
            name="practiceEnabled"
            value={practiceEnabled ? "on" : "off"}
            onChange={(e) =>
              change({ ...config, practiceEnabled: e.target.value === "on" })
            }
          >
            <option value="on">
              {t(
                "各市場構造を1回練習",
                "每种结构 1 轮（推荐）",
                "1 per structure (recommended)",
              )}
            </option>
            <option value="off">
              {t("練習を省略", "跳过练习", "Skip practice")}
            </option>
          </select>
        </label>
      </div>

      <div className={styles.inlineFields}>
        <label className="field">
          {t("得点集計方式", "计分方式", "Scoring rule")}
          <select
            name="scoringMode"
            value={scoring.mode}
            onChange={(e) =>
              change({
                ...config,
                scoring:
                  e.target.value === "sample"
                    ? {
                        mode: "sample",
                        perStructure: Math.min(
                          2,
                          Math.max(1, config.roundsPerStructure || 1),
                        ),
                      }
                    : DEFAULT_SCORING_CONFIG,
              })
            }
          >
            <option value="all">
              {t("全ラウンド合計", "全部轮次累计", "Sum all rounds")}
            </option>
            <option value="sample">
              {t(
                "各構造から無作為抽出",
                "每种结构随机抽轮",
                "Random sample per structure",
              )}
            </option>
          </select>
        </label>

        {scoring.mode === "sample" && (
          <label className="field">
            {t("各構造の抽出数", "每结构抽取轮数", "Drawn per structure")}
            <input
              type="number"
              name="samplePerStructure"
              inputMode="numeric"
              min={1}
              max={Math.max(1, config.roundsPerStructure || 1)}
              step={1}
              required
              value={scoring.perStructure}
              onChange={(e) =>
                change({
                  ...config,
                  scoring: {
                    mode: "sample",
                    perStructure: Math.max(1, e.target.valueAsNumber || 1),
                  },
                })
              }
            />
          </label>
        )}

        <label className="field">
          {t(
            "1ラウンド制限時間（秒・0で無制限）",
            "每轮限时（秒，0 为不限时）",
            "Time limit (sec, 0 = none)",
          )}
          <input
            type="number"
            name="roundTimeLimitSec"
            inputMode="numeric"
            min={0}
            max={MAX_ROUND_TIME_LIMIT_SEC}
            step={1}
            value={config.roundTimeLimitSec ?? 0}
            onChange={(e) => {
              const v = e.target.valueAsNumber;
              change({
                ...config,
                roundTimeLimitSec: !v || Number.isNaN(v) ? null : v,
              });
            }}
            onBlur={(e) => {
              const v = e.target.valueAsNumber;
              if (v > 0 && v < MIN_ROUND_TIME_LIMIT_SEC) {
                change({
                  ...config,
                  roundTimeLimitSec: MIN_ROUND_TIME_LIMIT_SEC,
                });
              }
            }}
          />
        </label>
      </div>

      <div className={styles.inlineFields}>
        <label className="field">
          {t("リスク態度課題", "风险态度任务", "Risk lottery task")}
          <select
            name="riskMode"
            value={riskTask.mode}
            onChange={(e) => {
              const mode = e.target.value as RiskMode;
              change({
                ...config,
                riskTask: {
                  mode,
                  scored: mode === "off" ? false : riskTask.scored,
                },
              });
            }}
          >
            <option value="eg6">
              {t(
                "Eckel–Grossman 6択",
                "Eckel–Grossman 6 选 1",
                "Eckel–Grossman (6 options)",
              )}
            </option>
            <option value="binary">
              {t("2択（従来形式）", "2 选 1（传统）", "Binary (legacy)")}
            </option>
            <option value="off">{t("実施しない", "不进行", "Off")}</option>
          </select>
        </label>

        {riskTask.mode !== "off" && (
          <label className="field">
            {t("くじの得点扱い", "彩票是否计分", "Lottery scoring")}
            <select
              name="riskScored"
              value={riskTask.scored ? "scored" : "hypothetical"}
              onChange={(e) =>
                change({
                  ...config,
                  riskTask: {
                    ...riskTask,
                    scored: e.target.value === "scored",
                  },
                })
              }
            >
              <option value="scored">
                {t(
                  "抽選して最終得点に加算",
                  "实际抽签并计入最终分",
                  "Draw and add to final score",
                )}
              </option>
              <option value="hypothetical">
                {t(
                  "仮想（加算なし）",
                  "仅假设选择（不计分）",
                  "Hypothetical (unscored)",
                )}
              </option>
            </select>
          </label>
        )}
      </div>
    </>
  );
}
