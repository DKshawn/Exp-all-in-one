"use client";
import { useState } from "react";
import type { translator } from "@/lib/ui-language";
import {
  marketStructureDetail,
  marketStructureName,
} from "../components/labels";
import type { MarketParameters, Structure } from "./market";
import type { ScoringConfig } from "./protocol";
import type { RiskConfig } from "./tasks";
import styles from "../components/room.module.css";

type Translate = ReturnType<typeof translator>;

export type RulesProps = {
  t: Translate;
  opponents: "students" | "robots" | "simulated";
  n: number;
  rounds: number;
  structures: Structure[];
  parameters: MarketParameters;
  scoring: ScoringConfig;
  riskTask: RiskConfig;
  roundTimeLimitSec: number | null;
  next: () => void;
  busy: boolean;
};

export function RulesReference({
  t,
  opponents,
  structures,
  parameters,
}: Pick<RulesProps, "t" | "opponents" | "structures" | "parameters">) {
  return (
    <details className={styles.rulesRef}>
      <summary className="button secondary small-button">
        {t("ルール要点を確認", "查看规则要点", "Review rules")}
      </summary>
      <ul>
        <li>
          {t(
            "各社の採用枠は1人。応募者は志望順に申し込み、各社は受け入れ範囲内で最も順位の高い1人だけを仮に保留します。",
            "每家公司只招 1 人。应聘者按志愿顺序申请，每家公司仅暂留接受范围内排名最高的 1 人。",
            "Each firm has one job. Applicants propose in preference order, and each firm temporarily holds its single highest-ranked acceptable applicant.",
          )}
        </li>
        <li>
          {t(
            "範囲外の応募者は、自社が空席でも必ず断ります。断られた応募者は次の志望先へ申し込みます。",
            "超出接受范围的应聘者即使本公司当前空缺也会被直接拒绝；被拒者转向其下一志愿。",
            "Applicants outside your cutoff are always rejected even if you are vacant; rejected applicants propose to their next choice.",
          )}
        </li>
        <li>
          {t(
            "1位は100点、順位 r は 100 × (L − r + 1) / L 点。空席は0点です。L は自社を志望リストに入れた応募者数で、割合は L に掛けて切り上げます。",
            "第 1 名得 100 分，第 r 名得 100 × (L − r + 1) / L 分，空缺得 0 分。L 是把本公司列入志愿名单的应聘者数，比例按 L 向上取整。",
            "Rank 1 earns 100 pts, rank r earns 100 × (L − r + 1) / L pts, and a vacancy earns 0. L is the number of applicants who listed your firm, and percentages round up on L.",
          )}
        </li>
        <li>
          {opponents === "robots"
            ? t(
                "他社はすべてロボットで、常に候補者全員（100%）を受け入れます。選好は毎ラウンド無作為に引き直します。",
                "其他公司均为机器人，始终接受全部候选人（100%）。每轮偏好完全重新随机抽签。",
                "Other firms are robots that always accept 100% of their candidates. Preferences are freshly redrawn each round.",
              )
            : t(
                "同じグループの他社も各自で採用範囲を選びます。選好は毎ラウンド無作為に引き直します。",
                "同组其他公司也会各自选择接受范围。每轮偏好完全重新随机抽签。",
                "Other firms in your group choose their own cutoffs each round. Preferences are freshly redrawn each round.",
              )}
        </li>
        {structures.includes("short") && (
          <li>
            {marketStructureName("short", parameters, t)}:{" "}
            {marketStructureDetail("short", parameters, t)}
          </li>
        )}
      </ul>
    </details>
  );
}

export function RulesWalkthrough({
  t,
  opponents,
  n,
  rounds,
  structures,
  parameters,
  scoring,
  riskTask,
  roundTimeLimitSec,
  next,
  busy,
}: RulesProps) {
  const [step, setStep] = useState(0);
  const totalSteps = 5;
  const isLastStep = step + 1 === totalSteps;
  const stepTitles = [
    t("役割と得点", "角色与得分", "Role and points"),
    t("仕組み①：応募と保留", "机制①：申请与暂留", "DA ①: Proposals & holds"),
    t(
      "仕組み②：保留の入れ替わり",
      "机制②：暂留顶替与连锁",
      "DA ②: Displacement chain",
    ),
    t(
      "仕組み③：採用範囲の効果",
      "机制③：接受范围的作用",
      "Cutoff: How range works",
    ),
    t(
      "市場構造と候補者数 L",
      "市场结构与候选人数 L",
      "Structures & candidates L",
    ),
  ];

  const scoringNote =
    scoring.mode === "sample"
      ? t(
          `最終得点は、各市場構造から無作為に選んだ${scoring.perStructure}ラウンド分の合計で決まります（終了時に公開）。`,
          `最终积分将从每种市场结构中随机抽取 ${scoring.perStructure} 轮汇总计算（实验结束时公布抽中轮次）。`,
          `Your final round score is the sum of ${scoring.perStructure} randomly drawn ${scoring.perStructure === 1 ? "round" : "rounds"} per market structure (revealed at the end).`,
        )
      : t(
          `全${rounds}ラウンドの得点の合計が実験得点になります。`,
          `全部 ${rounds} 轮的得分总和计入最终实验积分。`,
          `Your score is the sum of points across all ${rounds} rounds.`,
        );

  const lotteryNote =
    riskTask.mode === "off"
      ? null
      : riskTask.scored
        ? t(
            "全ラウンド終了後にくじ選択があり、抽選結果も最終得点に加算されます。",
            "所有轮次结束后还有一次彩票选择，抽签结果也会计入最终积分。",
            "After the last round, a lottery choice is drawn and added to your final score.",
          )
        : t(
            "全ラウンド終了後に仮想のくじ選択があります（得点には加算しません）。",
            "所有轮次结束后有一道假设性彩票选择（不计入实验积分）。",
            "After the last round, there is a hypothetical lottery choice (not added to your score).",
          );

  return (
    <>
      <div className={styles.walkthroughHeader}>
        <h2>{stepTitles[step]}</h2>
        <span className={styles.walkthroughStep}>
          {t(
            `手順 ${step + 1} / ${totalSteps}`,
            `第 ${step + 1} 步（共 ${totalSteps} 步）`,
            `Step ${step + 1} of ${totalSteps}`,
          )}
        </span>
      </div>

      {step === 0 && (
        <div className={styles.ruleBody}>
          <p>
            {opponents === "simulated"
              ? t(
                  `あなたは企業1（採用枠1人・市場全体${n}社）を担当します。他社は自動で範囲を選び、ロボットの応募者が志望順に応募します。`,
                  `你负责公司 1（只招 1 人，本市场共 ${n} 家公司）。其他公司自动选择接受范围，机器人应聘者按真实志愿申请。`,
                  `You run Firm 1 (one opening; ${n} firms total). Other firms automatically choose cutoffs, and robot applicants propose in preference order.`,
                )
              : opponents === "students"
                ? t(
                    `あなたも同じグループの参加者も1人1社（採用枠1人・全${n}社）を担当します。応募者はロボットで、志望順に応募します。`,
                    `你和同组同学各经营一家只招 1 人的公司（本组共 ${n} 家公司）。应聘者为机器人，按真实志愿顺序申请。`,
                    `You and each student in your group run one firm with one opening (${n} firms total). Robot applicants propose in preference order.`,
                  )
                : t(
                    `あなたは採用枠1人の企業（市場全体${n}社）を担当します。応募者はロボットで志望順に応募し、他社は常に全候補（100%）を受け入れます。`,
                    `你代表一家只招 1 人的公司（本市场共 ${n} 家公司）。应聘者为机器人按志愿申请，其他公司始终接受全部候选人（100%）。`,
                    `You run one firm with one opening (${n} firms total). Robot applicants propose in preference order, and all other firms accept 100% of their candidates.`,
                  )}
          </p>
          <ul className={styles.ruleList}>
            <li>
              {t(
                "毎ラウンドの選択：自分の順位表（候補者数 L）のうち、上位 100%・75%・50%・25%・10%・5% のどこまで受け入れるかを選びます。",
                "每轮任务：从 100%、75%、50%、25%、10%、5% 六档中选择接受本公司候选人（共 L 人）的前多少比例。",
                "Your choice each round: pick what top share (100%, 75%, 50%, 25%, 10%, or 5%) of your L candidates to accept.",
              )}
            </li>
            <li>
              {t(
                "得点ルール：1位を採用すると100点、順位 r は 100 × (L − r + 1) / L 点（下位ほど低い）。誰も採用できない空席は 0 点です。",
                "得分规则：录用第 1 名得 100 分，第 r 名得 100 × (L − r + 1) / L 分（名次越靠后越低），空缺得 0 分。",
                "Scoring: Rank 1 earns 100 pts, rank r earns 100 × (L − r + 1) / L pts (lower ranks earn less), and a vacancy earns 0 pts.",
              )}
            </li>
            <li>{scoringNote}</li>
            {lotteryNote && <li>{lotteryNote}</li>}
            {roundTimeLimitSec && (
              <li>
                {t(
                  `各ラウンドの制限時間は ${roundTimeLimitSec} 秒です。時間切れになると自動で「100%（全員受け入れ）」として提出されます。`,
                  `每轮作答限时 ${roundTimeLimitSec} 秒。超时未提交将自动按「100%（全接受）」提交。`,
                  `Each round has a ${roundTimeLimitSec}-second time limit. If time runs out, 100% (accept all) is submitted automatically.`,
                )}
              </li>
            )}
          </ul>
        </div>
      )}

      {step === 1 && (
        <div className={styles.ruleBody}>
          <p>
            {t(
              "受入保留方式（DA）では、応募者が第1志望から順に応募します。各社は届いた応募の中で最も順位の高い1人だけを仮に「保留」し、残りを断ります。",
              "在延迟接受机制（DA）下，应聘者从第一志愿起依次申请。每家公司只暂时「留住」收到的申请中排名最高的 1 人，并拒绝其余人。",
              "Under Deferred Acceptance (DA), applicants propose in preference order. Each firm temporarily holds only its single highest-ranked acceptable offer and rejects the rest.",
            )}
          </p>
          <div className={styles.daDiagram} aria-hidden="true">
            <div className={styles.daFirm}>
              <b>{t("企業A", "公司 A", "Firm A")}</b>
              <span className={styles.daTagKeep}>
                {t("保留：2号", "暂留：2 号", "Hold: #2")}
              </span>
              <span className={styles.daTagReject}>
                {t("断る：1号", "拒绝：1 号", "Reject: #1")}
              </span>
            </div>
            <div className={styles.daFirm}>
              <b>{t("企業B", "公司 B", "Firm B")}</b>
              <span className={styles.daTagKeep}>
                {t("保留：3号", "暂留：3 号", "Hold: #3")}
              </span>
            </div>
            <div className={styles.daFirm}>
              <b>{t("企業C", "公司 C", "Firm C")}</b>
              <span className={styles.daTagEmpty}>
                {t("応募なし", "暂无申请", "Empty")}
              </span>
            </div>
          </div>
          <p>
            {t(
              "例：1号・2号がAへ、3号がBへ応募。Aは「2号 ＞ 1号」なので2号を保留し、1号を断ります。Bは3号を保留します。",
              "示例：1、2 号申请 A，3 号申请 B。A 认为「2 号 > 1 号」，于是暂留 2 号、拒绝 1 号；B 暂留 3 号。",
              "Example: Applicants #1 and #2 apply to A; #3 applies to B. A prefers #2 over #1, so A holds #2 and rejects #1. B holds #3.",
            )}
          </p>
        </div>
      )}

      {step === 2 && (
        <div className={styles.ruleBody}>
          <p>
            {t(
              "断られた応募者は次の志望先へ進みます。保留は確定ではないため、より望ましい応募者が後から来ると、それまで保留していた人が押し出されます。",
              "被拒绝的应聘者会转向下一志愿。由于暂留并非最终录用，如果后来者排名更高，就会顶替原本暂留的人，引发连锁申请。",
              "Rejected applicants propose to their next choice. Held offers are temporary: if a higher-ranked applicant arrives later, the previously held applicant is displaced.",
            )}
          </p>
          <div className={styles.daDiagram} aria-hidden="true">
            <div className={styles.daFirm}>
              <b>{t("企業A", "公司 A", "Firm A")}</b>
              <span className={styles.daTagKeep}>
                {t("確定：2号", "确定：2 号", "Final: #2")}
              </span>
            </div>
            <div className={styles.daFirm}>
              <b>{t("企業B", "公司 B", "Firm B")}</b>
              <span className={styles.daTagKeep}>
                {t("1号 → 保留", "1 号 → 改留", "#1 → Held")}
              </span>
              <span className={styles.daTagReject}>
                {t("3号を押し出し", "顶走 3 号", "Displaces #3")}
              </span>
            </div>
            <div className={styles.daFirm}>
              <b>{t("企業C", "公司 C", "Firm C")}</b>
              <span className={styles.daTagKeep}>
                {t("3号 → 確定", "3 号 → 确定", "#3 → Final")}
              </span>
            </div>
          </div>
          <p>
            {t(
              "Aに断られた1号がBへ応募 → Bは「1号 ＞ 3号」なので1号を保留して3号を押し出し → 3号がCへ応募。新しい応募が止まると全員の採用が確定します。",
              "被 A 拒绝的 1 号转申 B → B 更喜欢 1 号，改为暂留 1 号并顶走 3 号 → 3 号转申 C。直到没有新申请为止，所有暂留变为最终录用。",
              "#1 applies to B → B prefers #1 over #3, so B holds #1 and displaces #3 → #3 applies to C. When no proposals remain, held offers become final.",
            )}
          </p>
        </div>
      )}

      {step === 3 && (
        <div className={styles.ruleBody}>
          <p>
            {t(
              "あなたが選ぶ「受け入れる範囲」より順位が低い応募者は、その時点で自社が空席でも自動で断ります。",
              "排名在你所选「接受范围」之外的应聘者，即使本公司当前空缺也会被直接拒绝。",
              "Any applicant ranked below your chosen cutoff is automatically rejected, even if your firm currently holds no one.",
            )}
          </p>
          <div className={styles.cutoffDemo} aria-hidden="true">
            <div className={styles.cutoffDemoKeep}>
              <strong>
                {t("受け入れ（上位50%）", "接受（前 50%）", "Accept (Top 50%)")}
              </strong>
              <span>
                {t(
                  "1位（100点）・2位（75点）",
                  "第 1 名（100 分）・第 2 名（75 分）",
                  "Rank 1 (100) · Rank 2 (75)",
                )}
              </span>
            </div>
            <div className={styles.cutoffDemoReject}>
              <strong>
                {t(
                  "範囲外（必ず断る）",
                  "范围外（一律拒绝）",
                  "Outside (Always reject)",
                )}
              </strong>
              <span>
                {t(
                  "3位・4位 → 申し込まれても断る",
                  "第 3 名・第 4 名 → 申请也拒绝",
                  "Rank 3 · Rank 4 → Rejected",
                )}
              </span>
            </div>
          </div>
          <ul className={styles.ruleList}>
            <li>
              {t(
                "空席のリスク：範囲内の応募者が最後まで来なければ、自社は空席（0点）になります。",
                "空缺风险：若整轮中没有任何范围内的候选人前来申请，本公司最终将空缺（0 分）。",
                "Vacancy risk: if no candidate inside your cutoff ever applies, your firm ends up vacant (0 pts).",
              )}
            </li>
            <li>
              {t(
                "連鎖への影響：範囲外の応募者を断ると、その人は次の志望先へ応募し、他社で別の人を押し出すことがあります。",
                "连锁影响：被你拒绝的应聘者会继续申请其下一志愿，可能会在其他公司顶替出别人、改变后续申请流向。",
                "Chain effect: rejecting an applicant sends them to their next choice, which may displace someone else elsewhere in the market.",
              )}
            </li>
          </ul>
        </div>
      )}

      {step === 4 && (
        <div className={styles.ruleBody}>
          <p>
            {t(
              "候補者数 L は「自社を志望リストに含めた応募者の人数」です。選んだ割合は常に L に掛けて切り上げます。選好は毎ラウンド無作為に引き直し、他者の順位表は非公開です。",
              "「本公司候选人数 L」是指把本公司列入志愿名单的应聘者数量。你选的比例始终按 L 向上取整计算。每轮偏好完全重新随机抽签，他人名单保密。",
              "Your candidate count L is the number of applicants who included your firm on their list. Your cutoff percentage always rounds up on L. Preferences are freshly redrawn every round and other rankings stay private.",
            )}
          </p>
          <table className={styles.ruleStructures}>
            <thead>
              <tr>
                <th scope="col">
                  {t("市場構造", "市场结构", "Market structure")}
                </th>
                <th scope="col">
                  {t(
                    "特徴と候補者数 L",
                    "规则与候选人数 L",
                    "Rule and candidate count L",
                  )}
                </th>
              </tr>
            </thead>
            <tbody>
              {structures.map((st) => (
                <tr key={st}>
                  <th scope="row">{marketStructureName(st, parameters, t)}</th>
                  <td>{marketStructureDetail(st, parameters, t)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {structures.length > 1 && (
            <p>
              {t(
                `本実験では上記の${structures.length}条件を無作為な順で連続実施します。条件が切り替わる前に案内画面を表示します。`,
                `本实验将按随机顺序依次连续进行上述 ${structures.length} 种条件，每次切换结构前都会弹出阶段提示页。`,
                `You will play these ${structures.length} structures in consecutive blocks in random order, with an intro notice before each new stage.`,
              )}
            </p>
          )}
        </div>
      )}

      <div className="matching-actions">
        {step > 0 && (
          <button
            type="button"
            className="button secondary"
            onClick={() => setStep(step - 1)}
          >
            {t("前へ", "上一步", "Back")}
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          className="button primary"
          onClick={() => (isLastStep ? next() : setStep(step + 1))}
        >
          {isLastStep
            ? t("理解度を確認", "进入理解测验", "Take quiz")
            : t("次へ", "下一步", "Next")}
        </button>
      </div>
    </>
  );
}
