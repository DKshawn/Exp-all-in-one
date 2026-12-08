import { seededRandom } from "@/lib/seeded-random";
import type { translator } from "@/lib/ui-language";

type Translate = ReturnType<typeof translator>;

export const EG6_OPTIONS = [
  { id: "eg1", low: 50, high: 50 },
  { id: "eg2", low: 40, high: 70 },
  { id: "eg3", low: 30, high: 90 },
  { id: "eg4", low: 20, high: 110 },
  { id: "eg5", low: 10, high: 130 },
  { id: "eg6", low: 0, high: 140 },
] as const;

export const BINARY_OPTIONS = [
  { id: "certain", low: 40, high: 40 },
  { id: "lottery", low: 0, high: 100 },
] as const;

export type EgChoice = (typeof EG6_OPTIONS)[number]["id"];
export type BinaryRiskChoice = (typeof BINARY_OPTIONS)[number]["id"];
export type RiskChoice = EgChoice | BinaryRiskChoice;
export type RiskMode = "eg6" | "binary" | "off";
export type RiskOutcome = "certain" | "low" | "high";

export type RiskConfig = {
  mode: RiskMode;
  scored: boolean;
};

export const DEFAULT_RISK_CONFIG: RiskConfig = {
  mode: "eg6",
  scored: true,
};

export const LEGACY_RISK_CONFIG: RiskConfig = {
  mode: "binary",
  scored: false,
};

export function evaluateRiskChoice(
  mode: Exclude<RiskMode, "off">,
  choice: RiskChoice,
  scored: boolean,
  seed: number,
): {
  choice: RiskChoice;
  outcome: RiskOutcome;
  realizedPoints: number;
  scoredPoints: number;
} {
  const options = mode === "eg6" ? EG6_OPTIONS : BINARY_OPTIONS;
  const option = options.find((item) => item.id === choice);
  if (!option) throw new Error("Invalid risk choice");
  if (option.low === option.high) {
    return {
      choice,
      outcome: "certain",
      realizedPoints: option.high,
      scoredPoints: scored ? option.high : 0,
    };
  }
  const high = seededRandom(seed)() >= 0.5;
  const realizedPoints = high ? option.high : option.low;
  return {
    choice,
    outcome: high ? "high" : "low",
    realizedPoints,
    scoredPoints: scored ? realizedPoints : 0,
  };
}

export type QuizContext = {
  hasShort: boolean;
  listLength: number;
  opponents: "robots" | "students" | "simulated";
};

export type QuizQuestionSpec = {
  id: string;
  correct: 0 | 1 | 2;
};

export function quizQuestionSpecs(ctx: QuizContext): QuizQuestionSpec[] {
  return [
    { id: "cutoff_vacancy", correct: 1 },
    { id: "da_replace", correct: 2 },
    { id: "payoff_order", correct: 0 },
    {
      id: ctx.hasShort ? "short_list_L" : "cutoff_ceiling",
      correct: ctx.hasShort ? 1 : 2,
    },
    {
      id: ctx.opponents === "robots" ? "robots_redraw" : "humans_redraw",
      correct: ctx.opponents === "robots" ? 0 : 1,
    },
  ];
}

export type LocalizedQuizQuestion = QuizQuestionSpec & {
  prompt: string;
  options: [string, string, string];
  hint: string;
};

export function localizedQuizQuestions(
  ctx: QuizContext,
  t: Translate,
): LocalizedQuizQuestion[] {
  const specs = quizQuestionSpecs(ctx);
  return [
    {
      ...specs[0],
      prompt: t(
        "候補者が10人おり、上位50%（上位5人）を選びました。このラウンドで自社に応募してきたのが7位の人だけだった場合、結果はどうなりますか。",
        "本公司有 10 名候选人，你选择了前 50%（前 5 人）。如果整轮中只有排名第 7 的应聘者向本公司提出申请，最终结果是什么？",
        "You have 10 candidates and choose Top 50% (Top 5). If only your Rank 7 candidate applies during the whole round, what happens?",
      ),
      options: [
        t(
          "7位を採用して40点を得る",
          "录用第 7 名，得 40 分",
          "Hire Rank 7 for 40 points",
        ),
        t(
          "範囲外のため断り、空席で0点になる",
          "因超出范围拒绝，空缺得 0 分",
          "Reject outside cutoff; vacancy earns 0 points",
        ),
        t(
          "空席を避けるため範囲が自動で広がる",
          "系统自动放宽范围以避免空缺",
          "Cutoff expands automatically to avoid a vacancy",
        ),
      ],
      hint: t(
        "選んだ採用範囲より下位の応募者は、その時点で自社が空席でも必ず断ります。",
        "排名在所选接受范围之外的应聘者，即使本公司当前空缺也会被直接拒绝。",
        "Applicants outside your chosen cutoff are always rejected, even when your firm has no held offer.",
      ),
    },
    {
      ...specs[1],
      prompt: t(
        "上位50%（上位5人）を選んだ状態で、最初に4位の応募者を保留しました。その後、他社に断られた2位の応募者が自社に応募してきたらどうなりますか。",
        "你选择了前 50%（前 5 人），先暂留了第 4 名。随后，被其他公司拒绝的第 2 名向本公司提出申请，接下来会发生什么？",
        "With Top 50% (Top 5) selected, you first hold Rank 4. Later, Rank 2 is rejected elsewhere and applies to you. What happens next?",
      ),
      options: [
        t(
          "先に応募した4位のまま変更できない",
          "必须保留先来的第 4 名，不能更换",
          "You must keep Rank 4 because they applied first",
        ),
        t(
          "2位と4位の2人を採用する",
          "同时录用第 2 名和第 4 名",
          "You hire both Rank 2 and Rank 4",
        ),
        t(
          "2位を保留に切り替え、断られた4位は次の志望先へ応募する",
          "改留第 2 名，拒绝第 4 名，第 4 名继续申请其下一志愿",
          "You switch to holding Rank 2 and reject Rank 4, who applies to their next choice",
        ),
      ],
      hint: t(
        "各社の採用枠は1人です。範囲内でより高い順位の応募者が来ると保留が入れ替わり、押し出された応募者は次の志望先に進みます。",
        "每家公司只招 1 人。暂留并非最终锁定，范围内排名更高的后来者会顶替原暂留者，被拒绝者再转向下一志愿。",
        "Each firm has one job. A held offer is temporary: a higher-ranked acceptable applicant replaces it, and the displaced applicant proposes next.",
      ),
    },
    {
      ...specs[2],
      prompt: t(
        "候補者10人のとき、採用順位と得点の関係として正しいものはどれですか。",
        "有 10 名候选人时，以下关于录用名次与得分的说法哪项正确？",
        "With 10 candidates, which statement about hiring rank and points is correct?",
      ),
      options: [
        t(
          "1位が100点で最も高く、順位が下がるほど減り、空席は0点",
          "第 1 名 100 分最高，名次越靠后分越低，空缺得 0 分",
          "Rank 1 earns 100 (highest), lower ranks earn less, and a vacancy earns 0",
        ),
        t(
          "誰を採用しても100点で、空席だけ0点",
          "无论录用第几名都得 100 分，只有空缺得 0 分",
          "Any hired candidate earns 100 points, and only a vacancy earns 0",
        ),
        t(
          "10位が100点で最も高く、1位は10点、空席は0点",
          "第 10 名 100 分最高，第 1 名得 10 分，空缺得 0 分",
          "Rank 10 earns 100 (highest), Rank 1 earns 10, and a vacancy earns 0",
        ),
      ],
      hint: t(
        "順位 r の得点は 100 × (L − r + 1) / L です。自社にとって順位が高いほど高得点になります。",
        "得分公式为 100 × (L − r + 1) / L，排名越靠前（数字越小）得分越高，空缺为 0 分。",
        "Rank r earns 100 × (L − r + 1) / L. Higher-ranked candidates (smaller r) earn more points; a vacancy earns 0.",
      ),
    },
    ctx.hasShort
      ? {
          ...specs[3],
          prompt: t(
            `「人数均等・応募先${ctx.listLength}社」の市場に50社・50人の応募者がいますが、自社の候補者数 L は4人でした。L が4人の理由と、上位50%の受入人数はどれですか。`,
            `在「人数均等・限报 ${ctx.listLength} 家」市场中共有 50 家公司和 50 名应聘者，但本公司候选人数 L 为 4。为什么 L 是 4，且选「前 50%」接受几人？`,
            `In a market of 50 firms and 50 applicants where each applicant lists ${ctx.listLength} firms, your candidate count is L = 4. Why is L = 4, and how many does Top 50% accept?`,
          ),
          options: [
            t(
              "50人のうち46人が画面から隠れているだけで、上位50%は25人",
              "只是隐藏了 46 人，前 50% 仍按 50 人算即 25 人",
              "46 applicants are hidden from view; Top 50% still accepts 25",
            ),
            t(
              `応募先${ctx.listLength}社の中に自社を入れた応募者が4人だけで、上位50%は L の半分で2人`,
              `只有 4 名应聘者把本公司列入其 ${ctx.listLength} 个志愿中，前 50% 按 L 计算为 2 人`,
              `Only 4 applicants included your firm in their ${ctx.listLength}-firm list; Top 50% of L is 2`,
            ),
            t(
              "自社は応募を4件しか受け取れず、上位50%でも4人全員を受け入れる",
              "公司最多只能收到 4 份申请，选前 50% 也接受全部 4 人",
              "Your firm can receive at most 4 offers, and Top 50% accepts all 4",
            ),
          ],
          hint: t(
            "候補者数 L は「自社を志望先リストに含めた応募者の数」です。受け入れる割合は常に L に対して計算します。",
            "候选人数 L 指把本公司列入志愿名单的应聘者数量，接受比例始终以 L 为基数向上取整计算。",
            "L is the number of applicants who listed your firm. Your cutoff percentage always applies to L (rounded up).",
          ),
        }
      : {
          ...specs[3],
          prompt: t(
            "候補者が10人（L = 10）のとき、上位25%を選びました（10 × 25% = 2.5 は切り上げ）。何人まで受け入れ、4位の応募者はどうなりますか。",
            "本公司有 10 名候选人（L = 10），选择了前 25%（10 × 25% = 2.5 向上取整）。最多接受几人？排名第 4 的应聘者会怎样？",
            "With 10 candidates (L = 10), you choose Top 25% (10 × 25% = 2.5 rounds up). How many are acceptable, and what happens to Rank 4?",
          ),
          options: [
            t(
              "上位2人まで受け入れ、4位は断る",
              "最多接受前 2 人，拒绝第 4 名",
              "Top 2 acceptable; Rank 4 is rejected",
            ),
            t(
              "上位3人まで受け入れ、4位は空席なら採用する",
              "最多接受前 3 人，若空缺则录用第 4 名",
              "Top 3 acceptable; Rank 4 is hired if vacant",
            ),
            t(
              "上位3人まで受け入れ、4位は断る",
              "最多接受前 3 人，拒绝第 4 名",
              "Top 3 acceptable; Rank 4 is rejected",
            ),
          ],
          hint: t(
            "受入人数は切り上げで決まり、その人数より下位の応募者は必ず断ります。",
            "接受人数按向上取整计算，超出该人数名次的应聘者一律拒绝。",
            "The cutoff count rounds up to the next whole person, and anyone ranked below it is always rejected.",
          ),
        },
    ctx.opponents === "robots"
      ? {
          ...specs[4],
          prompt: t(
            "この実験での他社の行動と、次のラウンドでの選好の扱いはどれですか。",
            "本实验中其他公司的做法以及下一轮的偏好规则是怎样的？",
            "How do other firms behave in this session, and what happens to preferences in the next round?",
          ),
          options: [
            t(
              "他社は全候補（100%）を受け入れ、選好は毎ラウンド無作為に引き直す",
              "其他公司接受全部候选人（100%），且每轮完全重新随机抽签偏好",
              "Other firms accept all candidates (100%), and preferences are freshly redrawn every round",
            ),
            t(
              "他社も無作為に切り詰め、選好は全ラウンド固定",
              "其他公司也随机截断，且偏好在各轮保持不变",
              "Other firms also truncate randomly, and preferences stay fixed across rounds",
            ),
            t(
              "他社は全候補を受け入れ、選好は全ラウンド固定",
              "其他公司接受全部候选人，且偏好在各轮保持不变",
              "Other firms accept all candidates, and preferences stay fixed across rounds",
            ),
          ],
          hint: t(
            "ルール説明にある「他社の設定」と「毎ラウンドの選好の引き直し」を確認してください。",
            "请确认规则说明中关于“其他公司的设置”和“每轮重新随机抽签偏好”的说明。",
            "Review how other firms act and whether preferences carry over between rounds.",
          ),
        }
      : {
          ...specs[4],
          prompt: t(
            "この実験で他社の採用範囲を決めるのは誰で、次のラウンドの選好はどうなりますか。",
            "本实验中谁来决定其他公司的接受范围？下一轮的偏好会保留吗？",
            "Who sets the other firms’ cutoffs in this session, and do preferences carry over across rounds?",
          ),
          options: [
            t(
              "他社はロボットが常に100%を選び、選好は全ラウンド固定",
              "其他公司由机器人固定选 100%，且偏好各轮不变",
              "Robots always choose 100%, and preferences stay fixed across rounds",
            ),
            t(
              "同じグループの他社も各自で範囲を選び、選好は毎ラウンド無作為に引き直す",
              "同组其他公司也会各自选择接受范围，且每轮重新随机抽签偏好",
              "Other firms in your group choose their own cutoffs, and preferences are redrawn every round",
            ),
            t(
              "他社は最初の1回だけ範囲を決め、選好は全ラウンド固定",
              "其他公司只在首轮选一次范围，且偏好各轮不变",
              "Other firms choose once, and preferences stay fixed across rounds",
            ),
          ],
          hint: t(
            "同じグループの他社も毎ラウンド自分の採用範囲を選び、選好は毎回新しく無作為に決まります。",
            "同组其他公司每轮都会各自决定接受范围，每轮偏好均为独立重新抽签。",
            "Other firms in your group pick their own cutoffs each round, and preferences are redrawn independently every round.",
          ),
        },
  ];
}
