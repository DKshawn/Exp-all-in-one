import { translator } from "@/lib/ui-language";
import type { Condition } from "../study";
import type { Mechanism } from "../engine";
type T = ReturnType<typeof translator>;
export const timeoutRule = (t: T) =>
  t(
    "締切までに未提出の場合、ロボットが得点順に代理提出し、本人はその回のみ0点になります。",
    "截止时仍未提交，机器人会按得分从高到低代填，学生该轮得 0 分。",
    "For missing submissions, a robot ranks all companies by the student's points, highest first. The student earns 0 for that round.",
  );
export const fillLabel = (reason: import("../round-clock").AutoFill, t: T) =>
  reason === "timeout"
    ? t("時間切れ・代理提出", "超时代填", "Timeout · auto-filled")
    : t("教員締切・代理提出", "教师收卷代填", "Teacher cutoff · auto-filled");
export const tierName = (high: boolean, t: T) =>
  high
    ? t("優良企業", "优秀企业", "Top-tier")
    : t("一般企業", "一般企业", "Standard");
export const tierRule = (t: T) =>
  t(
    "期限内に提出すると、採用先の「自分の得点」が入ります。",
    "按时提交后，按录用企业对应的「你的得分」计分。",
    "Submit on time to earn the points shown for the company that hires you.",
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
    full: t("完全情報", "完全信息", "Full information"),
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
