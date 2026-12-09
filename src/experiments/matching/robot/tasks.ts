import type { UiLanguage } from "@/lib/ui-language";

export type WordingContext = "job" | "neutral";

export type QuizQuestion =
  | {
      id: number; // 1..11
      kind: "choice";
      prompt: string;
      options: readonly [string, string, string];
      correct: 0 | 1 | 2;
      explanation: string;
    }
  | {
      id: number; // 5
      kind: "numeric3";
      prompt: string;
      labels: readonly [string, string, string];
      correct: readonly [number, number, number];
      explanation: string;
      showFourByFourRef: true;
    };

export type QuizContextParams = {
  locale: UiLanguage;
  context: WordingContext;
  totalRounds: number;
  baseYenPerPoint: number;
  periodFormat: "T" | "L";
};

type Vocab = {
  firm: string;
  myFirm: string;
  otherFirms: string;
  applicant: string;
  slot: string;
  holdVerb: string;
  confirmVerb: string;
  wishList: string;
  candidate: string;
  firmB: string;
  firmC: string;
  firmD: string;
};

export function getVocab(locale: UiLanguage, context: WordingContext): Vocab {
  if (locale === "ja") {
    return context === "job"
      ? {
          firm: "企業",
          myFirm: "あなたの会社",
          otherFirms: "他の企業",
          applicant: "応募者",
          slot: "採用枠1名",
          holdVerb: "仮に採用",
          confirmVerb: "採用が確定",
          wishList: "志望リスト",
          candidate: "候補",
          firmB: "B社",
          firmC: "C社",
          firmD: "D社",
        }
      : {
          firm: "受け手",
          myFirm: "あなた（受け手）",
          otherFirms: "他の受け手",
          applicant: "応募者",
          slot: "定員1名",
          holdVerb: "仮に保留",
          confirmVerb: "成立が確定",
          wishList: "申込リスト",
          candidate: "候補",
          firmB: "受け手B",
          firmC: "受け手C",
          firmD: "受け手D",
        };
  }
  if (locale === "zh-CN") {
    return context === "job"
      ? {
          firm: "企业",
          myFirm: "您的公司",
          otherFirms: "其他企业",
          applicant: "应聘者",
          slot: "1个名额",
          holdVerb: "暂时保留",
          confirmVerb: "最终确定",
          wishList: "志愿清单",
          candidate: "候选人",
          firmB: "B公司",
          firmC: "C公司",
          firmD: "D公司",
        }
      : {
          firm: "接收方",
          myFirm: "您（接收方）",
          otherFirms: "其他接收方",
          applicant: "申请者",
          slot: "1个名额",
          holdVerb: "暂时保留",
          confirmVerb: "最终确定",
          wishList: "申请清单",
          candidate: "候选人",
          firmB: "接收方B",
          firmC: "接收方C",
          firmD: "接收方D",
        };
  }
  return context === "job"
    ? {
        firm: "firm",
        myFirm: "your firm",
        otherFirms: "other firms",
        applicant: "applicant",
        slot: "1 position",
        holdVerb: "tentatively hold",
        confirmVerb: "finalized",
        wishList: "application list",
        candidate: "candidate",
        firmB: "Firm B",
        firmC: "Firm C",
        firmD: "Firm D",
      }
    : {
        firm: "receiver",
        myFirm: "you (receiver)",
        otherFirms: "other receivers",
        applicant: "applicant",
        slot: "1 slot",
        holdVerb: "tentatively hold",
        confirmVerb: "finalized",
        wishList: "application list",
        candidate: "candidate",
        firmB: "Receiver B",
        firmC: "Receiver C",
        firmD: "Receiver D",
      };
}

/**
 * Exact 4x4 instructional example from Proposal §7.3.
 * Used both in the interactive walkthrough and inline on Quiz Q5.
 */
export const FOUR_BY_FOUR_DATA = {
  applicants: [
    { id: "P1", list: ["B", "YOU", "C"] as const, myValue: 90 },
    { id: "P2", list: ["C", "D"] as const, myValue: 60 },
    { id: "P3", list: ["YOU", "B"] as const, myValue: 35 },
    { id: "P4", list: ["D", "C"] as const, myValue: 15 },
  ],
  otherFirms: [
    { id: "B" as const, order: ["P3", "P1"] as const },
    { id: "C" as const, order: ["P1", "P4", "P2"] as const },
    { id: "D" as const, order: ["P2", "P4"] as const },
  ],
  outcomes: {
    both: { matched: "P3", points: 35 },
    declineP3: { matched: "P1", points: 90 },
    declineBoth: { matched: null, points: 0 },
  },
} as const;

export function getPeriod1Quiz(params: QuizContextParams): QuizQuestion[] {
  const { locale, context, totalRounds, baseYenPerPoint, periodFormat } =
    params;
  const v = getVocab(locale, context);
  const yen3 = baseYenPerPoint * 3;

  if (locale === "ja") {
    const q1: QuizQuestion = {
      id: 1,
      kind: "choice",
      prompt: `評価点72の${v.applicant}で${v.confirmVerb}したときの得点と、誰も確定できなかったときの得点はそれぞれいくつですか？`,
      options: ["72点、0点", "100点、0点", "72点、50点"],
      correct: 0,
      explanation: `確定した${v.applicant}の評価点がそのまま得点（72点）になり、誰も確定できなかった場合は0点になります。`,
    };
    const q2: QuizQuestion = {
      id: 2,
      kind: "choice",
      prompt: `${v.applicant}は、一度断られた${v.firm}にもう一度応募しますか？`,
      options: [
        `はい、${v.wishList}の最後にもう一度応募する`,
        "いいえ、一度断られた相手には二度と応募しない",
        "評価点が50点以上のときだけもう一度応募する",
      ],
      correct: 1,
      explanation: `一度断られた${v.firm}には二度と応募せず、${v.wishList}の次の${v.firm}へ進みます。`,
    };
    const q3: QuizQuestion = {
      id: 3,
      kind: "choice",
      prompt: `順位2位の${v.candidate}を${v.holdVerb}しているときに、順位1位の${v.candidate}が応募してきました。どうなりますか？`,
      options: [
        `先に応募した2位の${v.candidate}をそのまま確定し、1位を断る`,
        `1位の${v.candidate}を${v.holdVerb}し、2位の${v.candidate}は断られて${v.wishList}の次の${v.firm}に応募する`,
        "2人とも保留したまま次のステップに進む",
      ],
      correct: 1,
      explanation: `${v.slot}のため、順位の高い1位を${v.holdVerb}し、それまで保留していた2位は断られて次の${v.firm}に応募します。`,
    };
    const q4: QuizQuestion = {
      id: 4,
      kind: "choice",
      prompt: `順位に入れなかった${v.candidate}が、誰も${v.holdVerb}していないときに応募してきました。どうなりますか？`,
      options: [
        `誰も${v.holdVerb}していないので${v.holdVerb}する`,
        "断る",
        "評価点が50点以上なら保留する",
      ],
      correct: 1,
      explanation: `順位に入れなかった${v.candidate}からの応募は、誰も${v.holdVerb}していなくても必ず断ります。`,
    };
    const q5: QuizQuestion = {
      id: 5,
      kind: "numeric3",
      prompt: `下の例題の表を使って、次の3つのケースであなたの得点がそれぞれ何点になるか半角数字で入力してください。`,
      labels: [
        "P1（1位）・P3（2位）の2人とも順位に入れる",
        "P1だけを順位に入れ、P3を断る",
        "P1・P3の2人とも断る",
      ],
      correct: [35, 90, 0],
      explanation: `2人とも順位に入れると最初の応募でP3が確定（35点）。P3を断るとP3→${v.firmB}でP1が断られ、P1が${v.myFirm}へ応募して90点。2人とも断ると誰も確定せず0点です。`,
      showFourByFourRef: true,
    };
    const q6: QuizQuestion = {
      id: 6,
      kind: "choice",
      prompt: `${v.otherFirms}（ロボット）はどのように行動しますか？`,
      options: [
        `どの${v.applicant}も断らず、その時点で一番評価点の高い1人を${v.holdVerb}する`,
        "評価点が50点未満の応募者は必ず断る",
        "ランダムに半分くらいの応募者を断る",
      ],
      correct: 0,
      explanation: `${v.otherFirms}はすべてロボットで、どの${v.applicant}も断らず、受け取った応募のうち最も評価点が高い1人を${v.holdVerb}します。`,
    };
    const q7: QuizQuestion = {
      id: 7,
      kind: "choice",
      prompt: `「${v.firm}2000・${v.applicant}2000人、各${v.applicant}は10か所だけを${v.wishList}に入れる」市場で、${v.myFirm}に応募してくる可能性があるのは誰ですか？`,
      options: [
        "2000人全員に応募してくる可能性がある",
        `画面に${v.candidate}として示された10人だけ`,
        "評価点が80点以上の応募者だけ",
      ],
      correct: 1,
      explanation: `${v.myFirm}を${v.wishList}に入れているのは、画面に${v.candidate}として示される10人だけです。他の1990人は応募しません。`,
    };
    const q8: QuizQuestion = {
      id: 8,
      kind: "choice",
      prompt: "成績報酬に使われるのはどのラウンドで、1点は何円ですか？",
      options: [
        `本番${totalRounds}ラウンドすべての合計点 × ${baseYenPerPoint}円`,
        `本番${totalRounds}ラウンドから無作為に選ばれる1ラウンド。通常は1点＝${baseYenPerPoint}円、3倍ブロックでは1点＝${yen3}円`,
        `練習ラウンドを含む全ラウンドの平均点 × ${baseYenPerPoint}円`,
      ],
      correct: 1,
      explanation: `練習は無報酬です。本番${totalRounds}ラウンドから無作為に1ラウンドが選ばれ、通常ブロックは1点＝${baseYenPerPoint}円、3倍ブロックは1点＝${yen3}円で支払われます。`,
    };
    const q9: QuizQuestion =
      periodFormat === "T"
        ? {
            id: 9,
            kind: "choice",
            prompt:
              "【第1期・線引き方式】評価点の高い順に並んだ10枚のカードで、3番目（73点）と4番目（63点）の間に線を引きました。どうなりますか？",
            options: [
              "上の3人を評価点の高い順に順位に入れ、下の7人を断る",
              "下の7人を順位に入れ、上の3人を断る",
              "線の上下の全員を順位に入れる",
            ],
            correct: 0,
            explanation:
              "線引き方式では、線より上の候補を評価点の高い順に順位に入れ、線より下の候補を断ります。",
          }
        : {
            id: 9,
            kind: "choice",
            prompt: `【第1期・リスト作成方式】「順位に入れる」の欄で1位にC、2位にAを置きました。CとAの両方が応募してきたら、どちらを${v.holdVerb}しますか？`,
            options: [
              "記号がアルファベット順で先のA",
              "「順位に入れる」の欄で上（1位）に置いたC",
              "先に応募してきた方",
            ],
            correct: 1,
            explanation: `「順位に入れる」の欄で上にある${v.candidate}ほど順位が高く、順位の高い方（ここでは1位のC）を${v.holdVerb}します。`,
          };
    return [q1, q2, q3, q4, q5, q6, q7, q8, q9];
  }

  if (locale === "zh-CN") {
    const firmUnit = context === "job" ? "家" : "个";
    const q1: QuizQuestion = {
      id: 1,
      kind: "choice",
      prompt: `最终确定录用评分 72 分的${v.applicant}时得多少分？无人确定时得多少分？`,
      options: ["72 分、0 分", "100 分、0 分", "72 分、50 分"],
      correct: 0,
      explanation: `最终确定${v.applicant}的评分即为本轮得分（72 分）；若无人确定则得 0 分。`,
    };
    const q2: QuizQuestion = {
      id: 2,
      kind: "choice",
      prompt: `${v.applicant}被某${firmUnit}${v.firm}谢绝后，还会再次向该${v.firm}提交申请吗？`,
      options: [
        `会，在${v.wishList}末尾再次申请`,
        "不会，被谢绝后不会再次向同一对象申请",
        "只有在评分高于 50 分时会再次申请",
      ],
      correct: 1,
      explanation: `被谢绝的${v.applicant}不会再次向该${v.firm}申请，而是转向${v.wishList}中的下一${firmUnit}。`,
    };
    const q3: QuizQuestion = {
      id: 3,
      kind: "choice",
      prompt: `当您正${v.holdVerb}排在第 2 位的${v.candidate}时，排在第 1 位的${v.candidate}提交了申请。接下来会发生什么？`,
      options: [
        `继续保留先来的第 2 位，谢绝第 1 位`,
        `${v.holdVerb}第 1 位；原第 2 位被谢绝，转向其${v.wishList}中的下一${firmUnit}${v.firm}`,
        "两人同时保留进入下一步",
      ],
      correct: 1,
      explanation: `因为只有${v.slot}，您会${v.holdVerb}顺位更高的第 1 位，原第 2 位被谢绝并向下一${firmUnit}申请。`,
    };
    const q4: QuizQuestion = {
      id: 4,
      kind: "choice",
      prompt: `若您当前未${v.holdVerb}任何人，此时一位未被放入顺位名单的${v.candidate}提交了申请，会怎样处理？`,
      options: [
        `因为当前空缺，所以${v.holdVerb}该${v.candidate}`,
        "谢绝该申请",
        "若其评分高于 50 分则保留",
      ],
      correct: 1,
      explanation: `未被列入顺位名单的${v.candidate}，即使当前名额空缺也会直接被谢绝。`,
    };
    const q5: QuizQuestion = {
      id: 5,
      kind: "numeric3",
      prompt:
        "请根据下方 4×4 示例表，分别输入以下三种安排下您最终得到的分数（整数）：",
      labels: [
        "将 P1（第1位）和 P3（第2位）都放入顺位名单",
        "仅将 P1 放入顺位名单，谢绝 P3",
        "将 P1 和 P3 都谢绝",
      ],
      correct: [35, 90, 0],
      explanation: `两人都列入时第一轮即确定 P3（35 分）；谢绝 P3 后，P3 申请${v.firmB}导致${v.firmB}谢绝 P1，P1 转而申请${v.myFirm}（90 分）；两人都谢绝则无人确定（0 分）。`,
      showFourByFourRef: true,
    };
    const q6: QuizQuestion = {
      id: 6,
      kind: "choice",
      prompt: `${v.otherFirms}（计算机）会如何行动？`,
      options: [
        `不预先谢绝任何${v.applicant}，总是${v.holdVerb}当前收到的申请中评分最高的 1 人`,
        "自动谢绝评分低于 50 分的申请者",
        "随机谢绝一半的申请者",
      ],
      correct: 0,
      explanation: `${v.otherFirms}均由计算机扮演，不会预先谢绝任何人，始终${v.holdVerb}当前评分最高的 1 人。`,
    };
    const q7: QuizQuestion = {
      id: 7,
      kind: "choice",
      prompt: `在“2000 ${firmUnit}${v.firm}、2000 名${v.applicant}，每人只填报 10 ${firmUnit}${v.wishList}”的市场中，谁有可能向${v.myFirm}提交申请？`,
      options: [
        "全部 2000 名申请者都有可能",
        `仅限屏幕上显示为${v.candidate}的这 10 人`,
        "只有评分 80 分以上的申请者",
      ],
      correct: 1,
      explanation: `只有将${v.myFirm}列入${v.wishList}的这 10 名${v.candidate}才可能提交申请，其余 1990 人不会申请。`,
    };
    const q8: QuizQuestion = {
      id: 8,
      kind: "choice",
      prompt: "绩效报酬依据哪一轮计算？每 1 分对应多少日元？",
      options: [
        `正式 ${totalRounds} 轮的全部总分 × ${baseYenPerPoint} 日元`,
        `从正式 ${totalRounds} 轮中随机抽取 1 轮。常规区块 1 分＝${baseYenPerPoint} 日元，3 倍区块 1 分＝${yen3} 日元`,
        `含练习轮在内全部轮次的平均分 × ${baseYenPerPoint} 日元`,
      ],
      correct: 1,
      explanation: `练习轮不计酬。系统会从正式 ${totalRounds} 轮中随机抽取 1 轮结算，常规区块 1 分＝${baseYenPerPoint} 日元，3 倍区块 1 分＝${yen3} 日元。`,
    };
    const q9: QuizQuestion =
      periodFormat === "T"
        ? {
            id: 9,
            kind: "choice",
            prompt:
              "【第 1 阶段·划线方式】10 张卡片按评分从高到低排列。若您在第 3 张（73 分）和第 4 张（63 分）之间划线，表示什么？",
            options: [
              "将线上方的 3 人按评分从高到低放入顺位名单，谢绝线下方的 7 人",
              "将线下方的 7 人放入顺位名单，谢绝线上方的 3 人",
              "线上与线下的全部 10 人都放入顺位名单",
            ],
            correct: 0,
            explanation:
              "划线方式中，线上方的候选人按评分从高到低列入顺位名单，线下方的候选人将被谢绝。",
          }
        : {
            id: 9,
            kind: "choice",
            prompt: `【第 1 阶段·列表编制方式】若您在“放入顺位”栏中将 C 排在第 1 位、A 排在第 2 位，当 C 和 A 同时申请时，会${v.holdVerb}谁？`,
            options: [
              "字母顺序靠前的 A",
              "在“放入顺位”栏中排在更上方（第 1 位）的 C",
              "先提交申请的那一位",
            ],
            correct: 1,
            explanation: `在“放入顺位”栏中位置越靠上顺位越高，因此会${v.holdVerb}排在第 1 位的 C。`,
          };
    return [q1, q2, q3, q4, q5, q6, q7, q8, q9];
  }

  // English
  const q1: QuizQuestion = {
    id: 1,
    kind: "choice",
    prompt: `What is your score if you finalize an ${v.applicant} with evaluation 72, and what if nobody is finalized?`,
    options: [
      "72 points, 0 points",
      "100 points, 0 points",
      "72 points, 50 points",
    ],
    correct: 0,
    explanation: `Your score equals the finalized ${v.applicant}'s evaluation (72 points), or 0 points if no match is finalized.`,
  };
  const q2: QuizQuestion = {
    id: 2,
    kind: "choice",
    prompt: `Once an ${v.applicant} is declined by a ${v.firm}, can they apply to that ${v.firm} again?`,
    options: [
      `Yes, at the end of their ${v.wishList}`,
      "No, they never apply to the same one again",
      "Only if their evaluation is at least 50",
    ],
    correct: 1,
    explanation: `A declined ${v.applicant} never re-applies to that ${v.firm} and moves to the next entry on their ${v.wishList}.`,
  };
  const q3: QuizQuestion = {
    id: 3,
    kind: "choice",
    prompt: `You currently ${v.holdVerb} your rank-2 ${v.candidate}, and your rank-1 ${v.candidate} applies. What happens?`,
    options: [
      "You finalize rank-2 since they applied first, and decline rank-1",
      `You ${v.holdVerb} rank-1, and rank-2 is declined and applies to the next ${v.firm} on their ${v.wishList}`,
      "You hold both until the next step",
    ],
    correct: 1,
    explanation: `With ${v.slot}, you ${v.holdVerb} the higher-ranked rank-1 ${v.candidate}; rank-2 is declined and proceeds down their ${v.wishList}.`,
  };
  const q4: QuizQuestion = {
    id: 4,
    kind: "choice",
    prompt: `A ${v.candidate} you did not include in your ranking applies while you are holding nobody. What happens?`,
    options: [
      `You ${v.holdVerb} them because your slot is empty`,
      "They are declined",
      "You hold them if their evaluation is at least 50",
    ],
    correct: 1,
    explanation: `Any ${v.candidate} left out of your ranking is always declined, even when nobody is being held.`,
  };
  const q5: QuizQuestion = {
    id: 5,
    kind: "numeric3",
    prompt:
      "Using the 4x4 example table below, enter your final score (whole number) for each of the three cases:",
    labels: [
      "Include both P1 (Rank 1) and P3 (Rank 2)",
      "Include only P1 and decline P3",
      "Decline both P1 and P3",
    ],
    correct: [35, 90, 0],
    explanation: `Including both ends with P3 (35 pts). Declining P3 sends P3 to ${v.firmB}, ${v.firmB} declines P1, and P1 applies to ${v.myFirm} (90 pts). Declining both leaves you with 0 pts.`,
    showFourByFourRef: true,
  };
  const q6: QuizQuestion = {
    id: 6,
    kind: "choice",
    prompt: `How do the ${v.otherFirms} (computers) behave?`,
    options: [
      `They never decline anyone in advance and always ${v.holdVerb} the highest-evaluated ${v.applicant} so far`,
      "They automatically decline applicants rated below 50",
      "They randomly decline half of the applicants",
    ],
    correct: 0,
    explanation: `All ${v.otherFirms} are computer-controlled and always ${v.holdVerb} the single highest-evaluated ${v.applicant} among applications received.`,
  };
  const q7: QuizQuestion = {
    id: 7,
    kind: "choice",
    prompt: `In a market with 2,000 ${v.firm}s and 2,000 ${v.applicant}s (each listing 10), who can possibly apply to ${v.myFirm}?`,
    options: [
      `Any of the 2,000 ${v.applicant}s`,
      `Only the 10 ${v.candidate}s shown on your screen`,
      "Only applicants rated 80 or above",
    ],
    correct: 1,
    explanation: `Only the 10 ${v.candidate}s displayed on your screen included ${v.myFirm} on their ${v.wishList}. The other 1,990 never apply.`,
  };
  const q8: QuizQuestion = {
    id: 8,
    kind: "choice",
    prompt:
      "Which round counts toward your payment, and what is the exchange rate?",
    options: [
      `The sum of all ${totalRounds} main rounds × ${baseYenPerPoint} JPY`,
      `1 randomly selected round out of the ${totalRounds} main rounds: ${baseYenPerPoint} JPY/pt normally, ${yen3} JPY/pt in 3x blocks`,
      `The average across practice and main rounds × ${baseYenPerPoint} JPY`,
    ],
    correct: 1,
    explanation: `Practice rounds are unpaid. One of the ${totalRounds} main rounds is randomly drawn at the end: ${baseYenPerPoint} JPY/pt in 1x blocks and ${yen3} JPY/pt in 3x blocks.`,
  };
  const q9: QuizQuestion =
    periodFormat === "T"
      ? {
          id: 9,
          kind: "choice",
          prompt:
            "[Period 1 · Line format] 10 cards are sorted highest to lowest. You place the line between the 3rd card (73 pts) and 4th card (63 pts). What happens?",
          options: [
            "The top 3 are included in descending score order, and the bottom 7 are declined",
            "The bottom 7 are included, and the top 3 are declined",
            "All 10 cards are included",
          ],
          correct: 0,
          explanation:
            "In the line format, candidates above the line are ranked from highest to lowest score and those below are declined.",
        }
      : {
          id: 9,
          kind: "choice",
          prompt: `[Period 1 · List format] You place C at Rank 1 and A at Rank 2 in 'Include in ranking'. If both C and A apply, who do you ${v.holdVerb}?`,
          options: [
            "A, because A comes earlier alphabetically",
            "C, because C is placed higher (Rank 1) in your ranking column",
            "Whichever one applied earlier",
          ],
          correct: 1,
          explanation: `Cards higher in the 'Include in ranking' column have higher rank, so you ${v.holdVerb} C (Rank 1).`,
        };
  return [q1, q2, q3, q4, q5, q6, q7, q8, q9];
}

export function getPeriod2Quiz(params: QuizContextParams): QuizQuestion[] {
  const { locale, context, periodFormat } = params;
  const v = getVocab(locale, context);

  if (locale === "ja") {
    const q10: QuizQuestion =
      periodFormat === "T"
        ? {
            id: 10,
            kind: "choice",
            prompt:
              "【第2期・線引き方式】評価点の高い順に並んだ10枚のカードで、上から4番目と5番目の間に線を引きました。どうなりますか？",
            options: [
              "上の4人を評価点の高い順に順位に入れ、下の6人を断る",
              "下の6人を順位に入れ、上の4人を断る",
              "4番目の1人だけを断る",
            ],
            correct: 0,
            explanation:
              "線より上の4人が評価点の高い順に順位に入り、線より下の6人は断ります。",
          }
        : {
            id: 10,
            kind: "choice",
            prompt: `【第2期・リスト作成方式】「順位に入れる」の欄で1位にE、2位にBを置きました。EとBの両方が応募してきたら、どちらを${v.holdVerb}しますか？`,
            options: [
              "記号が先のB",
              "「順位に入れる」の欄で1位に置いたE",
              "評価点が低い方",
            ],
            correct: 1,
            explanation: `「順位に入れる」の欄で上にある${v.candidate}ほど順位が高いため、1位のEを${v.holdVerb}します。`,
          };
    const q11: QuizQuestion =
      periodFormat === "T"
        ? {
            id: 11,
            kind: "choice",
            prompt: "第2期の入力方法は、第1期と何が違いますか？",
            options: [
              "評価点の高い順に並んだカードの間に線を1本選ぶだけで決まり、1枚ずつ移す必要はない",
              "市場の仕組みや得点の決まり方も変わる",
              "報酬の計算対象にならない",
            ],
            correct: 0,
            explanation:
              "市場の仕組みや報酬のルールは同じです。入力方法だけが線引き方式（線の位置を1か所選ぶ）に変わります。",
          }
        : {
            id: 11,
            kind: "choice",
            prompt: "第2期の入力方法は、第1期と何が違いますか？",
            options: [
              "10枚すべてを「順位に入れる」か「断る」の欄に移してから確定する（無作為な順のラウンドと高い順のラウンドがある）",
              "市場の仕組みや得点の決まり方も変わる",
              "1枚も移さずに確定できる",
            ],
            correct: 0,
            explanation:
              "市場の仕組みや報酬のルールは同じです。10枚すべてを2つの欄に振り分け、「順位に入れる」欄の中で順番を決めてから確定します。",
          };
    return [q10, q11];
  }

  if (locale === "zh-CN") {
    const q10: QuizQuestion =
      periodFormat === "T"
        ? {
            id: 10,
            kind: "choice",
            prompt:
              "【第 2 阶段·划线方式】10 张卡片按评分从高到低排列，您在第 4 张与第 5 张之间划线。结果是？",
            options: [
              "线上方的 4 人按评分从高到低列入顺位，线下方的 6 人谢绝",
              "线下方的 6 人列入顺位，线上方的 4 人谢绝",
              "仅谢绝第 4 张卡片",
            ],
            correct: 0,
            explanation:
              "线上方的 4 位候选人按评分从高到低列入顺位名单，线下方的 6 人会被谢绝。",
          }
        : {
            id: 10,
            kind: "choice",
            prompt: `【第 2 阶段·列表编制方式】若在“放入顺位”栏中第 1 位是 E、第 2 位是 B，当 E 和 B 都申请时，会${v.holdVerb}谁？`,
            options: ["字母靠前的 B", "排在第 1 位的 E", "评分更低的那一位"],
            correct: 1,
            explanation: `在“放入顺位”栏中越靠上顺位越高，因此会${v.holdVerb}第 1 位的 E。`,
          };
    const q11: QuizQuestion =
      periodFormat === "T"
        ? {
            id: 11,
            kind: "choice",
            prompt: "第 2 阶段的输入方式与第 1 阶段有何不同？",
            options: [
              "卡片已按评分从高到低排好，只需在 11 个位置中选择 1 条线，无需逐张移动卡片",
              "市场规则和得分计算方法也改变了",
              "第 2 阶段不参与报酬抽取",
            ],
            correct: 0,
            explanation:
              "市场机制与报酬规则完全不变，仅输入方式改为划线方式（选择 1 个划线位置）。",
          }
        : {
            id: 11,
            kind: "choice",
            prompt: "第 2 阶段的输入方式与第 1 阶段有何不同？",
            options: [
              "需要将全部 10 张卡片逐一移入“放入顺位”或“谢绝”栏后才能确认（部分轮次乱序、部分轮次按评分降序显示）",
              "市场规则和得分计算方法也改变了",
              "无需分配卡片即可直接确认",
            ],
            correct: 0,
            explanation:
              "市场机制与报酬规则完全不变，但您需要把全部 10 张卡片分别移入两栏并在顺位栏排好顺序后才能确认。",
          };
    return [q10, q11];
  }

  const q10: QuizQuestion =
    periodFormat === "T"
      ? {
          id: 10,
          kind: "choice",
          prompt:
            "[Period 2 · Line format] 10 cards are sorted highest to lowest. You place the line between the 4th and 5th cards. What happens?",
          options: [
            "The top 4 are included in descending score order, and the bottom 6 are declined",
            "The bottom 6 are included, and the top 4 are declined",
            "Only the 4th candidate is declined",
          ],
          correct: 0,
          explanation:
            "Candidates above the line (top 4) are ranked highest to lowest; the 6 below are declined.",
        }
      : {
          id: 10,
          kind: "choice",
          prompt: `[Period 2 · List format] You place E at Rank 1 and B at Rank 2 in 'Include in ranking'. If both E and B apply, who do you ${v.holdVerb}?`,
          options: [
            "B, because B comes earlier alphabetically",
            "E, because E is placed at Rank 1",
            "Whichever has the lower score",
          ],
          correct: 1,
          explanation: `Cards higher in 'Include in ranking' have higher priority, so you ${v.holdVerb} E (Rank 1).`,
        };
  const q11: QuizQuestion =
    periodFormat === "T"
      ? {
          id: 11,
          kind: "choice",
          prompt: "How does Period 2's input method differ from Period 1?",
          options: [
            "Cards are sorted highest to lowest and you pick 1 line position instead of moving all 10 cards",
            "The market mechanism and payoff rule also change",
            "Period 2 rounds cannot be selected for payment",
          ],
          correct: 0,
          explanation:
            "The market rules and payment rules stay identical; only the input changes to selecting a single line position.",
        }
      : {
          id: 11,
          kind: "choice",
          prompt: "How does Period 2's input method differ from Period 1?",
          options: [
            "You assign all 10 cards into either 'Include in ranking' (ordered) or 'Decline' before confirming (some rounds shuffled, some pre-sorted)",
            "The market mechanism and payoff rule also change",
            "You can confirm without assigning the cards",
          ],
          correct: 0,
          explanation:
            "The market rules and payment rules stay identical; you now assign all 10 cards into the two columns and set their order before confirming.",
        };
  return [q10, q11];
}

export function isQuizAnswerCorrect(
  question: QuizQuestion,
  answer: number | readonly number[],
): boolean {
  if (question.kind === "choice") {
    return typeof answer === "number" && answer === question.correct;
  }
  if (!Array.isArray(answer) || answer.length !== 3) return false;
  return (
    Math.round(Number(answer[0])) === question.correct[0] &&
    Math.round(Number(answer[1])) === question.correct[1] &&
    Math.round(Number(answer[2])) === question.correct[2]
  );
}
