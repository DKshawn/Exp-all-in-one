"use client";

import { useState } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { StudyDetailDialog } from "@/experiments/double-auction/components/study-detail-dialog";
import { translator } from "@/lib/ui-language";
import { assignRoles, type Design } from "../design";
import { comparisonFor, MECHANISMS } from "../engine";
import { shortName } from "./labels";
import type { Market, Phase } from "../model";
import { resultsByMechanism, studentReporting } from "../mechanism-results";
import styles from "./room.module.css";

export function MechanismResults({
  markets,
  design,
}: {
  markets: Market[];
  design: Design;
}) {
  const t = translator(useExperimentLanguage());
  const title = t(
    "アルゴリズム別の結果",
    "匹配机制比较",
    "Results by mechanism",
  );
  const mean = t("平均点", "均分", "Mean points");
  const stable = t("安定グループ", "稳定组数", "Stable groups");
  const parallel = markets.every((m) => m.mechanism === "all");
  return (
    <section className="panel matching-card">
      <h2>{title}</h2>
      <div
        className={styles.dashboardScroll}
        role="region"
        aria-label={title}
        tabIndex={0}
      >
        <table aria-label={title}>
          {parallel ? (
            <thead>
              <tr>
                <th scope="col">{t("アルゴリズム", "算法", "Algorithm")}</th>
                <th scope="col">{mean}</th>
                <th scope="col">{stable}</th>
              </tr>
            </thead>
          ) : (
            <>
              <colgroup span={1} />
              <colgroup span={3} />
              <colgroup span={2} />
              <thead>
                <tr>
                  <th rowSpan={2} scope="col">
                    {t("アルゴリズム", "算法", "Algorithm")}
                  </th>
                  <th colSpan={3} scope="colgroup">
                    {t(
                      "実施グループの結果",
                      "实际使用该算法的组",
                      "Groups using this algorithm",
                    )}
                  </th>
                  <th colSpan={2} scope="colgroup">
                    {t(
                      "同じ申告での比較",
                      "相同志愿下的对照结果",
                      "Same reports, all groups",
                    )}
                  </th>
                </tr>
                <tr>
                  {[
                    t("グループ数", "组数", "Groups"),
                    mean,
                    stable,
                    mean,
                    stable,
                  ].map((h, i) => (
                    <th key={i} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
            </>
          )}
          <tbody>
            {resultsByMechanism(markets, design).map(
              ({ mechanism, actual, replay }) => (
                <tr key={mechanism}>
                  <th scope="row">{shortName(mechanism)}</th>
                  {!parallel && (
                    <>
                      <td>{actual.groups}</td>
                      <td>
                        {actual.students
                          ? (actual.points / actual.students).toFixed(1)
                          : "—"}
                      </td>
                      <td>
                        {actual.groups
                          ? `${actual.stable} / ${actual.groups}`
                          : "—"}
                      </td>
                    </>
                  )}
                  <td>
                    {replay.students
                      ? (replay.points / replay.students).toFixed(1)
                      : "—"}
                  </td>
                  <td>
                    {replay.groups
                      ? `${replay.stable} / ${replay.groups}`
                      : "—"}
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
      <p className={styles.comparisonNote}>
        {t(
          "完了した各グループの志望順位と優先順位を固定し、3方式で比較します。平均点は学生のみ、安定性は全員が対象です。",
          "三种算法使用各已完成组的同一份志愿和优先顺序。均分只计学生，稳定性按全组计算。",
          "All three algorithms use the same reports and priorities from each completed group. Mean points cover students. Stability covers everyone.",
        )}
      </p>
    </section>
  );
}

function IndividualHires({
  market,
  design,
  close,
}: {
  market: Market;
  design: Design;
  close: () => void;
}) {
  const t = translator(useExperimentLanguage());
  const result = market.result;
  if (!result) return null;
  const bots = new Set(market.bots);
  const comparisons =
    market.mechanism !== "all" && market.result
      ? comparisonFor(
          market.mechanism,
          market.result,
          assignRoles(design, market.roleOrder),
        )
      : undefined;
  const title = t(
    `グループ ${market.market}`,
    `第 ${market.market} 组`,
    `Group ${market.market}`,
  );
  const hires = t("個別の採用結果", "逐人录用结果", "Individual hires");
  const unmatched = t("未採用", "未获录用", "Unmatched");
  return (
    <StudyDetailDialog
      label={hires}
      title={title}
      open
      onClose={close}
      closeLabel={t("閉じる", "关闭", "Close")}
      className={styles.hiresDialog}
    >
      {"summaries" in result && (
        <div
          className={styles.dashboardScroll}
          role="region"
          aria-label={title}
          tabIndex={0}
        >
          <table aria-label={title}>
            <thead>
              <tr>
                {[
                  t("アルゴリズム", "算法", "Algorithm"),
                  t("合計得点", "总得分", "Total points"),
                  t("ブロッキングペア", "阻挡对", "Blocking pairs"),
                  t("パレート効率的", "帕累托有效", "Pareto efficient"),
                ].map((h) => (
                  <th key={h} scope="col">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MECHANISMS.map((m) => (
                <tr key={m}>
                  <th scope="row">{shortName(m)}</th>
                  <td>{result.summaries[m].total}</td>
                  <td>{result.summaries[m].blockingCount}</td>
                  <td>
                    {result.summaries[m].efficient
                      ? t("はい", "是", "Yes")
                      : t("いいえ", "否", "No")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div
        className={styles.dashboardScroll}
        role="region"
        aria-label={hires}
        tabIndex={0}
      >
        <table aria-label={hires}>
          <colgroup span={2} />
          {market.mechanism !== "all" && (
            <>
              <colgroup span={2} />
              <colgroup span={3} />
            </>
          )}
          {market.mechanism === "all" &&
            MECHANISMS.map((m) => <colgroup key={m} span={2} />)}
          <thead>
            <tr>
              <th rowSpan={2} scope="col">
                {t("応募者", "应聘者", "Applicant")}
              </th>
              <th rowSpan={2} scope="col">
                {t("申告", "申报志愿", "Report")}
              </th>
              {market.mechanism === "all" ? (
                MECHANISMS.map((m) => (
                  <th key={m} colSpan={2} scope="colgroup">
                    {shortName(m)}
                  </th>
                ))
              ) : (
                <>
                  <th colSpan={2} scope="colgroup">
                    {t("実際の結果", "实际结果", "Actual outcome")} (
                    {shortName(market.mechanism)})
                  </th>
                  <th colSpan={3} scope="colgroup">
                    {t(
                      "同じ申告での採用先",
                      "相同志愿下的录用公司",
                      "Hire with the same report",
                    )}
                  </th>
                </>
              )}
            </tr>
            <tr>
              {market.mechanism === "all" ? (
                MECHANISMS.flatMap((m) => [
                  <th scope="col" key={m + "-company"}>
                    {t("採用先", "录用公司", "Hire")}
                  </th>,
                  <th scope="col" key={m + "-points"}>
                    {t("得点", "得分", "Points")}
                  </th>,
                ])
              ) : (
                <>
                  <th scope="col">{t("採用先", "录用公司", "Hire")}</th>
                  <th scope="col">{t("得点", "得分", "Points")}</th>
                  {MECHANISMS.map((m) => (
                    <th scope="col" key={m}>
                      {shortName(m)}
                    </th>
                  ))}
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {result.rows.map((row) => (
              <tr key={row.applicant}>
                <th scope="row">
                  {row.applicant}
                  {bots.has(row.applicant) &&
                    " · " + t("ロボット", "机器人", "Robot")}
                </th>
                <td className={styles.reportCell}>{row.report.join(" › ")}</td>
                {"outcomes" in row ? (
                  MECHANISMS.flatMap((m) => [
                    <td key={m + "-company"}>
                      {row.outcomes[m].company ?? unmatched}
                    </td>,
                    <td key={m + "-points"}>{row.outcomes[m].points}</td>,
                  ])
                ) : (
                  <>
                    <td>{row.company ?? unmatched}</td>
                    <td>{row.points}</td>
                    {MECHANISMS.map((m) => (
                      <td key={m}>
                        {comparisons
                          ? (comparisons[m].hires[row.applicant - 1] ??
                            unmatched)
                          : "—"}
                      </td>
                    ))}
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {design.profile === "practice" &&
        "blocking" in result &&
        result.blocking.length > 0 && (
          <p>
            {t("ブロッキングペア", "阻挡对", "Blocking pairs")} ·{" "}
            {result.blocking
              .map((b) => b.applicant + "–" + b.company)
              .join(", ")}
          </p>
        )}
    </StudyDetailDialog>
  );
}

function reportingRate({
  truthful,
  students,
}: ReturnType<typeof studentReporting>) {
  return students
    ? `${Math.round((100 * truthful) / students)}% (${truthful} / ${students})`
    : "—";
}

export function GroupResults({
  markets,
  design,
  phase,
  showMechanism,
}: {
  markets: Market[];
  design: Design;
  phase: Phase;
  showMechanism: boolean;
}) {
  const t = translator(useExperimentLanguage());
  const [selected, setSelected] = useState<number | null>(null);
  const selectedMarket = markets.find((m) => m.market === selected);
  const size = design.truth.length;
  const title = t(
    "グループ別の進捗と結果",
    "各组进度与结果",
    "Group progress and results",
  );
  const hires = t("個別の採用結果", "逐人录用结果", "Individual hires");
  const reporting = markets.map(studentReporting);
  const parallel = markets.every((m) => m.mechanism === "all");
  const overall = reporting.reduce(
    (total, group) => ({
      truthful: total.truthful + group.truthful,
      students: total.students + group.students,
    }),
    { truthful: 0, students: 0 },
  );
  return (
    <section className="panel matching-card">
      <h2>{title}</h2>
      {phase !== "waiting" && (
        <p>
          {t(
            "完了グループ全体の学生の正直申告率",
            "已完成组学生如实申报率",
            "Student truthful reporting across completed groups",
          )}{" "}
          · {reportingRate(overall)}
        </p>
      )}
      <div
        className={styles.dashboardScroll}
        role="region"
        aria-label={title}
        tabIndex={0}
      >
        <table aria-label={title}>
          <thead>
            <tr>
              {[
                t("グループ", "组别", "Group"),
                ...(showMechanism
                  ? [t("アルゴリズム", "算法", "Algorithm")]
                  : []),
                t("学生数", "学生数", "Students"),
                t("ロボット数", "机器人数", "Robots"),
                t("学生の提出", "学生已提交", "Student submissions"),
                t(
                  "学生の正直申告率",
                  "学生如实申报率",
                  "Student truthful reporting",
                ),
                ...(!parallel
                  ? [
                      t("合計得点", "总得分", "Total points"),
                      t("ブロッキングペア", "阻挡对", "Blocking pairs"),
                      t("パレート効率的", "帕累托有效", "Pareto efficient"),
                    ]
                  : []),
                hires,
              ].map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {markets.map((m, i) => {
              const bots = m.bots?.length ?? 0;
              const r = m.result;
              return (
                <tr key={m.market}>
                  <th scope="row">{m.market}</th>
                  {showMechanism && m.mechanism !== "all" && (
                    <td>{shortName(m.mechanism)}</td>
                  )}
                  <td>{size - bots}</td>
                  <td>{bots}</td>
                  <td>
                    {m.submitted - bots} / {size - bots}
                  </td>
                  <td>{reportingRate(reporting[i])}</td>
                  {!parallel && (
                    <>
                      <td>{r && "total" in r ? r.total : "—"}</td>
                      <td>{r && "blocking" in r ? r.blocking.length : "—"}</td>
                      <td>
                        {r && "efficient" in r
                          ? r.efficient
                            ? t("はい", "是", "Yes")
                            : t("いいえ", "否", "No")
                          : "—"}
                      </td>
                    </>
                  )}
                  <td>
                    {r ? (
                      <button
                        type="button"
                        className="button secondary small-button"
                        aria-haspopup="dialog"
                        aria-label={t(
                          `グループ ${m.market} の個別の採用結果を表示`,
                          `查看第 ${m.market} 组逐人录用结果`,
                          `View individual hires for group ${m.market}`,
                        )}
                        onClick={() => setSelected(m.market)}
                      >
                        {t("表示", "查看", "View")}
                      </button>
                    ) : phase === "finished" ? (
                      t("未確定", "未结算", "Unsettled")
                    ) : (
                      t("提出待ち", "等待提交", "Awaiting reports")
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {selectedMarket && (
        <IndividualHires
          market={selectedMarket}
          design={design}
          close={() => setSelected(null)}
        />
      )}
    </section>
  );
}
