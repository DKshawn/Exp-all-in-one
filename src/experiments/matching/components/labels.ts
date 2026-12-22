import { translator, type UiLanguage } from "@/lib/ui-language";
import type { Mechanism } from "../engine";
import type { InformationLevel } from "../information";
import type { MarketType, ReportFormat } from "../robot/market";
import type { ScheduleMode } from "../robot/bank";
import type { Stage } from "../robot/protocol";

export function marketTypeName(
  type: MarketType,
  t: ReturnType<typeof translator>,
) {
  switch (type) {
    case "small_1x":
      return t("小市場（10社・1倍）", "小市场（10家・1倍）", "Small (10 · 1x)");
    case "large_1x":
      return t(
        "大市場（2000社・1倍）",
        "大市场（2000家・1倍）",
        "Large (2000 · 1x)",
      );
    case "short2000":
      return t(
        "短いリスト（2000社）",
        "短名单（2000家）",
        "Short lists (2000)",
      );
    case "complete2000":
      return t(
        "完全リスト（2000社）",
        "完整名单（2000家）",
        "Complete lists (2000)",
      );
    default:
      return type;
    case "small_3x":
      return t("小市場（10社・3倍）", "小市场（10家・3倍）", "Small (10 · 3x)");
  }
}

export function formatName(
  format: ReportFormat,
  t: ReturnType<typeof translator>,
) {
  switch (format) {
    case "cutoff":
      return t("基準点方式", "分数线方式", "Score cutoff");
    case "T":
      return t("線引き方式", "划线方式", "Line format");
    case "L":
      return t("リスト作成方式", "列表编制方式", "List format");
    case "LS":
      return t("整列済みリスト", "预排序列表", "Sorted list");
  }
}

export function scheduleName(
  schedule: ScheduleMode,
  t: ReturnType<typeof translator>,
) {
  switch (schedule) {
    case "full":
      return t("標準（36ラウンド）", "标准（36轮）", "Standard (36 rounds)");
    case "short":
      return t("短縮（27ラウンド）", "缩短（27轮）", "Short (27 rounds)");
    case "classroom20":
      return t(
        "授業用（20ラウンド）",
        "教学用（20轮）",
        "Classroom (20 rounds)",
      );
    case "quick":
      return t("授業用（7ラウンド）", "教学用（7轮）", "Classroom (7 rounds)");
  }
}

export function activityIntroHeading(
  stage: Stage,
  t: ReturnType<typeof translator>,
) {
  switch (stage) {
    case "intro_quiz_p1":
      return t(
        "次は第1期の確認テストです",
        "接下来是第 1 阶段确认测试",
        "Next: Period 1 quiz",
      );
    case "intro_quiz_p2":
      return t(
        "次は第2期の確認テストです",
        "接下来是第 2 阶段确认测试",
        "Next: Period 2 quiz",
      );
    case "intro_practice_p1":
      return t(
        "次は第1期の練習です",
        "接下来是第 1 阶段练习",
        "Next: Period 1 practice",
      );
    case "intro_practice_p2":
      return t(
        "次は第2期の練習です",
        "接下来是第 2 阶段练习",
        "Next: Period 2 practice",
      );
    case "intro_cutoff":
      return t("基準点の選び方", "如何选择分数线", "How to choose a cutoff");
    default:
      return null;
  }
}

export function robotStageLabel(
  stage: Stage,
  t: ReturnType<typeof translator>,
) {
  switch (stage) {
    case "rules_p1":
      return t("開始待ち", "等待开始", "Waiting to start");
    case "quiz_p1":
      return t("第1期 確認テスト", "第 1 阶段测试", "P1 Quiz");
    case "practice_p1":
    case "practice_p1_result":
      return t("第1期 練習", "第 1 阶段练习", "P1 Practice");
    case "extension_notice":
      return t("追加案内", "追加说明", "Extension intro");
    case "block_intro":
      return t("ブロック案内", "区块说明", "Block intro");
    case "decision":
      return t("入力中", "决策中", "Deciding");
    case "result":
      return t("結果確認", "查看结果", "Result");
    case "rules_p2":
      return t("第2期 説明", "第 2 阶段说明", "P2 Rules");
    case "quiz_p2":
      return t("第2期 確認テスト", "第 2 阶段测试", "P2 Quiz");
    case "practice_p2":
    case "practice_p2_result":
      return t("第2期 練習", "第 2 阶段练习", "P2 Practice");
    case "intro_payment":
    case "done":
      return t("完了", "已完成", "Done");
    default:
      return activityIntroHeading(stage, t);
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
