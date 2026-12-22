import type { ReactNode } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import styles from "../components/room.module.css";
import type { WordingContext } from "./tasks";

export type ApplicantListing = {
  n: number;
  m?: number;
  k: number;
  context: WordingContext;
  displayedCards?: number;
};

export function ListingLayout({
  listing: { n, m, k, context, displayedCards },
  children,
}: {
  listing: ApplicantListing;
  children: ReactNode;
}) {
  const t = translator(useExperimentLanguage());
  if (m !== undefined && k === n)
    return (
      <div className={styles.listingContainer}>
        <div className={styles.listingContent}>{children}</div>
      </div>
    );
  const job = context === "job";
  // The card markets reveal the entire candidate set. A short-list histogram
  // covers everyone in the market and reveals no candidate count.
  const count = displayedCards ?? (k === n ? n : null);
  const heading = job
    ? t("自社をリストに入れた人", "将本企业列入志愿表的人", "Listed your firm")
    : t("あなたをリストに入れた人", "将你列入清单的人", "Listed you");
  const primary =
    count === null
      ? t("人数・該当者は不明", "人数和身份未知", "Count and IDs unknown")
      : count === n
        ? t(`${count}人全員`, `全部 ${count} 人`, `All ${count}`)
        : t(`${count}人`, `${count} 人`, `${count} applicants`);
  const detail =
    count === null
      ? job
        ? t(
            `各人の志望先は${k}社`,
            `每人填报 ${k} 家企业`,
            `Each lists ${k} firms`,
          )
        : t(
            `各人のリストは${k}人`,
            `每人填报 ${k} 名接收方`,
            `Each lists ${k} receivers`,
          )
      : displayedCards !== undefined
        ? t("表示中のカード全員", "卡片上的所有人", "Everyone on the cards")
        : t("分布図の全員", "图中的所有人", "Everyone in the chart");

  return (
    <div className={styles.listingContainer}>
      <div
        className={styles.listingLayout}
        data-listing={count === null ? "unknown" : "known"}
      >
        <aside
          className={styles.listingStatus}
          aria-label={heading}
          data-tour="listing"
        >
          <div className={styles.listingHeading}>{heading}</div>
          <div className={styles.listingBox}>
            <div className={styles.listingSticky}>
              <span className={styles.listingMark} aria-hidden="true">
                {count === null ? "?" : "✓"}
              </span>
              <div className={styles.listingCopy}>
                <strong>{primary}</strong>
                <span>{detail}</span>
              </div>
            </div>
          </div>
        </aside>
        <div className={styles.listingContent}>{children}</div>
      </div>
    </div>
  );
}
