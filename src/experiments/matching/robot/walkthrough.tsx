"use client";

import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import styles from "../components/room.module.css";
import { periodEntryStage, type ParticipantState } from "./protocol";
import { FOUR_BY_FOUR_DATA, getVocab, type WordingContext } from "./tasks";

export function FourByFourReferenceTable({
  context,
}: {
  context: WordingContext;
}) {
  const language = useExperimentLanguage();
  const t = translator(language);
  const v = getVocab(language, context);

  const firmLabel = (id: "YOU" | "B" | "C" | "D") => {
    if (id === "YOU") return v.myFirm;
    if (id === "B") return v.firmB;
    if (id === "C") return v.firmC;
    return v.firmD;
  };

  return (
    <div className={styles.ruleBody}>
      <div className={styles.exampleTableScroll}>
        <table>
          <thead>
            <tr>
              <th scope="col">{v.applicant}</th>
              <th scope="col">{v.wishList}</th>
              <th scope="col">
                {t("あなたの評価点", "您的评分", "Your score")}
              </th>
            </tr>
          </thead>
          <tbody>
            {FOUR_BY_FOUR_DATA.applicants.map((a) => (
              <tr key={a.id}>
                <th scope="row">{a.id}</th>
                <td>{a.list.map(firmLabel).join(" → ")}</td>
                <td>{a.myValue}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.stageNote}>
        {t(
          `${v.otherFirms}の評価順：${v.firmB}は P3 > P1、${v.firmC}は P1 > P4 > P2、${v.firmD}は P2 > P4。${v.myFirm}の${v.candidate}は P1（90点）と P3（35点）の2人です。`,
          `${v.otherFirms}的评价顺序：${v.firmB}为 P3 > P1，${v.firmC}为 P1 > P4 > P2，${v.firmD}为 P2 > P4。${v.myFirm}的${v.candidate}为 P1（90分）与 P3（35分）共 2 人。`,
          `${v.otherFirms}' order: ${v.firmB} prefers P3 > P1, ${v.firmC} prefers P1 > P4 > P2, ${v.firmD} prefers P2 > P4. Your ${v.candidate}s are P1 (90 pts) and P3 (35 pts).`,
        )}
      </p>
    </div>
  );
}

function FormatExplanationBlock({
  format,
  context,
}: {
  format: "T" | "L";
  context: WordingContext;
}) {
  const language = useExperimentLanguage();
  const t = translator(language);
  const v = getVocab(language, context);

  if (format === "T") {
    return (
      <div className={styles.ruleBody}>
        <p>
          {t(
            `評価点の高い順に並んだ10枚の${v.candidate}カードの間に、線を1本引きます。`,
            `10 张${v.candidate}卡片已按评分从高到低排列，您在卡片之间选择 1 个划线位置。`,
            `10 ${v.candidate} cards are sorted from highest to lowest score. You choose 1 line position.`,
          )}
        </p>
        <ul className={styles.ruleList}>
          <li>
            {t(
              "線より上の候補は、評価点の高い順に順位に入ります。",
              "线上方的候选人按评分从高到低列入您的顺位名单。",
              "Candidates above the line are included in your ranking from highest to lowest score.",
            )}
          </li>
          <li>
            {t(
              "線より下の候補は断ります（全員を順位に入れる位置から、全員を断る位置まで11か所から選べます）。",
              "线下方的候选人将被谢绝（共 11 个位置，从全部列入到全部谢绝均可选择）。",
              "Candidates below the line are declined (11 positions, from including all to declining all).",
            )}
          </li>
          <li>
            {t(
              "最初の状態では線は選ばれていません。線の位置を選んでから確定ボタンを押してください。",
              "初始界面没有默认划线，请先点击选择一个位置后再点确认。",
              "No line is preselected. Pick a line position, then press Confirm.",
            )}
          </li>
        </ul>
      </div>
    );
  }

  return (
    <div className={styles.ruleBody}>
      <p>
        {t(
          `10枚の${v.candidate}カードを1枚ずつ受入可能欄またはお断り欄に移します。`,
          `您需要将 10 张${v.candidate}卡片逐一移入“可接受”栏或“谢绝”栏。`,
          `Move each of the 10 ${v.candidate} cards into either the 'Accept' column or the 'Decline' column.`,
        )}
      </p>
      <ul className={styles.ruleList}>
        <li>
          {t(
            "受入可能欄では、上にある候補ほど順位が高くなります（順番の入れ替えができます）。",
            "在“可接受”栏中，位置越靠上顺位越高（可随时调整先后顺序）。",
            "In 'Accept', cards placed higher have higher rank (you can reorder them anytime).",
          )}
        </li>
        <li>
          {t(
            "最初の状態では、どのカードもどちらの欄にも入っていません。10枚すべてを振り分けると確定ボタンが押せます。",
            "初始界面所有卡片均未分配，全部 10 张分配完毕后方可点击确认。",
            "All cards start unassigned. Once all 10 cards are placed in either column, you can press Confirm.",
          )}
        </li>
        <li>
          {t(
            "ラウンドによって、最初のカードが無作為な順で並ぶ場合と、評価点の高い順で並ぶ場合があります。",
            "不同轮次中，初始卡片可能按随机顺序排列，也可能按评分从高到低排列。",
            "Depending on the round, the initial cards appear either in random order or sorted from highest to lowest score.",
          )}
        </li>
      </ul>
    </div>
  );
}

type ActivityActionProps = {
  busy: boolean;
  onContinue: (guided: boolean) => void;
};

export function ActivityActions({
  guide,
  busy,
  onContinue,
}: ActivityActionProps & { guide: "auto" | "optional" | "off" }) {
  const t = translator(useExperimentLanguage());
  return (
    <div className="matching-actions">
      {guide === "optional" && (
        <button
          type="button"
          className="button secondary"
          disabled={busy}
          onClick={() => onContinue(true)}
        >
          {t("ガイド付きで練習", "带导览练习", "Guided practice")}
        </button>
      )}
      <button
        type="button"
        className="button primary"
        disabled={busy}
        onClick={() => onContinue(guide === "auto")}
      >
        {t("次へ", "下一步", "Next")}
      </button>
    </div>
  );
}

export function RulesBriefingP2({
  participant,
  busy,
  onContinue,
}: ActivityActionProps & { participant: ParticipantState }) {
  const language = useExperimentLanguage();
  const t = translator(language);
  const { context, period2Format } = participant;
  // Older briefing snapshots stored the first period's question count here.
  const quizCount = participant.quizCount > 2 ? 2 : participant.quizCount;
  const nextStage = periodEntryStage(participant, 2);
  const nextActivity =
    nextStage === "quiz_p2"
      ? t(
          `次は第2期の確認テスト（全${quizCount}問）です。`,
          `接下来是第 2 阶段确认测试（共 ${quizCount} 题）。`,
          `Next is the Period 2 quiz (${quizCount} ${quizCount === 1 ? "question" : "questions"}).`,
        )
      : nextStage === "practice_p2"
        ? t(
            "次は第2期の練習です。",
            "接下来是第 2 阶段练习。",
            "Next is Period 2 practice.",
          )
        : t(
            "次は第2期の本番ラウンドです。",
            "接下来进入第 2 阶段的正式轮次。",
            "Next are the Period 2 main rounds.",
          );

  return (
    <section className="panel matching-card">
      <h2>
        {t(
          "第2期：入力方式の切り替え",
          "第 2 阶段：输入方式切换",
          "Period 2: New input format",
        )}
      </h2>
      <p>
        {t(
          "ここからは第2期です。市場の仕組み・評価点の決まり方・報酬のルールは第1期とまったく同じで、入力方式だけが変わります。",
          "接下来进入第 2 阶段。市场机制、评分方式与报酬规则与第 1 阶段完全相同，仅改变输入方式。",
          "Period 2 begins now. The market mechanism, evaluation scores, and payment rules are unchanged; only the input format changes.",
        )}
      </p>
      <FormatExplanationBlock format={period2Format} context={context} />
      <p>{nextActivity}</p>
      <ActivityActions
        guide={nextStage === "practice_p2" ? "optional" : "off"}
        busy={busy}
        onContinue={onContinue}
      />
    </section>
  );
}

export function CutoffRules({
  rate,
  osf,
  context,
  total,
}: {
  context: WordingContext;
  total: number;
  rate: number;
  osf: boolean;
}) {
  const language = useExperimentLanguage(),
    t = translator(language),
    v = getVocab(language, context);
  return (
    <>
      <h2>{t("基準点の選び方", "如何选择分数线", "Choosing a cutoff")}</h2>
      <p>
        {t(
          `あなたは1つの${v.firm}を担当します。9市場、全${total}ラウンドです。各回、評価点の分布を見て、0〜95点の基準点（5点刻み）か「全員を断る」を選びます。基準点以上の人だけが選考対象です。`,
          `你负责一个${v.firm}，共 9 个市场、${total} 轮。每轮查看评分分布，选择 0 到 95 分的分数线（每 5 分一档），也可以全部拒绝。达到分数线的人才有资格被接收。`,
          `You manage one ${v.firm} across nine markets and ${total} rounds. Review the scores and select a cutoff from 0 to 95 in steps of five, or decline everyone. Only applicants at or above your cutoff are eligible.`,
        )}
      </p>
      <p>
        {t(
          "応募者は第1希望から順に応募し、断られると次へ進みます。再応募はできません。各枠は1人分で、対象者のうち評価点が最も高い人を仮に保留します。他のロボットの基準点は0です。",
          "申请者按志愿顺序申请，被拒后转向下一志愿，不能重复申请。每个名额只暂留符合条件且评分最高的一人。其他机器人的分数线为 0。",
          "Applicants apply in preference order. Rejected applicants move to their next choice and cannot reapply. Each place holds the highest-scoring eligible applicant so far. Other robots use a cutoff of zero.",
        )}
      </p>
      <p>
        {t(
          `最後に残った人の評価点が得点です。誰も残らなければ0点です。本番から同じ確率で1回を抽選し、1点${rate}円で計算します。`,
          `最终接收者的评分就是本轮得分，空缺得 0 分。从正式轮次中等概率抽取一轮，每分 ${rate} 日元。`,
          `You earn the final match’s score, or zero if unmatched. One main round is drawn with equal probability and pays ${rate} JPY per point.`,
        )}
        {osf &&
          t(
            " マッチングの成果報酬は約107円単位で切り上げ、参加報酬と合わせて支払います。",
            " Matching 奖金单独按约107日元向上取整，与参与费一并发放。",
            " The Matching bonus is rounded up separately in units of about 107 JPY and paid together with the participation fee.",
          )}
      </p>
    </>
  );
}
