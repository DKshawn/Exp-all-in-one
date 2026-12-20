import { defaultAlpha, payoff } from "../allocation";
import { fixedGroupCount } from "../protocol";

export function seniorQuizFor(alpha = defaultAlpha) {
  const first = payoff(10, 20, alpha);
  const second = payoff(20, 100, alpha);
  return [
    {
      question:
        "あなたは個人口座に10点・グループ口座に10点を割り振りました。結果、全員のグループ口座への振込額の合計は20点になりました。この時、あなたの点数はいくらですか。",
      options: [
        alpha === 1
          ? "個人口座10点 + (グループ口座の合計20点 ÷ 5) = 14点"
          : "個人口座10点 + グループ口座の合計20点 = 30点",
        `個人口座10点 + ${alpha} × (グループ口座の合計20点) = ${first}点`,
      ],
      correct: 1,
      explanation: `個人口座の10点に、グループ口座の合計20点の${alpha}倍（${payoff(20, 20, alpha)}点）を加えると、${first}点です。`,
    },
    {
      question:
        "あなたを含むグループの全員が20点すべてをグループ口座に振り込みました(計100点)。このとき、あなたの点数はいくらですか。",
      options: [
        alpha === 1
          ? "個人口座0点 + (グループ口座の合計100点 ÷ 5) = 20点"
          : "個人口座0点 + グループ口座の合計100点 = 100点",
        `個人口座0点 + ${alpha} × (グループ口座の合計100点) = ${second}点`,
      ],
      correct: 1,
      explanation: `個人口座は0点です。グループ口座の合計100点の${alpha}倍で、${second}点です。`,
    },
    {
      question:
        "あなたを含むメンバー全員が、グループ口座に1点も振り込みませんでした(=グループ口座の合計額は0点)。このとき、",
      options: null,
      correct: 20,
      explanation:
        "グループ口座の合計は0点なので、個人口座に残った20点があなたの得点です。",
    },
    {
      question: "グループのメンバーは最後まで同じですか？",
      options: ["途中で入れ替わることがある", "必ず同じ", "毎回全員入れ替わる"],
      correct: 0,
      explanation: "途中でメンバーが入れ替わる場合があります。",
    },
    {
      question:
        "もし制限時間内に回答しなかった場合、グループ口座に振り込む点数はいくつになりますか?",
      options: [
        "強制的に0点",
        "前回のグループ口座への配分を引き継ぐ(初回のみ0点)",
      ],
      correct: 1,
      explanation: "時間切れでは前の回の配分を用います。第1回は0点です。",
    },
  ];
}
export const seniorQuiz = seniorQuizFor();
export const debrief =
  "移る人は、半数の組では直前4回のグループ口座への配分が最も少なかった人です。同点なら無作為に1人を選びました。残りの組では、それ以外の4人から無作為に1人を選びました。どちらの方法を使うかは無作為に割り当てました。得点の計算式は全員共通です。";
export function integratedDebrief(size: number) {
  const fixed = fixedGroupCount(size);
  const intro = fixed
    ? `全${size / 5}組のうち${fixed}組を抽選で固定組とし、メンバーを変えません。残りの${size / 5 - fixed}組`
    : "全4組";
  return (
    "第9回と第17回に全員の表示IDを更新する設計です。" +
    intro +
    "は毎回2組ずつペアを作り、1人ずつ入れ替えます。交換する組の半数では、直前4回のグループ口座への配分が最も少なかった人を選びました。同点の場合はその中から無作為に1人を選びました。残りの交換組では、その人を除く4人の中から無作為に1人を選びました。どちらの方法を使うかは抽選で決めました。得点の計算式は全員共通です。"
  );
}
