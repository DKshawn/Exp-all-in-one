"use client";
import { useState } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { StudentWaitingCard } from "@/components/student-waiting-card";
import { EndExperimentButton } from "@/components/end-experiment-button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { translator } from "@/lib/ui-language";
import { MECHANISMS, type Ranking } from "../engine";
import { designFor, isRanking, type Profile } from "../design";
import type {
  ApplicantView,
  AttendanceLobby,
  TeacherView,
  Market,
} from "../model";
import { GroupingField } from "./grouping-field";
import type { GroupingUpdate } from "../grouping";
import { informationName, mechanismName } from "./labels";
import { FullInformation } from "./full-information";

import styles from "./room.module.css";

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
  const [localDraft, setLocalDraft] = useState<Ranking>([]);
  const draft = draftRanking ?? localDraft,
    setDraft = onDraftChange ?? setLocalDraft;
  if (v.phase === "waiting" || "waitingForGroup" in v)
    return (
      <StudentWaitingCard>
        <h2>{t("開始待ち", "等待开始", "Waiting for the start")}</h2>
        <p>
          {t("入室済み", "已入室", "Joined")} {v.joined}
          {!v.byAttendance && ` / ${v.capacity}`}
        </p>
        {v.byAttendance && (
          <p>
            {t(
              "教員がグループを分けるまでお待ちください。",
              "请等待老师分组。",
              "Your teacher will assign the groups.",
            )}
          </p>
        )}
      </StudentWaitingCard>
    );
  return (
    <div className={styles.applicantWorkspace}>
      <div className={styles.applicantInformation}>
        <section className="panel matching-card">
          <h2>
            {t(
              `応募者 ${v.applicant}`,
              `应聘者 ${v.applicant}`,
              `Applicant ${v.applicant}`,
            )}
          </h2>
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
            {v.informationLevel === "partial" && !practice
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
                  <th>{t("企業", "公司", "Company")}</th>
                  <th>{t("自分の得点", "你的得分", "Your points")}</th>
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
                {v.companies.map((c) => (
                  <tr key={c.id}>
                    <th scope="row">{c.id}</th>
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
                      <td>
                        {c.priorityIds.length === 1
                          ? c.priorityIds[0]
                          : c.priorityIds[0] + "–" + c.priorityIds.at(-1)}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        {v.informationLevel === "full" && (
          <FullInformation
            design={designFor(v.profile, v.companyCount, v.groupSize)}
            lottery={v.publishedLottery}
          />
        )}
      </div>
      <section className="panel matching-card">
        <h2>{t("志望順位", "申报排序", "Your ranking")}</h2>
        {v.phase === "running" && !v.report ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (isRanking(draft, v)) submit(draft);
            }}
          >
            <p>
              {t(
                "志望する企業を第1志望から順に選んでください。選んだ企業のみが採用先の候補です。未採用の場合は0点です。提出は1回です。",
                "请从第一志愿开始，依次选择你想申请的公司。只有名单上的公司可以录用你。未获录用得 0 分。名单只能提交一次。",
                "Choose the companies you wish to apply to, starting with your first choice. Only companies on your list can hire you. If you are unmatched, you earn 0 points. You can submit once.",
              )}
            </p>
            <div className={`matching-actions ${styles.companyChoices}`}>
              {v.companies.map(({ id: c }) => (
                <button
                  className="button secondary"
                  type="button"
                  key={c}
                  disabled={busy || draft.includes(c)}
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
                disabled={busy || !draft.length}
                onClick={() => setDraft([])}
              >
                {t("選び直す", "重新选择", "Clear choices")}
              </button>
              <button
                className="button primary"
                type="submit"
                disabled={busy || !isRanking(draft, v)}
              >
                {t("順位を提出", "提交排序", "Submit ranking")}
              </button>
            </div>
          </form>
        ) : (
          <>
            {v.report && (
              <p className="matching-order">{v.report.join(" › ")}</p>
            )}
            {v.result ? (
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
                {v.phase === "finished"
                  ? t(
                      "このグループのマッチングが完了する前に実験が終了しました。",
                      "实验已结束，本组未完成匹配。",
                      "The session ended before your group finished matching.",
                    )
                  : t(
                      "提出済みです。同じグループの他の応募者を待っています。",
                      "已提交，正在等待同组的其他应聘者。",
                      "Submitted. Waiting for the other applicants in your group.",
                    )}
              </p>
            )}
          </>
        )}
      </section>
    </div>
  );
}

export function MarketPanel({
  market: m,
  profile,
  size,
}: {
  market: Market;
  profile: Profile;
  size: number;
}) {
  const lang = useExperimentLanguage(),
    t = translator(lang),
    r = m.result;
  const rows = r && (
    <table>
      <thead>
        <tr>
          {[
            t("応募者", "应聘者", "Applicant"),
            t("申告", "申报", "Report"),
            t("採用先", "录用", "Hire"),
            t("得点", "得分", "Points"),
          ].map((h) => (
            <th key={h}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {r.rows.map((row) => (
          <tr key={row.applicant}>
            <th scope="row">
              {row.applicant}
              {m.bots?.includes(row.applicant) && (
                <> · {t("ロボット", "机器人", "Robot")}</>
              )}
            </th>
            <td>{row.report.join(" › ")}</td>
            <td>{row.company ?? t("未採用", "未获录用", "Unmatched")}</td>
            <td>{row.points}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <section className="panel matching-card">
      <h2>
        {t(`グループ ${m.market}`, `第 ${m.market} 组`, `Group ${m.market}`)}
      </h2>
      <h3>{mechanismName(m.mechanism, lang)}</h3>
      {!!m.bots?.length && (
        <p>
          {t(
            `学生 ${size - m.bots.length}人 · ロボット ${m.bots.length}体`,
            `${size - m.bots.length} 名学生 · ${m.bots.length} 名机器人`,
            `Students: ${size - m.bots.length} · Robots: ${m.bots.length}`,
          )}
        </p>
      )}
      {!r ? (
        <p>
          {m.bots?.length
            ? t("学生の提出", "学生已提交", "Student submissions")
            : t("提出済み", "已提交", "Submitted")}{" "}
          {m.submitted - (m.bots?.length ?? 0)} / {size - (m.bots?.length ?? 0)}
        </p>
      ) : (
        <>
          {profile === "practice" && rows}
          <dl className="matching-stats">
            {[
              [
                m.bots?.length
                  ? t(
                      "正直な申告（ロボット含む）",
                      "如实申报（含机器人）",
                      "Truthful reports incl. robots",
                    )
                  : t("正直な申告", "如实申报", "Truthful reports"),
                r.rows.filter((row) => row.truthful).length + " / " + size,
              ],
              [t("合計得点", "总得分", "Total points"), r.total],
              [
                t("ブロッキングペア", "阻挡对", "Blocking pairs"),
                r.blocking.length +
                  (profile === "practice" && r.blocking.length
                    ? " (" +
                      r.blocking
                        .map((b) => b.applicant + "–" + b.company)
                        .join(", ") +
                      ")"
                    : ""),
              ],
              [
                t("パレート効率的", "帕累托有效", "Pareto efficient"),
                r.efficient ? t("はい", "是", "Yes") : t("いいえ", "否", "No"),
              ],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {profile === "formal" && (
            <details>
              <summary className="button secondary small-button disclosure-button">
                {t("個別の採用結果", "逐人录用结果", "Individual hires")}
              </summary>
              <div
                className={styles.resultsScroll}
                role="region"
                aria-label={t(
                  "個別の採用結果",
                  "逐人录用结果",
                  "Individual hires",
                )}
                tabIndex={0}
              >
                {rows}
              </div>
            </details>
          )}
        </>
      )}
    </section>
  );
}
function Comparisons({ markets }: { markets: Market[] }) {
  const lang = useExperimentLanguage(),
    t = translator(lang);
  const completed = markets.flatMap((m) =>
    m.result
      ? [{ mechanism: m.mechanism, result: m.result, bots: m.bots }]
      : [],
  );
  if (completed.length < 2) return null;
  return (
    <section className="panel matching-card">
      <h2>
        {t("アルゴリズム別の結果", "匹配机制比较", "Results by mechanism")}
      </h2>
      <p>
        {completed.some((g) => g.bots?.length)
          ? t(
              "完了したグループについて、正直申告率と平均点は学生のみ、安定性はロボットを含む全員で計算します。",
              "仅统计已完成的组。如实率和均分按学生计算，稳定性按全组（含机器人）计算。",
              "Completed groups only. Truthful reporting and mean points use student reports. Stability includes robot assignments.",
            )
          : t(
              "マッチングが完了したグループのみを集計します。得点は応募者1人あたりの平均です。",
              "仅统计已完成匹配的组。均分按应聘者计算。",
              "Completed groups only. Mean points are per applicant.",
            )}
      </p>
      <table>
        <thead>
          <tr>
            {[
              t("アルゴリズム", "机制", "Mechanism"),
              t("組数", "组数", "Groups"),
              t("正直申告", "如实率", "Truthful"),
              t("平均点", "均分", "Mean"),
              t("安定", "稳定", "Stable"),
            ].map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {MECHANISMS.map((m) => {
            const sample = completed.filter((g) => g.mechanism === m);
            if (!sample.length) return null;
            const rows = sample.flatMap((g) =>
              g.result.rows.filter((row) => !g.bots?.includes(row.applicant)),
            );
            return (
              <tr key={m}>
                <th scope="row">
                  {m === "boston" ? "Boston" : m.toUpperCase()}
                </th>
                <td>{sample.length}</td>
                <td>
                  {Math.round(
                    (100 * rows.filter((r) => r.truthful).length) / rows.length,
                  )}
                  %
                </td>
                <td>
                  {(
                    rows.reduce((n, row) => n + row.points, 0) / rows.length
                  ).toFixed(1)}
                </td>
                <td>
                  {sample.filter((g) => !g.result.blocking.length).length}/
                  {sample.length}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
export function TeacherPanel({
  v,
  busy,
  command,
  download,
}: {
  v: TeacherView;
  busy: boolean;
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
  const grouping = v.grouping ?? { by: "size", value: groupSize };
  return (
    <div className={styles.teacherWorkspace}>
      <div className={styles.teacherControls}>
        <section className="panel matching-card">
          <h2>
            {v.phase === "waiting"
              ? t("実験設定", "实验设置", "Experiment settings")
              : t("進行状況", "实验进度", "Session progress")}
          </h2>
          {v.phase === "waiting" ? (
            <GroupingField
              key={[
                v.code,
                grouping.by,
                grouping.value,
                v.companyCount,
                v.informationLevel,
              ].join("/")}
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
              <p>
                {t("情報公開の範囲", "信息公开程度", "Information disclosure")}{" "}
                · {informationName(v.informationLevel, lang)}
              </p>
              <p className={styles.quotas}>
                {t(
                  `1組${groupSize}人`,
                  `每组 ${groupSize} 人`,
                  `${groupSize} per group`,
                )}{" "}
                ·{" "}
                {t(
                  `${v.companyCount}社`,
                  `${v.companyCount} 家公司`,
                  `${v.companyCount} ${v.companyCount === 1 ? "company" : "companies"}`,
                )}{" "}
                ·{" "}
                {designFor(v.profile, v.companyCount, groupSize)
                  .companies.map((c) => c.id + " " + c.capacity)
                  .join(" · ")}
              </p>
              <p>
                {t("入室済み", "已入室", "Joined")} {v.joined}
                {!v.byAttendance && ` / ${v.capacity}`} ·{" "}
                {t("完了したグループ", "已完成匹配的组", "Completed groups")}{" "}
                {v.markets.filter((m) => m.result).length} / {v.markets.length}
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
        <Comparisons markets={v.markets} />
      </div>
      <div className={styles.groups}>
        {v.markets.map((m) => (
          <MarketPanel
            key={m.market}
            market={m}
            profile={v.profile}
            size={groupSize}
          />
        ))}
      </div>
      {confirm && (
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
