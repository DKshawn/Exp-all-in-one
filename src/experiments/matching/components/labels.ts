import { translator, type UiLanguage } from "@/lib/ui-language";
import type { Treatment } from "../model";
import type { Mechanism } from "../engine";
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
    balanced: t("3方式を無作為に割付", "随机分配三种机制", "Random assignment"),
  }[m];
}
export function rule(m: Mechanism, lang: UiLanguage) {
  const t = translator(lang);
  return {
    boston: t(
      "各回、未採用者は次の志望企業に応募します。空席の企業はその回の応募者のうち優先順位が最も高い1人を採用し、採用を確定します。",
      "每一轮，尚未获录用的人向下一志愿申请。有空缺的公司按优先顺序录用本轮申请者中的第一人，录用立即生效。",
      "Each unassigned applicant applies to their next company. Each vacant company hires its highest-priority applicant that round. The hire is final.",
    ),
    da: t(
      "未採用者は順に応募します。企業は新規応募者と保留中の人を合わせ、優先順位が最も高い1人を保留します。断られた人は次の企業に進みます。全員が保留されたら採用を確定します。",
      "尚未获录用的人依次申请。公司在新申请者与暂留者中保留优先顺序最高的一人，被拒者向下一志愿申请。所有人都有暂留名额时录用才生效。",
      "Each unassigned applicant applies to their next company. Each company holds its highest-priority applicant across new and held applications. Rejected applicants apply again. Hires become final when everyone holds a job.",
    ),
    ttc: t(
      "各応募者は残った企業のうち志望が最も高い企業を指し、各企業は残った応募者のうち優先順位が最も高い人を指します。輪ができると、輪の応募者は自分が指した企業に採用されます。その人と企業を除いて繰り返します。",
      "每位应聘者指向首选的剩余公司，每家公司指向优先顺序最高的剩余应聘者。形成循环时，环中每人获其所指公司的职位。移除这些人和公司，重复此过程。",
      "Each applicant points to their favorite remaining company. Each company points to its highest-priority remaining applicant. In each cycle, applicants get the companies they point to. Remove those applicants and jobs, then repeat.",
    ),
  }[m];
}
