"use client";

import { useState } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import styles from "../components/room.module.css";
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

type ExampleCase = "both" | "declineP3" | "declineBoth";

function InteractiveFourByFour({ context }: { context: WordingContext }) {
  const language = useExperimentLanguage();
  const t = translator(language);
  const v = getVocab(language, context);
  const [selected, setSelected] = useState<ExampleCase>("both");

  const stepsByCase: Record<ExampleCase, string[]> = {
    both: [
      t(
        `ステップ1：P1は${v.firmB}、P2は${v.firmC}、P3は${v.myFirm}、P4は${v.firmD}へ応募します。`,
        `第 1 步：P1 申请${v.firmB}，P2 申请${v.firmC}，P3 申请${v.myFirm}，P4 申请${v.firmD}。`,
        `Step 1: P1 applies to ${v.firmB}, P2 to ${v.firmC}, P3 to ${v.myFirm}, and P4 to ${v.firmD}.`,
      ),
      t(
        `ステップ2：どの${v.firm}も1人ずつ${v.holdVerb}し、新しい応募がないため終了します。`,
        `第 2 步：每家${v.firm}各自${v.holdVerb} 1 人，不再有新申请，流程结束。`,
        `Step 2: Each ${v.firm} holds one ${v.applicant}, and no new applications remain.`,
      ),
    ],
    declineP3: [
      t(
        `ステップ1：P1は${v.firmB}、P2は${v.firmC}、P3は${v.myFirm}、P4は${v.firmD}へ応募します。あなたはP3を順位に入れていないため断ります。`,
        `第 1 步：P1→${v.firmB}、P2→${v.firmC}、P3→${v.myFirm}、P4→${v.firmD}。因您未将 P3 列入顺位，您谢绝了 P3。`,
        `Step 1: P1→${v.firmB}, P2→${v.firmC}, P3→${v.myFirm}, P4→${v.firmD}. Because P3 is not in your ranking, you decline P3.`,
      ),
      t(
        `ステップ2：P3は次の${v.firmB}へ応募します。${v.firmB}はP3をP1より高く評価するため、P3を${v.holdVerb}してP1を断ります。`,
        `第 2 步：P3 转向${v.firmB}。${v.firmB}对 P3 的评分高于 P1，于是${v.holdVerb} P3 并谢绝 P1。`,
        `Step 2: P3 applies next to ${v.firmB}. ${v.firmB} rates P3 above P1, so ${v.firmB} holds P3 and declines P1.`,
      ),
      t(
        `ステップ3：P1は次の${v.myFirm}へ応募します。あなたはP1を${v.holdVerb}し、新しい応募がなくなって終了します。`,
        `第 3 步：P1 转向${v.myFirm}。您${v.holdVerb} P1，不再有新申请，流程结束。`,
        `Step 3: P1 applies next to ${v.myFirm}. You hold P1 and the process ends.`,
      ),
    ],
    declineBoth: [
      t(
        `ステップ1〜2：P3を断るとP3→${v.firmB}でP1が断られ、P1が${v.myFirm}へ応募します。`,
        `第 1–2 步：与上一情形相同，谢绝 P3 后 P3→${v.firmB} 导致 P1 转向${v.myFirm}。`,
        `Steps 1–2: Just as before, declining P3 sends P3→${v.firmB}, which sends P1 to ${v.myFirm}.`,
      ),
      t(
        `ステップ3：あなたはP1も順位に入れていないため断ります。P1は${v.firmC}へ応募し、${v.firmC}はP2を断ります。`,
        `第 3 步：因您也未将 P1 列入顺位，您谢绝 P1。P1 转向${v.firmC}，${v.firmC}谢绝 P2。`,
        `Step 3: You also decline P1. P1 applies to ${v.firmC}, and ${v.firmC} declines P2.`,
      ),
      t(
        `ステップ4：P2→${v.firmD}でP4が断られ、P4→${v.firmC}も断られて${v.wishList}が尽きます。あなたは誰も確定できません。`,
        `第 4 步：P2→${v.firmD} 使 P4 被谢绝，P4→${v.firmC} 再次被谢绝后清单耗尽，您无人确定。`,
        `Step 4: P2→${v.firmD} displaces P4, ${v.firmC} declines P4, and lists end. Nobody is finalized for you.`,
      ),
    ],
  };

  const outcomeLine: Record<ExampleCase, string> = {
    both: t(
      "結果：P3が確定 → 35点",
      "结果：确定 P3 → 35 分",
      "Outcome: P3 finalized → 35 points",
    ),
    declineP3: t(
      "結果：P1が確定 → 90点",
      "结果：确定 P1 → 90 分",
      "Outcome: P1 finalized → 90 points",
    ),
    declineBoth: t(
      "結果：誰も確定せず → 0点",
      "结果：无人确定 → 0 分",
      "Outcome: Nobody finalized → 0 points",
    ),
  };

  return (
    <div className={styles.ruleBody}>
      <FourByFourReferenceTable context={context} />
      <div
        className="matching-actions"
        role="group"
        aria-label={t("例題のケース", "示例情形", "Example cases")}
      >
        <button
          type="button"
          className={`button small-button ${selected === "both" ? "primary" : "secondary"}`}
          onClick={() => setSelected("both")}
        >
          {t("2人とも順位に入れる", "2 人都列入顺位", "Include both")}
        </button>
        <button
          type="button"
          className={`button small-button ${selected === "declineP3" ? "primary" : "secondary"}`}
          onClick={() => setSelected("declineP3")}
        >
          {t("P3を断る", "谢绝 P3", "Decline P3")}
        </button>
        <button
          type="button"
          className={`button small-button ${selected === "declineBoth" ? "primary" : "secondary"}`}
          onClick={() => setSelected("declineBoth")}
        >
          {t("2人とも断る", "2 人都谢绝", "Decline both")}
        </button>
      </div>
      <div className={styles.exampleTrace} aria-live="polite">
        {stepsByCase[selected].map((line, i) => (
          <p key={i}>{line}</p>
        ))}
        <p className={styles.exampleOutcome}>{outcomeLine[selected]}</p>
      </div>
    </div>
  );
}

export function FormatExplanationBlock({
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
          `10枚の${v.candidate}カードを1枚ずつ「順位に入れる」欄または「断る」欄に移します。`,
          `您需要将 10 张${v.candidate}卡片逐一移入“放入顺位”栏或“谢绝”栏。`,
          `Move each of the 10 ${v.candidate} cards into either the 'Include in ranking' column or the 'Decline' column.`,
        )}
      </p>
      <ul className={styles.ruleList}>
        <li>
          {t(
            "「順位に入れる」欄では、上にある候補ほど順位が高くなります（順番の入れ替えができます）。",
            "在“放入顺位”栏中，位置越靠上顺位越高（可随时调整先后顺序）。",
            "In 'Include in ranking', cards placed higher have higher rank (you can reorder them anytime).",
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

export function RulesWalkthroughP1({
  context,
  period1Format,
  totalRounds,
  baseYenPerPoint,
  quizEnabled,
  practiceEnabled,
  busy,
  onStart,
}: {
  context: WordingContext;
  period1Format: "T" | "L";
  totalRounds: number;
  baseYenPerPoint: number;
  quizEnabled: boolean;
  practiceEnabled: boolean;
  busy: boolean;
  onStart: () => void;
}) {
  const language = useExperimentLanguage();
  const t = translator(language);
  const v = getVocab(language, context);
  const [step, setStep] = useState(0);
  const yen3 = baseYenPerPoint * 3;

  const slides = [
    {
      title: t("1. 市場と役割", "1. 市场与角色", "1. Market & role"),
      body: (
        <div className={styles.ruleBody}>
          <p>
            {t(
              `この実験には${v.firm}と${v.applicant}が登場します。あなたは1つの${v.firm}の担当者で、${v.slot}です。${v.otherFirms}とすべての${v.applicant}はロボットで、他の人間の参加者と同じ市場に入ることはありません。`,
              `本实验包含${v.firm}与${v.applicant}。您担任其中 1 家${v.firm}的负责人，名额为${v.slot}。${v.otherFirms}与全部${v.applicant}均由计算机扮演，您不会与其他人类参与者进入同一市场。`,
              `This experiment consists of ${v.firm}s and ${v.applicant}s. You act as one ${v.firm} with ${v.slot}. All ${v.otherFirms} and all ${v.applicant}s are computers; no other human participant enters your market.`,
            )}
          </p>
          <ul className={styles.ruleList}>
            <li>
              {t(
                `各${v.applicant}には1〜100点の評価点が付きます。評価点はラウンドごとに無作為に決まり、1〜100のすべての整数が同じ確率で出ます。`,
                `每位${v.applicant}对应 1–100 分的评分。评分在每轮独立随机抽取，1–100 的每个整数等概率出现。`,
                `Each ${v.applicant} has an evaluation score from 1 to 100, drawn independently and uniformly at random each round.`,
              )}
            </li>
            <li>
              {t(
                `${v.myFirm}を${v.wishList}に入れている${v.applicant}を「${v.candidate}」と呼びます。本番の市場は小さい市場（10社・全員が10社に応募）と大きい市場（2000社・各応募者が無作為に10社に応募）があり、大きい市場ではちょうど10人が${v.wishList}に入れている席が割り当てられるため、画面の${v.candidate}は毎回10人です。`,
                `将${v.myFirm}列入${v.wishList}的${v.applicant}称为“${v.candidate}”。正式市场包括小市场（10家、每人填报全部10家）与大市场（2000家、每人随机填报10家）；在大市场中系统为您分配恰好有10人填报的席位，因此屏幕上每轮都显示 10 名${v.candidate}。`,
                `Those who include ${v.myFirm} on their ${v.wishList} are your '${v.candidate}s'. Main rounds include small markets (10 each, listing all 10) and large markets (2,000 each, each listing 10 at random, where you are assigned a seat listed by 10 applicants), so you always see 10 ${v.candidate}s.`,
              )}
            </li>
          </ul>
        </div>
      ),
    },
    {
      title: t("2. 決定の仕組み", "2. 匹配流程", "2. How matching works"),
      body: (
        <div className={styles.ruleBody}>
          <ul className={styles.ruleList}>
            <li>
              {t(
                `各${v.applicant}は、自分の${v.wishList}の上から順に1か所ずつ応募します。断られた${v.firm}には二度と応募せず、次の${v.firm}へ進みます。`,
                `每位${v.applicant}按其${v.wishList}从上到下依次申请。被谢绝后不会再向同一${v.firm}申请，而是转向下一家。`,
                `Each ${v.applicant} applies down their ${v.wishList} one by one. Once declined, they never re-apply there and move to the next entry.`,
              )}
            </li>
            <li>
              {t(
                `${v.otherFirms}はどの${v.applicant}も断らず、手元の応募のうち評価点が一番高い1人を${v.holdVerb}し、残りを断ります。`,
                `${v.otherFirms}不会预先谢绝任何人，总是${v.holdVerb}当前收到申请中评分最高的 1 人，谢绝其余申请。`,
                `${v.otherFirms} never decline anyone in advance; they always ${v.holdVerb} the highest-evaluated ${v.applicant} so far and decline the rest.`,
              )}
            </li>
            <li>
              {t(
                `あなたは、${v.candidate}のうち順位に入れる人とその順位を決めます。順位に入れなかった${v.candidate}からの応募は、誰も${v.holdVerb}していなくても断ります。順位に入れた${v.candidate}の間では、順位の高い方を${v.holdVerb}します。`,
                `您决定将哪些${v.candidate}列入顺位及其先后顺序。未列入顺位的${v.candidate}即使当前名额空缺也会被谢绝；列入顺位的${v.candidate}之间，顺位更高者会被${v.holdVerb}。`,
                `You choose which ${v.candidate}s to include in your ranking and in what order. Anyone omitted is always declined even if your slot is empty; among included ${v.candidate}s, you ${v.holdVerb} the higher-ranked one.`,
              )}
            </li>
            <li>
              {t(
                `新しい応募がなくなった時点で、${v.holdVerb}している${v.applicant}で${v.confirmVerb}します。確定した${v.applicant}の評価点があなたの得点になり、誰も確定できなければ0点です。`,
                `当不再有新申请时，当前${v.holdVerb}的${v.applicant}即${v.confirmVerb}。该${v.applicant}的评分即为您的得分；若无人确定则为 0 分。`,
                `When no new applications remain, the held ${v.applicant} is ${v.confirmVerb}. Their evaluation is your score, or 0 if nobody is finalized.`,
              )}
            </li>
          </ul>
        </div>
      ),
    },
    {
      title: t("3. 4×4の例題で確認", "3. 4×4 示例演示", "3. 4x4 example"),
      body: <InteractiveFourByFour context={context} />,
    },
    {
      title: t(
        "4. 第1期の入力方法と報酬",
        "4. 第1阶段输入方式与报酬",
        "4. Period 1 input & payment",
      ),
      body: (
        <div className={styles.ruleBody}>
          <FormatExplanationBlock format={period1Format} context={context} />
          <div className={styles.marketInfoBanner}>
            <strong>
              {t("報酬の決まり方", "报酬计算方式", "Payment rule")}
            </strong>
            <p>
              {t(
                `練習ラウンドは無報酬です。最後の回答を提出すると、本番の全${totalRounds}ラウンド（第1期・第2期）から等確率で1ラウンドが選ばれ、そのラウンドの得点 × 換算率（通常 1点＝${baseYenPerPoint}円、3倍ブロック 1点＝${yen3}円）が成績報酬になります。`,
                `练习轮不计酬。提交最后一轮时，系统从全部 ${totalRounds} 轮正式实验（第1阶段与第2阶段）中等概率抽取 1 轮，按该轮得分 × 兑换率（常规 1分＝${baseYenPerPoint}日元，3倍区块 1分＝${yen3}日元）计算绩效报酬。`,
                `Practice rounds are unpaid. When you submit the last round, 1 round is drawn with equal probability from all ${totalRounds} main rounds (Periods 1 & 2) and paid at ${baseYenPerPoint} JPY/pt in 1x blocks or ${yen3} JPY/pt in 3x blocks.`,
              )}
            </p>
            <p className={styles.stageNote}>
              {t(
                "ラウンドごとの制限時間はありませんが、一定時間を過ぎると決定を促す表示が出ます。途中の合計点は表示されません。",
                "每轮不设强制倒计时，超过一定时间后仅会显示柔和提示。实验过程中不显示累计得分。",
                "There is no hard countdown timer; a gentle prompt appears if a round runs long. Cumulative points are not shown between rounds.",
              )}
            </p>
          </div>
        </div>
      ),
    },
  ];

  const isLast = step === slides.length - 1;
  const finishLabel = quizEnabled
    ? t(
        "確認テスト（9問）へ進む",
        "进入理解测试（9题）",
        "Start quiz (9 questions)",
      )
    : practiceEnabled
      ? t("練習ラウンドへ進む", "进入练习轮", "Start practice")
      : t("本番へ進む", "进入正式实验", "Start main rounds");

  return (
    <section className="panel matching-card">
      <div className={styles.walkthroughHeader}>
        <h2>{slides[step].title}</h2>
        <span className={styles.walkthroughStep}>
          {step + 1} / {slides.length}
        </span>
      </div>
      {slides[step].body}
      <div className="matching-actions">
        {step > 0 && (
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
          >
            {t("前へ", "上一步", "Back")}
          </button>
        )}
        {!isLast ? (
          <button
            type="button"
            className="button primary"
            disabled={busy}
            onClick={() => setStep((s) => Math.min(slides.length - 1, s + 1))}
          >
            {t("次へ", "下一步", "Next")}
          </button>
        ) : (
          <button
            type="button"
            className="button primary"
            disabled={busy}
            onClick={onStart}
          >
            {finishLabel}
          </button>
        )}
      </div>
    </section>
  );
}

export function RulesBriefingP2({
  context,
  period2Format,
  quizEnabled,
  practiceEnabled,
  busy,
  onContinue,
}: {
  context: WordingContext;
  period2Format: "T" | "L";
  quizEnabled: boolean;
  practiceEnabled: boolean;
  busy: boolean;
  onContinue: () => void;
}) {
  const language = useExperimentLanguage();
  const t = translator(language);
  const nextLabel = quizEnabled
    ? t(
        "第2期の確認テスト（2問）へ",
        "进入第2阶段测试（2题）",
        "Start Period 2 quiz (2 questions)",
      )
    : practiceEnabled
      ? t("第2期の練習ラウンドへ", "进入第2阶段练习", "Start Period 2 practice")
      : t("第2期の本番へ進む", "开始第2阶段", "Start Period 2");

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
      <div className="matching-actions">
        <button
          type="button"
          className="button primary"
          disabled={busy}
          onClick={onContinue}
        >
          {nextLabel}
        </button>
      </div>
    </section>
  );
}
