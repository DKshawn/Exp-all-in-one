"use client";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { StudentWaitingCard } from "@/components/student-waiting-card";
import {
  marketStructureDetail,
  marketStructureName,
} from "../components/labels";
import {
  KEEPS,
  applicantCount,
  score,
  type Keep,
  type MarketParameters,
  type Structure,
} from "./market";
import type { ParticipantState, RobotEvent, Stage } from "./protocol";
import {
  BINARY_OPTIONS,
  EG6_OPTIONS,
  localizedQuizQuestions,
  type RiskChoice,
} from "./tasks";
import { RulesReference, RulesWalkthrough } from "./walkthrough";
import styles from "../components/room.module.css";

type Translate = ReturnType<typeof translator>;
export const points = (p: number) => Number(p.toFixed(2));

export function stageLabel(s: Stage, t: Translate) {
  return {
    rules: t("ルール", "规则", "Rules"),
    quiz: t("理解度の確認", "理解测验", "Quiz"),
    practice: t("練習", "练习", "Practice"),
    practice_result: t("練習の結果", "练习结果", "Practice result"),
    ready: t("開始待ち", "等待同组就绪", "Waiting for group"),
    block_intro: t("条件の案内", "阶段说明", "Stage intro"),
    decision: t("採用範囲", "录用范围", "Decision"),
    submitted: t("他社の提出待ち", "等待同组提交", "Waiting for other firms"),
    result: t("採用結果", "录用结果", "Result"),
    risk: t("くじの選択", "彩票选择", "Lottery choice"),
    done: t("完了", "已完成", "Done"),
  }[s];
}

function CountdownBadge({
  deadline,
  serverNow,
  label,
  onExpire,
}: {
  deadline: number;
  serverNow?: number;
  label: string;
  onExpire?: () => void;
}) {
  const [clockOffset] = useState(() =>
    serverNow !== undefined ? serverNow - Date.now() : 0,
  );
  const [now, setNow] = useState(() => Date.now());
  const expiredRef = useRef(false);
  const onExpireRef = useRef(onExpire);

  const remainingMs = Math.max(0, deadline - (now + clockOffset));
  const remainingSec = Math.ceil(remainingMs / 1000);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (remainingMs <= 0 && !expiredRef.current) {
      expiredRef.current = true;
      onExpireRef.current?.();
    }
  }, [remainingMs]);

  const urgent = remainingSec <= 5;
  return (
    <output
      className={`${styles.timerBadge} ${urgent ? styles.timerUrgent : ""}`}
    >
      {label} {remainingSec}s
    </output>
  );
}

function sampleChartRanks(L: number, cutoff: number | null): number[] {
  if (L <= 8) return Array.from({ length: L }, (_, i) => i + 1);
  const set = new Set<number>([1, L]);
  if (cutoff !== null && cutoff >= 1 && cutoff < L) {
    set.add(cutoff);
    set.add(Math.min(L, cutoff + 1));
  }
  const target = 8;
  for (let i = 1; i < target - 1 && set.size < target; i++) {
    const r = 1 + Math.round((i * (L - 1)) / (target - 1));
    set.add(r);
  }
  // If cutoff collided with an evenly spaced sample, fill to 8 near both sides.
  for (let step = 1; set.size < target && step <= L; step++) {
    const mid = Math.max(
      2,
      Math.min(L - 1, Math.round((step * L) / (target + 1))),
    );
    set.add(mid);
  }
  return [...set].sort((a, b) => a - b).slice(0, target);
}

function ScoreChart({
  L,
  selectedKeep,
  t,
}: {
  L: number;
  selectedKeep: Keep | null;
  t: Translate;
}) {
  const headingId = useId();
  const cutoff =
    selectedKeep !== null ? Math.ceil((selectedKeep * L) / 100) : null;
  const ranks = sampleChartRanks(L, cutoff);
  const acceptPct = cutoff !== null ? (cutoff / L) * 100 : 100;
  const minAcceptedScore = cutoff !== null ? points(score(L, cutoff)) : null;

  return (
    <div className={styles.scoreChartWrap}>
      <h2 id={headingId}>{t("順位と得点", "名次与得分", "Rank and points")}</h2>
      {cutoff !== null && (
        <div className={styles.cutoffStrip}>
          <div className={styles.cutoffBar} aria-hidden="true">
            <span
              className={styles.cutoffBarAccept}
              style={{ width: `${acceptPct}%` }}
            />
          </div>
          <p className={styles.cutoffSummary}>
            {cutoff >= L
              ? t(
                  `全員受け入れ：1位（100点）〜 ${L}位（${minAcceptedScore}点）`,
                  `接受全部 ${L} 人：第 1 名（100 分）～ 第 ${L} 名（${minAcceptedScore} 分）`,
                  `Accept all ${L}: Rank 1 (100) – Rank ${L} (${minAcceptedScore} pts)`,
                )
              : t(
                  `受け入れ：1〜${cutoff}位（100〜${minAcceptedScore}点） ／ 断る：${cutoff + 1}〜${L}位`,
                  `接受：第 1～${cutoff} 名（100～${minAcceptedScore} 分）｜拒绝：第 ${cutoff + 1}～${L} 名`,
                  `Accept: 1–${cutoff} (100–${minAcceptedScore} pts) · Reject: ${cutoff + 1}–${L}`,
                )}
          </p>
        </div>
      )}
      <figure className={styles.chart} aria-labelledby={headingId}>
        <dl>
          {ranks.map((rank) => {
            const value = score(L, rank);
            const label = points(value);
            const rejected = cutoff !== null && rank > cutoff;
            const isBoundary = cutoff !== null && rank === cutoff && cutoff < L;
            return (
              <div
                key={rank}
                className={`${rejected ? styles.chartRowRejected : ""} ${isBoundary ? styles.chartRowBoundary : ""}`}
              >
                <dt>{t(`${rank}位`, `第 ${rank} 名`, `Rank ${rank}`)}</dt>
                <dd>
                  <span aria-hidden="true" style={{ width: `${value}%` }} />
                  <b>
                    {rejected
                      ? t(`断る (${label})`, `拒 (${label})`, `Rej (${label})`)
                      : t(`${label}点`, `${label} 分`, `${label} pts`)}
                  </b>
                </dd>
              </div>
            );
          })}
        </dl>
      </figure>
    </div>
  );
}

function OutcomeTable({
  t,
  L,
  keep,
  cutoff,
  rank,
  payoff,
  timedOut,
  truthRank,
  isCompany,
  isPractice = false,
}: {
  t: Translate;
  L: number;
  keep: Keep | null;
  cutoff: number;
  rank: number | null;
  payoff: number;
  timedOut?: boolean;
  truthRank?: number | null;
  isCompany?: boolean;
  isPractice?: boolean;
}) {
  const showHypothetical = L > 0 && truthRank !== undefined;
  const truthPayoff = showHypothetical ? score(L, truthRank) : 0;
  const diff = showHypothetical ? points(payoff - truthPayoff) : 0;
  const sameAsFull = showHypothetical && cutoff >= L;

  const formatChoice = (k: Keep | null, c: number) => {
    if (k === null) return t("候補者なし", "无候选人", "No candidates");
    if (k === 100)
      return t(`100% · 全${c}人`, `100% · 全部 ${c} 人`, `100% · All ${c}`);
    return t(`${k}% · 上位${c}人`, `${k}% · 前 ${c} 人`, `${k}% · Top ${c}`);
  };

  const formatRank = (r: number | null) =>
    r === null
      ? t("空席", "空缺", "Vacancy")
      : t(`${r}位`, `第 ${r} 名`, `Rank ${r}`);

  return (
    <table
      className={styles.roundOutcomes}
      aria-label={
        isPractice ? stageLabel("practice_result", t) : stageLabel("result", t)
      }
    >
      {isCompany && showHypothetical && (
        <caption>
          {t(
            "比較結果では、自社だけが全員を受け入れ、他社の選択は同じです。",
            "对照结果按本公司接受全部候选人计算，其他公司沿用实际选择。",
            "The comparison uses full acceptance at your firm and the submitted cutoffs at all other firms.",
          )}
        </caption>
      )}
      <thead>
        <tr>
          <th scope="col">
            {t("受け入れる範囲", "接受范围", "Acceptance range")}
          </th>
          <th scope="col">{t("採用順位", "录用名次", "Rank hired")}</th>
          <th scope="col">{t("得点", "得分", "Points")}</th>
        </tr>
      </thead>
      <tbody>
        <tr className={styles.actualOutcome}>
          <th scope="row">
            {t("あなたの選択", "我的选择", "Your choice")}
            <small>
              {formatChoice(keep, cutoff)}
              {timedOut &&
                ` · ${t("時間切れ自動提出", "超时自动提交", "Auto-submitted")}`}
            </small>
          </th>
          <td>{formatRank(rank)}</td>
          <td>
            <strong>{points(payoff)}</strong>
            <small>
              {isPractice
                ? t("練習（加算なし）", "练习不计分", "Practice")
                : t("記録済み", "已记录", "Recorded")}
            </small>
          </td>
        </tr>
        {showHypothetical && (
          <tr>
            <th scope="row">
              {t("比較用の仮定", "假设对照", "Hypothetical")}
              <small>{formatChoice(100, L)}</small>
            </th>
            <td>{formatRank(truthRank)}</td>
            <td>
              <strong>{points(truthPayoff)}</strong>
              <small
                className={
                  diff > 0
                    ? styles.diffGain
                    : diff < 0
                      ? styles.diffLoss
                      : undefined
                }
              >
                {sameAsFull
                  ? t("全受入と同じ", "与全接受相同", "Same as full")
                  : diff > 0
                    ? t(`差 +${diff}点`, `差 +${diff} 分`, `+${diff} pts`)
                    : diff < 0
                      ? t(`差 ${diff}点`, `差 ${diff} 分`, `${diff} pts`)
                      : t("差 ±0点", "差 0 分", "0 pts")}
              </small>
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

function RangeField({
  L,
  value,
  change,
  t,
  disabled,
}: {
  L: number;
  value: Keep | null;
  change: (v: Keep) => void;
  t: Translate;
  disabled: boolean;
}) {
  if (L === 1) {
    return (
      <fieldset className={styles.rangeField} disabled={disabled}>
        <legend>{t("受け入れる範囲", "接受范围", "Acceptance range")}</legend>
        <p className={styles.singleCandidateNote}>
          {t(
            "候補者が1人のため、どの割合を選んでもこの1人を受け入れます。",
            "本轮仅有 1 名候选人，任何比例都会接受该候选人。",
            "With only one candidate, every percentage accepts that candidate.",
          )}
        </p>
        <div className={styles.choices}>
          <label>
            <input
              type="radio"
              name="keep"
              value={100}
              checked={value === 100}
              onChange={() => change(100)}
            />
            <b>100%</b>
            <small>{t("全1人", "全部 1 人", "All 1")}</small>
          </label>
        </div>
      </fieldset>
    );
  }
  return (
    <fieldset className={styles.rangeField} disabled={disabled}>
      <legend>{t("受け入れる範囲", "接受范围", "Acceptance range")}</legend>
      <div className={styles.choices}>
        {KEEPS.map((k) => {
          const cut = Math.ceil((k * L) / 100);
          return (
            <label key={k}>
              <input
                type="radio"
                name="keep"
                value={k}
                checked={value === k}
                onChange={() => change(k)}
              />
              <b>{k}%</b>
              <small>
                {k === 100
                  ? t(`全${cut}人`, `全部 ${cut} 人`, `All ${cut}`)
                  : t(`上位${cut}人`, `前 ${cut} 人`, `Top ${cut}`)}
              </small>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function MarketCountsTable({
  n,
  structure,
  surplusPercent,
  L,
  t,
}: {
  n: number;
  structure: Structure;
  surplusPercent: number;
  L: number;
  t: Translate;
}) {
  return (
    <table
      className={styles.marketCounts}
      aria-label={t("市場の人数", "本轮市场人数", "Round market counts")}
    >
      <thead>
        <tr>
          <th scope="col">{t("企業数", "公司数", "Firms")}</th>
          <th scope="col">{t("応募者数", "应聘者数", "Applicants")}</th>
          <th scope="col">
            {t("自社の候補者数 L", "本公司候选人数 L", "Your candidates (L)")}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>{n}</td>
          <td>{applicantCount(n, structure, surplusPercent)}</td>
          <td>{L}</td>
        </tr>
      </tbody>
    </table>
  );
}

function BlockHistory({
  history,
  feedback,
  total,
  isSampleScoring,
  t,
}: {
  history: ParticipantState["blockHistory"];
  feedback: boolean;
  total: number;
  isSampleScoring: boolean;
  t: Translate;
}) {
  if (!history.length) return null;
  const recent = history.slice().reverse();
  return (
    <details className={styles.historyDetails}>
      <summary className="button secondary small-button">
        {isSampleScoring
          ? t(
              `この段階の履歴（${history.length}回 · 参考計 ${points(total)}点）`,
              `本阶段记录（${history.length} 轮 · 参考累计 ${points(total)} 分）`,
              `Stage history (${history.length} · Ref. ${points(total)} pts)`,
            )
          : t(
              `この段階の履歴（${history.length}回 · 累計 ${points(total)}点）`,
              `本阶段记录（${history.length} 轮 · 累计 ${points(total)} 分）`,
              `Stage history (${history.length} · Total ${points(total)} pts)`,
            )}
      </summary>
      <div
        className={styles.historyScroll}
        tabIndex={0}
        role="region"
        aria-label={t("この段階の履歴", "本阶段记录", "Stage history")}
      >
        <table>
          <thead>
            <tr>
              <th scope="col">{t("回", "轮次", "Round")}</th>
              <th scope="col">L</th>
              <th scope="col">{t("範囲", "选择", "Cutoff")}</th>
              <th scope="col">{t("順位", "名次", "Rank")}</th>
              <th scope="col">{t("得点", "得分", "Pts")}</th>
              {feedback && <th scope="col">{t("100%時", "全接受", "100%")}</th>}
            </tr>
          </thead>
          <tbody>
            {recent.map((row) => (
              <tr key={row.round}>
                <td>{row.round}</td>
                <td>{row.L}</td>
                <td>
                  {row.keep === null ? "—" : `${row.keep}% (${row.cutoff})`}
                </td>
                <td>
                  {row.rank === null
                    ? t("空席", "空缺", "Vac.")
                    : t(`${row.rank}位`, `#${row.rank}`, `#${row.rank}`)}
                </td>
                <td>{points(row.points)}</td>
                {feedback && (
                  <td>
                    {row.L === 0 || row.truthPoints === undefined
                      ? "—"
                      : points(row.truthPoints)}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function RobotWaiting() {
  const t = translator(useExperimentLanguage());
  return (
    <StudentWaitingCard>
      <h2>{t("開始待ち", "等待开始", "Waiting for the start")}</h2>
      <p>
        {t(
          "入室済みです。教員が開始するまでお待ちください。",
          "已入室，请等候教师开始。",
          "You have joined. Wait for the teacher to start.",
        )}
      </p>
    </StudentWaitingCard>
  );
}

export function RobotParticipant({
  state: s,
  simulatedPeers = false,
  phase,
  busy,
  send,
}: {
  state: ParticipantState;
  simulatedPeers?: boolean;
  phase: "waiting" | "running" | "finished";
  busy: boolean;
  send: (event: RobotEvent) => void;
}) {
  const t = translator(useExperimentLanguage());
  const activeL = s.stage === "practice" ? (s.practiceState?.L ?? 8) : s.L;
  const [keep, setKeep] = useState<Keep | null>(() =>
    activeL === 1 ? 100 : null,
  );
  const [quiz, setQuiz] = useState<0 | 1 | 2 | null>(null);
  const [risk, setRisk] = useState<RiskChoice | null>(null);
  const roundProgressId = useId();

  const opponents: "students" | "robots" | "simulated" = simulatedPeers
    ? "simulated"
    : s.company
      ? "students"
      : "robots";
  const parameters: MarketParameters = {
    surplusPercent: s.surplusPercent,
    listLength: s.listLength,
  };

  const action = (caption: string, event: RobotEvent, disabled = false) => (
    <button
      type="button"
      className="button primary"
      disabled={busy || disabled}
      onClick={() => send(event)}
    >
      {caption}
    </button>
  );

  if (phase === "waiting") return <RobotWaiting />;

  if (phase === "finished" || s.stage === "done") {
    const summary = s.summary;
    const outcomeText = (outcome: string | null) =>
      outcome === "high"
        ? t("高配当", "高额", "High")
        : outcome === "low"
          ? t("低配当", "低额", "Low")
          : t("確実", "确定", "Certain");
    return (
      <section className="panel matching-card">
        <h2>{t("実験終了", "实验结束", "Session finished")}</h2>
        <p>
          {t("完了ラウンド", "已完成轮数", "Rounds completed")} {s.completed} /{" "}
          {s.rounds}
          {!summary && (
            <>
              {" "}
              · {t("合計点", "总得分", "Total points")} {points(s.total)}
            </>
          )}
        </p>
        {summary && (
          <div className={styles.summaryGrid}>
            <div className={styles.summaryRow}>
              <span>
                {summary.scoring.mode === "sample"
                  ? t(
                      `抽選ラウンド得点（各構造${summary.scoring.perStructure}回）`,
                      `抽中轮次得分（每种结构 ${summary.scoring.perStructure} 轮）`,
                      `Drawn rounds (${summary.scoring.perStructure}/structure)`,
                    )
                  : t("ラウンド合計点", "轮次总得分", "Rounds total")}
              </span>
              <strong>
                {points(summary.roundsPayout)} {t("点", "分", "pts")}
              </strong>
            </div>
            {summary.scoring.mode === "sample" && (
              <div className={styles.summarySub}>
                {t(
                  "全ラウンド参考合計",
                  "全部轮次参考合计",
                  "All-round reference",
                )}
                : {points(summary.allRoundsTotal)} {t("点", "分", "pts")}
              </div>
            )}
            {summary.scoring.mode === "sample" &&
              summary.paidRoundDetails.length > 0 && (
                <table className={styles.roundOutcomes}>
                  <thead>
                    <tr>
                      <th scope="col">
                        {t("対象回", "抽中轮次", "Drawn round")}
                      </th>
                      <th scope="col">
                        {t("市場構造", "市场结构", "Structure")}
                      </th>
                      <th scope="col">{t("得点", "得分", "Points")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.paidRoundDetails.map((d) => (
                      <tr key={d.round}>
                        <td>
                          {t(
                            `第${d.round}回`,
                            `第 ${d.round} 轮`,
                            `Round ${d.round}`,
                          )}
                        </td>
                        <td>
                          {marketStructureName(d.structure, parameters, t)}
                        </td>
                        <td>
                          <strong>{points(d.points)}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            {summary.riskMode !== "off" && summary.riskChoice && (
              <div className={styles.summaryRow}>
                <span>
                  {t("くじ結果", "彩票抽签结果", "Lottery result")} (
                  {outcomeText(summary.riskOutcome)})
                  {!summary.riskScored &&
                    ` · ${t("加算なし", "不计入", "Unscored")}`}
                </span>
                <strong>
                  {summary.riskScored
                    ? `+${points(summary.riskPoints)} ${t("点", "分", "pts")}`
                    : `${points(summary.riskRealized ?? 0)} ${t("点", "分", "pts")}`}
                </strong>
              </div>
            )}
            <div className={`${styles.summaryRow} ${styles.summaryTotal}`}>
              <span>{t("最終得点", "最终总积分", "Final score")}</span>
              <strong>
                {points(summary.finalPayout)} {t("点", "分", "pts")}
              </strong>
            </div>
          </div>
        )}
      </section>
    );
  }

  const result = s.result;
  const quizQuestions = localizedQuizQuestions(
    {
      hasShort: s.structures.includes("short"),
      listLength: s.listLength,
      opponents,
    },
    t,
  );
  const currentQuiz = quizQuestions[s.quizIndex] ?? quizQuestions[0];

  return (
    <section className="panel matching-card">
      {s.company && (
        <strong>
          {t(
            `グループ ${s.company.group} · 企業 ${s.company.firm}`,
            `第 ${s.company.group} 组 · 公司 ${s.company.firm}`,
            `Group ${s.company.group} · Firm ${s.company.firm}`,
          )}
        </strong>
      )}

      {s.stage === "rules" && (
        <RulesWalkthrough
          t={t}
          opponents={opponents}
          n={s.n}
          rounds={s.rounds}
          structures={s.structures}
          parameters={parameters}
          scoring={s.scoring}
          riskTask={s.riskTask}
          roundTimeLimitSec={s.roundTimeLimitSec}
          busy={busy}
          next={() => send({ type: "read" })}
        />
      )}

      {s.stage === "quiz" && s.protocolVersion === 2 && (
        <>
          <div className={styles.walkthroughHeader}>
            <h2>{stageLabel("quiz", t)}</h2>
            <span className={styles.walkthroughStep}>
              {t(
                `質問 ${s.quizIndex + 1} / ${s.quizCount}`,
                `第 ${s.quizIndex + 1} 题（共 ${s.quizCount} 题）`,
                `Question ${s.quizIndex + 1} of ${s.quizCount}`,
              )}
            </span>
          </div>
          <p>{currentQuiz.prompt}</p>
          <fieldset className={styles.rangeField}>
            <legend>{t("回答を選択", "选择答案", "Select an answer")}</legend>
            {currentQuiz.options.map((label, i) => (
              <label
                className={`${styles.single} ${styles.quizOption}`}
                key={i}
              >
                <input
                  type="radio"
                  name={`quiz-${s.quizIndex}`}
                  checked={quiz === i}
                  onChange={() => setQuiz(i as 0 | 1 | 2)}
                />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
          {s.quizWrong && (
            <p role="status" className={styles.quizHint}>
              {t("ヒント：", "提示：", "Hint: ")}
              {currentQuiz.hint}
            </p>
          )}
          <div className="matching-actions">
            {action(
              t("回答を確認", "提交答案", "Check answer"),
              { type: "quiz", answer: quiz ?? 0 },
              quiz === null,
            )}
          </div>
          <RulesReference
            t={t}
            opponents={opponents}
            structures={s.structures}
            parameters={parameters}
          />
        </>
      )}

      {s.stage === "quiz" && s.protocolVersion === 1 && (
        <>
          <h2>{stageLabel("quiz", t)}</h2>
          <p>
            {t(
              "候補8人で上位25%を選びました。何人まで受け入れ、空席なら何点ですか。",
              "8 名候选人中选择前 25%。最多接受几人？空缺得几分？",
              "You keep the top 25% of eight candidates. How many are acceptable, and how many points does a vacancy earn?",
            )}
          </p>
          <fieldset className={styles.rangeField}>
            <legend>{t("回答", "选择答案", "Answer")}</legend>
            {[
              [4, 0],
              [2, 0],
              [2, 50],
            ].map(([num, pts], i) => (
              <label className={styles.single} key={i}>
                <input
                  type="radio"
                  name="quiz"
                  checked={quiz === i}
                  onChange={() => setQuiz(i as 0 | 1 | 2)}
                />
                {num} {t("人", "人", "applicants")} · {pts}{" "}
                {t("点", "分", "points")}
              </label>
            ))}
          </fieldset>
          {s.attempts > 0 && (
            <p role="status">
              {t(
                "受入人数は切り上げで計算し、空席は0点です。もう一度選んでください。",
                "接受人数按向上取整计算，空缺得 0 分。请重新选择。",
                "Cutoffs round up and a vacancy earns zero. Try again.",
              )}
            </p>
          )}
          {action(
            t("回答を確認", "检查答案", "Check answer"),
            { type: "quiz", answer: quiz ?? 0 },
            quiz === null,
          )}
        </>
      )}

      {s.stage === "practice" && s.protocolVersion === 2 && s.practiceState && (
        <>
          <div className={styles.walkthroughHeader}>
            <h2>
              <span className={styles.practicePill}>
                {t(
                  "練習（得点対象外）",
                  "练习（不计分）",
                  "Practice · Unscored",
                )}
              </span>
            </h2>
            <span className={styles.walkthroughStep}>
              {t(
                `練習 ${s.practiceState.index} / ${s.practiceState.total}`,
                `练习 ${s.practiceState.index} / ${s.practiceState.total}`,
                `Practice ${s.practiceState.index} of ${s.practiceState.total}`,
              )}
            </span>
          </div>
          <p className={styles.structureBanner}>
            <strong>
              {marketStructureName(s.practiceState.structure, parameters, t)}
            </strong>{" "}
            — {marketStructureDetail(s.practiceState.structure, parameters, t)}
          </p>
          <MarketCountsTable
            n={s.practiceState.n}
            structure={s.practiceState.structure}
            surplusPercent={s.surplusPercent}
            L={s.practiceState.L}
            t={t}
          />
          {s.practiceState.L > 0 ? (
            <>
              <ScoreChart L={s.practiceState.L} selectedKeep={keep} t={t} />
              <RangeField
                t={t}
                L={s.practiceState.L}
                value={keep}
                change={setKeep}
                disabled={busy}
              />
              {action(
                t("練習を実行", "提交练习", "Run practice"),
                { type: "practice", keep },
                keep === null,
              )}
            </>
          ) : (
            <>
              <p>
                {t(
                  "この練習回は候補者がいません（L = 0）。空席は0点です。",
                  "本轮练习没有候选人（L = 0），空缺得 0 分。",
                  "Your candidate list is empty (L = 0). Vacancy earns zero.",
                )}
              </p>
              {action(t("結果を見る", "查看结果", "View result"), {
                type: "practice",
                keep: null,
              })}
            </>
          )}
        </>
      )}

      {s.stage === "practice" && s.protocolVersion === 1 && (
        <>
          <h2>{stageLabel("practice", t)}</h2>
          <p>
            {t(
              "候補者8人で受入人数を確かめます。練習の得点は合計に含みません。",
              "用 8 名候选人练习选择范围。练习不计分。",
              "Try a cutoff for eight candidates. Practice is unscored.",
            )}
          </p>
          <RangeField
            t={t}
            L={8}
            value={keep}
            change={setKeep}
            disabled={busy}
          />
          {action(
            t("実験を始める", "开始实验", "Begin rounds"),
            { type: "practice", keep: keep ?? 100 },
            !keep,
          )}
        </>
      )}

      {s.stage === "practice_result" && s.practiceState?.result && (
        <>
          <div className={styles.walkthroughHeader}>
            <h2>
              <span className={styles.practicePill}>
                {t("練習結果", "练习结果", "Practice result")}
              </span>
            </h2>
            <span className={styles.walkthroughStep}>
              {t(
                `練習 ${s.practiceState.index} / ${s.practiceState.total}`,
                `练习 ${s.practiceState.index} / ${s.practiceState.total}`,
                `Practice ${s.practiceState.index} of ${s.practiceState.total}`,
              )}
            </span>
          </div>
          <OutcomeTable
            t={t}
            L={s.practiceState.L}
            keep={s.practiceState.result.keep}
            cutoff={s.practiceState.result.cutoff}
            rank={s.practiceState.result.rank}
            payoff={s.practiceState.result.points}
            truthRank={s.practiceState.result.truthRank}
            isPractice
          />
          {s.company && s.practiceState.index === s.practiceState.total && (
            <p className={styles.stageNote}>
              {t(
                "本番ラウンドでは、同じグループの参加者が他社を担当し、全員の提出後に採用が決まります。",
                "正式实验开始后，同组同学将经营其他公司，全组提交后统一匹配。",
                "In formal rounds, classmates in your group run the other firms and matching runs once all submit.",
              )}
            </p>
          )}
          {action(
            s.practiceState.index === s.practiceState.total
              ? s.company && !simulatedPeers
                ? t(
                    "準備完了（本番へ）",
                    "准备就绪（等待开局）",
                    "Ready for formal rounds",
                  )
                : t(
                    "本番ラウンドへ",
                    "进入正式实验",
                    "Continue to formal rounds",
                  )
              : t("次の練習へ", "下一轮练习", "Next practice"),
            { type: "practice_advance" },
          )}
        </>
      )}

      {(s.stage === "block_intro" || s.stage === "ready") && (
        <>
          <div className={styles.walkthroughHeader}>
            <h2>
              {s.stage === "ready"
                ? stageLabel("ready", t)
                : t(
                    `第 ${(s.upcomingBlock?.blockIndex ?? 0) + 1} 段階`,
                    `第 ${(s.upcomingBlock?.blockIndex ?? 0) + 1} 阶段`,
                    `Stage ${(s.upcomingBlock?.blockIndex ?? 0) + 1}`,
                  )}
            </h2>
            {s.upcomingBlock && (
              <span className={styles.walkthroughStep}>
                {t(
                  `全${s.upcomingBlock.blockCount}段階`,
                  `共 ${s.upcomingBlock.blockCount} 阶段`,
                  `${s.upcomingBlock.blockIndex + 1} of ${s.upcomingBlock.blockCount}`,
                )}
              </span>
            )}
          </div>
          {s.upcomingBlock && (
            <div className={styles.blockIntroCard}>
              <div className={styles.blockIntroBadge}>
                {marketStructureName(s.upcomingBlock.structure, parameters, t)}
              </div>
              <p>
                {marketStructureDetail(
                  s.upcomingBlock.structure,
                  parameters,
                  t,
                )}
              </p>
              <table className={styles.marketCounts}>
                <thead>
                  <tr>
                    <th scope="col">
                      {t("企業数 N", "公司数 N", "Firms (N)")}
                    </th>
                    <th scope="col">
                      {t("応募者数", "应聘者数", "Applicants")}
                    </th>
                    <th scope="col">
                      {t("この段階の回数", "本阶段轮数", "Rounds")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{s.n}</td>
                    <td>
                      {applicantCount(
                        s.n,
                        s.upcomingBlock.structure,
                        s.surplusPercent,
                      )}
                    </td>
                    <td>{s.upcomingBlock.blockLength}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          {s.stage === "block_intro" ? (
            action(t("この段階を開始", "开始本阶段", "Start stage"), {
              type: "start_block",
            })
          ) : (
            <div className={styles.waitingRow}>
              <p role="status">
                {s.groupSync
                  ? t(
                      `同じグループの準備完了：${s.groupSync.ready} / ${s.groupSync.total} 社。全員そろうと自動で開始します。`,
                      `同组已就绪：${s.groupSync.ready} / ${s.groupSync.total} 家公司。全员就绪后自动开始。`,
                      `Group ready: ${s.groupSync.ready} / ${s.groupSync.total} firms. Starts automatically when all are ready.`,
                    )
                  : t(
                      "同じグループの他社を待っています。",
                      "正在等待同组其他公司就绪。",
                      "Waiting for the other firms in your group.",
                    )}
              </p>
              {s.stageDeadline && (
                <CountdownBadge
                  deadline={s.stageDeadline}
                  serverNow={s.serverNow}
                  label={t("開始まで", "距开始", "Starts in")}
                />
              )}
            </div>
          )}
        </>
      )}

      {s.stage === "submitted" && (
        <div className={styles.waitingRow}>
          <p role="status">
            {s.groupSync
              ? t(
                  `提出済みです（${s.groupSync.ready} / ${s.groupSync.total} 社）。全社が提出すると結果が表示されます。`,
                  `已提交（${s.groupSync.ready} / ${s.groupSync.total} 家公司）。全组提交后将显示结果。`,
                  `Submitted (${s.groupSync.ready} / ${s.groupSync.total} firms). Results appear when all submit.`,
                )
              : t(
                  "提出済みです。同じグループの全社が提出すると結果が表示されます。",
                  "已提交。同组公司全部提交后将显示结果。",
                  "Submitted. Results will appear when all firms in your group have submitted.",
                )}
          </p>
          {s.stageDeadline && (
            <CountdownBadge
              deadline={s.stageDeadline}
              serverNow={s.serverNow}
              label={t("残り時間", "剩余时间", "Time left")}
            />
          )}
        </div>
      )}

      {(s.stage === "decision" ||
        s.stage === "result" ||
        s.stage === "submitted") &&
        s.structure && (
          <>
            <div className={styles.roundProgress}>
              <div className={styles.roundProgressHeader}>
                <label htmlFor={roundProgressId}>
                  {t("ラウンド", "轮次", "Round")} {s.round} / {s.rounds}
                </label>
                <div className={styles.roundMeta}>
                  <span>{marketStructureName(s.structure, parameters, t)}</span>
                  {s.stage === "decision" && s.stageDeadline && (
                    <CountdownBadge
                      deadline={s.stageDeadline}
                      serverNow={s.serverNow}
                      label={t("残り", "剩余", "Left")}
                      onExpire={() =>
                        send({
                          type: "choose",
                          keep: s.L > 0 ? 100 : null,
                          timedOut: true,
                        })
                      }
                    />
                  )}
                </div>
              </div>
              <progress
                id={roundProgressId}
                value={s.round}
                max={s.rounds}
                style={
                  {
                    "--round-segments": Math.min(s.rounds, 60),
                  } as CSSProperties
                }
              />
            </div>
            <MarketCountsTable
              n={s.n}
              structure={s.structure}
              surplusPercent={s.surplusPercent}
              L={s.L}
              t={t}
            />
          </>
        )}

      {s.stage === "decision" &&
        (s.L > 0 ? (
          <>
            {s.blockRound === 1 &&
              s.blockIndex !== undefined &&
              s.blockIndex > 0 && (
                <p className={styles.structureNotice}>
                  {t(
                    `新しい市場構造に切り替わりました：${marketStructureName(s.structure!, parameters, t)}`,
                    `已切换为新市场结构：${marketStructureName(s.structure!, parameters, t)}`,
                    `New market structure: ${marketStructureName(s.structure!, parameters, t)}`,
                  )}
                </p>
              )}
            <ScoreChart L={s.L} selectedKeep={keep} t={t} />
            <p className={styles.formulaNote}>
              {t(
                "1位は100点。順位 r の得点は 100 × (L − r + 1) / L。空席は0点です。",
                "第 1 名得 100 分，第 r 名得 100 × (L − r + 1) / L 分。空缺得 0 分。",
                "Rank 1 earns 100 pts. Rank r earns 100 × (L − r + 1) / L. Vacancy earns 0.",
              )}
            </p>
            <RangeField
              t={t}
              L={s.L}
              value={keep}
              change={setKeep}
              disabled={busy}
            />
            {action(
              t("この範囲で提出", "确认提交", "Submit cutoff"),
              { type: "choose", keep },
              keep === null,
            )}
            <BlockHistory
              history={s.blockHistory}
              feedback={s.feedback}
              total={s.total}
              isSampleScoring={s.scoring.mode === "sample"}
              t={t}
            />
          </>
        ) : (
          <>
            <p>
              {t(
                "この回は自社に応募する候補者がいません（L = 0）。空席は0点です。",
                "本轮没有填报本公司的候选人（L = 0），空缺得 0 分。",
                "No applicant listed your firm this round (L = 0). Vacancy earns zero.",
              )}
            </p>
            {action(t("確認して進む", "确认并继续", "Continue"), {
              type: "choose",
              keep: null,
            })}
            <BlockHistory
              history={s.blockHistory}
              feedback={s.feedback}
              total={s.total}
              isSampleScoring={s.scoring.mode === "sample"}
              t={t}
            />
          </>
        ))}

      {s.stage === "result" && result && (
        <>
          <div className={styles.walkthroughHeader}>
            <h2>{stageLabel("result", t)}</h2>
            {s.stageDeadline && (
              <CountdownBadge
                deadline={s.stageDeadline}
                serverNow={s.serverNow}
                label={t("次の回まで", "距下一轮", "Next in")}
              />
            )}
          </div>
          <OutcomeTable
            t={t}
            L={s.L}
            keep={result.keep}
            cutoff={result.cutoff}
            rank={result.rank}
            payoff={result.points}
            timedOut={result.timedOut}
            truthRank={result.truthRank}
            isCompany={Boolean(s.company)}
          />
          {s.upcomingBlock?.isNewBlock && (
            <p className={styles.structureNotice}>
              {t(
                `次のラウンドから市場構造が変わります：${marketStructureName(s.upcomingBlock.structure, parameters, t)}`,
                `下一轮将切换为新市场结构：${marketStructureName(s.upcomingBlock.structure, parameters, t)}`,
                `Next round switches to: ${marketStructureName(s.upcomingBlock.structure, parameters, t)}`,
              )}
            </p>
          )}
          {action(
            s.round === s.rounds
              ? s.riskTask.mode === "off"
                ? t("結果を集計して終了", "查看最终结果", "Finish session")
                : t("終了課題へ", "进入结束任务", "Final task")
              : t("次のラウンド", "下一轮", "Next round"),
            { type: "advance" },
          )}
          <BlockHistory
            history={s.blockHistory}
            feedback={s.feedback}
            total={s.total}
            isSampleScoring={s.scoring.mode === "sample"}
            t={t}
          />
        </>
      )}

      {s.stage === "risk" && (
        <>
          <h2>{stageLabel("risk", t)}</h2>
          <p>
            {s.riskTask.scored
              ? t(
                  "以下の選択肢から1つを選んでください。提出後に抽選を行い、出た得点を最終得点に加算します。",
                  "请从以下选项中选择 1 项。提交后将实际抽签，结果计入你的最终积分。",
                  "Choose one option below. A draw runs on submission and the realized points are added to your final score.",
                )
              : t(
                  "以下の選択肢から1つを選んでください。この仮想の選択は実験の得点に加算されません。",
                  "请从以下选项中选择 1 项。这道假设性选择不计入实验得分。",
                  "Choose one option below. This hypothetical choice does not affect your score.",
                )}
          </p>
          <fieldset className={styles.rangeField}>
            <legend>{t("くじの選択肢", "彩票选项", "Lottery options")}</legend>
            {s.riskTask.mode === "eg6"
              ? EG6_OPTIONS.map((opt, idx) => (
                  <label
                    className={`${styles.single} ${styles.lotteryRow}`}
                    key={opt.id}
                  >
                    <input
                      type="radio"
                      name="risk"
                      checked={risk === opt.id}
                      onChange={() => setRisk(opt.id)}
                    />
                    <span className={styles.lotteryLabel}>
                      <b>
                        {t(
                          `選択肢 ${idx + 1}`,
                          `选项 ${idx + 1}`,
                          `Option ${idx + 1}`,
                        )}
                      </b>
                      <span>
                        {opt.low === opt.high
                          ? t(
                              `確実に ${opt.high} 点`,
                              `确定得 ${opt.high} 分`,
                              `${opt.high} pts for certain`,
                            )
                          : t(
                              `50% で ${opt.low} 点 ／ 50% で ${opt.high} 点`,
                              `50% 得 ${opt.low} 分 ／ 50% 得 ${opt.high} 分`,
                              `50% for ${opt.low} pts / 50% for ${opt.high} pts`,
                            )}
                      </span>
                    </span>
                  </label>
                ))
              : BINARY_OPTIONS.map((opt) => (
                  <label className={styles.single} key={opt.id}>
                    <input
                      type="radio"
                      name="risk"
                      checked={risk === opt.id}
                      onChange={() => setRisk(opt.id)}
                    />
                    {opt.id === "certain"
                      ? t("確実に40点", "确定得 40 分", "40 points for certain")
                      : t(
                          "半々で100点か0点",
                          "各半概率得 100 或 0 分",
                          "50% for 100, otherwise 0",
                        )}
                  </label>
                ))}
          </fieldset>
          {action(
            t("選択して終了", "提交并结束", "Submit and finish"),
            {
              type: "risk",
              choice: risk ?? (s.riskTask.mode === "eg6" ? "eg1" : "certain"),
            },
            !risk,
          )}
        </>
      )}
    </section>
  );
}
