"use client";
import {
  useStudentDraft,
  useStudentStore,
} from "@/components/student-recovery";
import { useEffect, useState } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { StudentWaitingCard } from "@/components/student-waiting-card";
import { EndExperimentButton } from "@/components/end-experiment-button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { translator } from "@/lib/ui-language";
import { MECHANISMS, type ParallelResult, type Ranking } from "../engine";
import { formatApplicantNumbers } from "../information";
import { designFor, isRanking } from "../design";
import type { ApplicantView, AttendanceLobby, TeacherView } from "../model";
import { GroupingField } from "./grouping-field";
import type { SaveGrouping } from "./use-grouping-save";
import { AttendanceTable } from "./attendance-table";
import { CompanyHiringLimits } from "./company-hiring-limits";
import type { GroupingUpdate } from "../grouping";
import { informationName, mechanismName, shortName } from "./labels";
import { GroupResults, MechanismResults } from "./group-results";
import { FullInformation } from "./full-information";

import { methodFor, ORDERS } from "../study";
import type { ClockCommand } from "../round-clock";
import { StudentTimer, TeacherTimer } from "./round-timer";
import {
  conditionName,
  mechanismRule,
  tierName,
  tierRule,
  timeoutRule,
} from "./study-labels";
import { StudyDashboard, StudentRoundResults } from "./study-dashboard";
import styles from "./room.module.css";

function ApplicantOutcomes({
  outcomes,
}: {
  outcomes: ParallelResult["rows"][number]["outcomes"];
}) {
  const t = translator(useExperimentLanguage());
  return (
    <table
      aria-label={t(
        "アルゴリズム別の採用結果",
        "各算法录用结果",
        "Hiring outcomes by algorithm",
      )}
    >
      <thead>
        <tr>
          <th scope="col">{t("アルゴリズム", "算法", "Algorithm")}</th>
          <th scope="col">{t("採用先", "录用公司", "Hire")}</th>
          <th scope="col">{t("得点", "得分", "Points")}</th>
        </tr>
      </thead>
      <tbody>
        {MECHANISMS.map((m) => (
          <tr key={m}>
            <th scope="row">{shortName(m)}</th>
            <td>
              {outcomes[m].company ?? t("未採用", "未获录用", "Unmatched")}
            </td>
            <td>{outcomes[m].points}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ApplicantIdentity({ number }: { number?: number }) {
  const t = translator(useExperimentLanguage());
  return (
    <h2
      className={styles.applicantIdentity}
      aria-live="polite"
      aria-atomic="true"
    >
      {t("あなたは", "你是", number == null ? "You are an " : "You are ")}
      <strong>
        {t("応募者", "应聘者", number == null ? "applicant" : "Applicant")}
        {number != null && ` ${number}`}
      </strong>
      {t("です", "", "")}
    </h2>
  );
}

export function ApplicantHeader({
  code,
  progress,
  submittedRound,
}: {
  code?: string;
  progress?: "processing" | "checking";
  submittedRound?: number;
}) {
  const t = translator(useExperimentLanguage());
  return (
    <div className={styles.applicantHeader}>
      <div>
        <h1>Matching</h1>
        {code && (
          <strong>
            {t("ルーム", "房间", "Room")} {code}
          </strong>
        )}
      </div>
      <p
        role="status"
        className={progress ? styles.submitting : styles.receipt}
      >
        {progress === "processing"
          ? t(
              "提出を処理しています。しばらくお待ちください。",
              "正在处理提交，请稍候。",
              "Processing your submission. Please wait.",
            )
          : progress === "checking"
            ? t(
                "提出状況を確認しています…",
                "正在确认提交状态…",
                "Checking your submission…",
              )
            : submittedRound !== undefined &&
              t(
                `ラウンド ${submittedRound} 提出済み`,
                `第 ${submittedRound} 轮已提交`,
                `Round ${submittedRound} submitted`,
              )}
      </p>
    </div>
  );
}

export function ApplicantPanel({
  v,
  busy,
  submit,
  draftRanking,
  onDraftChange,
}: {
  v: ApplicantView | AttendanceLobby;
  busy: boolean;
  submit: (report: Ranking) => void;
  draftRanking?: Ranking;
  onDraftChange?: (ranking: Ranking) => void;
}) {
  const lang = useExperimentLanguage(),
    t = translator(lang);
  const practice = v.profile === "practice";
  const store = useStudentStore();
  const task = ["applicant" in v ? v.applicant : "", v.study?.round].join("/");
  const [localDraft, setLocalDraft] = useStudentDraft<Ranking>("ranking", [], {
    bucket: "chen",
    task,
  });
  const submitted = "report" in v && !!v.report;
  useEffect(() => {
    if (submitted || v.phase === "finished") store.discard("chen", task);
  }, [store, submitted, v.phase, task]);
  const [closedAt, setClosedAt] = useState<number>();
  const locked =
    busy || (closedAt !== undefined && closedAt === v.study?.deadlineAt);
  const draft = draftRanking ?? localDraft,
    setDraft = onDraftChange ?? setLocalDraft;
  if (v.phase === "waiting" || "waitingForGroup" in v) {
    // Attendance rooms (including the demo) assign seats only at group start.
    const assigned =
      !v.byAttendance && "applicant" in v ? v.applicant : undefined;
    return (
      <StudentWaitingCard>
        <ApplicantIdentity number={assigned} />
        <p>
          {assigned == null
            ? t(
                "グループ分けが終わると、応募者番号が表示されます。",
                "老师分组后，这里会显示你的应聘者编号。",
                "Your applicant number will appear once the teacher assigns groups.",
              )
            : t("開始待ち", "等待开始", "Waiting for the start")}
        </p>
        <p>
          {t("入室済み", "已入室", "Joined")} {v.joined}
          {!v.byAttendance && ` / ${v.capacity}`}
        </p>
      </StudentWaitingCard>
    );
  }
  const tables =
    v.matrix && v.study && v.study.condition !== "own"
      ? "firms" in v.matrix
        ? v.matrix
        : { [v.study.condition]: v.matrix }
      : undefined;
  const workspace = (
    <div className={styles.applicantWorkspace}>
      <div className={styles.applicantInformation}>
        <section className="panel matching-card">
          <ApplicantIdentity number={v.applicant} />
          {v.byAttendance &&
            (v.result || v.phase === "finished") &&
            v.bots &&
            v.bots.length > 0 && (
              <p>
                {practice
                  ? t(
                      "ロボットの応募者番号",
                      "机器人应聘者编号",
                      "Robot applicant IDs",
                    ) +
                    " " +
                    v.bots.join(", ")
                  : t(
                      `ロボット ${v.bots.length}体`,
                      `${v.bots.length} 名机器人`,
                      `Robots: ${v.bots.length}`,
                    )}
              </p>
            )}
          <p>
            {v.study
              ? tierRule(t)
              : v.informationLevel === "partial" && !practice
                ? t(
                    "得点は採用先で決まります。各社は表の応募者番号を優先し、同じ優先区分では全員提出後の共通抽選で順位を決めます。",
                    "你的得分取决于录用公司。各公司优先考虑表内编号的应聘者，同一优先级内的顺序由全员提交后的一次共同抽签决定。",
                    "Your hire determines your points. Each company gives priority to the listed applicant numbers. A common lottery breaks ties after all rankings are submitted.",
                  )
                : t(
                    "得点は採用先で決まります。",
                    "你的得分取决于录用你的公司。",
                    "Your points depend on which company hires you.",
                  )}
          </p>
          <div
            className={styles.payoffs}
            role="region"
            aria-label={t(
              "企業別得点と採用枠",
              "公司得分和名额",
              "Company points and jobs",
            )}
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">{t("企業", "公司", "Company")}</th>
                  {v.study && (
                    <th scope="col">{t("企業区分", "企业类型", "Type")}</th>
                  )}
                  <th scope="col">
                    {t("自分の得点", "你的得分", "Your points")}
                  </th>
                  <th scope="col">{t("採用枠", "名额", "Jobs")}</th>
                  {v.informationLevel !== "zero" && (
                    <th scope="col">
                      {v.informationLevel === "low"
                        ? t("自分を優先", "优先本人", "Prioritizes you")
                        : t("優先番号", "优先编号", "Priority IDs")}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {v.companies.map((c, col) => (
                  <tr key={c.id}>
                    <th scope="row">{c.id}</th>
                    {v.study && (
                      <td>{tierName(col < v.study.topTierCount, t)}</td>
                    )}
                    <td>{c.points}</td>
                    <td>{c.capacity}</td>
                    {v.informationLevel === "low" && (
                      <td>
                        {c.preferred
                          ? t("はい", "是", "Yes")
                          : t("いいえ", "否", "No")}
                      </td>
                    )}
                    {c.priorityIds && (
                      <td className={styles.priorityIds}>
                        {formatApplicantNumbers(c.priorityIds)}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        {tables?.firms && (
          <FullInformation
            values={tables.firms}
            condition="firms"
            companies={v.companies}
          />
        )}
        {tables?.peers && (
          <FullInformation
            values={tables.peers}
            condition="peers"
            companies={v.companies}
          />
        )}
        {v.fullInformation && (
          <FullInformation
            values={v.fullInformation.payoffs}
            practice={v.fullInformation.practicePriority}
            companies={v.companies}
            lottery={v.publishedLottery}
          />
        )}
      </div>
      <section className="panel matching-card">
        {v.study && v.phase === "running" && (
          <>
            <h2>
              {t("ラウンド", "轮次", "Round")} {v.study.round} / 3 ·{" "}
              {shortName(methodFor(v.study))}
            </h2>
            <p>{mechanismRule(methodFor(v.study), t)}</p>
          </>
        )}
        <h2>
          {v.study && v.phase === "finished"
            ? t("ラウンド別の結果", "各轮结果", "Round results")
            : t("志望順位", "申报排序", "Your ranking")}
        </h2>
        {v.phase === "running" && !v.report ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!locked && isRanking(draft, v)) submit(draft);
            }}
          >
            <p>
              {v.study
                ? t(
                    "志望する企業を第1志望から順に選んでください。記入した企業のみが採用先の候補です。未採用は0点です。各回1回提出し、3回分の結果は最後に表示します。",
                    "从第一志愿起依次选择想申请的企业。只有填报的企业可以录用你，未获录用得 0 分。每轮提交一次，三轮结果在最后公布。",
                    "Select the companies you wish to apply to, in order. Only listed companies can hire you. Being unmatched pays 0. Submit once per round. You receive all three results at the end.",
                  )
                : t(
                    "志望する企業を第1志望から順に選んでください。選んだ企業のみが採用先の候補です。未採用の場合は0点です。提出は1回です。",
                    "请从第一志愿开始，依次选择你想申请的公司。只有名单上的公司可以录用你。未获录用得 0 分。名单只能提交一次。",
                    "Choose the companies you wish to apply to, starting with your first choice. Only companies on your list can hire you. If you are unmatched, you earn 0 points. You can submit once.",
                  )}
            </p>
            {v.study && <p className={styles.timeoutRule}>{timeoutRule(t)}</p>}
            <div className={`matching-actions ${styles.companyChoices}`}>
              {v.companies.map(({ id: c }) => (
                <button
                  className="button secondary"
                  type="button"
                  key={c}
                  disabled={locked || draft.includes(c)}
                  onClick={() => setDraft([...draft, c])}
                >
                  {t(`企業 ${c}`, `公司 ${c}`, `Company ${c}`)}
                </button>
              ))}
            </div>
            <p className="matching-order" aria-live="polite">
              {draft.join(" › ") || "—"}
            </p>
            <div className="matching-actions">
              <button
                className="button secondary"
                type="button"
                disabled={locked || !draft.length}
                onClick={() => setDraft([])}
              >
                {t("選び直す", "重新选择", "Clear choices")}
              </button>
              <button
                className="button primary"
                type="submit"
                aria-live="polite"
                disabled={locked || !isRanking(draft, v)}
              >
                {busy
                  ? t("提出中…", "提交中…", "Submitting…")
                  : t("順位を提出", "提交排序", "Submit ranking")}
              </button>
            </div>
          </form>
        ) : (
          <>
            {v.report && !v.roundOutcomes && (
              <p className="matching-order">{v.report.join(" › ")}</p>
            )}
            {v.study && v.roundOutcomes ? (
              <StudentRoundResults study={v.study} outcomes={v.roundOutcomes} />
            ) : v.result && "outcomes" in v.result ? (
              <ApplicantOutcomes outcomes={v.result.outcomes} />
            ) : v.result ? (
              <>
                <h3>
                  {v.result.company === null
                    ? t(
                        "未採用 · 0点",
                        "未获录用 · 0 分",
                        "Unmatched · 0 points",
                      )
                    : t(
                        `採用先 ${v.result.company} · ${v.result.points}点`,
                        `获公司 ${v.result.company} 录用 · ${v.result.points} 分`,
                        `Hired by ${v.result.company} · ${v.result.points} points`,
                      )}
                </h3>
                <p>
                  {t(
                    `同じ優先順位と他者の申告では、正直な申告なら${v.result.truthfulPoints}点、可能な最高得点は${v.result.bestPoints}点です。`,
                    `固定公司优先顺序和其他人的申报，你如实申报可得 ${v.result.truthfulPoints} 分，所有申报中的最高得分为 ${v.result.bestPoints} 分。`,
                    `With priorities and other reports fixed, your truthful ranking earns ${v.result.truthfulPoints} points. Your best possible ranking earns ${v.result.bestPoints}.`,
                  )}
                </p>
              </>
            ) : (
              <p role="status">
                {v.phase === "running" && (
                  <strong className={styles.submitted}>
                    {t("提出済み", "已提交", "Submitted")}
                  </strong>
                )}{" "}
                {v.phase === "finished"
                  ? t(
                      "このグループのマッチングが完了する前に実験が終了しました。",
                      "实验已结束，本组未完成匹配。",
                      "The session ended before your group finished matching.",
                    )
                  : v.study
                    ? t(
                        "全員の提出または締切後に進みます。結果は3ラウンド終了後に表示されます。",
                        "全班提交或截止后继续，三轮结束后显示结果。",
                        "The round closes when everyone submits or time runs out. Results appear after three rounds.",
                      )
                    : t(
                        "同じグループの他の応募者を待っています。",
                        "正在等待同组的其他应聘者。",
                        "Waiting for the other applicants in your group.",
                      )}
              </p>
            )}
          </>
        )}
      </section>
    </div>
  );
  return (
    <>
      {v.phase === "running" && v.study && (
        <StudentTimer
          key={v.study.round + "/" + v.study.deadlineAt}
          clock={v.study}
          serverNow={v.serverNow}
          onExpire={setClosedAt}
        />
      )}
      {workspace}
    </>
  );
}

export function TeacherPanel({
  v,
  busy,
  command,
  onClock,
  onSave,
  download,
}: {
  v: TeacherView;
  busy: boolean;
  onSave: SaveGrouping;
  onClock: (command: ClockCommand) => Promise<void>;
  command: (
    action: "start" | "finish",
    grouping?: GroupingUpdate,
  ) => Promise<void>;
  download?: React.ReactNode;
}) {
  const lang = useExperimentLanguage(),
    t = translator(lang),
    [confirm, setConfirm] = useState(false);
  const groupSize = v.groupSize;
  const design = designFor(v.profile, v.companyCount, groupSize);
  const grouping = v.grouping ?? { by: "size", value: groupSize };
  const firstMechanism = v.markets[0]?.mechanism;
  const commonMechanism = v.markets.every((m) => m.mechanism === firstMechanism)
    ? firstMechanism
    : undefined;
  return (
    <div key={v.phase} className={styles.teacherWorkspace}>
      <div className={styles.teacherControls}>
        <section className="panel matching-card">
          <h2>
            {v.phase === "waiting"
              ? t("実験設定", "实验设置", "Experiment settings")
              : t("進行状況", "实验进度", "Session progress")}
          </h2>
          {v.phase === "waiting" ? (
            <GroupingField
              key={v.code}
              revision={v.settingsRevision}
              onSave={onSave}
              study={v.study}
              saved={grouping}
              fixedCapacity={v.byAttendance ? undefined : v.capacity}
              joined={v.joined}
              companies={v.companyCount}
              informationLevel={v.informationLevel}
              busy={busy}
              onStart={(setting) => command("start", setting)}
            />
          ) : (
            <>
              {v.study && (
                <p>
                  {t("ラウンド", "轮次", "Round")} {v.study.round} / 3 ·{" "}
                  {shortName(methodFor(v.study))}
                </p>
              )}
              {v.study && v.phase === "running" && (
                <TeacherTimer
                  key={v.study.round + "/" + v.study.deadlineAt}
                  clock={v.study}
                  serverNow={v.serverNow}
                  busy={busy}
                  onClock={onClock}
                  missing={v.markets.reduce(
                    (sum, g) => sum + groupSize - g.submitted,
                    0,
                  )}
                />
              )}
              {!v.study && commonMechanism && commonMechanism !== "all" && (
                <p>
                  {t(
                    "全グループ共通のアルゴリズム",
                    "全房间共用的匹配机制",
                    "Mechanism for all groups",
                  )}{" "}
                  · {mechanismName(commonMechanism, lang)}
                </p>
              )}
              <p>
                {t("情報公開の範囲", "信息公开程度", "Information disclosure")}{" "}
                ·{" "}
                {v.study
                  ? conditionName(v.study.condition, t)
                  : informationName(v.informationLevel, lang)}
              </p>
              <p>
                {t(
                  `1グループにつき応募者${groupSize}人、企業${v.companyCount}社です。`,
                  `每组有 ${groupSize} 名应聘者、${v.companyCount} 家公司。`,
                  `Each group has ${groupSize} ${groupSize === 1 ? "applicant" : "applicants"} and ${v.companyCount} ${v.companyCount === 1 ? "company" : "companies"}.`,
                )}
              </p>
              <CompanyHiringLimits
                study={v.study}
                companies={design.companies}
              />
              <p>
                {t("入室済み", "已入室", "Joined")} {v.joined}
                {!v.byAttendance && ` / ${v.capacity}`} ·{" "}
                {t("完了したグループ", "已完成匹配的组", "Completed groups")}{" "}
                {
                  v.markets.filter((m) =>
                    v.study
                      ? m.grades?.[ORDERS[v.study.order][v.study.round - 1]]
                      : m.result,
                  ).length
                }{" "}
                / {v.markets.length}
              </p>
              <div className="matching-actions">
                {v.phase === "running" && (
                  <EndExperimentButton
                    label={t("実験を終了", "结束实验", "End experiment")}
                    disabled={busy}
                    onClick={() => setConfirm(true)}
                  />
                )}
                {v.phase === "finished" && (
                  <strong>
                    {t("実験終了", "实验已结束", "Session finished")}
                  </strong>
                )}
              </div>
            </>
          )}
          {v.phase !== "waiting" && download && (
            <div className="matching-actions">{download}</div>
          )}
        </section>
        {!v.study && v.phase !== "waiting" && (
          <MechanismResults markets={v.markets} design={design} />
        )}
      </div>
      {v.study && v.attendance && (
        <AttendanceTable
          entries={v.attendance}
          study={v.study}
          phase={v.phase}
        />
      )}
      <div className={styles.groups}>
        {v.study && v.phase !== "waiting" && (
          <StudyDashboard view={v} study={v.study} design={design} />
        )}
        {!v.study && v.markets.length > 0 && (
          <GroupResults
            markets={v.markets}
            design={design}
            phase={v.phase}
            showMechanism={!commonMechanism}
          />
        )}
      </div>
      {confirm && v.phase === "running" && (
        <ConfirmDialog
          title={t(
            "実験を終了しますか？",
            "结束实验？",
            "End this experiment?",
          )}
          message={t(
            "未完了のグループは採用先が決まらないまま終了します。提出済みの順位は保存されます。",
            "尚未完成匹配的组将结束实验，已提交的排序会保留。",
            "Incomplete groups will finish without hires. Submitted rankings will be kept.",
          )}
          danger
          confirmLabel={t("終了する", "确认结束", "End experiment")}
          cancelLabel={t("戻る", "返回", "Back")}
          onCancel={() => setConfirm(false)}
          onConfirm={async () => {
            await command("finish");
            setConfirm(false);
          }}
        />
      )}
    </div>
  );
}
