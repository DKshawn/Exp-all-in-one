import type { Experiment } from "./server/experiment-registry";
import { EXPERIMENT_CATALOG } from "./experiment-catalog";
import { translator, type UiLanguage } from "./ui-language";

// These keys are the values used by the individual setup forms. The room API
// still receives one ordinary experiment and its own settings per position.
export const SERIES_PRESETS = {
  institutions: {
    cda: "CDA",
    call: "Call Market",
    posted: "Posted Offer",
  },
  emh: {
    exp1: [
      "実験1（固定配当）",
      "实验 1（固定股息）",
      "Exp. 1 (Fixed dividends)",
    ],
    exp2: [
      "実験2（抽選配当）",
      "实验 2（随机股息）",
      "Exp. 2 (Random dividends)",
    ],
  },
  matching: {
    chen: "Chen–Sönmez",
    robot: "Kojima–Pathak",
  },
  pgg: {
    "abc-150": ["教授案", "教授版", "Professor"],
    "paired-100": ["先輩案", "前辈版", "Senior"],
    "senior-pilot": ["先輩案 Pilot", "前辈版 Pilot", "Senior pilot"],
    integrated: ["統合案", "综合版", "Integrated"],
  },
  evolution: {
    coordination: ["協調ゲーム", "协调博弈", "Coordination game"],
    memo: ["鹿兎・研究版 v3", "鹿兔研究版 v3", "Stag Hunt v3"],
    neighbors: ["鹿兎・近傍対戦", "鹿兔邻居对战", "Stag Hunt (Neighbors)"],
    demand: ["ナッシュ要求ゲーム", "Nash 需求博弈", "Nash demand game"],
  },
  judgment: {
    "01-02": ["合取・析取の賭け選択", "合取与析取下注", "Conjunctive bets"],
    "03-01": ["標本サイズの無視", "大医院与小医院", "Sample size"],
    "03-02": ["局所的な代表性", "局部代表性", "Local representativeness"],
    "04-01": ["エンジニア・弁護士", "工程师与律师", "Engineers and lawyers"],
    "06-01": ["リンダの合取判断", "Linda 合取判断", "Linda problem"],
    "08-01": ["因果方向と診断方向", "因果方向与诊断方向", "Causal judgments"],
    "09-07": ["虚偽の合意効果", "虚假共识", "False consensus"],
    "11-06": ["五秒間の乗算推定", "五秒乘法外推", "Five-second estimates"],
    "12-01": [
      "会話での自己と相手の寄与",
      "谈话中的个人贡献",
      "Conversation shares",
    ],
    "14-01": ["反実仮想の生成", "反事实模拟", "Counterfactuals"],
    "23-01": [
      "結末情報と歴史判断",
      "结局信息与历史判断",
      "Historical judgment",
    ],
    "25-01": ["二袋の確率推定", "两袋后验概率", "Two-bag probability"],
    "26-01": [
      "袋・缶の多段階推論",
      "袋与罐的多阶段推断",
      "Multistage inference",
    ],
    "33-03": [
      "リスク・便益と危険特性",
      "风险、收益与危险特征",
      "Risk and benefit",
    ],
  },
} as const satisfies Record<
  Experiment,
  Record<string, string | readonly [string, string, string]>
>;

export type SeriesPreset<E extends Experiment> =
  keyof (typeof SERIES_PRESETS)[E] & string;
export type SeriesItem =
  | Experiment
  | {
      [E in Experiment]: `${E}.${SeriesPreset<E>}`;
    }[Experiment];

export function isSeriesItem(value: string): value is SeriesItem {
  const [id, preset, ...extra] = value.split(".");
  return (
    Object.hasOwn(SERIES_PRESETS, id) &&
    !extra.length &&
    (preset === undefined ||
      Object.hasOwn(SERIES_PRESETS[id as Experiment], preset))
  );
}

export function experimentOf(item: SeriesItem) {
  return item.split(".")[0] as Experiment;
}

export function presetOf<E extends Experiment>(
  item: SeriesItem | undefined,
  id: E,
) {
  if (!item || experimentOf(item) !== id) return undefined;
  return item.split(".")[1] as SeriesPreset<E> | undefined;
}

export function seriesItem(id: Experiment, preset?: string): SeriesItem {
  const value = id + "." + preset;
  return preset && isSeriesItem(value) ? value : id;
}

export function seriesLabel(item: SeriesItem, language: UiLanguage) {
  const id = experimentOf(item);
  if (item === id) return EXPERIMENT_CATALOG[id].title;
  const labels: Record<string, string | readonly [string, string, string]> =
    SERIES_PRESETS[id];
  const name = labels[item.split(".")[1]];
  const label = typeof name === "string" ? name : translator(language)(...name);
  if (id === "pgg") return "PGG · " + label;
  if (id === "emh") return "EMH · " + label;
  return label;
}
