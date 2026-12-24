"use client";
import { useStudentDraft } from "@/components/student-recovery";
import { useId } from "react";
import { useExperimentLanguage } from "@/components/experiment-language";
import { translator } from "@/lib/ui-language";
import { REJECT_ALL, SCORE_CUTOFFS, type CutoffChoice } from "./market";
import { ListingLayout, type ApplicantListing } from "./listing-layout";
import styles from "../components/room.module.css";

export function CutoffPanel({
  histogram,
  listing,
  busy,
  onChoose,
  onSubmit,
}: {
  histogram: readonly number[];
  listing: ApplicantListing;
  busy: boolean;
  onChoose: (cutoff: CutoffChoice) => void;
  onSubmit: (cutoff: CutoffChoice) => void;
}) {
  const t = translator(useExperimentLanguage());
  const [cutoff, setCutoff] = useStudentDraft<CutoffChoice | null>(
    "cutoff",
    null,
  );
  const id = useId();
  const applicants = listing.m ?? listing.n;
  const bands = SCORE_CUTOFFS.map((low, i) => {
    const first = Math.max(1, low);
    const last = (SCORE_CUTOFFS[i + 1] ?? 101) - 1;
    const count = histogram
      .slice(first - 1, last)
      .reduce((sum, item) => sum + item, 0);
    return { low, first, last, count };
  }).reverse();
  const largest = Math.max(1, ...bands.map((b) => b.count));

  function boundary(choice: CutoffChoice) {
    const label =
      choice === REJECT_ALL
        ? t("全員を断る", "全部拒绝", "Decline all")
        : t(
            `基準点 ${choice}点`,
            `分数线 ${choice} 分`,
            `Cutoff ${choice} pts`,
          );
    return (
      <tr>
        <td colSpan={2} className={styles.cutoffBoundary}>
          <label
            className={`${styles.cutSlot} ${choice === cutoff ? styles.cutSlotActive : ""}`}
          >
            <input
              className={styles.cutoffInput}
              type="radio"
              name={id}
              aria-labelledby={`${id}-cutoff-${choice}`}
              value={choice}
              checked={choice === cutoff}
              disabled={busy}
              onChange={() => {
                setCutoff(choice);
                onChoose(choice);
              }}
            />
            <span aria-hidden="true" className={styles.cutLine} />
            <span className={styles.cutPill}>
              <span id={`${id}-cutoff-${choice}`}>{label}</span>
            </span>
          </label>
        </td>
      </tr>
    );
  }

  return (
    <div className={styles.ruleBody}>
      <h2 id={id + "-distribution"}>
        {t(
          `応募者${applicants}人の評価点の分布`,
          `${applicants} 名申请者的评分分布`,
          `Scores of all ${applicants.toLocaleString("en")} applicants`,
        )}
      </h2>
      <ListingLayout listing={listing}>
        <table
          className={styles.cutoffTable}
          data-tour="distribution"
          aria-labelledby={id + "-distribution"}
        >
          <thead>
            <tr>
              <th scope="col">{t("評価点", "评分", "Score")}</th>
              <th scope="col">
                <span className={styles.countHeading}>
                  {listing.m !== undefined || listing.k < listing.n
                    ? t(
                        `全体（${applicants}人）`,
                        `全体（${applicants}人）`,
                        `All (${applicants})`,
                      )
                    : t("人数", "人数", "Applicants")}
                </span>
              </th>
            </tr>
          </thead>
          <tbody>{boundary(REJECT_ALL)}</tbody>
          {bands.map(({ low, first, last, count }) => (
            <tbody key={low} data-tour-row>
              <tr
                className={
                  cutoff === null
                    ? undefined
                    : cutoff !== REJECT_ALL && first >= cutoff
                      ? styles.cutAccepted
                      : styles.cutDeclined
                }
              >
                <th scope="row">
                  {first}–{last}
                </th>
                <td>
                  <span className={styles.histogramCount}>
                    <span aria-hidden="true">
                      <i style={{ width: `${(100 * count) / largest}%` }} />
                    </span>
                    {count}
                  </span>
                </td>
              </tr>
              {boundary(low)}
            </tbody>
          ))}
        </table>
      </ListingLayout>
      <div className={styles.cutoffActions}>
        <strong role="status" aria-atomic="true">
          {cutoff === null
            ? t("未選択", "未选择", "Not selected")
            : cutoff === REJECT_ALL
              ? t("全員を断る", "全部拒绝", "Decline all")
              : t(
                  `基準点 ${cutoff}点以上`,
                  `分数线 ${cutoff} 分以上`,
                  `Cutoff ${cutoff}+ pts`,
                )}
        </strong>
        <button
          type="button"
          className="button primary"
          data-tour="confirm"
          disabled={busy || cutoff === null}
          onClick={() => {
            if (cutoff !== null) onSubmit(cutoff);
          }}
        >
          {t("この内容で確定する", "确认提交", "Confirm decision")}
        </button>
      </div>
    </div>
  );
}
