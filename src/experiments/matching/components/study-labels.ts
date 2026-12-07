import { translator } from "@/lib/ui-language";
import type { Condition } from "../study";
import type { Mechanism } from "../engine";
type T = ReturnType<typeof translator>;
export const tierName = (high: boolean, t: T) =>
  high
    ? t("優良企業", "优秀企业", "Top-tier")
    : t("一般企業", "一般企业", "Standard");
export const tierRule = (t: T) =>
  t(
    "得点は応募者と企業の相性で決まり、優良企業には3点が加算されます。表は加算後の得点です。",
    "得分取决于应聘者与企业的适合程度，优秀企业另加 3 分。表中已计入加分。",
    "Points depend on your fit with each company. Top-tier companies add 3 points, already included in the table.",
  );
export const conditionName = (c: Condition, t: T) =>
  ({
    own: t("基本情報のみ", "仅基本信息", "Basic information only"),
    firms: t(
      "企業の優先順位を追加",
      "另公开企业优先顺序",
      "Add company priorities",
    ),
    peers: t(
      "他の応募者の得点を追加",
      "另公开其他应聘者得分",
      "Add other applicants’ payoffs",
    ),
  })[c];
export const mechanismRule = (m: Mechanism, t: T) =>
  ({
    boston: t(
      "応募者は志望順に応募します。企業は空き枠を優先順に割り当て、その時点で採用を確定します。",
      "应聘者按志愿依次申请。企业按优先顺序填补空缺，每次录用立即生效。",
      "Applicants apply in order of preference. Companies fill open seats in priority order. Each acceptance is final.",
    ),
    da: t(
      "企業は採用枠まで優先順位の高い応募者を保留します。断られた人は次の志望先に応募し、新たな応募がなくなれば採用が確定します。",
      "企业暂留名额内优先级最高的应聘者。被拒者申请下一志愿，直到无人再申请时才确定录用。",
      "Companies tentatively hold the highest-priority applicants up to capacity. Rejected applicants apply to their next choice. Hires become final when applications stop.",
    ),
    ttc: t(
      "応募者は空きのある最上位の志望先を、企業は残っている最優先の応募者を指します。輪ができると、その中の応募者の採用先が確定します。残りで繰り返します。",
      "应聘者指向尚有空缺的最高志愿，企业指向剩余应聘者中优先级最高的人。形成循环时，循环中的应聘者被其所指企业录用，然后重复。",
      "Applicants point to their highest listed company with a vacancy. Companies point to their highest-priority remaining applicant. Applicants in a cycle receive the company they point to, then the process repeats.",
    ),
  })[m];
