import type { UiLanguage } from "@/lib/ui-language";

export type MatchingVariant = "chen" | "robot";

export const MATCHING_VARIANT_LABELS = {
  ja: {
    chen: "Chen–Sönmez｜マッチングの耐戦略性",
    robot: "Kojima–Pathak｜大規模マッチング理論",
  },
  "zh-CN": {
    chen: "Chen–Sönmez｜匹配机制的防策略性",
    robot: "Kojima–Pathak｜大规模匹配理论",
  },
  en: {
    chen: "Chen–Sönmez｜Strategy-Proofness in Matching",
    robot: "Kojima–Pathak｜Large Matching Market Theory",
  },
} as const satisfies Record<UiLanguage, Record<MatchingVariant, string>>;
