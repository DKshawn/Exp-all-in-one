import { translator, type UiLanguage } from "@/lib/ui-language";
import type { Treatment } from "../model";
import type { Mechanism } from "../engine";

export const MATCHING_VARIANT_LABELS = {
  chen: "1 · Chen–Sönmez",
  robot: "2 · Kojima",
} as const;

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
export function rule(m: Mechanism, lang: UiLanguage) {
  const t = translator(lang);
  return {
    boston: t(
      "各回、未採用者は次の志望企業に応募します。企業は空席数まで、その回の応募者を優先順に採用します。採用はその場で確定します。",
      "每一轮，尚未获录用的人向下一志愿申请。公司在剩余名额内按优先顺序录用本轮申请者，录用立即生效。",
      "Each unassigned applicant applies to their next company. Each company fills its remaining jobs in priority order from that round’s applicants. These hires are final.",
    ),
    da: t(
      "未採用者は順に応募します。企業は新規応募者と保留中の人を合わせ、採用枠の人数まで優先順に保留します。断られた人は次の企業に進みます。新たな応募がなくなったら採用を確定します。",
      "尚未获录用的人依次申请。公司合并新申请者和暂留者，按优先顺序暂留名额以内的人，被拒者向下一志愿申请。没有新申请时，暂留者获录用。",
      "Each unassigned applicant applies to their next company. Each company considers new and held applicants together and holds the highest-priority applicants up to its quota. Rejected applicants apply again. Hires become final when no new applications remain.",
    ),
    ttc: t(
      "各応募者は志望先のうち空きがある最上位の企業を指し、各企業は残った応募者のうち優先順位が最も高い人を指します。輪ができると、輪の応募者は自分が指した企業に採用されます。採用された人と使った枠を除いて繰り返します。",
      "每位应聘者指向自己名单中仍有空缺的最高志愿，每家公司指向优先顺序最高的剩余应聘者。形成循环时，环中每人获其所指公司的职位。移除获聘者并扣减对应名额，仍有空缺的公司继续参与。",
      "Each applicant points to their highest-ranked listed company with a vacancy. Each company points to its highest-priority remaining applicant. In each cycle, applicants get the companies they point to. Remove those applicants and the filled jobs. Companies with vacancies remain for the next cycle.",
    ),
  }[m];
}
