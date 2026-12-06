"use client";
import { memo, useId } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import type { ApplicantCompany, fullInformation } from "../information";
import styles from "./room.module.css";

export const FullInformation = memo(function FullInformation({
  information,
  companies,
  lottery,
}: {
  information: NonNullable<ReturnType<typeof fullInformation>>;
  companies: ApplicantCompany[];
  lottery?: readonly number[];
}) {
  const t = translator(useExperimentLanguage());
  const heading = useId();
  const note = useId();
  const applicantAxis = useId();
  const companyAxis = useId();
  const lotteryHeading = useId();
  const priority = companies.map((company) => new Set(company.priorityIds));
  const practice = information.practicePriority;
  return (
    <section className={`panel matching-card ${styles.rankingCard}`}>
      <h2 id={heading}>
        {t("応募者別の得点表", "应聘者得分表", "Applicant payoff table")}
      </h2>
      <p className={styles.rankingNote} id={note}>
        {t(
          "各企業が優先する応募者の得点は、薄緑の背景に太字で表示します。",
          "浅绿底的粗体得分表示该公司优先录用这名应聘者。",
          "Bold scores on light green mark applicants the company gives priority to.",
        )}
      </p>
      <div className={styles.payoffMatrix}>
        <span className={styles.companyAxis} id={companyAxis}>
          {t("企業", "企业", "Companies")}
        </span>
        <span className={styles.applicantAxis} id={applicantAxis}>
          {t("応募者", "应聘者", "Applicants")}
        </span>
        <div
          className={styles.rankingScroll}
          role="region"
          aria-labelledby={heading}
          tabIndex={0}
        >
          <table aria-labelledby={heading} aria-describedby={note}>
            <thead>
              <tr>
                <th
                  scope="col"
                  className={styles.rowHeading}
                  aria-labelledby={applicantAxis}
                />
                {companies.map((c) => (
                  <th key={c.id} scope="col" aria-describedby={companyAxis}>
                    {c.id}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {information.payoffs.map((scores, index) => {
                const applicant = index + 1;
                return (
                  <tr key={applicant}>
                    <th scope="row">{applicant}</th>
                    {scores.map((score, col) =>
                      priority[col].has(applicant) ? (
                        <td
                          key={companies[col].id}
                          className={styles.priorityScore}
                          aria-label={t(
                            `${score}点（優先）`,
                            `${score} 分（优先）`,
                            `${score} points (priority)`,
                          )}
                        >
                          <strong>{score}</strong>
                        </td>
                      ) : (
                        <td key={companies[col].id}>{score}</td>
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
