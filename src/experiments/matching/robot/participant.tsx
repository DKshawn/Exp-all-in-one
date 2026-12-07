"use client";
import { useId, useState, type CSSProperties } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { StudentWaitingCard } from "@/components/student-waiting-card";
import { marketStructureName } from "../components/labels";
import { KEEPS, applicantCount, score, type Keep } from "./market";
import type { ParticipantState, RobotEvent, Stage } from "./protocol";
import styles from "../components/room.module.css";
type Translate = ReturnType<typeof translator>;
export const points = (p: number) => Number(p.toFixed(2));
export function stageLabel(s: Stage, t: Translate) {
  return {
    rules: t("ルール", "规则", "Rules"),
    quiz: t("理解度の確認", "理解测验", "Quiz"),
    practice: t("練習", "练习", "Practice"),
    decision: t("採用範囲", "录用范围", "Decision"),
    submitted: t("他社の提出待ち", "等待同组提交", "Waiting for other firms"),
    result: t("採用結果", "录用结果", "Result"),
    risk: t("くじの選択", "彩票选择", "Lottery choice"),
    done: t("完了", "已完成", "Done"),
  }[s];
}
function ScoreChart({ L, t }: { L: number; t: Translate }) {
  const headingId = useId();
  const count = Math.min(L, 8);
  return (
    <>
      <h2 id={headingId}>{t("順位と得点", "名次与得分", "Rank and points")}</h2>
      <figure className={styles.chart} aria-labelledby={headingId}>
        <dl>
          {Array.from({ length: count }, (_, i) => {
            const rank = 1 + Math.round((i * (L - 1)) / Math.max(1, count - 1));
            const value = score(L, rank);
            const label = points(value);
            return (
              <div key={rank}>
                <dt>{t(`${rank}位`, `第 ${rank} 名`, `Rank ${rank}`)}</dt>
                <dd>
                  <span aria-hidden="true" style={{ width: `${value}%` }} />
                  {t(`${label}点`, `${label} 分`, `${label} pts`)}
                </dd>
              </div>
            );
          })}
        </dl>
      </figure>
    </>
  );
}

function OutcomeRow({
  t,
  keep,
  cutoff,
  rank,
  payoff,
  hypothetical = false,
}: {
  t: Translate;
  keep: Keep | null;
  cutoff: number;
  rank: number | null;
  payoff: number;
  hypothetical?: boolean;
}) {
  let choice = t("候補者なし", "无候选人", "No candidates");
  if (keep === 100) {
    choice = t(
      `100% · 全${cutoff}人`,
      `100% · 全部 ${cutoff} 人`,
      `100% · All ${cutoff}`,
    );
  } else if (keep !== null) {
    choice = t(
      `${keep}% · 上位${cutoff}人`,
      `${keep}% · 前 ${cutoff} 人`,
      `${keep}% · Top ${cutoff}`,
    );
  }
  return (
    <tr className={hypothetical ? undefined : styles.actualOutcome}>
      <th scope="row">
        {hypothetical
          ? t("比較用の仮定", "假设对照", "Hypothetical")
          : t("あなたの選択", "我的选择", "Your choice")}
        <small>{choice}</small>
      </th>
      <td>
        {rank === null
          ? t("空席", "空缺", "Vacancy")
          : t(`${rank}位`, `第 ${rank} 名`, `Rank ${rank}`)}
      </td>
      <td>
        <strong>{points(payoff)}</strong>
        <small>
          {hypothetical
            ? t("加算なし", "不计入总分", "Not counted")
            : t("合計に加算", "计入总分", "Counted")}
        </small>
      </td>
    </tr>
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
  return (
    <fieldset className={styles.rangeField} disabled={disabled}>
      <legend>{t("受け入れる範囲", "接受范围", "Acceptance range")}</legend>
      <div className={styles.choices}>
        {KEEPS.map((k) => (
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
              {t("上位", "前 ", "Top ")}
              {Math.ceil((k * L) / 100)}
              {t("人", " 人", "")}
            </small>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
function Rules({
  t,
  opponents,
  next,
  busy,
}: {
  t: Translate;
  opponents: "students" | "robots" | "simulated";
  next: () => void;
  busy: boolean;
}) {
  const [step, setStep] = useState(0);
  const description = [
    t(
      "応募者1・2はAに、3・4・5はC・D・Eに応募します。",
      "1、2 号申请 A，3、4、5 号分别申请 C、D、E。",
      "Applicants 1 and 2 apply to A. Applicants 3, 4 and 5 apply to C, D and E.",
    ),
    t(
      "Aは順位が高い2を保留し、1を断ります。",
      "A 暂留排名更高的 2 号，拒绝 1 号。",
      "A holds its preferred applicant, 2, and rejects 1.",
    ),
    t(
      "1は次の志望先Bへ。新しい応募がなければ採用が決まります。",
      "1 号转向下一志愿 B。没有新的申请后，录用确定。",
      "Applicant 1 applies to B. When proposals stop, the held offers become final.",
    ),
  ];
  const slots = [
    ["1, 2", "—", "3", "4", "5"],
    ["2", "—", "3", "4", "5"],
    ["2", "1", "3", "4", "5"],
  ][step];
  const totalSteps = description.length;
  const isLastStep = step + 1 === totalSteps;
  return (
    <>
      <div className={styles.walkthroughHeader}>
        <h2>
          {t("企業の採用範囲", "公司的录用范围", "Your firm’s hiring cutoff")}
        </h2>
        <span className={styles.walkthroughStep}>
          {t(
            `手順${step + 1}（全${totalSteps}ステップ）`,
            `流程说明：第 ${step + 1} 步，共 ${totalSteps} 步`,
            `Walkthrough step ${step + 1} of ${totalSteps}`,
          )}
        </span>
      </div>
      <p>
        {opponents === "simulated"
          ? t(
              "あなたは企業1の採用担当です。他社は各ラウンドの採用範囲を自動で選びます。各社の採用枠は1人です。応募者はロボットで、志望順に応募します。あなたが提出すると採用結果が表示されます。",
              "你负责公司 1，每家公司只招一人。其他公司每轮自动选择接受范围。机器人应聘者按志愿顺序申请，你提交后即可查看录用结果。",
              "You run Firm 1. Each firm has one opening. Other firms automatically choose their cutoffs each round. Robot applicants apply in preference order. Submit your cutoff to see the result.",
            )
          : opponents === "students"
            ? t(
                "あなたも同じグループの参加者も1人1社を担当します。各社の採用枠は1人です。応募者はロボットで、志望順に応募します。各社は自分が決めた範囲内で最上位の応募者を保留します。全社の提出後に採用が決まります。",
                "你和同组同学各经营一家只招一人的公司。应聘者是机器人，按志愿顺序申请。每家公司暂留其接受范围内排名最高的应聘者。全组提交后统一匹配。",
                "You and each student in your group run one firm with one opening. Robot applicants apply in preference order. Each firm holds its highest-ranked applicant within its own cutoff. Matching begins once all firms submit.",
              )
            : t(
                "あなたは企業1社の採用担当です。採用枠は1人。応募者は志望順に応募し、他社は全候補を受け入れ可能とします。各社はその時点で最も順位の高い人を保留します。あなたが選んだ範囲外の応募者は断ります。",
                "你代表一家只招 1 人的公司。应聘者按真实志愿申请，其他公司接受自己名单上的所有人。每家公司暂留目前排名最高的可接受者。你选定范围以外的人一律被拒绝。",
                "Your firm has one job. Applicants propose in preference order. Other firms accept their full lists. Each firm holds its highest-ranked acceptable applicant so far. Your firm rejects applicants outside your cutoff.",
              )}
      </p>
      <p>
        {t(
          "企業数は固定です。各回、選好を無作為に引き直します。他者の順位表は非公開です。空席は0点です。",
          "公司数全程固定。每轮随机重抽偏好，其他人的名单保密。空缺得 0 分。",
          "The number of firms stays fixed. Preferences are randomly redrawn each round. Other rankings are private. A vacancy earns zero.",
        )}
      </p>
      <h3>
        {t(
          "5社・5人の例",
          "五家公司、五名应聘者",
          "Five firms and five applicants",
        )}
      </h3>
      <div className={styles.slots} aria-hidden>
        {slots.map((x, i) => (
          <div key={i}>
            <b>{"ABCDE"[i]}</b>
            <span key={step}>{x}</span>
          </div>
        ))}
      </div>
      <p aria-live="polite">{description[step]}</p>
      <div className="matching-actions">
        {step > 0 && (
          <button
            className="button secondary"
            onClick={() => setStep(step - 1)}
          >
            {t("前へ", "上一步", "Back")}
          </button>
        )}
        <button
          disabled={busy}
          className="button primary"
          onClick={() => (isLastStep ? next() : setStep(step + 1))}
        >
          {isLastStep
            ? t("理解度を確認", "进入测验", "Take quiz")
            : t("次へ", "下一步", "Next")}
        </button>
      </div>
    </>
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
  const t = translator(useExperimentLanguage()),
    [keep, setKeep] = useState<Keep | null>(null),
    [quiz, setQuiz] = useState<0 | 1 | 2 | null>(null),
    [risk, setRisk] = useState<"certain" | "lottery" | null>(null);
  const roundProgressId = useId();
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
  if (phase === "finished" || s.stage === "done")
    return (
      <section className="panel matching-card">
        <h2>{t("実験終了", "实验结束", "Session finished")}</h2>
        <p>
          {t("完了ラウンド", "已完成轮数", "Rounds completed")} {s.completed} /{" "}
          {s.rounds} · {t("合計点", "总得分", "Total points")} {points(s.total)}
        </p>
      </section>
    );
  const result = s.result;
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
        <Rules
          t={t}
          opponents={
            simulatedPeers ? "simulated" : s.company ? "students" : "robots"
          }
          busy={busy}
          next={() => send({ type: "read" })}
        />
      )}
      {s.stage === "quiz" && (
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
                "8 × 25% は2人。空席は0点です。もう一度選んでください。",
                "8 × 25% 是 2 人，空缺得 0 分。请重新选择。",
                "Eight times 25% is two. A vacancy earns zero. Try again.",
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
      {s.stage === "practice" && (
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
      {s.stage === "submitted" && (
        <p role="status">
          {t(
            "提出済みです。同じグループの全社が提出すると結果が表示されます。",
            "已提交。同组公司全部提交后将显示结果。",
            "Submitted. Results will appear when all firms in your group have submitted.",
          )}
        </p>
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
                <span>{marketStructureName(s.structure, s, t)}</span>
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
            <table
              className={styles.marketCounts}
              aria-label={t(
                "市場の人数",
                "本轮市场人数",
                "Round market counts",
              )}
            >
              <thead>
                <tr>
                  <th scope="col">{t("企業数", "公司数", "Firms")}</th>
                  <th scope="col">{t("応募者数", "应聘者数", "Applicants")}</th>
                  <th scope="col">
                    {t(
                      "自社の候補者数 L",
                      "本公司候选人数 L",
                      "Your candidates (L)",
                    )}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{s.n}</td>
                  <td>{applicantCount(s.n, s.structure, s.surplusPercent)}</td>
                  <td>{s.L}</td>
                </tr>
              </tbody>
            </table>
          </>
        )}
      {s.stage === "decision" &&
        (s.L > 0 ? (
          <>
            <ScoreChart L={s.L} t={t} />
            <p>
              {t(
                "1位は100点。順位 r の得点は 100 × (L − r + 1) / L。空席は0点です。",
                "第 1 名得 100 分，第 r 名得 100 × (L − r + 1) / L 分。空缺得 0 分。",
                "First place earns 100 points. Rank r earns 100 × (L − r + 1) / L. A vacancy earns zero.",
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
          </>
        ) : (
          <>
            <p>
              {t(
                "この回は候補者がいません。空席は0点です。",
                "本轮没有候选人，空缺得 0 分。",
                "Your candidate list is empty. The vacancy earns zero.",
              )}
            </p>
            {action(t("結果を見る", "查看结果", "View result"), {
              type: "choose",
              keep: null,
            })}
          </>
        ))}
      {s.stage === "result" && result && (
        <>
          <h2>{stageLabel("result", t)}</h2>
          <table
            className={styles.roundOutcomes}
            aria-label={stageLabel("result", t)}
          >
            {s.company && result.truthRank !== undefined && (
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
              <OutcomeRow
                t={t}
                keep={result.keep}
                cutoff={result.cutoff}
                rank={result.rank}
                payoff={result.points}
              />
              {result.truthRank !== undefined && (
                <OutcomeRow
                  t={t}
                  keep={100}
                  cutoff={s.L}
                  rank={result.truthRank}
                  payoff={score(s.L, result.truthRank)}
                  hypothetical
                />
              )}
            </tbody>
          </table>
          {action(
            s.round === s.rounds
              ? t("終了課題へ", "进入结束任务", "Final task")
              : t("次のラウンド", "下一轮", "Next round"),
            { type: "advance" },
          )}
        </>
      )}
      {s.stage === "risk" && (
        <>
          <h2>{stageLabel("risk", t)}</h2>
          <p>
            {t(
              "どちらを選びますか。この仮想の選択は実験の得点に加算されません。",
              "你会选哪一个？这道假设性选择不计入实验得分。",
              "Which would you choose? This hypothetical choice does not affect your score.",
            )}
          </p>
          <fieldset className={styles.rangeField}>
            <legend>{t("選択肢", "彩票选项", "Options")}</legend>
            {(["certain", "lottery"] as const).map((v, i) => (
              <label className={styles.single} key={v}>
                <input
                  type="radio"
                  name="risk"
                  checked={risk === v}
                  onChange={() => setRisk(v)}
                />
                {i
                  ? t(
                      "半々で100点か0点",
                      "各半概率得 100 或 0 分",
                      "50% for 100, otherwise 0",
                    )
                  : t("確実に40点", "确定得 40 分", "40 points for certain")}
              </label>
            ))}
          </fieldset>
          {action(
            t("選択して終了", "提交并结束", "Submit and finish"),
            { type: "risk", choice: risk ?? "certain" },
            !risk,
          )}
        </>
      )}
    </section>
  );
}
