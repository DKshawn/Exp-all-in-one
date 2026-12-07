"use client";
import { memo, useId, useMemo } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import type { ApplicantCompany } from "../information";
import styles from "./room.module.css";

export const FullInformation = memo(function FullInformation({
  values,
  practice,
  companies,
  lottery,
  condition,
}: {
  values: readonly (readonly number[])[];
  practice?: number[][];
  condition?: "firms" | "peers";
  companies: ApplicantCompany[];
  lottery?: readonly number[];
}) {
  const t = translator(useExperimentLanguage());
  const heading = useId();
  const note = useId();
  const applicantAxis = useId();
  const companyAxis = useId();
  const lotteryHeading = useId();
  const byPriority = condition === "firms";
  const rows = useMemo(() => {
    if (!byPriority) return values;
    const applicantsByRank: number[][] = values.map(() => []);
    values.forEach((ranks, applicantIndex) => {
      ranks.forEach((rank, companyIndex) => {
        applicantsByRank[rank - 1][companyIndex] = applicantIndex + 1;
      });
    });
    return applicantsByRank;
  }, [values, byPriority]);
  const priority = companies.map((company) => new Set(company.priorityIds));

  return (
    <section className={`panel matching-card ${styles.rankingCard}`}>
      <h2 id={heading}>
        {byPriority
          ? t("企業の優先順位", "企业优先顺序", "Company priorities")
          : t("応募者別の得点表", "应聘者得分表", "Applicant payoff table")}
      </h2>
      <p className={styles.rankingNote} id={note}>
        {byPriority
          ? t(
              "各列に、その企業が優先する順に応募者番号を上から並べています。",
              "每列是一家企业，应聘者编号按优先顺序从上往下排列。",
              "Each column lists applicant numbers in that company’s priority order, highest first.",
            )
          : condition === "peers"
            ? t(
                "採用された場合の各応募者の得点です。",
                "每个数字表示该应聘者被该企业录用时的得分。",
                "Each entry is the applicant’s payoff if hired by that company.",
              )
            : t(
                "各企業が優先する応募者の得点は、薄緑の背景に太字で表示します。",
                "浅绿底的粗体得分表示该公司优先录用这名应聘者。",
                "Bold scores on light green mark applicants the company gives priority to.",
              )}
      </p>
      <div className={byPriority ? undefined : styles.payoffMatrix}>
        {!byPriority && (
          <>
            <span className={styles.companyAxis} id={companyAxis}>
              {t("企業", "企业", "Companies")}
            </span>
            <span className={styles.applicantAxis} id={applicantAxis}>
              {t("応募者", "应聘者", "Applicants")}
            </span>
          </>
        )}
        <div
          className={styles.rankingScroll}
          role="region"
          aria-labelledby={heading}
          tabIndex={0}
        >
          <table aria-labelledby={heading} aria-describedby={note}>
            <thead>
              <tr>
                {!byPriority && (
                  <th
                    scope="col"
                    className={styles.rowHeading}
                    aria-labelledby={applicantAxis}
                  />
                )}
                {companies.map((c) => (
                  <th
                    key={c.id}
                    scope="col"
                    aria-describedby={byPriority ? undefined : companyAxis}
                  >
                    {c.id}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((cells, index) => {
                const rowNumber = index + 1;
                return (
                  <tr key={rowNumber}>
                    {!byPriority && <th scope="row">{rowNumber}</th>}
                    {cells.map((value, col) =>
                      !condition && priority[col].has(rowNumber) ? (
                        <td
                          key={companies[col].id}
                          className={styles.priorityScore}
                          aria-label={t(
                            `${value}点（優先）`,
                            `${value} 分（优先）`,
                            `${value} points (priority)`,
                          )}
                        >
                          <strong>{value}</strong>
                        </td>
                      ) : (
                        <td key={companies[col].id}>{value}</td>
                      ),
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      {practice ? (
        <details className={styles.lotteryOrder}>
          <summary className="button secondary small-button">
            {t("企業の優先順位", "公司的优先顺序", "Company priority orders")}
          </summary>
          {companies.map((company, col) => (
            <p key={company.id}>
              {company.id}　{practice[col].join(" › ")}
            </p>
          ))}
        </details>
      ) : lottery?.length ? (
        <div className={styles.lotteryOrder}>
          <h3 id={lotteryHeading}>
            {t("共通抽選順", "共同抽签顺序", "Common lottery order")}
          </h3>
          <p role="region" aria-labelledby={lotteryHeading} tabIndex={0}>
            {lottery.join(" > ")}
          </p>
        </div>
      ) : null}
    </section>
  );
});
