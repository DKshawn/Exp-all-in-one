import { translator, type UiLanguage } from "@/lib/ui-language";
import type { Mechanism } from "../engine";
import type { InformationLevel } from "../information";
import {
  DEFAULT_MARKET_PARAMETERS,
  type MarketParameters,
  type Structure,
} from "../robot/market";

export function marketStructureName(
  structure: Structure,
  {
    surplusPercent = DEFAULT_MARKET_PARAMETERS.surplusPercent,
    listLength = DEFAULT_MARKET_PARAMETERS.listLength,
  }: Partial<MarketParameters>,
  t: ReturnType<typeof translator>,
) {
  switch (structure) {
    case "balanced":
      return t("均等", "均等", "Balanced");
    case "surplus": {
      const percent = Number.isFinite(surplusPercent) ? surplusPercent : "…";
      return t(
        `応募者が${percent}%多い`,
        `应聘者多 ${percent}%`,
        `${percent}% more applicants`,
      );
    }
    case "short": {
      const count = Number.isFinite(listLength) ? listLength : "…";
      return t(
        `応募先は${count}社`,
        `每人限报 ${count} 家`,
        `${count} ${count === 1 ? "firm" : "firms"} per applicant`,
      );
    }
  }
}

export const SELECTION_TITLE = [
  "実験選択",
  "实验选择",
  "Experiment selection",
] as const;
export const BACK_TO_SELECTION = [
  "実験選択に戻る",
  "返回实验选择",
  "Back to experiment selection",
] as const;
export const VIEW_STUDENT_SCREEN = [
  "学生画面を見る",
  "查看学生页面",
  "View student screen",
] as const;

export function informationName(level: InformationLevel, lang: UiLanguage) {
  const t = translator(lang);
  return {
    zero: t("情報ゼロ", "零信息", "Zero information"),
    low: t("低情報", "低信息", "Low information"),
    partial: t("部分情報", "部分信息", "Partial information"),
    full: t("完全情報", "完全信息", "Full information"),
  }[level];
}

export function informationScope(level: InformationLevel, lang: UiLanguage) {
  const t = translator(lang);
  return {
    zero: t("なし", "无", "None"),
    low: t(
      "自分を優先する企業。",
      "哪些公司优先录用自己。",
      "Which companies give the applicant priority.",
    ),
    partial: t(
      "各社が優先する応募者の番号。",
      "每家公司优先录用的应聘者编号。",
      "The applicant IDs each company gives priority to.",
    ),
    full: t(
      "グループ全員の企業別得点（薄緑の背景と太字は各社の優先対象）と、同じ優先区分内の順位。",
      "同组每位应聘者在各公司的得分（浅绿底粗体表示该公司优先录用此人），以及同一优先档内的顺序。",
      "Every applicant’s points at each company, with priority scores in bold on light green, and the order within each priority tier.",
    ),
  }[level];
}

export function mechanismName(m: Mechanism, lang: UiLanguage) {
  const t = translator(lang);
  return {
    boston: t(
      "即時受入（Boston）",
      "即时接受（Boston）",
      "Immediate acceptance (Boston)",
    ),
    da: t("受入保留（DA）", "延迟接受（DA）", "Deferred acceptance (DA)"),
    ttc: t(
      "トップ交換サイクル（TTC）",
      "顶级交易循环（TTC）",
      "Top trading cycles (TTC)",
    ),
  }[m];
}

export const shortName = (m: Mechanism) =>
  m === "boston" ? "Boston" : m.toUpperCase();
