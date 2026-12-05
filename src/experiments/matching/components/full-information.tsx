"use client";
import { memo, useId } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { prioritiesFor, type Design } from "../design";
import styles from "./room.module.css";

function RankingTable({
  title,
  rowHeading,
  columns,
  rows,
}: {
  title: string;
  rowHeading: string;
  columns: string[];
  rows: readonly (readonly (number | string)[])[];
}) {
  const headingId = useId();
  return (
    <section className={`panel matching-card ${styles.rankingCard}`}>
      <h2 id={headingId}>{title}</h2>
      <div
        className={styles.rankingScroll}
        role="region"
        aria-labelledby={headingId}
        tabIndex={0}
      >
        <table aria-labelledby={headingId}>
          <thead>
            <tr>
              <th scope="col">{rowHeading}</th>
              {columns.map((column) => (
                <th key={column} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                <th scope="row">{i + 1}</th>
                {row.map((value, j) => (
                  <td key={columns[j]}>{value}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export const FullInformation = memo(
  function FullInformation({
    design,
    lottery,
  }: {
    design: Design;
    lottery?: readonly number[];
  }) {
    const t = translator(useExperimentLanguage());
    const priorities = prioritiesFor(design, lottery ?? []);
    return (
      <>
        <RankingTable
          title={t(
            "企業の優先順位（応募者番号）",
            "公司的优先顺序（应聘者编号）",
            "Company priorities by applicant ID",
          )}
          rowHeading={t("順位", "顺位", "Rank")}
          columns={design.companies.map((c) => c.id)}
          rows={design.truth.map((_, rank) =>
            priorities.map((order) => order[rank]),
          )}
        />
        <RankingTable
          title={t(
            "応募者の得点順（企業）",
            "应聘者按得分排列的公司",
            "Applicant preferences by points",
          )}
          rowHeading={t("応募者", "应聘者", "Applicant")}
          columns={design.companies.map((_, i) =>
            t(`${i + 1}位`, `第 ${i + 1} 位`, `Rank ${i + 1}`),
          )}
          rows={design.truth}
        />
      </>
    );
  },
  (previous, next) =>
    previous.design === next.design &&
    previous.lottery?.join(",") === next.lottery?.join(","),
);
