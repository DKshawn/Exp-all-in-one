import { translator, type UiLanguage } from "@/lib/ui-language";
import type { Treatment } from "../model";

export function mechanismName(m: Treatment, lang: UiLanguage) {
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
    balanced: t(
      "グループごとに無作為割付",
      "随机分配三种机制",
      "Random assignment",
    ),
  }[m];
}
