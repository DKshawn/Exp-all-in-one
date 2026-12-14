"use client";
import { isParticipantNo } from "@/lib/entry-fields";

import { useState } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { StudyDetailDialog } from "@/experiments/double-auction/components/study-detail-dialog";
import { translator } from "@/lib/ui-language";
import type { Design } from "../design";
import type { ApplicantView, TeacherView } from "../model";
import { ORDERS, reportMeasures, studyGroupDesign, type Study } from "../study";
import { shortName } from "./labels";
import styles from "./room.module.css";

export function StudentRoundResults({
  study,
  outcomes,
}: {
  study: Study;
  outcomes: NonNullable<ApplicantView["roundOutcomes"]>;
}) {
  const t = translator(useExperimentLanguage());
  return (
    <div className={styles.dashboardScroll} tabIndex={0}>
      <table
        aria-label={t(
          "アルゴリズム別の採用結果",
          "各算法录用结果",
          "Hiring outcomes by algorithm",
        )}
      >
        <thead>
          <tr>
            {[
              t("アルゴリズム", "算法", "Algorithm"),
              t("申告順位", "申报排序", "Your ranking"),
              t("採用先", "录用企业", "Hire"),
              t("得点", "得分", "Points"),
            ].map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ORDERS[study.order].map((m) => {
            const row = outcomes[m];
            return (
              <tr key={m}>
                <th scope="row">{shortName(m)}</th>
                <td>{row?.report.join(" › ") ?? "—"}</td>
                <td>
                  {row
                    ? (row.company ?? t("未採用", "未录用", "Unmatched"))
                    : "—"}
                </td>
                <td>{row?.points ?? "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
export function StudyDashboard({
  view,
  study,
  design,
}: {
  view: TeacherView;
  study: Study;
  design: Design;
}) {
  const t = translator(useExperimentLanguage());
  const methods = ORDERS[study.order];
  const [showStability, setShowStability] = useState(false);
  const stabilityTitle = t(
    "安定グループの説明",
    "稳定组说明",
    "About stable groups",
  );
  const hires = t("個別の採用結果", "个人录用结果", "Individual hires");
  const gradedMarkets = view.markets.filter((g) =>
    methods.some((m) => g.grades?.[m]?.rows.length),
  );
  return (
    <section className="panel matching-card">
      <h2>{t("グループ別の進行状況", "各组进度", "Group progress")}</h2>
      <div className={styles.dashboardScroll} tabIndex={0}>
        <table
          aria-label={t("グループ別の進行状況", "各组进度", "Group progress")}
        >
          <thead>
            <tr>
              <th>{t("グループ", "组别", "Group")}</th>
              <th>{t("学生の提出", "学生已提交", "Student submissions")}</th>
              <th>{t("ロボット", "机器人", "Robots")}</th>
            </tr>
          </thead>
          <tbody>
            {view.markets.map((g) => (
              <tr key={g.market}>
                <th scope="row">{g.market}</th>
                <td>
                  {g.submitted - (g.bots?.length ?? 0)} /{" "}
                  {view.groupSize - (g.bots?.length ?? 0)}
                </td>
                <td>{g.bots?.length ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {view.phase === "finished" && (
        <>
          <h2>
            {t("アルゴリズム別の結果", "各算法结果", "Results by algorithm")}
          </h2>
          <div className={styles.dashboardScroll} tabIndex={0}>
            <table>
              <thead>
                <tr>
                  {[
                    t("アルゴリズム", "算法", "Algorithm"),
                    t("学生数", "学生数", "Students"),
                    t("平均志望数", "平均志愿数", "Mean list length"),
                    t("正直申告率", "完整如实申报率", "Full truthful reports"),
                    t("第1志望一致率", "第一志愿一致率", "True first choice"),
                    t("平均点", "均分", "Mean points"),
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                  <th scope="col">
                    {t("安定グループ", "稳定组", "Stable groups")}
                    <button
                      type="button"
                      className={`button secondary ${styles.stabilityHelp}`}
                      aria-label={stabilityTitle}
                      aria-haspopup="dialog"
                      onClick={() => setShowStability(true)}
                    >
                      ⓘ
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {methods.map((m) => {
                  let count = 0,
                    length = 0,
                    truthful = 0,
                    first = 0,
                    points = 0,
                    groups = 0,
                    stable = 0;
                  for (const g of view.markets) {
                    const grade = g.grades?.[m];
                    if (!grade) continue;
                    groups++;
                    if (!grade.blockingCount) stable++;
                    const bots = new Set(g.bots);
                    const groupTruth = studyGroupDesign(
                      design,
                      study,
                      g.fitSeed ?? null,
                      g.roleOrder,
                    ).truth;
                    grade.rows.forEach((row, i) => {
                      if (bots.has(i + 1)) return;
                      const truth = groupTruth[i];
                      const measures = reportMeasures(truth, row.report);
                      count++;
                      length += row.report.length;
                      truthful += Number(measures.fullTruth);
                      first += Number(measures.firstTruth);
                      points += row.points;
                    });
                  }
                  return (
                    <tr key={m}>
                      <th scope="row">{shortName(m)}</th>
                      <td>{count}</td>
                      <td>{count ? (length / count).toFixed(1) : "—"}</td>
                      <td>
                        {count
                          ? Math.round((100 * truthful) / count) + "%"
                          : "—"}
                      </td>
                      <td>
                        {count ? Math.round((100 * first) / count) + "%" : "—"}
                      </td>
                      <td>{count ? (points / count).toFixed(1) : "—"}</td>
                      <td>
                        {stable} / {groups}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <StudyDetailDialog
            label={stabilityTitle}
            className={styles.stabilityDialog}
            open={showStability}
            onClose={() => setShowStability(false)}
          >
            <p>
              {t(
                "分母は、そのアルゴリズムで採用結果が確定したグループ数です。分子は、そのうちブロッキングペアが一つもないグループ数です。",
                "分母是该算法下已确定录用结果的组数。分子是其中没有阻挡对的组数。",
                "The denominator counts groups with a completed allocation under this algorithm. The numerator counts those with no blocking pairs.",
              )}
            </p>
            <p>
              {t(
                "応募者が真の志望順位で今の採用先より希望する企業を調べます。その企業に空き枠があるか、採用された人よりもその応募者の優先順位が高ければ、この応募者と企業がブロッキングペアになります。未採用の応募者は全企業が対象です。ロボットも判定に含みます。",
                "如果应聘者按真实偏好更想去另一家公司，而该公司有空缺，或已录用的人中有人比该应聘者优先级低，两者就构成阻挡对。对未被录用的应聘者检查所有公司。判断包括机器人。",
                "An applicant and a company form a blocking pair if the applicant truly prefers it to their assigned company and it has a vacancy or has hired someone with lower priority. For unmatched applicants, every company is considered. Robot applicants are included.",
              )}
            </p>
          </StudyDetailDialog>
        </>
      )}
      {gradedMarkets.length > 0 && (
        <>
          <h2>{hires}</h2>
          <div
            className={styles.dashboardScroll}
            role="region"
            aria-label={hires}
            tabIndex={0}
          >
            <table aria-label={hires}>
              <thead>
                <tr>
                  {[
                    t("グループ", "组别", "Group"),
                    t("応募者", "应聘者", "Applicant"),
                    view.attendance
                      ? isParticipantNo(view.attendance[0]?.nickname)
                        ? t("参加番号", "参与编号", "Participant no.")
                        : t("学籍番号", "学号", "Student ID")
                      : t("ニックネーム", "昵称", "Nickname"),
                    t("アルゴリズム", "算法", "Algorithm"),
                    t("申告順位", "志愿", "Ranking"),
                    t("採用先", "录用企业", "Hire"),
                    t("得点", "得分", "Points"),
                  ].map((h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {gradedMarkets.flatMap((g) => {
                  const bots = new Set(g.bots);
                  return methods.flatMap(
                    (m) =>
                      g.grades?.[m]?.rows.map((r, i) => (
                        <tr key={g.market + "/" + m + "/" + i}>
                          <td>{g.market}</td>
                          <th scope="row">{i + 1}</th>
                          <td>
                            {bots.has(i + 1)
                              ? t("ロボット", "机器人", "Robot")
                              : (g.nicknameByApplicant?.[i + 1] ?? "—")}
                          </td>
                          <td>{shortName(m)}</td>
                          <td>{r.report.join(" › ")}</td>
                          <td>
                            {r.company ?? t("未採用", "未录用", "Unmatched")}
                          </td>
                          <td>{r.points}</td>
                        </tr>
                      )) ?? [],
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
